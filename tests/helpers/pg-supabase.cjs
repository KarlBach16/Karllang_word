// In-memory Postgres (PGlite) with the real KarlLang schema and migrations, plus a
// minimal supabase-js look-alike that runs every request as the signed-in user
// under RLS. No network and no real accounts are involved.

const fs = require("node:fs");
const path = require("node:path");
const { PGlite } = require("@electric-sql/pglite");

const ROOT = path.resolve(__dirname, "../..");
const MIGRATIONS_DIR = path.join(ROOT, "docs/supabase_migrations");

const AUTH_STUB_SQL = `
create role authenticated nologin;
create role anon nologin;
-- Mirror Supabase: new public functions are executable by anon by default.
alter default privileges in schema public grant execute on functions to anon;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
`;

function readSql(file) {
  return fs.readFileSync(path.join(ROOT, file), "utf8");
}

async function createTestDatabase({ withRevisionMigration = true } = {}) {
  const db = new PGlite({
    parsers: {
      20: (value) => Number(value),
      1082: (value) => value,
      1114: (value) => value,
      1184: (value) => value,
    },
  });
  await db.exec(AUTH_STUB_SQL);
  // pgcrypto is not needed by the schema and is not bundled with PGlite.
  await db.exec(
    readSql("docs/supabase_schema.sql").replace(
      /create extension if not exists pgcrypto;/,
      "",
    ),
  );
  await db.exec(readSql("docs/supabase_migrations/001_user_settings_allow_all_cefr.sql"));
  await db.exec(readSql("docs/supabase_migrations/002_grant_authenticated_user_tables.sql"));
  if (withRevisionMigration) {
    await db.exec(readSql("docs/supabase_migrations/003_sync_revision_commit.sql"));
  }
  return db;
}

async function createUser(db, id) {
  await db.query("insert into auth.users (id) values ($1)", [id]);
  return id;
}

// Runs `callback(tx)` as `userId` with RLS applied, like a PostgREST request.
async function asUser(db, userId, callback) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [
      userId || "",
    ]);
    await tx.exec("set local role authenticated");
    return callback(tx);
  });
}

function toPgError(error) {
  return { message: error.message, code: error.code || "PGLITE" };
}

class QueryBuilder {
  constructor(client, table) {
    this.client = client;
    this.table = table;
    this.filters = [];
    this.orders = [];
    this.rangeValue = null;
    this.single = false;
    this.mode = "select";
    this.payload = null;
    this.upsertOptions = {};
  }

  select() {
    return this;
  }

  eq(column, value) {
    this.filters.push([column, value]);
    return this;
  }

  order(column, options = {}) {
    this.orders.push([column, options.ascending !== false]);
    return this;
  }

  range(from, to) {
    this.rangeValue = [from, to];
    return this;
  }

  maybeSingle() {
    this.single = true;
    return this;
  }

  upsert(payload, options = {}) {
    this.mode = "upsert";
    this.payload = Array.isArray(payload) ? payload : [payload];
    this.upsertOptions = options;
    return this;
  }

  then(resolve, reject) {
    return this.execute().then(resolve, reject);
  }

  async execute() {
    const info = { kind: this.mode, table: this.table };
    return this.client.run(info, async (tx) => {
      if (this.mode === "upsert") return this.runUpsert(tx);
      return this.runSelect(tx);
    });
  }

  async runSelect(tx) {
    const params = [];
    let sql = `select * from public.${this.table}`;
    if (this.filters.length) {
      sql += " where " + this.filters
        .map(([column, value]) => {
          params.push(value);
          return `${column} = $${params.length}`;
        })
        .join(" and ");
    }
    if (this.orders.length) {
      sql += " order by " + this.orders
        .map(([column, asc]) => `${column} ${asc ? "asc" : "desc"}`)
        .join(", ");
    }
    if (this.rangeValue) {
      const [from, to] = this.rangeValue;
      sql += ` limit ${to - from + 1} offset ${from}`;
    }
    const result = await tx.query(sql, params);
    if (this.single) {
      return { data: result.rows[0] || null, error: null };
    }
    return { data: result.rows, error: null };
  }

  async runUpsert(tx) {
    const rows = this.payload;
    const columns = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
    const params = [];
    const values = rows
      .map(
        (row) =>
          "(" +
          columns
            .map((column) => {
              params.push(Object.prototype.hasOwnProperty.call(row, column) ? row[column] : null);
              return `$${params.length}`;
            })
            .join(", ") +
          ")",
      )
      .join(", ");
    const conflict = this.upsertOptions.onConflict;
    const conflictColumns = conflict ? conflict.split(",").map((c) => c.trim()) : [];
    const updates = columns.filter((column) => !conflictColumns.includes(column));
    let sql = `insert into public.${this.table} (${columns.join(", ")}) values ${values}`;
    if (conflict) {
      sql +=
        this.upsertOptions.ignoreDuplicates || updates.length === 0
          ? ` on conflict (${conflict}) do nothing`
          : ` on conflict (${conflict}) do update set ${updates
              .map((column) => `${column} = excluded.${column}`)
              .join(", ")}`;
    }
    await tx.query(sql, params);
    return { data: null, error: null };
  }
}

// Minimal supabase-js stand-in bound to one simulated device session.
class PgSupabaseClient {
  constructor(db) {
    this.db = db;
    this.sessionUserId = null;
    this.listeners = [];
    this.calls = [];
    // Optional async hook run before each request: (info) => Promise|void.
    // Tests use it to hold a request in flight or make it fail.
    this.gate = null;
    const client = this;
    this.auth = {
      async getSession() {
        return {
          data: {
            session: client.sessionUserId ? { user: { id: client.sessionUserId } } : null,
          },
          error: null,
        };
      },
      onAuthStateChange(callback) {
        client.listeners.push(callback);
        return { data: { subscription: { unsubscribe() {} } } };
      },
      async signOut() {
        client.sessionUserId = null;
        client.emit("SIGNED_OUT");
        return { error: null };
      },
    };
  }

  emit(event) {
    const session = this.sessionUserId ? { user: { id: this.sessionUserId } } : null;
    this.listeners.forEach((listener) => listener(event, session));
  }

  signIn(userId) {
    this.sessionUserId = userId;
    this.emit("SIGNED_IN");
  }

  from(table) {
    return new QueryBuilder(this, table);
  }

  rpc(name, params) {
    const info = { kind: "rpc", name, params };
    return this.run(info, async (tx) => {
      const keys = Object.keys(params);
      const values = keys.map((key) => {
        const value = params[key];
        return value !== null && typeof value === "object" ? JSON.stringify(value) : value;
      });
      const args = keys
        .map((key, idx) => {
          const cast = key === "p_settings" || /^p_(word_progress|language_stats|attendance)$/.test(key)
            ? "::jsonb"
            : "";
          return `${key} => $${idx + 1}${cast}`;
        })
        .join(", ");
      const result = await tx.query(`select public.${name}(${args}) as result`, values);
      return { data: result.rows[0].result, error: null };
    });
  }

  // The session user is read when the request is sent, as with a real client.
  // A gate that throws is reported like a network failure ({ error }).
  async run(info, callback) {
    try {
      if (this.gate) {
        await this.gate(info);
      }
      const userId = this.sessionUserId;
      this.calls.push({ ...info, userId });
      return await asUser(this.db, userId, callback);
    } catch (error) {
      return { data: null, error: toPgError(error) };
    }
  }
}

module.exports = {
  MIGRATIONS_DIR,
  PgSupabaseClient,
  asUser,
  createTestDatabase,
  createUser,
  readSql,
};
