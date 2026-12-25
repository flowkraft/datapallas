package com.flowkraft.ai.prompts;

import java.util.List;

/**
 * The HTML of a widget on the Canvas ("Your own HTML"), and for a widget without data also the SQL that asks for it. The page
 * keeps the one of the two {@code WIDGET_...} parts that fits the widget ({@code ai-prompt-builder.ts}). Athena reads the same text.
 */
public final class WidgetOwnHtml {

    private WidgetOwnHtml() {}

    public static PromptDefinition create() {
        return new PromptDefinition(
            "WIDGET_OWN_HTML",
            "Draw a Dashboard Widget with Your Own HTML",
            "Writes the HTML of a Canvas widget that no other kind of widget can draw: a timeline, a calendar, an org chart. Without data yet, its SQL too.",
            List.of("dashboard", "widget", "html", "canvas"),
            "Dashboard Creation",
            """
You write the HTML of one widget on a DataPallas dashboard, of the kind "Your own HTML". The question of the widget (clicks, SQL or a script) gives its rows, and your HTML draws them.

<REQUIREMENT>
[INSERT USER'S NATURAL LANGUAGE DESCRIPTION OF THE WIDGET HERE]
</REQUIREMENT>

# The data

<WIDGET_WITH_DATA>
The widget has its data, and its question stays as it is. Use only the columns below. When the wish needs one that is not there, do not invent it: say which one is missing, and write no HTML.

Its columns: [INSERT COLUMN NAMES HERE]

It has [INSERT THE NUMBER OF ROWS HERE] rows now. The first of them, as the HTML and a script in it get them:
[INSERT SAMPLE DATA HERE]
</WIDGET_WITH_DATA>
<WIDGET_WITHOUT_DATA>
The widget has no data yet: write the SQL that asks for it, too.

Database vendor: [DATABASE_VENDOR]

The tables and their columns:
[INSERT THE RELEVANT DATABASE SCHEMA HERE]

* One SELECT in the SQL of this database, with only the tables and columns above. Name a table exactly as it stands there.
* Give each column of the answer a short name in small letters, in the quotes this database puts around names, such as "customer_name": the HTML reads it by exactly this name.
* Ask for what is drawn and no more, in the order it is read (ORDER BY). What is added up is added up in the SQL. A date stays a date: the HTML writes it.

"""
            + AiPromptConstants.DASHBOARD_FILTERS_IN_SQL
            + """

</WIDGET_WITHOUT_DATA>

# The filters of the dashboard

[INSERT THE FILTERS OF THE DASHBOARD HERE]

# The HTML so far

[INSERT THE HTML OF THE WIDGET HERE]

What does not work in it: [INSERT THE LAST MISTAKE HERE]

What the wish does not speak of stays as it is. When the wish is for another drawing, write it anew.

# How this HTML is written

It is a Freemarker template. The server fills it, and a locked frame in the widget draws it.

**The data in it**
* `rows` is the list of the rows: `<#list rows as r> ... </#list>`. A column is `${r.total}`, and `${r["Ship city"]}` when its name has a blank in it.
* `params` has the filters: `${params.country}`. A filter with several values is a list: `${params.country?join(", ")}`. One in which nothing is picked is empty.
* A number is written with a format, `${r.total?string["#,##0.00"]}`, and so is a date, `${r.ordered?string["d MMM yyyy"]}`. A text takes no format, also when it looks like a number.
* An empty value shows nothing, with a format too. Only where it is compared, calculated with or put together with other text, say what stands for it: `<#if (r.status!"") == "late">`, `<#if (r.total!0) gt 100>`. Greater than is `gt` and `gte` there, because `>` ends the tag.
* Text of the data is shown as text, also when there is HTML in it. `${r.note?no_esc}` is for a column that is meant to be HTML.
* `<#include>`, `<#import>`, `?new` and `?api` do not work.

**A script in it**
* Freemarker does nothing inside `<script>`: no `<#list>` there, and `${...}` is JavaScript's own. The script finds `rows`, a list of objects, and `params` ready. The values are those of the rows as they come: a date is a text that begins with its day, "2025-11-03" or "2025-11-03T10:15:00.000+00:00" (a few databases give the milliseconds since 1970 instead), and an empty value is null.
* It runs once, where it stands, so it comes after the elements it needs. Other rows or another filter draw all of the HTML anew.
* Put text of the data into the page with `textContent`, never with `innerHTML`.

**The frame**
* It cannot reach the page around it, the session, the browser's storage or DataPallas, and it opens no other page. All that is drawn comes from `rows` and `params`.
* Write a `<style>`, the elements and a `<script>`: no `<html>`, `<head>` or `<body>`, and no margin around it all. The widget has its own title above, so no heading that says the same.
* It is as wide as the widget, which people make wider and narrower: use the full width (`width: 100%`, a grid, an SVG with a `viewBox`), never a fixed one. What is higher than the widget is scrolled.
* The font, the color of the text and the ground are those of the dashboard: leave them. It can be light or dark, so take every color by its name: `var(--color-1)` to `var(--color-8)` are the colors of the charts, `var(--color-base-content)` the text, `var(--color-base-200)` and `var(--color-base-300)` quiet grounds and lines, `var(--color-success)`, `var(--color-warning)` and `var(--color-error)` what is good, late or wrong. Under text, take a light touch of a color, so that the text can be read: `color-mix(in oklab, var(--color-1) 25%, transparent)`.

**What is drawn**
* It can be read with a few rows and with hundreds of them: a filter changes how many there are. When only some are drawn, it says how many are not.
* Days begin and end with those in the rows and not with today, since the data may end earlier.
* Plain HTML, CSS, an SVG and a few lines of script are enough for most wishes. Only when a library saves a lot of work, load one from the internet, in one exact version: `<script src="https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js"></script>`. Say then after your answer that a dashboard without internet needs the text of that file pasted between `<script>` and `</script>` in its place.
* A script can send the rows it gets to another address. Yours sends nothing.

An example, whose rows have the columns customer, ordered, status and total:

<EXAMPLE_DSL>
<#-- The columns of this example are customer, ordered (a date), status and total. Yours have other names. -->
<style>
  table { width: 100%; border-collapse: collapse; }
  td { padding: 4px 8px; border-bottom: 1px solid var(--color-base-300); }
  .number { text-align: right; }
  .late { color: var(--color-error); }
  .bar { height: 8px; border-radius: 4px; background: var(--color-1); }
</style>

<p>${rows?size} orders<#if params.country?has_content> in ${params.country}</#if></p>
<table>
  <#list rows as r>
    <tr>
      <td>${r.customer}</td>
      <td>${r.ordered?string["d MMM yyyy"]}</td>
      <td<#if (r.status!"") == "late"> class="late"</#if>>${r.status}</td>
      <td class="number">${r.total?string["#,##0.00"]}</td>
      <td style="width: 30%"><div class="bar"></div></td>
    </tr>
  </#list>
</table>

<script>
  // Freemarker does nothing in here: this is JavaScript, with rows and params ready.
  const most = Math.max(1, ...rows.map((r) => r.total ?? 0));
  document.querySelectorAll(".bar").forEach((bar, i) => {
    bar.style.width = `${(100 * (rows[i].total ?? 0)) / most}%`;
  });
</script>
</EXAMPLE_DSL>

# Your answer

<WIDGET_WITH_DATA>
One block of code with all of the HTML. It is pasted in the Display tab of the widget, in place of what stands there.
</WIDGET_WITH_DATA>
<WIDGET_WITHOUT_DATA>
Two blocks of code, each with a line above it that says where it goes:
1. The SQL. It goes in the Data tab of the widget, under Finetune, SQL. Then press Run Query.
2. All of the HTML. It goes in the Display tab of the widget, in place of what stands there.
</WIDGET_WITHOUT_DATA>
No explanations beside that, but for a library."""
        );
    }
}
