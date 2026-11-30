package com.flowkraft.connections;

import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import com.flowkraft.iam.limits.LimitsService;
import com.flowkraft.reports.ReportsService;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterConnectionDatabaseSettings;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterConnectionEmailSettings;

/**
 * GET /api/connections/{id}: which kind of connection an id is read as. The Agora's Chat2DB asks it before it
 * connects, and anything but a 200 there reads as "You are not allowed to use the connection".
 */
class ConnectionsControllerLoadConnectionTest {

	private static final String SAMPLE = "rbt-sample-northwind-sqlite-4f2";

	@Test
	void aNorthwindSampleIsReadAsADatabaseConnection() throws Exception {
		ConnectionsService connections = mock(ConnectionsService.class);
		ReportsService reports = mock(ReportsService.class);
		DocumentBursterConnectionDatabaseSettings sample = new DocumentBursterConnectionDatabaseSettings();
		when(connections.prepareConnectionFilePath(SAMPLE)).thenReturn("/connections/" + SAMPLE + "/" + SAMPLE + ".xml");
		when(reports.loadSettingsConnectionDatabase("/connections/" + SAMPLE + "/" + SAMPLE + ".xml")).thenReturn(sample);

		Object read = controller(connections, reports).loadConnection(SAMPLE).block();

		assertSame(sample, read);
		verify(reports, never()).loadSettingsConnectionEmail(anyString());
	}

	@Test
	void anEmailConnectionIsStillReadAsEmail() throws Exception {
		ConnectionsService connections = mock(ConnectionsService.class);
		ReportsService reports = mock(ReportsService.class);
		DocumentBursterConnectionEmailSettings email = new DocumentBursterConnectionEmailSettings();
		when(connections.resolveEmailConnectionPath("eml-contact")).thenReturn("/connections/eml-contact.xml");
		when(reports.loadSettingsConnectionEmail("/connections/eml-contact.xml")).thenReturn(email);

		Object read = controller(connections, reports).loadConnection("eml-contact").block();

		assertSame(email, read);
		verify(reports, never()).loadSettingsConnectionDatabase(anyString());
	}

	private static ConnectionsController controller(ConnectionsService connections, ReportsService reports) {
		ConnectionsController controller = new ConnectionsController(connections, reports);
		ReflectionTestUtils.setField(controller, "limitsService", mock(LimitsService.class));
		return controller;
	}
}
