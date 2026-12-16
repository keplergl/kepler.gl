// Local adapter for the pinned kepler.gl bridge. No additional HTTP service.
const { execFile } = require("node:child_process");
const { existsSync } = require("node:fs");
const { createRequire } = require("node:module");
const path = require("node:path");
const { promisify } = require("node:util");
const { setTimeout: sleep } = require("node:timers/promises");

const opener = {
  name: "map_open-browser",
  commandId: "map.open-browser",
  description:
    "Open or reuse this session’s kepler.gl map in the local browser. Wait for connection and check toolsNegotiated. No URL or input required.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
};
// Some hosts cache tools/list before the page is connected. Advertise the
// page guide there, then defer to the negotiated catalog and upstream callTool.
const guide = {
  name: "kepler_get-map-skill",
  commandId: "kepler.get-map-skill",
  description: "Read the connected map's guide after negotiation and before editing.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
};
const imports = new Set(["map_load-data", "map_open-project"]);

function compatible(tool) {
  if (!imports.has(tool.name) || !tool.inputSchema.oneOf) return tool;
  // Claude hides root unions. Keep both fields and enforce XOR in callTool.
  const { oneOf, ...inputSchema } = tool.inputSchema;
  return {
    ...tool,
    inputSchema,
    description: "Supply exactly one of filePath or url. " + tool.description,
  };
}

async function openLocal(url) {
  if (!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/$/.test(url) || !new URL(url).port)
    throw Error("Unexpected bridge launcher");
  const command = {
    darwin: "/usr/bin/open",
    win32: "explorer.exe",
    linux: "xdg-open",
  }[process.platform];
  if (!command) throw Error("No desktop browser opener on this platform");
  await promisify(execFile)(command, [url], {
    timeout: 10000,
    windowsHide: true,
  });
}

function adapter(Base, open = openLocal, waitMs = 25000) {
  return class LocalBridge extends Base {
    getTools() {
      const tools = super.getTools().map(compatible);
      if (!this.connected && !tools.some((tool) => tool.name === guide.name))
        tools.push(guide);
      return [...tools, opener];
    }
    async launch() {
      let status = this.getStatus();
      if (!status.connected) {
        try {
          await open(status.launcherUrl);
          status = this.getStatus();
        } catch {
          return {
            ...status,
            launchState: "failed",
            guidance:
              "Could not start the browser. Open launcherUrl locally and check map_get-status.",
          };
        }
      }
      const until = Date.now() + waitMs;
      while (!(status.connected && status.toolsNegotiated) && Date.now() < until) {
        await sleep(400);
        status = this.getStatus();
      }
      if (status.connected && status.toolsNegotiated)
        return {
          ...status,
          launchState: "ready",
          nextStep: "Read kepler_get-map-skill, then inspect map_get-dataset-context before editing.",
        };
      return {
        ...status,
        launchState: "pending",
        guidance:
          "Check the local network prompt in the map tab, then call map_get-status.",
      };
    }
    async callTool(name, input = {}) {
      if (name === opener.name) {
        if (Object.keys(input).length)
          throw Error("map_open-browser takes no arguments");
        this.opening ??= this.launch().finally(() => {
          this.opening = null;
        });
        const data = await this.opening;
        const success = data.launchState === "ready";
        // The MCP transport forwards only error text on failure.
        return {
          success,
          commandId: opener.commandId,
          data,
          ...(success ? {} : { error: [data.launchState, data.guidance, data.launcherUrl].join(" ") }),
        };
      }
      if (imports.has(name)) {
        const keys = ["filePath", "url"].filter((k) => Object.hasOwn(input, k));
        if (
          keys.length !== 1 ||
          typeof input[keys[0]] !== "string" ||
          !input[keys[0]].trim()
        )
          throw Error("Provide exactly one non-empty url or filePath.");
      }
      return super.callTool(name, input);
    }
  };
}

async function main() {
  // npm exec puts its private package installation on PATH. Resolve the SDK
  // beside kepler-mcp, independent of the user's current project.
  const bin = process.env.PATH.split(path.delimiter).find(
    (dir) =>
      path.basename(dir) === ".bin" &&
      existsSync(path.resolve(dir, "../@kepler.gl/mcp/package.json"))
  );
  if (!bin)
    throw Error("Missing @kepler.gl/mcp. Start with the plugin manifest.");
  const manifest = path.resolve(bin, "../@kepler.gl/mcp/package.json");
  const local = createRequire(manifest);
  const { version } = local(manifest);
  if (version !== process.argv[2])
    throw Error("Unexpected kepler.gl bridge version");
  const { KeplerMcpBridge } = local("@kepler.gl/mcp/server");
  // The pinned package exposes its bridge publicly and ships its protocol
  // factory alongside it. Keep upstream resource and cancellation handling.
  const { createKeplerMcpServer } = local("./dist/cjs/server/mcp-server.js");
  const { StdioServerTransport } = local(
    "@modelcontextprotocol/sdk/server/stdio.js"
  );
  const Bridge = adapter(KeplerMcpBridge);
  const bridge = new Bridge({
    host: "127.0.0.1",
    port: 0,
    mapUrl: "https://kepler.gl/demo",
  });
  await bridge.start();
  const server = createKeplerMcpServer(bridge, version);
  const shutdown = () => bridge.close().finally(() => process.exit(0));
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  process.stdin.once("end", shutdown);
  await server.connect(new StdioServerTransport());
}
if (require.main === module)
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
module.exports = { adapter, openLocal };
