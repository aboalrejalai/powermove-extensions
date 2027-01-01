// Gemini Provider: Gemini as one more agent in Powermove's Agent panel.
//
// Agent Plus draws the panel and keeps the threads. This extension only answers
// it: it offers Gemini's models, and runs each message through Google's
// Antigravity command line (`agy`), signed in with your own Google account.
// Gemini edits the project through Powermove's own MCP server.
// The messages between the two are described in docs/agent-providers.md.
import { progress } from "./reply";

type Json = any;
type Result = { code: number; stdout: string; stderr: string; timedOut?: boolean };
type Api = {
  fs: { homeDir(): Promise<string>; exists(path: string): Promise<boolean>; readText(path: string): Promise<string> };
  shell: { exec(program: string, args: string[], options?: Json): Promise<Result> };
  messages: { send(channel: string, data: Json): Promise<unknown>; on(channel: string, handler: (data: Json) => void): () => void };
  workspace: { closePanel(id: string): Promise<void>; notify(message: string): Promise<void> };
  hot: { dispose(callback: () => void): void };
};
type Model = { id: string; name: string; efforts: string[] };
type Ask = { run: string; text: string; model: string; effort: string; conversation: string | null };
type Job = { stopped: boolean; pid?: string };

const ID = "gemini";
const TO_PROVIDERS = "agent-providers";
const TO_PANEL = "agent-panel";
const LEVELS = ["low", "medium", "high", "xhigh"];
const PATH = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin";
const POWERMOVE = "Powermove.app/Contents/MacOS/Powermove";
/** Only Powermove's own tools run unasked; everything else is refused. */
const SETTINGS = JSON.stringify({ permissions: { allow: ["mcp(powermove/*)"] } });
const RULES = [
  "You are the assistant inside the Powermove video editor. The person sees the open project and this chat only.",
  "Work only through the powermove MCP server: start_session, then run_script, then finish_session.",
  "Use commit true when the person asked for a change, and commit false when they only asked a question.",
  "Change only what was asked. Never open, close or create another project unless asked. Do not touch files, the web or the terminal.",
  "Answer in the person's language, briefly and in plain words: what changed, or the answer. No code.",
].join("\n");

const last = (text: string) => text.trim().split("\n").at(-1)?.slice(0, 300) ?? "";
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** `agy models` lists each model once per effort: gather them by model. */
export function modelsFrom(list: string): Model[] {
  const found = new Map<string, Model>();
  for (const line of list.split("\n")) {
    const at = /^(gemini-\S+)-(low|medium|high|xhigh)\s+(.+?)\s*\(/.exec(line);
    if (!at) continue;
    const model = found.get(at[1]!) ?? { id: at[1]!, name: at[3]!, efforts: [] };
    model.efforts.push(at[2]!);
    found.set(model.id, model);
  }
  for (const model of found.values()) model.efforts.sort((a, b) => LEVELS.indexOf(a) - LEVELS.indexOf(b));
  return [...found.values()];
}

export function activate(api: Api) {
  const jobs = new Map<string, Job>();
  let cli = "";
  let home = "";
  let models: Model[] = [];

  const tell = (message: Json) => void api.messages.send(TO_PANEL, message).catch(() => {});
  const offer = () => {
    if (models.length) tell({ type: "offer", provider: { id: ID, name: "Gemini", account: "Google", models } });
  };

  async function exec(program: string, args: string[], cwd?: string): Promise<string> {
    const result = await api.shell.exec(program, args, { timeoutMs: 60000, env: { PATH }, ...(cwd ? { cwd } : {}) });
    if (result.timedOut) throw new Error("It took too long and was stopped.");
    if (result.code !== 0) throw new Error(last(result.stderr) || last(result.stdout) || `Stopped with code ${result.code}.`);
    return result.stdout;
  }
  async function firstOf(paths: string[]) {
    for (const path of paths) if (await api.fs.exists(path)) return path;
    return "";
  }

  async function find() {
    home = await api.fs.homeDir();
    cli = await firstOf([`${home}/.local/bin/agy`, "/opt/homebrew/bin/agy", "/usr/local/bin/agy"]);
    if (!cli) throw new Error("Gemini Provider needs Google's Antigravity command line (agy). Install it, sign in once, then restart Powermove.");
    models = modelsFrom(await exec(cli, ["models"]));
    if (!models.length) throw new Error("Antigravity listed no Gemini models. Open a terminal, run agy once and sign in.");
    offer();
  }

  async function connect() {
    if (/^powermove\s.*\senabled\s/m.test(await exec(cli, ["mcp", "list"]))) return;
    const app = await firstOf([`/Applications/${POWERMOVE}`, `${home}/Applications/${POWERMOVE}`]);
    if (!app) throw new Error("Powermove is not in the Applications folder, so Gemini cannot reach it.");
    await exec(cli, ["mcp", "add", "powermove", app, "--", "--powermove-mcp"]);
  }

  async function answer(ask: Ask, job: Job) {
    await connect();
    // An empty folder of its own, so no other project's files are in its reach.
    const folder = `${home}/Library/Caches/powermove-gemini`;
    await exec("/bin/mkdir", ["-p", folder]);
    const dir = (await exec("/usr/bin/mktemp", ["-d", "-t", "powermove-gemini"])).trim();
    const script = 'd="$1"; shift; ( "$@" >"$d/out" 2>"$d/err"; echo $? >"$d/code" ) </dev/null >/dev/null 2>&1 & echo $!';
    job.pid = (await exec("/bin/sh", [
      "-c", script, "job", dir, cli,
      "--print", ask.conversation ? ask.text : `${RULES}\n\nThe person says:\n${ask.text}`,
      "--model", ask.effort ? `${ask.model}-${ask.effort}` : ask.model,
      "--output-format", "stream-json", "--settings", SETTINGS,
      ...(ask.conversation ? ["--conversation", ask.conversation] : []),
    ], folder)).trim();
    if (job.stopped) await end(job);
    const file = async (name: string) => ((await api.fs.exists(`${dir}/${name}`)) ? String(await api.fs.readText(`${dir}/${name}`)) : "");
    while (!(await api.fs.exists(`${dir}/code`))) {
      await sleep(700);
      const now = progress(await file("out"));
      tell({ type: "progress", run: ask.run, text: now.text, doing: now.doing, conversation: now.conversation });
    }
    const done = progress(await file("out"));
    const why = done.failed || (done.text ? "" : last(await file("err")) || "Gemini gave no answer.");
    await exec("/bin/rm", ["-r", dir]).catch(() => undefined);
    const { conversation } = done;
    if (why || job.stopped) tell({ type: "failed", run: ask.run, error: why || "Stopped.", text: done.failed ? "" : done.text, conversation });
    else tell({ type: "done", run: ask.run, text: done.text, conversation });
  }
  const end = (job: Job) => exec("/bin/sh", ["-c", 'pkill -TERM -P "$1"; true', "stop", job.pid ?? ""]).catch(() => "");
  function stop(job?: Job) {
    if (!job || job.stopped) return;
    job.stopped = true;
    if (job.pid) void end(job);
  }

  const quiet = api.messages.on(TO_PROVIDERS, (message) => {
    if (message?.type === "hello") offer();
    if (message?.type === "stop") stop(jobs.get(message.run));
    if (message?.type !== "run" || message.provider !== ID) return;
    const job: Job = { stopped: false };
    jobs.set(message.run, job);
    void answer(message, job)
      .catch((error) => tell({ type: "failed", run: message.run, error: error instanceof Error ? error.message : String(error) }))
      .finally(() => jobs.delete(message.run));
  });
  api.hot.dispose(() => {
    quiet();
    for (const job of jobs.values()) stop(job);
    tell({ type: "gone", id: ID });
  });

  // Not awaited: Powermove gives an extension ten seconds to start.
  void find().catch((error) => api.workspace.notify(error instanceof Error ? error.message : String(error)));
  // It has nothing to show. Powermove docks an empty panel just after a new
  // extension starts, so closing it at once is too early.
  setTimeout(() => void api.workspace.closePanel("gemini-provider").catch(() => {}), 2000);
}
