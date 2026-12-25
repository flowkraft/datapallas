package com.flowkraft.reporting.dsl.common;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Deque;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import groovy.lang.Closure;

/**
 * The words of the widgets' DSLs and what each of them takes, read from the two places that know: the keywords of the
 * {@code *OptionsScript} classes ({@link Takes}) and, for a library's own words, {@code dsl/widget-words.txt}, which is written from
 * the libraries.
 */
final class DslWords {

	static {
		DSLPrinciplesReadme.iAmImportantReadme();
	}

	private DslWords() {
	}

	/** What a word takes. */
	static final class Taken {
		/** Kinds of values, as the list names them: {@code text}, {@code number}, {@code true/false}, {@code list}, ... */
		final Set<String> kinds = new LinkedHashSet<>();
		/** The words it is one of. */
		final Set<String> words = new LinkedHashSet<>();
		/** The whole numbers it takes, null when it takes none or any number. */
		Integer from;
		Integer to;
		/** Several values one after the other. */
		boolean many;
		boolean columns;
		boolean mayBeGone;
		/** Its block has a name before it, {@code parameter('country') { }}, which queries ask for it by. */
		boolean named;
		/** What stands in its block; null when anything can. */
		Block block;

		boolean takes(String kind) {
			return kinds.contains(kind);
		}

		boolean takesAnything() {
			return takes("anything");
		}

		private static final Pattern ONE = Pattern.compile("'([^']*)'|(\\d+)?\\.\\.(\\d+)?|(\\S+)");

		private Taken add(String notation) {
			Matcher one = ONE.matcher(notation);
			while (one.find()) {
				if (one.group(1) != null)
					words.add(one.group(1));
				else if (one.group(4) != null)
					kinds.add(one.group(4));
				else {
					from = one.group(2) == null ? null : Integer.valueOf(one.group(2));
					to = one.group(3) == null ? null : Integer.valueOf(one.group(3));
					kinds.add("whole");
				}
			}
			return this;
		}

		/** As a person is told: {@code true, false or 'percent'}. */
		String said() {
			List<String> all = new ArrayList<>(words.stream().map(word -> "'" + word + "'").toList());
			if (takes("true/false"))
				all.addAll(0, List.of("true", "false"));
			if (columns)
				all.add(many ? "the names of columns" : "the name of a column");
			else if (takes("text") && !takes("currency"))
				all.add("a text in quotes");
			if (takes("currency"))
				all.add("the three letters of a currency, as 'EUR'");
			if (takes("whole"))
				all.add("a whole number" + (from == null ? "" : to == null ? " from " + from + " up" : " from " + from + " to " + to));
			else if (takes("number"))
				all.add("a number");
			if (takes("list"))
				all.add("a list, as [1, 2]");
			if (takes("block"))
				all.add("a block { }");
			return orOf(all);
		}
	}

	/**
	 * The words that can stand in a block.
	 *
	 * @param name    as its person writes it ({@code legend})
	 * @param setters the class whose keywords they are, if any
	 * @param places  the places of the list whose words they are
	 * @param each    the block has a line for each column of the data, and each of them takes this
	 * @param instead what is written here for a word known from elsewhere
	 */
	record Block(String name, Class<?> setters, List<String> places, Taken each, Map<String, String> instead) {

		/** What a word takes here, null when it is not one of this block's. */
		Taken takenBy(String word) {
			if (each != null)
				return each;
			Taken taken = setters == null ? null : bySetters(setters, word);
			for (String place : places) {
				String there = LISTED.containsKey(place + "." + word) ? place + "." + word : LISTED.containsKey(place + ".*") ? place + ".*" : null;
				if (there != null && taken == null)
					taken = listed(new Taken(), word, List.of(there));
			}
			return taken;
		}

		/** Its words, in the order of the alphabet. */
		Set<String> words() {
			Set<String> all = new TreeSet<>();
			if (setters != null)
				keywordsOf(setters).map(Method::getName).forEach(all::add);
			for (String place : places)
				all.addAll(CHILDREN.getOrDefault(place, Set.of()));
			return all;
		}

		/** Where in it, or in a block inside it, a word stands: the blocks on the way, null when nowhere or in more than one place. */
		List<String> wayTo(String word) {
			record Step(Block block, List<String> way) {
			}
			Deque<Step> next = new ArrayDeque<>(List.of(new Step(this, List.of())));
			List<String> found = null;
			while (!next.isEmpty()) {
				Step step = next.poll();
				if (found != null && step.way.size() > found.size())
					break;
				for (String known : step.block.words()) {
					if (known.equals(word)) {
						if (found != null)
							return null;
						found = step.way;
						continue;
					}
					Taken taken = known.equals("*") ? step.block.takenBy("y") : step.block.takenBy(known);
					if (taken.block != null && taken.block.each == null && step.way.size() < 6)
						next.add(new Step(taken.block, Stream.concat(step.way.stream(), Stream.of(known.equals("*") ? "y" : known)).toList()));
				}
			}
			return found;
		}
	}

	// ── The keywords of a class ──────────────────────────────────────────────

	/** Not words of the DSL: what the parser reads back, and what every script has. */
	private static final Set<String> NOT_WORDS = Set.of("run", "main", "methodMissing", "propertyMissing");

	private static Stream<Method> keywordsOf(Class<?> setters) {
		return Stream.of(setters.getDeclaredMethods()).filter(m -> Modifier.isPublic(m.getModifiers()) && !Modifier.isStatic(m.getModifiers())
				&& !m.isSynthetic() && !NOT_WORDS.contains(m.getName()) && m.getParameterCount() > 0);
	}

	/** Its forms count as one: {@code stacked(boolean)} and {@code stacked(String)}. */
	private static Taken bySetters(Class<?> setters, String word) {
		List<Method> forms = keywordsOf(setters).filter(m -> m.getName().equals(word)).toList();
		if (forms.isEmpty())
			return null;
		Taken taken = new Taken();
		for (Method form : forms) {
			Class<?> type = form.getParameterTypes()[form.getParameterCount() - 1];
			Takes says = form.getAnnotation(Takes.class);
			taken.many |= form.isVarArgs();
			taken.named |= type == Closure.class && form.getParameterCount() == 2;
			if (says != null && says.columns()) {
				taken.columns = true;
				taken.mayBeGone = says.mayBeGone();
			}
			if (says != null && !says.value().isEmpty()) {
				taken.add(says.value());
			} else if (type == Closure.class) {
				taken.kinds.add("block");
				taken.block = blockOf(word, says);
			} else if (says != null && says.listed().length > 0) {
				listed(taken, word, Arrays.asList(says.listed()));
			} else if (type != Map.class) { // the same as the block, written in brackets
				taken.kinds.add(kindOf(type.isArray() ? type.getComponentType() : type));
			}
		}
		return taken;
	}

	private static Block blockOf(String word, Takes says) {
		if (says == null)
			return null;
		List<String> places = Arrays.asList(says.listed());
		if (says.columns()) {
			Taken each = listed(new Taken(), word, places);
			return new Block(word, null, List.of(), each, Map.of());
		}
		Map<String, String> instead = Stream.of(says.instead()).map(pair -> pair.split(": ", 2)).collect(Collectors.toMap(pair -> pair[0], pair -> pair[1]));
		return new Block(word, says.block() == void.class ? null : says.block(), places, null, instead);
	}

	private static String kindOf(Class<?> type) {
		if (type == boolean.class || type == Boolean.class)
			return "true/false";
		if (type == int.class || type == Integer.class || type == long.class)
			return "whole";
		if (Number.class.isAssignableFrom(type) || type == double.class)
			return "number";
		if (Collection.class.isAssignableFrom(type))
			return "list";
		return type == String.class ? "text" : "anything";
	}

	/** The block a script's code begins with, {@code chart { }}; null for a DSL whose words are not written down here. */
	static Block rootOf(Class<?> script) {
		Method root = keywordsOf(script).filter(m -> m.isAnnotationPresent(Takes.class)).findFirst().orElse(null);
		return root == null ? null : blockOf(root.getName(), root.getAnnotation(Takes.class));
	}

	/** Whether a name and no block is a whole widget. */
	static boolean isWholeByName(Class<?> script, String root) {
		return keywordsOf(script).anyMatch(m -> m.getName().equals(root) && m.getParameterCount() == 1 && m.getParameterTypes()[0] == String.class);
	}

	/** The words one form of a keyword is one of, as {@link Takes} lists them. */
	static Set<String> wordsOf(Class<?> setters, String keyword) {
		return bySetters(setters, keyword).words;
	}

	// ── The list ─────────────────────────────────────────────────────────────

	private static final Map<String, String> LISTED = read();
	/** The words of each place that has some. */
	private static final Map<String, Set<String>> CHILDREN = new HashMap<>();
	static {
		for (String place : LISTED.keySet()) {
			int dot = place.lastIndexOf('.');
			if (dot > 0)
				CHILDREN.computeIfAbsent(place.substring(0, dot), p -> new TreeSet<>()).add(place.substring(dot + 1));
		}
	}

	private static Taken listed(Taken taken, String word, List<String> places) {
		for (String place : places)
			taken.add(Objects.requireNonNull(LISTED.get(place), place));
		if (taken.takes("block") && places.stream().anyMatch(CHILDREN::containsKey))
			taken.block = new Block(word, null, places, null, Map.of());
		return taken;
	}

	private static Map<String, String> read() {
		Map<String, String> listed = new TreeMap<>();
		try (BufferedReader in = new BufferedReader(
				new InputStreamReader(DslWords.class.getResourceAsStream("/dsl/widget-words.txt"), StandardCharsets.UTF_8))) {
			for (String line : in.lines().toList()) {
				String[] parts = line.split(" \\| ", 2);
				if (parts.length == 2)
					listed.put(parts[0], parts[1]);
			}
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		return listed;
	}

	/** {@code a, b or c}. */
	static String orOf(List<String> all) {
		int last = all.size() - 1;
		return last < 1 ? String.join("", all) : String.join(", ", all.subList(0, last)) + " or " + all.get(last);
	}
}
