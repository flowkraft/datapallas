package com.flowkraft.contracts.common

import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path

/**
 * One contract file under {@code contracts/}, read by its path from the module folder ({@code rest/endpoints.txt}).
 *
 * <p>Its lines are the contract; blank lines and lines starting with {@code #} are comments. A line's key is what comes
 * before its first {@code " | "} or {@code " -> "}, so a changed line is shown next to the line it replaced.
 */
final class ContractFile {

	static final Path CONTRACTS = StartedServer.MODULE.resolve('contracts')

	final String name

	private final List<String> text

	private ContractFile(String name) {
		this.name = name
		Path file = CONTRACTS.resolve(name)
		if (!Files.exists(file)) {
			throw new IllegalStateException("contracts/$name is missing")
		}
		this.text = Files.readAllLines(file, StandardCharsets.UTF_8)*.stripTrailing()
	}

	static ContractFile of(String name) {
		new ContractFile(name)
	}

	/** The contract's lines, in the file's order. */
	List<String> lines() {
		text.findAll { String line -> !line.isBlank() && !line.startsWith('#') }
	}

	boolean has(String line) {
		lines().contains(line)
	}

	/** The comment line directly above {@code line}, or null when there is none. */
	String reasonAbove(String line) {
		int at = text.indexOf(line)
		at > 0 && text[at - 1].startsWith('#') ? text[at - 1] : null
	}

	/**
	 * The failure message for a line one side has and the other has not: the line, the lines with its key on the other
	 * side, and what to do.
	 *
	 * @param line the line one side has
	 * @param inTheFile true when the file has the line and the code not, false the other way round
	 * @param code the code's lines, as the test derived them
	 */
	String differs(String line, boolean inTheFile, Collection<String> code) {
		String key = keyOf(line)
		Collection<String> other = (inTheFile ? code : lines()).findAll { String it -> keyOf(it) == key }
		String file = "contracts/$name"
		"""${inTheFile ? "$file has this line and the code has not" : "The code has this line and $file has not"}:
  $line
What ${inTheFile ? 'the code' : file} has for $key: ${other ? '\n  ' + other.join('\n  ') : 'nothing'}
If you meant it, update $file in the same commit.
AI agents: stop here and show the owner this message; change the contract or its test only once the owner says OK (the owner, 2026-12-04)."""
	}

	@Override
	String toString() {
		"contracts/$name"
	}

	static String keyOf(String line) {
		[' | ', ' -> '].collect { String separator -> line.indexOf(separator) }.findAll { int at -> at >= 0 }
				.with { List<Integer> found -> found ? line.substring(0, found.min()) : line }
	}
}
