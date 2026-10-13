/**
 * Self-test for the BYOK engine.
 *  - spins up a mock "OpenAI-compatible" endpoint on 127.0.0.1:9393
 *  - verifies model listing, ranking (embeddings excluded, best first),
 *    429 failover to the next model, and cooldown semantics.
 * Run: node selftest.mjs  (expect: ALL CHECKS PASSED)
 */
import http from "node:http";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const SRC = (p) => pathToFileURL(`./src/${p}`).href;
const { listModels, streamChat } = await import(SRC("ai/client.js"));
const { rankModel, scoreForTask, classifyTask } = await import(SRC("ai/modelRank.js"));
const { buildCandidates, runWithFailover, cooldownMs, estimateTokens } = await import(SRC("ai/router.js"));
const { extractFenced, applyToSketch, CODE_WRITING_TASKS } = await import(SRC("ai/assistant.js"));

/* ------------------------------------------------------- mock provider */
const calls = { gpt5: 0, qwen: 0 };
const server = http.createServer((req, res) => {
  res.setHeader("Content-Type", "application/json");
  if (req.method === "GET" && req.url === "/v1/models") {
    res.end(
      JSON.stringify({
        data: [
          { id: "gpt-5" },
          { id: "gpt-4o" },
          { id: "qwen3-coder-480b-a35b" },
          { id: "text-embedding-3-small" },
          { id: "whisper-1" },
        ],
      }),
    );
    return;
  }
  if (req.method === "POST" && req.url === "/v1/chat/completions") {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const { model } = JSON.parse(body);
      const limited = model.includes("gpt-5");
      if (limited) {
        calls.gpt5++;
        res.statusCode = 429;
        res.end(JSON.stringify({ error: { message: "Rate limit reached, try again in 20s" } }));
        return;
      }
      if (model.includes("qwen")) calls.qwen++;
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/event-stream");
      const words = `[${model}] hello from the mock`;
      let i = 0;
      const timer = setInterval(() => {
        if (i < words.length) {
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: words[i] } }] })}\n\n`);
          i++;
        } else {
          res.write("data: [DONE]\n\n");
          res.end();
          clearInterval(timer);
        }
      }, 1);
    });
    return;
  }
  res.statusCode = 404;
  res.end("{}");
});
await new Promise((r) => server.listen(9393, "127.0.0.1", r));

const customProvider = {
  id: "custom",
  label: "Mock",
  kind: "openai",
  auth: "bearer",
  baseUrl: "",
};

const MOCK_URL = "http://127.0.0.1:9393/v1";

const key1 = {
  id: "k1",
  providerId: "custom",
  provider: customProvider,
  apiKey: "sk-mock-1",
  baseUrl: MOCK_URL, // custom provider => base URL lives on the key, like the UI
  enabled: true,
  cooldownUntil: 0,
  discoveredModels: [],
  failures: 0,
};
const key2 = { ...key1, id: "k2", apiKey: "sk-mock-2" };

/* ------------------------------------------------------------- checks */
let passed = 0;
const ok = (name) => console.log(`  ✓ ${name}`) || passed++;

// 1. model listing
const models = await listModels(customProvider, "sk-mock-1", MOCK_URL);
assert.deepEqual(models.length, 5, "should list all 5 models");
ok(`listModels returns ${models.length} models`);

// 2. ability filter excludes embeddings/whisper
assert.equal(rankModel("text-embedding-3-small").excluded, true);
assert.equal(rankModel("whisper-1").excluded, true);
assert.equal(rankModel("gpt-5").excluded, false);
ok("rankModel excludes non-chat models");

// 3. ranking: gpt-5 > qwen-coder > gpt-4o for a code task (task-aware)
const s = (m) => scoreForTask(m, "code");
assert.ok(s("gpt-5") > s("gpt-4o"), "gpt-5 > gpt-4o");
assert.ok(s("gpt-5") > s("qwen3-coder-480b-a35b"), "gpt-5 > qwen-coder");
assert.ok(s("qwen3-coder-480b-a35b") > s("gpt-4o"), "qwen-coder beats gpt-4o for code");
ok("task ranking orders models correctly");

// 4. task classification
assert.equal(classifyTask("why does my loop crash?"), "debug");
assert.equal(classifyTask("write a wifi sketch"), "code");
assert.equal(classifyTask("explain what SRAM is"), "explain");
ok("classifyTask works");

// 5. context estimate
assert.ok(estimateTokens([{ content: "a".repeat(2400) }]) >= 500);
ok("estimateTokens works");

// 6. cooldowns
assert.ok(cooldownMs("rate_limit", 1) > 30_000);
assert.ok(cooldownMs("quota", 6) > cooldownMs("quota", 1));
ok("cooldowns scale with failures");

// 7. candidate queue — embeddings skipped, gpt-5 first
key1.discoveredModels = models;
key2.discoveredModels = models;
const queued = buildCandidates({ keys: [key1, key2], task: "code" });
assert.equal(queued[0].model, "gpt-5");
assert.ok(queued.every((q) => !/embedding|whisper/.test(q.model)));
ok(`buildCandidates: ${queued.length} candidates, head=${queued[0].model}`);

// 8. failover on 429 — gpt-5 (both keys) 429s, then qwen-coder succeeds
const tokens = [];
const trailEvents = [];
const result = await runWithFailover({
  keys: [key1, key2],
  task: "code",
  messages: [{ role: "user", content: "write blink" }],
  system: "you are a test",
  onToken: (t) => tokens.push(t),
  onFailover: (e) => trailEvents.push(e),
});
assert.equal(
  result.model,
  "qwen3-coder-480b-a35b",
  `expected qwen3-coder, got ${result.model}`,
);
assert.equal(calls.gpt5, 2, "gpt-5 must be attempted on both keys");
assert.equal(calls.qwen, 1, "qwen succeeds once");
assert.equal(trailEvents.length, calls.gpt5, "one failover per 429");
ok(
  `failover streamed "${result.text.slice(0, 40)}…" via ${result.model} after ${result.attempts} attempt(s)`,
);

// 9. key2 still usable -> queue respects cooldown (fail the k1 key, expect k2 primary)
key1.cooldownUntil = Date.now() + 100_000;
const q2 = buildCandidates({ keys: [key1, key2], task: "code" });
assert.equal(q2[0].keyId, "k2", "key2 should lead when key1 is cooling down");
ok("cooldown removes a key from the queue");

// 10. code extraction: fenced block split from prose
const fenced = extractFenced("Here is your sketch:\n```cpp\nvoid setup() {}\nvoid loop() {}\n```\nEnjoy.");
assert.ok(fenced, "fenced block found");
assert.equal(fenced.code.trim(), "void setup() {}\nvoid loop() {}");
assert.ok(fenced.before.includes("Here is your sketch"));
assert.ok(fenced.after.includes("Enjoy."));
assert.equal(extractFenced("no code here"), null, "no fenced block => null");
ok("extractFenced splits code from prose");

// 11. applyToSketch: full sketch replaces, snippet appends
const replaced = applyToSketch("void setup() {}\nvoid loop() {}", "void setup() {}\nvoid loop() {}\n");
assert.equal(replaced.mode, "replaced");
assert.equal(replaced.sketch, "void setup() {}\nvoid loop() {}\n");
assert.equal(
  applyToSketch("void setup() {}\nvoid loop() {}", "void setup() {}").mode,
  "replaced",
);
const appended = applyToSketch("void setup() {}\nvoid loop() {}", "void helper() {}");
assert.equal(appended.mode, "appended");
assert.ok(appended.sketch.includes("helper"), "helper appended");
assert.ok(appended.sketch.includes("void loop() {}"), "original preserved");
ok("applyToSketch replaces full sketches, appends snippets");

// 12. auto-insert applies to code-writing tasks only
assert.deepEqual(CODE_WRITING_TASKS, ["code", "debug", "quick"]);
assert.ok(!CODE_WRITING_TASKS.includes("explain"));
ok("auto-insert scoped to code-writing tasks");

console.log(`\nALL ${passed} CHECKS PASSED`);
process.exit(0);
