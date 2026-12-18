package com.sevvalpeker.butcem;

import androidx.room.Dao;
import androidx.room.Insert;
import androidx.room.OnConflictStrategy;
import androidx.room.Query;
import androidx.room.Transaction;

import java.util.List;

@Dao
public abstract class RecordDao {

    @Query("SELECT * FROM records ORDER BY type, pos, ts, id")
    abstract List<Record> all();

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    abstract void put(List<Record> records);

    @Query("DELETE FROM records WHERE type = :type AND id = :id")
    abstract void delete(String type, String id);

    /** Değişiklikleri tek seferde uygular: ya hepsi yazılır ya hiçbiri. */
    @Transaction
    void apply(List<Record> put, List<Record> delete) {
        for (Record r : delete) delete(r.type, r.id);
        put(put);
    }

    /** Ayın kalanı: gelir - harcama - kart taksitleri - faturalar (Özet ekranındaki "Bu ay kalan" ile aynı). */
    @Query("SELECT COALESCE(SUM(CASE WHEN type = 'incomes' THEN amount ELSE -amount END), 0) FROM records "
            + "WHERE (type IN ('incomes', 'expenses') AND ts >= :from AND ts < :to) OR type IN ('creditCards', 'bills')")
    abstract double remaining(long from, long to);
}
