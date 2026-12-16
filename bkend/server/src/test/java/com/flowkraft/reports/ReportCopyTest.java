package com.flowkraft.reports;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Make a Copy: a new report that is a full copy of a report or a sample, whatever kind it is. Each test lays out
 * one kind of source the way the installation has it, copies it and reads the copy back: what was copied where,
 * what was renamed, and that the source did not change.
 *
 * Plain file logic: no Spring context, no database.
 */
public class ReportCopyTest {

	@TempDir
	Path home;

	private Path write(String path, String content) throws Exception {
		Path file = home.resolve(path);
		Files.createDirectories(file.getParent());
		Files.writeString(file, content);
		return file;
	}

	private String read(String path) throws Exception {
		return Files.readString(home.resolve(path));
	}

	private List<String> filesUnder(String folder) throws Exception {
		try (Stream<Path> files = Files.walk(home.resolve(folder))) {
			return files.filter(Files::isRegularFile).map(file -> home.resolve(folder).relativize(file).toString())
					.sorted().collect(Collectors.toList());
		}
	}

	private static String reporting(String documentPath, String outputType, String scriptName) {
		return "<documentburster><report><datasource><type>ds.scriptfile</type><scriptoptions><scriptname>"
				+ scriptName + "</scriptname></scriptoptions></datasource><template><outputtype>" + outputType
				+ "</outputtype><documentpath>" + documentPath + "</documentpath></template></report></documentburster>";
	}

	@Test
	void aSplittingSampleWithOnlyItsSettingsIsCopiedWhole() throws Exception {
		write("config/samples/split-only/settings.xml", "<documentburster><settings><template>Bursting</template></settings></documentburster>");
		write("config/samples/split-only/keep.txt", "");

		ReportCopy.copy(home, home.resolve("config/samples/split-only"), "my-payslips");

		assertThat(filesUnder("config/reports/my-payslips")).containsExactly("keep.txt", "settings.xml");
		assertThat(read("config/reports/my-payslips/settings.xml")).contains("<template>Bursting</template>");
		assertThat(home.resolve("templates/reports/my-payslips")).doesNotExist();
		// the folder was built aside and moved: nothing is left beside config/reports
		try (Stream<Path> config = Files.list(home.resolve("config"))) {
			assertThat(config.map(path -> path.getFileName().toString())).containsExactlyInAnyOrder("reports", "samples");
		}
	}

	@Test
	void aScriptSampleGetsItsFilesRenamedAndItsTemplateWhereTheEditorKeepsIt() throws Exception {
		String sample = "config/samples/g-scr2pdf-many-invo/";
		write(sample + "settings.xml", "<documentburster><settings><template>Ad-hoc Multiple Invoices</template></settings></documentburster>");
		write(sample + "reporting.xml", reporting("config/samples/g-scr2pdf-many-invo/g-scr2pdf-many-invo-template.xsl",
				"output.fop2pdf", "g-scr2pdf-many-invo-script.groovy"));
		write(sample + "g-scr2pdf-many-invo-script.groovy", "ctx.reportData = paramRows.collect { it }");
		write(sample + "g-scr2pdf-many-invo-report-parameters-spec.groovy", "reportParameters { type 'loop-multiple-rows' }");
		write(sample + "g-scr2pdf-many-invo-tabulator-config.groovy", "tabulator { }");
		write(sample + "g-scr2pdf-many-invo-template.xsl", "<xsl:stylesheet/>");

		ReportCopy.copy(home, home.resolve(sample), "my-invoices");

		assertThat(filesUnder("config/reports/my-invoices")).containsExactly("my-invoices-report-parameters-spec.groovy",
				"my-invoices-script.groovy", "my-invoices-tabulator-config.groovy", "reporting.xml", "settings.xml");
		assertThat(read("templates/reports/my-invoices/my-invoices-fop2pdf.xsl")).isEqualTo("<xsl:stylesheet/>");
		assertThat(read("config/reports/my-invoices/reporting.xml"))
				.contains("<scriptname>my-invoices-script.groovy</scriptname>")
				.contains("<documentpath>templates/reports/my-invoices/my-invoices-fop2pdf.xsl</documentpath>")
				.contains("<outputtype>output.fop2pdf</outputtype>");
		assertThat(read("config/reports/my-invoices/my-invoices-report-parameters-spec.groovy"))
				.isEqualTo("reportParameters { type 'loop-multiple-rows' }");
		// the sample is as it was
		assertThat(filesUnder(sample)).hasSize(6);
		assertThat(read(sample + "reporting.xml")).contains("<scriptname>g-scr2pdf-many-invo-script.groovy</scriptname>");
	}

	@Test
	void aDashboardSampleShowsItsOwnDataNotTheSamples() throws Exception {
		String sample = "config/samples/g-dd-customer-360/";
		write(sample + "settings.xml", "<documentburster><settings><template>Customer 360</template></settings></documentburster>");
		write(sample + "reporting.xml", reporting("samples/reports/dashboard-demos/g-dd-customer-360-template.html",
				"output.dashboard", "g-dd-customer-360-script.groovy"));
		write(sample + "g-dd-customer-360-script.groovy",
				"log.info(\"Starting g-dd-customer-360 data\")\nsql.rows('SELECT * FROM customers')");
		write(sample + "g-dd-customer-360.canvas.json", "{\n  \"id\": \"g-dd-customer-360\",\n"
				+ "  \"exported_report_code\": \"g-dd-customer-360\",\n  \"see_also\": \"g-dd-customer-360-low-code\"\n}");
		String shared = "samples/reports/dashboard-demos/";
		String template = "<rb-chart report-id=\"g-dd-customer-360\"></rb-chart>\n"
				+ "<a href=\"/dashboard/g-dd-customer-360-low-code\">low code</a>\n<img src=\"logo.png\">";
		write(shared + "g-dd-customer-360-template.html", template);
		write(shared + "g-dd-customer-360-low-code-template.html", "<rb-chart report-id=\"g-dd-customer-360-low-code\">");
		Files.write(home.resolve(shared + "logo.png"), new byte[] { (byte) 0x89, 'P', 'N', 'G', 0, (byte) 0xff });

		ReportCopy.copy(home, home.resolve(sample), "my-customers");

		assertThat(filesUnder("config/reports/my-customers")).containsExactly("my-customers-script.groovy",
				"my-customers.canvas.json", "reporting.xml", "settings.xml");
		assertThat(read("config/reports/my-customers/my-customers.canvas.json"))
				.contains("\"id\": \"my-customers\"").contains("\"exported_report_code\": \"my-customers\"")
				.contains("\"see_also\": \"g-dd-customer-360-low-code\"");
		// the widgets ask the copy for their data; the link to another dashboard still goes there
		assertThat(read("templates/reports/my-customers/my-customers-dashboard.html"))
				.contains("<rb-chart report-id=\"my-customers\">")
				.contains("href=\"/dashboard/g-dd-customer-360-low-code\"");
		assertThat(Files.readAllBytes(home.resolve("templates/reports/my-customers/logo.png")))
				.isEqualTo(Files.readAllBytes(home.resolve(shared + "logo.png")));
		assertThat(filesUnder("templates/reports/my-customers")).containsExactly("logo.png", "my-customers-dashboard.html");
		assertThat(read("config/reports/my-customers/reporting.xml"))
				.contains("<documentpath>templates/reports/my-customers/my-customers-dashboard.html</documentpath>");
		// only names of the source change, not words that merely contain it
		assertThat(read("config/reports/my-customers/my-customers-script.groovy"))
				.isEqualTo("log.info(\"Starting g-dd-customer-360 data\")\nsql.rows('SELECT * FROM customers')");
		// the shared template, which other samples use, is as it was
		assertThat(read(shared + "g-dd-customer-360-template.html")).isEqualTo(template);
	}

	@Test
	void aReportWhoseIdIsAPlainWordKeepsTheWordWhereItIsNotItsName() throws Exception {
		String report = "config/reports/invoices/";
		write(report + "settings.xml", "<documentburster><settings><template>Invoices</template>"
				+ "<emailsettings><subject>Your invoices</subject></emailsettings></settings></documentburster>");
		write(report + "reporting.xml", reporting("templates/reports/invoices/invoices-html.html", "output.html",
				"invoices-script.groovy"));
		write(report + "invoices-script.groovy", "def rows = sql.rows(\"SELECT * FROM invoices\")");
		write("templates/reports/invoices/invoices-html.html", "<h1>Invoices</h1><img src=\"stamp.png\">");
		write("templates/reports/invoices/invoices-pdf.pdf", "<h1>Invoices as PDF</h1>");
		write("templates/reports/invoices/stamp.png", "png");

		ReportCopy.copy(home, home.resolve(report), "bills");

		assertThat(read("config/reports/bills/settings.xml")).contains("<subject>Your invoices</subject>");
		assertThat(read("config/reports/bills/bills-script.groovy")).isEqualTo("def rows = sql.rows(\"SELECT * FROM invoices\")");
		// the report's own template folder comes whole, every output type's template in it
		assertThat(filesUnder("templates/reports/bills")).containsExactly("bills-html.html", "bills-pdf.pdf", "stamp.png");
		assertThat(read("config/reports/bills/reporting.xml"))
				.contains("<documentpath>templates/reports/bills/bills-html.html</documentpath>")
				.contains("<scriptname>bills-script.groovy</scriptname>");
	}

	@Test
	void aFrontEndSampleWithItsTemplateBesideItAndADocxTemplateAreCopied() throws Exception {
		String frend = "config/samples/_frend/rep-employee-payslip/";
		write(frend + "settings.xml", "<documentburster><settings><template>Payslip</template></settings></documentburster>");
		write(frend + "reporting.xml", reporting("rep-employee-payslip-template.html", "output.html",
				"rep-employee-payslip-script.groovy"));
		write(frend + "rep-employee-payslip-script.groovy", "ctx.reportData = []");
		write(frend + "rep-employee-payslip-template.html", "<p>payslip</p>");

		ReportCopy.copy(home, home.resolve(frend), "my-payslip");

		assertThat(filesUnder("config/reports/my-payslip")).containsExactly("my-payslip-script.groovy", "reporting.xml",
				"settings.xml");
		assertThat(read("templates/reports/my-payslip/my-payslip-html.html")).isEqualTo("<p>payslip</p>");

		String docxSample = "config/samples/g-csv2docx/";
		write(docxSample + "settings.xml", "<documentburster/>");
		write(docxSample + "reporting.xml", reporting("samples/reports/payslips/payslips-template.docx", "output.docx", ""));
		byte[] docx = { 'P', 'K', 3, 4, 0, (byte) 0xc3, (byte) 0x28 };
		Files.createDirectories(home.resolve("samples/reports/payslips"));
		Files.write(home.resolve("samples/reports/payslips/payslips-template.docx"), docx);

		ReportCopy.copy(home, home.resolve(docxSample), "my-docx");

		assertThat(Files.readAllBytes(home.resolve("templates/reports/my-docx/my-docx-template.docx"))).isEqualTo(docx);
	}

	@Test
	void aCopyOverAnExistingReportIsRefusedAndWritesNothing() throws Exception {
		write("config/samples/g-csv2pdf/settings.xml", "<documentburster/>");
		write("config/samples/g-csv2pdf/reporting.xml", reporting("samples/reports/payslips/payslips-template.html",
				"output.pdf", ""));
		write("samples/reports/payslips/payslips-template.html", "<p/>");
		write("config/reports/payslips/settings.xml", "mine");

		assertThatThrownBy(() -> ReportCopy.copy(home, home.resolve("config/samples/g-csv2pdf"), "payslips"))
				.isInstanceOf(FileAlreadyExistsException.class);

		assertThat(filesUnder("config/reports/payslips")).containsExactly("settings.xml");
		assertThat(read("config/reports/payslips/settings.xml")).isEqualTo("mine");
		assertThat(home.resolve("templates/reports/payslips")).doesNotExist();
		assertThat(new String(Files.readAllBytes(home.resolve("samples/reports/payslips/payslips-template.html")),
				StandardCharsets.UTF_8)).isEqualTo("<p/>");
	}

	@Test
	void aDeletedCopyLeavesNoTemplateFolderBehindAndTouchesNothingElse() throws Exception {
		String sample = "config/samples/g-scr2pdf-many-invo/";
		write(sample + "settings.xml", "<documentburster/>");
		write(sample + "reporting.xml", reporting("config/samples/g-scr2pdf-many-invo/g-scr2pdf-many-invo-template.xsl",
				"output.fop2pdf", "g-scr2pdf-many-invo-script.groovy"));
		write(sample + "g-scr2pdf-many-invo-script.groovy", "ctx.reportData = []");
		write(sample + "g-scr2pdf-many-invo-template.xsl", "<xsl:stylesheet/>");
		write("config/reports/my-invoices-2/settings.xml", "another report");
		write("templates/reports/my-invoices-2/my-invoices-2-fop2pdf.xsl", "its template");
		ReportCopy.copy(home, home.resolve(sample), "my-invoices");
		assertThat(home.resolve("templates/reports/my-invoices/my-invoices-fop2pdf.xsl")).exists();

		ReportsService.deleteReportFolders(home, "my-invoices");

		assertThat(home.resolve("config/reports/my-invoices")).doesNotExist();
		assertThat(home.resolve("templates/reports/my-invoices")).doesNotExist();
		assertThat(filesUnder("config/samples/g-scr2pdf-many-invo")).containsExactly("g-scr2pdf-many-invo-script.groovy",
				"g-scr2pdf-many-invo-template.xsl", "reporting.xml", "settings.xml");
		assertThat(read("templates/reports/my-invoices-2/my-invoices-2-fop2pdf.xsl")).isEqualTo("its template");
		assertThat(read("config/reports/my-invoices-2/settings.xml")).isEqualTo("another report");

		// a report that never had a template folder is deleted all the same
		ReportsService.deleteReportFolders(home, "my-invoices-2");
		write("config/reports/no-template/settings.xml", "");
		ReportsService.deleteReportFolders(home, "no-template");
		assertThat(home.resolve("config/reports/no-template")).doesNotExist();

		// an id that reaches outside the two folders deletes nothing
		for (String id : new String[] { "..", "../samples", "", "." })
			assertThatThrownBy(() -> ReportsService.deleteReportFolders(home, id)).hasMessageContaining("Not a report id");
		assertThat(home.resolve("config/samples/g-scr2pdf-many-invo/settings.xml")).exists();
		assertThat(home.resolve("config/reports")).exists();
		assertThat(home.resolve("templates/reports")).exists();
	}
}
