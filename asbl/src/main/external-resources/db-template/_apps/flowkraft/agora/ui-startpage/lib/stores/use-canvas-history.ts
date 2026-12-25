import { useRef, useCallback, useEffect } from "react";
import { useCanvasStore, isDerivedWrite, isFinishingWrite, isOwnStep, withFilters, type CanvasState } from "./canvas-store";

const MAX_HISTORY = 50;
/** Who types on after this many milliseconds has thought about it: what comes next is another step. */
const PAUSE = 1500;

type Snapshot = Pick<CanvasState, "widgets" | "parametersConfig" | "connectionId" | "dashboardSettings">;

const snapshotText = ({ widgets, parametersConfig, connectionId, dashboardSettings }: Snapshot) =>
  JSON.stringify({ widgets, parametersConfig, connectionId, dashboardSettings });

function takeSnapshot(): Snapshot {
  return JSON.parse(snapshotText(useCanvasStore.getState()));
}

function applySnapshot(snap: Snapshot) {
  useCanvasStore.setState((now) => ({
    widgets: snap.widgets, connectionId: snap.connectionId, dashboardSettings: snap.dashboardSettings, ...withFilters(now, snap.parametersConfig),
  }));
}

export function useCanvasHistory() {
  const pastRef = useRef<Snapshot[]>([]);
  const futureRef = useRef<Snapshot[]>([]);
  const skipRef = useRef(false);
  const lastSnapshotRef = useRef<string>("");
  // The text box whose typing the last step holds: what is typed in one go is one step back, not one per letter.
  const typedInRef = useRef<Element | null>(null);
  const typedAtRef = useRef(0);

  // Auto-record: subscribe to Zustand and push snapshot when what it holds changes
  useEffect(() => {
    const unsub = useCanvasStore.subscribe((state) => {
      if (skipRef.current) return;

      const key = snapshotText(state);
      if (key === lastSnapshotRef.current) return;

      // A widget restored by redo asks its query again, and the answer writes its columns and
      // chart type back. That is the same edit completing, not a new one: keep it in the
      // current snapshot and leave past and future as they are.
      if (isDerivedWrite()) {
        lastSnapshotRef.current = key;
        if (isFinishingWrite()) typedInRef.current = null;
        return;
      }

      const box = document.activeElement?.matches("input[type=text],input:not([type]),textarea,.cm-content") ? document.activeElement : null;
      const stillTyping = box !== null && box === typedInRef.current && !isOwnStep() && Date.now() - typedAtRef.current < PAUSE;
      typedInRef.current = isOwnStep() ? null : box;
      typedAtRef.current = Date.now();

      if (lastSnapshotRef.current && !stillTyping) {
        pastRef.current.push(JSON.parse(lastSnapshotRef.current));
        if (pastRef.current.length > MAX_HISTORY) pastRef.current.shift();
        futureRef.current = [];
      }

      lastSnapshotRef.current = key;
    });

    lastSnapshotRef.current = snapshotText(useCanvasStore.getState());

    return unsub;
  }, []);

  const undo = useCallback(() => {
    if (pastRef.current.length === 0) return;
    skipRef.current = true;
    typedInRef.current = null;
    futureRef.current.push(takeSnapshot());
    const prev = pastRef.current.pop()!;
    applySnapshot(prev);
    lastSnapshotRef.current = snapshotText(prev);
    skipRef.current = false;
  }, []);

  const redo = useCallback(() => {
    if (futureRef.current.length === 0) return;
    skipRef.current = true;
    pastRef.current.push(takeSnapshot());
    const next = futureRef.current.pop()!;
    applySnapshot(next);
    lastSnapshotRef.current = snapshotText(next);
    skipRef.current = false;
  }, []);

  /** Another canvas is open, or this one just now: what was on the screen before it is no step of it. */
  const startOver = useCallback(() => {
    pastRef.current = [];
    futureRef.current = [];
    typedInRef.current = null;
    lastSnapshotRef.current = snapshotText(useCanvasStore.getState());
  }, []);

  return {
    undo,
    redo,
    startOver,
    canUndo: pastRef.current.length > 0,
    canRedo: futureRef.current.length > 0,
  };
}
