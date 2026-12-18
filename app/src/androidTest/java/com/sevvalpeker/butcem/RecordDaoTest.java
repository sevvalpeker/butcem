package com.sevvalpeker.butcem;

import static org.junit.Assert.assertEquals;

import androidx.room.Room;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.util.Arrays;
import java.util.Collections;

/** Cihazda çalışır; gerçek veriye dokunmamak için bellekteki bir veritabanını kullanır. */
@RunWith(AndroidJUnit4.class)
public class RecordDaoTest {
    private BudgetDatabase db;

    @Before
    public void open() {
        db = Room.inMemoryDatabaseBuilder(InstrumentationRegistry.getInstrumentation().getTargetContext(),
                BudgetDatabase.class).build();
    }

    @After
    public void close() {
        db.close();
    }

    @Test
    public void apply_replacesAndDeletes() {
        RecordDao dao = db.records();
        dao.apply(Arrays.asList(
                Record.of("bills", "b", 1, 10, 0, "{\"id\":\"b\"}"),
                Record.of("bills", "a", 0, 10, 0, "{\"id\":\"a\"}"),
                Record.of("value", "theme", 0, 0, 0, "\"dark\"")), Collections.emptyList());
        assertEquals("{\"theme\":\"dark\",\"bills\":[{\"id\":\"a\"},{\"id\":\"b\"}]}", StateJson.build(dao.all()));

        dao.apply(Collections.singletonList(Record.of("value", "theme", 0, 0, 0, "\"light\"")),
                Collections.singletonList(Record.of("bills", "a", 0, 0, 0, "")));
        assertEquals("{\"theme\":\"light\",\"bills\":[{\"id\":\"b\"}]}", StateJson.build(dao.all()));
    }

    @Test
    public void remaining_countsOnlyTheMonth() {
        RecordDao dao = db.records();
        assertEquals(0, dao.remaining(0, 100), 0);
        dao.put(Arrays.asList(
                Record.of("incomes", "1", 0, 1000, 50, "{}"),
                Record.of("expenses", "1", 0, 300, 99, "{}"),
                Record.of("expenses", "2", 0, 500, 100, "{}"), // sonraki ay
                Record.of("creditCards", "1", 0, 100, 0, "{}"),
                Record.of("bills", "1", 0, 50, 0, "{}"),
                Record.of("recurring", "1", 0, 999, 0, "{}")));
        assertEquals(550, dao.remaining(0, 100), 0.001);
    }
}
