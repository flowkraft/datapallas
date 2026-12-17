package com.flowkraft.common.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Instant;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * The address the server's pages load the web components by changes when the file changes, and only then.
 *
 * <p>On 2026-12-17 a browser that had visited the public demo before an upgrade kept the old bundle from a cache in
 * front of the server, and drew the new server's filters and tables wrong. A page that names the bundle by a hash of
 * its content cannot be paired with an old copy.
 */
class WebComponentsAddressTest {

	@TempDir
	Path folder;

	private WebComponentsAddress addresses() {
		return new WebComponentsAddress(() -> folder);
	}

	private Path write(String name, String content, Instant modified) throws Exception {
		Path file = folder.resolve(name);
		Files.writeString(file, content, StandardCharsets.UTF_8);
		Files.setLastModifiedTime(file, FileTime.from(modified));
		return file;
	}

	@Test
	void theAddressCarriesAShortHashOfTheFile() throws Exception {
		write("rb-webcomponents.umd.js", "bundle of 16.8.0", Instant.parse("2026-12-17T10:00:00Z"));

		String address = addresses().address("rb-webcomponents.umd.js");

		assertTrue(address.matches("/rb-webcomponents/rb-webcomponents\\.umd\\.js\\?v=[0-9a-f]{12}"), address);
	}

	@Test
	void theSameFileKeepsItsAddress() throws Exception {
		write("rb-webcomponents.umd.js", "bundle of 16.8.0", Instant.parse("2026-12-17T10:00:00Z"));
		WebComponentsAddress addresses = addresses();

		String first = addresses.address("rb-webcomponents.umd.js");

		assertEquals(first, addresses.address("rb-webcomponents.umd.js"), "asked again: the same address");
		assertEquals(first, addresses().address("rb-webcomponents.umd.js"),
				"after a restart: the same address, so a browser's copy is still good");
	}

	@Test
	void aChangedFileGetsANewAddress() throws Exception {
		write("rb-webcomponents.umd.js", "bundle of 16.7.6", Instant.parse("2026-12-15T10:00:00Z"));
		WebComponentsAddress addresses = addresses();
		String before = addresses.address("rb-webcomponents.umd.js");

		// an upgrade, a republish of the same version, or a dev rebuild: the same name, other content
		write("rb-webcomponents.umd.js", "bundle of 16.8.0, rebuilt", Instant.parse("2026-12-17T10:00:00Z"));

		assertNotEquals(before, addresses.address("rb-webcomponents.umd.js"),
				"the running server sees the new file and names it by a new address");
	}

	@Test
	void eachFileHasItsOwnHash() throws Exception {
		write("rb-webcomponents.umd.js", "the bundle", Instant.parse("2026-12-17T10:00:00Z"));
		write("themes.css", "the palettes", Instant.parse("2026-12-17T10:00:00Z"));
		WebComponentsAddress addresses = addresses();

		String bundle = addresses.address("rb-webcomponents.umd.js");
		String themes = addresses.address("themes.css");

		assertTrue(themes.startsWith("/rb-webcomponents/themes.css?v="), themes);
		assertNotEquals(bundle.substring(bundle.indexOf("?v=")), themes.substring(themes.indexOf("?v=")));
	}

	@Test
	void aMissingFileGivesThePlainAddress() {
		assertEquals("/rb-webcomponents/rb-webcomponents.umd.js", addresses().address("rb-webcomponents.umd.js"),
				"no file: the page still names the bundle, as before");
	}

	@Test
	void aMissingFolderGivesThePlainAddress() {
		WebComponentsAddress addresses = new WebComponentsAddress(() -> folder.resolve("not-there"));

		assertEquals("/rb-webcomponents/themes.css", addresses.address("themes.css"));
	}

	@Test
	void somethingThatIsNotAReadableFileGivesThePlainAddress() throws Exception {
		Files.createDirectory(folder.resolve("rb-webcomponents.umd.js"));
		WebComponentsAddress unresolvable = new WebComponentsAddress(() -> {
			throw new IllegalStateException("no installation folder");
		});

		assertEquals("/rb-webcomponents/rb-webcomponents.umd.js", addresses().address("rb-webcomponents.umd.js"),
				"a folder by that name is not a file");
		assertEquals("/rb-webcomponents/rb-webcomponents.umd.js", unresolvable.address("rb-webcomponents.umd.js"),
				"nothing that goes wrong while looking breaks the page");
	}
}
