// __NAME__: one action, reachable from the command palette, a shortcut and the layer menu.
type Json = any;

export function activate(api: Json) {
  const run = async () => {
    try {
      const answer = await api.host.query("selection");
      const ids: string[] = answer?.value ?? answer;
      if (!ids?.length) return void api.workspace.notify("Select a layer first.");
      await api.host.apply("__NAME__", ids.map((target) => ({ type: "set_layer", target, muted: true })));
    } catch (error) {
      void api.workspace.notify(error instanceof Error ? error.message : String(error));
    }
  };
  api.commands.register({ id: "__ID__.run", title: "__NAME__", key: "ctrl+shift+m" }, run);
  api.menus.contribute("layer:context", () => [{ label: "__NAME__", run }]);
  setTimeout(() => void api.workspace.closePanel("__ID__").catch(() => {}), 2000);
}
