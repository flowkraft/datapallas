package com.flowkraft.contracts.common

import java.nio.charset.StandardCharsets
import java.nio.file.Files

/** A source file of the repo read as text, by its path from the repo root; for what no stronger check can reach. */
final class SourceText {

	private SourceText() {
	}

	static String of(String pathFromRepoRoot) {
		Files.readString(StartedServer.REPO.resolve(pathFromRepoRoot), StandardCharsets.UTF_8)
	}
}
