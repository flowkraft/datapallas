"use client";

import { useContext, useState, type ReactNode } from "react";
import type { ColumnSchema, SchemaInfo, TableSchema } from "@/lib/explore-data/types";
import type { CubeInfo } from "@/lib/rb-api";
import { isMeasure, type NameClick, withColumn } from "@/lib/explore-data/question-steps";
import { refForTable, tableKey } from "@/lib/explore-data/table-ref";
import { getColumnIcon, getColumnIconLabel } from "@/lib/explore-data/column-icons";
import { defaultFilter } from "cmdk";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { IconXMark } from "@/components/shared/Icons";
import { ColumnPicker, nameOf } from "./ColumnPicker";
import { LinkingContext, namesOfLinked } from "./linking";
import { ShowName } from "./ShowName";
import { LINK } from "./step-parts";

const ICONS = {
  // Heroicons: table-cells, cube, code-bracket
  table: "M3.375 19.5h17.25m-17.25 0a1.125 1.125 0 0 1-1.125-1.125M3.375 19.5h7.5c.621 0 1.125-.504 1.125-1.125m-9.75 0V5.625m0 12.75v-1.5c0-.621.504-1.125 1.125-1.125m18.375 2.625V5.625m0 12.75c0 .621-.504 1.125-1.125 1.125m1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125m0 3.75h-7.5A1.125 1.125 0 0 1 12 18.375m9.75-12.75c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125m19.5 0v1.5c0 .621-.504 1.125-1.125 1.125M2.25 5.625v1.5c0 .621.504 1.125 1.125 1.125m0 0h17.25m-17.25 0c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125m17.25-3.75h1.5m-1.5 0c.621 0 1.125.504 1.125 1.125v1.5c0 .621-.504 1.125-1.125 1.125m-17.25 0h17.25m-17.25 0c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125",
  cube: "m21 7.5-9-5.25L3 7.5m18 0-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9",
  own: "M17.25 6.75 22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3-4.5 16.5",
};
const TINT = { table: "text-emerald-600", cube: "text-amber-600", own: "text-base-content/60" };

function SourceIcon({ kind }: { kind: keyof typeof ICONS }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className={`h-4 w-4 shrink-0 ${TINT[kind]}`}>
      <path strokeLinecap="round" strokeLinejoin="round" d={ICONS[kind]} />
    </svg>
  );
}

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** What the question reads now: a table by its key, a cube by its id, or the answer of what a person wrote. */
export type Source = { kind: "table" | "cube"; key: string } | { kind: "own"; label: string } | null;

interface DataStepProps {
  schema: SchemaInfo;
  cubes?: CubeInfo[];
  source: Source;
  /** The tables the other widgets of the canvas read, by their key: asked when the list opens. */
  inUse: () => string[];
  onPickTable: (table: TableSchema) => void;
  onPickCube?: (cubeId: string) => void;
  /** The columns of the table, with the way to those of several tables below them. */
  children?: (joins: ReactNode) => ReactNode;
}

/** The box with the table or the cube, and the list behind it: the one of this widget first, with a check mark, those of the other widgets of
 *  the canvas, then all the others. For whoever asked for a cube the cubes come first. */
export function DataStep({ schema, cubes = [], source, inUse, onPickTable, onPickCube, children }: DataStepProps) {
  const [isOpen, setOpen] = useState(false);
  const [at, setAt] = useState("");
  const [isForCubes, setForCubes] = useState(false);
  const tableItems = schema.tables.map((t) => {
    const ref = refForTable(t, schema);
    return { kind: "table" as const, key: tableKey(ref), name: t.tableName, schemaName: ref.schema, table: t };
  });
  const cubeItems = onPickCube ? cubes.map((c) => ({ kind: "cube" as const, key: c.id, name: c.name, cube: c })) : [];
  type Item = (typeof tableItems)[number] | (typeof cubeItems)[number];
  const isNow = (item: Item) => source?.kind === item.kind && source.key === item.key;
  const now = [...tableItems, ...cubeItems].find(isNow);
  const what = cubeItems.length > 0 ? "Table or cube" : "Table";

  const pick = (item: Item) => { setOpen(false); if (isNow(item)) return; if (item.kind === "table") onPickTable(item.table); else onPickCube!(item.key); };
  const row = (item: Item) => (
    <CommandItem key={`${item.kind}:${item.key}`} value={`${item.kind}:${item.key}`} onSelect={() => pick(item)} aria-current={isNow(item) || undefined}
      keywords={item.kind === "table" ? [item.name, item.key] : [item.name, item.cube.description, item.key]} className="flex items-start gap-2">
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true" className={`h-4 w-4 shrink-0 ${isNow(item) ? "" : "invisible"}`}><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
      <SourceIcon kind={item.kind} />
      <span id={item.kind === "table" ? `itemPickTable-${item.key}` : `itemPickCube-${item.key}`} className="min-w-0 flex-1 break-words">
        {item.name}
        {item.kind === "table" && item.schemaName && <span className="ml-1.5 text-[11px] text-base-content/60">{item.schemaName}</span>}
        {item.kind === "cube" && item.cube.description && <span className="block text-[11px] text-base-content/60">{item.cube.description}</span>}
      </span>
      {item.kind === "table" && <span className="shrink-0 text-[11px] text-base-content/60">{many(item.table.columns.length, "column")}</span>}
    </CommandItem>
  );
  const used = isOpen ? inUse().map((key) => tableItems.find((item) => item.key === key)).filter((item) => item !== undefined && !isNow(item)) as typeof tableItems : [];
  const isOther = (item: Item) => !isNow(item) && !used.some((one) => one.key === item.key && item.kind === "table");
  // A name typed in full is meant, and of two tables with one name the one of this widget, then the one the canvas reads most.
  const rank = (value: string, search: string, words?: string[]) => {
    const fits = defaultFilter(value, search, words), place = [now, ...used].findIndex((item) => item && value === `${item.kind}:${item.key}`);
    const isNamed = words?.[0]?.toLowerCase() === search.trim().toLowerCase();
    return fits && fits + (isNamed ? 4 : 0) + (place < 0 ? 0 : 1 + 1 / (place + 1));
  };
  const open = (is: boolean, forCubes = false) => {
    if (is) setForCubes(forCubes); // as it closes it stays as it was
    setAt(is && forCubes ? `cube:${cubeItems[0].key}` : is && now ? `${now.kind}:${now.key}` : "");
    setOpen(is);
  };

  const others = {
    tables: tableItems.some(isOther) && <CommandGroup heading="Tables">{tableItems.filter(isOther).map(row)}</CommandGroup>,
    cubes: cubeItems.some(isOther) && <CommandGroup heading="Cubes">{cubeItems.filter(isOther).map(row)}</CommandGroup>,
  };

  // One question reads one table: what joins several is a cube.
  const joins = source?.kind === "table" && cubeItems.length > 0 && (
    <span id="hintUseCube">
      Several tables?{" "}
      <button id="btnHintUseCube" type="button" className={LINK} onClick={() => open(true, true)}>Use a cube</button>
    </span>
  );

  return (
    <div className="space-y-2">
      <Popover open={isOpen} onOpenChange={(is) => open(is)}>
        <PopoverTrigger asChild>
          <button id="btnPickTableOrCube" type="button" role="combobox" aria-label={what} aria-expanded={isOpen} title={`Change the ${what.toLowerCase()}`}
            className="flex w-full items-center gap-2 rounded-md border border-base-300 bg-base-100 px-2 py-1.5 text-left text-sm text-base-content hover:bg-base-200/50 focus-visible:outline-2 focus-visible:outline-primary/60">
            <SourceIcon kind={source?.kind ?? "table"} />
            <span className={`min-w-0 flex-1 truncate ${source ? "" : "text-base-content/60"}`} title={now?.key}>
              {source?.kind === "own" ? source.label : now?.name ?? (source ? source.key : `Pick a ${what.toLowerCase()}`)}
            </span>
            {/* Heroicon: chevron-up-down */}
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className="h-4 w-4 shrink-0 text-base-content/50"><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 15 12 18.75 15.75 15m-7.5-6L12 5.25 15.75 9" /></svg>
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-[min(26rem,calc(100vw-2rem))] p-0" align="end">
          <Command value={at} onValueChange={setAt} filter={rank}>
            <CommandInput placeholder={cubeItems.length > 0 ? "Search tables and cubes" : "Search tables"} />
            <CommandList>
              <CommandEmpty>Nothing of this name.</CommandEmpty>
              {isForCubes && others.cubes}
              {!isForCubes && (now || used.length > 0) && <CommandGroup heading="In use">{now && row(now)}{used.map(row)}</CommandGroup>}
              {others.tables}
              {!isForCubes && others.cubes}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {children?.(joins)}
    </div>
  );
}

/** The names a very wide table shows at first. */
const NAMES_FIRST = 20;

/**
 * The columns of the table, by name and kind. Where the widget lists rows a name is a button: it takes the column out of the question,
 * and back in; the line above says that these are the rows as they are. Elsewhere the names wait behind their number, and a click on one
 * does what the steps below do (`clickOf` says what, `onUse` does it). The names of what a script answers can only be read.
 * `joins`: the way to the columns of several tables where this one is linked with none, right under the table in both. `linked`: the columns
 * of linked tables that are in use, which stand behind the others.
 */
export function ColumnNames({ table, chosen, linked = [], onChoose, clickOf, onUse, joins }: {
  table: TableSchema; chosen?: string[]; linked?: ColumnSchema[]; onChoose?: (columns: string[] | undefined) => void; joins?: ReactNode;
  clickOf?: (column: ColumnSchema) => NameClick; onUse?: (column: ColumnSchema) => void;
}) {
  const [showsAll, setShowsAll] = useState(false);
  const [isOpen, setOpen] = useState(false);
  const linking = useContext(LinkingContext), linkedTables = namesOfLinked(linking);
  const all = table.columns.map((c) => c.columnName);
  const isIn = (name: string) => !chosen || chosen.includes(name);
  const isLast = (name: string) => chosen?.length === 1 && chosen[0] === name;
  const own = chosen?.filter((name) => all.includes(name)), isCut = own !== undefined && own.length < all.length;
  const isFolded = !showsAll && all.length > NAMES_FIRST + 4;
  const shown = isFolded ? table.columns.filter((c, i) => i < NAMES_FIRST || (isCut && isIn(c.columnName))) : table.columns;
  const more = all.length > NAMES_FIRST + 4 && (
    <button id="btnMoreColumns" type="button" aria-expanded={showsAll} onClick={() => setShowsAll(!showsAll)} className={`text-[11px] ${LINK}`}>
      {showsAll ? "fewer" : `${all.length - shown.length} more`}
    </button>
  );
  const says = (c: ColumnSchema) => `${nameOf(c)} (${c.typeName}): ${getColumnIconLabel(c, table)}`;
  // Under the mouse, or with the keyboard on it, the icon says what a click does: a cross leaves the column out, a plus brings it back.
  const inside = (c: ColumnSchema, click?: "out" | "in"): ReactNode => {
    const Icon = getColumnIcon(c, table), sign = "hidden h-3 w-3 shrink-0 group-hover:block group-focus-visible:block";
    return (
      <>
        <Icon className={`h-3 w-3 shrink-0 ${click ? "group-hover:hidden group-focus-visible:hidden" : ""}`} aria-hidden />
        {click === "out" && <IconXMark className={sign} />}
        {click === "in" && <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true" className={sign}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>}
        <span className="truncate">{nameOf(c)}</span>
      </>
    );
  };
  const tint = (c: ColumnSchema) => (isMeasure(c, table) ? "text-emerald-600" : "text-blue-600");
  const NAME = "inline-flex max-w-full items-center gap-1 text-[11px]", BUTTON = `group ${NAME} rounded border px-1.5 py-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-primary/60`;
  /** One more, of a linked table. */
  const add = (title: string, isFree: (column: ColumnSchema) => boolean, onPick: (column: ColumnSchema) => void) => (linking?.near.length ?? 0) > 0 && (
    <ColumnPicker ask="Which column of a linked table?" own={[]} linked={isFree} onPick={onPick}>
      <button id="btnAddLinkedColumn" type="button" title={title}
        className="inline-flex max-w-full items-center gap-1 rounded border border-dashed border-base-300 px-1.5 py-0.5 text-[11px] text-base-content/60 hover:border-base-content/40 hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary/60">
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true" className="h-3 w-3 shrink-0"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
        <span className="truncate">of {linkedTables || "a linked table"}</span>
      </button>
    </ColumnPicker>
  );
  if (!onChoose) {
    const name = (c: ColumnSchema) => {
      const click = clickOf?.(c);
      if (!click) return <span title={says(c)} className={`${NAME} text-base-content/60`}>{inside(c)}</span>;
      const color = click.isIn ? "border-current/30 bg-current/5 hover:bg-current/10" : "border-base-300 hover:border-base-content/40";
      return (
        <button id={`btnUseColumn-${c.columnName}`} type="button" aria-pressed={click.isIn} title={`${click.says}\n${says(c)}`} onClick={() => onUse?.(c)} className={`${BUTTON} ${color} ${tint(c)}`}>
          {inside(c, click.isIn ? "out" : "in")}
        </button>
      );
    };
    return (
      <div>
        <p className="flex flex-wrap items-center justify-between gap-x-2 text-[11px] text-base-content/60">
          <button id="btnShowColumns" type="button" aria-expanded={isOpen} onClick={() => setOpen(!isOpen)}
            className="flex items-center gap-1 rounded hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary/60">
            {/* Heroicon: chevron-right */}
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className={`h-3 w-3 transition-transform ${isOpen ? "rotate-90" : ""}`}><path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" /></svg>
            {many(all.length, "column")}
          </button>
          {linkedTables ? <span id="linkedTables">linked with {linkedTables}</span> : joins}
        </p>
        {isOpen && (
          <ul id="columnNames" aria-label="Columns of the table" className={`mt-1 flex flex-wrap items-center ${clickOf ? "gap-1" : "gap-x-2.5 gap-y-1"}`}>
            {shown.map((c) => <li key={c.columnName} className="flex max-w-full">{name(c)}</li>)}
            {more && <li>{more}</li>}
            {linked.map((c) => <li key={c.columnName} className="flex max-w-full">{name(c)}</li>)}
            {clickOf && onUse && <li className="flex max-w-full">{add("Use a column of a linked table", (c) => !clickOf(c).isIn, onUse)}</li>}
          </ul>
        )}
      </div>
    );
  }
  const count = `${all.length === 1 ? "1 column" : isCut ? `${own.length} of ${all.length} columns` : `all ${all.length} columns`}${linked.length > 0 ? ` and ${linked.length} linked` : ""}`;
  const choice = (c: ColumnSchema) => (
    <button key={c.columnName} id={`btnColumn-${c.columnName}`} type="button" aria-pressed={isIn(c.columnName)}
      title={`${says(c)}. ${isLast(c.columnName) ? "The last one stays." : `Click to ${isIn(c.columnName) ? "leave it out" : "show it"}.`}`}
      onClick={() => { if (!isLast(c.columnName)) onChoose(withColumn(chosen, all, c.columnName)); }}
      className={`${BUTTON} ${
        isIn(c.columnName) ? `border-current/30 bg-current/5 hover:bg-current/10 ${tint(c)}` : "border-base-300 text-base-content/40 hover:text-base-content/70"}`}>
      {inside(c, isLast(c.columnName) ? undefined : isIn(c.columnName) ? "out" : "in")}
    </button>
  );
  return (
    <div className="space-y-2">
      {joins && !linkedTables && <p className="text-right text-[11px] text-base-content/60">{joins}</p>}
      <div className="space-y-1.5">
        <div className="flex min-h-6 flex-wrap items-center gap-x-2 text-xs font-medium text-base-content/70">
          <span id="rawData">Raw data, {count}</span>
          <span className="ml-auto flex gap-2 font-normal">
            {isCut && <button id="btnAllColumns" type="button" className={LINK} onClick={() => onChoose(linked.length > 0 ? [...all, ...linked.map((c) => c.columnName)] : undefined)}>All</button>}
            {all.length > 8 && (!chosen || chosen.length > 1) && <button id="btnOneColumn" type="button" title="Leave out all but the first, then click the ones you want" className={LINK} onClick={() => onChoose([(chosen ?? all)[0]])}>Only one</button>}
          </span>
        </div>
        <div id="columnNames" role="group" aria-label="Raw data" className="flex flex-wrap items-center gap-1">
          {shown.map(choice)}
          {more}
          {linked.map(choice)}
          {add("Show a column of a linked table", (c) => !isIn(c.columnName), (c) => onChoose([...(chosen ?? all), c.columnName]))}
        </div>
        <ShowName ids={[...table.columns, ...linked].filter((c) => isIn(c.columnName))} there={chosen ?? all} onPick={(id, name) => onChoose((chosen ?? all).map((c) => (c === id ? name : c)))} />
      </div>
    </div>
  );
}
