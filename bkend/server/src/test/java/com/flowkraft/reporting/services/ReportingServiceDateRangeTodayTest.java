package com.flowkraft.reporting.services;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.time.LocalDate;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;

import com.flowkraft.cubes.CubeDataToday;
import com.sourcekraft.documentburster.common.reportparameters.ReportParameter;

/**
 * A date range's presets count from the data's today (#16): the configuration hands that day to the
 * filter bar when, and only when, a parameter is drawn as a range.
 */
class ReportingServiceDateRangeTodayTest {

	private final AtomicInteger reads = new AtomicInteger();

	private ReportingService serviceWithToday(LocalDate day, boolean markerTable) {
		ReportingService service = new ReportingService();
		service.useDataToday(new CubeDataToday() {
			@Override
			public LocalDate ofDashboards(String connectionId) {
				reads.incrementAndGet();
				if (!markerTable)
					throw new IllegalArgumentException("no demo marker table on " + connectionId);
				return day;
			}
		});
		return service;
	}

	private static ReportParameter date(String id, String control) {
		ReportParameter p = new ReportParameter();
		p.id = id;
		p.type = "date";
		p.control = control;
		return p;
	}

	@Test
	void aRangeIsHandedTheDataToday() {
		List<ReportParameter> params = List.of(date("dateFrom", "dateRange"), date("dateTo", null));
		assertEquals("2026-09-30",
				serviceWithToday(LocalDate.of(2026, 9, 30), true).dataTodayForRanges(params, "any-connection"));
	}

	@Test
	void onlyTheWordDateRangeIsARange() {
		// given other spellings of a range control
		List<ReportParameter> params = List.of(date("dateFrom", "daterange"), date("dateTo", "date-range"));
		// when the data's today is asked for, then nothing is read: one word per control
		assertNull(serviceWithToday(LocalDate.of(2026, 9, 30), true).dataTodayForRanges(params, "any-connection"));
		assertEquals(0, reads.get());
	}

	@Test
	void noRangeReadsNothing() {
		List<ReportParameter> params = List.of(date("dateFrom", "date"), date("dateTo", null));
		assertNull(serviceWithToday(LocalDate.of(2026, 9, 30), true).dataTodayForRanges(params, "any-connection"));
		assertEquals(0, reads.get(), "the data's today is read only when a range asks for it");
	}

	@Test
	void aConnectionWithoutADayLeavesTheBrowsersDate() {
		List<ReportParameter> params = List.of(date("dateFrom", "dateRange"));
		assertNull(serviceWithToday(null, false).dataTodayForRanges(params, "a-customer-connection"));
	}
}
