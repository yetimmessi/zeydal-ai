(() => {
  "use strict";

  const button = document.getElementById("zeydal-voice-toggle");
  const input = document.getElementById("zeydal-chat-input");
  const form = document.getElementById("zeydal-chat-form");
  const messages = document.getElementById("zeydal-chat-messages");
  const status = document.getElementById("zeydal-voice-status");

  const SpeechRecognition =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

  let recognition = null;
  let active = false;
  let stopping = false;
  let pendingTranscript = "";
  let waitingForReply = false;
  let replyObserver = null;
  let speechTimeout = null;

  if (!button || !input || !form || !messages) {
    console.error("ZEYDAL AI: Sesli görüşme öğeleri bulunamadı.");
    return;
  }

  function setStatus(text) {
    if (status) status.textContent = text;
  }

  function setButton(text) {
    button.textContent = text;
  }

  function speak(text) {
    if (!text || !window.speechSynthesis) return;

    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "tr-TR";
    utterance.rate = 1;
    utterance.pitch = 1;
    utterance.volume = 1;

    const voices = window.speechSynthesis.getVoices();
    const turkishVoice = voices.find(v =>
      v.lang && v.lang.toLowerCase().startsWith("tr")
    );

    if (turkishVoice) {
      utterance.voice = turkishVoice;
    }

    utterance.onstart = () => {
      setButton("🔊 ZEYDAL AI konuşuyor...");
      setStatus("ZEYDAL AI sesli yanıt veriyor.");
    };

    utterance.onend = () => {
      setButton("🎙️ Sesli Görüşme");
      setStatus("Sesli yanıt tamamlandı.");
    };

    utterance.onerror = (event) => {
      console.error("Seslendirme hatası:", event);
      setButton("🎙️ Sesli Görüşme");
      setStatus("Seslendirme yapılamadı.");
    };

    window.speechSynthesis.speak(utterance);
  }

  function watchAssistantReply() {
    if (replyObserver) {
      replyObserver.disconnect();
    }

    waitingForReply = true;

    replyObserver = new MutationObserver(() => {
      if (!waitingForReply) return;

      const assistantMessages = messages.querySelectorAll(
        ".assistant-message"
      );

      if (!assistantMessages.length) return;

      const lastMessage =
        assistantMessages[assistantMessages.length - 1];

      const textElement = lastMessage.querySelector("p");
      if (!textElement) return;

      const reply = textElement.textContent.trim();

      if (
        !reply ||
        reply === "ZEYDAL AI yanıt hazırlıyor..." ||
        reply.startsWith("Bağlantı sorunu:")
      ) {
        return;
      }

      waitingForReply = false;

      if (replyObserver) {
        replyObserver.disconnect();
        replyObserver = null;
      }

      clearTimeout(speechTimeout);

      speak(reply);
    });

    replyObserver.observe(messages, {
      childList: true,
      subtree: true,
      characterData: true
    });

    // Sunucu yanıt vermezse sonsuza kadar bekleme.
    speechTimeout = setTimeout(() => {
      if (!waitingForReply) return;

      waitingForReply = false;

      if (replyObserver) {
        replyObserver.disconnect();
        replyObserver = null;
      }

      setButton("🎙️ Sesli Görüşme");
      setStatus("ZEYDAL AI yanıtı beklenirken zaman aşımı oluştu.");
    }, 60000);
  }

  function finish() {
    active = false;
    stopping = false;
    recognition = null;
    setButton("🎙️ Sesli Görüşme");
  }

  function sendTranscript() {
    const text = pendingTranscript.trim();
    pendingTranscript = "";

    if (!text) {
      finish();
      setStatus("Konuşma algılanmadı. Tekrar deneyebilirsin.");
      return;
    }

    // Kullanıcının oturumunu ve normal sohbet gönderimini kullan.
    input.value = text;

    watchAssistantReply();

    form.dispatchEvent(
      new Event("submit", {
        bubbles: true,
        cancelable: true
      })
    );

    setStatus("Mesaj gönderildi. ZEYDAL AI yanıtı bekleniyor.");
    finish();
  }

  function startVoice() {
    if (active) return;

    if (!SpeechRecognition) {
      alert("Tarayıcın ses tanımayı desteklemiyor. Google Chrome kullan.");
      return;
    }

    if (!window.speechSynthesis) {
      alert("Tarayıcın seslendirme özelliğini desteklemiyor.");
      return;
    }

    recognition = new SpeechRecognition();
    recognition.lang = "tr-TR";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    active = true;
    stopping = false;
    pendingTranscript = "";

    recognition.onstart = () => {
      setButton("⏹️ Mikrofonu kapat");
      setStatus("Seni dinliyorum. Konuşabilirsin.");
    };

    recognition.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];

        if (!result.isFinal) continue;

        const transcript = result[0].transcript.trim();

        if (transcript) {
          pendingTranscript +=
            (pendingTranscript ? " " : "") + transcript;
        }
      }
    };

    recognition.onerror = (event) => {
      console.error("ZEYDAL AI mikrofon hatası:", event.error);

      if (event.error === "not-allowed") {
        setStatus("Mikrofon izni verilmedi.");
        finish();
        alert("Tarayıcı ayarlarından mikrofon izni vermelisin.");
      } else if (event.error !== "no-speech" &&
                 event.error !== "aborted") {
        setStatus("Ses tanıma hatası: " + event.error);
      }
    };

    recognition.onend = () => {
      if (stopping) {
        sendTranscript();
      }
    };

    try {
      recognition.start();
    } catch (error) {
      console.error(error);
      finish();
      setStatus("Mikrofon başlatılamadı.");
    }
  }

  function stopVoice() {
    if (!active || !recognition) return;

    stopping = true;
    active = false;

    setButton("⏳ Mesaj gönderiliyor...");
    setStatus("Konuşmanın son kısmı hazırlanıyor.");

    try {
      recognition.stop();
    } catch (error) {
      console.error(error);
      sendTranscript();
    }
  }

  button.addEventListener("click", () => {
    if (active) {
      stopVoice();
    } else {
      startVoice();
    }
  });

  console.log("ZEYDAL AI: Sesli giriş ve sesli yanıt sistemi hazır.");
})();
