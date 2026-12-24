package com.sevvalpeker.butcem;

import android.content.Context;
import android.content.SharedPreferences;

/** Telefona özgü ayarlar. Bütçe verisinden ayrıdır ve yedek dosyasına girmez. */
final class AppSettings {
    static final String LOCK = "lock";
    static final String LANGUAGE = "language"; // "tr" ya da "en"
    static final String BACKUP_URI = "backupUri";
    static final String BACKUP_FOLDER = "backupFolder";
    static final String BACKUP_LAST = "backupLast";
    static final String BACKUP_ERROR = "backupError";

    private AppSettings() {
    }

    static SharedPreferences of(Context context) {
        return context.getSharedPreferences("settings", Context.MODE_PRIVATE);
    }
}
