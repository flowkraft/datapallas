package com.flowkraft.security;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import com.flowkraft.common.AppPaths;
import com.flowkraft.iam.Role;
import jakarta.annotation.PostConstruct;

/**
 * The AI Hub's machine callers, each with a token of its own and only the role it needs: Chat2DB and Kilo Code call the
 * Agora's AI, which answers the useAi capability (ADMIN); the agents' skills read and change canvases and a cube's SQL
 * (REPORT_AUTHOR). At every start each token is written to {@code config/_internal/tokens/<name>.txt}, which their
 * containers see through the installation they mount, so nobody copies a token by hand. A token still good is kept;
 * one revoked, expired, changed or missing is replaced by a new one of the same name. The installation key stays with
 * the desktop shell ({@code contracts/security/callers.txt}).
 */
@Component
public class AiHubCallerTokens {

	private static final Logger log = LoggerFactory.getLogger(AiHubCallerTokens.class);

	/** Each caller's token name and its role. */
	public static final Map<String, String> CALLERS = Map.of("chat2db", Role.ADMIN.name(), "kilo-code",
			Role.ADMIN.name(), "agent-skills", Role.REPORT_AUTHOR.name());

	private final MachineTokens machineTokens;
	private final Path folder;

	@Autowired
	public AiHubCallerTokens(MachineTokens machineTokens) {
		this(machineTokens, Paths.get(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH, "config", "_internal", "tokens"));
	}

	AiHubCallerTokens(MachineTokens machineTokens, Path folder) {
		this.machineTokens = machineTokens;
		this.folder = folder;
	}

	/** The file a caller reads its token from. */
	public Path fileOf(String name) {
		return folder.resolve(name + ".txt");
	}

	@PostConstruct
	public void provision() {
		CALLERS.forEach(this::provision);
	}

	private void provision(String name, String role) {
		Path file = fileOf(name);
		if (isStillGood(file, name, role))
			return;
		try {
			machineTokens.revoke(name);
			String token = machineTokens.issue(name, role).token();
			Files.createDirectories(folder);
			Files.writeString(file, token);
			log.info("Wrote the machine token '{}' ({}) to {}", name, role, file);
		} catch (IOException | IllegalStateException e) {
			log.error("Could not write the machine token '{}' to {}: that caller is refused until it is", name, file,
					e);
		}
	}

	private boolean isStillGood(Path file, String name, String role) {
		if (!Files.isRegularFile(file))
			return false;
		try {
			return machineTokens.live(Files.readString(file).trim())
					.filter(token -> token.name().equals(name) && token.role().equals(role)).isPresent();
		} catch (IOException e) {
			return false;
		}
	}
}
