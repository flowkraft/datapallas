/*
 * The search box of Agents Events & Debug's paged tables (EventsTable.tsx, A2aLog.tsx, AgentDebug.tsx's messages): the table searches a
 * moment after the user stops typing, from its first page. Only words that change the search do that: a box as it starts, or a space
 * added around the words already searched, leaves the table on the page the user went to.
 */

/** The search to run once the user stops typing (the words typed, trimmed), or null when it is the search the table shows already. */
export function searchToRun(typed: string, shown: string): string | null {
  const next = typed.trim();
  return next === shown ? null : next;
}
