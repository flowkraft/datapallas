package com.flowkraft;

import java.util.Map;

import org.springframework.boot.ExitCodeGenerator;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
@ComponentScan(basePackages = "com.flowkraft")
public class ServerApplication implements ExitCodeGenerator {

    private static int exitCode;

    public static void main(String[] args) {

        // SERVE_WEB is the SINGLE source of truth
        // Check BOTH: JVM property -DSERVE_WEB=true (for Maven spring-boot:run) 
        // AND environment variable (for .bat/.sh scripts)
        // This works 100% reliably across all platforms
        String serveWebProp = System.getProperty("SERVE_WEB");
        String serveWebEnv = System.getenv("SERVE_WEB");
        boolean serveWeb = "true".equalsIgnoreCase(serveWebProp) || "true".equalsIgnoreCase(serveWebEnv);

        SpringApplicationBuilder appBuilder = new SpringApplicationBuilder(ServerApplication.class);
        final long pid = getPid();

        if (!serveWeb) {
            System.out.println("Started ServerApplication with PID " + pid + " serveWeb=false");
            appBuilder.web(WebApplicationType.NONE);
            exitCode = SpringApplication.exit(appBuilder.run(args));
        } else {
            appBuilder.web(WebApplicationType.SERVLET);
            // The server is the one process that writes the learners' working copies of the DataZeus
            // datasets (DuckDB lets one process hold a file read-write); every other keeps the shipped files.
            com.sourcekraft.documentburster.common.db.DatazeusDatasets.useWorkingCopies(true);
            appBuilder.properties(listenDefaults(
                    System.getProperty("ELECTRON_PID", System.getenv("ELECTRON_PID"))));
            appBuilder.listeners(event -> {
                if (event instanceof org.springframework.boot.context.event.ApplicationReadyEvent) {
                    System.out.println("Started ServerApplication with PID " + pid + " serveWeb=true");
                    // The Agora's background setup (its agents, Code Server, voice) belongs to the server that
                    // started it: one the last server left unfinished (closed meanwhile) is finished now, in the
                    // background, if the Agora runs without some of its services, with the switches of the start
                    // that began it (--build, --no-cache, --full), kept in the setup's state file
                    Thread agoraSetup = new Thread(
                            com.sourcekraft.documentburster.common.ServicesManager::finishTheAgorasBackgroundSetupAfterAServerRestart,
                            "agora-background-setup-after-server-start");
                    agoraSetup.setDaemon(true);
                    agoraSetup.start();
                }
            });
            appBuilder.run(args);
        }

        // Deliberately NOT disabling spring.devtools.restart here. DevTools is declared
        // <optional>/<runtime>, and the Spring Boot Maven plugin leaves it out of the packaged
        // rb-server.jar, so in a shipped DataPallas it is not on the classpath at all and there
        // is nothing to switch off. The only thing the old line did was kill the dev restart
        // loop: with it gone, a recompiled class under bkend/server/target/classes restarts the
        // context in a few seconds instead of needing a full rebuild of the dev server.
    }

    /**
     * Where the web server listens unless told otherwise.
     *
     * <p>The desktop shell starts this backend with ELECTRON_PID (it ends when the shell does). That
     * backend serves the shell's window and the containers on the same computer, which reach it through
     * host.docker.internal (Docker Desktop hands those connections to the computer's loopback), so it
     * listens on 127.0.0.1 and other machines on the network get no answer. A backend started any other
     * way (the Server zip, the Docker image) keeps listening on every interface.
     *
     * <p>These are Spring's default properties, the lowest precedence there is: {@code server.address}
     * set anywhere else wins, e.g. {@code server.address=0.0.0.0} in
     * {@code <install>/config/application.properties} opens the desktop to the network again (and is
     * what a Linux machine needs whose containers reach the host through plain Docker's bridge).
     */
    static Map<String, Object> listenDefaults(String electronPid) {
        return electronPid == null || electronPid.isBlank() ? Map.of() : Map.of("server.address", "127.0.0.1");
    }

    private static long getPid() {
        try {
            return ProcessHandle.current().pid();
        } catch (Throwable t) {
            return -1;
        }
    }

    @Override
    public int getExitCode() {
        return exitCode;
    }
}