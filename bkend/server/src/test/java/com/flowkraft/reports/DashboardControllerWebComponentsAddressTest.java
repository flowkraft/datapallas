package com.flowkraft.reports;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.lang.reflect.Field;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.ResponseEntity;

import com.flowkraft.embed.EmbedTokenService;
import com.flowkraft.embed.ShareTokenService;
import com.flowkraft.iam.dashboards.DashboardAccess;
import com.flowkraft.iam.limits.ReportAccess;
import com.flowkraft.reporting.services.ReportingService;
import com.flowkraft.system.services.SystemService;

import jakarta.servlet.http.HttpServletRequest;

/**
 * The published dashboard page loads the web components and their palettes by addresses that carry a hash of the
 * installed files, so no cache in front of the server can hand it an older version's bundle.
 *
 * <p>Everything around the controller is a mock; the installation folder is a temporary one with the two files.
 */
class DashboardControllerWebComponentsAddressTest {

	private static final String REPORT = "sales-dashboard";
	private static final Pattern SCRIPT = Pattern
			.compile("<script src=\"/rb-webcomponents/rb-webcomponents\\.umd\\.js\\?v=([0-9a-f]{12})\"></script>");
	private static final Pattern THEMES = Pattern
			.compile("<link rel=\"stylesheet\" href=\"/rb-webcomponents/themes\\.css\\?v=([0-9a-f]{12})\">");

	@TempDir
	Path installation;

	private String previousPortableDir;
	private DashboardController controller;

	@BeforeEach
	void setUp() throws Exception {
		previousPortableDir = System.getProperty("PORTABLE_EXECUTABLE_DIR");
		System.setProperty("PORTABLE_EXECUTABLE_DIR", installation.toString());

		ReportingService reporting = mock(ReportingService.class);
		when(reporting.reportExists(REPORT)).thenReturn(true);
		SystemService system = mock(SystemService.class);
		when(system.loadInternalSettings()).thenReturn(null);

		controller = new DashboardController();
		set("shareTokenService", mock(ShareTokenService.class));
		set("embedTokenService", new EmbedTokenService());
		set("dashboardAccess", mock(DashboardAccess.class));
		set("reportAccess", mock(ReportAccess.class));
		set("systemService", system);
		set("reportingService", reporting);
	}

	@AfterEach
	void tearDown() {
		if (previousPortableDir == null)
			System.clearProperty("PORTABLE_EXECUTABLE_DIR");
		else
			System.setProperty("PORTABLE_EXECUTABLE_DIR", previousPortableDir);
	}

	@Test
	void thePageNamesTheBundleAndThePalettesByTheirHash() throws Exception {
		Path served = Files.createDirectories(installation.resolve("tools/rb-webcomponents"));
		Files.writeString(served.resolve("rb-webcomponents.umd.js"), "the bundle of this installation");
		Files.writeString(served.resolve("themes.css"), "the palettes of this installation");

		String page = open();

		Matcher script = SCRIPT.matcher(page);
		Matcher themes = THEMES.matcher(page);
		assertTrue(script.find(), "the bundle's address carries its hash:\n" + page);
		assertTrue(themes.find(), "the palettes' address carries their hash:\n" + page);
		assertTrue(!script.group(1).equals(themes.group(1)), "each file is named by its own hash");
		assertTrue(page.contains("<link rel=\"icon\" type=\"image/x-icon\" href=\"/rb-webcomponents/favicon.ico\">"),
				"the icon keeps its plain address");
	}

	@Test
	void withoutTheFilesThePageStillLoadsThePlainAddresses() throws Exception {
		String page = open();

		assertTrue(page.contains("<script src=\"/rb-webcomponents/rb-webcomponents.umd.js\"></script>"), page);
		assertTrue(page.contains("<link rel=\"stylesheet\" href=\"/rb-webcomponents/themes.css\">"), page);
	}

	private String open() {
		ResponseEntity<String> page = controller.viewDashboard(REPORT, null, mock(HttpServletRequest.class)).block();
		assertEquals(200, page.getStatusCode().value());
		return page.getBody();
	}

	private void set(String field, Object value) throws Exception {
		Field f = DashboardController.class.getDeclaredField(field);
		f.setAccessible(true);
		f.set(controller, value);
	}
}
