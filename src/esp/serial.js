/**
 * Web Serial wrapper.
 *
 * One awaited-ish flow:
 *   const sp = await openPort();   // asks user to pick a device
 *   await sp.open(115200);         // opens with a baud rate
 *   sp.onData = (t) => ...;        // streamed text
 *   await sp.send("AT\r\n");       // writes text
 *   await sp.close();
 */

import { identifyDevice } from "./boards.js";

function serialSupported() {
  return typeof navigator !== "undefined" && "serial" in navigator;
}

/** Ask the user to pick a USB device and describe it. */
export async function pickPort() {
  if (!serialSupported()) {
    throw new Error(
      "Web Serial is not available. Use Chrome or Edge on desktop, and make sure you're on a secure origin (http://localhost is fine).",
    );
  }
  const port = await navigator.serial.requestPort();
  const info = await port.getInfo?.().catch(() => null);
  const identified = identifyDevice(info ?? {});

  return { port, dev: identified, name: identified.name, suggestedBoard: identified.board ?? null };
}

export function identifyPort(port) {
  const info = port?.getInfo?.() ?? {};
  return identifyDevice(info);
}

export class SerialConnection {
  constructor(port) {
    this.port = port;
    this.reader = null;
    this.writer = null;
    this.closedByUs = false;
    this.baudRate = 115200;
    this.onData = () => {};
    this.onClose = () => {};
    this.onError = () => {};
    this.output = ""; // stop-gap: full log so we can re-render
  }

  get hexIdent() {
    const info = this.port?.getInfo?.() ?? {};
    return `${(info.usbVendorId ?? 0).toString(16).padStart(4, "0")}:${(
      info.usbProductId ?? 0
    )
      .toString(16)
      .padStart(4, "0")}`;
  }

  get label() {
    try {
      return identifyDevice(this.port.getInfo?.() ?? {}).name;
    } catch {
      return "USB device";
    }
  }

  async open(baudRate = 115200) {
    this.baudRate = baudRate;
    await this.port.open({ baudRate, bufferSize: 4096 });

    this.writer = this.port.writable.getWriter();
    this.reader = this.port.readable.getReader();
    await this.port.writableReady; // safe release of the writer opener

    this._readLoop();
  }

  async _readLoop() {
    const decoder = new TextDecoder();
    try {
      while (true) {
        const { value, done } = await this.reader.read();
        if (done) break;
        if (value) {
          const text = decoder.decode(value, { stream: true });
          this.output += text;
          if (this.output.length > 200_000) {
            this.output = this.output.slice(-150_000);
          }
          this.onData(text);
        }
      }
    } catch (err) {
      if (!this.closedByUs) this.onError(err);
    } finally {
      this.reader.releaseLock();
      if (!this.closedByUs) this.onClose();
    }
  }

  async send(text) {
    if (!this.writer) throw new Error("Serial port not open.");
    const encoder = new TextEncoder();
    await this.writer.write(encoder.encode(text));
  }

  async sendLine(line) {
    await this.send(line + "\r\n");
  }

  /** Set DTR/RTS — used to hard-reset the ESP32 into bootloader from software. */
  async setSignals({ dtr, rts }) {
    try {
      await this.port.setSignals({ dtr, rts });
    } catch {
      /* not all bridges support this */
    }
  }

  async close() {
    this.closedByUs = true;
    try {
      this.reader?.cancel();
    } catch {}
    try {
      this.writer?.releaseLock();
    } catch {}
    try {
      await this.port.close();
    } catch (err) {
      // "Failed to execute 'close'" happens when reads are still pending — fine.
    }
  }
}

/* ------------------------------------------------------------------ utils */

/** Visible ASCII escape codes for the serial monitor. */
export function sanitizeSerial(text) {
  return String(text ?? "").replace(
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,
    "",
  );
}

export function wrapText(text, width) {
  let out = "";
  for (const line of text.split("\n")) {
    out += line.replace(new RegExp(`(.{${width}})`, "g"), "$1\n") + "\n";
  }
  return out.replace(/^\n+/, "");
}