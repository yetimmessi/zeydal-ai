
(() => {
  "use strict";

  const button = document.getElementById("zeydal-voice-toggle");
  const input = document.getElementById("zeydal-chat-input");
  const form = document.getElementById("zeydal-chat-form");
  const status = document.getElementById("zeydal-voice-status");

  const SpeechRecognition =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

  if (!button || !input || !form) {
    console.error("ZEYDAL AI: Sesli görüşme öğeleri bulunamadı.");
    return;
  }

  if (!SpeechRecognition) {
    button.addEventListener("click", () => {
      alert("Ses tanıma desteklenmiyor. Google Chrome kullan.");
    });
    return;
  }

  let recognition = null;
  let active = false;
  let stopping = false;
  let pendingTranscript = "";
  let sending = false;

  function setStatus(message) {
    if (status) status.textContent = message;
  }

  function setButton(message) {
    button.textContent = message;
  }

  function startVoice() {
    if (active || sending) return;

    recognition = new SpeechRecognition();

    recognition.lang = "tr-TR";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    active = true;
    stopping = false;
    pendingTranscript = "";

    recognition.onstart = () => {
      setButton("🎙️ Dinliyorum...");
      setStatus("Seni dinliyorum. Konuşabilirsin.");
    };

    recognition.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0].transcript.trim();

        if (!text || !result.isFinal) continue;

        pendingTranscript +=
          (pendingTranscript ? " " : "") + text;

        setStatus("Konuşman algılandı. Mikrofonu kapatınca gönderilecek.");
      }
    };

    recognition.onerror = (event) => {
      console.error("ZEYDAL AI ses hatası:", event.error);

      if (event.error === "not-allowed") {
        setStatus("Mikrofon izni verilmedi.");
        finish();
        alert("Tarayıcıdan mikrofon izni vermelisin.");
      } else if (event.error !== "no-speech" && event.error !== "aborted") {
        setStatus("Ses tanıma hatası: " + event.error);
      }
    };

    recognition.onend = () => {
      if (stopping) {
        sendTranscript();
        return;
      }

      if (active && recognition) {
        try {
          recognition.start();
        } catch (error) {
          console.warn("Dinleme yeniden başlatılamadı:", error);
        }
      }
    };

    try {
      recognition.start();
      setButton("⏹️ Mikrofonu kapat");
    } catch (error) {
      console.error(error);
      finish();
      setStatus("Mikrofon başlatılamadı.");
    }
  }

  function stopVoice() {
    if (!active || !recognition) return;

    // Son konuşma sonucunu almadan oturumu kapatma.
    stopping = true;
    active = false;

    setButton("⏳ Konuşma gönderiliyor...");
    setStatus("Son konuşman hazırlanıyor...");

    try {
      recognition.stop();
    } catch (error) {
      console.warn(error);
      sendTranscript();
    }
  }

  function sendTranscript() {
    if (sending) return;

    const message = pendingTranscript.trim();

    if (!message) {
      finish();
      setStatus("Konuşma algılanmadı. Tekrar deneyebilirsin.");
      return;
    }

    sending = true;
    pendingTranscript = "";

    // Mesajı ana sohbet kutusuna aktar.
    input.value = message;

    // Normal yazılı mesaj gönderme işlemini çalıştır.
    const submitEvent = new Event("submit", {
      bubbles: true,
      cancelable: true
    });

    form.dispatchEvent(submitEvent);

    setStatus("Mesaj ZEYDAL AI'ye gönderildi.");

    finish();

    // Bir sonraki sesli görüşmeye hazırla.
    setTimeout(() => {
      sending = false;
      setStatus("Sesli görüşme hazır.");
    }, 1200);
  }

  function finish() {
    active = false;
    stopping = false;

    if (recognition) {
      recognition.onend = null;

      try {
        recognition.abort();
      } catch (_) {}

      recognition = null;
    }

    setButton("🎙️ Sesli Görüşme");
  }

  button.addEventListener("click", () => {
    if (active) {
      stopVoice();
    } else {
      startVoice();
    }
  });

  console.log("ZEYDAL AI: Sesli mesaj gönderme sistemi hazır.");
})();
