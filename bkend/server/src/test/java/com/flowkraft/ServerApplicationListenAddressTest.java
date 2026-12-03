package com.flowkraft;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Configuration;

/**
 * The backend the desktop shell starts listens on the loopback; any other start listens where it always
 * did; and a server.address set by the owner of the installation always wins.
 */
class ServerApplicationListenAddressTest {

	@Configuration
	static class Nothing {
	}

	@Test
	void theDesktopShellsBackendListensOnTheLoopback() {
		assertEquals(Map.of("server.address", "127.0.0.1"), ServerApplication.listenDefaults("4242"));
	}

	@Test
	void anyOtherStartKeepsEveryInterface() {
		assertTrue(ServerApplication.listenDefaults(null).isEmpty(), "the Server zip and the Docker image");
		assertTrue(ServerApplication.listenDefaults("  ").isEmpty());
	}

	@Test
	void theLoopbackIsOnlyADefault() {
		assertEquals("127.0.0.1", addressSeenBySpring("4242"));
		assertEquals("0.0.0.0", addressSeenBySpring("4242", "--server.address=0.0.0.0"),
				"server.address given anywhere else opens it again");
		assertNull(addressSeenBySpring(null), "no desktop shell: nothing set, Spring's every-interface default");
	}

	private static String addressSeenBySpring(String electronPid, String... args) {
		try (ConfigurableApplicationContext context = new SpringApplicationBuilder(Nothing.class)
				.web(WebApplicationType.NONE).logStartupInfo(false)
				.properties(ServerApplication.listenDefaults(electronPid)).run(args)) {
			return context.getEnvironment().getProperty("server.address");
		}
	}
}
