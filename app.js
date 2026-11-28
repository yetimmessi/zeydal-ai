
(() => {
  "use strict";

  const SYSTEM_NAME = "ZEYDAL AI";
  const HISTORY_LIMIT = 12;

  const state = {
    history: [],
    conversationId: null,
    busy: false
  };

  function notify(name, detail = {}) {
    window.dispatchEvent(
      new CustomEvent(`zeydal:${name}`, { detail })
    );
  }

  function getAuth() {
    if (
      !window.ZEYDAL_AUTH ||
      typeof window.ZEYDAL_AUTH.request !== "function"
    ) {
      throw new Error("ZEYDAL_AUTH bulunamadı. auth.js dosyasını kontrol et.");
    }

    return window.ZEYDAL_AUTH;
  }

  function getElements() {
    return {
      input: document.querySelector(
        "#message-input, #chat-input, #user-input, textarea[name='message']"
      ),
      sendButton: document.querySelector(
        "#send-button, #send-btn, #sendMessage, [data-action='send']"
      ),
      chat: document.querySelector(
        "#chat-messages, #messages, #chat-container, #chat"
      )
    };
  }

  function createMessageElement(role, message) {
    const item = document.createElement("div");
    item.className = `message ${role}-message`;
    item.dataset.role = role;

    const content = document.createElement("div");
    content.className = "message-content";
    content.textContent = message;

    item.appendChild(content);
    return item;
  }

  function renderMessage(role, message) {
    const { chat } = getElements();

    if (!chat) {
      notify("message-render", { role, message });
      return;
    }

    chat.appendChild(createMessageElement(role, message));
    chat.scrollTop = chat.scrollHeight;
  }

  function addHistory(role, content) {
    state.history.push({ role, content });

    if (state.history.length > HISTORY_LIMIT) {
      state.history = state.history.slice(-HISTORY_LIMIT);
    }
  }

  function extractReply(result) {
    return (
      result?.reply ||
      result?.data?.reply ||
      result?.response ||
      result?.text ||
      result?.message ||
      ""
    );
  }

  async function sendMessage(message, options = {}) {
    const text = String(message || "").trim();

    if (!text) return null;

    if (state.busy) {
      notify("status", { status: "busy" });
      return null;
    }

    state.busy = true;
    notify("status", { status: "sending" });

    try {
      renderMessage("user", text);
      addHistory("user", text);

      const payload = {
        message: text,
        history: state.history.slice(0, -1),
        conversation_id: state.conversationId
      };

      const result = await getAuth().request("chat", payload);

      if (result?.success === false) {
        throw new Error(result.message || "Mesaj gönderilemedi.");
      }

      const reply = extractReply(result);

      if (!reply) {
        throw new Error("ZEYDAL AI boş yanıt döndürdü.");
      }

      state.conversationId =
        result?.conversation_id ||
        result?.data?.conversation_id ||
        state.conversationId;

      addHistory("assistant", reply);
      renderMessage("assistant", reply);

      notify("assistant-text", { text: reply, reply });
      notify("assistant-reply", { reply, text: reply });
      notify("message-sent", { message: text, reply });

      if (options.speak === true) {
        notify("speak", { text: reply });
      }

      return reply;

    } catch (error) {
      console.error(`${SYSTEM_NAME} error:`, error);

      notify("error", {
        message: error.message || "Bir hata oluştu."
      });

      renderMessage("system", error.message || "Bir hata oluştu.");

      return null;

    } finally {
      state.busy = false;
      notify("status", { status: "idle" });
    }
  }

  function bindInterface() {
    const { input, sendButton } = getElements();

    if (sendButton && !sendButton.dataset.zeydalBound) {
      sendButton.dataset.zeydalBound = "true";

      sendButton.addEventListener("click", async (event) => {
        event.preventDefault();

        if (!input) return;

        const message = input.value.trim();
        if (!message) return;

        input.value = "";

        await sendMessage(message);
      });
    }

    if (input && !input.dataset.zeydalBound) {
      input.dataset.zeydalBound = "true";

      input.addEventListener("keydown", async (event) => {
        if (
          event.key === "Enter" &&
          !event.shiftKey &&
          !event.isComposing
        ) {
          event.preventDefault();

          const message = input.value.trim();
          if (!message || state.busy) return;

          input.value = "";
          await sendMessage(message);
        }
      });
    }
  }

  function restoreHistory(history = []) {
    state.history = Array.isArray(history) ? history.slice(-HISTORY_LIMIT) : [];
  }

  function getHistory() {
    return state.history.map(item => ({ ...item }));
  }

  function getState() {
    return {
      busy: state.busy,
      conversationId: state.conversationId,
      history: getHistory()
    };
  }

  window.ZEYDAL_CHAT = {
    sendMessage,
    restoreHistory,
    getHistory,
    getState
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindInterface);
  } else {
    bindInterface();
  }

  console.log(`${SYSTEM_NAME} app.js hazır.`);
})();

