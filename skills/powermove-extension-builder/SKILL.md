---
name: powermove-extension-builder
description: Builds, checks, installs and tests extensions (plugins) for Powermove, the native Mac video and motion editor. Use it whenever someone wants to add or change something in the Powermove app itself - a panel, buttons, a toolbar or menu item, a keyboard command, a visual effect, transition, theme, an importer, a link to another program or AI service, a new agent in the Agent panel, or a changed built-in panel - and also when they ask whether an extension could do something, why their extension does not load or its buttons do nothing, or how to share one. Works with any coding agent that can write files and run a shell. Use it even if they only say "I wish Powermove had...". Not for editing a video inside Powermove.
---

# Powermove extension builder

Take someone from "I wish Powermove could…" to an extension that is running in their app and has been tried. Powermove loads extensions while it is open, so the whole loop takes seconds; the risk is not the building, it is promising or shipping something the app silently ignores. This skill holds those limits, found in Powermove 2.1.2 by reading its source and by testing.

## What is here

| File | Read it when |
| --- | --- |
| `scripts/powermove.py` | Always. It creates, checks, installs, reads, clicks and removes extensions. Run it with no arguments for its help |
| `assets/templates/` | Always start from one of these: `panel`, `buttons`, `command`, `effect`. All four were installed and run |
| `references/limits.md` | Before you promise anything, and before you design |
| `references/recipes.md` | When you write the code: working patterns for each kind of extension |
| `references/sharing.md` | They want to give it to others, update it, or release it on GitHub |

The app also carries its own complete types and guide for the version that is installed. Copy them next to your work and treat them as the authority on names and signatures:

```bash
python3 scripts/powermove.py docs ./powermove-api
```

`powermove-api/EXTENSIONS.md` is the official guide, `v4/builtin.ts` the types of the `api` object, `v3/EXTENSIONS.md` the shader reference. Search them instead of guessing a name: an invented method compiles and then fails in front of the person.

## The loop

### 1. Agree on what it does

You need three things: what the person wants to happen, where they want to reach it, and what it touches (the project only, or also files, programs and the internet). Take them from what was already said, and ask only for what would change the build. Then check the idea against the table below and `references/limits.md`. If part of it cannot work, say so now, and offer the nearest thing that can.

### 2. Choose the lightest way

| They want | Build | Template |
| --- | --- | --- |
| A setting, layout, theme or shortcut changed once | No extension. `powermove.py run` with `pm.layout`, `pm.theme`, `pm.keymap`, `pm.workspace` | none |
| A tool with fields, lists or results | A panel: `view()` | `panel` |
| Buttons on the timeline or under the video | Native controls mounted from `activate` | `buttons` |
| One action from the palette, a key or a right-click | `commands.register`, `menus.contribute` | `command` |
| A look, a transition, a generated layer | GLSL through `effects`, `transitions` or `layers.register` | `effect` |
| Something Claude or Codex should do in one press | A command that runs `agent.ask` with a prompt | `command` |
| Another program or service linked in | A panel with `shell.exec` or `net.fetch` | `panel` |
| A built-in panel that behaves differently | A fork, only when nothing above can do it: every app update then has to be merged into it | see recipes |

### 3. Write it

```bash
python3 scripts/powermove.py new panel clip-notes "Clip Notes" ./extensions
```

Give the folder a short id. It is permanent: it names the folder, the saved settings and the panel. Fill in the description and README the template leaves open, then change the code. A few things decide whether it feels like part of the app:

- **Every edit is one Undo step.** Send all the commands of one action in one `host.apply(label, commands)`, with a label a person would recognise in the Edit menu.
- **Use the app's own controls and colours** (`powermove/components`, `token("colors.secondary")`), so it follows the theme and every size. Hard-coded colours look foreign at once.
- **Say what happened.** Every action ends in a short result or a plain error in the panel. An extension that fails without a word cannot be told from one that is broken.
- **Clean up.** `events.on`, `register` and `contribute` return a function that undoes them. Powermove clears most of it when the extension stops; timers, programs you started and mounted controls are yours.

### 4. Check and install

```bash
python3 scripts/powermove.py check ./extensions/clip-notes
```
```bash
python3 scripts/powermove.py install ./extensions/clip-notes
```

`check` works on any computer. `install` needs the Mac with Powermove open and a project open; it checks first, then Powermove compiles the code, starts it once in a test run, and loads it into every window. If anything fails, nothing changes and the error says what to fix. Installing again replaces the running version.

A person without a terminal can install by hand: Extensions window, **Made by You**, then drop the folder in.

### 5. Try it, really

"ok" from `install` means it loaded, not that it works. Use it as the person will:

```bash
python3 scripts/powermove.py panel clip-notes
```
```bash
python3 scripts/powermove.py click clip-notes "Add Note"
```

`panel` prints the words and controls the panel shows now; `click` presses one and prints the result. Then confirm the outcome in the project, for example with `powermove.py run "return await pm.layers.list();"`. Test in a spare project, never in someone's real film. A change made by `run` exists only while that command runs, so an extension cannot see it afterwards. When you need a case to test on, make it with `run "…" --commit`, which is one Undo step, and take it back when you are done. If you moved the playhead, put it back.

`capture` saves a picture, with two catches: native buttons are missing from it, and while the window is hidden it can return an old or dotted picture. Believe `panel` over `capture`. Clicks on mounted buttons, menus, shortcuts and drags cannot be tested from here, so ask the person to try those and say plainly that you have not.

### 6. Hand it over

Tell the person what it does, where to find it, what you tried and what you could not try, and how to undo: **Undo Extension Change** in the command palette, or `powermove.py remove <id>`.

## Mistakes that look like success

Each of these passes every check and then does nothing. They cost the most time.

1. **Buttons in a slot.** `slots.contribute` draws your component, and in 2.1.2 every click on it is dropped. Use slots for things to look at; mount native controls for things to press.
2. **Waiting inside `activate`.** It must finish within 10 seconds, and files, programs, storage and the network may not answer yet in the test run. Start the work without `await` and report when it is ready.
3. **An empty box docked beside the panels.** Every new extension gets a panel, shown just after it starts. One with nothing to show closes it two seconds later, as the templates do; closing at once is too early.
4. **Long programs.** One `shell.exec` call ends after 5 minutes at most. Start longer work in the background and watch a file (recipes).
5. **Web habits.** There is no `document`, `window`, `localStorage`, npm package, Node or CSS file. Text goes in `<text>` as one string, and styles are objects.
6. **Two shapes of answer.** `host.query` gives `{ ok, value }` in some places and the value itself in others. Read `answer?.value ?? answer`.

## Trust

An extension installed from a folder runs with everything the app can do. So read any extension you did not write before you install it, never put a key or password in the source (recipes shows where one goes), send project content to an outside service only when the person asked for exactly that, and list in the README every program it runs and every address it contacts.

## When the app is newer than 2.1.2

Run `powermove.py docs` and trust what it says over these notes. The limits marked as bugs in `references/limits.md` may be fixed; test one before you design around it.
