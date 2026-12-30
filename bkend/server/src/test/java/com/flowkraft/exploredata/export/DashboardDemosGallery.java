package com.flowkraft.exploredata.export;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import com.flowkraft.exploredata.export.DashboardDemos.Demo;

/**
 * The Gallery's cards, written from one index.
 *
 * <p>{@code config/samples/dashboard-demos.json} says what each demo is - its area, its title, the
 * question it answers, who reads it, what they decide, what they find, and how tall its dashboard is.
 * The Gallery page needs that said again in its own form - eight collapsible areas, one open at a
 * time, each with its list of dashboards and its cards. It is generated here, so a demo renamed in
 * the index cannot keep an old name on it, and it is not written by hand.
 *
 * <p>The Gallery template holds the generated text between marker comments, the way a generated
 * block is always marked: everything outside them - the header, the info bar, the stylesheet - is
 * the author's and is never touched. {@code DashboardDemosExportParityTest} regenerates the block
 * and fails if what is in the template is not what the index says.
 */
final class DashboardDemosGallery {

	/** The Gallery's own report id: the page that holds all 25. */
	static final String REPORT_ID = "g-dashboard-demos";

	static final String CARDS_BEGIN = "<!-- BEGIN cards: generated from "
			+ "config/samples/dashboard-demos.json. Do not edit by hand. -->";
	static final String CARDS_END = "<!-- END cards -->";

	/** Where the Gallery's own sample folder is, and the page inside it. */
	static final Path FOLDER = Path.of(DashboardDemos.SAMPLES, REPORT_ID);

	private DashboardDemosGallery() {
	}

	static Path template() {
		return FOLDER.resolve(REPORT_ID + "-template.html");
	}

	// ------------------------------------------------------------------ the page ---

	/**
	 * The 25 cards, in eight collapsible areas: an accordion of {@code <details name="areas">}, one open at
	 * a time, the first open when the page loads. An area's bar says its name and how many dashboards
	 * it holds; under the bar is the list of its dashboards (the links jump to their cards, which are
	 * in the same open area), and then the cards. Each card says what the demo is, the line that says
	 * who reads it and what they decide, a link to its own page, the button that shows how it is built (a
	 * website that frames the page is told, and shows that tour; on the page alone it opens the page of the
	 * link), the dashboard itself, and the page that shows how it was built.
	 *
	 * <p>The dashboard is the very one the Canvas published, named only by its report id:
	 * {@code lazy} so it fetches nothing until the reader scrolls to it, {@code show-stories} so its
	 * own stories and their Show Me buttons appear above its filter bar, and the card reserves its
	 * height so the page does not jump while the dashboards arrive.
	 */
	static String cards(List<Demo> demos) {
		StringBuilder out = new StringBuilder();
		boolean first = true;
		int patterns = (int) demos.stream().filter(d -> patternOf(d) != null).count();
		if (patterns > 0)
			out.append(patternFilter(patterns));
		for (Map.Entry<String, List<Demo>> area : byArea(demos).entrySet()) {
			String id = areaId(area.getKey());
			int count = area.getValue().size();
			out.append("  <details name=\"areas\" class=\"area\" id=\"").append(id).append("\"")
					.append(first ? " open" : "").append(">\n");
			out.append("    <summary class=\"area-bar\" id=\"").append(id).append("-bar\">")
					.append(html(area.getKey())).append(" <span class=\"area-count\" id=\"").append(id)
					.append("-count\">").append(count).append(count == 1 ? " dashboard" : " dashboards")
					.append("</span>");
			long here = area.getValue().stream().filter(d -> patternOf(d) != null).count();
			if (here > 0)
				out.append(" <span class=\"area-patterns\" id=\"").append(id).append("-patterns\">&#9670; ")
						.append(here).append(here == 1 ? " pattern" : " patterns").append("</span>");
			out.append("</summary>\n");
			out.append("    <nav class=\"area-contents\" id=\"").append(id).append("-contents\">\n");
			for (Demo demo : area.getValue())
				out.append("      <a id=\"lnkContents-").append(demo.id()).append("\" href=\"#")
						.append(demo.id()).append("\">").append(html(field(demo, "title"))).append("</a>\n");
			out.append("    </nav>\n");
			for (Demo demo : area.getValue())
				out.append(card(demo, area.getKey()));
			out.append("  </details>\n");
			first = false;
		}
		return out.toString();
	}

	/**
	 * The pattern a demo is the live example of, as the index words it ({@code name}, {@code shows},
	 * {@code dataShape}, {@code goodFit}), or {@code null} for a demo that is only ours.
	 */
	@SuppressWarnings("unchecked")
	static Map<String, Object> patternOf(Demo demo) {
		return demo.index().get("pattern") instanceof Map<?, ?> given ? (Map<String, Object>) given : null;
	}

	static String field(Map<String, Object> map, String name) {
		return Objects.toString(map.get(name), "");
	}

	/**
	 * The one switch of the page: only the dashboards that are also a pattern, or all of them. It is a
	 * checkbox and a label with no script: the stylesheet reads its state (`:has(:checked)`), so the
	 * template holds nothing to run.
	 */
	private static String patternFilter(int patterns) {
		return "  <div class=\"pattern-filter\" id=\"patternFilter\">\n"
				+ "    <input type=\"checkbox\" id=\"chkPatternsOnly\">\n"
				+ "    <label for=\"chkPatternsOnly\" id=\"lblPatternsOnly\">\n"
				+ "      <span class=\"pattern-switch\" aria-hidden=\"true\"></span>\n"
				+ "      <span><strong>Only the " + patterns + " data patterns</strong>\n"
				+ "        <span class=\"pattern-filter-hint\">dashboards that show how a particular shape of data is best presented</span>\n"
				+ "        <span class=\"pattern-filter-on\">open an area to see them</span></span>\n"
				+ "    </label>\n"
				+ "  </div>\n\n";
	}

	/** The stamp in the card's corner, and the short text it opens: what the pattern is and when it fits. */
	private static String patternBlock(Demo demo) {
		Map<String, Object> pattern = patternOf(demo);
		if (pattern == null)
			return "";
		String id = demo.id();
		return "    <details class=\"card-pattern\" id=\"" + id + "-pattern\">\n"
				+ "      <summary class=\"pattern-stamp\" id=\"" + id + "-pattern-stamp\""
				+ " title=\"This dashboard is also a pattern: open it to read when it fits your data\">"
				+ "<span class=\"pattern-stamp-label\">&#9670; Data pattern</span>"
				+ "<span class=\"pattern-stamp-name\">" + html(field(pattern, "name")) + "</span></summary>\n"
				+ "      <div class=\"pattern-panel\" id=\"" + id + "-pattern-text\">\n"
				+ "        <p><strong>What it shows.</strong> " + html(field(pattern, "shows")) + "</p>\n"
				+ "        <p><strong>The data it fits.</strong> " + html(field(pattern, "dataShape")) + "</p>\n"
				+ "        <p><strong>Use it when</strong> " + html(field(pattern, "goodFit")) + "</p>\n"
				+ "      </div>\n"
				+ "    </details>\n";
	}

	/** The name of a demo's tour on the documentation site: its number, and the page that shows how it was built. */
	static String tourOf(Demo demo) {
		String page = field(demo, "howItWasBuiltUrl");
		return String.format("%02d-%s", demo.nn(), page.substring(page.lastIndexOf('/') + 1));
	}

	private static String card(Demo demo, String area) {
		String id = demo.id();
		return "\n  <div class=\"card\" id=\"" + id + "\">\n"
				+ "    <p class=\"card-area\" id=\"" + id + "-area\">" + html(area) + "</p>\n"
				+ "    <h3 class=\"card-title\">" + html(field(demo, "title")) + "</h3>\n"
				+ "    <p class=\"card-description\">" + html(field(demo, "question")) + "</p>\n"
				+ "    <p class=\"card-grain\"><strong>Who:</strong> " + html(field(demo, "who"))
				+ " &middot; <strong>Decision:</strong> " + html(field(demo, "decision"))
				+ " &middot; <strong>Finding:</strong> " + html(field(demo, "finding")) + "</p>\n"
				+ patternBlock(demo)
				+ "    <p class=\"card-links\"><a id=\"lnkOpenAlone-" + id + "\" href=\"/dashboard/"
				+ demo.galleryReportId() + "\">Open on its own &rarr;</a></p>\n"
				+ "    <div class=\"card-tabs\" role=\"tablist\" hidden>"
				+ "<button type=\"button\" role=\"tab\" id=\"tabDashboard-" + id + "\" data-tab=\"dashboard\" aria-selected=\"true\">Dashboard</button>"
				+ "<button type=\"button\" role=\"tab\" id=\"tabSteps-" + id + "\" data-tab=\"steps\" aria-selected=\"false\">Step by Step Instructions</button></div>\n"
				+ "    <div class=\"card-build\"><a id=\"lnkHowBuilt-" + id + "\" href=\""
				+ html(field(demo, "howItWasBuiltUrl")) + "\" target=\"_blank\" rel=\"noopener\""
				+ " onclick=\"if (parent !== window) { parent.postMessage({ type: 'dp-demo-build-tour', tour: '"
				+ tourOf(demo) + "' }, '*'); return false; }\">Show Me How To Build It"
				+ " <span aria-hidden=\"true\">&rarr;</span></a></div>\n"
				+ "    <div class=\"card-dashboard\" style=\"min-height: " + height(demo) + "px\">\n"
				+ "      <rb-report report-id=\"" + demo.galleryReportId()
				+ "\" api-base-url=\"/api\" lazy show-stories></rb-report>\n"
				+ "    </div>\n"
				+ "    <div class=\"card-steps\" data-tour=\"" + tourOf(demo) + "\"></div>\n"
				+ "  </div>\n";
	}

	// ------------------------------------------------------------------ writing ---

	/** What the template holds between two markers, or null when the markers are not there. */
	static String between(String page, String begin, String end) {
		int from = page.indexOf(begin);
		int to = page.indexOf(end);
		if (from < 0 || to < from)
			return null;
		return page.substring(from + begin.length(), to);
	}

	/** The same page with one marked block replaced by what the index says it is. */
	static String replaced(String page, String begin, String end, String block) {
		String was = between(page, begin, end);
		if (was == null)
			throw new IllegalStateException("the template has no " + begin);
		return page.substring(0, page.indexOf(begin) + begin.length()) + block
				+ page.substring(page.indexOf(end));
	}

	/**
	 * Writes the generated block where it belongs and returns one line per file that moved: the
	 * Gallery's template.
	 */
	static List<String> install(List<Demo> demos) throws Exception {
		List<String> changes = new ArrayList<>();

		Path page = template();
		if (Files.exists(page)) {
			String was = Files.readString(page);
			String now = replaced(was, CARDS_BEGIN, CARDS_END, "\n" + cards(demos) + "\n  ");
			if (!now.equals(was)) {
				Files.writeString(page, now);
				changes.add("changed " + REPORT_ID + "/" + page.getFileName());
			}
		} else {
			changes.add("missing " + REPORT_ID + "/" + page.getFileName()
					+ ", so its cards were not written");
		}

		return changes;
	}

	// ------------------------------------------------------------------ helpers ---

	/** The demos of one index, grouped by area, each group in the index's own order. */
	static Map<String, List<Demo>> byArea(List<Demo> demos) {
		Map<String, List<Demo>> grouped = new LinkedHashMap<>();
		for (Demo demo : demos)
			grouped.computeIfAbsent(field(demo, "area"), one -> new ArrayList<>()).add(demo);
		return grouped;
	}

	/** An area's anchor: its letter, the id of its collapsible panel. */
	static String areaId(String area) {
		String letter = area.split(" ", 2)[0].toLowerCase();
		StringBuilder kept = new StringBuilder("area-");
		for (char one : letter.toCharArray())
			if (Character.isLetterOrDigit(one))
				kept.append(one);
		return kept.toString();
	}

	static String field(Demo demo, String name) {
		return Objects.toString(demo.index().get(name), "");
	}

	private static int height(Demo demo) {
		Object given = demo.index().get("heightPx");
		return given instanceof Number number ? number.intValue() : 0;
	}

	/** Text written into a page: the four characters that would otherwise be markup. */
	static String html(String text) {
		return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
				.replace("\"", "&quot;").replace("·", "&middot;");
	}
}
