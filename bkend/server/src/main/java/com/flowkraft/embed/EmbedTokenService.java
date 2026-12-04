package com.flowkraft.embed;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.lang.Nullable;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.flowkraft.common.AppPaths;
import com.flowkraft.iam.Preferences;

import jakarta.annotation.PostConstruct;

/**
 * Mints and verifies short-lived tokens that let an embedded web component read ONE report.
 *
 * <h2>The problem this solves</h2>
 * A page that embeds {@code <rb-tabulator>} cannot hold a secret — everything in the HTML is visible
 * in view-source to every visitor. Injecting the installation API key there, which is what the product
 * used to do, published an administrator credential to the internet.
 *
 * <p>The established answer (Metabase signed embedding, Looker SSO embed, Power BI app-owns-data) is
 * to let the <em>embedding page's server</em> mint a credential per render that is:
 * <ul>
 *   <li><b>short-lived</b> — a token found in view-source is useless within the hour;</li>
 *   <li><b>scoped to one report</b> — it unlocks exactly the data the page already displays.</li>
 * </ul>
 * The visitor authenticates with nothing and sees no login. That is the whole point: signed embedding
 * exists so the viewer never signs in.
 *
 * <h2>Why HS256 by hand instead of a JWT library</h2>
 * The verification this needs is one algorithm, one claim set, no key rotation and no discovery. A JWT
 * library would be a new dependency for about forty lines, and the two ways JWT verification usually
 * goes wrong are closed explicitly here: the algorithm is pinned so a token claiming {@code alg: none}
 * is refused rather than negotiated, and {@code exp} is mandatory rather than optional. The Agora's
 * middleware verifies the same shape the same way.
 */
@Service
public class EmbedTokenService {

	private static final Logger log = LoggerFactory.getLogger(EmbedTokenService.class);

	private static final String SIGNING_KEY_FILENAME = ".embed-key";

	/** An hour, not ten minutes: a dashboard left open while someone changes a filter must not 401. */
	public static final long DEFAULT_TTL_SECONDS = 3600;

	/** Refuse absurd lifetimes — a token good for a year is an API key with extra steps. */
	private static final long MAX_TTL_SECONDS = 24 * 3600;

	private static final String HEADER_B64 = base64Url("{\"alg\":\"HS256\",\"typ\":\"JWT\"}");

	private static final ObjectMapper MAPPER = new ObjectMapper();

	private byte[] signingKey;

	@PostConstruct
	public void init() {
		try {
			Path keyPath = signingKeyPath();
			Files.createDirectories(keyPath.getParent());

			if (Files.exists(keyPath)) {
				signingKey = Base64.getUrlDecoder().decode(Files.readString(keyPath).trim());
			} else {
				byte[] random = new byte[32];
				new SecureRandom().nextBytes(random);
				signingKey = random;
				Files.writeString(keyPath, Base64.getUrlEncoder().withoutPadding().encodeToString(random));
				log.info("Generated the embed-token signing key at {}", keyPath);
			}
		} catch (Exception e) {
			// Never leave the field null — an unreadable key must fail every verification, not NPE
			// somewhere further down the filter chain.
			byte[] fallback = new byte[32];
			new SecureRandom().nextBytes(fallback);
			signingKey = fallback;
			log.error("Could not load the embed-token signing key; embed tokens will not survive a restart", e);
		}
	}

	/**
	 * Mint a token that authorises reading {@code reportId} until it expires.
	 *
	 * @param ttlSeconds requested lifetime, clamped to {@link #MAX_TTL_SECONDS}; non-positive means
	 *                   {@link #DEFAULT_TTL_SECONDS}
	 */
	public String mint(String reportId, long ttlSeconds) {
		return mint(reportId, ttlSeconds, null);
	}

	/**
	 * Mint a token that authorises reading {@code reportId}, with the parameter values the host
	 * application forces on it.
	 *
	 * <p>The locks travel <em>inside</em> the signed payload, as the {@code lp} claim. That is the whole
	 * mechanism: a viewer who edits the token to widen a lock breaks the signature, and a viewer who
	 * leaves it alone cannot reach the data by any other route, because the server reads the lock from
	 * the token rather than from the request.
	 *
	 * @param lockedParams parameter names mapped to a value or a list of values; null or empty mints
	 *                     exactly the token {@link #mint(String, long)} always did
	 */
	public String mint(String reportId, long ttlSeconds, Map<String, Object> lockedParams) {
		return mint(reportId, ttlSeconds, lockedParams, null, null, null);
	}

	/**
	 * Mint a token that also says who the host application is rendering the page for: the attribute
	 * bag, and the zone and locale that viewer reads in.
	 *
	 * <p>The attributes travel inside the signed payload, as the {@code at} claim, for the same
	 * reason the locks do - a viewer who edits one breaks the signature. They are what
	 * {@code ${dp_attr_<name>}} reads; see {@link CallerAttributes}.
	 *
	 * @param attributes name/value pairs, already checked by {@link CallerAttributes#validated};
	 *                   null or empty mints exactly the token the overload above does
	 * @param timezone   an IANA zone the viewer's {@code ${dp_today}} is computed in, else null and
	 *                   the tenant's (then the server's) applies
	 * @param locale     a BCP 47 tag, on the same terms
	 */
	public String mint(String reportId, long ttlSeconds, Map<String, Object> lockedParams,
			Map<String, String> attributes, @Nullable String timezone, @Nullable String locale) {
		return mint(reportId, ttlSeconds, lockedParams, attributes, timezone, locale, null);
	}

	/**
	 * Mint a token that also opens the dashboards the report's published page embeds.
	 *
	 * <p>A gallery page is one report whose template is mostly other dashboards, and a token that
	 * opened only the page would leave every tile inside it refused. The list travels inside the signed
	 * payload, as the {@code emb} claim, for exactly the reason the locks do: a viewer who adds a
	 * report id to it breaks the signature, and the server admits nothing it does not read from the
	 * token. It is fixed when the token is minted - {@link EmbeddedReports} reads the template here and
	 * nowhere on the request path - so a page edited afterwards never widens a token already handed
	 * out.
	 *
	 * @param embeddedReports the report ids of the page's own {@code <rb-dashboard>} tags, as
	 *                        {@link EmbeddedReports} returns them; null or empty mints exactly the
	 *                        token the overload above does
	 */
	public String mint(String reportId, long ttlSeconds, Map<String, Object> lockedParams,
			Map<String, String> attributes, @Nullable String timezone, @Nullable String locale,
			List<String> embeddedReports) {
		return mint(reportId, ttlSeconds, lockedParams, attributes, timezone, locale, embeddedReports, 0);
	}

	/**
	 * Mint a token that ends no later than {@code notAfter}, however long the TTL.
	 *
	 * <p>For a token handed out in exchange for another: the new one keeps the old one's end, so
	 * trading a token again and again never carries it past the moment it was first given to end.
	 *
	 * @param notAfter the latest expiry, in epoch seconds ({@link Claims#expiresAt()} of the token
	 *                 being exchanged); zero or less sets no end beyond the TTL
	 */
	public String mint(String reportId, long ttlSeconds, Map<String, Object> lockedParams,
			Map<String, String> attributes, @Nullable String timezone, @Nullable String locale,
			List<String> embeddedReports, long notAfter) {

		if (StringUtils.isBlank(reportId))
			throw new IllegalArgumentException("reportId is required");

		// Checked at mint time, where the host application is there to be told. A zone nobody can
		// read is a "today" that silently becomes the server's, on every render, for one customer.
		Preferences.assertValid(timezone, locale);
		Map<String, String> checkedAttributes = CallerAttributes.validated(attributes);

		long ttl = ttlSeconds <= 0 ? DEFAULT_TTL_SECONDS : Math.min(ttlSeconds, MAX_TTL_SECONDS);
		long expiresAt = System.currentTimeMillis() / 1000 + ttl;
		if (notAfter > 0)
			expiresAt = Math.min(expiresAt, notAfter);

		ObjectNode claims = MAPPER.createObjectNode();
		claims.put("rid", reportId);
		claims.put("exp", expiresAt);
		if (lockedParams != null && !lockedParams.isEmpty())
			claims.set("lp", MAPPER.valueToTree(lockedParams));
		if (!checkedAttributes.isEmpty())
			claims.set("at", MAPPER.valueToTree(checkedAttributes));
		if (embeddedReports != null && !embeddedReports.isEmpty())
			claims.set("emb", MAPPER.valueToTree(embeddedReports));
		if (StringUtils.isNotBlank(timezone))
			claims.put("tz", timezone.trim());
		if (StringUtils.isNotBlank(locale))
			claims.put("loc", locale.trim());

		String payload;
		try {
			payload = base64Url(MAPPER.writeValueAsString(claims));
		} catch (Exception e) {
			throw new IllegalStateException("Could not build the embed token claims", e);
		}

		String signingInput = HEADER_B64 + "." + payload;

		return signingInput + "." + sign(signingInput);
	}

	/**
	 * @return the report the token authorises, or empty when the token is missing, malformed, signed
	 *         with the wrong key, or expired. Callers get no detail — telling a caller <em>why</em> a
	 *         token failed helps them forge a better one.
	 */
	public Optional<String> verifyAndGetReportId(String token) {
		return verify(token).map(Claims::reportId);
	}

	/**
	 * @return everything a valid token says — the report and its locked parameters — or empty on the
	 *         same terms as {@link #verifyAndGetReportId(String)}.
	 */
	public Optional<Claims> verify(String token) {

		if (StringUtils.isBlank(token))
			return Optional.empty();

		String[] parts = token.trim().split("\\.");
		if (parts.length != 3)
			return Optional.empty();

		// Pin the algorithm by comparing the whole encoded header: a token declaring "alg":"none" or
		// an RSA algorithm never reaches the signature check.
		if (!MessageDigest.isEqual(HEADER_B64.getBytes(StandardCharsets.UTF_8),
				parts[0].getBytes(StandardCharsets.UTF_8)))
			return Optional.empty();

		String expectedSignature = sign(parts[0] + "." + parts[1]);
		if (!MessageDigest.isEqual(expectedSignature.getBytes(StandardCharsets.UTF_8),
				parts[2].getBytes(StandardCharsets.UTF_8)))
			return Optional.empty();

		try {
			JsonNode claims = MAPPER
					.readTree(new String(Base64.getUrlDecoder().decode(parts[1]), StandardCharsets.UTF_8));

			// Mandatory, not optional: a payload with no exp is a token that never dies, and a JSON
			// parser is perfectly happy to hand one over.
			JsonNode expiresAt = claims.get("exp");
			if (expiresAt == null || !expiresAt.canConvertToLong()
					|| expiresAt.asLong() <= System.currentTimeMillis() / 1000)
				return Optional.empty();

			String reportId = claims.path("rid").asText(null);
			if (StringUtils.isBlank(reportId))
				return Optional.empty();

			JsonNode locked = claims.get("lp");
			Map<String, Object> lockedParams = locked != null && locked.isObject()
					? MAPPER.convertValue(locked, new com.fasterxml.jackson.core.type.TypeReference<
							java.util.LinkedHashMap<String, Object>>() {
					})
					: Map.of();

			JsonNode attrs = claims.get("at");
			Map<String, String> attributes = attrs != null && attrs.isObject()
					? MAPPER.convertValue(attrs, new com.fasterxml.jackson.core.type.TypeReference<
							java.util.LinkedHashMap<String, String>>() {
					})
					: Map.of();

			JsonNode embedded = claims.get("emb");
			List<String> embeddedReports = embedded != null && embedded.isArray()
					? MAPPER.convertValue(embedded, new com.fasterxml.jackson.core.type.TypeReference<
							java.util.ArrayList<String>>() {
					})
					: List.of();

			// A zone or a tag that has stopped being one - a JDK that dropped it, a token minted by an
			// older host - is dropped rather than failing the read: the tenant's answer is a worse
			// "today" than the token's, and a dashboard nobody can open is worse than both.
			String timezone = claims.path("tz").asText(null);
			String locale = claims.path("loc").asText(null);

			return Optional.of(new Claims(reportId, lockedParams, attributes,
					Preferences.isValidZone(timezone) ? timezone.trim() : null,
					Preferences.isValidLocale(locale) ? locale.trim() : null, List.copyOf(embeddedReports),
					expiresAt.asLong()));

		} catch (Exception e) {
			return Optional.empty();
		}
	}

	// ============================================================
	// internals
	// ============================================================

	private String sign(String signingInput) {
		try {
			Mac mac = Mac.getInstance("HmacSHA256");
			mac.init(new SecretKeySpec(signingKey, "HmacSHA256"));
			return Base64.getUrlEncoder().withoutPadding()
					.encodeToString(mac.doFinal(signingInput.getBytes(StandardCharsets.UTF_8)));
		} catch (Exception e) {
			throw new IllegalStateException("Could not sign the embed token", e);
		}
	}

	Path signingKeyPath() {
		String portableDir = StringUtils.defaultIfBlank(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH,
				System.getProperty("user.dir"));
		return Paths.get(portableDir, "config", "_internal", SIGNING_KEY_FILENAME).toAbsolutePath().normalize();
	}

	private static String base64Url(String value) {
		return Base64.getUrlEncoder().withoutPadding().encodeToString(value.getBytes(StandardCharsets.UTF_8));
	}

	/**
	 * What a verified token says: the report it opens, the dashboards that report's page embeds, the
	 * parameter values they are read with, and when it expires (epoch seconds). Locks and embedded
	 * reports are empty for a token that carries none, never null, so a caller never has to ask twice
	 * whether a token locks or opens anything more.
	 */
	public record Claims(String reportId, Map<String, Object> lockedParams, Map<String, String> attributes,
			String timezone, String locale, List<String> embeddedReports, long expiresAt) {

		/** A token that says nothing about its viewer beyond the report and its locks. */
		public Claims(String reportId, Map<String, Object> lockedParams) {
			this(reportId, lockedParams, Map.of(), null, null);
		}

		/** A token for one report alone: it embeds nothing, as every token did before {@code emb}. */
		public Claims(String reportId, Map<String, Object> lockedParams, Map<String, String> attributes,
				String timezone, String locale) {
			this(reportId, lockedParams, attributes, timezone, locale, List.of(), 0);
		}
	}
}
