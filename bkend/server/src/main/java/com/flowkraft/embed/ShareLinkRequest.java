package com.flowkraft.embed;

import java.util.Map;

import org.springframework.lang.Nullable;

/**
 * The body of {@code POST /api/embed/share-link}: which dashboard, until when, and what the link fixes.
 *
 * @param reportId      the dashboard; required
 * @param expiresInDays the link's life in days; absent: it never expires on its own and can only be revoked
 * @param lockedParams  the parameter values fixed for the link's life, e.g. {@code {"region": "EU"}}
 * @param attributes    who the recipient is, for the widgets that filter with {@code ${dp_attr_<name>}}
 */
public record ShareLinkRequest(@Nullable String reportId, @Nullable Integer expiresInDays,
		@Nullable Map<String, Object> lockedParams, @Nullable Map<String, Object> attributes) {
}
