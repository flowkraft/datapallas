package com.flowkraft.cubes;

import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.junit.jupiter.api.Test;

import com.flowkraft.reporting.dsl.cube.CubeOptions;
import com.flowkraft.reporting.dsl.cube.CubeOptionsParser;

/**
 * A regression test: the SQL of every dimension, measure and segment of every SHIPPED sample cube is word for word
 * what src/test/resources/cube-sample-sql.txt recorded. No database is asked.
 *
 * <p>CubeSqlGeneratorTest asserts on parts of the SQL of cubes written for it, CubeSampleSqlExecutesTest proves that
 * the samples' SQL runs, and GeneratedSqlAllVendorsTest that the hints' answers are right. None of them sees a change
 * of the generator that gives another statement which still runs: a join too many, a changed order, a lost DISTINCT on
 * a measure no hint asks for. This one shows it, on real cubes, as the lines that changed.
 *
 * <p>The record is no promise to anybody. When a change of the generator or of a sample cube is meant, the record is
 * updated in the same commit, and its message says why. The SQL as it is now is in the file the failure names, ready
 * to be copied over.
 */
class CubeSampleSqlTest {

	private static final File SAMPLE_CUBES = new File(
			"../../asbl/src/main/external-resources/db-template/config/samples-cubes");

	private static final Path RECORDED = Path.of("src/test/resources/cube-sample-sql.txt");

	private static final Path GENERATED = Path.of("target/test-output/cube-sample-sql.txt");

	/** The engines the samples run on: a sample connection's id names its own. */
	private static final List<String> ENGINES = List.of("sqlite", "duckdb");

	@Test
	void everyMemberOfEverySampleCubeGeneratesTheRecordedSql() throws Exception {

		List<String> recorded = Files.readAllLines(RECORDED);
		List<String> comments = recorded.stream().filter(line -> line.startsWith("#")).toList();
		Map<String, String> before = byMember(
				recorded.stream().filter(line -> !line.isBlank() && !line.startsWith("#")).toList());
		List<String> generated = generatedLines();
		Map<String, String> now = byMember(generated);

		Set<String> members = new LinkedHashSet<>(before.keySet());
		members.addAll(now.keySet());
		List<String> changed = new ArrayList<>();
		for (String member : members) {
			if (!Objects.equals(before.get(member), now.get(member)))
				changed.add(member + "\n  recorded:  " + before.getOrDefault(member, "nothing, it is new")
						+ "\n  generated: " + now.getOrDefault(member, "nothing, it is gone"));
		}

		if (!changed.isEmpty()) {
			Files.createDirectories(GENERATED.getParent());
			Files.writeString(GENERATED,
					String.join("\n", comments) + "\n\n" + String.join("\n", generated) + "\n");
		}
		assertTrue(changed.isEmpty(), "The SQL of " + changed.size() + " members of the sample cubes changed. If it was"
				+ " not meant, undo the change. If it was, copy " + GENERATED + " over " + RECORDED
				+ " in the same commit, and say why in its message.\n" + String.join("\n", changed));
	}

	/** The lines by what comes before the SQL: {@code cube / kind member | engine}. */
	private static Map<String, String> byMember(List<String> lines) {
		Map<String, String> sqlOf = new LinkedHashMap<>();
		for (String line : lines) {
			int sql = line.indexOf(" | ", line.indexOf(" | ") + 1);
			sqlOf.put(line.substring(0, sql), line.substring(sql + 3));
		}
		return sqlOf;
	}

	// what the real parser and generator give for the shipped cubes, found by the real CubeFiles

	private static List<String> generatedLines() throws Exception {

		List<CubeFiles> described = CubeFiles.scan(SAMPLE_CUBES);
		Map<File, CubeOptions> parsed = new LinkedHashMap<>();
		List<String> lines = new ArrayList<>();
		for (CubeFiles files : described) {
			if (!parsed.containsKey(files.getDslFile()))
				parsed.put(files.getDslFile(),
						CubeOptionsParser.parseGroovyCubeDslCode(Files.readString(files.getDslFile().toPath())));
			CubeOptions whole = parsed.get(files.getDslFile());
			lines.addAll(linesOf(files.getId(), CubeSqlGenerator.pickCube(whole, files.getCubeName()), engineOf(files)));
		}

		// A cube of a file that no metadata describes is file#name.
		for (Map.Entry<File, CubeOptions> file : parsed.entrySet()) {
			List<CubeFiles> ofThisFile = described.stream().filter(files -> files.getDslFile().equals(file.getKey()))
					.toList();
			Set<String> names = new LinkedHashSet<>(file.getValue().getNamedOptions().keySet());
			ofThisFile.forEach(files -> names.remove(files.getCubeName()));
			for (String name : names)
				lines.addAll(linesOf(file.getKey().getName().replace(CubeFiles.DSL_SUFFIX, "") + "#" + name,
						CubeSqlGenerator.pickCube(file.getValue(), name), engineOf(ofThisFile.get(0))));
		}
		return lines;
	}

	private static String engineOf(CubeFiles files) {
		String connection = files.metadata("connectionId", "");
		return ENGINES.stream().filter(connection::contains).findFirst()
				.orElseThrow(() -> new IllegalStateException("The cube " + files.getId() + " names the connection '"
						+ connection + "': say here which engine it runs on."));
	}

	private static List<String> linesOf(String cubeId, CubeOptions cube, String engine) {
		List<String> lines = new ArrayList<>();
		List<String> measures = namesOf(cube.getMeasures());
		for (String dimension : namesOf(cube.getDimensions()))
			lines.add(line(cubeId, "dimension " + dimension, cube, List.of(dimension), List.of(), List.of(), engine));
		for (String measure : measures)
			lines.add(line(cubeId, "measure " + measure, cube, List.of(), List.of(measure), List.of(), engine));
		for (String segment : namesOf(cube.getSegments()))
			lines.add(line(cubeId, "segment " + segment, cube, List.of(), measures.stream().limit(1).toList(),
					List.of(segment), engine));
		return lines;
	}

	private static List<String> namesOf(List<Map<String, Object>> members) {
		return members.stream().map(member -> String.valueOf(member.get("name"))).toList();
	}

	private static String line(String cubeId, String member, CubeOptions cube, List<String> dimensions,
			List<String> measures, List<String> segments, String engine) {
		String sql;
		try {
			sql = CubeSqlGenerator
					.buildQuery(cube, Map.of("dimensions", dimensions, "measures", measures, "segments", segments), engine)
					.toInlineSql(engine);
		} catch (Exception refused) {
			// The generator's own answer to that question: a running total asked without a date, for example.
			sql = "fails: " + refused.getMessage();
		}
		return cubeId + " / " + member + " | " + engine + " | " + sql.replaceAll("\\s+", " ").trim();
	}
}
