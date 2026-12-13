// The Code Server's addresses on a workspace (lib/hub-window/tabs.ts): the file it opens the first time, and the browser's
// memory of that first time. No DB: `node node_modules/tsx/dist/cli.mjs --test lib/hub-window/tabs.test.ts`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { codeServerOpenedBefore, codeServerWorkspace, rememberCodeServerOpened, whenCodeServerReady } from "./tabs";
import { isCodeServerUrl } from "../code-server-state";

const WORKSPACE = "/workspaces/datapallas.code-workspace";

test("the address on a workspace, and the same with a file to open (VS Code's payload openFile)", () => {
  assert.equal(codeServerWorkspace(WORKSPACE), "http://localhost:8442/?workspace=%2Fworkspaces%2Fdatapallas.code-workspace");
  const withFile = new URL(codeServerWorkspace(WORKSPACE, "/datapallas/CHANGELOG.md"));
  assert.equal(withFile.searchParams.get("workspace"), WORKSPACE);
  assert.deepEqual(JSON.parse(withFile.searchParams.get("payload") ?? ""), [["openFile", "vscode-remote:///datapallas/CHANGELOG.md"]]);
});

test("the address with a file still opens through the waiting page (/code-server lets only the Code Server's own through)", () => {
  const url = codeServerWorkspace(WORKSPACE, "/datapallas/_apps/flowkraft/xx-custom/_examples/billing-portal-grails/_custom/README.md");
  assert.equal(isCodeServerUrl(url), true);
  assert.equal(new URL(whenCodeServerReady(url), "http://localhost:8440").searchParams.get("to"), url);
});

test("a browser remembers each workspace it opened, apart; with no storage, never opened", () => {
  const kept = new Map<string, string>();
  const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
  assert.equal(codeServerOpenedBefore("code-datapallas", store), false);
  rememberCodeServerOpened("code-datapallas", store);
  assert.equal(codeServerOpenedBefore("code-datapallas", store), true);
  assert.equal(codeServerOpenedBefore("code-flowkraft-apps", store), false);
  assert.equal(codeServerOpenedBefore("code-datapallas", null), false);
  const broken = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } };
  assert.doesNotThrow(() => rememberCodeServerOpened("code-datapallas", broken));
  assert.equal(codeServerOpenedBefore("code-datapallas", broken), false);
});
