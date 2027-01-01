// FilmCraft Link: exports a FilmCraft project's active sequence with FilmCraft's
// own command line and adds the video to the open composition.
import { useState } from "powermove/hooks";
import { app, Button, fileName, findProjects, finish, folderName, Item, outputFolder, Panel, stamp, start, Status, Text, useLoad, useTask } from "./panel";

const APP = "/Applications/FilmCraft.app";

export function activate(api: unknown) {
  app.api = api;
}

/** FilmCraft ships its command line as a separate download. */
async function commandLine(): Promise<string> {
  const home = await app.api.fs.homeDir();
  for (const path of [`${home}/Applications/filmcraft-cli/filmcraft-cli`, `${home}/.local/bin/filmcraft-cli`, "/opt/homebrew/bin/filmcraft-cli", "/usr/local/bin/filmcraft-cli"])
    if (await app.api.fs.exists(path)) return path;
  throw new Error("FilmCraft's command line isn't installed. Put filmcraft-cli in ~/Applications/filmcraft-cli.");
}

export function view() {
  const task = useTask();
  const [projects, setProjects] = useState<string[] | null>(null);
  const refresh = async () => {
    await commandLine();
    setProjects(await findProjects("fcproj"));
  };
  useLoad(() => task.go("Looking for projects…", refresh));

  const add = (path: string) =>
    task.go("Exporting…", async () => {
      const name = fileName(path).replace(/\.fcproj$/, "");
      const out = `${await outputFolder("FilmCraft")}/${name}-${stamp()}.mp4`;
      const job = await start(await commandLine(), ["--project", path, "export", out]);
      const done = await finish(job, (seconds) => task.say(`Exporting ${name}: ${seconds}s`));
      if (done.code !== 0) throw new Error(done.err.trim().split("\n").at(-1) || "The export didn't finish.");
      await app.api.media.importFiles([out], { addToTimeline: true });
      return `${name} is on the timeline.`;
    });

  return (
    <Panel>
      <Status text={task.text} error={task.error} />
      {projects?.length === 0 ? <Text quiet>No FilmCraft projects on this Mac yet.</Text> : null}
      {(projects ?? []).map((path) => (
        <Item key={path} name={fileName(path)} detail={folderName(path)}>
          <Button main label="Add to Timeline" disabled={task.busy} onClick={() => add(path)} />
          <Button label="Open" onClick={() => app.api.shell.exec("/usr/bin/open", ["-a", APP, path])} />
        </Item>
      ))}
      <Button label="Refresh" disabled={task.busy} onClick={() => task.go("Looking for projects…", refresh)} />
    </Panel>
  );
}
