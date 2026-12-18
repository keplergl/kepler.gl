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
    .filter((t) => ["map_load-data", "map_open-project"].includes(t.name))) {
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

test("already connected tabs are reused and a closed tab can immediately reopen", async () => {
  let opens = 0;
  const Bridge = adapter(Mock, async () => {
    opens++;
    bridge.ready = true;
  }, 50);
  const bridge = new Bridge();
  bridge.ready = true;
  const open = () => bridge.callTool("map_open-browser");
  assert.equal((await open()).success, true);
  assert.equal(opens, 0);
  for (let i = 1; i <= 2; i++) {
    bridge.ready = false;
    const result = await open();
    assert.equal(result.data.toolsNegotiated, true);
    assert.equal(opens, i);
  }
});

test("failed launch and pending authorization are distinct and recoverable", async () => {
  let blocked = true;
  const Bridge = adapter(Mock, async () => {
    if (blocked) throw Error("cannot launch");
  }, 0);
  const bridge = new Bridge();
  const open = () => bridge.callTool("map_open-browser");
  const failed = await open();
  assert.equal(failed.success, false);
  assert.equal(failed.data.launchState, "failed");
  assert.match(failed.error, /127\.0\.0\.1/);
  blocked = false;
  const pending = await open();
  assert.equal(pending.success, false);
  assert.equal(pending.data.launchState, "pending");
  bridge.ready = true;
  const ready = await open();
  assert.equal(ready.success, true);
  assert.equal(ready.data.launchState, "ready");
});

test("a frozen client sees the guide and connected pages own its schema", () => {
  const pageGuide = { name: "kepler_get-map-skill", description: "Page guide" };
  class Page extends Mock {
    getTools() {
      return this.hasGuide ? [pageGuide] : [];
    }
  }
  const Bridge = adapter(Page);
  const bridge = new Bridge();
  const guides = () => bridge.getTools().filter((t) => t.name === pageGuide.name);
  assert.equal(guides().length, 1);
  assert.deepEqual(guides()[0].inputSchema.properties, {});
  bridge.connected = true;
  assert.deepEqual(guides(), []);
  bridge.hasGuide = true;
  assert.deepEqual(guides(), [pageGuide]);
  bridge.connected = false;
  assert.equal(guides().length, 1);
});

test("Explorer exit 1 still requires a negotiated browser connection", async () => {
  const exitOne = async () => { throw Object.assign(Error("exit"), { code: 1 }); };
  const open = (url) => openLocal(url, "win32", exitOne);
  const Pending = adapter(Mock, open, 0);
  const pending = await new Pending().callTool("map_open-browser");
  assert.equal(pending.success, false);
  assert.equal(pending.data.launchState, "pending");
  const Delayed = adapter(Mock, async (url) => {
    await open(url);
    setTimeout(() => { bridge.ready = true; }, 10);
  }, 1000);
  const bridge = new Delayed();
  assert.equal((await bridge.callTool("map_open-browser")).success, true);
  const url = bridge.getStatus().launcherUrl;
  await assert.rejects(openLocal(url, "linux", exitOne));
  await assert.rejects(openLocal(url, "win32", async () => { throw Error("blocked"); }));
});

test("a late opener error cannot invalidate an established handshake", async () => {
  const Bridge = adapter(Mock, async () => {
    bridge.ready = true;
    throw Error("opener timed out");
  });
  const bridge = new Bridge();
  const result = await bridge.callTool("map_open-browser");
  assert.equal(result.data.launchState, "ready");
  assert.equal(result.success, true);
});
