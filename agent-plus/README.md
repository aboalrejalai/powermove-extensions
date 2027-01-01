# Agent Plus

Powermove's own Agent panel with two additions:

- **Right-to-left text.** Arabic messages, lists, quotes, tables and the message box start from the right. English stays as it was.
- **Room for more agents.** Other extensions can add an agent to the model button, next to Claude Code and Codex. It gets the same threads, message queue, Stop button and message box.

[Gemini Provider](../gemini-provider) is the first one. To add another, see [Add an agent](../docs/agent-providers.md).

## Good to know

- It replaces the built-in Agent while it is on. Turn it off to go back.
- An added agent takes text only and follows its own rules, so attachments and the Approvals button are off while one is chosen.
- Each project keeps its last 20 threads with added agents.
- It is a copy of the Agent version named in `manifest.json`. When Powermove updates its Agent, this copy has to be updated too.

Made for Powermove 2.1.2 or newer.

## License

Agent Plus is a changed copy of Powermove's Agent, so it keeps that project's license, [AGPL-3.0-or-later](LICENSE).
