"""Runs one script in the open project through Powermove's own MCP server and
prints what it returns. Extensions can't read a media file's path or a caption's
words themselves; that server can. The script comes on standard input."""
import json
import subprocess
import sys

app = subprocess.Popen(
    ["/Applications/Powermove.app/Contents/MacOS/Powermove", "--powermove-mcp"],
    stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
)


def send(message):
    app.stdin.write(json.dumps({"jsonrpc": "2.0", **message}) + "\n")
    app.stdin.flush()


def ask(number, method, params):
    send({"id": number, "method": method, "params": params})
    for line in app.stdout:
        reply = json.loads(line)
        if reply.get("id") == number:
            return reply["result"]
    sys.exit("Powermove didn't answer.")


def tool(number, name, arguments):
    reply = ask(number, "tools/call", {"name": name, "arguments": arguments})
    text = "".join(part.get("text", "") for part in reply["content"])
    if reply.get("isError"):
        sys.exit(text[:300])
    return text


try:
    ask(1, "initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "arabic-captions", "version": "0.0.1"}})
    send({"method": "notifications/initialized"})
    tool(2, "start_session", {"prompt": "Arabic Captions"})
    found = json.loads(tool(3, "run_script", {"script": sys.stdin.read()}))
    tool(4, "finish_session", {"commit": True})
    print(json.dumps(found.get("value")))
finally:
    app.terminate()
