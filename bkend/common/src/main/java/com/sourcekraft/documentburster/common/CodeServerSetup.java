package com.sourcekraft.documentburster.common;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.zeroturnaround.exec.ProcessExecutor;
import org.zeroturnaround.exec.StartedProcess;
import org.zeroturnaround.exec.stream.LogOutputStream;

import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * code-server, the Agora's editor, set up in the background: the Agora opens without waiting for it. Right after the
 * Agora's service is up, its start runs {@code docker compose up -d datapallas-agora-cs} on its own thread (Compose downloads
 * or builds the image first when it is missing: the first start, an upgrade, which takes minutes). How it goes is written to
 * {@value #STATE_FILE} in the Agora's folder, which the Agora reads (mounted at /agora) to say why its links to the
 * Code Server wait, and why they stop waiting when the setup failed:
 * {@code {"state": "setting-up" | "started" | "failed", "downloadsOrBuildsImage": true | false, "reason": "..."}}.
 *
 * <p>Stopping the Agora ends a setup still going ({@link #stop}) before its {@code docker compose down}, so no
 * code-server comes up after the Agora is down.
 *
 * <p>A setup belongs to the server that started it. A server that starts while the Agora runs without code-server
 * (the last one was closed before its setup ended) sets it up again
 * ({@link ServicesManager#setUpCodeServerIfTheAgoraRunsWithoutIt}).
 */
final class CodeServerSetup {

	/** The Agora's own service: its start is what sets code-server up. */
	static final String AGORA_SERVICE = "datapallas-agora-fe";
	static final String SERVICE = "datapallas-agora-cs";
	static final String STATE_FILE = ".code-server-setup.json";

	private static final Logger log = LoggerFactory.getLogger(CodeServerSetup.class);
	private static final ObjectMapper JSON = new ObjectMapper();
	private static final Map<Path, StartedProcess> RUNNING = new ConcurrentHashMap<>();

	private CodeServerSetup() {
	}

	/**
	 * Runs {@code command} (the {@code docker compose ... up -d datapallas-agora-cs}) in {@code folder} on its own thread and
	 * writes how it goes into the folder's {@value #STATE_FILE}; returns at once. A setup of the same folder still
	 * going is ended first. downloadsOrBuildsImage: the image is missing (or a rebuild was asked for), so it takes minutes.
	 */
	static void start(Path folder, List<String> command, Map<String, String> env, boolean downloadsOrBuildsImage) {
		Path key = folder.toAbsolutePath().normalize();
		end(key);
		write(key, state("setting-up", downloadsOrBuildsImage, null));
		// docker compose writes its progress and its errors to stderr: why it failed is stderr's last line (stdout's
		// only when stderr said nothing). Each stream keeps its own, as the two are read by threads of their own.
		AtomicReference<String> lastOut = new AtomicReference<>("");
		AtomicReference<String> lastErr = new AtomicReference<>("");
		try {
			StartedProcess started = new ProcessExecutor().command(command).directory(key.toFile()).environment(env)
					.redirectOutput(lines(lastOut)).redirectError(lines(lastErr)).start();
			RUNNING.put(key, started);
			Thread waiter = new Thread(() -> {
				try {
					int exit = started.getFuture().get().getExitValue();
					if (RUNNING.remove(key, started)) {
						if (exit == 0) {
							log.info("code-server is up in {}", key);
							write(key, state("started", downloadsOrBuildsImage, null));
						} else {
							String why = lastErr.get().isEmpty() ? lastOut.get() : lastErr.get();
							log.error("Could not set up code-server in {} (exit code {}): {}", key, exit, why);
							write(key, state("failed", downloadsOrBuildsImage, reason(exit, why)));
						}
					}
				} catch (Exception e) {
					if (RUNNING.remove(key, started)) {
						log.error("Could not set up code-server in {}: {}", key, e.toString());
						write(key, state("failed", downloadsOrBuildsImage, StartProgress.reason(e)));
					}
				}
			}, "code-server-setup");
			waiter.setDaemon(true);
			waiter.start();
		} catch (Exception e) {
			log.error("Could not start setting up code-server in {}: {}", key, e.toString());
			write(key, state("failed", downloadsOrBuildsImage, StartProgress.reason(e)));
		}
	}

	/**
	 * From the lines of {@code docker compose ps --status running --services} (Compose's warnings may come with them):
	 * the Agora runs and code-server does not.
	 */
	static boolean agoraRunsWithoutCodeServer(List<String> runningServices) {
		boolean agora = false;
		boolean codeServer = false;
		for (String line : runningServices) {
			String service = line.trim();
			agora |= AGORA_SERVICE.equals(service);
			codeServer |= SERVICE.equals(service);
		}
		return agora && !codeServer;
	}

	/** One stream of the setup's output (stdout and stderr each need their own): logged, its last line kept. */
	private static LogOutputStream lines(AtomicReference<String> lastLine) {
		return new LogOutputStream() {
			@Override
			protected void processLine(String line) {
				log.info("[code-server setup] {}", line);
				String plain = line.replaceAll("\u001B\\[[0-9;?]*[A-Za-z]", "").strip();
				if (!plain.isEmpty()) {
					lastLine.set(plain);
				}
			}
		};
	}

	/** Ends a setup of the folder still going and forgets how the last one went (the Agora stops). */
	static void stop(Path folder) {
		Path key = folder.toAbsolutePath().normalize();
		end(key);
		try {
			Files.deleteIfExists(key.resolve(STATE_FILE));
		} catch (Exception e) {
			log.warn("Could not remove {} in {}: {}", STATE_FILE, key, e.toString());
		}
	}

	private static void end(Path key) {
		StartedProcess running = RUNNING.remove(key);
		if (running == null || !running.getProcess().isAlive()) {
			return;
		}
		log.info("Ending the code-server setup still going in {}", key);
		running.getProcess().destroy();
		try {
			if (!running.getProcess().waitFor(30, TimeUnit.SECONDS)) {
				running.getProcess().destroyForcibly();
			}
		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();
		}
	}

	/** Why a setup failed, for the Agora's page: Docker's last line, at most 200 characters, with the exit code. */
	static String reason(int exit, String lastLine) {
		String why = lastLine == null ? "" : lastLine.strip();
		if (why.length() > 200) {
			why = why.substring(0, 199) + "…";
		}
		return why.isEmpty() ? "docker compose ended with exit code " + exit
				: why + " (docker compose ended with exit code " + exit + ")";
	}

	static Map<String, Object> state(String state, boolean downloadsOrBuildsImage, String reason) {
		Map<String, Object> v = new LinkedHashMap<>();
		v.put("state", state);
		v.put("downloadsOrBuildsImage", downloadsOrBuildsImage);
		if (reason != null) {
			v.put("reason", reason);
		}
		return v;
	}

	/** Written whole or not at all: the Agora reads it at any moment. */
	private static void write(Path folder, Map<String, Object> state) {
		try {
			Path tmp = folder.resolve(STATE_FILE + ".tmp");
			Files.write(tmp, JSON.writeValueAsString(state).getBytes(StandardCharsets.UTF_8));
			Files.move(tmp, folder.resolve(STATE_FILE), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
		} catch (Exception e) {
			log.warn("Could not write {} in {}: {}", STATE_FILE, folder, e.toString());
		}
	}
}
