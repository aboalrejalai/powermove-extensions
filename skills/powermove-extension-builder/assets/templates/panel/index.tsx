// __NAME__: a panel that reads the project and changes it as one Undo step.
import { useEffect, useState } from "powermove/hooks";
import { PushButton, token } from "powermove/components";

type Json = any;
let api: Json;

export function activate(context: Json) {
  api = context;
}

/** Some calls answer { ok, value } and some answer the value itself. */
const query = async (what: string) => {
  const answer = await api.host.query(what);
  return answer?.value ?? answer;
};

export function view() {
  const [layers, setLayers] = useState<Json[]>([]);
  const [status, setStatus] = useState("");

  // Hear about changes instead of polling, and stop listening on the way out.
  useEffect(() => {
    let live = true;
    const read = () => void query("project").then((project) => live && setLayers(project.layers)).catch(() => {});
    read();
    const off = api.events.on("document", read);
    return () => {
      live = false;
      off();
    };
  }, []);

  const renameSelected = async () => {
    try {
      const ids: string[] = await query("selection");
      if (!ids?.length) return setStatus("Select a layer first.");
      await api.host.apply("Rename Layers", ids.map((target, i) => ({ type: "set_layer", target, name: `Shot ${i + 1}` })));
      setStatus(`${ids.length} renamed. Undo takes it back.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <scroll style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12 }}>
        <text style={{ color: token("colors.secondary") }}>{`${layers.length} layers in this composition`}</text>
        <PushButton label="Rename Selected" role="default" onClick={() => void renameSelected()} />
        {status ? <text style={{ color: token("colors.secondary"), whiteSpace: "normal" }}>{status}</text> : null}
      </div>
    </scroll>
  );
}
