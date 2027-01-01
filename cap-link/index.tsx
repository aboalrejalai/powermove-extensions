// Cap Link: lists the recordings made in Cap and adds one to the timeline,
// either as Cap's finished video or as separate screen, camera and sound files.
import { useEffect, useState } from "powermove/hooks";
import { app, Button, finish, Item, outputFolder, Panel, read, run, stamp, start, Status, Text, useLoad, useTask } from "./panel";

const APP = "/Applications/Cap.app";
const CLI = `${APP}/Contents/MacOS/cap-cli`;
const LIBRARY = "Library/Application Support/so.cap.desktop/recordings";

export function activate(api: unknown) {
  app.api = api;
}

type Recording = { path: string; name: string; recordingType: string };

export function view() {
  const task = useTask();
  const [recordings, setRecordings] = useState<Recording[] | null>(null);
  const refresh = async () => {
    if (!(await app.api.fs.exists(CLI))) throw new Error("Cap isn't in the Applications folder.");
    const list: Recording[] = JSON.parse(await run(CLI, ["recordings", "list", "--json"]));
    setRecordings(list.sort((a, b) => b.name.localeCompare(a.name)));
  };
  useLoad(() => task.go("Looking for recordings…", refresh));
  // A recording made in Cap shows up here by itself.
  useEffect(() => {
    let last = -1;
    const timer = setInterval(async () => {
      const folder = await app.api.fs.stat(`${await app.api.fs.homeDir()}/${LIBRARY}`).catch(() => null);
      const changed = folder?.modifiedMs ?? 0;
      if (last !== -1 && changed !== last) await refresh().catch(() => undefined);
      last = changed;
    }, 3000);
    return () => clearInterval(timer);
  }, []);

  const add = (recording: Recording, separate: boolean) =>
    task.go("Exporting…", async () => {
      const base = `${await outputFolder("Cap")}/${recording.name.replace(/[/:]/g, "-")}-${stamp()}`;
      const out = separate ? base : `${base}.mp4`;
      const job = await start(CLI, ["export", recording.path, ...(separate ? ["--tracks", "all"] : ["--quality", "maximum"]), "--output", out, "--json"]);
      const done = await finish(job, async () => {
        const [, now, total] = [...(await read(job, "out")).matchAll(/"rendered_count":(\d+),"total_frames":(\d+)/g)].at(-1) ?? [];
        if (Number(total)) task.say(`Exporting: ${Math.round((Number(now) / Number(total)) * 100)}%`);
      });
      const problem = /"type":"Error","error":"([^"]+)/.exec(done.out)?.[1];
      if (done.code !== 0 || problem) throw new Error(problem || done.err.trim().split("\n").at(-1) || "The export didn't finish.");
      const files: string[] = separate
        ? (await app.api.fs.listDir(out)).entries.filter((entry: { isFile: boolean }) => entry.isFile).map((entry: { path: string }) => entry.path)
        : [out];
      await app.api.media.importFiles(files, { addToTimeline: true });
      return `${recording.name} is on the timeline.`;
    });

  return (
    <Panel>
      <Button main label="Record in Cap" onClick={() => app.api.shell.exec("/usr/bin/open", [APP])} />
      <Status text={task.text} error={task.error} />
      {recordings?.length === 0 ? <Text quiet>No recordings yet. Record in Cap, and it shows up here.</Text> : null}
      {(recordings ?? []).map((recording) => (
        <Item key={recording.path} name={recording.name}>
          <Button main label="Add Video" disabled={task.busy} onClick={() => add(recording, false)} />
          {recording.recordingType === "studio" ? (
            <Button label="Add as Separate Files" disabled={task.busy} onClick={() => add(recording, true)} />
          ) : null}
          <Button label="Show in Finder" onClick={() => app.api.shell.revealInFinder(recording.path)} />
        </Item>
      ))}
      <Button label="Refresh" disabled={task.busy} onClick={() => task.go("Looking for recordings…", refresh)} />
    </Panel>
  );
}
