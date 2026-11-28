"use client";

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { CHAT_AGENTS } from "@/lib/chat/agents";
import { NO, NoKey, sureBox, YES, YesKey } from "@/components/shared/Sure";
import { JsonEditor } from "./JsonEditor";

/*
 * The prompts: browse them (the default) or edit one of the JSON files they live in (Edit). Used by the Prompts tab of the Team & AI Settings
 * window and by the Prompts window (Alt+P, PromptsModal.tsx).
 *   Left: All prompts, Everyone (the prompts for every agent), then each agent; the agent picked opens its areas of work. Last, the AI Copilot's
 *   prompts (DataPallas's own, read-only here). On a phone: one dropdown.
 *   Right: search (all words, in title, description, area, tags and text), tag chips, the prompts. A prompt: Insert (into the chat box it was
 *   opened from), Copy (the text, its lines joined), Send (to an agent, as a turn of its own through its queue; "Sure? Yes No", Y / Esc).
 *   Keys (while the list is in front): Up/Down pick a prompt, Enter inserts it (or copies it), Ctrl+C copies it (unless text is selected),
 *   Alt+1…9 insert (or copy) the 1st…9th prompt of the list on screen; they are taken here before the AI Hub window's Alt+1 and Alt+2.
 * The files: src/services/prompts/prompts.ts (one per agent, which the agent changes too when asked, and one for everyone; `area` missing = General).
 */
type P = { id: string; owner: string; key: string; title: string; text: string[]; area?: string; description?: string; tags?: string[]; copilot?: boolean };
type Sel = { agent?: string; area?: string }; // agent: undefined = all prompts, "*" = the ones for everyone, "copilot" = the AI Copilot's
type PromptFile = { owner: string; path: string; error?: string };
type Editing = { owner: string; path: string; text: string; version: string; theirs?: { text: string; version: string } };
type CopilotMeta = { id: string; title: string; description?: string; tags?: string[]; category?: string };

const GENERAL = "General";
const EVERYONE = "everyone";
const COPILOT = "copilot";
const shared = (p: P) => p.owner === EVERYONE;
const areaOf = (p: P) => p.area?.trim() || GENERAL;
const inAgent = (p: P, a?: string) => (a === COPILOT ? !!p.copilot : p.copilot ? false : a === undefined ? true : a === "*" ? shared(p) : shared(p) || p.owner === a);
const byArea = (a: string, b: string) => (a === GENERAL ? 1 : b === GENERAL ? -1 : a.localeCompare(b));
const nameOf = (k: string) => CHAT_AGENTS[k]?.name ?? `${k.charAt(0).toUpperCase()}${k.slice(1)}`;
const ownerName = (o: string) => (o === EVERYONE ? "Everyone" : nameOf(o));
// remembered on this device: where the tab was (opened with no agent), and per agent its last area and the last prompt used there
const SEL_KEY = "prompts:sel";
const areaKey = (a: string) => `prompts:area:${a}`;
const lastKey = (s: Sel) => `prompts:last:${s.agent ?? ""}|${s.area ?? ""}`;
const recall = (k: string) => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } };
const remember = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* no storage */ } };

async function copyText(t: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(t); return true; } catch { /* not allowed here: the old way */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = t; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    (document.activeElement?.closest("[aria-modal='true']") ?? document.body).appendChild(ta); // inside the open window, or it takes the focus away from it
    ta.select(); const ok = document.execCommand("copy"); ta.remove(); return ok;
  } catch { return false; }
}

export function PromptsTab({ initialAgent, onInsert, inWindow = false }: { initialAgent?: string; onInsert?: (text: string) => void; inWindow?: boolean }) {
  const [data, setData] = useState<{ prompts: P[]; files: PromptFile[] } | null>(null);
  const [copilot, setCopilot] = useState<P[] | null>(null);
  const [copilotError, setCopilotError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [ed, setEd] = useState<Editing | null>(null); // the file in the editor
  const [edOwner, setEdOwner] = useState(""); // whose file the editor is on (also while it loads)
  const [msg, setMsg] = useState<{ kind: "ok" | "warn" | "wait" | "bad"; text: string[] }>({ kind: "ok", text: [] });
  const [mode, setMode] = useState<"browse" | "edit">("browse");
  const [sel, setSelState] = useState<Sel>(() => {
    if (initialAgent) { const area = recall(areaKey(initialAgent)); return area ? { agent: initialAgent, area } : { agent: initialAgent }; }
    try { const s = JSON.parse(localStorage.getItem(SEL_KEY) || "null"); if (s && typeof s === "object") return s as Sel; } catch { /* no storage */ }
    return {};
  });
  const [q, setQ] = useState("");
  const [tagPicked, setTag] = useState("");
  const [hi, setHi] = useState(0);
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState("");
  const [sendFor, setSendFor] = useState<{ key: string; to: string } | null>(null);
  const [sent, setSent] = useState<Record<string, { kind: "ok" | "wait" | "bad"; text: string; to?: string }>>({});
  const [texts, setTexts] = useState<Record<string, string>>({}); // the AI Copilot's prompt texts, loaded when first needed
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef<string | null>(null); // typed in the editor, not saved yet
  const edRef = useRef<Editing | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const setEditing = (e: Editing | null) => { edRef.current = e; setEd(e); };

  // every file's prompts, merged (again after an edit: the agents change their files too)
  const load = () => fetch("/api/prompts", { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`answered ${r.status}`))))
    .then((j) => { setData({ prompts: (j.prompts ?? []).map((p: P) => ({ ...p, key: `${p.owner}/${p.id}` })), files: j.files ?? [] }); setLoadError(""); })
    .catch((e) => setLoadError(`Could not load the prompts (${String(e.message || e)}).`));
  useEffect(() => {
    void load();
    // the AI Copilot's own prompts (DataPallas's backend): the hub's files come back from there too, as "Ask <Agent>", and are left out
    fetch("/api/dp/system/ai-prompts", { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`answered ${r.status}`))))
      .then((all: CopilotMeta[]) => setCopilot((Array.isArray(all) ? all : []).filter((m) => !/^Ask /.test(m.category ?? "")).map((m) => ({
        id: m.id, owner: COPILOT, key: `${COPILOT}/${m.id}`, title: m.title, text: [], area: m.category || GENERAL, description: m.description, tags: m.tags, copilot: true,
      }))))
      .catch((e) => { setCopilot([]); setCopilotError(`DataPallas did not give its AI Copilot prompts (${String(e.message || e)}).`); });
    const t = window.matchMedia?.("(pointer: coarse)").matches ? undefined : setTimeout(() => search.current?.focus(), 50); // not on a phone: the keyboard would cover the list
    return () => { if (t) clearTimeout(t); if (timer.current) clearTimeout(timer.current); };
  }, []);
  const all = [...(data?.prompts ?? []), ...(copilot ?? [])];
  const agents = (data?.files ?? []).map((f) => f.owner).filter((o) => o !== EVERYONE);

  const areasOf = (a?: string) => {
    const m = new Map<string, number>();
    for (const p of all) if (inAgent(p, a)) m.set(areaOf(p), (m.get(areaOf(p)) ?? 0) + 1);
    return Array.from(m.entries()).sort((x, y) => byArea(x[0], y[0]));
  };
  // an area remembered for an agent that no prompt has any more: the agent's prompts
  const area = sel.area && (!data || areasOf(sel.agent).some(([a]) => a === sel.area)) ? sel.area : undefined;
  const setSel = (s: Sel) => { setSelState(s); setHi(-1); remember(SEL_KEY, JSON.stringify(s)); if (s.agent && s.agent !== "*" && s.agent !== COPILOT) remember(areaKey(s.agent), s.area ?? ""); };
  const inSel = (p: P) => inAgent(p, sel.agent) && (!area || areaOf(p) === area);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (p: P) => { const hay = [p.id, p.title, p.description ?? "", p.area ?? "", ...(p.tags ?? []), ...p.text].join("\n").toLowerCase(); return words.every((w) => hay.includes(w)); };
  const tags = Array.from(new Set(all.filter(inSel).flatMap((p) => p.tags ?? []))).sort();
  const tag = tagPicked && tags.includes(tagPicked) ? tagPicked : "";
  const list = all.filter((p) => inSel(p) && (!tag || p.tags?.includes(tag)) && matches(p)).sort((a, b) => byArea(areaOf(a), areaOf(b)) || a.title.localeCompare(b.title));
  const elsewhere = words.length && (sel.agent !== undefined || area) ? all.filter((p) => !p.copilot && !inSel(p) && matches(p)).length : 0;
  // the pick starts on the prompt used last here (Enter uses it again), else on the first: -1 = to be placed
  const at = hi >= 0 && hi < list.length ? hi : Math.max(0, q || tag ? 0 : list.findIndex((p) => p.key === recall(lastKey(sel))));
  useEffect(() => { listRef.current?.querySelector(`[data-index="${at}"]`)?.scrollIntoView({ block: "nearest" }); }, [at]);

  // ---- what a prompt does
  const textOf = async (p: P): Promise<string> => {
    if (!p.copilot) return p.text.join("\n");
    if (texts[p.key] !== undefined) return texts[p.key];
    const r = await fetch(`/api/dp/system/ai-prompts/${encodeURIComponent(p.id)}`).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => ({})) : {};
    const t = String(j.promptText ?? "");
    setTexts((m) => ({ ...m, [p.key]: t }));
    return t;
  };
  const used = (p: P) => remember(lastKey(sel), p.key);
  const insert = async (p: P) => { used(p); onInsert?.(await textOf(p)); };
  const copy = async (p: P) => { used(p); if (await copyText(await textOf(p))) { setCopied(p.key); setTimeout(() => setCopied((c) => (c === p.key ? "" : c)), 1500); } };
  const take = (p: P) => void (onInsert ? insert(p) : copy(p));
  const fixedTo = !!sel.agent && sel.agent !== "*" && sel.agent !== COPILOT; // an agent is picked on the left: Send goes to that one, else it asks to whom
  const sendTo = (p: P) => (fixedTo ? (sel.agent as string) : !shared(p) ? p.owner : agents[0] ?? "");
  const send = async (p: P, to: string) => {
    used(p);
    setSent((s) => ({ ...s, [p.key]: { kind: "wait", text: `Sending to ${nameOf(to)}…` } }));
    setSendFor(null);
    try {
      const r = await fetch("/api/prompts/send", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ owner: p.owner, promptId: p.id, agentId: to }) });
      const j = await r.json().catch(() => ({}));
      setSent((s) => ({ ...s, [p.key]: r.ok ? { kind: "ok", text: `Sent to ${nameOf(to)}: the answer will be in ${nameOf(to)}'s chat.`, to } : { kind: "bad", text: String(j.error || `answered ${r.status}`) } }));
    } catch (e) { setSent((s) => ({ ...s, [p.key]: { kind: "bad", text: String((e as Error).message || e) } })); }
  };

  // ---- the editor: one file at a time (an agent's own, or everyone's)
  const fileOfSel = sel.agent === undefined || sel.agent === "*" || sel.agent === COPILOT ? EVERYONE : sel.agent; // the file Edit opens
  const save = async (text: string) => {
    const cur = edRef.current;
    if (!cur) return;
    setMsg({ kind: "wait", text: ["Saving…"] });
    const r = await fetch("/api/prompts", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ file: cur.owner, text, version: cur.version }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    const mine = (f: (e: Editing) => Editing) => { const e = edRef.current; if (e && e.owner === cur.owner) setEditing(f(e)); };
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    if (r?.ok) {
      mine((e) => ({ ...e, version: j.version }));
      setMsg(j.errors?.length ? { kind: "warn", text: [`Saved ${time} · the file has errors (until they are fixed, the list leaves out what they break):`, ...j.errors] } : { kind: "ok", text: [`Saved ${time} · the JSON is valid ✓`] });
    } else if (r?.status === 409) {
      mine((e) => ({ ...e, theirs: { text: j.text, version: j.version } }));
      setMsg({ kind: "bad", text: [`${ownerName(cur.owner)}'s file changed meanwhile (${cur.owner === EVERYONE ? "outside this window" : `${ownerName(cur.owner)} may have changed it`}): your change is not saved.`] });
    } else setMsg({ kind: "bad", text: [`Not saved: ${j.error || `answered ${r?.status ?? "nothing"}`}`] });
  };
  const flush = async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = undefined;
    const text = pending.current;
    pending.current = null;
    if (text !== null) await save(text);
  };
  const edit = (text: string) => {
    pending.current = text;
    if (edRef.current) setEditing({ ...edRef.current, text });
    setMsg({ kind: "wait", text: ["Not saved yet…"] });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 600);
  };
  /** The editor on one file; `then` gets its text once it is there (a new prompt). */
  const openFile = async (owner: string, then?: (text: string) => void) => {
    await flush();
    setMode("edit"); setEditing(null); setEdOwner(owner);
    setMsg({ kind: "wait", text: ["Loading…"] });
    const r = await fetch(`/api/prompts?file=${encodeURIComponent(owner)}`, { cache: "no-store" }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) return setMsg({ kind: "bad", text: [String(j.error || `Could not load the file (${r?.status ?? "no answer"}).`)] });
    setEditing({ owner, path: j.path, text: j.text, version: j.version }); setMsg({ kind: "ok", text: [] });
    then?.(j.text);
  };
  /** Their version of the file (changed meanwhile), or mine over it. */
  const resolve = (keepMine: boolean) => {
    const e = edRef.current;
    if (!e?.theirs) return;
    const n: Editing = { ...e, version: e.theirs.version, text: keepMine ? e.text : e.theirs.text, theirs: undefined };
    setEditing(n);
    if (keepMine) void save(n.text); else setMsg({ kind: "ok", text: ["This is the file as it is now."] });
  };
  const done = async () => { await flush(); setMode("browse"); setEditing(null); void load(); };
  /** The prompt `id` selected and in view in the editor. */
  const showAt = (id: string) => setTimeout(() => {
    const ta = editor.current; if (!ta) return;
    const i = ta.value.indexOf(`"${id}": {`); if (i < 0) return;
    ta.focus({ preventScroll: true }); ta.setSelectionRange(i + 1, i + 1 + id.length);
    ta.previousElementSibling?.children[ta.value.slice(0, i).split("\n").length - 1]?.scrollIntoView({ block: "center" }); // its coloured line
  }, 0);
  /** A new prompt at the top of the file in the editor (in the area on screen when it is this file's), selected. */
  const addPrompt = (text = edRef.current?.text ?? "") => {
    let j: { prompts?: Record<string, unknown> };
    try { j = JSON.parse(text); } catch { return setMsg({ kind: "bad", text: ["Fix the JSON first: a new prompt can be added to a valid file only."] }); }
    let id = "new-prompt", n = 1; while (j.prompts?.[id]) id = `new-prompt-${++n}`;
    const inArea = area && edRef.current?.owner === fileOfSel ? area : GENERAL;
    j.prompts = { [id]: { title: "New prompt", area: inArea, description: "", tags: [], text: ["Write the prompt here, one line per entry."] }, ...(j.prompts ?? {}) };
    edit(`${JSON.stringify(j, null, 2)}\n`); showAt(id);
  };

  // the keys, while this list is in front (its window has the focus), in the capture phase: before the AI Hub window's Alt+1 and Alt+2
  const now = useRef({ list, at, take, copy });
  useEffect(() => { now.current = { list, at, take, copy }; });
  useEffect(() => {
    if (mode !== "browse") return;
    const onKey = (e: KeyboardEvent) => {
      const box = root.current, front = box?.closest("[aria-modal='true']") ?? box;
      if (!box || e.defaultPrevented || e.isComposing || !front?.contains(document.activeElement)) return;
      const { list, at, take, copy } = now.current, t = e.target as HTMLElement, p = list[at];
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && /^(Digit|Numpad)[1-9]$/.test(e.code)) { // Alt+1…9: that prompt of the list on screen
        const i = Number(e.code.slice(-1)) - 1;
        e.preventDefault(); e.stopPropagation();
        if (list[i]) { setHi(i); take(list[i]); }
        return;
      }
      if (t.tagName === "TEXTAREA" || t.tagName === "SELECT" || (t.tagName === "INPUT" && t !== search.current)) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === "KeyC") { // Ctrl+C: the picked prompt, unless some text is selected
        const marked = t instanceof HTMLInputElement ? t.selectionStart !== t.selectionEnd : !!window.getSelection()?.toString();
        if (p && !marked) { e.preventDefault(); void copy(p); }
        return;
      }
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "ArrowDown") { e.preventDefault(); setHi(Math.min(at + 1, Math.max(list.length - 1, 0))); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setHi(Math.max(at - 1, 0)); }
      else if (e.key === "Enter" && p && t.tagName !== "BUTTON" && t.tagName !== "A") { e.preventDefault(); take(p); } // on a button: that button
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [mode]);

  // ---- the menu
  const count = (a?: string) => all.filter((p) => inAgent(p, a)).length;
  const item = (s: Sel, label: ReactNode, n: number, sub = false) => {
    const on = sel.agent === s.agent && (area ?? "") === (s.area ?? "");
    return (
      <button type="button" key={`${s.agent ?? ""}|${s.area ?? ""}`} className={`flex items-center gap-2 w-full text-left rounded px-2 py-1 hover:bg-base-200 ${sub ? "pl-8 text-sm" : ""} ${on ? "bg-primary/10 font-semibold" : ""}`}
        style={on ? { boxShadow: "inset 3px 0 0 #0d6efd" } : undefined}
        data-testid="prompts-menu-item" data-agent={s.agent ?? ""} data-area={s.area ?? ""} aria-current={on ? "true" : undefined} onClick={() => setSel(s)}>
        {label}<span className="ml-auto text-xs opacity-60 font-normal">{n}</span>
      </button>
    );
  };
  const avatar = (k: string) => { const A = CHAT_AGENTS[k]?.Avatar; return A ? <A size={22} /> : null; };
  const menu = (
    <nav className="hidden md:block w-56 shrink-0 border-r border-base-300 pr-2 overflow-y-auto" data-testid="prompts-menu" aria-label="Prompts by agent">
      {item({}, "All prompts", count())}
      {item({ agent: "*" }, "Everyone", count("*"))}
      {sel.agent === "*" && areasOf("*").map(([ar, n]) => item({ agent: "*", area: ar }, ar, n, true))}
      {agents.map((a) => <Fragment key={a}>
        {item({ agent: a }, <>{avatar(a)}{nameOf(a)}</>, count(a))}
        {sel.agent === a && areasOf(a).map(([ar, n]) => item({ agent: a, area: ar }, ar, n, true))}
      </Fragment>)}
      {!!copilot?.length && item({ agent: COPILOT }, "AI Copilot (read-only)", count(COPILOT))}
      {sel.agent === COPILOT && areasOf(COPILOT).map(([ar, n]) => item({ agent: COPILOT, area: ar }, ar, n, true))}
    </nav>
  );
  const picker = (
    <select className="select select-bordered select-sm md:hidden" data-testid="prompts-pick" aria-label="Whose prompts" value={`${sel.agent ?? ""}|${area ?? ""}`}
      onChange={(e) => { const [a, ar] = e.target.value.split("|"); setSel({ ...(a ? { agent: a } : {}), ...(ar ? { area: ar } : {}) }); }}>
      <option value="|">All prompts ({count()})</option>
      <option value="*|">Everyone ({count("*")})</option>
      {areasOf("*").map(([ar, n]) => <option key={`*|${ar}`} value={`*|${ar}`}>{`  Everyone › ${ar} (${n})`}</option>)}
      {agents.map((a) => [<option key={a} value={`${a}|`}>{`${nameOf(a)} (${count(a)})`}</option>,
        ...areasOf(a).map(([ar, n]) => <option key={`${a}|${ar}`} value={`${a}|${ar}`}>{`  ${nameOf(a)} › ${ar} (${n})`}</option>)])}
      {!!copilot?.length && <option value={`${COPILOT}|`}>AI Copilot ({count(COPILOT)})</option>}
    </select>
  );
  const where = `${sel.agent === undefined ? "All prompts" : sel.agent === "*" ? "Everyone" : sel.agent === COPILOT ? "AI Copilot" : nameOf(sel.agent)}${area ? ` › ${area}` : ""}`;

  /** A button with its "Alt + N" under it (the first nine of the list on screen: the key Alt+N uses that prompt). */
  const keyed = (button: ReactNode, i: number) => <span className="inline-flex flex-col items-center">{button}{i < 9 && <span className="text-[10px] opacity-60 whitespace-nowrap hidden md:inline" data-testid="prompt-alt">Alt + {i + 1}</span>}</span>;
  const card = (p: P, i: number) => {
    const open = openIds.has(p.key);
    const toggle = () => { if (p.copilot && !open) void textOf(p); setOpenIds((s) => { const n = new Set(s); if (n.has(p.key)) n.delete(p.key); else n.add(p.key); return n; }); };
    const who = p.copilot ? "" : shared(p) ? (fixedTo ? "everyone" : "") : sel.agent === undefined ? nameOf(p.owner) : "";
    const s = sent[p.key];
    const shownText = p.copilot ? texts[p.key] : p.text.join("\n");
    const copyBtn = <button type="button" className={`btn btn-xs ${copied === p.key ? "btn-success" : "btn-outline"}`} data-testid="prompt-copy" title="Copy the text (Ctrl+C on the picked one)" onClick={() => void copy(p)}>{copied === p.key ? "Copied ✓" : <>Copy{!onInsert && i === at && <span className="hidden md:inline" data-testid="prompt-key"> ↵</span>}</>}</button>;
    return (
      <div key={p.key} className={`rounded-lg border p-3 mb-2 bg-base-100 ${i === at ? "border-primary ring-2 ring-primary/20" : "border-base-300"}`} data-testid="prompt-card" data-id={p.id} data-owner={p.owner} data-index={i} onMouseEnter={() => setHi(i)}>
        <div className="flex items-start gap-2">
          <div className="flex flex-wrap items-baseline gap-2 min-w-0">
            {i < 9 && <span className="hidden md:inline-block min-w-5 text-center text-[11px] leading-5 border border-base-300 rounded opacity-70" data-testid="prompt-num" title={`Alt+${i + 1}`}>{i + 1}</span>}
            <button type="button" className="text-left font-semibold link link-primary no-underline" data-testid="prompt-title" aria-expanded={open} onClick={toggle}>{p.title}</button>
            {!area && <span className="badge badge-ghost badge-sm" data-testid="prompt-area">{areaOf(p)}</span>}
            {who && <span className="badge badge-info badge-sm" data-testid="prompt-who">{who}</span>}
          </div>
          <div ref={sureBox} className="ml-auto flex flex-wrap justify-end items-start gap-1 shrink-0">
            {sendFor?.key === p.key ? <>
              <span className="text-sm" data-testid="prompt-send-sure">Send to {fixedTo ? <strong>{nameOf(sendFor.to)}</strong> : (
                <select className="select select-bordered select-xs" data-testid="prompt-send-to" aria-label="Send it to" value={sendFor.to} onChange={(e) => setSendFor({ key: p.key, to: e.target.value })}>
                  {agents.map((a) => <option key={a} value={a}>{nameOf(a)}</option>)}
                </select>)}?</span>
              <button type="button" className="btn btn-error btn-xs" data-testid="prompt-send-yes" {...YES} disabled={!sendFor.to} onClick={() => void send(p, sendFor.to)}>Yes<YesKey /></button>
              <button type="button" className="btn btn-outline btn-xs" data-testid="prompt-send-no" {...NO} onClick={() => setSendFor(null)}>No<NoKey /></button>
            </> : <>
              {onInsert && keyed(<button type="button" className="btn btn-primary btn-xs" data-testid="prompt-insert" title={`Put it in the chat box (${i < 9 ? `Alt+${i + 1}` : "Enter on the picked one"})`} onClick={() => void insert(p)}>Insert{i === at && <span className="hidden md:inline" data-testid="prompt-key"> ↵</span>}</button>, i)}
              {!p.copilot && <button type="button" className="btn btn-outline btn-primary btn-xs" data-testid="prompt-send" title="Send it to an agent, as a turn of its own" disabled={s?.kind === "wait"} onClick={() => setSendFor({ key: p.key, to: sendTo(p) })}>Send</button>}
              {onInsert ? copyBtn : keyed(copyBtn, i)}
            </>}
          </div>
        </div>
        <div className="text-sm opacity-70 cursor-pointer" onClick={toggle}>{p.description?.trim() || p.text[0] || ""}</div>
        {open && <pre className="whitespace-pre-wrap break-words bg-base-200 border border-base-300 rounded p-2 mt-2 text-xs max-h-[45vh] overflow-auto" data-testid="prompt-text">{shownText ?? "Loading…"}</pre>}
        {open && !!p.tags?.length && <div className="flex flex-wrap gap-1 mt-1">{p.tags.map((t) => <button type="button" key={t} className={`badge badge-sm ${tag === t ? "badge-primary" : "badge-outline"}`} onClick={() => setTag(tag === t ? "" : t)}>{t}</button>)}</div>}
        {s && <div className={`text-sm mt-2 whitespace-pre-wrap ${s.kind === "bad" ? "text-error" : s.kind === "wait" ? "opacity-70" : "text-success"}`} data-testid="prompt-sent">{s.text}</div>}
      </div>
    );
  };

  if (mode === "edit") return (
    <div className="flex flex-col gap-2 min-h-0" data-testid="prompts-edit">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold mr-auto" data-testid="prompts-file" data-owner={edOwner}>{edOwner === EVERYONE ? "Everyone's prompts" : `${nameOf(edOwner)}'s prompts`}</h3>
        {ed && <button type="button" className="btn btn-sm btn-outline btn-primary" data-testid="prompts-new" onClick={() => addPrompt()}>+ New prompt</button>}
        <button type="button" className="btn btn-sm btn-primary" data-testid="prompts-done" onClick={() => void done()}>Done</button>
      </div>
      {ed && <div className="text-xs opacity-70" data-testid="prompts-file-help">
        <code>{ed.path}</code>: {ed.owner === EVERYONE ? "every agent sees these; only you change them." : `${nameOf(ed.owner)} changes this file too, when you ask.`} It saves as you type; a JSON error marks its line red.
        {" "}Each prompt has an id (a-z, 0-9, dash), a <code>title</code> and its <code>text</code> as a list of lines; a <code>[PLACEHOLDER]</code> in capitals is filled in
        before sending. Optional: <code>area</code> (one area of work; none = {GENERAL}), <code>description</code> (one line), <code>tags</code> (words).
      </div>}
      <div className={`text-sm ${msg.kind === "bad" ? "text-error" : msg.kind === "ok" ? "text-success font-semibold" : msg.kind === "warn" ? "text-warning font-semibold" : "opacity-70"}`} data-testid="prompts-doc-status" data-kind={msg.kind}>
        {msg.text.map((t, i) => <div key={i} className={i ? "font-normal" : ""}>{t}</div>)}
      </div>
      {ed && <JsonEditor value={ed.text} onChange={edit} height={inWindow ? "60vh" : "420px"} boxRef={editor} />}
      {ed?.theirs && <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-sm btn-outline btn-primary" data-testid="prompts-theirs" onClick={() => resolve(false)}>Load the file as it is now</button>
        <button type="button" className="btn btn-sm btn-outline btn-error" data-testid="prompts-mine" onClick={() => resolve(true)}>Save mine over it</button>
      </div>}
    </div>
  );

  const readOnly = sel.agent === COPILOT;
  return (
    <div className="flex flex-col gap-2 min-h-0 flex-1" data-testid="prompts-browse" ref={root}>
      <div className="flex items-center gap-2">
        <input ref={search} type="search" className="input input-bordered input-sm flex-1" data-testid="prompts-search" placeholder={`Search ${where === "All prompts" ? "all prompts" : `in ${where}`}…`} aria-label="Search the prompts"
          value={q} onChange={(e) => { setQ(e.target.value); setHi(-1); }} />
        {!readOnly && <div className="flex flex-col items-center">
          <button type="button" className="btn btn-sm btn-outline" data-testid="prompts-edit-open" title="Edit the prompts (add, change, remove)" onClick={() => void openFile(fileOfSel)}>Edit</button>
          <span className="text-[10px] opacity-60 whitespace-nowrap" data-testid="prompts-file-name">{`prompts-${fileOfSel}.json`}</span>
        </div>}
      </div>
      {picker}
      <div className="flex gap-4 min-h-0 flex-1" style={{ maxHeight: inWindow ? "65vh" : "60vh" }}>
        {menu}
        <div className="flex-1 min-w-0 overflow-y-auto" ref={listRef}>
          <div className="flex flex-wrap items-center gap-1 mb-2">
            <strong className="mr-2" data-testid="prompts-where">{where}</strong>
            <span className="text-sm opacity-60 mr-2">{list.length} prompt{list.length === 1 ? "" : "s"}</span>
            {tags.map((t) => <button type="button" key={t} className={`badge badge-sm ${tag === t ? "badge-primary" : "badge-outline"}`} data-testid="prompts-tag" aria-pressed={tag === t} onClick={() => { setTag(tag === t ? "" : t); setHi(-1); }}>{t}</button>)}
          </div>
          {readOnly && <div className="text-xs opacity-70 mb-2" data-testid="prompts-copilot-note">DataPallas&apos;s AI Copilot prompts, as its Angular screens show them: read-only here (Copy, Insert).</div>}
          {readOnly && copilotError && <div className="text-sm text-error mb-2">{copilotError}</div>}
          {!data && <div className={`text-sm ${loadError ? "text-error" : "opacity-60"}`}>{loadError || "Loading…"}</div>}
          {data?.files.filter((f) => f.error && !readOnly && (sel.agent === undefined || f.owner === fileOfSel || (sel.agent !== "*" && f.owner === EVERYONE))).map((f) => (
            <div key={f.owner} className="text-sm text-error mb-2" data-testid="prompts-file-error" data-owner={f.owner}>
              {ownerName(f.owner)}&apos;s prompts file has an error, so not all of its prompts are here: {f.error} <button type="button" className="link" onClick={() => void openFile(f.owner)}>Fix it</button>
            </div>))}
          {list.map(card)}
          {data && !list.length && <div className="opacity-60 text-sm" data-testid="prompts-none">{words.length || tag ? "No prompt matches." : "No prompts here yet."} {!words.length && !tag && !readOnly && <button type="button" className="link" onClick={() => void openFile(fileOfSel, addPrompt)}>Add one</button>}</div>}
          {elsewhere > 0 && <button type="button" className="link text-sm" data-testid="prompts-elsewhere" onClick={() => setSel({})}>{elsewhere} more in all prompts</button>}
          {list.length > 0 && <div className="text-xs opacity-60 mt-2 hidden md:block" data-testid="prompts-keys">{onInsert ? "↑ ↓ pick · Enter inserts it · Alt+1…9 inserts that one · Ctrl+C copies it · Esc closes" : "↑ ↓ pick · Enter or Ctrl+C copies it · Alt+1…9 copies that one"}</div>}
        </div>
      </div>
    </div>
  );
}
