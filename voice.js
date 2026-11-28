(() => {
  "use strict";

  const button = document.getElementById("zeydal-voice-toggle");

  if (!button) {
    console.warn("ZEYDAL AI: Sesli görüşme düğmesi bulunamadı.");
    return;
  }

  const SYSTEM_NAME = "ZEYDAL AI";
  const CHAT_API_URL =
    "https://zeydal-api.zeydal-dev.workers.dev/api/chat";

  const SpeechRecognition =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

  let recognition = null;
  let active = false;
  let listening = false;
  let speaking = false;
  let busy = false;
  let manualStop = false;
  let stopFallbackTimer = null;

  const conversationHistory = [];

  function prepareSpeechText(text) {
    let speechText = String(text);

    speechText = speechText.replace(/<[^>]*>/g, " ");

    speechText = speechText
      .replace(/\*\*(.*?)\*\*/gs, "$1")
      .replace(/\*(.*?)\*/gs, "$1")
      .replace(/__(.*?)__/gs, "$1")
      .replace(/_(.*?)_/gs, "$1")
      .replace(/`([^`]*)`/g, "$1");

    speechText = speechText.replace(
      /Z[\s.,;:_-]*E[\s.,;:_-]*Y[\s.,;:_-]*D[\s.,;:_-]*A[\s.,;:_-]*L/gi,
      "zey-dal"
    );

    speechText = speechText.replace(
      /\bZEYDAL\b/gi,
      "zey-dal"
    );

    speechText = speechText.replace(/[*_#~`]/g, " ");

    return speechText.replace(/\s+/g, " ").trim();
  }

  function setButton(text, disabled = false) {
    button.textContent = text;
    button.disabled = disabled;
  }

  function notify(type, detail = {}) {
    window.dispatchEvent(
      new CustomEvent("zeydal:voice", {
        detail: { type, ...detail }
      })
    );
  }

  function setStatus(status) {
    notify("status", { status });
  }

  button.addEventListener("click", () => {
    if (active) {
      stopVoice();
    } else {
      startVoice();
    }
  });

  function startVoice() {
    if (active) return;

    if (!SpeechRecognition) {
      alert("Tarayıcınız ses tanımayı desteklemiyor. Google Chrome kullanın.");
      return;
    }

    if (!window.speechSynthesis) {
      alert("Tarayıcınız seslendirme özelliğini desteklemiyor.");
      return;
    }

    active = true;
    busy = false;
    speaking = false;
    manualStop = false;
    conversationHistory.length = 0;

    clearTimeout(stopFallbackTimer);

    recognition = new SpeechRecognition();

    recognition.lang = "tr-TR";
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      listening = true;

      if (!busy && !speaking) {
        setButton("🎙️ Seni dinliyorum...");
        setStatus("listening");
      }
    };

    recognition.onresult = async (event) => {
      for (
        let i = event.resultIndex;
        i < event.results.length;
        i++
      ) {
        if (!event.results[i].isFinal) continue;

        const transcript =
          event.results[i][0].transcript.trim();

        if (!transcript || (!active && !manualStop) || busy) {
          continue;
        }

        notify("user-transcription", {
          text: transcript
        });

        await sendToZeydal(transcript);
      }
    };

    recognition.onerror = (event) => {
      console.error(
        SYSTEM_NAME + " konuşma tanıma hatası:",
        event.error
      );

      if (event.error === "not-allowed") {
        notify("error", {
          message: "Mikrofon izni verilmedi."
        });

        stopVoice();

        alert("Lütfen tarayıcı ayarlarından mikrofon izni verin.");
        return;
      }

      if (event.error === "audio-capture") {
        notify("error", {
          message: "Mikrofon bulunamadı."
        });

        stopVoice();
      }
    };

    recognition.onend = () => {
      listening = false;

      if (manualStop) {
        clearTimeout(stopFallbackTimer);

        // Son konuşma sonucunun işlenmesine zaman tanı.
        stopFallbackTimer = setTimeout(() => {
          if (manualStop && !busy && !speaking) {
            finishVoice();
          }
        }, 700);

        return;
      }

      if (active && !busy && !speaking) {
        restartRecognition();
      }
    };

    try {
      recognition.start();

      setButton("🎙️ Bağlanıyor...", true);
      setStatus("connecting");

      setTimeout(() => {
        if (!active) return;

        setButton("🎙️ Seni dinliyorum...");
        setStatus("listening");
        notify("connected");
      }, 500);

    } catch (error) {
      console.error(error);
      stopVoice();

      alert(
        "ZEYDAL AI mikrofonu başlatamadı: " +
        error.message
      );
    }
  }

  function restartRecognition() {
    if (
      !active ||
      busy ||
      speaking ||
      listening ||
      !recognition
    ) {
      return;
    }

    try {
      recognition.start();
    } catch (error) {
      console.warn(
        SYSTEM_NAME + ": Dinleme yeniden başlatılamadı.",
        error
      );
    }
  }

  async function sendToZeydal(message) {
    if ((!active && !manualStop) || busy) return;

    busy = true;

    setButton("ZEYDAL AI düşünüyor...");
    setStatus("thinking");

    try {
      conversationHistory.push({
        role: "user",
        content: message
      });

      const response = await fetch(CHAT_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          messages: conversationHistory.slice(-12)
        })
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error?.message ||
          result.error ||
          result.message ||
          "ZEYDAL AI bağlantı hatası."
        );
      }

      const reply =
        result.reply ||
        result.data?.reply ||
        result.response ||
        result.text ||
        result.data?.text ||
        result.candidates?.[0]?.content?.parts
          ?.map(part => part.text || "")
          .join("") ||
        "";

      if (!reply || typeof reply !== "string") {
        throw new Error(
          "ZEYDAL AI'den geçerli bir cevap alınamadı."
        );
      }

      conversationHistory.push({
        role: "assistant",
        content: reply
      });

      notify("assistant-text", {
        text: reply
      });

      await speakReply(reply);

    } catch (error) {
      console.error(
        SYSTEM_NAME + " API hatası:",
        error
      );

      notify("error", {
        message: error.message
      });

      alert(
        "ZEYDAL AI cevap veremedi:\n" +
        error.message
      );

      busy = false;

      if (manualStop) {
        clearTimeout(stopFallbackTimer);
        finishVoice();
      } else if (active) {
        setButton("🎙️ Seni dinliyorum...");
        setStatus("listening");
        restartRecognition();
      }
    }
  }

  function speakReply(text) {
    return new Promise((resolve) => {
      if (!active) {
        busy = false;
        resolve();
        return;
      }

      speaking = true;

      if (recognition && listening) {
        try {
          recognition.stop();
        } catch (_) {}
      }

      window.speechSynthesis.cancel();

      const speechText = prepareSpeechText(text);

      const utterance =
        new SpeechSynthesisUtterance(speechText);

      utterance.lang = "tr-TR";
      utterance.rate = 1;
      utterance.pitch = 1;
      utterance.volume = 1;

      const voices =
        window.speechSynthesis.getVoices();

      const turkishVoice = voices.find(voice =>
        voice.lang.toLowerCase().startsWith("tr")
      );

      if (turkishVoice) {
        utterance.voice = turkishVoice;
      }

      utterance.onstart = () => {
        if (!active) return;

        setButton("🔊 ZEYDAL AI konuşuyor...");
        setStatus("speaking");
      };

      utterance.onend = () => {
        speaking = false;
        busy = false;
        resolve();

        if (manualStop) {
          clearTimeout(stopFallbackTimer);
          finishVoice();
        } else if (active) {
          setButton("🎙️ Seni dinliyorum...");
          setStatus("listening");

          setTimeout(() => {
            restartRecognition();
          }, 300);
        }
      };

      utterance.onerror = (event) => {
        console.error(
          SYSTEM_NAME + " seslendirme hatası:",
          event
        );

        speaking = false;
        busy = false;
        resolve();

        if (manualStop) {
          clearTimeout(stopFallbackTimer);
          finishVoice();
        } else if (active) {
          restartRecognition();
        }
      };

      window.speechSynthesis.speak(utterance);
    });
  }

  function finishVoice() {
    clearTimeout(stopFallbackTimer);
    stopFallbackTimer = null;

    active = false;
    listening = false;
    speaking = false;
    busy = false;
    manualStop = false;

    if (recognition) {
      try {
        recognition.onend = null;
        recognition.stop();
      } catch (_) {}

      recognition = null;
    }

    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }

    setButton("🎙️ Sesli Görüşme");
    setStatus("disconnected");
    notify("disconnected");

    console.log(
      SYSTEM_NAME + ": Sesli görüşme kapatıldı."
    );
  }

  function stopVoice() {
    if (!active && !recognition) return;

    manualStop = true;

    if (speaking) {
      finishVoice();
      return;
    }

    if (recognition && listening) {
      try {
        recognition.stop();
      } catch (error) {
        console.warn(
          SYSTEM_NAME + ": Mikrofon durdurulamadı.",
          error
        );

        if (!busy) finishVoice();
      }

      return;
    }

    if (!busy) {
      finishVoice();
    }
  }

  console.log(
    SYSTEM_NAME + ": Sesli görüşme sistemi hazır."
  );

})();
