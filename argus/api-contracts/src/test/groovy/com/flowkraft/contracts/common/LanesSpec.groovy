package com.flowkraft.contracts.common

/**
 * The TypeScript and Python tests run inside the module's test run, against the same started server: each lane
 * runs exactly as {@code npm run test:<lane>} runs it by hand (src/test/run-lane.mjs).
 */
class LanesSpec extends StartedServerSpec {

	def "the #lane tests pass against the started server"() {
		given: "the started server's address, written to target/contract-server.json"
		assert StartedServer.ADDRESS_FILE.toFile().isFile()

		when: "the lane runs"
		LaneRun run = LaneRun.of(lane)

		then: "every test in it passes"
		assert run.exitValue == 0: "npm run test:${lane} failed (exit ${run.exitValue}):\n${run.output}"

		where:
		lane << ['typescript', 'python']
	}

	/** One lane's run: its exit value and everything it printed (also shown live in the build's log). */
	static class LaneRun {
		int exitValue
		String output

		@Override
		String toString() {
			"exit ${exitValue}"
		}

		static LaneRun of(String lane) {
			Process process = new ProcessBuilder('node', 'src/test/run-lane.mjs', lane)
					.directory(StartedServer.MODULE.toFile())
					.redirectErrorStream(true)
					.start()
			StringBuilder output = new StringBuilder()
			process.inputStream.eachLine('UTF-8') { line ->
				println line
				output.append(line).append('\n')
			}
			new LaneRun(exitValue: process.waitFor(), output: output.toString())
		}
	}
}
