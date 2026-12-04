package com.flowkraft.reports;

import java.io.File;
import java.util.List;

import org.springframework.lang.Nullable;

import com.sourcekraft.documentburster.utils.Utils;

/**
 * Where a report's settings file is: the one place that turns a report id into the {@code settings.xml} that
 * would run for it, searched in this order: the reports, the samples, the front end's samples, the Jasper reports,
 * the legacy Jasper reports, and {@code config/burst/settings.xml} for the report id {@code burst}.
 */
public final class ReportSettingsFiles {

	private ReportSettingsFiles() {
	}

	/** The report's settings file, as an absolute path, or null when the report has none. */
	public static @Nullable String find(String reportId) {

		for (String folder : List.of("config/reports/", "config/samples/", "config/samples/_frend/",
				"config/reports-jasper/", "config/reports-jasper-legacy/")) {
			String path = Utils.resolvePathAgainstPortableDir(folder + reportId + "/settings.xml");
			if (new File(path).isFile())
				return path;
		}

		if ("burst".equals(reportId)) {
			String burst = Utils.resolvePathAgainstPortableDir("config/burst/settings.xml");
			if (new File(burst).isFile())
				return burst;
		}

		return null;
	}

	/** The report's settings file, or where a new report's would be ({@code config/reports/<reportId>}). */
	public static String findOrNew(String reportId) {
		String found = find(reportId);
		return found != null ? found
				: Utils.resolvePathAgainstPortableDir("config/reports/" + reportId + "/settings.xml");
	}
}
