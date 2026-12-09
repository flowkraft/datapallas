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

	// the Agora's compose as released: each built service names its prebuilt image, livekit is pulled
	private static final String PREBUILT = "{\"name\": \"datapallas-agora\", \"services\": {"
			+ "\"agora-frend\": {\"image\": \"flowkraft/datapallas-agora:9.9.9-frend\", \"build\": {\"context\": \"ui-startpage\"},"
			+ " \"depends_on\": {\"chat2db\": {\"condition\": \"service_started\"}, \"voice-worker\": {\"condition\": \"service_started\"}}},"
			+ "\"chat2db\": {\"image\": \"flowkraft/datapallas-agora:9.9.9-chat2db\", \"build\": {\"context\": \"helpers/chat2db\"}},"
			+ "\"voice-worker\": {\"image\": \"flowkraft/datapallas-agora:9.9.9-voice-worker\", \"build\": {\"context\": \"helpers/voice\"},"
			+ " \"depends_on\": {\"livekit\": {\"condition\": \"service_started\"}}},"
			+ "\"livekit\": {\"image\": \"livekit/livekit-server:v1.13.7\"},"
			+ "\"code-server\": {\"image\": \"flowkraft/datapallas-agora:9.9.9-code-server\", \"build\": {\"context\": \"helpers/code-server\"}},"
			+ "\"agora-tools\": {\"build\": {\"context\": \"helpers/tools\"}}"
			+ "}}";

	@Test
	public void aStartNeedsThePrebuiltImagesTheServicesName() throws Exception {
		assertEquals(List.of("flowkraft/datapallas-agora:9.9.9-frend", "flowkraft/datapallas-agora:9.9.9-chat2db",
				"flowkraft/datapallas-agora:9.9.9-voice-worker", "livekit/livekit-server:v1.13.7"),
				ComposeImages.of(PREBUILT, "agora-frend"));
	}

	@Test
	public void aNoCacheStartBuildsTheServiceAndAllItDependsOnThatIsBuilt() throws Exception {
		assertEquals(List.of("agora-frend", "chat2db", "voice-worker"), ComposeImages.builtServices(PREBUILT, "agora-frend"));
		assertEquals(List.of("code-server"), ComposeImages.builtServices(PREBUILT, "code-server"));
		assertEquals(List.of(), ComposeImages.builtServices(PREBUILT, "livekit"));
		assertEquals(List.of(), ComposeImages.builtServices(PREBUILT, "not-there"));
	}

	@Test
	public void aFullStartRemovesTheImagesBuiltUnderTheirOwnNameOnly() throws Exception {
		assertEquals(List.of("flowkraft/datapallas-agora:9.9.9-frend", "flowkraft/datapallas-agora:9.9.9-chat2db",
				"flowkraft/datapallas-agora:9.9.9-voice-worker", "flowkraft/datapallas-agora:9.9.9-code-server"),
				ComposeImages.builtUnderTheirOwnName(PREBUILT));
		assertEquals(List.of(), ComposeImages.builtUnderTheirOwnName(CONFIG));
	}
}
