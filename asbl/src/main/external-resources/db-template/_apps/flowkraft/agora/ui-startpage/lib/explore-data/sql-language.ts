// What an SQL editor completes, on the Canvas and beside the chats: the tables and columns of the connection, the words of SQL, and after
// "$" the filters of the dashboard.
import type { CompletionSource } from "@codemirror/autocomplete";
import { Prec, type Extension } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { completionNames } from "../chat/sql-panel";
import type { SchemaInfo } from "./types";

/** What an editor of SQL is made with, once the tables are known. `filters`: those of the dashboard, each with the words a reader sees. */
export type SqlLanguage = (schema: SchemaInfo | null, filters?: readonly { id: string; label?: string }[]) => Extension;

/** Nothing is offered for a word that is whole: the list would lie over the Run button. Whoever asks for the list (Ctrl + Space) gets it.
 *  Without `validFor` the next letter asks again. */
const forUnfinishedWords = (source: CompletionSource): CompletionSource => async (context) => {
  const found = await source(context);
  if (!found || context.explicit) return found;
  const word = context.state.sliceDoc(found.from, context.pos).toLowerCase();
  return found.options.some((option) => option.label.toLowerCase() === word) ? null : { ...found, validFor: undefined };
};

/** After `orders.` stands a column, and in `${` a filter: no word of SQL. */
const whereAWordCanStand = (source: CompletionSource): CompletionSource => (context) => (context.matchBefore(/(?:\.|\$\{?)\w*/) ? null : source(context));

const filterSource = (filters: NonNullable<Parameters<SqlLanguage>[1]>): CompletionSource => (context) => {
  const start = context.matchBefore(/\$\{?\w*/);
  // The editor closes a bracket by itself.
  const to = context.state.sliceDoc(context.pos, context.pos + 1) === "}" ? context.pos + 1 : context.pos;
  return start && { from: start.from, to, options: filters.map(({ id, label }) => ({ label: `\${${id}}`, detail: label, type: "variable" })) };
};

/** CodeMirror is heavy: this comes with the first editor of SQL. */
export async function loadSqlLanguage(): Promise<SqlLanguage> {
  const [{ StandardSQL: dialect, schemaCompletionSource, keywordCompletionSource }, { acceptCompletion, autocompletion, completionStatus, moveCompletionSelection }] =
    await Promise.all([import("@codemirror/lang-sql"), import("@codemirror/autocomplete")]);
  const keywords = whereAWordCanStand(keywordCompletionSource(dialect, true));
  return (schema, filters = []) => [
    dialect.language,
    // Enter starts a new line and leaves what was typed as it is, `orders o` too: only who goes into the list, or presses Tab, takes from it.
    autocompletion({ selectOnOpen: false }),
    Prec.highest(keymap.of([{ key: "Tab", run: (view) => completionStatus(view.state) === "active" && (acceptCompletion(view) || (moveCompletionSelection(true)(view) && acceptCompletion(view))) }])),
    [filterSource(filters), schemaCompletionSource({ dialect, schema: completionNames(schema) }), keywords]
      .map((source) => dialect.language.data.of({ autocomplete: forUnfinishedWords(source) })),
  ];
}
