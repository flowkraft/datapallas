package com.sourcekraft.documentburster.utils;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** A report id to its settings file, the way the CLI's {@code --report-id} and the REST API both find it. */
class ReportSettingsFilesTest {

	private static final String PORTABLE_DIR = "PORTABLE_EXECUTABLE_DIR";

	private Path installation = Path.of("");

	private String installationBefore = "";

	@BeforeEach
	void anInstallationInATemporaryFolder(@TempDir Path folder) {
		installation = folder;
		installationBefore = System.getProperty(PORTABLE_DIR, "");
		System.setProperty(PORTABLE_DIR, folder.toString());
	}

	@AfterEach
	void theInstallationBefore() {
		if (installationBefore.isEmpty())
			System.clearProperty(PORTABLE_DIR);
		else
			System.setProperty(PORTABLE_DIR, installationBefore);
	}

	private Path settingsIn(String folder) throws IOException {
		Path settings = installation.resolve(folder).resolve("settings.xml");
		Files.createDirectories(settings.getParent());
		Files.writeString(settings, "<documentburster/>");
		return settings;
	}

	@Test
	void findsAReportBeforeASampleOfTheSameId() throws IOException {
		// given
		Path report = settingsIn("config/reports/payslips");
		settingsIn("config/samples/payslips");

		// when
		String found = ReportSettingsFiles.find("payslips");

		// then
		assertEquals(report.toString(), found);
	}

	@Test
	void findsASampleAndAJasperReport() throws IOException {
		// given
		Path sample = settingsIn("config/samples/invoices");
		Path jasper = settingsIn("config/reports-jasper/customer-by-country");

		// when / then
		assertEquals(sample.toString(), ReportSettingsFiles.find("invoices"));
		assertEquals(jasper.toString(), ReportSettingsFiles.find("customer-by-country"));
	}

	@Test
	void theReportIdBurstIsTheBurstSettings() throws IOException {
		// given
		Path burst = settingsIn("config/burst");

		// when
		String found = ReportSettingsFiles.find("burst");

		// then
		assertEquals(burst.toString(), found);
	}

	@Test
	void noReportWithTheIdIsNullAndANewOneGoesUnderTheReports() {
		// given an installation without the report

		// when / then
		assertNull(ReportSettingsFiles.find("no-such-report"));
		assertEquals(installation.resolve("config/reports/no-such-report/settings.xml").toString(),
				ReportSettingsFiles.findOrNew("no-such-report"));
	}
}
