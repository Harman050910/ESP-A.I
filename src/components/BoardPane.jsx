import { useSyncExternalStore } from "react";
import { Cpu, Database, DownloadCloud, Pin } from "lucide-react";
import { useStore } from "../state/store.js";
import { BOARDS } from "../esp/boards.js";
import { pinNote, FLASH_LAYOUT } from "../esp/pins.js";
import { useServerHealth, useServerHealthLoading } from "../hooks/useServerHealth.js";
import { installEsp32Core, installStatus } from "../build/compileClient.js";
import { Badge, Button } from "./ui.jsx";

/* tiny polling subscription for the install status */
let install = { installing: false, log: [] };
const subs = new Set();
let installTimer = null;
function emitInstall() {
  for (const fn of subs) fn();
}
function startPolling() {
  const tick = async () => {
    install = await installStatus();
    emitInstall();
    if (!install.installing) {
      clearInterval(installTimer);
      installTimer = null;
    }
  };
  tick();
  installTimer = setInterval(tick, 2500);
}
function useInstall() {
  return useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      if (!installTimer && install.installing) startPolling();
      return () => subs.delete(fn);
    },
    () => install,
  );
}

export default function BoardPane() {
  const boardId = useStore((s) => s.boardId);
  const health = useServerHealth();
  const loading = useServerHealthLoading();
  const install = useInstall();
  const board = BOARDS.find((b) => b.id === boardId);
  const notes = pinNote(boardId);

  const startInstall = async () => {
    await installEsp32Core();
    startPolling();
  };

  return (
    <div className="flex h-full min-h-0 gap-3 overflow-auto p-3">
      <div className="w-full max-w-md space-y-3">
        <div className="rounded-lg border border-ink-700 bg-ink-850 p-3">
          <div className="mb-2 flex items-center gap-2">
            <Cpu size={14} className="text-brand-400" />
            <h3 className="text-xs font-semibold text-white">{board.name}</h3>
            <div className="flex-1" />
            <Badge tone="slate">{board.flashSize}</Badge>
          </div>
          <div className="text-[11px] text-slate-400">Chip: {board.chip}</div>
          <div className="mono mt-2 space-y-0.5 text-[10px] text-slate-500">
            {FLASH_LAYOUT(board).map(([label, addr]) => (
              <div key={label} className="flex justify-between">
                <span>{label}</span>
                <span className="text-slate-400">{addr}</span>
              </div>
            ))}
            <div className="flex justify-between">
              <span>FQBN</span>
              <span className="text-slate-400">{board.fqbn}</span>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-ink-700 bg-ink-850 p-3">
          <div className="mb-2 flex items-center gap-2">
            <Database size={14} className="text-brand-400" />
            <h3 className="text-xs font-semibold text-white">Arduino toolchain</h3>
          </div>

          {loading ? (
            <div className="text-[11px] text-slate-500">Checking compile server…</div>
          ) : health?.arduinoCli ? (
            <>
              <div className="mb-2 flex items-center gap-2 text-[11px] text-slate-300">
                <Badge tone={health.esp32Core ? "green" : "yellow"}>
                  {health.esp32Core ? "esp32 core ready" : "esp32 core missing"}
                </Badge>
                <span className="mono text-[10px] text-slate-500">{health.version}</span>
              </div>
              {!health.esp32Core && (
                <Button
                  variant="primary"
                  loading={install.installing}
                  onClick={startInstall}
                >
                  <DownloadCloud size={13} /> Install esp32 core
                </Button>
              )}
              {install.installing && (
                <pre className="mono mt-2 max-h-28 overflow-auto rounded bg-ink-950 p-2 text-[10px] text-emerald-300">
                  {install.log.slice(-25).join("\n")}
                </pre>
              )}
            </>
          ) : (
            <div className="space-y-1 text-[11px] text-slate-400">
              <p>Compile server is offline. Start it from the repo root:</p>
              <pre className="mono rounded bg-ink-950 p-2 text-[10px] text-brand-400">npm run server</pre>
              <p className="text-[10px] text-slate-500">It wraps arduino-cli → https://arduino.github.io/arduino-cli/installation/</p>
            </div>
          )}
        </div>
      </div>

      {notes && (
        <div className="w-full max-w-md space-y-2">
          <div className="rounded-lg border border-ink-700 bg-ink-850 p-3">
            <div className="mb-2 flex items-center gap-2">
              <Pin size={14} className="text-brand-400" />
              <h3 className="text-xs font-semibold text-white">Pin reference</h3>
            </div>
            <div className="space-y-1.5 text-[11px] text-slate-300">
              <Row k="LED" v={notes.led} />
              <Row k="I²C" v={notes.i2c} />
              <Row k="UART" v={notes.uart} />
              <Row k="ADC" v={notes.adc} />
              <Row k="Safe pins" v={notes.safe} />
            </div>
            <p className="mt-3 rounded bg-warn-400/10 p-2 text-[10px] text-warn-400">
              ⚠ {notes.warn}
            </p>
          </div>

          <div className="rounded-lg border border-ink-700 bg-ink-850 p-3 text-[10.5px] leading-relaxed text-slate-400">
            <strong className="text-slate-200">Quick start:</strong> Connect the board with USB. Click{" "}
            <strong className="text-brand-400">Connect</strong>, then{" "}
            <strong className="text-brand-400">Verify</strong> (compiles) and{" "}
            <strong className="text-brand-400">Upload</strong> (compiles + flashes).
            For the AI assistant, add provider keys in <strong className="text-slate-200">Settings</strong> —
            they're stored only in your browser.
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ k, v }) {
  return (
    <div className="flex gap-2">
      <span className="w-14 shrink-0 text-slate-500">{k}</span>
      <span className="text-slate-300">{v}</span>
    </div>
  );
}