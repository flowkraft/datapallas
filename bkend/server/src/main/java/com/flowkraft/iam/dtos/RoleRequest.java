package com.flowkraft.iam.dtos;

import org.springframework.lang.Nullable;

/**
 * The body of {@code PUT /api/iam/users/{username}/role}.
 *
 * @param role       one of ADMIN, REPORT_AUTHOR, JOB_OPERATOR, DASHBOARD_VIEWER; required
 * @param tenantCode absent: the caller's own tenant
 */
public record RoleRequest(@Nullable String role, @Nullable String tenantCode) {
}
