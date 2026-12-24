package com.flowkraft.reporting.dsl.common;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.codehaus.groovy.control.MultipleCompilationErrorsException;
import org.codehaus.groovy.control.messages.SyntaxErrorMessage;
import org.codehaus.groovy.runtime.InvokerHelper;
import org.codehaus.groovy.syntax.SyntaxException;

import com.flowkraft.reporting.dsl.common.DslCheck.Problem;

import groovy.lang.MissingMethodException;
import groovy.lang.MissingPropertyException;

/** What Groovy says of code it cannot read or run, as the person who wrote the code is told it: the line, and what is wrong there. */
public final class DslErrors {

	private DslErrors() {
	}

	/** The file the code is read and run as, by which its lines are found in a stack. */
	static final String FILE = "code.groovy";

	/** {@code type: 'bar',} as another language writes it. */
	private static final Pattern AS_A_PAIR = Pattern.compile("^\\s*(\\w+)\\s*:\\s*([^\\s,][^,]*?)\\s*(,|$)");

	/** Code that is no code yet: a brace that is not closed, a quote, a stray sign. */
	public static Problem problemOf(MultipleCompilationErrorsException refused, String code) {
		SyntaxException first = refused.getErrorCollector().getErrors().stream().filter(SyntaxErrorMessage.class::isInstance)
				.map(error -> ((SyntaxErrorMessage) error).getCause()).findFirst().orElse(null);
		if (first == null)
			return new Problem(1, "", "This code cannot be read.");
		Problem open = openIn(code);
		if (open != null)
			return open;
		String said = first.getOriginalMessage();
		int line = first.getStartLine();
		if (said.contains("parameterless closure"))
			return new Problem(line, "{", "The { stands on the line of the word it belongs to.");
		int from = first.getStartColumn() - 1;
		String[] lines = code.split("\r?\n", -1);
		for (int i = 0; i < lines.length; i++) {
			Matcher pair = AS_A_PAIR.matcher(lines[i]);
			if (pair.find())
				return new Problem(i + 1, pair.group(1), "Write " + pair.group(1) + " " + pair.group(2) + ", without the colon.");
		}
		String there = line >= 1 && line <= lines.length && from >= 0 && from < lines[line - 1].length() ? lines[line - 1].substring(from).trim() : "";
		String word = there.split("\\s", 2)[0];
		return new Problem(line, word, word.isEmpty() ? "Something is missing at the end of this line." : "“" + word + "” cannot stand here.");
	}

	/** The brace, bracket or quote that has no end, or an end that has no beginning; null when all of them come in pairs. */
	private static Problem openIn(String code) {
		record Open(char sign, int line) {
		}
		Deque<Open> open = new ArrayDeque<>();
		int line = 1;
		for (int i = 0; i < code.length(); i++) {
			char c = code.charAt(i);
			if (c == '\n')
				line++;
			else if (c == '/' && code.startsWith("//", i)) {
				int end = code.indexOf('\n', i);
				i = end < 0 ? code.length() : end - 1;
			} else if (c == '/' && code.startsWith("/*", i)) {
				int end = code.indexOf("*/", i + 2);
				if (end < 0)
					return new Problem(line, "/*", "The comment that begins here has no end: a */ is missing.");
				line += code.substring(i, end).chars().filter(ch -> ch == '\n').count();
				i = end + 1;
			} else if (c == '\'' || c == '"') {
				String quote = code.startsWith(String.valueOf(c).repeat(3), i) ? String.valueOf(c).repeat(3) : String.valueOf(c);
				int end = i + quote.length();
				while (end < code.length() && !code.startsWith(quote, end) && (quote.length() == 3 || code.charAt(end) != '\n'))
					end += code.charAt(end) == '\\' ? 2 : 1;
				if (end >= code.length() || !code.startsWith(quote, end))
					return new Problem(line, quote, "The text that begins here has no end: a " + quote + " is missing.");
				line += code.substring(i, end).chars().filter(ch -> ch == '\n').count();
				i = end + quote.length() - 1;
			} else if ("{[(".indexOf(c) >= 0)
				open.push(new Open(c, line));
			else if ("}])".indexOf(c) >= 0) {
				char wanted = "{[(".charAt("}])".indexOf(c));
				if (open.isEmpty())
					return new Problem(line, String.valueOf(c), "There is one " + c + " too many: nothing is open here.");
				if (open.peek().sign != wanted) {
					Open wrong = open.peek();
					return new Problem(line, String.valueOf(c), "The " + wrong.sign + " of line " + wrong.line + " is still open: a "
							+ "}])".charAt("{[(".indexOf(wrong.sign)) + " is missing before this " + c + ".");
				}
				open.pop();
			}
		}
		return open.isEmpty() ? null
				: new Problem(open.peek().line, String.valueOf(open.peek().sign),
						"The " + open.peek().sign + " of this line is never closed: a " + "}])".charAt("{[(".indexOf(open.peek().sign)) + " is missing.");
	}

	/** What is wrong with code somebody else read or ran. */
	static Problem problemIn(Throwable failed, String code) {
		for (Throwable cause = failed; cause != null; cause = cause.getCause())
			if (cause instanceof MultipleCompilationErrorsException refused)
				return problemOf(refused, code);
		return problemOf(failed);
	}

	/** What went wrong while the code ran, with its line where the stack has it, else 0. */
	static Problem problemOf(Throwable failed) {
		int line = 0;
		for (StackTraceElement step : failed.getStackTrace())
			if (FILE.equals(step.getFileName()) && step.getLineNumber() > 0) {
				line = step.getLineNumber();
				break;
			}
		String said = failed.getMessage();
		if (failed instanceof MissingPropertyException missing)
			said = "There is no " + missing.getProperty() + " here: nothing in this code makes it.";
		else if (failed instanceof MissingMethodException missing)
			said = missing.getMethod() + " cannot take " + InvokerHelper.toArrayString(missing.getArguments()) + ".";
		return new Problem(line, "", said == null || said.isBlank() ? "This cannot be run (" + failed.getClass().getSimpleName() + ")." : said.lines().findFirst().orElse(said));
	}
}
