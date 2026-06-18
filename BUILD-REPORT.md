# BUILD-REPORT — TrimBot v0.1.0

## What was built

MCP server that shells out to `knip --reporter json`, parses the output, and exposes findings via:

- **2 tools**: `analyze(path?)`, `get-summary()`
- **3 resources**: `trimbot://unused-files`, `trimbot://dead-exports`, `trimbot://stray-deps`

All state is in-process (no DB, no files written). Resources are read-only mirrors of the last `analyze` call.

## File listing

```
trim-bot/
├── package.json            — bin: trimbot → src/server.mjs
├── src/
│   └── server.mjs          — MCP server (all logic, ~150 lines)
├── fixtures/
│   └── sample-knip.json    — demo fixture (3 unused files, 4 dead exports, 2 stray deps)
├── README.md
└── BUILD-REPORT.md
```

## How to run

```bash
cd incubator/trim-bot
npm install
npm start          # stdio MCP server, ready for Claude Desktop
```

Or directly:
```bash
npx trimbot
```

## How to demo (fixture mode)

Run `analyze` from any directory that has no `package.json` — the server returns fixture data automatically. No knip install, no real project needed.

## How to test against a real project

```
analyze({ "path": "/absolute/path/to/any-npm-project" })
```

knip is fetched on first use via `npx --yes knip`. Subsequent calls reuse the npx cache.

## Known limitations

1. **knip version pinning** — `npx --yes knip` pulls the latest knip. A future version may change the JSON schema; the parser is defensive but not guaranteed forward-compatible.
2. **No streaming** — large projects can make knip slow (30–60 s). The MCP call blocks until knip exits.
3. **Single cache slot** — `get-summary` and resources always reflect the last `analyze` call. Multiple concurrent clients share the same in-process cache.
4. **knip config not forwarded** — uses knip's auto-discovery. Projects with non-standard entry points may need a `knip.json` in the target directory.
5. **No persistent storage** — cache is lost when the server process restarts.
