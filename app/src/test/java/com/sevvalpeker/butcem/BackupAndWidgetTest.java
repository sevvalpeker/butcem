package com.sevvalpeker.butcem;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

public class BackupAndWidgetTest {

    @Test
    public void expired_keepsNewestEight() {
        List<String> names = new ArrayList<>();
        for (int day = 10; day < 20; day++) names.add("butcem_otomatik_2026-12-" + day + ".json");
        Collections.shuffle(names);
        assertEquals(Arrays.asList("butcem_otomatik_2026-12-10.json", "butcem_otomatik_2026-12-11.json"),
                BackupWorker.expired(names));
        assertEquals(Collections.emptyList(), BackupWorker.expired(names.subList(0, 3)));
    }

    @Test
    public void build_emptyDatabase_isEmptyObject() {
        assertEquals("{}", StateJson.build(Collections.emptyList()));
    }

    @Test
    public void build_joinsListsValuesAndPhotoParts() {
        assertEquals("{\"assets\":{\"tl\":5},\"expenses\":[{\"a\":1},{\"a\":2}],\"bgPhoto\":\"data:AB\"}",
                StateJson.build(Arrays.asList(
                        Record.of("expenses", "1", 0, 0, 0, "{\"a\":1}"),
                        Record.of("expenses", "2", 0, 0, 0, "{\"a\":2}"),
                        Record.of("photo", "0", 0, 0, 0, "data:A"),
                        Record.of("photo", "1", 1, 0, 0, "B"),
                        Record.of("value", "assets", 0, 0, 0, "{\"tl\":5}"))));
    }

    @Test
    public void monthRange_crossesYear() {
        Calendar c = Calendar.getInstance();
        c.clear();
        c.set(2026, Calendar.DECEMBER, 31, 23, 59);
        long[] range = BudgetWidget.monthRange(c);
        c.clear();
        c.set(2026, Calendar.DECEMBER, 1);
        assertEquals(c.getTimeInMillis(), range[0]);
        c.clear();
        c.set(2027, Calendar.JANUARY, 1);
        assertEquals(c.getTimeInMillis(), range[1]);
    }

    @Test
    public void format_matchesTheApp() {
        Locale tr = new Locale("tr", "TR");
        assertEquals("₺ 12.346", BudgetWidget.format(12345.6, tr));
        assertEquals("₺ -500", BudgetWidget.format(-500, tr));
        assertEquals("₺ 12,346", BudgetWidget.format(12345.6, Locale.UK));
    }
}
