package com.flowkraft.jobs.services;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import com.flowkraft.jobs.models.JobRecord;

/**
 * In-memory job registry. Bounded to MAX_JOBS most-recent entries.
 * Per C9 design: in-memory is intentional for the current single-user scale.
 */
@Service
public class JobStore {

    private static final int MAX_JOBS = 100;

    private final ConcurrentHashMap<String, JobRecord> records = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, SseEmitter> emitters = new ConcurrentHashMap<>();
    private final Deque<String> insertionOrder = new LinkedList<>();

    public JobRecord create(String type, Map<String, Object> params, @Nullable String jobSignalBaseName) {
        String id = UUID.randomUUID().toString();
        JobRecord rec = new JobRecord(id, type, params, jobSignalBaseName);
        synchronized (insertionOrder) {
            records.put(id, rec);
            insertionOrder.addLast(id);
            while (insertionOrder.size() > MAX_JOBS) {
                String oldest = insertionOrder.removeFirst();
                records.remove(oldest);
                SseEmitter old = emitters.remove(oldest);
                if (old != null) { try { old.complete(); } catch (Exception ignored) {} }
            }
        }
        return rec;
    }

    public Optional<JobRecord> find(String id) {
        return Optional.ofNullable(records.get(id));
    }

    /** Returns up to {@code limit} most-recent records, optionally filtered by status. */
    public List<JobRecord> list(String statusFilter, int limit) {
        List<JobRecord> result = new ArrayList<>();
        synchronized (insertionOrder) {
            String[] ids = insertionOrder.toArray(new String[0]);
            for (int i = ids.length - 1; i >= 0 && result.size() < limit; i--) {
                JobRecord r = records.get(ids[i]);
                if (r == null) continue;
                if (statusFilter == null || statusFilter.equals(r.status)) result.add(r);
            }
        }
        return result;
    }

    /**
     * Sets a job's status (running, paused) and sends it to the job's SSE stream. A job that has ended
     * (done, failed, cancelled) keeps its end: a resume or a pause that comes after it changes nothing.
     */
    public void updateStatus(String id, String newStatus) {
        change(id, newStatus, false);
    }

    /**
     * Ends a run of the engine with {@code done} or {@code failed}. A job paused or cancelled while it ran
     * keeps that status: the engine stops normally when it sees the signal file, and that stop is not the
     * job's end.
     */
    public void finish(String id, String outcome) {
        change(id, outcome, true);
    }

    /** Cancels a job: its status becomes {@code cancelled}, its end. */
    public void cancel(String id) {
        change(id, "cancelled", false);
    }

    private void change(String id, String newStatus, boolean keepPause) {
        JobRecord rec = records.get(id);
        if (rec == null) return;
        synchronized (rec) {
            if (rec.isEnded() || (keepPause && "paused".equals(rec.status))) return;
            rec.status = newStatus;
            if (rec.isEnded()) rec.completedAt = Instant.now();
        }
        SseEmitter emitter = emitters.get(id);
        if (emitter != null) {
            try {
                emitter.send(SseEmitter.event().name("status").data(Map.of("status", newStatus, "jobId", id)));
                if (rec.isEnded()) {
                    emitter.complete();
                    emitters.remove(id);
                }
            } catch (Exception ignored) {}
        }
    }

    /** Create and register a new SSE emitter for a job that is still running. */
    public SseEmitter createEmitter(String id) {
        SseEmitter emitter = new SseEmitter(10L * 60 * 1000); // 10-min timeout
        emitter.onCompletion(() -> emitters.remove(id));
        emitter.onTimeout(() -> emitters.remove(id));
        emitter.onError(e -> emitters.remove(id));
        emitters.put(id, emitter);
        return emitter;
    }

    @Nullable
    public SseEmitter getEmitter(String id) {
        return emitters.get(id);
    }
}
