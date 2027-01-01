"use client";

// Every state of the Canvas' widgets on one page: the real widget, its real panel, and what that panel owes a person.
// The checks are not a picture: each frame says what is on its screen, and the shared checks compare it with the contract.
import { useEffect, useRef, useState } from "react";
import {
  controlDifferences, controlVerdicts, settingDifferences, wordDifferences, WIDGET_STATES, type ControlVerdict, type WidgetState,
} from "@/lib/explore-data/widget-contracts";
import { filterLines, type FilterLine } from "./filter-lines";
import { onReport, type FrameReport } from "./frame-report";
import { PARTS, ROWS, showNamed, useShown } from "./shown-states";
import { followsData } from "./state-now";
import { partName, StatesNav } from "./StatesNav";

/** What the checks say of a frame. `wrong`: how many things differ; `missing`: how many controls are still to be built. */
interface Judgement {
  /** What it is checked as: the state of the row, or the one a person brought the widget to. Null: no list is written for that one. */
  state: WidgetState | null;
  isChanged: boolean;
  verdicts: ControlVerdict[];
  tooMuch: string[];
  words: string[];
  settings: string[];
  filters: FilterLine[];
  tooLong: number;
  messages: string[];
  wrong: number;
  missing: number;
}

/** There is nothing to check while the settings are not open, and while the rows of a changed widget are on their way. */
type Look = Judgement | "closed" | "waiting";

function judge(ofRow: WidgetState, report: FrameReport): Look {
  if (!report.seen && !ofRow.sample) return "closed";
  if (report.now === "waiting") return "waiting";
  const isChanged = report.now !== undefined;
  const state = isChanged ? WIDGET_STATES.find((s) => s.id === report.now) ?? null : ofRow;
  const isChecked = ({ id }: { id: string }) => !isChanged || !followsData(id);
  const list = state && !state.sample && { ...state, visible: state.visible.filter(isChecked), moreOptions: state.moreOptions.filter(isChecked) };
  const seen = (report.seen ?? []).filter(isChecked);
  const verdicts = list ? controlVerdicts(list, seen) : [];
  const said = new Set(verdicts.map((v) => v.problem).filter(Boolean));
  const tooMuch = list ? controlDifferences(list, seen).filter((d) => !said.has(d)) : [];
  // The words and the settings of a state are those of its own data: what a widget says once a reader picked something is another thing.
  const isPicked = JSON.stringify(report.filters?.sent) !== JSON.stringify(report.filters?.opened);
  const words = isChanged ? [] : wordDifferences(isPicked ? { ...ofRow, widgetSays: undefined } : ofRow, report.words);
  const settings = isChanged || ofRow.sample ? [] : settingDifferences(ofRow, report.widget);
  const filters = filterLines(ofRow, report, isChanged);
  const tooLong = Math.max(0, Math.round(report.panel.needed - report.panel.shown));
  const missing = verdicts.filter((v) => v.problem && v.control.missingToday).length;
  const wrong = said.size - missing + tooMuch.length + words.length + filters.filter((l) => l.problems?.length).length + (tooLong ? 1 : 0) + (report.messages.length ? 1 : 0);
  return { state, isChanged, verdicts, tooMuch, words, settings, filters, tooLong, messages: report.messages, wrong, missing };
}

export function StatesPage() {
  const [judged, setJudged] = useState<Record<string, Look>>({});
  const shown = useShown();
  const parts = PARTS.map(([part, states]) => ({ part, states: states.filter((s) => shown.has(s.id)) })).filter(({ states }) => states.length > 0);
  const seen = Object.entries(judged).flatMap(([id, j]) => (typeof j === "object" && shown.has(id) ? [j] : []));
  const right = seen.filter((j) => j.state && j.wrong === 0 && j.missing === 0).length;

  // An address that names a state shows it, ticked or not: the spec names one for each step that is red.
  useEffect(() => {
    const goThere = () => {
      const name = decodeURIComponent(window.location.hash.slice(1));
      if (showNamed(name)) requestAnimationFrame(() => document.getElementById(name)?.scrollIntoView());
    };
    goThere();
    window.addEventListener("hashchange", goThere);
    return () => window.removeEventListener("hashchange", goThere);
  }, []);

  return (
    <div id="statesPage" className="mx-auto flex max-w-[1680px] flex-col gap-8 px-6 py-8 xl:flex-row">
      <StatesNav shown={shown} />
      <div className="min-w-0 flex-1">
        <header className="mb-10 max-w-2xl">
          <h1 className="text-3xl">The Canvas, state by state</h1>
          <p className="mt-2 text-base-content/70">
            Each row is the real widget and its real panel, on the sample data. Try anything: a widget you change is checked as
            what it is then. Nothing is saved, and &ldquo;Start over&rdquo; puts a state back as it was.
          </p>
          <p id="statesSummary" className="mt-3 text-sm text-base-content/60">
            {shown.size === 0 ? "" : seen.length === 0 ? "Looking at the first ones…" : `${right} of the ${seen.length} looked at are just right. ${shown.size === ROWS.length ? `${shown.size} in all` : `${shown.size} of ${ROWS.length} are shown`}.`}
          </p>
        </header>
        {shown.size === 0 && (
          <p id="noStateShown" className="text-base-content/70">Nothing is ticked. Tick a widget in the list, or only some of its states.</p>
        )}
        {parts.map(({ part, states }) => (
          <section key={part} id={part} className="scroll-mt-24">
            <h2 className="mb-6 border-b border-base-300 pb-2 text-2xl">{partName(part)}</h2>
            {states.map((state) => (
              <StateRow key={state.id} state={state} look={judged[state.id]} onJudged={(j) => setJudged((all) => ({ ...all, [state.id]: j }))} />
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}

function StateRow({ state, look, onJudged }: { state: WidgetState; look?: Look; onJudged: (look: Look) => void }) {
  const row = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [round, setRound] = useState(0); // Start over: a new frame

  // The whole Canvas runs in each frame, so only those near the screen are open.
  useEffect(() => {
    const watch = new IntersectionObserver((e) => setNear(e[e.length - 1].isIntersecting), { rootMargin: "900px 0px" });
    watch.observe(row.current!);
    return () => watch.disconnect();
  }, []);
  const judgement = typeof look === "object" ? look : undefined;
  const tell = useRef(onJudged);
  useEffect(() => { tell.current = onJudged; });
  useEffect(() => onReport(state.id, (report) => tell.current(judge(state, report))), [state]);

  return (
    <article ref={row} id={state.id} data-state={state.id} className="mb-14 scroll-mt-24">
      <div className="mb-3 flex items-baseline gap-3">
        <h3 className="text-lg" style={{ fontFamily: "inherit", letterSpacing: 0 }}>{state.name}</h3>
        <Verdict look={look} />
        <button type="button" onClick={() => setRound((n) => n + 1)} className="ml-auto text-xs text-base-content/60 underline-offset-4 hover:text-base-content hover:underline">
          Start over
        </button>
      </div>
      <p className="mb-4 text-sm text-base-content/70">
        {!judgement?.isChanged ? state.shows : judgement.state ? (
          <><b data-state-now={judgement.state.id} className="font-semibold text-base-content">You changed it. Checked as &ldquo;{judgement.state.name}&rdquo;.</b> {judgement.state.shows}</>
        ) : (
          <><b data-state-now="" className="font-semibold text-base-content">You changed it, and no list is written for what it is now.</b> Only what holds for every state is checked.</>
        )}
      </p>
      <div className="flex flex-col gap-6 lg:flex-row">
        <div className={`h-[740px] w-full shrink-0 overflow-hidden rounded-lg border border-base-300 bg-base-200/40 ${state.filters ? "max-w-[1040px] lg:w-[70%]" : "max-w-[900px] lg:w-[62%]"}`}>
          {near && <iframe key={round} src={`/explore-data/feels-just-right/${state.id}`} title={state.name} className="h-full w-full" />}
        </div>
        <Contract ofRow={state} state={judgement ? judgement.state : state} judgement={judgement} />
      </div>
    </article>
  );
}

function Verdict({ look }: { look?: Look }) {
  if (look === "waiting") return <span data-verdict="waiting" className="text-xs text-base-content/60">waiting for its rows</span>;
  if (look === "closed") return <span data-verdict="closed" className="text-xs text-base-content/60">Open Display to check this state</span>;
  if (!look) return <span className="text-xs text-base-content/40">not looked at yet</span>;
  const { state, wrong, missing } = look;
  if (!state && !wrong) return <span data-verdict="unknown" className="text-xs text-base-content/60">no list for this one yet</span>;
  if (!wrong && !missing) return <span data-verdict="right" className="text-xs font-medium text-success">just right</span>;
  return (
    <span data-verdict={wrong ? "wrong" : "missing"} className="text-xs font-medium">
      {wrong > 0 && <span className="text-error">{wrong} to fix</span>}
      {wrong > 0 && missing > 0 && ", "}
      {missing > 0 && <span className="text-warning">{missing} missing today</span>}
    </span>
  );
}

const MARKS = {
  right: { sign: "✓", color: "text-success", says: "as it should be" },
  wrong: { sign: "✗", color: "text-error", says: "wrong" },
  missing: { sign: "○", color: "text-warning", says: "missing today" },
  waiting: { sign: "·", color: "text-base-content/40", says: "not checked" },
};

function Line({ mark, title, children }: { mark: keyof typeof MARKS; title?: string; children?: React.ReactNode }) {
  const { sign, color, says } = MARKS[mark];
  return (
    <li className="flex gap-2 py-1">
      <span role="img" aria-label={says} className={`w-4 shrink-0 text-center font-semibold ${color}`}>{sign}</span>
      <span className="min-w-0 break-words">{title && <b className="font-semibold">{title}. </b>}<span className="text-base-content/70">{children}</span></span>
    </li>
  );
}

function Contract({ ofRow, state, judgement }: { ofRow: WidgetState; state: WidgetState | null; judgement?: Judgement }) {
  const [open, setOpen] = useState(false);
  const controls = (list: WidgetState["visible"]) => list.map((control) => {
    const verdict = judgement?.verdicts.find((v) => v.control.id === control.id);
    const problem = verdict?.problem;
    const mark = !verdict ? "waiting" : !problem ? "right" : control.missingToday ? "missing" : "wrong";
    return (
      <Line key={control.id} mark={mark} title={mark === "wrong" ? undefined : control.label}>
        {mark === "wrong" ? <span className="text-error">{problem}. </span> : null}{control.why}
      </Line>
    );
  });
  const heading = "mb-1 mt-4 text-xs font-medium text-base-content/60 first:mt-0";
  const filters = judgement?.filters ?? filterLines(ofRow, undefined, false);
  return (
    <div className="min-w-0 flex-1 text-sm leading-snug">
      {state && !state.sample && (
        <>
          <div className="flex items-start justify-between gap-2">
            <h4 className={heading}>In sight</h4>
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              title="What must not be here"
              aria-label="What must not be here"
              className="flex h-5 w-5 items-center justify-center rounded-full border border-orange-500/60 text-xs font-bold text-orange-500 hover:bg-orange-500/10"
            >
              !
            </button>
          </div>
          {open && (
            <div className="mb-3 rounded-md border border-orange-500/40 bg-orange-500/5 p-3">
              <p className="mb-1 font-semibold">What must not be here</p>
              <ul>
                {state.traps.map((t) => (
                  <li key={t.what} className="py-1">
                    <b className="font-semibold">{t.what}.</b> {t.why}{" "}
                    <span className="text-base-content/50">
                      Checked: {t.control ? `no ${t.control} in the panel` : ""}{t.control && t.widgetNeverSays ? ", " : ""}{t.widgetNeverSays ? `the widget never says "${t.widgetNeverSays}"` : ""}.
                    </span>
                  </li>
                ))}
              </ul>
              {state.leftOut.length > 0 && <p className="mb-1 mt-2 font-semibold">Left out on purpose</p>}
              <ul>
                {state.leftOut.map((l) => (
                  <li key={l.what} className="py-1">
                    <b className="font-semibold">{l.what}.</b> {l.why}
                    {l.code && <span className="text-base-content/50"> In the code view: <code>{l.code}</code>.</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <ul>{controls(state.visible)}</ul>
          {state.moreOptions.length > 0 && <h4 className={heading}>Under &ldquo;More options&rdquo;</h4>}
          <ul>{controls(state.moreOptions)}</ul>
          {judgement && judgement.tooMuch.length + judgement.words.length > 0 && (
            <>
              <h4 className={heading}>Too much, or wrong</h4>
              <ul>{[...judgement.tooMuch, ...judgement.words].map((d) => <Line key={d} mark="wrong">{d}</Line>)}</ul>
            </>
          )}
        </>
      )}
      {filters.length > 0 && (
        <>
          <h4 className={heading}>The same filter in its other forms</h4>
          <ul>
            {filters.map(({ title, says, problems }) => (
              <Line key={title + says} mark={!problems ? "waiting" : problems.length > 0 ? "wrong" : "right"} title={title}>
                {problems?.length ? <span className="text-error">{problems.join("; ")}. </span> : null}{says}
              </Line>
            ))}
          </ul>
        </>
      )}
      <h4 className={heading}>Besides</h4>
      <ul>
        <Line mark={!judgement ? "waiting" : judgement.tooLong ? "wrong" : "right"}>
          {judgement?.tooLong ? `The panel is ${judgement.tooLong} px too long for a laptop screen.` : "The panel fits a laptop screen without scrolling."}
        </Line>
        <Line mark={!judgement ? "waiting" : judgement.messages.length ? "wrong" : "right"}>
          {judgement?.messages.length ? `The browser complains: ${judgement.messages[0]}${judgement.messages.length > 1 ? ` (and ${judgement.messages.length - 1} more)` : ""}` : "The browser has nothing to complain about."}
        </Line>
        {ofRow.sample ? null : !judgement?.isChanged ? (
          <Line mark={!judgement ? "waiting" : judgement.settings.length ? "missing" : "right"}>
            {judgement?.settings.length ? `Not the state's settings any more: ${judgement.settings.join("; ")}` : "The widget has the settings of this state."}
          </Line>
        ) : state && <Line mark="waiting">What has a dot comes and goes with the numbers, so it is not checked here.</Line>}
      </ul>
    </div>
  );
}
