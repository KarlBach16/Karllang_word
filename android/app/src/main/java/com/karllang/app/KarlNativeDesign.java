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
