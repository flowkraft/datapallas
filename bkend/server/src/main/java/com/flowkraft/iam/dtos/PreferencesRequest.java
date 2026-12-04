package com.flowkraft.iam.dtos;

import org.springframework.lang.Nullable;

/**
 * The body of {@code PUT /api/iam/users/{username}/preferences} and {@code PUT /api/iam/tenants/{tenantCode}/preferences}.
 * Blank clears a value: a person's then comes from the tenant, a tenant's from the server.
 *
 * @param timezone an IANA zone, such as Europe/Berlin
 * @param locale   a language tag, such as en-GB
 */
public record PreferencesRequest(@Nullable String timezone, @Nullable String locale) {
}
