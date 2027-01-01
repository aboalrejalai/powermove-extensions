/** More agents in Powermove's own Agent panel, next to Claude Code and Codex.
 *
 * Each one is an extension of its own (such as Gemini Provider) that answers on
 * the channels below; this file knows no provider by name. It stands between the
 * panel and Powermove's agent model: while a built-in agent is chosen everything
 * passes through untouched; with an added one chosen, its threads and replies
 * are shown in the same places. The messages are described in docs/agent-providers.md. */
import type { Action, AgentModel, Publication, Row, ThreadSummary } from "./contract";

type Any = any;
type Turn = { id: string; who: "user" | "agent"; text: string; error?: boolean };
type Thread = { id: string; provider: string; title: string; updatedAt: number; turns: Turn[]; conversation?: string };
type Provider = { id: string; name: string; account?: string; models: { id: string; name: string; efforts?: string[] }[] };
type Choice = { provider: string; models: Record<string, { model: string; effort: string }> };
type Run = {
  id: string; thread: Thread; started: number; doing: string; text: string; stopping: boolean;
  done(reply: string): void; failed(why: Error): void;
};

/** What the panel sends to every provider, and what they send back. */
const TO_PROVIDERS = "agent-providers";
const TO_PANEL = "agent-panel";
const BUILT_IN = ["aero", "claude", "chatgpt", "compatible"];
const ID = /^[a-z][a-z0-9-]{1,40}$/;

export class ProvidersModel implements AgentModel {
  private providers = new Map<string, Provider>();
  private choice: Choice = { provider: "", models: {} };
  private project = "";
  private threads: Thread[] = [];
  private thread: Thread = this.blank("");
  private run: Run | null = null;
  private queue: { id: string; text: string }[] = [];
  /** Messages sent from here, so the composer knows its draft was taken. */
  private sent = 0;
  private count = 0;
  private listeners = new Set<() => void>();
  private stops: (() => void)[] = [];
  private retired = false;

  private constructor(private inner: AgentModel, private env: Any) {
    this.stops.push(inner.subscribe(() => this.changed()));
  }
  static async over(inner: AgentModel, env: Any): Promise<ProvidersModel> {
    const model = new ProvidersModel(inner, env);
    // Never holds the panel back: a provider joins the list once it answers.
    void model.load().catch((error) => env.report(error));
    return model;
  }

  private async load() {
    if (!this.env.messages || !this.env.storage) return;
    this.project = this.inner.inspect().snapshot.projectId;
    const saved = (await this.env.storage.getAll()) as Any;
    this.choice = { ...this.choice, ...(saved.provider ?? before(saved.gemini)) };
    this.threads = (saved[this.key()] ?? []).map((t: Any) => ({ ...t, provider: t.provider ?? String(t.id).split(":")[0] }));
    this.thread = this.threads.find((t) => t.provider === this.choice.provider) ?? this.blank(this.choice.provider);
    this.stops.push(this.env.messages.on(TO_PANEL, (message: Any) => this.heard(message)));
    this.tell({ type: "hello" });
  }
  private tell(message: Any) {
    void this.env.messages.send(TO_PROVIDERS, message).catch((error: unknown) => this.env.report(error));
  }
  /** A provider's message. */
  private heard(message: Any) {
    if (message?.type === "offer") {
      const p = message.provider as Provider;
      if (!ID.test(p?.id ?? "") || BUILT_IN.includes(p.id) || !p.name || !p.models?.length) return;
      this.providers.set(p.id, p);
      return this.changed();
    }
    if (message?.type === "gone") {
      if (!this.providers.delete(message.id)) return;
      const run = this.run;
      if (run?.thread.provider === message.id) run.failed(new Error("This agent's extension was turned off."));
      return this.changed();
    }
    const run = this.run;
    if (!run || message?.run !== run.id) return;
    if (message.conversation) run.thread.conversation = message.conversation;
    if (typeof message.text === "string") run.text = message.text;
    if (message.type === "progress") {
      run.doing = message.doing || run.doing;
      this.changed();
    } else if (message.type === "done") run.done(run.text);
    else if (message.type === "failed") run.failed(new Error(message.error || "No answer came back."));
  }
  private key = () => `threads:${this.project}`;
  private blank(provider = this.choice.provider): Thread {
    return { id: `${provider}:${Date.now()}`, provider, title: "", updatedAt: Date.now(), turns: [] };
  }
  /** The added agent that is chosen and running, or nothing. */
  private get active() {
    return this.providers.get(this.choice.provider);
  }
  /** The model and effort in use with a provider, among those it offers now. */
  private using(p: Provider) {
    const saved = this.choice.models[p.id];
    const model = p.models.find((m) => m.id === saved?.model) ?? p.models[0]!;
    const efforts = model.efforts ?? [];
    const effort = [saved?.effort, "medium", efforts[0]].find((e) => e && efforts.includes(e)) ?? "";
    return { model, effort, efforts };
  }
  private choose(provider: string, model?: string, effort?: string) {
    const known = this.choice.models[provider];
    this.choice = {
      provider,
      models: provider && model
        ? { ...this.choice.models, [provider]: { model, effort: effort ?? known?.effort ?? "medium" } }
        : this.choice.models,
    };
    if (provider && this.thread.provider !== provider)
      this.thread = this.threads.find((t) => t.provider === provider) ?? this.blank(provider);
    void this.env.storage.set("provider", this.choice);
    this.changed();
  }
  private keep() {
    void this.env.storage.set(this.key(), this.threads.slice(0, 20).map((t) => ({ ...t, turns: t.turns.slice(-60) })));
  }
  private changed() {
    this.count++;
    if (!this.retired) for (const callback of this.listeners) callback();
  }

  // ── What the panel shows ────────────────────────────────────────────────

  inspect(): Publication {
    const p = this.inner.inspect();
    if (!this.providers.size) return p;
    const { snapshot: s, native: n } = p;
    const added = [...this.providers.values()];
    s.catalog.providers = [...s.catalog.providers, ...added.map((x): [string, string] => [x.id, x.name])];
    s.threads = [...(s.threads ?? []), ...this.threads.filter((t) => this.providers.has(t.provider)).map((t) => this.summary(t))]
      .sort((a, b) => b.updatedAt - a.updatedAt);
    s.draft.sent = (s.draft.sent ?? 0) + this.sent;
    n.modelGroups = { ...n.modelGroups };
    n.accounts = { ...n.accounts };
    for (const x of added) {
      const { model } = this.using(x);
      n.modelGroups[x.id] = x.models.map((m) => [m.id, m.name, m === model]);
      n.accounts[x.id] = x.account || x.name;
    }
    const chosen = this.active;
    if (!chosen) return p;

    const { model, effort, efforts } = this.using(chosen);
    const run = this.run?.thread === this.thread ? this.run : null;
    const items: Row[] = this.thread.turns.map((turn) => this.row(turn));
    if (run?.text) items.push(this.row({ id: `${this.thread.id}:now`, who: "agent", text: run.text }));
    Object.assign(s, {
      threadId: this.thread.id,
      threadTitle: this.thread.title,
      runId: run ? run.id : null,
      starting: false,
      nextMessageId: this.next(),
      phase: run ? "running" : "idle",
      sendable: !!s.draft.text.trim(),
      composerDisabled: false,
      stopping: !!run?.stopping,
      backgroundRuns: 0,
      saveError: null,
      stopError: null,
      elapsedMs: run ? Date.now() - run.started : null,
      activity: run?.doing,
      queue: this.queue.map((q) => ({ ...q, attachments: 0, editing: false })),
      attachments: [],
      plan: undefined,
      result: null,
      resultActions: undefined,
      showJump: false,
      slash: { visible: false, index: 0, choices: [] },
      settings: { ...s.settings, provider: chosen.id, model: model.id, effort },
      catalog: {
        ...s.catalog,
        models: chosen.models.map((m) => [m.id, m.name]),
        efforts,
        defaultEffort: "medium",
        skills: [],
      },
      rows: { count: items.length, range: [0, items.length], items },
    });
    Object.assign(n, { connection: "connected", signedOut: false, findingModels: false, reason: "", loadingHistory: false, needsAnswer: false, steering: null });
    return p;
  }
  private next = () => `${this.thread.id}:${this.thread.turns.length}`;
  private row(turn: Turn): Row {
    const value: Any = turn.who === "user"
      ? { role: "user", text: turn.text }
      : turn.error ? { role: "assistant", error: true, text: turn.text } : { kind: "text", text: turn.text };
    return { id: turn.id, commandId: turn.id, chosen: {}, open: false, value };
  }
  private summary(t: Thread): ThreadSummary {
    return { id: t.id, title: t.title, busy: this.run?.thread === t, updatedAt: t.updatedAt };
  }
  subscribe(callback: () => void) {
    this.listeners.add(callback);
    return () => void this.listeners.delete(callback);
  }

  // ── What the person does ────────────────────────────────────────────────

  async dispatch(action: Action): Promise<void> {
    const a = action as Any;
    if (a.composerEpoch !== undefined) a.composerEpoch = Math.max(0, a.composerEpoch - this.sent);
    if (action.type === "setProvider") {
      if (this.providers.has(action.provider)) return this.choose(action.provider, action.model);
      this.choose("");
      return this.inner.dispatch(action);
    }
    if (action.type === "switchThread" || action.type === "deleteThread") {
      const mine = this.threads.find((t) => t.id === action.id);
      if (action.type === "switchThread") {
        if (mine) this.thread = mine;
        this.choose(mine?.provider ?? "");
        return mine ? undefined : this.switchInner(action.id);
      }
      if (!mine && action.id !== this.thread.id) return this.inner.dispatch(action);
      if (mine && this.run?.thread === mine) this.stop();
      this.threads = this.threads.filter((t) => t !== mine);
      if (!mine || mine === this.thread) this.thread = this.blank();
      this.keep();
      return this.changed();
    }
    const chosen = this.active;
    if (!chosen) return this.inner.dispatch(action);

    switch (action.type) {
      case "setModel":
        return this.choose(chosen.id, action.model, action.effort);
      case "newThread":
        this.thread = this.blank();
        return this.changed();
      case "submit":
        return this.submit(action.text);
      case "key": {
        const key = action.key as Any;
        if (key.key === "Enter" && !key.shiftKey && !key.composing) return this.submit(key.value);
        return this.inner.dispatch(action);
      }
      case "stop":
        this.queue = [];
        return this.stop();
      case "retry": {
        const asked = this.thread.turns.findLast((t) => t.who === "user");
        return asked && !this.run ? this.ask(asked.text) : undefined;
      }
      case "queueRemove":
      case "queueEdit":
      case "queueSend": {
        const at = this.queue.findIndex((q) => q.id === action.id);
        if (at < 0) return;
        const [message] = this.queue.splice(at, 1);
        if (action.type === "queueEdit") return this.draft(message!.text);
        if (action.type === "queueSend") {
          this.queue.unshift(message!);
          return this.stop();
        }
        return this.changed();
      }
      // The panel's own things: where it is, its draft, settings and links.
      case "draft":
      case "focus":
      case "shell":
      case "openSettings":
      case "openMedia":
      case "openResultPanel":
      case "setAccess":
        return this.inner.dispatch(action);
    }
  }
  private async switchInner(id: string) {
    if (this.inner.inspect().snapshot.threadId !== id) await this.inner.dispatch({ type: "switchThread", id });
  }
  private async draft(text: string) {
    await this.inner.dispatch({ type: "draft", text, selection: [text.length, text.length], base: this.inner.inspect().snapshot.draft.text });
    this.changed();
  }
  private async submit(written?: string) {
    const text = (written ?? this.inner.inspect().snapshot.draft.text).trim();
    if (!text) return;
    await this.draft("");
    this.sent++;
    if (this.run) {
      this.queue.push({ id: `queued-${Date.now()}`, text });
      return this.changed();
    }
    this.ask(text);
  }

  // ── The chosen provider ─────────────────────────────────────────────────

  private ask(text: string) {
    const thread = this.thread;
    const provider = this.providers.get(thread.provider);
    if (!provider) return;
    const add = (who: Turn["who"], text: string, error?: boolean) => {
      thread.turns = [...thread.turns, { id: `${thread.id}:${thread.turns.length}`, who, text, ...(error ? { error } : {}) }];
      thread.updatedAt = Date.now();
      this.keep();
    };
    thread.title ||= text.replace(/\s+/g, " ").slice(0, 60);
    this.threads = [thread, ...this.threads.filter((t) => t !== thread)];
    add("user", text);
    const started = Date.now();
    let done!: Run["done"], failed!: Run["failed"];
    const reply = new Promise<string>((yes, no) => ((done = yes), (failed = no)));
    const run: Run = { id: `${provider.id}-run-${started}`, thread, started, doing: "Thinking", text: "", stopping: false, done, failed };
    this.run = run;
    this.changed();
    const { model, effort } = this.using(provider);
    this.tell({ type: "run", provider: provider.id, run: run.id, text, model: model.id, effort, conversation: thread.conversation ?? null });
    void reply
      .then((text) => add("agent", text), (error) => {
        if (run.text) add("agent", run.text);
        if (!run.stopping) add("agent", error instanceof Error ? error.message : String(error), true);
      })
      .finally(() => {
        this.run = null;
        const next = this.queue.shift();
        if (next && !this.retired) this.ask(next.text);
        else this.changed();
      });
  }
  private stop() {
    const run = this.run;
    if (!run || run.stopping) return;
    run.stopping = true;
    this.tell({ type: "stop", run: run.id });
    // A provider that no longer answers must not keep the panel busy.
    setTimeout(() => run.failed(new Error("Stopped.")), 5000);
    this.changed();
  }
  dispose() {
    this.retired = true;
    this.stop();
    for (const stop of this.stops) stop();
    this.listeners.clear();
  }
}

/** Agent Plus 0.0.3 kept one provider, Gemini, in its own shape. */
function before(gemini: Any): Partial<Choice> {
  if (!gemini) return {};
  return { provider: gemini.active ? "gemini" : "", models: { gemini: { model: gemini.model, effort: gemini.effort } } };
}
