"use client";

// A list whose lines a person puts in another order: by the handle in front of each, with the mouse, a finger or the arrow keys.
import { createContext, useContext, type HTMLAttributes, type ReactNode } from "react";
import { DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type CollisionDetection, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { IconGripVertical } from "@/components/shared/Icons";

/** The line it takes the place of is the one whose top it is nearest to: one that is open is much taller than the others. */
const closestTop: CollisionDetection = ({ collisionRect, droppableContainers, droppableRects }) =>
  droppableContainers.flatMap(({ id }) => {
    const rect = droppableRects.get(id);
    return rect ? [{ id, data: { value: Math.abs(rect.top - collisionRect.top) } }] : [];
  }).sort((a, b) => a.data.value - b.data.value);

export function SortableList({ id, items, onMove, children }: { id: string; items: string[]; onMove: (items: string[]) => void; children: ReactNode }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const move = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) onMove(arrayMove(items, items.indexOf(String(active.id)), items.indexOf(String(over.id))));
  };
  return (
    <DndContext id={`${id}Help`} sensors={sensors} collisionDetection={closestTop} onDragEnd={move}>
      <SortableContext items={items} strategy={verticalListSortingStrategy}>{children}</SortableContext>
    </DndContext>
  );
}

const Handle = createContext<ReactNode>(null);
/** Where the line has its handle. A line that cannot move has none. */
export const MoveHandle = () => <>{useContext(Handle)}</>;

interface SortableLineProps extends HTMLAttributes<HTMLElement> {
  as?: "li" | "div";
  item: string;
  canMove: boolean;
  handleId: string;
  /** What is moved, in the words of the screen. */
  name: string;
}

export function SortableLine({ as: Line = "div", item, canMove, handleId, name, className = "", children, ...rest }: SortableLineProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item, disabled: !canMove });
  return (
    <Line
      {...rest} ref={setNodeRef} style={{ transform: transform ? `translate3d(0, ${Math.round(transform.y)}px, 0)` : undefined, transition }}
      className={`${className} ${isDragging ? "relative z-10 bg-base-200 shadow" : ""}`}
    >
      <Handle.Provider value={canMove && (
        <button
          ref={setActivatorNodeRef} {...attributes} {...listeners} id={handleId} type="button" title="Drag to move" aria-label={`Move ${name}`}
          className="shrink-0 cursor-grab touch-none rounded py-1 pl-0.5 text-base-content/30 hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary/60"
        >
          <IconGripVertical className="h-3.5 w-3.5" />
        </button>
      )}>
        {children}
      </Handle.Provider>
    </Line>
  );
}
