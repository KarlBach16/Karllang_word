package com.karllang.app;

import android.animation.AnimatorSet;
import android.animation.ObjectAnimator;
import android.animation.StateListAnimator;
import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.view.Gravity;
import android.view.View;
import android.widget.TextView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.PopupMenu;
import org.json.JSONArray;
import org.json.JSONObject;

final class KarlNativeDesign {
    static final int APP_BACKGROUND = Color.rgb(247, 247, 248);
    static final int CARD_BACKGROUND = Color.WHITE;
    static final int LABEL = Color.rgb(31, 31, 35);
    static final int SECONDARY_LABEL = Color.rgb(108, 108, 115);
    static final int TERTIARY_LABEL = Color.rgb(164, 164, 170);
    static final int GREEN = Color.rgb(0, 199, 85);
    static final int BLUE = Color.rgb(47, 99, 246);
    static final int HARD = Color.rgb(218, 75, 69);
    static final int NORMAL = Color.rgb(230, 143, 38);
    static final int WARNING = Color.rgb(225, 29, 72);
    static final int DIVIDER = Color.argb(122, 210, 210, 214);

    static final int SCREEN_INSET = 16;
    static final int SCREEN_SPACING = 14;
    static final int CARD_INSET = 18;
    static final int CARD_RADIUS = 14;
    static final int ACTION_HEIGHT = 54;
    static final int COMPACT_ACTION_HEIGHT = 64;

    private KarlNativeDesign() {}

    static int dp(Context context, int value) {
        return Math.round(value * context.getResources().getDisplayMetrics().density);
    }

    static GradientDrawable rounded(Context context, int fillColor, int radius) {
        return rounded(context, fillColor, radius, Color.TRANSPARENT, 0);
    }

    static GradientDrawable rounded(
        Context context,
        int fillColor,
        int radius,
        int strokeColor,
        int strokeWidth
    ) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(fillColor);
        drawable.setCornerRadius(dp(context, radius));
        if (strokeWidth > 0) drawable.setStroke(dp(context, strokeWidth), strokeColor);
        return drawable;
    }

    static TextView text(Context context, String value, float size, int color) {
        TextView view = new TextView(context);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        return view;
    }

    static TextView actionButton(
        Context context,
        String title,
        int background,
        int foreground,
        boolean outlined,
        boolean compact
    ) {
        TextView button = text(context, title, compact ? 15 : 17, foreground);
        button.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        button.setGravity(Gravity.CENTER);
        button.setMaxLines(2);
        button.setPadding(dp(context, 14), dp(context, 8), dp(context, 14), dp(context, 8));
        button.setBackground(rounded(
            context,
            background,
            compact ? 26 : 27,
            outlined ? BLUE : Color.TRANSPARENT,
            outlined ? 1 : 0
        ));
        button.setMinimumHeight(dp(context, compact ? COMPACT_ACTION_HEIGHT : ACTION_HEIGHT));
        configurePressFeedback(button, compact ? 24 : 27);
        return button;
    }

    // Render the same course snapshot in Home and Study. All navigation and
    // scoring still go through the existing study action bridge.
    static boolean appendCourse(LinearLayout parent, JSONObject course, NativeStudyView.ActionListener listener) {
        if (course == null) return false;
        Context context = parent.getContext();
        JSONArray tabs = course.optJSONArray("tabs");
        if (listener != null && tabs != null && tabs.length() == 2) {
            LinearLayout bar = new LinearLayout(context);
            bar.setBackground(rounded(context, Color.rgb(235, 235, 240), 12));
            int pad = dp(context, 3);
            bar.setPadding(pad, pad, pad, pad);
            for (int i = 0; i < 2; i++) {
                boolean selected = i == course.optInt("selected");
                TextView tab = text(context, tabs.optString(i), 16, selected ? BLUE : LABEL);
                tab.setGravity(Gravity.CENTER);
                tab.setSelected(selected);
                tab.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
                if (selected) tab.setBackground(rounded(context, Color.WHITE, 10));
                String action = i == 0 ? "course_guided" : "course_free";
                tab.setOnClickListener(v -> listener.onAction(action, null));
                bar.addView(tab, new LinearLayout.LayoutParams(0, dp(context, 44), 1));
            }
            addCourseBlock(parent, bar);
        }
        JSONArray cards = course.optJSONArray("cards");
        if (cards == null || cards.length() == 0) return false;
        for (int i = 0; i < cards.length(); i++) {
            JSONObject data = cards.optJSONObject(i);
            if (data == null) continue;
            LinearLayout card = new LinearLayout(context);
            card.setOrientation(LinearLayout.VERTICAL);
            int inset = dp(context, CARD_INSET);
            card.setPadding(inset, inset, inset, inset);
            card.setBackground(rounded(context, CARD_BACKGROUND, CARD_RADIUS));
            JSONObject picker = data.optJSONObject("levelPicker");
            if (listener != null && picker != null) {
                addCourseLine(card, courseLevelRow(context, picker, data.optString("caption"), listener));
            } else if (data.has("caption")) {
                addCourseLine(card, text(context, data.optString("caption"), 15, BLUE));
            }
            TextView title = text(context, data.optString("title"), 20, LABEL);
            title.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
            addCourseLine(card, title);
            if (data.has("detail")) addCourseLine(card, text(context, data.optString("detail"), 15, SECONDARY_LABEL));
            if (data.has("progress")) {
                ProgressBar bar = new ProgressBar(context, null, android.R.attr.progressBarStyleHorizontal);
                bar.setProgressTintList(ColorStateList.valueOf(GREEN));
                bar.setProgress((int) Math.round(100 * data.optDouble("progress", 0)));
                addCourseLine(card, bar);
            }
            JSONArray rows = data.optJSONArray("rows");
            for (int j = 0; rows != null && j < rows.length(); j++) {
                JSONArray row = rows.optJSONArray(j);
                if (row == null || row.length() != 2) continue;
                LinearLayout line = new LinearLayout(context);
                line.setGravity(Gravity.CENTER_VERTICAL);
                TextView name = text(context, row.optString(0), 16, LABEL);
                name.setPadding(0, 0, dp(context, 10), 0);
                line.addView(name, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
                TextView value = text(context, row.optString(1), 15, BLUE);
                value.setMaxEms(10);
                value.setGravity(Gravity.END);
                value.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
                line.addView(value);
                addCourseLine(card, line);
            }
            if (listener != null && data.has("action")) {
                TextView button = actionButton(context, data.optString("button"), GREEN, Color.WHITE, false, false);
                button.setOnClickListener(v -> listener.onAction(data.optString("action"), null));
                addCourseLine(card, button);
            }
            addCourseBlock(parent, card);
        }
        return true;
    }

    private static View courseLevelRow(Context context, JSONObject picker, String caption,
                                       NativeStudyView.ActionListener listener) {
        LinearLayout row = new LinearLayout(context);
        row.setGravity(Gravity.CENTER_VERTICAL);
        TextView button = text(context, "", 16, BLUE);
        button.setMinHeight(dp(context, 48));
        button.setGravity(Gravity.CENTER_VERTICAL);
        button.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        JSONArray options = picker.optJSONArray("options");
        PopupMenu menu = new PopupMenu(context, button);
        for (int i = 0; options != null && i < options.length(); i++) {
            JSONObject option = options.optJSONObject(i);
            if (option == null) continue;
            String label = option.optString("label");
            String value = option.optString("value");
            boolean selected = value.equals(picker.optString("value"));
            if (selected) {
                button.setText(label + "  ▾");
                button.setContentDescription(picker.optString("title") + ", " + label);
            }
            menu.getMenu().add(label).setEnabled(!option.optBoolean("disabled"))
                .setCheckable(true).setChecked(selected).setOnMenuItemClickListener(item -> {
                    listener.onAction("course_level", value);
                    return true;
                });
        }
        menu.getMenu().setGroupCheckable(0, true, true);
        button.setOnClickListener(view -> menu.show());
        row.addView(button);
        TextView day = text(context, caption, 15, SECONDARY_LABEL);
        day.setGravity(Gravity.END);
        row.addView(day, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        return row;
    }

    private static void addCourseBlock(LinearLayout parent, View child) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        params.bottomMargin = dp(parent.getContext(), SCREEN_SPACING);
        parent.addView(child, params);
    }

    private static void addCourseLine(LinearLayout card, View child) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        if (card.getChildCount() > 0) params.topMargin = dp(card.getContext(), 12);
        card.addView(child, params);
    }

    static void configurePressFeedback(View view, int radius) {
        GradientDrawable mask = rounded(view.getContext(), Color.WHITE, radius);
        view.setForeground(new RippleDrawable(
            ColorStateList.valueOf(Color.argb(48, 0, 0, 0)),
            null,
            mask
        ));

        StateListAnimator animator = new StateListAnimator();
        animator.addState(
            new int[] { android.R.attr.state_pressed },
            scaleAnimator(view, 0.97f, 70)
        );
        animator.addState(
            new int[] {},
            scaleAnimator(view, 1f, 170)
        );
        view.setStateListAnimator(animator);
    }

    private static AnimatorSet scaleAnimator(View view, float scale, long duration) {
        ObjectAnimator scaleX = ObjectAnimator.ofFloat(view, View.SCALE_X, scale);
        ObjectAnimator scaleY = ObjectAnimator.ofFloat(view, View.SCALE_Y, scale);
        AnimatorSet set = new AnimatorSet();
        set.playTogether(scaleX, scaleY);
        set.setDuration(duration);
        return set;
    }
}
