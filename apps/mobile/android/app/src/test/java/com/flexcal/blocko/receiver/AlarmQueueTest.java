package com.flexcal.blocko.receiver;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.junit.Test;

public class AlarmQueueTest {
    private final AlarmQueue queue = new AlarmQueue();
    private final List<String> posted = new ArrayList<>();

    private void drain(long now) {
        queue.drain(now, (id, time) -> posted.add(id + ":" + time));
    }

    @Test
    public void lockedBootThenUnlockAndLateBroadcastDeliverEachOccurrenceOnce() {
        long now = 2 * AlarmQueue.CATCH_UP_MS;
        List<Long> times = Arrays.asList(1L, now - 1, now + 1, now + 100);
        queue.replace("series", times, 0);
        drain(now);
        assertEquals(Collections.singletonList("series:" + (now - 1)), posted);
        assertEquals(Arrays.asList(now + 1, now + 100), queue.entries.get("series"));
        // Same snapshot arriving again after unlock must not resurrect delivered or obsolete entries.
        queue.replace("series", times, now);
        drain(now);
        drain(now + 1);
        drain(now + 1);
        assertEquals(2, posted.size());
        assertEquals("series:" + (now + 1), posted.get(1));
        assertEquals(Collections.singleton(now + 100), queue.window(now + 1));
    }

    @Test
    public void blockedNotificationsRemainRecoverableWithoutPreventingNextWakeup() {
        queue.replace("event", Arrays.asList(100L, 300L), 0);
        queue.drain(100, (id, at) -> false);
        assertEquals(Collections.singleton(300L), queue.window(100));
        queue.replace("event", Arrays.asList(100L, 300L), 150);
        drain(200);
        drain(300);
        assertEquals(Arrays.asList("event:100", "event:300"), posted);
        assertTrue(queue.entries.isEmpty());
    }

    @Test
    public void editsAndNewPastRemindersDoNotCreateSpuriousCatchUps() {
        queue.replace("moved", Arrays.asList(100L, 200L), 0);
        queue.replace("moved", Collections.singletonList(500L), 100);
        queue.replace("new", Collections.singletonList(100L), 100);
        drain(200);
        assertTrue(posted.isEmpty());
        assertEquals(Collections.singleton(500L), queue.window(200));
    }

    @Test
    public void nativeWindowAdvancesBeyondSixtyAndGroupsEqualTimesWithoutHashCollisions() {
        for (long time = 1; time <= 100; time++) {
            queue.replace("n" + time, Collections.singletonList(time), 0);
        }
        assertEquals("Aa".hashCode(), "BB".hashCode());
        queue.replace("Aa", Collections.singletonList(1L), 0);
        queue.replace("BB", Collections.singletonList(1L), 0);
        assertEquals(60, queue.window(0).size());
        assertFalse(queue.window(0).contains(61L));
        drain(1);
        assertEquals(3, posted.size());
        assertTrue(posted.containsAll(Arrays.asList("Aa:1", "BB:1", "n1:1")));
        assertTrue(queue.window(1).contains(61L));
        drain(100);
        assertEquals(102, posted.size());
        assertTrue(queue.entries.isEmpty());
    }
}
