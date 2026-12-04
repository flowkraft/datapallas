package com.flowkraft.embed;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.lang.Nullable;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import com.flowkraft.iam.IamDatabase;
import com.flowkraft.iam.IamService;
import com.flowkraft.iam.model.Tenant;

/**
 * Long-lived, revocable links that let someone without an account open one published dashboard.
 *
 * <h2>Why this is not an embed token</h2>
 * An {@link EmbedTokenService} token lives for an hour because the page's server re-mints it on every
 * render — short life <em>is</em> its protection, so it needs no storage and can be a self-verifying
 * HMAC. A share link is the opposite: a person pastes it into an email and expects it to work next
 * week. Its protection therefore cannot be time, and has to be
 * <b>unguessability plus the ability to revoke</b> — which means the token must be stored.
 *
 * <p>Stored as a SHA-256 hash, like a password. A leaked database gives an attacker hashes, not
 * working links. There is no way to display an existing link again for the same reason: reissue it.
 *
 * <h2>How the two compose</h2>
 * <p>A link opens the report it was made for and the dashboards that report's page embedded at that
 * moment ({@link EmbeddedReports}), stored with it. Nothing else, and never more later: what a link
 * opens is as fixed as what it locks.
 *
 * The share token is validated when the dashboard page is requested. The page then embeds a normal
 * one-hour embed token for the components, so the durable secret stays in the URL and never reaches
 * the data-fetching layer. Revoking the row breaks the link on the next page load.
 */
@Service
public class ShareTokenService {

	private static final Logger log = LoggerFactory.getLogger(ShareTokenService.class);

	public static final String RESOURCE_REPORT = "report";

	@Autowired
	private IamDatabase db;

	@Autowired
	private IamService iamService;

	/**
	 * Create a share link for a report.
	 *
	 * @param expiresInDays optional; null or non-positive means the link never expires on its own and
	 *                      can only be revoked
	 * @return the raw token — the ONLY time it is ever available, since only its hash is stored
	 */
	public String createShareToken(String reportId, Integer expiresInDays) {
		return createShareToken(reportId, expiresInDays, null);
	}

	/**
	 * Create a share link whose data is restricted to the given parameter values.
	 *
	 * <p>The locks belong to the link, not to the viewer, and are fixed for its life: there is no way
	 * to show an existing link again, so there is no way to edit one either. Changing what a recipient
	 * may see means creating a new link and revoking this one — the same answer the hash-only storage
	 * already gives for a lost link.
	 *
	 * @param lockedParams parameter names mapped to a value or a list of values; null or empty creates
	 *                     an unrestricted link
	 */
	public String createShareToken(String reportId, Integer expiresInDays, Map<String, Object> lockedParams) {
		return createShareToken(reportId, expiresInDays, lockedParams, null);
	}

	/**
	 * Create a share link that also says who the recipient is: the attribute bag behind
	 * {@code ${dp_attr_<name>}}.
	 *
	 * <p>An embed token gets its attributes from the host application on every render; a share link
	 * has no application behind it, so the person creating the link says once, in the share dialog,
	 * what the recipient is - "customer_id = 4711" - and the link carries it for its whole life. Like
	 * the locks, and for the same reason, it cannot be edited afterwards.
	 *
	 * @param attributes name/value pairs, already checked by {@link CallerAttributes#validated}
	 */
	public String createShareToken(String reportId, Integer expiresInDays, Map<String, Object> lockedParams,
			Map<String, String> attributes) {
		return createShareToken(reportId, expiresInDays, lockedParams, attributes, null);
	}

	/**
	 * Create a share link that also opens the dashboards the report's published page embeds.
	 *
	 * <p>A gallery page is one report whose template is mostly other dashboards, so a link that opened
	 * only the page would show a screen of refused tiles. The list is read once, here, and stored with
	 * the link: what a link opens is therefore fixed for its life, exactly as its locks are. Editing
	 * the page afterwards - taking a dashboard off it, or adding one - changes nothing about a link
	 * somebody already holds. Revoke it and create a new one; the share dialog lists them.
	 *
	 * @param embeddedReports the report ids of the page's own {@code <rb-dashboard>} tags, as
	 *                        {@link EmbeddedReports} returns them; null or empty creates exactly the
	 *                        link the overload above does, and so does every link created before this
	 *                        column existed
	 */
	public String createShareToken(String reportId, @Nullable Integer expiresInDays, Map<String, Object> lockedParams,
			Map<String, String> attributes, List<String> embeddedReports) {

		if (StringUtils.isBlank(reportId))
			throw new IllegalArgumentException("reportId is required");

		byte[] random = new byte[32];
		new SecureRandom().nextBytes(random);
		String token = Base64.getUrlEncoder().withoutPadding().encodeToString(random);

		long tenantId = currentTenantId();
		String expiresAt = (expiresInDays == null || expiresInDays <= 0) ? null
				: "datetime('now', '+" + expiresInDays + " days')";

		String sql = "INSERT INTO share_token (tenant_id, resource_type, resource_id, token_hash, locked_params, attributes, embedded_reports, created_by, expires_at, created_at) "
				+ "VALUES (?, ?, ?, ?, ?, ?, ?, ?, " + (expiresAt == null ? "NULL" : expiresAt) + ", datetime('now'))";

		try (Connection conn = db.getConnection(); PreparedStatement ps = conn.prepareStatement(sql)) {
			ps.setLong(1, tenantId);
			ps.setString(2, RESOURCE_REPORT);
			ps.setString(3, reportId);
			ps.setString(4, hash(token));
			ps.setString(5, LockedParams.toJson(lockedParams));
			ps.setString(6, CallerAttributes.toJson(attributes));
			ps.setString(7, EmbeddedReports.toJson(embeddedReports));
			ps.setString(8, currentUsername());
			ps.executeUpdate();
		} catch (SQLException e) {
			throw new IllegalStateException("Could not create the share link", e);
		}

		log.info("Created a share link for report '{}'", reportId);
		return token;
	}

	/**
	 * @return the report the token opens, or empty when it is unknown, revoked or expired.
	 */
	public Optional<String> resolveReportId(String token) {
		return resolve(token).map(SharedReport::reportId);
	}

	/**
	 * @return the report the token opens <em>and</em> the parameter values it forces, or empty when the
	 *         link is unknown, revoked or expired. The locks have to come back with the report: a
	 *         caller that resolved one without the other would open the dashboard unrestricted.
	 */
	public Optional<SharedReport> resolve(String token) {

		if (StringUtils.isBlank(token))
			return Optional.empty();

		String sql = "SELECT resource_id, locked_params, attributes, embedded_reports FROM share_token WHERE token_hash = ? AND resource_type = ? "
				+ "AND (expires_at IS NULL OR expires_at > datetime('now'))";

		try (Connection conn = db.getConnection(); PreparedStatement ps = conn.prepareStatement(sql)) {
			ps.setString(1, hash(token.trim()));
			ps.setString(2, RESOURCE_REPORT);
			try (ResultSet rs = ps.executeQuery()) {
				return rs.next()
						? Optional.of(new SharedReport(rs.getString("resource_id"),
								LockedParams.fromJson(rs.getString("locked_params")),
								CallerAttributes.fromJson(rs.getString("attributes")),
								EmbeddedReports.fromJson(rs.getString("embedded_reports"))))
						: Optional.empty();
			}
		} catch (SQLException e) {
			// A failure to read must never be read as "allowed".
			log.error("Could not resolve a share token", e);
			return Optional.empty();
		}
	}

	/** Every live link for a report, so an administrator can see what is shared and revoke it. */
	public List<ShareLink> listShareLinks(String reportId) {

		List<ShareLink> links = new ArrayList<>();
		String sql = "SELECT id, resource_id, locked_params, attributes, embedded_reports, expires_at, created_at FROM share_token "
				+ "WHERE resource_type = ? AND resource_id = ? ORDER BY created_at DESC";

		try (Connection conn = db.getConnection(); PreparedStatement ps = conn.prepareStatement(sql)) {
			ps.setString(1, RESOURCE_REPORT);
			ps.setString(2, reportId);
			try (ResultSet rs = ps.executeQuery()) {
				while (rs.next())
					links.add(new ShareLink(rs.getLong("id"), rs.getString("resource_id"),
							LockedParams.fromJson(rs.getString("locked_params")),
							CallerAttributes.fromJson(rs.getString("attributes")),
							EmbeddedReports.fromJson(rs.getString("embedded_reports")),
							rs.getString("expires_at"), rs.getString("created_at")));
			}
		} catch (SQLException e) {
			throw new IllegalStateException("Could not list share links", e);
		}
		return links;
	}

	/**
	 * Revoke every link of one report, because the report itself is going.
	 *
	 * A link whose report has been deleted is not harmless: it opens a page that cannot answer, and
	 * it stays in the list of what is shared as if it still did. So unpublishing a dashboard and
	 * deleting the canvas that published it both say what they take away, and take it away for
	 * real (`ExploreDataService`).
	 *
	 * @return how many links were revoked, which is what the person was told would go.
	 */
	public int revokeAllFor(String reportId) {
		if (StringUtils.isBlank(reportId))
			return 0;
		try (Connection conn = db.getConnection(); PreparedStatement ps = conn.prepareStatement(
				"DELETE FROM share_token WHERE resource_type = ? AND resource_id = ?")) {
			ps.setString(1, RESOURCE_REPORT);
			ps.setString(2, reportId);
			int revoked = ps.executeUpdate();
			if (revoked > 0)
				log.info("Revoked {} share link(s) of report '{}'", revoked, reportId);
			return revoked;
		} catch (SQLException e) {
			throw new IllegalStateException("Could not revoke the share links of " + reportId, e);
		}
	}

	/** What became of a request to revoke a link. */
	public enum Revocation {
		REVOKED, NO_SUCH_LINK, NOT_YOURS
	}

	/**
	 * Revoke a link for the person asking: the person who created it, or an administrator. A link
	 * stored before creators were kept has none, so only an administrator revokes it.
	 */
	public Revocation revoke(long shareTokenId, String caller, boolean administrator) {
		String createdBy;
		try (Connection conn = db.getConnection();
				PreparedStatement ps = conn.prepareStatement("SELECT created_by FROM share_token WHERE id = ?")) {
			ps.setLong(1, shareTokenId);
			try (ResultSet rs = ps.executeQuery()) {
				if (!rs.next())
					return Revocation.NO_SUCH_LINK;
				createdBy = rs.getString("created_by");
			}
		} catch (SQLException e) {
			throw new IllegalStateException("Could not read the share link", e);
		}
		if (!administrator && (createdBy == null || !createdBy.equals(caller)))
			return Revocation.NOT_YOURS;
		revoke(shareTokenId);
		return Revocation.REVOKED;
	}

	/** Revocation is deletion: the link stops working on the next page load. */
	public void revoke(long shareTokenId) {
		try (Connection conn = db.getConnection();
				PreparedStatement ps = conn.prepareStatement("DELETE FROM share_token WHERE id = ?")) {
			ps.setLong(1, shareTokenId);
			ps.executeUpdate();
		} catch (SQLException e) {
			throw new IllegalStateException("Could not revoke the share link", e);
		}
	}

	// ============================================================
	// internals
	// ============================================================

	/**
	 * SHA-256 rather than BCrypt: a share token is 256 bits of randomness, not a human-chosen
	 * password, so there is nothing to brute-force and every lookup would otherwise pay a
	 * deliberately slow hash on a page load.
	 */
	private String hash(String token) {
		try {
			MessageDigest digest = MessageDigest.getInstance("SHA-256");
			return Base64.getUrlEncoder().withoutPadding()
					.encodeToString(digest.digest(token.getBytes(StandardCharsets.UTF_8)));
		} catch (Exception e) {
			throw new IllegalStateException("Could not hash the share token", e);
		}
	}

	/** The signed-in person or machine caller creating a link, or null when nobody is signed in. */
	private static String currentUsername() {
		Authentication auth = SecurityContextHolder.getContext().getAuthentication();
		return auth == null || !auth.isAuthenticated() || auth instanceof AnonymousAuthenticationToken ? null
				: auth.getName();
	}

	private long currentTenantId() {
		return iamService.findTenant(Tenant.DEFAULT_CODE).map(Tenant::id).orElse(1L);
	}

	/**
	 * A share link as shown to an administrator — never including the token itself, but including what
	 * it is restricted to, because "which links are wide open" is the question the list exists to
	 * answer.
	 */
	public record ShareLink(long id, String reportId, Map<String, Object> lockedParams,
			Map<String, String> attributes, List<String> embeddedReports, String expiresAt, String createdAt) {
	}

	/**
	 * What a live share token opens, and what it says about whoever opened it: the locks it forces
	 * and the attributes {@code ${dp_attr_<name>}} reads. All three travel together, because a caller
	 * that resolved the report without them would open the dashboard unrestricted.
	 */
	public record SharedReport(String reportId, Map<String, Object> lockedParams, Map<String, String> attributes,
			List<String> embeddedReports) {

		/** A link that locks what it locks and says nothing about who opened it. */
		public SharedReport(String reportId, Map<String, Object> lockedParams) {
			this(reportId, lockedParams, Map.of(), List.of());
		}

		/** A link to one dashboard alone: it embeds nothing, as every stored link did before the column. */
		public SharedReport(String reportId, Map<String, Object> lockedParams, Map<String, String> attributes) {
			this(reportId, lockedParams, attributes, List.of());
		}
	}
}
