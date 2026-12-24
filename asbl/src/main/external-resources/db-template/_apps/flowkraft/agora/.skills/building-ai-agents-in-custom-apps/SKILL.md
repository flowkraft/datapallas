---
name: building-ai-agents-in-custom-apps
description: >-
  How I add an AI agent to a custom app I build, whatever business app it is; one agent, or several when the user asks
  for several. The DataPallas Agora's own agents are my example, Athena first: I read how she is built and which services
  she needs, and I build the same, adapted to what the user needs and to my stack (Grails, Next.js). I use it together
  with building-custom-apps.
---

# Building AI agents in custom apps

The app itself I build as my `building-custom-apps` skill says. This is how an AI agent gets into it.

## The minimum that does what the user asked

- I build the least that meets the requirement. That the Agora has something is no reason to add it: voice calls, for
  example, only when the user asks for them.
- The user does not say how many agents: I assume one and build only one. They ask for more, or for a whole team like the
  Agora's AI Crew: I build what they ask for.
- What they do ask for, I build: I look how the Agora does it, adapt it to this app, and add only what it needs.

## My example is Athena

The DataPallas Agora has AI agents that work, and Athena is the best one to follow. Before I plan a file I read how she is
built, as it is today, and follow what the code calls. Under `/datapallas/_apps/flowkraft/agora/`:

- **Who she is:** `ui-startpage/src/agents-lc/athena/`, her definition and the memory she starts with; next to it, what all
  the agents share.
- **What she knows how to do:** `.skills/`, a folder per skill. Her definition lists hers.
- **The services she needs:** `docker-compose.yml`: which services are there and what each one is for. `helpers/` has a
  folder per service that is the Agora's own (its README first, where it has one).
- **How the app creates her, sends her a message and streams her answer:** `ui-startpage/src/services/letta-code/`, and the
  routes that use it in `ui-startpage/app/api/`. Much in there is for the Agora only (voice, feedback, Kilo Code). What any
  agent needs is how a conversation is opened, a message sent, and only that message's answer read.
- **How other programs talk to her:** `ui-startpage/app/api/openai/`, the OpenAI-compatible API the Agora has for each of its
  agents. Its chat pages call it, and so does Chat2DB, which is written in Python (`helpers/chat2db/py/`).
- **The chat people see:** `ui-startpage/components/chat/` and `ui-startpage/lib/chat/`.
- **Who may talk to her:** `ui-startpage/middleware.ts`.

The agents run on Letta Code, and the app talks to it through the Letta Agent SDK. Its documentation,
https://docs.letta.com/agent-sdk, says what the Agora's code does not show, for example how an agent gets tools that run
inside my app.

## The same, adapted

An example shows me how it can be done; the thinking stays mine, so I never copy it over blindly. For each part of Athena I
ask what it is there for, whether this app needs it, and what it becomes here, in my own framework (Grails, Next.js) and
for this requirement. What has no purpose in this app stays out. What the app needs and Athena does not have, I work out
myself. What usually changes:

- **What it is for.** The app can be any business app: a tool for one department, an admin area, a portal, something else.
  The agent's name, persona, role, skills and tools come from what this app does and who works with it, not from DataPallas
  and not from the last app I built.
- **What it may do.** Athena runs unrestricted, as all the Agora's agents do. That may not be the most appropriate for my
  agent, or it may be: it depends on the requirement.
- **Whom it talks with.** Athena has one conversation, shared by everyone who talks to her. That fits a team that works on
  the same things together; where each user has their own data or their own questions, the agent needs a conversation per
  user. Its memory stays one for all of them either way, and unless I switch it off, Letta Code adds to it by itself what
  it learned from the conversations ("dreaming" in the SDK's documentation): I decide whether the app wants that.
- **The app's own rules hold in the chat too.** Through the agent a user sees and changes only what they could on the
  app's pages. Who they are comes from their session, never from what is said in the chat.
- **Its services.** I check the Agora's `docker-compose.yml` for the services my agent needs, and add those to the app's own
  compose file, adapted. An agent people chat with needs two of them: Letta Code (`-lc`) and the key-proxy (`-kp`), which
  holds the AI account's key. The rest stays out until the requirement asks for it.
- **Letta Code as the Agora runs it.** The Agora's Letta Code is patched, and its server code counts on that
  (`helpers/letta-code/patches/`, the README says what each patch does). The patches are inside the image the Agora's compose
  names for `-lc`, and that image is public: naming the same one in the app's compose gives my agent the same Letta Code;
  Letta's official image does not. An agent that image does not know by name runs its commands as a user who can open
  almost nothing. When my agent is to run commands or work on files, I build the app's own image from
  `helpers/letta-code/`, with my agent on its list of users.
- **Voice, only when it is asked for.** LiveKit is the official image, not a patched one; what makes the calls work well is the
  Agora's own code around it, and I read it before I write mine. `helpers/livekit/` starts LiveKit. The voice worker
  (`helpers/voice-worker/`, the `-vw` image) hears and speaks, and gathers what the user says while earlier words are still
  being understood. The app's side (`ui-startpage/src/services/voice/`) keeps the messages in order and gives the agent all
  that wait in one turn. The worker calls the app back at the routes in `ui-startpage/app/api/voice/worker/`: with that
  worker, my app offers them too, as many of them as my case needs.
- **The Agora's extras, only when one is asked for.** The Agora does more with its agents than an app usually needs. I know
  these exist, and I read their code when the user asks for something like them; I never add one because the Agora has it.
  Under `ui-startpage/src/services/`:
  - `voice/meeting/`: meetings of the user with several agents, with minutes;
  - `voice/`: the to-do list of a call or a meeting, and several messages given to the agent at once, in one turn;
  - `agent-board/` and `agent-plans/`: the agents' Kanban boards and plans on the screen (the skills `kanban-board` and
    `plan-writing` are how the agents keep them);
  - `a2a/`: agents that write to each other;
  - `letta-code/`: the queue in front of each agent. Letta Code runs one turn at a time in a conversation, so this one I need
    as soon as two people, or two pages, can write in the same conversation.
- **Its own API.** An OpenAI-compatible API like the Agora's suits my agent too: a program in any language can call it and
  get the answer as it comes. Calling the Agora's own API from the app is something else: there Athena herself answers,
  in her one conversation, to administrators only, and only while the Agora runs. That can be just right for a tool its
  administrators use, and it is no use to people who are not administrators. I do it when the user wants the Agora's agent
  in their app, not an agent of its own.
- **Its names.** Services, containers, volumes, network aliases and ports are the app's own (`<app-id>-lc`, `<app-id>-kp`),
  never the Agora's: both run on the same machine and share the `datapallas` network. The app's service names them in
  its `depends_on`: Start starts the app's service and what it depends on, nothing else.
- **Its AI account.** I ask the user which provider and model it runs on. The key they enter themselves, the way the Agora
  does it: a screen for administrators that hands it to the key-proxy. It is never in the chat with me, in a `.env` or in
  `_custom/`.
- **The app works without it.** The pages open while the agent is still being prepared or no AI account is connected yet,
  and the chat says which of the two it is. The first Start downloads the images that are not on the machine yet before the
  app opens: I tell the user it takes longer.

All of it goes in the app's `_custom/overrides/`, the extra services too.

## On my stack

The Agora is a Next.js and TypeScript app; the app I build may not be. What I take over is how the parts work together,
written the way my framework does things.

- **Next.js (Apollo).** Of her server code and her chat, the parts this app needs carry over with few changes. The Letta Agent
  SDK needs a newer Node than the playground's image has: I take the Node version from the Agora's `Dockerfile`, and from
  its `next.config.ts` how the SDK is packed.
- **Grails (Hermes).** The SDK runs on Node, not on the JVM. So the part that talks to Letta Code is a small Node service of
  its own in the app's compose (`<app-id>-ai`), made from the Agora's server code, with an OpenAI-compatible API like the
  Agora's. My controllers call it, say who the user is, and pass its answer on to the page as it comes; the agent's tools
  call the Grails app back for the data. The AI account's key goes the same way, from the administrators' screen through
  the Grails app to this service, which writes it for the key-proxy. Only the Grails app talks to the service, never the
  browser. The chat itself is a GSP page with a little JavaScript.
- **The Linux user.** What talks to Letta Code runs as the same user as the Agora's app (its `Dockerfile`): only that one can
  read Letta Code's token and write the key-proxy's files.
- **Versions that belong together.** The SDK and Letta Code go in a pair: I take both from the Agora, as they are there today.

## When the user wants several

`ui-startpage/src/agents-lc/` shows how several agents live side by side: who does what, who leads, what they share. The skill
`agent2agent-communication` in `.skills/`, and the service behind it, show how one asks another. Each agent has its own
reason to be, with its own memory, skills and tools; one Letta Code and one key-proxy serve them all.

## Agreed first, checked last

- **In the app's `README.md`, before I build:** for each agent, who talks with it, what it is for, what it can see and what
  it can change. The user agrees on it like on the rest of the app.
- **When the app runs,** I talk to the agent in my browser as a user would: I ask what the app's own pages can confirm. Where
  users or roles see different things, I ask the same as another one of them, who must get only what they may see.
  Without an AI account it cannot answer: I say so, and check the rest.
