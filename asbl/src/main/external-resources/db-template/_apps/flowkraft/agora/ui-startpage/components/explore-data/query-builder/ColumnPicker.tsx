"use client";

// The list of columns every step opens: the ones of the table first, then those of the tables it is linked with, and one search over all of
// them. What stands in it, and in which order, is said by `column-list.ts`.
import { useContext, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { ColumnSchema } from "@/lib/explore-data/types";
import { columnGroups, findColumns, nameInList, type ColumnGroup, type ListedColumn } from "@/lib/explore-data/column-list";
import { getColumnIcon, getColumnIconLabel } from "@/lib/explore-data/column-icons";
import { isProven, whyNot } from "@/lib/explore-data/link-proof";
import { saidOfLinked } from "@/lib/explore-data/link-names";
import type { ToldLink, Way } from "@/lib/explore-data/linked-tables";
import { isSameWay } from "@/lib/explore-data/linked-columns";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { LinkingContext } from "./linking";
import { DRAWN, FIELD, LIST_ROW, LIST_SIZE, type Option } from "./step-parts";
import { TellLink } from "./TellLink";

/** What can be picked instead of a column: "all rows", a number, a filter of the dashboard. */
export interface Instead { id: string; heading?: string; options: readonly Option[] }

export interface Offers {
  /** The columns of the table and of the question this step can use; the usual ones first, where some are not. */
  own: readonly ColumnSchema[];
  others?: readonly ColumnSchema[];
  /** Has a button beside the list. */
  beside?: readonly ColumnSchema[];
  /** Whether the step can use a column of a linked table; null where only what is shown can be picked. */
  linked?: ((column: ColumnSchema) => boolean) | null;
}

const EVERY = () => true;

/** How a column is called wherever it stands alone: one of a linked table says whose it is. */
export const nameOf = (column: ColumnSchema): string => (column.linked ? saidOfLinked(column.linked) : column.columnName);

export function ColumnPicker({ ask, own, others, beside, linked = EVERY, before = [], after = [], value, onPick, onInstead, children }: Offers & {
  /** What is looked for, in words: it stands in the box to type in. */
  ask: string;
  before?: readonly Instead[]; after?: readonly Instead[];
  /** What is picked now. */
  value?: string;
  onPick: (column: ColumnSchema) => void;
  onInstead?: (value: string) => void;
  /** The button that opens the list. */
  children: ReactNode;
}) {
  const linking = useContext(LinkingContext);
  const [isOpen, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [at, setAt] = useState("");
  const [opened, setOpened] = useState<readonly string[]>([]);
  /** Why what a person picked cannot be used. */
  const [refused, setRefused] = useState("");
  const [waiting, setWaiting] = useState("");
  /** What the database answered while the list is open, by the name of the way: nothing, or why it cannot be used. */
  const [answers, setAnswers] = useState<Readonly<Record<string, string>>>({});
  const [isTelling, setTelling] = useState(false);
  /** The link that was told just now, and where it is kept. */
  const [told, setTold] = useState<{ link: ToldLink["link"]; where: string }>();
  const visit = useRef(0);

  const { connectionId = null, table } = linking ?? {};
  const isAsked = search.trim() !== "";
  const offered = () => ({
    table: table ?? { tableName: "", tableType: "VIEW" as const, columns: [], primaryKeyColumns: [] },
    own, others, beside, ...(linking && linked ? { ways: linking.ways(), linked: linking.linked, offers: linked } : {}),
  });
  // A linked table that nobody asked for and that the database does not vouch for is no news.
  const isLeftOut = ({ way }: ColumnGroup) => way?.links.length === 1 && Boolean(answers[way.name]);
  const groups = isOpen ? (isAsked ? findColumns(offered(), search) : columnGroups(offered())).filter((group) => !isLeftOut(group)) : [];
  /** Where the list starts: at what is picked now. */
  const placeOfNow = (name: string): string => {
    const instead = [...before, ...after].find((i) => i.options.some((o) => o.value === name));
    return instead ? `${instead.id}:${name}` : columnGroups(offered()).flatMap((g) => g.first).find((c) => !c.isNew && c.column.columnName === name)?.id ?? "";
  };

  const check = async (way: Way): Promise<string> => {
    const now = visit.current, why = await whyNot(connectionId!, way, table!.tableName);
    if (now === visit.current) setAnswers((before) => ({ ...before, [way.name]: why }));
    return why;
  };
  // Nobody promises that these have each value once: the database is asked as the list opens, and they come as it answers.
  useEffect(() => {
    if (isOpen && linking && linked) for (const way of linking.near) if (isProven(connectionId, way) === null) void check(way);
    // Once each time it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const open = (is: boolean) => {
    visit.current++;
    setOpen(is); setSearch(""); setOpened([]); setRefused(""); setWaiting(""); setAnswers({}); setTelling(false); setTold(undefined);
    setAt(is && value !== undefined ? placeOfNow(value) : "");
  };
  // The list goes on at the table that was told.
  useEffect(() => {
    if (told) setAt(columnGroups(offered()).find((g) => g.way && isSameWay(g.way.links, [told.link]))?.first[0]?.id ?? "");
    // Once for each link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [told]);
  /** Runs what a pick needs, once the way to the column is known to be good; the list stays open to say why it is not. */
  const once = async (id: string, way: Way | undefined, then: () => void) => {
    if (way && isProven(connectionId, way) !== true) {
      const now = visit.current;
      setRefused(""); setWaiting(id);
      const why = await check(way);
      if (now !== visit.current) return;
      setWaiting("");
      if (why) { setRefused(why); return; }
    }
    then();
  };
  const pick = (row: ListedColumn) => void once(row.id, row.way, () => {
    open(false);
    onPick(row.way ? linking!.take(row.way, row.column.linked!.column) : row.column);
  });
  const show = (group: ColumnGroup, key: string, first: ListedColumn | undefined) => void once(key, group.way, () => {
    setOpened([...opened, key]);
    if (first) setAt(first.id);
  });

  const row = (listed: ListedColumn) => {
    const Icon = getColumnIcon(listed.column, listed.table), isNow = !listed.isNew && value !== undefined && listed.column.columnName === value;
    return (
      <CommandItem key={listed.id} value={listed.id} onSelect={() => pick(listed)} aria-current={isNow || undefined} aria-busy={waiting === listed.id || undefined} className={LIST_ROW}>
        <Icon className="h-3.5 w-3.5 shrink-0 text-base-content/50" aria-label={getColumnIconLabel(listed.column, listed.table)} />
        <span id={`itemColumn-${listed.id}`} className="min-w-0 flex-1 truncate" title={listed.way ? nameOf(listed.column) : undefined}>{nameInList(listed)}</span>
        {isNow && <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true" className="h-3.5 w-3.5 shrink-0"><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>}
      </CommandItem>
    );
  };
  // The columns of the table itself, alone, need no word about where they are from.
  const hasHeadings = groups.length > 1 || groups.some((group) => group.way);
  const drawn = (group: ColumnGroup) => {
    const { way } = group, isNear = way?.links.length === 1, known = way ? isProven(connectionId, way) : true;
    if (isNear && known === null && !isAsked) return <CommandGroup key={group.id} heading={group.title}><p role="status" className="px-2 py-1.5 text-xs text-base-content/50">Looking…</p></CommandGroup>;
    const more = `more:${group.id}`, door = `open:${group.id}`, isMore = opened.includes(more), isShut = group.isShut && !opened.includes(door);
    if (group.isShut) {
      return (
        <CommandGroup key={group.id}>
          <CommandItem value={door} aria-expanded={!isShut} aria-busy={waiting === door || undefined}
            onSelect={() => (isShut ? show(group, door, group.first[0]) : setOpened(opened.filter((key) => key !== door)))} className={`${LIST_ROW} font-medium text-base-content/60`}>
            {/* Heroicon: chevron-right */}
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className={`h-3 w-3 shrink-0 transition-transform ${isShut ? "" : "rotate-90"}`}><path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" /></svg>
            <span id={`itemOpen-${group.id}`} className="min-w-0 flex-1 truncate">{group.title}</span>
          </CommandItem>
          {!isShut && rows(group, more, isMore)}
        </CommandGroup>
      );
    }
    return <CommandGroup key={group.id} heading={hasHeadings ? group.title : undefined}>{rows(group, more, isMore)}</CommandGroup>;
  };
  const rows = (group: ColumnGroup, more: string, isMore: boolean) => (
    <>
      {group.first.map(row)}
      {isMore ? group.more.map(row) : group.more.length > 0 && (
        <CommandItem value={more} onSelect={() => show(group, more, group.more[0])} className={`${LIST_ROW} text-base-content/60`}>
          <span id={`itemMore-${group.id}`} className="pl-5.5">{group.more.length} more</span>
        </CommandItem>
      )}
    </>
  );
  const instead = ({ id, heading, options }: Instead) => {
    const found = options.filter((o) => o.label.toLowerCase().includes(search.trim().toLowerCase()));
    return found.length > 0 && (
      <CommandGroup key={id} heading={heading}>
        {found.map((o) => <CommandItem key={o.value} value={`${id}:${o.value}`} onSelect={() => { open(false); onInstead?.(o.value); }} className={LIST_ROW}><span id={`itemInstead-${o.value}`} className="min-w-0 truncate">{o.label}</span></CommandItem>)}
      </CommandGroup>
    );
  };

  // A search in a wide table finds a lot: what is drawn ends somewhere, and says so.
  let room = DRAWN;
  const cut = groups.map((group) => { const first = group.first.slice(0, Math.max(0, room)); room -= first.length; return { ...group, first }; });
  const left = groups.reduce((n, g) => n + g.first.length, 0) - cut.reduce((n, g) => n + g.first.length, 0);
  const listed = [...before.map(instead), ...cut.filter((g) => g.first.length + g.more.length > 0).map(drawn), ...after.map(instead)];
  // A link that nobody found: the way to tell it is at the end, or where a search for a column of that table ends.
  const canTell = linking !== null && Boolean(linked) && linking.schema.tables.length > 1 && (!isAsked || !listed.some(Boolean));
  const onKeyDown = (e: KeyboardEvent) => { if (!isOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); open(true); } };

  return (
    <Popover open={isOpen} onOpenChange={open}>
      <PopoverTrigger asChild onKeyDown={onKeyDown}>{children}</PopoverTrigger>
      <PopoverContent className="w-[min(20rem,calc(100vw-2rem))] p-0" align="start">
        {isTelling && linking ? (
          <TellLink linking={linking} onBack={() => setTelling(false)} onTold={({ link }, where) => { setTelling(false); setSearch(""); setTold({ link, where }); }} />
        ) : <Command id="pickColumn" shouldFilter={false} value={at} onValueChange={setAt}>
          <CommandInput autoFocus placeholder={ask} value={search} onValueChange={(text) => { setSearch(text); setRefused(""); setTold(undefined); }} />
          {told && <p role="status" className="border-b border-base-300/60 px-3 py-2 text-xs text-base-content/70">{told.where}</p>}
          {refused && <p role="status" className="border-b border-base-300/60 px-3 py-2 text-xs text-error">{refused}</p>}
          <CommandList className={LIST_SIZE}>
            {isAsked && !listed.some(Boolean) && <p className="px-3 py-4 text-xs text-base-content/60">No column of this name.</p>}
            {listed}
            {left > 0 && <p className="px-3 py-2 text-[11px] text-base-content/60">{left} more: type a part of the name.</p>}
            {canTell && (
              <CommandGroup>
                <CommandItem value="tell" onSelect={() => { setTelling(true); setTold(undefined); setRefused(""); }} className={`${LIST_ROW} text-base-content/60`}>
                  <span id="itemTellLink" className="pl-5.5">Link another table</span>
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>}
      </PopoverContent>
    </Popover>
  );
}

/** The box of a column in a step: what is picked, and the list behind it. */
export function ColumnBox({ id, label, value, columns, className = "flex-1", ...list }: Omit<Parameters<typeof ColumnPicker>[0], "children" | "ask" | "value"> & {
  id: string; label: string; value: string;
  /** All the columns a name can stand for. */
  columns: readonly ColumnSchema[];
  className?: string;
}) {
  const column = columns.find((c) => c.columnName === value);
  const said = column ? nameOf(column) : [...(list.before ?? []), ...(list.after ?? [])].flatMap((i) => i.options).find((o) => o.value === value)?.label ?? (value || "Pick one");
  return (
    <ColumnPicker {...list} ask="Search columns" value={value}>
      <button id={id} type="button" role="combobox" aria-haspopup="listbox" aria-label={label} title={said} value={value} className={`${FIELD} flex items-center gap-1 text-left ${className}`}>
        {/* Whose it is and what it is called do not fit on one line of a narrow box. */}
        <span className={`min-w-0 flex-1 ${column?.linked ? "leading-tight break-words" : "truncate"}`}>{said}</span>
        {/* Heroicon: chevron-down */}
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true" className="h-3 w-3 shrink-0 text-base-content/50"><path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" /></svg>
      </button>
    </ColumnPicker>
  );
}
