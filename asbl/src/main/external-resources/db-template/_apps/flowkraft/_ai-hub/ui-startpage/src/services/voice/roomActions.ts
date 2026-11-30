import { callWith, dropRoom, meetingWith, roomOf } from "./rooms";
import { forgetRooms } from "./history";
import { isSpeakLang } from "../../../lib/voice/speakLang";
import { agentRecordOf } from "../letta-code/lettaData";
import { effortOf, handleOf, levelsOf } from "../letta-code/modelChoice";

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
  }
  if (live.kind !== "meeting") return no("action is typed, looking, mode, stop, end, lang or invite.");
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
    case "thinking": { // this meeting only: its saved level again drops the choice
      if (!live.meeting.members.some((a) => a.key === who)) return no("That agent is not in this meeting.", 409);
      const level = String(b.level ?? "").slice(0, 20);
      const a = await agentRecordOf(who).catch(() => undefined);
      if (!a) return no("That agent is not on Letta Code yet.", 409);
      const levels = await levelsOf(handleOf(a));
      if (!levels.includes(level)) return no(`The model offers ${levels.join(", ") || "no levels"}, not "${level}".`);
      live.setEffort(who, level === effortOf(a) ? null : level); return ok;
    }
    default: return no("action is typed, looking, mode, stop, end, lang, cancel, invite, pick, skip, edit, edit-line, drop, leave or thinking.");
  }
}
