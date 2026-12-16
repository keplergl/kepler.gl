const test = require("node:test");
const assert = require("node:assert/strict");
const { adapter, openLocal } = require("../../plugins/kepler-gl-live/bridge.cjs");
class Mock {
  getTools() {
    return ["map_load-data", "map_open-project"].map((name) => ({
      name,
      description: "Import",
      inputSchema: {
        type: "object",
        properties: { filePath: { type: "string" }, url: { type: "string" } },
        oneOf: [{ required: ["filePath"] }, { required: ["url"] }],
      },
    }));
  }
  getStatus() {
    return {
      connected: !!this.ready,
      toolsNegotiated: !!this.ready,
      launcherUrl: "http://127.0.0.1:23456/",
    };
  }
  callTool(name, args) {
    return args;
  }
}
test("schema and runtime preserve exactly one input", async () => {
  const Bridge = adapter(Mock);
  const bridge = new Bridge();
  for (const t of bridge
    .getTools()
    .filter((t) => t.name !== "map_open-browser")) {
    assert.equal(t.inputSchema.oneOf, undefined);
    assert.deepEqual(Object.keys(t.inputSchema.properties), [
      "filePath",
      "url",
    ]);
    for (const bad of [
      {},
      { url: "" },
      { filePath: " " },
      { url: "x", filePath: "y" },
      { url: null },
    ])
      await assert.rejects(bridge.callTool(t.name, bad), /exactly one/);
    for (const good of [{ url: "https://example.org" }, { filePath: "/x.csv" }])
      assert.deepEqual(await bridge.callTool(t.name, good), good);
  }
});
test("launcher accepts no external arguments and reuses one session", async () => {
  let count = 0;
  const Bridge = adapter(
    Mock,
    async (url) => {
      count++;
      assert.equal(url, "http://127.0.0.1:23456/");
      bridge.ready = true;
    },
    1000
  );
  const bridge = new Bridge();
  await assert.rejects(
    bridge.callTool("map_open-browser", { url: "https://example.org" })
  );
  const open = () => bridge.callTool("map_open-browser");
  const results = await Promise.all([open(), open()]);
  assert(results.every((r) => r.data.toolsNegotiated));
  await open();
  assert.equal(count, 1);
});
test("blocked or pending browser stays disconnected and exposes a local fallback", async () => {
  for (const fn of [
    async () => {
      throw Error();
    },
    async () => {},
  ]) {
    const Bridge = adapter(Mock, fn, 0);
    const r = await new Bridge().callTool("map_open-browser");
    assert(!r.data.toolsNegotiated);
    assert.match(r.data.guidance, /launcherUrl|prompt/);
  }
  for (const url of [
    "https://example.org",
    "http://127.0.0.1:9988/?token=x",
    "http://127.0.0.1:9999/path",
    "http://127.0.0.1:9999@evil.example/",
  ])
    await assert.rejects(openLocal(url));
});
