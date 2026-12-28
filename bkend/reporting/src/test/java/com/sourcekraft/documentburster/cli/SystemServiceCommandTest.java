package com.sourcekraft.documentburster.cli;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.io.PrintWriter;
import java.io.StringWriter;
import java.util.List;

import org.junit.Test;

import com.sourcekraft.documentburster.MainProgram;

import picocli.CommandLine;
import picocli.CommandLine.ParseResult;

/** {@code system service}: its words declared to picocli, so picocli checks them and prints its usage. */
public class SystemServiceCommandTest {

	@Test
	public void parsesTheFamilyTheCommandTheServiceNameItsArgumentsAndTheFlagsPassedOn() {
		// given
		CommandLine cli = new CommandLine(new MainProgram());

		// when
		ParseResult service = cli
				.parseArgs("system", "service", "database", "start", "northwind", "postgresql", "--no-cache")
				.subcommand().subcommand();

		// then
		assertEquals("service", service.commandSpec().name());
		assertEquals("database", service.matchedPositionalValue(0, ""));
		assertEquals("start", service.matchedPositionalValue(1, ""));
		assertEquals("northwind", service.matchedPositionalValue(2, ""));
		assertEquals(List.of("postgresql"), service.matchedPositionalValue(3, List.<String>of()));
		assertEquals(List.of("--no-cache"), service.unmatched());
	}

	@Test
	public void statusNeedsNoneOfTheWordsOfAService() {
		ParseResult status = new CommandLine(new MainProgram()).parseArgs("system", "service", "status", "northwind")
				.subcommand().subcommand().subcommand();

		assertEquals("status", status.commandSpec().name());
		assertEquals("northwind", status.matchedPositionalValue(0, ""));
	}

	@Test
	public void answersWithItsUsageWhenTheServiceNameIsMissing() {
		// given
		StringWriter err = new StringWriter();
		CommandLine cli = new CommandLine(new MainProgram());
		cli.setErr(new PrintWriter(err));

		// when
		int exitCode = cli.execute("system", "service", "database", "start");

		// then
		assertEquals(CommandLine.ExitCode.USAGE, exitCode);
		assertTrue(err.toString(), err.toString().contains("Missing required parameter: '<service-name>'"));
		assertTrue(err.toString(), err.toString().contains("Usage:"));
	}
}
