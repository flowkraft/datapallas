package com.flowkraft.common;

import org.springframework.context.annotation.Configuration;

import io.swagger.v3.oas.annotations.OpenAPIDefinition;
import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * The areas of the REST API (argus/api-contracts/contracts/common/areas.txt), as Swagger groups its endpoints: one
 * OpenAPI tag per area, in the file's order, described by the area's use cases. A controller names its area with
 * one of these names; a controller that serves two areas names it on each endpoint. The server's pages are no area
 * of the API: Swagger leaves them out.
 */
@Configuration
@OpenAPIDefinition(tags = {
		@Tag(name = ApiAreas.JOBS, description = "burst, generate, merge, distribute, QA test runs, pause, resume, "
				+ "cancel, logs"),
		@Tag(name = ApiAreas.REPORTS, description = "configure a report: its settings, template, data source and "
				+ "scripts; list, create, duplicate, delete, restore defaults"),
		@Tag(name = ApiAreas.REPORT_DATA, description = "what dashboards, datatables with paging, pivot tables and "
				+ "cubes read, in DataPallas and in portals (the viewer's side)"),
		@Tag(name = ApiAreas.CUBES, description = "define a cube, query it, drill, see its SQL (the author's side)"),
		@Tag(name = ApiAreas.DSL, description = "parse and serialize the text of every DSL (the Agora's editors)"),
		@Tag(name = ApiAreas.CANVASES, description = "explore data on a canvas, save it, the demos, export it to a "
				+ "dashboard"),
		@Tag(name = ApiAreas.QUERIES, description = "run ad-hoc SQL or a data script, query a file (the author's "
				+ "side)"),
		@Tag(name = ApiAreas.CONNECTIONS, description = "databases, mail and SMS servers: list, edit, test, schema, "
				+ "sample data, seed"),
		@Tag(name = ApiAreas.EMBEDDING, description = "the embed tokens portals mint, share links"),
		@Tag(name = ApiAreas.SYSTEM, description = "files, licence, services, info, gallery, preferences, AI "
				+ "prompts, the signed-in author's template values"),
		@Tag(name = ApiAreas.USERS_AND_GROUPS, description = "users, groups and the dashboards they see"),
		@Tag(name = ApiAreas.SIGN_IN, description = "sign in and out, the signed-in user and their dashboards") })
public class ApiAreas {

	public static final String JOBS = "jobs";
	public static final String REPORTS = "reports";
	public static final String REPORT_DATA = "report-data";
	public static final String CUBES = "cubes";
	public static final String DSL = "dsl";
	public static final String CANVASES = "canvases";
	public static final String QUERIES = "queries";
	public static final String CONNECTIONS = "connections";
	public static final String EMBEDDING = "embedding";
	public static final String SYSTEM = "system";
	public static final String USERS_AND_GROUPS = "users-and-groups";
	public static final String SIGN_IN = "sign-in";
}
