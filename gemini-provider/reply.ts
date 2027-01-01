/** Reads the event lines the Antigravity command line prints while it works. */
export type Progress = { text: string; doing: string; conversation?: string; failed?: string };

const NAMES: Record<string, string> = {
  start_session: "Opening the project",
  run_script: "Editing",
  render_frames: "Looking at the result",
  capture_panel: "Looking at the panel",
  finish_session: "Saving the change",
};

export function progress(out: string): Progress {
  const state: Progress = { text: "", doing: "Thinking" };
  for (const line of out.split("\n")) {
    let event: any;
    try {
      event = JSON.parse(line);
    } catch {
      continue; // the last line may still be on its way
    }
    if (event.conversation_id) state.conversation = event.conversation_id;
    const step = event.step_update;
    if (step?.conversation_id) state.conversation = step.conversation_id;
    if (step?.step_type === "tool" && step.state === "ACTIVE") {
      const tool = step.tool_info?.parameters?.ToolName;
      state.doing = NAMES[tool] ?? (tool ? "Working in Powermove" : "Reading");
      state.text = "";
    }
    if (step?.text_delta) state.text += step.text_delta;
    if (event.result) {
      if (event.result.response) state.text = event.result.response.trim();
      if (event.result.status && event.result.status !== "SUCCESS") state.failed = event.result.error || event.result.status;
    }
  }
  return state;
}
