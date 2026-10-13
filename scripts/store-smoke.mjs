/**
 * Store smoke test: exercises the zustand store (keys, discovery, cooldown,
 * persist -> rehydrate) against the mock provider, without any UI.
 * Run: node store-smoke.mjs
 */
import { JSDOM } from "jsdom";
import http from "node:http";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const dom = new JSDOM("", { url: "http://localhost/" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.location = dom.window.location;
globalThis.localStorage = dom.window.localStorage;
Object.defineProperty(globalThis, "navigator", {
  value: { ...dom.window.navigator },
  configurable: true,
  writable: true,
});

/* mock provider */
const server = http.createServer((req, res) => {
  res.setHeader("Content-Type", "application/json");
  if (req.url === "/v1/models") {
    res.end(JSON.stringify({ data: [{ id: "gpt-5" }, { id: "gpt-4o" }, { id: "qwen3-coder-480b-a35b" }] }));
  } else {
    res.statusCode = 404;
    res.end("{}");
  }
});
await new Promise((r) => server.listen(9394, "127.0.0.1", r));

const SRC = (p) => pathToFileURL(`./src/${p}`).href;
const { useStore } = await import(SRC("state/store.js"));

let passed = 0;
const ok = (n) => console.log(`  ✓ ${n}`) || passed++;

/* 1. add + configure a custom key pointing at the mock */
useStore.getState().addKey("custom");
let keys = useStore.getState().keys;
assert.equal(keys.length, 1);
useStore.getState().updateKey(keys[0].id, {
  label: "mock local",
  apiKey: "sk-test",
  baseUrl: "http://127.0.0.1:9394/v1",
});
ok("addKey + updateKey");

/* 2. discovery populates models from the mock */
await useStore.getState().discoverModels(keys[0].id);
keys = useStore.getState().keys;
assert.equal(keys[0].discoveredModels.length, 3, "3 models from mock");
assert.equal(keys[0].status, "ok");
ok("discoverModels hits provider and lists 3 models");

/* 3. markFailure applies cooldown, isAvailable respects it */
useStore.getState().markFailure(keys[0].id, "rate_limit", "burst");
keys = useStore.getState().keys;
assert.ok(keys[0].cooldownUntil > Date.now(), "cooldown set");
assert.equal(useStore.getState().usableKeys().length, 0, "no usable keys during cooldown");
ok("markFailure -> cooldown -> usableKeys empty");

/* 4. clearCooldown restores usability */
useStore.getState().clearCooldown(keys[0].id);
keys = useStore.getState().keys;
assert.equal(keys[0].cooldownUntil, 0);
assert.equal(useStore.getState().usableKeys().length, 1);
ok("clearCooldown restores key");

/* 5. persistence: keys land in localStorage (with providerId, no provider ref) */
const raw = JSON.parse(globalThis.localStorage.getItem("byok.studio.v1"));
assert.ok(raw.state.keys.some((k) => k.providerId === "custom"), "key persisted");
assert.ok(!raw.state.keys[0].provider, "provider ref not persisted");
// serial keeps only persisted fields
assert.equal(raw.state.serial.monitorOpen, true);
// auto-insert preference persisted with default on
assert.equal(raw.state.autoInsertCode, true, "autoInsertCode default persisted");
ok("partialize persists keys + serial prefs only");

/* 5b. auto-insert toggle action + persistence */
useStore.getState().setAutoInsertCode(false);
assert.equal(useStore.getState().autoInsertCode, false);
ok("setAutoInsertCode toggles the setting");

/* 6. rehydrate: fresh module instance reads localStorage and resurrects fields */
const { useStore: store2 } = await import(`${SRC("state/store.js")}?fresh=${Date.now()}`);
const k2 = store2.getState().keys;
assert.equal(k2.length, 1, "one key restored");
assert.equal(k2[0].apiKey, "sk-test");
assert.ok(k2[0].provider.id === "custom", "provider ref re-attached");
assert.equal(k2[0].discoveredModels.length, 3, "models survived");
assert.equal(store2.getState().serial.monitorOpen, true);
assert.equal(store2.getState().serial.connected, false, "runtime serial fields defaulted");
assert.equal(store2.getState().autoInsertCode, false, "auto-insert toggle survived rehydrate");
store2.getState().toast("hi");
assert.equal(store2.getState().toasts.length, 1, "runtime-only toast field works");
ok("rehydrate restores keys + defaults runtime fields");

console.log(`\nALL ${passed} STORE CHECKS PASSED`);
process.exit(0);
