package com.flowkraft.jobs.services;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;

import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.flowkraft.common.AppPaths;
import com.flowkraft.jobs.api.JobsApi;
import com.flowkraft.jobs.models.FileInfo;
import com.sourcekraft.documentburster.job.JobUtils;

@Service
public class JobsService implements JobsApi {

	private static final Logger log = LoggerFactory.getLogger(JobsService.class);

	public class State {
		public int numberOfActiveJobs = 0;
	}

	public State state = new State();

	/**
	 * When the server starts: the job files of jobs whose process has ended (a server restarted or killed mid-job),
	 * which the UI would show running for good (JobUtils.removeJobFilesOfEndedProcesses says which go).
	 */
	@EventListener(ApplicationReadyEvent.class)
	public void removeJobFilesOfEndedProcesses() {

		for (String removed : JobUtils.removeJobFilesOfEndedProcesses(AppPaths.JOBS_DIR_PATH))
			log.info("Removed the job file {}: its process has ended", removed);

	}

	@Override
	public Stream<FileInfo> fetchStats() throws Exception {

		Path jobsDir = Path.of(AppPaths.JOBS_DIR_PATH);
		List<FileInfo> allJobDetails = new ArrayList<FileInfo>();

		if (!Files.exists(jobsDir) || !Files.isDirectory(jobsDir))
			return allJobDetails.stream();

		boolean trimFileContent = false;

		// Use NIO Files.readString() instead of Unix4j.cat() — Unix4j can hold
		// file handles open on Windows, preventing deletion by other threads.
		try (java.util.stream.Stream<Path> entries = Files.list(jobsDir)) {
			for (Path entry : (Iterable<Path>) entries::iterator) {
				String jobFileName = entry.getFileName().toString();
				try {
					String content = Files.readString(entry, StandardCharsets.UTF_8);
					FileInfo jobFileInfo = new FileInfo(jobFileName, content, trimFileContent);
					jobFileInfo.filePath = entry.toString();
					allJobDetails.add(jobFileInfo);
				} catch (Exception e) {
					// File deleted between directory listing and read — normal race condition
					log.debug("Skipped job file deleted between list and read: {}", entry, e);
				}
			}
		}

		return allJobDetails.stream();

	}

}
