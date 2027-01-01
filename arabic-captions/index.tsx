// Arabic Captions: writes captions from speech on this Mac with Whisper, then
// adds them as an ordinary Powermove captions layer you can edit and restyle.
import { useEffect, useState } from "powermove/hooks";
import { SegmentedControl } from "powermove/components";
import { app, Button, Field, finish, host, Item, Panel, query, run, start, Status, Text, useTask, type Json } from "./panel";
import { cues, type Word } from "./cues";
import { isArabic, ordered, plain } from "./order";

const MODEL = "mlx-community/whisper-large-v3-turbo";
const HERE = "Library/Application Support/com.zellzoi.powermove.native-beta/extensions/arabic-captions";

export function activate(api: unknown) {
  app.api = api;
}

type Voice = { asset: string; name: string; clips: Json[] };

/** The recordings the composition plays, each with the clips that play it. */
async function voices(): Promise<Voice[]> {
  const project = await query("project");
  const media = new Map<string, Json>(project.media.map((item: Json) => [item.id, item]));
  const found = new Map<string, Voice>();
  for (const layer of project.layers) {
    const asset = layer.content?.asset;
    if (!asset || layer.muted || !["audio", "video"].includes(media.get(asset)?.kind)) continue;
    const voice = found.get(asset) ?? { asset, name: media.get(asset).name, clips: [] };
    voice.clips.push(layer);
    found.set(asset, voice);
  }
  return [...found.values()];
}

async function whisper(): Promise<string> {
  const home = await app.api.fs.homeDir();
  for (const path of [`${home}/.local/bin/mlx_whisper`, "/opt/homebrew/bin/mlx_whisper", "/usr/local/bin/mlx_whisper"])
    if (await app.api.fs.exists(path)) return path;
  throw new Error("Whisper isn't installed. In Terminal: uv tool install mlx-whisper");
}

async function listen(path: string, language: string, say: (text: string) => void): Promise<Word[]> {
  const folder = (await run("/usr/bin/mktemp", ["-d", "-t", "arabic-captions"])).trim();
  try {
    const job = await start("/usr/bin/env", [
      "PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin",
      await whisper(), path, "--model", MODEL, "--language", language, "--word-timestamps", "True",
      "--condition-on-previous-text", "False", "--output-format", "json", "--output-name", "words", "--output-dir", folder, "--verbose", "False",
    ]);
    const done = await finish(job, (seconds) => say(`Listening… ${seconds}s`));
    if (done.code !== 0 || !(await app.api.fs.exists(`${folder}/words.json`))) throw new Error(done.err.trim().split("\n").at(-1) || "Whisper couldn't read this file.");
    const heard = JSON.parse(await app.api.fs.readText(`${folder}/words.json`));
    return heard.segments.flatMap((segment: Json) => segment.words ?? []);
  } finally {
    await run("/bin/rm", ["-r", folder]).catch(() => undefined);
  }
}

/** Runs a script with everything Powermove's agents can do. */
async function script(source: string): Promise<Json> {
  const home = await app.api.fs.homeDir();
  return JSON.parse(await run("/usr/bin/python3", [`${home}/${HERE}/powermove.py`], { stdin: source }));
}
/** How many letters fit on a line, by the shape of the frame. */
async function lineLength(): Promise<number> {
  const { width, height } = (await query("project")).activeComposition;
  return width > height ? 34 : width === height ? 24 : 18;
}

/** IBM Plex Sans Arabic when it is installed; otherwise the style's own font. */
async function arabicFont(): Promise<string | undefined> {
  for (const folder of [`${await app.api.fs.homeDir()}/Library/Fonts`, "/Library/Fonts"]) {
    if (!(await app.api.fs.exists(folder))) continue;
    if ((await app.api.fs.listDir(folder)).entries.some((entry: Json) => /^IBMPlexSansArabic-/i.test(entry.name))) return "IBM Plex Sans Arabic";
  }
}

export function view() {
  const task = useTask();
  const [list, setList] = useState<Voice[]>([]);
  const [chosen, setChosen] = useState("");
  const [language, setLanguage] = useState("ar");
  const [most, setMost] = useState("4");
  const [style, setStyle] = useState("classic");

  useEffect(() => {
    let live = true;
    const load = () => void voices().then((next) => live && setList(next)).catch(() => undefined);
    load();
    const off = app.api.events.on("document", load);
    return () => {
      live = false;
      off();
    };
  }, []);
  const voice = list.find((item) => item.asset === chosen) ?? (list.length === 1 ? list[0] : undefined);

  const make = () =>
    task.go("Finding the recording…", async () => {
      if (!voice) throw new Error("Choose the recording with the voice first.");
      const paths: [string, string | null][] = await script("return (await pm.media.list()).map((m) => [m.id, m.path]);");
      const path = paths.find(([id]) => id === voice.asset)?.[1];
      if (!path) throw new Error(`${voice.name} is missing from this Mac.`);
      const words = await listen(path, language, task.say);
      const current = (await voices()).find((item) => item.asset === voice.asset);
      if (!current) throw new Error("The clip was removed while listening.");
      const letters = await lineLength();
      const made = cues(words, current.clips.map((clip) => ({ id: clip.id, start: clip.start, end: clip.end, sourceIn: clip.sourceIn ?? 0, speed: clip.speed ?? 1 })), Number(most), letters * 2)
        .map((cue) => ({ ...cue, text: ordered(cue.text, letters) }));
      if (!made.length) throw new Error("No speech was heard in this recording.");
      const font = language === "ar" ? await arabicFont() : undefined;
      await host().apply("Add Captions", [{ type: "add_captions", name: "Captions", cues: made, language, style: font ? { preset: style, font } : style }]);
      return `${made.length} captions added. Undo takes them back.`;
    });

  /** Puts the words of every Arabic captions layer in reading order. */
  const fix = () =>
    task.go("Reading the captions…", async () => {
      const letters = await lineLength();
      const found: { layer: string; cues: { id: string; text: string }[] }[] = await script(
        "const out = []; for (const layer of await pm.layers.list()) if (layer.type === 'captions') out.push({ layer: layer.id, cues: (await pm.captions.cues(layer.id)).map((c) => ({ id: c.id, text: c.text })) }); return out;",
      );
      const edits = found
        .map(({ layer, cues: old }) => ({
          type: "edit_captions", target: layer, op: "update",
          cues: old.filter((cue) => isArabic(cue.text)).map((cue) => ({ id: cue.id, text: ordered(plain(cue.text), letters) })),
        }))
        .filter((edit) => edit.cues.length);
      if (!edits.length) return "There are no Arabic captions in this composition.";
      await host().apply("Fix Caption Word Order", edits);
      return "The words are in order.";
    });

  return (
    <Panel>
      <Field label="Voice">
        {list.length ? (
          list.map((item) => (
            <Item key={item.asset} name={item.name} chosen={voice?.asset === item.asset} onClick={() => setChosen(item.asset)} />
          ))
        ) : (
          <Text quiet>Add a video or a voice recording to the timeline first.</Text>
        )}
      </Field>
      <Field label="Spoken language">
        <SegmentedControl label="Spoken language" value={language} onChange={setLanguage} options={[{ id: "ar", label: "Arabic" }, { id: "en", label: "English" }]} />
      </Field>
      <Field label="Words in each caption">
        <SegmentedControl label="Words in each caption" value={most} onChange={setMost} options={["1", "2", "3", "4", "6"].map((id) => ({ id, label: id }))} />
      </Field>
      <Field label="Style">
        <SegmentedControl label="Style" value={style} onChange={setStyle} options={[{ id: "classic", label: "Classic" }, { id: "boxed", label: "Boxed" }, { id: "whisper", label: "Small" }]} />
      </Field>
      <Button main label="Make Captions" disabled={task.busy || !voice} onClick={make} />
      <Button label="Fix Word Order" disabled={task.busy} onClick={fix} />
      <Text quiet>If you change the words of a caption yourself, press Fix Word Order after.</Text>
      <Status text={task.text} error={task.error} />
    </Panel>
  );
}
