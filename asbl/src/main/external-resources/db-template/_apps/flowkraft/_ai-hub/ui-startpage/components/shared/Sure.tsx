"use client";

import { Key } from "@/components/hub-window/Key";
import { shortcutLetter } from "@/lib/hub-window/keys";

/*
 * The keys of every "Sure? Yes No" (this one, and the hand-made ones: ref={sureBox} on their box, {...YES} / {...NO} on their buttons): Y presses
 * its Yes (Alt+Y while typing), Esc its No. They go to the one shown last that is in sight and inside the dialog on top (or on the page when no
 * dialog is open), before any other key handler: this listener is added, in the capture phase, as the module loads. A disabled button stays
 * disabled (the key does nothing then).
 */
const shown: HTMLElement[] = [];
/** The ref of the box of a hand-made "Sure? Yes No": it is shown from now on (until it leaves the page). */
export const sureBox = (el: HTMLElement | null) => {
  for (let i = shown.length - 1; i >= 0; i--) if (!shown[i].isConnected) shown.splice(i, 1);
  if (el && !shown.includes(el)) shown.push(el);
};
/** On a hand-made Yes / No button, with <YesKey /> / <NoKey /> after its text. */
export const YES = { "data-sure": "yes", "aria-keyshortcuts": "Y" }, NO = { "data-sure": "no", "aria-keyshortcuts": "Escape" };
export const YesKey = () => <Key k="Y" />, NoKey = () => <Key k="Esc" />;

const answer = (e: KeyboardEvent) => {
  const which = shortcutLetter(e) === "y" ? "yes" : e.key === "Escape" && !(e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) ? "no" : "";
  if (!which || e.repeat || e.isComposing) return;
  const modals = Array.from(document.querySelectorAll("[aria-modal='true']"));
  const top = modals[modals.length - 1];
  for (let i = shown.length - 1; i >= 0; i--) {
    const box = shown[i], b = box.querySelector<HTMLButtonElement>(`[data-sure=${which}]`);
    if (!box.isConnected || !b || b.disabled || !b.getClientRects().length || (top && !top.contains(box))) continue;
    e.preventDefault(); e.stopImmediatePropagation();
    b.click();
    return;
  }
};
if (typeof window !== "undefined") window.addEventListener("keydown", answer, true);

/** "Sure? Yes No": the question in front of an action (Send a prompt to an agent). */
export function Sure({ onYes, onNo, text = "Sure?" }: { onYes: () => void; onNo: () => void; text?: string }) {
  return (
    <span ref={sureBox} className="inline-flex items-center gap-2" data-testid="sure">
      <span className="font-semibold">{text}</span>
      <button type="button" className="btn btn-primary btn-xs" data-testid="sure-yes" {...YES} onClick={onYes}>Yes<YesKey /></button>
      <button type="button" className="btn btn-outline btn-xs" data-testid="sure-no" {...NO} onClick={onNo}>No<NoKey /></button>
    </span>
  );
}
