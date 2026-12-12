package com.sourcekraft.documentburster.common;

import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeoutException;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.zeroturnaround.exec.stream.LogOutputStream;

/**
 * The one short line shown next to a Starting button: what Docker is doing right now, in a few plain
 * words ("Building datapallas-agora-ch2db: step 2 of 7, installing system packages", "Starting container X").
 *
 * <p>A start is one run. {@link #begin} opens it and returns its id, the UI gets that id back with the
 * command's answer and asks for the run's line every few seconds. {@link #within} binds the run to the
 * thread doing the start, so the Docker runners deep inside it need no id passed around: they send their
 * output through {@link #lines}, which logs every line exactly as before and keeps the latest one worth
 * showing, condensed. Lines that say nothing new (build output, layer hashes, network setup) leave the
 * current text as it is.
 *
 * <p>Each text keeps the moment it was first seen, so the UI can say how long the current action has been
 * going: a long npm install shows its own growing time, even while other services print in between.
 *
 * <p>A start that breaks says why ({@link #fail}) and is marked failed. The start runs in the background and its
 * command answers "pending" at once, so this is the only way the page learns of it: it ends the wait and keeps the
 * reason beside the Start button.
 */
public final class StartProgress {

	private static final long KEEP_ENDED_MS = 15 * 60 * 1000L;
	private static final long KEEP_ANY_MS = 6 * 60 * 60 * 1000L;
	private static final int MAX_TEXTS_PER_RUN = 500;

	private static final ThreadLocal<String> CURRENT = new ThreadLocal<>();
	private static final Map<String, Run> RUNS = new ConcurrentHashMap<>();

	private StartProgress() {
	}

	/** Opens a run with its first text and returns its id. */
	public static String begin(String firstText) {
		long now = System.currentTimeMillis();
		RUNS.entrySet().removeIf(e -> e.getValue().expired(now));
		String id = UUID.randomUUID().toString();
		Run run = new Run(now);
		run.say(firstText, now);
		RUNS.put(id, run);
		return id;
	}

	/** Runs the work with the run bound to this thread; the run is marked done when the work returns. */
	public static void within(String id, Runnable work) {
		String before = CURRENT.get();
		CURRENT.set(id);
		try {
			work.run();
		} finally {
			if (before == null) {
				CURRENT.remove();
			} else {
				CURRENT.set(before);
			}
			Run run = id == null ? null : RUNS.get(id);
			if (run != null) {
				run.end(System.currentTimeMillis());
			}
		}
	}

	/** Sets the text of the run bound to this thread; does nothing outside a run. */
	public static void say(String text) {
		say(CURRENT.get(), text);
	}

	static void say(String id, String text) {
		Run run = id == null ? null : RUNS.get(id);
		if (run != null) {
			run.say(text, System.currentTimeMillis());
		}
	}

	/**
	 * Marks the run bound to this thread as one that first builds or downloads images (the first start, an upgrade,
	 * a rebuild): it takes minutes, and the page says so; does nothing outside a run.
	 */
	public static void downloadsOrBuildsImages() {
		Run run = CURRENT.get() == null ? null : RUNS.get(CURRENT.get());
		if (run != null) {
			run.downloadsOrBuildsImages();
		}
	}

	/** Like {@link #say(String)}, and nothing said afterwards replaces it: the first failure stays. */
	public static void fail(String text) {
		fail(CURRENT.get(), text);
	}

	public static void fail(String id, String text) {
		Run run = id == null ? null : RUNS.get(id);
		if (run != null) {
			run.fail(text, System.currentTimeMillis());
		}
	}

	/** {@link #fail(String)} for a start that broke with an exception: "Failed: " and its {@link #reason}. */
	public static void fail(Throwable e) {
		fail("Failed: " + reason(e));
	}

	/**
	 * Why a start broke, in a few words for the line beside its button: the first message in the cause chain that
	 * says something of its own (a wrapper made from its cause alone repeats it), its first line, at most 200
	 * characters. A process timeout says only that: zt-exec's message holds the whole command and all it printed.
	 */
	static String reason(Throwable e) {
		Throwable t = e;
		for (int depth = 0; t != null && depth < 10; depth++) {
			if (t instanceof TimeoutException) {
				return "Docker did not finish in time";
			}
			String message = t.getMessage() == null ? "" : t.getMessage().strip();
			Throwable cause = t.getCause();
			if (cause != null && (message.isEmpty() || message.equals(cause.toString()))) {
				t = cause;
				continue;
			}
			if (message.isEmpty()) {
				return t.getClass().getSimpleName();
			}
			int eol = message.indexOf('\n');
			String first = eol < 0 ? message : message.substring(0, eol).strip();
			return first.length() > 200 ? first.substring(0, 199) + "…" : first;
		}
		return e == null ? "unknown error" : e.getClass().getSimpleName();
	}

	/**
	 * A process output stream for zt-exec: logs each line at INFO on the given logger (null: no logging) and
	 * feeds it to the run bound to the calling thread at the time this is called.
	 */
	public static LogOutputStream lines(Logger log) {
		final String id = CURRENT.get();
		return new LogOutputStream() {
			@Override
			protected void processLine(String line) {
				if (log != null) {
					log.info(line);
				}
				Run run = id == null ? null : RUNS.get(id);
				if (run != null) {
					run.line(line, System.currentTimeMillis());
				}
			}
		};
	}

	/**
	 * The current text of each known run: {id: {text, ageMs, done, failed, downloadsOrBuildsImages}}; unknown ids are
	 * left out.
	 */
	public static Map<String, Map<String, Object>> of(Collection<String> ids) {
		long now = System.currentTimeMillis();
		Map<String, Map<String, Object>> out = new LinkedHashMap<>();
		if (ids == null) {
			return out;
		}
		for (String id : ids) {
			Run run = id == null ? null : RUNS.get(id);
			if (run != null) {
				out.put(id, run.view(now));
			}
		}
		return out;
	}

	static final class Run {
		private final long started;
		private final Condenser condenser = new Condenser();
		private final Map<String, Long> firstSeen = new HashMap<>();
		private String text;
		private long since;
		private boolean failed;
		private boolean done;
		private boolean downloadsOrBuildsImages;
		private long endedAt;

		Run(long now) {
			this.started = now;
		}

		synchronized void line(String raw, long now) {
			say(condenser.next(raw), now);
		}

		synchronized void say(String newText, long now) {
			if (failed || newText == null || newText.isBlank()) {
				return;
			}
			if (firstSeen.size() >= MAX_TEXTS_PER_RUN) {
				firstSeen.clear();
			}
			since = firstSeen.computeIfAbsent(newText, t -> now);
			text = newText;
		}

		synchronized void fail(String newText, long now) {
			if (failed || newText == null || newText.isBlank()) {
				return;
			}
			say(newText, now);
			failed = true;
		}

		synchronized void downloadsOrBuildsImages() {
			downloadsOrBuildsImages = true;
		}

		synchronized void end(long now) {
			done = true;
			endedAt = now;
		}

		synchronized boolean expired(long now) {
			return (done && now - endedAt > KEEP_ENDED_MS) || now - started > KEEP_ANY_MS;
		}

		synchronized Map<String, Object> view(long now) {
			Map<String, Object> v = new LinkedHashMap<>();
			v.put("text", text);
			v.put("ageMs", Math.max(0, now - since));
			v.put("done", done);
			v.put("failed", failed);
			v.put("downloadsOrBuildsImages", downloadsOrBuildsImages);
			return v;
		}
	}

	/**
	 * Turns Docker Compose / BuildKit output lines into short plain texts, one line at a time; null for a
	 * line that says nothing worth showing. Keeps what each BuildKit step (#N) was about, so the output
	 * lines of a long step bring its text back.
	 */
	static final class Condenser {

		private static final Pattern ANSI = Pattern.compile("\u001B\\[[0-9;?]*[A-Za-z]|\\[\\d+[KG]");
		// #12 [datapallas-agora-fe runner  2/14] RUN addgroup ...   |   #9 [datapallas-agora-cs  1/19] FROM mcr...
		private static final Pattern STEP = Pattern
				.compile("^#(\\d+) \\[([\\w.-]+)(?:\\s+[\\w.-]+)?\\s+(\\d+)/(\\d+)\\]\\s+([A-Z]+)\\s*(.*)$");
		// #20 [datapallas-agora-kp] exporting to image   |   #4 [datapallas-agora-ch2db internal] load build context
		private static final Pattern STEP_OTHER = Pattern.compile("^#(\\d+) \\[([\\w.-]+)( internal)?\\]\\s+(.*)$");
		// #63 48.70 Creating user ...   |   #63 DONE 45.2s   |   #5 sha256:abc 1.2MB / 30MB
		private static final Pattern STEP_OUTPUT = Pattern.compile("^#(\\d+) (.*)$");
		// the classic builder: Step 3/10 : RUN npm ci
		private static final Pattern CLASSIC_STEP = Pattern.compile("^Step (\\d+)/(\\d+) : ([A-Z]+)\\s*(.*)$");
		// Container datapallas-agora-ch2db  Creating
		private static final Pattern CONTAINER = Pattern.compile("^Container (\\S+)\\s+(\\w+)\\b.*$");
		// Image datapallas-agora-ch2db Building   |   Image postgres:16 Pulling
		private static final Pattern IMAGE = Pattern.compile("^Image (\\S+)\\s+(\\w+)\\b.*$");
		// older Compose: "postgres Pulling"
		private static final Pattern OLD_PULL = Pattern.compile("^([\\w./:@-]+)\\s+Pulling$");
		// 3f4ca61aafcd Downloading [==>   ]  1.2MB/30MB
		private static final Pattern LAYER = Pattern.compile("^[0-9a-f]{12}\\s+(\\w+).*$");
		private static final Pattern URL = Pattern.compile("https?://([^/\\s\"']+)(\\S*)");

		private final Map<String, String> stepTexts = new HashMap<>();
		private String pullingImage;

		String next(String raw) {
			if (raw == null) {
				return null;
			}
			String line = ANSI.matcher(raw).replaceAll("").strip();
			if (line.isEmpty()) {
				return null;
			}
			Matcher m = STEP.matcher(line);
			if (m.matches()) {
				String what = step(m.group(5), m.group(6));
				String text = what == null ? null
						: "Building " + m.group(2) + ": step " + m.group(3) + " of " + m.group(4) + ", " + what;
				return remember(m.group(1), text);
			}
			m = STEP_OTHER.matcher(line);
			if (m.matches()) {
				return remember(m.group(1), other(m.group(2), m.group(4)));
			}
			m = STEP_OUTPUT.matcher(line);
			if (m.matches()) {
				String rest = m.group(2);
				if (rest.startsWith("DONE") || rest.startsWith("CACHED") || rest.startsWith("ERROR")
						|| rest.startsWith("CANCELED")) {
					return null;
				}
				return stepTexts.get(m.group(1));
			}
			m = CLASSIC_STEP.matcher(line);
			if (m.matches()) {
				String what = step(m.group(3), m.group(4));
				return what == null ? null
						: "Building the image: step " + m.group(1) + " of " + m.group(2) + ", " + what;
			}
			m = CONTAINER.matcher(line);
			if (m.matches()) {
				return container(m.group(1), m.group(2));
			}
			m = IMAGE.matcher(line);
			if (m.matches()) {
				return image(m.group(1), m.group(2));
			}
			m = OLD_PULL.matcher(line);
			if (m.matches()) {
				return image(m.group(1), "Pulling");
			}
			m = LAYER.matcher(line);
			if (m.matches() && pullingImage != null) {
				return "Extracting".equals(m.group(1)) ? "Unpacking the image " + pullingImage
						: "Downloading the image " + pullingImage;
			}
			return null;
		}

		private String remember(String stepId, String text) {
			if (text != null) {
				stepTexts.put(stepId, text);
			}
			return text;
		}

		private static String other(String svc, String rest) {
			if ("internal".equals(svc)) {
				return null;
			}
			if (rest.startsWith("exporting to image")) {
				return "Building " + svc + ": saving the image";
			}
			if (rest.startsWith("load build context")) {
				return "Building " + svc + ": reading the source files";
			}
			if (rest.startsWith("load metadata for ")) {
				return "Building " + svc + ": checking the base image " + image(rest.substring(18).trim());
			}
			return null;
		}

		private static String step(String instruction, String args) {
			switch (instruction) {
				case "FROM":
					return "getting the base image " + image(args.split("\\s+")[0]);
				case "COPY":
				case "ADD":
					return "copying files";
				case "RUN":
					return run(args);
				default:
					return null;
			}
		}

		/** What a RUN step mostly spends its time on, the heavy work first. */
		static String run(String args) {
			String s = args.replaceAll("--(mount|network|security)=\\S+", " ")
					.replaceAll("\\bset( -[a-zA-Z]+| -o \\w+)+\\s*;?", " ")
					.replaceAll("\\s+", " ")
					.trim();
			if (s.matches(".*\\b(apt-get|apt|apk|yum|dnf|microdnf|zypper) (-\\S+ )*(update|install|add|upgrade)\\b.*")) {
				return "installing system packages";
			}
			if (s.matches(".*\\b(pip3?|python3? -m pip|uv pip|poetry) (-\\S+ )*install\\b.*|.*\\buv sync\\b.*")) {
				return "installing Python packages";
			}
			if (s.matches(".*\\b(npm|pnpm|yarn) (-\\S+ )*(install|ci|i|add)\\b.*|^yarn$|^yarn &&.*")) {
				return "installing npm packages";
			}
			if (s.matches(".*\\b((npm|pnpm|yarn) (run )?build|next build|ng build|vite build)\\b.*")
					|| s.matches(".*\\b(mvn|mvnw|gradle|gradlew)\\b.*\\b(package|install|build|bootJar|assemble)\\b.*")) {
				return "building the app";
			}
			Matcher url = URL.matcher(s);
			if (s.matches(".*\\b(curl|wget)\\b.*") && url.find()) {
				if (s.matches(".*\\|\\s*(sudo )?(sh|bash)\\b.*")) {
					return "installing from " + url.group(1);
				}
				String path = url.group(2).replaceAll("[?#].*$", "").replaceAll("[\"';)]+$", "");
				String file = path.substring(path.lastIndexOf('/') + 1);
				return "downloading " + (file.isEmpty() ? url.group(1) : file);
			}
			Matcher script = Pattern.compile("\\b(?:npm|pnpm|yarn) run ([\\w:.-]+)").matcher(s);
			if (script.find()) {
				return "running " + script.group(1);
			}
			String first = "";
			for (String segment : s.split("&&|\\|\\||;|\\|")) {
				String c = segment.trim().split(" ")[0];
				if (!c.isEmpty() && !c.matches("cd|export|true|:|\\w+=.*")) {
					first = segment.trim();
					break;
				}
			}
			String cmd = first.split(" ")[0];
			if (cmd.matches("addgroup|adduser|useradd|groupadd")) {
				return "creating the app user";
			}
			if (cmd.matches("mkdir|chown|chmod|ln|cp|mv|rm|touch")) {
				return "preparing folders and files";
			}
			if (cmd.matches("printf|echo|cat|tee")) {
				return "writing files";
			}
			StringBuilder words = new StringBuilder();
			int n = 0;
			for (String w : first.split(" ")) {
				if (w.isEmpty() || w.startsWith("-")) {
					continue;
				}
				words.append(n == 0 ? "" : " ").append(w.replaceAll("[\"']", ""));
				if (++n == 3) {
					break;
				}
			}
			if (words.length() == 0) {
				return null;
			}
			String text = words.length() > 50 ? words.substring(0, 49) + "…" : words.toString();
			return "running " + text;
		}

		private static String image(String ref) {
			return ref.replaceAll("@sha256:[0-9a-f]*", "").replaceFirst("^docker\\.io/(library/)?", "");
		}

		private static String container(String name, String state) {
			switch (state) {
				case "Creating":
				case "Created":
				case "Recreate":
				case "Recreated":
					return "Creating container " + name;
				case "Starting":
				case "Started":
					return "Starting container " + name;
				case "Waiting":
					return "Waiting for " + name + " to be ready";
				case "Healthy":
					return name + " is ready";
				case "Running":
					return name + " is already running";
				case "Stopping":
				case "Stopped":
					return "Stopping container " + name;
				case "Removing":
				case "Removed":
					return "Removing container " + name;
				case "Error":
					return "Error in container " + name;
				default:
					return null;
			}
		}

		private String image(String name, String state) {
			switch (state) {
				case "Building":
					return "Building " + name;
				case "Pulling":
					pullingImage = image(name);
					return "Downloading the image " + pullingImage;
				case "Removing":
				case "Removed":
					return "Removing the old image " + image(name);
				default:
					return null;
			}
		}
	}
}
