package com.sourcekraft.documentburster.common;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.zeroturnaround.exec.ProcessExecutor;
import org.zeroturnaround.exec.StartedProcess;
import org.zeroturnaround.exec.stream.LogOutputStream;

import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * The Agora opens first; its other services are set up after it, in the background, one group after the other.
 *
 * <p><b>Why (decided 2026-12-13).</b> The Agora is what a user waits for when they click Start, and dashboards,
 * Explore Data and the SQL panels need nothing but the Agora itself and DataPallas. Its other services are big
 * downloads on a first start (Docker Hub, compressed, 2026-12-13: the Agora 100 MB; the key-proxy 110 MB, Letta Code
 * 638 MB, Chat2DB 283 MB; Code Server 1278 MB; LiveKit 42 MB, the voice worker 686 MB), and a user on a slow
 * connection waited for all of them before the Agora opened. So DataPallas starts the Agora alone
 * ({@code docker compose up --no-deps datapallas-agora-fe}) and it opens as soon as it answers. Then this class
 * starts the rest, in this order, each group only once the one before is ready, has failed, or was not ready in
 * time (a group that cannot start never holds up the next one):
 * <ol>
 * <li>{@link Group#AGENTS}: the key-proxy, Letta Code and Chat2DB. The agents are what users reach for first after the
 * Agora. Letta Code lives in the key-proxy's network namespace, and Chat2DB serves only the agents (Athena on
 * /chat2db), so the three start together;</li>
 * <li>{@link Group#CODE_SERVER}: Code Server, the editor, after the agents and all they need;</li>
 * <li>{@link Group#VOICE}: LiveKit and the voice worker. Last: nobody starts a call in the Agora's first second.</li>
 * </ol>
 * One group at a time is also one download at a time: on a slow connection the agents' images arrive first, instead
 * of everything arriving together at the end. While a group is not ready, the Agora says so only when the user asks
 * for something that needs it (a message to an agent, a question to Athena, a call), never for opening a page.
 *
 * <p>The compose file keeps the Agora's {@code depends_on}, so {@code docker compose up datapallas-agora-fe} run by
 * hand, by dev scripts or by CI still starts everything at once. Only DataPallas's own start asks for
 * {@code --no-deps} and hands the rest to this class (ServicesManager's start of the Agora).
 *
 * <p><b>What the Agora reads.</b> How each group goes is written to {@value #STATE_FILE} in the Agora's folder, which
 * the Agora reads (mounted at /agora), e.g. for its Code Server tabs: {@code {"switches": {"build": false, "noCache":
 * false}, "groups": {"agents": {"state": "waiting" | "setting-up" | "started" | "failed", "downloadsOrBuildsImages":
 * true | false, "reason": "..."}, "code-server": {...}, "voice": {...}}}}. "started" means its services answer.
 *
 * <p><b>Every way of starting, every time.</b> The switches of the Apps tab reach every group, so each service runs
 * from the images the start asked for: none (Explore Data, or the Apps tab without one) downloads the images that are
 * missing; {@code --build} builds each group again ({@code up --build}); {@code --no-cache} and {@code --full} build
 * each group's own services without cache ({@code build --no-cache}) before its up ({@code --full} has removed every
 * image first). The Agora's own start builds only the Agora, so it opens before the others are built.
 *
 * <p><b>Stop, a new start, server restarts, a restart of Letta Code.</b> Stopping the Agora ends a setup still going
 * ({@link #stop}) before its {@code docker compose down}, and so does a new start before anything else (a
 * {@code --full}'s down, a build): nothing of an old setup comes up later, however many times the Agora is started and
 * stopped. A setup belongs to the server that started it: a server that starts while the Agora runs without some of
 * these services sets them up again, with the switches of the start that began it, kept in the state file, so a group
 * the start asked to build is built, never downloaded instead
 * ({@link ServicesManager#finishTheAgorasBackgroundSetupAfterAServerRestart}). AI Providers restarts Letta Code
 * through DataPallas ({@code app restart datapallas-agora-lc}, e.g. after the user saved an AI account); while its
 * group is still being set up, that restart is not a second docker compose beside the setup's: the setup does it right
 * after the group's up ({@link #restartAfterItsGroupIsUp}). That restart takes the Agora's lock, as its start and its Stop
 * do, so it never runs beside a Stop; one that waited for a Stop finds the Agora stopped and starts nothing
 * ({@link #restartWouldStartAStoppedAgora}).
 */
final class AgoraBackgroundSetup {

	/** The Agora's own service: DataPallas starts it alone, then this class starts the rest. */
	static final String AGORA_SERVICE = "datapallas-agora-fe";

	static final String STATE_FILE = ".agora-background-setup.json";

	/** The Agora's other services, in the order they are set up (the reasons are in the class comment). */
	enum Group {
		AGENTS("agents", "datapallas-agora-kp", "datapallas-agora-lc", "datapallas-agora-ch2db"),
		CODE_SERVER("code-server", "datapallas-agora-cs"),
		VOICE("voice", "datapallas-agora-lk", "datapallas-agora-vw");

		/** Its name in the state file. */
		final String key;

		final List<String> services;

		Group(String key, String... services) {
			this.key = key;
			this.services = List.of(services);
		}
	}

	/**
	 * What the Agora's start asked for with the Apps tab's switches: build, {@code --build}; noCache, {@code --no-cache}
	 * or {@code --full} (which removed the images first). None: Explore Data's start, or the Apps tab without a switch.
	 */
	static final class Switches {
		static final Switches NONE = new Switches(false, false);

		private final boolean build;

		private final boolean noCache;

		Switches(boolean build, boolean noCache) {
			this.build = build;
			this.noCache = noCache;
		}

		boolean build() {
			return build;
		}

		boolean noCache() {
			return noCache;
		}

		@Override
		public boolean equals(Object o) {
			return o instanceof Switches && ((Switches) o).build == build && ((Switches) o).noCache == noCache;
		}

		@Override
		public int hashCode() {
			return Objects.hash(build, noCache);
		}

		@Override
		public String toString() {
			return "Switches[build=" + build + ", noCache=" + noCache + "]";
		}
	}

	/**
	 * One group as this setup takes it. builtServices: those of its services built from the sources here (a
	 * {@code build} in the compose file; LiveKit's image is only ever downloaded). switches: how its images are made
	 * this time. downloadsOrBuildsImages: one of its images is missing, or a build was asked for, so it takes minutes.
	 * alreadyRunning: its services run (a server restarted during the setup), so it is only waited for.
	 */
	static final class GroupStart {
		private final Group group;

		private final List<String> builtServices;

		private final Switches switches;

		private final boolean downloadsOrBuildsImages;

		private final boolean alreadyRunning;

		GroupStart(Group group, List<String> builtServices, Switches switches, boolean downloadsOrBuildsImages,
				boolean alreadyRunning) {
			this.group = group;
			this.builtServices = builtServices;
			this.switches = switches;
			this.downloadsOrBuildsImages = downloadsOrBuildsImages;
			this.alreadyRunning = alreadyRunning;
		}

		Group group() {
			return group;
		}

		List<String> builtServices() {
			return builtServices;
		}

		Switches switches() {
			return switches;
		}

		boolean downloadsOrBuildsImages() {
			return downloadsOrBuildsImages;
		}

		boolean alreadyRunning() {
			return alreadyRunning;
		}

		@Override
		public boolean equals(Object o) {
			if (!(o instanceof GroupStart)) {
				return false;
			}
			GroupStart g = (GroupStart) o;
			return g.group == group && Objects.equals(g.builtServices, builtServices) && Objects.equals(g.switches, switches)
					&& g.downloadsOrBuildsImages == downloadsOrBuildsImages && g.alreadyRunning == alreadyRunning;
		}

		@Override
		public int hashCode() {
			return Objects.hash(group, builtServices, switches, downloadsOrBuildsImages, alreadyRunning);
		}

		@Override
		public String toString() {
			return "GroupStart[group=" + group + ", builtServices=" + builtServices + ", switches=" + switches
					+ ", downloadsOrBuildsImages=" + downloadsOrBuildsImages + ", alreadyRunning=" + alreadyRunning + "]";
		}
	}

	/**
	 * How long one group may take. up: its {@code docker compose up}, which downloads or builds first (a start's long
	 * cap). ready: from the end of its up until its services answer (their healthchecks). The ready cap starts only
	 * once the up ended, so a slow download never counts against it, and two downloads never overlap.
	 */
	static final class Caps {
		static final Caps DEFAULT = new Caps(7200, 600);

		private final long upSeconds;

		private final long readySeconds;

		Caps(long upSeconds, long readySeconds) {
			this.upSeconds = upSeconds;
			this.readySeconds = readySeconds;
		}

		long upSeconds() {
			return upSeconds;
		}

		long readySeconds() {
			return readySeconds;
		}

		@Override
		public boolean equals(Object o) {
			return o instanceof Caps && ((Caps) o).upSeconds == upSeconds && ((Caps) o).readySeconds == readySeconds;
		}

		@Override
		public int hashCode() {
			return Objects.hash(upSeconds, readySeconds);
		}

		@Override
		public String toString() {
			return "Caps[upSeconds=" + upSeconds + ", readySeconds=" + readySeconds + "]";
		}
	}

	private static final Logger log = LoggerFactory.getLogger(AgoraBackgroundSetup.class);

	private static final ObjectMapper JSON = new ObjectMapper();

	private static final Map<Path, Setup> RUNNING = new ConcurrentHashMap<>();

	/** How long a restart of Letta Code asked for during the setup may take (handleAppRestart's cap). */
	private static final long RESTART_SECONDS = 300;

	private AgoraBackgroundSetup() {
	}

	/**
	 * Sets the groups up on a thread of their own, in their order, and returns at once. compose: how every command
	 * starts ({@code docker compose [--project-directory <dir>] -f <file>}); startSwitches: those of the start that
	 * began this setup, kept in the state file for a server restarted meanwhile ({@link #switchesOfTheLastStart}). A
	 * setup of the same folder still going is ended first.
	 */
	static void start(Path folder, List<String> compose, Map<String, String> env, Switches startSwitches,
			List<GroupStart> groups) {
		start(folder, compose, env, startSwitches, groups, Caps.DEFAULT);
	}

	static void start(Path folder, List<String> compose, Map<String, String> env, Switches startSwitches,
			List<GroupStart> groups, Caps caps) {
		Path key = folder.toAbsolutePath().normalize();
		end(key);
		Setup setup = new Setup(key, compose, env, startSwitches, groups, caps);
		RUNNING.put(key, setup);
		setup.writeState();
		Thread thread = new Thread(setup::setUpEveryGroup, "agora-background-setup");
		thread.setDaemon(true);
		thread.start();
	}

	/**
	 * Ends a setup of the folder still going and forgets how the last one went: the Agora stops, or starts again (before
	 * anything else, e.g. a {@code --full}'s down or a build, so nothing of the old setup runs beside them).
	 */
	static void stop(Path folder) {
		Path key = folder.toAbsolutePath().normalize();
		end(key);
		try {
			Files.deleteIfExists(key.resolve(STATE_FILE));
		} catch (Exception e) {
			log.warn("Could not remove {} in {}: {}", STATE_FILE, key, e.toString());
		}
	}

	/**
	 * The services' group is still being set up: the setup recreates them ({@code up -d --force-recreate}) right after
	 * its up and waits for them again, and true is answered; the caller does nothing. A group whose up has not begun yet
	 * needs nothing (its up creates them with the settings as they are now). False: no setup of the folder is going,
	 * their group is done, or they are not of one group; the caller restarts them itself, as before.
	 */
	static boolean restartAfterItsGroupIsUp(Path folder, List<String> services) {
		Setup setup = RUNNING.get(folder.toAbsolutePath().normalize());
		return setup != null && setup.restartAfterItsGroupIsUp(services);
	}

	/**
	 * The switches of the start that began the folder's last setup, as its state file keeps them: a server restarted
	 * while the Agora runs sets the missing groups up with them, so a group that start asked to build is built, never
	 * downloaded instead. None when there is no state file (the Agora was stopped, or started by hand).
	 */
	static Switches switchesOfTheLastStart(Path folder) {
		try {
			Map<?, ?> written = JSON.readValue(Files.readString(folder.toAbsolutePath().normalize().resolve(STATE_FILE)),
					Map.class);
			Object kept = written.get("switches");
			if (kept instanceof Map) {
				Map<?, ?> switches = (Map<?, ?>) kept;
				return new Switches(Boolean.TRUE.equals(switches.get("build")), Boolean.TRUE.equals(switches.get("noCache")));
			}
		} catch (Exception e) {
			log.info("No switches kept in {} in {}: {}", STATE_FILE, folder, e.toString());
		}
		return Switches.NONE;
	}

	/** Whether a setup of the folder is still going. */
	static boolean isGoing(Path folder) {
		return RUNNING.containsKey(folder.toAbsolutePath().normalize());
	}

	/**
	 * From the lines of {@code docker compose ps --status running --services} (Compose's warnings may come with them):
	 * the Agora runs.
	 */
	static boolean agoraRuns(List<String> runningServices) {
		return runningServices.stream().map(String::trim).anyMatch(AGORA_SERVICE::equals);
	}

	/**
	 * A restart of some of the Agora's services (AI Providers' {@code app restart datapallas-agora-lc}) that finds the
	 * Agora stopped: it reached DataPallas while Stop ran and waited for Stop's lock. It must not start them again, alone,
	 * after Stop's down. runningServices: the same lines, null when Docker could not tell (the restart goes ahead).
	 */
	static boolean restartWouldStartAStoppedAgora(List<String> runningServices) {
		return runningServices != null && !agoraRuns(runningServices);
	}

	/** The same lines: the groups not all of whose services run. */
	static List<Group> groupsNotRunning(List<String> runningServices) {
		List<String> running = runningServices.stream().map(String::trim).toList();
		List<Group> notRunning = new ArrayList<>();
		for (Group group : Group.values()) {
			if (!running.containsAll(group.services)) {
				notRunning.add(group);
			}
		}
		return notRunning;
	}

	/** Why a step failed, for the Agora's pages: Docker's last line, at most 200 characters, with the exit code. */
	static String reason(int exit, String lastLine) {
		String why = lastLine == null ? "" : lastLine.strip();
		if (why.length() > 200) {
			why = why.substring(0, 199) + "…";
		}
		return why.isEmpty() ? "docker compose ended with exit code " + exit
				: why + " (docker compose ended with exit code " + exit + ")";
	}

	static Map<String, Object> state(String state, boolean downloadsOrBuildsImages, String reason) {
		Map<String, Object> v = new LinkedHashMap<>();
		v.put("state", state);
		v.put("downloadsOrBuildsImages", downloadsOrBuildsImages);
		if (reason != null) {
			v.put("reason", reason);
		}
		return v;
	}

	private static void end(Path key) {
		Setup setup = RUNNING.remove(key);
		if (setup != null) {
			setup.end();
		}
	}

	/**
	 * Ends a docker compose that is still going, with every program it started: asked first, killed after 30 s. The
	 * programs it started are ended too because on Windows `docker compose` runs docker-compose.exe, which goes on when
	 * only docker.exe is ended: 16.7.5's first-time check pressed Stop during a group's pull, and that group started 2
	 * min 47 s later.
	 */
	static void destroy(Process process) {
		if (process == null || !process.isAlive()) {
			return;
		}
		List<ProcessHandle> started = process.descendants().collect(Collectors.toList());
		started.forEach(ProcessHandle::destroy);
		process.destroy();
		long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(30);
		try {
			if (!process.waitFor(30, TimeUnit.SECONDS)) {
				process.destroyForcibly();
			}
			for (ProcessHandle p : started) {
				try {
					p.onExit().get(Math.max(0, deadline - System.nanoTime()), TimeUnit.NANOSECONDS);
				} catch (TimeoutException | ExecutionException e) {
					p.destroyForcibly();
				}
			}
		} catch (InterruptedException e) {
			started.forEach(ProcessHandle::destroyForcibly);
			Thread.currentThread().interrupt();
		}
	}

	/** The setup was ended (Stop, or a new start) while a step ran: nothing more is done or written. */
	private static final class Ended extends Exception {
		private static final long serialVersionUID = 1L;
	}

	/** One setup: its groups and how they go, the docker compose it runs now, and whether it was ended. */
	private static final class Setup {

		private final Path folder;
		private final List<String> compose;
		private final Map<String, String> env;
		private final Switches startSwitches;
		private final List<GroupStart> groups;
		private final Caps caps;

		/** The groups whose up has begun; guarded by this. */
		private final Set<Group> begun = EnumSet.noneOf(Group.class);

		/** The groups that are done (up and ready, or failed): a restart asked for later is the caller's; guarded by this. */
		private final Set<Group> done = EnumSet.noneOf(Group.class);

		/** The services to recreate after their group's up, asked for meanwhile (AI Providers); guarded by this. */
		private final Map<Group, Set<String>> restarts = new LinkedHashMap<>();

		/** Each group's state, as written; guarded by this. */
		private final Map<Group, Map<String, Object>> states = new LinkedHashMap<>();

		/** The docker compose running now; guarded by this. */
		private Process current;

		/** Ended by Stop or a new start; guarded by this. */
		private boolean ended;

		Setup(Path folder, List<String> compose, Map<String, String> env, Switches startSwitches, List<GroupStart> groups,
				Caps caps) {
			this.folder = folder;
			this.compose = List.copyOf(compose);
			this.env = env;
			this.startSwitches = startSwitches;
			this.groups = List.copyOf(groups);
			this.caps = caps;
			for (GroupStart g : groups) {
				states.put(g.group(), state("waiting", g.downloadsOrBuildsImages(), null));
			}
		}

		void setUpEveryGroup() {
			try {
				for (GroupStart g : groups) {
					say(g, "setting-up", null);
					String failure = setUp(g);
					if (failure == null) {
						log.info("The Agora's {} are up in {}", g.group().key, folder);
					} else {
						log.error("Could not set up the Agora's {} in {}: {}", g.group().key, folder, failure);
					}
					say(g, failure == null ? "started" : "failed", failure);
				}
				RUNNING.remove(folder, this);
			} catch (Ended e) {
				log.info("The Agora's background setup in {} was ended", folder);
			}
		}

		/**
		 * Its images made as the start asked and its up (unless it runs already), then the wait until it is ready, then
		 * the restarts asked for meanwhile, each waited for again: null when it is ready, else why not.
		 */
		private String setUp(GroupStart g) throws Ended {
			synchronized (this) {
				begun.add(g.group());
			}
			String failure = g.alreadyRunning() ? null : makeImagesAndUp(g);
			if (failure == null) {
				failure = waitUntilReady(g);
			}
			for (List<String> asked = restartsAskedFor(g); !asked.isEmpty(); asked = restartsAskedFor(g)) {
				log.info("Recreating {} as asked while the Agora's {} were being set up", asked, g.group().key);
				List<String> restart = command("up", "-d", "--force-recreate");
				restart.addAll(asked);
				failure = run(restart, RESTART_SECONDS, "Docker did not finish in time");
				if (failure == null) {
					failure = waitUntilReady(g);
				}
			}
			return failure;
		}

		private String makeImagesAndUp(GroupStart g) throws Ended {
			Switches switches = g.switches();
			if (switches.noCache() && !g.builtServices().isEmpty()) {
				// --no-cache, --full: built from the sources without cache, so the up below downloads none of them
				List<String> build = command("build", "--no-cache");
				build.addAll(g.builtServices());
				String failure = run(build, caps.upSeconds(), "Docker did not finish in time");
				if (failure != null) {
					return failure;
				}
			}
			List<String> up = command("up", "-d", "--force-recreate");
			if (switches.build() && !switches.noCache()) {
				up.add("--build");
			}
			up.addAll(g.group().services);
			return run(up, caps.upSeconds(), "Docker did not finish in time");
		}

		/**
		 * The same services, not recreated, waited for until they answer (running, and healthy where they have a
		 * healthcheck): Compose's own wait, so "ready" means what the compose file says it is.
		 */
		private String waitUntilReady(GroupStart g) throws Ended {
			List<String> ready = command("up", "-d", "--wait", "--no-recreate");
			ready.addAll(g.group().services);
			return run(ready, caps.readySeconds(), "not ready within " + minutes(caps.readySeconds()));
		}

		/** The restarts asked for meanwhile, taken; none: the group is done from now on. */
		private synchronized List<String> restartsAskedFor(GroupStart g) {
			Set<String> asked = restarts.remove(g.group());
			if (asked == null || asked.isEmpty()) {
				done.add(g.group());
				return List.of();
			}
			return new ArrayList<>(asked);
		}

		synchronized boolean restartAfterItsGroupIsUp(List<String> services) {
			Group group = null;
			for (GroupStart g : groups) {
				if (g.group().services.containsAll(services)) {
					group = g.group();
				}
			}
			if (ended || group == null || done.contains(group)) {
				return false;
			}
			if (begun.contains(group)) {
				restarts.computeIfAbsent(group, k -> new LinkedHashSet<>()).addAll(services);
			}
			return true;
		}

		private List<String> command(String... words) {
			List<String> command = new ArrayList<>(compose);
			command.addAll(List.of(words));
			return command;
		}

		/** Runs one docker compose to its end: null when it succeeded, else why not (Docker's last line). */
		private String run(List<String> command, long capSeconds, String whenLate) throws Ended {
			AtomicReference<String> lastOut = new AtomicReference<>("");
			AtomicReference<String> lastErr = new AtomicReference<>("");
			StartedProcess started;
			synchronized (this) {
				if (ended) {
					throw new Ended();
				}
				try {
					log.info("The Agora's background setup runs {}", command);
					started = new ProcessExecutor().command(command).directory(folder.toFile()).environment(env)
							.redirectOutput(lines(lastOut)).redirectError(lines(lastErr)).start();
				} catch (Exception e) {
					return StartProgress.reason(e);
				}
				current = started.getProcess();
			}
			try {
				int exit = started.getFuture().get(capSeconds, TimeUnit.SECONDS).getExitValue();
				endedMeanwhile();
				return exit == 0 ? null : reason(exit, lastErr.get().isEmpty() ? lastOut.get() : lastErr.get());
			} catch (TimeoutException e) {
				destroy(started.getProcess());
				endedMeanwhile();
				return whenLate;
			} catch (ExecutionException e) {
				endedMeanwhile();
				return StartProgress.reason(e);
			} catch (InterruptedException e) {
				Thread.currentThread().interrupt();
				throw new Ended();
			} finally {
				synchronized (this) {
					current = null;
				}
			}
		}

		private synchronized void endedMeanwhile() throws Ended {
			if (ended) {
				throw new Ended();
			}
		}

		void end() {
			Process process;
			synchronized (this) {
				ended = true;
				process = current;
			}
			if (process != null && process.isAlive()) {
				log.info("Ending the Agora's background setup still going in {}", folder);
				destroy(process);
			}
		}

		private synchronized void say(GroupStart g, String state, String reason) throws Ended {
			if (ended) {
				throw new Ended();
			}
			states.put(g.group(), state(state, g.downloadsOrBuildsImages(), reason));
			writeState();
		}

		/** Written whole or not at all: the Agora reads it at any moment. */
		synchronized void writeState() {
			if (ended) {
				return;
			}
			Map<String, Object> groupStates = new LinkedHashMap<>();
			states.forEach((group, state) -> groupStates.put(group.key, state));
			Map<String, Object> all = new LinkedHashMap<>();
			all.put("switches", Map.of("build", startSwitches.build(), "noCache", startSwitches.noCache()));
			all.put("groups", groupStates);
			try {
				Path tmp = folder.resolve(STATE_FILE + ".tmp");
				Files.write(tmp, JSON.writeValueAsString(all).getBytes(StandardCharsets.UTF_8));
				Files.move(tmp, folder.resolve(STATE_FILE), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
			} catch (Exception e) {
				log.warn("Could not write {} in {}: {}", STATE_FILE, folder, e.toString());
			}
		}
	}

	private static String minutes(long seconds) {
		return seconds % 60 == 0 ? (seconds / 60) + " minutes" : seconds + " seconds";
	}

	/** One stream of a step's output (stdout and stderr each need their own): logged, its last line kept. */
	private static LogOutputStream lines(AtomicReference<String> lastLine) {
		return new LogOutputStream() {
			@Override
			protected void processLine(String line) {
				log.info("[agora background setup] {}", line);
				String plain = line.replaceAll("\u001B\\[[0-9;?]*[A-Za-z]", "").strip();
				if (!plain.isEmpty()) {
					lastLine.set(plain);
				}
			}
		};
	}
}
