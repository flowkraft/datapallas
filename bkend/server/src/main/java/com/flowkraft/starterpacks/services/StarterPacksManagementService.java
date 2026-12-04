package com.flowkraft.starterpacks.services;

import com.flowkraft.jobs.services.JobExecutionService;
import com.flowkraft.starterpacks.dtos.ExecuteCommandResponseDto;
import com.sourcekraft.documentburster.common.StartProgress;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;

import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Executes starter pack commands through {@link JobExecutionService#executeSync} (DocumentBurster.execute),
 * the server's one way into the engine and the code path of DataPallas.bat:
 *
 * MainProgram (picocli) → ServiceCommand.call() → CliJob.doService()
 *   → _createJobFile() (drives WebSocket progress tracking)
 *   → ServicesManager.execute() (runs Docker commands)
 *   → _deleteJobFile()
 *
 * The HTTP response answers "pending" at once; the command runs on a dedicated
 * thread pool, away from the reactor threads.
 */
@Service
public class StarterPacksManagementService {

    private static final Logger log = LoggerFactory.getLogger(StarterPacksManagementService.class);

    // Dedicated thread pool — commands block for minutes (docker compose up + wait for DB ready).
    // Must NOT run on reactor threads (they get interrupted → InterruptedException).
    private final ExecutorService executor = Executors.newCachedThreadPool(r -> {
        Thread t = new Thread(r, "starter-pack-cmd");
        t.setDaemon(true);
        return t;
    });

    @Autowired
    private JobExecutionService jobExecutionService;

    /**
     * The CLI arguments of a starter pack command, as DataPallas.bat would get them: the command split on
     * whitespace, under "system service" (where ServiceCommand lives) when the caller left that prefix out.
     */
    static String[] cliArgumentsOf(String command) {
        String cleanCommand = command.trim();
        if (!cleanCommand.toLowerCase(Locale.ROOT).startsWith("system service ")) {
            cleanCommand = "system service " + cleanCommand;
        }
        return cleanCommand.split("\\s+");
    }

    /**
     * Execute a starter pack command in the background and answer "pending" at once.
     *
     * The command string uses the same format as the CLI:
     *   "system service database start northwind postgres 5432"
     *
     * If the "system service" prefix is missing, it's prepended automatically.
     */
    public Mono<ExecuteCommandResponseDto> executeCommand(String command) {
        log.info("Executing command: {}", command);

        if (command.trim().isEmpty()) {
            return Mono.just(new ExecuteCommandResponseDto("Error: empty command.", "error"));
        }

        final String[] args = cliArgumentsOf(command);
        final String cmd = command;

        // Async: returns immediately with "pending" for long-running commands (docker compose).
        // The frontend polls /system/services/status for actual state.
        // A start also gets a progress id: the line next to its Starting button follows what Docker is
        // doing through GET /system/services/progress.
        final String progressId = args.length > 3 && "start".equalsIgnoreCase(args[3])
                ? StartProgress.begin("Asking Docker to start")
                : null;
        executor.submit(() -> StartProgress.within(progressId, () -> {
            try {
                int exitCode = jobExecutionService.executeSync(args);
                if (exitCode == 0) {
                    log.info("Command completed: {}", cmd);
                } else {
                    // The engine has already said why when it knew (the first failure stays)
                    log.error("Command failed with exit code {}: {}", exitCode, cmd);
                    StartProgress.fail("Failed: the command ended with exit code " + exitCode);
                }
            } catch (Throwable e) {
                log.error("Command failed: {}", e.getMessage(), e);
                StartProgress.fail(e);
            }
        }));

        ExecuteCommandResponseDto response = new ExecuteCommandResponseDto("Executing: " + cmd, "pending");
        response.setProgressId(progressId);
        return Mono.just(response);
    }
}
