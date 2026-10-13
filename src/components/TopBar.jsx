import { CircuitBoard, Cpu, KeyRound, Wifi, WifiOff, Zap } from "lucide-react";
import { useStore } from "../state/store.js";
import { useServerHealth } from "../hooks/useServerHealth.js";
import { Badge, IconButton } from "./ui.jsx";
import { BOARD_BY_ID } from "../esp/boards.js";
import { getProvider } from "../ai/providers.js";

function HealthPills() {
  const health = useServerHealth();
  const keys = useStore((s) => s.keys);
  const serial = useStore((s) => s.serial);
  const boardId = useStore((s) => s.boardId);

  const board = BOARD_BY_ID[boardId];
  const activeKeys = keys.filter(
    (k) => k.enabled && (k.apiKey || getProvider(k.providerId).auth === "none"),
  );

  return (
    <div className="flex items-center gap-2">
      {board && (
        <span title={`Target board: ${board.name}`} className="hidden items-center gap-1.5 rounded-md border border-ink-600 bg-ink-850 px-2 py-1 text-[10px] text-slate-300 lg:flex">
          <CircuitBoard size={11} className="text-brand-400" />
          {board.chip}
        </span>
      )}

      {health ? (
        health.arduinoCli ? (
          <Badge tone={health.esp32Core ? "green" : "yellow"} title={health.version}>
            <Cpu size={10} /> compile server
          </Badge>
        ) : (
          <Badge tone="yellow" title={health.hint}>
            <Cpu size={10} /> arduino-cli not found
          </Badge>
        )
      ) : (
        <Badge tone="red" title="Run `npm run server` to compile">
          <Cpu size={10} /> no server
        </Badge>
      )}

      {serial.connected ? (
        <Badge tone="green" title={serial.port?.label ?? "connected"}>
          <Wifi size={10} /> serial
        </Badge>
      ) : (
        <Badge tone="slate">
          <WifiOff size={10} /> serial
        </Badge>
      )}

      <Badge tone={activeKeys.length ? "blue" : "slate"} title={`${activeKeys.length} enabled key(s)`}>
        <KeyRound size={10} /> {activeKeys.length} keys
      </Badge>
    </div>
  );
}

export default function TopBar() {
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const chatOpen = useStore((s) => s.chatOpen ?? false);
  const setChatOpen = useStore((s) => s.setChatOpen);
  const streaming = useStore((s) => s.chat.streaming);

  return (
    <header className="flex h-12 shrink-0 items-center justify-between border-b border-ink-700 bg-ink-900 px-3">
      <div className="flex items-center gap-2.5">
        <div className="flex h-7 w-7 items-center justify-center rounded-md bg-brand-500/15 ring-1 ring-brand-500/40">
          <Zap size={15} className="text-brand-400" />
        </div>
        <div className="leading-tight">
          <div className="text-[13px] font-semibold tracking-tight text-white">
            ESP32 <span className="text-brand-400">BYOK</span> Studio
          </div>
          <div className="text-[9.5px] text-slate-500">
            bring-your-own-key · compile · flash · monitor
          </div>
        </div>
      </div>

      <HealthPills />

      <div className="flex items-center gap-1">
        <IconButton
          label={chatOpen ? "Hide AI assistant" : "Show AI assistant"}
          active={chatOpen || streaming}
          onClick={() => setChatOpen(!chatOpen)}
        >
          <span className="rounded bg-brand-500/20 px-1.5 py-0.5 text-[10px] font-bold text-brand-400">
            AI
          </span>
        </IconButton>
        <IconButton label="AI keys & settings" onClick={() => setSettingsOpen(true)} active>
          <KeyRound size={15} />
        </IconButton>
      </div>
    </header>
  );
}