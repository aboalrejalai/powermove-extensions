/** Right-to-left text: the first letter of a paragraph decides its direction. */
export function isRtl(text: string): boolean {
  const letter = /[A-Za-z\u00C0-\u024F\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/.exec(text)?.[0];
  return !!letter && letter >= "\u0590";
}
/** Marks the start of each right-to-left line. The mark is never drawn. */
export const mark = (text: string) =>
  text.split("\n").map((line) => (isRtl(line) ? `\u202B${line}\u202C` : line)).join("\n");
