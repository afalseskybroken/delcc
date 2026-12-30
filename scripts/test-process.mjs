import { createRequire } from "node:module";

// Scope prompt suppression to the test/build child. Keep interactive Git usable.
export function quietChild(env = process.env) {
  return {
    windowsHide: true,
    env: { ...env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", GCM_GUI_PROMPT: "false" },
  };
}

export function launchTestBrowser(channel = "chrome") {
  const require = createRequire(import.meta.url);
  const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
  return chromium.launch({
    channel,
    headless: true,
    // Keep Playwright's other headless defaults without sending two mode switches.
    ignoreDefaultArgs: ["--headless"],
    args: ["--headless=new"],
    env: quietChild().env,
  });
}
