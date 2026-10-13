/**
 * Model ranking heuristics.
 *
 * Providers expose wildly different model IDs (`claude-sonnet-4-5`,
 * `gpt-5-codex`, `deepseek-chat`, `qwen3-coder-480b-a35b`). Instead of a
 * hardcoded allow-list that goes stale, we score whatever the provider
 * reports using family fingerprints, then bias the score by the task the
 * user is actually asking for.
 *
 * Nothing here is authoritative — it's a routing opinion. The user can pin a
 * model or reorder the priority list to override it.
 */

const NON_CHAT =
  /(embed|embedding|whisper|tts|text-to-speech|speech|dall-e|image|moderation|rerank|reranker|stable-diffusion|flux|sdxl|guard|clip|bge-|e5-|audio|realtime-audio|transcribe)/;

/** Ordered rules: the first match wins for the *base* score. */
const FAMILIES = [
  // --- frontier -----------------------------------------------------------
  { re: /(^|[/-])o[34](-|$|mini|pro)|o[34]-/i, score: 97, tags: ["reasoning", "code"] },
  { re: /gpt-5(\.\d)?(-codex|-pro|-mini)?/, score: 96, tags: ["reasoning", "code"] },
  { re: /opus-4|opus-3|claude-opus/, score: 95, tags: ["reasoning", "code"] },
  { re: /gemini-2\.5-pro|gemini-3|gemini-2\.0-pro/, score: 93, tags: ["reasoning", "long-ctx"] },
  { re: /grok-4|grok-3/, score: 90, tags: ["reasoning", "code"] },
  { re: /deepseek-(v3\.\d|r1|reasoner|chat)/, score: 90, tags: ["code", "reasoning", "cheap"] },
  { re: /kimi-k2|moonshot-v1-128k/, score: 89, tags: ["code", "long-ctx"] },
  { re: /qwen3-coder|qwen3-max|qwen3-235b/, score: 90, tags: ["code"] },
  { re: /glm-4\.6|glm-4-plus/, score: 87, tags: ["code"] },
  { re: /mistral-large|codestral|devstral/, score: 86, tags: ["code"] },
  { re: /llama-?4|maverick|scout/, score: 84, tags: ["code"] },

  // --- strong generalists -------------------------------------------------
  { re: /sonnet-4|sonnet-3|claude-sonnet/, score: 88, tags: ["code", "reasoning"] },
  { re: /gpt-4\.1/, score: 85, tags: ["code"] },
  { re: /gpt-4o/, score: 80, tags: ["code", "vision"] },
  { re: /gemini-2\.5-flash|gemini-2\.0-flash/, score: 78, tags: ["fast", "cheap", "long-ctx"] },
  { re: /qwen2\.5-coder|qwen2\.5-72b|qwen-2\.5-72b/, score: 79, tags: ["code"] },
  { re: /deepseek-coder/, score: 76, tags: ["code", "cheap"] },
  { re: /llama-?3\.3-70b|llama-?3\.1-70b|llama-3-70b/, score: 74, tags: ["cheap"] },
  { re: /llama-?3\.3|llama-?3\.1|llama-3/, score: 68, tags: ["cheap"] },
  { re: /mixtral-8x22b/, score: 72, tags: ["cheap"] },
  { re: /command-r-plus|command-a/, score: 70, tags: ["long-ctx"] },
  { re: /phi-4|phi-3/, score: 62, tags: ["cheap"] },

  // --- mid / small --------------------------------------------------------
  { re: /haiku/, score: 74, tags: ["fast", "cheap"] },
  { re: /(^|[/-])mini(-|$)/, score: 70, tags: ["fast", "cheap"] },
  { re: /nano|flash-lite|lite/, score: 60, tags: ["fast", "cheap"] },
  { re: /(^|[/-])(\d{1,2})b(-|$)/, score: 58, tags: ["cheap"] },
  { re: /mixtral-8x7b|mistral-7b/, score: 55, tags: ["cheap", "fast"] },
  { re: /(^|[/-])([1-4])b(-|$)/, score: 42, tags: ["cheap", "fast"] },
  { re: /(^|[/-])([5-9])b(-|$)/, score: 48, tags: ["cheap", "fast"] },
];

const CONTEXT_HINTS = [
  { re: /128k|131k/, ctx: 131072 },
  { re: /200k/, ctx: 200000 },
  { re: /1m|1000k/, ctx: 1000000 },
  { re: /32k/, ctx: 32768 },
  { re: /64k/, ctx: 65536 },
  { re: /16k/, ctx: 16384 },
  { re: /8k/, ctx: 8192 },
  { re: /4k/, ctx: 4096 },
];

/** Task weights decide how much each tag matters. */
const TASK_WEIGHTS = {
  code: { code: 18, reasoning: 10, fast: -4, cheap: 2 },
  debug: { code: 12, reasoning: 18, fast: -2, cheap: 2 },
  explain: { reasoning: 14, code: 6, fast: 4, cheap: 6 },
  docs: { reasoning: 8, code: 8, fast: 4, cheap: 8 },
  chat: { reasoning: 8, code: 4, fast: 8, cheap: 8 },
  quick: { fast: 22, cheap: 16, code: 2, reasoning: -4 },
};

export function isChatModel(id = "") {
  return !NON_CHAT.test(id.toLowerCase());
}

export function rankModel(id = "") {
  const lower = id.toLowerCase();
  if (!isChatModel(lower)) return { score: 0, tags: [], context: 0, excluded: true };

  let match = null;
  for (const family of FAMILIES) {
    if (family.re.test(lower)) {
      match = family;
      break;
    }
  }

  const tags = match ? [...match.tags] : ["general"];
  let score = match ? match.score : 52;

  if (/vision|vl(-|$)|multimodal/.test(lower) && !tags.includes("vision"))
    tags.push("vision");
  if (/coder|code|starcoder|codegen/.test(lower) && !tags.includes("code"))
    tags.push("code");
  if (/think|reason|r1|o[34]/.test(lower) && !tags.includes("reasoning"))
    tags.push("reasoning");
  if (/instruct|chat|turbo|instant/.test(lower) && !tags.includes("fast"))
    tags.push("fast");

  let context = 8192;
  for (const hint of CONTEXT_HINTS) {
    if (hint.re.test(lower)) {
      context = Math.max(context, hint.ctx);
    }
  }
  if (tags.includes("long-ctx")) context = Math.max(context, 131072);

  return { score, tags, context, excluded: false };
}

/**
 * Combined suitability score for a model given the current task.
 * Higher is better.
 */
export function scoreForTask(modelId, task = "code") {
  const { score, tags, excluded } = rankModel(modelId);
  if (excluded) return -1;

  const weights = TASK_WEIGHTS[task] ?? TASK_WEIGHTS.code;
  let total = score;
  for (const [tag, weight] of Object.entries(weights)) {
    if (tags.includes(tag)) total += weight;
  }
  return total;
}

/**
 * Classify a user prompt so the router can pick the right model.
 * Deliberately cheap and local — no extra API round-trip.
 */
export function classifyTask(text = "") {
  const t = text.toLowerCase();
  if (!t.trim()) return "chat";

  const codeSignals =
    /\b(write|generate|implement|create|add|refactor|fix|bug|error|compile|sketch|firmware|driver|library|function|class|code)\b/;
  const debugSignals =
    /\b(debug|why|crash|panic|guru meditation|not working|fails?|exception|stack ?trace|backtrace|wrong output|doesn'?t work|broken|hang|freeze)\b/;
  const explainSignals =
    /\b(explain|what is|how does|why does|difference between|meaning of|understand|walk me through|teach)\b/;
  const docSignals = /\b(document|docstring|comment|readme|summar(y|ise|ize))\b/;
  const quickSignals =
    /\b(rename|typo|format|one[- ]liner|quick|short|just|only|simply|inline)\b/;

  if (debugSignals.test(t)) return "debug";
  if (explainSignals.test(t)) return "explain";
  if (docSignals.test(t)) return "docs";
  if (quickSignals.test(t) && codeSignals.test(t)) return "quick";
  if (codeSignals.test(t)) return "code";
  return "chat";
}
