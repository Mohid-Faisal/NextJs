import NProgress from "nprogress";

let configured = false;
let activeCount = 0;
let progressTimeout: ReturnType<typeof setTimeout> | null = null;
let watchdogTimeout: ReturnType<typeof setTimeout> | null = null;

const START_DELAY_MS = 150;
const WATCHDOG_MS = 20_000;

function ensureConfigured() {
  if (configured || typeof window === "undefined") return;
  configured = true;
  NProgress.configure({
    showSpinner: false,
    trickleSpeed: 200,
    minimum: 0.08,
    easing: "ease",
    speed: 200,
  });
}

function clearTimers() {
  if (progressTimeout) {
    clearTimeout(progressTimeout);
    progressTimeout = null;
  }
  if (watchdogTimeout) {
    clearTimeout(watchdogTimeout);
    watchdogTimeout = null;
  }
}

export function resetProgress() {
  activeCount = 0;
  clearTimers();
  if (typeof window !== "undefined") {
    NProgress.done(true);
  }
}

export function startProgress() {
  if (typeof window === "undefined") return;
  ensureConfigured();
  activeCount++;

  if (!NProgress.isStarted() && !progressTimeout) {
    progressTimeout = setTimeout(() => {
      progressTimeout = null;
      if (activeCount > 0 && !NProgress.isStarted()) {
        NProgress.start();
      }
    }, START_DELAY_MS);
  }

  if (watchdogTimeout) clearTimeout(watchdogTimeout);
  watchdogTimeout = setTimeout(() => {
    resetProgress();
  }, WATCHDOG_MS);
}

export function stopProgress() {
  if (typeof window === "undefined") return;
  activeCount = Math.max(0, activeCount - 1);
  if (activeCount === 0) {
    clearTimers();
    NProgress.done();
  }
}
