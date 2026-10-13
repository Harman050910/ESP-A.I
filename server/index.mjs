/**
 * ESP32 BYOK Studio — compile server.
 *
 * Tiny local HTTP service (default http://127.0.0.1:8787) that wraps
 * `arduino-cli compile` so the *browser* app can turn C++ into ESP32
 * binaries. Flashing itself happens client-side over Web Serial with
 * esptool-js, so this server only needs arduino-cli + the esp32 core.
 *
 * Requirements:
 *   1. Node.js 18+
 *   2. arduino-cli on your PATH  →  https://arduino.github.io/arduino-cli/
 *   3. `arduino-cli core install esp32:esp32`  (the app can do this for you)
 *
 * Run it with:  npm run server   (from the repo root)
 *
 * Endpoints (all /api):
 *   GET  /status          - toolchain health
 *   POST /compile         - compile a sketch -> base64 firmware images
 *   POST /install         - kick off `core install esp32:esp32`
 *   GET  /install-status  - poll install progress
 */

import http from "node:http";
import { spawn, execFile } from "node:child_process";
import { mkdtemp, writeFile, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";
import { promisify } from "node:util";

const execFileP = promisify(execFile);
const PORT = Number(process.env.PORT || 8787);
const CLI = process.env.ARDUINO_CLI || "arduino-cli";

/* ------------------------------------------------------------------- tools */

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

function send(res, status, obj) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  });
  res.end(JSON.stringify(obj));
}

function runCli(args, { timeout = 60000 } = {}) {
  return new Promise((resolve) => {
    let out = "",
      err = "";
    let child;
    try {
      child = spawn(CLI, args, {
        shell: process.platform === "win32",
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (e) {
      return resolve({ ok: false, code: -1, out: "", err: String(e) });
    }
    const timer =
      timeout > 0
        ? setTimeout(() => {
            child.kill();
          }, timeout)
        : null;
    child.on("error", (e) => resolve({ ok: false, code: -1, out, err: String(e) }));
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      resolve({ ok: code === 0, code, out, err });
    });
  });
}

/* ----------------------------------------------------------------- status */

async function cliVersion() {
  const { ok, out, err } = await runCli(["version"], { timeout: 10000 });
  if (!ok) return null;
  return out.trim().split("\n")[0] || err.trim().split("\n")[0];
}

let versionCache = null;
async function getStatus() {
  versionCache = versionCache ?? (await cliVersion());
  const version = versionCache;

  if (!version) {
    return {
      ok: false,
      reachable: true,
      arduinoCli: false,
      version: null,
      esp32Core: false,
      cores: [],
      hint: "arduino-cli was not found on PATH. Install it from https://arduino.github.io/arduino-cli/ or set ARDUINO_CLI to its path.",
    };
  }

  const { ok, out } = await runCli(["core", "list"], { timeout: 30000 });
  const cores = ok
    ? out
        .split(/\r?\n/)
        .map((l) => l.trim().split(/\s+/)[0])
        .filter(Boolean)
    : [];

  return {
    ok: true,
    reachable: true,
    arduinoCli: true,
    version,
    esp32Core: cores.includes("esp32:esp32"),
    cores,
  };
}

/* ---------------------------------------------------------------- compile */

const FQBN_ADDRESSES = {
  // order: bootloader, partitions, boot_app0, app
  esp32: [0x1000, 0x8000, 0xe000, 0x10000],
  esp32s2: [0x1000, 0x8000, 0xe000, 0x10000],
  esp32s3: [0x0000, 0x8000, 0xe000, 0x10000],
  esp32c3: [0x0000, 0x8000, 0xe000, 0x10000],
  esp32c6: [0x0000, 0x8000, 0xe000, 0x10000],
  esp32h2: [0x0000, 0x8000, 0xe000, 0x10000],
  esp32p4: [0x0000, 0x8000, 0xe000, 0x10000],
};

function saneName(name = "sketch") {
  const cleaned = basename(String(name).replace(/\.[^.]+$/, ""))
    .replace(/[^a-zA-Z0-9_]/g, "_")
    .slice(0, 40);
  return cleaned || "sketch";
}

async function compileSketch(body) {
  const { fqbn, sketch = "", sketchName, offsets, buildProps } = body;
  const name = saneName(sketchName || "sketch");
  const dir = await mkdtemp(join(tmpdir(), "byok-compile-"));

  try {
    await writeFile(join(dir, `${name}.ino`), sketch, "utf8");

    const args = ["compile", "--fqbn", fqbn, "--output-dir", join(dir, "build"), dir];
    if (buildProps && Array.isArray(buildProps)) {
      for (const p of buildProps) args.push("--build-property", p);
    }

    const result = await runCli(args, { timeout: 0 });

    const log = (result.out + result.err).trim() || "(no output)";

    if (!result.ok) {
      // Extract the actual compiler errors (gcc prints them to stderr).
      const errors = (result.err || result.out)
        .split(/\r?\n/)
        .filter((l) => /error:|Error compiling/.test(l));
      return {
        ok: false,
        error:
          errors.slice(0, 8).join("\n") ||
          "Compile failed (see log). Check that the esp32 core is installed.",
        log,
        code: result.code,
      };
    }

    const buildDir = join(dir, "build");
    const files = await readdir(buildDir);

    const pick = async (suffix, address, label, required) => {
      const file = files.find((f) => f.endsWith(suffix));
      if (!file) return required ? null : undefined;
      const full = join(buildDir, file);
      const buf = (await readFile(full)).toString("base64");
      return {
        label,
        address,
        file,
        data: buf,
        size: buf.length ? Math.round((buf.length * 3) / 4) : 0,
      };
    };

    const offsetsFor = offsets ?? FQBN_ADDRESSES;
    const [bootAddr, partAddr, app0Addr, appAddr] = offsetsFor;

    const bootloader = pick(".bootloader.bin", bootAddr, "bootloader");
    const partitions = pick(".partitions.bin", partAddr, "partitions");
    const bootApp0 = pick("boot_app0.bin", app0Addr, "boot_app0");
    const app = pick(".ino.bin", appAddr, "firmware", true);

    if (!app) {
      return { ok: false, error: "Compile finished but no firmware image was produced.", log };
    }

    const binaries = [app, bootApp0, partitions, bootloader].filter(Boolean);

    return {
      ok: true,
      fqbn,
      binaries,
      log,
      outputName: app.file,
      bytes: binaries.reduce((n, b) => n + b.size, 0),
    };
  } finally {
    rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/* ---------------------------------------------------------------- install */

let installing = false;
let installLog = [];

async function installCore() {
  if (installing) return { started: true, alreadyRunning: true };
  installing = true;
  installLog = ["Updating package index…"];

  const logLine = (l) => {
    installLog.push(l);
    if (installLog.length > 400) installLog.splice(0, installLog.length - 400);
  };

  const run = async (args, { timeout = 0 }) => {
    return new Promise((resolve) => {
      const child = spawn(CLI, args, {
        shell: process.platform === "win32",
        stdio: ["ignore", "pipe", "pipe"],
      });
      child.stdout.on("data", (d) =>
        String(d)
          .split(/\r?\n/)
          .filter(Boolean)
          .forEach(logLine),
      );
      child.stderr.on("data", (d) =>
        String(d)
          .split(/\r?\n/)
          .filter(Boolean)
          .forEach(logLine),
      );
      child.on("close", (code) => resolve(code));
      child.on("error", (e) => {
        logLine(`error: ${e.message}`);
        resolve(-1);
      });
    });
  };

  try {
    const a = await run(["core", "update-index"], { timeout: 600000 });
    if (a !== 0) logLine("core update-index finished with non-zero exit");
    const b = await run(["core", "install", "esp32:esp32"], { timeout: 0 });
    logLine(b === 0 ? "✅ esp32 core installed." : "❌ core install failed (see log).");
  } finally {
    versionCache = null;
    installing = false;
  }
  return { started: true };
}

/* ----------------------------------------------------------------- server */

function route(req, res, url) {
  if (req.method === "OPTIONS") return send(res, 204, {});

  if (req.method === "GET" && url.pathname === "/api/status") {
    getStatus().then((s) => send(res, 200, s));
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/compile") {
    readBody(req)
      .then(compileSketch)
      .then((r) => send(res, r.ok ? 200 : 422, r))
      .catch((e) => send(res, 500, { ok: false, error: String(e) }));
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/install") {
    installCore().then((r) => send(res, 200, r));
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/install-status") {
    send(res, 200, { installing, log: installLog.slice(-120) });
    return;
  }

  send(res, 404, { ok: false, error: "Not found" });
}

const server = http.createServer((req, res) => {
  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host}`);
  } catch {
    return send(res, 400, { ok: false, error: "Bad request" });
  }
  Promise.resolve()
    .then(() => route(req, res, url))
    .catch((e) => {
      try {
        send(res, 500, { ok: false, error: String(e) });
      } catch {}
    });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`\n  ℹ  Compile server running at http://127.0.0.1:${PORT}/api`);
  console.log(`     (owning process: ${process.pid})\n`);
  cliVersion().then((v) => {
    console.log(v ? `  ✓ ${v}` : `  ✗ arduino-cli not found on PATH`);
  });
});