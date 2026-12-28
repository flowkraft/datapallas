package com.sourcekraft.documentburster.common;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * The images a {@code docker compose up <service>} needs: the service's and those of every service it depends on,
 * read from what {@code docker compose config --format json} prints. A service without an {@code image} gets the
 * name Compose gives what it builds, {@code <project>-<service>}. When one of them is missing, the start builds or
 * downloads it first, which takes minutes instead of seconds: the page says so beside the Starting button.
 */
final class ComposeImages {

	private static final ObjectMapper JSON = new ObjectMapper();

	private ComposeImages() {
	}

	/** The images of the service and of all it depends on; a blank service means every service of the file. */
	static List<String> of(String configJson, String service) throws Exception {
		JsonNode config = JSON.readTree(configJson);
		String project = config.path("name").asText("");
		JsonNode services = config.path("services");
		List<String> images = new ArrayList<>();
		for (String name : neededServices(services, service)) {
			String image = services.path(name).path("image").asText("");
			if (image.isEmpty()) {
				image = project + "-" + name;
			}
			if (!images.contains(image)) {
				images.add(image);
			}
		}
		return images;
	}

	/**
	 * The images of exactly these services, not of those they depend on: what {@code up --no-deps <services>} needs
	 * (the Agora's own start, and each group of its other services started after it, AgoraBackgroundSetup).
	 */
	static List<String> ownImagesOf(String configJson, List<String> services) throws Exception {
		JsonNode config = JSON.readTree(configJson);
		String project = config.path("name").asText("");
		JsonNode definitions = config.path("services");
		List<String> images = new ArrayList<>();
		for (String name : services) {
			if (!definitions.has(name)) {
				continue;
			}
			String image = definitions.path(name).path("image").asText("");
			if (image.isEmpty()) {
				image = project + "-" + name;
			}
			if (!images.contains(image)) {
				images.add(image);
			}
		}
		return images;
	}

	/**
	 * Those of the service and of all it depends on that Compose builds (a {@code build}), by name: what a start with
	 * --no-cache builds, so that none of them is downloaded instead.
	 */
	static List<String> builtServices(String configJson, String service) throws Exception {
		JsonNode services = JSON.readTree(configJson).path("services");
		List<String> built = new ArrayList<>();
		for (String name : neededServices(services, service)) {
			if (services.path(name).has("build")) {
				built.add(name);
			}
		}
		return built;
	}

	/**
	 * Those of exactly these services that Compose builds (a {@code build}), not those they depend on: what each group
	 * of the Agora's services started after it builds with --no-cache or --full (AgoraBackgroundSetup). LiveKit, which
	 * only names an image, is never among them.
	 */
	static List<String> builtOf(String configJson, List<String> services) throws Exception {
		JsonNode definitions = JSON.readTree(configJson).path("services");
		List<String> built = new ArrayList<>();
		for (String name : services) {
			if (definitions.path(name).has("build")) {
				built.add(name);
			}
		}
		return built;
	}

	/**
	 * The images the services of the file build under a name of their own ({@code image} and {@code build}: the
	 * Agora's prebuilt flowkraft/datapallas-agora:&lt;version&gt;-&lt;service&gt;). {@code down --rmi local} removes
	 * them only when compose built them here: a start with --full removes them itself, so it builds everything again
	 * from the sources.
	 */
	static List<String> builtUnderTheirOwnName(String configJson) throws Exception {
		JsonNode services = JSON.readTree(configJson).path("services");
		List<String> images = new ArrayList<>();
		for (String name : neededServices(services, null)) {
			JsonNode definition = services.path(name);
			String image = definition.path("image").asText("");
			if (!image.isEmpty() && definition.has("build") && !images.contains(image)) {
				images.add(image);
			}
		}
		return images;
	}

	private static Set<String> neededServices(JsonNode services, String service) {
		Set<String> needed = new LinkedHashSet<>();
		Deque<String> toVisit = new ArrayDeque<>();
		if (service == null || service.isBlank()) {
			services.fieldNames().forEachRemaining(toVisit::add);
		} else {
			toVisit.add(service.trim());
		}
		while (!toVisit.isEmpty()) {
			String name = toVisit.poll();
			if (!services.has(name) || !needed.add(name)) {
				continue;
			}
			Iterator<String> deps = services.path(name).path("depends_on").fieldNames();
			deps.forEachRemaining(toVisit::add);
		}
		return needed;
	}

}
