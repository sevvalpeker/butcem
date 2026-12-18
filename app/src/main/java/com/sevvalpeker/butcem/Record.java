package com.sevvalpeker.butcem;

import androidx.annotation.NonNull;
import androidx.room.Entity;
import androidx.room.Index;

/**
 * Uygulama verisinin bir satırı: bir harcama, kart, fatura, hedef ya da tek bir ayar.
 * Ayrıntılar JSON olarak tutulur; toplam alınan alanlar (tutar ve tarih) ayrı sütundadır.
 */
@Entity(tableName = "records", primaryKeys = {"type", "id"}, indices = @Index({"type", "ts"}))
public class Record {
    @NonNull public String type = "";
    @NonNull public String id = "";
    public int pos;
    public double amount;
    public long ts;
    @NonNull public String json = "";

    static Record of(String type, String id, int pos, double amount, long ts, String json) {
        Record r = new Record();
        r.type = type;
        r.id = id;
        r.pos = pos;
        r.amount = amount;
        r.ts = ts;
        r.json = json;
        return r;
    }
}
