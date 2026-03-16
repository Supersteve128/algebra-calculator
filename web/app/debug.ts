"use client";

type DebugWindow = Window & {
  __AST_DEBUG__?: boolean;
};

export function isDebugEnabled() {
  if (typeof window === "undefined") return false;
  const debugWindow = window as DebugWindow;
  return (
    process.env.NODE_ENV !== "production" &&
    (debugWindow.__AST_DEBUG__ === true ||
      localStorage.getItem("__AST_DEBUG__") === "1")
  );
}

if (typeof window !== "undefined" && isDebugEnabled()) {
  const debugWindow = window as DebugWindow;
  console.log("[debug.ts] loaded", {
    env: process.env.NODE_ENV,
    hasWindow: true,
    winFlag: debugWindow.__AST_DEBUG__,
    lsFlag: localStorage.getItem("__AST_DEBUG__"),
  });
}

export function dbg(...args: unknown[]) {
  if (isDebugEnabled()) console.log(...args);
}

/*
AST DEBUG LOGGING

Enable:
  In the browser DevTools console, run:
    localStorage.setItem("__AST_DEBUG__", "1")
  then refresh the page.

Disable:
  In the DevTools console, run:
    localStorage.removeItem("__AST_DEBUG__")
  then refresh the page.

Alternative (temporary, per refresh):
  window.__AST_DEBUG__ = true
*/
