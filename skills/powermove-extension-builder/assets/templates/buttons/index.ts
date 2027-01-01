// __NAME__: the app's own buttons, mounted on the edge of a built-in panel.
type Json = any;
declare const runtime: { engine(operation: string, input?: Json): Json };

const TARGET = "panel.timeline.top"; // or panel.viewer.bottom, panel.<id>.top|bottom

/** Powermove's control service. The typed API leaves it out, so it is asked by name. */
async function controls(operation: "mount" | "unmount", input: Json) {
  const id = runtime.engine("platform.enqueue", { operation: `ext.controls.${operation}`, input });
  for (;;) {
    const answer = runtime.engine("platform.poll", id);
    if (answer?.accepted) return answer.value;
    if (answer) throw new Error(answer.error);
    await new Promise((resolve) => setTimeout(resolve, 8));
  }
}

// Every node needs an id nobody else uses, so each starts with the extension's id.
const button = (id: string, label: string, icon: string, tooltip: string, command: string) => ({
  id: `__ID__-${id}`, kind: "button", label, icon, tooltip, variant: "quiet", command,
});
const bar = {
  id: "__ID__-bar", kind: "row", accessibilityLabel: "__NAME__",
  children: [
    button("split", "Split", "square.split.2x1", "Cut at the playhead (⌘B)", "split"),
    button("delete", "Delete", "trash", "Delete the selected clip and close the gap (⇧⌫)", "rippleDelete"),
  ],
};

export function activate(api: Json) {
  void controls("mount", { target: TARGET, spec: bar, mode: "append" })
    .catch((error) => api.workspace.notify(`__NAME__: ${error instanceof Error ? error.message : error}`));
  // Powermove docks an empty panel for a new extension just after it starts, so
  // closing it at once is too early.
  setTimeout(() => void api.workspace.closePanel("__ID__").catch(() => {}), 2000);
  return () => void controls("unmount", { target: TARGET }).catch(() => {});
}
