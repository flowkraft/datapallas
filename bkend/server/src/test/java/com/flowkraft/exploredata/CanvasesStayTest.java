package com.flowkraft.exploredata;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.flowkraft.common.AppPaths;

/**
 * A person's canvases outlive the server that saved them: they are in the installation's {@code db}
 * folder, which docker-compose.yml keeps on the host and the desktop updater takes along (updater.ts).
 */
class CanvasesStayTest {

	private static final String STATE = "{\"widgets\":[{\"id\":\"w1\"}],\"parametersConfig\":{\"parameters\":[]}}";

	@TempDir
	Path installation;

	private String previousPortableDir;

	@BeforeEach
	void useTheInstallation() {
		previousPortableDir = AppPaths.PORTABLE_EXECUTABLE_DIR_PATH;
		AppPaths.PORTABLE_EXECUTABLE_DIR_PATH = installation.toString();
	}

	@AfterEach
	void forgetTheInstallation() {
		AppPaths.PORTABLE_EXECUTABLE_DIR_PATH = previousPortableDir;
	}

	@Test
	@DisplayName("Canvases are saved in the db folder, whole once saved, and nowhere else")
	void canvasesAreInTheDbFolder() throws Exception {
		new ExploreDataService().createCanvas(Map.of("name", "Sales", "state", STATE));

		assertTrue(Files.isRegularFile(installation.resolve("db/agora.db")));
		assertFalse(Files.exists(installation.resolve("db/agora.db-wal")),
				"every save is in the one file, so a copy of that file is a copy of the canvases");
		try (var top = Files.list(installation)) {
			assertEquals(List.of("db"), top.map(path -> path.getFileName().toString()).toList());
		}
	}

	@Test
	@DisplayName("A new server on the same folder shows the canvases, opens one and saves it")
	void aNewServerShowsTheSameCanvases() throws Exception {
		Object id = new ExploreDataService().createCanvas(Map.of("name", "Sales", "state", STATE)).get("id");

		ExploreDataService newServer = new ExploreDataService();
		assertEquals(List.of("Sales"), newServer.listCanvases().stream().map(canvas -> canvas.get("name")).toList());
		assertEquals(STATE, newServer.getCanvas(id.toString()).orElseThrow().get("state"));
		assertEquals("Sales by country",
				newServer.updateCanvas(id.toString(), Map.of("name", "Sales by country")).orElseThrow().get("name"));
	}

	@Test
	@DisplayName("An update that copies the file into a new installation brings the canvases with it")
	void aCopyOfTheFileBringsTheCanvases() throws Exception {
		new ExploreDataService().createCanvas(Map.of("name", "Sales", "state", STATE));

		Path newInstallation = Files.createDirectories(installation.resolve("new/DataPallas"));
		Files.createDirectories(newInstallation.resolve("db"));
		Files.copy(installation.resolve("db/agora.db"), newInstallation.resolve("db/agora.db"));
		AppPaths.PORTABLE_EXECUTABLE_DIR_PATH = newInstallation.toString();

		assertEquals(List.of("Sales"),
				new ExploreDataService().listCanvases().stream().map(canvas -> canvas.get("name")).toList());
	}
}
