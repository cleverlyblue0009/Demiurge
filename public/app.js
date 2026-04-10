const state = {
  session: null,
  profile: null,
  dashboard: null,
  messages: [],
  memories: [],
  awakenedMemories: []
};

const elements = {
  glowCircle: document.querySelector("#glow-circle"),
  stageLabel: document.querySelector("#stage-label"),
  glowLevel: document.querySelector("#glow-level"),
  statusLine: document.querySelector("#status-line"),
  substatusLine: document.querySelector("#substatus-line"),
  snippetRibbon: document.querySelector("#snippet-ribbon"),
  chatLog: document.querySelector("#chat-log"),
  chatForm: document.querySelector("#chat-form"),
  messageInput: document.querySelector("#message-input"),
  sendButton: document.querySelector("#send-button"),
  composerState: document.querySelector("#composer-state"),
  memorySearch: document.querySelector("#memory-search"),
  memoryList: document.querySelector("#memory-list"),
  conversationCount: document.querySelector("#conversation-count"),
  patternCount: document.querySelector("#pattern-count"),
  growthRate: document.querySelector("#growth-rate"),
  matchScore: document.querySelector("#match-score"),
  patternList: document.querySelector("#pattern-list"),
  awakenedList: document.querySelector("#awakened-list")
};

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatTime(value) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(value));
}

function setStatus(primary, secondary) {
  elements.statusLine.textContent = primary;
  elements.substatusLine.textContent = secondary;
}

function updateCircle(profile) {
  const normalized = Math.max(6, Math.min(100, profile.glowLevel || 6));
  document.documentElement.style.setProperty("--glow-scale", `${(normalized / 100).toFixed(2)}`);
  elements.glowCircle.dataset.stage = profile.stage;
  elements.stageLabel.textContent = profile.stageLabel;
  elements.glowLevel.textContent = `${normalized}%`;
}

function renderSnippets() {
  const snippets = state.profile?.snippets || [];
  if (!snippets.length) {
    elements.snippetRibbon.innerHTML = `
      <article class="snippet-card">
        <h3>Listening</h3>
        <p>The circle is empty for now. The first few conversations will give it shape.</p>
      </article>
    `;
    return;
  }

  elements.snippetRibbon.innerHTML = snippets
    .map(
      (snippet) => `
        <article class="snippet-card">
          <h3>${escapeHtml(snippet.title)}</h3>
          <p>${escapeHtml(snippet.detail)}</p>
        </article>
      `
    )
    .join("");
}

function renderMessages() {
  if (!state.messages.length) {
    elements.chatLog.innerHTML = `
      <div class="chat-empty">
        The capsule has no memories yet. Start with anything that feels true.
      </div>
    `;
    return;
  }

  elements.chatLog.innerHTML = state.messages
    .map(
      (message) => `
        <article class="chat-message ${message.role}">
          <strong>${message.role === "user" ? "You" : "Awakening Self"}</strong>
          ${escapeHtml(message.content)}
        </article>
      `
    )
    .join("");

  elements.chatLog.scrollTop = elements.chatLog.scrollHeight;
}

function renderMemories() {
  if (!state.memories.length) {
    elements.memoryList.innerHTML = `
      <div class="memory-empty">
        No stored memories match that search yet.
      </div>
    `;
    return;
  }

  elements.memoryList.innerHTML = state.memories
    .map(
      (memory) => `
        <article class="memory-card">
          <header>
            <span class="role-badge ${memory.role}">${memory.role}</span>
            <span class="memory-meta">${escapeHtml(formatTime(memory.createdAt))}</span>
          </header>
          <h3>${escapeHtml(memory.sessionTitle)}</h3>
          <p>${escapeHtml(memory.excerpt)}</p>
          <div class="memory-meta">
            ${memory.signals
              .map((signal) => `<span class="memory-chip">${escapeHtml(signal)}</span>`)
              .join("")}
          </div>
        </article>
      `
    )
    .join("");
}

function renderDashboard() {
  const dashboard = state.dashboard || {};
  const profile = state.profile || {};

  elements.conversationCount.textContent = dashboard.conversationCount || 0;
  elements.patternCount.textContent = dashboard.patternsIdentified || 0;
  elements.growthRate.textContent = `${dashboard.growthRate || 0}%`;
  elements.matchScore.textContent = `${dashboard.communicationMatchScore || 0}%`;

  const highlights = dashboard.highlights || [];
  elements.patternList.innerHTML = highlights.length
    ? highlights.map((highlight) => `<p>${escapeHtml(highlight)}</p>`).join("")
    : `<p>It has not learned enough yet to name stable patterns.</p>`;

  elements.composerState.textContent = profile.stageLabel
    ? `${profile.stageLabel} stage • ${profile.messageCount || 0} stored user messages`
    : "No profile. No onboarding. Just talk.";
}

function renderAwakenedMemories() {
  if (!state.awakenedMemories.length) {
    elements.awakenedList.innerHTML = `
      <div class="memory-empty">
        Related memories will surface here when the system starts connecting one conversation to another.
      </div>
    `;
    return;
  }

  elements.awakenedList.innerHTML = state.awakenedMemories
    .map(
      (memory) => `
        <article class="awakened-card">
          <h3>${escapeHtml(memory.title)}</h3>
          <p>${escapeHtml(memory.detail)}</p>
        </article>
      `
    )
    .join("");
}

function renderAll() {
  updateCircle(state.profile);
  setStatus(state.profile.statusLine, state.profile.substatusLine);
  renderSnippets();
  renderMessages();
  renderMemories();
  renderDashboard();
  renderAwakenedMemories();
}

function applyPayload(payload) {
  state.session = payload.session;
  state.profile = payload.profile;
  state.dashboard = payload.dashboard;
  state.messages = payload.messages || [];
  state.memories = payload.memories || [];
  state.awakenedMemories = payload.awakenedMemories || state.awakenedMemories || [];
  renderAll();
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, options);
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || "Request failed");
  }

  return payload;
}

async function loadBootstrap() {
  const payload = await fetchJson("/api/bootstrap");
  applyPayload(payload);
}

function debounce(callback, delay) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => callback(...args), delay);
  };
}

async function handleSubmit(event) {
  event.preventDefault();
  const message = elements.messageInput.value.trim();
  if (!message) {
    return;
  }

  elements.sendButton.disabled = true;
  setStatus("I'm learning...", "Holding this moment and searching for what it echoes.");

  try {
    const payload = await fetchJson("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        sessionId: state.session?.id,
        message
      })
    });

    elements.messageInput.value = "";
    state.awakenedMemories = payload.awakenedMemories || [];
    applyPayload(payload);
  } catch (error) {
    setStatus("I lost the thread...", error.message);
  } finally {
    elements.sendButton.disabled = false;
    elements.messageInput.focus();
  }
}

async function searchMemories(query) {
  const payload = await fetchJson(`/api/memories?q=${encodeURIComponent(query)}`);
  state.memories = payload.items || [];
  renderMemories();
}

elements.chatForm.addEventListener("submit", handleSubmit);
elements.messageInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    elements.chatForm.requestSubmit();
  }
});
elements.memorySearch.addEventListener(
  "input",
  debounce((event) => {
    searchMemories(event.target.value).catch((error) => {
      setStatus("The memory field flickered...", error.message);
    });
  }, 180)
);

loadBootstrap().catch((error) => {
  setStatus("The capsule is still dark...", error.message);
});
