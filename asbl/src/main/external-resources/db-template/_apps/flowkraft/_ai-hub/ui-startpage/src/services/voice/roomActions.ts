/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's agent records are untyped JSON */
import { callWith, dropRoom, meetingWith, roomOf } from "./rooms";
import { forgetRooms, patchRoom, roomDoc } from "./history";
import { isSpeakLang } from "../../../lib/voice/speakLang";
import { agentRecordOf } from "../letta-code/lettaData";
import { effortOf, handleOf, keptOrLeast, levelsOf, modelInfo, usableModel } from "../letta-code/modelChoice";
import { runAutoCompactCommand } from "../letta-code/autoCompact";
import type { VoiceCall } from "./call";
import type { Choice, RoomChoices } from "./roomChoices";

/** What the page asks of a live call or meeting (/api/voice/room), answered as { status, body }. */
export async function roomAction(b: Record<string, unknown>): Promise<{ status: number; body: Record<string, unknown> }> {
  const live = roomOf(String(b.room ?? ""));
  if (!live || live.ended) return { status: 404, body: { error: "This call is over." } };
  const block = typeof b.block === "string" ? b.block.slice(0, 20000) : undefined;
  const who = String(b.agent ?? "").slice(0, 40);
  const ok = { status: 200, body: { ok: true } as Record<string, unknown> };
  const no = (error: string, status = 400) => ({ status, body: { error } });
  switch (b.action) {
    case "typed":
      if (!live.typed(String(b.text ?? "").slice(0, 32000), block)) return no("Nothing to send.");
      return ok;
    case "looking": if (block !== undefined) live.looking(block); return ok;
    case "mode":
      if (b.mode !== "voice" && b.mode !== "text") return no('mode is "voice" or "text".');
      live.setMode(b.mode); return ok;
    case "stop": live.stop(); return ok;
    case "end": await live.end(); dropRoom(live.room); return ok;
    case "lang":
      if (!isSpeakLang(b.lang)) return no('lang is "en", "fr" or "ro".');
      live.listen(b.lang); return ok;
    case "cancel":
      if (live.kind !== "meeting") return no("Only a meeting is cancelled: a call is ended.");
      if (live.continued) return no("A continued meeting is not cancelled (its earlier part is kept): end it.", 409);
      await live.cancel(); dropRoom(live.room); forgetRooms([live.room]); return ok;
    case "invite": {
      const other = meetingWith(who);
      if (other && other.room !== live.room) return no("That agent is in another meeting now.", 409);
      if (live.kind === "call") { const why = live.inviteNow(who); return why ? no(why, 409) : ok; }
      const r = live.invite(who);
      if (!r.ok) return no(r.reason, 409);
      const call = callWith(who);
      if (call) { void call.end("the agent went into a meeting"); dropRoom(call.room); }
      return ok;
    }
    case "autocompact": { // answered here, no agent gets it (autoCompact.ts); in a call the call's agent is the one of the chat
      const said = await runAutoCompactCommand(String(b.text ?? "").slice(0, 400), live.kind === "call" ? live.agent : null);
      return said === null ? no("That is not an /autocompact command.") : { status: 200, body: { ok: true, said } };
    }
    case "thinking": case "model": { // for this call or meeting only: the agent's own again drops the choice (roomChoices.ts)
      if (!live.agents.includes(who)) return no(`That agent is not in this ${live.kind}.`, 409);
      const a = await agentRecordOf(who).catch(() => undefined);
      if (!a) return no("That agent is not on Letta Code yet.", 409);
      const r = b.action === "model" ? await chooseModel(live.choices, who, a, String(b.model ?? "").slice(0, 200)) : await chooseLevel(live.choices, who, a, String(b.level ?? "").slice(0, 20));
      if (typeof r === "string") return no(r);
      if (live.kind === "call") keepForContinue(live.room, who, live.choices.of(who));
      return { status: 200, body: { ok: true, ...r } };
    }
  }
  if (live.kind !== "meeting") return no("action is typed, looking, mode, stop, end, lang, thinking, model, autocompact or invite.");
  switch (b.action) {
    case "pick": return live.pick(who) ? ok : no("That agent is not in the meeting, or is already the one you speak with.", 409);
    case "skip": return (await live.skip(who)) ? ok : no("Nobody is answering now.", 409);
    case "edit": {
      const text = String(b.text ?? "").trim().slice(0, 32000);
      if (!text || typeof b.id !== "number") return no("edit takes the line's id and its new text.");
      const r = live.edit(b.id, text);
      return r.ok ? ok : no(r.reason, 409);
    }
    case "edit-line": { // a line of the user's the agents have read: its readers are told (feedback.ts)
      const from = String(b.from ?? ""), to = String(b.to ?? "").trim().slice(0, 32000);
      if (!from.trim() || !to) return no("edit-line takes the line's words (from) and its new ones (to).");
      const r = live.editLine(from, to);
      return r.ok ? ok : no(r.reason, 409);
    }
    case "drop": {
      if (typeof b.id !== "number") return no("drop takes the line's id.");
      const r = live.drop(b.id);
      return r.ok ? ok : no(r.reason, 409);
    }
    case "leave": { const r = live.leave(who); return r.ok ? ok : no(r.reason, 409); }
    default: return no("action is typed, looking, mode, stop, end, lang, thinking, model, autocompact, cancel, invite, pick, skip, edit, edit-line, drop or leave.");
  }
}

/** Thinking in a call or meeting: one of the levels of the model the agent runs on there; on its own model its saved level drops the choice. */
async function chooseLevel(choices: RoomChoices, who: string, a: any, level: string): Promise<{ level: string } | string> {
  const c = choices.of(who);
  const levels = c?.model ? c.model.levels : await levelsOf(handleOf(a));
  if (!levels.includes(level)) return levels.length ? `The model offers ${levels.join(", ")}, not "${level}".` : "Letta Code has no thinking level to choose for this model.";
  choices.set(who, { model: c?.model ?? null, level: !c?.model && level === effortOf(a) ? null : level });
  return { level };
}

/** Another model in a call or meeting: one of a connected account's (the models window); its level is kept when it offers it, else its
 * least. The agent's own model again drops the model, and its level is the saved one unless the one chosen here is offered by it. */
async function chooseModel(choices: RoomChoices, who: string, a: any, handle: string): Promise<{ model: string; level: string | null } | string> {
  if (!handle) return "Which model?";
  const own = handleOf(a) === handle;
  const info = own ? await modelInfo(handle) : await usableModel(handle); // its own model: always (even when its account is gone since)
  if (!info) return `"${handle}" is not a model of a connected account.`;
  const here = choices.of(who)?.level ?? null;
  const level = own ? (here && info.levels.includes(here) ? here : effortOf(a)) : keptOrLeast(info.levels, here ?? effortOf(a));
  choices.set(who, { model: own ? null : { handle, label: info.label, levels: info.levels }, level: own && level === effortOf(a) ? null : level });
  return { model: handle, level };
}

/** A call keeps its agent's choice for Continue (the room's History document). */
function keepForContinue(room: string, agent: string, c: Choice | undefined) {
  try { patchRoom(room, { choice: c ? { agent, level: c.level, model: c.model?.handle ?? null } : undefined }); } catch { /* the History is best effort */ }
}

/** Continue of a call: the model and level it had for its agent, when that model can still be used and offers that level. */
export async function restoreCallChoice(call: VoiceCall): Promise<void> {
  const kept = roomDoc(call.room).choice;
  if (!kept || kept.agent !== call.agent) return;
  const a = await agentRecordOf(call.agent).catch(() => undefined);
  if (!a || call.ended) return;
  const r = kept.model && kept.model !== handleOf(a) ? await chooseModel(call.choices, call.agent, a, kept.model) : null;
  if (typeof r === "string") return; // the model cannot be used any more: the agent's own
  if (kept.level) await chooseLevel(call.choices, call.agent, a, kept.level);
}

