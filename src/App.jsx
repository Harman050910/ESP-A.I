import { useEffect } from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import TopBar from "./components/TopBar.jsx";
import Toolbar from "./components/Toolbar.jsx";
import EditorPane from "./components/EditorPane.jsx";
import BottomDock from "./components/BottomDock.jsx";
import ChatAssistant from "./components/ChatAssistant.jsx";
import SettingsModal from "./components/SettingsModal.jsx";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import { useStore } from "./state/store.js";
import { verifySketch, compileAndFlash } from "./esp/workflow.js";

function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  const icons = {
    info: <Info size={14} className="text-info-400" />,
    success: <CheckCircle2 size={14} className="text-brand-400" />,
    error: <AlertTriangle size={14} className="text-danger-400" />,
  };
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-80 flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-start gap-2 rounded-lg border bg-ink-850 px-3 py-2.5 text-[11.5px] text-slate-200 shadow-lg ${
            t.kind === "error" ? "border-danger-400/40" : "border-ink-600"
          }`}
        >
          {icons[t.kind] ?? icons.info}
          <span className="min-h-0 flex-1 break-words leading-relaxed">{t.text}</span>
          <button onClick={() => dismiss(t.id)} className="text-slate-500 hover:text-white">
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}

function NoKeysBanner() {
  const keys = useStore((s) => s.keys);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const active = keys.some((k) => k.enabled);
  if (active) return null;
  return (
    <button
      onClick={() => setSettingsOpen(true)}
      className="flex w-full items-center justify-center gap-2 border-b border-warn-400/25 bg-warn-400/10 px-3 py-1.5 text-[11px] text-warn-400 transition-colors hover:bg-warn-400/15"
    >
      <KeyRoundHint />
      No AI keys configured — the assistant can't reach any models yet. Click to add your first BYOK key.
    </button>
  );
}

function KeyRoundHint() {
  return <span className="inline-block h-1.5 w-1.5 rounded-full bg-warn-400" />;
}

const isTypingTarget = (e) => {
  const t = e.target;
  return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
};

export default function App() {
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === "v" && e.shiftKey) {
        e.preventDefault();
        verifySketch(useStore).catch((err) => useStore.getState().toast(err.message, "error"));
      } else if (e.key === "u") {
        if (isTypingTarget(e)) return;
        e.preventDefault();
        compileAndFlash(useStore).catch((err) => useStore.getState().toast(err.message, "error"));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const chatOpen = useStore((s) => s.chatOpen);

  return (
    <div className="flex h-screen flex-col">
      <TopBar />
      <NoKeysBanner />
      <Toolbar />
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1">
            <EditorPane />
          </div>
          <BottomDock height={272} />
        </div>
        {chatOpen && <ChatAssistant />}
      </div>
      <SettingsModal />
      <Toasts />
    </div>
  );
}