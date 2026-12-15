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
package com.sourcekraft.documentburster.unit.further.startpausecancelretrypolicy;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assume.assumeTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.Collections;
import java.util.List;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import com.sourcekraft.documentburster.job.JobUtils;
import com.sourcekraft.documentburster.job.model.JobDetails;

/**
 * A job file left behind by a process that ended mid-job (a server restarted while a database starter pack was
 * starting) held the UI on "Working on ..." for good. The server removes such files when it starts: these say which
 * ones go, and that a job file keeps what the UI reads of it (ws-execution-stats.service.ts: the root job, its
 * filepath and its jobtype).
 */
public class JobFilesOfEndedProcessesTest {

	@Rule
	public TemporaryFolder temp = new TemporaryFolder();

	@Test
	public void aJobFileSaysItsProcessAndKeepsWhatTheUiReads() throws Exception {

		File jobFile = jobFile("temp-a1b", thisProcess());

		String xml = new String(Files.readAllBytes(jobFile.toPath()), StandardCharsets.UTF_8);
		assertTrue(xml, xml.contains("<job>"));
		assertTrue(xml, xml.contains("<filepath>northwind</filepath>"));
		assertTrue(xml, xml.contains("<jobtype>database start northwind postgres 5432</jobtype>"));
		assertTrue(xml, xml.contains("<processid>" + ProcessHandle.current().pid() + "</processid>"));

		JobDetails read = JobUtils.loadJobDetails(jobFile);
		assertEquals("northwind", read.filepath);
		assertEquals("database start northwind postgres 5432", read.jobtype);
		assertEquals(Long.valueOf(ProcessHandle.current().pid()), read.processid);

	}

	@Test
	public void theJobOfAProcessThatStillRunsIsKept() throws Exception {

		File jobFile = jobFile("temp-a1b", thisProcess());

		assertEquals(Collections.emptyList(), removeJobFilesOfEndedProcesses());
		assertTrue(jobFile.exists());

	}

	@Test
	public void theJobOfAnEndedProcessGoesWithItsPauseRequestAndItsProgressStaysToResume() throws Exception {

		File jobFile = jobFile("temp-c3d", endedProcess());
		File pauseFile = touch("temp-c3d.pause");
		File progressFile = touch("temp-c3d.progress");

		assertEquals(Collections.singletonList("temp-c3d.job (burst)"), removeJobFilesOfEndedProcesses());
		assertFalse(jobFile.exists());
		assertFalse(pauseFile.exists());
		assertTrue(progressFile.exists());

	}

	@Test
	public void aCancelOfAJobWhoseProcessEndedTakesItsProgressToo() throws Exception {

		File jobFile = jobFile("temp-e5f", endedProcess());
		File cancelFile = touch("temp-e5f.cancel");
		File progressFile = touch("temp-e5f.progress");

		removeJobFilesOfEndedProcesses();
		assertFalse(jobFile.exists());
		assertFalse(cancelFile.exists());
		assertFalse(progressFile.exists());

	}

	@Test
	public void aNewProcessWithTheIdOfTheEndedOneDoesNotKeepItsJob() throws Exception {

		// a Docker server's JVM, restarted, usually gets the id the last one had: the start time tells them apart
		assumeTrue(ProcessHandle.current().info().startInstant().isPresent());

		JobDetails sameIdStartedEarlier = thisProcess();
		sameIdStartedEarlier.processstart = "2000-01-01T00:00:00Z";
		File jobFile = jobFile("temp-g7h", sameIdStartedEarlier);

		assertEquals(1, removeJobFilesOfEndedProcesses().size());
		assertFalse(jobFile.exists());

	}

	@Test
	public void aJobFileThatDoesNotSayItsProcessIsKept() throws Exception {

		// as the e2e's samples (frend/reporting/e2e/_resources/jobs/*.job), or a file written by hand
		File jobFile = write("105421439.job",
				"<job>\n<filepath>C:/Payslips-Oct.pdf</filepath>\n<jobtype>burst</jobtype>\n</job>\n");

		assertEquals(Collections.emptyList(), removeJobFilesOfEndedProcesses());
		assertTrue(jobFile.exists());

	}

	@Test
	public void filesThatAreNotJobFilesOfEndedProcessesAreLeftAlone() throws Exception {

		File halfWritten = write("temp-i9j.job", "<job>\n<filepath>Payslips.pdf</filep");
		File lockFile = touch("playwright.lock");
		File seedScript = touch("seed-123.groovy");

		assertEquals(Collections.emptyList(), removeJobFilesOfEndedProcesses());
		assertTrue(halfWritten.exists());
		assertTrue(lockFile.exists());
		assertTrue(seedScript.exists());

	}

	@Test
	public void aFolderThatIsNotThereRemovesNothing() {

		assertEquals(Collections.emptyList(),
				JobUtils.removeJobFilesOfEndedProcesses(new File(temp.getRoot(), "none").getPath()));
		assertEquals(Collections.emptyList(), JobUtils.removeJobFilesOfEndedProcesses(""));

	}

	private List<String> removeJobFilesOfEndedProcesses() {
		return JobUtils.removeJobFilesOfEndedProcesses(temp.getRoot().getPath());
	}

	private static JobDetails thisProcess() {

		JobDetails jobDetails = new JobDetails();
		jobDetails.filepath = "northwind";
		jobDetails.jobtype = "database start northwind postgres 5432";
		JobUtils.setThisProcess(jobDetails);
		return jobDetails;

	}

	/** The job of a process that has ended: one started for it, and waited for. */
	private static JobDetails endedProcess() throws Exception {

		String java = Paths.get(System.getProperty("java.home"), "bin", "java").toString();
		Process process = new ProcessBuilder(java, "-version").redirectErrorStream(true)
				.redirectOutput(ProcessBuilder.Redirect.DISCARD).start();
		process.waitFor();

		JobDetails jobDetails = new JobDetails();
		jobDetails.filepath = "Payslips.pdf";
		jobDetails.jobtype = "burst";
		jobDetails.processid = process.pid();
		return jobDetails;

	}

	private File jobFile(String baseName, JobDetails jobDetails) throws Exception {

		File jobFile = new File(temp.getRoot(), baseName + ".job");
		JobUtils.saveJobDetails(jobDetails, jobFile.getPath());
		return jobFile;

	}

	private File write(String name, String content) throws Exception {

		File file = new File(temp.getRoot(), name);
		Files.write(file.toPath(), content.getBytes(StandardCharsets.UTF_8));
		return file;

	}

	private File touch(String name) throws Exception {

		File file = new File(temp.getRoot(), name);
		assertTrue(file.createNewFile());
		return file;

	}

}
