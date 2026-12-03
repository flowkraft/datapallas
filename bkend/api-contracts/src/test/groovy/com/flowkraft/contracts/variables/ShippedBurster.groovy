package com.flowkraft.contracts.variables

import java.nio.file.Files
import java.nio.file.Path

import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.PDPageContentStream
import org.apache.pdfbox.pdmodel.font.PDType1Font

import com.flowkraft.contracts.common.StartedServer
import com.sourcekraft.documentburster.common.settings.Settings
import com.sourcekraft.documentburster.context.BurstingContext
import com.sourcekraft.documentburster.engine.pdf.PdfBurster

/**
 * The real PDF burster with the shipped settings and lifecycle scripts, bursting into a temporary folder: the license
 * check is left out and the output, backup, quarantine, logs and temp folders are the temporary folder's, nothing
 * else. Distribution is off, as the shipped settings have it.
 */
final class ShippedBurster {

	static final Path TEMPLATE = StartedServer.REPO.resolve('bkend/reporting/src/main/external-resources/template')
	static final Path SETTINGS = TEMPLATE.resolve('config/burst/settings.xml')

	private ShippedBurster() {
	}

	/** Bursts a document; what the burst left in its context (tokens, variables, counters). */
	static BurstingContext burst(Path document) {
		Path work = Files.createTempDirectory('document-markers')
		String before = Settings.PORTABLE_EXECUTABLE_DIR_PATH
		try {
			Path settings = work.resolve('config/burst/settings.xml')
			Files.createDirectories(settings.parent)
			Files.copy(SETTINGS, settings)
			Files.createDirectories(work.resolve('temp'))
			InTemporaryFolder burster = new InTemporaryFolder(settings.toString(), work)
			burster.burst(document.toString(), false, '', -1)
			burster.ctx
		} finally {
			Settings.PORTABLE_EXECUTABLE_DIR_PATH = before
			work.toFile().deleteDir()
		}
	}

	/** A PDF made here, a page per text, for the markers no shipped sample uses. */
	static Path pdfOf(List<String> pages) {
		Path pdf = Files.createTempFile('document-markers', '.pdf')
		new PDDocument().withCloseable { PDDocument document ->
			pages.each { String text ->
				PDPage page = new PDPage()
				document.addPage(page)
				new PDPageContentStream(document, page).withCloseable { PDPageContentStream content ->
					content.beginText()
					content.setFont(PDType1Font.HELVETICA, 12)
					content.newLineAtOffset(72, 700)
					content.showText(text)
					content.endText()
				}
			}
			document.save(pdf.toFile())
		}
		pdf
	}

	private static final class InTemporaryFolder extends PdfBurster {

		private final Path work

		InTemporaryFolder(String settings, Path work) {
			super(settings)
			this.work = work
		}

		@Override
		protected void checkLicense() {
		}

		@Override
		protected void setUpScriptingRoots() {
			Path scripts = TEMPLATE.resolve('scripts/burst')
			scripting.setRoots([scripts.toString(), scripts.resolve('internal').toString()] as String[])
		}

		@Override
		protected void executeController() throws Exception {
			super.executeController()
			String inWork = work.toString().replace('\\', '/')
			ctx.settings.setOutputFolder(inWork + '/output/${burst_token}')
			ctx.settings.setBackupFolder(inWork + '/backup')
			ctx.settings.setQuarantineFolder(inWork + '/quarantine')
			ctx.settings.setLogsArchivesFolder(inWork + '/logs')
		}

		@Override
		String getTempFolder() {
			work.resolve('temp').toString() + '/'
		}
	}
}
