export const STORAGE_KEY = "domainRules";
export const STATUS_KEY = "lastSyncStatus";
export const SCRIPT_PREFIX = "domain-js-css";
export const MAX_SNIPPET_CHARS = 200_000;

const SUPPORTED_PROTOCOLS = new Set(["http:", "https:"]);

export function getSiteFromUrl(rawUrl) {
  if (!rawUrl) {
    return { supported: false, reason: "No active page URL is available." };
  }

  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return { supported: false, reason: "This page does not expose a normal web URL." };
  }

  if (!SUPPORTED_PROTOCOLS.has(url.protocol)) {
    return { supported: false, reason: "This extension only runs on http and https pages." };
  }

  const host = normalizeHost(url.hostname);
  if (!host) {
    return { supported: false, reason: "This page has no hostname." };
  }

  return {
    supported: true,
    host,
    protocol: url.protocol,
    displayUrl: `${url.protocol}//${host}`,
    patterns: patternsForHost(host)
  };
}

export function normalizeHost(host) {
  return String(host || "")
    .trim()
    .toLowerCase()
    .replace(/\.$/, "");
}

export function patternsForHost(host) {
  const normalized = normalizeHost(host);
  return [`http://${normalized}/*`, `https://${normalized}/*`];
}

export function defaultRule() {
  return {
    enabled: false,
    css: "",
    js: "",
    createdAt: "",
    updatedAt: ""
  };
}

export function normalizeRule(rule) {
  const base = defaultRule();
  if (!rule || typeof rule !== "object") {
    return base;
  }

  return {
    ...base,
    enabled: Boolean(rule.enabled),
    css: typeof rule.css === "string" ? rule.css : "",
    js: typeof rule.js === "string" ? rule.js : "",
    createdAt: typeof rule.createdAt === "string" ? rule.createdAt : "",
    updatedAt: typeof rule.updatedAt === "string" ? rule.updatedAt : ""
  };
}

export function hasRunnableContent(rule) {
  const normalized = normalizeRule(rule);
  return Boolean(normalized.css.trim() || normalized.js.trim());
}

export function validateRuleSize(rule) {
  const normalized = normalizeRule(rule);
  const total = normalized.css.length + normalized.js.length;
  if (total > MAX_SNIPPET_CHARS) {
    throw new Error(`Snippets are limited to ${MAX_SNIPPET_CHARS.toLocaleString()} total characters per hostname.`);
  }
}

export function scriptBaseIdForHost(host) {
  const normalized = normalizeHost(host);
  const hash = fnv1a(normalized).toString(36);
  const readable = normalized.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 42);
  return `${SCRIPT_PREFIX}_${hash}_${readable || "host"}`;
}

export function styleIdForHost(host) {
  return `${SCRIPT_PREFIX}-style-${fnv1a(normalizeHost(host)).toString(36)}`;
}

export function isOurScriptId(id) {
  return typeof id === "string" && id.startsWith(`${SCRIPT_PREFIX}_`);
}

export function buildCssScript(host, css) {
  const styleId = styleIdForHost(host);
  return `
(() => {
  const styleId = ${jsString(styleId)};
  const css = ${jsString(css)};
  const install = () => {
    const parent = document.head || document.documentElement || document.body;
    if (!parent) return;

    const previous = document.getElementById(styleId);
    if (previous) previous.remove();

    if (!css.trim()) return;

    const style = document.createElement("style");
    style.id = styleId;
    style.dataset.domainJsCss = ${jsString(normalizeHost(host))};
    style.textContent = css;
    parent.appendChild(style);
  };

  if (document.readyState === "loading" && !document.documentElement) {
    document.addEventListener("DOMContentLoaded", install, { once: true });
  } else {
    install();
  }
})();
`.trim();
}

export function buildRemoveCssScript(host) {
  const styleId = styleIdForHost(host);
  return `
(() => {
  const style = document.getElementById(${jsString(styleId)});
  if (style) style.remove();
})();
`.trim();
}

export function buildJsScript(host, js) {
  return `
(async () => {
  const __domainJsCssHost = ${jsString(normalizeHost(host))};
  try {
${indentSource(js)}
  } catch (error) {
    console.error("[Domain JS/CSS] JavaScript failed for", __domainJsCssHost, error);
  }
})();
`.trim();
}

export function buildRegisteredScripts(host, rule) {
  const normalized = normalizeRule(rule);
  const baseId = scriptBaseIdForHost(host);
  const matches = patternsForHost(host);
  const scripts = [];

  if (normalized.css.trim()) {
    scripts.push({
      id: `${baseId}_css`,
      matches,
      js: [{ code: buildCssScript(host, normalized.css) }],
      allFrames: false,
      runAt: "document_start",
      world: "USER_SCRIPT"
    });
  }

  if (normalized.js.trim()) {
    scripts.push({
      id: `${baseId}_js`,
      matches,
      js: [{ code: buildJsScript(host, normalized.js) }],
      allFrames: false,
      runAt: "document_idle",
      world: "USER_SCRIPT"
    });
  }

  return scripts;
}

export function buildImmediateSources(host, rule) {
  const normalized = normalizeRule(rule);
  const sources = [];

  if (normalized.css.trim()) {
    sources.push({ code: buildCssScript(host, normalized.css) });
  }

  if (normalized.js.trim()) {
    sources.push({ code: buildJsScript(host, normalized.js) });
  }

  return sources;
}

export function formatError(error) {
  if (!error) return "Unknown error.";
  if (typeof error === "string") return error;
  return error.message || String(error);
}

function jsString(value) {
  return JSON.stringify(String(value))
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function indentSource(source) {
  const text = String(source || "");
  if (!text.trim()) {
    return "    // No JavaScript configured.";
  }
  return text.split(/\r?\n/).map((line) => `    ${line}`).join("\n");
}

function fnv1a(value) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
