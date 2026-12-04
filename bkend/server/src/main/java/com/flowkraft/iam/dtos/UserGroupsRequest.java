package com.flowkraft.iam.dtos;

import java.util.List;

import org.springframework.lang.Nullable;

/**
 * The body of {@code PUT /api/iam/users/{username}/groups}: exactly the groups the user is in afterwards.
 *
 * @param groupIds the groups' ids; absent means none
 */
public record UserGroupsRequest(@Nullable List<Long> groupIds) {
}
