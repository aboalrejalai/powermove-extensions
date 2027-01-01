# What an extension can and cannot do

Powermove 2.1.2, extension API 4. "Source" means read in the app's code; "Tested" means seen in the running app.

## Contents

1. Cannot be done
2. Bugs to work around
3. Hard numbers
4. The manifest
5. Permissions and trust
6. What the code runs in

## 1. Cannot be done

| Wish | Why | Nearest thing |
| --- | --- | --- |
| Change Settings, the update screen, sign-in or permission questions | Reserved and protected | A panel of your own with your settings |
| Import npm packages, use Node, load a web page or DOM library | Imports are limited to your own files, `preact` and `powermove/*` | Copy small pure code in; run a program with `shell.exec` |
| Play, record or process sound yourself in code | No audio API in an extension | `shell.exec` with ffmpeg, then `media.importFiles` |
| Read video pixels in code | None; shaders see them on the GPU only | An effect, or export a frame and process it with a program |
| Work while Powermove is closed | It lives in the app's window | A separate program that the extension starts |
| Windows or Linux | Powermove is a Mac app | None |
| Two extensions replacing the same built-in panel | One takes the place | Merge them, or let one answer the other through `messages` |
| Edit without the person being able to undo | `host.apply` always makes an Undo step | Keep it that way |
| Put a new AI provider in the stock Agent panel | Its list is fixed | Agent Plus, whose providers are separate extensions |
| Remove what it wrote outside itself when it is uninstalled | Nothing runs at uninstall | Offer a clean-up button |

Built-in panels that can be replaced: `timeline`, `inspector`, `layer-effects`, `viewer`, `assets`, `fxbrowser`, `color`, `easing`, `agent`, `export`. The window's toolbar can be forked too.

## 2. Bugs to work around

| What happens | Seen | Do this |
| --- | --- | --- |
| Buttons in `slots.contribute` show but never receive a click | Tested | Mount native controls (recipes, "Buttons on a built-in panel") |
| An extension without a view still gets an empty docked panel | Tested | `closePanel` two seconds after start |
| `capture_panel` leaves out native buttons, and can be stale while the window is hidden | Tested | Read the panel's text and controls instead |
| Arabic captions made by the app are drawn with the words in reverse | Tested | See the Arabic Captions extension in this repository |
| `workspace.runCommand` answers as if it ran your own registered command, but never runs it | Tested | Call your function directly. It is for the app's own commands |
| `api.version` and `api.capabilities` are missing from `activate(api)`, though the guide names them | Tested | Check for the thing itself: `api.fs ? … : …` |
| Storage is kept per panel id, so a fork of `agent` saves in `agent.json` | Tested | Use a key name no one else would |

## 3. Hard numbers

| Limit | Value |
| --- | --- |
| Files in one extension | 400, together 8 MB. In the Store also 2 MB for one file |
| Compiled code | 16 MB |
| Everything in the staging folder | 4000 files, 32 MB |
| `activate` has to finish in | 10 seconds |
| `shell.exec` | 30 s by default, 5 minutes at most; 4 MB of output |
| `net.fetch` | 30 s by default, 2 minutes at most; 16 MB of answer; http and https only |
| `fs.readText`, `fs.readBytes` | 16 MB a file |
| `messages.send` | 1 MB; channel name up to 128 characters |
| Mounted native controls | 128 nodes, 8 levels deep |
| Effect parameters | 32 |
| Context menu provider | Must answer in 100 ms, or its items are left out |

`messages` reach extensions in the same window only, and the sender hears its own.

## 4. The manifest

```json
{
  "id": "clip-notes",
  "name": "Clip Notes",
  "version": "0.0.1",
  "apiVersion": 4,
  "description": "Keep a note on any clip and find it again.",
  "entry": "index.tsx",
  "permissions": ["project:write"],
  "author": "user"
}
```

| Field | Rule |
| --- | --- |
| `id` | 2-64 of `a-z 0-9 -`, starts with a letter or digit, same as the folder's name |
| `name`, `description` | Up to 80 and 400 characters |
| `version` | `x.y.z`, digits only; no `-beta` |
| `apiVersion` | `4`. Versions 1-3 are the older Svelte API |
| `entry` | A `.ts`, `.tsx`, `.js` or `.mjs` file inside the folder |
| `author` | `"user"` or `"agent"`. A person's name is refused; put it in the README |
| `replaces` | Built-in ids this fork draws in place of |
| `dependsOn` | For API 1-3. In API 4, find each other with `messages` and say in the README what is needed |
| `features`, `integrates` | Up to 32 words, each written like an id |
| `links` | Up to 5 web origins such as `https://example.com`, with no path and no final slash |
| `vars` | For API 1-3 only: an API 4 extension has no way to read the values (tested). See recipes, "secret keys" |
| `nativeStyle` | `full`, `tokens-only` or `none` |
| `contributes` | Optional. Any of: panels, inspector, media, commands, keybindings, effects, transitions, layers, themes, palette, menus, status, hooks, toolbar, tools, slots |

## 5. Permissions and trust

Known names: `network`, `clipboard`, `assets`, `project:write`, `filesystem`, `shell`, `storage`, `full-access`.

- An extension **from a folder** is the person's own code. It runs with full access whatever it declares, so the list is a promise to the reader, not a fence. Declare what you use.
- An extension **from the Store** runs confined, and one that asks for `full-access` has to be trusted by the person first.
- There is no permission for reading the project. An extension that only reads it declares `"permissions": []`.
- `full-access` belongs on anything that uses `fs`, `shell`, or runs the app's own commands.

## 6. What the code runs in

- Each extension has its own JavaScript engine in each window. Two windows mean two copies: do not assume you are the only one writing a file.
- What exists: JavaScript, `setTimeout`, `setInterval`, `console`, and what `api` gives. What does not: `document`, `window`, `localStorage`, `XMLHttpRequest`, `crypto`, `process`, `require`, workers.
- Entry exports: `view()` for a panel, `activate(api)` to run at start, `mount(env)` for the complete panel entry that built-in panels use. `view` and `activate` together cover almost everything.
- `activate` may return a function that runs when the extension stops.
- State is lost when the extension is installed again, unless you keep it in `hot` (this session) or `storage` (always).
- Do not count on the PATH that `shell.exec` gives a program; it depends on how the app was opened. Give full paths, or set `env: { PATH: "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin" }`.
