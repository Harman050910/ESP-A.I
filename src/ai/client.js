/**
 * Wire-protocol adapters.
 *
 * Everything here is browser-native `fetch`. Keys are read from the caller and
 * never leave the browser except to the base URL the user configured.
 */

import { AUTH } from "./providers.js";

/* ------------------------------------------------------------------ utils */

export function normalizeBase(url = "") {
  return String(url).trim().replace(/\/+$/, "");
}

export class AiError extends Error {
  constructor(message, { status = 0, kind = "unknown", retryable = false } = {}) {
    super(message);
    this.name = "AiError";
    this.status = status;
    this.kind = kind;
    this.retryable = retryable;
  }
}

/**
 * Map an HTTP failure onto a failover decision.
 *
 * `rate_limit` / `quota` / `server` / `network` all mean "try the next key".
 * `auth` and `bad_request` mean "this key or request is wrong, don't spin".
 */
export function classifyError(status, bodyText = "") {
  const text = String(bodyText).toLowerCase();

  const looksLikeQuota =
    /quota|exceeded your current|insufficient_quota|billing|credit|out of credits|payment required|resource_exhausted/.test(
      text,
    );
  const looksLikeRate = /rate.?limit|too many requests|tokens per min|tpm|rpm/.test(text);

  if (status === 401 || status === 403) {
    if (looksLikeQuota) return { kind: "quota", retryable: true };
    return { kind: "auth", retryable: false };
  }
  if (status === 402) return { kind: "quota", retryable: true };
  if (status === 429) {
    return looksLikeQuota
      ? { kind: "quota", retryable: true }
      : { kind: "rate_limit", retryable: true };
  }
  if (status === 404) return { kind: "not_found", retryable: false };
  if (status === 408 || status === 409) return { kind: "server", retryable: true };
  if (status >= 500) return { kind: "server", retryable: true };
  if (status === 400 || status === 422) {
    if (looksLikeQuota) return { kind: "quota", retryable: true };
    if (looksLikeRate) return { kind: "rate_limit", retryable: true };
    return { kind: "bad_request", retryable: false };
  }
  if (status === 0) return { kind: "network", retryable: true };
  return { kind: "unknown", retryable: false };
}

export function isRateLimitedMessage(text = "") {
  return /rate.?limit|quota|too many requests|resource_exhausted|429/.test(
    String(text).toLowerCase(),
  );
}

/* --------------------------------------------------------------- endpoints */

function authHeaders(provider, apiKey) {
  const headers = { "Content-Type": "application/json" };
  if (provider.auth === AUTH.BEARER && apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  if (provider.auth === AUTH.ANTHROPIC && apiKey) {
    headers["x-api-key"] = apiKey;
    headers["anthropic-version"] = "2023-06-01";
    // Required for direct browser calls; without it Anthropic blocks CORS.
    headers["anthropic-dangerous-direct-browser-access"] = "true";
  }
  if (provider.id === "openrouter") {
    headers["HTTP-Referer"] = globalThis.location?.origin ?? "http://localhost";
    headers["X-Title"] = "ESP32 BYOK Studio";
  }
  return headers;
}

/* ------------------------------------------------------------ list models */

const FALLBACK_MODELS = {
  anthropic: [
    "claude-opus-4-1",
    "claude-sonnet-4-5",
    "claude-haiku-4-5",
    "claude-3-7-sonnet-latest",
  ],
  google: [
    "gemini-2.5-pro",
    "gemini-2.5-flash",
    "gemini-2.0-flash",
    "gemini-2.0-flash-lite",
  ],
  openai: ["gpt-5", "gpt-5-mini", "gpt-4.1", "gpt-4o", "o4-mini"],
  xai: ["grok-4", "grok-3", "grok-3-mini"],
  deepseek: ["deepseek-chat", "deepseek-reasoner"],
  mistral: ["codestral-latest", "mistral-large-latest", "devstral-medium-latest"],
  groq: ["llama-3.3-70b-versatile", "qwen-3-32b", "deepseek-r1-distill-llama-70b"],
  cerebras: ["llama-3.3-70b", "qwen-3-coder-480b", "llama3.1-8b"],
};

export async function listModels(provider, apiKey, baseUrlOverride) {
  const base = normalizeBase(baseUrlOverride || provider.baseUrl);
  if (!base) throw new AiError("No base URL configured.", { kind: "bad_request" });

  let url;
  const headers = authHeaders(provider, apiKey);

  if (provider.kind === "gemini") {
    url = `${base}/models${apiKey ? `?key=${encodeURIComponent(apiKey)}` : ""}`;
    delete headers["Content-Type"];
  } else {
    url = `${base}/models`;
  }

  try {
    const res = await fetch(url, { method: "GET", headers });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const { kind, retryable } = classifyError(res.status, text);
      throw new AiError(
        `Model listing failed (${res.status}). ${text.slice(0, 200)}`,
        { status: res.status, kind, retryable },
      );
    }
    const json = await res.json();

    let ids = [];
    if (provider.kind === "gemini") {
      ids = (json.models ?? [])
        .filter((m) =>
          (m.supportedGenerationMethods ?? []).some((x) =>
            /generateContent/i.test(x),
          ),
        )
        .map((m) => String(m.name).replace(/^models\//, ""));
    } else if (Array.isArray(json.data)) {
      ids = json.data.map((m) => m.id ?? m.name).filter(Boolean);
    } else if (Array.isArray(json.models)) {
      ids = json.models.map((m) => m.id ?? m.name).filter(Boolean);
    } else if (Array.isArray(json)) {
      ids = json.map((m) => (typeof m === "string" ? m : m.id ?? m.name));
    }

    return [...new Set(ids)].filter(Boolean).sort();
  } catch (err) {
    if (err instanceof AiError) throw err;
    throw new AiError(`Could not reach ${base}. ${err.message}`, {
      kind: "network",
      retryable: true,
    });
  }
}

export function fallbackModels(providerId) {
  return FALLBACK_MODELS[providerId] ?? [];
}

/* -------------------------------------------------------------- streaming */

/** Split a byte stream into SSE `data:` payload strings. */
async function* sseLines(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let idx;
    while ((idx = buffer.indexOf("\n")) !== -1) {
      const raw = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 1);
      const line = raw.replace(/\r$/, "");
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (payload) yield payload;
    }
  }

  const tail = buffer.trim();
  if (tail.startsWith("data:")) {
    const payload = tail.slice(5).trim();
    if (payload) yield payload;
  }
}

function buildOpenAiBody({ model, messages, system, temperature, maxTokens, stream }) {
  const msgs = [...messages];
  if (system) msgs.unshift({ role: "system", content: system });
  const body = {
    model,
    messages: msgs,
    temperature: temperature ?? 0.2,
    stream: Boolean(stream),
  };
  if (maxTokens) body.max_tokens = maxTokens;
  if (stream) body.stream_options = { include_usage: true };
  return body;
}

/** Anthropic rejects system roles inside `messages` and repeated roles. */
function toAnthropicMessages(messages) {
  const out = [];
  for (const m of messages) {
    if (m.role === "system") continue;
    const role = m.role === "assistant" ? "assistant" : "user";
    const last = out[out.length - 1];
    if (last && last.role === role) {
      last.content += `\n\n${m.content}`;
    } else {
      out.push({ role, content: m.content });
    }
  }
  if (!out.length) out.push({ role: "user", content: "Hello" });
  if (out[0].role !== "user") out.unshift({ role: "user", content: "Hello" });
  return out;
}

function toGeminiContents(messages) {
  const out = [];
  for (const m of messages) {
    if (m.role === "system") continue;
    const role = m.role === "assistant" ? "model" : "user";
    const last = out[out.length - 1];
    if (last && last.role === role) {
      last.parts[0].text += `\n\n${m.content}`;
    } else {
      out.push({ role, parts: [{ text: m.content }] });
    }
  }
  if (!out.length) out.push({ role: "user", parts: [{ text: "Hello" }] });
  if (out[0].role !== "user") out.unshift({ role: "user", parts: [{ text: "Hello" }] });
  return out;
}

/**
 * Stream a completion. Calls `onToken(text)` as text arrives and resolves with
 * the full text plus any usage metadata the provider returned.
 *
 * Throws AiError on failure so the router can decide whether to fail over.
 */
export async function streamChat({
  provider,
  apiKey,
  baseUrl,
  model,
  messages,
  system,
  temperature,
  maxTokens,
  signal,
  onToken,
  onUsage,
}) {
  const base = normalizeBase(baseUrl || provider.baseUrl);
  if (!base) throw new AiError("No base URL configured.", { kind: "bad_request" });

  const headers = authHeaders(provider, apiKey);
  let url;
  let body;

  if (provider.kind === "anthropic") {
    url = `${base}/messages`;
    body = {
      model,
      max_tokens: maxTokens || 4096,
      messages: toAnthropicMessages(messages),
      stream: true,
    };
    if (system) body.system = system;
    if (temperature != null) body.temperature = temperature;
  } else if (provider.kind === "gemini") {
    url = `${base}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse${
      apiKey ? `&key=${encodeURIComponent(apiKey)}` : ""
    }`;
    body = {
      contents: toGeminiContents(messages),
      generationConfig: {
        temperature: temperature ?? 0.2,
        maxOutputTokens: maxTokens || 8192,
      },
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
  } else {
    url = `${base}/chat/completions`;
    body = buildOpenAiBody({ model, messages, system, temperature, maxTokens, stream: true });
  }

  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    throw new AiError(`Network error contacting ${base}: ${err.message}`, {
      kind: "network",
      retryable: true,
    });
  }

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const { kind, retryable } = classifyError(res.status, text);
    throw new AiError(
      `${provider.label} ${model} → HTTP ${res.status}: ${text.slice(0, 300) || res.statusText}`,
      { status: res.status, kind, retryable },
    );
  }

  // Some gateways ignore `stream: true` and return plain JSON.
  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.includes("event-stream") && contentType.includes("application/json")) {
    const json = await res.json();
    const { text, usage } = extractNonStreaming(provider.kind, json);
    if (text) onToken?.(text);
    if (usage) onUsage?.(usage);
    return { text, usage, model };
  }

  let full = "";
  let usage = null;

  for await (const payload of sseLines(res)) {
    if (payload === "[DONE]") break;
    let json;
    try {
      json = JSON.parse(payload);
    } catch {
      continue;
    }

    if (json.error) {
      const msg = json.error.message ?? JSON.stringify(json.error);
      const { kind, retryable } = classifyError(
        /rate|quota/i.test(msg) ? 429 : 400,
        msg,
      );
      throw new AiError(msg, { kind, retryable });
    }

    if (provider.kind === "anthropic") {
      if (json.type === "content_block_delta" && json.delta?.text) {
        full += json.delta.text;
        onToken?.(json.delta.text);
      } else if (json.type === "message_start" && json.message?.usage) {
        usage = { ...(usage ?? {}), input: json.message.usage.input_tokens };
      } else if (json.type === "message_delta" && json.usage) {
        usage = { ...(usage ?? {}), output: json.usage.output_tokens };
      } else if (json.type === "error") {
        throw new AiError(json.error?.message ?? "Anthropic stream error", {
          kind: "server",
          retryable: true,
        });
      }
    } else if (provider.kind === "gemini") {
      const parts = json.candidates?.[0]?.content?.parts ?? [];
      for (const part of parts) {
        if (part.text) {
          full += part.text;
          onToken?.(part.text);
        }
      }
      if (json.usageMetadata) {
        usage = {
          input: json.usageMetadata.promptTokenCount,
          output: json.usageMetadata.candidatesTokenCount,
        };
      }
    } else {
      const delta = json.choices?.[0]?.delta;
      const text = delta?.content;
      if (typeof text === "string" && text) {
        full += text;
        onToken?.(text);
      }
      const finish = json.choices?.[0]?.finish_reason;
      if (finish === "length") {
        full += "\n\n_(truncated: max tokens reached)_";
      }
      if (json.usage) {
        usage = {
          input: json.usage.prompt_tokens,
          output: json.usage.completion_tokens,
        };
      }
    }
  }

  if (usage) onUsage?.(usage);

  // A stream that produced nothing but succeeded is suspicious — treat as
  // retryable so the router can move on.
  if (!full.trim()) {
    throw new AiError(`${provider.label} ${model} returned an empty response.`, {
      kind: "server",
      retryable: true,
    });
  }

  return { text: full, usage, model };
}

function extractNonStreaming(kind, json) {
  if (kind === "anthropic") {
    const text = (json.content ?? [])
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("");
    return {
      text,
      usage: { input: json.usage?.input_tokens, output: json.usage?.output_tokens },
    };
  }
  if (kind === "gemini") {
    const text = (json.candidates?.[0]?.content?.parts ?? [])
      .map((p) => p.text ?? "")
      .join("");
    return {
      text,
      usage: {
        input: json.usageMetadata?.promptTokenCount,
        output: json.usageMetadata?.candidatesTokenCount,
      },
    };
  }
  const text = json.choices?.[0]?.message?.content ?? "";
  return {
    text,
    usage: { input: json.usage?.prompt_tokens, output: json.usage?.completion_tokens },
  };
}
