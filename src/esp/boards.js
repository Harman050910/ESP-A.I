/**
 * ESP32 board catalogue + USB identity database.
 *
 * Detection is best-effort: only boards with native USB identify their exact
 * chip. Most devkits sit behind a cheap USB-UART bridge (CH340/CP210x/FTDI),
 * so for those we say "ESP32-class device, pick your board".
 *
 * All Espressif VID = 0x303A. Common bridges:
 *   CH340/CH341    VID 0x1A86  PID 0x7523
 *   CH9102         VID 0x1A86  PID 0x55D4
 *   CP210x         VID 0x10C4  PID 0xEA60 0xEA70 0xEA71 0xEA63
 *   FTDI           VID 0x0403  PID 0x6001 0x6010 0x6014 0x6015
 */

export const ESPRESSIF_VID = 0x303a;

export const KNOWN_BRIDGES = [
  { vid: 0x1a86, pid: 0x7523, name: "CH340/CH341 (WCH)" },
  { vid: 0x1a86, pid: 0x55d4, name: "CH9102 (WCH)" },
  { vid: 0x1a86, pid: 0x5523, name: "CH343 (WCH)" },
  { vid: 0x10c4, pid: 0xea60, name: "CP2102/CP2104 (Silicon Labs)" },
  { vid: 0x10c4, pid: 0xea70, name: "CP2105 (Silicon Labs)" },
  { vid: 0x10c4, pid: 0xea71, name: "CP2108 (Silicon Labs)" },
  { vid: 0x10c4, pid: 0xea63, name: "CP2102N (Silicon Labs)" },
  { vid: 0x0403, pid: 0x6001, name: "FT232R (FTDI)" },
  { vid: 0x0403, pid: 0x6010, name: "FT2232C/D (FTDI)" },
  { vid: 0x0403, pid: 0x6014, name: "FT232H (FTDI)" },
  { vid: 0x0403, pid: 0x6015, name: "FT231X (FTDI)" },
  { vid: 0x2e8a, pid: 0x0005, name: "Raspberry Pi Pico (RP2040)" },
];

const NATIVE_USB = [
  { pid: 0x1001, board: "esp32s2", name: "ESP32-S2 (native USB)" },
  { pid: 0x1002, board: "esp32s3", name: "ESP32-S3 (native USB, dual)" },
  { pid: 0x1003, board: "esp32s3", name: "ESP32-S3 (USB CDC)" },
  { pid: 0x0001, board: "esp32c3", name: "ESP32-C3 (USB-Serial-JTAG)" },
  { pid: 0x0002, board: "esp32s3", name: "ESP32-S3 (USB-Serial-JTAG)" },
  { pid: 0x0006, board: "esp32c6", name: "ESP32-C6 (USB-Serial-JTAG)" },
  { pid: 0x0007, board: "esp32h2", name: "ESP32-H2 (USB-Serial-JTAG)" },
  { pid: 0x0009, board: "esp32p4", name: "ESP32-P4 (USB-Serial-JTAG)" },
];

export const BOARDS = [
  {
    id: "esp32",
    name: "ESP32 Dev Module",
    fqbn: "esp32:esp32:esp32",
    chip: "ESP32 (dual-core Xtensa)",
    flashSize: "4MB",
    bootloaderOffset: 0x1000,
    partitionsOffset: 0x8000,
    bootApp0Offset: 0xe000,
    appOffset: 0x10000,
    led: 2,
  },
  {
    id: "esp32wrover",
    name: "ESP32 WROVER Kit",
    fqbn: "esp32:esp32:esp32wrover",
    chip: "ESP32 + PSRAM",
    flashSize: "4MB",
    bootloaderOffset: 0x1000,
    partitionsOffset: 0x8000,
    bootApp0Offset: 0xe000,
    appOffset: 0x10000,
    led: 2,
  },
  {
    id: "esp32s2",
    name: "ESP32-S2 (Saola / DevKitC)",
    fqbn: "esp32:esp32:esp32s2",
    chip: "ESP32-S2 (single-core Xtensa)",
    flashSize: "4MB",
    bootloaderOffset: 0x1000,
    partitionsOffset: 0x8000,
    bootApp0Offset: 0xe000,
    appOffset: 0x10000,
    led: 15,
  },
  {
    id: "esp32s3",
    name: "ESP32-S3 Dev Module",
    fqbn: "esp32:esp32:esp32s3",
    chip: "ESP32-S3 (dual-core Xtensa)",
    flashSize: "4MB",
    bootloaderOffset: 0x0000,
    partitionsOffset: 0x8000,
    bootApp0Offset: 0xe000,
    appOffset: 0x10000,
    led: 48,
  },
  {
    id: "esp32s3-opi",
    name: "ESP32-S3 (OPI PSRAM / WROOM-1 with OPI)",
    fqbn: "esp32:esp32:esp32s3",
    chip: "ESP32-S3 OPI flash",
    flags: "FlashMode=qio FlashFreq=80m FlashSize=8M",
    flashSize: "8MB",
    bootloaderOffset: 0x0000,
    partitionsOffset: 0x8000,
    bootApp0Offset: 0xe000,
    appOffset: 0x10000,
    led: 48,
  },
  {
    id: "esp32c3",
    name: "ESP32-C3 Dev Module",
    fqbn: "esp32:esp32:esp32c3",
    chip: "ESP32-C3 (single-core RISC-V)",
    flashSize: "4MB",
    bootloaderOffset: 0x0000,
    partitionsOffset: 0x8000,
    bootApp0Offset: 0xe000,
    appOffset: 0x10000,
    led: 8,
  },
  {
    id: "esp32c6",
    name: "ESP32-C6 Dev Module",
    fqbn: "esp32:esp32:esp32c6",
    chip: "ESP32-C6 (RISC-V + WiFi 6 + BLE)",
    flashSize: "4MB",
    bootloaderOffset: 0x0000,
    partitionsOffset: 0x8000,
    bootApp0Offset: 0xe000,
    appOffset: 0x10000,
    led: 8,
  },
  {
    id: "esp32h2",
    name: "ESP32-H2 Dev Module",
    fqbn: "esp32:esp32:esp32h2",
    chip: "ESP32-H2 (RISC-V, 802.15.4)",
    flashSize: "4MB",
    bootloaderOffset: 0x0000,
    partitionsOffset: 0x8000,
    bootApp0Offset: 0xe000,
    appOffset: 0x10000,
    led: 8,
  },
  {
    id: "esp32p4",
    name: "ESP32-P4 DevKit",
    fqbn: "esp32:esp32:esp32p4",
    chip: "ESP32-P4 (RISC-V dual-core)",
    flashSize: "16MB",
    bootloaderOffset: 0x0000,
    partitionsOffset: 0x8000,
    bootApp0Offset: 0xe000,
    appOffset: 0x10000,
    led: 27,
  },
];

export const BOARD_BY_ID = Object.fromEntries(BOARDS.map((b) => [b.id, b]));

/** Identify a USB device: returns { kind, name, board? } */
export function identifyDevice(device) {
  const vid = device.vendorId;
  const pid = device.productId;

  if (vid === ESPRESSIF_VID) {
    const hit = NATIVE_USB.find((n) => n.pid === pid);
    if (hit) {
      return {
        kind: "esp32",
        name: `${hit.name} (Espressif)`,
        board: BOARD_BY_ID[hit.board] ?? null,
      };
    }
    return { kind: "esp32", name: "Espressif device (ESP32-class)", board: null };
  }

  const bridge = KNOWN_BRIDGES.find((b) => b.vid === vid && b.pid === pid);
  if (bridge) {
    return {
      kind: "bridge",
      name: `${bridge.name} USB-UART bridge`,
      board: null,
    };
  }

  return { kind: "unknown", name: `${device.productName || "USB device"} (${vid.toString(16)}:${pid.toString(16)})`, board: null };
}

export function identifyDeviceByProductName(name = "") {
  const n = String(name).toLowerCase();
  if (n.includes("esp32-s3")) return BOARD_BY_ID.esp32s3;
  if (n.includes("esp32-s2")) return BOARD_BY_ID.esp32s2;
  if (n.includes("esp32-c3")) return BOARD_BY_ID.esp32c3;
  if (n.includes("esp32-c6")) return BOARD_BY_ID.esp32c6;
  if (n.includes("esp32-h2")) return BOARD_BY_ID.esp32h2;
  if (n.includes("esp32-p4")) return BOARD_BY_ID.esp32p4;
  if (n.includes("esp32")) return BOARD_BY_ID.esp32;
  return null;
}