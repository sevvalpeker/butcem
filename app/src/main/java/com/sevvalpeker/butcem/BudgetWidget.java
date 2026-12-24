package com.sevvalpeker.butcem;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.util.Log;
import android.widget.RemoteViews;

import java.text.NumberFormat;
import java.util.Calendar;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Ana ekran widget'ı: bu ayın kalanı ve tek dokunuşla harcama ekleme. */
public class BudgetWidget extends AppWidgetProvider {

    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        PendingResult pending = goAsync();
        EXECUTOR.execute(() -> {
            try {
                draw(context);
            } finally {
                pending.finish();
            }
        });
    }

    /** Veri ya da kilit ayarı değişince widget'ları arka planda yeniler. */
    static void refresh(Context context) {
        Context app = context.getApplicationContext();
        EXECUTOR.execute(() -> draw(app));
    }

    private static void draw(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName widget = new ComponentName(context, BudgetWidget.class);
        if (manager == null || manager.getAppWidgetIds(widget).length == 0) return;

        Calendar now = Calendar.getInstance();
        Locale locale = L10n.locale(context);
        String amount;
        if (AppSettings.of(context).getBoolean(AppSettings.LOCK, false)) {
            amount = "₺ •••";
        } else {
            try {
                long[] month = monthRange(now);
                amount = format(BudgetDatabase.get(context).records().remaining(month[0], month[1]), locale);
            } catch (Exception e) {
                Log.w("BudgetWidget", "Veri okunamadı", e);
                amount = L10n.text(context, R.string.widget_open);
            }
        }
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_budget);
        views.setTextViewText(R.id.widget_label,
                L10n.text(context, R.string.widget_left, now.getDisplayName(Calendar.MONTH, Calendar.LONG, locale)));
        views.setContentDescription(R.id.widget_add, L10n.text(context, R.string.widget_add));
        views.setTextViewText(R.id.widget_amount, amount);
        views.setOnClickPendingIntent(R.id.widget_root, open(context, null, 1));
        views.setOnClickPendingIntent(R.id.widget_add, open(context, MainActivity.SCREEN_EXPENSE, 2));
        manager.updateAppWidget(widget, views);
    }

    private static PendingIntent open(Context context, String screen, int requestCode) {
        Intent intent = new Intent(context, MainActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP)
                .putExtra(MainActivity.EXTRA_SCREEN, screen);
        return PendingIntent.getActivity(context, requestCode, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static String format(double amount, Locale locale) {
        return "₺ " + NumberFormat.getIntegerInstance(locale).format(Math.round(amount));
    }

    /** Ayın ilk anı ve sonraki ayın ilk anı. */
    static long[] monthRange(Calendar now) {
        Calendar c = (Calendar) now.clone();
        c.set(Calendar.DAY_OF_MONTH, 1);
        c.set(Calendar.HOUR_OF_DAY, 0);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        long from = c.getTimeInMillis();
        c.add(Calendar.MONTH, 1);
        return new long[]{from, c.getTimeInMillis()};
    }
}
