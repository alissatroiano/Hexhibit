// Teacher page logic. This module has no DOM access at import time so Node
// can import it for tests. The DOM wiring is added in a later task.

export const PROMPT_MAX_LENGTH = 500;
export const POLL_INTERVAL_MS = 5000;
export const POLL_TIMEOUT_MS = 15 * 60 * 1000;
export const UI_STRINGS_PATH = "content/ui/teacher-ui.json";
export const CATALOG_PATH = "content/catalog/collection.json";

export const JOB_PARAM = "job";

// Job statuses that mean "keep polling" and "stop polling".
const TERMINAL_STATUSES = new Set(["succeeded", "failed"]);

export const TIMEOUT_STATUS = "timeout";
export const ERROR_STATUS = "error";

// Matches C0 controls (except newline), DEL and C1 controls.
// eslint-disable-next-line no-control-regex
const DISALLOWED_CONTROL = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/;

/**
 * Mirrors the gateway rule so the form can fail fast: trimmed length 1..max,
 * no control characters other than newline.
 * @returns {{ok: true} | {ok: false, reason: "empty" | "tooLong" | "invalidCharacters"}}
 */
export function validateThemePromptClientSide(value, max = PROMPT_MAX_LENGTH) {
  if (typeof value !== "string") return { ok: false, reason: "empty" };
  const trimmed = value.trim();
  if (trimmed.length === 0) return { ok: false, reason: "empty" };
  if (trimmed.length > max) return { ok: false, reason: "tooLong" };
  if (DISALLOWED_CONTROL.test(trimmed)) return { ok: false, reason: "invalidCharacters" };
  return { ok: true };
}

/** Characters left before the limit. Negative when over the limit. */
export function charactersRemaining(value, max = PROMPT_MAX_LENGTH) {
  const length = typeof value === "string" ? value.length : 0;
  return max - length;
}

/** Reads the Job_Id from a location search string. Null when absent or empty. */
export function jobIdFromLocation(search) {
  if (typeof search !== "string") return null;
  const params = new URLSearchParams(search);
  const id = params.get(JOB_PARAM);
  return id ? id : null;
}

/** Returns a search string (with leading "?") that carries the Job_Id. */
export function withJobId(search, jobId) {
  const params = new URLSearchParams(typeof search === "string" ? search : "");
  params.set(JOB_PARAM, jobId);
  return `?${params.toString()}`;
}

/**
 * Final gate before the play link is shown. The path is fetched relative to
 * the page, so only the same origin is ever contacted. Bypass caches so a
 * stale 404 does not hide a freshly published file.
 */
export async function confirmPublished(path, fetchFn) {
  try {
    const response = await fetchFn(path, { cache: "no-store" });
    if (!response || response.status !== 200) return false;
    await response.json();
    return true;
  } catch {
    return false;
  }
}

/**
 * Polls getStatus on a fixed interval. Keeps going through queued, running and
 * publishing; stops on succeeded or failed; stops at the timeout and reports
 * { status: "timeout", timedOut: true }. A failed request is reported as
 * { status: "error" } and polling continues until the timeout.
 */
export function createPoller({
  jobId,
  getStatus,
  onUpdate,
  now,
  setTimer,
  clearTimer,
  intervalMs = POLL_INTERVAL_MS,
  timeoutMs = POLL_TIMEOUT_MS,
}) {
  let running = false;
  let timerId = null;
  let startedAt = 0;

  function schedule() {
    timerId = setTimer(tick, intervalMs);
  }

  function finishWithTimeout() {
    running = false;
    timerId = null;
    onUpdate({ status: TIMEOUT_STATUS, timedOut: true });
  }

  async function tick() {
    timerId = null;
    if (!running) return;
    if (now() - startedAt >= timeoutMs) {
      finishWithTimeout();
      return;
    }
    let result;
    try {
      result = await getStatus(jobId);
    } catch (error) {
      result = { status: ERROR_STATUS };
    }
    if (!running) return; // stopped while the request was in flight
    onUpdate(result);
    if (result && TERMINAL_STATUSES.has(result.status)) {
      running = false;
      return;
    }
    if (now() - startedAt >= timeoutMs) {
      finishWithTimeout();
      return;
    }
    schedule();
  }

  return {
    start() {
      if (running) return;
      running = true;
      startedAt = now();
      tick();
    },
    stop() {
      running = false;
      if (timerId !== null) {
        clearTimer(timerId);
        timerId = null;
      }
    },
  };
}

// --- UI strings -----------------------------------------------------------

export const REQUIRED_STRING_KEYS = {
  form: ["promptLabel", "passphraseLabel", "submitLabel", "submittingLabel", "charsRemaining"],
  status: ["queued", "running", "publishing", "succeeded", "failedPrefix"],
  errors: [
    "emptyPrompt",
    "tooLongPrompt",
    "emptyPassphrase",
    "gatewayUnavailable",
    "timeout",
    "awaitingPublish",
  ],
};

/** Minimal English set used when the strings file cannot be loaded. */
export const FALLBACK_STRINGS = Object.freeze({
  page: { title: "Teacher Room Generator", intro: "" },
  form: {
    promptLabel: "Room theme",
    promptHint: "",
    promptPlaceholder: "",
    passphraseLabel: "Teacher passphrase",
    passphraseHint: "",
    submitLabel: "Create room",
    submittingLabel: "Creating room",
    charsRemaining: "{remaining} characters left",
  },
  status: {
    queued: "Your request is in line.",
    running: "Building your room.",
    publishing: "Your room is being published. The link will appear when it is ready.",
    succeeded: "Your room is ready.",
    failedPrefix: "The room could not be created.",
  },
  errors: {
    emptyPrompt: "Enter a theme for your room.",
    tooLongPrompt: "The theme is too long. Please use 500 characters or fewer.",
    emptyPassphrase: "Enter the teacher passphrase.",
    gatewayUnavailable: "The room service cannot be reached right now. Please try again later.",
    timeout: "This is taking longer than expected.",
    awaitingPublish: "Your room may still be waiting to be published. Check back soon.",
    categories: {
      timedOut: "The room took too long to build. Please try again.",
      cancelled: "The room request was cancelled.",
      generationFailed: "The room could not be created. Please try again, or open the default room.",
    },
  },
  links: { openRoom: "Open your room", openDefaultRoom: "Open the default room" },
});

/** True when every required group and key exists as a non-empty string. */
export function hasRequiredStrings(strings) {
  if (!strings || typeof strings !== "object") return false;
  return Object.entries(REQUIRED_STRING_KEYS).every(([group, keys]) => {
    const section = strings[group];
    if (!section || typeof section !== "object") return false;
    return keys.every((key) => typeof section[key] === "string" && section[key].length > 0);
  });
}

/**
 * Loads the UI strings. Any fetch, parse or shape problem returns the
 * built-in fallback set, so the page always has text to show.
 */
export async function loadUiStrings(fetchFn, path = UI_STRINGS_PATH) {
  try {
    const response = await fetchFn(path);
    if (!response || !response.ok) return FALLBACK_STRINGS;
    const data = await response.json();
    return hasRequiredStrings(data) ? data : FALLBACK_STRINGS;
  } catch {
    return FALLBACK_STRINGS;
  }
}

/**
 * Loads the collection catalog (works and example themes). Any fetch, parse or
 * shape problem returns null, which hides the collection section.
 */
export async function loadCatalog(fetchFn, path = CATALOG_PATH) {
  try {
    const response = await fetchFn(path);
    if (!response || !response.ok) return null;
    const data = await response.json();
    return data && typeof data === "object" && Array.isArray(data.works) ? data : null;
  } catch {
    return null;
  }
}

// --- DOM wiring -----------------------------------------------------------

export const CREATE_ENDPOINT = "/.netlify/functions/generate-create";
export const STATUS_ENDPOINT = "/.netlify/functions/generate-status";
export const DEFAULT_ROOM_URL = "play.html";

// Same shape the gateway issues. Checked before a Job_Id goes into a URL.
const JOB_ID_PATTERN = /^[a-z0-9-]{1,64}$/;

// Gateway failure categories mapped to keys under errors.categories.
const CATEGORY_KEYS = {
  "timed-out": "timedOut",
  cancelled: "cancelled",
  "generation-failed": "generationFailed",
};

/** Message for a failure category. Unknown values use the generic one. */
export function categoryMessage(strings, category) {
  const key = CATEGORY_KEYS[category] ?? "generationFailed";
  return strings.errors.categories[key] ?? FALLBACK_STRINGS.errors.categories[key];
}

/**
 * The play link is built here from a validated Job_Id, never taken from the
 * server's response. A hostile or malformed response therefore cannot point
 * the link at another site or another file.
 */
export function playLinkFor(jobId) {
  if (typeof jobId !== "string" || !JOB_ID_PATTERN.test(jobId)) return null;
  return `play.html?exhibition=content/generated/${jobId}.json`;
}

function text(strings, group, key) {
  return strings[group]?.[key] ?? FALLBACK_STRINGS[group][key] ?? "";
}

export function initTeacherPage(doc = document, win = window) {
  const $ = (id) => doc.getElementById(id);
  const form = $("t-form");
  const promptEl = $("t-prompt");
  const passEl = $("t-passphrase");
  const submitEl = $("t-submit");
  const counterEl = $("t-counter");
  const statusEl = $("t-status");
  const progressEl = $("t-progress");
  const barEl = $("t-bar");
  const progressText = $("t-progress-text");
  const resultEl = $("t-result");

  const reducedMotion = !!win.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (win.matchMedia?.("(prefers-color-scheme: dark)").matches) {
    doc.documentElement.dataset.theme = "dark";
  }

  let strings = FALLBACK_STRINGS;
  let catalog = null;
  let poller = null;
  let inFlight = false;
  let publishDeadline = null;
  let recheckTimer = null;

  const fetchFn = (...args) => win.fetch(...args);

  function setStatus(message, isError = false) {
    statusEl.textContent = message;
    statusEl.classList.toggle("error", isError);
  }

  function updateCounter() {
    const remaining = charactersRemaining(promptEl.value);
    counterEl.textContent = text(strings, "form", "charsRemaining").replace("{remaining}", String(remaining));
    counterEl.classList.toggle("over", remaining < 0);
  }

  function clearResult() {
    resultEl.replaceChildren();
  }

  function addLink(href, label, primary) {
    const a = doc.createElement("a");
    a.className = primary ? "t-link primary" : "t-link";
    a.href = href;
    a.textContent = label;
    resultEl.append(a);
  }

  function showMessageWithDefaultLink(message) {
    clearResult();
    const p = doc.createElement("p");
    p.textContent = message;
    resultEl.append(p);
    // No ?exhibition= here, so the default room loads.
    addLink(DEFAULT_ROOM_URL, strings.links.openDefaultRoom, false);
  }

  function showProgress(message) {
    progressEl.hidden = false;
    // Reduced motion: text only, no animated bar.
    barEl.hidden = reducedMotion;
    progressText.textContent = message;
  }

  function hideProgress() {
    progressEl.hidden = true;
    progressText.textContent = "";
  }

  function setBusy(busy) {
    inFlight = busy;
    submitEl.disabled = busy;
    submitEl.textContent = busy ? strings.form.submittingLabel : strings.form.submitLabel;
    submitEl.setAttribute("aria-busy", busy ? "true" : "false");
  }

  async function getStatus(jobId) {
    const response = await fetchFn(`${STATUS_ENDPOINT}?job=${encodeURIComponent(jobId)}`, {
      cache: "no-store",
    });
    if (!response.ok) return { status: ERROR_STATUS };
    return response.json();
  }

  async function handleUpdate(jobId, update) {
    const status = update?.status;
    if (status === "queued" || status === "running") {
      clearResult();
      showProgress(strings.status[status]);
    } else if (status === "publishing") {
      // No link while publishing: the file may not be reachable yet.
      clearResult();
      showProgress(strings.status.publishing);
    } else if (status === "succeeded") {
      const link = playLinkFor(jobId);
      const ready = link && (await confirmPublished(link.split("?exhibition=")[1], fetchFn));
      if (ready) {
        hideProgress();
        setStatus(strings.status.succeeded);
        clearResult();
        addLink(link, strings.links.openRoom, true);
        setBusy(false);
      } else {
        // Not reachable yet. Keep the publishing message and check again.
        clearResult();
        showProgress(strings.status.publishing);
        scheduleRecheck(jobId);
      }
    } else if (status === "failed") {
      hideProgress();
      setBusy(false);
      setStatus(strings.status.failedPrefix, true);
      showMessageWithDefaultLink(categoryMessage(strings, update.failureCategory));
    } else if (status === TIMEOUT_STATUS) {
      hideProgress();
      setBusy(false);
      setStatus(strings.errors.timeout, true);
      showMessageWithDefaultLink(strings.errors.awaitingPublish);
    } else {
      // Gateway unreachable or odd reply. Polling continues until the timeout.
      hideProgress();
      showMessageWithDefaultLink(strings.errors.gatewayUnavailable);
    }
  }

  // The status endpoint is terminal after "succeeded", so the recheck loop for
  // an unreachable file is run here instead of in the poller.
  function scheduleRecheck(jobId) {
    if (poller) poller.stop();
    // Wait one interval and give up at the overall deadline, so an
    // unreachable file never causes a tight or endless request loop.
    publishDeadline ??= Date.now() + POLL_TIMEOUT_MS;
    if (Date.now() >= publishDeadline) {
      handleUpdate(jobId, { status: TIMEOUT_STATUS, timedOut: true });
      return;
    }
    recheckTimer = win.setTimeout(() => runPoller(jobId), POLL_INTERVAL_MS);
  }

  function runPoller(jobId) {
    poller = createPoller({
      jobId,
      getStatus,
      onUpdate: (u) => handleUpdate(jobId, u),
      now: () => Date.now(),
      setTimer: (fn, ms) => win.setTimeout(fn, ms),
      clearTimer: (id) => win.clearTimeout(id),
    });
    poller.start();
  }

  function startPolling(jobId) {
    if (poller) poller.stop();
    setBusy(true);
    showProgress(strings.status.queued);
    publishDeadline = null;
    runPoller(jobId);
  }

  function validate() {
    const prompt = validateThemePromptClientSide(promptEl.value);
    let invalid = null;
    let message = "";
    if (!prompt.ok) {
      invalid = promptEl;
      message = prompt.reason === "tooLong" ? strings.errors.tooLongPrompt : strings.errors.emptyPrompt;
      if (prompt.reason === "invalidCharacters") message = strings.errors.invalidPrompt ?? strings.errors.emptyPrompt;
    }
    const passMissing = passEl.value.length === 0;
    promptEl.setAttribute("aria-invalid", prompt.ok ? "false" : "true");
    passEl.setAttribute("aria-invalid", passMissing ? "true" : "false");
    if (passMissing) {
      if (!invalid) invalid = passEl;
      message = message ? `${message} ${strings.errors.emptyPassphrase}` : strings.errors.emptyPassphrase;
    }
    return { invalid, message };
  }

  function createErrorMessage(statusCode) {
    if (statusCode === 401) return strings.errors.wrongPassphrase ?? strings.errors.gatewayUnavailable;
    if (statusCode === 429) return strings.errors.busy ?? strings.errors.gatewayUnavailable;
    if (statusCode === 400 || statusCode === 413) return strings.errors.invalidPrompt ?? strings.errors.emptyPrompt;
    return strings.errors.gatewayUnavailable;
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (inFlight) return;
    const { invalid, message } = validate();
    if (invalid) {
      setStatus(message, true);
      invalid.focus();
      return;
    }
    setStatus("");
    clearResult();

    const body = JSON.stringify({ themePrompt: promptEl.value.trim(), passphrase: passEl.value });
    // Clear the secret in the same tick the request is built. It then lives
    // only in `body`, so nothing later (re-render, autofill, a screen share)
    // can expose it, and it is never written to storage, URL or console.
    passEl.value = "";
    setBusy(true);

    let response;
    try {
      response = await fetchFn(CREATE_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        cache: "no-store",
      });
    } catch {
      setBusy(false);
      setStatus(strings.errors.gatewayUnavailable, true);
      showMessageWithDefaultLink(strings.errors.gatewayUnavailable);
      return;
    }

    if (response.status !== 202) {
      setBusy(false);
      setStatus(createErrorMessage(response.status), true);
      return;
    }

    let jobId = null;
    try {
      jobId = (await response.json()).jobId;
    } catch {
      jobId = null;
    }
    if (typeof jobId !== "string" || !JOB_ID_PATTERN.test(jobId)) {
      setBusy(false);
      setStatus(strings.errors.gatewayUnavailable, true);
      showMessageWithDefaultLink(strings.errors.gatewayUnavailable);
      return;
    }
    win.history.replaceState(null, "", withJobId(win.location.search, jobId));
    startPolling(jobId);
  }

  // Builds the collection disclosure from strings.collection. Missing or
  // malformed data leaves the section hidden, so the form works without it.
  function renderCollection() {
    const box = $("t-collection");
    const c = strings.collection;
    box.replaceChildren();
    const works = Array.isArray(catalog?.works) ? catalog.works.filter((w) => typeof w?.title === "string") : [];
    const themes = Array.isArray(catalog?.exampleThemes) ? catalog.exampleThemes.filter((t) => typeof t === "string" && t) : [];
    if (!c || typeof c.summary !== "string" || (works.length === 0 && themes.length === 0)) {
      box.hidden = true;
      return;
    }
    const el = (tag, cls, txt) => {
      const n = doc.createElement(tag);
      if (cls) n.className = cls;
      if (txt !== undefined) n.textContent = txt;
      return n;
    };
    const body = el("div", "t-collection-body");
    if (c.intro) body.append(el("p", "t-collection-intro", c.intro));
    if (themes.length) {
      if (c.themesHeading) body.append(el("h2", "t-collection-h", c.themesHeading));
      if (c.themesHint) body.append(el("p", "t-hint", c.themesHint));
      const row = el("div", "t-themes");
      for (const theme of themes) {
        const b = el("button", "t-theme", theme);
        b.type = "button";
        b.addEventListener("click", () => {
          promptEl.value = theme;
          updateCounter();
          promptEl.focus();
        });
        row.append(b);
      }
      body.append(row);
    }
    if (c.unmatchedNote) body.append(el("p", "t-collection-note", c.unmatchedNote));
    if (works.length) {
      if (c.worksHeading) body.append(el("h2", "t-collection-h", c.worksHeading));
      const list = el("ul", "t-works");
      for (const w of works) {
        const li = el("li");
        li.append(el("span", "t-work-title", w.title));
        const meta = [w.artist, w.year].filter((v) => typeof v === "string" && v).join(", ");
        // A null field shows the "details coming" string, never the word null.
        const pending = c.detailsPending;
        const shown = meta || (w.needsDetails && pending) || "";
        if (shown) li.append(el("span", "t-work-meta", ` ${shown}`));
        list.append(li);
      }
      body.append(list);
    }
    box.append(el("summary", "", c.summary), body);
    box.hidden = false;
  }
  function applyStrings() {
    doc.title = strings.page.title;
    $("t-title").textContent = strings.page.title;
    $("t-intro").textContent = strings.page.intro;
    $("t-prompt-label").textContent = strings.form.promptLabel;
    $("t-prompt-hint").textContent = strings.form.promptHint;
    promptEl.placeholder = strings.form.promptPlaceholder;
    $("t-passphrase-label").textContent = strings.form.passphraseLabel;
    $("t-passphrase-hint").textContent = strings.form.passphraseHint;
    submitEl.textContent = strings.form.submitLabel;
    renderCollection();
    updateCounter();
  }

  async function boot() {
    strings = await loadUiStrings(fetchFn);
    catalog = await loadCatalog(fetchFn);
    applyStrings();
    promptEl.addEventListener("input", updateCounter);
    form.addEventListener("submit", onSubmit);
    // Resume only when the address already names a job.
    const jobId = jobIdFromLocation(win.location.search);
    if (jobId && JOB_ID_PATTERN.test(jobId)) startPolling(jobId);
  }

  return boot();
}

// Boot only in a browser page that has the form; Node imports stay inert.
if (typeof document !== "undefined" && document.getElementById("t-form")) {
  initTeacherPage();
}
