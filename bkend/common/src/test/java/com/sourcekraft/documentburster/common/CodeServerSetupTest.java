package com.sourcekraft.documentburster.common;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * code-server set up in the background: what the Agora reads in its folder while it goes, when it is up, when it
 * failed, and after the Agora stopped. Docker is stood in for by {@link DockerStandIn} (its output and exit code).
 */
public class CodeServerSetupTest {

	@TempDir
	Path agora;

	/**
	 * Stands in for docker compose, the same on Windows and Linux: this JVM's own java runs the steps given, in order:
	 * {@code sleep:<seconds>}, {@code out:<line>}, {@code err:<line>}, {@code touch:<file>}, {@code exit:<code>}.
	 */
	public static final class DockerStandIn {

		public static void main(String[] steps) throws Exception {
			for (String encoded : steps) {
				String step = URLDecoder.decode(encoded, StandardCharsets.UTF_8);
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
	}

	/**
	 * The command that runs {@link DockerStandIn} with these steps. Each step is URL-encoded: an argument with a space
	 * or a quote in it does not reach a Windows program as it was given.
	 */
	private static List<String> docker(String... steps) throws Exception {
		List<String> command = new ArrayList<>(List.of(Path.of(System.getProperty("java.home"), "bin", "java").toString(),
				"-cp", Path.of(DockerStandIn.class.getProtectionDomain().getCodeSource().getLocation().toURI()).toString(),
				DockerStandIn.class.getName()));
		for (String step : steps) {
			command.add(URLEncoder.encode(step, StandardCharsets.UTF_8));
		}
		return command;
	}

	private Map<?, ?> stateOf(Path folder) throws Exception {
		return new ObjectMapper().readValue(Files.readString(folder.resolve(CodeServerSetup.STATE_FILE)), Map.class);
	}

	/** The state once it is no longer "setting-up", or the last one seen after 20 s. */
	private Map<?, ?> settled(Path folder) throws Exception {
		Map<?, ?> state = stateOf(folder);
		for (int i = 0; i < 200 && "setting-up".equals(state.get("state")); i++) {
			Thread.sleep(100);
			state = stateOf(folder);
		}
		return state;
	}

	@Test
	public void aServerThatStartsSetsCodeServerUpAgainOnlyWhenTheAgoraRunsWithoutIt() {
		assertTrue(CodeServerSetup.agoraRunsWithoutCodeServer(List.of("datapallas-agora-ch2db", "datapallas-agora-fe", "datapallas-agora-lc")));
		assertFalse(CodeServerSetup.agoraRunsWithoutCodeServer(List.of("datapallas-agora-fe", "datapallas-agora-cs")));
		assertFalse(CodeServerSetup.agoraRunsWithoutCodeServer(List.of("datapallas-agora-ch2db", "datapallas-agora-lc")));
		assertFalse(CodeServerSetup.agoraRunsWithoutCodeServer(List.of()));
		// Compose's warnings come on the same output: they are no service
		assertTrue(CodeServerSetup.agoraRunsWithoutCodeServer(
				List.of("WARN[0000] The \"X\" variable is not set. Defaulting to a blank string.", " datapallas-agora-fe ")));
	}

	@Test
	public void aSetupSaysItIsGoingAndThenThatCodeServerIsUp() throws Exception {
		CodeServerSetup.start(agora, docker("sleep:1", "out:Container datapallas-agora-cs Started"),
				System.getenv(), true);
		Map<?, ?> going = stateOf(agora);
		assertEquals("setting-up", going.get("state"));
		assertEquals(true, going.get("downloadsOrBuildsImage"));

		Map<?, ?> done = settled(agora);
		assertEquals("started", done.get("state"));
		assertFalse(done.containsKey("reason"));
	}

	@Test
	public void aFailedSetupSaysWhyInDockersLastLine() throws Exception {
		CodeServerSetup.start(agora, docker("out:Image datapallas-agora-cs Building",
				"err:failed to solve: process \"/bin/sh -c npm ci\" did not complete successfully: exit code: 1", "exit:17"),
				System.getenv(), false);
		Map<?, ?> failed = settled(agora);
		assertEquals("failed", failed.get("state"));
		assertEquals(false, failed.get("downloadsOrBuildsImage"));
		assertEquals("failed to solve: process \"/bin/sh -c npm ci\" did not complete successfully: exit code: 1 "
				+ "(docker compose ended with exit code 17)", failed.get("reason"));
	}

	@Test
	public void stoppingTheAgoraEndsASetupStillGoingAndLeavesNoState() throws Exception {
		Path marker = agora.resolve("came-up");
		CodeServerSetup.start(agora, docker("sleep:5", "touch:" + marker), System.getenv(), true);
		assertEquals("setting-up", stateOf(agora).get("state"));

		CodeServerSetup.stop(agora);
		assertFalse(Files.exists(agora.resolve(CodeServerSetup.STATE_FILE)));
		Thread.sleep(6000);
		assertFalse(Files.exists(marker), "the setup was ended: nothing came up after the stop");
		assertFalse(Files.exists(agora.resolve(CodeServerSetup.STATE_FILE)), "and it wrote nothing afterwards");
	}

	@Test
	public void aNewStartEndsTheSetupBeforeIt() throws Exception {
		Path first = agora.resolve("first-came-up");
		CodeServerSetup.start(agora, docker("sleep:5", "touch:" + first), System.getenv(), true);
		CodeServerSetup.start(agora, docker(), System.getenv(), false);
		assertEquals("started", settled(agora).get("state"));
		Thread.sleep(6000);
		assertFalse(Files.exists(first));
		assertEquals("started", stateOf(agora).get("state"));
	}

	@Test
	public void theReasonIsShortAndNamesTheExitCode() {
		assertEquals("docker compose ended with exit code 1", CodeServerSetup.reason(1, ""));
		String cut = CodeServerSetup.reason(1, "x".repeat(500));
		assertTrue(cut.startsWith("x".repeat(199) + "…"));
	}
}
