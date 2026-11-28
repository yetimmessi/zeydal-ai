
(() => {
  "use strict";

  // ==========================================
  // ZEYDAL AI - SESLİ ASİSTAN
  // Genel sürüm
  // Yazılı sohbetle aynı API altyapısı
  // ==========================================

  const SYSTEM_NAME = "ZEYDAL AI";

  const button = document.getElementById("zeydal-voice-toggle");
  const statusElement = document.getElementById("zeydal-voice-status");

  if (!button) {
    console.warn(SYSTEM_NAME + ": Mikrofon düğmesi bulunamadı.");
    return;
  }

  const SpeechRecognition =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

  let recognition = null;

  let active = false;
  let listening = false;
  let speaking = false;
  let busy = false;
  let shouldRestart = false;
  let restartTimer = null;

  const conversationHistory = [];

  let conversationId =
    window.currentConversationId ||
    window.conversationId ||
    null;

  // ==========================================
  // OLAYLAR
  // ==========================================

  function notify(type, detail = {}) {
    window.dispatchEvent(
      new CustomEvent("zeydal:voice", {
        detail: { type, ...detail }
      })
    );
  }

  function setButton(text, disabled = false) {
    button.textContent = text;
    button.disabled = disabled;
  }

  function setStatus(status, message = "") {
    if (statusElement) {
      statusElement.textContent = message;
    }

    notify("status", { status, message });
  }

  // ==========================================
  // API CEVABINI OKU
  // ==========================================

  function extractReply(result) {
    if (!result) return "";

    if (typeof result === "string") {
      return result;
    }

    return (
      result.reply ||
      result.data?.reply ||
      result.response ||
      result.text ||
      result.data?.text ||
      result.result?.reply ||
      result.candidates?.[0]?.content?.parts
        ?.map(part => part.text || "")
        .join("") ||
      ""
    );
  }

  // ==========================================
  // ZEYDAL AI API BAĞLANTISI
  // Yazılı sohbetle aynı kimlik doğrulama
  // ==========================================

  async function sendToZeydal(message) {
    if (!active || busy) return;

    busy = true;

    // AI cevap verirken mikrofon dinlemesin.
    stopRecognition();

    setButton("⏳", true);
    setStatus("thinking", "ZEYDAL AI düşünüyor...");

    try {
      const auth = window.ZEYDAL_AUTH;

      if (!auth || typeof auth.request !== "function") {
        throw new Error(
          "ZEYDAL AI API bağlantısı bulunamadı. auth.js dosyasını kontrol edin."
        );
      }

      conversationHistory.push({
        role: "user",
        content: message
      });

      const payload = {
        message: message,
        history: conversationHistory.slice(-12)
      };

      if (conversationId) {
        payload.conversation_id = conversationId;
      }

      const result = await auth.request("chat", payload);

      if (!active) return;

      if (result?.success === false) {
        throw new Error(
          result.error?.message ||
          result.error ||
          result.message ||
          "ZEYDAL AI isteği başarısız oldu."
        );
      }

      const reply = extractReply(result);

      if (!reply || typeof reply !== "string") {
        throw new Error(
          "ZEYDAL AI geçerli bir cevap döndürmedi."
        );
      }

      conversationHistory.push({
        role: "assistant",
        content: reply
      });

      // Kullanıcı arayüzüne AI cevabını bildir.
      notify("assistant-text", {
        text: reply
      });

      // Diğer uygulama bileşenlerinin de kullanabilmesi için.
      window.dispatchEvent(
        new CustomEvent("zeydal:assistant-reply", {
          detail: { text: reply, source: "voice" }
        })
      );

      await speakReply(reply);

    } catch (error) {
      console.error(
        SYSTEM_NAME + " API hatası:",
        error
      );

      notify("error", {
        message: error.message
      });

      busy = false;

      if (active) {
        setButton("🎙️", false);
        setStatus("error", error.message);
        scheduleRestart();
      }
    }
  }

  // ==========================================
  // MİKROFONU DURDUR
  // ==========================================

  function stopRecognition() {
    if (!recognition || !listening) return;

    try {
      recognition.stop();
    } catch (error) {
      console.warn(
        SYSTEM_NAME + ": Mikrofon durdurulamadı.",
        error
      );
    }
  }

  // ==========================================
  // MİKROFONU BAŞLAT
  // ==========================================

  function startVoice() {
    if (active) return;

    if (!SpeechRecognition) {
      alert(
        "Tarayıcınız ses tanımayı desteklemiyor. Chrome kullanmayı deneyin."
      );
      return;
    }

    if (!window.speechSynthesis) {
      alert("Tarayıcınız seslendirmeyi desteklemiyor.");
      return;
    }

    active = true;
    busy = false;
    speaking = false;
    listening = false;
    shouldRestart = true;

    conversationHistory.length = 0;

    recognition = new SpeechRecognition();

    recognition.lang = "tr-TR";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      listening = true;

      if (active && !busy && !speaking) {
        setButton("🎙️", false);
        setStatus("listening", "Seni dinliyorum...");
      }
    };

    recognition.onresult = async (event) => {
      if (!active || busy) return;

      const result =
        event.results[event.results.length - 1];

      if (!result || !result.isFinal) return;

      const transcript =
        result[0].transcript.trim();

      if (!transcript) return;

      notify("user-transcription", {
        text: transcript
      });

      setStatus("sending", "Mesajın gönderiliyor...");

      await sendToZeydal(transcript);
    };

    recognition.onerror = (event) => {
      console.error(
        SYSTEM_NAME + " konuşma tanıma hatası:",
        event.error
      );

      if (event.error === "not-allowed" ||
          event.error === "service-not-allowed") {
        notify("error", {
          message: "Mikrofon izni verilmedi."
        });

        stopVoice();

        alert(
          "Lütfen tarayıcı ayarlarından mikrofon izni verin."
        );
        return;
      }

      if (event.error === "audio-capture") {
        notify("error", {
          message: "Mikrofon bulunamadı."
        });

        stopVoice();
        return;
      }

      if (event.error === "network") {
        setStatus(
          "error",
          "Ses tanıma bağlantısı kesildi."
        );
      }
    };

    recognition.onend = () => {
      listening = false;

      if (active && shouldRestart && !busy && !speaking) {
        scheduleRestart();
      }
    };

    startRecognition();
  }

  // ==========================================
  // MİKROFONU BAŞLATMA YARDIMCISI
  // ==========================================

  function startRecognition() {
    if (
      !active ||
      !recognition ||
      listening ||
      busy ||
      speaking ||
      !shouldRestart
    ) {
      return;
    }

    try {
      recognition.start();
    } catch (error) {
      console.warn(
        SYSTEM_NAME + ": Mikrofon başlatılamadı.",
        error
      );

      scheduleRestart();
    }
  }

  // ==========================================
  // DİNLEMEYİ GÜVENLİ ŞEKİLDE YENİDEN BAŞLAT
  // ==========================================

  function scheduleRestart() {
    if (!active || !shouldRestart || busy || speaking) {
      return;
    }

    clearTimeout(restartTimer);

    restartTimer = setTimeout(() => {
      if (
        active &&
        shouldRestart &&
        !busy &&
        !speaking &&
        !listening
      ) {
        startRecognition();
      }
    }, 500);
  }

  // ==========================================
  // TÜRKÇE SESİ BUL
  // ==========================================

  function getTurkishVoice() {
    const voices = window.speechSynthesis.getVoices();

    return (
      voices.find(voice =>
        voice.lang.toLowerCase() === "tr-tr"
      ) ||
      voices.find(voice =>
        voice.lang.toLowerCase().startsWith("tr")
      ) ||
      null
    );
  }

  // ==========================================
  // ZEYDAL AI CEVABINI SESLENDİR
  // ==========================================

  function speakReply(text) {
    return new Promise((resolve) => {
      if (!active) {
        busy = false;
        resolve();
        return;
      }

      speaking = true;

      stopRecognition();

      window.speechSynthesis.cancel();

      const utterance =
        new SpeechSynthesisUtterance(text);

      utterance.lang = "tr-TR";
      utterance.rate = 1;
      utterance.pitch = 1;
      utterance.volume = 1;

      const voice = getTurkishVoice();

      if (voice) {
        utterance.voice = voice;
      }

      let finished = false;

      function finishSpeaking() {
        if (finished) return;

        finished = true;
        speaking = false;
        busy = false;

        if (active) {
          setButton("🎙️", false);
          setStatus("listening", "Seni dinliyorum...");
          scheduleRestart();
        }

        resolve();
      }

      utterance.onstart = () => {
        if (!active) return;

        setButton("🔊", false);
        setStatus(
          "speaking",
          "ZEYDAL AI konuşuyor..."
        );
      };

      utterance.onend = finishSpeaking;

      utterance.onerror = (event) => {
        console.error(
          SYSTEM_NAME + " seslendirme hatası:",
          event.error
        );

        finishSpeaking();
      };

      window.speechSynthesis.speak(utterance);
    });
  }

  // ==========================================
  // SESLİ GÖRÜŞMEYİ DURDUR
  // ==========================================

  function stopVoice() {
    if (!active && !recognition) return;

    active = false;
    listening = false;
    speaking = false;
    busy = false;
    shouldRestart = false;

    clearTimeout(restartTimer);

    if (recognition) {
      try {
        recognition.onend = null;
        recognition.onerror = null;
        recognition.onresult = null;
        recognition.stop();
      } catch (_) {}

      recognition = null;
    }

    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }

    setButton("🎙️", false);

    setStatus(
      "disconnected",
      "Sesli görüşme sona erdi."
    );

    notify("disconnected");

    console.log(
      SYSTEM_NAME + ": Sesli görüşme kapatıldı."
    );
  }

  // ==========================================
  // MİKROFON DÜĞMESİ
  // ==========================================

  button.addEventListener("click", () => {
    if (active) {
      stopVoice();
    } else {
      startVoice();
    }
  });

  // ==========================================
  // TÜRKÇE SESLER YÜKLENDİĞİNDE HAZIR OL
  // ==========================================

  if (window.speechSynthesis) {
    window.speechSynthesis.onvoiceschanged = () => {
      getTurkishVoice();
    };
  }

  console.log(
    SYSTEM_NAME + ": Sesli asistan hazır."
  );

})();
