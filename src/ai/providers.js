/**
 * Provider catalogue for the BYOK gateway.
 *
 * `kind` selects the wire protocol adapter used in ./client.js:
 *   - "openai"    : OpenAI-compatible  POST {base}/chat/completions, GET {base}/models
 *   - "anthropic" : Anthropic Messages POST {base}/messages,       GET {base}/models
 *   - "gemini"    : Google AI Studio   POST {base}/models/{m}:generateContent
 *
 * `baseUrl` is only a *default*. Every provider can be overridden per-key so
 * users can point at Azure, a proxy, a self-hosted gateway, or a local runtime.
 */

export const AUTH = {
  BEARER: "bearer",
  ANTHROPIC: "anthropic",
  QUERY: "query",
  NONE: "none",
};

export const PROVIDERS = [
  {
    id: "openai",
    label: "OpenAI",
    kind: "openai",
    auth: AUTH.BEARER,
    baseUrl: "https://api.openai.com/v1",
    keysUrl: "https://platform.openai.com/api-keys",
    hint: "GPT / o-series",
  },
  {
    id: "anthropic",
    label: "Anthropic",
    kind: "anthropic",
    auth: AUTH.ANTHROPIC,
    baseUrl: "https://api.anthropic.com/v1",
    keysUrl: "https://console.anthropic.com/settings/keys",
    hint: "Claude",
  },
  {
    id: "google",
    label: "Google AI Studio",
    kind: "gemini",
    auth: AUTH.QUERY,
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    keysUrl: "https://aistudio.google.com/apikey",
    hint: "Gemini",
  },
  {
    id: "xai",
    label: "xAI",
    kind: "openai",
    auth: AUTH.BEARER,
    baseUrl: "https://api.x.ai/v1",
    keysUrl: "https://console.x.ai",
    hint: "Grok",
  },
  {
    id: "groq",
    label: "Groq",
    kind: "openai",
    auth: AUTH.BEARER,
    baseUrl: "https://api.groq.com/openai/v1",
    keysUrl: "https://console.groq.com/keys",
    hint: "Very fast inference",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    kind: "openai",
    auth: AUTH.BEARER,
    baseUrl: "https://api.deepseek.com/v1",
    keysUrl: "https://platform.deepseek.com/api_keys",
    hint: "Cheap strong coder",
  },
  {
    id: "mistral",
    label: "Mistral",
    kind: "openai",
    auth: AUTH.BEARER,
    baseUrl: "https://api.mistral.ai/v1",
    keysUrl: "https://console.mistral.ai/api-keys",
    hint: "Codestral / Mistral",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    kind: "openai",
    auth: AUTH.BEARER,
    baseUrl: "https://openrouter.ai/api/v1",
    keysUrl: "https://openrouter.ai/keys",
    hint: "300+ models, one key",
  },
  {
    id: "together",
    label: "Together AI",
    kind: "openai",
    auth: AUTH.BEARER,
    baseUrl: "https://api.together.xyz/v1",
    keysUrl: "https://api.together.ai/settings/api-keys",
    hint: "Open-weights hosting",
  },
  {
    id: "fireworks",
    label: "Fireworks AI",
    kind: "openai",
    auth: AUTH.BEARER,
    baseUrl: "https://api.fireworks.ai/inference/v1",
    keysUrl: "https://fireworks.ai/account/api-keys",
    hint: "Fast OSS hosting",
  },
  {
    id: "cerebras",
    label: "Cerebras",
    kind: "openai",
    auth: AUTH.BEARER,
    baseUrl: "https://api.cerebras.ai/v1",
    keysUrl: "https://cloud.cerebras.ai",
    hint: "Ultra-fast inference",
  },
  {
    id: "nvidia",
    label: "NVIDIA NIM",
    kind: "openai",
    auth: AUTH.BEARER,
    baseUrl: "https://integrate.api.nvidia.com/v1",
    keysUrl: "https://build.nvidia.com",
    hint: "NIM catalog",
  },
  {
    id: "moonshot",
    label: "Moonshot (Kimi)",
    kind: "openai",
    auth: AUTH.BEARER,
    baseUrl: "https://api.moonshot.ai/v1",
    keysUrl: "https://platform.moonshot.ai/console/api-keys",
    hint: "Kimi",
  },
  {
    id: "alibaba",
    label: "Alibaba DashScope",
    kind: "openai",
    auth: AUTH.BEARER,
    baseUrl: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
    keysUrl: "https://modelstudio.console.alibabacloud.com",
    hint: "Qwen",
  },
  {
    id: "ollama",
    label: "Ollama (local)",
    kind: "openai",
    auth: AUTH.NONE,
    baseUrl: "http://localhost:11434/v1",
    keysUrl: "https://ollama.com",
    hint: "Runs on your machine",
  },
  {
    id: "lmstudio",
    label: "LM Studio (local)",
    kind: "openai",
    auth: AUTH.NONE,
    baseUrl: "http://localhost:1234/v1",
    keysUrl: "https://lmstudio.ai",
    hint: "Runs on your machine",
  },
  {
    id: "llamacpp",
    label: "llama.cpp server",
    kind: "openai",
    auth: AUTH.NONE,
    baseUrl: "http://localhost:8080/v1",
    keysUrl: "https://github.com/ggerganov/llama.cpp",
    hint: "Local GGUF",
  },
  {
    id: "custom",
    label: "Custom endpoint",
    kind: "openai",
    auth: AUTH.BEARER,
    baseUrl: "",
    keysUrl: "",
    hint: "Any OpenAI-compatible base URL",
  },
];

export const PROVIDER_BY_ID = Object.fromEntries(
  PROVIDERS.map((p) => [p.id, p]),
);

export function getProvider(id) {
  return PROVIDER_BY_ID[id] ?? PROVIDER_BY_ID.custom;
}
