---
name: manual-test
description: >-
  USE WHEN the user asks how to test or try a change by hand ("how do I test
  this", "step-by-step guide on manual testing", "what should I check in the
  dev window"), or types /manual-test. Claude checks what it can itself, makes
  every test fixture, builds and starts the dev window with the files and
  conversations to test already open, and writes a guide in which the user
  only looks and clicks; Claude makes the changes the guide asks for on
  request, and closes the window and removes the fixtures when the user is
  done. Not after every change on its own.
argument-hint: "[what to test, e.g. P93]"
---

# manual-test: a guide where the user only looks and clicks

Some of HITM can only be checked by a person: a hover card, a colour, a panel
redrawn, how long something takes to show. This skill hands the user those
checks and nothing else. Claude does all the preparation: the user never
creates a file, edits one, or types a command Claude could have run.

What to test: the arguments if any (a plan item such as `P93`, a feature), else
the change this conversation just made.

## 1. Know what it should do

- Read the change: `git diff` and `git status --short`, or the commit that
  made it.
- Read what it should do: the plan item in PLAN.md and the DESIGN.md section it
  links, with the ADRs that section cites. The guide checks those claims, not
  the code's own idea of itself.
- List the claims: each thing the user would otherwise take on trust, with the
  cases the code treats differently (a retired word and a term, an open entry,
  a file git ignores, the first time and the next).

## 2. Check what you can yourself, first

Run the checks, and fix what fails before going on:

`npm run typecheck`, `npm test`, `npm run build`.

Anything a command, a test or a script can show, show it yourself: a request
the terms server answers, what `terms where` counts, what git ignores. The
guide then says it passed; it does not ask the user to run it. Only what needs
eyes or hands goes in the guide.

## 3. Prepare the test data

The dev window opens this repository (through `.vscode/dev.code-workspace`),
so the repository is the test project.

- **Real data first.** Point at what the repository already has, with exact
  names: a term and its words (`terms`), where they appear (`terms where N`),
  the declarations, files and lines that hold them (grep). Confirm each one
  exists before you name it; never name one from memory.
- **A fixture for each case the real data lacks.** Write it yourself, in a new
  file with an obvious scratch name (`src/p93-scratch.ts`), with a comment
  saying it is scratch. Include a negative case: something that must not show
  (a file in `dist/`, which git ignores and the build keeps).
- **Do not change real state for a fixture**: no new entries in
  `.claude/terms.json`, no ledger rows, no edits to tracked files. When a case
  cannot be shown without one, ask the user first, and restore it when done.
- **Conversations to test in**: a past session of this project where the case
  shows (a reply with the word to hover), found in its transcript,
  `~/.claude/projects/<the project's folder, / as ->/<session id>.jsonl`, with
  the `uuid` of the message. It opens read-only, so no turn is spent. When no
  session shows the case, the guide says to send a message, and which.

## 4. Treat the preparation as a review

Making a fixture means asking how it reaches the code: from the editor, from
disk outside the editor (Claude, git, a build), at start-up, after a change.
When one reaches it by a path the code does not handle (P93's code names
stayed stale after a change made outside the editor), that is a bug: fix it,
run the checks again, and say so in the reply before the guide. Do not hand
over a guide for code you know is wrong.

## 5. Start the window with the tabs open

Write `.claude/manual-test.json` (git ignores it): the files to open, each at
the line and column where a step starts, the first one in front; and the
sessions, each at its message.

```json
{
  "files": [{ "path": "DESIGN.md", "line": 413, "column": 3 }, "src/p93-scratch.ts"],
  "sessions": [{ "id": "92549658-4b89-4251-a261-a53bf485428c", "message": "<uuid>" }]
}
```

Paths are relative to the project. Open what a check needs warm, too: a `.ts`
file so TypeScript's server loads the project, a file in `dist/` so a server
sees it at all. A development build of HITM opens these in the window, and
reloads the window whenever the file changes.

Then `npm run build`, and look at `.claude/manual-test.window`:

- It names a running process (`ps -p <pid> -o comm=` prints a `Code Helper
  (Plugin)`): a window is open. Writing the setup reloaded it with the new
  build and these tabs; there is nothing to start.
- Otherwise start one:
  `code --new-window --extensionDevelopmentPath=<project> <project>/.vscode/dev.code-workspace`.
  The workspace file gives the window the project as its folder, which VS Code
  refuses a plain folder while another window has it open. Wait until
  `.claude/manual-test.window` names a running process (up to a minute).

Do not use `kill`, not even `kill -0`, to check a process: `ps -p` reads it.
You cannot see the window: the guide asks the user to say if a tab is missing.

## 6. Write the guide

In the reply, not in a file. Open with the test data: the real names it uses
and the fixtures you made, by full path; then the window: that it is open, the
tabs in it in order, and that F5 is not needed.

- **Numbered sections, one claim each**, with a heading that states the claim.
  Steps say where to go and what to do; each ends with **Expected:** and the
  exact names, colours, order or text to see. Cover the editor and every page
  that shows the same thing (the conversation panel, a side discussion, the
  Lists sidebar, the outline), since each draws its own.
- **First-time behaviour**, said as expected, not as a failure: a first hover
  before a server answers, a card that fills in a moment later.
- **Steps you perform.** When a change from outside the editor is a path worth
  testing, the step says: tell me "rename now". Name the phrase exactly.
- **If something is off**: each likely symptom and what it points to, and where
  to look (Output → HITM terms; Developer: Open Webview Developer Tools on a
  panel).
- Commands, if any, as labelled ```bash blocks, one command each.

Do not tell the user to clean up: say you will close the window and delete the
fixtures when they are done.

## 7. During the test

On the phrase a step names, make the change, then say what to look for now and
what it means if it does not show. When the user reports a failure, find the
cause before changing anything; fix it, run the checks, then `npm run build`
and write the setup again: the window reloads with the fix and the same tabs.
Say which sections to repeat.

## 8. When the user is done

- Write `{"close": true}` to `.claude/manual-test.json`: the window closes.
  Wait until the process `.claude/manual-test.window` named is gone.
- Delete the setup file and every fixture by its literal path, written out in
  full, and restore anything you were allowed to change. Show
  `git status --short`.
- Ask how it went, if the user has not said. Never assume it passed.
- Offer the commit only once the user says it worked; fixtures are never in it.
