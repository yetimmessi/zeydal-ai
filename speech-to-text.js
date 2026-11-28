
(function () {
  "use strict";

  const SpeechRecognition =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

  let recognition = null;
  let isListening = false;

  function initSpeechToText() {
    const micButton = document.getElementById("micButton");
    const messageInput =
      document.getElementById("messageInput");

    if (!micButton || !messageInput) {
      console.error("ZEYDAL AI: Mikrofon veya mesaj kutusu bulunamadı.");
      return;
    }

    if (!SpeechRecognition) {
      console.error("Bu tarayıcı konuşmayı yazıya çevirmeyi desteklemiyor.");
      micButton.disabled = true;
      return;
    }

    recognition = new SpeechRecognition();

    recognition.lang = "tr-TR";
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    let finalTranscript = "";

    micButton.addEventListener("click", function () {
      if (isListening) {
        recognition.stop();
        return;
      }

      finalTranscript = "";

      try {
        recognition.start();
      } catch (error) {
        console.error("Mikrofon başlatılamadı:", error);
      }
    });

    recognition.onstart = function () {
      isListening = true;
      micButton.classList.add("recording");
      micButton.setAttribute("aria-label", "Dinlemeyi durdur");
      console.log("ZEYDAL AI dinliyor...");
    };

    recognition.onresult = function (event) {
      let interimTranscript = "";

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;

        if (event.results[i].isFinal) {
          finalTranscript += transcript + " ";
        } else {
          interimTranscript += transcript;
        }
      }

      messageInput.value =
        (finalTranscript + interimTranscript).trim();

      messageInput.dispatchEvent(
        new Event("input", { bubbles: true })
      );
    };

    recognition.onerror = function (event) {
      console.error("Ses tanıma hatası:", event.error);
    };

    recognition.onend = function () {
      isListening = false;
      micButton.classList.remove("recording");
      micButton.setAttribute("aria-label", "Mikrofon");

      console.log("ZEYDAL AI dinlemeyi tamamladı.");
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSpeechToText);
  } else {
    initSpeechToText();
  }
})();

