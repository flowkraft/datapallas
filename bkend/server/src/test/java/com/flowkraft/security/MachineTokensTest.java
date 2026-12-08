package com.flowkraft.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import org.apache.commons.io.FileUtils;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import com.flowkraft.common.AppPaths;
import com.flowkraft.iam.IamDatabase;
import com.flowkraft.iam.IamRepository;
import com.flowkraft.iam.IamService;
import com.flowkraft.iam.limits.DatabaseConnectionCatalog;
import com.flowkraft.iam.limits.LimitsService;
import com.flowkraft.license.LicenseService;
import com.flowkraft.license.model.LicenseDetails;
import com.flowkraft.security.MachineTokens.IssuedToken;
import com.flowkraft.security.MachineTokens.MachineToken;

/**
 * Machine tokens: an administrator issues one per caller with the role it needs, and the caller is signed in with
 * exactly that role until the token is revoked. Against a real IAM store in a temporary installation, and through the
 * real X-API-Key filter.
 */
class MachineTokensTest {

	private static final String TEST_ROOT = "./target/test-output/machine-tokens-test";

	/** A dummy installation key: no test here sends it. */
	private static final String INSTALLATION_KEY = "dummy-installation-key";

	private String previousPortableDir;
	private Path root;
	private IamDatabase database;
	private MachineTokens tokens;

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
	}

	@AfterEach
	void tearDown() {
		SecurityContextHolder.clearContext();
		if (database != null)
			database.close();
		AppPaths.PORTABLE_EXECUTABLE_DIR_PATH = previousPortableDir;
		FileUtils.deleteQuietly(root.toFile());
	}

	@Test
	void anIssuedTokenSignsItsCallerInWithExactlyItsRole() throws Exception {
		// given
		IssuedToken issued = tokens.issue("sales-portal", "REPORT_AUTHOR");

		// when
		Authentication caller = signedInWith(issued.token());

		// then
		assertEquals("token:sales-portal", caller.getName());
		assertEquals(List.of("ROLE_REPORT_AUTHOR", "ROLE_JOB_OPERATOR", "ROLE_DASHBOARD_VIEWER"), namesOf(caller));
	}

	@Test
	void anEmbedIssuerTokenHoldsThatRoleAloneAndNoPersonRole() throws Exception {
		// given
		IssuedToken issued = tokens.issue("billing-portal", MachineTokens.EMBED_ISSUER);

		// when
		Authentication caller = signedInWith(issued.token());

		// then
		assertEquals(List.of("ROLE_EMBED_ISSUER"), namesOf(caller));
	}

	@Test
	void aRevokedTokenSignsNobodyInFromItsNextRequest() throws Exception {
		// given
		IssuedToken issued = tokens.issue("old-script", "JOB_OPERATOR");
		assertNotNull(signedInWith(issued.token()));

		// when
		boolean revoked = tokens.revoke("old-script");

		// then
		assertTrue(revoked);
		assertNull(signedInWith(issued.token()));
		assertTrue(tokens.list().isEmpty());
	}

	@Test
	void anUnknownTokenOrAnyOtherKeySignsNobodyIn() throws Exception {
		// given
		tokens.issue("sales-portal", "ADMIN");

		// when / then
		assertNull(signedInWith(MachineTokens.TOKEN_PREFIX + "not-one-that-was-issued"));
		assertNull(signedInWith("not-a-token-at-all"));
		assertFalse(tokens.revoke("never-issued"));
	}

	@Test
	void theListShowsNameRoleCreatedAndLastUsedNeverTheToken() throws Exception {
		// given
		IssuedToken issued = tokens.issue("agent-skills", "REPORT_AUTHOR");
		tokens.issue("unused", "JOB_OPERATOR");

		// when
		signedInWith(issued.token());
		List<MachineToken> listed = tokens.list();

		// then
		assertEquals(List.of("agent-skills", "unused"), listed.stream().map(MachineToken::name).toList());
		assertEquals("REPORT_AUTHOR", listed.get(0).role());
		assertNotNull(listed.get(0).createdAt());
		assertNotNull(listed.get(0).lastUsedAt());
		assertNull(listed.get(1).lastUsedAt());
		assertFalse(listed.toString().contains(issued.token()));
	}

	@Test
	void theStoreHoldsTheTokensHashNeverTheToken() throws Exception {
		// given
		IssuedToken issued = tokens.issue("sales-portal", "ADMIN");

		// when
		String stored;
		try (Connection conn = database.getConnection(); Statement st = conn.createStatement();
				ResultSet rs = st.executeQuery("SELECT token_hash FROM api_token WHERE label = 'sales-portal'")) {
			rs.next();
			stored = rs.getString(1);
		}

		// then
		assertFalse(stored.contains(issued.token().substring(MachineTokens.TOKEN_PREFIX.length())));
	}

	@Test
	void aTokenIsIssuedOnlyWithAFreeNameAndARoleATokenCanHold() {
		// given
		tokens.issue("sales-portal", "ADMIN");

		// when / then
		assertThrows(MachineTokens.NameTakenException.class, () -> tokens.issue("sales-portal", "ADMIN"));
		assertThrows(IllegalArgumentException.class, () -> tokens.issue("a portal", "ADMIN"));
		assertThrows(IllegalArgumentException.class, () -> tokens.issue("viewer", "DASHBOARD_VIEWER"));
		assertThrows(IllegalArgumentException.class, () -> tokens.issue("platform", "PLATFORM_ADMIN"));
	}

	@Test
	void aTokenCallerAnswersToItsRoleAloneNotToGroupsAndAPersonsNameCannotPassForOne() throws Exception {
		// given
		LimitsService limits = new LimitsService(new IamRepository(database), mock(DatabaseConnectionCatalog.class));
		Authentication token = signedInWith(tokens.issue("ops-script", "JOB_OPERATOR").token());
		Authentication lookalike = new UsernamePasswordAuthenticationToken("token:ops-script", null,
				List.of(new SimpleGrantedAuthority("ROLE_JOB_OPERATOR")));

		// when / then
		assertTrue(limits.isAdministrativePrincipal(token));
		assertFalse(limits.isAdministrativePrincipal(lookalike));
	}

	@Test
	void aRevokedNameCanBeIssuedAgainWithANewToken() throws Exception {
		// given
		IssuedToken first = tokens.issue("sales-portal", "ADMIN");
		tokens.revoke("sales-portal");

		// when
		IssuedToken second = tokens.issue("sales-portal", "JOB_OPERATOR");

		// then
		assertNull(signedInWith(first.token()));
		assertEquals(List.of("ROLE_JOB_OPERATOR", "ROLE_DASHBOARD_VIEWER"), namesOf(signedInWith(second.token())));
	}

	@Test
	void aBurstOfRequestsFromOneCallerIsAllSignedInWhileItsUseIsNoted() throws Exception {
		// given: a page's components load at once and each calls with the portal's token, whose last use is old
		// enough to be noted again
		IssuedToken issued = tokens.issue("next-portal", "REPORT_AUTHOR");
		ExecutorService callers = Executors.newFixedThreadPool(16);
		try {
			for (int burst = 0; burst < 20; burst++) {
				try (Connection conn = database.getConnection(); Statement st = conn.createStatement()) {
					st.executeUpdate("UPDATE api_token SET last_used_at = NULL");
				}
				CountDownLatch go = new CountDownLatch(1);
				List<Future<Optional<MachineToken>>> calls = new ArrayList<>();
				for (int i = 0; i < 16; i++)
					calls.add(callers.submit(() -> {
						go.await();
						return tokens.accept(issued.token());
					}));

				// when
				go.countDown();

				// then
				for (Future<Optional<MachineToken>> call : calls)
					assertTrue(call.get().isPresent(), "a request of burst " + burst + " was refused");
			}
		} finally {
			callers.shutdownNow();
		}
		assertNotNull(tokens.list().get(0).lastUsedAt());
	}

	/** Who the real filter signs in for a request sending this X-API-Key, or null for nobody. */
	private Authentication signedInWith(String key) throws Exception {
		ApiKeyManager keys = mock(ApiKeyManager.class);
		when(keys.isValidApiKey(anyString())).thenAnswer(call -> INSTALLATION_KEY.equals(call.getArgument(0)));
		MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/connections");
		request.addHeader("X-API-Key", key);
		SecurityContextHolder.clearContext();
		new ApiKeyAuthenticationFilter(keys, tokens).doFilter(request, new MockHttpServletResponse(),
				new MockFilterChain());
		Authentication caller = SecurityContextHolder.getContext().getAuthentication();
		SecurityContextHolder.clearContext();
		return caller;
	}

	private static List<String> namesOf(Authentication caller) {
		return Optional.ofNullable(caller).map(Authentication::getAuthorities).orElseThrow().stream()
				.map(GrantedAuthority::getAuthority).toList();
	}
}
