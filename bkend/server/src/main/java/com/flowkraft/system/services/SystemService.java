package com.flowkraft.system.services;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.net.URI;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

import java.nio.charset.StandardCharsets;
import java.nio.file.AccessDeniedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;

import org.apache.commons.io.FileUtils;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.reactive.ReactorClientHttpConnector;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.web.reactive.function.client.WebClient;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.dataformat.xml.XmlMapper;
import com.flowkraft.common.AppPaths;
import com.flowkraft.system.dtos.FindCriteriaDto;
import com.flowkraft.system.models.SystemInfo;
import com.sourcekraft.documentburster.common.db.ContainerAddresses;
import com.sourcekraft.documentburster.common.settings.Settings;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterSettingsInternal;
import com.sourcekraft.documentburster.utils.LicenseUtils;
import com.sourcekraft.documentburster.utils.Utils;


import io.netty.channel.ChannelOption;
import io.netty.resolver.DefaultAddressResolverGroup;
import jakarta.xml.bind.JAXBContext;
import jakarta.xml.bind.Marshaller;
import jakarta.xml.bind.Unmarshaller;
import reactor.core.publisher.Mono;
import reactor.netty.http.client.HttpClient;

@Service
public class SystemService {

	private static final Logger log = LoggerFactory.getLogger(SystemService.class);

	@Autowired
	private FileSystemService fileSystemService;

	@Autowired
	private DockerService dockerService;

	/**
	 * Custom-app discovery: list every _apps/flowkraft/xx-custom/[_examples/]<id>/_custom/app.json manifest.
	 * The manifest shape mirrors the frontend ManagedApp interface and is returned
	 * verbatim, except that a "custom-app" tag is guaranteed on every app so the
	 * Apps Manager tag filter (and the "View Custom Apps" link + Custom App badge)
	 * can group them.
	 */
	public List<Map<String, Object>> listCustomAppManifests() {
		List<Map<String, Object>> manifests = new ArrayList<>();
		// Utils.getCustomAppDirs(): the shipped examples (_apps/flowkraft/xx-custom/_examples/<id>) first, then the
		// user's own apps (_apps/flowkraft/xx-custom/<id>).
		ObjectMapper mapper = new ObjectMapper();
		for (File appDir : Utils.getCustomAppDirs()) {
			File manifestFile = new File(new File(appDir, "_custom"), "app.json");
			if (!manifestFile.isFile())
				continue;
			try {
				Map<String, Object> manifest = mapper.readValue(manifestFile,
						new TypeReference<Map<String, Object>>() {
						});
				List<Object> tags = new ArrayList<>();
				if (manifest.get("tags") instanceof List)
					tags.addAll((List<?>) manifest.get("tags"));
				if (!tags.contains("custom-app"))
					tags.add("custom-app");
				manifest.put("tags", tags);
				manifests.add(manifest);
			} catch (Exception e) {
				log.warn("Skipping unparseable custom app manifest {}: {}", manifestFile, e.getMessage());
			}
		}
		return manifests;
	}

	public SystemInfo getSystemInfo() throws Exception {
		// Ensure Docker cache is fresh before returning status to the caller.
		dockerService.refreshDockerIfStale(false, false);

		SystemInfo info = new SystemInfo();
		info.osName = System.getProperty("os.name");
		info.osVersion = System.getProperty("os.version");
		info.userName = System.getProperty("user.name");
		info.osArch = System.getProperty("os.arch");
		info.product = "DataPallas";

		List<String> matching = new ArrayList<String>();

		matching.add("startServer.*");
		Optional<Boolean> files = Optional.of(true);
		Optional<Boolean> directories = Optional.of(false);
		Optional<Boolean> recursive = Optional.of(false);
		Optional<Boolean> ignoreCase = Optional.of(false);

		FindCriteriaDto criteria = new FindCriteriaDto(matching, files.orElse(null),
				directories.orElse(null),
				recursive.orElse(null),
				ignoreCase.orElse(null));

		List<String> startServerScripts = fileSystemService.unixCliFind(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH, criteria);
		if (!Objects.isNull(startServerScripts) && startServerScripts.size() > 0)
			info.product = "DataPallas Server";

		// Use cached Docker probe results
		info.isDockerDaemonRunning = dockerService.isCachedDockerDaemonRunning();
		info.dockerVersion = dockerService.getCachedDockerVersion();
		info.isDockerInstalled = !"DOCKER_NOT_INSTALLED".equals(dockerService.getCachedDockerVersion())
			&& !"DOCKER_NOT_CHECKED".equals(dockerService.getCachedDockerVersion());
		info.isChocoOk = false;
		info.chocoVersion = "CHOCO_NOT_CHECKED_YET";

		return info;

	}

	public DocumentBursterSettingsInternal loadInternalSettings() throws Exception {
		String path = Utils.resolvePathAgainstPortableDir("config/_internal/settings.xml");
		JAXBContext jc = JAXBContext.newInstance(DocumentBursterSettingsInternal.class);
		Unmarshaller u = jc.createUnmarshaller();
		try (FileInputStream fis = new FileInputStream(path)) {
			DocumentBursterSettingsInternal settings = (DocumentBursterSettingsInternal) u.unmarshal(fis);
			// Never saved: the installation says where its apps are (DP_APPS_URL), else the browser runs
			// on this machine and finds each app at localhost:<port>.
			if (settings != null && settings.settings != null && StringUtils.isBlank(settings.settings.appsurl))
				settings.settings.appsurl = StringUtils.defaultIfBlank(System.getenv("DP_APPS_URL"),
						"http://localhost:{port}");
			return settings;
		}
	}

	/**
	 * Saves the preferences a user can actually change — and keeps {@code backendurl} out of their
	 * reach.
	 *
	 * <p>{@code backendurl} is not a preference. The packaged desktop app reads it straight out of this
	 * file to learn where its own backend lives, so a wrong value there is not a wrong setting: every
	 * request goes to a path that does not exist, the whole application answers 401, and the login
	 * screen never appears because the identity probe fails along with everything else. The app cannot
	 * repair it either — fixing it needs the backend it can no longer reach.
	 *
	 * <p>It reached this method at all because the frontend ships a default preferences object that
	 * carries its own copy of the field. When a load fails, that default survives, and the next theme
	 * change marshals it back over the real one. Rather than trusting every caller to send the field
	 * back untouched, the stored value simply wins: a client that omits it, or invents one, changes
	 * nothing.
	 */
	public void saveInternalSettings(DocumentBursterSettingsInternal settings) throws Exception {
		String path = Utils.resolvePathAgainstPortableDir("config/_internal/settings.xml");

		if (settings != null && settings.settings != null) {
			try {
				DocumentBursterSettingsInternal stored = loadInternalSettings();
				if (stored != null && stored.settings != null
						&& StringUtils.isNotBlank(stored.settings.backendurl)) {
					settings.settings.backendurl = stored.settings.backendurl;
				}
			} catch (Exception e) {
				// No readable file yet (first run) — nothing to preserve, and refusing to save the
				// user's theme because of it would be worse than the thing being guarded against.
				log.debug("Could not read the stored internal settings to preserve backendurl: {}",
						e.getMessage());
			}
		}

		JAXBContext jc = JAXBContext.newInstance(DocumentBursterSettingsInternal.class);
		Marshaller m = jc.createMarshaller();
		m.setProperty(Marshaller.JAXB_FORMATTED_OUTPUT, true);
		ByteArrayOutputStream xml = new ByteArrayOutputStream();
		m.marshal(settings, xml);

		writeAtomically(Paths.get(path), xml.toByteArray());
		Settings.invalidateShowSamplesCache();
	}

	/**
	 * Readers poll this file all the time (preferences, the showsamples flag), so it is never written in
	 * place: a reader landing between the truncate and the last byte would get a half-written document.
	 * The new content goes to a temp file beside it, which then replaces the file in one rename - a reader
	 * sees the old file or the new one, nothing in between.
	 *
	 * <p>Windows refuses the rename while anything holds the file open - one of those readers, an
	 * antivirus scan - so the rename is retried briefly; a reader holds this small file for milliseconds.
	 */
	private static void writeAtomically(Path target, byte[] content) throws Exception {
		Files.createDirectories(target.getParent());
		Path tmp = Files.createTempFile(target.getParent(), target.getFileName().toString(), ".tmp");
		try {
			Files.write(tmp, content);
			for (int attempt = 1;; attempt++) {
				try {
					Files.move(tmp, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
					return;
				} catch (AccessDeniedException e) {
					if (attempt >= 10)
						throw e;
					Thread.sleep(50L * attempt);
				}
			}
		} finally {
			Files.deleteIfExists(tmp);
		}
	}

	/**
	 * Writes the XML job file the {@code system feature-request} CLI command reads, and answers where
	 * it put it.
	 *
	 * <p>Here rather than in the browser. The frontend used to compose this XML itself, PUT it through
	 * the generic filesystem endpoint, and then hand the backend the path to send — which meant the
	 * "Request a feature" link in the top bar could only work for someone allowed to write arbitrary
	 * files inside the installation, and meant a caller got to nominate which file the mailer read.
	 * Neither is anything to do with asking for a feature. The subject and the message are the whole
	 * request; the file is an implementation detail of the CLI and belongs on this side of the wire.
	 *
	 * <p>The name is generated here too, so no caller can choose or predict it.
	 */
	public String writeFeatureRequestJobFile(@Nullable String subject, @Nullable String message) throws Exception {

		Path jobsDir = Paths.get(Utils.resolvePathAgainstPortableDir("temp"));
		Files.createDirectories(jobsDir);

		Path jobFile = jobsDir.resolve("feature-request-" + UUID.randomUUID() + ".xml");

		String xml = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n"
				+ "<documentburster>\n"
				+ "    <featurerequest>\n"
				+ "        <subject>" + escapeXml(subject) + "</subject>\n"
				+ "        <message>" + escapeXml(message) + "</message>\n"
				+ "    </featurerequest>\n"
				+ "</documentburster>";

		Files.write(jobFile, xml.getBytes(StandardCharsets.UTF_8));

		return jobFile.toString();
	}

	/**
	 * The five predefined XML entities, applied to text that a user typed.
	 *
	 * <p>Without this an ampersand in a message produces a file the CLI cannot parse, and a
	 * {@code </featurerequest>} typed into the box would end the element early.
	 */
	private static String escapeXml(@Nullable String value) {
		if (value == null)
			return "";
		return value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
				.replace("\"", "&quot;").replace("'", "&apos;");
	}

	public Mono<Boolean> checkUrl(String decodedUrl) {
		// A service that is still starting (the test email server right after its start) can accept the
		// connection and not answer yet. Without a limit the request hangs until the servlet's async
		// timeout, which is logged as an ERROR, and a non-empty errors.log blocks the next job. Not
		// answering in time means "not up yet", like not answering at all; the callers poll again.
		WebClient webClient = webClientTimingOutAfter(Duration.ofSeconds(5));
		return webClient.get().uri(dialledFromHere(decodedUrl)).exchangeToMono(response -> {
			if (response.statusCode().equals(HttpStatus.OK)) {
				return Mono.just(true);
			} else {
				return Mono.just(false);
			}
		}).onErrorResume(e -> Mono.just(false));
	}

	/**
	 * A WebClient whose calls fail by themselves after {@code timeout}: the connection, then each wait for the
	 * other server, timed by the HTTP client. Reactor's timeout() would cancel the call instead, and a cancel
	 * that lands while the answer is arriving leaves the body's error with nobody to take it: Reactor logs it
	 * as an ERROR ("Operator called default onErrorDropped", the body "released already due to
	 * cancellation"), and a non-empty errors.log blocks the next job.
	 *
	 * <p>Names are looked up by the JVM, as for every other connection this server makes. Reactor Netty's own DNS
	 * resolver keeps one UDP socket open per event loop (one per CPU core) for the life of the server, each on a
	 * port the system picks from its ephemeral range: a port another program (the Agora's LiveKit) may then not
	 * bind.
	 */
	static WebClient webClientTimingOutAfter(Duration timeout) {
		return WebClient.builder().clientConnector(new ReactorClientHttpConnector(httpClientTimingOutAfter(timeout)))
				.build();
	}

	/** The HTTP client of {@link #webClientTimingOutAfter(Duration)}. */
	static HttpClient httpClientTimingOutAfter(Duration timeout) {
		return HttpClient.create().resolver(DefaultAddressResolverGroup.INSTANCE)
				.option(ChannelOption.CONNECT_TIMEOUT_MILLIS, (int) timeout.toMillis()).responseTimeout(timeout);
	}

	/**
	 * The URL as this server has to dial it. The UI saves URLs for the user's browser (the test email
	 * server's http://localhost:8025); in the DataPallas Server container localhost is the container itself,
	 * and ContainerAddresses names the sibling container publishing that port. Unchanged anywhere else.
	 */
	static String dialledFromHere(String url) {
		try {
			URI uri = URI.create(url);
			if (uri.getHost() == null || uri.getPort() < 0)
				return url;
			String[] address = ContainerAddresses.resolve(uri.getHost(), String.valueOf(uri.getPort()));
			return new URI(uri.getScheme(), uri.getUserInfo(), address[0], Integer.parseInt(address[1]),
					uri.getPath(), uri.getQuery(), uri.getFragment()).toString();
		} catch (Exception e) {
			return url;
		}
	}

	/**
	 * CHANGELOG.md as it shipped, from the installation directory.
	 *
	 * <p>Takes no path: there is one changelog and it is the same for every caller, which is exactly
	 * what lets this be readable by anyone while the path-taking filesystem API stays administrator-only.
	 *
	 * <p>An unreadable or absent file answers empty. Users do delete it, and the What's New panel
	 * already treats empty as "nothing to show" — failing here would break every screen that hosts it.
	 */
	public String readReleaseNotes() {

		File changelog = new File(Utils.resolvePathAgainstPortableDir("CHANGELOG.md"));

		try {
			return changelog.isFile() ? FileUtils.readFileToString(changelog, StandardCharsets.UTF_8)
					: StringUtils.EMPTY;
		} catch (Exception e) {
			log.warn("Could not read CHANGELOG.md", e);
			return StringUtils.EMPTY;
		}
	}

	/**
	 * The latest release and its notes — what the What's New panel and the update-available badge read.
	 *
	 * <p>Keyless, so a demo installation with no licence is told about a new version too. That is the
	 * person most worth reaching.
	 */
	public Mono<Map<String, String>> getChangelog(String itemNameDecoded) {

		// Through LicenseUtils, the one place that talks to datapallas.com. Its transport tries the
		// bundled curl before the in-JVM client, because the JVM's own TLS stack is what failed
		// against that host in the field. A second HTTP client here would reintroduce that failure.
		//
		// The product is no longer named by the caller: LicenseUtils derives it from the installation,
		// which is the only answer that can be right — an installation knows which edition it is far
		// better than a query string does.
		Map<String, String> result = new HashMap<>();
		result.put("new_version", StringUtils.EMPTY);
		result.put("changelog", StringUtils.EMPTY);

		try {
			JsonNode release = new LicenseUtils().fetchLatestRelease();
			result.put("new_version", release.path("version").asText(StringUtils.EMPTY));
			result.put("changelog", release.path("changelog").asText(StringUtils.EMPTY));

		} catch (Exception e) {
			// Expected on a machine with no connectivity. The badge simply says nothing.
			log.debug("Could not read the latest release information: {}", e.getMessage());
		}

		return Mono.just(result);
	}



	/** The blog feed the What's New panel lists. */
	private static final String BLOG_FEED_URL = "https://www.pdfburst.com/blog/feed/";

	/** What the panel gets when the feed cannot be read: a feed with no posts. */
	static final String EMPTY_BLOG_FEED = "{\"channel\":{\"item\":[]}}";

	public Mono<String> getBlogPosts() {
		return getBlogPosts(BLOG_FEED_URL);
	}

	/**
	 * The blog feed at {@code url}, as JSON. The feed is a nice-to-have: any failure (TLS, DNS, no
	 * connection, a server that does not answer within 5 s, an HTTP error, a body that is not XML)
	 * gives an empty feed, logged at DEBUG. Logged as an ERROR it would land in errors.log, and a
	 * non-empty errors.log blocks the next job. No cache: every call reads the feed.
	 */
	Mono<String> getBlogPosts(String url) {
		return getBlogPosts(url, Duration.ofSeconds(5));
	}

	/** {@link #getBlogPosts(String)} with its time limit given: the test's answers arrive as it ends. */
	Mono<String> getBlogPosts(String url, Duration timeout) {
		WebClient webClient = webClientTimingOutAfter(timeout);
		return webClient.get().uri(url).retrieve().bodyToMono(String.class).flatMap(body -> {
			XmlMapper xmlMapper = new XmlMapper();
			ObjectMapper jsonMapper = new ObjectMapper();
			return Mono.fromCallable(() -> xmlMapper.readTree(body))
					.flatMap(xmlNode -> Mono.fromCallable(() -> jsonMapper.writeValueAsString(xmlNode)));
		}).onErrorResume(e -> {
			log.debug("Could not read the blog feed {}: {}", url, e.getMessage());
			return Mono.just(EMPTY_BLOG_FEED);
		});
	}

	public Mono<String> getCopilotUrl() {
		return Mono.fromCallable(() -> {
			DocumentBursterSettingsInternal internal = loadInternalSettings();
			if (internal != null && internal.settings != null
					&& !StringUtils.isBlank(internal.settings.copiloturl)) {
				return internal.settings.copiloturl;
			}
			return "https://www.google.com/aimode";
		});
	}

}
