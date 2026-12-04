package com.sourcekraft.documentburster.cli;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.Assert.assertEquals;

import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import org.junit.After;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import com.sun.net.httpserver.HttpServer;

/** {@code job status} and {@code job cancel} call the server the installation names, with its API key. */
public class ServerCallTest {

	@Rule
	public TemporaryFolder installation = new TemporaryFolder();

	private HttpServer server;

	private final List<String> received = new ArrayList<>();

	@Before
	public void aServerOnTheLoopback() throws IOException {
		server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
		server.createContext("/", exchange -> {
			received.add(exchange.getRequestMethod() + " " + exchange.getRequestURI() + " key="
					+ exchange.getRequestHeaders().getFirst("X-API-Key"));
			byte[] body = "{\"status\":\"running\"}".getBytes(UTF_8);
			exchange.sendResponseHeaders(200, body.length);
			try (OutputStream out = exchange.getResponseBody()) {
				out.write(body);
			}
		});
		server.start();
	}

	@After
	public void serverStopped() {
		server.stop(0);
	}

	private String serverUrl() {
		return "http://127.0.0.1:" + server.getAddress().getPort();
	}

	private void internalFile(String name, String content) throws IOException {
		File internal = new File(installation.getRoot(), "config/_internal");
		Files.createDirectories(internal.toPath());
		Files.writeString(new File(internal, name).toPath(), content, UTF_8);
	}

	@Test
	public void callsTheBackendUrlOfTheInstallationWithItsApiKey() throws Exception {
		// given
		internalFile("settings.xml", "<documentburster><settings><backendurl>" + serverUrl()
				+ "/svc/api/</backendurl></settings></documentburster>");
		internalFile("api-key.txt", "dummy-key\n");

		// when
		HttpResponse<String> answer = ServerCall.of(installation.getRoot().getPath()).send("GET", "/jobs/42");

		// then
		assertEquals(200, answer.statusCode());
		assertEquals("{\"status\":\"running\"}", answer.body());
		assertEquals(List.of("GET /svc/api/jobs/42 key=dummy-key"), received);
	}

	@Test
	public void sendsTheVerbItIsGivenAndNoKeyWhenTheInstallationHasNone() throws Exception {
		// given
		internalFile("settings.xml", "<documentburster><settings><backendurl>" + serverUrl()
				+ "/api</backendurl></settings></documentburster>");

		// when
		ServerCall.of(installation.getRoot().getPath()).send("DELETE", "/jobs/42");

		// then
		assertEquals(List.of("DELETE /api/jobs/42 key=null"), received);
	}

	@Test
	public void callsTheServersDefaultAddressWhenTheInstallationNamesNone() {
		// given
		Path noInstallation = installation.getRoot().toPath().resolve("empty");

		// when
		ServerCall call = ServerCall.of(noInstallation.toString());

		// then
		assertEquals(ServerCall.DEFAULT_BACKEND_URL, call.backendUrl());
	}
}
