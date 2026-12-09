(() => {
  "use strict";

  const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
  const PRIMARY_MODEL = "llama-3.3-70b-versatile";
  const FALLBACK_MODEL = "llama-3.1-8b-instant";
  const KEY_FILE_PATH = "./api_key.txt";
  const SESSION_KEY_STORAGE = "corvit_rwp_groq_key";

  const SYSTEM_PROMPT = `You are the official AI Student Advisor for Corvit Systems Rawalpindi (Corvit RWP), a practical IT training and certification institute.
Answer concisely, accurately, and professionally using clean Markdown formatting (bullet points, bold key terms, headings where helpful, and Markdown tables when comparing tracks).

Campus Information (Dummy Website Context):
- Institute: Corvit Systems Rawalpindi (Corvit RWP)
- Address: 2nd Floor, Zarwar Center, Near 6th Road Bridge (Opposite Rabi Center), Main Murree Road, Rawalpindi, Pakistan
- Phone / WhatsApp: 051-4928004, +92 311 1444473
- Timings: Monday to Saturday, 9:00 AM – 8:00 PM (Morning & Evening batches)
- Core Featured Programs:
  1. CCNA & CCNP Enterprise (Networking) — 10 Weeks | Routing, switching, VLANs, OSPF, BGP, enterprise lab topologies.
  2. Cyber Security & SOC — 12 Weeks | Ethical hacking, vulnerability assessment, firewall hardening, SIEM monitoring, incident response.
  3. Cloud & DevOps (AWS) — 10 Weeks | Linux admin, AWS core services, Docker containers, CI/CD pipelines, infrastructure automation.
  4. AI & Python Engineering — 10 Weeks | Modern Python, REST APIs, data workflows, LLM-powered applications.
- Training Model: Lab-first practical sessions, small batch sizes, certification exam preparation, and career guidance.
- Note on Fees/Admissions: Since exact batch fees vary by schedule and promotions, advise students to call 051-4928004 or +92 311 1444473 or visit the 6th Road campus for the latest fee structure and seat availability. Never invent specific PKR fee amounts unless framed as an estimate or ask them to confirm with the campus.`;

  const WELCOME_MARKDOWN = `Hello! I'm the **Corvit RWP AI Assistant**.

Ask me anything about:
- **Courses** (CCNA/CCNP, Cyber Security, Cloud & DevOps, AI & Python)
- **Campus location & timings** (6th Road, Rawalpindi)
- **Career paths** or choosing the right IT track`;

  // DOM Elements
  const chatbotRoot = document.getElementById("chatbotRoot");
  const chatLauncher = document.getElementById("chatLauncher");
  const chatPanel = document.getElementById("chatPanel");
  const closeChatBtn = document.getElementById("closeChatBtn");
  const clearChatBtn = document.getElementById("clearChatBtn");
  const headerChatBtn = document.getElementById("headerChatBtn");
  const heroChatBtn = document.getElementById("heroChatBtn");
  const chatMessages = document.getElementById("chatMessages");
  const chatForm = document.getElementById("chatForm");
  const chatInput = document.getElementById("chatInput");
  const sendBtn = document.getElementById("sendBtn");
  const quickPrompts = document.getElementById("quickPrompts");
  const keyFallbackBar = document.getElementById("keyFallbackBar");
  const keyFileInput = document.getElementById("keyFileInput");
  const keyStatusDot = document.getElementById("keyStatusDot");
  const modelLabel = document.getElementById("modelLabel");

  // State
  let groqApiKey = "";
  let activeModel = PRIMARY_MODEL;
  let isStreaming = false;
  let conversationHistory = [];

  // -------------------------------------------------------
  // Markdown Configuration & Safe Rendering
  // -------------------------------------------------------
  function configureMarked() {
    if (window.marked && typeof window.marked.setOptions === "function") {
      window.marked.setOptions({
        gfm: true,
        breaks: true,
      });
    }
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Fallback lightweight markdown parser in case CDN scripts are blocked/offline
  function fallbackMarkdownToHtml(md) {
    const codeBlocks = [];
    let text = md.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
      const idx = codeBlocks.length;
      const cls = lang ? ` class="language-${escapeHtml(lang)}"` : "";
      codeBlocks.push(`<pre><code${cls}>${escapeHtml(code.replace(/\n$/, ""))}</code></pre>`);
      return `@@CODEBLOCK_${idx}@@`;
    });

    text = escapeHtml(text);

    // Inline code
    text = text.replace(/`([^`\n]+)`/g, "<code>$1</code>");
    // Headings
    text = text.replace(/^### (.+)$/gm, "<h3>$1</h3>");
    text = text.replace(/^## (.+)$/gm, "<h2>$1</h2>");
    text = text.replace(/^# (.+)$/gm, "<h1>$1</h1>");
    // Blockquotes
    text = text.replace(/^&gt; (.+)$/gm, "<blockquote>$1</blockquote>");
    // Bold & italic
    text = text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    text = text.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
    // Links [text](url)
    text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>');

    // Simple unordered lists
    text = text.replace(/(?:^(?:-|\*) .+(?:\n|$))+/gm, (block) => {
      const items = block
        .trim()
        .split("\n")
        .map((line) => `<li>${line.replace(/^(?:-|\*) /, "")}</li>`)
        .join("");
      return `<ul>${items}</ul>`;
    });

    // Paragraphs
    text = text
      .split(/\n{2,}/)
      .map((chunk) => {
        const trimmed = chunk.trim();
        if (!trimmed) return "";
        if (/^<(h[1-6]|ul|ol|blockquote|pre|table)|^@@CODEBLOCK_/.test(trimmed)) {
          return trimmed;
        }
        return `<p>${trimmed.replace(/\n/g, "<br>")}</p>`;
      })
      .join("\n");

    text = text.replace(/@@CODEBLOCK_(\d+)@@/g, (_, idx) => codeBlocks[Number(idx)] || "");
    return text;
  }

  function renderMarkdown(markdownText) {
    const source = markdownText || "";
    let rawHtml = "";

    if (window.marked && typeof window.marked.parse === "function") {
      rawHtml = window.marked.parse(source);
    } else {
      rawHtml = fallbackMarkdownToHtml(source);
    }

    if (window.DOMPurify && typeof window.DOMPurify.sanitize === "function") {
      return window.DOMPurify.sanitize(rawHtml, {
        USE_PROFILES: { html: true },
      });
    }

    return rawHtml;
  }

  function enhanceMarkdownContainer(container) {
    // Open links safely in new tab
    container.querySelectorAll("a").forEach((a) => {
      a.setAttribute("target", "_blank");
      a.setAttribute("rel", "noopener noreferrer");
    });

    // Wrap tables for horizontal overflow
    container.querySelectorAll("table").forEach((table) => {
      if (table.parentElement?.classList.contains("table-wrap")) return;
      const wrap = document.createElement("div");
      wrap.className = "table-wrap";
      table.parentNode.insertBefore(wrap, table);
      wrap.appendChild(table);
    });

    // Wrap code blocks with language badge + copy button
    container.querySelectorAll("pre").forEach((pre) => {
      if (pre.parentElement?.classList.contains("code-block-wrap")) return;
      const codeEl = pre.querySelector("code");
      const langMatch = codeEl?.className?.match(/language-([a-zA-Z0-9_-]+)/);
      const lang = langMatch ? langMatch[1] : "code";

      const wrap = document.createElement("div");
      wrap.className = "code-block-wrap";

      const header = document.createElement("div");
      header.className = "code-block-header";

      const label = document.createElement("span");
      label.textContent = lang;

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "copy-code-btn";
      copyBtn.textContent = "Copy";
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(codeEl ? codeEl.textContent : pre.textContent);
          copyBtn.textContent = "Copied!";
          setTimeout(() => {
            copyBtn.textContent = "Copy";
          }, 1500);
        } catch {
          copyBtn.textContent = "Failed";
        }
      });

      header.appendChild(label);
      header.appendChild(copyBtn);
      pre.parentNode.insertBefore(wrap, pre);
      wrap.appendChild(header);
      wrap.appendChild(pre);
    });
  }

  // -------------------------------------------------------
  // API Key Loading from api_key.txt
  // -------------------------------------------------------
  function setKeyStatus(ready, labelText) {
    keyStatusDot.classList.toggle("is-ready", ready);
    keyStatusDot.classList.toggle("is-error", !ready);
    if (labelText) {
      modelLabel.textContent = labelText;
    } else {
      modelLabel.textContent = `Groq • ${activeModel}`;
    }
  }

  function isValidApiKey(value) {
    const trimmed = (value || "").trim();
    return trimmed.length > 10 && !/\s/.test(trimmed) && !trimmed.includes("<");
  }

  async function loadApiKey() {
    // 1. Try fetching api_key.txt directly (works when served over http://localhost or any web server)
    try {
      const res = await fetch(KEY_FILE_PATH, { cache: "no-store" });
      if (res.ok) {
        const key = (await res.text()).trim();
        if (isValidApiKey(key)) {
          groqApiKey = key;
          keyFallbackBar.hidden = true;
          setKeyStatus(true);
          return groqApiKey;
        }
      }
    } catch {
      // Expected when opened directly via file:// due to browser CORS policy
    }

    // 2. Check sessionStorage if user previously selected api_key.txt in this tab
    const cached = (sessionStorage.getItem(SESSION_KEY_STORAGE) || "").trim();
    if (isValidApiKey(cached)) {
      groqApiKey = cached;
      keyFallbackBar.hidden = true;
      setKeyStatus(true);
      return groqApiKey;
    }

    // 3. Prompt user to select api_key.txt via file picker fallback
    keyFallbackBar.hidden = false;
    setKeyStatus(false, "Load api_key.txt to connect");
    return "";
  }

  keyFileInput.addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const key = String(reader.result || "").trim();
      if (isValidApiKey(key)) {
        groqApiKey = key;
        sessionStorage.setItem(SESSION_KEY_STORAGE, key);
        keyFallbackBar.hidden = true;
        setKeyStatus(true);
      } else {
        setKeyStatus(false, "Invalid Groq key in txt file");
      }
    };
    reader.readAsText(file);
  });

  // -------------------------------------------------------
  // Chat UI Helpers
  // -------------------------------------------------------
  function scrollToBottom() {
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  function createBotAvatar() {
    const avatar = document.createElement("div");
    avatar.className = "msg-avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="3" y="8" width="18" height="12" rx="4" />
        <path d="M12 2v6" />
        <circle cx="9" cy="14" r="1.2" fill="currentColor" stroke="none" />
        <circle cx="15" cy="14" r="1.2" fill="currentColor" stroke="none" />
      </svg>
    `;
    return avatar;
  }

  function appendMessage(role, content, { isMarkdown = false, isError = false } = {}) {
    const row = document.createElement("div");
    row.className = `msg-row ${role}${isError ? " error" : ""}`;

    if (role === "assistant") {
      row.appendChild(createBotAvatar());
    }

    const bubble = document.createElement("div");
    bubble.className = `msg-bubble${isMarkdown ? " markdown-body" : ""}`;

    if (isMarkdown) {
      bubble.innerHTML = renderMarkdown(content);
      enhanceMarkdownContainer(bubble);
    } else {
      bubble.textContent = content;
    }

    row.appendChild(bubble);
    chatMessages.appendChild(row);
    scrollToBottom();
    return bubble;
  }

  function appendTypingBubble() {
    const row = document.createElement("div");
    row.className = "msg-row assistant";
    row.appendChild(createBotAvatar());

    const bubble = document.createElement("div");
    bubble.className = "msg-bubble markdown-body";
    bubble.innerHTML = `<div class="typing-dots" aria-label="Thinking"><span></span><span></span><span></span></div>`;

    row.appendChild(bubble);
    chatMessages.appendChild(row);
    scrollToBottom();
    return { row, bubble };
  }

  function resetChat() {
    conversationHistory = [];
    chatMessages.innerHTML = "";
    appendMessage("assistant", WELCOME_MARKDOWN, { isMarkdown: true });
    quickPrompts.hidden = false;
  }

  function setChatOpen(open) {
    chatbotRoot.classList.toggle("is-open", open);
    chatLauncher.setAttribute("aria-expanded", String(open));
    chatPanel.setAttribute("aria-hidden", String(!open));
    if (open) {
      setTimeout(() => chatInput.focus(), 180);
    }
  }

  // -------------------------------------------------------
  // Groq Streaming Request
  // -------------------------------------------------------
  async function callGroqStream(messagesPayload, modelName, onToken) {
    const response = await fetch(GROQ_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${groqApiKey}`,
      },
      body: JSON.stringify({
        model: modelName,
        messages: messagesPayload,
        temperature: 0.6,
        max_completion_tokens: 1024,
        stream: true,
      }),
    });

    if (!response.ok) {
      let errMsg = `HTTP ${response.status}`;
      try {
        const errJson = await response.json();
        errMsg = errJson?.error?.message || errMsg;
      } catch {
        // ignore parse failure
      }
      const err = new Error(errMsg);
      err.status = response.status;
      throw err;
    }

    if (!response.body) {
      const data = await response.json();
      const text = data?.choices?.[0]?.message?.content || "";
      onToken(text);
      return text;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let fullText = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || !line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (payload === "[DONE]") return fullText;

        try {
          const parsed = JSON.parse(payload);
          const delta = parsed?.choices?.[0]?.delta?.content;
          if (delta) {
            fullText += delta;
            onToken(fullText);
          }
        } catch {
          // ignore incomplete JSON lines
        }
      }
    }

    return fullText;
  }

  async function sendMessage(userText) {
    const text = userText.trim();
    if (!text || isStreaming) return;

    if (!groqApiKey) {
      await loadApiKey();
    }

    if (!groqApiKey) {
      appendMessage(
        "assistant",
        "API key not loaded yet. Please click **Load `api_key.txt`** above or run this folder with a local server (e.g., `python -m http.server 8000`).",
        { isMarkdown: true, isError: true }
      );
      return;
    }

    isStreaming = true;
    sendBtn.disabled = true;
    quickPrompts.hidden = true;

    appendMessage("user", text);
    conversationHistory.push({ role: "user", content: text });

    // Keep recent context compact
    const recentMessages = conversationHistory.slice(-12);
    const messagesPayload = [
      { role: "system", content: SYSTEM_PROMPT },
      ...recentMessages,
    ];

    const { row, bubble } = appendTypingBubble();

    const updateMarkdownBubble = (partialText) => {
      bubble.innerHTML = renderMarkdown(partialText);
      enhanceMarkdownContainer(bubble);
      scrollToBottom();
    };

    try {
      let replyText = "";
      try {
        replyText = await callGroqStream(messagesPayload, activeModel, updateMarkdownBubble);
      } catch (primaryErr) {
        // Fallback to instant model if primary model hits rate limits or model unavailability
        if (
          activeModel !== FALLBACK_MODEL &&
          (primaryErr.status === 429 || primaryErr.status === 404 || primaryErr.status === 400)
        ) {
          activeModel = FALLBACK_MODEL;
          setKeyStatus(true);
          replyText = await callGroqStream(messagesPayload, activeModel, updateMarkdownBubble);
        } else {
          throw primaryErr;
        }
      }

      if (!replyText.trim()) {
        replyText = "I received an empty response. Please try asking again.";
      }

      updateMarkdownBubble(replyText);
      conversationHistory.push({ role: "assistant", content: replyText });
    } catch (err) {
      row.classList.add("error");
      bubble.innerHTML = renderMarkdown(
        `**Unable to reach Groq API:** ${escapeHtml(err.message || "Network error")}\n\nPlease verify the key in \`api_key.txt\` and your internet connection.`
      );
      // Remove the failed user turn so retry stays clean
      conversationHistory.pop();
    } finally {
      isStreaming = false;
      sendBtn.disabled = false;
      chatInput.focus();
    }
  }

  // -------------------------------------------------------
  // Event Listeners
  // -------------------------------------------------------
  chatLauncher.addEventListener("click", () => {
    const willOpen = !chatbotRoot.classList.contains("is-open");
    setChatOpen(willOpen);
  });

  closeChatBtn.addEventListener("click", () => setChatOpen(false));

  headerChatBtn?.addEventListener("click", () => setChatOpen(true));
  heroChatBtn?.addEventListener("click", () => setChatOpen(true));

  clearChatBtn.addEventListener("click", () => {
    if (!isStreaming) {
      resetChat();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && chatbotRoot.classList.contains("is-open")) {
      setChatOpen(false);
    }
  });

  chatInput.addEventListener("input", () => {
    chatInput.style.height = "auto";
    chatInput.style.height = `${Math.min(chatInput.scrollHeight, 110)}px`;
  });

  chatInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      chatForm.requestSubmit();
    }
  });

  chatForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = chatInput.value;
    if (!val.trim() || isStreaming) return;
    chatInput.value = "";
    chatInput.style.height = "auto";
    sendMessage(val);
  });

  quickPrompts.addEventListener("click", (e) => {
    const btn = e.target.closest(".prompt-chip");
    if (!btn || isStreaming) return;
    const prompt = btn.getAttribute("data-prompt");
    if (prompt) {
      sendMessage(prompt);
    }
  });

  // Initialize
  configureMarked();
  resetChat();
  loadApiKey();
})();
