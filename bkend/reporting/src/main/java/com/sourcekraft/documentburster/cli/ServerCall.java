package com.sourcekraft.documentburster.cli;

import java.io.File;
import java.io.IOException;
import java.net.ConnectException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

import org.apache.commons.lang3.StringUtils;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterSettingsInternal;

import jakarta.xml.bind.JAXBContext;

/**
 * A call to the server this installation names: the address is the {@code backendurl} of the installation's
 * internal settings (the one the app's screens call), and the installation's API key goes along when it has one.
 */
public final class ServerCall {

	/** The address when the installation names none: the server's own default. */
	public static final String DEFAULT_BACKEND_URL = "http://localhost:9090/api";

	private static final ObjectMapper JSON = new ObjectMapper();

	private final String backendUrl;

	private final String apiKey;

	ServerCall(String backendUrl, String apiKey) {
		this.backendUrl = StringUtils.removeEnd(backendUrl, "/");
		this.apiKey = apiKey;
	}

	/** The call to the server of the installation in this folder. */
	public static ServerCall of(String installationFolder) {
		Path internal = Paths.get(installationFolder, "config", "_internal");
		return new ServerCall(backendUrlOf(internal.resolve("settings.xml").toFile()),
				apiKeyOf(internal.resolve("api-key.txt")));
	}

	static String backendUrlOf(File internalSettings) {
		if (!internalSettings.isFile())
			return DEFAULT_BACKEND_URL;
		try {
			DocumentBursterSettingsInternal settings = (DocumentBursterSettingsInternal) JAXBContext
					.newInstance(DocumentBursterSettingsInternal.class).createUnmarshaller().unmarshal(internalSettings);
			if (settings.settings != null && StringUtils.isNotBlank(settings.settings.backendurl))
				return settings.settings.backendurl.trim();
		} catch (Exception e) {
			// unreadable settings: the default address
		}
		return DEFAULT_BACKEND_URL;
	}

	static String apiKeyOf(Path apiKeyFile) {
		try {
			return Files.isRegularFile(apiKeyFile) ? Files.readString(apiKeyFile, StandardCharsets.UTF_8).trim()
					: StringUtils.EMPTY;
		} catch (IOException e) {
			return StringUtils.EMPTY;
		}
	}

	/** The address the calls go to. */
	public String backendUrl() {
		return backendUrl;
	}

	/** Sends {@code verb path} (a path under the API, e.g. {@code /jobs/42}) and answers the server's answer. */
	public HttpResponse<String> send(String verb, String path) throws IOException, InterruptedException {
		return send(verb, path, null);
	}

	/** The same, with a JSON body ({@code null} for none). */
	public HttpResponse<String> send(String verb, String path, String json) throws IOException, InterruptedException {
		HttpRequest.Builder request = HttpRequest.newBuilder().uri(URI.create(backendUrl + path))
				.header("Accept", "application/json").method(verb, json == null ? HttpRequest.BodyPublishers.noBody()
						: HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8));
		if (json != null)
			request.header("Content-Type", "application/json");
		if (!apiKey.isEmpty())
			request.header("X-API-Key", apiKey);
		try {
			return HttpClient.newHttpClient().send(request.build(), HttpResponse.BodyHandlers.ofString());
		} catch (ConnectException e) {
			throw new IOException("DataPallas does not answer at " + backendUrl + ": this command needs it running", e);
		}
	}

	/** What the server answered, read; its refusal is thrown with the server's own words. */
	public static JsonNode read(HttpResponse<String> answer) throws IOException {
		JsonNode body = answer.body().startsWith("{") || answer.body().startsWith("[") ? JSON.readTree(answer.body())
				: JSON.createObjectNode();
		if (answer.statusCode() / 100 != 2)
			throw new IOException("The server answered " + answer.statusCode() + ": "
					+ body.path("message").asText(body.path("error").asText(answer.body())));
		return body;
	}
}
