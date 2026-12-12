// Review-only fault injection; no real storage, account or network.
const assert=require('node:assert/strict');
const {createAppContext}=require('../../tests/helpers/app-context.cjs');
(async()=>{
 const app=createAppContext();
 app.run(`loadSettings();
 localStorage.setItem(getSrsKey('original-A','de'),JSON.stringify({level:1,lastReviewed:20000,nextDue:20001,isNew:false}));
 acceptSyncBaseline('A',7,buildCurrentSyncEntries('A').entries);
 setAuthState({ready:true,signedIn:true,user:{id:'B'}});
 showPostMigrationSyncChoice({kind:'other_account',remoteRevision:9});`);
 app.context.fetchRemoteSyncSnapshot=async()=>({settings:null,syncMeta:{revision:9,first_migration_completed:true},wordProgress:[{study_lang:'de',word_id:'private-B',srs_level:4,last_reviewed:20000,next_due:20007,is_new:false}],languageStats:[],attendance:[]});
 app.storage.failWrite=key=>key==='karllang_sync_state_v1';
 await app.run('runFirstSyncDownload()');
 const result=app.run(`({owner:loadSyncState().ownerUserId,oldA:safeGet(getSrsKey('original-A','de')),newB:safeGet(getSrsKey('private-B','de')),journal:safeGet(SYNC_APPLY_JOURNAL_KEY),status:SYNC_STATUS_KEY})`);
 assert.equal(result.owner,'A');assert.equal(result.oldA,null);assert.ok(result.newB);assert.equal(result.journal,null);
 app.storage.failWrite=null;
 app.run(`setAuthState({ready:true,signedIn:true,user:{id:'A'}})`);
 result.autoPushAllowedOnReturnToA=app.run(`canAutoPushForUser('A')`);
 assert.equal(result.autoPushAllowedOnReturnToA,true);
 console.log('R1_BASELINE_FAILURE',JSON.stringify(result));

 const r=createAppContext();
 r.run(`loadSettings();localStorage.setItem(STORAGE_KEYS.STATS,JSON.stringify({de:{totalReviewed:5,newLearned:1}}));acceptSyncBaseline('A',7,buildCurrentSyncEntries('A').entries);const backupForReview=backupCurrentLocalSyncData();localStorage.setItem(SYNC_APPLY_JOURNAL_KEY,JSON.stringify({backupKey:backupForReview}));localStorage.setItem(STORAGE_KEYS.STATS,JSON.stringify({de:{totalReviewed:99,newLearned:1}}));setAuthState({ready:true,signedIn:true,user:{id:'A'}});`);
 r.storage.failWrite=key=>key==='karllang_stats_v4';
 r.run('loadSettings()');
 const rec=r.run(`({journalPresent:!!safeGet(SYNC_APPLY_JOURNAL_KEY),stats:JSON.parse(safeGet(STORAGE_KEYS.STATS)),autoPushAllowed:canAutoPushForUser('A')})`);
 assert.equal(rec.stats.de.totalReviewed,99);assert.equal(rec.journalPresent,true);assert.equal(rec.autoPushAllowed,true);
 console.log('R2_RECOVERY_FAILURE',JSON.stringify(rec));
})().catch(e=>{console.error(e);process.exitCode=1});
