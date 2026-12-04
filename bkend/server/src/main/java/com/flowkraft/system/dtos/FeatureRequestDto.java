package com.flowkraft.system.dtos;

import org.springframework.lang.Nullable;

/**
 * The body of {@code POST /api/system/feedback/feature-request}: the request itself.
 *
 * @param subject its subject line
 * @param message what is asked for
 */
public record FeatureRequestDto(@Nullable String subject, @Nullable String message) {
}
