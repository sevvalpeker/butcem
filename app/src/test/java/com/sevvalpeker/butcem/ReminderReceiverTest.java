package com.sevvalpeker.butcem;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

import java.util.Calendar;

/** Son ödeme gününe kalan gün hesabı (ay uzunlukları ve ay geçişleri). */
public class ReminderReceiverTest {

    private static Calendar date(int year, int month, int day) {
        Calendar c = Calendar.getInstance();
        c.clear();
        c.set(year, month - 1, day, 14, 30);
        return c;
    }

    @Test
    public void sameDay_isZero() {
        assertEquals(0, ReminderReceiver.daysUntil(14, date(2026, 12, 14)));
    }

    @Test
    public void laterThisMonth() {
        assertEquals(17, ReminderReceiver.daysUntil(31, date(2026, 12, 14)));
    }

    @Test
    public void passedDay_rollsToNextMonth_acrossYear() {
        assertEquals(18, ReminderReceiver.daysUntil(1, date(2026, 12, 14)));
    }

    @Test
    public void shortMonth_clampsToLastDay() {
        // Şubat 2027'de 31 yok: ayın son günü (28) esas alınır.
        assertEquals(8, ReminderReceiver.daysUntil(31, date(2027, 2, 20)));
    }

    @Test
    public void passedDay_nextMonthShorter_clamps() {
        // 31 Ocak geçti, sonraki 31'i yok; Şubat'ın son günü 28 Şubat 2027.
        assertEquals(28, ReminderReceiver.daysUntil(30, date(2027, 1, 31)));
    }

    @Test
    public void leapYear() {
        assertEquals(0, ReminderReceiver.daysUntil(31, date(2028, 2, 29)));
    }
}
