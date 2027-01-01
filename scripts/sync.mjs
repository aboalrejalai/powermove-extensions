// Copies shared/panel.tsx into every extension that imports it: node scripts/sync.mjs
import { copyFileSync, existsSync, readdirSync, readFileSync } from "node:fs";

for (const id of readdirSync(".")) {
  if (!existsSync(`${id}/index.tsx`) || !readFileSync(`${id}/index.tsx`, "utf8").includes('from "./panel"')) continue;
  copyFileSync("shared/panel.tsx", `${id}/panel.tsx`);
  console.log(id);
}
