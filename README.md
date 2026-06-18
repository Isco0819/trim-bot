# TrimBot — MCP Server for Dead-Code Analysis

TrimBot wraps [knip](https://github.com/webpro-nl/knip) and exposes its findings as MCP resources and tools, so any MCP-compatible client (Claude Desktop, Claude Code, etc.) can query dead code without leaving the AI interface.

## What it exposes

### Tools

| Tool | Input | What it does |
|---|---|---|
| `analyze` | `{ path?: string }` | Runs `npx knip --reporter json` in the target directory and caches results. Falls back to a bundled fixture when no `package.json` is found. |
| `get-summary` | — | Returns counts by category from the last `analyze` call. |

### Resources

| URI | Contents |
|---|---|
| `trimbot://unused-files` | Files never imported anywhere |
| `trimbot://dead-exports` | Exported symbols with no external consumers |
| `trimbot://stray-deps` | Packages used in source but absent from `package.json` |

Resources return `{"error":"No data yet — call analyze first"}` until `analyze` has been called.

## Requirements

- Node.js 20+
- No paid APIs — knip runs fully local

## Install & run

```bash
# one-shot with npx (no install needed)
npx trimbot

# or install locally
npm install
npm start
```

## Add to Claude Desktop

In `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS):

```json
{
  "mcpServers": {
    "trimbot": {
      "command": "npx",
      "args": ["trimbot"]
    }
  }
}
```

Then ask Claude: *"Analyze the project at `/path/to/myapp` for dead code"*

## Demo mode (no project needed)

When `analyze` is called in a directory without a `package.json`, TrimBot returns results from `fixtures/sample-knip.json`. This lets you test the full MCP flow anywhere.

## Sample session

```
→ analyze({ "path": "/path/to/myapp" })
← { unusedFiles: [...], deadExports: [...], strayDeps: [...] }

→ get-summary()
← { unusedFiles: 3, deadExports: 7, deadExportFiles: 3, strayDeps: 2 }

→ read trimbot://dead-exports
← [ { file: "src/lib/formatter.ts", exports: [{name:"formatDate",line:12}, ...] }, ... ]
```
