package com.flowkraft.cubes;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import com.flowkraft.reporting.dsl.cube.CubeOptions;
import com.flowkraft.reporting.dsl.cube.CubeRules;

/**
 * Generates SQL from a CubeOptions definition + user field selections.
 *
 * <p><b>ANSI SQL only — no vendor branch in this file.</b> Vendor forms live in
 * {@link CubeSqlDialect}, which is the only place one may be written.
 *
 * Features:
 * - Auto-JOIN: detects cross-table dimension references and adds LEFT JOIN clauses
 * - Segments: selected segments become WHERE clauses
 * - Measure filters, {@code case} dimensions and calculated {@code number} measures
 * - Time granularity: a {@code .day|week|month|quarter|year} suffix on a time dimension
 */
public class CubeSqlGenerator {

	/** The alias an {@code sql}-based cube gets when it declares none: MySQL 8 rejects {@code cube}. */
	static final String DEFAULT_SQL_CUBE_ALIAS = "cube_src";

	/**
	 * The measure types the generator knows. A measure with no type is a {@code count}, as it has
	 * always been; anything else is a mistake in the cube and is refused rather than answered with
	 * a silent {@code COUNT(*)} that looks like a real number.
	 */
	static final List<String> MEASURE_TYPES = List.of(
			"count", "countUnique", "sum", "average", "minimum", "maximum", "calculated");

	/** {@code ${Something}} — a measure reference inside a {@code calculated} measure. */
	private static final Pattern PLACEHOLDER = Pattern.compile("\\$\\{([^}]*)\\}");

	/** {@code ${table}}: the cube's own table, in every piece of SQL the cube writes. */
	private static final String TABLE_PLACEHOLDER = "${" + CubeRules.TABLE + "}";

	/**
	 * Generate SQL from cube metadata + user selections.
	 */
	public static String generateSql(
			CubeOptions cube,
			List<String> selectedDimensions,
			List<String> selectedMeasures,
			String dbVendor) {
		return generateSql(cube, selectedDimensions, selectedMeasures, List.of(), dbVendor);
	}

	/**
	 * One structured query, from the request the caller sent.
	 *
	 * <p>The request's keys: {@code dimensions}, {@code measures}, {@code segments},
	 * {@code granularities}, {@code filters}, {@code order} and {@code limit}.
	 */
	@SuppressWarnings("unchecked")
	public static CubeQuery buildQuery(CubeOptions cube, Map<String, Object> request, String dbVendor) {

		List<String> dimensions = new ArrayList<>(requestedList(request, "dimensions"));
		List<String> measures = requestedList(request, "measures");
		List<String> segments = requestedList(request, "segments");

		// A granularity may arrive either as a map or already glued to the dimension's name
		// (OrderDate.month). Inside, there is only the glued form.
		Object granularities = request.get("granularities");
		if (granularities instanceof Map) {
			for (Map.Entry<String, Object> asked : ((Map<String, Object>) granularities).entrySet()) {
				String granularity = Objects.toString(asked.getValue(), "").trim();
				if (granularity.isEmpty()) continue;
				for (int i = 0; i < dimensions.size(); i++) {
					if (dimensions.get(i).equals(asked.getKey())) {
						dimensions.set(i, asked.getKey() + "." + granularity);
					}
				}
			}
		}

		List<Map<String, Object>> filters = new ArrayList<>();
		if (request.get("filters") instanceof List) {
			for (Object one : (List<Object>) request.get("filters")) {
				if (one instanceof Map) filters.add((Map<String, Object>) one);
			}
		}

		List<String> order = new ArrayList<>();
		if (request.get("order") instanceof List) {
			for (Object one : (List<Object>) request.get("order")) {
				if (one instanceof Map) {
					Map<String, Object> entry = (Map<String, Object>) one;
					String direction = Objects.toString(entry.get("dir"), "").trim();
					order.add(Objects.toString(entry.get("member"), "") + (direction.isEmpty() ? "" : " " + direction));
				} else if (one != null) {
					order.add(one.toString());
				}
			}
		}

		Integer limit = request.get("limit") instanceof Number
				? ((Number) request.get("limit")).intValue()
				: null;

		return build(cube, dimensions, measures, segments, order, filters, limit, dbVendor);
	}

	/** A request key's list of names; none when the key is absent. */
	@SuppressWarnings("unchecked")
	private static List<String> requestedList(Map<String, Object> request, String key) {

		Object value = request.get(key);
		if (!(value instanceof List)) return List.of();

		List<String> names = new ArrayList<>();
		for (Object one : (List<Object>) value) {
			if (one != null) names.add(one.toString());
		}
		return names;
	}

	/**
	 * Generate SQL from cube metadata + user selections + active segments.
	 */
	public static String generateSql(
			CubeOptions cube,
			List<String> selectedDimensions,
			List<String> selectedMeasures,
			List<String> selectedSegments,
			String dbVendor) {
		return generateSql(cube, selectedDimensions, selectedMeasures, selectedSegments, List.of(), dbVendor);
	}

	/**
	 * The cube a request asks for, in a file that may hold several.
	 *
	 * <p>A file has at most one unnamed cube — {@code cube { … }} — and any number of named ones,
	 * {@code cube('sales') { … }}. An empty name asks for the unnamed one; a name asks for that
	 * cube. Anything else is a mistake in the request and is answered with the names the file
	 * actually has, never with "No table", which says nothing about what to pick.
	 *
	 * <p>The picked cube keeps the file's named cubes, because a {@code subQuery} dimension counts
	 * on one of them.
	 */
	public static CubeOptions pickCube(CubeOptions file, String cubeName) {
		if (file == null) {
			throw new IllegalArgumentException("There is no cube to generate SQL from.");
		}
		Map<String, CubeOptions> named = file.getNamedOptions() == null
				? Map.of()
				: file.getNamedOptions();
		String wanted = Objects.toString(cubeName, "").trim();

		if (wanted.isEmpty()) {
			boolean hasUnnamed = file.getTable() != null || file.getSql() != null
					|| (file.getDimensions() != null && !file.getDimensions().isEmpty());
			if (hasUnnamed) return file;
			throw new IllegalArgumentException("This file holds only named cubes, so the request must say "
					+ "which one to use. Its cubes are: " + String.join(", ", named.keySet()) + ".");
		}

		CubeOptions picked = named.get(wanted);
		if (picked != null && picked.getNamedOptions() != null && picked.getNamedOptions().isEmpty()) {
			// A named cube keeps its neighbours, because a subQuery dimension reads one of them.
			// Itself is left out: a cube is not its own neighbour.
			Map<String, CubeOptions> neighbours = new LinkedHashMap<>(named);
			neighbours.remove(wanted);
			picked.setNamedOptions(neighbours);
		}
		if (picked == null) {
			throw new IllegalArgumentException("This file has no cube named '" + wanted + "'. Its cubes are: "
					+ String.join(", ", named.keySet()) + ".");
		}
		return picked;
	}

	/**
	 * Generate SQL from cube metadata + user selections, active segments and an order.
	 *
	 * @param requestOrder what the caller asks to order by, each entry a selected member's name
	 *                     followed by an optional {@code asc} or {@code desc}. Empty lets the
	 *                     cube's own {@code order} keys speak, and then the default rule.
	 */
	public static String generateSql(
			CubeOptions cube,
			List<String> selectedDimensions,
			List<String> selectedMeasures,
			List<String> selectedSegments,
			List<String> requestOrder,
			String dbVendor) {

		return build(cube, selectedDimensions, selectedMeasures, selectedSegments, requestOrder,
				List.of(), null, dbVendor).toInlineSql(dbVendor);
	}

	/**
	 * The one builder every entry point goes through.
	 *
	 * <p>Almost every query is the plain grouped one below. A measure that is read over the
	 * finished groups instead of inside them — a share of the total, a running total, the same
	 * period a year earlier — turns that query into the subquery of one more SELECT, and
	 * {@link CubeAnalysis} writes the outer layer, calling back into {@link #plain} for the inside.
	 */
	private static CubeQuery build(
			CubeOptions cube,
			List<String> selectedDimensions,
			List<String> selectedMeasures,
			List<String> selectedSegments,
			List<String> requestOrder,
			List<Map<String, Object>> filters,
			Integer limit,
			String dbVendor) {

		if (!CubeAnalysis.analyticsOf(cube, selectedMeasures).isEmpty()) {
			return CubeAnalysis.analysedQuery(cube, selectedDimensions, selectedMeasures,
					selectedSegments, requestOrder, filters, limit, dbVendor);
		}

		return plain(cube, selectedDimensions, selectedMeasures, selectedSegments, requestOrder,
				filters, limit, dbVendor, Nested.whole()).query();
	}

	/**
	 * One grouped query, in pieces: its {@code WITH}, its {@code SELECT}, and what it returns.
	 *
	 * <p>It is handed out in pieces rather than as one string because the analysis layer has to
	 * keep the {@code WITH} at the very front — Oracle and SQL Server both reject one inside a
	 * derived table — and has to know which alias is the date column before it can write a window
	 * that runs along it.
	 *
	 * @param with           the {@code WITH …} clause, or empty
	 * @param body           the {@code SELECT …}, which stands alone as a subquery
	 * @param tail           what a vendor needs after the whole statement; nothing may follow it
	 * @param orderAliases   the order this query chose, each part already quoted, for a caller that
	 *                       wraps the query and wants to keep that order
	 * @param timeAlias      the first ticked time dimension's alias, or null if none was ticked
	 * @param timeGranularity that dimension's grain, or null when it was asked for without one
	 */
	record Plain(String with, String body, String tail, List<String> dimensionAliases,
			List<String> measureAliases, String timeAlias, String timeGranularity,
			List<String> orderAliases, Map<String, Object> params) {

		/** The whole statement, as every entry point but the analysis layer wants it. */
		CubeQuery query() {
			return new CubeQuery(nothingUnresolvedLeft(with + body + tail), params);
		}
	}

	/**
	 * How far forward a prior-period query moves its time dimension.
	 *
	 * <p>The query {@code p} groups the rows of an earlier period, and its ticked date is moved
	 * forward by the interval so that last March comes out as this March and the two rows meet on
	 * a plain equality. The move happens before the truncation, not after: a month-grained query
	 * shifted by a week must land on a month start, and truncating first would leave it a week
	 * past one.
	 */
	record Shift(int amount, String unit) {
	}

	/**
	 * What makes a query a part of a bigger one rather than the whole of it.
	 *
	 * @param binder  where values are bound. It is shared between the queries of one statement, so
	 *                two of them cannot give two different values the same name.
	 * @param tag     what this query's internal table names end in, so that the fan-out rewrite of
	 *                two queries standing side by side in one {@code WITH} cannot collide
	 * @param shift   null for an ordinary query; the interval a prior-period query moves its time
	 *                dimension forward by
	 * @param ordered false to leave the ORDER BY out and hand it back instead. A subquery may not
	 *                carry one: SQL Server rejects an ORDER BY in a derived table outright, and
	 *                where it is accepted it is still meaningless, because the query that reads
	 *                the subquery is the one whose order the rows come back in.
	 */
	record Nested(Binder binder, String tag, Shift shift, boolean ordered) {

		/** A query that is the whole statement: its own values, no tag, no shift, its own order. */
		static Nested whole() {
			return new Nested(new Binder(), "", null, true);
		}
	}

	/** A query there is nothing to write: the reason stands where the SQL would. */
	private static Plain nothing(String reason) {
		return new Plain("", reason, "", List.of(), List.of(), null, null, List.of(), Map.of());
	}

	/**
	 * The plain grouped query: the SQL, with a placeholder wherever a filter carried a value, and
	 * those values typed by the member they filter.
	 *
	 * @param nested what makes this query a part of a bigger one — {@link Nested#whole()} when it
	 *               is the whole statement
	 */
	static Plain plain(
			CubeOptions cube,
			List<String> selectedDimensions,
			List<String> selectedMeasures,
			List<String> selectedSegments,
			List<String> requestOrder,
			List<Map<String, Object>> filters,
			Integer limit,
			String dbVendor,
			Nested nested) {

		String vendor = CubeSqlDialect.key(dbVendor);
		Binder binder = nested.binder();
		String tag = nested.tag();
		Shift shift = nested.shift();

		// Resolve the source table.
		if (cube.getTable() == null && cube.getSql() == null) {
			return nothing("-- No table or sql defined in cube");
		}

		// The FROM clause, and the name every ${table} expands to. An sql-based cube is a derived
		// table, so it needs an alias to be referenced at all; a table cube is referenced by its
		// own rendered name, or by its alias when it declares one.
		String fromSource;
		String cubeRef;
		String alias = Objects.toString(cube.getAlias(), "").trim();
		if (cube.getTable() != null) {
			String table = CubeSqlDialect.quoteIdent(cube.getTable(), vendor);
			// No AS before a table alias: Oracle rejects it, and no vendor needs it.
			fromSource = alias.isEmpty() ? table : table + " " + alias;
			cubeRef = alias.isEmpty() ? table : alias;
		} else {
			if (alias.isEmpty()) alias = DEFAULT_SQL_CUBE_ALIAS;
			cubeRef = alias;
			fromSource = "(" + cube.getSql() + ") " + alias;
		}

		// Collect all SQL expressions to detect which joined tables are referenced
		Set<String> referencedTables = new LinkedHashSet<>();
		List<Column> columns = new ArrayList<>();
		List<String> measureNames = new ArrayList<>();

		// Dimensions → SELECT + GROUP BY. One dimension is usually one column, and a geo dimension
		// is two: a pair of coordinates is not a value to group by on its own.
		for (String requested : selectedDimensions) {
			String dimName = requested;
			String granularity = null;

			Map<String, Object> dim = findMember(cube.getDimensions(), requested);
			if (dim == null) {
				// Not a dimension under that name: it may carry a granularity suffix,
				// OrderDate.month, the form the old three lists speak.
				int dot = requested.lastIndexOf('.');
				if (dot > 0) {
					Map<String, Object> base = findMember(cube.getDimensions(), requested.substring(0, dot));
					if (base != null) {
						dim = base;
						dimName = requested.substring(0, dot);
						granularity = requested.substring(dot + 1);
					}
				}
			}
			if (dim == null) {
				// A name the cube has not got. Dropping it quietly would answer a DIFFERENT question
				// than the one asked - the same rows, grouped by less - and the caller would never
				// know. A measure it has not got is already refused, and so is a filter and an
				// order on one; a dimension is refused the same way, and the endpoint answers it
				// as a 400.
				throw new IllegalArgumentException("Dimension '" + requested
						+ "' is not a dimension of this cube. Its dimensions are: "
						+ memberNames(cube.getDimensions()) + ".");
			}

			refuseWhatTheCubeGotWrong(cube, "dimension", dim);

			String type = Objects.toString(dim.get("type"), "").trim().toLowerCase();
			String declaredOrder = Objects.toString(dim.get("order"), null);

			if ("geo".equals(type)) {
				for (String corner : List.of("latitude", "longitude")) {
					String cornerSql = CubeRules.cornerSql(dim, corner).replace(TABLE_PLACEHOLDER, cubeRef);
					detectReferencedTables(cornerSql, cube, referencedTables);
					Column column = new Column(dimName + ("latitude".equals(corner) ? "_lat" : "_lng"),
							cornerSql, dimName);
					column.geo = true;
					columns.add(column);
				}
				continue;
			}

			Column column;
			if (CubeRules.isTrue(dim.get("subQuery"))) {
				column = new Column(dimName, subQueryExpression(dim, dimName, cube, cubeRef, vendor), dimName);
				column.subQuery = true;
			} else {
				column = new Column(dimName,
						dimensionExpression(dim, dimName, granularity, cube, cubeRef, vendor, referencedTables,
								shift),
						dimName);
			}
			column.order = declaredOrder;
			column.time = "time".equals(type);
			column.granularity = granularity;
			columns.add(column);
		}

		// A subQuery is a correlated subquery, and SQL Server and Oracle reject one inside GROUP
		// BY. So as soon as one is picked the query takes a two-level form: the subquery is
		// computed once per row of the main table, in an inner SELECT, and the outer query groups
		// by its alias.
		TwoLevel twoLevel = null;
		for (Column column : columns) {
			if (column.subQuery) twoLevel = new TwoLevel();
		}

		// Measures → SELECT with aggregation. In the two-level form each aggregate is taken over
		// the inner query's own column, so the value is still computed once per row.
		List<String> measureExprs = new ArrayList<>();
		List<String> mainTableMeasureExprs = new ArrayList<>();
		for (String measName : selectedMeasures) {
			Map<String, Object> meas = findMember(cube.getMeasures(), measName);
			if (meas == null) continue;
			refuseWhatTheCubeGotWrong(cube, "measure", meas);
			measureNames.add(measName);
			measureExprs.add(measureExpression(measName, cube, cubeRef, vendor, referencedTables,
					new ArrayDeque<>(), twoLevel));
			mainTableMeasureExprs.add(twoLevel == null
					? measureExprs.get(measureExprs.size() - 1)
					: measureExpression(measName, cube, cubeRef, vendor, referencedTables,
							new ArrayDeque<>(), null));
		}

		if (columns.isEmpty() && measureNames.isEmpty()) {
			return nothing("-- No fields selected");
		}

		// Build a join lookup map for via-chain walking
		Map<String, Map<String, Object>> joinByName = new LinkedHashMap<>();
		if (cube.getJoins() != null) {
			for (Map<String, Object> join : cube.getJoins()) {
				String n = Objects.toString(join.get("name"), "");
				if (!n.isEmpty()) joinByName.put(n, join);
			}
		}

		// Segments become WHERE clauses. Each one is wrapped in its own parentheses, so a segment
		// containing OR cannot swallow the segment next to it, and a segment on a joined table
		// brings that join in exactly as a dimension would.
		List<String> whereClauses = new ArrayList<>();

		// The cube's access filter comes first, and is the one condition no request can leave out:
		// it is written by the author of the cube, not asked for by the caller, and it is here on
		// every SELECT this builder writes - the query, its totals, its drill, and the filter
		// options list the generator writes when the author wrote none. Its own brackets keep an
		// OR inside it from swallowing the conditions next to it, exactly as a segment's do. The
		// ${dp_…} variables it names are left standing: whoever runs the SQL binds their own
		// values, and the text itself says nothing about any one person.
		String accessFilter = Objects.toString(cube.getAccessFilter(), "").trim();
		if (!accessFilter.isEmpty()) {
			String condition = accessFilter.replace(TABLE_PLACEHOLDER, cubeRef);
			detectReferencedTables(condition, cube, referencedTables);
			whereClauses.add("(" + condition + ")");
		}

		// Then the cube's own conditions (R1), in the order the cube file writes them. The raw
		// form is written as it stands, with ${table} expanded and every ${name} left standing -
		// the same treatment a ${dp_…} gets, and for the same reason: nobody has answered anything
		// at generation time. The text is therefore the export form a published dashboard binds at
		// run time, and CubeVariableBinding turns it into the bound form the live cube runs.
		//
		// Its own brackets, like a segment's, so an OR inside one cannot swallow the condition next
		// to it; and one line each, because a dashboard parameter left empty drops its own line out
		// of the WHERE (SqlParameterLines) and leaves the rest of the question standing. The DSL
		// folds a condition written over several lines onto one, and CubeRules says what a raw
		// condition may not hold.
		//
		// The native form is not written here at all: it is added to the query as a viewer's filter
		// on that member is, below, so a condition on a dimension is a WHERE, one on a measure is a
		// HAVING, and a between on a time dimension is a time filter that earlierBy moves.
		List<Map<String, Object>> cubeConditions = new ArrayList<>();
		if (cube.getConditions() != null) {
			for (Map<String, Object> cubeCondition : cube.getConditions()) {
				if (cubeCondition.containsKey("member")) {
					cubeConditions.add(cubeCondition);
					continue;
				}
				String condition = Objects.toString(cubeCondition.get("sql"), "").trim();
				if (condition.isEmpty()) continue;
				condition = condition.replace(TABLE_PLACEHOLDER, cubeRef);
				detectReferencedTables(condition, cube, referencedTables);
				whereClauses.add("(" + condition + ")");
			}
		}

		if (selectedSegments != null && !selectedSegments.isEmpty() && cube.getSegments() != null) {
			for (String segName : selectedSegments) {
				Map<String, Object> seg = findMember(cube.getSegments(), segName);
				if (seg != null) {
					refuseWhatTheCubeGotWrong(cube, "segment", seg);
					for (String segSql : CubeRules.texts(seg.get("where"))) {
						segSql = segSql.replace(TABLE_PLACEHOLDER, cubeRef);
						detectReferencedTables(segSql, cube, referencedTables);
						whereClauses.add("(" + segSql + ")");
					}
				}
			}
		}

		// Value filters. A filter on a dimension narrows the rows (WHERE); a filter on a measure
		// narrows the answers (HAVING), and is written further down, once it is known whether the
		// no-double-counting rewrite is in the way. A filter works on a dimension whether or not it
		// was selected, and brings that dimension's joins exactly as a selected one would.
		List<Map<String, Object>> measureFilters = new ArrayList<>();
		List<Map<String, Object>> allFilters = new ArrayList<>(cubeConditions);
		allFilters.addAll(filters);
		for (int f = 0; f < allFilters.size(); f++) {
			Map<String, Object> filter = allFilters.get(f);
			// The cube's own conditions come first in this list, and a prior-period query treats
			// them differently from the viewer's filters: see the time dimension's expression below.
			boolean ofTheCube = f < cubeConditions.size();

			// A condition the server wrote out of the cube's own text, not a member and a value:
			// a drilled measure's own `filters` are SQL, and the rows behind its number are the
			// rows it counted (W4.6). See SERVER_CONDITION on why a request can never carry one.
			String serverCondition = Objects.toString(filter.get(SERVER_CONDITION), "").trim();
			if (!serverCondition.isEmpty()) {
				String condition = serverCondition.replace(TABLE_PLACEHOLDER, cubeRef);
				detectReferencedTables(condition, cube, referencedTables);
				whereClauses.add("(" + condition + ")");
				continue;
			}

			String member = Objects.toString(filter.get("member"), "").trim();
			Map<String, Object> dim = findMember(cube.getDimensions(), member);
			if (dim == null) {
				// A geo dimension's two coordinates are two columns of the answer, so they are also
				// the two names a drill's cell filters on. The dimension itself still cannot be
				// filtered - a pair of coordinates is not one value - but each half of it is one
				// number like any other.
				String cornerSql = geoCornerSql(cube, member);
				if (cornerSql != null) {
					String expr = cornerSql.replace(TABLE_PLACEHOLDER, cubeRef);
					detectReferencedTables(expr, cube, referencedTables);
					whereClauses.add(filterCondition(expr, member, "number", filter, vendor, binder));
					continue;
				}
				if (findMember(cube.getMeasures(), member) == null) {
					throw new IllegalArgumentException("The answer cannot be filtered on '" + member
							+ "', because this cube has no dimension or measure of that name.");
				}
				measureFilters.add(filter);
				continue;
			}
			refuseWhatTheCubeGotWrong(cube, "dimension", dim);
			String type = Objects.toString(dim.get("type"), "").trim().toLowerCase();
			if ("geo".equals(type)) {
				throw new IllegalArgumentException("Dimension '" + member + "' is a geo dimension, so it "
						+ "cannot be filtered: a pair of coordinates is not one value to compare.");
			}
			// Never the truncated expression: a filter asks about the day the row carries, not about
			// the month its chart groups it under.
			String expr = CubeRules.isTrue(dim.get("subQuery"))
					? subQueryExpression(dim, member, cube, cubeRef, vendor)
					// A viewer's filter is never shifted: a prior-period query's filters were moved by
					// their values, and moving the column as well would move the same rows twice. The
					// cube's own native condition (R1) is the other way round - its value may be a
					// ${name} nobody has answered yet, which cannot be moved in Java - so the column
					// moves instead, and the same period one interval earlier is what it asks about.
					: dimensionExpression(dim, member, null, cube, cubeRef, vendor, referencedTables,
							ofTheCube ? shift : null);
			whereClauses.add(filterCondition(expr, member, type, filter, vendor, binder));
		}

		// Walk the via chain for every directly-referenced join.
		// Example: if user picked Categories.CategoryName (Categories has via Products,
		// Products has via "Order Details", "Order Details" has no via), then
		// requiredJoins = ["Order Details", "Products", "Categories"] in dependency order.
		Set<String> requiredJoins = new LinkedHashSet<>();
		for (String directlyReferenced : referencedTables) {
			addJoinAndAncestors(directlyReferenced, joinByName, requiredJoins);
		}

		// Re-iterate the cube's join declaration order so JOIN clauses are emitted
		// in the order the cube author declared them (which respects dependencies).
		List<String> joinOrder = new ArrayList<>();
		if (cube.getJoins() != null) {
			for (Map<String, Object> join : cube.getJoins()) {
				String n = Objects.toString(join.get("name"), "");
				if (requiredJoins.contains(n)) joinOrder.add(n);
			}
		}

		StringBuilder fromClause = new StringBuilder(fromSource);
		for (String joinName : joinOrder) {
			Map<String, Object> join = joinByName.get(joinName);
			String joinSql = Objects.toString(join.get("on"), "");
			joinSql = joinSql.replace(TABLE_PLACEHOLDER, cubeRef);
			// Always a LEFT JOIN, whatever the relationship says: a base row with no match is still
			// a row of the cube, and an inner join made it disappear — a customer with no orders
			// simply vanished from the answer. A segment on the joined table still removes it.
			fromClause.append("\nLEFT JOIN ").append(CubeSqlDialect.quoteIdent(joinName, vendor))
					.append(" ON ").append(joinSql);
		}

		String where = whereClauses.isEmpty() ? "" : "\nWHERE " + String.join("\n  AND ", whereClauses);

		// Which of the picked measures do the query's own joins multiply? A oneToMany join
		// repeats the main table's rows, and a plain SUM then adds one order's freight once per
		// order line. Those measures are summed once per key instead, in a WITH.
		Map<String, String> multipliedBy = new LinkedHashMap<>();
		for (String measName : measureNames) {
			String join = multiplyingJoin(measName, cube, joinByName, requiredJoins);
			if (join != null) multipliedBy.put(measName, join);
		}

		// A measure filter compares an aggregate, so it is a HAVING — except where the rewrite
		// already moved the aggregates into their own queries, and the outer query reads them as
		// plain columns. There it is a WHERE on that column, which says the same thing.
		List<String> havingClauses = new ArrayList<>();
		List<String> outerWhereClauses = new ArrayList<>();
		for (Map<String, Object> filter : measureFilters) {
			String member = Objects.toString(filter.get("member"), "").trim();
			int selected = measureNames.indexOf(member);
			if (selected < 0) {
				throw new IllegalArgumentException("The answer cannot be filtered on measure '" + member
						+ "', because it is not one of the fields it returns. Ask for the measure as well "
						+ "as for the filter on it.");
			}
			if (multipliedBy.isEmpty()) {
				havingClauses.add(filterCondition(measureExprs.get(selected), member, "number", filter,
						vendor, binder));
			} else {
				String side = multipliedBy.containsKey(member) ? "x" : "m";
				outerWhereClauses.add(filterCondition(side + "." + CubeSqlDialect.quoteAlias(member, vendor),
						member, "number", filter, vendor, binder));
			}
		}

		String keyExpr = multipliedBy.isEmpty() ? null
				: mainTableKey(cube, cubeRef, measureNames, multipliedBy);
		String keyInKeys = keyExpr;

		List<String> columnExprs = new ArrayList<>();
		for (Column column : columns) columnExprs.add(column.expr);

		if (twoLevel != null) {
			// The inner query: every dimension once per row of the main table, every measure's own
			// value, and — when a measure is multiplied — the key the WITH aggregates once per.
			List<String> innerParts = new ArrayList<>();
			for (int i = 0; i < columns.size(); i++) {
				innerParts.add(columns.get(i).expr + " AS d" + i);
				columnExprs.set(i, "q.d" + i);
			}
			innerParts.addAll(twoLevel.inner);
			if (keyExpr != null) {
				innerParts.add(keyExpr + " AS " + internal(PK, tag, vendor));
				keyInKeys = "q." + internal(PK, tag, vendor);
			}
			fromClause = new StringBuilder("(SELECT " + String.join(", ", innerParts) + " FROM "
					+ fromClause + where + ") q");
			where = "";
		}

		String tail = joinOrder.isEmpty() ? "" : CubeSqlDialect.leftJoinSettings(vendor);
		List<OrderBy> orderBy = orderBy(requestOrder, columns, measureNames, cube);
		// The order is always worked out, so that a caller wrapping this query can keep it, and is
		// written into the SQL only when this query is the whole statement.
		List<OrderBy> emitted = nested.ordered() ? orderBy : List.<OrderBy>of();

		// A row limit is two things at once: a clause at the end almost everywhere, and a word
		// inside the SELECT on SQL Server. Both are asked for, and one of them is always empty.
		String selectPrefix = limit == null ? "" : CubeSqlDialect.limitPrefix(limit, vendor);
		String limitClause = limit == null ? "" : CubeSqlDialect.limitClause(limit, vendor);

		String with;
		String body;
		if (!multipliedBy.isEmpty()) {
			String[] rewritten = withoutDoubleCounting(cube, cubeRef, vendor, fromSource,
					fromClause.toString(), where, keyInKeys, keyExpr, columns, columnExprs, measureNames,
					measureExprs, mainTableMeasureExprs, multipliedBy, emitted, selectPrefix,
					outerWhereClauses, tag);
			with = rewritten[0];
			body = rewritten[1] + limitClause;
		} else {
			List<String> selectParts = new ArrayList<>();
			for (int i = 0; i < columns.size(); i++) {
				selectParts.add(columnExprs.get(i) + " AS "
						+ CubeSqlDialect.quoteAlias(columns.get(i).alias, vendor));
			}
			for (int i = 0; i < measureNames.size(); i++) {
				selectParts.add(measureExprs.get(i) + " AS "
						+ CubeSqlDialect.quoteAlias(measureNames.get(i), vendor));
			}

			StringBuilder plain = new StringBuilder();
			plain.append("SELECT").append(selectPrefix).append("\n  ");
			plain.append(String.join(",\n  ", selectParts));

			plain.append("\nFROM ").append(fromClause);
			plain.append(where);

			// GROUP BY every selected dimension, with or without a measure. Without it, picking one
			// dimension alone returned one row per base row instead of one row per distinct value.
			if (!columnExprs.isEmpty()) {
				plain.append("\nGROUP BY\n  ").append(String.join(",\n  ", columnExprs));
			}
			if (!havingClauses.isEmpty()) {
				plain.append("\nHAVING ").append(String.join("\n  AND ", havingClauses));
			}
			if (!emitted.isEmpty()) {
				List<String> parts = new ArrayList<>();
				for (OrderBy order : emitted) {
					String name = order.measure
							? measureNames.get(order.index)
							: columns.get(order.index).alias;
					parts.add(CubeSqlDialect.quoteAlias(name, vendor) + " " + order.direction);
				}
				plain.append("\nORDER BY\n  ").append(String.join(",\n  ", parts));
			}

			plain.append(limitClause);
			with = "";
			body = plain.toString();
		}

		List<String> dimensionAliases = new ArrayList<>();
		for (Column column : columns) dimensionAliases.add(column.alias);

		// The order this query settled on, written as the wrapping query would have to write it:
		// by alias, because by then the expressions are gone and only the columns are left.
		List<String> orderAliases = new ArrayList<>();
		for (OrderBy order : orderBy) {
			orderAliases.add(CubeSqlDialect.quoteAlias(order.measure
					? measureNames.get(order.index)
					: columns.get(order.index).alias, vendor) + " " + order.direction);
		}

		String timeAlias = null;
		String timeGranularity = null;
		for (Column column : columns) {
			if (column.time && timeAlias == null) {
				timeAlias = column.alias;
				timeGranularity = column.granularity;
			}
		}

		return new Plain(with, body, tail, dimensionAliases, measureNames, timeAlias, timeGranularity,
				orderAliases, binder.params);
	}

	/**
	 * The key a filter carries a finished SQL condition under, instead of a member and a value.
	 *
	 * <p><b>Why this is not a hole.</b> The text is SQL and is written into the statement, so the
	 * only thing that may ever put one here is this server, from the cube file's own text - today
	 * that is a drilled measure's {@code filters} ({@link CubeDrill}). A request cannot: the
	 * runtime takes only the keys of {@code QUERY_KEYS}, every filter it passes on must name a
	 * member the cube offers, and it refuses outright a filter carrying this key, so a viewer
	 * hears about it rather than watching it be dropped.
	 */
	public static final String SERVER_CONDITION = "serverCondition";

	/**
	 * The SQL of the coordinate one of the answer's {@code _lat}/{@code _lng} columns is, or null
	 * when this name is not a geo dimension's coordinate.
	 */
	private static String geoCornerSql(CubeOptions cube, String member) {

		for (String suffix : List.of("_lat", "_lng")) {
			if (!member.endsWith(suffix)) continue;
			Map<String, Object> dim = findMember(cube.getDimensions(),
					member.substring(0, member.length() - suffix.length()));
			if (dim == null || !"geo".equals(Objects.toString(dim.get("type"), "").trim().toLowerCase()))
				continue;
			return CubeRules.cornerSql(dim, "_lat".equals(suffix) ? "latitude" : "longitude");
		}
		return null;
	}

	/**
	 * The same question asked of every row at once: the request without its dimensions, its order
	 * and its limit, and with everything that narrows the rows - filters, segments and, through the
	 * generator, the cube's {@code accessFilter} - kept exactly as it was (W4.3).
	 *
	 * <p>That is why a total is right where adding up the shown rows is wrong: a distinct count, an
	 * average and a ratio are each re-asked of all the rows rather than added up from a page of
	 * them.
	 */
	public static Map<String, Object> totalsRequest(Map<String, Object> request) {

		Map<String, Object> totals = new LinkedHashMap<>(request != null ? request : Map.of());
		for (String dropped : List.of("dimensions", "selectedDimensions", "granularities", "order", "limit")) {
			totals.remove(dropped);
		}
		return totals;
	}

	/**
	 * The operators a value filter may ask for — {@link CubeRules#QUERY_OPERATORS}, the one list,
	 * which a cube's native {@code condition} (R1) is checked against too. Anything else is a
	 * mistake in the request.
	 */
	static final List<String> OPERATORS = CubeRules.QUERY_OPERATORS;

	/**
	 * A value that is a name the query plumbing binds later — {@code ${fromDate}} from a cube's
	 * native {@code condition} (R1), or a builtin — rather than a value to bind now.
	 */
	private static final Pattern NAMED_VALUE = Pattern.compile("^[$#]\\{[A-Za-z_][A-Za-z0-9_]*\\}$");

	/** A day with no hour: {@code 2024-01-31}. */
	private static final Pattern DAY = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}$");

	/**
	 * The values a query carries, each under a name the SQL refers to.
	 *
	 * <p>Nothing a caller sent is ever written into the statement: a value is bound, so a name with
	 * an apostrophe in it is a name and not a syntax error, and a value that was meant as SQL stays
	 * a value. See {@link CubeQuery}.
	 */
	static final class Binder {
		private final Map<String, Object> params = new LinkedHashMap<>();
		private int bound;

		/** Everything bound so far — the map a {@link CubeQuery} carries beside its SQL. */
		Map<String, Object> params() {
			return params;
		}

		/** Binds one value and returns how the SQL names it. */
		String bind(Object value) {
			String name = "cf" + (++bound);
			params.put(name, value);
			return ":" + name;
		}

		/** Binds a list under one number, {@code :cf3_0, :cf3_1, …}, for an IN. */
		List<String> bindAll(List<Object> values) {
			String stem = "cf" + (++bound);
			List<String> references = new ArrayList<>();
			for (int i = 0; i < values.size(); i++) {
				params.put(stem + "_" + i, values.get(i));
				references.add(":" + stem + "_" + i);
			}
			return references;
		}
	}

	/**
	 * One filter, as SQL: the member's expression, the operator, and a placeholder for every value.
	 *
	 * @param expr   the member's own expression — for a time dimension the untruncated one, so the
	 *               filter asks about the day the row carries and not about the month it is
	 *               grouped under
	 * @param type   the member's declared type, which says what its values are converted to
	 */
	private static String filterCondition(
			String expr,
			String member,
			String type,
			Map<String, Object> filter,
			String vendor,
			Binder binder) {

		String operator = Objects.toString(filter.get("operator"), "").trim();
		List<Object> values = new ArrayList<>();
		if (filter.get("values") instanceof List) {
			values.addAll((List<Object>) filter.get("values"));
		}

		switch (operator) {
			case "set":
				return expr + " IS NOT NULL";

			case "notSet":
				return expr + " IS NULL";

			case "equals":
			case "notEquals":
			case "gt":
			case "gte":
			case "lt":
			case "lte": {
				if (values.isEmpty() || values.get(0) == null) {
					throw new IllegalArgumentException("The filter on '" + member + "' asks for '" + operator
							+ "' without a value to compare with.");
				}
				if ("time".equals(type) && namesDay(values.get(0))) {
					return wholeDay(expr, operator, values.get(0), member, vendor, binder);
				}
				return expr + " " + COMPARISONS.get(operator) + " "
						+ value(values.get(0), type, member, vendor, false, binder);
			}

			case "in":
			case "notIn": {
				if (values.isEmpty()) {
					throw new IllegalArgumentException("The filter on '" + member + "' asks for '" + operator
							+ "' without a value to compare with.");
				}
				String list;
				if (values.size() == 1 && named(values.get(0)) != null) {
					// One name rather than one value: the list is the viewer's, and it is spread
					// into (?, ?, …) when it is bound - `IN (${p})`, the form the published script
					// and DatabaseHelper.convertToJdbiParameters have always read.
					list = named(values.get(0));
				} else {
					List<Object> typed = new ArrayList<>();
					for (Object raw : values) typed.add(convert(raw, type, member, vendor, false));
					list = String.join(", ", binder.bindAll(typed));
				}
				return expr + ("in".equals(operator) ? " IN (" : " NOT IN (") + list + ")";
			}

			case "between": {
				Object from = values.size() > 0 ? values.get(0) : null;
				Object to = values.size() > 1 ? values.get(1) : null;
				if (from == null && to == null) {
					throw new IllegalArgumentException("The filter on '" + member + "' asks for 'between' "
							+ "with neither end given, so it filters nothing.");
				}
				List<String> ends = new ArrayList<>();
				if (from != null) {
					ends.add(expr + " >= " + value(from, type, member, vendor, false, binder));
				}
				if (to != null) {
					// A time range includes the whole last day, and a timestamp column holds the
					// hours too, so the upper end is the day after, excluded. An end with an hour is
					// that moment. A name is not a day yet - nobody has answered anything here - so
					// the comparison includes it; the canvas, which knows that a parameter is a day,
					// asks for the day after it by name (bindingsAsFilters).
					boolean day = "time".equals(type) && namesDay(to);
					ends.add(expr + (day ? " < " : " <= ")
							+ value(to, type, member, vendor, day, binder));
				}
				return "(" + String.join(" AND ", ends) + ")";
			}

			case "contains": {
				if (values.isEmpty() || values.get(0) == null) {
					throw new IllegalArgumentException("The filter on '" + member + "' asks for 'contains' "
							+ "without a text to look for.");
				}
				String text = values.get(0).toString();
				return CubeSqlDialect.containsFilter(expr,
						binder.bind("%" + CubeSqlDialect.likeValue(text, vendor) + "%"), vendor);
			}

			default:
				throw new IllegalArgumentException("The filter on '" + member + "' asks for '" + operator
						+ "', which is not an operator. It may be one of: " + String.join(", ", OPERATORS) + ".");
		}
	}

	/** A day with no hour said. A name is none: what it stands for is not known here. */
	private static boolean namesDay(Object raw) {
		return DAY.matcher(raw.toString().trim()).matches();
	}

	/**
	 * A day compared with a time dimension is the whole day, from its midnight to the next one: the
	 * column behind it may hold the hours, and "on" or "up to 31 January" includes that afternoon.
	 * The same six forms the canvas writes for a table ({@code wholeDayCondition} in
	 * {@code sql-builder.ts}).
	 */
	private static String wholeDay(String expr, String operator, Object day, String member,
			String vendor, Binder binder) {

		String from = "equals".equals(operator) || "notEquals".equals(operator)
				|| "gte".equals(operator) || "lt".equals(operator)
						? value(day, "time", member, vendor, false, binder) : null;
		String after = "gte".equals(operator) || "lt".equals(operator)
				? null : value(day, "time", member, vendor, true, binder);
		return switch (operator) {
			case "equals" -> "(" + expr + " >= " + from + " AND " + expr + " < " + after + ")";
			case "notEquals" -> "(" + expr + " < " + from + " OR " + expr + " >= " + after + ")";
			case "gt" -> expr + " >= " + after;
			case "gte" -> expr + " >= " + from;
			case "lt" -> expr + " < " + from;
			default -> expr + " < " + after;
		};
	}

	/** The SQL each comparison operator is, the same on every vendor. */
	private static final Map<String, String> COMPARISONS = Map.of(
			"equals", "=", "notEquals", "<>", "gt", ">", "gte", ">=", "lt", "<", "lte", "<=");

	/**
	 * One value of a filter, in the statement: a placeholder for a value that is here now, or the
	 * {@code ${name}} of one that is not.
	 *
	 * <p>A cube's native {@code condition} (R1) names a dashboard parameter or a builtin, and
	 * nobody has answered either at generation time. The name is written into the SQL exactly as a
	 * raw condition's is, so the text the generator returns is the export form a published
	 * dashboard binds at run time, and {@code CubeVariableBinding} turns it into the bound form the
	 * live cube runs.
	 */
	private static String value(Object raw, String type, String member, String vendor,
			boolean dayAfter, Binder binder) {

		String name = named(raw);
		return name != null ? name : binder.bind(convert(raw, type, member, vendor, dayAfter));
	}

	/** {@code ${fromDate}} or {@code ${dp_user_email}} as it stands, or null for a plain value. */
	private static String named(Object raw) {
		String text = raw == null ? "" : raw.toString().trim();
		return NAMED_VALUE.matcher(text).matches() ? text : null;
	}

	/**
	 * A value the caller sent, as the type the member it filters is declared to be. A value that
	 * does not convert is a bad request naming the member, never a database error later on.
	 *
	 * @param dayAfter the day after the value, which is a day ({@link #namesDay}): where it ends
	 */
	private static Object convert(Object raw, String type, String member, String vendor, boolean dayAfter) {

		if (raw == null) return null;
		String text = raw.toString().trim();

		if ("number".equals(type)) {
			try {
				return new BigDecimal(text);
			} catch (NumberFormatException wrong) {
				throw refusedValue(member, "a number", text);
			}
		}

		if ("boolean".equals(type)) {
			if ("true".equalsIgnoreCase(text)) return Boolean.TRUE;
			if ("false".equalsIgnoreCase(text)) return Boolean.FALSE;
			throw refusedValue(member, "true or false", text);
		}

		if ("time".equals(type)) {
			try {
				String iso = text.replace(' ', 'T');
				LocalDateTime stamp = iso.length() > 10 ? LocalDateTime.parse(iso) : null;
				LocalDate day = stamp == null ? LocalDate.parse(iso) : null;
				if (dayAfter) day = day.plusDays(1);
				// What a date is bound as is the vendor layer's business: on SQLite a time column
				// is read as text, and a date bound as a date would compare with nothing.
				return CubeSqlDialect.timeParameter(day, stamp, vendor);
			} catch (DateTimeParseException wrong) {
				throw refusedValue(member, "a date, as 2024-01-31 or 2024-01-31 18:00:00", text);
			}
		}

		return text;
	}

	private static IllegalArgumentException refusedValue(String member, String wanted, String text) {
		return new IllegalArgumentException("The filter on '" + member + "' was given '" + text
				+ "', and '" + member + "' takes " + wanted + ".");
	}

	/** One column of the answer: a dimension, or one of a geo dimension's two coordinates. */
	private static final class Column {
		final String alias;
		final String expr;
		final String dimension;
		boolean geo;
		boolean subQuery;
		boolean time;
		String order;
		/** The grain it was asked for — OrderDate.month — or null when it was asked for plain. */
		String granularity;

		Column(String alias, String expr, String dimension) {
			this.alias = alias;
			this.expr = expr;
			this.dimension = dimension;
		}
	}

	/** One ORDER BY entry: which selected column or measure, and which way. */
	private static final class OrderBy {
		final boolean measure;
		final int index;
		final String direction;

		OrderBy(boolean measure, int index, String direction) {
			this.measure = measure;
			this.index = index;
			this.direction = direction;
		}
	}

	/**
	 * The inner query of the two-level form: the value of every measure, once per row of the main
	 * table, so the outer query can aggregate over a plain column instead of over a subquery.
	 */
	private static final class TwoLevel {
		private final List<String> inner = new ArrayList<>();

		/** Adds {@code valueExpr} to the inner query and returns how the outer query reads it. */
		String column(String valueExpr) {
			String name = "m" + inner.size();
			inner.add(valueExpr + " AS " + name);
			return "q." + name;
		}
	}

	/**
	 * What the answer is ordered by: what the request asks for; else what the selected dimensions
	 * declare; else the rule that makes the first screen useful — the first time dimension
	 * ascending, else the first measure descending, else the first dimension, ascending. Below one
	 * date the other dimensions come in their own order: a database that is told no order for them
	 * may answer them in another one each time.
	 *
	 * <p>A geo dimension is never ordered by: a pair of coordinates has no order.
	 */
	private static List<OrderBy> orderBy(
			List<String> requestOrder,
			List<Column> columns,
			List<String> measureNames,
			CubeOptions cube) {

		List<OrderBy> order = new ArrayList<>();
		if (columns.isEmpty()) return order;

		if (requestOrder != null && !requestOrder.isEmpty()) {
			for (String asked : requestOrder) {
				String[] parts = asked.trim().split("\\s+");
				String member = parts[0];
				String direction = parts.length > 1 ? parts[1].toLowerCase() : "asc";
				if (!CubeRules.ORDERS.contains(direction)) {
					throw new IllegalArgumentException("'" + asked + "' asks to be ordered '" + direction
							+ "', which is not an order. An order may be 'asc' or 'desc'.");
				}
				int measureIndex = measureNames.indexOf(member);
				if (measureIndex >= 0) {
					order.add(new OrderBy(true, measureIndex, direction.toUpperCase()));
					continue;
				}
				int columnIndex = -1;
				for (int i = 0; i < columns.size(); i++) {
					if (columns.get(i).dimension.equals(member) && columnIndex < 0) columnIndex = i;
				}
				if (columnIndex < 0) {
					// A time dimension asked for with its granularity - CreatedDate.day, the form
					// the dimensions list itself uses - comes back under its plain name. So the
					// request may name it either way and mean the same column: refusing the glued
					// form here would tell a caller that the field it just asked for and is
					// looking at is "not one of the fields it returns".
					int dot = member.lastIndexOf('.');
					if (dot > 0 && CubeSqlDialect.GRANULARITIES.contains(
							member.substring(dot + 1).toLowerCase())) {
						String plain = member.substring(0, dot);
						for (int i = 0; i < columns.size(); i++) {
							if (columns.get(i).dimension.equals(plain) && columnIndex < 0) columnIndex = i;
						}
					}
				}
				if (columnIndex < 0) {
					throw new IllegalArgumentException("The answer cannot be ordered by '" + member
							+ "', because it is not one of the fields it returns.");
				}
				if (columns.get(columnIndex).geo) {
					throw new IllegalArgumentException("Dimension '" + member + "' is a geo dimension, so "
							+ "it cannot be ordered by: a pair of coordinates has no order.");
				}
				order.add(new OrderBy(false, columnIndex, direction.toUpperCase()));
			}
			return order;
		}

		for (int i = 0; i < columns.size(); i++) {
			Column column = columns.get(i);
			if (column.order == null || column.geo) continue;
			String direction = column.order.trim().toLowerCase();
			if (!CubeRules.ORDERS.contains(direction)) continue;   // refused earlier, by CubeRules
			order.add(new OrderBy(false, i, direction.toUpperCase()));
		}
		if (!order.isEmpty()) return order;

		for (int i = 0; i < columns.size(); i++) {
			if (columns.get(i).time && !columns.get(i).geo) {
				order.add(new OrderBy(false, i, "ASC"));
				for (int j = 0; j < columns.size(); j++)
					if (j != i && !columns.get(j).geo) order.add(new OrderBy(false, j, "ASC"));
				return order;
			}
		}
		if (!measureNames.isEmpty()) {
			order.add(new OrderBy(true, 0, "DESC"));
			return order;
		}
		for (int i = 0; i < columns.size(); i++) {
			if (!columns.get(i).geo) {
				order.add(new OrderBy(false, i, "ASC"));
				return order;
			}
		}
		return order;
	}

	/**
	 * A {@code subQuery} dimension's expression: each {@code ${X.m}} becomes a correlated scalar
	 * subquery that reads the joined table X, so the value is one number per row of the main table
	 * however many rows X holds — it cannot double count.
	 */
	private static String subQueryExpression(
			Map<String, Object> dim,
			String dimName,
			CubeOptions cube,
			String cubeRef,
			String vendor) {

		if (!CubeSqlDialect.correlatedSubqueries(vendor)) {
			throw new IllegalArgumentException("Dimension '" + dimName + "' is a subQuery, and this "
					+ "database does not run a correlated subquery in a SELECT. Pick another field, or "
					+ "another connection.");
		}

		String sql = Objects.toString(dim.get("sql"), "");
		Matcher matcher = PLACEHOLDER.matcher(sql);
		StringBuilder out = new StringBuilder();
		while (matcher.find()) {
			String reference = matcher.group(1).trim();
			int dot = reference.lastIndexOf('.');
			if (dot <= 0) continue;

			String joinName = reference.substring(0, dot);
			String measureName = reference.substring(dot + 1);
			Map<String, Object> join = CubeRules.findJoin(cube, joinName);
			String joinSql = Objects.toString(join.get("on"), "").replace(TABLE_PLACEHOLDER, cubeRef);
			String joinRef = CubeSqlDialect.quoteIdent(joinName, vendor);

			String aggregate;
			Map<String, Object> measure = CubeRules.measureOfNamedCube(cube, joinName, measureName);
			if (measure == null) {
				aggregate = "COUNT(*)";
			} else {
				// The named cube's own measure, read on the joined table: its type, its sql, its
				// filters and its casts, so the number means the same here as it does there.
				CubeOptions named = cube.getNamedOptions().get(joinName);
				aggregate = measureExpression(measureName, named, joinRef, vendor, new LinkedHashSet<>(),
						new ArrayDeque<>(), null);
			}

			matcher.appendReplacement(out, Matcher.quoteReplacement(
					"(SELECT " + aggregate + " FROM " + joinRef + " WHERE " + joinSql + ")"));
		}
		matcher.appendTail(out);
		return out.toString();
	}

	/**
	 * Throws the first thing {@link CubeRules} finds wrong with a member the caller selected, so
	 * the answer is the sentence that says what to fix rather than a 500 or, worse, a number.
	 */
	private static void refuseWhatTheCubeGotWrong(CubeOptions cube, String block,
			Map<String, Object> member) {
		List<String> errors = CubeRules.errors(cube, block, member);
		if (!errors.isEmpty()) {
			throw new IllegalArgumentException(errors.get(0));
		}
	}

	/**
	 * The safety net: nothing the cube writes as a placeholder may reach the database. A plain
	 * {@code ${param}} is left alone on purpose — report datasources bind it — but {@code ${table}}
	 * and a dotted {@code ${a.b}} mean the generator failed to resolve something.
	 */
	private static String nothingUnresolvedLeft(String sql) {
		Matcher matcher = PLACEHOLDER.matcher(sql);
		while (matcher.find()) {
			String reference = matcher.group(1).trim();
			if (CubeRules.TABLE.equals(reference) || reference.contains(".")) {
				throw new IllegalArgumentException("The generated SQL still holds '${" + reference
						+ "}', which the database cannot read. Nothing resolves it in this cube.");
			}
		}
		return sql;
	}

	/** The node the main table is, in a cube's join tree. */
	private static final String MAIN_TABLE = "";

	/** The internal aliases of the no-double-counting rewrite — plain identifiers, never reserved. */
	private static final String KEYS = "__keys";
	private static final String MULT = "__mult";
	private static final String PK = "__pk";

	/** An internal table name, with the tag that keeps two queries in one {@code WITH} apart. */
	private static String internal(String name, String tag, String vendor) {
		return CubeSqlDialect.internalAlias(name + tag, vendor);
	}

	/**
	 * The query the plain form would answer wrongly, written so that it answers rightly: every
	 * multiplied measure is aggregated once per key of its own table, in a {@code WITH}, and joined
	 * back onto the dimensions.
	 *
	 * <p>This is standard SQL — {@code WITH} is SQL:1999 and every supported database has it — so
	 * there is nothing vendor-specific here. A query it cannot rewrite is refused with a message
	 * naming the measure and the join, never answered with a number that is too big.
	 */
	private static String[] withoutDoubleCounting(
			CubeOptions cube,
			String cubeRef,
			String vendor,
			String fromSource,
			String fromClause,
			String where,
			String keyInKeys,
			String keyExpr,
			List<Column> columns,
			List<String> columnExprs,
			List<String> measureNames,
			List<String> measureExprs,
			List<String> mainTableMeasureExprs,
			Map<String, String> multipliedBy,
			List<OrderBy> orderBy,
			String selectPrefix,
			List<String> outerWhereClauses,
			String tag) {

		for (Map.Entry<String, String> multiplied : multipliedBy.entrySet()) {
			refuseWhatCannotBeRewritten(multiplied.getKey(), multiplied.getValue(), cube, cubeRef);
		}

		List<String> keyParts = new ArrayList<>();
		for (int i = 0; i < columnExprs.size(); i++) {
			keyParts.add(columnExprs.get(i) + " AS d" + i);
		}
		keyParts.add(keyInKeys + " AS " + internal(PK, tag, vendor));

		StringBuilder sql = new StringBuilder();
		sql.append("WITH ").append(internal(KEYS, tag, vendor))
				.append(" AS (\n  SELECT DISTINCT ")
				.append(String.join(", ", keyParts))
				.append("\n  FROM ").append(fromClause).append(where).append("\n),\n");

		// Every multiplied measure, once per key of the main table. This part reads the main table
		// itself, so it takes the measures' plain form even when the outer query is two-level.
		List<String> multParts = new ArrayList<>();
		for (int i = 0; i < columnExprs.size(); i++) multParts.add("k.d" + i);
		for (int i = 0; i < measureNames.size(); i++) {
			if (multipliedBy.containsKey(measureNames.get(i))) {
				multParts.add(mainTableMeasureExprs.get(i) + " AS "
						+ CubeSqlDialect.quoteAlias(measureNames.get(i), vendor));
			}
		}
		sql.append(internal(MULT, tag, vendor)).append(" AS (\n  SELECT ")
				.append(String.join(", ", multParts))
				.append("\n  FROM ").append(internal(KEYS, tag, vendor))
				.append(" k LEFT JOIN ").append(fromSource)
				.append(" ON ").append(keyExpr).append(" = k.")
				.append(internal(PK, tag, vendor));
		if (!columnExprs.isEmpty()) {
			List<String> multGroup = new ArrayList<>();
			for (int i = 0; i < columnExprs.size(); i++) multGroup.add("k.d" + i);
			sql.append("\n  GROUP BY ").append(String.join(", ", multGroup));
		}
		sql.append("\n)\n");
		// Everything up to here is the WITH clause, and a caller that wraps this query in another
		// SELECT has to lift it out whole: no supported database reads a WITH inside a subquery.
		int withEnd = sql.length();

		boolean hasPlainMeasures = measureNames.size() > multipliedBy.size();

		List<String> outerParts = new ArrayList<>();
		String dimSource = hasPlainMeasures ? "m" : "x";
		for (int i = 0; i < columns.size(); i++) {
			outerParts.add(dimSource + ".d" + i + " AS "
					+ CubeSqlDialect.quoteAlias(columns.get(i).alias, vendor));
		}
		for (String measName : measureNames) {
			String side = multipliedBy.containsKey(measName) ? "x" : "m";
			outerParts.add(side + "." + CubeSqlDialect.quoteAlias(measName, vendor));
		}

		sql.append("SELECT").append(selectPrefix).append("\n  ").append(String.join(",\n  ", outerParts));

		if (hasPlainMeasures) {
			// m is the ordinary query, for the measures the joins do not multiply.
			List<String> plainParts = new ArrayList<>();
			for (int i = 0; i < columnExprs.size(); i++) plainParts.add(columnExprs.get(i) + " AS d" + i);
			for (int i = 0; i < measureNames.size(); i++) {
				if (!multipliedBy.containsKey(measureNames.get(i))) {
					plainParts.add(measureExprs.get(i) + " AS "
							+ CubeSqlDialect.quoteAlias(measureNames.get(i), vendor));
				}
			}
			StringBuilder plain = new StringBuilder("SELECT ");
			plain.append(String.join(", ", plainParts)).append(" FROM ").append(fromClause).append(where);
			if (!columnExprs.isEmpty()) {
				plain.append(" GROUP BY ").append(String.join(", ", columnExprs));
			}

			sql.append("\nFROM (").append(plain).append(") m");

			if (columnExprs.isEmpty()) {
				// Both sides are one row, and there is nothing to match them on.
				sql.append("\nCROSS JOIN ").append(internal(MULT, tag, vendor)).append(" x");
			} else {
				// One NULL-safe equality per dimension, written out: no vendor has to be asked
				// whether it spells this IS NOT DISTINCT FROM, <=> or something else again.
				List<String> on = new ArrayList<>();
				for (int i = 0; i < columnExprs.size(); i++) {
					on.add("(m.d" + i + " = x.d" + i + " OR (m.d" + i + " IS NULL AND x.d" + i + " IS NULL))");
				}
				sql.append("\nLEFT JOIN ").append(internal(MULT, tag, vendor))
						.append(" x ON ").append(String.join("\n  AND ", on));
			}
		} else {
			sql.append("\nFROM ").append(internal(MULT, tag, vendor)).append(" x");
		}

		if (!outerWhereClauses.isEmpty()) {
			sql.append("\nWHERE ").append(String.join("\n  AND ", outerWhereClauses));
		}

		if (!orderBy.isEmpty()) {
			List<String> parts = new ArrayList<>();
			for (OrderBy order : orderBy) {
				parts.add((order.measure
						? (multipliedBy.containsKey(measureNames.get(order.index)) ? "x" : "m")
								+ "." + CubeSqlDialect.quoteAlias(measureNames.get(order.index), vendor)
						: dimSource + ".d" + order.index)
						+ " " + order.direction);
			}
			sql.append("\nORDER BY ").append(String.join(", ", parts));
		}

		return new String[] { sql.substring(0, withEnd), sql.substring(withEnd) };
	}

	/**
	 * The join that makes {@code measName} count more than once, or null when nothing does.
	 *
	 * <p>Only SUM, AVG and COUNT can be multiplied by repeated rows — and a {@code number} measure
	 * that uses one. COUNT DISTINCT, MIN and MAX read the same answer however often a row appears.
	 */
	private static String multiplyingJoin(
			String measName,
			CubeOptions cube,
			Map<String, Map<String, Object>> joinByName,
			Set<String> requiredJoins) {

		if (requiredJoins.isEmpty()) return null;
		if (!countsRows(measName, cube, new ArrayDeque<>())) return null;

		Set<String> homes = measureTables(measName, cube, new ArrayDeque<>());

		// A measure that reads a table and a lookup hanging off it - a line and the product it
		// names - still has one value per row of the line. Read it at that table's grain, so the
		// lookup's own edge, which is a oneToMany seen from the lookup, is not mistaken for
		// something that repeats the line.
		String grain = grainTable(homes, joinByName, requiredJoins);
		if (grain != null) {
			homes = new LinkedHashSet<>();
			homes.add(grain);
		}

		List<String> starts = new ArrayList<>();
		if (homes.isEmpty()) {
			starts.add(MAIN_TABLE);
		} else {
			for (String home : homes) starts.add(requiredJoins.contains(home) ? home : MAIN_TABLE);
		}

		for (String start : starts) {
			String join = walkToMany(start, joinByName, requiredJoins);
			if (join != null) return join;
		}
		return null;
	}

	/**
	 * Walks the query's join tree away from {@code start} and returns the first join reached
	 * through a "to many" edge — the join whose rows repeat the rows of the start table.
	 *
	 * <p>An edge walked down, parent to child, is the relationship the cube declares; walked up it
	 * is the reverse, because a manyToOne seen from the other side is a oneToMany.
	 */
	private static String walkToMany(
			String start,
			Map<String, Map<String, Object>> joinByName,
			Set<String> requiredJoins) {

		Set<String> nodes = new LinkedHashSet<>();
		nodes.add(MAIN_TABLE);
		nodes.addAll(requiredJoins);
		if (!nodes.contains(start)) return null;

		Deque<String> queue = new ArrayDeque<>();
		Set<String> seen = new LinkedHashSet<>();
		queue.add(start);
		seen.add(start);

		while (!queue.isEmpty()) {
			String node = queue.poll();
			for (String other : nodes) {
				if (seen.contains(other)) continue;

				String relationship = null;
				String multiplier = null;
				if (!MAIN_TABLE.equals(other) && node.equals(parentOf(joinByName.get(other)))) {
					relationship = relationshipOf(joinByName.get(other));   // walked down
					multiplier = other;
				} else if (!MAIN_TABLE.equals(node) && other.equals(parentOf(joinByName.get(node)))) {
					relationship = reverseOf(relationshipOf(joinByName.get(node)));  // walked up
					multiplier = other;
				}
				if (relationship == null) continue;

				if ("oneToMany".equals(relationship)) return multiplier;

				seen.add(other);
				queue.add(other);
			}
		}
		return null;
	}

	/**
	 * The one table a measure of several tables is at the grain of: the home from which every
	 * other home it reads is reached through "to one" edges only, so those tables hold one row per
	 * row of it and cannot repeat it. Null when the homes do not collapse to one that way, which
	 * is the measure the rewrite still has to refuse.
	 */
	private static String grainTable(
			Set<String> homes,
			Map<String, Map<String, Object>> joinByName,
			Set<String> requiredJoins) {

		if (homes.size() < 2) return null;

		for (String candidate : homes) {
			boolean holdsThemAll = true;
			for (String other : homes) {
				if (candidate.equals(other)) continue;
				if (!readOncePerRowOf(candidate, other, joinByName, requiredJoins)) {
					holdsThemAll = false;
					break;
				}
			}
			if (holdsThemAll) return candidate;
		}
		return null;
	}

	/**
	 * True when {@code target} is reached from {@code start} through "to one" edges only - the
	 * same walk as {@link #walkToMany}, kept to the edges that cannot repeat a row.
	 */
	private static boolean readOncePerRowOf(
			String start,
			String target,
			Map<String, Map<String, Object>> joinByName,
			Set<String> requiredJoins) {

		Set<String> nodes = new LinkedHashSet<>();
		nodes.add(MAIN_TABLE);
		nodes.addAll(requiredJoins);
		if (!nodes.contains(start) || !nodes.contains(target)) return false;

		Deque<String> queue = new ArrayDeque<>();
		Set<String> seen = new LinkedHashSet<>();
		queue.add(start);
		seen.add(start);

		while (!queue.isEmpty()) {
			String node = queue.poll();
			for (String other : nodes) {
				if (seen.contains(other)) continue;

				String relationship = null;
				if (!MAIN_TABLE.equals(other) && node.equals(parentOf(joinByName.get(other)))) {
					relationship = relationshipOf(joinByName.get(other));   // walked down
				} else if (!MAIN_TABLE.equals(node) && other.equals(parentOf(joinByName.get(node)))) {
					relationship = reverseOf(relationshipOf(joinByName.get(node)));  // walked up
				}
				if (relationship == null || "oneToMany".equals(relationship)) continue;

				if (other.equals(target)) return true;
				seen.add(other);
				queue.add(other);
			}
		}
		return false;
	}

	/** The join a join is reached via, the main table when it names none. */
	private static String parentOf(Map<String, Object> join) {
		return join == null ? MAIN_TABLE : Objects.toString(join.get("via"), MAIN_TABLE);
	}

	/**
	 * A join's relationship. A join with none, or with a word that is not one, counts as
	 * manyToOne, which is what the generator has always assumed.
	 */
	private static String relationshipOf(Map<String, Object> join) {
		String declared = join == null ? "" : Objects.toString(join.get("relationship"), "").trim();
		return "oneToMany".equals(declared) || "oneToOne".equals(declared) ? declared : "manyToOne";
	}

	/** The same relationship seen from the other table. */
	private static String reverseOf(String relationship) {
		switch (relationship) {
			case "oneToMany": return "manyToOne";
			case "manyToOne": return "oneToMany";
			default:          return relationship;
		}
	}

	/** True when this measure's value grows if its rows are repeated — and a calculated measure's. */
	private static boolean countsRows(String measName, CubeOptions cube, Deque<String> stack) {
		Map<String, Object> meas = findMember(cube.getMeasures(), measName);
		if (meas == null || stack.contains(measName)) return false;

		String type = Objects.toString(meas.get("type"), "count").trim();
		if ("sum".equals(type) || "average".equals(type) || "count".equals(type)) return true;
		if (!"calculated".equals(type)) return false;

		stack.addLast(measName);
		try {
			Matcher matcher = PLACEHOLDER.matcher(Objects.toString(meas.get("sql"), ""));
			while (matcher.find()) {
				if (countsRows(matcher.group(1).trim(), cube, stack)) return true;
			}
			return false;
		} finally {
			stack.removeLast();
		}
	}

	/**
	 * The joined tables a measure's own SQL lives on — empty when it lives on the main table. A
	 * calculated measure lives where the measures it references live.
	 */
	private static Set<String> measureTables(String measName, CubeOptions cube, Deque<String> stack) {
		Set<String> tables = new LinkedHashSet<>();
		Map<String, Object> meas = findMember(cube.getMeasures(), measName);
		if (meas == null || stack.contains(measName)) return tables;

		String sqlExpr = Objects.toString(meas.get("sql"), null);
		if (sqlExpr == null) return tables;

		if ("calculated".equals(Objects.toString(meas.get("type"), "count").trim())) {
			stack.addLast(measName);
			try {
				Matcher matcher = PLACEHOLDER.matcher(sqlExpr);
				while (matcher.find()) {
					tables.addAll(measureTables(matcher.group(1).trim(), cube, stack));
				}
			} finally {
				stack.removeLast();
			}
			return tables;
		}

		detectReferencedTables(sqlExpr, cube, tables);
		return tables;
	}

	/**
	 * The main table's key, as a dimension flagged {@code primaryKey} whose SQL is on the main
	 * table. Without one there is nothing to aggregate the multiplied measures once per, so the
	 * query is refused rather than answered with a total that is too big.
	 */
	private static String mainTableKey(
			CubeOptions cube,
			String cubeRef,
			List<String> measureNames,
			Map<String, String> multipliedBy) {

		if (cube.getDimensions() != null) {
			for (Map<String, Object> dim : cube.getDimensions()) {
				if (!Boolean.parseBoolean(Objects.toString(dim.get("primaryKey"), "false"))) continue;
				Set<String> tables = new LinkedHashSet<>();
				String sqlExpr = resolveSql(dim, cubeRef);
				detectReferencedTables(sqlExpr, cube, tables);
				// The first one declared wins, as the design says; a second is the cube author's
				// mistake and the parser warns about it.
				if (tables.isEmpty()) return sqlExpr;
			}
		}

		Map.Entry<String, String> first = multipliedBy.entrySet().iterator().next();
		throw new IllegalArgumentException(refusal(first.getKey(), first.getValue(),
				"Add a primaryKey dimension on the cube's own table"));
	}

	/** The three things the rewrite cannot do, each a refusal naming the measure and the join. */
	private static void refuseWhatCannotBeRewritten(
			String measName,
			String join,
			CubeOptions cube,
			String cubeRef) {

		Set<String> homes = measureTables(measName, cube, new ArrayDeque<>());
		if (homes.size() > 1) {
			throw new IllegalArgumentException(refusal(measName, join,
					"Give " + measName + " an sql that reads one table only"));
		}
		if (homes.size() == 1) {
			throw new IllegalArgumentException(refusal(measName, join,
					"Only a measure on the cube's own table can be counted once per key, and "
							+ measName + " is on " + homes.iterator().next()));
		}

		Map<String, Object> meas = findMember(cube.getMeasures(), measName);
		Set<String> filterTables = new LinkedHashSet<>();
		String condition = filterCondition(meas, cube, cubeRef, filterTables);
		if (condition != null && !filterTables.isEmpty()) {
			throw new IllegalArgumentException(refusal(measName, join,
					"Its filter reads " + String.join(", ", filterTables)
							+ ", which is not there once per key"));
		}
	}

	/** One refusal, in the shape the design writes down. */
	private static String refusal(String measName, String join, String whatToDo) {
		return measName + " would be counted once per row of " + join + ". " + whatToDo
				+ ", or pick fields that do not use " + join + ".";
	}

	/**
	 * A dimension's SQL expression: its own {@code sql}, or the {@code CASE} a {@code case_} block
	 * describes. The expression is used in SELECT and in GROUP BY alike, so the two cannot drift.
	 *
	 * <p>A {@code time} dimension is read through {@link CubeSqlDialect#timeValue} and, when a
	 * granularity was asked for, truncated with {@link CubeSqlDialect#dateTrunc}.
	 */
	@SuppressWarnings("unchecked")
	private static String dimensionExpression(
			Map<String, Object> dim,
			String dimName,
			String granularity,
			CubeOptions cube,
			String cubeRef,
			String vendor,
			Set<String> referencedTables,
			Shift shift) {

		boolean isTime = "time".equals(Objects.toString(dim.get("type"), "").trim().toLowerCase());

		if (granularity != null && !isTime) {
			throw new IllegalArgumentException("Dimension '" + dimName + "' is not a time dimension, so it "
					+ "cannot be grouped by '" + granularity + "'. A granularity may only be asked of a "
					+ "dimension declared type 'time'.");
		}

		Object caseBlock = dim.get("cases");
		if (!(caseBlock instanceof Map)) {
			String sqlExpr = resolveSql(dim, cubeRef);
			detectReferencedTables(sqlExpr, cube, referencedTables);
			if (isTime) {
				// Read through timeValue first, then truncate: the truncation works on the value
				// the user sees, and SELECT, GROUP BY and ORDER BY all share this one expression.
				sqlExpr = CubeSqlDialect.timeValue(sqlExpr, vendor);
				if (shift != null) {
					// A prior-period query: the earlier date is moved forward to the row it belongs
					// beside, and only then truncated, so that the grain it lands on is the grain the
					// query groups by.
					sqlExpr = CubeSqlDialect.addInterval(sqlExpr, shift.amount(), shift.unit(), vendor);
				}
				if (granularity != null) {
					sqlExpr = CubeSqlDialect.dateTrunc(sqlExpr, granularity, vendor);
				}
			}
			return sqlExpr;
		}

		Map<String, Object> caseMap = (Map<String, Object>) caseBlock;
		StringBuilder expr = new StringBuilder("CASE");

		Object whens = caseMap.get("when");
		if (whens instanceof List) {
			for (Object one : (List<Object>) whens) {
				if (!(one instanceof Map)) continue;
				Map<String, Object> when = (Map<String, Object>) one;
				String whenSql = Objects.toString(when.get("sql"), null);
				if (whenSql == null) continue;
				whenSql = whenSql.replace(TABLE_PLACEHOLDER, cubeRef);
				detectReferencedTables(whenSql, cube, referencedTables);
				expr.append(" WHEN (").append(whenSql).append(") THEN ")
						.append(CubeSqlDialect.stringLiteral(Objects.toString(when.get("label"), ""), vendor));
			}
		}

		Object otherwise = caseMap.get("otherwise");
		if (otherwise != null) {
			expr.append(" ELSE ").append(CubeSqlDialect.stringLiteral(otherwise.toString(), vendor));
		}

		return expr.append(" END").toString();
	}

	/**
	 * A measure's full SQL expression: its aggregate, its {@code where} folded into that
	 * aggregate, and — for a {@code calculated} measure — every {@code ${OtherMeasure}}
	 * replaced by that measure's own full expression.
	 *
	 * @param stack the measures being expanded, innermost last, so a reference cycle is named
	 *              rather than followed until the stack overflows.
	 */
	@SuppressWarnings("unchecked")
	private static String measureExpression(
			String measName,
			CubeOptions cube,
			String cubeRef,
			String vendor,
			Set<String> referencedTables,
			Deque<String> stack,
			TwoLevel two) {

		Map<String, Object> meas = findMember(cube.getMeasures(), measName);
		if (meas == null) {
			throw new IllegalArgumentException("Measure '" + measName + "' is not a measure of this cube.");
		}

		if (stack.contains(measName)) {
			List<String> cycle = new ArrayList<>(stack);
			cycle.add(measName);
			throw new IllegalArgumentException(CubeRules.cycleMessage(measName, cycle));
		}

		String type = Objects.toString(meas.get("type"), "count").trim();
		if (!MEASURE_TYPES.contains(type)) {
			throw new IllegalArgumentException(CubeRules.unknownMeasureType(measName, type));
		}

		String explicitSql = Objects.toString(meas.get("sql"), null);
		String sqlExpr = resolveSql(meas, cubeRef);

		if ("calculated".equals(type)) {
			// Already an aggregate expression: it is not wrapped and it is not in GROUP BY. Each
			// ${OtherMeasure} becomes that measure's own full expression, filters and casts included.
			stack.addLast(measName);
			try {
				String expanded = expandMeasureReferences(measName, sqlExpr, cube, cubeRef, vendor,
						referencedTables, stack, two);
				detectReferencedTables(expanded, cube, referencedTables);
				return expanded;
			} finally {
				stack.removeLast();
			}
		}

		if (explicitSql != null) {
			detectReferencedTables(sqlExpr, cube, referencedTables);
		}

		String condition = filterCondition(meas, cube, cubeRef, referencedTables);
		if (two == null) {
			return aggregate(type, sqlExpr, explicitSql != null, condition, vendor);
		}

		// The two-level form: the value this measure aggregates is computed once per row of the
		// main table, in the inner query, and the outer query aggregates that column. It is the
		// same number the plain form takes — only where it is computed changes.
		if ("count".equals(type) && explicitSql == null) {
			return condition == null
					? "COUNT(*)"
					: "COUNT(" + two.column("CASE WHEN " + condition + " THEN 1 END") + ")";
		}
		String value = condition == null
				? sqlExpr
				: "CASE WHEN " + condition + " THEN " + sqlExpr + " END";
		return aggregate(type, two.column(value), true, null, vendor);
	}

	/**
	 * Replaces every {@code ${Name}} left in a calculated measure's SQL with that measure's full
	 * expression. A name that is no measure of the cube is a mistake in the cube, not something to
	 * pass through to the database as text.
	 */
	private static String expandMeasureReferences(
			String owner,
			String sqlExpr,
			CubeOptions cube,
			String cubeRef,
			String vendor,
			Set<String> referencedTables,
			Deque<String> stack,
			TwoLevel two) {

		if (sqlExpr == null) return null;

		Matcher matcher = PLACEHOLDER.matcher(sqlExpr);
		StringBuilder out = new StringBuilder();
		while (matcher.find()) {
			String name = matcher.group(1).trim();
			if (findMember(cube.getMeasures(), name) == null) {
				throw new IllegalArgumentException(
						CubeRules.unknownMeasureReference(owner, matcher.group(1)));
			}
			String replacement = "("
					+ measureExpression(name, cube, cubeRef, vendor, referencedTables, stack, two) + ")";
			matcher.appendReplacement(out, Matcher.quoteReplacement(replacement));
		}
		matcher.appendTail(out);

		return out.toString();
	}

	/**
	 * A measure's {@code where}, as one standard-SQL condition: each condition in its own
	 * parentheses, joined with AND. Null when the measure has none.
	 */
	private static String filterCondition(
			Map<String, Object> meas,
			CubeOptions cube,
			String cubeRef,
			Set<String> referencedTables) {

		List<String> conditions = new ArrayList<>();
		for (String filterSql : CubeRules.texts(meas.get("where"))) {
			filterSql = filterSql.replace(TABLE_PLACEHOLDER, cubeRef);
			// A filter on a joined table brings that join, exactly as a dimension would.
			detectReferencedTables(filterSql, cube, referencedTables);
			conditions.add("(" + filterSql + ")");
		}

		return conditions.isEmpty() ? null : String.join(" AND ", conditions);
	}

	/**
	 * The aggregate for a measure, in standard SQL.
	 *
	 * <p>SUM and AVG are cast to a fixed DECIMAL so that the same query answers the same number on
	 * every database: left alone, an integer column sums to an integer here and to a floating-point
	 * value there. Which decimal that is comes from {@link CubeSqlDialect#decimalType}, because two
	 * engines cannot use the same one. COUNT, COUNT DISTINCT, MIN and MAX keep the column's own
	 * type.
	 *
	 * <p>A measure's {@code where} becomes a {@code CASE} inside the aggregate — the standard way
	 * to aggregate part of the rows without a second query.
	 */
	private static String aggregate(String type, String sqlExpr, boolean hasExplicitSql, String condition,
			String vendor) {

		String decimal = CubeSqlDialect.decimalType(vendor);
		boolean filtered = condition != null;

		if (filtered && "count".equals(type) && !hasExplicitSql) {
			return "COUNT(CASE WHEN " + condition + " THEN 1 END)";
		}

		String value = filtered ? "CASE WHEN " + condition + " THEN " + sqlExpr + " END" : sqlExpr;

		switch (type) {
			case "sum":
				return "CAST(SUM(" + value + ") AS " + decimal + ")";
			case "average":
				return "CAST(AVG(CAST(" + value + " AS " + decimal + ")) AS " + decimal + ")";
			case "minimum":
				return "MIN(" + value + ")";
			case "maximum":
				return "MAX(" + value + ")";
			case "countUnique":
				return "COUNT(DISTINCT " + value + ")";
			case "count":
			default:
				return hasExplicitSql ? "COUNT(" + value + ")" : "COUNT(*)";
		}
	}

	/**
	 * Which joined tables an SQL expression reads. There is one rule for this, in
	 * {@link CubeRules#referencedJoins}, and every place that asks the question asks it there: a
	 * join the generator misses is a column of a table the FROM clause never brought in.
	 */
	private static void detectReferencedTables(String sqlExpr, CubeOptions cube, Set<String> referencedTables) {
		referencedTables.addAll(CubeRules.referencedJoins(sqlExpr, CubeRules.joinNames(cube)));
	}

	/**
	 * Walks the via chain for a join, adding all ancestors before the join itself.
	 * The cube source is the root: a join with no via hangs off it.
	 *
	 * Example: if Categories has via Products and Products has via 'Order Details',
	 * calling this with joinName='Categories' adds in order: 'Order Details', 'Products', 'Categories'.
	 */
	private static void addJoinAndAncestors(
			String joinName,
			Map<String, Map<String, Object>> joinByName,
			Set<String> requiredJoins) {
		if (joinName == null || joinName.isEmpty()) return;
		if (requiredJoins.contains(joinName)) return; // already added
		Map<String, Object> join = joinByName.get(joinName);
		if (join == null) return; // unknown join — silently skip
		// Recurse to the via join FIRST so it is added before this one in iteration order.
		addJoinAndAncestors(parentOf(join), joinByName, requiredJoins);
		requiredJoins.add(joinName);
	}

	/** The names of a cube's dimensions or measures, for a refusal that says what there IS. */
	private static List<String> memberNames(List<Map<String, Object>> members) {
		if (members == null) return List.of();
		List<String> names = new ArrayList<>();
		for (Map<String, Object> member : members)
			names.add(Objects.toString(member.get("name"), ""));
		return names;
	}

	private static Map<String, Object> findMember(List<Map<String, Object>> members, String name) {
		if (members == null) return null;
		return members.stream()
				.filter(m -> name.equals(m.get("name")))
				.findFirst()
				.orElse(null);
	}

	private static String resolveSql(Map<String, Object> member, String cubeRef) {
		String sql = Objects.toString(member.get("sql"), null);
		if (sql == null) {
			sql = Objects.toString(member.get("name"), null);
		}
		if (sql != null) {
			sql = sql.replace(TABLE_PLACEHOLDER, cubeRef);
		}
		return sql;
	}
}
