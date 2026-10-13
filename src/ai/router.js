/**
 * The failover router.
 *
 * Given every configured key, it builds an ordered candidate list
 * (best model for the task first, from the key with the most headroom), then
 * walks it. Rate limits, exhausted quotas, auth failures and 5xx responses
 * push the *key* into cooldown and the request moves to the next candidate.
 *
 * That is what makes "add several keys, use whichever model is best, and keep
 * going when one runs out" work.
 */

import { getProvider } from "./providers.js";
import { AiError, streamChat } from "./client.js";
import { rankModel, scoreForTask } from "./modelRank.js";

/* ------------------------------------------------------------- cooldowns */

/**
 * How long to rest a key after a failure.
 * Rate limits clear fast; exhausted quota can take a while.
 */
export function cooldownMs(kind, consecutiveFailures = 1) {
  const base =
    kind === "rate_limit"
      ? 45_000
      : kind === "quota"
        ? 5 * 60_000
        : kind === "server"
          ? 20_000
          : kind === "network"
            ? 15_000
            : 30_000;
  const backoff = Math.min(2 ** Math.max(0, consecutiveFailures - 1), 8);
  return Math.min(base * backoff, 30 * 60_000);
}

export function isAvailable(key, now = Date.now()) {
  if (!key.enabled) return false;
  if (!key.apiKey && getProvider(key.providerId).auth !== "none") return false;
  return !(key.cooldownUntil && key.cooldownUntil > now);
}

export function candidateModelsFor(key) {
  const discovered = key.discoveredModels?.length
    ? key.discoveredModels
    : getProvider(key.providerId).id === "custom"
      ? []
      : [];
  return discovered;
}

/* -------------------------------------------------------------- selection */

/**
 * Rank every (key, model) pair and flatten into a failover queue.
 *
 * Ordering strategy:
 *   1. A pinned model wins outright if it is available.
 *   2. Otherwise keys are sorted by their best model's task score.
 *   3. Each key contributes its top N models, so a key that exhausts its
 *      flagship can continue on its own cheaper model before we move keys.
 */
export function buildCandidates({
  keys,
  task = "code",
  pinned = null,
  perKey = 2,
  limit = 16,
  approxTokens = 0,
  modelFilter = null,
}) {
  const now = Date.now();
  const available = keys.filter((k) => isAvailable(k, now));

  const buckets = available
    .map((key) => {
      const provider = getProvider(key.providerId);
      let models = candidateModelsFor(key);

      if (modelFilter) models = models.filter((m) => modelFilter(m, key));

      // Drop models whose context window can't hold the conversation.
      if (approxTokens > 0) {
        const need = approxTokens * 1.25;
        models = models.filter((m) => {
          const { context } = rankModel(m);
          return !context || context >= need;
        });
      }

      const ranked = models
        .map((model) => ({
          model,
          score: scoreForTask(model, task),
          meta: rankModel(model),
        }))
        .filter((r) => r.score >= 0)
        .sort((a, b) => b.score - a.score);

      return { key, provider, ranked };
    })
    .filter((b) => b.ranked.length > 0);

  if (pinned?.keyId && pinned?.model) {
    const hit = buckets.find((b) => b.key.id === pinned.keyId);
    if (hit) {
      const idx = hit.ranked.findIndex((r) => r.model === pinned.model);
      if (idx > 0) {
        const [entry] = hit.ranked.splice(idx, 1);
        hit.ranked.unshift(entry);
      }
      if (idx === -1) {
        const meta = scoreForTaskMeta(pinned.model);
        hit.ranked.unshift({
          model: pinned.model,
          score: scoreForTask(pinned.model, task) + 50,
          meta,
        });
      }
    }
  }

  // Round-robin-ish interleave: best model of each key, then second-best, etc.
  buckets.sort((a, b) => b.ranked[0].score - a.ranked[0].score);

  const queue = [];
  for (let tier = 0; tier < perKey; tier++) {
    for (const bucket of buckets) {
      const entry = bucket.ranked[tier];
      if (!entry) continue;
      queue.push({
        keyId: bucket.key.id,
        key: bucket.key,
        provider: bucket.provider,
        model: entry.model,
        score: entry.score,
        tier,
        meta: entry.meta,
      });
    }
  }

  return queue.slice(0, limit);
}

/* --------------------------------------------------------------- execute */

export function estimateTokens(messages, system = "") {
  const chars =
    messages.reduce((n, m) => n + String(m.content ?? "").length, 0) +
    String(system ?? "").length;
  return Math.ceil(chars / 4);
}

/**
 * Stream a completion with automatic failover.
 *
 * Returns { text, usage, model, candidate, attempts, swarmed }.
 * Throws the last error (with `.attempts`) if every candidate fails.
 */
export async function runWithFailover({
  keys,
  task = "code",
  pinned = null,
  messages,
  system,
  temperature,
  maxTokens,
  signal,
  onToken,
  onAttempt,
  onFailover,
  modelFilter,
}) {
  const approxTokens = estimateTokens(messages, system);
  const queue = buildCandidates({ keys, task, pinned, approxTokens, modelFilter });

  if (!queue.length) {
    throw new AiError(
      "No usable AI model. Add a key in Settings, then press “Discover models”.",
      { kind: "config", retryable: false },
    );
  }

  const attempts = [];
  let emitted = 0;

  for (let i = 0; i < queue.length; i++) {
    const candidate = queue[i];
    const next = queue[i + 1] ?? null;
    onAttempt?.({ candidate, index: i, total: queue.length, isFailover: i > 0 });

    let emittedForThis = 0;
    try {
      const result = await streamChat({
        provider: candidate.provider,
        apiKey: candidate.key.apiKey,
        baseUrl: candidate.key.baseUrl,
        model: candidate.model,
        messages,
        system,
        temperature,
        maxTokens,
        signal,
        onToken: (t) => {
          emittedForThis += t.length;
          onToken?.(t);
        },
      });

      emitted += emittedForThis;
      return {
        ...result,
        candidate,
        attempts: attempts.length + 1,
        trail: attempts,
      };
    } catch (err) {
      if (err?.name === "AbortError") throw err;

      const kind = err instanceof AiError ? err.kind : "unknown";
      attempts.push({ candidate, kind, message: err.message, emitted: emittedForThis });

      onFailover?.({
        from: candidate,
        to: next,
        reason: kind,
        error: err,
        partial: emittedForThis > 0,
        index: i,
        total: queue.length,
      });

      // A hard "this request is malformed" is still worth trying elsewhere,
      // because different providers reject different payload shapes.
      if (kind === "config") break;
    }
  }

  const err = new AiError(
    `All ${queue.length} model${queue.length === 1 ? "" : "s"} failed. ${attempts
      .map((a) => `${a.candidate.provider.label}/${a.candidate.model}: ${a.kind}`)
      .join("; ")}`,
    { kind: "exhausted", retryable: false },
  );
  err.attempts = attempts;
  throw err;
}

/** Human-readable one-liner for the UI. */
export function describeCandidate(c) {
  if (!c) return "—";
  return `${c.provider.label} · ${c.model}`;
}
