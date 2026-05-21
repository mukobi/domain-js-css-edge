import {
  STATUS_KEY,
  STORAGE_KEY,
  buildImmediateSources,
  buildRegisteredScripts,
  buildRemoveCssScript,
  formatError,
  hasRunnableContent,
  isOurScriptId,
  normalizeHost,
  normalizeRule,
  patternsForHost,
  validateRuleSize
} from "./shared.js";

chrome.runtime.onInstalled.addListener(() => {
  void syncRegisteredScripts();
});

chrome.runtime.onStartup.addListener(() => {
  void syncRegisteredScripts();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes[STORAGE_KEY]) {
    void syncRegisteredScripts();
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handleMessage(message).then(sendResponse, (error) => {
    sendResponse({ ok: false, error: formatError(error) });
  });
  return true;
});

async function handleMessage(message) {
  switch (message?.type) {
    case "status":
      return getStatus();
    case "sync":
      return syncRegisteredScripts();
    case "applyNow":
      return applyNow(message);
    case "removeNow":
      return removeNow(message);
    default:
      return { ok: false, error: "Unknown message." };
  }
}

async function getStatus() {
  const availability = await checkUserScriptsAvailability();
  const stored = await chrome.storage.local.get({ [STATUS_KEY]: null });

  return {
    ok: availability.ok,
    available: availability.ok,
    error: availability.error || "",
    lastSync: stored[STATUS_KEY]
  };
}

async function syncRegisteredScripts() {
  const availability = await checkUserScriptsAvailability();
  if (!availability.ok) {
    const status = makeStatus([], [{ host: "", id: "", error: availability.error }]);
    await chrome.storage.local.set({ [STATUS_KEY]: status });
    return { ok: false, available: false, error: availability.error, status };
  }

  const existing = await chrome.userScripts.getScripts();
  const ourIds = existing.map((script) => script.id).filter(isOurScriptId);
  if (ourIds.length) {
    await chrome.userScripts.unregister({ ids: ourIds });
  }

  const stored = await chrome.storage.local.get({ [STORAGE_KEY]: {} });
  const rules = stored[STORAGE_KEY] || {};
  const registered = [];
  const errors = [];

  for (const [rawHost, rawRule] of Object.entries(rules)) {
    const host = normalizeHost(rawHost);
    const rule = normalizeRule(rawRule);

    if (!host || !rule.enabled || !hasRunnableContent(rule)) {
      continue;
    }

    try {
      validateRuleSize(rule);
      const hasPermission = await chrome.permissions.contains({ origins: patternsForHost(host) });
      if (!hasPermission) {
        errors.push({ host, id: "", error: "Missing site access for this hostname." });
        continue;
      }

      for (const script of buildRegisteredScripts(host, rule)) {
        try {
          await chrome.userScripts.register([script]);
          registered.push(script.id);
        } catch (error) {
          errors.push({ host, id: script.id, error: formatError(error) });
        }
      }
    } catch (error) {
      errors.push({ host, id: "", error: formatError(error) });
    }
  }

  const status = makeStatus(registered, errors);
  await chrome.storage.local.set({ [STATUS_KEY]: status });

  return {
    ok: errors.length === 0,
    available: true,
    registeredCount: registered.length,
    errors,
    status
  };
}

async function applyNow(message) {
  const availability = await checkUserScriptsAvailability();
  if (!availability.ok) {
    return { ok: false, error: availability.error };
  }

  const tabId = Number(message.tabId);
  const host = normalizeHost(message.host);
  const rule = normalizeRule(message.rule);

  if (!Number.isInteger(tabId) || tabId < 0) {
    return { ok: false, error: "No active tab is available." };
  }

  validateRuleSize(rule);

  const sources = buildImmediateSources(host, rule);
  if (!sources.length) {
    return { ok: true, applied: false };
  }

  if (typeof chrome.userScripts.execute !== "function") {
    return {
      ok: false,
      error: "Saved, but this Edge build cannot apply user scripts immediately. Reload the page."
    };
  }

  const results = await chrome.userScripts.execute({
    target: { tabId },
    js: sources,
    injectImmediately: true,
    world: "USER_SCRIPT"
  });

  const executionErrors = results.filter((result) => result.error).map((result) => result.error);
  return {
    ok: executionErrors.length === 0,
    applied: true,
    errors: executionErrors
  };
}

async function removeNow(message) {
  const availability = await checkUserScriptsAvailability();
  if (!availability.ok || typeof chrome.userScripts.execute !== "function") {
    return { ok: false, error: availability.error || "Immediate removal is not available. Reload the page." };
  }

  const tabId = Number(message.tabId);
  const host = normalizeHost(message.host);

  if (!Number.isInteger(tabId) || tabId < 0) {
    return { ok: false, error: "No active tab is available." };
  }

  await chrome.userScripts.execute({
    target: { tabId },
    js: [{ code: buildRemoveCssScript(host) }],
    injectImmediately: true,
    world: "USER_SCRIPT"
  });

  return { ok: true };
}

async function checkUserScriptsAvailability() {
  if (!chrome.userScripts || typeof chrome.userScripts.getScripts !== "function") {
    return {
      ok: false,
      error: "Edge has not enabled the User Scripts API for this extension yet."
    };
  }

  try {
    await chrome.userScripts.getScripts();
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: formatError(error) || "User Scripts API is unavailable."
    };
  }
}

function makeStatus(registered, errors) {
  return {
    syncedAt: new Date().toISOString(),
    registeredCount: registered.length,
    registered,
    errors
  };
}
