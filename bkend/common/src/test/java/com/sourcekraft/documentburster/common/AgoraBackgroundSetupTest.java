package com.sourcekraft.documentburster.common;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.fasterxml.jackson.databind.ObjectMapper;

import com.sourcekraft.documentburster.common.AgoraBackgroundSetup.Caps;
import com.sourcekraft.documentburster.common.AgoraBackgroundSetup.Group;
import com.sourcekraft.documentburster.common.AgoraBackgroundSetup.GroupStart;

/**
 * The Agora's other services set up after it, in the background, one group after the other: the order, the wait for
 * each group, a failed or late group, Stop, a new start, a restarted server, and what the Agora reads meanwhile.
 * Docker is stood in for by {@link DockerStandIn}, which writes down every command it gets.
 */
public class AgoraBackgroundSetupTest {

	private static final String AGENTS = "datapallas-agora-kp datapallas-agora-lc datapallas-agora-ch2db";
	private static final String CODE_SERVER = "datapallas-agora-cs";
	private static final String VOICE = "datapallas-agora-lk datapallas-agora-vw";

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

	private static List<GroupStart> everyGroup(boolean downloadsOrBuildsImages) {
		List<GroupStart> groups = new ArrayList<>();
		for (Group group : Group.values()) {
			groups.add(new GroupStart(group, downloadsOrBuildsImages, false));
		}
		return groups;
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
		AgoraBackgroundSetup.start(agora, compose(), System.getenv(), false, everyGroup(true));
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
	public void whileTheAgentsAreNotReadyCodeServerWaitsAndTheAgoraCanReadSo() throws Exception {
		when("--wait --no-recreate " + AGENTS, "sleep:3");
		AgoraBackgroundSetup.start(agora, compose(), System.getenv(), false, everyGroup(false));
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
		AgoraBackgroundSetup.start(agora, compose(), System.getenv(), false, everyGroup(true));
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
		AgoraBackgroundSetup.start(agora, compose(), System.getenv(), false, everyGroup(false), new Caps(60, 3));
		settled();
		assertTrue((System.nanoTime() - t0) / 1_000_000_000L < 15, "the late wait was cut at its cap");
		assertEquals("failed", groupState("code-server").get("state"));
		assertEquals("not ready within 3 seconds", groupState("code-server").get("reason"));
		assertEquals("started", groupState("voice").get("state"));
	}

	@Test
	public void aSlowDownloadIsNotCountedAgainstTheReadyCap() throws Exception {
		when("up -d --force-recreate " + AGENTS, "sleep:3");
		AgoraBackgroundSetup.start(agora, compose(), System.getenv(), false, everyGroup(true), new Caps(60, 3));
		settled();
		assertEquals("started", groupState("agents").get("state"));
	}

	@Test
	public void aRebuildBuildsEveryGroupAgain() throws Exception {
		AgoraBackgroundSetup.start(agora, compose(), System.getenv(), true, everyGroup(true));
		settled();
		assertEquals(List.of(
				"up -d --force-recreate --build " + AGENTS,
				"up -d --wait --no-recreate " + AGENTS,
				"up -d --force-recreate --build " + CODE_SERVER,
				"up -d --wait --no-recreate " + CODE_SERVER,
				"up -d --force-recreate --build " + VOICE,
				"up -d --wait --no-recreate " + VOICE), commands());
	}

	@Test
	public void stoppingTheAgoraEndsTheSetupAndLeavesNoState() throws Exception {
		Path cameUp = docker.resolve("came-up");
		when("up -d --force-recreate " + AGENTS, "sleep:5", "touch:" + cameUp);
		AgoraBackgroundSetup.start(agora, compose(), System.getenv(), false, everyGroup(true));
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
		AgoraBackgroundSetup.start(agora, compose(), System.getenv(), false, everyGroup(true));
		waitFor("the first setup's agents' up runs", () -> commands().size() == 1);
		Files.delete(docker.resolve("rules.txt"));
		AgoraBackgroundSetup.start(agora, compose(), System.getenv(), false, everyGroup(false));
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
		List<GroupStart> groups = List.of(new GroupStart(Group.AGENTS, false, true), new GroupStart(Group.CODE_SERVER, true, false),
				new GroupStart(Group.VOICE, true, false));
		AgoraBackgroundSetup.start(agora, compose(), System.getenv(), false, groups);
		settled();
		assertEquals(List.of(
				"up -d --wait --no-recreate " + AGENTS,
				"up -d --force-recreate " + CODE_SERVER,
				"up -d --wait --no-recreate " + CODE_SERVER,
				"up -d --force-recreate " + VOICE,
				"up -d --wait --no-recreate " + VOICE), commands());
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
	public void theReasonIsShortAndNamesTheExitCode() {
		assertEquals("docker compose ended with exit code 1", AgoraBackgroundSetup.reason(1, ""));
		String cut = AgoraBackgroundSetup.reason(1, "x".repeat(500));
		assertTrue(cut.startsWith("x".repeat(199) + "…"));
	}
}
