/** Default sketch and small helpers injected by the AI assistant. */

export const DEFAULT_SKETCH = `// ESP32 BYOK Studio — starting sketch
// Flash this with "Upload" to get a blinking on-board LED + serial ping.

#include <WiFi.h>

const char* ssid     = "YOUR_WIFI_NAME";
const char* password = "YOUR_WIFI_PASSWORD";

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println();
  Serial.println("ESP32 booted — BYOK Studio ready!");
  Serial.printf("Chip model: %s\\n", ESP.getChipModel());
  Serial.printf("Free heap:  %u bytes\\n", ESP.getFreeHeap());

  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  Serial.println("LED on");
  delay(500);
  digitalWrite(LED_BUILTIN, LOW);
  Serial.println("LED off");
  delay(500);
}
`;

/** A system prompt built from the current board + project context. */
export function buildSystemPrompt({ boardName, sketchName, sketchSnippet, extra }) {
  const board = boardName ? `Target board: ${boardName}.\n` : "";
  const name = sketchName ? `Current sketch: ${sketchName}.\n` : "";
  const context = extra ? `${extra}\n` : "";

  const implied =
    sketchSnippet && sketchSnippet.trim().length
      ? "Below is the current code the user is working on. Prefer incremental edits: explain the change, then output the full updated sketch as a single fenced ```cpp block unless the change is tiny."
      : "The user is starting a new ESP32 project. Suggest a complete, minimal, working sketch.";

  return [
    "You are an expert embedded systems engineer embedded in a browser-based ESP32 IDE (Arduino framework, arduino-esp32 core).",
    board,
    name,
    "Rules:",
    "- ESP32s are 3.3V logic; GPIOs are NOT 5V tolerant.",
    "- Use Arduino framework APIs (Wire, WiFi, SPIFFS/LittleFS, HardwareSerial, etc.).",
    "- Prefer the classic setup()/loop() structure for anything meant to run on-device.",
    "- (void) casts and delay() are fine for simple firmware; flag when something blocks.",
    "- Never assume board-specific pins exist — tell the user which pins are safe on their board.",
    "- Give compile-safe code: every used header included, matching braces, no undefined symbols.",
    context,
    implied,
  ]
    .filter(Boolean)
    .join("\n");
}