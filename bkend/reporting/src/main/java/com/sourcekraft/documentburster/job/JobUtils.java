/*
    DocumentBurster is free software: you can redistribute it and/or modify
    it under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 2 of the License, or
    (at your option) any later version.

    DocumentBurster is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU General Public License for more details.

    You should have received a copy of the GNU General Public License
    along with DocumentBurster.  If not, see <http://www.gnu.org/licenses/>
 */
package com.sourcekraft.documentburster.job;

import java.io.File;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import org.apache.commons.io.FileUtils;
import org.apache.commons.io.FilenameUtils;

import jakarta.xml.bind.JAXBContext;
import jakarta.xml.bind.Marshaller;
import jakarta.xml.bind.Unmarshaller;

import com.sourcekraft.documentburster.job.model.JobDetails;
import com.sourcekraft.documentburster.job.model.JobProgressDetails;

public class JobUtils {

	public static void saveJobDetails(JobDetails jobDetails, String jobFilePath) throws Exception {

		JAXBContext jc = JAXBContext.newInstance(JobDetails.class);

		Marshaller m = jc.createMarshaller();
		m.setProperty(Marshaller.JAXB_FORMATTED_OUTPUT, Boolean.TRUE);

		File file = new File(jobFilePath);
		//System.out.println("JobUtils.saveJobDetails(JobDetails jobDetails, String jobFilePath) - jobDetails: "
		//		+ jobDetails.toString() + ", jobFilePath: " + file.getAbsolutePath());

		m.marshal(jobDetails, new File(jobFilePath));

	}

	public static void saveJobProgressDetails(JobProgressDetails jobProgressDetails, String jobProgressFilePath)
			throws Exception {

		JAXBContext jc = JAXBContext.newInstance(JobProgressDetails.class);

		Marshaller m = jc.createMarshaller();
		m.setProperty(Marshaller.JAXB_FORMATTED_OUTPUT, Boolean.TRUE);

		// this "created" trick is done because sometimes (very rarely but it happens) a
		// simple
		// m.marshal call fails with 105421439.progress (Access is denied) exception
		boolean created = false;

		do {

			try {
				m.marshal(jobProgressDetails, new File(jobProgressFilePath));
				created = true;
			} catch (Exception e) {
				created = false;
				Thread.sleep(10);
			}
		} while (!created);

	}

	public static JobProgressDetails loadJobProgressFile(String jobProgressFilePath) throws Exception {

		JAXBContext jc = JAXBContext.newInstance(JobProgressDetails.class);

		Unmarshaller u = jc.createUnmarshaller();

		JobProgressDetails jobProgressDetails = (JobProgressDetails) u.unmarshal(new File(jobProgressFilePath));

		return jobProgressDetails;

	}

	/**
	 * Says in a job's file which process runs the job: this one. A job file is written when a job starts and deleted
	 * when it ends, by the process that runs it ({@link CliJob}); one killed mid-job leaves it behind, and
	 * {@link #removeJobFilesOfEndedProcesses} needs this to tell such a file from the file of a job that still runs.
	 */
	public static void setThisProcess(JobDetails jobDetails) {

		ProcessHandle thisProcess = ProcessHandle.current();

		jobDetails.processid = thisProcess.pid();
		jobDetails.processstart = thisProcess.info().startInstant().map(Instant::toString).orElse(null);

	}

	public static JobDetails loadJobDetails(File jobFile) throws Exception {

		JAXBContext jc = JAXBContext.newInstance(JobDetails.class);

		Unmarshaller u = jc.createUnmarshaller();

		return (JobDetails) u.unmarshal(jobFile);

	}

	/**
	 * Whether the process that runs a job has ended: no process has its id any more, or the process that has it
	 * started at another time than the job's (a new process got the same id). A job file that does not say its
	 * process cannot be judged, and counts as running.
	 */
	public static boolean processHasEnded(JobDetails jobDetails) {

		if (jobDetails.processid == null)
			return false;

		Optional<ProcessHandle> process = ProcessHandle.of(jobDetails.processid);
		if (!process.isPresent() || !process.get().isAlive())
			return true;

		Optional<Instant> started = process.get().info().startInstant();
		return jobDetails.processstart != null && started.isPresent()
				&& !started.get().toString().equals(jobDetails.processstart);

	}

	/**
	 * Removes the job files whose process has ended ({@link #processHasEnded}); the server calls it when it starts.
	 * Every kind of job writes the same file, through {@link CliJob}, in the process that runs it (the server, or a
	 * command line's own JVM): bursting and reports, the apps' and the database starter packs' start and stop,
	 * connection tests, seed scripts, license checks, ... The UI shows each job file as a running job and blocks its
	 * actions while there is one, so the file of a process killed mid-job (a server restarted while a database pack
	 * was starting) held the UI on "Working on ..." for good: most of those jobs have no Cancel.
	 *
	 * The job's pause or cancel request goes too: the UI shows "Pausing"/"Cancelling" while one is there, and no
	 * process will answer it any more. Its .progress file stays, so a burst stopped that way can still be resumed,
	 * unless a cancel was asked for: then it goes as well, as when the burster honours a cancel.
	 *
	 * @return each job file removed: its name and its job type
	 */
	public static List<String> removeJobFilesOfEndedProcesses(String jobsFolderPath) {

		List<String> removed = new ArrayList<String>();

		File[] jobFiles = new File(jobsFolderPath).listFiles((folder, name) -> name.endsWith(".job"));
		if (jobFiles == null)
			return removed;

		for (File jobFile : jobFiles) {

			JobDetails jobDetails;
			try {
				jobDetails = loadJobDetails(jobFile);
			} catch (Exception e) {
				continue; // still being written, or not a job file: not one to judge
			}

			if (!processHasEnded(jobDetails))
				continue;

			File folder = jobFile.getParentFile();
			String baseName = FilenameUtils.getBaseName(jobFile.getName());

			File cancelFile = new File(folder, baseName + ".cancel");
			if (cancelFile.exists())
				FileUtils.deleteQuietly(new File(folder, baseName + ".progress"));
			FileUtils.deleteQuietly(cancelFile);
			FileUtils.deleteQuietly(new File(folder, baseName + ".pause"));

			if (FileUtils.deleteQuietly(jobFile))
				removed.add(jobFile.getName() + " (" + jobDetails.jobtype + ")");

		}

		return removed;

	}

}
