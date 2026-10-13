/**
 * End-to-end build + flash workflows.
 *
 * Browser flash pipeline:
 *   connect (Web Serial)  →  compile (local arduino-cli server)  →  flash
 *   (esptool-js, in-browser ROM bootloader protocol)  →  auto-reset
 *
 * The serial monitor and esptool both want exclusive access to the port's
 * streams, so flashing closes the monitor first and reopens it afterwards.
 */

import { SerialConnection, pickPort } from "./serial.js";
import { BOARD_BY_ID } from "./boards.js";
import { compileSketch, serverStatus, base64ToBinaryString, fileToBinaryString } from "../build/compileClient.js";
import { flashPort } from "./flasher.js";

/* ---------------------------------------------------------------- helpers */

async function withBusy(store, action, fn) {
  store.getState().setSerial({ busy: true, action, progress: -1 });
  try {
    return await fn();
  } finally {
    store.getState().setSerial({ busy: false, action: "", progress: -1 });
  }
}

function ensureOpened(conn) {
  if (!conn || !conn.reader) throw new Error("Board is not connected. Click “Connect” first.");
  return conn;
}

export async function connectPort(store) {
  const { port, suggestedBoard } = await pickPort();
  const state = store.getState();
  const board = suggestedBoard ?? BOARD_BY_ID[state.boardId];

  // Snapshot the board choice when a board was reliably identified.
  if (suggestedBoard && !localStorage.getItem("byok.boardPinned")) {
    state.setBoard(suggestedBoard.id);
  }

  const conn = new SerialConnection(port);
  conn.onData = () => store.getState().setSerial({ output: conn.output });
  conn.onClose = () =>
    store.getState().setSerial({ connected: false, conn: null, port: null });

  await conn.open(state.serial.baud);

  store.getState().setSerial({
    conn,
    port,
    connected: true,
    output: conn.output,
    monitorOpen: true,
  });
  store.getState().toast(
    `Connected ${board.name ?? conn.label} @ ${state.serial.baud} baud`,
    "success",
  );
  return board;
}

export async function disconnectPort(store) {
  const { conn } = store.getState().serial;
  if (conn) {
    try {
      await conn.close();
    } catch {}
  }
  store.getState().setSerial({ conn: null, port: null, connected: false });
}

export async function openMonitor(store, baud) {
  const state = store.getState();
  if (!state.serial.port) throw new Error("No board selected yet. Click “Connect”.");
  const b = baud ?? state.serial.baud;

  const conn = new SerialConnection(state.serial.port);
  conn.onData = () => store.getState().setSerial({ output: conn.output });
  conn.onClose = () =>
    store.getState().setSerial({ connected: false, conn: null, port: null });
  await conn.open(b);
  store.getState().setSerial({ conn, connected: true, baud: b, monitorOpen: true, output: conn.output });
}

export async function closeMonitor(store) {
  const { conn } = store.getState().serial;
  if (conn) {
    try {
      await conn.close();
    } catch {}
  }
  store.getState().setSerial({ conn: null, connected: false, monitorOpen: false });
}

export async function toggleMonitor(store) {
  const s = store.getState().serial;
  if (s.connected && s.monitorOpen) await closeMonitor(store);
  else await openMonitor(store, s.baud);
}

export function sendSerial(store, text) {
  const conn = ensureOpened(store.getState().serial.conn);
  return conn.sendLine(text);
}

/* ------------------------------------------------------------ compilation */

export async function verifySketch(store) {
  const state = store.getState();
  const health = await serverStatus(true);
  if (!health?.reachable || !health?.arduinoCli) {
    throw new Error(
      "Cannot compile — the local compile server isn't running or arduino-cli is missing. Run `npm run server` and install arduino-cli.",
    );
  }
  if (!health.esp32Core) {
    throw new Error(
      "The esp32 core isn't installed. Use the “Install ESP32 core” button on the Board tab, or run: arduino-cli core install esp32:esp32",
    );
  }

  const board = BOARD_BY_ID[state.boardId];
  store.getState().setBuild({ state: "compiling", log: [], bytes: 0 });

  try {
    const result = await compileSketch({
      fqbn: board.fqbn,
      sketch: state.sketchCode,
      sketchName: state.sketchName,
      offsets: [
        board.bootloaderOffset,
        board.partitionsOffset,
        board.bootApp0Offset,
        board.appOffset,
      ],
      buildProps: board.flags ? board.flags.split(" ") : [],
    });
    store.getState().setBuild({
      state: "ok",
      log: result.log.split("\n").slice(-40),
      bytes: result.bytes,
      binaries: result.binaries,
    });
    return result;
  } catch (err) {
    store.getState().setBuild({
      state: "error",
      log: [err.log ?? err.message].flatMap((x) => String(x).split("\n")).slice(-60),
      bytes: 0,
    });
    throw err;
  }
}

/* ------------------------------------------------------------- uploading */

async function flashWith(store, binaries, { flashSize, eraseAll = false }) {
  const state = store.getState();
  const board = BOARD_BY_ID[state.boardId];
  const log = [];

  await withBusy(store, "Flashing", async () => {
    // esptool needs the raw port without the monitor's stream locks.
    const hadMonitor = state.serial.conn?.reader != null;
    if (hadMonitor) {
      try {
        await state.serial.conn.close();
      } catch {}
      store.getState().setSerial({ conn: null, connected: false, monitorOpen: true });
    }

    const port = state.serial.port;
    if (!port) throw new Error("No board connected.");

    await port.open({ baudRate: 115200 });

    const size = flashSize ?? board.flashSize;

    const push = (line) => {
      log.push(line);
      if (log.length > 200) log.splice(0, log.length - 200);
    };

    try {
      await flashPort({
        port,
        binaries,
        flashSize: size,
        eraseAll,
        baudrate: state.serial.flashBaud ?? 921600,
        onLog: push,
        onProgress: (pct) => store.getState().setSerial({ progress: pct }),
        signal: state.serial.abortController?.signal,
      });

      store.getState().setSerial({ progress: 100 });
      store.getState().setSerial({
        lastFlash: { at: Date.now(), ok: true, log: [...log] },
      });
    } catch (err) {
      store.getState().setSerial({
        lastFlash: { at: Date.now(), ok: false, log: [...log], error: err.message },
      });
      throw err;
    } finally {
      try {
        await port.close();
      } catch {}
      store.getState().setSerial({ progress: -1, conn: null, connected: false });
    }

    // Re-open monitor if the user had it visible.
    if (store.getState().serial.monitorOpen) {
      try {
        await openMonitor(store, state.serial.baud);
      } catch {
        /* reopen silently */
      }
    }
  });

  return log;
}

/** Compile the current sketch and flash it. Returns the flash log. */
export async function compileAndFlash(store) {
  const state = store.getState();
  if (!state.serial.port) {
    await connectPort(store);
  }

  const result = await verifySketch(store);

  const binaries = result.binaries.map((b) => ({
    address: b.address,
    data: base64ToBinaryString(b.data),
    label: b.label,
  }));

  const board = BOARD_BY_ID[state.boardId];
  const log = await flashWith(store, binaries, { flashSize: board.flashSize });
  store.getState().toast("Flash complete — device reset", "success");
  return log;
}

/** Flash an existing firmware image (.bin) the user picked. */
export async function flashBinaryFile(store, file) {
  const state = store.getState();
  if (!state.serial.port) await connectPort(store);

  const board = BOARD_BY_ID[state.boardId];
  const dataString = await fileToBinaryString(file);

  const log = await flashWith(store, [
    {
      address: board.appOffset,
      data: dataString,
      label: file.name,
    },
  ], { flashSize: board.flashSize });

  store.getState().toast(`${file.name} flashed at 0x${board.appOffset.toString(16)}`, "success");
  return log;
}