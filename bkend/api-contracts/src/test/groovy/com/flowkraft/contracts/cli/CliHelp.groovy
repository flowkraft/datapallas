package com.flowkraft.contracts.cli

import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.Paths

import picocli.CommandLine

/**
 * {@code npm run report:cli}: picocli's usage help of every command of the real CLI, a file each, for the contracts
 * report: {@code datapallas.txt} for the program, {@code job-burst.txt} for {@code job burst}. The help is the one
 * {@code --help} prints, without colours. The report step, never the test run, calls it.
 */
final class CliHelp {

	private CliHelp() {
	}

	/** Writes the help files into the folder {@code arguments[0]}. */
	static void main(String[] arguments) {
		Path folder = Paths.get(arguments[0])
		Files.createDirectories(folder)
		Set<CommandLine> written = [] as Set
		write(CliTree.cli(), folder, written)
		println "The help of ${written.size()} CLI commands is in ${folder}"
	}

	private static void write(CommandLine command, Path folder, Set<CommandLine> written) {
		if (!written.add(command)) {
			return
		}
		List<String> words = command.commandSpec.qualifiedName(' ').split(' ').drop(1)
		String file = (words ? words.join('-') : 'datapallas') + '.txt'
		Files.writeString(folder.resolve(file), command.getUsageMessage(CommandLine.Help.Ansi.OFF))
		command.subcommands.values().each { CommandLine subcommand -> write(subcommand, folder, written) }
	}
}
