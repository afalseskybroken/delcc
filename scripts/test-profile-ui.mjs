import assert from "node:assert/strict";
import { createServer } from "vite";
import { launchTestBrowser } from "./test-process.mjs";

const server = await createServer({
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { host: "127.0.0.1", port: 0 },
  logLevel: "error",
  plugins: [
    {
      name: "profile-updates-fixture",
      configureServer(vite) {
        vite.middlewares.use("/__profile_updates__", (_request, response) => {
          response.setHeader("Content-Type", "text/html");
          response.end(
            '<!doctype html><html><body><main id="profile"></main><section id="updates"><input data-auto-update type="checkbox"><p data-auto-update-status></p><button data-auto-update-check>Check</button></section></body></html>',
          );
        });
      },
    },
  ],
});
await server.listen();
let browser;
try {
  browser = await launchTestBrowser();
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const external = [];
  await page.route("**/*", (route) => {
    if (new URL(route.request().url()).hostname === "127.0.0.1") return route.continue();
    external.push(route.request().url());
    return route.abort();
  });
  await page.goto(server.resolvedUrls.local[0] + "__profile_updates__");
  await page.evaluate(async () => {
    window.calls = [];
    window.state = { enabled: false, supported: true, phase: "off", version: null };
    window.__TAURI_INTERNALS__ = {
      invoke: async (command, args) => {
        window.calls.push({ command, args });
        if (command === "asset_fetch")
          return "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";
        if (command === "app_update_configure") {
          if (window.refuseChange) throw "update-change-declined";
          if (window.failSave) throw Error("disk full");
          window.state = {
            ...window.state,
            enabled: args.enabled,
            phase: args.enabled ? "idle" : "off",
          };
        }
        if (command === "app_update_check")
          window.state = { ...window.state, phase: "ready", version: "v0.3.64a-alpha" };
        if (command === "open_profile_url") return null;
        return { ...window.state };
      },
    };
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (value) => {
          window.copied = value;
        },
      },
    });
    const links = await import("/src/tmath/profile-links.ts");
    const updates = await import("/src/tmath/update-settings.ts");
    document.querySelector("#profile").innerHTML =
      '<a href="https://example.invalid/a?x=1&amp;y=2" target="_blank">Author link</a>';
    window.stopLinks = links.wireProfileLinks(document.querySelector("#profile"));
    window.stopUpdates = updates.mountUpdateSettings(document.querySelector("#updates"));
  });
  await page
    .waitForFunction(() => !document.querySelector("[data-auto-update]").disabled)
    .catch(async (error) => {
      console.error({
        errors,
        state: await page.evaluate(() => ({
          calls: window.calls,
          state: window.state,
          html: document.body.innerHTML,
        })),
      });
      throw error;
    });
  assert.equal(await page.locator("[data-auto-update]").isChecked(), false);
  await page.evaluate(() => {
    window.refuseChange = true;
  });
  await page.locator("[data-auto-update]").click();
  await page.waitForFunction(() => !document.querySelector("[data-auto-update]").checked);
  assert.equal(
    await page.evaluate(() => window.calls.some((call) => call.command === "app_update_check")),
    false,
  );
  await page.evaluate(() => {
    window.refuseChange = false;
  });
  await page.locator("[data-auto-update]").check();
  await page.waitForFunction(() =>
    document.querySelector("[data-auto-update-status]").textContent.includes("v0.3.64a-alpha"),
  );
  assert.match(await page.locator("[data-auto-update-status]").textContent(), /close delcc/);
  await page.locator("[data-auto-update]").uncheck();
  await page.waitForFunction(() => window.state.enabled === false);
  await page.evaluate(() => {
    window.failSave = true;
  });
  await page.locator("[data-auto-update]").click();
  await page.waitForFunction(() => !document.querySelector("[data-auto-update]").checked);
  assert.match(await page.locator("[data-auto-update-status]").textContent(), /Could not save/);
  await page.getByRole("link", { name: "Author link" }).click();
  assert.equal(await page.getByRole("dialog").count(), 1);
  assert.equal(await page.getByRole("textbox").inputValue(), "https://example.invalid/a?x=1&y=2");
  await page.getByRole("button", { name: "Copy link" }).click();
  assert.equal(await page.evaluate(() => window.copied), "https://example.invalid/a?x=1&y=2");
  await page.getByRole("button", { name: "Open in browser" }).click();
  await page.waitForFunction(() => !document.querySelector("dialog"));
  assert.equal(
    await page.evaluate(
      () => window.calls.filter((call) => call.command === "open_profile_url").length,
    ),
    1,
  );
  await page.getByRole("link", { name: "Author link" }).click();
  await page.evaluate(() => {
    window.stopLinks();
    window.stopUpdates();
  });
  assert.equal(await page.getByRole("dialog").count(), 0);
  await page.evaluate(async () => {
    const { mountAbout } = await import("/src/tmath/profile-content.ts");
    const { mdInline } = await import("/src/tmath/md.ts");
    const linked = document.createElement("section");
    linked.id = "linked-images";
    document.body.append(linked);
    mountAbout(
      linked,
      mdInline(
        "[![badge](https://img.example/markdown.png) Markdown badge](https://example.invalid/markdown)\n" +
          '<a href="https://example.invalid/html"><img src="https://img.example/html.png"> HTML badge</a>',
      ),
    );
  });
  await page.waitForFunction(
    () => document.querySelectorAll('#linked-images a img[src^="data:"]').length === 2,
  );
  assert.equal(await page.locator("#linked-images a").count(), 2);
  assert.match(await page.locator("#linked-images").textContent(), /Markdown badge.*HTML badge/);
  assert.doesNotMatch(await page.locator("#linked-images").innerHTML(), /[\u0000\u0001]/);
  assert.deepEqual(
    await page.evaluate(() =>
      window.calls.filter((call) => call.command === "asset_fetch").map((call) => call.args.url),
    ),
    ["https://img.example/markdown.png", "https://img.example/html.png"],
  );
  assert.deepEqual(external, []);
  await page.evaluate(async () => {
    const { mountAbout } = await import("/src/tmath/profile-content.ts");
    const { mdInline } = await import("/src/tmath/md.ts");
    const { renderStatement } = await import("/src/tmath/statement.ts");
    const { applyPreferences, loadPreferences } = await import("/src/tmath/preferences.ts");
    document.querySelector("#linked-images").remove();
    window.calls = [];
    localStorage.setItem("delcc-tmath-preferences", JSON.stringify({ manualMedia: true }));
    applyPreferences(loadPreferences());
    mountAbout(
      document.querySelector("#profile"),
      mdInline(
        "[![photo](https://www.gravatar.com/avatar/test)](https://example.invalid) ![video](https://www.youtube.com/embed/test)",
      ),
    );
    const statement = document.createElement("section");
    statement.id = "statement";
    document.body.append(statement);
    renderStatement(statement, "![Diagram](/static/figure.png)");
  });
  assert.equal(await page.locator(".tm-load-media").count(), 3);
  assert.equal(await page.locator("img[src],iframe[src]").count(), 0);
  const requests = () =>
    page.evaluate(() =>
      window.calls.filter((c) => c.command === "asset_fetch").map((c) => c.args.url),
    );
  assert.deepEqual(await requests(), []);
  assert.deepEqual(external, []);
  await page.getByRole("button", { name: /Diagram/ }).click();
  await page.locator("#statement img[src^='data:']").waitFor();
  assert.deepEqual(await requests(), ["https://oj.tmathcoding.vn/static/figure.png"]);
  await page.getByRole("button", { name: /gravatar/ }).click();
  await page.locator("#profile a img[src^='data:']").waitFor();
  assert.equal(await page.locator("#profile iframe").count(), 0);
  assert.deepEqual(external, []);
  await page.getByRole("button", { name: /youtube/ }).click();
  assert.equal(
    await page.locator("iframe").getAttribute("src"),
    "https://www.youtube.com/embed/test",
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS profile destination preview/open/copy/disposal and automatic update opt-in/ready/opt-out/save-failure UI",
  );
} finally {
  await browser?.close();
  await server.close();
}
