/**
 * Client for the bundled local compile server (server/index.mjs).
 *
 * The browser cannot compile C++ — arduino-esp32 needs a real toolchain — so
 * the app talks to a tiny Node service on 127.0.0.1:8787 that wraps
 * `arduino-cli compile`. All binaries travel back as base64 and are flashed
 * fully in-browser with esptool-js.
 */

const API = "/api";

let cachedStatus = null;

export async function serverStatus(force = false) {
  if (cachedStatus && !force) return cachedStatus;
  try {
    const res = await fetch(`${API}/status`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    cachedStatus = await res.json();
    return cachedStatus;
  } catch (err) {
    return {
      ok: false,
      reachable: false,
      error: err.message,
      hint: "Start it with:  npm run server",
    };
  }
}

/** Compile a sketch. Returns firmware binaries ready for esptool-js. */
export async function compileSketch({ fqbn, sketch, sketchName, offsets, buildProps }) {
  const res = await fetch(`${API}/compile`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fqbn, sketch, sketchName, offsets, buildProps }),
  });
  const json = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!json.ok) {
    const err = new Error(json.error || "Compile failed");
    err.log = json.log ?? "";
    err.status = res.status;
    throw err;
  }
  return json;
}

export async function installEsp32Core() {
  const res = await fetch(`${API}/install`, { method: "POST" });
  const json = await res.json().catch(() => ({ started: false, error: `HTTP ${res.status}` }));
  return json;
}

export async function installStatus() {
  const res = await fetch(`${API}/install-status`);
  return res.json().catch(() => ({ installing: false, log: ["—"] }));
}

/* ------------------------------------------------------------ base64 stuff */

/** base64 -> the *binary string* format esptool-js expects. */
export function base64ToBinaryString(b64) {
  return atob(b64);
}

export function fileToBinaryString(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsBinaryString(file);
  });
}