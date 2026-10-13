import { useEffect, useRef } from "react";
import { CheckCircle2, ClipboardList, Cpu, TerminalSquare, XCircle } from "lucide-react";
import { useStore } from "../state/store.js";
import { closeMonitor } from "../esp/workflow.js";
import { Button } from "./ui.jsx";
import SerialMonitor from "./SerialMonitor.jsx";
import BoardPane from "./BoardPane.jsx";

function OutputPane() {
  const build = useStore((s) => s.build);
  const lastFlash = useStore((s) => s.serial.lastFlash);
  const logRef = useRef(null);

  const lines = useRef([]);
  lines.current = [
    ...(build.state === "ok"
      ? [`✓ compiled OK — ${(build.bytes / 1024).toFixed(1)} KB of firmware`]
      : []),
    ...(build.state === "error" ? [`✗ compile failed (see below)`] : []),
    ...build.log,
    ...(lastFlash
      ? [
          "",
          `— flash ${lastFlash.ok ? "OK" : "FAILED"} @ ${new Date(lastFlash.at).toLocaleTimeString()} —`,
          ...(lastFlash.log ?? []),
          ...(lastFlash.error ? [`error: ${lastFlash.error}`] : []),
        ]
      : []),
  ];

  useEffect(() => {
    logRef.current?.scrollTo?.(0, logRef.current.scrollHeight);
  }, [lines.current.join("|")]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-ink-700 px-2 py-1.5">
        <ClipboardList size={13} className="text-brand-400" />
        <span className="text-[11px] font-medium text-slate-300">Build & flash output</span>
        <div className="flex-1" />
        {build.state === "ok" && <CheckCircle2 size={13} className="text-brand-400" />}
        {build.state === "error" && <XCircle size={13} className="text-danger-400" />}
      </div>
      <pre
        ref={logRef}
        className="mono min-h-0 flex-1 overflow-auto whitespace-pre-wrap bg-ink-950 px-3 py-2 text-[11px] leading-relaxed text-slate-300"
      >
        {lines.current.length ? (
          lines.current.join("\n")
        ) : (
          <span className="text-slate-600">Press Verify to compile, or Upload to compile + flash.</span>
        )}
      </pre>
    </div>
  );
}

const TABS = [
  { id: "serial", label: "Serial Monitor", icon: TerminalSquare },
  { id: "output", label: "Output", icon: ClipboardList },
  { id: "board", label: "Board", icon: Cpu },
];

export default function BottomDock({ height = 264 }) {
  const tab = useStore((s) => s.dockTab);
  const setDockTab = useStore((s) => s.setDockTab);
  const serial = useStore((s) => s.serial);

  return (
    <div
      className="shrink-0 border-t border-ink-700 bg-ink-900"
      style={{ height }}
    >
      <div className="flex h-8 items-center gap-1 border-b border-ink-700 bg-ink-900 px-2">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setDockTab(id)}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
              tab === id
                ? "bg-ink-700 text-white"
                : "text-slate-400 hover:bg-ink-800 hover:text-slate-200"
            }`}
          >
            <Icon size={12} />
            {label}
            {id === "serial" && serial.connected && (
              <span className="ml-0.5 h-1.5 w-1.5 rounded-full bg-brand-400 live-dot" />
            )}
          </button>
        ))}
        <div className="flex-1" />
        {tab === "serial" && (
          <Button
            variant="ghost"
            className="py-0.5 text-[10px]"
            onClick={() =>
              serial.connected
                ? closeMonitor(useStore)
                : useStore.getState().toast("Connect a board first.", "info")
            }
          >
            {serial.connected ? "pause" : "connect"}
          </Button>
        )}
      </div>
      <div className="h-[calc(100%-32px)]">
        {tab === "serial" && <SerialMonitor />}
        {tab === "output" && <OutputPane />}
        {tab === "board" && <BoardPane />}
      </div>
    </div>
  );
}