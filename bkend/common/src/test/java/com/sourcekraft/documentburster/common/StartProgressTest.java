package com.sourcekraft.documentburster.common;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeoutException;

import org.junit.jupiter.api.Test;
import org.zeroturnaround.exec.stream.LogOutputStream;

/**
 * The line next to a Starting button: real Docker Compose / BuildKit output lines (taken from an Agora
 * start) in, short texts out; how a run keeps its text and time; and how a start that broke says so and why.
 */
public class StartProgressTest {

	@Test
	public void buildStepsBecomeShortTexts() {
		StartProgress.Condenser c = new StartProgress.Condenser();
		assertEquals("Building datapallas-agora-fe: step 1 of 5, getting the base image node:22-alpine",
				c.next("#7 [datapallas-agora-fe 1/5] FROM docker.io/library/node:22-alpine"));
		assertEquals("Building datapallas-agora-cs: step 1 of 19, getting the base image mcr.microsoft.com/playwright:v1.58.0-noble",
				c.next("#9 [datapallas-agora-cs  1/19] FROM mcr.microsoft.com/playwright:v1.58.0-noble@sha256:35c7d48b4ccaf3aca5018f5f1bf7f50c7da7d"));
		assertEquals("Building datapallas-agora-fe: step 3 of 14, creating the app user",
				c.next("#12 [datapallas-agora-fe runner  3/14] RUN addgroup --system --gid 1001 nodejs"));
		assertEquals("Building datapallas-agora-kp: step 2 of 5, installing system packages",
				c.next("#14 [datapallas-agora-kp 2/5] RUN apk add --no-cache openssl libcap-utils  && setcap cap_net_bind_service=+ep \"$(readlink -f /usr/local/bin/node)\""));
		assertEquals("Building datapallas-agora-fe: step 5 of 5, installing npm packages",
				c.next("#30 [datapallas-agora-fe deps 5/5] RUN --mount=type=cache,target=/root/.npm,sharing=locked npm install --legacy-peer-deps"));
		assertEquals("Building datapallas-agora-ch2db: step 6 of 7, installing Python packages",
				c.next("#41 [datapallas-agora-ch2db 6/7] RUN python -m pip install --no-cache-dir --upgrade pip     && python -m pip install --no-cache-dir -r requirements.txt"));
		assertEquals("Building datapallas-agora-fe: step 8 of 8, building the app",
				c.next("#60 [datapallas-agora-fe builder 8/8] RUN npm run build"));
		assertEquals("Building datapallas-agora-vw: step 5 of 8, copying files", c.next("#33 [datapallas-agora-vw 5/8] COPY package.json ./"));
		assertNull(c.next("#20 [datapallas-agora-kp 3/5] WORKDIR /app"));
	}

	@Test
	public void runStepsSayWhatTheyMostlyDo() {
		assertEquals("installing system packages", StartProgress.Condenser.run(
				"set -eux;     apt-get update;     apt-get install -y --no-install-recommends       ripgrep git"));
		assertEquals("installing npm packages", StartProgress.Condenser.run(
				"set -eux;     npm install --global \"agent-browser@0.45.0\";     agent-browser install --with-deps"));
		assertEquals("downloading piper_linux_x86_64.tar.gz", StartProgress.Condenser.run(
				"curl -fsSL https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_linux_x86_64.tar.gz | tar -xz -C /opt"));
		assertEquals("downloading apache-maven-3.9.9-bin.tar.gz", StartProgress.Condenser.run(
				"wget https://archive.apache.org/dist/maven/maven-3/3.9.9/binaries/apache-maven-3.9.9-bin.tar.gz -P /tmp && tar xf /tmp/apache-maven-3.9.9-bin.tar.gz -C /opt"));
		assertEquals("installing from code-server.dev",
				StartProgress.Condenser.run("curl -fsSL https://code-server.dev/install.sh | sh"));
		assertEquals("running db:push", StartProgress.Condenser.run("npm run db:push"));
		assertEquals("preparing folders and files", StartProgress.Condenser.run(
				"set -eux;     chmod 755 /patches; chmod 644 /patches/*; chmod 755 /patches/*.sh;     sh /patches/apply.sh"));
		assertEquals("writing files", StartProgress.Condenser.run(
				"printf '%s\\n' '#!/bin/sh'     'for try in 1 2 3 4 5; do'     '  code-server --install-extension \"$@\" && exit 0'"));
		assertEquals("running install-ext Anthropic.claude-code",
				StartProgress.Condenser.run("install-ext Anthropic.claude-code"));
		assertEquals("running make", StartProgress.Condenser.run("cd /app && make"));
	}

	@Test
	public void outputOfALongStepBringsItsTextBack() {
		StartProgress.Condenser c = new StartProgress.Condenser();
		String npm = c.next("#30 [datapallas-agora-fe deps 5/5] RUN npm install --legacy-peer-deps");
		String apt = c.next("#63 [datapallas-agora-ch2db 2/7] RUN apt-get update && apt-get install -y openjdk-21-jre-headless");
		assertEquals(apt, c.next("#63 48.70 Creating user 'systemd-network' (systemd Network Management) with UID 998 and GID 998."));
		assertEquals(npm, c.next("#30 112.4 added 1214 packages in 1m"));
		assertNull(c.next("#30 DONE 115.2s"));
		assertNull(c.next("#30 CACHED"));
		assertNull(c.next("#99 12.3 a step never announced"));
	}

	@Test
	public void composeLinesBecomeShortTexts() {
		StartProgress.Condenser c = new StartProgress.Condenser();
		assertEquals("Building datapallas-agora-ch2db", c.next(" Image datapallas-agora-ch2db Building "));
		assertNull(c.next(" Image datapallas-agora-ch2db Built "));
		assertEquals("Building datapallas-agora-kp: saving the image", c.next("#70 [datapallas-agora-kp] exporting to image"));
		assertEquals("Building datapallas-agora-kp: saving the image", c.next("#70 exporting layers 2.1s done"));
		assertNull(c.next("#71 [datapallas-agora-kp] resolving provenance for metadata file"));
		assertEquals("Building datapallas-agora-ch2db: reading the source files", c.next("#4 [datapallas-agora-ch2db internal] load build context"));
		assertEquals("Building datapallas-agora-ch2db: checking the base image python:3.11-slim",
				c.next("#3 [datapallas-agora-ch2db internal] load metadata for docker.io/library/python:3.11-slim"));
		assertNull(c.next("#1 [internal] load local bake definitions"));
		assertNull(c.next("#2 [datapallas-agora-ch2db internal] load .dockerignore"));
		assertNull(c.next(" Network datapallas-agora_agora-network Creating "));
		assertEquals("Creating container datapallas-agora-ch2db", c.next(" Container datapallas-agora-ch2db Creating "));
		assertEquals("Starting container datapallas-agora-ch2db", c.next(" Container datapallas-agora-ch2db Started "));
		assertEquals("Waiting for datapallas-agora-cs to be ready",
				c.next(" Container datapallas-agora-cs Waiting "));
		assertEquals("datapallas-agora-cs is ready", c.next(" Container datapallas-agora-cs Healthy "));
		assertEquals("Removing container datapallas-agora-fe", c.next(" Container datapallas-agora-fe Removed "));
		assertEquals("Building datapallas-agora-lc",
				c.next("\u001B[2K\u001B[1G Image datapallas-agora-lc Building "));
		assertEquals("Building datapallas-agora-cs", c.next("[2K[1G Image datapallas-agora-cs Building "));
		assertNull(c.next("npm warn deprecated inflight@1.0.6"));
		assertNull(c.next(""));
		assertNull(c.next(null));
	}

	@Test
	public void imagePullsSayWhichImage() {
		StartProgress.Condenser c = new StartProgress.Condenser();
		assertNull(c.next("3f4ca61aafcd Downloading [==>   ]  1.2MB/30MB"));
		assertEquals("Downloading the image postgres:16", c.next(" Image docker.io/library/postgres:16 Pulling "));
		assertEquals("Downloading the image postgres:16", c.next(" 3f4ca61aafcd Downloading [==>   ]  1.2MB/30MB"));
		assertEquals("Unpacking the image postgres:16", c.next(" 3f4ca61aafcd Extracting [=====>  ]  20MB/30MB"));
		assertEquals("Downloading the image redis", c.next(" redis Pulling"));
	}

	@Test
	public void aTextKeepsTheMomentItWasFirstSeen() {
		StartProgress.Run run = new StartProgress.Run(1_000);
		run.say("Getting ready", 1_000);
		run.line("#30 [datapallas-agora-fe deps 5/5] RUN npm install", 2_000);
		run.line("#63 [datapallas-agora-ch2db 2/7] RUN apt-get update", 3_000);
		run.line("#30 40.1 added 12 packages", 50_000);
		Map<String, Object> v = run.view(52_000);
		assertEquals("Building datapallas-agora-fe: step 5 of 5, installing npm packages", v.get("text"));
		assertEquals(50_000L, v.get("ageMs"));
		run.line("#30 DONE 49.0s", 53_000);
		assertEquals("Building datapallas-agora-fe: step 5 of 5, installing npm packages", run.view(53_000).get("text"));
		assertEquals(false, run.view(53_000).get("done"));
	}

	@Test
	public void theFirstFailureStays() {
		StartProgress.Run run = new StartProgress.Run(0);
		run.say("Starting container x", 0);
		run.fail("Failed to start (exit code 1)", 10);
		run.say("Removing container x", 20);
		run.fail("Failed: something else", 30);
		assertEquals("Failed to start (exit code 1)", run.view(40).get("text"));
	}

	@Test
	public void theRunBoundToTheThreadGetsTheLines() throws Exception {
		String id = StartProgress.begin("Asking Docker to start");
		assertEquals("Asking Docker to start", StartProgress.of(List.of(id)).get(id).get("text"));
		StartProgress.within(id, () -> {
			try (LogOutputStream out = StartProgress.lines(null)) {
				out.write(" Container flowkraft-x Starting \n".getBytes(StandardCharsets.UTF_8));
			} catch (Exception e) {
				throw new RuntimeException(e);
			}
		});
		Map<String, Object> v = StartProgress.of(List.of(id, "unknown")).get(id);
		assertEquals("Starting container flowkraft-x", v.get("text"));
		assertEquals(true, v.get("done"));
		assertTrue(!StartProgress.of(List.of("unknown")).containsKey("unknown"));

		try (LogOutputStream outside = StartProgress.lines(null)) {
			outside.write(" Container flowkraft-y Starting \n".getBytes(StandardCharsets.UTF_8));
		}
		StartProgress.say("nobody hears this");
		assertEquals("Starting container flowkraft-x", StartProgress.of(List.of(id)).get(id).get("text"));
	}

	@Test
	public void aRunThatBrokeSaysSoAndWhy() {
		String id = StartProgress.begin("Asking Docker to start");
		StartProgress.within(id, () -> {
			StartProgress.say("Waiting for the database to accept connections");
			// how Failsafe gives up: a wrapper made from its cause alone
			StartProgress.fail(new RuntimeException(new IOException("Port 5432 is not open.")));
			StartProgress.say("Removing container x");
		});
		Map<String, Object> v = StartProgress.of(List.of(id)).get(id);
		assertEquals("Failed: Port 5432 is not open.", v.get("text"));
		assertEquals(true, v.get("failed"));
		assertEquals(true, v.get("done"));

		String fine = StartProgress.begin("Asking Docker to start");
		StartProgress.within(fine, () -> StartProgress.say("Containers are up, waiting for the app to answer"));
		assertEquals(false, StartProgress.of(List.of(fine)).get(fine).get("failed"));
	}

	@Test
	public void aStartThatFirstDownloadsOrBuildsImagesSaysSoAndOneThatDoesNotSaysNothing() {
		String building = StartProgress.begin("Asking Docker to start");
		StartProgress.within(building, () -> {
			StartProgress.downloadsOrBuildsImages();
			StartProgress.say("Building datapallas-agora-ch2db: step 2 of 7, installing system packages");
		});
		assertEquals(true, StartProgress.of(List.of(building)).get(building).get("downloadsOrBuildsImages"));

		String quick = StartProgress.begin("Asking Docker to start");
		StartProgress.within(quick, () -> StartProgress.say("Containers are up, waiting for the app to answer"));
		assertEquals(false, StartProgress.of(List.of(quick)).get(quick).get("downloadsOrBuildsImages"));

		// Outside a run it changes nothing
		StartProgress.downloadsOrBuildsImages();
		assertEquals(false, StartProgress.of(List.of(quick)).get(quick).get("downloadsOrBuildsImages"));
	}

	@Test
	public void theReasonIsShortAndInTheExceptionsOwnWords() {
		assertEquals("Cannot run program \"docker\": error=2, No such file or directory",
				StartProgress.reason(new IOException("Cannot run program \"docker\": error=2, No such file or directory",
						new IOException("error=2, No such file or directory"))));
		// zt-exec's timeout message holds the whole command and all it printed
		assertEquals("Docker did not finish in time", StartProgress.reason(new TimeoutException(
				"Timed out waiting for Process[pid=55, exitValue=\"not exited\"] to finish, timeout: 7200 seconds, "
						+ "executed command [docker, compose, up, -d], output was 52113 bytes:\n#1 [internal] load")));
		assertEquals("Docker did not finish in time",
				StartProgress.reason(new RuntimeException(new TimeoutException("x"))));
		assertEquals("first line", StartProgress.reason(new IllegalStateException("  first line\n\tat the second")));
		assertEquals("IllegalStateException", StartProgress.reason(new IllegalStateException()));
		String cut = StartProgress.reason(new RuntimeException("x".repeat(500)));
		assertEquals(200, cut.length());
		assertTrue(cut.endsWith("…"));
	}

	@Test
	public void aStartWithAMistypedPackOrFamilyFailsAtOnce() {
		String[][] typos = { { "database start cach redis", "Failed: Unknown pack name 'cach' in family 'database'." },
				{ "databse start cache redis", "Failed: Unknown family or command: databse" } };
		for (String[] typo : typos) {
			String id = StartProgress.begin("Asking Docker to start");
			StartProgress.within(id, () -> {
				try {
					assertEquals("error", ServicesManager.execute(typo[0]).status);
				} catch (Exception e) {
					throw new RuntimeException(e);
				}
			});
			Map<String, Object> v = StartProgress.of(List.of(id)).get(id);
			assertEquals(typo[1], v.get("text"));
			assertEquals(true, v.get("failed"));
		}
	}
}
