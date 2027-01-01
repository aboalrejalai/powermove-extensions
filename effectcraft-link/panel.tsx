// Shared by the extensions in this repository. Powermove only loads files inside
// an extension's own folder, so `node scripts/sync.mjs` copies this one into each.
import { useEffect, useState } from "powermove/hooks";
import { PushButton, token } from "powermove/components";

export type Json = any;
export const app: { api: Json } = { api: null };
export const host = () => app.api.host ?? (globalThis as Json).__pmHost;

export async function query(what: string): Promise<Json> {
  const answer = await host().query(what);
  return answer?.value ?? answer;
}

// ── Right-to-left text ──────────────────────────────────────────────────

/** The first letter decides, as it does in any text editor. */
export function isRtl(text: string): boolean {
  const letter = /[A-Za-z\u00C0-\u024F\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/.exec(text)?.[0];
  return !!letter && letter >= "\u0590" && letter !== "\u1E00";
}
/** Marks each line right-to-left, so full stops and Latin words sit where they should. */
export const bidi = (text: string) =>
  text.split("\n").map((line) => (isRtl(line) ? `\u202B${line}\u202C` : line)).join("\n");

// ── Look ────────────────────────────────────────────────────────────────

export const column = { display: "flex", flexDirection: "column" };
export const row = { display: "flex", flexDirection: "row", alignItems: "center" };
export const shrink = { flexShrink: 1, overflow: "hidden" };
const body = {
  color: token("colors.text"),
  fontSize: token("typography.body"),
  lineHeight: token("typography.reading_leading"),
};

export function Text(props: { children: string; quiet?: boolean; style?: Json }) {
  const rtl = isRtl(props.children);
  return (
    <text
      style={{
        ...body,
        ...shrink,
        ...(props.quiet ? { color: token("colors.secondary") } : {}),
        ...(rtl ? { textAlign: "right" } : {}),
        ...props.style,
      }}
    >
      {bidi(props.children)}
    </text>
  );
}

export function Panel(props: { children: unknown }) {
  return (
    <div style={{ ...column, width: "100%", height: "100%", overflow: "scroll", padding: token("metrics.inset"), gap: token("metrics.inset") }}>
      {props.children}
    </div>
  );
}

export function Field(props: { label: string; children: unknown }) {
  return (
    <div style={{ ...column, gap: token("metrics.gap") }}>
      <Text quiet>{props.label}</Text>
      {props.children}
    </div>
  );
}

/** One choice in a list: a name, a detail and what can be done with it. */
export function Item(props: { key?: string; name: string; detail?: string; chosen?: boolean; onClick?: () => void; children?: unknown }) {
  return (
    <div
      role={props.onClick ? "button" : "group"}
      label={props.name}
      tabIndex={props.onClick ? 0 : undefined}
      onClick={props.onClick}
      style={{
        ...column,
        flexShrink: 0,
        gap: token("metrics.gap"),
        padding: token("metrics.text_padding"),
        borderRadius: token("metrics.control_radius"),
        background: token(props.chosen ? "colors.selected_fill" : "colors.fill"),
      }}
    >
      <text style={{ ...body, ...shrink, whiteSpace: "nowrap", textOverflow: "middle" }}>{props.name}</text>
      {props.detail ? <Text quiet>{props.detail}</Text> : null}
      {props.children ? <div style={{ ...row, flexWrap: "wrap", gap: token("metrics.gap") }}>{props.children}</div> : null}
    </div>
  );
}

export function Button(props: { label: string; onClick: () => unknown; main?: boolean; disabled?: boolean }) {
  return (
    <PushButton
      label={props.label}
      role={props.main ? "default" : "normal"}
      disabled={props.disabled}
      onClick={() => void props.onClick()}
    />
  );
}

/** What is happening now, or what went wrong. */
export function Status(props: { text: string; error?: boolean }) {
  if (!props.text) return null;
  return <Text style={{ color: token(props.error ? "colors.danger" : "colors.secondary") }}>{props.text}</Text>;
}

// ── Programs on this Mac ────────────────────────────────────────────────

const PATH = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin";

export async function run(program: string, args: string[], options: Json = {}): Promise<string> {
  const result = await app.api.shell.exec(program, args, { timeoutMs: 60000, env: { PATH }, ...options });
  if (result.timedOut) throw new Error("It took too long and was stopped.");
  if (result.code !== 0) throw new Error(lastLine(result.stderr) || lastLine(result.stdout) || `Stopped with code ${result.code}.`);
  return result.stdout;
}
export const lastLine = (text: string) => text.trim().split("\n").at(-1)?.slice(0, 300) ?? "";
export const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export type Job = { dir: string; pid: string };

/** Starts a program that may outlast the app's five-minute limit on one call. */
export async function start(program: string, args: string[], cwd?: string): Promise<Job> {
  const dir = (await run("/usr/bin/mktemp", ["-d", "-t", "powermove-link"])).trim();
  const script = 'd="$1"; shift; ( "$@" >"$d/out" 2>"$d/err"; echo $? >"$d/code" ) </dev/null >/dev/null 2>&1 & echo $!';
  const pid = (await run("/bin/sh", ["-c", script, "job", dir, program, ...args], cwd ? { cwd } : {})).trim();
  return { dir, pid };
}
export async function read(job: Job, file: "out" | "err"): Promise<string> {
  return (await app.api.fs.exists(`${job.dir}/${file}`)) ? app.api.fs.readText(`${job.dir}/${file}`) : "";
}
/** Waits for a started program; `tick` runs about once a second meanwhile. */
export async function finish(job: Job, tick?: (seconds: number) => unknown): Promise<{ code: number; out: string; err: string }> {
  for (let passes = 1; !(await app.api.fs.exists(`${job.dir}/code`)); passes++) {
    await sleep(800);
    await tick?.(Math.round(passes * 0.8));
  }
  const code = Number((await app.api.fs.readText(`${job.dir}/code`)).trim() || 1);
  const [out, err] = [await read(job, "out"), await read(job, "err")];
  await run("/bin/rm", ["-r", job.dir]).catch(() => undefined);
  return { code, out, err };
}
export async function stop(job: Job): Promise<void> {
  await run("/bin/sh", ["-c", 'pkill -TERM -P "$1"; true', "stop", job.pid]).catch(() => undefined);
}

/** Where files made for a project are kept: the project plays them from there. */
export async function outputFolder(name: string): Promise<string> {
  const folder = `${await app.api.fs.homeDir()}/Movies/Powermove Links/${name}`;
  await run("/bin/mkdir", ["-p", folder]);
  return folder;
}
export const stamp = () => new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
export const fileName = (path: string) => path.split("/").at(-1) ?? path;
export const folderName = (path: string) => path.split("/").slice(-3, -1).join(" / ");

/** Project files of one kind on this Mac, newest first. */
export async function findProjects(extension: string): Promise<string[]> {
  const script = '/usr/bin/mdfind "kMDItemFSName == \\"*.$1\\"" | while IFS= read -r f; do [ -f "$f" ] && printf "%s\\t%s\\n" "$(stat -f %m "$f")" "$f"; done | sort -rn | cut -f2- | head -40';
  return (await run("/bin/sh", ["-c", script, "find", extension])).split("\n").filter(Boolean);
}

/** One task at a time, with its progress and its error shown in the panel. */
export function useTask() {
  const [state, set] = useState({ busy: false, text: "", error: false });
  return {
    ...state,
    say: (text: string) => set({ busy: true, text, error: false }),
    async go(text: string, work: () => Promise<string | void>) {
      if (state.busy) return;
      set({ busy: true, text, error: false });
      try {
        set({ busy: false, text: (await work()) ?? "", error: false });
      } catch (error) {
        set({ busy: false, text: error instanceof Error ? error.message : String(error), error: true });
      }
    },
  };
}
export function useLoad(load: () => Promise<unknown>) {
  useEffect(() => void load(), []);
}
