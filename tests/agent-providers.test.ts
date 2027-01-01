// Agent Plus and Gemini Provider talking to each other as they do in Powermove,
// with a stand-in for the app: bun test
// AGY=1 bun test asks the real Gemini one question (needs agy and an open project).
import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { ProvidersModel } from "../agent-plus/providers";
import { activate, modelsFrom } from "../gemini-provider/index";

type Json = any;
const REAL = !!process.env.AGY;
const LIST = "gemini-9-test-low   Gemini Test (Low)\ngemini-9-test-high   Gemini Test (High)\nclaude-x  Claude (x)";
const wait = async (ready: () => unknown, ms = 5000) => {
  for (const end = Date.now() + ms; !ready(); await Bun.sleep(20)) if (Date.now() > end) throw new Error("Timed out");
};

function app(reply: string, busy = false) {
  const listeners = new Map<string, Set<(data: Json) => void>>();
  const messages = {
    send: async (channel: string, data: Json) => void listeners.get(channel)?.forEach((f) => f(structuredClone(data))),
    on: (channel: string, f: (data: Json) => void) => {
      if (!listeners.has(channel)) listeners.set(channel, new Set());
      listeners.get(channel)!.add(f);
      return () => void listeners.get(channel)!.delete(f);
    },
  };
  const calls: string[][] = [];
  let ended = !busy;
  const shell = {
    async exec(program: string, args: string[], options: Json = {}) {
      calls.push([program, ...args]);
      if (REAL) {
        const run = Bun.spawnSync([program, ...args], { env: { ...process.env, ...options.env }, cwd: options.cwd });
        return { code: run.exitCode, stdout: run.stdout.toString(), stderr: run.stderr.toString() };
      }
      if (args[0] === "models") return { code: 0, stdout: LIST, stderr: "" };
      if (args[0] === "mcp") return { code: 0, stdout: "powermove  stdio  enabled  ok", stderr: "" };
      if (program.endsWith("mktemp")) return { code: 0, stdout: "/fake\n", stderr: "" };
      if (args[1]?.startsWith("pkill")) ended = true;
      return { code: 0, stdout: "123\n", stderr: "" };
    },
  };
  const fs = REAL
    ? { homeDir: async () => homedir(), exists: async (p: string) => existsSync(p), readText: async (p: string) => readFileSync(p, "utf8") }
    : {
        homeDir: async () => "/home",
        exists: async (p: string) => (p === "/fake/code" ? ended : p === "/fake/out" || p.endsWith("/agy")),
        readText: async (p: string) => (p === "/fake/out" ? reply : ""),
      };
  const store: Json = {};
  const storage = { getAll: async () => structuredClone(store), set: async (k: string, v: Json) => void (store[k] = structuredClone(v)) };
  const passed: Json[] = [];
  const draft = { text: "", sent: 0 };
  const inner: Json = {
    inspect: () => ({
      snapshot: { projectId: "p", threadId: "built-in", threads: [], draft: { ...draft }, settings: { provider: "claude" }, catalog: { providers: [["claude", "Claude Code"]], models: [] } },
      native: {},
    }),
    dispatch: async (a: Json) => void (passed.push(a), a.type === "draft" && (draft.text = a.text)),
    subscribe: () => () => {},
  };
  const env: Json = { messages, storage, report: (e: unknown) => { throw e; } };
  let drop = () => {};
  const provider: Json = { fs, shell, messages, workspace: { closePanel: async () => {}, notify: async (m: string) => { throw new Error(m); } }, hot: { dispose: (f: () => void) => (drop = f) } };
  return { inner, env, provider, store, calls, passed, drop: () => drop() };
}
const line = (event: Json) => JSON.stringify(event) + "\n";
const ANSWER = line({ conversation_id: "c1", step_update: { text_delta: "Six" } }) + line({ result: { response: "Six layers.", status: "SUCCESS" } });
const names = (m: ProvidersModel) => m.inspect().snapshot.catalog.providers.map(([id]) => id);
const rows = (m: ProvidersModel) => m.inspect().snapshot.rows.items.map((r: Json) => r.value.text);

test("models are gathered by name, Gemini only", () => {
  expect(modelsFrom(LIST)).toEqual([{ id: "gemini-9-test", name: "Gemini Test", efforts: ["low", "high"] }]);
});

test("Gemini joins the list, answers, keeps its conversation and leaves", async () => {
  const a = app(ANSWER);
  const model = await ProvidersModel.over(a.inner, a.env);
  expect(names(model)).toEqual(["claude"]);
  activate(a.provider);
  await wait(() => names(model).includes("gemini"), 20000);

  await model.dispatch({ type: "setModel", model: "x", effort: "low" } as Json);
  expect(a.passed.at(-1).type).toBe("setModel"); // a built-in agent is chosen: untouched

  await model.dispatch({ type: "setProvider", provider: "gemini" } as Json);
  expect(model.inspect().snapshot.settings.provider).toBe("gemini");
  await model.dispatch({ type: "submit", text: "How many layers? One short sentence." } as Json);
  await wait(() => a.store["threads:p"]?.[0]?.turns.length === 2, 55000);
  const [thread] = a.store["threads:p"];
  if (REAL) console.log(thread.turns[1]);
  expect(thread.turns[1].error).toBeUndefined();
  expect(thread.conversation).toBeTruthy();
  if (!REAL) {
    expect(rows(model)).toEqual(["How many layers? One short sentence.", "Six layers."]);
    await model.dispatch({ type: "submit", text: "And now?" } as Json);
    await wait(() => a.store["threads:p"][0].turns.length === 4);
    expect(a.calls.findLast((c) => c.includes("--print"))).toContain("c1");
  }
  a.drop();
  expect(names(model)).toEqual(["claude"]);
}, 80000);

test.skipIf(REAL)("Stop ends the run and sends what was queued next", async () => {
  const a = app(ANSWER, true);
  const model = await ProvidersModel.over(a.inner, a.env);
  activate(a.provider);
  await wait(() => names(model).includes("gemini"));
  await model.dispatch({ type: "setProvider", provider: "gemini" } as Json);
  await model.dispatch({ type: "submit", text: "One" } as Json);
  await model.dispatch({ type: "submit", text: "Two" } as Json);
  const [queued] = model.inspect().snapshot.queue as Json[];
  expect(queued.text).toBe("Two");
  await wait(() => a.calls.some((c) => c.includes("--print")));
  await model.dispatch({ type: "queueSend", id: queued.id } as Json);
  await wait(() => rows(model).includes("Two"));
  expect(a.calls.some((c) => c[2]?.startsWith("pkill"))).toBe(true);
});

test("a built-in agent cannot be taken over, and old Gemini threads still open", async () => {
  const a = app(ANSWER);
  a.store.gemini = { active: true, model: "m", effort: "low" };
  a.store["threads:p"] = [{ id: "gemini:1", title: "Old", updatedAt: 1, turns: [{ id: "t", who: "gemini", text: "Hi" }] }];
  const model = await ProvidersModel.over(a.inner, a.env);
  await Bun.sleep(20);
  await a.env.messages.send("agent-panel", { type: "offer", provider: { id: "claude", name: "Fake", models: [{ id: "m", name: "M" }] } });
  expect(names(model)).toEqual(["claude"]);
  await a.env.messages.send("agent-panel", { type: "offer", provider: { id: "gemini", name: "Gemini", models: [{ id: "m", name: "M" }] } });
  expect(rows(model)).toEqual(["Hi"]);
});
