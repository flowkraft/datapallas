package com.flowkraft.contracts.common

import org.springframework.context.ConfigurableApplicationContext

import spock.lang.Shared
import spock.lang.Specification

/** A spec whose contracts are checked against the started DataPallas server ({@link StartedServer}). */
abstract class StartedServerSpec extends Specification {

	@Shared
	ConfigurableApplicationContext server = StartedServer.context()

	@Shared
	String baseUrl = StartedServer.baseUrl()
}
