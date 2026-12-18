package com.sevvalpeker.butcem;

import android.content.Context;

import androidx.room.Database;
import androidx.room.Room;
import androidx.room.RoomDatabase;

@Database(entities = Record.class, version = 1)
public abstract class BudgetDatabase extends RoomDatabase {

    private static volatile BudgetDatabase instance;

    abstract RecordDao records();

    static BudgetDatabase get(Context context) {
        if (instance == null) {
            synchronized (BudgetDatabase.class) {
                if (instance == null) {
                    instance = Room.databaseBuilder(context.getApplicationContext(),
                            BudgetDatabase.class, "butcem.db").build();
                }
            }
        }
        return instance;
    }
}
