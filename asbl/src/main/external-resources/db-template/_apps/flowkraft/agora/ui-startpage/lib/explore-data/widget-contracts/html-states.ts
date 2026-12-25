// The states of a widget drawn by a person's own HTML. The HTML is the setting: everything else about it is said in there.
import type { ContractControl, LeftOut, Question, WidgetState } from "./form";

const HTML: ContractControl = { id: "htmlEditorInput", label: "HTML", why: "It says what is drawn, and how. It starts with a few lines that show the widget's own rows." };
const TITLE: ContractControl = { id: "inputWidgetTitle", label: "Title", why: "It says what the data is by itself, and an owner has better words for it." };
const EXAMPLE: ContractControl = { id: "btnShowHtmlExample", label: "Show Example", why: "Who never wrote such lines sees some that work, and can copy them." };
const AI: ContractControl = { id: "btnAiHelpHtml", label: "Hey AI, Help Me…", why: "Who writes no HTML says what they want, and gets the question to give to any AI, with the columns and some rows in it." };
const VISIBLE = [EXAMPLE, HTML, AI, TITLE];
const MORE: ContractControl[] = [
  { id: "chkWidgetTitle", label: "Show the title", why: "The HTML may have a heading of its own." },
  { id: "inputWidgetSubtitle", label: "Subtitle", why: "Room for the period or the source, under the title." },
  { id: "inputNoDataMessage", label: "When there is no data, say", why: "An empty one can say why it is empty in the owner's own words." },
];
const LEFT_OUT: LeftOut[] = [
  { what: "Number format, currency, colors", why: "The HTML writes its numbers and colors itself. The colors of the theme are there by their names." },
  { what: "Its height", why: "It fills its tile, and scrolls inside when there is more." },
  { what: "Clicks filter the dashboard", why: "Nobody but its author knows which part of it stands for which value." },
];
const FORMAT_BESIDE_IT = { what: "A number format beside the HTML", why: "Two places that say how a number is written, and only one of them counts.", control: "selectChartFormat" };

const BY_CHANNEL: Question = { table: "dash_demo.orders", summarize: [{ aggregation: "SUM", field: "total_amount" }], groupBy: ["channel"] };
const LIST = `<ul>
  <#list rows as r>
    <li>\${r.channel}: \${r.total_amount_sum?string["#,##0.00"]}</li>
  </#list>
</ul>`;
const BARS = `<div id="bars"></div>
<script>
  const most = Math.max(...rows.map((r) => r.total_amount_sum));
  for (const r of rows) {
    const bar = document.createElement("div");
    bar.textContent = r.channel;
    bar.style = \`width: \${100 * r.total_amount_sum / most}%; margin: 4px 0; padding: 4px; background: var(--color-1); color: white\`;
    document.getElementById("bars").append(bar);
  }
</script>`;

export const HTML_STATES: WidgetState[] = [
  {
    id: "html-list-of-rows",
    name: "Your own HTML: as it starts",
    widget: "html",
    question: BY_CHANNEL,
    settings: { html: LIST, _auto_html: true },
    shows: "A list of the rows of the question. Nobody meets an empty box, and the lines show how a column of these rows is written.",
    widgetSays: ["Total amount by channel"],
    visible: VISIBLE,
    moreOptions: MORE,
    leftOut: LEFT_OUT,
    traps: [FORMAT_BESIDE_IT],
  },
  {
    id: "html-drawn-by-a-script",
    name: "Your own HTML: drawn by a script",
    widget: "html",
    question: BY_CHANNEL,
    settings: { html: BARS },
    shows: "A bar for each channel, in a color of the dashboard. A script finds the same rows, and its ${ } is its own.",
    widgetSays: ["Total amount by channel"],
    visible: VISIBLE,
    moreOptions: MORE,
    leftOut: LEFT_OUT,
    traps: [FORMAT_BESIDE_IT],
  },
  {
    id: "html-with-a-mistake",
    name: "Your own HTML: a mistake in it",
    widget: "html",
    question: BY_CHANNEL,
    settings: { html: LIST.replace("r.channel", "r.chanel") },
    shows: "What is wrong and in which line, in words, and the columns there are. While somebody writes, the last drawing that worked stays until it is right again.",
    widgetSays: ["The HTML does not work. Line 3: The rows have no column", "chanel"],
    visible: VISIBLE,
    moreOptions: MORE,
    leftOut: LEFT_OUT,
    traps: [{ what: "The words of the template language", why: "They name its own parts and not the column that is missing.", widgetNeverSays: "FreeMarker" }],
  },
  {
    id: "html-not-written",
    name: "Your own HTML: nothing written",
    widget: "html",
    question: BY_CHANNEL,
    settings: { html: "", _auto_html: false },
    shows: "That there is no HTML yet, and one click that brings back the lines it starts with.",
    widgetSays: ["It has no HTML yet.", "Start with its rows"],
    visible: VISIBLE,
    moreOptions: MORE,
    leftOut: LEFT_OUT,
    traps: [{ what: "That there are no rows", why: "There are: what is missing is the HTML.", widgetNeverSays: "No rows" }],
  },
];
