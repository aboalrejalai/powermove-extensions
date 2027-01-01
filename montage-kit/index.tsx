// Montage Kit: one extension for the everyday editing controls Powermove keeps
// behind shortcuts. Cutting sits above the timeline, playback under the video.
//
// The buttons are Powermove's own controls, mounted on the edges of its panels.
// They are not drawn in an extension slot on purpose: Powermove 2.1.2 shows slot
// buttons but drops every click on them, because it looks the click up under
// "<extension>@slot:<slot>" while the extension runs under its plain id.
type Json = any;
type Api = {
  host: { query(what: string): Promise<Json> };
  events: { on(event: string, handler: (payload: Json) => void): () => void };
  workspace: { closePanel(id: string): Promise<void>; runCommand(name: string, args?: Json[]): Promise<void>; notify(message: string): Promise<void> };
};
type Spec = { id: string; kind: string; [key: string]: Json };
declare const runtime: { engine(operation: string, input?: Json): Json };

const SKIP_SECONDS = 5;
const SELECT = "timeline.tool:selection";
const BLADE = "timeline.tool:split";
const CUTTING = "panel.timeline.top";
const PLAYBACK = "panel.viewer.bottom";

/** Powermove's control service. The typed API leaves it out, so ask for it by name. */
async function controls(operation: "mount" | "unmount", input: Json) {
  const id = runtime.engine("platform.enqueue", { operation: `ext.controls.${operation}`, input });
  for (;;) {
    const answer = runtime.engine("platform.poll", id);
    if (answer?.accepted) return answer.value;
    if (answer) throw new Error(answer.error);
    await new Promise((resolve) => setTimeout(resolve, 8));
  }
}

const icon = (id: string, label: string, symbol: string, command: string, args?: Json[], active = false): Spec => ({
  id: `montage-${id}`, kind: "iconButton", icon: symbol, tooltip: label, accessibilityLabel: label, command, commandArgs: args, value: active,
});
const button = (id: string, label: string, symbol: string, hint: string, command: string, active = false): Spec => ({
  id: `montage-${id}`, kind: "button", label, icon: symbol, tooltip: hint, variant: "quiet", command, value: active,
});
/** The app's own soft capsule around a few related buttons. */
const pill = (id: string, label: string, children: Spec[]): Spec => ({
  id: `montage-${id}`, kind: "card", accessibilityLabel: label, style: { shape: "capsule", paddingX: 2 },
  children: [{ id: `montage-${id}-row`, kind: "row", accessibilityLabel: label, style: { gap: 2 }, children }],
});
const row = (id: string, label: string, children: Spec[]): Spec => ({ id: `montage-${id}`, kind: "row", accessibilityLabel: label, children });
const space = (id: string): Spec => ({ id: `montage-${id}`, kind: "spacer" });

const cutting = (tool: string) =>
  row("cutting", "Cutting", [
    pill("tool", "Timeline tool", [
      button("select", "Select", "cursorarrow", "Pick and move clips", SELECT, tool === SELECT),
      button("blade", "Blade", "scissors", "Click a clip to cut it there (C)", BLADE, tool === BLADE),
    ]),
    pill("cut", "Cut", [
      button("split", "Split", "square.split.2x1", "Cut at the playhead (⌘B)", "split"),
      button("cut-before", "Cut Before", "chevron.left", "Remove what is before the playhead and close the gap", "rippleTrimIn"),
      button("cut-after", "Cut After", "chevron.right", "Remove what is after the playhead and close the gap", "rippleTrimOut"),
      button("delete", "Delete", "trash", "Delete the selected clip and close the gap (⇧⌫)", "rippleDelete"),
    ]),
    pill("history", "History", [
      icon("undo", "Undo (⌘Z)", "arrow.counterclockwise", "undo"),
      icon("redo", "Redo (⇧⌘Z)", "arrow.clockwise", "redo"),
    ]),
  ]);

const playback = (state: { playing: boolean; looping: boolean; fps: number }) => {
  const skip = Math.round(state.fps * SKIP_SECONDS);
  return row("playback", "Playback", [
    space("before"),
    pill("transport", "Playback", [
      icon("start", "Go to Start", "backward.end.fill", "gotoStart"),
      icon("back", `Back ${SKIP_SECONDS} Seconds`, "gobackward.5", "stepFrames", [-skip]),
      icon("previous", "Previous Frame", "backward.frame.fill", "stepFrames", [-1]),
      icon("play", state.playing ? "Pause (Space)" : "Play (Space)", state.playing ? "pause.fill" : "play.fill", "play"),
      icon("next", "Next Frame", "forward.frame.fill", "stepFrames", [1]),
      icon("forward", `Forward ${SKIP_SECONDS} Seconds`, "goforward.5", "stepFrames", [skip]),
      icon("end", "Go to End", "forward.end.fill", "gotoEnd"),
      icon("loop", "Loop", "repeat", "toggleLoop", undefined, state.looping),
    ]),
    space("after"),
  ]);
};

export function activate(api: Api) {
  const { events, workspace } = api;
  const host = api.host ?? (globalThis as Json).__pmHost;
  const state = { tool: SELECT, playing: false, looping: false, fps: 30 };
  let stopped = false;

  // One change at a time, and only when the bar would really look different.
  const drawn: Record<string, string> = {};
  let queue = Promise.resolve();
  const draw = () => {
    for (const [target, spec] of [[CUTTING, cutting(state.tool)], [PLAYBACK, playback(state)]] as const) {
      const next = JSON.stringify(spec);
      if (stopped || drawn[target] === next) continue;
      drawn[target] = next;
      queue = queue
        .then(() => controls("mount", { target, spec: JSON.parse(next), mode: "append" }))
        .catch((error) => workspace.notify(`Montage Kit: ${error instanceof Error ? error.message : error}`));
    }
  };
  const update = (change: Partial<typeof state>) => {
    Object.assign(state, change);
    draw();
  };
  const readFilm = async () => {
    const answer = await host.query("project");
    const project = answer?.value ?? answer;
    if (project?.composition) update({ fps: project.composition.fps, playing: Boolean(project.playing) });
  };

  const stop = [
    events.on("command", ({ name, args }) => {
      // A step pauses the video. A 5-second jump should not, so start it again.
      const jumped = name === "stepFrames" && Math.abs(args?.[0]) === Math.round(state.fps * SKIP_SECONDS);
      if (jumped && state.playing) void workspace.runCommand("transport.play").catch(() => {});
      if (name?.startsWith("timeline.tool:")) update({ tool: name });
      if (name === "toggleLoop") update({ looping: !state.looping });
    }),
    events.on("time", (head) => update({ playing: Boolean(head.playing) })),
    events.on("playback", (head) => {
      if (typeof head?.playing === "boolean") update({ playing: head.playing });
    }),
    events.on("document", () => void readFilm()),
  ];
  draw();
  void readFilm();
  // Powermove docks a panel for every new extension. This one lives in the
  // timeline and viewer, so its own panel would only be an empty box.
  const tidy = setTimeout(() => void workspace.closePanel("montage-kit").catch(() => {}), 2000);
  return () => {
    stopped = true;
    clearTimeout(tidy);
    stop.forEach((dispose) => dispose());
    for (const target of [CUTTING, PLAYBACK]) void controls("unmount", { target }).catch(() => {});
  };
}
