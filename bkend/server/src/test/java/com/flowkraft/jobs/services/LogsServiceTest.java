package com.flowkraft.jobs.services;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.flowkraft.common.AppPaths;
import com.flowkraft.common.Constants;

public class LogsServiceTest {

	@TempDir
	Path logsDir;

	private String logsDirBefore;

	private LogsService logsService;

	@BeforeEach
	void logFilesWithLines() throws Exception {
		logsDirBefore = AppPaths.LOGS_DIR_PATH;
		AppPaths.LOGS_DIR_PATH = logsDir.toString();
		for (String logFileName : new String[] { "errors.log", "info.log", "warnings.log" })
			Files.writeString(logsDir.resolve(logFileName), "a line\n", StandardCharsets.UTF_8);
		logsService = new LogsService();
		logsService.logTailingService = mock(LogTailingService.class);
	}

	@AfterEach
	void logsDirAsBefore() {
		AppPaths.LOGS_DIR_PATH = logsDirBefore;
	}

	@Test
	void countsEveryLogFileItEmpties() throws Exception {
		assertThat(logsService.logFilesEmptied()).isZero();

		logsService.clearLogs("info.log");

		assertThat(logsDir.resolve("info.log")).isEmptyFile();
		assertThat(logsService.logFilesEmptied()).isEqualTo(1);

		logsService.clearLogs(Constants.MAGIC_STRING_CLEAR_ALL_LOG_FILES);

		assertThat(logsDir.resolve("errors.log")).isEmptyFile();
		assertThat(logsDir.resolve("warnings.log")).isEmptyFile();
		assertThat(logsService.logFilesEmptied()).isEqualTo(4);
	}
}
