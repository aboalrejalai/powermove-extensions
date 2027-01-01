# Gemini Provider

Adds Gemini to the model button of Powermove's Agent panel, next to Claude Code and Codex. It uses your own Google sign-in, so there is no API key to paste.

![Gemini chosen in the message box of Powermove's Agent panel](../docs/gemini-provider.png)

## Needs

- [Agent Plus](../agent-plus), the Agent panel with room for more agents. Install both.
- Google's Antigravity command line, `agy`, signed in. Run `agy` once in Terminal to sign in, then restart Powermove.

## Use it

Open the model button under the message box and pick Gemini, then a model and an effort. Threads, the message queue and Stop work as they do for the other agents.

Gemini edits the open project through Powermove's own MCP server. The extension adds that server to `agy` the first time you ask. It takes text only, so attachments are off while Gemini is chosen.

## Permissions

It declares full access because it runs a program on your Mac: `agy`. Your messages, and what Gemini reads from the project to answer them, go to Google through your account. Gemini may use Powermove's tools only: no files, no web, no terminal.

Turn the extension off and Gemini leaves the list. Your threads are kept.

Made for Powermove 2.1.2 or newer.
