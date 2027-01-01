/** Turns the words a recording says into captions on the composition's clock. */
export type Word = { word: string; start: number; end: number };
export type Clip = { id: string; start: number; end: number; sourceIn: number; speed: number };
export type Cue = { start: number; end: number; text: string };

const PAUSE = 0.6;
const ENDS = /[.؟?!…]$/;
/** Commas and full stops read as noise in short captions; questions stay. */
const clean = (text: string) => text.replace(/[،,.؛;:…]+(?=\s|$)/g, "").replace(/\s+/g, " ").trim();

export function group(words: Word[], most: number, letters = Infinity): Word[][] {
  const lines: Word[][] = [];
  let line: Word[] = [];
  words.forEach((word, i) => {
    line.push(word);
    const next = words[i + 1];
    const long = next && line.concat(next).reduce((sum, item) => sum + item.word.length, 0) > letters;
    if (!next || long || line.length >= most || ENDS.test(word.word.trim()) || next.start - word.end > PAUSE) {
      lines.push(line);
      line = [];
    }
  });
  return lines;
}

/** Every clip that plays the recording gets the words it plays, cut points included. */
export function cues(words: Word[], clips: Clip[], most: number, letters = Infinity): Cue[] {
  const all = clips.flatMap((clip) => {
    const sourceEnd = clip.sourceIn + (clip.end - clip.start) * clip.speed;
    const heard = words.filter((word) => (word.start + word.end) / 2 >= clip.sourceIn && (word.start + word.end) / 2 < sourceEnd);
    const time = (source: number) => Math.min(clip.end, Math.max(clip.start, clip.start + (source - clip.sourceIn) / clip.speed));
    return group(heard, most, letters).map((line) => ({
      start: time(line[0]!.start),
      end: time(line.at(-1)!.end),
      text: clean(line.map((word) => word.word).join("")),
    }));
  });
  const sorted = all.filter((cue) => cue.text && cue.end > cue.start).sort((a, b) => a.start - b.start);
  // A caption stays until the next one when the gap is too short to notice.
  return sorted.map((cue, i) => {
    const next = sorted[i + 1];
    const end = next && next.start - cue.end < 0.35 ? next.start : cue.end;
    return { ...cue, end: next ? Math.min(end, next.start) : end };
  }).filter((cue) => cue.end - cue.start > 0.05);
}
