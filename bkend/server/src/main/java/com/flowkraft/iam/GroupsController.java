package com.flowkraft.iam;

import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.lang.Nullable;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.flowkraft.common.ApiAreas;
import com.flowkraft.common.ErrorAnswer;
import com.flowkraft.iam.dashboards.DashboardGrants;
import com.flowkraft.iam.dtos.GroupDto;
import com.flowkraft.iam.dtos.GroupRequest;
import com.flowkraft.iam.limits.LimitSettings;
import com.flowkraft.iam.limits.LimitsService;
import com.flowkraft.iam.model.Tenant;
import com.flowkraft.iam.model.UserGroup;
import com.flowkraft.iam.reports.ReportGrants;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * Group administration — {@code ADMIN} only, the same rule and the same shape as
 * {@link UsersController}, which is the screen these endpoints sit next to.
 *
 * <p>A separate controller rather than more methods on that one: groups are their own tab, their own
 * service and their own four failures, and the users file is already long.
 */
@RestController
@RequestMapping(value = "/api/iam/groups", produces = MediaType.APPLICATION_JSON_VALUE)
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = ApiAreas.USERS_AND_GROUPS)
public class GroupsController {

	@Autowired
	private LimitsService limitsService;

	@Autowired
	private IamService iamService;

	@Autowired
	private DashboardGrants dashboardGrants;

	@Autowired
	private ReportGrants reportGrants;

	@Operation(summary = "The groups")
	@GetMapping
	public List<GroupDto> listGroups(@RequestParam(required = false) String tenantCode) {
		return limitsService.groupsInTenant(resolveTenantCode(tenantCode)).stream().map(this::toDto).toList();
	}

	@Operation(summary = "Creates a group")
	@PostMapping
	public ResponseEntity<?> createGroup(@RequestBody GroupRequest body) {
		try {
			// Checked before the group exists, for the same reason createUser checks its group ids first:
			// a body naming a dashboard that is not one must create nothing at all.
			List<String> dashboards = dashboardGrants.validated(body.dashboards());
			String defaultDashboard = dashboardGrants.validatedDefault(dashboards, body.defaultDashboard());
			List<String> reports = reportGrants.validated(body.reports());

			UserGroup created = limitsService.createGroup(resolveTenantCode(body.tenantCode()), nameIn(body),
					LimitSettings.parseObject(body.settings()));

			dashboardGrants.setGroupDashboards(created.id(), dashboards, defaultDashboard);
			reportGrants.setGroupReports(created.id(), reports);

			return ResponseEntity.status(HttpStatus.CREATED).body(toDto(reload(created)));

		} catch (LimitsService.GroupNameTakenException e) {
			return ErrorAnswer.of(HttpStatus.CONFLICT, e.getMessage());

		} catch (IllegalArgumentException e) {
			return ErrorAnswer.of(HttpStatus.BAD_REQUEST, e.getMessage());
		}
	}

	@Operation(summary = "Saves a group")
	@PutMapping("/{groupId}")
	public ResponseEntity<?> updateGroup(@PathVariable long groupId, @RequestBody GroupRequest body) {
		try {
			List<String> dashboards = dashboardGrants.validated(body.dashboards());
			String defaultDashboard = dashboardGrants.validatedDefault(dashboards, body.defaultDashboard());
			List<String> reports = reportGrants.validated(body.reports());

			UserGroup updated = limitsService.updateGroup(groupId, nameIn(body),
					LimitSettings.parseObject(body.settings()));
			dashboardGrants.setGroupDashboards(groupId, dashboards, defaultDashboard);
			reportGrants.setGroupReports(groupId, reports);

			return ResponseEntity.ok(toDto(reload(updated)));

		} catch (LimitsService.UnknownGroupException e) {
			return ErrorAnswer.of(HttpStatus.NOT_FOUND, e.getMessage());

		} catch (LimitsService.GroupNameTakenException e) {
			return ErrorAnswer.of(HttpStatus.CONFLICT, e.getMessage());

		} catch (IllegalArgumentException e) {
			return ErrorAnswer.of(HttpStatus.BAD_REQUEST, e.getMessage());
		}
	}

	@Operation(summary = "Deletes a group")
	@DeleteMapping("/{groupId}")
	public ResponseEntity<?> deleteGroup(@PathVariable long groupId) {
		try {
			limitsService.deleteGroup(groupId);
			return ResponseEntity.noContent().build();

		} catch (LimitsService.UnknownGroupException e) {
			return ErrorAnswer.of(HttpStatus.NOT_FOUND, e.getMessage());

		} catch (LimitsService.GroupHasMembersException e) {
			// 409 rather than a cascade: deleting a group would otherwise quietly change what its
			// members may do.
			return ErrorAnswer.of(HttpStatus.CONFLICT, e.getMessage());
		}
	}

	// ============================================================
	// helpers
	// ============================================================

	private GroupDto toDto(UserGroup group) {
		return new GroupDto(group.id(), group.name(), group.slug(), LimitSettings.parse(group.settingsJson()),
				limitsService.membersOf(group.id()), reportGrants.reportsOfGroup(group.id()),
				dashboardGrants.dashboardsOfGroup(group.id()), group.defaultDashboard());
	}

	/** The default dashboard is a column, so the row has to be read again after it is written. */
	private UserGroup reload(UserGroup group) {
		return limitsService.findGroup(group.id()).orElse(group);
	}

	/** The group's name; absent reads as blank, which the service refuses with its own message. */
	private static String nameIn(GroupRequest body) {
		String name = body.name();
		return name == null ? "" : name;
	}

	/** Default to the caller's own tenant — all a single-tenant deployment ever needs. */
	private String resolveTenantCode(@Nullable String requested) {
		if (requested != null && !requested.isBlank())
			return requested;

		String username = SecurityContextHolder.getContext().getAuthentication().getName();

		return iamService.findUser(username).map(u -> iamService.membershipsOf(u.id()).keySet().stream().findFirst()
				.orElse(Tenant.DEFAULT_CODE)).orElse(Tenant.DEFAULT_CODE);
	}
}
