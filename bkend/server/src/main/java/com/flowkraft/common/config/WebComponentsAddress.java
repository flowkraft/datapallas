package com.flowkraft.common.config;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.attribute.BasicFileAttributes;
import java.nio.file.attribute.FileTime;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

import com.sourcekraft.documentburster.utils.Utils;

/**
 * The address the server's own pages load the web components by: {@code /rb-webcomponents/<file>?v=<hash>}.
 *
 * <p>The bundle has the same name in every version, and a cache in front of a server does not always keep to the
 * {@code no-cache} it is served with ({@link WebComponentsResourceConfig}): a CDN can hand a returning browser the
 * old script for hours after an upgrade, and the old script cannot read the new server's answers. The value after
 * {@code ?v=} is a short hash of the file's content, so it changes whenever the file does (a new version, a
 * republish, a dev rebuild) and stays while it does not. The server ignores the query when it serves the file.
 *
 * <p>Only the pages the server writes use it. The embed code users copy into their own pages keeps the plain
 * address: a {@code ?v=} pasted there would hold one version's address forever.
 *
 * <p>The hash is computed again only when the file's last-modified time or size changes. A file that is missing or
 * cannot be read gives the plain address: the page still loads, as before.
 */
public final class WebComponentsAddress {

	static final String BASE = "/rb-webcomponents/";

	private static final WebComponentsAddress SERVED = new WebComponentsAddress(
			() -> Paths.get(Utils.resolvePathAgainstPortableDir("tools/rb-webcomponents/")));

	private record Stamp(FileTime modified, long size, String hash) {
	}

	private final Supplier<Path> folder;
	private final Map<Path, Stamp> stamps = new ConcurrentHashMap<>();

	WebComponentsAddress(Supplier<Path> folder) {
		this.folder = folder;
	}

	/** The address of one of the served files, e.g. {@code of("rb-webcomponents.umd.js")}. */
	public static String of(String file) {
		return SERVED.address(file);
	}

	String address(String file) {
		String v = version(file);
		return BASE + file + (v.isEmpty() ? "" : "?v=" + v);
	}

	/** The first 12 hex digits of the file's SHA-256, or "" when the file cannot be read. */
	String version(String file) {
		try {
			Path path = folder.get().resolve(file).toAbsolutePath().normalize();
			BasicFileAttributes attrs = Files.readAttributes(path, BasicFileAttributes.class);
			if (!attrs.isRegularFile())
				return "";
			Stamp known = stamps.get(path);
			if (known != null && known.modified().equals(attrs.lastModifiedTime()) && known.size() == attrs.size())
				return known.hash();
			String hash = sha256Prefix(path);
			stamps.put(path, new Stamp(attrs.lastModifiedTime(), attrs.size(), hash));
			return hash;
		} catch (Exception e) {
			return "";
		}
	}

	private static String sha256Prefix(Path path) throws Exception {
		MessageDigest digest = MessageDigest.getInstance("SHA-256");
		try (InputStream in = Files.newInputStream(path)) {
			byte[] buffer = new byte[64 * 1024];
			for (int n; (n = in.read(buffer)) > 0;)
				digest.update(buffer, 0, n);
		}
		return HexFormat.of().formatHex(digest.digest()).substring(0, 12);
	}
}
