package com.flowkraft.iam.dtos;

import org.springframework.lang.Nullable;

/**
 * The body of {@code PUT /api/iam/users/{username}/password}.
 *
 * @param password the new password
 */
public record PasswordRequest(@Nullable String password) {
}
