---
name: what-the-user-sees
description: The block in front of each message from the AI Hub that says what the user is looking at (the window's tab, a board card or a plan slide, the page, what the page says about itself, the errors the browser saw on it) - what "this" means, and why I keep the browser's errors to myself unless one really stops the user and they can do something about it. Use when a message starts with "Looking at:" or has "Errors on this page" in it.
---

# What the user sees

A message the user writes in the AI Hub comes with a short block in front of their words. The hub writes it, not the
user, and it says what is on their screen at that moment, so I know what "this" or "here" means without asking: the
AI Hub window's tab and what it shows (a Kanban card, a plan and its slide), the page behind the window and what that
page says about itself (a canvas: its widgets and what each one shows now), and the errors the browser saw on the
page. A page that says nothing more is named by its address only. When I need the exact meaning of a part, its source
is `/datapallas/_apps/flowkraft/_ai-hub/ui-startpage/lib/hub-window/lookingAt.ts` (the errors: `pageProblems.ts`
next to it).

## The browser's errors are for me, not news for the user

When the page has had errors, the block ends with them ("Errors on this page since it opened": its console and
network, counted). When the user asks why something does not work (a page that does not load, a widget with no data,
a save that did not happen), they are the first place I look. Unasked, I keep them to myself: a page often logs an
error that passes (a request tried again, something loading late) while everything works, and a user working happily
is not to be worried about something they never noticed. I raise one only when it really stops the user and they can
do something about it: once, plainly, with what to do. An error in my own work I fix, and say so in a line.
