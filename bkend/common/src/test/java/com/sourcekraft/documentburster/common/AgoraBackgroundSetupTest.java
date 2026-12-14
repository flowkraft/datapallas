package com.sourcekraft.documentburster.common;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.ProcessBuilder.Redirect;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.fasterxml.jackson.databind.ObjectMapper;

import com.sourcekraft.documentburster.common.AgoraBackgroundSetup.Caps;
import com.sourcekraft.documentburster.common.AgoraBackgroundSetup.Group;
import com.sourcekraft.documentburster.common.AgoraBackgroundSetup.GroupStart;
import com.sourcekraft.documentburster.common.AgoraBackgroundSetup.Switches;

/**
 * The Agora's other services set up after it, in the background, one group after the other: the order, the wait for
 * each group, a failed or late group, every way of starting (no switch, --build, --no-cache, --full), Stop and a new
 * start (100 times), a restarted server, a restart of Letta Code meanwhile, and what the Agora reads meanwhile.
 * Docker is stood in for by {@link DockerStandIn}, which writes down every command it gets.
 */
public class AgoraBackgroundSetupTest {

	private static final String AGENTS = "datapallas-agora-kp datapallas-agora-lc datapallas-agora-ch2db";
	private static final String CODE_SERVER = "datapallas-agora-cs";
	private static final String VOICE = "datapallas-agora-lk datapallas-agora-vw";

	/** What doAppStart makes of the Apps tab's switches (--full also removed every image before). */
	private static final Switches BUILD = new Switches(true, false);
	private static final Switches NO_CACHE = new Switches(false, true);
	private static final Switches FULL = new Switches(false, true);

	@TempDir
	Path agora;

	@TempDir
	Path docker;

	/**
	 * Stands in for {@code docker compose}, the same on Windows and Linux: this JVM's own java runs it. Its first two
	 * arguments (URL-encoded) are a file it adds each command's words to, one line each, and a file of rules
	 * {@code <words the command contains> => <step> <step> ...}; the first rule that matches says what it does, in
	 * order: {@code sleep:<seconds>}, {@code out:<line>}, {@code err:<line>}, {@code touch:<file>},
	 * {@code exit:<code>} (each step URL-encoded). No rule: it ends at once with 0.
	 */
	public static final class DockerStandIn {

		public static void main(String[] args) throws Exception {
			Path log = Path.of(URLDecoder.decode(args[0], StandardCharsets.UTF_8));
			Path rules = Path.of(URLDecoder.decode(args[1], StandardCharsets.UTF_8));
			String words = String.join(" ", List.of(args).subList(2, args.length));
			Files.writeString(log, words + "\n", StandardCharsets.UTF_8, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
			for (String rule : Files.exists(rules) ? Files.readAllLines(rules, StandardCharsets.UTF_8) : List.<String>of()) {
				int arrow = rule.indexOf(" => ");
				if (arrow < 0 || !words.contains(rule.substring(0, arrow))) {
					continue;
				}
				for (String encoded : rule.substring(arrow + 4).trim().split(" ")) {
					run(URLDecoder.decode(encoded, StandardCharsets.UTF_8));
				}
				break;
			}
		}

		private static void run(String step) throws Exception {
			String what = step.substring(0, step.indexOf(':'));
			String text = step.substring(step.indexOf(':') + 1);
			if ("sleep".equals(what)) {
				Thread.sleep(Long.parseLong(text) * 1000);
			} else if ("out".equals(what)) {
				System.out.println(text);
			} else if ("err".equals(what)) {
				System.err.println(text);
			} else if ("touch".equals(what)) {
				Files.createFile(Path.of(text));
			} else if ("exit".equals(what)) {
				System.exit(Integer.parseInt(text));
			} else {
				throw new IllegalArgumentException(step);
			}
		}
	}

	private Path log() {
		return docker.resolve("commands.log");
	}

	/** The start of every command: the stand-in, with this test's log and rules. */
	private List<String> compose() throws Exception {
		return new ArrayList<>(List.of(Path.of(System.getProperty("java.home"), "bin", "java").toString(), "-cp",
				Path.of(DockerStandIn.class.getProtectionDomain().getCodeSource().getLocation().toURI()).toString(),
				DockerStandIn.class.getName(), URLEncoder.encode(log().toString(), StandardCharsets.UTF_8),
				URLEncoder.encode(docker.resolve("rules.txt").toString(), StandardCharsets.UTF_8)));
	}

	/** Adds a rule: a command containing {@code words} does these steps. */
	private void when(String words, String... steps) throws Exception {
		List<String> encoded = new ArrayList<>();
		for (String step : steps) {
			encoded.add(URLEncoder.encode(step, StandardCharsets.UTF_8));
		}
		Files.writeString(docker.resolve("rules.txt"), words + " => " + String.join(" ", encoded) + "\n", StandardCharsets.UTF_8,
				StandardOpenOption.CREATE, StandardOpenOption.APPEND);
	}

	private List<String> commands() throws Exception {
		return Files.exists(log()) ? Files.readAllLines(log(), StandardCharsets.UTF_8) : List.of();
	}

	/** The group as ServicesManager hands it over: its services that the compose file builds (not LiveKit). */
	private static GroupStart group(Group group, Switches switches, boolean downloadsOrBuildsImages, boolean alreadyRunning) {
		List<String> built = group == Group.VOICE ? List.of("datapallas-agora-vw") : group.services;
		return new GroupStart(group, built, switches, downloadsOrBuildsImages, alreadyRunning);
	}

	private static List<GroupStart> everyGroup(Switches switches, boolean downloadsOrBuildsImages) {
		List<GroupStart> groups = new ArrayList<>();
		for (Group group : Group.values()) {
			groups.add(group(group, switches, downloadsOrBuildsImages, false));
		}
		return groups;
	}

	private void start(Switches switches, boolean downloadsOrBuildsImages) throws Exception {
		AgoraBackgroundSetup.start(agora, compose(), System.getenv(), switches, everyGroup(switches, downloadsOrBuildsImages));
	}

	private Map<?, ?> switchesWritten() throws Exception {
		Map<?, ?> all = new ObjectMapper().readValue(Files.readString(agora.resolve(AgoraBackgroundSetup.STATE_FILE)), Map.class);
		return (Map<?, ?>) all.get("switches");
	}

	private Map<?, ?> groupState(String group) throws Exception {
		Map<?, ?> all = new ObjectMapper().readValue(Files.readString(agora.resolve(AgoraBackgroundSetup.STATE_FILE)), Map.class);
		return (Map<?, ?>) ((Map<?, ?>) all.get("groups")).get(group);
	}

	/** Waits (at most 30 s) until the setup has ended by itself. */
	private void settled() throws Exception {
		for (int i = 0; i < 300 && AgoraBackgroundSetup.isGoing(agora); i++) {
			Thread.sleep(100);
		}
		assertFalse(AgoraBackgroundSetup.isGoing(agora), "the setup ended by itself");
	}

	private void waitFor(String what, java.util.concurrent.Callable<Boolean> condition) throws Exception {
		for (int i = 0; i < 300 && !condition.call(); i++) {
			Thread.sleep(100);
		}
		assertTrue(condition.call(), what);
	}

	@Test
	public void theGroupsStartOneAfterTheOtherEachOnceTheOneBeforeIsReady() throws Exception {
		// No switch (Explore Data, or the Apps tab without one), images missing: the first start; the up downloads them
		start(Switches.NONE, true);
		settled();
		assertEquals(List.of(
				"up -d --force-recreate " + AGENTS,
				"up -d --wait --no-recreate " + AGENTS,
				"up -d --force-recreate " + CODE_SERVER,
				"up -d --wait --no-recreate " + CODE_SERVER,
				"up -d --force-recreate " + VOICE,
				"up -d --wait --no-recreate " + VOICE), commands());
		for (String group : List.of("agents", "code-server", "voice")) {
			assertEquals("started", groupState(group).get("state"), group);
			assertEquals(true, groupState(group).get("downloadsOrBuildsImages"), group);
			assertFalse(groupState(group).containsKey("reason"), group);
		}
	}

	@Test
	public void noSwitchWithEveryImageHereRunsTheSameCommandsAndSaysNothingIsDownloaded() throws Exception {
		// The 2nd, 3rd, 100th start without a switch: the same ups, which download nothing
		start(Switches.NONE, false);
		settled();
		assertEquals(List.of(
				"up -d --force-recreate " + AGENTS,
				"up -d --wait --no-recreate " + AGENTS,
				"up -d --force-recreate " + CODE_SERVER,
				"up -d --wait --no-recreate " + CODE_SERVER,
				"up -d --force-recreate " + VOICE,
				"up -d --wait --no-recreate " + VOICE), commands());
		assertEquals(false, groupState("agents").get("downloadsOrBuildsImages"));
	}

	@Test
	public void whileTheAgentsAreNotReadyCodeServerWaitsAndTheAgoraCanReadSo() throws Exception {
		when("--wait --no-recreate " + AGENTS, "sleep:3");
		start(Switches.NONE, false);
		waitFor("the agents are being waited for", () -> commands().contains("up -d --wait --no-recreate " + AGENTS));
		assertEquals("setting-up", groupState("agents").get("state"));
		assertEquals("waiting", groupState("code-server").get("state"));
		assertEquals(false, groupState("code-server").get("downloadsOrBuildsImages"));
		assertEquals("waiting", groupState("voice").get("state"));
		assertFalse(commands().stream().anyMatch(c -> c.contains(CODE_SERVER)), "nothing of Code Server started yet");
		settled();
		assertEquals("started", groupState("code-server").get("state"));
	}

	@Test
	public void aGroupThatFailsIsWrittenWithDockersLastLineAndTheNextOneStarts() throws Exception {
		when("up -d --force-recreate " + AGENTS, "out:Image datapallas-agora-lc Pulling",
				"err:failed to resolve reference: not found", "exit:17");
		start(Switches.NONE, true);
		settled();
		assertEquals("failed", groupState("agents").get("state"));
		assertEquals("failed to resolve reference: not found (docker compose ended with exit code 17)",
				groupState("agents").get("reason"));
		assertFalse(commands().contains("up -d --wait --no-recreate " + AGENTS), "a failed up is not waited for");
		assertEquals("started", groupState("code-server").get("state"));
		assertEquals("started", groupState("voice").get("state"));
	}

	@Test
	public void aGroupNotReadyInTimeIsWrittenSoAndTheNextOneStarts() throws Exception {
		when("--wait --no-recreate " + CODE_SERVER, "sleep:20");
		long t0 = System.nanoTime();
		AgoraBackgroundSetup.start(agora, compose(), System.getenv(), Switches.NONE, everyGroup(Switches.NONE, false),
				new Caps(60, 3));
		settled();
		assertTrue((System.nanoTime() - t0) / 1_000_000_000L < 15, "the late wait was cut at its cap");
		assertEquals("failed", groupState("code-server").get("state"));
		assertEquals("not ready within 3 seconds", groupState("code-server").get("reason"));
		assertEquals("started", groupState("voice").get("state"));
	}

	@Test
	public void aSlowDownloadIsNotCountedAgainstTheReadyCap() throws Exception {
		when("up -d --force-recreate " + AGENTS, "sleep:3");
		AgoraBackgroundSetup.start(agora, compose(), System.getenv(), Switches.NONE, everyGroup(Switches.NONE, true),
				new Caps(60, 3));
		settled();
		assertEquals("started", groupState("agents").get("state"));
	}

	@Test
	public void buildBuildsEveryGroupAgainWithItsUp() throws Exception {
		start(BUILD, true);
		settled();
		assertEquals(List.of(
				"up -d --force-recreate --build " + AGENTS,
				"up -d --wait --no-recreate " + AGENTS,
				"up -d --force-recreate --build " + CODE_SERVER,
				"up -d --wait --no-recreate " + CODE_SERVER,
				"up -d --force-recreate --build " + VOICE,
				"up -d --wait --no-recreate " + VOICE), commands());
		assertEquals(Map.of("build", true, "noCache", false), switchesWritten());
	}

	@Test
	public void noCacheAndFullBuildEachGroupsOwnServicesWithoutCacheBeforeItsUp() throws Exception {
		List<String> withoutCache = List.of(
				"build --no-cache " + AGENTS,
				"up -d --force-recreate " + AGENTS,
				"up -d --wait --no-recreate " + AGENTS,
				"build --no-cache " + CODE_SERVER,
				"up -d --force-recreate " + CODE_SERVER,
				"up -d --wait --no-recreate " + CODE_SERVER,
				"build --no-cache datapallas-agora-vw",
				"up -d --force-recreate " + VOICE,
				"up -d --wait --no-recreate " + VOICE);
		for (Switches switches : List.of(NO_CACHE, FULL, new Switches(true, true))) {
			Files.deleteIfExists(log());
			start(switches, true);
			settled();
			assertEquals(withoutCache, commands(), switches.toString());
			assertEquals(true, switchesWritten().get("noCache"), switches.toString());
		}
	}

	@Test
	public void aFailedBuildWithoutCacheFailsItsGroupAndNothingOfItIsDownloadedInstead() throws Exception {
		when("build --no-cache " + CODE_SERVER, "err:failed to solve: process did not complete", "exit:1");
		start(NO_CACHE, true);
		settled();
		assertEquals("failed", groupState("code-server").get("state"));
		assertFalse(commands().contains("up -d --force-recreate " + CODE_SERVER), "no up that would download it");
		assertEquals("started", groupState("voice").get("state"));
	}

	@Test
	public void stoppingTheAgoraEndsTheSetupAndLeavesNoState() throws Exception {
		Path cameUp = docker.resolve("came-up");
		when("up -d --force-recreate " + AGENTS, "sleep:5", "touch:" + cameUp);
		start(Switches.NONE, true);
		waitFor("the agents' up runs", () -> commands().size() == 1);
		assertEquals("setting-up", groupState("agents").get("state"));

		AgoraBackgroundSetup.stop(agora);
		assertFalse(AgoraBackgroundSetup.isGoing(agora));
		assertFalse(Files.exists(agora.resolve(AgoraBackgroundSetup.STATE_FILE)));
		Thread.sleep(6000);
		assertFalse(Files.exists(cameUp), "the setup was ended: nothing came up after the stop");
		assertEquals(1, commands().size(), "and no group started after it");
		assertFalse(Files.exists(agora.resolve(AgoraBackgroundSetup.STATE_FILE)), "and it wrote nothing afterwards");
	}

	@Test
	public void aNewStartEndsTheSetupBeforeIt() throws Exception {
		Path first = docker.resolve("first-came-up");
		when("up -d --force-recreate " + AGENTS, "sleep:5", "touch:" + first);
		start(Switches.NONE, true);
		waitFor("the first setup's agents' up runs", () -> commands().size() == 1);
		Files.delete(docker.resolve("rules.txt"));
		start(Switches.NONE, false);
		settled();
		Thread.sleep(6000);
		assertFalse(Files.exists(first));
		assertEquals("started", groupState("voice").get("state"));
		assertEquals(false, groupState("voice").get("downloadsOrBuildsImages"), "the second setup's state, not the first's");
	}

	@Test
	public void aRestartedServerOnlyWaitsForTheGroupsThatRunAndStartsTheOthers() throws Exception {
		List<String> running = List.of("datapallas-agora-fe", "datapallas-agora-kp", "datapallas-agora-lc", "datapallas-agora-ch2db");
		assertTrue(AgoraBackgroundSetup.agoraRuns(running));
		assertEquals(List.of(Group.CODE_SERVER, Group.VOICE), AgoraBackgroundSetup.groupsNotRunning(running));
		List<GroupStart> groups = List.of(group(Group.AGENTS, Switches.NONE, false, true),
				group(Group.CODE_SERVER, Switches.NONE, true, false), group(Group.VOICE, Switches.NONE, true, false));
		AgoraBackgroundSetup.start(agora, compose(), System.getenv(), Switches.NONE, groups);
		settled();
		assertEquals(List.of(
				"up -d --wait --no-recreate " + AGENTS,
				"up -d --force-recreate " + CODE_SERVER,
				"up -d --wait --no-recreate " + CODE_SERVER,
				"up -d --force-recreate " + VOICE,
				"up -d --wait --no-recreate " + VOICE), commands());
	}

	@Test
	public void aRestartedServerSetsTheMissingGroupsUpWithTheSwitchesOfTheStartThatBeganTheSetup() throws Exception {
		assertEquals(Switches.NONE, AgoraBackgroundSetup.switchesOfTheLastStart(agora), "no state file: none");
		// A start with --no-cache; its server is closed while Code Server is still being built
		when("build --no-cache " + CODE_SERVER, "sleep:30");
		start(NO_CACHE, true);
		waitFor("Code Server is being built", () -> commands().contains("build --no-cache " + CODE_SERVER));
		Switches kept = AgoraBackgroundSetup.switchesOfTheLastStart(agora);
		assertEquals(NO_CACHE, kept);

		// The restarted server: the agents run, Code Server and voice do not; built again, never downloaded instead
		Files.delete(docker.resolve("rules.txt"));
		Files.delete(log());
		AgoraBackgroundSetup.start(agora, compose(), System.getenv(), kept, List.of(group(Group.AGENTS, kept, false, true),
				group(Group.CODE_SERVER, kept, true, false), group(Group.VOICE, kept, true, false)));
		settled();
		assertEquals(List.of(
				"up -d --wait --no-recreate " + AGENTS,
				"build --no-cache " + CODE_SERVER,
				"up -d --force-recreate " + CODE_SERVER,
				"up -d --wait --no-recreate " + CODE_SERVER,
				"build --no-cache datapallas-agora-vw",
				"up -d --force-recreate " + VOICE,
				"up -d --wait --no-recreate " + VOICE), commands());
		assertEquals(NO_CACHE, AgoraBackgroundSetup.switchesOfTheLastStart(agora), "kept again for a next restart");

		AgoraBackgroundSetup.stop(agora);
		assertEquals(Switches.NONE, AgoraBackgroundSetup.switchesOfTheLastStart(agora), "the Agora stopped: none");
		Files.writeString(agora.resolve(AgoraBackgroundSetup.STATE_FILE), "{\"groups\": {}}");
		assertEquals(Switches.NONE, AgoraBackgroundSetup.switchesOfTheLastStart(agora), "a file without switches: none");
	}

	@Test
	public void startAndStopAHundredTimesLeaveNoSetupNoProcessNoState() throws Exception {
		Path cameUp = docker.resolve("came-up");
		when("up -d --force-recreate " + AGENTS, "sleep:3", "touch:" + cameUp);
		for (int i = 0; i < 100; i++) {
			start(i % 2 == 0 ? Switches.NONE : BUILD, i % 3 == 0);
			if (i % 10 == 0) {
				// Now and then stopped while its docker compose runs, not only before it began
				int before = i / 10;
				waitFor("start " + i + " runs its first up", () -> commands().size() > before);
			}
			if (i % 4 == 3) {
				start(NO_CACHE, true); // a new start while one is going
			}
			AgoraBackgroundSetup.stop(agora);
			assertFalse(AgoraBackgroundSetup.isGoing(agora), "start " + i);
			assertFalse(Files.exists(agora.resolve(AgoraBackgroundSetup.STATE_FILE)), "start " + i);
		}
		Thread.sleep(4000);
		assertFalse(Files.exists(cameUp), "no ended setup's up went on to its end");
		assertEquals(0, ProcessHandle.current().descendants().filter(ProcessHandle::isAlive).count(), "no docker compose left");
		assertFalse(Files.exists(agora.resolve(AgoraBackgroundSetup.STATE_FILE)), "nothing written after the stops");
		try (Stream<Path> files = Files.list(agora)) {
			assertEquals(List.of(), files.toList(), "not even a half-written state");
		}
	}

	@Test
	public void aRestartOfLettaCodeWhileItsGroupIsBeingSetUpIsDoneByTheSetupRightAfterTheGroupsUp() throws Exception {
		when("up -d --force-recreate " + AGENTS, "sleep:3");
		start(Switches.NONE, true);
		waitFor("the agents' up runs", () -> commands().contains("up -d --force-recreate " + AGENTS));
		assertTrue(AgoraBackgroundSetup.restartAfterItsGroupIsUp(agora, List.of("datapallas-agora-lc")),
				"the setup does it: the caller runs no docker compose beside the agents' up");
		assertTrue(AgoraBackgroundSetup.restartAfterItsGroupIsUp(agora, List.of("datapallas-agora-vw")),
				"voice's up has not begun: it starts with the settings as they are by then, nothing more to do");
		assertFalse(AgoraBackgroundSetup.restartAfterItsGroupIsUp(agora, List.of("datapallas-agora-lc", "datapallas-agora-vw")),
				"services of two groups: the caller's, as before");
		settled();
		assertEquals(List.of(
				"up -d --force-recreate " + AGENTS,
				"up -d --wait --no-recreate " + AGENTS,
				"up -d --force-recreate datapallas-agora-lc",
				"up -d --wait --no-recreate " + AGENTS,
				"up -d --force-recreate " + CODE_SERVER,
				"up -d --wait --no-recreate " + CODE_SERVER,
				"up -d --force-recreate " + VOICE,
				"up -d --wait --no-recreate " + VOICE), commands());
		assertEquals("started", groupState("agents").get("state"));
		assertFalse(AgoraBackgroundSetup.restartAfterItsGroupIsUp(agora, List.of("datapallas-agora-lc")),
				"the setup is done: the caller restarts it, as before");
	}

	@Test
	public void aRestartAskedForWhileItsGroupWaitsUntilReadyIsAlsoTheSetups() throws Exception {
		when("--wait --no-recreate " + AGENTS, "sleep:2");
		start(Switches.NONE, false);
		waitFor("the agents are being waited for", () -> commands().contains("up -d --wait --no-recreate " + AGENTS));
		assertTrue(AgoraBackgroundSetup.restartAfterItsGroupIsUp(agora, List.of("datapallas-agora-lc")));
		settled();
		assertEquals(List.of(
				"up -d --force-recreate " + AGENTS,
				"up -d --wait --no-recreate " + AGENTS,
				"up -d --force-recreate datapallas-agora-lc",
				"up -d --wait --no-recreate " + AGENTS), commands().subList(0, 4));
	}

	@Test
	public void whatRunsIsReadFromComposesLinesWarningsIncluded() {
		List<String> lines = List.of("WARN[0000] The \"X\" variable is not set. Defaulting to a blank string.", " datapallas-agora-fe ",
				"datapallas-agora-cs");
		assertTrue(AgoraBackgroundSetup.agoraRuns(lines));
		assertEquals(List.of(Group.AGENTS, Group.VOICE), AgoraBackgroundSetup.groupsNotRunning(lines));
		assertFalse(AgoraBackgroundSetup.agoraRuns(List.of("datapallas-agora-lc")));
		assertEquals(List.of(Group.AGENTS, Group.CODE_SERVER, Group.VOICE), AgoraBackgroundSetup.groupsNotRunning(List.of()));
	}

	@Test
	public void theAgoraStartsAloneAndOtherAppsAsBefore() {
		List<String> agora = ServicesManager.upCommand(Path.of("."), "docker-compose.yml", false, true);
		assertEquals(List.of("docker", "compose", "-f", "docker-compose.yml", "up", "-d", "--remove-orphans", "--force-recreate",
				"--no-deps"), agora);
		assertEquals(List.of("docker", "compose", "-f", "docker-compose.yml", "up", "--build", "-d", "--remove-orphans",
				"--force-recreate", "--no-deps"), ServicesManager.upCommand(Path.of("."), "docker-compose.yml", true, true));
		assertFalse(ServicesManager.upCommand(Path.of("."), "docker-compose.yml", false, false).contains("--no-deps"));
	}

	@Test
	public void aRestartOfLettaCodeThatFindsTheAgoraStoppedStartsNothing() {
		// it waited for a Stop (the Agora's lock): after the down nothing of the Agora runs
		assertTrue(AgoraBackgroundSetup.restartWouldStartAStoppedAgora(List.of()));
		// the Agora is not running, whatever else Compose lists
		assertTrue(AgoraBackgroundSetup.restartWouldStartAStoppedAgora(
				List.of("WARN[0000] The \"X\" variable is not set. Defaulting to a blank string.", "datapallas-agora-kp")));
		// the Agora runs: its services are recreated, as before
		assertFalse(AgoraBackgroundSetup.restartWouldStartAStoppedAgora(List.of(" datapallas-agora-fe ", "datapallas-agora-lc")));
		// Docker could not tell: the restart goes ahead, as before
		assertFalse(AgoraBackgroundSetup.restartWouldStartAStoppedAgora(null));
	}

	@Test
	public void endingTheSetupsDockerEndsTheProgramsItStartedToo() throws Exception {
		// as docker.exe starts docker-compose.exe: a program that starts another one and waits for it
		Process docker = StartsAnotherProgram.java(StartsAnotherProgram.class).start();
		List<ProcessHandle> started = new ArrayList<>();
		try {
			long until = System.nanoTime() + TimeUnit.SECONDS.toNanos(30);
			while (started.isEmpty() && System.nanoTime() < until) {
				docker.descendants().forEach(started::add);
				Thread.sleep(100);
			}
			assertFalse(started.isEmpty(), "the stand-in for docker started no program within 30 s");

			AgoraBackgroundSetup.destroy(docker);

			assertFalse(docker.isAlive());
			for (ProcessHandle p : started) {
				p.onExit().get(10, TimeUnit.SECONDS);
				assertFalse(p.isAlive(), "a program the setup's docker started still runs after the Stop");
			}
		} finally {
			started.forEach(ProcessHandle::destroyForcibly);
			docker.destroyForcibly();
		}
	}

	/** Stands in for docker: starts {@link RunsUntilEnded} and waits for it. Needs only the JDK and its own classes. */
	public static final class StartsAnotherProgram {
		public static void main(String[] args) throws Exception {
			java(RunsUntilEnded.class).start().waitFor();
		}

		/** A java command that runs {@code main} from the folder or jar it was loaded from. */
		static ProcessBuilder java(Class<?> main) throws Exception {
			String classes = Path.of(main.getProtectionDomain().getCodeSource().getLocation().toURI()).toString();
			return new ProcessBuilder(Path.of(System.getProperty("java.home"), "bin", "java").toString(), "-cp",
					classes, main.getName()).redirectOutput(Redirect.DISCARD).redirectError(Redirect.DISCARD);
		}
	}

	/** Stands in for docker-compose: runs until something ends it. */
	public static final class RunsUntilEnded {
		public static void main(String[] args) throws Exception {
			Thread.sleep(TimeUnit.MINUTES.toMillis(10));
		}
	}

	@Test
	public void theReasonIsShortAndNamesTheExitCode() {
		assertEquals("docker compose ended with exit code 1", AgoraBackgroundSetup.reason(1, ""));
		String cut = AgoraBackgroundSetup.reason(1, "x".repeat(500));
		assertTrue(cut.startsWith("x".repeat(199) + "…"));
	}
}
