package com.flowkraft.jobs;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;

import org.apache.commons.io.FileUtils;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.test.util.ReflectionTestUtils;

import com.flowkraft.common.AppPaths;
import com.flowkraft.jobs.controllers.JobsController;
import com.flowkraft.jobs.models.JobActionRequest;
import com.flowkraft.jobs.models.JobRecord;
import com.flowkraft.jobs.schedulers.PollScheduler;
import com.flowkraft.jobs.services.JobExecutionService;
import com.flowkraft.jobs.services.JobStore;
import com.flowkraft.jobs.services.JobsService;

/**
 * A job's status follows what really happened to it: a pause or a cancel is never overwritten by the end of the
 * engine's run, a resume reaches done, a cancelled job reads cancelled, a command that fails reads failed, and a
 * file from the polling folder is a job with an id. The jobs controller, the poller, {@link JobStore} and
 * {@link JobExecutionService#executeTracked} are the real ones; the engine's run ({@code executeSync}) is
 * replaced where a test needs it to pause or succeed, and real where it fails.
 */
class JobTrackingTest {

	private static final long WAIT_MS = 10_000;

	private final JobStore jobStore = new JobStore();

	private final Engine engine = new Engine();

	private final JobsController jobs = new JobsController();

	/** What executeTracked sends on the WebSocket topic: one message at each job's end, after its status. */
	private final List<Message<?>> ends = new CopyOnWriteArrayList<>();

	private String jobsDirBefore;

	private Path jobsDir;

	@BeforeEach
	void wire() throws Exception {
		jobsDirBefore = AppPaths.JOBS_DIR_PATH;
		jobsDir = Files.createTempDirectory("job-tracking");
		AppPaths.JOBS_DIR_PATH = jobsDir.toString();
		MessageChannel webSocket = (message, timeout) -> ends.add(message);
		ReflectionTestUtils.setField(engine, "messagingTemplate", new SimpMessagingTemplate(webSocket));
		ReflectionTestUtils.setField(jobs, "jobStore", jobStore);
		ReflectionTestUtils.setField(jobs, "jobExecutionService", engine);
	}

	@AfterEach
	void restore() {
		AppPaths.JOBS_DIR_PATH = jobsDirBefore;
		FileUtils.deleteQuietly(jobsDir.toFile());
	}

	@Test
	void aJobPausedWhileItRunsStaysPausedWhenTheEngineStops() throws Exception {
		// given: a job the user pauses while the engine runs it (the engine then stops normally)
		JobRecord job = jobStore.create("burst", Map.of(), "payslips");
		engine.whileRunning = () -> jobs.patchJob(job.id, new JobActionRequest("pause"));

		// when
		engine.executeTracked(new String[] { "job", "burst", "payslips.pdf" }, job.id, jobStore);

		// then
		awaitRunsEnded(1);
		assertEquals("paused", job.status, "the end of the engine's run is not the job's end");
		assertTrue(jobsDir.resolve("payslips.pause").toFile().exists(), "the engine got its pause signal");
		assertNull(job.completedAt);
	}

	@Test
	void resumingAPausedJobRunsItAgainAsTheSameJobUntilDone() throws Exception {
		// given: a paused job, with the job file its run reported
		JobRecord job = jobStore.create("burst", Map.of(), "payslips");
		jobStore.updateStatus(job.id, "paused");
		File jobFile = jobsDir.resolve("payslips-1234.job").toFile();
		FileUtils.touch(jobFile);
		job.activeJobFilePath = jobFile.getAbsolutePath();

		// when
		ResponseEntity<Map<String, Object>> resumed = jobs.patchJob(job.id, new JobActionRequest("resume"));

		// then
		assertEquals(HttpStatus.OK, resumed.getStatusCode());
		awaitRunsEnded(1);
		assertEquals(List.of("job", "resume", jobFile.getAbsolutePath()), engine.ran.get(0));
		assertEquals("done", awaitEnd(job), "a resumed job reaches done");
		assertFalse(jobFile.exists(), "and its job file is gone once it ended");
	}

	@Test
	void onlyAPausedJobResumes() {
		// given: a job that runs
		JobRecord job = jobStore.create("burst", Map.of(), "payslips");
		jobStore.updateStatus(job.id, "running");
		job.activeJobFilePath = "temp/payslips-1234.job";

		// when
		ResponseEntity<Map<String, Object>> resumed = jobs.patchJob(job.id, new JobActionRequest("resume"));

		// then: a second run of the same job is not started
		assertEquals(HttpStatus.CONFLICT, resumed.getStatusCode());
		assertTrue(engine.ran.isEmpty());
	}

	@Test
	void aCancelledJobReadsCancelledAndStaysSo() throws Exception {
		// given: a job the user cancels while the engine runs it
		JobRecord job = jobStore.create("burst", Map.of(), "payslips");
		engine.whileRunning = () -> jobs.cancelJob(job.id);

		// when
		engine.executeTracked(new String[] { "job", "burst", "payslips.pdf" }, job.id, jobStore);

		// then
		assertEquals("cancelled", awaitEnd(job));
		awaitRunsEnded(1);
		assertEquals("cancelled", job.status, "the end of the engine's run does not make it done");
		assertNotNull(job.completedAt, "a cancel is the job's end");
		assertTrue(jobsDir.resolve("payslips.cancel").toFile().exists(), "the engine got its cancel signal");
		assertEquals("cancelled", jobs.getJob(job.id).getBody().get("status"));
	}

	@Test
	void aCommandTheEngineRefusesEndsItsJobFailedWithTheReason() throws Exception {
		// given: the real engine, and a command the CLI does not have
		JobRecord job = jobStore.create("burst", Map.of(), "payslips");
		engine.real = true;

		// when
		engine.executeTracked(new String[] { "no-such-command" }, job.id, jobStore);

		// then: the engine answers an exit code, not an exception, and the job still reads failed
		assertEquals("failed", awaitEnd(job));
		assertTrue(String.valueOf(job.resultMetadata.get("error")).contains("exit code"), job.resultMetadata.toString());
	}

	@Test
	void aFileFromThePollingFolderIsAJobWithAnId() throws Exception {
		// given: a poller on a folder with a PDF in it
		Path polled = Files.createDirectory(jobsDir.resolve("poll"));
		Files.writeString(polled.resolve("payslips.pdf"), "not read: the engine is replaced");
		PollScheduler poller = new PollScheduler();
		ReflectionTestUtils.setField(poller, "pollingPath", polled.toString());
		ReflectionTestUtils.setField(poller, "jobsService", new JobsService());
		ReflectionTestUtils.setField(poller, "jobExecutionService", engine);
		ReflectionTestUtils.setField(poller, "jobStore", jobStore);
		poller.init();

		// when: it polls twice (the first poll puts the file in its wait queue)
		poller.poll();
		poller.poll();

		// then
		List<JobRecord> listed = jobStore.list(null, 10);
		assertEquals(1, listed.size(), "GET /api/jobs lists the burst");
		JobRecord job = listed.get(0);
		assertEquals("burst", job.type);
		assertEquals("done", awaitEnd(job), "and it follows the burst to its end");
		assertEquals("job", engine.ran.get(0).get(0));
	}

	private String awaitEnd(JobRecord job) throws InterruptedException {
		long until = System.currentTimeMillis() + WAIT_MS;
		while (!job.isEnded() && System.currentTimeMillis() < until) {
			Thread.sleep(10);
		}
		return job.status;
	}

	private void awaitRunsEnded(int count) throws InterruptedException {
		long until = System.currentTimeMillis() + WAIT_MS;
		while (ends.size() < count && System.currentTimeMillis() < until) {
			Thread.sleep(10);
		}
		assertEquals(count, ends.size(), "the engine's runs that ended");
	}

	/** The engine's run: replaced (it records the command and succeeds) unless {@code real} is set. */
	static final class Engine extends JobExecutionService {

		final List<List<String>> ran = new CopyOnWriteArrayList<>();

		Runnable whileRunning = () -> {
		};

		boolean real;

		@Override
		public int executeSync(String[] args) throws Throwable {
			if (real) {
				return super.executeSync(args);
			}
			ran.add(List.of(args));
			whileRunning.run();
			return 0;
		}
	}
}
