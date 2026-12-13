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
			+ "\"datapallas-agora-fe\": {\"build\": {\"context\": \"ui-startpage\"},"
			+ " \"depends_on\": {\"datapallas-agora-ch2db\": {\"condition\": \"service_started\"}, \"datapallas-agora-vw\": {\"condition\": \"service_started\"}},"
			+ " \"environment\": {\"SOME_SETTING\": \"x\"}},"
			+ "\"datapallas-agora-ch2db\": {\"build\": {\"context\": \"helpers/chat2db\"}},"
			+ "\"datapallas-agora-vw\": {\"build\": {\"context\": \"helpers/voice\"}, \"depends_on\": {\"datapallas-agora-lk\": {\"condition\": \"service_started\"}}},"
			+ "\"datapallas-agora-lk\": {\"image\": \"livekit/livekit-server:v1.13.7\"},"
			+ "\"datapallas-agora-cs\": {\"build\": {\"context\": \"helpers/code-server\"}}"
			+ "}}";

	@Test
	public void aServiceNeedsItsImageAndThoseOfAllItDependsOn() throws Exception {
		assertEquals(List.of("datapallas-agora-datapallas-agora-fe", "datapallas-agora-datapallas-agora-ch2db",
				"datapallas-agora-datapallas-agora-vw", "livekit/livekit-server:v1.13.7"),
				ComposeImages.of(CONFIG, "datapallas-agora-fe"));
		assertEquals(List.of("livekit/livekit-server:v1.13.7"), ComposeImages.of(CONFIG, "datapallas-agora-lk"));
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
			+ "\"datapallas-agora-fe\": {\"image\": \"flowkraft/datapallas-agora:9.9.9-fe\", \"build\": {\"context\": \"ui-startpage\"},"
			+ " \"depends_on\": {\"datapallas-agora-ch2db\": {\"condition\": \"service_started\"}, \"datapallas-agora-vw\": {\"condition\": \"service_started\"}}},"
			+ "\"datapallas-agora-ch2db\": {\"image\": \"flowkraft/datapallas-agora:9.9.9-ch2db\", \"build\": {\"context\": \"helpers/chat2db\"}},"
			+ "\"datapallas-agora-vw\": {\"image\": \"flowkraft/datapallas-agora:9.9.9-vw\", \"build\": {\"context\": \"helpers/voice\"},"
			+ " \"depends_on\": {\"datapallas-agora-lk\": {\"condition\": \"service_started\"}}},"
			+ "\"datapallas-agora-lk\": {\"image\": \"livekit/livekit-server:v1.13.7\"},"
			+ "\"datapallas-agora-cs\": {\"image\": \"flowkraft/datapallas-agora:9.9.9-cs\", \"build\": {\"context\": \"helpers/code-server\"}},"
			+ "\"datapallas-agora-tools\": {\"build\": {\"context\": \"helpers/tools\"}}"
			+ "}}";

	@Test
	public void aStartNeedsThePrebuiltImagesTheServicesName() throws Exception {
		assertEquals(List.of("flowkraft/datapallas-agora:9.9.9-fe", "flowkraft/datapallas-agora:9.9.9-ch2db",
				"flowkraft/datapallas-agora:9.9.9-vw", "livekit/livekit-server:v1.13.7"),
				ComposeImages.of(PREBUILT, "datapallas-agora-fe"));
	}

	@Test
	public void aNoCacheStartBuildsTheServiceAndAllItDependsOnThatIsBuilt() throws Exception {
		assertEquals(List.of("datapallas-agora-fe", "datapallas-agora-ch2db", "datapallas-agora-vw"), ComposeImages.builtServices(PREBUILT, "datapallas-agora-fe"));
		assertEquals(List.of("datapallas-agora-cs"), ComposeImages.builtServices(PREBUILT, "datapallas-agora-cs"));
		assertEquals(List.of(), ComposeImages.builtServices(PREBUILT, "datapallas-agora-lk"));
		assertEquals(List.of(), ComposeImages.builtServices(PREBUILT, "not-there"));
	}

	@Test
	public void aFullStartRemovesTheImagesBuiltUnderTheirOwnNameOnly() throws Exception {
		assertEquals(List.of("flowkraft/datapallas-agora:9.9.9-fe", "flowkraft/datapallas-agora:9.9.9-ch2db",
				"flowkraft/datapallas-agora:9.9.9-vw", "flowkraft/datapallas-agora:9.9.9-cs"),
				ComposeImages.builtUnderTheirOwnName(PREBUILT));
		assertEquals(List.of(), ComposeImages.builtUnderTheirOwnName(CONFIG));
	}

	@Test
	public void theAgoraAloneAndEachGroupAfterItNeedOnlyTheirOwnImages() throws Exception {
		assertEquals(List.of("flowkraft/datapallas-agora:9.9.9-fe"),
				ComposeImages.ownImagesOf(PREBUILT, List.of("datapallas-agora-fe")));
		assertEquals(List.of("livekit/livekit-server:v1.13.7", "flowkraft/datapallas-agora:9.9.9-vw"),
				ComposeImages.ownImagesOf(PREBUILT, List.of("datapallas-agora-lk", "datapallas-agora-vw")));
		assertEquals(List.of("datapallas-agora-datapallas-agora-cs"), ComposeImages.ownImagesOf(CONFIG, List.of("datapallas-agora-cs", "not-there")));
	}

	@Test
	public void eachGroupBuildsOnlyItsOwnServicesThatHaveABuild() throws Exception {
		assertEquals(List.of("datapallas-agora-vw"),
				ComposeImages.builtOf(PREBUILT, List.of("datapallas-agora-lk", "datapallas-agora-vw")));
		assertEquals(List.of("datapallas-agora-cs"), ComposeImages.builtOf(CONFIG, List.of("datapallas-agora-cs", "not-there")));
	}
}
