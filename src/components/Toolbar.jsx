import { useEffect } from "react";
import {
  CheckCircle2,
  FileBadge,
  Loader2,
  Play,
  PlugZap,
  UploadCloud,
  Wrench,
  XCircle,
} from "lucide-react";
import { useRef, useState } from "react";
import { useStore } from "../state/store.js";
import { BOARDS } from "../esp/boards.js";
import { connectPort, compileAndFlash, disconnectPort, flashBinaryFile, openMonitor, toggleMonitor, verifySketch } from "../esp/workflow.js";
import { Button, Select, TextInput } from "./ui.jsx";

function StatusDot({ busy, action, progress }) {
  if (!busy) return null;
  return (
    <span className="flex items-center gap-1.5 text-[11px] text-brand-400">
      <Loader2 size={12} className="animate-spin" />
      {action || "working…"}
      {progress >= 0 && <span className="mono">{Math.round(progress)}%</span>}
    </span>
  );
}

export default function Toolbar() {
  const boardId = useStore((s) => s.boardId);
  const setBoard = useStore((s) => s.setBoard);
  const sketchName = useStore((s) => s.sketchName);
  const setSketchName = useStore((s) => s.setSketchName);
  const serial = useStore((s) => s.serial);
  const build = useStore((s) => s.build);
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(null); // 'verify' | 'upload' | 'connect'

  const run = async (label, fn) => {
    setBusy(label);
    try {
      await fn();
    } catch (err) {
      useStore.getState().toast(err.message, "error");
    } finally {
      setBusy(null);
    }
  };

  const board = BOARDS.find((b) => b.id === boardId);

  return (
    <div className="flex h-12 shrink-0 items-center gap-2 border-b border-ink-700 bg-ink-900 px-3">
      <div className="flex items-center gap-1.5">
        <span className="text-[10px] font-medium uppercase tracking-wide text-slate-500">Board</span>
        <Select value={boardId} onChange={(e) => setBoard(e.target.value)} title={board?.chip} className="max-w-[190px]">
          {BOARDS.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      </div>

      <div className="h-5 w-px bg-ink-700" />

      <div className="flex min-w-0 items-center gap-1.5">
        <span className="text-[10px] font-medium uppercase tracking-wide text-slate-500">Sketch</span>
        <TextInput
          value={sketchName}
          onChange={(e) => setSketchName(e.target.value)}
          className="w-32"
          placeholder="sketch"
        />
      </div>

      <div className="h-5 w-px bg-ink-700" />

      <Button
        variant="outline"
        loading={busy === "verify"}
        disabled={serial.busy}
        onClick={() => run("verify", () => verifySketch(useStore))}
        title="Compile only — no flashing (Ctrl+Shift+V)"
      >
        <Wrench size={13} /> Verify
      </Button>

      <Button
        variant="primary"
        loading={busy === "upload"}
        disabled={serial.busy}
        onClick={() => run("upload", () => compileAndFlash(useStore))}
        title="Compile and flash to the board (Ctrl+U)"
      >
        <UploadCloud size={14} /> Upload
      </Button>

      <Button
        variant="ghost"
        disabled={serial.busy || busy}
        onClick={() => fileRef.current?.click()}
        title="Flash an existing .bin (no compile)"
      >
        <FileBadge size={13} /> Flash .bin
      </Button>
      <input
        ref={fileRef}
        type="file"
        accept=".bin"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          await run("upload", () => flashBinaryFile(useStore, f));
        }}
      />

      <div className="flex-1" />

      <div className="flex items-center gap-2">
        <StatusDot busy={serial.busy} action={serial.action} progress={serial.progress} />

        {/* connection */}
        {serial.connected ? (
          <>
            <span className="flex items-center gap-1 text-[11px] text-brand-400">
              <span className="live-dot h-1.5 w-1.5 rounded-full bg-brand-400" />
              {serial.port?.label ?? "connected"}
            </span>
            <Button variant="ghost" disabled={serial.busy} onClick={() => disconnectPort(useStore)} title="Disconnect board">
              <XCircle size={13} /> Disconnect
            </Button>
          </>
        ) : (
          <Button variant="outline" loading={busy === "connect"} disabled={serial.busy} onClick={() => run("connect", () => connectPort(useStore))} title="Pick and open the board's USB serial port">
            <PlugZap size={13} /> Connect
          </Button>
        )}

        <Button variant={serial.monitorOpen ? "outline" : "ghost"} disabled={serial.busy || !serial.port} onClick={() => toggleMonitor(useStore)} title="Open/close serial monitor">
          <Play size={13} /> Monitor
        </Button>

        <Select
          value={serial.baud}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (serial.connected) {
              useStore.getState().setSerial({ baud: v });
              rerunMonitor(v);
            } else {
              useStore.getState().setSerial({ baud: v });
            }
          }}
          title="Monitor baud rate"
        >
          {[9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600].map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </Select>
      </div>

      <div className="hidden items-center gap-1.5 lg:flex">
        {build.state === "ok" && (
          <span className="flex items-center gap-1 text-[11px] text-brand-400" title="Last verify succeeded">
            <CheckCircle2 size={12} /> {(build.bytes / 1024).toFixed(1)} KB
          </span>
        )}
        {build.state === "error" && (
          <span className="flex items-center gap-1 text-[11px] text-danger-400" title="Last verify failed — see Output">
            <XCircle size={12} /> compile error
          </span>
        )}
      </div>
    </div>
  );
}

/** Re-open the monitor after a baud change. */
async function rerunMonitor(baud) {
  const s = useStore.getState().serial;
  if (!s.port) return;
  try {
    if (s.conn) {
      try {
        await s.conn.close();
      } catch {}
    }
    await openMonitor(useStore, baud);
    useStore.getState().toast(`Monitor reopened @ ${baud} baud`, "info");
  } catch {}
}