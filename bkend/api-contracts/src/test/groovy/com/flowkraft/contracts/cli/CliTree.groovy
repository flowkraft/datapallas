package com.flowkraft.contracts.cli

import com.sourcekraft.documentburster.MainProgram

import picocli.CommandLine
import picocli.CommandLine.Model.ArgSpec
import picocli.CommandLine.Model.CommandSpec
import picocli.CommandLine.Model.OptionSpec
import picocli.CommandLine.Model.PositionalParamSpec
import picocli.CommandLine.ParseResult

/**
 * The CLI as picocli builds it from {@link MainProgram}: its command tree written as the lines of
 * {@code cli/commands.txt}, and the command a list of arguments parses as.
 *
 * <p>A line per command, option and positional parameter, the command's full name first:
 * <pre>
 * DataPallas job burst | command
 * DataPallas job burst -c, --config | option | &lt;configFile&gt; String | optional
 * DataPallas job burst [0] | parameter | &lt;inputFile&gt; String | required
 * </pre>
 * A flag takes no value; "repeatable" takes the option more than once; "exclusive with" names the options of its
 * group that cannot be given together with it; "takes unknown arguments" is a command that passes on what it does not
 * declare.
 */
final class CliTree {

	private CliTree() {
	}

	/** A fresh picocli tree of the real CLI, as the launchers and the server build it. */
	static CommandLine cli() {
		new CommandLine(new MainProgram())
	}

	/** Every command, option and positional parameter of the tree, a line each, in the tree's order. */
	static List<String> lines() {
		List<String> lines = []
		walk(cli().commandSpec, lines)
		lines
	}

	/**
	 * The command {@code arguments} parse as (e.g. {@code job burst}), parsed by the real tree, which executes
	 * nothing; an argument the tree does not know fails the parse with picocli's own message.
	 */
	static String commandOf(List<String> arguments) {
		ParseResult parsed = cli().parseArgs(arguments as String[])
		List<String> names = []
		for (ParseResult at = parsed.subcommand(); at != null; at = at.subcommand()) {
			names << at.commandSpec().name()
		}
		names.join(' ')
	}

	private static void walk(CommandSpec command, List<String> lines) {
		String name = command.qualifiedName(' ')
		List<String> notes = command.aliases() ? ["aliases: ${command.aliases().join(', ')}".toString()] : []
		if (!command.unmatchedArgsBindings().isEmpty()) {
			notes << 'takes unknown arguments'
		}
		lines << ([name, 'command'] + notes).join(' | ')
		command.options().each { OptionSpec option ->
			lines << ([name + ' ' + option.names().join(', '), 'option', valueOf(option)] + qualities(option)).join(' | ')
		}
		command.positionalParameters().each { PositionalParamSpec parameter ->
			lines << ([name + " [${parameter.index()}]", 'parameter', valueOf(parameter)] + qualities(parameter))
					.join(' | ')
		}
		command.subcommands().values().collect { CommandLine sub -> sub.commandSpec }.unique()
				.each { CommandSpec sub -> walk(sub, lines) }
	}

	private static String valueOf(ArgSpec arg) {
		if (arg.arity().max() == 0) {
			return 'flag'
		}
		String type = arg.type().simpleName
		List<Class<?>> elements = arg.auxiliaryTypes().toList()
		if (arg.multiValue && elements && elements != [arg.type()]) {
			type += "<${elements*.simpleName.join(', ')}>"
		}
		"${arg.paramLabel()} $type"
	}

	/**
	 * Required or optional on the command line; for an option of a group, as its group is (picocli's own
	 * {@code required()} means required within the group).
	 */
	private static List<String> qualities(ArgSpec arg) {
		boolean required = arg.group() == null ? arg.required() : arg.group().multiplicity().min() > 0
		List<String> qualities = [required ? 'required' : 'optional']
		if (arg.multiValue && arg instanceof OptionSpec) {
			qualities << 'repeatable'
		}
		if (arg.group()?.exclusive()) {
			List<String> others = arg.group().options().findAll { OptionSpec other -> !other.is(arg) }
					.collect { OptionSpec other -> other.shortestName() }
			qualities << "exclusive with ${others.join(', ')}".toString()
		}
		qualities
	}
}
