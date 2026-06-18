#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { execa } from "execa";
import { existsSync, readFileSync } from "fs";
import { resolve, join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURE_PATH = join(__dirname, "../fixtures/sample-knip.json");

// In-memory cache from last analyze() call
let cache = null;

function loadFixture() {
  return JSON.parse(readFileSync(FIXTURE_PATH, "utf-8"));
}

function parseKnipOutput(raw) {
  const unusedFiles = Array.isArray(raw.files) ? raw.files : [];

  const deadExports = [];
  if (Array.isArray(raw.issues)) {
    for (const issue of raw.issues) {
      const exports = issue.exports ?? [];
      if (exports.length > 0) {
        deadExports.push({
          file: issue.file,
          exports: exports.map((e) => ({ name: e.name ?? String(e), line: e.line ?? null })),
        });
      }
    }
  }

  const strayDeps = [];
  if (Array.isArray(raw.unlisted)) {
    for (const dep of raw.unlisted) {
      strayDeps.push({
        name: dep.name ?? String(dep),
        file: dep.file ?? null,
        line: dep.line ?? null,
      });
    }
  }

  return { unusedFiles, deadExports, strayDeps };
}

async function runAnalysis(targetPath) {
  const cwd = targetPath ? resolve(targetPath) : process.cwd();
  const hasPkg = existsSync(join(cwd, "package.json"));

  let raw, isFixture;

  if (!hasPkg) {
    raw = loadFixture();
    isFixture = true;
  } else {
    // knip exits 1 when it finds issues — that's normal, so reject:false
    const result = await execa("npx", ["--yes", "knip", "--reporter", "json"], {
      cwd,
      reject: false,
    });
    const stdout = (result.stdout ?? "").trim();
    if (!stdout) throw new Error(`knip produced no output. stderr: ${result.stderr}`);
    raw = JSON.parse(stdout);
    isFixture = false;
  }

  const findings = parseKnipOutput(raw);
  cache = { ...findings, isFixture, analyzedPath: cwd };
  return cache;
}

// ── Server setup ────────────────────────────────────────────────────────────

const server = new Server(
  { name: "trimbot", version: "0.1.0" },
  { capabilities: { resources: {}, tools: {} } }
);

// ── Tools ────────────────────────────────────────────────────────────────────

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "analyze",
      description:
        "Run knip on a project and return structured dead-code findings. Falls back to a bundled fixture when no package.json is found.",
      inputSchema: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Absolute or relative path to the project root (defaults to cwd)",
          },
        },
      },
    },
    {
      name: "get-summary",
      description: "Return counts per category from the last analyze() call.",
      inputSchema: { type: "object", properties: {} },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args } = req.params;

  if (name === "analyze") {
    const findings = await runAnalysis(args?.path);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              unusedFiles: findings.unusedFiles,
              deadExports: findings.deadExports,
              strayDeps: findings.strayDeps,
              isFixture: findings.isFixture,
              analyzedPath: findings.analyzedPath,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (name === "get-summary") {
    if (!cache) {
      return {
        content: [{ type: "text", text: JSON.stringify({ error: "No data yet — call analyze first" }) }],
      };
    }
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              unusedFiles: cache.unusedFiles.length,
              deadExports: cache.deadExports.reduce((n, f) => n + f.exports.length, 0),
              deadExportFiles: cache.deadExports.length,
              strayDeps: cache.strayDeps.length,
              isFixture: cache.isFixture,
              analyzedPath: cache.analyzedPath,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  throw new Error(`Unknown tool: ${name}`);
});

// ── Resources ────────────────────────────────────────────────────────────────

server.setRequestHandler(ListResourcesRequestSchema, async () => ({
  resources: [
    {
      uri: "trimbot://unused-files",
      name: "Unused Files",
      description: "Files that are never imported anywhere in the project",
      mimeType: "application/json",
    },
    {
      uri: "trimbot://dead-exports",
      name: "Dead Exports",
      description: "Exported symbols that are never consumed outside their file",
      mimeType: "application/json",
    },
    {
      uri: "trimbot://stray-deps",
      name: "Stray Dependencies",
      description: "Packages imported in source but not declared in package.json",
      mimeType: "application/json",
    },
  ],
}));

server.setRequestHandler(ReadResourceRequestSchema, async (req) => {
  const { uri } = req.params;

  if (!cache) {
    return {
      contents: [
        {
          uri,
          mimeType: "application/json",
          text: JSON.stringify({ error: "No data yet — call the analyze tool first" }),
        },
      ],
    };
  }

  let data;
  if (uri === "trimbot://unused-files") data = cache.unusedFiles;
  else if (uri === "trimbot://dead-exports") data = cache.deadExports;
  else if (uri === "trimbot://stray-deps") data = cache.strayDeps;
  else throw new Error(`Unknown resource URI: ${uri}`);

  return {
    contents: [{ uri, mimeType: "application/json", text: JSON.stringify(data, null, 2) }],
  };
});

// ── Start ────────────────────────────────────────────────────────────────────

const transport = new StdioServerTransport();
await server.connect(transport);
