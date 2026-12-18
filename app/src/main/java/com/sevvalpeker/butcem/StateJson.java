package com.sevvalpeker.butcem;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Veritabanı satırları ile arayüzün (ve yedek dosyasının) kullandığı JSON arasında çeviri. */
final class StateJson {

    private StateJson() {
    }

    /** Satırları tek bir JSON nesnesine birleştirir. Satırlar tür ve sıraya göre dizilmiş olmalıdır. */
    static String build(List<Record> records) {
        Map<String, StringBuilder> lists = new LinkedHashMap<>();
        StringBuilder out = new StringBuilder("{");
        StringBuilder photo = new StringBuilder();
        for (Record r : records) {
            switch (r.type) {
                case "value":
                    field(out, r.id).append(r.json);
                    break;
                case "photo":
                    photo.append(r.json);
                    break;
                default:
                    StringBuilder list = lists.get(r.type);
                    if (list == null) lists.put(r.type, new StringBuilder(r.json));
                    else list.append(',').append(r.json);
            }
        }
        for (Map.Entry<String, StringBuilder> e : lists.entrySet()) {
            field(out, e.getKey()).append('[').append(e.getValue()).append(']');
        }
        // Fotoğraf base64'tür, kaçış gerektiren karakter içermez (core.js doğrular).
        if (photo.length() > 0) field(out, "bgPhoto").append('"').append(photo).append('"');
        return out.append('}').toString();
    }

    private static StringBuilder field(StringBuilder out, String name) {
        if (out.length() > 1) out.append(',');
        return out.append('"').append(name).append("\":");
    }

    static List<Record> records(JSONArray rows) throws JSONException {
        List<Record> list = new ArrayList<>(rows.length());
        for (int i = 0; i < rows.length(); i++) {
            JSONObject o = rows.getJSONObject(i);
            list.add(Record.of(o.getString("type"), o.getString("id"), o.optInt("pos"),
                    o.optDouble("amount", 0), o.optLong("ts"), o.optString("json")));
        }
        return list;
    }
}
