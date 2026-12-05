package com.flowkraft.contracts.dsl

import java.nio.charset.StandardCharsets
import java.nio.file.Files

import com.flowkraft.contracts.common.StartedServer
import com.flowkraft.cubes.CubeFiles
import com.flowkraft.cubes.CubeSqlGenerator
import com.flowkraft.reporting.dsl.cube.CubeOptions
import com.flowkraft.reporting.dsl.cube.CubeOptionsParser

/**
 * The shipped sample cubes, found by the real {@link CubeFiles}, and the SQL each of their members generates with
 * the real parser and generator, for the engine the cube's metadata names (no database), as the lines of
 * {@code dsl/cube-sql.txt}: {@code cube / kind member | engine | SQL on one line}. A dimension is asked alone, a
 * measure alone, a segment with the cube's first measure; a cube's parameters stay as {@code ${name}}, unbound.
 * A named cube of a file that no metadata describes is {@code file#name}.
 */
final class SampleCubes {

	static final File FOLDER = StartedServer.REPO
			.resolve('asbl/src/main/external-resources/db-template/config/samples-cubes').toFile()

	private static final Map<String, String> ENGINE_OF_CONNECTION = [sqlite: 'sqlite', duckdb: 'duckdb']

	private SampleCubes() {
	}

	static List<String> sqlLines() {
		List<CubeFiles> described = CubeFiles.scan(FOLDER)
		Map<File, CubeOptions> parsed = [:]
		List<String> lines = []
		described.each { CubeFiles files ->
			CubeOptions whole = parsed.computeIfAbsent(files.dslFile) { File dsl -> parse(dsl) }
			lines.addAll(sqlLinesOf(files.id, CubeSqlGenerator.pickCube(whole, files.cubeName), engineOf(files)))
		}
		parsed.each { File dsl, CubeOptions whole ->
			List<CubeFiles> ofThisFile = described.findAll { CubeFiles files -> files.dslFile == dsl }
			(whole.namedOptions ?: [:]).keySet().findAll { String name -> !(name in ofThisFile*.cubeName) }
					.each { String name ->
						String id = dsl.name - CubeFiles.DSL_SUFFIX + '#' + name
						lines.addAll(sqlLinesOf(id, CubeSqlGenerator.pickCube(whole, name), engineOf(ofThisFile.first())))
					}
		}
		lines
	}

	private static CubeOptions parse(File dsl) {
		CubeOptionsParser.parseGroovyCubeDslCode(Files.readString(dsl.toPath(), StandardCharsets.UTF_8))
	}

	private static String engineOf(CubeFiles files) {
		String connection = files.metadata('connectionId', '')
		String engine = ENGINE_OF_CONNECTION.find { String part, String name -> connection.contains(part) }?.value
		if (engine == null) {
			throw new IllegalStateException("${files.metadataFile} names the connection '$connection': "
					+ 'teach SampleCubes its engine')
		}
		engine
	}

	private static List<String> sqlLinesOf(String id, CubeOptions cube, String engine) {
		List<String> measures = (cube.measures ?: [])*.name*.toString()
		List<String> lines = []
		(cube.dimensions ?: [])*.name*.toString().each { String dimension ->
			lines << line(id, "dimension $dimension", engine, sqlOf(cube, [dimension], [], [], engine))
		}
		measures.each { String measure ->
			lines << line(id, "measure $measure", engine, sqlOf(cube, [], [measure], [], engine))
		}
		(cube.segments ?: [])*.name*.toString().each { String segment ->
			lines << line(id, "segment $segment", engine, sqlOf(cube, [], measures.take(1), [segment], engine))
		}
		lines
	}

	private static String line(String id, String member, String engine, String sql) {
		"$id / $member | $engine | $sql".toString()
	}

	private static String sqlOf(CubeOptions cube, List<String> dimensions, List<String> measures, List<String> segments,
			String engine) {
		Map<String, Object> request = [dimensions: dimensions, measures: measures, segments: segments]
		try {
			CubeSqlGenerator.buildQuery(cube, request, engine).toInlineSql(engine).replaceAll(/\s+/, ' ').trim()
		} catch (Exception e) {
			"fails: ${String.valueOf(e.message).replaceAll(/\s+/, ' ')}".toString()
		}
	}
}
