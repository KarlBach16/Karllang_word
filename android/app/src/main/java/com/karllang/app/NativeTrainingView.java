package com.karllang.app;

import android.app.AlertDialog;
import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import com.google.android.material.materialswitch.MaterialSwitch;
import org.json.JSONArray;
import org.json.JSONObject;

final class NativeTrainingView extends ScrollView {
    interface ActionListener {
        void onAction(String action, String value);
    }

    private final LinearLayout content;
    private final ActionListener actionListener;
    private JSONObject payload = new JSONObject();

    NativeTrainingView(Context context, ActionListener actionListener) {
        super(context);
        this.actionListener = actionListener;
        setFillViewport(true);
        setBackgroundColor(KarlNativeDesign.APP_BACKGROUND);

        content = new LinearLayout(context);
        content.setOrientation(LinearLayout.VERTICAL);
        int inset = dp(KarlNativeDesign.SCREEN_INSET);
        content.setPadding(inset, inset, inset, dp(28));
        addView(content, new ScrollView.LayoutParams(
            LayoutParams.MATCH_PARENT,
            LayoutParams.WRAP_CONTENT
        ));
    }

    void apply(JSONObject nextPayload) {
        payload = nextPayload != null ? nextPayload : new JSONObject();
        rebuild();
    }

    private void rebuild() {
        content.removeAllViews();
        buildTargetsCard();
        buildOptionsCard();
        buildStartButton();
        buildStatus();
    }

    private void buildTargetsCard() {
        LinearLayout card = addCard(payload.optString("targetTitle", ""));
        JSONArray targets = payload.optJSONArray("targets");
        if (targets == null) return;

        for (int index = 0; index < targets.length(); index++) {
            JSONObject target = targets.optJSONObject(index);
            if (target == null) continue;
            addTargetRow(card, target);
            if (index < targets.length() - 1) addDivider(card);
        }
    }

    private void addTargetRow(LinearLayout card, JSONObject target) {
        LinearLayout row = baseRow();
        TextView label = text(target.optString("label", ""), 17, KarlNativeDesign.LABEL);
        label.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        label.setSingleLine(true);
        row.addView(label, new LinearLayout.LayoutParams(0, LayoutParams.WRAP_CONTENT, 1));

        MaterialSwitch toggle = new MaterialSwitch(getContext());
        toggle.setChecked(target.optBoolean("enabled", false));
        String action = target.optString("action", "");
        toggle.setOnCheckedChangeListener((button, checked) -> emit(action, null));
        row.addView(toggle, new LinearLayout.LayoutParams(
            LayoutParams.WRAP_CONTENT,
            LayoutParams.WRAP_CONTENT
        ));
        card.addView(row);
    }

    private void buildOptionsCard() {
        LinearLayout card = addCard("");
        addChoiceRow(
            card,
            payload.optString("modeTitle", ""),
            payload.optJSONObject("mode"),
            "training_mode"
        );
        addModeHint(card);
        addDivider(card);
        addChoiceRow(
            card,
            payload.optString("countTitle", ""),
            payload.optJSONObject("count"),
            "training_count"
        );
    }

    private void addModeHint(LinearLayout card) {
        String hint = payload.optString("modeHint", "");
        if (hint.isEmpty()) return;
        TextView label = text(hint, 13, KarlNativeDesign.SECONDARY_LABEL);
        label.setMaxLines(3);
        label.setPadding(0, 0, 0, dp(14));
        card.addView(label);
    }

    private void addChoiceRow(
        LinearLayout card,
        String title,
        JSONObject options,
        String action
    ) {
        LinearLayout row = baseRow();
        row.setClickable(true);
        row.setFocusable(true);

        TextView label = text(title, 17, KarlNativeDesign.LABEL);
        label.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        label.setSingleLine(true);
        row.addView(label, new LinearLayout.LayoutParams(0, LayoutParams.WRAP_CONTENT, 1));

        TextView value = text(selectedLabel(options), 16, KarlNativeDesign.BLUE);
        value.setGravity(Gravity.END);
        value.setMaxLines(2);
        row.addView(value, new LinearLayout.LayoutParams(
            LayoutParams.WRAP_CONTENT,
            LayoutParams.WRAP_CONTENT
        ));

        TextView chevron = text(">", 18, KarlNativeDesign.TERTIARY_LABEL);
        chevron.setPadding(dp(10), 0, 0, 0);
        row.addView(chevron);
        KarlNativeDesign.configurePressFeedback(row, 10);
        row.setOnClickListener(view -> showChoices(title, options, action));
        card.addView(row);
    }

    private void buildStartButton() {
        TextView button = KarlNativeDesign.actionButton(
            getContext(),
            payload.optString("startLabel", ""),
            KarlNativeDesign.GREEN,
            Color.WHITE,
            false,
            false
        );
        boolean disabled = payload.optBoolean("startDisabled", false);
        button.setEnabled(!disabled);
        button.setAlpha(disabled ? 0.5f : 1f);
        button.setOnClickListener(view -> emit("training_start", null));
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
            LayoutParams.MATCH_PARENT,
            dp(KarlNativeDesign.ACTION_HEIGHT)
        );
        params.bottomMargin = dp(KarlNativeDesign.SCREEN_SPACING);
        content.addView(button, params);
    }

    private void buildStatus() {
        String status = payload.optString("status", "");
        if (status.isEmpty()) return;
        TextView label = text(status, 14, statusColor(payload.optString("statusTone", "default")));
        label.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        label.setGravity(Gravity.CENTER);
        label.setMaxLines(3);
        label.setPadding(dp(12), 0, dp(12), 0);
        content.addView(label, new LinearLayout.LayoutParams(
            LayoutParams.MATCH_PARENT,
            LayoutParams.WRAP_CONTENT
        ));
    }

    private LinearLayout addCard(String title) {
        LinearLayout card = new LinearLayout(getContext());
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(
            dp(KarlNativeDesign.CARD_INSET),
            dp(16),
            dp(KarlNativeDesign.CARD_INSET),
            dp(8)
        );
        card.setBackground(KarlNativeDesign.rounded(
            getContext(),
            KarlNativeDesign.CARD_BACKGROUND,
            KarlNativeDesign.CARD_RADIUS
        ));

        if (!title.isEmpty()) {
            TextView heading = text(title, 20, KarlNativeDesign.LABEL);
            heading.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
            heading.setPadding(0, 0, 0, dp(6));
            card.addView(heading);
        }

        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
            LayoutParams.MATCH_PARENT,
            LayoutParams.WRAP_CONTENT
        );
        params.bottomMargin = dp(KarlNativeDesign.SCREEN_SPACING);
        content.addView(card, params);
        return card;
    }

    private LinearLayout baseRow() {
        LinearLayout row = new LinearLayout(getContext());
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setMinimumHeight(dp(56));
        row.setPadding(0, dp(10), 0, dp(10));
        return row;
    }

    private void addDivider(LinearLayout parent) {
        LinearLayout holder = new LinearLayout(getContext());
        holder.setGravity(Gravity.CENTER_VERTICAL);
        View line = new View(getContext());
        line.setBackgroundColor(KarlNativeDesign.DIVIDER);
        holder.addView(line, new LinearLayout.LayoutParams(
            LayoutParams.MATCH_PARENT,
            Math.max(1, dp(1))
        ));
        parent.addView(holder, new LinearLayout.LayoutParams(
            LayoutParams.MATCH_PARENT,
            dp(9)
        ));
    }

    private void showChoices(String title, JSONObject options, String action) {
        if (options == null) return;
        JSONArray entries = options.optJSONArray("options");
        if (entries == null || entries.length() == 0) return;

        String[] labels = new String[entries.length()];
        int checked = -1;
        String selectedValue = options.optString("value", "");
        for (int index = 0; index < entries.length(); index++) {
            JSONObject entry = entries.optJSONObject(index);
            labels[index] = entry != null
                ? entry.optString("label", entry.optString("value", ""))
                : "";
            if (entry != null && selectedValue.equals(entry.optString("value", ""))) checked = index;
        }

        new AlertDialog.Builder(getContext())
            .setTitle(title)
            .setSingleChoiceItems(labels, checked, (dialog, which) -> {
                JSONObject selected = entries.optJSONObject(which);
                if (selected != null) emit(action, selected.optString("value", ""));
                dialog.dismiss();
            })
            .show();
    }

    private String selectedLabel(JSONObject options) {
        if (options == null) return "";
        String selected = options.optString("value", "");
        JSONArray entries = options.optJSONArray("options");
        if (entries == null) return selected;
        for (int index = 0; index < entries.length(); index++) {
            JSONObject entry = entries.optJSONObject(index);
            if (entry != null && selected.equals(entry.optString("value", ""))) {
                return entry.optString("label", selected);
            }
        }
        return selected;
    }

    private int statusColor(String tone) {
        if ("warning".equals(tone)) return KarlNativeDesign.WARNING;
        if ("success".equals(tone)) return KarlNativeDesign.GREEN;
        return KarlNativeDesign.SECONDARY_LABEL;
    }

    private TextView text(String value, float size, int color) {
        return KarlNativeDesign.text(getContext(), value, size, color);
    }

    private void emit(String action, String value) {
        if (actionListener != null && action != null && !action.isEmpty()) {
            actionListener.onAction(action, value);
        }
    }

    private int dp(int value) {
        return KarlNativeDesign.dp(getContext(), value);
    }
}
