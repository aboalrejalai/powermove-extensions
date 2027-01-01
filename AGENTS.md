# Instructions for coding agents

This repository holds extensions for Powermove, a native Mac video editor, and the skill to build more. Everything here is written in English.

**Before you build, change or debug an extension, read [skills/powermove-extension-builder/SKILL.md](skills/powermove-extension-builder/SKILL.md).** It has the limits of the app, working templates and the script that installs and tests an extension.

## Where things are

- One folder per extension at the top level, named after its manifest `id`.
- `shared/panel.tsx`: pieces used by several panels. After changing it, run `node scripts/sync.mjs`; never edit the copies.
- `docs/agent-providers.md`: how an extension adds an agent to the Agent panel.
- `agent-plus/.forked-from/`: the untouched original. Do not edit it.

## Checks

```bash
python3 skills/powermove-extension-builder/scripts/powermove.py check montage-kit agent-plus gemini-provider arabic-captions cap-link effectcraft-link filmcraft-link
```
```bash
bun test
```

## Every change

Raise `version` in the extension's `manifest.json` by one (`0.0.2` to `0.0.3`) and add a `## 0.0.3` section to its `CHANGELOG.md`. Test in a spare project, never in someone's film. Never commit keys, personal paths or recordings.
