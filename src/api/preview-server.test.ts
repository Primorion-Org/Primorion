import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { startPreviewServer } from "./preview-server.ts";

test("isolated synthetic preview: auth, restrictive input, failover, persistence", async () => {
  const runtimeName = "preview-test-" + randomUUID();
  let preview = await startPreviewServer({ runtimeName, port: 0 });
  async function request(route: string, payload?: unknown, expected = 200) {
    const response = await fetch(preview.url + route, {
      method: payload === undefined ? "GET" : "POST",
      headers: { Authorization: "Bearer " + preview.token, ...(payload === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    });
    assert.equal(response.status, expected);
    assert.equal(response.headers.get("access-control-allow-origin"), null);
    return response.json();
  }
  try {
    // The build is optional in headless API tests. If present, verify that
    // a tracking query does not change the static HTML route into a 404.
    if (existsSync(new URL("../ui/dist/index.html", import.meta.url))) {
      const tracked = await fetch(preview.url + "/?utm_source=chatgpt.com");
      assert.equal(tracked.status, 200);
      assert.match(tracked.headers.get("content-type") ?? "", /text\/html/);
      assert.match(await tracked.text(), /id="root"/);
    }
    const unauthorized = await fetch(preview.url + "/api/health");
    assert.equal(unauthorized.status, 401);
    const foreign = await fetch(preview.url + "/api/health", { headers: { Origin: "https://foreign.invalid", Authorization: "Bearer " + preview.token } });
    assert.equal(foreign.status, 403);
    assert.deepEqual(await request("/api/health"), { status: "ok", mode: "synthetic" });
    assert.ok((await request("/api/projects")).projects.some((project: { id: string }) => project.id === "demo"));
    await request("/api/projects", { name: "X", path: "external" }, 400);
    await request("/api/runs", { projectId: "unknown", title: "X" }, 404);
    const project = await request("/api/projects", { name: "Fixture", description: "Synthetic" }, 201);
    const run = await request("/api/runs", { projectId: project.id, title: "Synthetic failover" }, 201);
    assert.equal(run.status, "queued");
    assert.equal(run.attempts.length, 0);
    const advance = () => request(`/api/runs/${run.id}/advance`, {});
    await request(`/api/runs/${run.id}/advance`, { command: "forbidden" }, 400);
    const first = await advance();
    assert.equal(first.status, "running");
    assert.equal(first.attempts[0].provider, "mock-a");
    const failed = await advance();
    assert.equal(failed.status, "recovering");
    assert.equal(failed.attempts[0].failure, "limit");
    const tokenBeforeRestart = preview.token;
    await preview.close();
    preview = await startPreviewServer({ runtimeName, port: 0 });
    assert.notEqual(preview.token, tokenBeforeRestart);
    assert.deepEqual((await request("/api/runs")).runs[0], failed);
    assert.equal((await advance()).status, "queued");
    assert.equal((await advance()).attempts[1].provider, "mock-b");
    const done = await advance();
    assert.equal(done.status, "completed");
    assert.deepEqual(done.effects.map((effect: { action: string; status: string }) => [effect.action, effect.status]), [["prepare", "verified"], ["implement", "verified"]]);
    await request(`/api/runs/${run.id}/advance`, {}, 409);
    assert.deepEqual((await request("/api/runs")).runs[0], done);
    await request("/api/../api/runs?path=external", undefined, 404);
  } finally {
    await preview.close();
  }
});
