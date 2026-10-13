import { useEffect, useMemo, useRef, useState } from "react";
import { Eraser, SendHorizonal, TerminalSquare } from "lucide-react";
import { useStore } from "../state/store.js";
import { sendSerial } from "../esp/workflow.js";
import { sanitizeSerial } from "../esp/serial.js";
import { Button, IconButton } from "./ui.jsx";

export default function SerialMonitor() {
  const output = useStore((s) => s.serial.output);
  const connected = useStore((s) => s.serial.connected);
  const monitorOpen = useStore((s) => s.serial.monitorOpen);
  const [echo, setEcho] = useState(true);
  const [timestamps, setTimestamps] = useState(false);
  const [line, setLine] = useState("");
  const boxRef = useRef(null);
  const stickRef = useRef(true);

  // auto-scroll
  useEffect(() => {
    const el = boxRef.current;
    if (el && stickRef.current) el.scrollTo?.({ top: el.scrollHeight });
  }, [output]);

  const printed = useMemo(() => {
    let text = sanitizeSerial(output);
    if (timestamps) {
      const stamp = new Date().toLocaleTimeString();
      text = text
        .split("\n")
        .map((l, i) => (i === 0 || l ? `[${stamp}] ${l}` : l))
        .join("\n");
    }
    return text;
  }, [output, timestamps]);

  const onKey = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      doSend();
    }
  };

  const doSend = () => {
    if (!line.trim() || !connected) return;
    sendSerial(useStore, line).catch(() => {});
    if (echo) useStore.getState().setSerial({ output: useStore.getState().serial.output + line + "\n" });
    setLine("");
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-ink-700 px-2 py-1.5">
        <TerminalSquare size={13} className="text-brand-400" />
        <span className="text-[11px] font-medium text-slate-300">
          {connected ? (monitorOpen ? "Serial monitor — live" : "Serial monitor — paused") : "serial disconnected"}
        </span>
        <div className="flex-1" />
        <label className="flex cursor-pointer items-center gap-1 text-[10px] text-slate-400">
          <input type="checkbox" checked={echo} onChange={(e) => setEcho(e.target.checked)} className="accent-brand-500" />
          echo
        </label>
        <label className="flex cursor-pointer items-center gap-1 text-[10px] text-slate-400">
          <input type="checkbox" checked={timestamps} onChange={(e) => setTimestamps(e.target.checked)} className="accent-brand-500" />
          time
        </label>
        <IconButton label="Clear output" onClick={() => useStore.getState().setSerial({ output: "" })}>
          <Eraser size={13} />
        </IconButton>
      </div>

      <div
        ref={boxRef}
        onScroll={(e) => {
          const el = e.target;
          stickRef.current = el.scrollTop + el.clientHeight >= el.scrollHeight - 24;
        }}
        className="mono min-h-0 flex-1 overflow-y-auto bg-ink-950 px-2 py-1 text-[12px] leading-relaxed text-emerald-200/90"
      >
        {printed || <span className="text-slate-600">— waiting for data —</span>}
      </div>

      <div className="flex items-center gap-2 border-t border-ink-700 bg-ink-900 p-2">
        <input
          value={line}
          onChange={(e) => setLine(e.target.value)}
          onKeyDown={onKey}
          disabled={!connected}
          placeholder={connected ? "send a command… (Enter)" : "connect a board to send commands"}
          className="mono w-full rounded-md border border-ink-600 bg-ink-850 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-brand-500/60 disabled:opacity-40"
        />
        <Button variant="primary" disabled={!connected || !line.trim()} onClick={doSend} title="Send command">
          send
        </Button>
      </div>
    </div>
  );
}