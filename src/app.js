import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";

import { TimeCapsuleDatabase } from "./database.js";
import { analyzeMessage, buildLearningProfile, emptyProfile } from "./learning.js";
import { generateResponse, rankRelevantMemories } from "./response.js";

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8"
};

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(payload));
}

function sendText(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8"
  });
  response.end(payload);
}

function trimExcerpt(content, length = 120) {
  if (content.length <= length) {
    return content;
  }
  return `${content.slice(0, length - 1).trim()}…`;
}

async function readJsonBody(request) {
  const chunks = [];

  for await (const chunk of request) {
    chunks.push(chunk);
  }

  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

function presentMessage(message) {
  return {
    id: message.id,
    sessionId: message.sessionId,
    sessionTitle: message.sessionTitle,
    role: message.role,
    source: message.source,
    content: message.content,
    createdAt: message.createdAt,
    analysis: message.analysis
  };
}

function presentMemory(memory) {
  return {
    id: memory.id,
    role: memory.role,
    content: memory.content,
    excerpt: trimExcerpt(memory.content, 110),
    createdAt: memory.createdAt,
    sessionTitle: memory.sessionTitle,
    signals: [
      ...(memory.analysis?.topics || []).slice(0, 2),
      ...(memory.analysis?.people || []).slice(0, 1),
      ...(memory.analysis?.values || []).slice(0, 1)
    ]
  };
}

function buildDashboard(profile) {
  return {
    conversationCount: profile.conversationCount,
    patternsIdentified: profile.patternCount,
    growthRate: profile.growthRate,
    communicationMatchScore: profile.communicationMatchScore,
    stageLabel: profile.stageLabel,
    highlights: profile.patternHighlights,
    snippets: profile.snippets
  };
}

function buildState(database, memoryQuery = "") {
  const session = database.getOrCreateTodaySession();
  const userMessages = database.getUserMessages();
  const conversationCount = Math.max(1, database.getConversationCount());
  const profile = userMessages.length
    ? buildLearningProfile(userMessages, conversationCount)
    : emptyProfile(conversationCount);
  const messages = database.getTranscript(80).map(presentMessage);
  const memories = database.searchMemories(memoryQuery, 80).map(presentMemory);

  return {
    session,
    profile,
    dashboard: buildDashboard(profile),
    messages,
    memories
  };
}

async function serveStatic(response, publicDirectory, pathname) {
  const localPath = pathname === "/" ? "/index.html" : pathname;
  const resolved = resolve(join(publicDirectory, `.${localPath}`));
  if (!resolved.startsWith(publicDirectory)) {
    sendText(response, 403, "Forbidden");
    return;
  }

  try {
    const content = await readFile(resolved);
    const extension = extname(resolved);
    response.writeHead(200, {
      "Content-Type": MIME_TYPES[extension] || "application/octet-stream"
    });
    response.end(content);
  } catch {
    sendText(response, 404, "Not found");
  }
}

async function handleRequest(request, response, database, publicDirectory) {
  const origin = `http://${request.headers.host || "localhost"}`;
  const url = new URL(request.url || "/", origin);

  if (request.method === "GET" && url.pathname === "/api/health") {
    sendJson(response, 200, { ok: true });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/bootstrap") {
    sendJson(response, 200, buildState(database));
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/memories") {
    const query = url.searchParams.get("q") || "";
    const { memories } = buildState(database, query);
    sendJson(response, 200, { items: memories });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/dashboard") {
    const { profile, dashboard } = buildState(database);
    sendJson(response, 200, { profile, dashboard });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/chat") {
    try {
      const body = await readJsonBody(request);
      const content = `${body.message || ""}`.trim();
      if (!content) {
        sendJson(response, 400, { error: "Message is required." });
        return;
      }

      const session =
        (body.sessionId && database.getSession(body.sessionId)) || database.getOrCreateTodaySession();
      const userAnalysis = analyzeMessage(content);
      const userMessage = database.addMessage({
        sessionId: session.id,
        role: "user",
        content,
        analysis: userAnalysis
      });
      const allUserMessages = database.getUserMessages();
      const conversationCount = Math.max(1, database.getConversationCount());
      const profile = buildLearningProfile(allUserMessages, conversationCount);
      const memoriesToRank = allUserMessages.filter((memory) => memory.id !== userMessage.id).reverse();
      const relevantMemories = rankRelevantMemories(content, memoriesToRank, 4);
      const generated = generateResponse({
        message: content,
        profile,
        relevantMemories
      });

      database.addMessage({
        sessionId: session.id,
        role: "assistant",
        content: generated.content,
        analysis: analyzeMessage(generated.content)
      });

      const enrichedProfile = {
        ...profile,
        communicationMatchScore: Math.round(
          (profile.communicationMatchScore + generated.communicationMatchScore) / 2
        )
      };

      database.storeProfileSnapshot(enrichedProfile);

      const state = buildState(database);
      state.profile = enrichedProfile;
      state.dashboard = buildDashboard(enrichedProfile);

      sendJson(response, 200, {
        ...state,
        reply: {
          content: generated.content
        },
        awakenedMemories: generated.usedMemories
      });
    } catch (error) {
      sendJson(response, 500, {
        error: "The capsule could not process that memory.",
        detail: error instanceof Error ? error.message : String(error)
      });
    }
    return;
  }

  await serveStatic(response, publicDirectory, url.pathname);
}

export function createApp({
  port = 3000,
  dbPath = resolve(process.cwd(), "data", "time-capsule.sqlite"),
  publicDir = resolve(process.cwd(), "public")
} = {}) {
  const database = new TimeCapsuleDatabase(dbPath);
  let server = null;

  return {
    async start() {
      if (server?.listening) {
        return { port: server.address().port };
      }

      server = createServer((request, response) => {
        handleRequest(request, response, database, publicDir).catch((error) => {
          sendJson(response, 500, {
            error: "Unexpected failure.",
            detail: error instanceof Error ? error.message : String(error)
          });
        });
      });

      await new Promise((resolveStart) => {
        server.listen(port, resolveStart);
      });

      return { port: server.address().port };
    },
    async stop() {
      if (server?.listening) {
        await new Promise((resolveStop) => {
          server.close(resolveStop);
        });
      }
      database.close();
    }
  };
}
