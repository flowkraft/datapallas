package com.flowkraft.contracts.cli

import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.Paths

import picocli.CommandLine

/**
 * {@code npm run report:cli}: picocli's usage help of every command of the real CLI, a file each, for the contracts
 * report: {@code datapallas.txt} for the program, {@code job-burst.txt} for {@code job burst}. Each file's first line is
 * the command's full name ({@code DataPallas job burst}), the rest the help {@code --help} prints, without colours. The
 * report step, never the test run, calls it.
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
		String name = command.commandSpec.qualifiedName(' ')
		List<String> words = name.split(' ').drop(1)
		String file = (words ? words.join('-') : 'datapallas') + '.txt'
		Files.writeString(folder.resolve(file), "${name}\n${command.getUsageMessage(CommandLine.Help.Ansi.OFF)}")
		command.subcommands.values().each { CommandLine subcommand -> write(subcommand, folder, written) }
	}
}
