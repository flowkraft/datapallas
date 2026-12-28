package com.sourcekraft.documentburster;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;

import org.apache.commons.io.FileUtils;
import org.apache.commons.io.FilenameUtils;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sourcekraft.documentburster.cli.JsonOutputMixin;
import com.sourcekraft.documentburster.cli.ServerCall;
import com.sourcekraft.documentburster.common.oauth.OAuthFlowHelper;
import com.sourcekraft.documentburster.common.oauth.OAuthFlowHelper.TokenResult;
import com.sourcekraft.documentburster.common.db.ReportDataResult;
import com.sourcekraft.documentburster.common.security.SecretsCipher;
import com.sourcekraft.documentburster.common.settings.License;
import com.sourcekraft.documentburster.common.settings.Settings;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterConnectionEmailSettings;
import com.sourcekraft.documentburster.common.ServicesManager;
import com.sourcekraft.documentburster.context.BurstingContext;
import com.sourcekraft.documentburster.job.CliJob;
import com.sourcekraft.documentburster.utils.ReportSettingsFiles;
import com.sourcekraft.documentburster.utils.Utils;

import jakarta.xml.bind.JAXBContext;
import jakarta.xml.bind.Marshaller;

import picocli.CommandLine;
import picocli.CommandLine.ArgGroup;
import picocli.CommandLine.Command;
import picocli.CommandLine.Mixin;
import picocli.CommandLine.Model.CommandSpec;
import picocli.CommandLine.Option;
import picocli.CommandLine.Parameters;
import picocli.CommandLine.ParentCommand;
import picocli.CommandLine.Spec;

@Command(name = "DataPallas", mixinStandardHelpOptions = true, versionProvider = MainProgram.VersionFromSettings.class, description = "Report bursting and report generation software", subcommands = {
		MainProgram.JobCommand.class,
		MainProgram.ConnectionCommand.class,
		MainProgram.SystemCommand.class })
public class MainProgram implements Callable<Integer> {

	private static Logger log = LoggerFactory.getLogger(MainProgram.class);

	// Job type constants for tagging
	public static final String JOB_TYPE_BURST = "burst";
	public static final String JOB_TYPE_GENERATE = "generate";
	public static final String JOB_TYPE_MERGE = "merge";

	private GlobalContext global = new GlobalContext();

	@Spec
	CommandSpec spec;

	public void setGlobal(GlobalContext global) {
		this.global = global;
	}

	public GlobalContext getGlobal() {
		return this.global;
	}

	@Override
	public Integer call() {
		// Show help when no command is specified
		spec.commandLine().usage(spec.commandLine().getOut());
		return 0;
	}

	/**
	 * Runs one command for a caller inside the app (the server). A command that fails throws, with the
	 * exception that ended it as the cause and its message in the text, so the caller's log says why
	 * and not only the exit code.
	 */
	public void execute(String[] args) throws Throwable {
		Exception[] failure = new Exception[1];
		CommandLine commandLine = new CommandLine(this);
		commandLine.setExecutionExceptionHandler((ex, cmd, parseResult) -> {
			failure[0] = ex;
			return cmd.getCommandSpec().exitCodeOnExecutionException();
		});
		commandLine.setParameterExceptionHandler((ex, badArgs) -> {
			failure[0] = ex;
			return ex.getCommandLine().getCommandSpec().exitCodeOnInvalidInput();
		});
		int exitCode = commandLine.execute(args);
		if (exitCode != 0) {
			String reason = failure[0] == null ? "" : ": " + failure[0];
			throw new RuntimeException("Command execution failed with exit code: " + exitCode + reason, failure[0]);
		}
	}

	static class VersionFromSettings implements CommandLine.IVersionProvider {
		@Override
		public String[] getVersion() {
			try {
				String settingsPath = System.getProperty("DOCUMENTBURSTER_HOME", ".");
				java.io.File settingsFile = new java.io.File(settingsPath, "config/burst/settings.xml");
				if (settingsFile.exists()) {
					String content = new String(java.nio.file.Files.readAllBytes(settingsFile.toPath()));
					java.util.regex.Matcher m = java.util.regex.Pattern.compile("<version>([^<]+)</version>").matcher(content);
					if (m.find()) {
						return new String[] { "DataPallas " + m.group(1) };
					}
				}
			} catch (Exception e) {
				// fall through
			}
			return new String[] { "DataPallas (version unknown)" };
		}
	}

	/** The report a command runs: its id, as the REST API and the screens name it. */
	public static class ReportOption {
		@Option(names = "--report-id", paramLabel = "<reportId>",
				description = "The report's id (its folder under config/reports or config/samples); burst is config/burst")
		String reportId;
	}

	public static class QaOptions {
		@ArgGroup(exclusive = true, multiplicity = "0..1")
		private TestOptions testOptions = new TestOptions();

		static class TestOptions {
			@Option(names = { "-ta", "--testall" }, description = "Test all entries")
			boolean testAll = false;

			@Option(names = { "-tl", "--testlist" }, description = "Comma separated list of entries to test")
			String testList;

			@Option(names = { "-tr",
					"--testrandom" }, description = "Number of randomly selected entries to test (must be positive)", paramLabel = "<count>")
			Integer randomTests;
		}

		// Accessor methods to maintain compatibility with existing code
		public boolean isTestAll() {
			return testOptions != null && testOptions.testAll;
		}

		public String getTestList() {
			return (testOptions == null || testOptions.testList == null) ? StringUtils.EMPTY : testOptions.testList;
		}

		public int getRandomTestsCount() {
			return (testOptions == null || testOptions.randomTests == null) ? -1 : testOptions.randomTests;
		}
	}

	/** What a job made: how many documents, what became of them and where they are. */
	static Map<String, Object> madeBy(BurstingContext job) {
		Map<String, Object> made = new LinkedHashMap<>();
		made.put("documents", job.numberOfExtractedFiles);
		made.put("messagesSent", job.numberOfMessagesSent);
		made.put("quarantined", job.numberOfQuarantinedFiles);
		if (job.outputFolder != null)
			made.put("outputFolder", job.outputFolder);
		return made;
	}

	/** {@link #madeBy} in words: "3 documents in output/Payslips.pdf/...". */
	static String saidOf(BurstingContext job) {
		return job.numberOfExtractedFiles + (job.numberOfExtractedFiles == 1 ? " document" : " documents")
				+ (job.outputFolder == null ? "" : " in " + job.outputFolder)
				+ (job.numberOfMessagesSent == 0 ? "" : ", messages sent: " + job.numberOfMessagesSent)
				+ (job.numberOfQuarantinedFiles == 0 ? "" : ", quarantined: " + job.numberOfQuarantinedFiles);
	}

	/** {@code details} with what the job made after them. */
	static Map<String, Object> with(BurstingContext job, Map<String, Object> details) {
		Map<String, Object> all = new LinkedHashMap<>(details);
		all.putAll(madeBy(job));
		return all;
	}

	// Base command with shared functionality
	abstract static class BaseCommand {
		/**
		 * The settings file of the report with this id, or null for none (the engine then reads
		 * config/burst/settings.xml).
		 */
		protected String settingsFileOf(String reportId) throws FileNotFoundException {
			if (reportId == null)
				return null;
			String settingsFile = ReportSettingsFiles.find(reportId);
			if (settingsFile == null)
				throw new FileNotFoundException("No report has the id " + reportId
						+ ": its settings.xml is under none of config/reports, config/samples or config/burst");
			return settingsFile;
		}

		protected CliJob getJob(String configFilePath) throws Exception {
			if (StringUtils.isNotEmpty(configFilePath)) {
				File file = new File(configFilePath);
				if (!file.exists()) {
					throw new FileNotFoundException("Configuration file does not exist: " + configFilePath);
				}
			}

			MainProgram parent = getMainProgram();
			CliJob job = new CliJob(configFilePath);
			job.setGlobal(parent.global);
			return job;
		}

		protected abstract MainProgram getMainProgram();
	}

	@Command(name = "job", description = "Job execution operations", subcommands = {
			MainProgram.BurstCommand.class,
			MainProgram.GenerateCommand.class,
			MainProgram.JobCommand.MergeCommand.class,
			MainProgram.JobCommand.StatusCommand.class,
			MainProgram.JobCommand.CancelCommand.class,
			MainProgram.JobCommand.ResumeCommand.class,
			MainProgram.JasperCommand.class })
	public static class JobCommand implements Callable<Integer> {
		@ParentCommand
		MainProgram parent;

		@Spec
		CommandSpec spec;

		@Override
		public Integer call() {
			spec.commandLine().usage(spec.commandLine().getOut());
			return 0;
		}

		@Command(name = "merge", description = "Merge multiple documents into one")
		public static class MergeCommand extends BaseCommand implements Callable<Integer> {
			@ParentCommand
			JobCommand jobCommand;

			@Parameters(index = "0", description = "File containing list of documents to merge", arity = "1")
			private File listFile;

			@Option(names = { "-o", "--output" }, description = "Output file name")
			private String outputFileName;

			@Option(names = { "-b", "--burst" }, description = "Burst the merged file")
			private boolean burst = false;

			@Mixin
			private ReportOption report;

			@Mixin
			JsonOutputMixin jsonOutput;

			@Override
			protected MainProgram getMainProgram() {
				return jobCommand.parent;
			}

			@Override
			public Integer call() throws Exception {
				if (!listFile.exists()) {
					throw new FileNotFoundException("List file does not exist: " + listFile.getAbsolutePath());
				}

				List<String> filePaths = Files.readAllLines(listFile.toPath(), StandardCharsets.UTF_8);

				for (String filePath : filePaths) {
					File file = new File(filePath);
					if (!file.exists()) {
						throw new FileNotFoundException("Input file does not exist: " + filePath);
					}
				}

				CliJob job = getJob(settingsFileOf(report.reportId));
				String outputMergedFilePath = job.doMerge(filePaths, outputFileName);
				String said = "Merged " + filePaths.size() + " files into " + outputMergedFilePath;
				Map<String, Object> details = Map.of("jobType", "merge", "outputFile", outputMergedFilePath);

				if (burst) {
					BurstingContext made = job.doBurst(outputMergedFilePath, false, StringUtils.EMPTY, -1);
					said += "\nBurst it: " + saidOf(made);
					details = with(made, details);
				}

				FileUtils.deleteQuietly(listFile);
				jsonOutput.answer(said, details);
				return 0;
			}
		}

		@Command(name = "status", description = "The status of a job the server runs, asked of the server this installation names")
		public static class StatusCommand extends BaseCommand implements Callable<Integer> {
			@ParentCommand
			JobCommand jobCommand;

			@Option(names = { "--job-id" }, required = true, description = "Job ID (UUID from POST /api/jobs response)")
			private String jobId;

			@Mixin
			JsonOutputMixin jsonOutput;

			@Override
			protected MainProgram getMainProgram() { return jobCommand.parent; }

			@Override
			public Integer call() throws Exception {
				java.net.http.HttpResponse<String> resp = ServerCall.of(Settings.PORTABLE_EXECUTABLE_DIR_PATH)
						.send("GET", "/jobs/" + jobId);
				if (resp.statusCode() == 404)
					throw new IllegalArgumentException("Job not found: " + jobId);
				JsonNode job = ServerCall.read(resp);
				jsonOutput.answer("Job " + jobId + "\n  status: " + job.path("status").asText("unknown") + "   started: "
						+ job.path("startedAt").asText(""), job);
				return 0;
			}
		}

		/**
		 * In-process resume of a previously paused burst job. Mirrors main's
		 * top-level "resume" command (was moved under "job" with the rest of
		 * the job lifecycle operations during the V2-V6 vocabulary refactor).
		 *
		 * Reads the .progress XML written by AbstractBurster._updateJobProgressAndSaveToFile,
		 * picks up at the next token after lasttokenprocessed, and writes the
		 * progress file as it goes — same mechanism as initial burst.
		 */
		@Command(name = "resume", description = "Resume a previously paused job from its .progress file")
		public static class ResumeCommand extends BaseCommand implements Callable<Integer> {
			@ParentCommand
			JobCommand jobCommand;

			@Spec
			CommandSpec spec;

			@Parameters(index = "0", description = "Job progress file to resume", arity = "1")
			private File jobProgressFile;

			@Override
			protected MainProgram getMainProgram() { return jobCommand.parent; }

			@Override
			public Integer call() throws Exception {
				if (!jobProgressFile.exists()) {
					throw new FileNotFoundException(
							"Job progress file does not exist: " + jobProgressFile.getAbsolutePath());
				}
				CliJob job = getJob(null);
				spec.commandLine().getOut().println(saidOf(job.doResume(jobProgressFile.getAbsolutePath())));
				return 0;
			}
		}

		@Command(name = "cancel", description = "Cancel a job the server runs, through the server this installation names")
		public static class CancelCommand extends BaseCommand implements Callable<Integer> {
			@ParentCommand
			JobCommand jobCommand;

			@Option(names = { "--job-id" }, required = true, description = "Job ID (UUID from POST /api/jobs response)")
			private String jobId;

			@Mixin
			JsonOutputMixin jsonOutput;

			@Override
			protected MainProgram getMainProgram() { return jobCommand.parent; }

			@Override
			public Integer call() throws Exception {
				java.net.http.HttpResponse<String> resp = ServerCall.of(Settings.PORTABLE_EXECUTABLE_DIR_PATH)
						.send("DELETE", "/jobs/" + jobId);
				if (resp.statusCode() == 404)
					throw new IllegalArgumentException("Job not found: " + jobId);
				ServerCall.read(resp);
				jsonOutput.answer("Job " + jobId + " cancelled.", Map.of("jobId", jobId, "cancelled", true));
				return 0;
			}
		}

	}

	@Command(name = "connection", description = "Connection management operations", subcommands = {
			MainProgram.ConnectionCommand.ListCommand.class,
			MainProgram.ConnectionCommand.TestEmailCommand.class,
			MainProgram.ConnectionCommand.TestSmsCommand.class,
			MainProgram.ConnectionCommand.TestDatabaseCommand.class,
			MainProgram.ConnectionCommand.FetchSchemaCommand.class,
			MainProgram.ConnectionCommand.TestQueryCommand.class,
			MainProgram.ConnectionCommand.RunSeedCommand.class,
			MainProgram.ConnectionCommand.RunSqlCommand.class,
			MainProgram.ConnectionCommand.OAuthSignInCommand.class })
	public static class ConnectionCommand implements Callable<Integer> {
		@ParentCommand
		MainProgram parent;

		@Spec
		CommandSpec spec;

		@Override
		public Integer call() {
			spec.commandLine().usage(spec.commandLine().getOut());
			return 0;
		}

		/** Rows for a person or a file: a table, csv or json, without the last line's end. */
		private static String formatRows(List<Map<String, Object>> rows, String fmt) throws Exception {
			if ("json".equals(fmt))
				return JsonOutputMixin.MAPPER.writerWithDefaultPrettyPrinter().writeValueAsString(rows);
			if (rows.isEmpty()) return "(no rows)";
			List<String> cols = new java.util.ArrayList<>(rows.get(0).keySet());
			if ("csv".equals(fmt)) {
				StringBuilder sb = new StringBuilder();
				sb.append(String.join(",", cols)).append("\n");
				for (Map<String, Object> row : rows) {
					List<String> vals = new java.util.ArrayList<>();
					for (String c : cols) {
						Object v = row.get(c);
						String s = v == null ? "" : v.toString();
						vals.add(StringUtils.containsAny(s, ',', '"', '\n') ? "\"" + s.replace("\"", "\"\"") + "\"" : s);
					}
					sb.append(String.join(",", vals)).append("\n");
				}
				return StringUtils.chomp(sb.toString());
			}
			// table format
			int[] widths = new int[cols.size()];
			for (int i = 0; i < cols.size(); i++) widths[i] = cols.get(i).length();
			for (Map<String, Object> row : rows) {
				for (int i = 0; i < cols.size(); i++) {
					Object v = row.get(cols.get(i));
					int len = v == null ? 4 : v.toString().length();
					if (len > widths[i]) widths[i] = len;
				}
			}
			StringBuilder sb = new StringBuilder();
			for (int i = 0; i < cols.size(); i++) sb.append(String.format("%-" + widths[i] + "s  ", cols.get(i)));
			sb.append("\n");
			for (int i = 0; i < cols.size(); i++) sb.append("-".repeat(widths[i])).append("  ");
			sb.append("\n");
			for (Map<String, Object> row : rows) {
				for (int i = 0; i < cols.size(); i++) {
					Object v = row.get(cols.get(i));
					sb.append(String.format("%-" + widths[i] + "s  ", v == null ? "NULL" : v.toString()));
				}
				sb.append("\n");
			}
			return StringUtils.chomp(sb.toString());
		}

		@Command(name = "list", description = "List configured connections")
		static class ListCommand extends BaseCommand implements Callable<Integer> {
			@ParentCommand
			ConnectionCommand connectionCommand;

			@Option(names = { "--type" }, description = "Filter by type: email or database (default: all)")
			private String type;

			@Option(names = { "--format" }, description = "Output format: table or json (default: table)")
			private String format = "table";

			@Mixin
			JsonOutputMixin jsonOutput;

			@Override
			protected MainProgram getMainProgram() { return connectionCommand.parent; }

			@Override
			public Integer call() throws Exception {
				File connectionsDir = new File(Utils.resolvePathAgainstPortableDir("config/connections"));
				// Database connections are folders (config/connections/{id}/{id}.xml),
				// email connections are single files (config/connections/{id}.xml) —
				// same layout ConnectionsService resolves against.
				File[] entries = connectionsDir.listFiles();
				List<String> ids = new java.util.ArrayList<>();
				if (entries != null) for (File entry : entries) {
					String id;
					if (entry.isDirectory())
						id = entry.getName();
					else if (entry.getName().toLowerCase().endsWith(".xml"))
						id = FilenameUtils.getBaseName(entry.getName());
					else
						continue;
					if ("email".equals(type) && !id.startsWith("eml-")) continue;
					if ("database".equals(type) && !id.startsWith("db-")) continue;
					ids.add(id);
				}
				java.util.Collections.sort(ids);
				List<Map<String, Object>> connections = new ArrayList<>();
				for (String id : ids) {
					Map<String, Object> connection = new LinkedHashMap<>();
					connection.put("id", id);
					connection.put("type", typeOf(id));
					connections.add(connection);
				}
				jsonOutput.answer("json".equals(format) || !ids.isEmpty() ? formatRows(connections, format)
						: "No connections configured.", connections);
				return 0;
			}

			private static String typeOf(String id) {
				return id.startsWith("eml-") ? "email" : id.startsWith("db-") ? "database" : "other";
			}
		}

		@Command(name = "run-sql", description = "Execute a SQL query against a database connection")
		static class RunSqlCommand extends BaseCommand implements Callable<Integer> {
			@ParentCommand
			ConnectionCommand connectionCommand;

			@Option(names = "--connection-id", required = true, description = "Database connection ID (e.g. db-northwind)")
			private String connectionId;

			@Option(names = { "-q", "--query" }, required = true, description = "SQL query to execute")
			private String sql;

			@Option(names = { "--out" }, description = "Output file (default: stdout)")
			private File outFile;

			@Option(names = { "--format" }, description = "Output format: table, csv, or json (default: table)")
			private String format = "table";

			@Mixin
			JsonOutputMixin jsonOutput;

			@Override
			protected MainProgram getMainProgram() { return connectionCommand.parent; }

			@Override
			public Integer call() throws Exception {
				String filePath = Utils.resolvePathAgainstPortableDir(
						"config/connections/" + connectionId + "/" + connectionId + ".xml");
				CliJob job = getJob(filePath);
				List<Map<String, Object>> rows = job.doRunSql(filePath, sql);
				if (outFile != null) {
					Files.writeString(outFile.toPath(), formatRows(rows, format) + "\n");
					jsonOutput.answer("Written " + rows.size() + " rows to " + outFile.getAbsolutePath(),
							Map.of("rows", rows.size(), "file", outFile.getAbsolutePath()));
				} else {
					jsonOutput.answer(formatRows(rows, format), rows);
				}
				return 0;
			}
		}

		@Command(name = "test-email", description = "Test an email connection")
		static class TestEmailCommand extends BaseCommand implements Callable<Integer> {
			@ParentCommand
			ConnectionCommand connectionCommand;

			@Option(names = "--connection-id", required = true, description = "Email connection ID (e.g. eml-my-email)")
			private String connectionId;

			@Mixin
			JsonOutputMixin jsonOutput;

			@Override
			protected MainProgram getMainProgram() { return connectionCommand.parent; }

			@Override
			public Integer call() throws Exception {
				String filePath = Utils.resolvePathAgainstPortableDir(
						"config/connections/" + connectionId + ".xml");
				CliJob job = getJob(filePath);
				job.doCheckEmail();
				jsonOutput.answer("Sent a test email through " + connectionId, Map.of("connectionId", connectionId));
				return 0;
			}
		}

		@Command(name = "test-sms", description = "Send a test SMS through Twilio, with the SMS settings of a report (default: burst)")
		static class TestSmsCommand extends BaseCommand implements Callable<Integer> {
			@ParentCommand
			ConnectionCommand connectionCommand;

			@Option(names = "--from", required = true, description = "From phone number")
			private String fromNumber;

			@Option(names = "--to", required = true, description = "To phone number")
			private String toNumber;

			@Mixin
			private ReportOption report;

			@Mixin
			JsonOutputMixin jsonOutput;

			@Override
			protected MainProgram getMainProgram() { return connectionCommand.parent; }

			@Override
			public Integer call() throws Exception {
				CliJob job = getJob(settingsFileOf(report.reportId));
				job.doCheckTwilio(fromNumber, toNumber);
				jsonOutput.answer("Sent a test SMS from " + fromNumber + " to " + toNumber,
						Map.of("from", fromNumber, "to", toNumber));
				return 0;
			}
		}

		@Command(name = "test-database", description = "Open a database connection, to test it")
		static class TestDatabaseCommand extends BaseCommand implements Callable<Integer> {
			@ParentCommand
			ConnectionCommand connectionCommand;

			@Option(names = "--connection-id", required = true,
					description = "Database connection ID (e.g. db-northwind)")
			private String connectionId;

			@Mixin
			JsonOutputMixin jsonOutput;

			@Override
			protected MainProgram getMainProgram() { return connectionCommand.parent; }

			@Override
			public Integer call() throws Exception {
				String filePath = Utils.resolvePathAgainstPortableDir(
						"config/connections/" + connectionId + "/" + connectionId + ".xml");
				CliJob job = getJob(filePath);
				job.doTestDatabase(filePath);
				jsonOutput.answer("Connected to " + connectionId, Map.of("connectionId", connectionId));
				return 0;
			}
		}

		@Command(name = "fetch-schema", description = "Read a database's tables and columns and save them next to its connection")
		static class FetchSchemaCommand extends BaseCommand implements Callable<Integer> {
			@ParentCommand
			ConnectionCommand connectionCommand;

			@Option(names = "--connection-id", required = true,
					description = "Database connection ID (e.g. db-northwind)")
			private String connectionId;

			@Mixin
			JsonOutputMixin jsonOutput;

			@Override
			protected MainProgram getMainProgram() { return connectionCommand.parent; }

			@Override
			public Integer call() throws Exception {
				String filePath = Utils.resolvePathAgainstPortableDir(
						"config/connections/" + connectionId + "/" + connectionId + ".xml");
				CliJob job = getJob(filePath);
				job.doFetchDatabaseSchema(filePath);
				jsonOutput.answer("Saved the tables and columns of " + connectionId + " next to its connection",
						Map.of("connectionId", connectionId, "schemaFetched", true));
				return 0;
			}
		}

		@Command(name = "test-query", description = "Run a report's data query with these parameters, to test it")
		static class TestQueryCommand extends BaseCommand implements Callable<Integer> {
			@ParentCommand
			ConnectionCommand connectionCommand;

			@Option(names = "--report-id", required = true, paramLabel = "<reportId>",
					description = "The report whose data query runs")
			private String reportId;

			@Option(names = { "-p", "--param" }, description = "Query parameters as key=value (repeatable)", paramLabel = "KEY=VALUE")
			private Map<String, String> parameters = new HashMap<>();

			@Mixin
			JsonOutputMixin jsonOutput;

			@Override
			protected MainProgram getMainProgram() { return connectionCommand.parent; }

			@Override
			public Integer call() throws Exception {
				CliJob job = getJob(settingsFileOf(reportId));
				ReportDataResult result = job.doFetchData(parameters, false);
				jsonOutput.answer("The data query of " + reportId + " works, rows: " + result.totalRows,
						Map.of("reportId", reportId, "rows", result.totalRows));
				return 0;
			}
		}

		@Command(name = "run-seed", description = "Execute a Groovy seed script against a database connection")
		static class RunSeedCommand extends BaseCommand implements Callable<Integer> {
			@ParentCommand
			ConnectionCommand connectionCommand;

			@Option(names = "--connection-id", required = true,
					description = "Database connection ID (e.g. db-northwind)")
			private String connectionId;

			@Option(names = { "--script-file" }, required = true,
					description = "Path to the Groovy script file")
			private File scriptFile;

			@Option(names = { "-p", "--param" }, description = "Script parameters as key=value (repeatable)", paramLabel = "KEY=VALUE")
			private Map<String, String> params = new HashMap<>();

			@Mixin
			JsonOutputMixin jsonOutput;

			@Override
			protected MainProgram getMainProgram() { return connectionCommand.parent; }

			@Override
			public Integer call() throws Exception {
				String filePath = Utils.resolvePathAgainstPortableDir(
						"config/connections/" + connectionId + "/" + connectionId + ".xml");
				if (!scriptFile.exists())
					throw new FileNotFoundException("Script file not found: " + scriptFile.getAbsolutePath());
				CliJob job = getJob(filePath);
				job.doRunSeedScript(filePath, scriptFile.getAbsolutePath(), params);
				jsonOutput.answer("Ran " + scriptFile.getName() + " on " + connectionId,
						Map.of("connectionId", connectionId, "scriptFile", scriptFile.getName()));
				return 0;
			}
		}

		@Command(name = "oauth-sign-in",
				description = "Run the interactive OAuth2 PKCE flow for an email connection")
		public static class OAuthSignInCommand extends BaseCommand implements Callable<Integer> {
			@ParentCommand
			ConnectionCommand connectionCommand;

			@Option(names = "--provider", required = true,
					description = "Provider: MICROSOFT | GOOGLE | GENERIC")
			private String provider;

			@Option(names = "--client-id", required = true,
					description = "OAuth2 client ID")
			private String clientId;

			@Option(names = "--tenant-id",
					description = "Azure AD tenant ID (MICROSOFT only)")
			private String tenantId;

			@Option(names = "--authorize-url",
					description = "Authorization endpoint (GENERIC only)")
			private String authorizeUrl;

			@Option(names = "--token-url",
					description = "Token endpoint (GENERIC only)")
			private String tokenUrl;

			@Option(names = "--scope",
					description = "OAuth2 scope (GENERIC only)")
			private String scope;

			@Option(names = "--connection-id",
					description = "Optional: the email connection that keeps the refresh token (e.g. eml-my-email)")
			private String connectionId;

			@Mixin
			JsonOutputMixin jsonOutput;

			@Override
			protected MainProgram getMainProgram() { return connectionCommand.parent; }

			@Override
			public Integer call() throws Exception {
				System.err.println("Starting OAuth2 sign-in flow for provider: " + provider);
				System.err.println("Your default browser will open in a moment to complete sign-in.");

				OAuthFlowHelper.TokenResult result = OAuthFlowHelper.runAuthCodeFlow(
						provider, tenantId, clientId, authorizeUrl, tokenUrl, scope);

				if (connectionId == null) {
					jsonOutput.answer("Signed in as:  " + result.userEmail + "\nRefresh token: " + result.refreshToken,
							Map.of("refreshToken", result.refreshToken, "userEmail", result.userEmail));
					return 0;
				}

				File emailConnectionFile = new File(Utils.resolvePathAgainstPortableDir(
						"config/connections/" + connectionId + ".xml"));
				if (!emailConnectionFile.exists())
					throw new FileNotFoundException("Email connection file does not exist: " + emailConnectionFile.getAbsolutePath());

				Settings settings = new Settings(null);
				DocumentBursterConnectionEmailSettings connSettings =
						settings.loadSettingsConnectionEmail(emailConnectionFile.getAbsolutePath());

				connSettings.connection.emailserver.oauth2provider = provider.toUpperCase();
				connSettings.connection.emailserver.oauth2clientid = clientId;
				if (StringUtils.isNotBlank(tenantId))
					connSettings.connection.emailserver.oauth2tenantid = tenantId;
				if (StringUtils.isNotBlank(authorizeUrl))
					connSettings.connection.emailserver.oauth2authorizeurl = authorizeUrl;
				if (StringUtils.isNotBlank(tokenUrl))
					connSettings.connection.emailserver.oauth2tokenurl = tokenUrl;
				if (StringUtils.isNotBlank(scope))
					connSettings.connection.emailserver.oauth2scope = scope;
				connSettings.connection.emailserver.oauth2useremail = result.userEmail;

				SecretsCipher cipher = SecretsCipher.getInstance(Settings.PORTABLE_EXECUTABLE_DIR_PATH);
				connSettings.connection.emailserver.oauth2refreshtoken = cipher.encrypt(result.refreshToken);

				JAXBContext jc = JAXBContext.newInstance(DocumentBursterConnectionEmailSettings.class);
				Marshaller marshaller = jc.createMarshaller();
				marshaller.setProperty(Marshaller.JAXB_FORMATTED_OUTPUT, true);
				try (OutputStream os = new FileOutputStream(emailConnectionFile)) {
					marshaller.marshal(connSettings, os);
				}

				jsonOutput.answer("Signed in as: " + result.userEmail + "\nSaved to:     " + emailConnectionFile.getAbsolutePath(),
						Map.of("userEmail", result.userEmail, "savedTo", emailConnectionFile.getAbsolutePath()));
				return 0;
			}
		}
	}

	@Command(name = "burst", description = "Burst a document into multiple documents")
	public static class BurstCommand extends BaseCommand implements Callable<Integer> {
		@ParentCommand
		protected JobCommand parent;

		@Parameters(index = "0", description = "Input file to process", arity = "1")
		protected File inputFile;

		@Mixin
		protected ReportOption report;

		@Mixin
		protected QaOptions qa;

		@Mixin
		JsonOutputMixin jsonOutput;

		@Override
		protected MainProgram getMainProgram() {
			return parent.parent;
		}

		@Override
		public Integer call() throws Exception {
			if (!inputFile.exists()) {
				throw new FileNotFoundException("Input file does not exist: " + inputFile.getAbsolutePath());
			}

			// Validate random tests parameter if it's provided (not -1)
			int randomTestsCount = qa.getRandomTestsCount();
			if (randomTestsCount != -1 && randomTestsCount <= 0) {
				throw new CommandLine.ParameterException(parent.parent.spec.commandLine(),
						"Number of randomly selected entries to test must be positive");
			}

			CliJob job = getJob(settingsFileOf(report.reportId));
			BurstingContext made = job.doBurst(inputFile.getAbsolutePath(), qa.isTestAll(), qa.getTestList(),
					qa.getRandomTestsCount());
			jsonOutput.answer(saidOf(made), with(made, Map.of("jobType", "burst", "input", inputFile.getAbsolutePath())));
			return 0;
		}
	}

	@Command(name = "generate", description = "Generate reports from input data")
	public static class GenerateCommand extends BaseCommand implements Callable<Integer> {
		@ParentCommand
		JobCommand parent;

		@Option(names = "--report-id", required = true, paramLabel = "<reportId>", description = "The report to generate")
		private String reportId;

		@Parameters(index = "0", arity = "0..1", description = "Input to process: a data file, or the report's id (the default)")
		private String input;

		@Mixin
		private QaOptions qa;

		@Option(names = { "-p",
				"--param" }, description = "Report parameters in key=value format (can be repeated)", paramLabel = "KEY=VALUE")
		private Map<String, String> parameters = new HashMap<>();

		@Option(names = "--param-rows", paramLabel = "<paramRowsFile>", description = "A CSV of the values of a report whose parameters loop multiple rows: a header of parameter ids, then one row per document")
		private File paramRowsFile;

		@Mixin
		JsonOutputMixin jsonOutput;

		@Override
		protected MainProgram getMainProgram() {
			return parent.parent;
		}

		@Override
		public Integer call() throws Exception {
			String settingsFile = settingsFileOf(reportId);

			// Validate random tests parameter if provided (must be positive)
			int randomTestsCount = qa.getRandomTestsCount();
			if (randomTestsCount != -1 && randomTestsCount <= 0) {
				throw new CommandLine.ParameterException(parent.parent.spec.commandLine(),
						"Number of random tests must be positive");
			}

			Settings settings = new Settings(settingsFile);
			settings.loadSettings();

			boolean isReportGenerationJob = settings.getCapabilities().reportgenerationmailmerge;

			// Validate and process parameters
			CliJob job = getJob(settingsFile);
			job.setJobType(isReportGenerationJob ? settings.getReportDataSource().type : "burst");

			// // System.out.println("[DEBUG] Parsed parameters: " + parameters);

			job.setParameters(parameters);
			if (paramRowsFile != null) {
				if (!paramRowsFile.isFile())
					throw new FileNotFoundException("Param rows file does not exist: " + paramRowsFile.getAbsolutePath());
				job.setParamRowsFile(paramRowsFile);
			}

			BurstingContext made = job.doBurst(input != null ? input : reportId, qa.isTestAll(), qa.getTestList(),
					qa.getRandomTestsCount());
			jsonOutput.answer(saidOf(made), with(made, Map.of("jobType", "generate", "reportId", reportId)));
			return 0;
		}
	}

	@Command(name = "system", description = "System operations", subcommands = {
			MainProgram.SystemCommand.LicenseCommand.class,
			MainProgram.SystemCommand.TokenCommand.class,
			MainProgram.SystemCommand.FeatureRequestCommand.class,
			MainProgram.ServiceCommand.class })
	public static class SystemCommand implements Callable<Integer> {
		@ParentCommand
		MainProgram parent;

		@Spec
		CommandSpec spec;

		@Override
		public Integer call() {
			spec.commandLine().usage(spec.commandLine().getOut());
			return 0;
		}

		@Command(name = "license", description = "License management", subcommands = {
				SystemCommand.LicenseCommand.ActivateCommand.class,
				SystemCommand.LicenseCommand.DeactivateCommand.class, SystemCommand.LicenseCommand.CheckCommand.class })
		public static class LicenseCommand implements Callable<Integer> {
			@ParentCommand
			SystemCommand systemCommand;

			@Spec
			CommandSpec spec;

			@Override
			public Integer call() {
				spec.commandLine().usage(spec.commandLine().getOut());
				return 0;
			}

			abstract static class LicenseBaseCommand extends BaseCommand {
				@ParentCommand
				LicenseCommand licenseCommand;

				@Override
				protected MainProgram getMainProgram() {
					return licenseCommand.systemCommand.parent;
				}

				/** The license's status as the licence server gave it; blank is an installation without a key. */
				static int answer(License license, JsonOutputMixin jsonOutput) throws Exception {
					String status = StringUtils.defaultIfBlank(license.getStatus(), "no license key");
					jsonOutput.answer("License: " + status, Map.of("license", status));
					return 0;
				}
			}

			@Command(name = "activate", description = "Activate license key")
			public static class ActivateCommand extends LicenseBaseCommand implements Callable<Integer> {
				@Mixin
				JsonOutputMixin jsonOutput;

				@Override
				public Integer call() throws Exception {
					CliJob job = getJob(null);
					return answer(job.doActivateLicenseKey(), jsonOutput);
				}
			}

			@Command(name = "deactivate", description = "Deactivate license key")
			public static class DeactivateCommand extends LicenseBaseCommand implements Callable<Integer> {
				@Mixin
				JsonOutputMixin jsonOutput;

				@Override
				public Integer call() throws Exception {
					CliJob job = getJob(null);
					return answer(job.doDeactivateLicense(), jsonOutput);
				}
			}

			@Command(name = "check", description = "Check license status")
			public static class CheckCommand extends LicenseBaseCommand implements Callable<Integer> {
				@Mixin
				JsonOutputMixin jsonOutput;

				@Override
				public Integer call() throws Exception {
					CliJob job = getJob(null);
					return answer(job.doCheckLicense(), jsonOutput);
				}
			}
		}

		@Command(name = "token", description = "Machine tokens, one per caller (a portal, an agent, a script) with the "
				+ "one role it needs; asked of the server this installation names", subcommands = {
						SystemCommand.TokenCommand.IssueCommand.class, SystemCommand.TokenCommand.ListCommand.class,
						SystemCommand.TokenCommand.RevokeCommand.class })
		public static class TokenCommand implements Callable<Integer> {
			@Spec
			CommandSpec spec;

			@Override
			public Integer call() {
				spec.commandLine().usage(spec.commandLine().getOut());
				return 0;
			}

			@Command(name = "issue", description = "Issues a token for one caller; the token is shown this once")
			public static class IssueCommand implements Callable<Integer> {
				@Option(names = { "--name" }, required = true, description = "The caller's name, e.g. sales-portal")
				private String name;

				@Option(names = { "--role" }, required = true, description = "ADMIN, REPORT_AUTHOR, JOB_OPERATOR, or "
						+ "EMBED_ISSUER: mints embed tokens and nothing else, for a portal")
				private String role;

				@Mixin
				JsonOutputMixin jsonOutput;

				@Override
				public Integer call() throws Exception {
					String body = new ObjectMapper().writeValueAsString(Map.of("name", name, "role", role));
					JsonNode issued = ServerCall
							.read(ServerCall.of(Settings.PORTABLE_EXECUTABLE_DIR_PATH).send("POST", "/iam/tokens", body));
					jsonOutput.answer("Token " + issued.path("name").asText() + " (" + issued.path("role").asText() + "):\n  "
							+ issued.path("token").asText() + "\nShown this once: put it where its caller reads it.", issued);
					return 0;
				}
			}

			@Command(name = "list", description = "The tokens: name, role, created, last used (never the token)")
			public static class ListCommand implements Callable<Integer> {
				@Mixin
				JsonOutputMixin jsonOutput;

				@Override
				public Integer call() throws Exception {
					JsonNode listed = ServerCall
							.read(ServerCall.of(Settings.PORTABLE_EXECUTABLE_DIR_PATH).send("GET", "/iam/tokens"));
					StringBuilder lines = new StringBuilder(listed.isEmpty() ? "No tokens" : "");
					listed.forEach(token -> lines.append(lines.length() == 0 ? "" : "\n")
							.append(token.path("name").asText()).append("  ")
							.append(token.path("role").asText()).append("  created ")
							.append(token.path("createdAt").asText()).append("  last used ")
							.append(token.path("lastUsedAt").asText("never")));
					jsonOutput.answer(lines.toString(), listed);
					return 0;
				}
			}

			@Command(name = "revoke", description = "Revokes a token: its caller is refused from its next request")
			public static class RevokeCommand implements Callable<Integer> {
				@Option(names = { "--name" }, required = true, description = "The token's name")
				private String name;

				@Mixin
				JsonOutputMixin jsonOutput;

				@Override
				public Integer call() throws Exception {
					ServerCall.read(ServerCall.of(Settings.PORTABLE_EXECUTABLE_DIR_PATH).send("DELETE",
							"/iam/tokens/" + java.net.URLEncoder.encode(name, java.nio.charset.StandardCharsets.UTF_8)
									.replace("+", "%20")));
					jsonOutput.answer("Revoked " + name, Map.of("name", name, "revoked", true));
					return 0;
				}
			}
		}

		@Command(name = "feature-request", description = "Submit a feature request")
		public static class FeatureRequestCommand extends BaseCommand implements Callable<Integer> {
			@ParentCommand
			SystemCommand systemCommand;

			@Option(names = { "-f", "--file" }, required = true, description = "XML file with feature request details")
			private File featureRequestFile;

			@Mixin
			JsonOutputMixin jsonOutput;

			@Override
			protected MainProgram getMainProgram() {
				return systemCommand.parent;
			}

			@Override
			public Integer call() throws Exception {
				if (!featureRequestFile.exists()) {
					throw new FileNotFoundException(
							"Feature request file does not exist: " + featureRequestFile.getAbsolutePath());
				}

				CliJob job = getJob(null);
				job.doSendFeatureRequestEmail(featureRequestFile.getAbsolutePath());
				jsonOutput.answer("Feature request sent", Map.of("sent", true));
				return 0;
			}
		}

	}

	@Command(name = "jasper", description = "Compile, fill, and export JasperReports (.jrxml) reports")
	public static class JasperCommand extends BaseCommand implements Callable<Integer> {
		@Spec
		CommandSpec spec;

		@Option(names = { "--report-dir" }, required = true, description = "Folder containing the .jrxml and its resources")
		private File reportDir;

		@Option(names = { "--jrxml" }, required = true, description = "Main .jrxml template filename")
		private String jrxml;

		@Option(names = { "--jdbc-url" }, description = "JDBC connection URL")
		private String jdbcUrl;

		@Option(names = { "--jdbc-user" }, description = "JDBC username")
		private String jdbcUser;

		@Option(names = { "--jdbc-pass" }, description = "JDBC password", defaultValue = "")
		private String jdbcPass;

		@Option(names = { "-p", "--param" }, description = "Report parameter as key=value (repeatable)", paramLabel = "KEY=VALUE")
		private Map<String, String> params;

		@Option(names = { "--format" }, required = true, description = "Output format: pdf, xlsx, csv, html")
		private String format;

		@Option(names = { "--out" }, required = true, description = "Output file path")
		private File out;

		@Override
		protected MainProgram getMainProgram() {
			CommandLine cl = spec.commandLine();
			while (cl.getParent() != null) cl = cl.getParent();
			return (MainProgram) cl.getCommand();
		}

		@Override
		public Integer call() throws Exception {
			CliJob job = getJob(null);
			job.doJasperReport(reportDir, jrxml, format, out, jdbcUrl, jdbcUser, jdbcPass, params);
			spec.commandLine().getOut().println("Written " + out.getAbsolutePath());
			return 0;
		}
	}

	@Command(name = "service", description = "Manage services (e.g., databases, queues) via Docker.", mixinStandardHelpOptions = false, subcommands = {
			MainProgram.ServiceCommand.StatusCommand.class })
	public static class ServiceCommand extends BaseCommand implements Callable<Integer> {

		@ParentCommand
		SystemCommand systemCommand;

		@Override
		protected MainProgram getMainProgram() {
			return systemCommand.parent;
		}

		@Parameters(index = "0", paramLabel = "<family>", description = "database or app")
		private String family;

		@Parameters(index = "1", paramLabel = "<command>", description = "start, stop, restart, list, info or query")
		private String command;

		@Parameters(index = "2", paramLabel = "<service-name>",
				description = "The pack or app (e.g. northwind, billing-portal-bkend)")
		private String serviceName;

		@Parameters(index = "3..*", arity = "0..*", paramLabel = "<args>",
				description = "What the command passes on (e.g. postgresql 5432)")
		private List<String> args = new ArrayList<>();

		// Capture unmatched options like --no-cache, --build, --liquibase
		@CommandLine.Unmatched
		private List<String> unmatchedArgs;

		@Mixin
		JsonOutputMixin jsonOutput;

		@Override
		public Integer call() throws Exception {

			// Enable TestContainers reuse mode for persistent database containers
	        System.setProperty("testcontainers.reuse.enable", "true");

			// The words in their order, then any flags picocli does not know (e.g. --no-cache)
			List<String> allArgs = new ArrayList<>(List.of(family, command, serviceName));
			allArgs.addAll(args);
			if (unmatchedArgs != null) {
				allArgs.addAll(unmatchedArgs);
			}
			String commandLine = String.join(" ", allArgs);

			CliJob job = getJob(null);
			ServicesManager.Result result = job.doService(serviceName, commandLine);

			jsonOutput.answer(StringUtils.defaultIfBlank(result.output, commandLine + ": done").strip(),
					Map.of("service", serviceName, "command", commandLine, "status", result.status));
			return 0;
		}

		// helpCommand: picocli's word for a subcommand that needs none of its parent's parameters
		@Command(name = "status", description = "Show health status of managed services", helpCommand = true)
		public static class StatusCommand extends BaseCommand implements Callable<Integer> {
			@ParentCommand
			ServiceCommand serviceCommand;

			@Parameters(index = "0", arity = "0..1", description = "Optional service name to filter (e.g. clickhouse, northwind)")
			private String serviceName;

			@Mixin
			JsonOutputMixin jsonOutput;

			@Override
			protected MainProgram getMainProgram() { return serviceCommand.systemCommand.parent; }

			@Override
			public Integer call() throws Exception {
				JsonNode running = ServerCall.read(ServerCall.of(Settings.PORTABLE_EXECUTABLE_DIR_PATH).send("GET",
						"/system/services/status?forceProbe=true"));
				List<JsonNode> services = new ArrayList<>();
				StringBuilder lines = new StringBuilder();
				for (JsonNode service : running) {
					String name = service.path("name").asText();
					if (service.path("foreign").asBoolean() || serviceName != null && !name.contains(serviceName))
						continue;
					services.add(service);
					lines.append(lines.length() == 0 ? "" : "\n").append(name).append("  ")
							.append(service.path("status").asText());
				}
				jsonOutput.answer(services.isEmpty() ? "No services are running" : lines.toString(), services);
				return 0;
			}
		}
	}


}
