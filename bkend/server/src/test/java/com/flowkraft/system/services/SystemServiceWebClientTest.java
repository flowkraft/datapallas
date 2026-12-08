package com.flowkraft.system.services;

import static org.junit.jupiter.api.Assertions.assertSame;

import java.time.Duration;

import org.junit.jupiter.api.Test;

import io.netty.resolver.DefaultAddressResolverGroup;

/** The HTTP client this server checks URLs and reads the blog feed with. */
class SystemServiceWebClientTest {

	@Test
	void namesAreLookedUpByTheJvmSoTheClientKeepsNoUdpSocketOpen() {
		// given: Reactor Netty's own DNS resolver would keep one UDP socket per CPU core open for the server's life,
		// each on a port from the system's ephemeral range (48 on a 48-core machine, one of them on the e2e LiveKit
		// range, 2026-12-08)

		// when
		var resolver = SystemService.httpClientTimingOutAfter(Duration.ofSeconds(5)).configuration().resolver();

		// then
		assertSame(DefaultAddressResolverGroup.INSTANCE, resolver);
	}
}
