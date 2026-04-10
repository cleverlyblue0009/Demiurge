import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { createApp } from "../src/app.js";

test("bootstrap starts as an empty listening capsule", async () => {
  const directory = await mkdtemp(join(tmpdir(), "time-capsule-"));
  const app = createApp({
    port: 0,
    dbPath: join(directory, "capsule.sqlite"),
    publicDir: resolve(process.cwd(), "public")
  });

  try {
    const { port } = await app.start();
    const response = await fetch(`http://127.0.0.1:${port}/api/bootstrap`);
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.equal(payload.profile.stage, "spark");
    assert.equal(payload.profile.messageCount, 0);
    assert.equal(payload.messages.length, 0);
  } finally {
    await app.stop();
    await rm(directory, { recursive: true, force: true });
  }
});

test("chat stores conversations and surfaces memories", async () => {
  const directory = await mkdtemp(join(tmpdir(), "time-capsule-"));
  const app = createApp({
    port: 0,
    dbPath: join(directory, "capsule.sqlite"),
    publicDir: resolve(process.cwd(), "public")
  });

  try {
    const { port } = await app.start();
    const chatResponse = await fetch(`http://127.0.0.1:${port}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        message: "I keep thinking about my sister and how honesty matters when work gets stressful."
      })
    });
    const chatPayload = await chatResponse.json();

    assert.equal(chatResponse.status, 200);
    assert.equal(chatPayload.profile.messageCount, 1);
    assert.ok(chatPayload.messages.length >= 2);
    assert.ok(chatPayload.reply.content.length > 0);

    const memoryResponse = await fetch(`http://127.0.0.1:${port}/api/memories?q=sister`);
    const memoryPayload = await memoryResponse.json();

    assert.equal(memoryResponse.status, 200);
    assert.ok(memoryPayload.items.some((item) => item.excerpt.toLowerCase().includes("sister")));
  } finally {
    await app.stop();
    await rm(directory, { recursive: true, force: true });
  }
});
