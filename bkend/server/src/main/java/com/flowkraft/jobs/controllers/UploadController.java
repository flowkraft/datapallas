package com.flowkraft.jobs.controllers;

import java.io.File;
import java.io.InputStream;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.apache.commons.io.FileUtils;
import org.apache.commons.io.FilenameUtils;
import org.apache.commons.lang3.StringUtils;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.flowkraft.common.ApiAreas;
import com.flowkraft.common.AppPaths;
import com.flowkraft.jobs.models.FileInfo;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import reactor.core.publisher.Flux;

@RestController
@RequestMapping(value = "/api/jobs", produces = MediaType.APPLICATION_JSON_VALUE, consumes = {
		MediaType.MULTIPART_FORM_DATA_VALUE })
@PreAuthorize("hasRole('JOB_OPERATOR')")
@Tag(name = ApiAreas.JOBS)
public class UploadController {

	/**
	 * Stores the files a job reads (one or more {@code files} parts) in a new folder of their own under the uploads
	 * folder, and answers each file's path on the server, in the order sent: the job's request names them there.
	 */
	@Operation(summary = "Stores a job's input files on the server and answers their paths")
	@PostMapping("/input-files")
	public Flux<FileInfo> storeInputFiles(@RequestPart("files") MultipartFile[] files) throws Exception {
		String folder = AppPaths.UPLOADS_DIR_PATH + "/" + UUID.randomUUID();
		List<FileInfo> stored = new ArrayList<>();
		for (MultipartFile file : files) {
			// Only the file's own name: the folder is the server's.
			String fileName = StringUtils.defaultIfBlank(FilenameUtils.getName(file.getOriginalFilename()),
					"input-file");
			String filePath = folder + "/" + fileName;
			File storedFile = new File(filePath);
			FileUtils.createParentDirectories(storedFile);
			try (InputStream in = file.getInputStream()) {
				Files.copy(in, storedFile.toPath());
			}
			FileInfo info = new FileInfo(fileName, StringUtils.EMPTY, false);
			info.filePath = filePath;
			stored.add(info);
		}
		return Flux.fromIterable(stored);
	}
}
