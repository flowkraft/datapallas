"use client";

// The quiet offer below an id: its name instead, with one click. Which name that is, is said by `name-instead.ts`.
import { useContext, useState } from "react";
import { saidOfLinked } from "@/lib/explore-data/link-names";
import { isProven, whyNot } from "@/lib/explore-data/link-proof";
import { nameInstead, type NameInstead } from "@/lib/explore-data/name-instead";
import { isSameWay } from "@/lib/explore-data/linked-columns";
import type { ColumnSchema } from "@/lib/explore-data/types";
import { LinkingContext, type Linking } from "./linking";
import { LINK } from "./step-parts";

/** So many ids are offered their name at once: when one has it, the next one comes. */
const AT_ONCE = 4;

/** What the name is called in the question, if it takes it already. */
const nameTaken = ({ linked }: Linking, { way, column }: NameInstead) => (way ? linked.find((l) => l.column === column && isSameWay(l.way, way.links))?.name : column);

/** `ids`: the columns that are shown or grouped. One whose name is among `there` already is not asked about. */
export function ShowName({ ids, there, onPick }: { ids: readonly ColumnSchema[]; there: readonly string[]; onPick: (id: string, name: string) => void }) {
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
    onPick(id, way ? linking.take(way, column).columnName : column);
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
