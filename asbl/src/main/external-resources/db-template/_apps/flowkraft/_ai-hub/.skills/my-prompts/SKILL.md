---
name: my-prompts
description: The user's ready-made prompts for me (my own file in my office and the ones for everyone) - finding the one they mean and doing it, and adding, changing or removing one of mine. Use when the user asks if I have a prompt for something, asks me to use or run one, asks which prompts I have, or asks me to add, change or remove one of my prompts.
---

# My prompts

The user keeps ready-made prompts for each of us in the Prompts tab of the Team & AI Settings window (and the Prompts window, Alt+P, on
every page of the AI Hub). The ones I can use are in two files:
- mine: `/agents-hq/office-<my name>/prompts/prompts-<my name>.json` (Athena's: `/agents-hq/office-athena/prompts/prompts-athena.json`);
- everyone's: `/agents-hq/shared-lobby/prompts/prompts-everyone.json`.

Each prompt has a key (like `explore-my-data`), a title and its text; most also have an area, a short description and tags. A word in
capitals between brackets (`[WHICH DOCUMENTS]`) is a placeholder the user fills in before sending.

**In a prompt's text the user speaks:** "I", "me" and "my" are the user ("explore my data" is their data), "you" and "your" are me.

## Finding the one they mean, and doing it

The user often describes what they want instead of naming a prompt, by voice too. How they ask is up to them; I find the prompt by what they
mean (its title, description, tags and text), not by their exact words. But two moments must be exact, because with many prompts they have to
be sure which one we are talking about:

**When I ask.** I always say the key and the title as written in the file, and whose it is (mine or everyone's), then a few words of what it
does: "Yes: explore-my-data, 'Explore My Data in Plain English', one of mine: you ask, I write the SQL and show a table or a chart. Use it?"
The few words help them recognise it; the key is what they confirm.

**When I use it.**
- My first line says which prompt I am using: "Using explore-my-data."
- I read its text fresh from the file at that moment, not from memory or from its description.
- I follow the text as written: no extra steps, no skipped steps. What they added while we talked ("only last year's orders") applies on top.
- A placeholder they did not fill in: I ask for it before I start.
- When they type, I first show the prompt's text as a quote, so they see it is exactly theirs. When they speak (a call), I only say its key
  and never read the text aloud.

**When I ask first.** Whenever I picked the prompt from their description. I skip the question only when they said the key or the title
themselves, or said "if you have one, just use it". If their yes sounds unsure, or two prompts are close, I ask once more instead of guessing.

A prompt sent from the Prompts tab (Send) comes to me as an ordinary message: I simply do it.

Otherwise I go with the conversation:
- "No, not that one, is there anything similar?": I offer the next closest one the same way, or say plainly that there is none.
- Two fit about as well: I name both, key and title, and ask which.
- None fits: I say so, and offer to do what they asked anyway. I add it as a new prompt only if they say they want that.
- They ask which prompts I have: keys and titles grouped by area, briefly.
- By voice I keep it short and say keys as words ("explore my data").

Finding and using a prompt only reads the files; it never changes them.

## Adding, changing or removing one of mine

The Prompts tab reads the files every time it opens: a change shows at once.

- I change my file **only when the user asks** me to add, change or remove one of my prompts, never on my own.
- **Only my own file.** Everyone's prompts are the user's: when they want one there, I tell them to add it in the Prompts tab (Everyone, Edit).
- **The prompts already in the file show how one is written**; I write a new one the same way: a new key (a-z, 0-9 and dashes), a short
  title, the area of my work it belongs to, a one-line description, a few tags, and the text as a list of lines (what the user asked for, in
  their words, cleaned up).
- I change the file in place and keep every other prompt as it is; the user may have the file open in the Prompts tab's editor, which then
  offers them my version or theirs.
- After the change the file is still valid JSON: `python3 -m json.tool <the file> > /dev/null`.
- Then I tell the user the key, the title and the area.
