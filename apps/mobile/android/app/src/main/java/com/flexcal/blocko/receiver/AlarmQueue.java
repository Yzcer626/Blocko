package com.flexcal.blocko.receiver;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

/** The durable queue is per reminder; AlarmManager only needs one wakeup per distinct time. */
final class AlarmQueue {
    static final int WINDOW = 60;
    static final long CATCH_UP_MS = 60 * 60 * 1000L;
    final Map<String, List<Long>> entries = new HashMap<>();

    interface Delivery {
        boolean post(String id, long time);
    }

    // A foreground snapshot may include recently elapsed times. Only recover them if the
    // previous queue still owned them (never invent a missed reminder or replay one).
    void replace(String id, List<Long> times, long snapshotAt) {
        List<Long> previous = entries.get(id);
        List<Long> pending = new ArrayList<>();
        for (long time : times) {
            if (time > snapshotAt || (previous != null && previous.contains(time))) pending.add(time);
        }
        if (pending.isEmpty()) entries.remove(id);
        else entries.put(id, pending);
    }

    void drain(long now, Delivery delivery) {
        for (Map.Entry<String, List<Long>> entry : entries.entrySet()) {
            // A denied permission or a failed notify must not consume an otherwise valid
            // reminder. A later permission grant/refresh can still deliver it within the grace period.
            entry.getValue().removeIf(time -> time <= now &&
                (now - time > CATCH_UP_MS || delivery.post(entry.getKey(), time)));
        }
        entries.values().removeIf(List::isEmpty);
    }

    Set<Long> window(long now) {
        TreeSet<Long> times = new TreeSet<>();
        for (List<Long> series : entries.values()) {
            for (long time : series) {
                if (time <= now) continue;
                if (times.size() == WINDOW && time >= times.last()) break;
                times.add(time);
                if (times.size() > WINDOW) times.pollLast();
            }
        }
        return times;
    }
}
