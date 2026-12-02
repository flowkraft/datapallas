package com.sourcekraft.documentburster.common.db;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

import com.sourcekraft.documentburster.common.settings.model.DocumentBursterConnectionDatabaseSettings;
import com.sourcekraft.documentburster.common.settings.model.ServerDatabaseSettings;

/** The DataZeus datasets as virtual connections (DatazeusDatasets): which codes, which files, what connection. No database opened. */
class DatazeusDatasetsTest {

	@Test
	void theTwoCodesAreKnownWhateverTheirCaseOrSpaces() {
		assertTrue(DatazeusDatasets.isDatazeusCode("rbt-datazeus-northwind-tiny-duckdb"));
		assertTrue(DatazeusDatasets.isDatazeusCode(" RBT-DataZeus-Northwind-Co-Small-DuckDB "));
		assertFalse(DatazeusDatasets.isDatazeusCode("rbt-sample-northwind-duckdb-4f2"));
		assertFalse(DatazeusDatasets.isDatazeusCode("db-northwind"));
		assertFalse(DatazeusDatasets.isDatazeusCode(null));
		assertNull(DatazeusDatasets.settingsOf("db-northwind"));
	}

	@Test
	void eachCodeIsItsFileInDbDatazeus() {
		assertEquals("db/datazeus/datasets/northwind/northwind.duckdb", DatazeusDatasets.fileOf(DatazeusDatasets.NORTHWIND_TINY));
		assertEquals("db/datazeus/datasets/northwind-co/northwind_co.duckdb",
				DatazeusDatasets.fileOf(DatazeusDatasets.NORTHWIND_CO_SMALL));
	}

	@Test
	void theConnectionIsDuckDbOnTheFileInTheInstallation() {
		DocumentBursterConnectionDatabaseSettings s = DatazeusDatasets.settingsOf(DatazeusDatasets.NORTHWIND_CO_SMALL);
		ServerDatabaseSettings server = s.connection.databaseserver;
		assertEquals(DatazeusDatasets.NORTHWIND_CO_SMALL, s.connection.code);
		assertEquals("DataZeus Northwind Co, Small (10,000 orders)", s.connection.name);
		assertEquals("duckdb", server.type);
		assertEquals("org.duckdb.DuckDBDriver", server.driver);
		assertTrue(new java.io.File(server.database).isAbsolute(), server.database);
		assertTrue(server.database.replace('\\', '/').endsWith("/db/datazeus/datasets/northwind-co/northwind_co.duckdb"), server.database);
		assertEquals("jdbc:duckdb:" + server.database, server.url);
	}

	/** Only Northwind Co needs its schema set; Tiny's tables are in DuckDB's main (DatazeusDatasetsPlainTableNamesTest opens one). */
	@Test
	void onlyNorthwindCoGetsASearchPath() {
		assertEquals("SET search_path = 'northwind_co_s'", DatazeusDatasets.sessionSqlOf(DatazeusDatasets.NORTHWIND_CO_SMALL));
		assertEquals("SET search_path = 'northwind_co_s'", DatazeusDatasets.sessionSqlOf(" RBT-DataZeus-Northwind-Co-Small-DuckDB "));
		assertNull(DatazeusDatasets.sessionSqlOf(DatazeusDatasets.NORTHWIND_TINY));
		assertNull(DatazeusDatasets.sessionSqlOf("db-northwind"));
		assertNull(DatazeusDatasets.sessionSqlOf(null));
	}
}
