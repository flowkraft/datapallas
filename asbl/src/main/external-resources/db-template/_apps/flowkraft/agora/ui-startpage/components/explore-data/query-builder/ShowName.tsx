"use client";

// The quiet offer below an id: its name instead, with one click. Which name that is, is said by `name-instead.ts`. And the one below a name that
// several rows of its table have: they are one group, and one click keeps them apart.
import { useContext, useEffect, useState } from "react";
import { saidOfLinked } from "@/lib/explore-data/link-names";
import { isProven, whyNot } from "@/lib/explore-data/link-proof";
import { nameInstead, type NameInstead } from "@/lib/explore-data/name-instead";
import { isSameWay, type Place } from "@/lib/explore-data/linked-columns";
import { hasValueTwice, saidValueTwice } from "@/lib/explore-data/smart-defaults/probes";
import { refForTable } from "@/lib/explore-data/table-ref";
import type { ColumnSchema } from "@/lib/explore-data/types";
import { LinkingContext, type Linking } from "./linking";
import { LINK } from "./step-parts";

/** So many ids are offered their name at once: when one has it, the next one comes. */
const AT_ONCE = 4;

/** What the name is called in the question, if it takes it already. */
const nameTaken = ({ linked }: Linking, { way, column }: NameInstead) => (way ? linked.find((l) => l.column === column && isSameWay(l.way, way.links))?.name : column);

/** `ids`: the columns that are shown or grouped. One whose name is among `there` already is not asked about. `isGrouped`: where several rows have
 *  one name, `onPick` is told (`isShared`), because they would become one group. */
export function ShowName({ ids, there, isGrouped = false, onPick }: {
  ids: readonly ColumnSchema[]; there: readonly string[]; isGrouped?: boolean; onPick: (id: string, name: string, isShared: boolean) => void;
}) {
  const linking = useContext(LinkingContext);
  const [busy, setBusy] = useState("");
  const [refused, setRefused] = useState<Readonly<Record<string, string>>>({});
  if (!linking) return null;
  const offers = ids.flatMap((id) => {
    const name = linking.nameFor(id), taken = name && nameTaken(linking, name);
    return name && !(taken && there.includes(taken)) ? [{ id: id.columnName, name }] : [];
  }).slice(0, AT_ONCE);
  if (offers.length === 0) return null;

  const show = async (id: string, name: NameInstead) => {
    const { way, column } = name, { connectionId, table } = linking;
    if (way && isProven(connectionId, way) !== true) {
      setBusy(id);
      const why = await whyNot(connectionId!, way, table.tableName);
      setBusy("");
      if (why) { setRefused({ ...refused, [id]: why }); return; }
    }
    let isShared = false;
    if (isGrouped && connectionId) {
      setBusy(id);
      isShared = (await hasValueTwice(connectionId, refForTable(way?.table ?? table, linking.schema), [column])) === true;
      setBusy("");
    }
    onPick(id, way ? linking.take(way, column).columnName : column, isShared);
  };
  const button = ({ id, name }: (typeof offers)[number], text: string) => (
    <button key={id} id={`btnShowName-${id}`} type="button" className={LINK} aria-busy={busy === id || undefined} onClick={() => void show(id, name)}
      title={`${name.way ? saidOfLinked({ title: name.way.title, column: name.column }) : name.column} instead of ${id}`}>{text}</button>
  );
  const why = offers.map(({ id }) => refused[id]).filter(Boolean);
  return (
    <div className="text-[11px] text-base-content/60">
      {ids.length === 1 ? button(offers[0], "Show the name instead")
        : <span className="flex flex-wrap gap-x-1.5">Show the name instead of {offers.map((offer) => button(offer, offer.id))}</span>}
      {why.length > 0 && <p role="status" className="text-error">{why[why.length - 1]}</p>}
    </div>
  );
}

/** Below a grouped name of a linked table, as long as the id behind it is not among the groups (`there`). `onPick` gets that id. */
export function KeepApart({ name, there, onPick }: { name: ColumnSchema; there: readonly string[]; onPick: (id: string) => void }) {
  const linking = useContext(LinkingContext);
  const [, setSaid] = useState(0);
  const id = linking?.idFor(name), taken = id && nameTaken(linking!, id);
  const isAsked = id !== undefined && !(taken && there.includes(taken)), connectionId = linking?.connectionId;
  const place = isAsked && connectionId ? linking!.placeOf(name.columnName) : undefined, asked = place && JSON.stringify(place);
  useEffect(() => {
    if (!asked) return;
    let isOpen = true;
    const { table, column } = JSON.parse(asked) as Place;
    void hasValueTwice(connectionId!, table, [column]).then((isTwice) => { if (isOpen && isTwice) setSaid((n) => n + 1); });
    return () => { isOpen = false; };
  }, [connectionId, asked]);
  if (!id || !place || saidValueTwice(connectionId!, place.table, [place.column]) !== true) return null;
  return (
    <p id={`sameName-${name.columnName}`} className="text-[11px] text-base-content/60">
      Several rows of {place.table.name} have the same {place.column}, and are one here.{" "}
      <button id={`btnKeepApart-${name.columnName}`} type="button" className={LINK} onClick={() => onPick(id.way ? linking!.take(id.way, id.column).columnName : id.column)}>Keep them apart</button>
    </p>
  );
}
