package com.flowkraft.exploredata;

import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.lang.Nullable;

/**
 * The body of {@code POST /api/canvases} and {@code PUT /api/canvases/{canvasId}}. On a PUT, only what is given
 * changes.
 *
 * @param name         the canvas's name; a new canvas without one is "Untitled Canvas"
 * @param description  what the canvas is for
 * @param connectionId the connection its widgets read from
 * @param state        the canvas's widgets, parameters and settings, as JSON text
 */
public record CanvasRequest(@Nullable String name, @Nullable String description, @Nullable String connectionId,
		@Nullable String state) {

	/** What was given, keyed as the canvas store keys it. */
	public Map<String, Object> given() {
		Map<String, Object> given = new LinkedHashMap<>();
		if (name != null)
			given.put("name", name);
		if (description != null)
			given.put("description", description);
		if (connectionId != null)
			given.put("connectionId", connectionId);
		if (state != null)
			given.put("state", state);
		return given;
	}
}
