package com.flowkraft.iam.dtos;

import org.springframework.lang.Nullable;

/**
 * The body of {@code POST /api/iam/tenants}.
 *
 * @param code        the tenant's code, unique
 * @param displayName its name as people read it
 * @param homeDir     its folder; optional
 */
public record TenantRequest(@Nullable String code, @Nullable String displayName, @Nullable String homeDir) {
}
