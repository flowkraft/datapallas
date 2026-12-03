package com.flowkraft.reports;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.io.File;
import java.lang.reflect.Field;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.apache.commons.io.FileUtils;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;

import com.flowkraft.common.AppPaths;
import com.flowkraft.embed.EmbedTokenService;
import com.flowkraft.embed.ShareTokenService;
import com.flowkraft.iam.dashboards.DashboardAccess;
import com.flowkraft.iam.limits.ReportAccess;
import com.flowkraft.reporting.services.ReportingService;
import com.flowkraft.system.services.SystemService;

import jakarta.servlet.http.HttpServletRequest;

/**
 * The page a link opens hands its reader a fresh embed token, and that hand-over has an end.
 *
 * <p>A link that carries an embed token (the desktop's Try it) gets a page token that ends when the
 * link's token ends, so trading the page's token back in, again and again, never reaches past that
 * moment. A share link is read from its stored row on every load, so the load after a revoke finds
 * nothing to renew from.
 *
 * <p>Everything around the controller is a mock; the embed tokens are real, signed with a key made
 * for this test.
 */
class DashboardControllerRenewalTest {

	private static final String TEST_ROOT = "./target/test-output/dashboard-renewal-test";
	private static final String REPORT = "sales-dashboard";

	private static final Pattern EMBED_TOKEN_IN_PAGE = Pattern.compile("embed-token=\"([^\"]+)\"");
	private static final Pattern TTL_IN_PAGE = Pattern.compile("data-embed-token-ttl=\"(\\d+)\"");

	private String previousPortableDir;
	private Path root;
	private EmbedTokenService tokens;
	private ShareTokenService shareLinks;
	private DashboardController controller;
	private HttpServletRequest request;

	@BeforeEach
	void setUp() throws Exception {
		root = new File(TEST_ROOT).getCanonicalFile().toPath();
		FileUtils.deleteQuietly(root.toFile());
		Files.createDirectories(root);
		previousPortableDir = AppPaths.PORTABLE_EXECUTABLE_DIR_PATH;
		AppPaths.PORTABLE_EXECUTABLE_DIR_PATH = root.toString();

		tokens = new EmbedTokenService();
		tokens.init();
		shareLinks = mock(ShareTokenService.class);
		when(shareLinks.resolve(anyString())).thenReturn(Optional.empty());

		ReportingService reporting = mock(ReportingService.class);
		when(reporting.reportExists(REPORT)).thenReturn(true);
		SystemService system = mock(SystemService.class);
		when(system.loadInternalSettings()).thenReturn(null);

		controller = new DashboardController();
		set("shareTokenService", shareLinks);
		set("embedTokenService", tokens);
		set("dashboardAccess", mock(DashboardAccess.class));
		set("reportAccess", mock(ReportAccess.class));
		set("systemService", system);
		set("reportingService", reporting);
		request = mock(HttpServletRequest.class);
	}

	@AfterEach
	void tearDown() {
		AppPaths.PORTABLE_EXECUTABLE_DIR_PATH = previousPortableDir;
		FileUtils.deleteQuietly(root.toFile());
	}

	/** Trading the page's token back in, as often as anyone likes, never moves the first token's end. */
	@Test
	void aRenewalNeverExtendsTheFirstExpiry() {

		String first = tokens.mint(REPORT, 600);
		long firstEnd = tokens.verify(first).orElseThrow().expiresAt();

		String held = first;
		for (int trade = 1; trade <= 5; trade++) {
			ResponseEntity<String> page = open(held);
			assertEquals(200, page.getStatusCode().value(), "trade " + trade + " still opens the page");

			held = embedTokenOf(page.getBody());
			assertEquals(firstEnd, tokens.verify(held).orElseThrow().expiresAt(),
					"trade " + trade + " hands over a token that ends when the first one does");
			assertTrue(ttlOf(page.getBody()) <= 600, "and the page says it lasts no longer than that");
		}
	}

	/** A long-lived first token is not lengthened either: the page's own TTL is the most it gets. */
	@Test
	void aRenewalOfALongTokenLastsAtMostThePagesTtl() {

		String first = tokens.mint(REPORT, 20 * 3600);
		long now = System.currentTimeMillis() / 1000;

		String renewed = embedTokenOf(open(first).getBody());
		long end = tokens.verify(renewed).orElseThrow().expiresAt();

		assertTrue(end <= System.currentTimeMillis() / 1000 + EmbedTokenService.DEFAULT_TTL_SECONDS);
		assertTrue(end >= now + EmbedTokenService.DEFAULT_TTL_SECONDS);
	}

	/** Once the first token has ended, nothing minted from it opens the page again. */
	@Test
	void anEndedTokenIsNotRenewed() throws Exception {

		String first = tokens.mint(REPORT, 1);
		String renewed = embedTokenOf(open(first).getBody());

		Thread.sleep(2100);

		assertEquals(404, open(first).getStatusCode().value(), "the link's own token has ended");
		assertEquals(404, open(renewed).getStatusCode().value(), "and so has the one traded for it");
	}

	/** The share link is read again on every load: the load after a revoke renews nothing. */
	@Test
	void aRevokedShareLinkStopsTheNextRenewal() {

		String shareToken = "share-token-of-the-link";
		when(shareLinks.resolve(shareToken))
				.thenReturn(Optional.of(new ShareTokenService.SharedReport(REPORT, Map.of())))
				.thenReturn(Optional.empty());

		ResponseEntity<String> beforeRevoke = open(shareToken);
		assertEquals(200, beforeRevoke.getStatusCode().value());
		assertTrue(tokens.verify(embedTokenOf(beforeRevoke.getBody())).isPresent());

		ResponseEntity<String> afterRevoke = open(shareToken);
		assertEquals(404, afterRevoke.getStatusCode().value(), "the reload after the revoke is refused");
		assertTrue(!afterRevoke.getBody().contains("embed-token="), "and hands over no token");
	}

	private ResponseEntity<String> open(String token) {
		return controller.viewDashboard(REPORT, token, request).block();
	}

	private static String embedTokenOf(String html) {
		Matcher m = EMBED_TOKEN_IN_PAGE.matcher(html);
		assertTrue(m.find(), "the page carries an embed token");
		return m.group(1);
	}

	private static long ttlOf(String html) {
		Matcher m = TTL_IN_PAGE.matcher(html);
		assertTrue(m.find(), "the page says how long its token lasts");
		return Long.parseLong(m.group(1));
	}

	private void set(String field, Object value) throws Exception {
		Field f = DashboardController.class.getDeclaredField(field);
		f.setAccessible(true);
		f.set(controller, value);
	}
}
