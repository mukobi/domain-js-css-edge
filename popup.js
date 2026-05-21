import {
  STORAGE_KEY,
  defaultRule,
  formatError,
  getSiteFromUrl,
  hasRunnableContent,
  normalizeRule,
  patternsForHost,
  validateRuleSize
} from "./shared.js";

const elements = {
  scope: document.querySelector("#scope"),
  notice: document.querySelector("#notice"),
  enabled: document.querySelector("#enabled"),
  css: document.querySelector("#css"),
  js: document.querySelector("#js"),
  save: document.querySelector("#save"),
  disable: document.querySelector("#disable"),
  clear: document.querySelector("#clear"),
  status: document.querySelector("#status")
};

const state = {
  tab: null,
  site: null,
  rules: {}
};

document.addEventListener("DOMContentLoaded", init);
elements.save.addEventListener("click", () => void saveAndApply());
elements.disable.addEventListener("click", () => void disableCurrentHost());
elements.clear.addEventListener("click", () => void clearCurrentHost());

async function init() {
  setBusy(true);
  clearStatus();

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    state.tab = tab || null;
    state.site = getSiteFromUrl(tab?.url || "");

    if (!state.site.supported) {
      setUnsupported(state.site.reason);
      return;
    }

    elements.scope.textContent = `All paths on ${state.site.host}`;

    const stored = await chrome.storage.local.get({ [STORAGE_KEY]: {} });
    state.rules = stored[STORAGE_KEY] || {};
    fillRule(normalizeRule(state.rules[state.site.host]));

    const status = await sendMessage({ type: "status" });
    if (!status.available) {
      showNotice("Enable User Scripts for this extension in Edge's extension details before snippets can run.");
    } else if (status.lastSync?.errors?.length) {
      showNotice(`Last sync reported ${status.lastSync.errors.length} issue(s). Save again after fixing the snippet or site access.`);
    }
  } catch (error) {
    showNotice(formatError(error));
  } finally {
    setBusy(false);
  }
}

async function saveAndApply() {
  if (!state.site?.supported) return;

  setBusy(true);
  clearStatus();

  try {
    const now = new Date().toISOString();
    const previous = normalizeRule(state.rules[state.site.host]);
    const rule = {
      ...defaultRule(),
      ...previous,
      enabled: elements.enabled.checked,
      css: elements.css.value,
      js: elements.js.value,
      createdAt: previous.createdAt || now,
      updatedAt: now
    };

    validateRuleSize(rule);

    if (rule.enabled && !hasRunnableContent(rule)) {
      rule.enabled = false;
    }

    if (rule.enabled) {
      const granted = await chrome.permissions.request({ origins: patternsForHost(state.site.host) });
      if (!granted) {
        throw new Error("Edge did not grant site access for this hostname.");
      }
    }

    state.rules = { ...state.rules, [state.site.host]: rule };
    await chrome.storage.local.set({ [STORAGE_KEY]: state.rules });

    const sync = await sendMessage({ type: "sync" });
    if (!sync.ok) {
      const firstError = sync.errors?.[0]?.error;
      setStatus(firstError ? `Saved, but registration failed: ${firstError}` : sync.error || "Saved, but scripts are not registered yet.", true);
      return;
    }

    if (rule.enabled && hasRunnableContent(rule)) {
      const applied = await sendMessage({
        type: "applyNow",
        tabId: state.tab?.id,
        host: state.site.host,
        rule
      });

      if (!applied.ok) {
        setStatus(applied.error || "Saved. Reload the page to run it.", true);
        return;
      }
    }

    fillRule(rule);
    setStatus(rule.enabled ? "Saved and applied." : "Saved disabled.");
  } catch (error) {
    setStatus(formatError(error), true);
  } finally {
    setBusy(false);
  }
}

async function disableCurrentHost() {
  if (!state.site?.supported) return;

  setBusy(true);
  clearStatus();

  try {
    const now = new Date().toISOString();
    const previous = normalizeRule(state.rules[state.site.host]);
    const rule = {
      ...previous,
      enabled: false,
      updatedAt: now
    };

    state.rules = { ...state.rules, [state.site.host]: rule };
    await chrome.storage.local.set({ [STORAGE_KEY]: state.rules });
    await sendMessage({ type: "sync" });
    await sendMessage({ type: "removeNow", tabId: state.tab?.id, host: state.site.host });
    await removeHostPermission(state.site.host);

    fillRule(rule);
    setStatus("Disabled for this hostname.");
  } catch (error) {
    setStatus(formatError(error), true);
  } finally {
    setBusy(false);
  }
}

async function clearCurrentHost() {
  if (!state.site?.supported) return;

  setBusy(true);
  clearStatus();

  try {
    const nextRules = { ...state.rules };
    delete nextRules[state.site.host];
    state.rules = nextRules;

    await chrome.storage.local.set({ [STORAGE_KEY]: state.rules });
    await sendMessage({ type: "sync" });
    await sendMessage({ type: "removeNow", tabId: state.tab?.id, host: state.site.host });
    await removeHostPermission(state.site.host);

    fillRule(defaultRule());
    setStatus("Cleared for this hostname.");
  } catch (error) {
    setStatus(formatError(error), true);
  } finally {
    setBusy(false);
  }
}

function fillRule(rule) {
  const normalized = normalizeRule(rule);
  elements.enabled.checked = normalized.enabled;
  elements.css.value = normalized.css;
  elements.js.value = normalized.js;
}

function setUnsupported(reason) {
  elements.scope.textContent = "Unsupported page";
  showNotice(reason);
  elements.enabled.checked = false;
  elements.enabled.disabled = true;
  elements.css.disabled = true;
  elements.js.disabled = true;
  elements.save.disabled = true;
  elements.disable.disabled = true;
  elements.clear.disabled = true;
}

function showNotice(message) {
  elements.notice.textContent = message;
  elements.notice.hidden = false;
}

function setStatus(message, isError = false) {
  elements.status.textContent = message;
  elements.status.classList.toggle("error", isError);
}

function clearStatus() {
  setStatus("");
}

function setBusy(isBusy) {
  elements.enabled.disabled = isBusy || !state.site?.supported;
  elements.save.disabled = isBusy || !state.site?.supported;
  elements.disable.disabled = isBusy || !state.site?.supported;
  elements.clear.disabled = isBusy || !state.site?.supported;
}

async function sendMessage(message) {
  const response = await chrome.runtime.sendMessage(message);
  if (!response) {
    throw new Error("The background worker did not respond.");
  }
  return response;
}

async function removeHostPermission(host) {
  try {
    await chrome.permissions.remove({ origins: patternsForHost(host) });
  } catch {
    // Revoking site access is best-effort. Registration has already been removed.
  }
}
