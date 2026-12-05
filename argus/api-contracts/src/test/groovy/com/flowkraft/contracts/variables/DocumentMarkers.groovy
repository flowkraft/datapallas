package com.flowkraft.contracts.variables

import java.nio.file.Files
import java.nio.file.Path

import com.sourcekraft.documentburster.common.settings.model.BurstTokenDelimiters
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterSettings
import com.sourcekraft.documentburster.context.BurstingContext

/**
 * The markers customers put in their documents, as the lines of {@code variables/markers.txt}: the burst token
 * delimiters of the shipped settings, the user variable and skip markers, and what the real burster reads from
 * documents that use them: {@code samples/burst/Invoices-Oct.pdf} (tokens and user variables) and a document made
 * here for the skip markers and the second delimiters, which no shipped sample uses.
 */
final class DocumentMarkers {

	static final Path SAMPLE = ShippedBurster.TEMPLATE.resolve('samples/burst/Invoices-Oct.pdf')

	/** The made document's pages. */
	static final List<String> MADE = ['{alpha} <0>first value</0> <1>second value</1>', '{beta} <skip>true</skip>',
		'{gamma} <s>yes</s>', '[delta] {epsilon}']

	private DocumentMarkers() {
	}

	static List<String> lines() {
		DocumentBursterSettings shipped = ShippedVariables.shippedSettings()
		BurstTokenDelimiters delimiters = shipped.settings.bursttokendelimiters
		int users = shipped.settings.numberofuservariables
		List<String> skip = ShippedVariables.skipMarkers()
		List<String> lines = [
			"burst token | ${delimiters.start}token${delimiters.end}".toString(),
			"burst token, split a 2nd time | ${delimiters.start2nd}token${delimiters.end2nd}".toString(),
			"user variables | <0>value</0> to <${users - 1}>value</${users - 1}>".toString(),
			"skip | ${skip[0]}value${skip[1]} or ${skip[2]}value${skip[3]}".toString(),
		]
		lines.addAll(burstLines('Invoices-Oct.pdf', ShippedBurster.burst(SAMPLE)))
		Path made = ShippedBurster.pdfOf(MADE)
		try {
			lines.addAll(burstLines('made document', ShippedBurster.burst(made)))
		} finally {
			Files.deleteIfExists(made)
		}
		lines
	}

	private static List<String> burstLines(String document, BurstingContext burst) {
		List<String> lines = ["$document, its burst tokens | ${burst.burstTokens.join(', ')}".toString()]
		burst.burstTokens.each { String token ->
			Map<String, Object> variables = burst.variables.getUserVariables(token)
			List<String> read = variables.findAll { String name, Object value -> name ==~ /var\d+/ && value }
					.collect { String name, Object value -> "$name=$value".toString() }
			read << "skip=${variables.skip}".toString()
			lines << "$document, $token | ${read.join(' | ')}".toString()
		}
		lines
	}
}
