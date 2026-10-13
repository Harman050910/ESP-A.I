/**
 * Headless mount test: renders <App/> inside jsdom using Vite's SSR module
 * loader (which handles .jsx), then asserts key UI elements exist.
 * Catches import-time and initial-render runtime errors that a production
 * build cannot.
 * Run: node scripts/mount-smoke.mjs
 */
import { JSDOM } from "jsdom";
import assert from "node:assert/strict";
import React from "react";
import { createRoot } from "react-dom/client";
import { createServer } from "vite";

const dom = new JSDOM(
  `<!doctype html><html><body><div id="root"></div></body></html>`,
  { url: "http://localhost/", pretendToBeVisual: true },
);
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.location = dom.window.location;
globalThis.localStorage = dom.window.localStorage;
Object.defineProperty(globalThis, "navigator", {
  value: { ...dom.window.navigator, serial: undefined },
  configurable: true,
  writable: true,
});
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Element = dom.window.Element;
globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
const NoopObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
};
globalThis.MutationObserver = NoopObserver;
window.MutationObserver = NoopObserver;
Object.defineProperty(globalThis.navigator, "userAgentData", {
  value: { mobile: false, platform: "test" },
  configurable: true,
});
globalThis.matchMedia =
  dom.window.matchMedia ||
  (() => ({
    matches: false,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }));

const errors = [];
window.addEventListener("error", (e) => errors.push(e.error?.message ?? e.message));
process.on("unhandledRejection", (e) =>
  errors.push(String(e?.reason?.message ?? e?.message ?? e)),
);

const vite = await createServer({
  configFile: false,
  appType: "custom",
  server: { middlewareMode: true, hmr: false },
  optimizeDeps: { disabled: true },
  logLevel: "error",
});

const { default: App } = await vite.ssrLoadModule("/src/App.jsx");
globalThis.Window = dom.window.Window || Window;

const root = createRoot(document.getElementById("root"));
root.render(React.createElement(App));

await new Promise((r) => setTimeout(r, 800));

const html = document.body.textContent;
const text = (s) => assert.ok(html.includes(s), `missing: ${s}`);

console.log("— asserting UI text —");
text("ESP32");
text("BYOK");
text("Verify");
text("Upload");
text("Connect");
text("Monitor");
text("Serial Monitor");
text("AI co-pilot");
text("How the routing works");

console.log("— asserting elements —");
assert.ok(document.querySelector("header"), "header exists");
assert.ok(document.querySelectorAll("button").length > 10, "buttons rendered");
assert.ok(document.querySelector("aside"), "chat assistant exists");
const textarea = document.querySelector("textarea");
assert.ok(textarea, "chat textarea exists");

// open the BYOK settings modal and assert its contents
const settingsBtn = document.querySelector('button[aria-label="AI keys & settings"]');
assert.ok(settingsBtn, "settings button exists");
settingsBtn.click();
await new Promise((r) => setTimeout(r, 300));
const fresh = document.body.textContent;
const freshText = (s) => assert.ok(fresh.includes(s), `missing: ${s}`);
freshText("Add provider / key");
freshText("bring your own");
freshText("Probe every key");
freshText("No keys yet");

// --- regression: adding a key through the UI used to black-screen.
// KeyStatus destructured the reserved React prop `key`, so any key row
// crashed with "Cannot read properties of undefined (reading 'cooldownUntil')".
const addProviderBtn = [...document.querySelectorAll("button")].find(
  (b) => b.textContent.trim() === "Add provider / key",
);
assert.ok(addProviderBtn, "add-provider button exists");
addProviderBtn.click();
await new Promise((r) => setTimeout(r, 300));

const picker = document.querySelector("select");
assert.ok(picker, "provider picker appears after clicking add-provider");
const confirmAdd = [...document.querySelectorAll("button")].find(
  (b) => b.textContent.trim() === "add",
);
assert.ok(confirmAdd, "confirm-add button exists");
confirmAdd.click();
await new Promise((r) => setTimeout(r, 300));

const withKey = document.body.textContent;
assert.ok(withKey.includes("OpenAI"), "key row renders provider label");
assert.ok(withKey.includes("not probed"), "key row renders status badge");
assert.ok(withKey.includes("API key"), "key row renders API key field");

// --- auto-insert toggle: present, on by default, flips on click
const autoInsert = () =>
  document.querySelector('button[aria-label="Auto-insert code into editor"]');
assert.ok(autoInsert(), "auto-insert toggle exists in chat header");
assert.equal(autoInsert().getAttribute("aria-pressed"), "true", "auto-insert default on");
autoInsert().click();
await new Promise((r) => setTimeout(r, 100));
assert.equal(autoInsert().getAttribute("aria-pressed"), "false", "click toggles it off");
autoInsert().click();
await new Promise((r) => setTimeout(r, 100));
assert.equal(autoInsert().getAttribute("aria-pressed"), "true", "click toggles it back on");
console.log("— auto-insert toggle verified —");

await vite.close();

if (errors.length) {
  const real = errors.filter(
    (e) => !/getClientRects|@codemirror|@uiw\/react-codemirror|coordsAt|RectangleMarker|LayerView/.test(e),
  );
  if (real.length) {
    console.log("runtime errors caught:\n" + real.join("\n"));
    process.exit(1);
  }
  console.log("(ignored jsdom-only CodeMirror layout noise)");
}
console.log("\nMOUNT SMOKE PASSED — app renders without runtime errors");
process.exit(0);