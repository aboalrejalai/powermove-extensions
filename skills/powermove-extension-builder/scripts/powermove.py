#!/usr/bin/env python3
"""Check, install and look at Powermove extensions from any agent or terminal.

  powermove.py new <panel|buttons|command|effect> <id> "<Name>" [parent-folder]
  powermove.py check <folder>...          Offline: manifest, files, common mistakes
  powermove.py install <folder>...        Check, then publish into the running app
  powermove.py remove <id>...             Uninstall; Powermove keeps an undo
  powermove.py list                       What is installed and whether it runs
  powermove.py panel <panel-id>           The words and controls the panel shows now
  powermove.py click <panel-id> "<label>" Press one of its buttons, then read it again
  powermove.py capture <panel-id> <out.png>
  powermove.py run "<script>" [--commit]  Run a pm script; prints what it returns
  powermove.py help [topic]               The app's own help for the pm API
  powermove.py docs <folder>              Copy this version's extension types and guide

`check` and `new` work anywhere. The rest need a Mac with Powermove installed and
a project open. Python 3.9+, no packages.
"""
import base64, json, os, queue, re, shutil, subprocess, sys, threading, time
from pathlib import Path

APPS = ["/Applications/Powermove.app", str(Path.home() / "Applications/Powermove.app")]
BINARY = "Contents/MacOS/Powermove"
TEMPLATES = Path(__file__).resolve().parent.parent / "assets/templates"
ID = re.compile(r"^[a-z0-9][a-z0-9-]{1,63}$")
PERMISSIONS = {"network", "clipboard", "assets", "project:write", "full-access", "filesystem", "shell", "storage"}
BUILT_IN = {"timeline", "inspector", "layer-effects", "viewer", "assets", "fxbrowser", "color", "easing", "agent", "export",
            "settings", "toolbar", "status-bar", "panel-header"}
MODULES = {"preact", "preact/hooks"} | {f"powermove/{m}" for m in
           "hooks ui runtime protocol host-api components memo renderer builtin".split()}
SECRETS = re.compile(r"\bsk-(?:ant-)?[\w-]{16,}|\bAKIA[0-9A-Z]{16}\b|\bgh[pousr]_\w{20,}|\bgithub_pat_\w{20,}|\bAIza[\w-]{35}\b|\bxox[abpr]-[\w-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----")


def fail(message):
    sys.exit(message)


# ── Offline ─────────────────────────────────────────────────────────────────

def files_of(folder):
    return [p for p in sorted(folder.rglob("*")) if p.is_file() and ".forked-from" not in p.parts and p.name != ".DS_Store"]


def check(folder):
    """Problems stop an install; warnings are things that load and then disappoint."""
    folder, problems, warnings = Path(folder).resolve(), [], []
    try:
        m = json.loads((folder / "manifest.json").read_text())
    except (OSError, ValueError) as error:
        return None, [f"manifest.json: {error}"], []
    ident = m.get("id", "")
    if not ID.match(str(ident)): problems.append('id: 2-64 characters, a-z 0-9 and "-"')
    if ident != folder.name: problems.append(f'id is "{ident}" but the folder is "{folder.name}"; they must match')
    if ident in BUILT_IN: problems.append(f'id "{ident}" belongs to a built-in panel')
    if not str(m.get("name", "")).strip() or len(str(m.get("name"))) > 80: problems.append("name: 1-80 characters")
    if len(str(m.get("description", ""))) > 400: problems.append("description: at most 400 characters")
    if not re.match(r"^\d{1,6}\.\d{1,6}\.\d{1,6}$", str(m.get("version", ""))): problems.append("version: x.y.z")
    if m.get("apiVersion") != 4: problems.append("apiVersion: 4 (older versions are a different, Svelte-based API)")
    if m.get("author") not in (None, "user", "agent"): problems.append('author: "user" or "agent", not a name')
    unknown = set(m.get("permissions", [])) - PERMISSIONS
    if unknown: problems.append(f"permissions: unknown {sorted(unknown)}")
    if "settings" in m.get("replaces", []): problems.append("replaces: Settings cannot be replaced")
    for key in ("features", "integrates", "replaces"):
        if any(not ID.match(str(v)) for v in m.get(key, [])): problems.append(f"{key}: every item is written like an id")
    entry = str(m.get("entry", ""))
    if not entry or not (folder / entry).is_file(): problems.append(f'entry: no file "{entry}"')

    source = files_of(folder)
    if len(source) > 400: problems.append(f"{len(source)} files; at most 400")
    if sum(p.stat().st_size for p in source) > 8 << 20: problems.append("more than 8 MB of files")
    code = {p: p.read_text(errors="replace") for p in source if p.suffix in (".ts", ".tsx", ".js", ".mjs")}
    whole = "\n".join(code.values())
    for p, text in code.items():
        name = p.relative_to(folder)
        for spec in re.findall(r"""(?m)^\s*(?:import|export)\s(?:[\w*\s{},$]*?\sfrom\s*)?["']([^"'\n]+)["']""", text):
            if spec.startswith("."):
                target = (p.parent / spec).resolve()
                if folder not in target.parents: problems.append(f'{name}: "{spec}" is outside the extension folder')
            elif spec not in MODULES: problems.append(f'{name}: cannot import "{spec}"; there is no npm or Node here')
        if SECRETS.search(text): problems.append(f"{name}: looks like it holds a secret key")
        if "@ts-nocheck" not in text and not m.get("replaces"):
            for word in re.findall(r"(?<![\w.$\"'`/])(document|window|localStorage|XMLHttpRequest|process|require)\s*[.(]", text):
                warnings.append(f'{name}: "{word}" does not exist here (no DOM, no Node)')
        if re.search(r"slots\.(contribute|inspectorSection)", text) and re.search(r"on(Click|Change|Pointer\w+)=", text):
            warnings.append(f"{name}: clicks inside a slot are lost in Powermove 2.1.2; mount native controls instead (references/recipes.md)")
        if re.search(r"await\s+\w*\.?(fs|shell|storage|net)\.", text) and re.search(r"export\s+async\s+function\s+activate", text):
            warnings.append(f"{name}: do not await fs, shell, storage or net inside activate; it has 10 seconds and they may not answer yet")
    if code and not re.search(r"export\s+(?:async\s+)?(?:function|const)\s+(view|mount|activate)\b|export\s*\{[^}]*\b(view|mount|activate)\b", whole):
        problems.append("the entry must export view(), mount(env) or activate(api)")
    if re.search(r"\b(shell|fs|net)\.\w+\(", whole) and "full-access" not in m.get("permissions", []):
        warnings.append('uses files, programs or the network but does not declare "full-access"')
    if not (folder / "README.md").exists(): warnings.append("no README.md")
    return m, problems, warnings


def report(folders):
    good = True
    for folder in folders:
        m, problems, warnings = check(folder)
        print(f"{Path(folder).name} {m['version'] if m and 'version' in m else ''}: {'not ready' if problems else 'ok'}")
        for line in problems: print("  problem:", line)
        for line in dict.fromkeys(warnings): print("  warning:", line)
        good = good and not problems
    return good


def new(kind, ident, name, parent="."):
    if not (TEMPLATES / kind).is_dir(): fail(f"Templates: {', '.join(sorted(p.name for p in TEMPLATES.iterdir()))}")
    if not ID.match(ident) or ident in BUILT_IN: fail("Choose an id of 2-64 characters, a-z 0-9 and -, that no built-in panel uses")
    target = Path(parent) / ident
    if target.exists(): fail(f"{target} already exists")
    shutil.copytree(TEMPLATES / kind, target)
    for p in target.rglob("*"):
        if p.is_file(): p.write_text(p.read_text().replace("__ID__", ident).replace("__NAME__", name))
    print(target)


# ── The running app, over its own MCP server ────────────────────────────────

class Powermove:
    def __init__(self):
        app = next((a for a in APPS if (Path(a) / BINARY).exists()), None)
        if not app: fail("Powermove is not in the Applications folder")
        self.process = subprocess.Popen([f"{app}/{BINARY}", "--powermove-mcp"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                        stderr=subprocess.DEVNULL, text=True)
        self.lines, self.count, self.session = queue.Queue(), 0, False
        threading.Thread(target=lambda: [self.lines.put(line) for line in self.process.stdout] + [self.lines.put(None)], daemon=True).start()
        self.request("initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "powermove-extension-builder", "version": "1"}})
        self.write({"jsonrpc": "2.0", "method": "notifications/initialized"})

    def __enter__(self):
        return self

    def __exit__(self, *_):
        try:
            if self.session: self.call("finish_session", commit=False)
        except SystemExit: pass
        self.process.stdin.close()
        self.process.terminate()

    def write(self, message):
        self.process.stdin.write(json.dumps(message) + "\n")
        self.process.stdin.flush()

    def request(self, method, params, timeout=130):
        self.count += 1
        self.write({"jsonrpc": "2.0", "id": self.count, "method": method, "params": params})
        end = time.time() + timeout
        while True:
            try: line = self.lines.get(timeout=max(0.1, end - time.time()))
            except queue.Empty: fail("Powermove did not answer. Is it open, with a project?")
            if line is None: fail("Powermove closed the connection. Open the app and a project, then try again.")
            answer = json.loads(line)
            if answer.get("id") == self.count:
                if "error" in answer: fail(answer["error"].get("message", str(answer["error"])))
                return answer["result"]

    def content(self, tool, **arguments):
        result = self.request("tools/call", {"name": tool, "arguments": arguments})
        if result.get("isError"):
            text = "\n".join(c.get("text", "") for c in result["content"])
            try: text = json.loads(text)["error"]
            except (ValueError, KeyError, TypeError): pass
            fail(text)
        return result["content"]

    def call(self, tool, **arguments):
        text = "\n".join(c["text"] for c in self.content(tool, **arguments) if c["type"] == "text")
        try: return json.loads(text)
        except ValueError: return text

    def start(self, staging=False):
        started = self.call("start_session", prompt="Work on a Powermove extension", includeExtensionStaging=staging)
        self.session = True
        return started

    def script(self, source, seconds=60):
        return self.call("run_script", script=source, timeoutSeconds=seconds).get("value")


def publish(app, changes):
    """changes: [(id, folder or None to remove)]"""
    stage = Path(app.script("return (await pm.extensions.staging()).stagingDirectory;"))
    listed = []
    for ident, folder in changes:
        there = stage / ident
        if folder is None and not there.exists(): fail(f"{ident} is not one of your extensions")
        action = "removed" if folder is None else "updated" if there.exists() else "created"
        if there.exists(): shutil.rmtree(there)
        if folder: shutil.copytree(folder, there, ignore=shutil.ignore_patterns(".DS_Store", "node_modules", ".git"))
        listed.append({"id": ident, "action": action, "summary": f"{ident} {action}"})
    done = app.script(f"return await pm.extensions.publish({json.dumps({'extensions': listed})});", 120)
    for item in listed: print(f"{item['id']}: {item['action']}")
    wanted = {i for i, folder in changes if folder}
    for entry in done.get("health", []):
        if entry["id"] in wanted: show(entry)


def show(entry):
    states = [w.get("state", "?") + (": " + w["error"] if w.get("error") else "") for w in (entry.get("health") or {}).values()]
    print(f"  {entry['id']} {entry.get('version', '')}: {', '.join(sorted(set(states))) or 'no window has loaded it'}")


def panel(state):
    print(state.get("text") or "(no text)")
    for c in state.get("controls", []): print(f"  [{c['kind']}] {c.get('label', '')}" + (" (disabled)" if c.get("disabled") else ""))


def main(arguments):
    if not arguments or arguments[0] in ("-h", "--help"): return print(__doc__)
    command, rest = arguments[0], arguments[1:]
    if command == "new" and len(rest) in (3, 4): return new(*rest)
    if command == "check" and rest: return None if report(rest) else sys.exit(1)
    if command == "install" and rest:
        if not report(rest): sys.exit(1)
        with Powermove() as app:
            app.start(staging=True)
            return publish(app, [(Path(f).resolve().name, Path(f).resolve()) for f in rest])
    if command == "remove" and rest:
        with Powermove() as app:
            app.start(staging=True)
            return publish(app, [(ident, None) for ident in rest])
    if command == "list":
        with Powermove() as app:
            stage = Path(app.start(staging=True)["stagingDirectory"])
            for p in sorted(stage.glob("*/manifest.json")):
                m = json.loads(p.read_text())
                print(f"{m['id']} {m['version']}  {m['name']}" + (f"  (replaces {', '.join(m['replaces'])})" if m.get("replaces") else ""))
            return
    if command == "panel" and len(rest) == 1:
        with Powermove() as app:
            app.start()
            return panel(app.call("open_panel", panelId=rest[0]))
    if command == "click" and len(rest) == 2:
        with Powermove() as app:
            app.start()
            app.call("open_panel", panelId=rest[0])
            seen = app.call("get_panel_state", panelId=rest[0])
            found = next((c for c in seen["controls"] if c.get("label") == rest[1]), None)
            if not found: fail(f'No control named "{rest[1]}". There are: ' + ", ".join(c.get("label") or c["kind"] for c in seen["controls"]))
            app.call("interact_panel", panelId=rest[0], ref=found["ref"], action="click")
            time.sleep(1)
            return panel(app.call("get_panel_state", panelId=rest[0]))
    if command == "capture" and len(rest) == 2:
        with Powermove() as app:
            app.start()
            picture = next((c for c in app.content("capture_panel", panelId=rest[0]) if c["type"] == "image"), None)
            if not picture: fail("Powermove returned no picture")
            Path(rest[1]).write_bytes(base64.b64decode(picture["data"]))
            return print(rest[1])
    if command == "run" and rest:
        with Powermove() as app:
            app.start()
            print(json.dumps(app.script(rest[0]), ensure_ascii=False, indent=2))
            if "--commit" in rest:
                app.call("finish_session", commit=True)
                app.session = False
            return
    if command == "help":
        with Powermove() as app:
            app.start()
            return print(app.script(f"return pm.help({json.dumps(rest[0]) if rest else ''});"))
    if command == "docs" and rest:
        with Powermove() as app:
            shutil.copytree(app.start(staging=True)["apiPackDirectory"], rest[0], dirs_exist_ok=True)
            return print(rest[0])
    fail(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
