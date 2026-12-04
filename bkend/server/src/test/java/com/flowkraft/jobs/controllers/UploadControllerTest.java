package com.flowkraft.jobs.controllers;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.jupiter.api.Assertions.assertEquals;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.Objects;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.multipart.MultipartFile;

import com.flowkraft.common.AppPaths;
import com.flowkraft.jobs.models.FileInfo;

/** {@code POST /api/jobs/input-files}: the files a job reads, stored on the server, their paths answered. */
class UploadControllerTest {

	private Path uploads = Paths.get("");

	private String installationUploads = AppPaths.UPLOADS_DIR_PATH;

	@BeforeEach
	void uploadsInATemporaryFolder(@TempDir Path folder) {
		uploads = folder;
		installationUploads = AppPaths.UPLOADS_DIR_PATH;
		AppPaths.UPLOADS_DIR_PATH = uploads.toString();
	}

	@AfterEach
	void installationUploadsAgain() {
		AppPaths.UPLOADS_DIR_PATH = installationUploads;
	}

	@Test
	void storesEveryFileInOneNewFolderAndAnswersTheirPathsInTheOrderSent() throws Exception {
		// given
		MultipartFile[] files = {
				new MockMultipartFile("files", "second.csv", "text/csv", "b,2".getBytes(UTF_8)),
				new MockMultipartFile("files", "first", "application/octet-stream", "a".getBytes(UTF_8)) };

		// when
		List<FileInfo> stored = Objects.requireNonNull(new UploadController().storeInputFiles(files).collectList().block());

		// then
		assertEquals(List.of("second.csv", "first"), stored.stream().map(info -> info.fileName).toList());
		Path folder = Objects.requireNonNull(Paths.get(stored.get(0).filePath).getParent());
		assertEquals(uploads, folder.getParent());
		assertEquals(folder, Paths.get(stored.get(1).filePath).getParent());
		assertEquals("b,2", Files.readString(Paths.get(stored.get(0).filePath)));
		assertEquals("a", Files.readString(Paths.get(stored.get(1).filePath)));
	}

	@Test
	void keepsOnlyTheFilesOwnNameInsideItsFolder() throws Exception {
		// given
		MultipartFile[] files = { new MockMultipartFile("files", "reports/2026/payslips.pdf", "application/pdf",
				"%PDF".getBytes(UTF_8)) };

		// when
		List<FileInfo> stored = Objects.requireNonNull(new UploadController().storeInputFiles(files).collectList().block());

		// then
		Path path = Paths.get(stored.get(0).filePath);
		assertEquals("payslips.pdf", path.getFileName().toString());
		assertEquals(uploads, Objects.requireNonNull(path.getParent()).getParent());
	}
}
