import { create } from "zustand";
import { persist } from "zustand/middleware";
import { getProvider } from "../ai/providers.js";
import { isAvailable, cooldownMs } from "../ai/router.js";
import { listModels, fallbackModels } from "../ai/client.js";
import { DEFAULT_SKETCH } from "../esp/sketch.js";
import { newKeyId } from "../lib/uid.js";

const LS_KEYS = "byok.studio.v1";

function makeKey(providerId) {
  const provider = getProvider(providerId);
  return {
    id: newKeyId(),
    providerId,
    provider,
    apiKey: "",
    baseUrl: "",
    label: provider.label,
    enabled: true,
    status: "idle", // idle | ok | error | cooldown | discovering
    lastError: "",
    lastOkAt: 0,
    cooldownUntil: 0,
    failures: 0,
    discoveredModels: [],
    modelsFetchedAt: 0,
    stats: { requests: 0, failures: 0, inputTokens: 0, outputTokens: 0 },
  };
}

export const useStore = create(
  persist(
    (set, get) => ({
      /* -------------------------------------------------------- AI keys */
      keys: [],

      addKey: (providerId) =>
        set((s) => ({ keys: [...s.keys, makeKey(providerId)] })),

      updateKey: (id, patch) =>
        set((s) => ({
          keys: s.keys.map((k) => (k.id === id ? { ...k, ...patch } : k)),
        })),

      removeKey: (id) =>
        set((s) => ({
          keys: s.keys.filter((k) => k.id !== id),
          pinned: s.pinned?.keyId === id ? null : s.pinned,
        })),

      /** Fetch the live model list from this key's provider. */
      discoverModels: async (id) => {
        const key = get().keys.find((k) => k.id === id);
        if (!key) return;
        set((s) => ({
          keys: s.keys.map((k) =>
            k.id === id ? { ...k, status: "discovering", lastError: "" } : k,
          ),
        }));

        const provider = getProvider(key.providerId);
        try {
          const models = await listModels(provider, key.apiKey, key.baseUrl);
          const withFallback =
            models.length ? models : [...fallbackModels(provider.id)];
          set((s) => ({
            keys: s.keys.map((k) =>
              k.id === id
                ? {
                    ...k,
                    discoveredModels: withFallback,
                    status: "ok",
                    lastOkAt: Date.now(),
                    modelsFetchedAt: Date.now(),
                    lastError: models.length ? "" : "Listing empty — using known model presets.",
                  }
                : k,
            ),
          }));
        } catch (err) {
          set((s) => ({
            keys: s.keys.map((k) =>
              k.id === id
                ? {
                    ...k,
                    status: "error",
                    lastError: err.message,
                    discoveredModels:
                      k.discoveredModels.length
                        ? k.discoveredModels
                        : fallbackModels(provider.id),
                  }
                : k,
            ),
          }));
        }
      },

      /** Discover for every enabled key that has a key/URL set. */
      discoverAll: async () => {
        const candid = get().keys.filter((k) => {
          const p = getProvider(k.providerId);
          return k.enabled && (k.apiKey || p.auth === "none");
        });
        await Promise.allSettled(candid.map((k) => get().discoverModels(k.id)));
      },

      /** A request succeeded on this key. */
      markSuccess: (id, usage) =>
        set((s) => ({
          keys: s.keys.map((k) =>
            k.id === id
              ? {
                  ...k,
                  status: "ok",
                  failures: 0,
                  cooldownUntil: 0,
                  lastOkAt: Date.now(),
                  lastError: "",
                  stats: {
                    requests: k.stats.requests + 1,
                    failures: k.stats.failures,
                    inputTokens: k.stats.inputTokens + (usage?.input ?? 0),
                    outputTokens: k.stats.outputTokens + (usage?.output ?? 0),
                  },
                }
              : k,
          ),
        })),

      /** A request failed. Apply cooldown so the router skips it for a while. */
      markFailure: (id, kind = "unknown", message = "") =>
        set((s) => ({
          keys: s.keys.map((k) => {
            if (k.id !== id) return k;
            const failures = k.failures + 1;
            return {
              ...k,
              status: "error",
              failures,
              lastError: message,
              cooldownUntil: Date.now() + cooldownMs(kind, failures),
              stats: {
                ...k.stats,
                failures: k.stats.failures + 1,
              },
            };
          }),
        })),

      /** Release a key from cooldown early (user override). */
      clearCooldown: (id) =>
        set((s) => ({
          keys: s.keys.map((k) =>
            k.id === id ? { ...k, cooldownUntil: 0, failures: 0, lastError: "" } : k,
          ),
        })),

      pinned: null, // { keyId, model }
      setPinned: (pinned) => set({ pinned }),

      usableKeys: () => get().keys.filter((k) => isAvailable(k)),

      /* ------------------------------------------------------------- board */
      boardId: "esp32",
      setBoard: (boardId) => set({ boardId }),

      sketchName: "blink",
      sketchCode: DEFAULT_SKETCH,
      setSketch: (code) => set({ sketchCode: code }),
      setSketchName: (name) => set({ sketchName: name }),

      /* ---------------------------------------------------- serial/flashing */
      serial: {
        port: null,
        conn: null,
        connected: false,
        baud: 115200,
        flashBaud: 921600,
        monitorOpen: true,
        output: "",
        busy: false, // flashing / compiling in progress
        action: "", // human readable current action
        progress: -1, // 0..100, -1 = indeterminate
        abortController: null,
        lastFlash: null, // { at, ok, log: [] }
      },
      setSerial: (patch) =>
        set((s) => ({
          serial: { ...s.serial, ...patch, port: patch.port !== undefined ? patch.port : s.serial.port },
        })),

      build: {
        state: "idle", // idle | compiling | ok | error
        log: [],
        bytes: 0,
        binaries: [],
      },
      setBuild: (patch) => set((s) => ({ build: { ...s.build, ...patch } })),

      /* -------------------------------------------------------------- chat */
      chat: {
        messages: [],
        streaming: false,
        task: "code",
        attempts: [], // trail of failovers for the current/last message
      },
      chatPush: (msg) =>
        set((s) => ({ chat: { ...s.chat, messages: [...s.chat.messages, msg] } })),
      chatUpdate: (id, patch) =>
        set((s) => ({
          chat: {
            ...s.chat,
            messages: s.chat.messages.map((m) =>
              m.id === id ? { ...m, ...patch } : m,
            ),
          },
        })),
      chatSetTask: (task) => set((s) => ({ chat: { ...s.chat, task } })),
      chatSetStreaming: (streaming) =>
        set((s) => ({ chat: { ...s.chat, streaming } })),
      chatClear: () =>
        set((s) => ({ chat: { ...s.chat, messages: [], attempts: [] } })),

      /* ------------------------------------------------------------ ui toggles */
      panel: "code", // code | board | serial | ai | settings
      setPanel: (panel) => set({ panel }),
      settingsOpen: false,
      setSettingsOpen: (open) => set({ settingsOpen: open }),

      toasts: [],
      toast: (text, kind = "info") => {
        const id = newKeyId();
        set((s) => ({ toasts: [...s.toasts, { id, text, kind }] }));
        setTimeout(
          () => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
          4200,
        );
      },
      dismissToast: (id) =>
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

      chatOpen: true,
      setChatOpen: (open) => set({ chatOpen: open }),

      /* Auto-insert model code straight into the editor for code tasks. */
      autoInsertCode: true,
      setAutoInsertCode: (v) => set({ autoInsertCode: !!v }),

      dockTab: "serial", // serial | output | board
      setDockTab: (tab) => set({ dockTab: tab }),
    }),
    {
      name: LS_KEYS,
      partialize: (s) => ({
        keys: s.keys
          .filter((k) => k.apiKey || getProvider(k.providerId).auth === "none")
          .map(({ provider, ...rest }) => rest),
        pinned: s.pinned,
        boardId: s.boardId,
        sketchName: s.sketchName,
        sketchCode: s.sketchCode,
        autoInsertCode: s.autoInsertCode,
        serial: {
          baud: s.serial.baud,
          flashBaud: s.serial.flashBaud,
          monitorOpen: s.serial.monitorOpen,
        },
      }),
      merge: (persisted, current) => ({
        ...current,
        ...persisted,
        // runtime-only fields must survive reloads
        serial: { ...current.serial, ...(persisted.serial ?? {}) },
      }),
      onRehydrateStorage: () => (state) => {
        // Rehydrate non-persisted fields on every key and re-attach provider refs.
        if (state) {
          state.keys = state.keys.map((k) => {
            const provider = getProvider(k.providerId);
            return {
              ...makeKey(k.providerId),
              ...k,
              provider,
              status: k.status ?? "idle",
              stats: k.stats ?? { requests: 0, failures: 0, inputTokens: 0, outputTokens: 0 },
              failures: k.failures ?? 0,
            };
          });
        }
      },
    },
  ),
);

export const selectKeyById = (keys, id) => keys.find((k) => k.id === id);