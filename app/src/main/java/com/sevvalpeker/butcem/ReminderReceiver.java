package com.sevvalpeker.butcem;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.Locale;

/**
 * Her gün bir kez kredi kartı ve fatura son ödeme tarihlerini kontrol eder,
 * 3 gün veya daha az kalanlar için bildirim gösterir.
 */
public class ReminderReceiver extends BroadcastReceiver {

    static final String CHANNEL_ID = "budget_reminders";
    private static final String PREFS = "reminders";
    private static final String KEY_ITEMS = "items";
    private static final String ACTION_CHECK = "com.sevvalpeker.butcem.CHECK_REMINDERS";
    private static final int NOTIFICATION_ID = 1001;
    private static final int REMIND_DAYS = 3;

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)) {
            scheduleDaily(context);
            return;
        }
        if (ACTION_CHECK.equals(action)) {
            checkAndNotify(context);
        }
    }

    static void createChannel(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID, L10n.text(context, R.string.channel_name), NotificationManager.IMPORTANCE_DEFAULT);
            channel.setDescription(L10n.text(context, R.string.channel_description));
            context.getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
    }

    /** Her gün saat 10:00 civarında kontrol eder (tam saat garanti değildir, pil dostudur). */
    static void scheduleDaily(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent intent = new Intent(context, ReminderReceiver.class).setAction(ACTION_CHECK);
        PendingIntent pi = PendingIntent.getBroadcast(context, 0, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Calendar next = Calendar.getInstance();
        next.set(Calendar.HOUR_OF_DAY, 10);
        next.set(Calendar.MINUTE, 0);
        next.set(Calendar.SECOND, 0);
        next.set(Calendar.MILLISECOND, 0);
        if (next.getTimeInMillis() <= System.currentTimeMillis()) next.add(Calendar.DAY_OF_MONTH, 1);

        am.setInexactRepeating(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(),
                AlarmManager.INTERVAL_DAY, pi);
    }

    static void saveReminders(Context context, String json) {
        prefs(context).edit().putString(KEY_ITEMS, json).apply();
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static void checkAndNotify(Context context) {
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context,
                Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return;
        }
        List<String> lines = new ArrayList<>();
        Calendar today = Calendar.getInstance();
        String thisMonth = String.format(Locale.US, "%04d-%02d",
                today.get(Calendar.YEAR), today.get(Calendar.MONTH) + 1);
        try {
            JSONArray items = new JSONArray(prefs(context).getString(KEY_ITEMS, "[]"));
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.getJSONObject(i);
                if (thisMonth.equals(item.optString("paidMonth"))) continue;
                int days = daysUntil(item.optInt("dueDay", 15), today);
                if (days > REMIND_DAYS) continue;
                String name = item.optString("name");
                boolean card = "cc".equals(item.optString("kind"));
                lines.add(days == 0
                        ? L10n.text(context, card ? R.string.card_due_today : R.string.bill_due_today, name)
                        : L10n.days(context, card ? R.plurals.card_due : R.plurals.bill_due, days, name));
            }
        } catch (Exception ignored) {
            return;
        }
        if (lines.isEmpty()) return;

        Intent open = new Intent(context, MainActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(context, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        NotificationCompat.InboxStyle style = new NotificationCompat.InboxStyle();
        for (String line : lines) style.addLine(line);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(L10n.text(context, R.string.upcoming_payments))
                .setContentText(lines.get(0) + (lines.size() > 1 ? " (+" + (lines.size() - 1) + ")" : ""))
                .setStyle(style)
                .setContentIntent(contentIntent)
                .setAutoCancel(true);
        try {
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, builder.build());
        } catch (SecurityException ignored) {
        }
    }

    /** Ayın {@code dueDay}. gününe kalan gün; ay kısaysa ayın son gününe çekilir. */
    static int daysUntil(int dueDay, Calendar now) {
        Calendar today = (Calendar) now.clone();
        today.set(Calendar.HOUR_OF_DAY, 0);
        today.set(Calendar.MINUTE, 0);
        today.set(Calendar.SECOND, 0);
        today.set(Calendar.MILLISECOND, 0);

        Calendar due = (Calendar) today.clone();
        due.set(Calendar.DAY_OF_MONTH, Math.min(dueDay, due.getActualMaximum(Calendar.DAY_OF_MONTH)));
        if (due.before(today)) {
            due.set(Calendar.DAY_OF_MONTH, 1);
            due.add(Calendar.MONTH, 1);
            due.set(Calendar.DAY_OF_MONTH, Math.min(dueDay, due.getActualMaximum(Calendar.DAY_OF_MONTH)));
        }
        long diff = due.getTimeInMillis() - today.getTimeInMillis();
        return (int) Math.round(diff / 86_400_000.0);
    }
}
