<div align="center">

![Powermove Extensions: open-source plugins for the Powermove video editor](docs/poster.webp)

# Powermove Extensions

**Free, open-source plugins for the [Powermove](https://github.com/iterative-computer/powermove) video editor on Mac, and the agent skill to build your own.**

Cutting buttons, playback controls, Arabic captions, Gemini in the Agent panel, and a skill that teaches Claude Code, Codex, Gemini or any other coding agent to write a Powermove extension that really runs.

[Extensions](#extensions) · [Agent skill](#agent-skill) · [Install](#install) · [Build your own](#build-your-own-extension) · [FAQ](#faq)

![Powermove 2.1.2 or newer](https://img.shields.io/badge/Powermove-2.1.2%2B-FA6310?style=flat-square)
![macOS on Apple silicon](https://img.shields.io/badge/macOS-Apple%20silicon-111111?style=flat-square&logo=apple)
![Extension API 4](https://img.shields.io/badge/extension%20API-4-111111?style=flat-square)
[![License: MIT](https://img.shields.io/badge/license-MIT-111111?style=flat-square)](#license)

</div>

![Montage Kit in Powermove: cutting buttons above the timeline and playback controls under the video](docs/montage-kit.png)

## Extensions

| Extension | What it adds to Powermove | Version |
| --- | --- | --- |
| [**Montage Kit**](montage-kit) | Cutting buttons above the timeline and playback controls under the video, for people who would rather click than learn shortcuts | 0.0.3 |
| [**Agent Plus**](agent-plus) | The Agent panel with right-to-left text for Arabic, and room for more AI agents | 0.0.4 |
| [**Gemini Provider**](gemini-provider) | Gemini next to Claude Code and Codex in the Agent panel, with your Google sign-in and no API key. Needs Agent Plus | 0.0.1 |
| [**Arabic Captions**](arabic-captions) | Arabic and English captions from speech, made on your Mac, with the words in the right order | 0.0.1 |
| [**Cap Link**](cap-link) | Record your screen in Cap and add the recording to the timeline | 0.0.1 |
| [**EffectCraft Link**](effectcraft-link) | Add a motion graphic from EffectCraft, with a transparent background if you want | 0.0.1 |
| [**FilmCraft Link**](filmcraft-link) | Add a finished FilmCraft sequence | 0.0.1 |

Each one is separate. Take only what you need.

## Agent skill

A skill is a folder of instructions that a coding agent reads when a task calls for it. This one works with Claude Code, Codex, Gemini, Cursor and any other agent that can read files and run a shell.

| Skill | What your agent can do with it |
| --- | --- |
| [**powermove-extension-builder**](skills/powermove-extension-builder) | Turn "I wish Powermove could…" into an extension that is installed and tried. It knows what the app allows, what it silently ignores, and how to test its own work |

## Install

### An extension

1. Get the extension's folder: download its `.zip` from [Releases](../../releases) and unzip it, or take the folder from this repository.
2. In Powermove, open the Extensions window and choose **Made by You**.
3. Drop the folder onto the page.

To update, remove the version you have and add the new folder.

With a terminal, Powermove open and a project open, one command does the same and replaces an older version by itself:

```bash
python3 skills/powermove-extension-builder/scripts/powermove.py install montage-kit
```

> Extensions added from a folder run with full access to the app, so read the code first. Each README here says which programs an extension runs and where data goes.

### The skill

```bash
npx skills add aboalrejalai/powermove-extensions
```

Or copy the folder from `skills/` to where your agent keeps its skills, such as `~/.claude/skills/` for Claude Code. An agent that opens this repository finds them by itself through [AGENTS.md](AGENTS.md).

## Build your own extension

Open this repository in your coding agent, open a spare project in Powermove, and say what you want:

> Build me a Powermove extension that lists the gaps in my timeline and takes me to each one.

The agent checks the idea against the app's limits, starts from a working template, installs the extension into the running app, tries it, and tells you what it could not try. No restart is needed, and **Undo Extension Change** in the command palette takes it back.

Without an agent, the same tools work by hand:

```bash
python3 skills/powermove-extension-builder/scripts/powermove.py new panel clip-notes "Clip Notes"
```
```bash
python3 skills/powermove-extension-builder/scripts/powermove.py check clip-notes
```

| Read | For |
| --- | --- |
| [Limits](skills/powermove-extension-builder/references/limits.md) | What a Powermove plugin can and cannot do, with the exact numbers and the known bugs |
| [Recipes](skills/powermove-extension-builder/references/recipes.md) | Working code for panels, buttons, commands, effects, programs and web services |
| [Add an agent](docs/agent-providers.md) | How to put another AI service in the Agent panel |

## FAQ

**What is Powermove?**
A free, open-source, native video and motion editor for Macs with Apple silicon. It loads extensions while it runs.

**Are extensions and plugins the same thing here?**
Yes. Powermove calls them extensions.

**Can I use Gemini in Powermove?**
Yes. Install Agent Plus and Gemini Provider, and sign in to Google's `agy` command line once.

**Does anything get uploaded?**
Captions and recordings stay on your Mac. Gemini Provider sends your messages, and what Gemini reads from the project, to Google through your own account.

**Will an update of Powermove break them?**
They use the app's extension API, which grows without removing things. Two are more exposed: Agent Plus is a copy of a built-in panel, and Montage Kit uses the app's control service, which the typed API leaves out.

**Can I add an extension here?**
Yes. See [Contributing](#contributing).

## Contributing

Bug reports and ideas are welcome in [Issues](../../issues). For an extension or a fix, follow [AGENTS.md](AGENTS.md): one folder per extension, a README that says what it runs and where data goes, a raised version and a changelog line. The checks run on every pull request.

```text
montage-kit/, agent-plus/, …   one folder per extension
skills/                        the agent skill
shared/panel.tsx               pieces several panels use; node scripts/sync.mjs copies it into them
docs/                          pictures and the agent protocol
tests/                         bun test
scripts/pack.mjs               zips one extension for a release
```

A tag such as `montage-kit-v0.0.3` makes a release with the `.zip` attached.

## License

[MIT](LICENSE), except [Agent Plus](agent-plus), which is a changed copy of Powermove's Agent and keeps its license, AGPL-3.0-or-later.

Made by [Mohammed Abo Alrejal](https://aboalrejal.com). This is an independent project, not made by or affiliated with the Powermove team. Powermove, Claude, Codex, Gemini and Cap belong to their owners.
