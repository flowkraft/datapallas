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
		List<String> images = new ArrayList<>();
		for (String name : needed) {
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

}
