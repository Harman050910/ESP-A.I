import { useMemo, useState } from "react";
import {
  ChevronDown,
  DatabaseZap,
  Eye,
  EyeOff,
  KeyRound,
  Pin,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useStore } from "../state/store.js";
import { PROVIDERS, getProvider } from "../ai/providers.js";
import { Badge, Button, Field, Modal, Select, TextInput, Toggle } from "./ui.jsx";

function CooldownCountdown({ until }) {
  const [now, setNow] = useState(Date.now());
  const remaining = Math.max(0, until - now);
  useMemo(() => {
    if (remaining <= 0) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [until]);
  if (remaining <= 0) return null;
  const s = Math.ceil(remaining / 1000);
  return <Badge tone="yellow">cooldown {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</Badge>;
}

function KeyStatus({ k }) {
  if (!k) return null;
  if (k.cooldownUntil && k.cooldownUntil > Date.now())
    return <CooldownCountdown until={k.cooldownUntil} />;
  if (k.status === "discovering") return <Badge tone="blue">probing models…</Badge>;
  if (k.status === "ok")
    return <Badge tone="green">{(k.discoveredModels ?? []).length} models</Badge>;
  if (k.status === "error") return <Badge tone="red" title={k.lastError}>error</Badge>;
  return <Badge tone="slate">not probed</Badge>;
}

function KeyRow({ k, index }) {
  const store = useStore;
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);

  const patch = (p) => store.getState().updateKey(k.id, p);
  const discover = async () => {
    setSaving(true);
    await store.getState().discoverModels(k.id);
    setSaving(false);
  };

  const provider = getProvider(k.providerId);

  return (
    <div className="space-y-2 rounded-lg border border-ink-700 bg-ink-850 p-3">
      <div className="flex items-center gap-2">
        <span className="flex h-1.5 w-1.5 items-center justify-center rounded-full bg-ink-600 text-[9px] text-slate-500">
          {index + 1}
        </span>
        <span className="text-[11px] font-semibold text-white">{provider.label}</span>
        <span className="truncate text-[10px] text-slate-500">{k.label}</span>
        <div className="flex-1" />
        <KeyStatus k={k} />
        <Toggle checked={k.enabled} onChange={(v) => patch({ enabled: v })} label="enabled" />
        <button
          onClick={() => store.getState().removeKey(k.id)}
          className="rounded p-1 text-slate-500 transition-colors hover:bg-ink-700 hover:text-danger-400"
          title="Remove key"
        >
          <Trash2 size={13} />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Field label="API key" hint={provider.auth === "none" ? "optional for local" : "stored locally only"}>
          <div className="relative">
            <TextInput
              type={show ? "text" : "password"}
              value={k.apiKey}
              onChange={(e) => patch({ apiKey: e.target.value })}
              placeholder={provider.auth === "none" ? "—" : "sk-…"}
              className="pr-7"
              autoComplete="off"
              spellCheck={false}
            />
            <button
              type="button"
              onClick={() => setShow(!show)}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
            >
              {show ? <EyeOff size={12} /> : <Eye size={12} />}
            </button>
          </div>
        </Field>

        <Field
          label="Base URL (override)"
          hint={`default: ${provider.baseUrl || "set it"}`}
        >
          <TextInput
            value={k.baseUrl}
            onChange={(e) => patch({ baseUrl: e.target.value })}
            placeholder={provider.baseUrl || "https://your-endpoint/v1"}
            spellCheck={false}
          />
        </Field>
      </div>

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Button variant="subtle" loading={saving || k.status === "discovering"} onClick={discover} className="px-2 py-1 text-[10px]">
            <DatabaseZap size={11} />
            {k.discoveredModels.length ? "re-probe models" : "connect & list models"}
          </Button>
          {k.lastError && (
            <span className="max-w-[240px] truncate text-[10px] text-danger-400" title={k.lastError}>
              {k.lastError}
            </span>
          )}
        </div>
        <div className="text-[9.5px] text-slate-500">
          {k.stats.requests} reqs · {(k.stats.inputTokens / 1000).toFixed(1)}k in /{" "}
          {(k.stats.outputTokens / 1000).toFixed(1)}k out · {k.stats.failures} fails
        </div>
      </div>
    </div>
  );
}

function PinnedPicker() {
  const store = useStore;
  const keys = useStore((s) => s.keys);
  const pinned = useStore((s) => s.pinned);
  const [open, setOpen] = useState(false);

  const options = keys
    .filter((k) => k.enabled && k.discoveredModels?.length)
    .flatMap((k) =>
      k.discoveredModels.map((m) => ({
        value: `${k.id}::${m}`,
        label: `${getProvider(k.providerId).label} · ${m}`,
      })),
    );

  const current = pinned ? `${pinned.keyId}::${pinned.model}` : "";

  return (
    <div className="rounded-lg border border-ink-700 bg-ink-850 p-3">
      <div className="mb-1.5 flex items-center gap-2">
        <Pin size={12} className="text-brand-400" />
        <span className="text-[11px] font-semibold text-white">Pinned primary model</span>
        {pinned && (
          <button onClick={() => store.getState().setPinned(null)} className="text-[10px] text-slate-500 hover:text-danger-400">
            clear pin
          </button>
        )}
      </div>
      <p className="mb-2 text-[10.5px] text-slate-500">
        Optional. When pinned, the router tries this model first; everything else still fails over normally.
      </p>
      <select
        value={current}
        onChange={(e) => {
          const [keyId, ...rest] = e.target.value.split("::");
          const model = rest.join("::");
          store.getState().setPinned(keyId && model ? { keyId, model } : null);
        }}
        className="w-full rounded-md border border-ink-600 bg-ink-900 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-brand-500/60"
      >
        <option value="">— auto (best model wins) —</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export default function SettingsModal() {
  const store = useStore;
  const open = useStore((s) => s.settingsOpen);
  const setOpen = useStore((s) => s.setSettingsOpen);
  const keys = useStore((s) => s.keys);
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState("openai");
  const [discoveringAll, setDiscoveringAll] = useState(false);

  const addKey = () => {
    store.getState().addKey(picked);
    setAdding(false);
  };

  const discoverAll = async () => {
    setDiscoveringAll(true);
    await store.getState().discoverAll();
    setDiscoveringAll(false);
    store.getState().toast("Model probes complete.", "success");
  };

  return (
    <Modal open={open} onClose={() => setOpen(false)} title="AI keys — bring your own" width="max-w-3xl">
      <div className="space-y-4">
        <div className="flex items-center gap-2 rounded-lg border border-brand-500/25 bg-brand-500/5 p-3 text-[11.5px] leading-relaxed text-slate-300">
          <ShieldCheck size={16} className="shrink-0 text-brand-400" />
          <span>
            Keys are saved in <b className="text-slate-100">your browser's localStorage</b> and sent{" "}
            <b className="text-slate-100">only to the base URL you configure</b> — never to this app's servers. Add
            several keys: the router uses the best available model and{" "}
            <b className="text-slate-100">fails over automatically</b> when one is rate-limited or out of quota.
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {adding ? (
              <>
                <Select value={picked} onChange={(e) => setPicked(e.target.value)} className="w-56">
                  {PROVIDERS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} — {p.hint}
                    </option>
                  ))}
                </Select>
                <Button variant="primary" onClick={addKey}>
                  <Plus size={13} /> add
                </Button>
                <Button variant="ghost" onClick={() => setAdding(false)}>
                  cancel
                </Button>
              </>
            ) : (
              <Button variant="outline" onClick={() => setAdding(true)}>
                <Plus size={13} /> Add provider / key
              </Button>
            )}
            <span className="text-[10px] text-slate-500">
              {keys.length} key{keys.length === 1 ? "" : "s"} configured
            </span>
          </div>

          <Button
            variant="primary"
            loading={discoveringAll || keys.some((k) => k.status === "discovering")}
            disabled={!keys.length}
            onClick={discoverAll}
          >
            <DatabaseZap size={13} /> Probe every key
          </Button>
        </div>

        <div className="space-y-2.5">
          {keys.length === 0 && (
            <div className="rounded-lg border border-dashed border-ink-600 p-6 text-center text-[11.5px] text-slate-500">
              No keys yet. Hit <b className="text-slate-300">Add provider / key</b> — try OpenAI, Anthropic, Groq, or
              your own endpoint, and add as many as you like.
            </div>
          )}
          {keys.map((k, i) => (
            <KeyRow key={k.id} k={k} index={i} />
          ))}
        </div>

        {keys.length > 0 && <PinnedPicker />}

        <div className="rounded-lg border border-ink-700 bg-ink-850 p-3 text-[10.5px] leading-relaxed text-slate-500">
          <div className="mb-1 flex items-center gap-1.5 text-slate-400">
            <KeyRound size={11} />
            <b>Custom base URLs</b>
          </div>
          Point a key at Azure OpenAI, a self-hosted gateway, or <code className="mono text-emerald-300">http://localhost:11434/v1</code>{" "}
          (Ollama). Any OpenAI-compatible endpoint understands the “connect & list models” probe; Anthropic and Google
          use their native APIs. Model probing happens from your browser, so the endpoint must allow CORS (all the big
          ones do).
        </div>
      </div>
    </Modal>
  );
}