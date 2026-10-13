import { useEffect, useRef, useState } from "react";
import {
  ArrowDownToLine,
  Bot,
  Code2,
  Eraser,
  Loader2,
  RouteOff,
  SendHorizonal,
  Sparkles,
  User,
} from "lucide-react";
import { useStore } from "../state/store.js";
import { sendMessage, extractCodeBlocks } from "../ai/assistant.js";
import { classifyTask } from "../ai/modelRank.js";
import Md from "./Markdown.jsx";
import { Button, IconButton, Select } from "./ui.jsx";

const QUICK_PROMPTS = [
  { label: "Blink LED", text: "Write a sketch that blinks the built-in LED every 500 ms." },
  { label: "WiFi + web server", text: "Create a sketch that connects to WiFi and serves a simple HTTP page." },
  { label: "Explain this code", text: "Explain the current sketch line by line." },
  { label: "Read a sensor", text: "Write a sketch that reads an analog value every second and prints it over Serial." },
];

function MessageMeta({ meta }) {
  if (!meta) return null;
  const bits = [];
  if (meta.model) bits.push(meta.model);
  if (meta.usage && (meta.usage.input || meta.usage.output))
    bits.push(`${meta.usage.input ?? "?"}→${meta.usage.output ?? "?"} tok`);
  if (meta.attempts && meta.attempts > 1) bits.push(`${meta.attempts} attempts`);
  if (meta.error) bits.push(meta.error);
  const inserted = meta.inserted;
  if (!bits.length && !inserted) return null;
  return (
    <div className="mt-1.5 space-y-0.5 border-t border-ink-700/60 pt-1.5">
      {inserted && (
        <div className="flex items-center gap-1 text-[10px] text-brand-400">
          <ArrowDownToLine size={10} />
          {inserted === "replaced" ? "full sketch written to the editor" : "code added to the editor"}
        </div>
      )}
      {meta.model && (
        <div className="flex items-center gap-1 text-[10px] text-slate-500">
          <Bot size={10} /> {bits.filter((b) => b !== meta.error).join(" · ")}
        </div>
      )}
      {meta.trail?.map((t, i) => (
        <div key={i} className="flex items-center gap-1 text-[10px] text-warn-400/90">
          <RouteOff size={10} /> {t.from} → {t.to ?? "no further model"}
        </div>
      ))}
      {meta.error && <div className="text-[10px] text-danger-400">error: {meta.error}</div>}
    </div>
  );
}

function AssistantMessage({ msg, onInsert }) {
  const blocks = extractCodeBlocks(msg.content);
  return (
    <div className="group rounded-lg border border-ink-700 bg-ink-850/70 p-2.5">
      <div className="mb-1 flex items-center gap-1.5">
        <Bot size={12} className="text-brand-400" />
        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">AI</span>
        {msg.task && (
          <span className="rounded bg-ink-700 px-1.5 py-px text-[9px] uppercase tracking-wide text-slate-400">
            task: {msg.task}
          </span>
        )}
        <div className="flex-1" />
        {blocks.length > 0 && !msg.streaming && (
          <button
            onClick={() => onInsert(blocks[blocks.length - 1])}
            className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-brand-400 opacity-0 transition-opacity hover:bg-brand-500/10 group-hover:opacity-100"
            title="Put the last code block into the editor"
          >
            <ArrowDownToLine size={11} /> insert
          </button>
        )}
        {msg.streaming && <Loader2 size={11} className="animate-spin text-brand-400" />}
      </div>
      <Md text={msg.content || "…"} />
      {blocks.length > 1 && !msg.streaming && (
        <div className="mt-1 text-[10px] text-slate-500">
          {blocks.length} code block{blocks.length > 1 ? "s" : ""} · insert inserts the last one
        </div>
      )}
      <MessageMeta meta={msg.meta} />
    </div>
  );
}

function UserMessage({ msg }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-full rounded-lg border border-brand-500/25 bg-brand-500/10 p-2.5">
        <div className="mb-0.5 flex items-center gap-1.5">
          <User size={11} className="text-brand-400" />
          <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">you</span>
        </div>
        <div className="whitespace-pre-wrap break-words text-[12px] text-slate-100">{msg.content}</div>
      </div>
    </div>
  );
}

export default function ChatAssistant() {
  const store = useStore;
  const open = useStore((s) => s.chatOpen);
  const setOpen = useStore((s) => s.setChatOpen);
  const messages = useStore((s) => s.chat.messages);
  const streaming = useStore((s) => s.chat.streaming);
  const autoInsertCode = useStore((s) => s.autoInsertCode);
  const [draft, setDraft] = useState("");
  const [modelHint, setModelHint] = useState(null);
  const boxRef = useRef(null);
  const [minimized, setMinimized] = useState(false);

  useEffect(() => {
    boxRef.current?.scrollTo?.({ top: boxRef.current.scrollHeight });
  }, [messages, streaming]);

  if (!open) return null;

  const send = async (text) => {
    const t = (text || draft).trim();
    if (!t || streaming) return;
    setDraft("");
    const task = classifyTask(t);
    const r = await sendMessage(store, t);
    setModelHint(r.ok ? `answered via ${r.model ?? "?"}${r.attempts > 1 ? ` (${r.attempts} tries)` : ""}` : `failed (${r.error?.slice(0, 60)})`);
    void task;
  };

  const insert = (code) => {
    store.getState().setSketch(code);
    store.getState().toast("Code inserted into the editor.", "success");
  };

  return (
    <aside className="flex w-[360px] shrink-0 flex-col border-l border-ink-700 bg-ink-900">
      <div className="flex h-11 items-center gap-2 border-b border-ink-700 px-3">
        <Sparkles size={14} className="text-brand-400" />
        <div className="leading-tight">
          <div className="text-[12px] font-semibold text-white">AI co-pilot</div>
          <div className="text-[9.5px] text-slate-500">auto-routes across your keys</div>
        </div>
        <div className="flex-1" />
        <IconButton
          label="Auto-insert code into editor"
          active={autoInsertCode}
          onClick={() => store.getState().setAutoInsertCode(!autoInsertCode)}
          aria-pressed={autoInsertCode}
        >
          <ArrowDownToLine size={13} />
        </IconButton>
        <IconButton label="Clear conversation" onClick={() => store.getState().chatClear()}>
          <Eraser size={13} />
        </IconButton>
        <IconButton label="Collapse" onClick={() => setMinimized(!minimized)}>
          <Code2 size={13} className={minimized ? "" : "rotate-0"} />
        </IconButton>
        <IconButton label="Hide AI panel" onClick={() => setOpen(false)}>
          <span className="text-xs">✕</span>
        </IconButton>
      </div>

      {minimized ? (
        <div className="flex flex-1 items-center justify-center text-[11px] text-slate-500">
          conversation hidden
        </div>
      ) : (
        <>
          {modelHint && (
            <div className="flex items-center gap-1.5 border-b border-ink-700/60 bg-ink-850/50 px-3 py-1.5 text-[10px] text-slate-500">
              <Loader2 size={10} className="text-brand-400" />
              {modelHint}
            </div>
          )}

          <div ref={boxRef} className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3">
            {messages.length === 0 && (
              <div className="space-y-2">
                <div className="rounded-lg border border-dashed border-ink-600 p-3 text-[11px] leading-relaxed text-slate-400">
                  <p className="mb-1 font-medium text-slate-300">How the routing works:</p>
                  <p>
                    Every key you add in <b className="text-slate-200">Settings</b> is probed on save. When you send a
                    prompt, the best model for the job is picked. If it hits a{" "}
                    <b className="text-slate-200">rate limit</b>, <b className="text-slate-200">quota</b> or{" "}
                    <b className="text-slate-200">server error</b>, that key goes into cooldown and the next-best model
                    (even on another provider) takes over automatically — mid-stream if needed. Ask for a sketch or a
                    fix and the code lands <b className="text-slate-200">directly in the editor</b> — the chat keeps
                    the explanation. Toggle that with the ↓ button above.
                  </p>
                </div>
              </div>
            )}
            {messages.map((m) =>
              m.role === "user" ? (
                <UserMessage key={m.id} msg={m} />
              ) : (
                <AssistantMessage key={m.id} msg={m} onInsert={insert} />
              ),
            )}
            {!messages.length && <div className="flex-1" />}
          </div>

          <div className="space-y-2 border-t border-ink-700 p-2.5">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((p) => (
                <button
                  key={p.label}
                  onClick={() => send(p.text)}
                  disabled={streaming}
                  className="rounded-full border border-ink-600 bg-ink-850 px-2 py-1 text-[10px] text-slate-400 transition-colors hover:border-brand-500/40 hover:text-brand-400 disabled:opacity-40"
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="flex items-end gap-1.5">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                rows={2}
                placeholder="Ask for a sketch, fix, or explanation…"
                className="min-h-[52px] flex-1 resize-none rounded-md border border-ink-600 bg-ink-850 px-2.5 py-2 text-xs text-slate-100 placeholder-slate-500 outline-none transition-colors focus:border-brand-500/60 focus:ring-1 focus:ring-brand-500/40"
              />
              <Button variant="primary" loading={streaming} disabled={!draft.trim() && !streaming} onClick={() => send()} className="mb-0.5">
                <SendHorizonal size={13} />
              </Button>
            </div>
            <div className="flex items-center justify-between text-[9.5px] text-slate-600">
              <span>{autoInsertCode ? "auto-insert on · Enter ↵ send" : "Enter ↵ send · Shift+Enter newline"}</span>
              <span>keys stay in your browser</span>
            </div>
          </div>
        </>
      )}
    </aside>
  );
}