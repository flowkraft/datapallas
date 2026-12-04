package com.flowkraft.jobs.models;

/**
 * The body of {@code POST /api/jobs/resume}: the job file of a paused job ({@code jobFilePath}), and a file to
 * delete once the resumed job has ended ({@code cleanupPath}, optional).
 */
public record JobResumeRequest(String jobFilePath, String cleanupPath) {
}
