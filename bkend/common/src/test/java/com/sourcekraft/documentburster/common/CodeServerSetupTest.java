package com.sourcekraft.documentburster.common;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * code-server set up in the background: what the Agora reads in its folder while it goes, when it is up, when it
 * failed, and after the Agora stopped. Docker is stood in for by a shell command (its output and exit code).
 */
public class CodeServerSetupTest {

	@TempDir
	Path agora;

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
		assertTrue(CodeServerSetup.agoraRunsWithoutCodeServer(List.of("chat2db", "agora-frend", "letta-code")));
		assertFalse(CodeServerSetup.agoraRunsWithoutCodeServer(List.of("agora-frend", "code-server")));
		assertFalse(CodeServerSetup.agoraRunsWithoutCodeServer(List.of("chat2db", "letta-code")));
		assertFalse(CodeServerSetup.agoraRunsWithoutCodeServer(List.of()));
		// Compose's warnings come on the same output: they are no service
		assertTrue(CodeServerSetup.agoraRunsWithoutCodeServer(
				List.of("WARN[0000] The \"X\" variable is not set. Defaulting to a blank string.", " agora-frend ")));
	}

	@Test
	public void aSetupSaysItIsGoingAndThenThatCodeServerIsUp() throws Exception {
		CodeServerSetup.start(agora, List.of("sh", "-c", "sleep 1; echo Container datapallas-agora-code-server Started"),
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
		CodeServerSetup.start(agora,
				List.of("sh", "-c", "echo 'Image datapallas-agora-code-server Building'; echo 'failed to solve: process \"/bin/sh -c npm ci\" did not complete successfully: exit code: 1' >&2; exit 17"),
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
		CodeServerSetup.start(agora, List.of("sh", "-c", "sleep 5; touch '" + marker + "'"), System.getenv(), true);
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
		CodeServerSetup.start(agora, List.of("sh", "-c", "sleep 5; touch '" + first + "'"), System.getenv(), true);
		CodeServerSetup.start(agora, List.of("sh", "-c", "true"), System.getenv(), false);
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
