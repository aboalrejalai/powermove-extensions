---
tags: [skill-creator]
max_turns: 40
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

I wrote this extension for Powermove and it shows up fine under the video but nothing happens when I press the button. code: export function activate(api){ api.slots.contribute('viewer.bottom', () => <button onClick={() => api.workspace.runCommand('split')}>Cut</button>) }
