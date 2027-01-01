/** Powermove's caption renderer places the words of a line one by one from the
 * left, so Arabic lines read backwards. Joined into one piece, a line is shaped
 * whole and reads correctly. The joiner is drawn as a space but isn't one, and
 * the marks around the line say it runs right to left. */
const JOIN = "\u0001";
const MARKS = /[\u202B\u202C\u200F]/g;
const ARABIC = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/;
const LATIN = /[A-Za-z0-9]/;

export const isArabic = (text: string) => ARABIC.test(text);
export const plain = (text: string) => text.replace(MARKS, "").split(JOIN).join(" ").replace(/\s+/g, " ").trim();

/** One or two lines of about the same length. */
export function lines(text: string, most: number): string[] {
  const words = plain(text).split(" ");
  if (words.join(" ").length <= most || words.length < 2) return [words.join(" ")];
  let best = 1;
  const longer = (at: number) => Math.max(words.slice(0, at).join(" ").length, words.slice(at).join(" ").length);
  for (let at = 2; at < words.length; at++) if (longer(at) < longer(best)) best = at;
  return [words.slice(0, best).join(" "), words.slice(best).join(" ")];
}

export function ordered(text: string, most: number): string {
  if (!isArabic(text)) return text;
  return lines(text, most)
    .map((line) => {
      const joined = line.split(" ").reduce((out, word) => {
        const leavesLatin = LATIN.test(out.at(-1) ?? "") && isArabic(word);
        return out + (leavesLatin ? "\u200F" : "") + JOIN + word;
      });
      return `\u202B${joined}\u202C`;
    })
    .join("\n");
}
