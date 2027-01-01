# Add an agent to the Agent panel

Agent Plus draws the Agent panel and keeps the threads. A provider is a separate extension that offers models and answers messages. They talk through Powermove's extension messages, so a provider never touches the panel's code, and the panel knows no provider by name. [Gemini Provider](../gemini-provider/index.ts) is a complete example.

Messages stay inside one window and hold up to 1 MB.

## From the panel: channel `agent-providers`

| Message | Meaning |
| --- | --- |
| `{ type: "hello" }` | The panel has started. Send your offer |
| `{ type: "run", provider, run, text, model, effort, conversation }` | Answer this message, if `provider` is your id. `run` names this answer. `conversation` is the value you gave earlier in this thread, or `null` |
| `{ type: "stop", run }` | The person pressed Stop. Answer with `failed` within five seconds, or the panel stops waiting |

## From a provider: channel `agent-panel`

| Message | Meaning |
| --- | --- |
| `{ type: "offer", provider: { id, name, account, models } }` | Put me in the list. `models` is a list of `{ id, name, efforts }` |
| `{ type: "progress", run, text, doing, conversation }` | The whole answer so far, and what is happening now |
| `{ type: "done", run, text, conversation }` | The finished answer |
| `{ type: "failed", run, error, text, conversation }` | It could not be answered. `error` is shown to the person |
| `{ type: "gone", id }` | Take me out of the list |

`id` starts with a letter and has 2 to 41 of `a-z 0-9 -`. The built-in ids `aero`, `claude`, `chatgpt` and `compatible` are taken.

## The smallest provider

```ts
export function activate(api) {
  const tell = (message) => void api.messages.send("agent-panel", message);
  const offer = () => tell({
    type: "offer",
    provider: { id: "echo", name: "Echo", account: "This Mac", models: [{ id: "echo-1", name: "Echo 1", efforts: [] }] },
  });
  const stop = api.messages.on("agent-providers", (message) => {
    if (message?.type === "hello") offer();
    if (message?.type === "run" && message.provider === "echo")
      tell({ type: "done", run: message.run, text: message.text });
  });
  offer(); // the panel may have started first
  return () => {
    stop();
    tell({ type: "gone", id: "echo" });
  };
}
```

## Before you share one

- Say in the README where messages go and which program runs.
- Use a sign-in the person already has. If a key is unavoidable, keep it in the Keychain, never in the source.
- To let the agent edit the project, connect it to Powermove's MCP server: `/Applications/Powermove.app/Contents/MacOS/Powermove --powermove-mcp`.
- Allow it Powermove's tools only, unless the person chose more.
