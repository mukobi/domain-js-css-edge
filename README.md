# Domain JS/CSS

Bottom line: this is a minimal unpacked Microsoft Edge extension for applying custom CSS and JavaScript per hostname. It ignores the path, query string, and hash, so `https://example.com/a` and `https://example.com/b?x=1` share one rule.

Subdomains stay separate. `example.com` and `app.example.com` are different hostnames, which is the saner default for security.

## Install

1. Open `edge://extensions`.
2. Turn on Developer mode.
3. Choose Load unpacked.
4. Select this folder: `domain-js-css-edge`.
5. Open the extension's Details page and enable Allow User Scripts if Edge shows that toggle. On older Chromium builds, Developer mode is the relevant toggle.

## Use

Open a normal `http` or `https` page, click the extension, add CSS or JavaScript, enable the switch, then choose Save & apply. The extension asks Edge for site access to the current hostname only. Future visits to any path on that hostname run the saved snippets automatically.

## Security Notes

The extension does not fetch remote code, does not use `eval` in extension pages, and does not ask for blanket access to every website at install time. Snippets live in `chrome.storage.local`, not synced storage.

JavaScript runs in the `USER_SCRIPT` world, which Chromium documents as a user-script context exempt from the page's CSP and isolated from the host page's JavaScript environment. That is the right default for arbitrary user snippets. If you need page-global monkey-patching, that would require a less isolated mode and a more explicit threat model.

CSS can still trigger browser behavior like loading URLs you write into the CSS. Treat snippets as trusted local code, not as a sandbox for random code from the internet.

## Icons

The extension icon PNGs live in `icons/`. To regenerate them after changing the design, run `tools/Generate-Icons.ps1` from PowerShell.
