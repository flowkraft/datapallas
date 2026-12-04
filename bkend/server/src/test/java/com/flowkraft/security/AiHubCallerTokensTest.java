package com.flowkraft.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;

import org.apache.commons.io.FileUtils;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import com.flowkraft.common.AppPaths;
import com.flowkraft.iam.IamDatabase;
import com.flowkraft.iam.IamRepository;
import com.flowkraft.iam.IamService;
import com.flowkraft.license.LicenseService;
import com.flowkraft.license.model.LicenseDetails;
import com.flowkraft.security.MachineTokens.MachineToken;

/**
 * The AI Hub's callers get a token each, written where their containers read it, kept while it is good and replaced
 * when it is not. Against a real IAM store in a temporary installation.
 */
class AiHubCallerTokensTest {

	private static final String TEST_ROOT = "./target/test-output/ai-hub-caller-tokens-test";

	private String previousPortableDir;
	private Path root;
	private IamDatabase database;
	private MachineTokens tokens;
	private AiHubCallerTokens callers;

	@BeforeEach
	void setUp() throws Exception {
		root = new File(TEST_ROOT).getCanonicalFile().toPath();
		FileUtils.deleteQuietly(root.toFile());
		Files.createDirectories(root);

		previousPortableDir = AppPaths.PORTABLE_EXECUTABLE_DIR_PATH;
		AppPaths.PORTABLE_EXECUTABLE_DIR_PATH = root.toString();

		database = new IamDatabase();
		database.init();

		IamService iamService = new IamService(new IamRepository(database), new BCryptPasswordEncoder(),
				new LicenseService() {
					@Override
					public LicenseDetails loadLicenseFile() {
						return new LicenseDetails();
					}
				});
		iamService.bootstrap();

		tokens = new MachineTokens(database, iamService);
		callers = new AiHubCallerTokens(tokens);
	}

	@AfterEach
	void tearDown() {
		if (database != null)
			database.close();
		AppPaths.PORTABLE_EXECUTABLE_DIR_PATH = previousPortableDir;
		FileUtils.deleteQuietly(root.toFile());
	}

	@Test
	void eachCallerGetsItsOwnTokenWithItsRoleInItsFileUnderTheInstallation() throws Exception {
		// when
		callers.provision();

		// then
		assertEquals(Map.of("chat2db", "ADMIN", "kilo-code", "ADMIN", "agent-skills", "REPORT_AUTHOR"),
				AiHubCallerTokens.CALLERS);
		Map<String, String> signedIn = new TreeMap<>();
		for (String name : AiHubCallerTokens.CALLERS.keySet()) {
			Path file = root.resolve("config/_internal/tokens/" + name + ".txt");
			assertEquals(file, callers.fileOf(name));
			tokens.accept(Files.readString(file)).ifPresent(token -> signedIn.put(token.name(), token.role()));
		}
		assertEquals(new TreeMap<>(AiHubCallerTokens.CALLERS), signedIn);
	}

	@Test
	void aTokenStillGoodIsKeptAtTheNextStart() throws Exception {
		// given
		callers.provision();
		Map<String, String> first = written();

		// when
		new AiHubCallerTokens(tokens).provision();

		// then
		assertEquals(first, written());
		assertEquals(3, tokens.list().size());
	}

	@Test
	void aRevokedOrChangedTokenIsReplacedAndTheOldOneRefused() throws Exception {
		// given
		callers.provision();
		Map<String, String> first = written();
		tokens.revoke("chat2db");
		Files.writeString(callers.fileOf("kilo-code"), "dpt_not-a-token-it-was-given");

		// when
		new AiHubCallerTokens(tokens).provision();

		// then
		Map<String, String> second = written();
		assertNotEquals(first.get("chat2db"), second.get("chat2db"));
		assertNotEquals(first.get("kilo-code"), second.get("kilo-code"));
		assertEquals(first.get("agent-skills"), second.get("agent-skills"));
		assertEquals(Optional.empty(), tokens.accept(first.get("chat2db")));
		assertEquals(Optional.empty(), tokens.accept(first.get("kilo-code")));
		assertTrue(tokens.accept(second.get("kilo-code")).map(MachineToken::role).filter("ADMIN"::equals).isPresent());
		assertEquals(3, tokens.list().size());
	}

	private Map<String, String> written() throws Exception {
		Map<String, String> files = new TreeMap<>();
		for (String name : AiHubCallerTokens.CALLERS.keySet())
			files.put(name, Files.readString(callers.fileOf(name)));
		return files;
	}
}
