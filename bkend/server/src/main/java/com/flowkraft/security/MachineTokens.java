package com.flowkraft.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.lang.Nullable;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.stereotype.Service;

import com.flowkraft.iam.IamDatabase;
import com.flowkraft.iam.IamService;
import com.flowkraft.iam.Role;
import com.flowkraft.iam.model.Tenant;

/**
 * Named tokens for the machines that call this server: a portal, an agent, a script. An administrator issues one
 * per caller with the one role that caller needs, sees them listed (never the token itself), and revokes one without
 * touching the others. The token is shown once, when issued; only its hash is stored ({@code api_token}).
 *
 * <p>A caller sends its token as {@code X-API-Key}, the header the installation key uses
 * ({@link ApiKeyAuthenticationFilter}), and is signed in as {@code token:<name>} with exactly the authorities of its
 * role: a role and every weaker one, as for a person, or {@link #EMBED_ISSUER} alone.
 */
@Service
public class MachineTokens {

	private static final Logger log = LoggerFactory.getLogger(MachineTokens.class);

	/**
	 * The role of a token that can mint embed tokens and nothing else: a portal's. Held only by tokens, never by a
	 * person, and outside the person roles' line, so no role includes it.
	 */
	public static final String EMBED_ISSUER = "EMBED_ISSUER";

	/** The roles a token can hold, strongest first. */
	public static final List<String> ROLES = List.of(Role.ADMIN.name(), Role.REPORT_AUTHOR.name(),
			Role.JOB_OPERATOR.name(), EMBED_ISSUER);

	/** What a token's principal name starts with, so a token never answers to a person's name. */
	public static final String PRINCIPAL_PREFIX = "token:";

	/** What every token starts with: it tells a token from the installation key without a lookup. */
	static final String TOKEN_PREFIX = "dpt_";

	/** A name an administrator can type and a log can show: letters, digits, dot, dash, underscore. */
	private static final Pattern NAME = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._-]{0,63}");

	/** How stale "last used" may get: one write a minute per token, not one per request. */
	private static final long LAST_USED_MINUTES = 1;

	private static final DateTimeFormatter SQLITE_TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

	private final IamDatabase db;

	private final IamService iamService;

	private final SecureRandom random = new SecureRandom();

	@Autowired
	public MachineTokens(IamDatabase db, IamService iamService) {
		this.db = db;
		this.iamService = iamService;
	}

	/** A token as an administrator sees it: never the token itself. Times are UTC, as SQLite writes them. */
	public record MachineToken(String name, String role, String createdAt, @Nullable String lastUsedAt) {
	}

	/** A token just issued: the token itself, shown this once. */
	public record IssuedToken(String name, String role, String createdAt, String token) {
	}

	/**
	 * A caller signed in by its machine token. Its own class, so that being a token is never read from a name a
	 * person could also choose. A token is not a person an administrator puts in groups: its one role is the whole
	 * decision about it, so the groups' limits and report grants do not apply ({@code LimitsService}).
	 */
	public static final class Caller extends UsernamePasswordAuthenticationToken {
		private static final long serialVersionUID = 1L;

		Caller(MachineToken token) {
			super(PRINCIPAL_PREFIX + token.name(), null, authoritiesOf(token.role()));
		}
	}

	/** The name is already a live token's: revoke that one first, or pick another name. */
	public static class NameTakenException extends RuntimeException {
		private static final long serialVersionUID = 1L;

		NameTakenException(String name) {
			super("A token named '" + name + "' exists already: revoke it first, or choose another name");
		}
	}

	public IssuedToken issue(String name, String role) {
		String trimmed = name == null ? "" : name.trim();
		if (!NAME.matcher(trimmed).matches())
			throw new IllegalArgumentException(
					"A token's name is 1 to 64 letters, digits, dots, dashes or underscores, starting with a letter or digit");
		if (!ROLES.contains(role))
			throw new IllegalArgumentException("A token's role is one of " + String.join(", ", ROLES));
		if (find(trimmed).isPresent())
			throw new NameTakenException(trimmed);

		byte[] bytes = new byte[32];
		random.nextBytes(bytes);
		String token = TOKEN_PREFIX + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);

		try (Connection conn = db.getConnection();
				PreparedStatement ps = conn.prepareStatement("INSERT INTO api_token (tenant_id, token_hash, label, "
						+ "scopes, created_at) VALUES (?, ?, ?, ?, datetime('now'))")) {
			ps.setLong(1, iamService.findTenant(Tenant.DEFAULT_CODE).map(Tenant::id).orElse(1L));
			ps.setString(2, hash(token));
			ps.setString(3, trimmed);
			ps.setString(4, role);
			ps.executeUpdate();
		} catch (SQLException e) {
			throw new IllegalStateException("Could not issue the token " + trimmed, e);
		}

		log.info("Issued the machine token '{}' with the role {}", trimmed, role);
		MachineToken issued = find(trimmed).orElseThrow();
		return new IssuedToken(issued.name(), issued.role(), issued.createdAt(), token);
	}

	/** The live tokens, by name. */
	public List<MachineToken> list() {
		List<MachineToken> tokens = new ArrayList<>();
		try (Connection conn = db.getConnection();
				PreparedStatement ps = conn.prepareStatement("SELECT label, scopes, created_at, last_used_at "
						+ "FROM api_token WHERE revoked = 0 ORDER BY label");
				ResultSet rs = ps.executeQuery()) {
			while (rs.next())
				tokens.add(tokenOf(rs));
		} catch (SQLException e) {
			throw new IllegalStateException("Could not list the tokens", e);
		}
		return tokens;
	}

	/** Revokes the live token of this name: true when there was one. Its caller is refused from its next request. */
	public boolean revoke(String name) {
		try (Connection conn = db.getConnection();
				PreparedStatement ps = conn.prepareStatement(
						"UPDATE api_token SET revoked = 1 WHERE label = ? AND revoked = 0")) {
			ps.setString(1, name);
			boolean revoked = ps.executeUpdate() > 0;
			if (revoked)
				log.info("Revoked the machine token '{}'", name);
			return revoked;
		} catch (SQLException e) {
			throw new IllegalStateException("Could not revoke the token " + name, e);
		}
	}

	/**
	 * The live token a caller sent, or empty for anything else (unknown, revoked, expired, not a token at all). Notes
	 * when it was last used.
	 */
	public Optional<MachineToken> accept(String token) {
		return lookUp(token, true);
	}

	/** The live token this is, without noting a use: for checking that a token kept in a file is still good. */
	public Optional<MachineToken> live(String token) {
		return lookUp(token, false);
	}

	private Optional<MachineToken> lookUp(@Nullable String token, boolean noting) {
		if (token == null || !token.startsWith(TOKEN_PREFIX))
			return Optional.empty();

		MachineToken found;
		long id;
		try (Connection conn = db.getConnection();
				PreparedStatement ps = conn.prepareStatement("SELECT id, label, scopes, created_at, last_used_at "
						+ "FROM api_token WHERE token_hash = ? AND revoked = 0 "
						+ "AND (expires_at IS NULL OR expires_at > datetime('now'))")) {
			ps.setString(1, hash(token));
			try (ResultSet rs = ps.executeQuery()) {
				if (!rs.next())
					return Optional.empty();
				found = tokenOf(rs);
				id = rs.getLong("id");
			}
		} catch (SQLException e) {
			log.error("Could not check a machine token", e);
			return Optional.empty();
		}
		// The use is noted after the read has ended, in its own statement. Written while the read was still open, it
		// turned that read into a write: when parallel requests of one caller came in, the first committed its note
		// and SQLite refused the others at once (SQLITE_BUSY, the busy timeout does not apply), and a good token was
		// refused. Noting a use is bookkeeping: if it fails, the caller is still signed in.
		if (noting && isStale(found.lastUsedAt()))
			noteUse(id, found.name());
		return Optional.of(found);
	}

	/** The authorities a token's role grants: the role and every weaker person role, or {@link #EMBED_ISSUER} alone. */
	public static List<GrantedAuthority> authoritiesOf(String role) {
		if (EMBED_ISSUER.equals(role))
			return List.of(new SimpleGrantedAuthority("ROLE_" + EMBED_ISSUER));
		Role held = Role.valueOf(role);
		List<GrantedAuthority> authorities = new ArrayList<>();
		for (Role weaker : Role.values())
			if (weaker != Role.PLATFORM_ADMIN && held.includes(weaker))
				authorities.add(new SimpleGrantedAuthority(weaker.authority()));
		return authorities;
	}

	private Optional<MachineToken> find(String name) {
		try (Connection conn = db.getConnection();
				PreparedStatement ps = conn.prepareStatement("SELECT label, scopes, created_at, last_used_at "
						+ "FROM api_token WHERE label = ? AND revoked = 0")) {
			ps.setString(1, name);
			try (ResultSet rs = ps.executeQuery()) {
				return rs.next() ? Optional.of(tokenOf(rs)) : Optional.empty();
			}
		} catch (SQLException e) {
			throw new IllegalStateException("Could not read the token " + name, e);
		}
	}

	private static MachineToken tokenOf(ResultSet rs) throws SQLException {
		return new MachineToken(rs.getString("label"), rs.getString("scopes"), rs.getString("created_at"),
				rs.getString("last_used_at"));
	}

	private static boolean isStale(@Nullable String lastUsedAt) {
		return lastUsedAt == null || LocalDateTime.parse(lastUsedAt, SQLITE_TIME)
				.isBefore(LocalDateTime.now(java.time.ZoneOffset.UTC).minusMinutes(LAST_USED_MINUTES));
	}

	private void noteUse(long id, String name) {
		try (Connection conn = db.getConnection();
				PreparedStatement ps = conn.prepareStatement(
						"UPDATE api_token SET last_used_at = datetime('now') WHERE id = ?")) {
			ps.setLong(1, id);
			ps.executeUpdate();
		} catch (SQLException e) {
			log.warn("Could not note the use of the machine token '{}': {}", name, e.getMessage());
		}
	}

	/** SHA-256, as for share links: a token is 256 random bits, nothing a slow hash would protect further. */
	private static String hash(String token) {
		try {
			return Base64.getUrlEncoder().withoutPadding().encodeToString(
					MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
		} catch (NoSuchAlgorithmException e) {
			throw new IllegalStateException("SHA-256 is missing from this JVM", e);
		}
	}
}
