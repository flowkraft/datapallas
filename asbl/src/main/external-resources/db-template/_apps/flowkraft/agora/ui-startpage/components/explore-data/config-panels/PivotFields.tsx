"use client";

// Where the fields of a pivot stand: its rows, its columns, its values. "+ Add a field" puts one in, the x takes it out, and a
// drag moves it from one list to another or within its own. Its name opens its settings.
import { useRef, useState, type ReactNode } from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, pointerWithin, rectIntersection, useDraggable, useDroppable, useSensor, useSensors,
  type CollisionDetection, type DragMoveEvent, type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { IconGripVertical } from "@/components/shared/Icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { PivotLists } from "@/lib/explore-data/dsl-sync/pivot-mapping";
import type { Offer } from "@/lib/explore-data/pivot-layout";

type Zone = keyof PivotLists;
const ZONES: { zone: Zone; id: string; label: string }[] = [
  { zone: "rows", id: "rows", label: "Rows" }, { zone: "cols", id: "cols", label: "Columns" }, { zone: "values", id: "vals", label: "Values" },
];
const FOCUS = "focus-visible:outline-2 focus-visible:outline-primary/60";
/** A line of a list that is no field. */
const LINE = "block rounded px-1.5 py-1 text-[11px]";
const SMALL = `shrink-0 rounded p-1 text-base-content/50 hover:text-base-content ${FOCUS}`;

/** Where the pointer is, or, for who moves a field with the keys, the list it lies on. */
const listUnder: CollisionDetection = (args) => {
  const under = pointerWithin(args);
  return under.length > 0 ? under : rectIntersection(args);
};

/** With the keys: one line up or down at a time, and a little more, so that it is past the middle of the next one. */
const oneLine: KeyboardCoordinateGetter = (e, { currentCoordinates: { x, y }, context: { draggingNodeRect } }) => {
  const line = (draggingNodeRect?.height ?? 24) + 3;
  return e.code === "ArrowDown" ? { x, y: y + line } : e.code === "ArrowUp" ? { x, y: y - line } : undefined;
};

interface PivotFieldsProps {
  lists: PivotLists;
  title: (field: string) => string;
  /** Is there a field this list could take? */
  hasMore: (zone: Zone) => boolean;
  /** Which ones, the best first. Asked when somebody looks. */
  offers: (zone: Zone) => Offer[];
  /** What there is to say of a list, under its fields: "The rows are counted", "54 columns side by side". */
  notes: Partial<Record<Zone, string>>;
  onChange: (lists: PivotLists) => void;
  onOpen: (field: string) => void;
}

export function PivotFields({ lists, title, hasMore, offers, notes, onChange, onOpen }: PivotFieldsProps) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: oneLine }));
  const [dragged, setDragged] = useState<string | null>(null);
  const [target, setTarget] = useState<{ zone: Zone; at: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const without = (field: string): PivotLists => ({
    rows: lists.rows.filter((f) => f !== field), cols: lists.cols.filter((f) => f !== field), values: lists.values.filter((f) => f !== field),
  });
  const put = (field: string, zone: Zone, at = Infinity) => {
    const next = without(field);
    next[zone] = [...next[zone].slice(0, at), field, ...next[zone].slice(at)];
    if (JSON.stringify(next) !== JSON.stringify(lists)) onChange(next);
  };

  /** Between which fields of the list under it the dragged one would stand. */
  const seek = ({ active, over }: DragMoveEvent) => {
    const at = active.rect.current.translated;
    const zone = over?.id as Zone | undefined;
    if (!zone || !at) return setTarget(null);
    const middle = at.top + at.height / 2;
    const items = Array.from(box.current?.querySelectorAll<HTMLElement>(`[data-list="${zone}"] [data-field]`) ?? []).filter((el) => el.dataset.field !== active.id);
    const before = items.filter((el) => { const { top, height } = el.getBoundingClientRect(); return top + height / 2 < middle; }).length;
    setTarget((was) => (was?.zone === zone && was.at === before ? was : { zone, at: before }));
  };
  const end = () => { setDragged(null); setTarget(null); };

  /** The fields of one list, with a line where the dragged one would go. */
  const listed = (zone: Zone, fields: string[]) => {
    const place = target?.zone === zone ? target.at : -1;
    let at = 0;
    return fields.map((field) => {
      const isDragged = field === dragged;
      const line = isDragged ? null : at === place ? "before" : place > at && place === fields.filter((f) => f !== dragged).length && at === place - 1 ? "after" : null;
      if (!isDragged) at++;
      return (
        <Field key={field} field={field} title={title(field)} isDragged={isDragged} line={line} onOpen={() => onOpen(field)} onTakeOut={() => onChange(without(field))} />
      );
    });
  };

  return (
    <DndContext id="pivotFieldsHelp" sensors={sensors} collisionDetection={listUnder} onDragStart={(e) => setDragged(String(e.active.id))}
      onDragMove={seek} onDragOver={seek} onDragCancel={end} onDragEnd={({ active }) => { if (target) put(String(active.id), target.zone, target.at); end(); }}>
      <div ref={box} className="space-y-1.5">
        {ZONES.map(({ zone, id, label }) => (
          <List key={zone} zone={zone} id={`pivotZone-${id}`} label={label} isDragging={dragged !== null} isTarget={target?.zone === zone}
            beside={zone === "cols" && lists.rows.length + lists.cols.length > 0 && (
              <button id="btnSwapPivotAxes" type="button" title="Swap rows and columns" aria-label="Swap rows and columns"
                onClick={() => onChange({ ...lists, rows: lists.cols, cols: lists.rows })} className={SMALL}>
                {/* Heroicon: arrows-up-down */}
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className="h-3.5 w-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="M3 7.5 7.5 3m0 0L12 7.5M7.5 3v13.5m13.5 0L16.5 21m0 0L12 16.5m4.5 4.5V7.5" /></svg>
              </button>
            )}>
            {listed(zone, lists[zone])}
            {(notes[zone] || (lists[zone].length === 0 && !hasMore(zone))) && <li className={`${LINE} text-base-content/50`}>{notes[zone] ?? "None"}</li>}
            {hasMore(zone) && <li><AddField id={id} offers={() => offers(zone)} title={title} onPick={(field) => put(field, zone)} /></li>}
          </List>
        ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {dragged && <div className="flex items-center gap-1 rounded bg-base-100 px-1 py-1 text-xs text-base-content shadow-lg ring-1 ring-primary/40"><IconGripVertical className="h-3.5 w-3.5 text-base-content/40" /><span className="truncate">{title(dragged)}</span></div>}
      </DragOverlay>
    </DndContext>
  );
}

/** The fields this list can take, behind one button: a click on one puts it there. */
function AddField({ id, offers, title, onPick }: { id: string; offers: () => Offer[]; title: (field: string) => string; onPick: (field: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger id={`btnAddPivotField-${id}`} type="button" className={`${LINE} text-base-content/60 hover:text-base-content ${FOCUS}`}>+ Add a field</PopoverTrigger>
      <PopoverContent align="start" className="max-h-64 w-64 overflow-y-auto border-base-300 p-1">
        {open && offers().map(({ field, makes, isTooMuch }) => (
          <button key={field} id={`btnPickPivotField-${field}`} type="button" title={field} aria-disabled={isTooMuch || undefined}
            onClick={() => { if (isTooMuch) return; setOpen(false); onPick(field); }}
            className={`flex w-full items-baseline justify-between gap-2 rounded px-2 py-1 text-left text-xs ${FOCUS} ${isTooMuch ? "cursor-not-allowed text-base-content/40" : "hover:bg-base-200"}`}>
            <span className="truncate">{title(field)}</span>
            {makes && <span className={`shrink-0 text-[11px] ${isTooMuch ? "" : "text-base-content/50"}`}>{makes}</span>}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

/** One list. Its frame shows only while a field is dragged: a frame around nothing would look like a box to type in. */
function List({ zone, id, label, beside, isDragging, isTarget, children }: {
  zone: Zone; id: string; label: string; beside?: ReactNode; isDragging: boolean; isTarget: boolean; children: ReactNode;
}) {
  const { setNodeRef } = useDroppable({ id: zone });
  return (
    <div role="group" aria-label={label} className="flex items-start gap-2">
      <div className="flex min-h-7 w-16 shrink-0 items-center justify-between text-xs text-base-content/70">{label}{beside}</div>
      <ul id={id} ref={setNodeRef} data-list={zone}
        className={`min-h-7 min-w-0 flex-1 space-y-0.5 rounded-md border border-dashed p-px transition-colors ${
          isTarget ? "border-primary/60 bg-primary/5" : isDragging ? "border-base-content/25" : "border-transparent"}`}>
        {children}
      </ul>
    </div>
  );
}

function Field({ field, title, isDragged, line, onOpen, onTakeOut }: {
  field: string; title: string; isDragged: boolean; line: "before" | "after" | null; onOpen: () => void; onTakeOut: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef } = useDraggable({ id: field });
  return (
    <li ref={setNodeRef} data-field={field} className={`group relative flex items-center rounded bg-base-200/60 text-xs hover:bg-base-200 ${isDragged ? "opacity-30" : ""}`}>
      {line && <span aria-hidden="true" className={`absolute inset-x-0 h-0.5 rounded bg-primary ${line === "before" ? "-top-px" : "-bottom-px"}`} />}
      <button ref={setActivatorNodeRef} {...attributes} {...listeners} id={`btnDragPivotField-${field}`} type="button" title="Drag to move" aria-label={`Move ${title}`}
        className={`shrink-0 cursor-grab touch-none rounded py-1 pl-0.5 text-base-content/30 hover:text-base-content ${FOCUS}`}>
        <IconGripVertical className="h-3.5 w-3.5" />
      </button>
      <button id={`btnEditColumn-${field}`} type="button" onClick={onOpen} title={`Title and format of ${field}`}
        className={`flex min-w-0 flex-1 items-center gap-1 rounded px-1 py-1 text-left text-base-content ${FOCUS}`}>
        <span className="truncate">{title}</span>
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true" className="ml-auto h-3 w-3 shrink-0 text-base-content/40 group-hover:text-base-content"><path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" /></svg>
      </button>
      <button id={`btnRemovePivotField-${field}`} type="button" onClick={onTakeOut} title={`Take ${title} out`} aria-label={`Take ${title} out`} className={SMALL}>
        {/* Heroicon: x-mark */}
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true" className="h-3 w-3"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
      </button>
    </li>
  );
}
