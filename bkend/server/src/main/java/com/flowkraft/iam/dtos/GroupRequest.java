package com.flowkraft.iam.dtos;

import java.util.List;
import java.util.Map;

import org.springframework.lang.Nullable;

/**
 * The body of {@code POST /api/iam/groups} and {@code PUT /api/iam/groups/{groupId}}. The dialog sends the whole set
 * of ticked boxes, so an absent list means none, the same as an empty one.
 *
 * @param name             the group's name
 * @param tenantCode       on create only; absent: the caller's own tenant
 * @param settings         the group's limits; an unknown key is a 400, never a setting that saves and is never read
 * @param dashboards       the report ids of the dashboards the group sees
 * @param defaultDashboard the one of them its viewers open on
 * @param reports          the report ids the group may open; none named: the group narrows nobody
 */
public record GroupRequest(@Nullable String name, @Nullable String tenantCode, @Nullable Map<String, Object> settings,
		@Nullable List<String> dashboards, @Nullable String defaultDashboard, @Nullable List<String> reports) {
}
