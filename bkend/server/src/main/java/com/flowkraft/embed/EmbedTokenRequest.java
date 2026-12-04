package com.flowkraft.embed;

import java.util.Map;

import org.springframework.lang.Nullable;

/**
 * The body of {@code POST /api/embed/token}: which dashboard, for how long, and for whom.
 *
 * @param reportId     the dashboard; required
 * @param ttlSeconds   how long the token lives; absent: {@link EmbedTokenService#DEFAULT_TTL_SECONDS}
 * @param lockedParams the parameter values forced on whoever the page is rendered for, e.g. {@code {"region": "EU"}}
 * @param attributes   who the viewer is, for the widgets that filter with {@code ${dp_attr_<name>}}
 * @param tz           the time zone the viewer reads in
 * @param locale       the language tag the viewer reads in
 */
public record EmbedTokenRequest(@Nullable String reportId, @Nullable Long ttlSeconds,
		@Nullable Map<String, Object> lockedParams, @Nullable Map<String, Object> attributes, @Nullable String tz,
		@Nullable String locale) {
}
