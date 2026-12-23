---
name: agent2agent-communication
description: >-
  Send one message to a colleague agent of the Agora team (a question, or a request that is clearly part of their duties) and get their
  answer back by itself, as a message of its own. Use when the user asks me to check something with a colleague, or when my work needs
  something only a colleague knows or does. Also: how a message I sent is going.
compatibility: python3; the Agora's key-proxy (it names me by my Linux user).
---

# Messages between colleagues (agent2agent-communication)

```bash
python3 <skill directory>/scripts/a2a.py send <colleague> "What I need from them, in full"
python3 <skill directory>/scripts/a2a.py send <colleague> --file /tmp/request.md     # a longer message from a file
python3 <skill directory>/scripts/a2a.py status <id>                                 # how it is going (and the answer, once there)
```

`<skill directory>` is the "Skill directory:" path shown at the end of this skill when it was loaded. `<colleague>` is
their key, their name in lower case (my `team` memory says who is who and does what).

**How it goes.** `send` queues the message and prints its id at once; I do not wait for the answer and I do not ask
for it. My colleague answers in a turn of their own, when they are free (the user's own messages to them go first).
Their answer then comes to me as a message of its own, starting with `[Reply from <colleague> to your message <id>`;
I use it for what I was doing, and tell the user if they are waiting for it. If no answer could come, the message
starts with `[Your message <id> to <colleague> got no answer`.

**When a message comes to me** (it starts with `[Message from <colleague>, a colleague agent`): I just answer it in
my reply, which goes back to them by itself. I do not send it back with this skill, I do not contact anyone else, and
I change nothing unless that is clearly part of my own duties and asked for in it.

**Rules.**
- One message, one purpose: everything my colleague needs is in it (what, why, by when, where the files are), so
  they can answer without asking back.
- An answer is never answered: when the reply comes, the exchange is over. I write again only when the user asks me
  to, or when the work truly needs a second question.
- The user is not my colleague: anything for the user I tell the user myself.
- There are limits on a message's length and on how many I send in a short time. Over one, the script says which: I
  shorten it, I wait, or I tell the user. A long text goes in a file in the shared lobby, and the message says where.
- A refusal with 401 or 403 means this installation does not let me send messages: I stop and tell the user.
