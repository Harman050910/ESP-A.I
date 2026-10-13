/**
 * Assistant orchestrator: turns a user message into a routed, failover-safe
 * stream against every configured key, while keeping the UI in lockstep.
 */

import { classifyTask } from "./modelRank.js";
import { runWithFailover, describeCandidate } from "./router.js";
import { getProvider } from "./providers.js";
import { listModels, fallbackModels } from "./client.js";
import { buildSystemPrompt } from "../esp/sketch.js";
import { BOARD_BY_ID } from "../esp/boards.js";

let streamId = 0;
const nextMsgId = () => `m_${Date.now().toString(36)}_${(streamId++).toString(36)}`;

/** Ensure every eligible key has a model list (discover lazily). */
async function ensureModels(store) {
  const needed = store.getState().keys.filter((k) => {
    if (!k.enabled) return false;
    const p = getProvider(k.providerId);
    if (p.auth !== "none" && !k.apiKey) return false;
    return !k.discoveredModels?.length;
  });
  await Promise.allSettled(
    needed.map(async (k) => {
      // Try real discovery; fall back to provider presets when unreachable.
      const p = getProvider(k.providerId);
      try {
        const models = await listModels(p, k.apiKey, k.baseUrl);
        store.getState().updateKey(k.id, {
          discoveredModels: models.length ? models : fallbackModels(p.id),
          status: "ok",
          lastOkAt: Date.now(),
          lastError: models.length ? "" : "Using model presets.",
        });
      } catch (err) {
        store.getState().updateKey(k.id, {
          discoveredModels: fallbackModels(p.id),
          status: "error",
          lastError: err.message,
        });
      }
    }),
  );
}

/** Human hint shown while the router walks models. */
function hintFor(fail) {
  if (!fail) return "";
  if (fail.kind === "rate_limit") return "rate-limited";
  if (fail.kind === "quota") return "out of quota";
  if (fail.kind === "auth") return "key rejected";
  if (fail.kind === "server") return "server error";
  return fail.kind;
}

/**
 * Send a user message. Returns a summary of what happened.
 */
export async function sendMessage(store, userText, { systemExtra = null } = {}) {
  const state = store.getState();
  if (state.chat.streaming) {
    store.getState().toast("A response is already streaming.", "info");
    return;
  }

  const task = classifyTask(userText);
  const board = BOARD_BY_ID[state.boardId];
  const sketchSnippet = state.sketchCode.slice(-6000);

  const systemPrompt = buildSystemPrompt({
    boardName: board?.name ?? "ESP32",
    sketchName: state.sketchName,
    sketchSnippet,
    extra: systemExtra,
  });

  const history = state.chat.messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .slice(-16)
    .map((m) => ({
      role: m.role,
      content: m.content.slice(0, 12000),
    }));

  const messages = [...history, { role: "user", content: userText }];

  const userMsg = { id: nextMsgId(), role: "user", content: userText };
  const assistantMsg = {
    id: nextMsgId(),
    role: "assistant",
    content: "",
    streaming: true,
    task,
    trail: [],
  };

  store.getState().chatPush(userMsg);
  store.getState().chatPush(assistantMsg);
  store.getState().chatSetTask(task);
  store.getState().chatSetStreaming(true);

  const update = (patch) => store.getState().chatUpdate(assistantMsg.id, patch);

  await ensureModels(store);

  try {
    const result = await runWithFailover({
      keys: store.getState().keys,
      task,
      pinned: store.getState().pinned,
      messages,
      system: systemPrompt,
      temperature: task === "code" ? 0.15 : 0.4,
      maxTokens: 4096,
      onToken: (t) => update({ content: store.getState().chat.messages.find((m) => m.id === assistantMsg.id)?.content + t }),
      onAttempt: ({ candidate, isFailover }) => {
        if (isFailover) {
          store.getState().toast(
            `Trying ${describeCandidate(candidate)}`,
            "info",
          );
        }
      },
      onFailover: ({ from, to, reason, partial }) => {
        store.getState().markFailure(from.keyId, reason, from.label);
        const line = partial
          ? `\n\n> ⚠️ **Interrupted mid-stream** — ${from.provider.label}/${from.model} ${hintFor({ kind: reason })}, switched to ${to ? `${to.provider.label}/${to.model}` : "no further model"}._
> _Response continues below._\n\n`
          : `\n\n> ↻ _${from.provider.label}/${from.model} ${hintFor({ kind: reason })} → trying ${to ? `${to.provider.label}/${to.model}` : "nothing left"}._\n\n`;
        update({ content: store.getState().chat.messages.find((m) => m.id === assistantMsg.id)?.content + line });
        update({ trail: [...store.getState().chat.messages.find((m) => m.id === assistantMsg.id).trail, { from: describeCandidate(from), to: to ? describeCandidate(to) : null, reason }] });
      },
    });

    const { candidate, usage, attempts, trail } = result;
    const raw =
      store.getState().chat.messages.find((m) => m.id === assistantMsg.id)?.content ??
      result.text;

    store.getState().markSuccess(candidate.keyId, usage);

    let content = raw;
    const meta = {
      model: `${candidate.provider.label}/${candidate.model}`,
      usage,
      attempts: attempts ?? 1,
      trail: trail ?? [],
      task,
    };

    // Code-writing tasks: put the code in the editor, keep prose in chat.
    if (store.getState().autoInsertCode && CODE_WRITING_TASKS.includes(task)) {
      const fenced = extractFenced(raw);
      if (fenced && fenced.code.trim()) {
        const { sketch, mode } = applyToSketch(
          store.getState().sketchCode,
          fenced.code,
        );
        store.getState().setSketch(sketch);
        const prose = [fenced.before.trim(), fenced.after.trim()]
          .filter(Boolean)
          .join("\n\n");
        content =
          prose ||
          (mode === "replaced"
            ? "_The full sketch was written to the editor — check it and hit **Upload**._"
            : "_The code was added to the editor — check it and hit **Upload**._");
        meta.inserted = mode;
        store.getState().toast(
          mode === "replaced"
            ? "Sketch written to the editor."
            : "Code added to the editor.",
          "success",
        );
      }
    }

    update({ content, streaming: false, meta });

    store.getState().chatSetStreaming(false);
    return { ok: true, model: candidate.model, attempts: attempts ?? 1, task };
  } catch (err) {
    const msg = store.getState().chat.messages.find((m) => m.id === assistantMsg.id);
    update({
      streaming: false,
      content:
        (msg?.content ? `${msg.content}\n\n` : "") +
        `> ❌ **Failed to get a response.** ${err.message}`,
      meta: { error: err.message, task },
    });
    store.getState().chatSetStreaming(false);
    return { ok: false, error: err.message, task };
  }
}

/** Put a fenced code block's content into the editor. */
export function extractCodeBlocks(content = "") {
  const blocks = [];
  const re = /```(?:cpp|c|c\+\+|ino|arduino)?\s*\n([\s\S]*?)```/g;
  let m;
  while ((m = re.exec(content))) blocks.push(m[1]);
  if (!blocks.length && content.trim()) return [content.trim()];
  return blocks;
}

/** Find the first fenced code block, keeping the prose around it. */
export function extractFenced(content = "") {
  const re = /```(?:cpp|c|c\+\+|ino|arduino)?\s*\n([\s\S]*?)```/;
  const m = re.exec(content);
  if (!m) return null;
  return {
    code: m[1],
    before: content.slice(0, m.index),
    after: content.slice(m.index + m[0].length),
  };
}

/**
 * Decide how to fold AI output into the editor without clobbering the user's
 * work: a complete sketch (has setup()/loop()) replaces the file; a bare
 * snippet or helper function is appended under a separator comment.
 * Pure — returns the new sketch and mode; the caller updates the store.
 */
export function applyToSketch(current, code) {
  const body = (code || "").trim();
  const isFullSketch = /void\s+(setup|loop)\s*\(/.test(body);
  if (isFullSketch) return { sketch: `${body}\n`, mode: "replaced" };
  const sep = "\n\n// ── ✦ added by AI ──────────────────────────\n\n";
  return {
    sketch: `${(current || "").trimEnd()}${sep}${body}\n`,
    mode: "appended",
  };
}

/** Tasks where a response's code should land in the editor automatically. */
export const CODE_WRITING_TASKS = ["code", "debug", "quick"];