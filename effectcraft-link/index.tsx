// EffectCraft Link: renders a composition from an EffectCraft project with
// EffectCraft's own command line and adds it at the playhead's composition.
import { useState } from "powermove/hooks";
import { SegmentedControl } from "powermove/components";
import { app, Button, Field, fileName, findProjects, finish, folderName, Item, outputFolder, Panel, read, run, stamp, start, Status, Text, useLoad, useTask } from "./panel";

const APP = "/Applications/EffectCraft.app";
const CLI = `${APP}/Contents/MacOS/effectcraft-cli`;

export function activate(api: unknown) {
  app.api = api;
}

type Comp = { id: number; name: string; duration: number; size: [number, number] };

export function view() {
  const task = useTask();
  const [projects, setProjects] = useState<string[] | null>(null);
  const [open, setOpen] = useState<{ path: string; comps: Comp[] } | null>(null);
  const [background, setBackground] = useState("clear");

  const refresh = async () => {
    if (!(await app.api.fs.exists(CLI))) throw new Error("EffectCraft isn't in the Applications folder.");
    setProjects(await findProjects("ecproj"));
  };
  useLoad(() => task.go("Looking for projects…", refresh));

  const show = (path: string) =>
    task.go("Reading the project…", async () => {
      if (open?.path === path) return void setOpen(null);
      const info = JSON.parse(await run(CLI, ["--project", path, "info", "--json"]));
      const comps = info.project.items.filter((item: { type: string }) => item.type === "Composition");
      setOpen({ path, comps });
      if (!comps.length) return "This project has no compositions.";
    });

  const add = (path: string, comp: Comp) =>
    task.go(`Rendering ${comp.name}…`, async () => {
      const clear = background === "clear";
      const out = `${await outputFolder("EffectCraft")}/${comp.name.replace(/[/:]/g, "-")}-${stamp()}.${clear ? "mov" : "mp4"}`;
      const format = clear ? ["--format", "prores", "--prores", "4444", "--channels", "rgba"] : ["--format", "h264"];
      const job = await start(CLI, ["--project", path, "render", "--comp", String(comp.id), "--out", out, ...format, "--progress"]);
      const done = await finish(job, async () => {
        const [, frame, total] = [...(await read(job, "err")).matchAll(/^progress (\d+) (\d+)/gm)].at(-1) ?? [];
        if (total) task.say(`Rendering ${comp.name}: ${Math.round((Number(frame) / Number(total)) * 100)}%`);
      });
      if (done.code !== 0 || !(await app.api.fs.exists(out))) throw new Error(done.err.trim().split("\n").at(-1) || "The render didn't finish.");
      await app.api.media.importFiles([out], { addToTimeline: true });
      return `${comp.name} is on the timeline.`;
    });

  return (
    <Panel>
      <Field label="Background">
        <SegmentedControl
          label="Background"
          value={background}
          onChange={setBackground}
          options={[{ id: "clear", label: "Transparent" }, { id: "solid", label: "Solid" }]}
        />
      </Field>
      <Status text={task.text} error={task.error} />
      {projects?.length === 0 ? <Text quiet>No EffectCraft projects on this Mac yet.</Text> : null}
      {(projects ?? []).map((path) => (
        <Item key={path} name={fileName(path)} detail={folderName(path)} chosen={open?.path === path}>
          <Button label="Compositions" disabled={task.busy} onClick={() => show(path)} />
          <Button label="Open" onClick={() => app.api.shell.exec("/usr/bin/open", ["-a", APP, path])} />
          {open?.path === path
            ? open.comps.map((comp) => (
                <Button key={comp.id} main label={`Add ${comp.name} (${Math.round(comp.duration * 10) / 10}s)`} disabled={task.busy} onClick={() => add(path, comp)} />
              ))
            : null}
        </Item>
      ))}
      <Button label="Refresh" disabled={task.busy} onClick={() => task.go("Looking for projects…", refresh)} />
    </Panel>
  );
}
