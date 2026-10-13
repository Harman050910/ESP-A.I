import { useSyncExternalStore } from "react";
import { serverStatus } from "../build/compileClient.js";

let state = { status: null, loading: true, lastChecked: 0 };
const subs = new Set();
let timer = null;

function emit() {
  for (const fn of subs) fn();
}

export function subscribe(fn) {
  subs.add(fn);
  if (subs.size === 1) start();
  return () => {
    subs.delete(fn);
    if (subs.size === 0) stop();
  };
}

function start() {
  const tick = async () => {
    state.lastChecked = Date.now();
    state.status = await serverStatus(false);
    state.loading = false;
    emit();
  };
  tick();
  timer = setInterval(tick, 6000);
}

function stop() {
  clearInterval(timer);
  timer = null;
}

export function useServerHealth() {
  return useSyncExternalStore(subscribe, () => state.status);
}

export function useServerHealthLoading() {
  return useSyncExternalStore(subscribe, () => state.loading);
}