package com.flowkraft.contracts.common

import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.Paths
import java.nio.file.StandardCopyOption

import org.springframework.boot.WebApplicationType
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.boot.web.servlet.context.ServletWebServerApplicationContext
import org.springframework.context.ConfigurableApplicationContext

import com.flowkraft.ServerApplication
import com.flowkraft.security.ApiKeyManager
import com.sourcekraft.documentburster.common.db.northwind.NorthwindFixture

import groovy.json.JsonOutput

/**
 * The real DataPallas server, started once for the whole test run and stopped when it ends
 * ({@link StopServerAfterRun}), never per test or per spec.
 *
 * <p>It is the shipped {@link ServerApplication} on a temporary installation made the way the journey tests in
 * bkend/server make theirs: the shipped settings, a writable copy of the Northwind sample data, the folders the
 * server writes to. It also has the shipped frend-only samples ({@code config/samples/_frend}), which the server
 * completes itself on first use and runs on the sample Northwind database, so the web components' tests ask it for
 * real reports, and the report and cubes of this module's own ({@code src/test/resources/installation}), made for the
 * answers outside callers get. It listens on 127.0.0.1 and a free port. The specs reach it through {@link #context()}; the
 * TypeScript and Python tests read its address from target/contract-server.json, written once it answers, with the
 * temporary installation's own API key (gone with it), which they mint embed tokens with as a host application does.
 *
 * <p>The installation's folder comes from the JVM argument {@code -DPORTABLE_EXECUTABLE_DIR}, which the module's
 * pom passes to the test run and to {@code npm run server} alike: the server's AppPaths reads it from the JVM's
 * own arguments, as it does when the shipped launchers start it.
 */
final class StartedServer {

	/** The module folder: Maven runs the tests and {@code npm run server} there. */
	static final Path MODULE = Paths.get('').toAbsolutePath()
	static final Path REPO = MODULE.resolve('../..').normalize()
	static final Path ADDRESS_FILE = MODULE.resolve('target/contract-server.json')

	private static final String SHIPPED_SETTINGS_XML =
			'bkend/reporting/src/main/external-resources/template/config/burst/settings.xml'
	private static final String SHIPPED_REPORTING_XML =
			'asbl/src/main/external-resources/db-template/config/_defaults/reporting.xml'
	private static final String SHIPPED_FREND_SAMPLES = 'asbl/src/main/external-resources/db-template/config/samples/_frend'
	private static final String OWN_REPORT_AND_CUBES = 'argus/api-contracts/src/test/resources/installation'

	private static ConfigurableApplicationContext context

	private StartedServer() {}

	/** The started server's Spring context, starting the server on the first call. */
	static synchronized ConfigurableApplicationContext context() {
		if (context == null) {
			context = start()
		}
		context
	}

	/** Where the started server answers, e.g. {@code http://127.0.0.1:41234}. */
	static String baseUrl() {
		"http://127.0.0.1:${((ServletWebServerApplicationContext) context()).webServer.port}"
	}

	static synchronized void stop() {
		context?.close()
		context = null
		Files.deleteIfExists(ADDRESS_FILE)
	}

	/** {@code npm run server}: the started server alone, until the process is stopped (Ctrl+C). */
	static void main(String[] args) {
		context()
		println "The DataPallas server for the contract tests answers on ${baseUrl()} (${ADDRESS_FILE}); " +
				'Ctrl+C stops it.'
		Runtime.runtime.addShutdownHook(new Thread({ stop() }))
		Thread.currentThread().join()
	}

	private static ConfigurableApplicationContext start() {
		Path installation = installation()
		ConfigurableApplicationContext started = new SpringApplicationBuilder(ServerApplication)
				.web(WebApplicationType.SERVLET)
				.properties('server.address=127.0.0.1', 'server.port=0')
				.run()
		int port = ((ServletWebServerApplicationContext) started).webServer.port
		Files.createDirectories(ADDRESS_FILE.parent)
		ADDRESS_FILE.text = JsonOutput.prettyPrint(JsonOutput.toJson([baseUrl: "http://127.0.0.1:${port}".toString(),
				installation: installation.toString(), apiKey: started.getBean(ApiKeyManager).apiKey]))
		started
	}

	/** A fresh temporary installation, at the folder -DPORTABLE_EXECUTABLE_DIR names. */
	private static Path installation() {
		String folder = System.getProperty('PORTABLE_EXECUTABLE_DIR')
		if (!folder) {
			throw new IllegalStateException('-DPORTABLE_EXECUTABLE_DIR is not set: run the contract tests through '
					+ 'Maven (npm test, mvn test) or start the server with npm run server')
		}
		Path root = Paths.get(folder).toAbsolutePath().normalize()
		root.toFile().deleteDir()
		['config/burst', 'config/_defaults', 'config/reports', 'config/connections', 'config/samples', 'logs', 'db',
		 'quarantine', 'temp'].each { Files.createDirectories(root.resolve(it)) }
		copy(SHIPPED_SETTINGS_XML, root.resolve('config/burst/settings.xml'))
		copy(SHIPPED_SETTINGS_XML, root.resolve('config/_defaults/settings.xml'))
		copy(SHIPPED_REPORTING_XML, root.resolve('config/_defaults/reporting.xml'))
		NorthwindFixture.writableSqliteCopy(root.resolve('db/northwind.db'))
		// where the server looks for the sample Northwind database the shipped samples name
		NorthwindFixture.writableSqliteCopy(root.resolve('db/sample-northwind-sqlite/northwind.db'))
		copyFolder(SHIPPED_FREND_SAMPLES, root.resolve('config/samples/_frend'))
		copyFolder(OWN_REPORT_AND_CUBES, root)
		root
	}

	private static void copyFolder(String fromRepo, Path to) {
		Path from = REPO.resolve(fromRepo)
		Files.walk(from).withCloseable { stream ->
			stream.forEach { Path source ->
				Path target = to.resolve(from.relativize(source).toString())
				if (Files.isDirectory(source)) {
					Files.createDirectories(target)
				} else {
					Files.copy(source, target, StandardCopyOption.REPLACE_EXISTING)
				}
			}
		}
	}

	private static void copy(String fromRepo, Path to) {
		Files.copy(REPO.resolve(fromRepo), to, StandardCopyOption.REPLACE_EXISTING)
	}
}
