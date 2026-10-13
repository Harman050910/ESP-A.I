/** Compact per-board reference notes shown in the Board pane. */

import { BOARD_BY_ID } from "./boards.js";

export const PIN_NOTES = {
  esp32: {
    led: "LED_BUILTIN = GPIO2 (most devkits)",
    i2c: "I2C default: SDA=21, SCL=22",
    uart: "Serial (USB) = GPIO1 TX / GPIO3 RX",
    adc: "ADC1: GPIO32–39 · ADC2: GPIO0,2,4,12–15,25–27 (wifi conflict on ADC2)",
    warn: "Pins 6–11 are used by the flash chip — do not use.",
    safe: "Safe GPIOs: 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33",
  },
  esp32s2: {
    led: "LED_BUILTIN = GPIO15 (Saola) / GPIO2 (DevKitC)",
    i2c: "I2C default: SDA=8, SCL=9",
    uart: "Serial0 = GPIO43 TX / GPIO44 RX",
    adc: "ADC1: GPIO1–10",
    warn: "GPIO19–20 are USB D+/D-.",
    safe: "Safe GPIOs: 1–10, 33–42",
  },
  esp32s3: {
    led: "LED_BUILTIN = GPIO48 (DevKitM) / WS2812 on some boards",
    i2c: "I2C default: SDA=8, SCL=9",
    uart: "Serial0 = GPIO43 TX / GPIO44 RX",
    adc: "ADC1: GPIO1–10 · ADC2: GPIO11–20",
    warn: "GPIO19–20 are USB D+/D-.",
    safe: "Safe GPIOs: 1–21, 35–48",
  },
  esp32c3: {
    led: "LED_BUILTIN = GPIO8 (most devkits)",
    i2c: "I2C default: SDA=4, SCL=5",
    uart: "Serial0 = GPIO20 TX / GPIO21 RX",
    adc: "ADC1: GPIO0–4",
    warn: "GPIO9 is BOOT (strapping). GPIO18–19 = USB.",
    safe: "Safe GPIOs: 2, 3, 4, 5, 6, 7, 10, 20, 21",
  },
  esp32c6: {
    led: "LED_BUILTIN = GPIO8 (most devkits)",
    i2c: "I2C default: SDA=6, SCL=7",
    uart: "Serial0 = GPIO16 TX / GPIO17 RX",
    adc: "ADC1: GPIO0–6",
    warn: "GPIO9 = BOOT.",
    safe: "Safe GPIOs: 2–8, 15–23",
  },
  esp32h2: {
    led: "LED_BUILTIN = GPIO8",
    i2c: "I2C default: SDA=6, SCL=7",
    uart: "Serial0 = GPIO24 TX / GPIO25 RX",
    adc: "ADC1: GPIO0–3, 8–9, 23–26",
    warn: "No WiFi — Thread/Zigbee (802.15.4) only.",
    safe: "Safe GPIOs: 0–11, 22–28",
  },
  esp32p4: {
    led: "LED_BUILTIN = GPIO27 (DevKit)",
    i2c: "I2C default: SDA=6, SCL=7",
    uart: "Serial0 varies by board — check silk screen",
    adc: "Analog pins differ per variant",
    warn: "No WiFi/Bluetooth on the base P4 chip.",
    safe: "Check your DevKit schematic.",
  },
};

export function pinNote(boardId) {
  return PIN_NOTES[boardId] ?? null;
}

export function boardFor(id) {
  return BOARD_BY_ID[id];
}

export const FLASH_LAYOUT = (b) => [
  ["Bootloader", `0x${b.bootloaderOffset.toString(16).padStart(4, "0")}`],
  ["Partitions", `0x${b.partitionsOffset.toString(16).padStart(4, "0")}`],
  ["boot_app0", `0x${b.bootApp0Offset.toString(16).padStart(4, "0")}`],
  ["Application", `0x${b.appOffset.toString(16).padStart(4, "0")}`],
];