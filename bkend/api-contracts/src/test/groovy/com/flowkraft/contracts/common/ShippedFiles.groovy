package com.flowkraft.contracts.common

import java.nio.file.FileVisitResult
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.SimpleFileVisitor
import java.nio.file.attribute.BasicFileAttributes

/**
 * The files an installation is made from: what {@code asbl} and the reporting template put into it. The apps under
 * {@code _apps} (their own code and their own tests) and the reserved {@code _internal} folders are not part of it.
 */
final class ShippedFiles {

	static final List<Path> ROOTS = ['asbl/src/main/external-resources', 'bkend/reporting/src/main/external-resources']
			.collect { String root -> StartedServer.REPO.resolve(root) }

	private static final List<String> NOT_WALKED = ['_apps', '_internal', 'node_modules']

	private ShippedFiles() {
	}

	/** The shipped files whose name ends with {@code ending}, by their path from the repo root, sorted. */
	static List<String> endingWith(String ending) {
		List<String> found = []
		ROOTS.each { Path root ->
			Files.walkFileTree(root, new SimpleFileVisitor<Path>() {

				@Override
				FileVisitResult preVisitDirectory(Path folder, BasicFileAttributes attributes) {
					folder.fileName.toString() in NOT_WALKED ? FileVisitResult.SKIP_SUBTREE : FileVisitResult.CONTINUE
				}

				@Override
				FileVisitResult visitFile(Path file, BasicFileAttributes attributes) {
					if (file.fileName.toString().endsWith(ending)) {
						found << StartedServer.REPO.relativize(file).toString().replace('\\', '/')
					}
					FileVisitResult.CONTINUE
				}
			})
		}
		found.sort()
	}
}
