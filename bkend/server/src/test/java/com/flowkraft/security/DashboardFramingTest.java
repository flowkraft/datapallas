package com.flowkraft.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

/**
 * The one page that may be framed, and every other one that may not.
 *
 * <p>No Spring context: the writer is a plain object over a request and a response, so the test is
 * the writer itself on mock requests, which is also what makes it fast enough to run on every
 * build. That the chain really installs it is the start-up check of the quality gate.
 */
class DashboardFramingTest {

	private final DashboardFraming framing = new DashboardFraming();

	private MockHttpServletResponse headersFor(String path) {
		MockHttpServletRequest request = new MockHttpServletRequest("GET", path);
		MockHttpServletResponse response = new MockHttpServletResponse();
		framing.writeHeaders(request, response);
		return response;
	}

	@Test
	@DisplayName("The Cube Stories page names the origins that may frame it, and sends no X-Frame-Options")
	void cubeStoriesIsFramable() {

		MockHttpServletResponse response = headersFor("/dashboard/g-cube-stories");

		assertEquals("frame-ancestors 'self' https://datapallas.com https://www.datapallas.com "
						+ "https://dp-www-dev.bkstg.flowkraft.com",
				response.getHeader("Content-Security-Policy"));
		// The negative half: X-Frame-Options has no origin list, so if it were sent at all the site
		// could not frame the page, whatever the policy above says.
		assertNull(response.getHeader("X-Frame-Options"));
	}

	@Test
	@DisplayName("The Dashboard Demos page names the same origins, and sends no X-Frame-Options")
	void dashboardDemosIsFramable() {

		MockHttpServletResponse response = headersFor("/dashboard/g-dashboard-demos");

		assertEquals("frame-ancestors 'self' https://datapallas.com https://www.datapallas.com "
						+ "https://dp-www-dev.bkstg.flowkraft.com",
				response.getHeader("Content-Security-Policy"));
		assertNull(response.getHeader("X-Frame-Options"));
	}

	@Test
	@DisplayName("The Country Sales page names the same origins, and sends no X-Frame-Options")
	void countrySalesIsFramable() {

		MockHttpServletResponse response = headersFor("/dashboard/g-cube-country-sales");

		assertEquals("frame-ancestors 'self' https://datapallas.com https://www.datapallas.com "
				+ "https://dp-www-dev.bkstg.flowkraft.com", response.getHeader("Content-Security-Policy"));
		assertNull(response.getHeader("X-Frame-Options"));
	}

	@Test
	@DisplayName("The two dashboards of the Gallery that the documentation builds name the same origins")
	void theTwoOfTheDocumentationAreFramable() {

		for (String id : new String[] { "g-dd-sales-overview", "g-dd-web-funnel" }) {
			MockHttpServletResponse response = headersFor("/dashboard/" + id);
			assertEquals(DashboardFraming.FRAME_ANCESTORS, response.getHeader("Content-Security-Policy"), id);
			assertNull(response.getHeader("X-Frame-Options"), id);
		}
	}

	@Test
	@DisplayName("Any other dashboard of the Gallery is not itself framable")
	void aGalleryDashboardIsDenied() {

		// The Gallery page is the only door to it: one of the dashboards it shows, and a page whose id
		// merely starts with the Gallery's, are two other pages.
		assertEquals("DENY", headersFor("/dashboard/g-dd-executive-overview").getHeader("X-Frame-Options"));
		assertNull(headersFor("/dashboard/g-dd-executive-overview").getHeader("Content-Security-Policy"));
		assertEquals("DENY", headersFor("/dashboard/g-dashboard-demos-copy").getHeader("X-Frame-Options"));
		assertNull(headersFor("/dashboard/g-dashboard-demos-copy").getHeader("Content-Security-Policy"));
	}

	@Test
	@DisplayName("A trailing slash is the same page")
	void trailingSlashIsTheSamePage() {

		MockHttpServletResponse response = headersFor("/dashboard/g-cube-stories/");

		assertEquals(DashboardFraming.FRAME_ANCESTORS, response.getHeader("Content-Security-Policy"));
		assertNull(response.getHeader("X-Frame-Options"));
	}

	@Test
	@DisplayName("Another dashboard is refused a frame")
	void anotherDashboardIsDenied() {

		MockHttpServletResponse response = headersFor("/dashboard/g-pivottable");

		assertEquals("DENY", response.getHeader("X-Frame-Options"));
		assertNull(response.getHeader("Content-Security-Policy"));
	}

	@Test
	@DisplayName("An API answer is refused a frame")
	void apiIsDenied() {

		MockHttpServletResponse response = headersFor("/api/reports/x/data");

		assertEquals("DENY", response.getHeader("X-Frame-Options"));
		assertNull(response.getHeader("Content-Security-Policy"));
	}

	@Test
	@DisplayName("A path that only starts like the page is refused a frame")
	void alikePathIsDenied() {

		// The match is on the whole path: a report whose id begins with the page's name, and a
		// dashboard whose id merely starts with it, are two other pages.
		assertEquals("DENY", headersFor("/dashboard/g-cube-stories-copy").getHeader("X-Frame-Options"));
		assertEquals("DENY", headersFor("/api/reports/g-cube-stories/data").getHeader("X-Frame-Options"));
		assertNull(headersFor("/dashboard/g-cube-stories-copy").getHeader("Content-Security-Policy"));
	}

	@Test
	@DisplayName("The page is the page wherever the application is deployed")
	void contextPathIsTakenOff() {

		MockHttpServletRequest request = new MockHttpServletRequest("GET", "/datapallas/dashboard/g-cube-stories");
		request.setContextPath("/datapallas");
		MockHttpServletResponse response = new MockHttpServletResponse();
		framing.writeHeaders(request, response);

		assertEquals(DashboardFraming.FRAME_ANCESTORS, response.getHeader("Content-Security-Policy"));
		assertNull(response.getHeader("X-Frame-Options"));
	}
}
