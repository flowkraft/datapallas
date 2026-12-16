package com.sourcekraft.documentburster.scripting;

import static org.junit.Assert.assertEquals;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;

import com.sourcekraft.documentburster.context.BurstingContext;
import com.sourcekraft.documentburster.variables.Variables;

/**
 * A data script's {@code paramRows}: the rows it was given (a {@code loop-multiple-rows} report's CSV), or the one
 * row {@code params} when it was given none. Each script runs through the real {@link Scripting#executeDataScript}.
 */
public class DataScriptParamRowsTest {

	private static final String SCRIPT = "param-rows-script.groovy";

	/** One report row per row of values, as a loop-multiple-rows script writes it. */
	private static final String ONE_ROW_PER_VALUES_ROW = String.join("\n",
			"ctx.reportData = paramRows.collect { p -> [InvoiceNumber: p.InvoiceNumber, Total: p.Quantity * 2] }");

	private Path folder;

	@Before
	public void makeFolder() throws Exception {
		folder = Files.createTempDirectory("data-script-param-rows");
	}

	@After
	public void removeFolder() {
		File[] files = folder.toFile().listFiles();
		if (files != null)
			for (File file : files)
				file.delete();
		folder.toFile().delete();
	}

	@Test
	public void givenRows_whenTheScriptLoops_thenEachRowIsAReportRow() throws Exception {
		BurstingContext ctx = execute(ONE_ROW_PER_VALUES_ROW, row("INV-001", 1L), List.of(row("INV-001", 1L), row("INV-002", 3L)));

		assertEquals(List.of("INV-001", "INV-002"), column(ctx, "InvoiceNumber"));
		assertEquals(List.of(2L, 6L), column(ctx, "Total"));
	}

	@Test
	public void givenNoRows_whenTheScriptLoops_thenParamsIsTheOneRow() throws Exception {
		BurstingContext ctx = execute(ONE_ROW_PER_VALUES_ROW, row("INV-007", 5L), null);

		assertEquals(List.of("INV-007"), column(ctx, "InvoiceNumber"));
		assertEquals(List.of(10L), column(ctx, "Total"));
	}

	private BurstingContext execute(String script, Map<String, Object> params, List<Map<String, Object>> rows)
			throws Exception {
		Files.writeString(folder.resolve(SCRIPT), script, StandardCharsets.UTF_8);
		Scripting scripting = new Scripting();
		scripting.setRoots(new String[] { folder.toString() });

		BurstingContext ctx = new BurstingContext();
		ctx.variables = new Variables("param-rows", "en", "US", 0);
		ctx.reportData = new ArrayList<>();
		ctx.reportColumnNames = new ArrayList<>();

		if (rows == null)
			scripting.executeDataScript(SCRIPT, ctx, params);
		else
			scripting.executeDataScript(SCRIPT, ctx, params, rows);
		return ctx;
	}

	private static Map<String, Object> row(String invoiceNumber, long quantity) {
		Map<String, Object> row = new LinkedHashMap<>();
		row.put("InvoiceNumber", invoiceNumber);
		row.put("Quantity", quantity);
		return row;
	}

	@SuppressWarnings("unchecked")
	private static List<Object> column(BurstingContext ctx, String name) {
		List<Object> values = new ArrayList<>();
		for (Object row : ctx.reportData)
			values.add(((Map<String, Object>) row).get(name));
		return values;
	}
}
