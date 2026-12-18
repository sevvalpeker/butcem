package com.sevvalpeker.butcem;

import android.content.ContentResolver;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;

import androidx.annotation.NonNull;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import java.io.FileNotFoundException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.TimeUnit;

/** Verileri haftada bir, kullanıcının seçtiği klasöre JSON olarak yedekler. */
public class BackupWorker extends Worker {

    private static final String WEEKLY = "weekly-backup";
    private static final String NOW = "backup-now";
    private static final String NAME_PATTERN = "butcem_otomatik_\\d{4}-\\d{2}-\\d{2}\\.json";
    static final int KEEP = 8;

    public BackupWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    /** Haftalık yedeği kurar; ilk yedek hemen alınır. */
    static void schedule(Context context) {
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(WEEKLY,
                ExistingPeriodicWorkPolicy.CANCEL_AND_REENQUEUE,
                new PeriodicWorkRequest.Builder(BackupWorker.class, 7, TimeUnit.DAYS).build());
    }

    static void runNow(Context context) {
        WorkManager.getInstance(context).enqueueUniqueWork(NOW, ExistingWorkPolicy.KEEP,
                new OneTimeWorkRequest.Builder(BackupWorker.class).build());
    }

    static void cancel(Context context) {
        WorkManager.getInstance(context).cancelUniqueWork(WEEKLY);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context context = getApplicationContext();
        String folder = AppSettings.of(context).getString(AppSettings.BACKUP_URI, null);
        if (folder == null) return Result.success();
        String error = null;
        try {
            List<Record> records = BudgetDatabase.get(context).records().all();
            if (records.isEmpty()) return Result.success();
            writeBackup(context.getContentResolver(), Uri.parse(folder), StateJson.build(records));
        } catch (SecurityException | FileNotFoundException | IllegalArgumentException e) {
            error = "Klasöre erişilemiyor, yeniden seçin.";
        } catch (Exception e) {
            error = "Dosya yazılamadı.";
        }
        AppSettings.of(context).edit()
                .putLong(AppSettings.BACKUP_LAST, error == null ? System.currentTimeMillis()
                        : AppSettings.of(context).getLong(AppSettings.BACKUP_LAST, 0))
                .putString(AppSettings.BACKUP_ERROR, error)
                .apply();
        return error == null ? Result.success() : Result.failure();
    }

    private static void writeBackup(ContentResolver resolver, Uri tree, String json) throws Exception {
        String name = "butcem_otomatik_" + new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date()) + ".json";
        Map<String, Uri> backups = listBackups(resolver, tree);
        Uri target = backups.get(name);
        if (target == null) {
            Uri dir = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
            target = DocumentsContract.createDocument(resolver, dir, "application/json", name);
            if (target == null) throw new FileNotFoundException(name);
            backups.put(name, target);
        }
        try (OutputStream out = resolver.openOutputStream(target, "wt")) {
            if (out == null) throw new FileNotFoundException(name);
            out.write(json.getBytes(StandardCharsets.UTF_8));
        }
        for (String old : expired(backups.keySet())) {
            try {
                DocumentsContract.deleteDocument(resolver, backups.get(old));
            } catch (Exception ignored) {
                // Eski yedeğin silinememesi yeni yedeği geçersiz kılmaz.
            }
        }
    }

    /** Klasördeki, bu uygulamanın otomatik yedek adını taşıyan dosyalar. Başka dosyalara dokunulmaz. */
    private static Map<String, Uri> listBackups(ContentResolver resolver, Uri tree) throws FileNotFoundException {
        Map<String, Uri> found = new TreeMap<>();
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        try (Cursor c = resolver.query(children,
                new String[]{Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
            if (c == null) throw new FileNotFoundException(tree.toString());
            while (c.moveToNext()) {
                String name = c.getString(1);
                if (name != null && name.matches(NAME_PATTERN)) {
                    found.put(name, DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0)));
                }
            }
        }
        return found;
    }

    /** Son {@link #KEEP} yedek dışındakiler. Adlar tarih içerdiği için ada göre sıralamak yeterlidir. */
    static List<String> expired(Collection<String> names) {
        List<String> sorted = new ArrayList<>(names);
        Collections.sort(sorted);
        return sorted.subList(0, Math.max(0, sorted.size() - KEEP));
    }
}
