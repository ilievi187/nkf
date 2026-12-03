import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { build } from "esbuild";

test("folder comparison labels differences and discards stale results", async () => {
  const fixture = await mkdtemp(join(tmpdir(), "nkf-compare-ui-"));
  try {
    await build({
      stdin: {
        resolveDir: fileURLToPath(new URL("../src", import.meta.url)),
        loader: "jsx",
        contents: `
          import React, { act } from "react";
          import { createRoot } from "react-dom/client";
          import { FolderCompareModal } from "./components/FolderCompareModal";

          const check = (condition, message) => { if (!condition) throw new Error(message); };
          const requests = [];
          const errors = [];
          const openedDiffs = [];
          window.IS_REACT_ACT_ENVIRONMENT = true;
          window.__TAURI_INTERNALS__ = {
            invoke: (command) => {
              if (command === "copy_items") return Promise.resolve(1);
              check(command === "compare_folders", "Unexpected command: " + command);
              return new Promise((resolve, reject) => requests.push({ resolve, reject }));
            },
          };
          const root = createRoot(document.getElementById("root"));
          const render = (leftDir) => act(() => root.render(
            <FolderCompareModal open leftDir={leftDir} rightDir="/right" onClose={() => {}}
              onSynced={() => {}} onError={(error) => errors.push(error)}
              onOpenDiff={(left, right) => openedDiffs.push([left, right])} />
          ));
          const row = (name, status, extra = {}) => ({
            name, status, left_path: "/left/" + name, right_path: "/right/" + name,
            left_size: 3, right_size: 3, is_dir: false, ...extra,
          });
          const text = () => document.querySelector("dialog").innerText;
          const button = (label) => Array.from(document.querySelectorAll("dialog button"))
            .find((element) => element.textContent.includes(label));

          async function run() {
            await render("/left");
            check(text().includes("Comparing folders"), "Pending comparison must show loading");
            await act(() => requests[0].resolve([
              row("content.txt", "different", { difference: "content" }),
              row("size.txt", "different", { difference: "size", right_size: 4 }),
              row("missing.txt", "unreadable"),
              row("left-only.txt", "only_left", { right_path: null }),
            ]));
            check(text().includes("Content differs"), "Equal-size differences must say Content differs");
            check(!text().includes("3 B ≠ 3 B"), "Equal byte counts must not be shown as unequal");
            check(text().includes("3 B ≠ 4 B"), "Size differences must retain byte counts");
            check(text().includes("missing.txt") && text().includes("Could not read file"), "Show the unreadable file");
            await act(() => button("Diff / Edit").click());
            check(openedDiffs[0]?.join(",") === "/left/content.txt,/right/content.txt", "Keep the content diff action");

            await act(() => button("Sync Missing Left").click());
            check(!text().includes("left-only.txt"), "Clear rows while refreshing after sync");
            await act(() => requests[1].reject(new Error("fixture folder unavailable")));
            check(errors.length === 1 && errors[0].includes("fixture folder unavailable"), "Report refresh failure");
            check(!text().includes("left-only.txt") && !text().includes("Both folders match!"), "A failed refresh must show neither stale rows nor a match");

            await render("/older");
            await render("/newer");
            await act(() => requests[3].resolve([row("current.txt", "only_right")]));
            await act(() => requests[2].resolve([row("stale.txt", "only_right")]));
            check(text().includes("current.txt") && !text().includes("stale.txt"), "Ignore a superseded comparison response");
          }

          const result = document.getElementById("result");
          run().then(() => { result.textContent = "PASS"; })
            .catch((error) => { result.textContent = "FAIL: " + error.message; });
        `,
      },
      bundle: true,
      outfile: join(fixture, "test.js"),
    });
    const page = join(fixture, "index.html");
    await writeFile(page, '<!doctype html><meta charset="utf-8"><div id="root"></div><pre id="result">PENDING</pre><script src="test.js"></script>');
    const { stdout } = await promisify(execFile)(process.env.CHROMIUM || "chromium", [
      "--headless", "--disable-background-networking", "--disable-component-update", "--disable-sync",
      "--no-first-run", "--no-default-browser-check", "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND",
      `--user-data-dir=${join(fixture, "profile")}`,
      "--virtual-time-budget=3000", "--dump-dom", pathToFileURL(page).href,
    ], { timeout: 15_000 });
    const result = stdout.match(/<pre id="result">([^<]*)<\/pre>/)?.[1];
    assert.equal(result, "PASS");
  } finally {
    await rm(fixture, { recursive: true, force: true, maxRetries: 4 });
  }
});
