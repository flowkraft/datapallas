"use client";

// Telling the Canvas of a link that nothing in the database says: which column of this table, then which column of another one. It opens at the end
// of the list of columns, in its place. What makes a link, and where it is kept, is said by `told-links.ts`.
import { useState, type KeyboardEvent } from "react";
import { getColumnIcon, getColumnIconLabel } from "@/lib/explore-data/column-icons";
import { columnsToTell, linkTo, takeBack, targetsOf, tellLink, toldOf, whyNoLink, type Target } from "@/lib/explore-data/told-links";
import type { ToldLink } from "@/lib/explore-data/linked-tables";
import { saidOfLinked } from "@/lib/explore-data/link-names";
import { refForTable, tableKey } from "@/lib/explore-data/table-ref";
import type { ColumnSchema, TableSchema } from "@/lib/explore-data/types";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import type { Linking } from "./linking";
import { DRAWN, ICON_BUTTON, LIST_ROW, LIST_SIZE } from "./step-parts";

const said = ({ link }: ToldLink) => `${link.from.join(", ")} → ${tableKey(link.table, link.tableSchema)}`;

export function TellLink({ linking, onBack, onTold }: {
  linking: Linking;
  onBack: () => void;
  /** A link is there now, and in what words the person hears where it is kept. */
  onTold: (told: ToldLink, where: string) => void;
}) {
  const { connectionId, table, schema, rules, told } = linking;
  const [column, setColumn] = useState<ColumnSchema>();
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState("");
  const [refused, setRefused] = useState("");
  const turn = (to: ColumnSchema | undefined) => { setColumn(to); setSearch(""); setRefused(""); };
  const back = () => (column ? turn(undefined) : onBack());

  const link = async (target: Target) => {
    setRefused(""); setBusy(target.id);
    const why = await whyNoLink(connectionId!, column!, table, target, rules);
    if (why) { setBusy(""); setRefused(why); return; }
    const one = linkTo(column!, table, schema, target), where = await tellLink(connectionId!, one);
    onTold(one, `${said(one)} is a link now, ${where === "connection" ? "in every canvas on this connection" : "in this canvas: who may change the connection can tell it for all"}.`);
  };
  const undo = async (one: ToldLink) => {
    setRefused(""); setBusy(said(one));
    const isGone = await takeBack(connectionId!, one);
    setBusy("");
    if (!isGone) setRefused("This link holds in every canvas on this connection. Who may change the connection can take it back.");
  };

  const finds = (name: string) => search.toLowerCase().split(/\s+/).every((word) => name.toLowerCase().includes(word));
  const row = (id: string, one: ColumnSchema, of: TableSchema, name: string, onSelect: () => void, aside?: string) => {
    const Icon = getColumnIcon(one, of);
    return (
      <CommandItem key={id} value={id} onSelect={onSelect} aria-busy={busy === id || undefined} className={LIST_ROW}>
        <Icon className="h-3.5 w-3.5 shrink-0 text-base-content/50" aria-label={getColumnIconLabel(one, of)} />
        <span id={`itemTell-${id}`} className="min-w-0 flex-1 truncate" title={name}>{name}</span>
        {aside && <span className="shrink-0 text-[11px] text-base-content/60">{aside}</span>}
      </CommandItem>
    );
  };

  let body;
  if (!column) {
    const shown = columnsToTell(table, linking.links(), rules).filter((c) => finds(c.column.columnName));
    const mine = toldOf(refForTable(table, schema), told).filter((one) => finds(said(one)));
    body = (
      <>
        {shown.length > 0 && <CommandGroup>{shown.slice(0, DRAWN).map(({ column: c, to }) => row(c.columnName, c, table, c.columnName, () => turn(c), to && `leads to ${to}`))}</CommandGroup>}
        {shown.length + mine.length === 0 && <p className="px-3 py-4 text-xs text-base-content/60">No column of this name.</p>}
        {shown.length > DRAWN && <p className="px-3 py-2 text-[11px] text-base-content/60">{shown.length - DRAWN} more: type a part of the name.</p>}
        {mine.length > 0 && (
          <CommandGroup heading="Told already">
            {mine.map((one) => (
              <CommandItem key={said(one)} value={said(one)} onSelect={() => void undo(one)} aria-busy={busy === said(one) || undefined} className={LIST_ROW}>
                <span className="min-w-0 flex-1 truncate" title={said(one)}>{said(one)}</span>
                <span id={`itemTakeBack-${one.link.from.join("-")}`} className="shrink-0 text-[11px] text-base-content/60 underline underline-offset-2">take it back</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </>
    );
  } else {
    const targets = targetsOf(column, table, schema, search);
    body = targets.length === 0 ? <p className="px-3 py-4 text-xs text-base-content/60">No column of this name.</p> : (
      <>
        <CommandGroup>
          {targets.slice(0, DRAWN).map((t) => row(t.id, t.column, t.table, saidOfLinked({ title: t.table.tableName, column: t.column.columnName }), () => void link(t), t.ref.schema))}
        </CommandGroup>
        {targets.length > DRAWN && <p className="px-3 py-2 text-[11px] text-base-content/60">{targets.length - DRAWN} more: type a part of the name.</p>}
      </>
    );
  }
  const onKeyDown = (e: KeyboardEvent) => { if (e.key === "Backspace" && search === "") { e.preventDefault(); back(); } };
  return (
    <Command key={column?.columnName ?? ""} id="tellLink" shouldFilter={false} aria-busy={busy !== "" || undefined}>
      <div className="flex items-center gap-1 px-2 pt-2 text-xs font-medium text-base-content/70">
        <button id="btnTellBack" type="button" title="Back" aria-label="Back" onClick={back} className={`${ICON_BUTTON} hover:bg-base-200 hover:text-base-content`}>
          {/* Heroicon: chevron-left */}
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true" className="h-3 w-3"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" /></svg>
        </button>
        <span className="min-w-0 truncate">{column ? `${column.columnName} of ${table.tableName} is the same as` : "Which column leads to another table?"}</span>
      </div>
      <CommandInput autoFocus placeholder={column ? "Search all tables" : `Search the columns of ${table.tableName}`} value={search} onKeyDown={onKeyDown} onValueChange={(text) => { setSearch(text); setRefused(""); }} />
      {refused && <p role="status" className="border-b border-base-300/60 px-3 py-2 text-xs text-error">{refused}</p>}
      <CommandList className={LIST_SIZE}>{body}</CommandList>
    </Command>
  );
}
