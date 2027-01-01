// Checks one extension and zips its folder: node scripts/pack.mjs <id> [version]
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";

const [id, expected] = process.argv.slice(2);
const fail = (message) => {
  console.error(message);
  process.exit(1);
};
if (!/^[a-z0-9][a-z0-9-]{1,63}$/.test(id ?? "")) fail("Usage: node scripts/pack.mjs <extension-id> [version]");
if (!existsSync(`${id}/manifest.json`)) fail(`No extension at ${id}/`);

const manifest = JSON.parse(readFileSync(`${id}/manifest.json`, "utf8"));
if (manifest.id !== id) fail(`manifest.json says id "${manifest.id}", the folder is "${id}"`);
if (!/^\d+\.\d+\.\d+$/.test(manifest.version)) fail(`Invalid version "${manifest.version}"`);
if (expected && manifest.version !== expected) fail(`The tag says ${expected}, manifest.json says ${manifest.version}`);
if (!existsSync(`${id}/${manifest.entry}`)) fail(`Missing entry ${manifest.entry}`);
if (!readFileSync(`${id}/CHANGELOG.md`, "utf8").includes(`## ${manifest.version}\n`)) fail(`CHANGELOG.md has no notes for ${manifest.version}`);

mkdirSync("dist", { recursive: true });
const file = `dist/${id}-${manifest.version}.zip`;
rmSync(file, { force: true });
execFileSync("zip", ["-qrX", file, id, "-x", "*.DS_Store"]);
console.log(file);
