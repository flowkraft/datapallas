"use client";

// What is picked on another table and narrows this question by a link: in a slicer on the customers, or by a click on their chart. It stands under
// the conditions of the question, and says by which column. Where two would do, the person picks one here; and here it is taken off.
import { useContext, useState } from "react";
import { useCanvasStore, type VisualQuery } from "@/lib/stores/canvas-store";
import { nameForReader } from "@/lib/explore-data/column-titles";
import { saidOfLinked } from "@/lib/explore-data/link-names";
import { isProven, whyNot } from "@/lib/explore-data/link-proof";
import { isSameWay } from "@/lib/explore-data/linked-columns";
import { nameOfWidget } from "@/lib/explore-data/publish-check";
import { pickedIn, type FarPick } from "@/lib/explore-data/slicer-filters";
import type { SlicerDslOptions } from "@/lib/explore-data/dsl-sync/slicer-mapping";
import { LinkingContext } from "./linking";
import { List, Row } from "./step-parts";

/** Where a person picks it, in the words they know it by. */
function saidOf(field: string): string {
  const all = pickedIn(useCanvasStore.getState().widgets, field), one = all.find((w) => w.type === "slicer") ?? all[0];
  if (!one) return field;
  return one.type === "slicer" ? `What is picked in the slicer “${(one.displayConfig.dslConfig as SlicerDslOptions).label || nameForReader(field)}”` : `What is clicked in ${nameOfWidget(one)}`;
}

export function PickedElsewhere({ far, slicedBy, onChange }: { far: readonly FarPick[]; slicedBy: VisualQuery["slicedBy"]; onChange: (slicedBy: NonNullable<VisualQuery["slicedBy"]>) => void }) {
  const linking = useContext(LinkingContext);
  const [busy, setBusy] = useState("");
  const [refused, setRefused] = useState<{ field: string; why: string } | null>(null);
  // What was said of a slicer that is gone goes with the next word.
  const say = (field: string, by: NonNullable<VisualQuery["slicedBy"]>[string]) =>
    onChange({ ...Object.fromEntries(Object.entries(slicedBy ?? {}).filter(([said]) => far.some((one) => one.field === said))), [field]: by });
  const pick = async ({ field, could }: FarPick, value: string) => {
    const reach = could[Number(value)];
    setRefused(null);
    if (value === "") return say(field, null);
    if (linking?.connectionId && isProven(linking.connectionId, reach) !== true) {
      setBusy(field);
      const why = await whyNot(linking.connectionId, reach, linking.table.tableName);
      setBusy("");
      if (why) { setRefused({ field, why }); return; }
    }
    say(field, { column: reach.column, way: reach.way });
  };
  return far.map((one) => {
    const { field, by, could } = one, said = saidOf(field), at = by ? could.findIndex((reach) => reach.column === by.column && isSameWay(reach.way, by.way)) : -1;
    return (
      <Row key={field} removeId={`btnRemovePicked-${field}`} remove="Do not narrow this widget by it" onRemove={by ? () => say(field, null) : undefined} below={(
        <>
          <List id={`selectPicked-${field}`} label={said} className="w-full" value={at < 0 ? "" : String(at)} isBusy={busy === field}
            options={[...could.map((reach, i) => ({ value: String(i), label: `narrows this by ${reach.title ? saidOfLinked(reach) : reach.column}` })), { value: "", label: "does not narrow this" }]}
            onChange={(value) => void pick(one, value)} />
          {refused?.field === field && <p role="status" className="text-[11px] text-error">{refused.why}</p>}
        </>
      )}>
        <span className="min-w-0 flex-1 truncate px-1.5 py-1 text-xs text-base-content/70" title={said}>{said}</span>
      </Row>
    );
  });
}
