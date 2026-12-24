package com.sevvalpeker.butcem;

import android.content.Context;
import android.content.res.Configuration;

import java.util.Locale;

/** Telefonun değil, uygulamada seçilen dilin metinlerini verir (bildirim, widget ve sistem mesajları için). */
final class L10n {

    private L10n() {
    }

    static Locale locale(Context context) {
        boolean english = "en".equals(AppSettings.of(context).getString(AppSettings.LANGUAGE, "tr"));
        return english ? Locale.UK : new Locale("tr", "TR");
    }

    static String text(Context context, int id, Object... args) {
        Configuration config = new Configuration(context.getResources().getConfiguration());
        config.setLocale(locale(context));
        return context.createConfigurationContext(config).getString(id, args);
    }

    static String days(Context context, int id, int days, String name) {
        Configuration config = new Configuration(context.getResources().getConfiguration());
        config.setLocale(locale(context));
        return context.createConfigurationContext(config).getResources().getQuantityString(id, days, name, days);
    }
}
