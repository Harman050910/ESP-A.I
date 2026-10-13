# ESP32 BYOK Studio

A bring-your-own-key **AI coding studio for ESP32** that runs entirely in your browser.

- 💡 **BYOK AI gateway** — add as many API keys from as many providers as you want
  (OpenAI, Anthropic, Google, Groq, DeepSeek, xAI, OpenRouter, local Ollama, or
  any OpenAI-compatible endpoint via custom base URL).
- 🎯 **Smart routing + automatic failover** — the best model for the task is
  picked automatically. When a key hits a rate limit, runs out of quota, or the
  server errors, that key enters cooldown and the request **continues on the
  next-best model** — even mid-stream.
- 🔌 **Arduino-style interface** — sketch editor (C++), board selector, Verify
  (compile), Upload, serial monitor, pin reference.
- 🔎 **Board detection over Web Serial** — ESP32, S2, S3, C3, C6, H2, P4 with
  native-USB identification and USB-UART bridge detection (CH340/CP210x/FTDI).
- ⚡ **In-browser flashing** — uses Espressif's official `esptool-js` port, no
  drivers. Exactly what Arduino IDE 2's browser upload does.
- 🔒 Keys are stored in **your browser's localStorage** and are sent **only to
  the base URL you configure** — never to any server we control.

---

## Why a local compile server?

Browsers cannot compile Arduino C++ — that needs the arduino-esp32 toolchain. So
the app splits the job:

| Step | Where |
| ---- | ----- |
| Writing / AI | browser |
| Compiling (gcc + esp32 core) | tiny local Node server wrapping `arduino-cli` |
| Flashing | browser, via Web Serial + esptool-js |

The compile server only listens on `127.0.0.1:8787` and is proxied by Vite, so
the browser still talks to a single origin.

---

## Quick start

```bash
# 1. install the app
npm install

# 2. (one-time) install arduino-cli  → https://arduino.github.io/arduino-cli/
#    and make sure `arduino-cli` is on your PATH (or set ARDUINO_CLI env var)

# 3. start the compile server (terminal 1)
npm run server

# 4. start the app (terminal 2)
npm run dev
```

Open http://localhost:5173. Use **Chrome** or **Edge** (Web Serial + Web USB).

1. Add your provider keys via the **key icon** (top-right) — enter the key,
   optionally override the base URL, then hit *connect & list models*.
   Click *Probe every key* to discover every model across all keys.
2. Connect your ESP32 (USB) → **Connect**.
3. **Verify** compiles. **Upload** compiles and flashes. The board auto-resets.
4. Ask the AI co-pilot anything — it routes across your keys automatically.

> No keys? The assistant politely refuses. The **no server** pill is fixed by
> running `npm run server` with arduino-cli installed.
> The esp32 core itself can be installed from the **Board** tab with one click.

---

## Provider support

- **OpenAI-compatible** (`kind: openai`) — OpenAI, Groq, DeepSeek, Mistral,
  xAI, OpenRouter, Together, Fireworks, Cerebras, NVIDIA NIM, Moonshot,
  DashScope, Ollama, LM Studio, llama.cpp, vLLM, Azure/custom proxies. Just set
  the base URL.
- **Anthropic** (`kind: anthropic`) — native Messages API, streams over SSE.
- **Google Gemini** (`kind: gemini`) — native generateContent streaming.

### How failover works

1. Every configured key is probed (`.discoveredModels` = the provider's `/models`).
2. `src/ai/modelRank.js` scores every model for the current *task*
   (`code`, `debug`, `explain`, `docs`, `quick`, `chat`).
3. `src/ai/router.js` builds a failover queue: best model per key, then each
   key's runner-up, etc. Your **pinned model** (optional) is tried first.
4. `runWithFailover()` streams from the first candidate. On `429` / quota /
   5xx / network errors it applies an exponential cooldown to the key and moves
   on — inserting a visible “switched model” note into the conversation.
5. Usage (tokens in/out, requests, failures) is tracked per key in Settings.

---

## Project layout

```
src/
  ai/          providers.js · client.js (SSE adapters) · modelRank.js ·
               router.js (failover queue) · assistant.js (chat orchestrator)
  esp/         boards.js (VID/PID + FQBN) · serial.js (Web Serial) ·
               flasher.js (esptool-js) · workflow.js (compile→flash) ·
               sketch.js (prompt builder) · pins.js (pin reference)
  build/       compileClient.js (talks to the local server)
  state/       store.js (zustand, persisted to localStorage)
  components/  editor, toolbar, serial monitor, chat, settings, board pane…
server/
  index.mjs    arduino-cli wrapper (127.0.0.1:8787)
```

---

## Notes & caveats

- **CORS**: model listing and chat requests are made straight from your browser,
  so the endpoint must allow cross-origin calls (all major providers do;
  Anthropic requires the `anthropic-dangerous-direct-browser-access` header,
  which is already set).
- **Flashing**: some ESP32 modules with auto-download circuits need the
  classic DTR/RTS reset sequence — esptool-js handles it. If the upload fails,
  hold **BOOT** on the board while clicking Upload.
- Web Serial requires a **secure context** — `http://localhost` and `https:`
  both qualify.
- This project does **not** send your code or keys to any third party. Verify
  that yourself in `src/ai/*` and `src/state/store.js`.

## Scripts

| Command | What it does |
| ------- | ------------ |
| `npm run dev` | Vite dev server (proxy → 127.0.0.1:8787) |
| `npm run server` | compile server (needs arduino-cli) |
| `npm run build` | production build |
| `npm run preview` | preview the production build |
| `npm test` | runs all three test suites below |
| `npm run test:engine` | mock-provider failover/ranking tests (`scripts/byok-selftest.mjs`) |
| `npm run test:store` | store persistence + cooldown tests (`scripts/store-smoke.mjs`) |
| `npm run test:mount` | headless UI render smoke test (`scripts/mount-smoke.mjs`) |