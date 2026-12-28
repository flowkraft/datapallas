package com.sourcekraft.documentburster;

import java.io.FileOutputStream;
import java.io.PrintStream;
import java.io.PrintWriter;

import picocli.CommandLine;
import picocli.CommandLine.Model.CommandSpec;

/**
 * What datapallas.sh and datapallas.bat start: one command, with its answer and its errors on the screen and
 * everything else in the run's log.
 *
 * <p>The log is the file named by {@code RUN_LOG}. It takes the place of the console before the first logger opens, so
 * the console lines of log4j2.xml and what a report's script prints go there. This class has no logger for that reason.
 */
public final class CommandLineRun {

	private CommandLineRun() {
	}

	public static void main(String[] args) throws Throwable {
		// picocli's own writer: standard output, in the encoding of the console
		PrintWriter screen = new CommandLine(CommandSpec.create()).getOut();
		System.setOut(new PrintStream(new FileOutputStream(System.getProperty("RUN_LOG")), true));
		System.exit(DocumentBurster.execute(args, screen));
	}
}
