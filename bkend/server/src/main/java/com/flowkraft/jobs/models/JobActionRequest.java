package com.flowkraft.jobs.models;

/** The body of {@code PATCH /api/jobs/{jobId}}: the {@code action}, {@code pause} or {@code resume}. */
public record JobActionRequest(String action) {
}
