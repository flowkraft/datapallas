package com.flowkraft.jobs.services;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.lang.Nullable;
import org.springframework.messaging.simp.SimpMessageSendingOperations;
import org.springframework.stereotype.Service;

import com.flowkraft.common.AppPaths;
import com.flowkraft.common.Constants;
import com.flowkraft.jobs.models.WebSocketJobsExecutionStatsInfo;
import com.sourcekraft.documentburster.DocumentBurster;
import com.sourcekraft.documentburster.common.settings.Settings;

/**
 * The server's one way into the engine: {@code DocumentBurster.execute}, the code path of the CLI
 * (MainProgram, picocli, CliJob) without its {@code System.exit}, in this JVM. Jobs, resumes, the polling
 * folder, seed runs, the licence, the starter packs and the feature request all run through it.
 *
 * Tracked jobs run on a dedicated thread pool, away from the reactor threads, and keep their status in
 * {@link JobStore}. Their end is also sent on the WebSocket topic the UI's stats panels listen to:
 * "on.process.complete" when the command succeeded, "on.process.failed" with the reason when it did not.
 */
@Service
public class JobExecutionService {

	private static final Logger log = LoggerFactory.getLogger(JobExecutionService.class);

	private final ExecutorService executor = Executors.newCachedThreadPool(r -> {
		Thread t = new Thread(r, "job-executor");
		t.setDaemon(true);
		return t;
	});

	@Autowired
	private SimpMessageSendingOperations messagingTemplate;

	/**
	 * Runs a CLI command in this thread and answers its exit code (0 when it succeeded). Used where the
	 * caller needs the result before it answers (the licence, the starter packs, the feature request).
	 *
	 * @param args CLI args, as DataPallas.bat gets them
	 */
	public int executeSync(String[] args) throws Throwable {
		final String cmdDescription = String.join(" ", args);
		log.info("Executing job (sync): {}", cmdDescription);
		System.setProperty("DOCUMENTBURSTER_HOME", AppPaths.PORTABLE_EXECUTABLE_DIR_PATH);
		Settings.PORTABLE_EXECUTABLE_DIR_PATH = AppPaths.PORTABLE_EXECUTABLE_DIR_PATH;
		int exitCode = DocumentBurster.execute(args);
		log.info("Job ended (sync) with exit code {}: {}", exitCode, cmdDescription);
		return exitCode;
	}

	/**
	 * Runs a CLI command in the background as the job {@code jobId}: its status becomes running, then done
	 * when the command succeeded, failed (with resultMetadata.error) when it threw or ended with an exit code
	 * other than 0. A job paused or cancelled meanwhile keeps that status ({@link JobStore#finish}).
	 */
	public void executeTracked(String[] args, String jobId, JobStore jobStore) {
		executeTracked(args, jobId, jobStore, null);
	}

	/**
	 * The same, with a callback that runs after the command ends (success or failure), before the job's
	 * status becomes done/failed: whoever reads the status as ended may rely on the callback's work being
	 * done. The resumes delete their job file with it, the polling folder its copy of the file, a seed run
	 * its temp script.
	 *
	 * @param onComplete may be null
	 */
	public void executeTracked(String[] args, String jobId, JobStore jobStore, @Nullable Runnable onComplete) {
		final String cmdDescription = String.join(" ", args);
		log.info("Submitting tracked job {}: {}", jobId, cmdDescription);

		executor.submit(() -> {
			jobStore.updateStatus(jobId, "running");
			// Wire the jobFilePath sink so the worker (CliJob) can report its
			// actual temp jobFilePath back to the JobRecord — pause/cancel
			// signal files must use the SAME basename the burst engine checks,
			// and resume needs to pass this exact path back as a CLI arg.
			Settings.ACTIVE_JOB_FILE_PATH_SINK.set(jobFilePath -> {
				jobStore.find(jobId).ifPresent(rec -> rec.activeJobFilePath = jobFilePath);
			});
			String error = null;
			try {
				int exitCode = executeSync(args);
				if (exitCode != 0)
					error = "The command ended with exit code " + exitCode;
			} catch (Throwable e) {
				log.error("Tracked job failed: {} ({}): {}", jobId, cmdDescription, e.getMessage(), e);
				error = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
			} finally {
				Settings.ACTIVE_JOB_FILE_PATH_SINK.remove();
			}
			runOnComplete(onComplete, cmdDescription);
			end(jobId, jobStore, error);
		});
	}

	private void end(String jobId, JobStore jobStore, @Nullable String error) {
		if (error == null) {
			log.info("Tracked job completed: {}", jobId);
			jobStore.finish(jobId, "done");
			messagingTemplate.convertAndSend(Constants.WS_TOPIC_EXECUTION_STATS,
					new WebSocketJobsExecutionStatsInfo("on.process.complete", 0));
			return;
		}
		final String reason = error;
		jobStore.find(jobId).ifPresent(rec -> rec.resultMetadata.put("error", reason));
		jobStore.finish(jobId, "failed");
		WebSocketJobsExecutionStatsInfo info = new WebSocketJobsExecutionStatsInfo("on.process.failed");
		info.setExceptionMessage(reason);
		messagingTemplate.convertAndSend(Constants.WS_TOPIC_EXECUTION_STATS, info);
	}

	private static void runOnComplete(@Nullable Runnable onComplete, String cmdDescription) {
		if (onComplete == null)
			return;
		try {
			onComplete.run();
		} catch (Exception e) {
			log.warn("Post-completion callback failed for {}: {}", cmdDescription, e.getMessage());
		}
	}
}
