package com.flowkraft.contracts.common

import org.junit.platform.launcher.LauncherSession
import org.junit.platform.launcher.LauncherSessionListener

/**
 * Stops the started server once the whole test run has ended, also when a test failed (registered in
 * META-INF/services). The server starts with the first spec that needs it: {@link StartedServer#context()}.
 */
class StopServerAfterRun implements LauncherSessionListener {

	@Override
	void launcherSessionClosed(LauncherSession session) {
		StartedServer.stop()
	}
}
