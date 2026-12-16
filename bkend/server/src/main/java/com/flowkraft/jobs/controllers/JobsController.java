package com.flowkraft.jobs.controllers;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

import jakarta.validation.constraints.NotNull;

import org.apache.commons.io.FileUtils;
import org.apache.commons.io.FilenameUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.lang.Nullable;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import com.flowkraft.common.ApiAreas;
import com.flowkraft.common.AppPaths;
import com.flowkraft.iam.limits.ReportAccess;
import com.sourcekraft.documentburster.job.JobUtils;
import com.sourcekraft.documentburster.job.model.JobProgressDetails;
import com.flowkraft.jobs.models.JobActionRequest;
import com.flowkraft.jobs.models.JobRecord;
import com.flowkraft.jobs.models.JobRequest;
import com.flowkraft.jobs.models.JobResumeRequest;
import com.flowkraft.jobs.services.ParamRowsCsv;
import com.sourcekraft.documentburster.utils.ReportSettingsFiles;
import com.sourcekraft.documentburster.utils.Utils;
import com.flowkraft.jobs.services.JobExecutionService;
import com.flowkraft.jobs.services.JobStore;
import com.flowkraft.jobs.services.JobsService;

import reactor.core.publisher.Mono;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * Running work and looking at what it produced — the whole of a {@code JOB_OPERATOR}'s job.
 *
 * <p>Stated once for the class rather than per method. Cancelling a job, clearing quarantine and
 * deleting a resume file are as much a part of operating as submitting one, and annotating only the
 * submit left every one of them open to anyone who could sign in.
 */
@RestController
@RequestMapping(value = "/api/jobs", produces = MediaType.APPLICATION_JSON_VALUE, consumes = MediaType.APPLICATION_JSON_VALUE)
@PreAuthorize("hasRole('JOB_OPERATOR')")
@Tag(name = ApiAreas.JOBS)
public class JobsController {

	private static final Logger log = LoggerFactory.getLogger(JobsController.class);

	@Autowired
	JobsService jobsService;

	@Autowired
	JobExecutionService jobExecutionService;

	@Autowired
	JobStore jobStore;

	/**
	 * Layer 1, asked here and not in the engine: jobs run in-process on job-executor threads and
	 * {@code SecurityContextHolder} is thread-local, so this is the last point that still knows who
	 * asked. It is also the point before a job record, a log file or a partial output exists.
	 */
	@Autowired
	ReportAccess reportAccess;

	// ── Async job dispatch ─────────────────────────────────────────────────────

	/**
	 * POST /api/jobs — runs a job: {@link JobRequest} names its type and what it reads.
	 * Returns 202 Accepted + Location: /api/jobs/{jobId} + body { jobId, status }.
	 */
	@PreAuthorize("hasRole('JOB_OPERATOR')")
	@Operation(summary = "Starts a job and answers its id at once")
	@PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
	public ResponseEntity<Map<String, Object>> submitJob(@RequestBody JobRequest request) throws Exception {
		String type = request.type();
		if (isBlank(type)) {
			return ResponseEntity.badRequest().body(Map.of("error", "type is required"));
		}

		List<String> args = new ArrayList<>();
		String jobSignalBaseName;

		// The report this job would run, in both the forms the check accepts: an id when the request
		// carried one, and the settings file the engine will actually read. burst and merge can both
		// arrive with no reportId at all, which is why the file is tracked and not only the id.
		String reportId = request.reportId();
		String settingsPath = null;

		// A merge's list of files, written once the check below has passed (the engine deletes it).
		String mergeListFile = null;

		// A generate's rows of values (paramRows), written once the check below has passed; deleted when the job ends.
		String paramRowsFile = null;

		switch (type) {
			case "burst": {
				String inputFile = request.inputFile();
				if (isBlank(inputFile))
					return ResponseEntity.badRequest().body(Map.of("error", "inputFile is required for burst"));
				args.add("job"); args.add("burst"); args.add(resolveFilePath(inputFile));
				// No --report-id: the engine falls back to config/burst/settings.xml, so that is the
				// report being run and that is the file layer 1 has to look at.
				settingsPath = settingsArgs(args, reportId);
				addQaArgs(args, request);
				jobSignalBaseName = FilenameUtils.getBaseName(inputFile);
				break;
			}
			case "generate": {
				if (isBlank(reportId))
					return ResponseEntity.badRequest().body(Map.of("error", "reportId is required for generate"));
				settingsPath = resolveSettingsPath(reportId);
				args.add("job"); args.add("generate"); args.add("--report-id"); args.add(reportId);
				String input = request.input();
				if (!isBlank(input)) {
					args.add(input.contains("/") || input.contains("\\") ? resolveFilePath(input) : input);
				} else {
					args.add(reportId);
				}
				addParamArgs(args, request);
				if (request.paramRows() != null && !request.paramRows().isEmpty()) {
					paramRowsFile = ParamRowsCsv.newTempFile().toString();
					args.add("--param-rows"); args.add(paramRowsFile);
				}
				addQaArgs(args, request);
				jobSignalBaseName = reportId;
				break;
			}
			case "merge": {
				List<String> files = request.files();
				if (files == null || files.isEmpty())
					return ResponseEntity.badRequest().body(Map.of("error", "files is required for merge"));
				mergeListFile = Utils.resolvePathAgainstPortableDir("temp/merge-files-" + UUID.randomUUID());
				args.add("job"); args.add("merge"); args.add(mergeListFile);
				String outputName = request.outputName();
				if (!isBlank(outputName)) { args.add("-o"); args.add(outputName); }
				// A merge that does not burst runs no report: there is nothing to check and nothing
				// to refuse.
				if (Boolean.TRUE.equals(request.burst())) {
					args.add("-b");
					settingsPath = settingsArgs(args, reportId);
				}
				jobSignalBaseName = FilenameUtils.getBaseName(mergeListFile);
				break;
			}
			default:
				return ResponseEntity.badRequest().body(Map.of("error", "Unknown job type: " + type));
		}

		// Before jobStore.create, deliberately: a refusal must leave no job record, no log and no
		// partial output behind — "it failed in the middle" is what this check exists to prevent.
		if (settingsPath != null)
			reportAccess.assertSettingsFileRunnable(reportId, settingsPath);

		if (mergeListFile != null) {
			Files.createDirectories(Path.of(mergeListFile).getParent());
			Files.writeString(Path.of(mergeListFile),
					request.files().stream().map(this::resolveFilePath).collect(Collectors.joining("\n")));
		}

		Runnable onComplete = null;
		if (paramRowsFile != null) {
			Path rows = Path.of(paramRowsFile);
			Files.createDirectories(rows.getParent());
			Files.writeString(rows, ParamRowsCsv.of(request.paramRows()), StandardCharsets.UTF_8);
			onComplete = () -> FileUtils.deleteQuietly(rows.toFile());
		}

		JobRecord job = jobStore.create(type, Map.of("type", type), jobSignalBaseName);
		jobExecutionService.executeTracked(args.toArray(new String[0]), job.id, jobStore, onComplete);
		log.info("Dispatched {} job id={}", type, job.id);
		return accepted(job);
	}

	// ── Job resource endpoints ─────────────────────────────────────────────────

	/** GET /api/jobs — list recent jobs, replacing GET /api/jobs/stats. */
	@Operation(summary = "The recent jobs")
	@GetMapping(consumes = MediaType.ALL_VALUE)
	public ResponseEntity<List<Map<String, Object>>> listJobs(
			@RequestParam(required = false) String status,
			@RequestParam(defaultValue = "20") int limit) {
		List<Map<String, Object>> out = jobStore.list(status, limit).stream()
				.map(JobRecord::toMap).toList();
		return ResponseEntity.ok(out);
	}

	/** GET /api/jobs/{jobId} — status of a single job: a submitted one, a resume, a polled file or a seed run. */
	@Operation(summary = "One job's status")
	@GetMapping(value = "/{jobId}", consumes = MediaType.ALL_VALUE)
	public ResponseEntity<Map<String, Object>> getJob(@PathVariable String jobId) {
		return jobStore.find(jobId)
				.map(rec -> ResponseEntity.ok(rec.toMap()))
				.orElse(ResponseEntity.notFound().<Map<String, Object>>build());
	}

	/** GET /api/jobs/{jobId}/logs — SSE stream of status events for a job. */
	@Operation(summary = "One job's status events, as server-sent events")
	@GetMapping(value = "/{jobId}/logs", produces = MediaType.TEXT_EVENT_STREAM_VALUE, consumes = MediaType.ALL_VALUE)
	public SseEmitter getJobLogs(@PathVariable String jobId) {
		Optional<JobRecord> optRec = jobStore.find(jobId);
		if (optRec.isEmpty()) {
			SseEmitter dead = new SseEmitter(0L);
			try {
				dead.send(SseEmitter.event().name("error").data(Map.of("error", "Unknown jobId: " + jobId)));
				dead.complete();
			} catch (Exception ignored) {}
			return dead;
		}
		JobRecord job = optRec.get();
		if (job.isEnded()) {
			SseEmitter terminal = new SseEmitter(0L);
			try {
				terminal.send(SseEmitter.event().name("status").data(Map.of("status", job.status, "jobId", jobId)));
				terminal.complete();
			} catch (Exception ignored) {}
			return terminal;
		}
		SseEmitter existing = jobStore.getEmitter(jobId);
		return existing != null ? existing : jobStore.createEmitter(jobId);
	}

	/** DELETE /api/jobs/{jobId} — cancel a job: its status becomes cancelled. A job that has ended stays as it is. */
	@Operation(summary = "Cancels a job")
	@DeleteMapping(value = "/{jobId}", consumes = MediaType.ALL_VALUE)
	public ResponseEntity<Void> cancelJob(@PathVariable String jobId) {
		Optional<JobRecord> optRec = jobStore.find(jobId);
		if (optRec.isEmpty()) {
			return ResponseEntity.notFound().build();
		}
		JobRecord rec = optRec.get();
		if (!rec.isEnded()) {
			signal(rec, ".cancel");
			jobStore.cancel(jobId);
		}
		return ResponseEntity.noContent().build();
	}

	/**
	 * PATCH /api/jobs/{jobId} — pause or resume a job. Body: { action: "pause"|"resume" }. Only a paused job
	 * resumes (409 otherwise); the resume runs as the same job, which reaches done or failed when it ends.
	 */
	@Operation(summary = "Pauses or resumes a job")
	@PatchMapping(value = "/{jobId}", consumes = MediaType.APPLICATION_JSON_VALUE)
	public ResponseEntity<Map<String, Object>> patchJob(
			@PathVariable String jobId,
			@RequestBody JobActionRequest body) {
		String action = body.action();
		Optional<JobRecord> optRec = jobStore.find(jobId);
		if (optRec.isEmpty()) {
			return ResponseEntity.notFound().build();
		}
		JobRecord rec = optRec.get();
		switch (String.valueOf(action)) {
			case "pause":
				if (!rec.isEnded()) {
					signal(rec, ".pause");
					jobStore.updateStatus(jobId, "paused");
				}
				break;
			case "resume":
				final String jobFilePath = rec.activeJobFilePath;
				if (!"paused".equals(rec.status) || isBlank(jobFilePath)) {
					return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error",
							"Only a paused job with a job file resumes; this one is " + rec.status));
				}
				jobExecutionService.executeTracked(new String[] { "job", "resume", jobFilePath }, jobId, jobStore,
						() -> deleteFile(jobFilePath));
				break;
			default:
				return ResponseEntity.badRequest().body(Map.of("error", "Unknown action: " + action));
		}
		return ResponseEntity.ok(rec.toMap());
	}

	/**
	 * POST /api/jobs/resume — resume a previously-paused burst job from its
	 * on-disk .progress file. Distinct from {@code PATCH /jobs/{jobId}} because
	 * resume operates on a file path (the JobRecord may no longer be in
	 * memory — e.g. across app restarts) while pause/cancel act on the
	 * in-memory active job by id.
	 *
	 * The resume is a job of its own: 202 Accepted + Location: /api/jobs/{jobId} + body { jobId, status },
	 * as POST /api/jobs answers. The worker runs in-process with CLI args ["job", "resume", jobFilePath];
	 * cleanupPath, when given, is deleted once it has ended.
	 */
	@Operation(summary = "Resumes a paused job from its job file")
	@PostMapping("/resume")
	public ResponseEntity<Map<String, Object>> resumeFromDisk(@RequestBody @NotNull JobResumeRequest body) {
		String jobFilePath = body.jobFilePath();
		String cleanupPath = body.cleanupPath();
		log.info("POST /api/jobs/resume jobFilePath={} cleanupPath={}", jobFilePath, cleanupPath);
		if (isBlank(jobFilePath)) {
			return ResponseEntity.badRequest().body(Map.of("error", "jobFilePath is required"));
		}

		// Resume is the fourth door that makes the engine run a report, and the only one that names
		// no report at all. The .progress file knows: AbstractBurster writes the settings file it ran
		// with into configurationFilePath, and CliJob reads it back on resume. A progress file that
		// cannot be read, or that names no configuration, is a refusal for a limited caller and is
		// left exactly as it was for everybody else.
		if (reportAccess.isLimited())
			reportAccess.assertSettingsFileRunnable(null, configurationFileOfResumedJob(jobFilePath));

		JobRecord job = jobStore.create("resume", Map.of("jobFilePath", jobFilePath),
				FilenameUtils.getBaseName(jobFilePath));
		jobExecutionService.executeTracked(new String[] { "job", "resume", jobFilePath }, job.id, jobStore, () -> {
			if (!isBlank(cleanupPath))
				deleteFile(cleanupPath);
		});
		return accepted(job);
	}

	// ── Housekeeping endpoints (scope boundary — these are NOT touched by C9) ──

	/** DELETE /api/jobs/quarantine — clear quarantined files. */
	@Operation(summary = "Clears the quarantined files")
	@DeleteMapping(value = "/quarantine", consumes = MediaType.ALL_VALUE)
	public Mono<ResponseEntity<Void>> clearQuarantinedFiles() throws Exception {
		FileUtils.cleanDirectory(new File(AppPaths.QUARANTINE_DIR_PATH));
		return Mono.just(new ResponseEntity<>(HttpStatus.OK));
	}

	/** DELETE /api/jobs/temp/{folderName} — clear temp folder for a completed job. */
	@Operation(summary = "Clears the temporary folder of an ended job")
	@DeleteMapping("/temp/{folderName}")
	public Mono<ResponseEntity<Void>> clearTempFiles(@PathVariable String folderName) throws Exception {
		long activeJobs = jobsService.fetchStats().count();
		if (activeJobs == 0)
			FileUtils.deleteQuietly(new File(AppPaths.JOBS_DIR_PATH + "/" + folderName));
		return Mono.just(new ResponseEntity<>(HttpStatus.OK));
	}

	/**
	 * DELETE /api/jobs/resume-file — remove a resume-pending job file.
	 * Used by the Angular "Clear this job" action for pre-C9 paused jobs
	 * that have no UUID in JobStore.
	 */
	@Operation(summary = "Removes the job file of a paused job that has no job id")
	@DeleteMapping(value = "/resume-file", consumes = MediaType.ALL_VALUE)
	public ResponseEntity<Void> clearResumeFile(@RequestParam String path) {
		try {
			FileUtils.deleteQuietly(new File(Utils.resolvePathAgainstPortableDir(path)));
		} catch (Exception e) {
			log.warn("Could not delete resume file {}: {}", path, e.getMessage());
		}
		return ResponseEntity.noContent().build();
	}

	// ── Private helpers ────────────────────────────────────────────────────────

	private void addQaArgs(List<String> args, JobRequest request) {
		if (Boolean.TRUE.equals(request.testAll())) {
			args.add("-ta");
		} else if (request.testList() != null) {
			args.add("-tl");
			args.add(request.testList());
		} else if (request.testRandom() != null) {
			args.add("-tr");
			args.add(String.valueOf(request.testRandom()));
		}
	}

	private void addParamArgs(List<String> args, JobRequest request) {
		if (request.params() != null) {
			for (Map.Entry<String, Object> entry : request.params().entrySet()) {
				args.add("-p");
				args.add(entry.getKey() + "=" + entry.getValue());
			}
		}
	}

	/**
	 * Adds {@code --report-id <reportId>} for a report a burst runs and answers the settings file the engine
	 * will read: the report's, or config/burst/settings.xml when there is no reportId (then nothing is added).
	 */
	private String settingsArgs(List<String> args, String reportId) {
		if (isBlank(reportId))
			return Utils.resolvePathAgainstPortableDir("config/burst/settings.xml");
		args.add("--report-id"); args.add(reportId);
		return resolveSettingsPath(reportId);
	}

	private static ResponseEntity<Map<String, Object>> accepted(JobRecord job) {
		return ResponseEntity.status(HttpStatus.ACCEPTED)
				.header("Location", "/api/jobs/" + job.id)
				.body(Map.of("jobId", job.id, "status", job.status));
	}

	/** Touches the job's pause or cancel signal file, the one the engine looks for. */
	private void signal(JobRecord rec, String extension) {
		String baseName = rec.effectiveSignalBaseName();
		if (baseName.isBlank()) {
			log.warn("Job {} has no signal file name yet; its {} signal is not written", rec.id, extension);
			return;
		}
		try {
			FileUtils.touch(new File(AppPaths.JOBS_DIR_PATH + "/" + baseName + extension));
		} catch (Exception e) {
			log.warn("Could not touch the {} file of job {}: {}", extension, rec.id, e.getMessage());
		}
	}

	private static void deleteFile(String path) {
		try {
			FileUtils.forceDelete(new File(path));
		} catch (java.io.IOException e) {
			log.warn("Could not delete job file {} after resume: {}", path, e.getMessage());
		}
	}

	private static boolean isBlank(String value) {
		return value == null || value.isBlank();
	}

	/**
	 * The settings file a paused job ran with, out of its own {@code .progress} file.
	 *
	 * @return {@code null} when the file cannot be read or names no configuration — which the caller
	 *         turns into a refusal rather than into permission
	 */
	@Nullable
	private String configurationFileOfResumedJob(String jobFilePath) {
		try {
			JobProgressDetails progress = JobUtils.loadJobProgressFile(resolveFilePath(jobFilePath));
			return progress == null ? null : progress.configurationFilePath;
		} catch (Exception e) {
			log.warn("Could not read the resume file {}: {}", jobFilePath, e.getMessage());
			return null;
		}
	}

	private static String resolveSettingsPath(String reportId) {
		return ReportSettingsFiles.findOrNew(reportId);
	}

	private String resolveFilePath(String filePath) {
		if (filePath == null || filePath.isBlank()) return filePath;
		File f = new File(filePath);
		if (f.isAbsolute()) return filePath;
		return new File(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH, filePath).getAbsolutePath();
	}
}
