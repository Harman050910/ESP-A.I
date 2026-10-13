/**
 * Flashing wrapper around esptool-js (Espressif's official in-browser esptool
 * port). Web Serial gives us the port; esptool-js speaks the ROM bootloader
 * protocol so we can erase + write flash without any native driver.
 *
 * `binaries` is an array of { address, data (binary string), label } — a
 * merged image is a single entry at 0x0, otherwise the standard Arduino-ESP32
 * layout (bootloader / partitions / boot_app0 / app).
 */

let esptoolCache = null;
async function loadEsptool() {
  if (!esptoolCache) {
    esptoolCache = await import("esptool-js");
  }
  return esptoolCache;
}

export const BAUD_PRESETS = [115200, 230400, 460800, 921600, 1500000];

class NullTerminal {
  clean() {}
  writeLine() {}
}

/** Convert binary-encoded string back to bytes for address/size reporting. */
export function binaryStringToBytes(str) {
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i) & 0xff;
  return bytes;
}

/**
 * Flash a set of binaries to a connected port.
 *
 * @param {object} opts
 * @param {SerialPortLike} opts.port - an *open* Web Serial port
 * @param {Array} opts.binaries - [{address, data, label}]
 * @param {string} [opts.flashSize] - "4MB" etc, or null to auto-detect
 * @param {boolean} [opts.eraseAll]
 * @param {function} [opts.onLog] - (line) => void
 * @param {function} [opts.onProgress] - (percent, stage, uploaded, total) => void
 */
export async function flashPort({
  port,
  binaries,
  flashSize = "4MB",
  eraseAll = false,
  baudrate = 921600,
  onLog = () => {},
  onProgress = () => {},
  signal,
}) {
  const { ESPLoader, Transport } = await loadEsptool();

  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

  onLog("Opening bootloader connection…");
  // esptool-js wants to own the baud rate while flashing.
  try {
    await port.setSignals?.({ rts: true, dtr: false });
    await port.setSignals?.({ rts: false, dtr: false });
  } catch {}

  const terminal = { clean: () => {}, writeLine: (l) => onLog(l) };

  const transport = new Transport(port, false);
  const loader = new ESPLoader({
    transport,
    baudrate,
    terminal,
    debugLogging: false,
  });

  try {
    const chipName = await loader.main();
    onLog(`Detected: ${chipName ?? "ESP32-class chip"}`);

    const size = /^\d+M(B)?$/.test(String(flashSize)) ? flashSize : "4MB";

    if (eraseAll) {
      onLog("Erasing flash…");
      await loader.eraseFlash();
      onLog("Flash erased.");
    }

    const fileArray = binaries.map((b) => ({
      data: b.data,
      address: b.address,
    }));

    onLog(`Writing ${binaries.length} image(s) @ ${baudrate} baud…`);
    await loader.writeFlash({
      fileArray,
      flashSize: size,
      flashMode: "keep",
      flashFreq: "keep",
      eraseAll: false,
      compress: true,
      reportProgress: (i, written, totalBytes) => {
        if (!totalBytes) return;
        onProgress(Math.min(100, Math.max(0, (written / totalBytes) * 100)));
      },
    });

    onLog("Flash done ✓");
    try {
      await loader.after("hard_reset");
      onLog("Device reset — your sketch should be running.");
    } catch {
      onLog("Could not auto-reset — power-cycle the board.");
    }
  } finally {
    try {
      await transport.disconnect?.();
    } catch {}
  }
}

/**
 * Put the ESP32 into a "don't run the app" state and capture the bootloader
 * echo so the user sees the connection actually works before flashing.
 */
export async function toggleBootloader(port, onLog = () => {}) {
  const { ESPLoader, Transport } = await loadEsptool();
  const terminal = { clean: () => {}, writeLine: (l) => onLog(l) };
  const transport = new Transport(port, false);
  const loader = new ESPLoader({ transport, baudrate: 115200, terminal });
  try {
    const chipName = await loader.main();
    return { chip: chipName ?? "ESP32", mac: null };
  } finally {
    try {
      await transport.disconnect?.();
    } catch {}
  }
}