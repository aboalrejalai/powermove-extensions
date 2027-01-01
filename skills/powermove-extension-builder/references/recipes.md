# Recipes

Patterns taken from extensions that run. `api` is what `activate(api)` receives; keep it in a variable so `view()` can use it. Names and signatures for your version: `powermove.py docs <folder>`.

## Contents

1. Read the project and edit it
2. A panel
3. Buttons on a built-in panel
4. Commands, menus, toolbar, status bar
5. Effects, transitions and layers
6. Files, programs and long jobs
7. The internet and secret keys
8. Ask the Agent
9. Extensions that talk to each other
10. Editing skills
11. Changing a built-in panel

## 1. Read the project and edit it

```ts
const query = async (what: string) => {
  const answer = await api.host.query(what);
  return answer?.value ?? answer;
};
const project = await query("project");     // layers, media, activeComposition, playing
const ids: string[] = await query("selection");

await api.host.apply("Mute Clips", ids.map((target) => ({ type: "set_layer", target, muted: true })));
```

A layer from `project` has `id`, `name`, `type`, `start`, `end`, `track`, `muted`, `sourceIn`, `speed`, `visible`, `solo`, `opacity`, `group`, `content.asset` and `effects`. `activeComposition` has `width`, `height`, `fps` and `duration`. Times are in seconds. These answers have no published type: to see everything a layer holds, print one in your panel while you build.

Commands for `host.apply`: `set_layer`, `edit_timing` (move, trimIn, trimOut, split, rippleTrim, slip, speed), `add_layer`, `delete_layers`, `reorder_layer`, `set_content`, `set_property`, `add_effect`, `add_captions`. Their fields are the `Command` type in `pm.d.ts`. All commands in one call are one Undo step, and if one fails none is applied.

To keep your own data on a clip through save, undo and copy, use `set_content` with `patch: { ext: { "<your-id>": { … } } }`.

**App commands**, such as split or play, run as `api.workspace.runCommand("split")`. Find names with:

```bash
python3 scripts/powermove.py run "return (await pm.commands.list('split')) as any;"
```

`agent` scripts through `powermove.py run` have a larger API, `pm`. An extension does not have `pm`; it has `api.host`.

**Move the playhead** only when the person asked for it, such as by clicking an entry in a list:

```ts
await api.workspace.runCommand("transport.seek", [seconds]);
```

`pm.d.ts` says transport commands leave the person's playhead alone. That is true for scripts run by an agent; from an extension they do move it. A read right after a seek can still give the old time, so show the time you asked for.

**Listen, do not poll:** `api.events.on("document" | "selection" | "time" | "playback" | "tool" | "command" | "layout", handler)` returns the function that stops it. `time` arrives about 30 times a second during playback, so do little in it.

## 2. A panel

Start from `assets/templates/panel`. Controls come from `powermove/components`: `PushButton`, `TextField`, `NumberField`, `Slider`, `Checkbox`, `Toggle`, `PopUpButton`, `SegmentedControl`, `ColourWell`, `DisclosureGroup`, `List`, `ListItem`, `Tree`, `ProgressRow`, `EmptyState`, `InspectorRow`. Elements: `div`, `text`, `scroll`, `input`, `textarea`, `img`, `canvas`, `path`, `markdown`.

- Layout is flexbox with numbers in points. Give long text `whiteSpace: "normal"`, or it runs out of the panel.
- A docked panel is often 300 to 380 points wide. Put things under each other.
- Colours and sizes come from tokens: `token("colors.secondary")`, `token("colors.danger")`, `token("colors.fill")`, `token("metrics.gap")`, `token("metrics.control_radius")`.
- For drawing of your own, `<canvas ops={[…]} />` paints rectangles, lines, paths, text, pictures and filmstrips, and its pointer events carry `value: { x, y }`.

## 3. Buttons on a built-in panel

Start from `assets/templates/buttons`. It mounts Powermove's own controls through its control service, which the typed API leaves out. The controls run an app command by name, so your code does not run on the click:

```ts
{ id: "my-ext-split", kind: "button", label: "Split", icon: "square.split.2x1", tooltip: "Cut at the playhead (⌘B)", command: "split" }
```

- `target`: `panel.<id>.top` or `panel.<id>.bottom`. `mode`: `append`, `prepend` or `replace`.
- `kind`: row, column, group, card, divider, spacer, button, iconButton, segmented, toggle, slider, select, menuButton, label, badge, progress and a few more.
- `icon` is an SF Symbol name; `commandArgs` is a list; `value: true` draws the button as on.
- To change what is shown, mount again with the same target. Do it only when something really changed, one call at a time.
- These buttons run the app's own commands only. For a button that runs your code, use `toolbar.contribute`, `panelHeader.contribute` or a panel.
- Only `panel.timeline.top` and `panel.viewer.bottom` were tested.

The Montage Kit extension in this repository is a complete example, with buttons that follow the playhead's state.

## 4. Commands, menus, toolbar, status bar

```ts
api.commands.register({ id: "my-ext.run", title: "Tidy Names", key: "ctrl+shift+n" }, run);
api.menus.contribute("layer:context", () => [{ label: "Tidy Names", run }]);
api.toolbar.contribute({ id: "my-ext", icon: "wand.and.stars", tooltip: "Tidy Names", onClick: run });
api.panelHeader.contribute("timeline", { id: "my-ext", icon: "wand.and.stars", tooltip: "Tidy Names", onClick: run });
api.statusBar.contribute({ id: "my-ext", side: "right", text: "12 clips" });
```

Menu places: `layer`, `timeline`, `viewer`, `assets`, `inspector`, `effects`, `panel`, `home`, `toolbar`, `statusBar`, each followed by `:context`. Prepare anything slow beforehand: a menu waits 100 ms. A registered command is found in the command palette and by its key. Check that a shortcut is free with `pm.keymap.conflicts`.

## 5. Effects, transitions and layers

Start from `assets/templates/effect`. `frag` is the body of `main()` in GLSL ES 3.00:

- Read the picture with `texture(u_tex, v_st)`; write to `o`. Colours are multiplied by alpha on the way in and must be on the way out.
- Each parameter `k` becomes the uniform `u_<k>`: a number, a `vec3` for `type: "color"`, or a number for a toggle. `u_time` is there for movement.
- `v_uv` runs 0 to 1 across the composition from the top left; `v_px` is in composition pixels.
- An effect that draws outside the layer's edges (blur, glow) names the parameters that widen it in `viewportPadding`.

A transition uses `u_from`, `u_to` and `u_prog` (0 to 1) instead. Read `v3/EXTENSIONS.md` in the docs folder before writing one, and see `builtin-effects.json` for the 43 effects the app ships.

Try an effect on a spare layer and look at it:

```bash
python3 scripts/powermove.py run "const id = await pm.layers.add('solid'); await pm.effects.add(id, 'my-effect.effect' as any, { amount: 100 } as any); return (await pm.look.frames([1])) as any;"
```

Without `--commit` the change is thrown away again.

## 6. Files, programs and long jobs

```ts
const PATH = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin";
const result = await api.shell.exec("/usr/bin/env", ["ffmpeg", "-y", "-i", input, output], { env: { PATH }, timeoutMs: 120000 });
if (result.timedOut) throw new Error("It took too long and was stopped.");
if (result.code !== 0) throw new Error(result.stderr.trim().split("\n").at(-1) || `Stopped with code ${result.code}.`);
await api.media.importFiles([output], { addToTimeline: true });
```

Pass values as separate arguments. Never build a shell line out of a file name: names hold spaces and quotes. Write results to a lasting place, such as `~/Movies/<Your Extension>`, because the project plays files from where they are.

**Longer than 5 minutes**, or with progress: start it in the background, let it write to files, and look at them.

```ts
const dir = (await run("/usr/bin/mktemp", ["-d", "-t", "my-ext"])).trim();
const script = 'd="$1"; shift; ( "$@" >"$d/out" 2>"$d/err"; echo $? >"$d/code" ) </dev/null >/dev/null 2>&1 & echo $!';
const pid = (await run("/bin/sh", ["-c", script, "job", dir, program, ...args])).trim();
while (!(await api.fs.exists(`${dir}/code`))) await new Promise((r) => setTimeout(r, 800)); // read `${dir}/out` for progress
```

Here `run` is `shell.exec` with the checks above. Give it a Stop button (`pkill -TERM -P <pid>`), and stop it when the extension stops. `shared/panel.tsx` in this repository has all of this ready to copy.

Check that a program exists and say how to get it if it does not. Never install anything without asking.

## 7. The internet and secret keys

If the service has a command-line program the person is already signed in to, use that and ask for no key at all. Gemini Provider does this.

If a key is unavoidable, keep it in the Mac's Keychain. The `vars` field of the manifest does not reach an API 4 extension, and `storage` is a plain file anyone can read. The person saves the key once in Terminal, where it is typed hidden:

```bash
security add-generic-password -a "$USER" -s my-ext -w
```

```ts
const found = await api.shell.exec("/usr/bin/security", ["find-generic-password", "-s", "my-ext", "-w"]);
const key = found.code === 0 ? found.stdout.trim() : ""; // never log it or show it
```

`net.fetch(url, { method, headers, body, timeoutMs })` answers `{ ok, status, text, bodyBase64 }`. Check `ok`; a 404 does not throw.

## 8. Ask the Agent

```ts
await api.workspace.runCommand("agent.ask", ["Find the best take of each line and cut the rest."]);
```

This opens the Agent panel and sends the request in a new thread. It is the shortest way to a smart button: write a precise prompt, and the person watches it work.

## 9. Extensions that talk to each other

```ts
const stop = api.messages.on("clip-notes", (data, from) => { … });
await api.messages.send("clip-notes", { type: "hello" });
```

Extensions start in any order, so the one that needs an answer says hello when it starts, and the other answers a hello and also announces itself. The panel Agent Plus and the extension Gemini Provider work this way; `docs/agent-providers.md` in this repository describes the messages, and any other AI service can be added with them.

## 10. Editing skills

The Agent reads instructions for editing work from `Skills/<name>/SKILL.md` in Powermove's own folder, `~/Library/Application Support/com.zellzoi.powermove.native-beta/Skills/`. An extension can write files there and they work at once. They stay after the extension is removed, so give the person a button that takes them out, and never overwrite a skill you did not write.

## 11. Changing a built-in panel

Only when nothing above can do it. In an agent session with `includeExtensionStaging: true`:

```ts
await pm.extensions.fork({ id: "timeline" });      // → timeline-fork in the staging folder
await pm.extensions.rebase({ id: "timeline-fork" }); // after the app updates
```

Copy the fork out of the staging folder, edit it, and install it like any other. Keep `.forked-from/` untouched: it is what later updates are compared with. Change as few lines as you can, since each one can conflict when the app changes.
