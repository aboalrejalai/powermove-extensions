import { AgentPanel, HostAgentModel } from "./index";
import { ProvidersModel } from "./providers";
import type { Menu } from "./view";
import type { BuiltinEnv, Mounted } from "powermove/builtin";

export async function mount(env: BuiltinEnv): Promise<Mounted> {
  const { host, report, root, platform } = env;
  let agentPublish: ((publication: any) => void) | undefined;
  const agents = await HostAgentModel.connect(host, {
    read: "panel.agent.read",
    dispatch: "panel.agent.dispatch",
    subscribe(publish) {
      agentPublish = publish;
      return () => {
        agentPublish = undefined;
      };
    },
  });
  const model = await ProvidersModel.over(agents, env);
  const r = root();
  // The panel's pop-up menus are the window's own (the kit's field menu).
  const menu: Menu = (request) => platform("agentMenu", request);
  await r.render(<AgentPanel model={model} onError={report} menu={menu} />);
  const mounted: Mounted = {
    root: r,
    async dispose() {
      model.dispose();
      agents.dispose();
      await r.dispose();
    },
  };
  mounted.settle = () => agents.flush();
  const stop = await host.subscribe(
    "agent",
    "project",
    (p) => agentPublish?.(p),
    ["agent"],
  );
  const dispose = mounted.dispose.bind(mounted);
  mounted.dispose = async () => {
    await stop();
    await dispose();
  };
  return mounted;
}
