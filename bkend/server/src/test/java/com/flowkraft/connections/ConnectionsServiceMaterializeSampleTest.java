package com.flowkraft.connections;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.util.ReflectionTestUtils;

import com.flowkraft.reports.ReportsService;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterConnectionDatabaseSettings;

/**
 * A sample connection's XML is written on its first use (materializeSampleIfNeeded). On a fresh installation two
 * requests for it come at once (the Agora's Chat2DB asks GET /api/connections/{id} while the schema is fetched); one
 * that found the file while the other was still writing it read half a file, "Premature end of file" (api-contracts'
 * Agora client test, 2026-12-09).
 */
class ConnectionsServiceMaterializeSampleTest {

	private static final String SAMPLE = "rbt-sample-northwind-sqlite-4f2";
	private static final String WHOLE = "<connection>the whole sample</connection>";

	@TempDir
	Path installation;

	private String previousPortableDir;

	@BeforeEach
	void installationIsTheTempDir() {
		previousPortableDir = System.getProperty("PORTABLE_EXECUTABLE_DIR");
		System.setProperty("PORTABLE_EXECUTABLE_DIR", installation.toString());
	}

	@AfterEach
	void restorePortableDir() {
		if (previousPortableDir == null)
			System.clearProperty("PORTABLE_EXECUTABLE_DIR");
		else
			System.setProperty("PORTABLE_EXECUTABLE_DIR", previousPortableDir);
	}

	@Test
	void requestsThatComeAtOnceAllReadTheWholeFileAndItIsWrittenOnce() throws Exception {
		ReportsService reports = mock(ReportsService.class);
		when(reports.getSampleConnectionAsDbSettings(SAMPLE)).thenReturn(new DocumentBursterConnectionDatabaseSettings());
		// Writes as the real save does (the file is there from its first byte), slowly enough for the others to come
		doAnswer(call -> {
			File file = new File((String) call.getArgument(1));
			file.getParentFile().mkdirs();
			try (FileOutputStream out = new FileOutputStream(file)) {
				out.write(WHOLE.substring(0, 12).getBytes(StandardCharsets.UTF_8));
				out.flush();
				Thread.sleep(300);
				out.write(WHOLE.substring(12).getBytes(StandardCharsets.UTF_8));
			}
			return null;
		}).when(reports).saveSettingsConnectionDatabase(any(), anyString());
		ConnectionsService connections = new ConnectionsService();
		ReflectionTestUtils.setField(connections, "reportsService", reports);

		ExecutorService requests = Executors.newFixedThreadPool(4);
		try {
			List<Future<String>> reads = new ArrayList<>();
			for (int i = 0; i < 4; i++) {
				final long comesAfterMs = i * 50L;
				reads.add(requests.submit(() -> {
					Thread.sleep(comesAfterMs);
					String path = connections.prepareConnectionFilePath(SAMPLE);
					return new String(Files.readAllBytes(Path.of(path)), StandardCharsets.UTF_8);
				}));
			}
			for (Future<String> read : reads)
				assertEquals(WHOLE, read.get(10, TimeUnit.SECONDS));
		} finally {
			requests.shutdownNow();
		}
		verify(reports, times(1)).saveSettingsConnectionDatabase(any(), anyString());
	}
}
