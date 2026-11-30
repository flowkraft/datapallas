"use client";

import A2aLog from "./A2aLog";
import AgentsGlance from "./AgentsGlance";
import EventsTable from "./EventsTable";
import RestartLettaCode from "./RestartLettaCode";
import SystemClean from "./SystemClean";

/**
 * Agents Events & Debug (/agents-debug), opened from the navbar's gear menu only: all agents' live status, model and context;
 * the other events (compactions and tool calls of every agent); the agents' messages to each other (Agent2Agent Communication); the
 * Manage Skills & Clean The System menu; Restart Letta Code.
 * Each agent's name opens its page on the Debug tab. For administrators (the middleware refuses it to anybody else).
 */
export default function AgentsDebugPage({ agents }: { agents: string[] }) {
  return (
    <div className="max-w-7xl mx-auto py-8 px-4" id="agents-debug-page">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <h1 id="agents-debug-heading" className="text-3xl font-bold">Agents Events &amp; Debug</h1>
        <RestartLettaCode />
      </div>
      <h2 className="text-xl font-semibold mb-4">All Agents: Live Status, Model and Context</h2>
      <AgentsGlance />
      <h2 className="text-xl font-semibold mt-10 mb-4">Other Events</h2>
      <EventsTable mode="events" testId="other-events" />
      <h2 className="text-xl font-semibold mt-10 mb-4">Agent2Agent Communication</h2>
      <A2aLog />
      <SystemClean agents={agents} />
    </div>
  );
}
