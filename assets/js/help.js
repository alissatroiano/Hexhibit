// Help wiring for play.html: the welcome dialog and the "Abandon escape" button.
// This module never touches game state or the door code. It reads only whether a saved game exists
// (to skip the welcome on a resumed escape) and uses clearSavedGame to wipe it on Abandon.

import { clearSavedGame } from "./session.js";

const WELCOME_KEY = "hexhibit.welcomed.v1"; // a plain "seen" flag, not personal data
const SESSION_KEY = "hexhibit.session.v1";   // presence check only; the value is never read here

const $ = (id) => document.getElementById(id);

function safe(fn, fallback) {
  try { return fn(); } catch { return fallback; }
}

const hasWelcomed = () => safe(() => localStorage.getItem(WELCOME_KEY) === "1", false);
const rememberWelcomed = () => safe(() => localStorage.setItem(WELCOME_KEY, "1"));
const hasSavedEscape = () => safe(() => sessionStorage.getItem(SESSION_KEY) !== null, false);
const isDirectEntry = () => new URLSearchParams(location.search).get("mode") === "afterhours";

function initWelcome() {
  const dialog = $("welcome");
  if (!dialog || typeof dialog.showModal !== "function") return;
  dialog.addEventListener("close", rememberWelcomed);
  document.querySelectorAll("[data-open=welcome]").forEach((btn) => {
    btn.addEventListener("click", () => { if (!dialog.open) dialog.showModal(); });
  });
  // First visit only, and never over a resumed or direct-entry escape.
  if (!hasWelcomed() && !hasSavedEscape() && !isDirectEntry()) dialog.showModal();
}

function initAbandon() {
  const btn = $("abandon-btn"), cancel = $("abandon-cancel"), text = $("abandon-text"), panel = $("guide-help");
  if (!btn || !cancel || !text) return;
  const original = text.textContent, label = btn.textContent;
  let armed = false;
  const reset = () => {
    armed = false;
    text.textContent = original; btn.textContent = label; cancel.hidden = true;
  };
  btn.addEventListener("click", () => {
    if (!armed) {
      // Second, confirming click is required before anything is deleted.
      armed = true;
      text.textContent = "This cannot be undone. You will return to the gallery to study again.";
      btn.textContent = "Yes, delete my progress";
      cancel.hidden = false;
      return;
    }
    clearSavedGame();
    // Reload the gallery without the demo parameter, or Direct_Entry would start the escape again.
    const url = new URL(location.href);
    url.searchParams.delete("mode");
    location.replace(url.pathname + url.search + url.hash);
  });
  cancel.addEventListener("click", reset);
  if (panel) panel.addEventListener("toggle", (e) => { if (e.newState === "closed") reset(); });
}

initWelcome();
initAbandon();
