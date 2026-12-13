package com.karllang.app;

import android.app.AlertDialog;
import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import org.json.JSONArray;
import org.json.JSONObject;

final class NativeStudyView extends ScrollView {
    interface ActionListener {
        void onAction(String action, String value);
    }

    private final LinearLayout content;
    private final ActionListener actionListener;
    private JSONObject payload = new JSONObject();

    NativeStudyView(Context context, ActionListener actionListener) {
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
        if (KarlNativeDesign.appendCourse(content, payload.optJSONObject("course"), actionListener)) return;
        if (payload.optBoolean("finished", false)) {
            buildFinished();
        } else {
            buildReady();
        }
    }

    private void buildReady() {
        LinearLayout startCard = makeCard(Color.TRANSPARENT, 0);
        startCard.setGravity(Gravity.CENTER_HORIZONTAL);
        startCard.setPadding(dp(KarlNativeDesign.CARD_INSET), dp(30), dp(KarlNativeDesign.CARD_INSET), dp(22));

        TextView prompt = text(payload.optString("prompt", ""), 19, KarlNativeDesign.LABEL);
        prompt.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        prompt.setGravity(Gravity.CENTER);
        prompt.setMaxLines(2);
        startCard.addView(prompt, new LinearLayout.LayoutParams(
            LayoutParams.MATCH_PARENT,
            LayoutParams.WRAP_CONTENT
        ));

        String feedback = payload.optString("feedback", "");
        if (!feedback.isEmpty()) {
            int color = "warning".equals(payload.optString("feedbackTone")) ? KarlNativeDesign.WARNING : KarlNativeDesign.LABEL;
            TextView message = text(feedback, 15, color);
            message.setGravity(Gravity.CENTER);
            startCard.addView(message);
        }

        View startButton = makeActionButton(
            payload.optString("startLabel", ""),
            KarlNativeDesign.GREEN,
            Color.WHITE,
            false,
            false,
            payload.optBoolean("startDisabled", false),
            payload.optBoolean("startLoading", false),
            "study_start"
        );
        LinearLayout.LayoutParams startParams = new LinearLayout.LayoutParams(
            LayoutParams.MATCH_PARENT,
            dp(KarlNativeDesign.ACTION_HEIGHT)
        );
        startParams.topMargin = dp(22);
        startCard.addView(startButton, startParams);
        addContentView(startCard);

        LinearLayout settingsCard = makeCard(Color.TRANSPARENT, 0);
        JSONArray rows = payload.optJSONArray("rows");
        if (rows != null) {
            for (int index = 0; index < rows.length(); index++) {
                JSONObject row = rows.optJSONObject(index);
                if (row == null) continue;
                addChoiceRow(settingsCard, row);
                if (index < rows.length() - 1) addDivider(settingsCard);
            }
            if (rows.length() > 0) addDivider(settingsCard);
        }

        View newSet = makeActionButton(
            payload.optString("newSetLabel", ""),
            Color.WHITE,
            KarlNativeDesign.BLUE,
            true,
            false,
            false,
            false,
            "study_new_set"
        );
        LinearLayout.LayoutParams newSetParams = new LinearLayout.LayoutParams(
            LayoutParams.MATCH_PARENT,
            dp(KarlNativeDesign.ACTION_HEIGHT)
        );
        newSetParams.topMargin = dp(12);
        newSetParams.bottomMargin = dp(6);
        settingsCard.addView(newSet, newSetParams);
        addContentView(settingsCard);
    }

    private void addChoiceRow(LinearLayout card, JSONObject rowData) {
        String key = rowData.optString("key", "");
        String title = rowData.optString("title", "");
        JSONObject options = rowData.optJSONObject("option");

        LinearLayout row = baseRow();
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
        row.setOnClickListener(view -> showChoices(title, options, "study_" + key));
        card.addView(row);
    }

    private void buildFinished() {
        LinearLayout heading = new LinearLayout(getContext());
        heading.setOrientation(LinearLayout.VERTICAL);
        heading.setGravity(Gravity.CENTER_HORIZONTAL);
        heading.setPadding(dp(12), dp(12), dp(12), dp(4));

        TextView checkmark = text("\u2713", 34, KarlNativeDesign.GREEN);
        checkmark.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        checkmark.setGravity(Gravity.CENTER);
        heading.addView(checkmark, new LinearLayout.LayoutParams(dp(46), dp(46)));

        TextView title = text(payload.optString("title", ""), 24, KarlNativeDesign.LABEL);
        title.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        title.setMaxLines(2);
        heading.addView(title, new LinearLayout.LayoutParams(
            LayoutParams.MATCH_PARENT,
            LayoutParams.WRAP_CONTENT
        ));
        addContentView(heading);

        JSONArray summaryRows = payload.optJSONArray("summaryRows");
        if (summaryRows != null && summaryRows.length() > 0) {
            buildSummaryCard(summaryRows);
        }

        JSONArray wrongWords = payload.optJSONArray("wrongWords");
        if (wrongWords != null && wrongWords.length() > 0) {
            buildWrongWordsCard(wrongWords);
        }

        View restart = makeActionButton(
            payload.optString("restartLabel", ""),
            KarlNativeDesign.GREEN,
            Color.WHITE,
            false,
            false,
            false,
            false,
            "study_restart"
        );
        LinearLayout.LayoutParams restartParams = new LinearLayout.LayoutParams(
            LayoutParams.MATCH_PARENT,
            dp(KarlNativeDesign.ACTION_HEIGHT)
        );
        restartParams.bottomMargin = dp(10);
        content.addView(restart, restartParams);

        LinearLayout secondary = new LinearLayout(getContext());
        secondary.setOrientation(LinearLayout.HORIZONTAL);
        secondary.setGravity(Gravity.CENTER_VERTICAL);

        boolean practiceVisible = payload.optBoolean("practiceVisible", false);
        if (practiceVisible) {
            View practice = makeActionButton(
                payload.optString("practiceLabel", ""),
                KarlNativeDesign.BLUE,
                Color.WHITE,
                false,
                true,
                false,
                false,
                "study_practice_wrong"
            );
            LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                0,
                dp(KarlNativeDesign.COMPACT_ACTION_HEIGHT),
                1
            );
            params.rightMargin = dp(5);
            secondary.addView(practice, params);
        }

        View share = makeActionButton(
            payload.optString("shareLabel", ""),
            Color.WHITE,
            KarlNativeDesign.BLUE,
            true,
            true,
            false,
            false,
            "study_share"
        );
        LinearLayout.LayoutParams shareParams = new LinearLayout.LayoutParams(
            0,
            dp(KarlNativeDesign.COMPACT_ACTION_HEIGHT),
            1
        );
        if (practiceVisible) shareParams.leftMargin = dp(5);
        secondary.addView(share, shareParams);
        content.addView(secondary, new LinearLayout.LayoutParams(
            LayoutParams.MATCH_PARENT,
            dp(KarlNativeDesign.COMPACT_ACTION_HEIGHT)
        ));
    }

    private void buildSummaryCard(JSONArray rows) {
        LinearLayout card = makeCard(Color.argb(56, 47, 99, 246), 1);
        TextView heading = sectionTitle(payload.optString("summaryTitle", ""));
        heading.setPadding(0, 0, 0, dp(8));
        card.addView(heading);

        for (int index = 0; index < rows.length(); index++) {
            JSONObject rowData = rows.optJSONObject(index);
            if (rowData == null) continue;
            if (index > 0) addDivider(card);

            LinearLayout row = baseRow();
            TextView label = text(rowData.optString("label", ""), 16, KarlNativeDesign.SECONDARY_LABEL);
            row.addView(label, new LinearLayout.LayoutParams(0, LayoutParams.WRAP_CONTENT, 1));
            TextView value = text(
                rowData.optString("value", ""),
                17,
                summaryColor(rowData.optString("tone", "default"))
            );
            value.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
            value.setGravity(Gravity.END);
            row.addView(value);
            card.addView(row);
        }
        addContentView(card);
    }

    private void buildWrongWordsCard(JSONArray words) {
        LinearLayout card = makeCard(Color.argb(46, 218, 75, 69), 1);
        TextView heading = sectionTitle(payload.optString("wrongTitle", ""));
        heading.setPadding(0, 0, 0, dp(10));
        card.addView(heading);

        for (int index = 0; index < words.length(); index++) {
            JSONObject word = words.optJSONObject(index);
            if (word == null) continue;
            boolean more = "more".equals(word.optString("tone", "default"));
            int color = more ? KarlNativeDesign.SECONDARY_LABEL : KarlNativeDesign.LABEL;

            LinearLayout row = new LinearLayout(getContext());
            row.setGravity(Gravity.TOP);
            if (index > 0) row.setPadding(0, dp(8), 0, 0);
            TextView bullet = text("\u2022", 16, color);
            bullet.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
            row.addView(bullet, new LinearLayout.LayoutParams(dp(18), LayoutParams.WRAP_CONTENT));
            TextView label = text(word.optString("text", ""), 16, color);
            label.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
            label.setMaxLines(4);
            row.addView(label, new LinearLayout.LayoutParams(0, LayoutParams.WRAP_CONTENT, 1));
            card.addView(row);
        }
        addContentView(card);
    }

    private View makeActionButton(
        String title,
        int background,
        int foreground,
        boolean outlined,
        boolean compact,
        boolean disabled,
        boolean loading,
        String action
    ) {
        TextView button = KarlNativeDesign.actionButton(
            getContext(),
            title,
            background,
            foreground,
            outlined,
            compact
        );
        button.setEnabled(!disabled && !loading);
        button.setAlpha(disabled ? 0.5f : 1f);
        button.setOnClickListener(view -> emit(action, null));
        if (!loading) return button;

        FrameLayout wrapper = new FrameLayout(getContext());
        wrapper.addView(button, new FrameLayout.LayoutParams(
            LayoutParams.MATCH_PARENT,
            LayoutParams.MATCH_PARENT
        ));
        ProgressBar progress = new ProgressBar(getContext());
        progress.getIndeterminateDrawable().setTint(foreground);
        FrameLayout.LayoutParams progressParams = new FrameLayout.LayoutParams(dp(22), dp(22));
        progressParams.gravity = Gravity.CENTER_VERTICAL | Gravity.END;
        progressParams.rightMargin = dp(18);
        wrapper.addView(progress, progressParams);
        return wrapper;
    }

    private LinearLayout makeCard(int strokeColor, int strokeWidth) {
        LinearLayout card = new LinearLayout(getContext());
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(
            dp(KarlNativeDesign.CARD_INSET),
            dp(16),
            dp(KarlNativeDesign.CARD_INSET),
            dp(16)
        );
        card.setBackground(KarlNativeDesign.rounded(
            getContext(),
            KarlNativeDesign.CARD_BACKGROUND,
            KarlNativeDesign.CARD_RADIUS,
            strokeColor,
            strokeWidth
        ));
        return card;
    }

    private void addContentView(View view) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
            LayoutParams.MATCH_PARENT,
            LayoutParams.WRAP_CONTENT
        );
        params.bottomMargin = dp(KarlNativeDesign.SCREEN_SPACING);
        content.addView(view, params);
    }

    private LinearLayout baseRow() {
        LinearLayout row = new LinearLayout(getContext());
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setMinimumHeight(dp(56));
        row.setPadding(0, dp(10), 0, dp(10));
        return row;
    }

    private void addDivider(LinearLayout parent) {
        View divider = new View(getContext());
        divider.setBackgroundColor(KarlNativeDesign.DIVIDER);
        parent.addView(divider, new LinearLayout.LayoutParams(
            LayoutParams.MATCH_PARENT,
            Math.max(1, dp(1))
        ));
    }

    private TextView sectionTitle(String value) {
        TextView label = text(value, 18, KarlNativeDesign.LABEL);
        label.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        label.setMaxLines(2);
        return label;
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

    private int summaryColor(String tone) {
        if ("hard".equals(tone)) return KarlNativeDesign.HARD;
        if ("normal".equals(tone)) return KarlNativeDesign.NORMAL;
        if ("easy".equals(tone)) return KarlNativeDesign.GREEN;
        return KarlNativeDesign.LABEL;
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
