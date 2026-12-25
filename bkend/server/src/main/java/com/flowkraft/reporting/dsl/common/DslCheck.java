package com.flowkraft.reporting.dsl.common;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Currency;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Consumer;

import org.codehaus.groovy.ast.CodeVisitorSupport;
import org.codehaus.groovy.ast.Parameter;
import org.codehaus.groovy.ast.expr.BinaryExpression;
import org.codehaus.groovy.ast.expr.ClosureExpression;
import org.codehaus.groovy.ast.expr.ConstantExpression;
import org.codehaus.groovy.ast.expr.DeclarationExpression;
import org.codehaus.groovy.ast.expr.Expression;
import org.codehaus.groovy.ast.expr.GStringExpression;
import org.codehaus.groovy.ast.expr.ListExpression;
import org.codehaus.groovy.ast.expr.MapEntryExpression;
import org.codehaus.groovy.ast.expr.MapExpression;
import org.codehaus.groovy.ast.expr.MethodCallExpression;
import org.codehaus.groovy.ast.expr.PropertyExpression;
import org.codehaus.groovy.ast.expr.TupleExpression;
import org.codehaus.groovy.ast.expr.UnaryMinusExpression;
import org.codehaus.groovy.ast.expr.UnaryPlusExpression;
import org.codehaus.groovy.ast.expr.VariableExpression;
import org.codehaus.groovy.ast.stmt.BlockStatement;
import org.codehaus.groovy.ast.stmt.ExpressionStatement;
import org.codehaus.groovy.ast.stmt.ForStatement;
import org.codehaus.groovy.ast.stmt.IfStatement;
import org.codehaus.groovy.ast.stmt.Statement;
import org.codehaus.groovy.ast.stmt.TryCatchStatement;
import org.codehaus.groovy.ast.stmt.WhileStatement;
import org.codehaus.groovy.control.CompilationUnit;
import org.codehaus.groovy.control.MultipleCompilationErrorsException;
import org.codehaus.groovy.control.Phases;

import com.flowkraft.reporting.dsl.common.DslWords.Block;
import com.flowkraft.reporting.dsl.common.DslWords.Taken;

/**
 * What is wrong with the code of a chart, a table, a pivot or a slicer, each mistake with its line, its word and what can stand there:
 * a word that does not exist, a value it does not take, an axis that ends before it starts, a column the data does not have.
 *
 * <p>The code is read and not run. What only its run can tell (a value it works out, a name it made itself) is left alone, so
 * nothing is said of code that is right. The words come from {@link DslWords}.
 */
public final class DslCheck {

	static {
		DSLPrinciplesReadme.iAmImportantReadme();
	}

	/** Longer lists of words are left out of a message. */
	private static final int WORDS_TO_READ = 26;

	/** One mistake: the line it stands in (from 1; 0 for one nobody knows), the word it is about ("" for none) and what a person is told. */
	public record Problem(int line, String word, String message) {
	}

	/**
	 * What is wrong with the code of a widget, in the order of its lines; empty when nothing is.
	 *
	 * @param script  the class the code runs on ({@code ChartOptionsScript})
	 * @param columns the columns of the widget's data: another name is a mistake, and so is a second widget. null for the code of a
	 *                report, which has a block for each of its widgets and whose data nobody asked for yet
	 */
	public static List<Problem> problemsIn(Class<?> script, String code, Collection<String> columns) {
		return DslWords.rootOf(script) == null ? List.of() : new DslCheck(script, columns, false).check(code);
	}

	/** The same for code the Canvas wrote for its page: a column that is gone where it changes nothing is no mistake of anybody. */
	public static List<Problem> problemsToPublish(Class<?> script, String code, Collection<String> columns) {
		return new DslCheck(script, columns, true).check(code);
	}

	/** The words a keyword of a class is one of. */
	public static Set<String> wordsOf(Class<?> setters, String keyword) {
		return DslWords.wordsOf(setters, keyword);
	}

	private static final Block NO_BLOCK = new Block("", null, List.of(), null, Map.of());

	private final Block root;
	/** {@code slicer('channel')}: the name says it all. */
	private final boolean isWholeByName;
	private final Set<String> columns;
	private final boolean isWrittenByTheCanvas;
	private final List<Problem> problems = new ArrayList<>();
	/** The names the code gives something itself. */
	private final Set<String> ownNames = new HashSet<>();
	/** The names of the blocks that have one, in small letters. */
	private final Set<String> blockNames = new HashSet<>();

	private DslCheck(Class<?> script, Collection<String> columns, boolean isWrittenByTheCanvas) {
		this.root = DslWords.rootOf(script);
		this.isWholeByName = DslWords.isWholeByName(script, root.name());
		this.columns = columns == null ? null : new TreeSet<>(columns);
		this.isWrittenByTheCanvas = isWrittenByTheCanvas;
	}

	private List<Problem> check(String code) {
		Statement read;
		try {
			read = read(code);
		} catch (MultipleCompilationErrorsException e) {
			return List.of(DslErrors.problemOf(e, code));
		}
		read.visit(new OwnNames());
		int blocks = topLevel(read);
		if (blocks == 0 && problems.isEmpty())
			say(1, root.name(), "The code begins with " + root.name() + " { and ends with }.");
		problems.sort((a, b) -> Integer.compare(a.line, b.line));
		return problems;
	}

	private static Statement read(String code) {
		CompilationUnit unit = new CompilationUnit();
		unit.addSource(DslErrors.FILE, code);
		unit.compile(Phases.CONVERSION);
		return unit.getAST().getModules().get(0).getStatementBlock();
	}

	// ── The code, statement by statement ─────────────────────────────────────

	/** How many blocks of the widget there are. Everything else a person writes stands in one of them. */
	private int topLevel(Statement read) {
		int blocks = 0;
		for (Statement statement : ((BlockStatement) read).getStatements()) {
			MethodCallExpression call = callOf(statement);
			if (call == null && statement instanceof ExpressionStatement one && one.getExpression() instanceof MethodCallExpression after
					&& after.getObjectExpression() instanceof MethodCallExpression first && first.isImplicitThis()) {
				call = first; // chart { … } sort 'largest'
				outside(new Word(after.getMethodAsString(), valuesOf(after), after));
			}
			if (call != null && root.name().equals(call.getMethodAsString())) {
				List<Expression> values = valuesOf(call);
				if (++blocks > 1 && columns != null)
					say(call, root.name(), "There is one " + root.name() + " { } in the code of a widget: this is one more.");
				Expression last = values.isEmpty() ? null : values.get(values.size() - 1);
				if (last instanceof ClosureExpression body)
					block(root, body.getCode());
				else if (values.size() != 1 || !isWholeByName)
					say(call, root.name(), "The settings stand in a block: " + root.name() + " { … }.");
			} else {
				statement(NO_BLOCK, statement, this::outside);
			}
		}
		return blocks;
	}

	private void outside(Word word) {
		List<String> way = root.wayTo(word.name);
		if (way != null)
			say(word.at, word.name, word.name + " stands inside " + root.name() + " { }" + (way.isEmpty() ? "." : ": " + written(way, word.name) + "."));
		else
			say(word.at, word.name, "The code begins with " + root.name() + " { , not with " + word.name + ".");
	}

	/** A word that stands at the start of a line, and the values after it; null when nothing follows. */
	private record Word(String name, List<Expression> values, Expression at) {
	}

	private void block(Block block, Statement code) {
		Map<String, Limit> limits = new HashMap<>();
		statements(code, statement -> statement(block, statement, word -> word(block, word, limits)));
	}

	/** Each statement of a block, those that run on a condition or again and again too. */
	private void statements(Statement code, Consumer<Statement> each) {
		if (code instanceof BlockStatement several)
			several.getStatements().forEach(one -> statements(one, each));
		else if (code instanceof IfStatement either) {
			statements(either.getIfBlock(), each);
			statements(either.getElseBlock(), each);
		} else if (code instanceof ForStatement again)
			statements(again.getLoopBlock(), each);
		else if (code instanceof WhileStatement again)
			statements(again.getLoopBlock(), each);
		else if (code instanceof TryCatchStatement tried)
			statements(tried.getTryStatement(), each);
		else if (code instanceof ExpressionStatement)
			each.accept(code);
	}

	private void statement(Block block, Statement statement, Consumer<Word> word) {
		if (!(statement instanceof ExpressionStatement one))
			return;
		Expression expression = one.getExpression();
		String label = statement.getStatementLabels() == null ? null : statement.getStatementLabels().get(0);
		if (label != null) {
			say(expression, label, "Write " + label + " " + (expression instanceof ClosureExpression ? "{ … }" : asWritten(expression)) + ", without the colon.");
			return;
		}
		if (expression instanceof MethodCallExpression call)
			call(block, call, word);
		else if (expression instanceof VariableExpression name && !ownNames.contains(name.getName()))
			word.accept(new Word(name.getName(), null, name));
		else if (expression instanceof BinaryExpression set && !(set instanceof DeclarationExpression) && set.getOperation().getText().equals("=")) {
			Expression left = set.getLeftExpression();
			if (left instanceof VariableExpression name && block.takenBy(name.getName()) != null)
				say(left, name.getName(), "Write " + name.getName() + " " + asWritten(set.getRightExpression()) + ", without the =.");
			else if (left instanceof PropertyExpression path)
				path(path, asWritten(set.getRightExpression()));
		} else if (expression instanceof BinaryExpression minus && minus.getOperation().getText().equals("-")
				&& minus.getLeftExpression() instanceof VariableExpression name && !ownNames.contains(name.getName())) {
			belowZero(block, name.getName(), minus, word); // `min -10` reads as `min` less 10
		} else if (expression instanceof PropertyExpression path) {
			if (path.getObjectExpression() instanceof MethodCallExpression before) // type 'bar', and the next line after that comma
				call(block, before, word);
			path(path, "…");
		}
	}

	private void belowZero(Block block, String name, BinaryExpression minus, Consumer<Word> word) {
		Taken taken = block.takenBy(name);
		if (taken != null && (taken.takesAnything() || (taken.takes("number") && !taken.takes("whole"))))
			say(minus, name, "A number below zero stands in brackets: " + name + "(-" + minus.getRightExpression().getText() + ").");
		else {
			Expression below = new UnaryMinusExpression(minus.getRightExpression());
			below.setSourcePosition(minus);
			word.accept(new Word(name, List.of(below), minus));
		}
	}

	private void call(Block block, MethodCallExpression call, Consumer<Word> word) {
		String name = call.getMethodAsString();
		Expression on = call.getObjectExpression();
		if (name == null)
			return;
		if (call.isImplicitThis()) {
			if (!ownNames.contains(name))
				word.accept(new Word(name, valuesOf(call), call));
		} else if (on instanceof MethodCallExpression before && before.isImplicitThis() && block.takenBy(before.getMethodAsString()) != null) {
			call(block, before, word);
			say(call, name, name + " stands on a line of its own.");
		} else {
			List<Expression> values = valuesOf(call);
			path(new PropertyExpression(on, name), values.size() == 1 ? asWritten(values.get(0)) : "…", call);
		}
	}

	/** {@code title.display true}: one word inside the other is written as blocks. Left alone when it begins with something the code made. */
	private void path(PropertyExpression path, String value) {
		path(path, value, path);
	}

	private void path(PropertyExpression path, String value, Expression at) {
		List<String> names = new ArrayList<>();
		Expression first = path;
		while (first instanceof PropertyExpression inner && inner.getPropertyAsString() != null) {
			names.add(0, inner.getPropertyAsString());
			first = inner.getObjectExpression();
		}
		if (!(first instanceof VariableExpression start) || start.isThisExpression() || ownNames.contains(start.getName())
				|| Character.isUpperCase(start.getName().charAt(0)))
			return;
		names.add(0, start.getName());
		String last = names.remove(names.size() - 1);
		say(at, start.getName(), "Write it as blocks: " + written(names, last + " " + value) + ".");
	}

	// ── One word ─────────────────────────────────────────────────────────────

	private record Limit(double number, int line) {
	}

	private void word(Block block, Word word, Map<String, Limit> limits) {
		if (block.each() != null) {
			column(word.name, word.at, true);
			values(block.each(), word);
			return;
		}
		Taken taken = block.takenBy(word.name);
		if (taken == null) {
			unknown(block, word);
			return;
		}
		values(taken, word);
		Number number = word.values != null && word.values.size() == 1 ? numberIn(word.values.get(0)) : null;
		if (number != null)
			limits(block, word, number.doubleValue(), limits);
	}

	private void unknown(Block block, Word word) {
		String name = word.name;
		String here = block.name() + " { }";
		if (block.instead().containsKey(name)) {
			say(word.at, name, name + " is not a word of " + here + ": write " + block.instead().get(name) + ".");
			return;
		}
		String meant = nearest(name, block.words());
		List<String> way = root.wayTo(name);
		StringBuilder says = new StringBuilder(name + " is not a word of " + here + ".");
		if (meant != null)
			says.append(" Did you mean ").append(meant).append("?");
		if (way != null)
			says.append(" ").append(name).append(way.isEmpty() ? " stands right in " + root.name() + " { }." : " stands in " + written(way, name + " …") + ".");
		else if (meant == null) {
			List<String> words = block.words().stream().filter(one -> !one.equals("*")).toList();
			if (words.size() <= WORDS_TO_READ)
				says.append(" It takes ").append(String.join(", ", words)).append(".");
			else if (block.places().stream().anyMatch(place -> place.startsWith("chart.")))
				says.append(" The words of Chart.js are on chartjs.org.");
			else
				says.append(" The words of Tabulator are on tabulator.info.");
		}
		say(word.at, name, says.toString());
	}

	/** {@code min 100; max 10}: what starts where something ends. The same number is no axis, though a width can be no other. */
	private void limits(Block block, Word word, double number, Map<String, Limit> limits) {
		boolean isLeast = word.name.startsWith("min");
		if (!isLeast && !word.name.startsWith("max") && !word.name.startsWith("suggestedM"))
			return;
		limits.put(word.name, new Limit(number, word.at.getLineNumber()));
		String least = word.name.replaceFirst("^max", "min").replace("Max", "Min");
		String most = word.name.replaceFirst("^min", "max").replace("Min", "Max");
		Limit min = limits.get(least);
		Limit max = limits.get(most);
		if (min == null || max == null || min.number < max.number || (min.number == max.number && !least.equals("min")))
			return;
		say(word.at, word.name, least + " (" + plain(min.number) + ") has to be below " + most + " (" + plain(max.number) + ").");
	}

	private static String plain(double number) {
		return number == Math.rint(number) && Math.abs(number) < 1e15 ? String.valueOf((long) number) : String.valueOf(number);
	}

	// ── What stands after a word ─────────────────────────────────────────────

	private void values(Taken taken, Word word) {
		if (word.values == null || word.values.isEmpty()) {
			say(word.at, word.name, word.name + " takes " + taken.said() + ": nothing stands after it.");
			return;
		}
		if (taken.takesAnything())
			return;
		if (taken.named) {
			named(taken, word);
			return;
		}
		if (taken.kinds.size() == 1 && taken.takes("function") && taken.words.isEmpty()) {
			say(word.at, word.name, word.name + " is a function of the page, which code here cannot hold.");
			return;
		}
		if (word.values.size() > 1 && !taken.many && !taken.takes("list")) {
			say(word.at, word.name, word.name + " takes one value, with no comma after it.");
			return;
		}
		boolean isList = word.values.size() > 1 && !taken.many;
		for (Expression value : isList ? List.<Expression>of() : word.values)
			value(taken, word, value);
	}

	/** {@code parameter('country') { … }}: the name is one a query can ask for, {@code ${country}}, and each has its own. */
	private void named(Taken taken, Word word) {
		Expression first = word.values.get(0);
		if (word.values.size() != 2 || !(word.values.get(1) instanceof ClosureExpression body) || first instanceof ClosureExpression) {
			say(word.at, word.name, word.name + " takes a name and a block: " + word.name + "('country') { … }.");
			return;
		}
		if (first instanceof VariableExpression name && !ownNames.contains(name.getName()))
			say(first, word.name, "Put " + name.getName() + " in quotes: " + word.name + "('" + name.getName() + "').");
		else if (first instanceof ConstantExpression constant) {
			String name = constant.getText();
			if (!name.matches("[A-Za-z_]\\w*"))
				say(first, word.name, "'" + name + "' cannot be a name: it has letters, digits and _ only, and begins with a letter.");
			else if (!blockNames.add(name.toLowerCase(Locale.ROOT)))
				say(first, word.name, "There is a " + word.name + " '" + name + "' already: each has a name of its own.");
		}
		block(taken.block, body.getCode());
	}

	private void value(Taken taken, Word word, Expression value) {
		if (value instanceof ClosureExpression body) {
			if (!taken.takes("block"))
				wrong(taken, word, value, "a block");
			else if (taken.block != null)
				block(taken.block, body.getCode());
		} else if (value instanceof MapExpression map) {
			if (!taken.takes("block"))
				wrong(taken, word, value, "a block");
			else if (taken.block != null)
				map(taken.block, map);
		} else if (value instanceof ListExpression) {
			if (!taken.takes("list"))
				wrong(taken, word, value, taken.many ? "a list: the names follow each other, as " + word.name + " 'a', 'b'" : "a list");
		} else if (value instanceof VariableExpression name && !ownNames.contains(name.getName()) && !name.isThisExpression()) {
			say(value, word.name, "Put " + name.getName() + " in quotes: " + word.name + " '" + name.getName() + "'.");
		} else if (numberIn(value) != null) {
			number(taken, word, value, numberIn(value));
		} else if (value instanceof ConstantExpression constant && constant.getValue() instanceof Boolean) {
			if (!taken.takes("true/false"))
				wrong(taken, word, value, value.getText());
		} else if (value instanceof ConstantExpression constant && constant.getValue() instanceof String text) {
			text(taken, word, value, text);
		} else if (value instanceof ConstantExpression) {
			wrong(taken, word, value, "nothing");
		} else if (value instanceof GStringExpression && !taken.takes("text") && taken.words.isEmpty()) {
			wrong(taken, word, value, "a text");
		}
	}

	private void map(Block block, MapExpression map) {
		Map<String, Limit> limits = new HashMap<>();
		for (MapEntryExpression entry : map.getMapEntryExpressions())
			if (entry.getKeyExpression() instanceof ConstantExpression key)
				word(block, new Word(key.getText(), List.of(entry.getValueExpression()), entry), limits);
	}

	private void number(Taken taken, Word word, Expression value, Number number) {
		if (taken.takes("number") && !taken.takes("whole"))
			return;
		if (taken.takes("whole")) {
			boolean isWhole = number.doubleValue() == Math.rint(number.doubleValue()) && !number.toString().contains(".");
			if (isWhole && (taken.from == null || number.longValue() >= taken.from) && (taken.to == null || number.longValue() <= taken.to))
				return;
			wrong(taken, word, value, number.toString());
		} else if (taken.takes("text")) {
			say(value, word.name, "Put " + number + " in quotes: " + word.name + " '" + number + "'.");
		} else {
			wrong(taken, word, value, number.toString());
		}
	}

	private void text(Taken taken, Word word, Expression value, String text) {
		if (taken.words.contains(text))
			return;
		if (taken.columns) {
			if (!taken.mayBeGone || !isWrittenByTheCanvas)
				column(text, value, false);
			return;
		}
		if (taken.takes("currency")) {
			if (!isCurrency(text))
				wrong(taken, word, value, "'" + text + "'");
			return;
		}
		if (taken.takes("text"))
			return;
		boolean isNumber = text.matches("-?\\d+(\\.\\d+)?");
		if ((isNumber && (taken.takes("number") || taken.takes("whole"))) || ((text.equals("true") || text.equals("false")) && taken.takes("true/false"))) {
			say(value, word.name, "Write " + word.name + " " + text + ", without quotes.");
			return;
		}
		String meant = nearest(text, taken.words);
		if (meant != null)
			say(value, word.name, word.name + " does not take '" + text + "'. Did you mean '" + meant + "'?");
		else
			wrong(taken, word, value, "'" + text + "'");
	}

	private void wrong(Taken taken, Word word, Expression value, String given) {
		say(value, word.name, word.name + " takes " + taken.said() + ", not " + given + ".");
	}

	private static boolean isCurrency(String code) {
		try {
			return Currency.getInstance(code) != null;
		} catch (IllegalArgumentException e) {
			return false;
		}
	}

	// ── The columns of the data ──────────────────────────────────────────────

	private void column(String name, Expression at, boolean isALine) {
		if (columns == null || (isALine && isWrittenByTheCanvas) || columns.contains(name) || ownNames.contains(name))
			return;
		int dot = name.indexOf('.');
		if (dot > 0 && columns.contains(name.substring(0, dot)))
			return; // a value inside a value
		String meant = nearest(name, columns);
		String has = columns.size() <= WORDS_TO_READ ? " It has " + String.join(", ", columns) + "." : "";
		say(at, name, "The data has no column " + name + "." + (meant != null ? " Did you mean " + meant + "?" : has));
	}

	// ── Reading and saying ───────────────────────────────────────────────────

	/** The names the code declares or sets, and the columns a pivot makes itself: {@code derivedAttributes { year "…" }}. */
	private final class OwnNames extends CodeVisitorSupport {
		@Override
		public void visitDeclarationExpression(DeclarationExpression made) {
			Expression left = made.getLeftExpression();
			if (left instanceof TupleExpression several)
				several.getExpressions().forEach(one -> ownNames.add(one.getText()));
			else
				ownNames.add(left.getText());
			super.visitDeclarationExpression(made);
		}

		@Override
		public void visitBinaryExpression(BinaryExpression set) {
			if (set.getOperation().getText().equals("=") && set.getLeftExpression() instanceof VariableExpression name
					&& root.wayTo(name.getName()) == null && nearest(name.getName(), root.words()) == null)
				ownNames.add(name.getName());
			super.visitBinaryExpression(set);
		}

		@Override
		public void visitForLoop(ForStatement again) {
			if (again.getVariable() != null)
				ownNames.add(again.getVariable().getName());
			super.visitForLoop(again);
		}

		@Override
		public void visitClosureExpression(ClosureExpression closure) {
			if (closure.getParameters() != null)
				for (Parameter given : closure.getParameters())
					ownNames.add(given.getName());
			super.visitClosureExpression(closure);
		}

		@Override
		public void visitMethodCallExpression(MethodCallExpression call) {
			if ("derivedAttributes".equals(call.getMethodAsString()))
				for (Expression value : valuesOf(call)) {
					if (value instanceof ClosureExpression body)
						statements(body.getCode(), one -> {
							MethodCallExpression made = callOf(one);
							if (made != null)
								ownNames.add(made.getMethodAsString());
						});
					else if (value instanceof MapExpression map)
						map.getMapEntryExpressions().forEach(entry -> ownNames.add(entry.getKeyExpression().getText()));
				}
			super.visitMethodCallExpression(call);
		}
	}

	private static MethodCallExpression callOf(Statement statement) {
		return statement instanceof ExpressionStatement one && one.getExpression() instanceof MethodCallExpression call && call.isImplicitThis()
				? call
				: null;
	}

	private static List<Expression> valuesOf(MethodCallExpression call) {
		return call.getArguments() instanceof TupleExpression several ? several.getExpressions() : List.of(call.getArguments());
	}

	private static Number numberIn(Expression value) {
		if (value instanceof ConstantExpression constant && constant.getValue() instanceof Number number)
			return number;
		if (value instanceof UnaryPlusExpression plus)
			return numberIn(plus.getExpression());
		Number number = value instanceof UnaryMinusExpression minus ? numberIn(minus.getExpression()) : null;
		if (number == null)
			return null;
		return number.toString().contains(".") ? (Number) (-number.doubleValue()) : (Number) (-number.longValue());
	}

	private static String asWritten(Expression value) {
		if (value instanceof ConstantExpression constant && constant.getValue() instanceof String text)
			return "'" + text + "'";
		return value instanceof ConstantExpression ? value.getText() : "…";
	}

	/** {@code options { plugins { title … } }}. */
	private static String written(List<String> way, String last) {
		return String.join(" { ", way) + (way.isEmpty() ? "" : " { ") + last + " }".repeat(way.size());
	}

	private void say(Expression at, String word, String message) {
		say(at.getLineNumber(), word, message);
	}

	private void say(int line, String word, String message) {
		problems.add(new Problem(Math.max(line, 1), word, message));
	}

	/** The word somebody meant: the one with the fewest other letters, when most of them are the same. */
	static String nearest(String word, Collection<String> among) {
		String best = null;
		int fewest = Math.max(1, word.length() / 3) + 1;
		String given = word.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
		for (String one : among) {
			String other = one.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
			if (other.isEmpty())
				continue;
			boolean isBeginning = !given.equals(other) && Math.min(given.length(), other.length()) >= 4 && (other.startsWith(given) || given.startsWith(other));
			int apart = isBeginning ? 1 : apart(given, other);
			if (apart < fewest) {
				fewest = apart;
				best = one;
			}
		}
		return best;
	}

	/** How many letters have to be put in, taken out, changed or swapped with the next one to make one word of the other. */
	private static int apart(String a, String b) {
		int[][] cost = new int[a.length() + 1][b.length() + 1];
		for (int i = 0; i <= a.length(); i++)
			cost[i][0] = i;
		for (int j = 0; j <= b.length(); j++)
			cost[0][j] = j;
		for (int i = 1; i <= a.length(); i++)
			for (int j = 1; j <= b.length(); j++) {
				int change = a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1;
				cost[i][j] = Math.min(Math.min(cost[i - 1][j], cost[i][j - 1]) + 1, cost[i - 1][j - 1] + change);
				if (i > 1 && j > 1 && a.charAt(i - 1) == b.charAt(j - 2) && a.charAt(i - 2) == b.charAt(j - 1))
					cost[i][j] = Math.min(cost[i][j], cost[i - 2][j - 2] + 1);
			}
		return cost[a.length()][b.length()];
	}
}
