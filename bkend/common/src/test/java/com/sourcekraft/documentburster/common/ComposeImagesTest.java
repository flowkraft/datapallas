package com.sourcekraft.documentburster.common;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.List;

import org.junit.jupiter.api.Test;

/**
 * The images a start needs, from what {@code docker compose config --format json} prints (the shape of the Agora's
 * compose file: built services, one pulled image, dependencies two levels deep).
 */
public class ComposeImagesTest {

	// the common module's tests are compiled as Java 8 sources: no text blocks
	private static final String CONFIG = "{\"name\": \"datapallas-agora\", \"services\": {"
			+ "\"agora-frend\": {\"build\": {\"context\": \"ui-startpage\"},"
			+ " \"depends_on\": {\"chat2db\": {\"condition\": \"service_started\"}, \"voice-worker\": {\"condition\": \"service_started\"}},"
			+ " \"environment\": {\"SOME_SETTING\": \"x\"}},"
			+ "\"chat2db\": {\"build\": {\"context\": \"helpers/chat2db\"}},"
			+ "\"voice-worker\": {\"build\": {\"context\": \"helpers/voice\"}, \"depends_on\": {\"livekit\": {\"condition\": \"service_started\"}}},"
			+ "\"livekit\": {\"image\": \"livekit/livekit-server:v1.13.7\"},"
			+ "\"code-server\": {\"build\": {\"context\": \"helpers/code-server\"}}"
			+ "}}";

	@Test
	public void aServiceNeedsItsImageAndThoseOfAllItDependsOn() throws Exception {
		assertEquals(List.of("datapallas-agora-agora-frend", "datapallas-agora-chat2db", "datapallas-agora-voice-worker", "livekit/livekit-server:v1.13.7"),
				ComposeImages.of(CONFIG, "agora-frend"));
		assertEquals(List.of("livekit/livekit-server:v1.13.7"), ComposeImages.of(CONFIG, "livekit"));
	}

	@Test
	public void noServiceMeansTheWholeFile() throws Exception {
		assertEquals(5, ComposeImages.of(CONFIG, null).size());
		assertEquals(5, ComposeImages.of(CONFIG, " ").size());
	}

	@Test
	public void aServiceTheFileDoesNotHaveNeedsNothing() throws Exception {
		assertEquals(List.of(), ComposeImages.of(CONFIG, "not-there"));
	}
}
