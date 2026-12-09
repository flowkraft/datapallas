/*
 * What a call or a meeting chose for its agents, for it only: another thinking level (Thinking on the call's bar or on a member's card) and
 * another model (the model's name there opens the models window). Every turn of the agent in it carries them (turnEffort.ts applyTurnEffort:
 * the agent's lifelong conversation gets them, and Letta Code puts a conversation's model and model settings over the agent's); any other
 * turn of the agent (its chat box, Agent2Agent) takes them off, so its own model and saved level count there. A meeting's are dropped when it
 * ends; a call keeps its own for Continue (roomActions.ts), and its agent is set back to its own at once when it ends.
 * The rules (roomActions.ts): the agent's own model again drops the model; a new model keeps the level when it offers it, else its least.
 */
export type ChosenModel = { handle: string; label: string | null; levels: string[] };
/** One agent's choice: `level` null on its own model is its saved level; on another model, the model's default (it has no levels). */
export type Choice = { level: string | null; model: ChosenModel | null };
/** What a turn carries (CallDeps.turn): none, the agent's own model and saved level. */
export type TurnChoice = { level: string | null; model: string | null };

export class RoomChoices {
  private all = new Map<string, Choice>();
  /** This agent's choice here (none: its own model and saved level). */
  of(agent: string): Choice | undefined { return this.all.get(agent); }
  /** Neither a level nor a model: the agent's own again. */
  set(agent: string, c: Choice) { if (c.level || c.model) this.all.set(agent, c); else this.all.delete(agent); }
  /** What the agent's turns carry here. */
  turn(agent: string): TurnChoice | null { const c = this.all.get(agent); return c ? { level: c.level, model: c.model?.handle ?? null } : null; }
  /** Takes these agents' choices of another room (a call that becomes a meeting). */
  take(from: RoomChoices, agents: string[]) { for (const a of agents) { const c = from.of(a); if (c) this.all.set(a, c); } }
  /** Empties it: the agents that had a choice. */
  drop(): string[] { const keys = [...this.all.keys()]; this.all.clear(); return keys; }
}
