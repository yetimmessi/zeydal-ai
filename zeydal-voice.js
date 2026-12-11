/* =========================================================
   ZEYDAL AI - Turkish Text-to-Speech module
   File: zeydal-voice.js
   Uses the voices installed in the user's browser/device.
   This file is intentionally independent from chat/API code.
========================================================= */
(() => {
  "use strict";

  if (window.ZEYDAL_VOICE) {
    console.warn("ZEYDAL_VOICE zaten başlatılmış.");
    return;
  }

  const STORAGE_KEY = "zeydal_ai_voice_preferences";
  const synth = "speechSynthesis" in window
    ? window.speechSynthesis
    : null;

  let voices = [];
  let selectedGender = "female";
  let selectedVoiceURI = "";
  let currentUtterance = null;
  let autoSpeak = true;

  const GENDER_NAMES = {
    female: [
      "female", "woman", "emel", "yelda", "filiz",
      "female voice", "kadın"
    ],
    male: [
      "male", "man", "ahmet", "tolga", " erkek"
    ]
  };

  function loadPreferences() {
    try {
      const saved = JSON.parse(
        localStorage.getItem(STORAGE_KEY) || "{}"
      );

      if (saved.gender === "male" || saved.gender === "female") {
        selectedGender = saved.gender;
      }

      selectedVoiceURI = saved.voiceURI || "";
      autoSpeak = saved.autoSpeak !== false;
    } catch (error) {
      console.warn("ZEYDAL ses tercihleri okunamadı:", error);
    }
  }

  function savePreferences() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        gender: selectedGender,
        voiceURI: selectedVoiceURI,
        autoSpeak
      }));
    } catch (error) {
      console.warn("ZEYDAL ses tercihleri kaydedilemedi:", error);
    }
  }

  function refreshVoices() {
    if (!synth) {
      voices = [];
      return getStatus();
    }

    voices = synth.getVoices() || [];

    // If a previously selected voice is no longer available,
    // retain the gender preference and choose a matching voice later.
    if (
      selectedVoiceURI &&
      !voices.some(voice => voice.voiceURI === selectedVoiceURI)
    ) {
      selectedVoiceURI = "";
      savePreferences();
    }

    window.dispatchEvent(new CustomEvent("zeydal:voices-changed", {
      detail: { voices: getAvailableVoices(), status: getStatus() }
    }));

    return getStatus();
  }

  function isTurkishVoice(voice) {
    return Boolean(
      voice &&
      typeof voice.lang === "string" &&
      voice.lang.toLowerCase().startsWith("tr")
    );
  }

  function inferGender(voice) {
    const name = String(voice && voice.name || "").toLowerCase();

    for (const word of GENDER_NAMES.female) {
      if (name.includes(word)) return "female";
    }

    for (const word of GENDER_NAMES.male) {
      if (name.includes(word)) return "male";
    }

    return "unknown";
  }

  function getAvailableVoices() {
    return voices
      .filter(isTurkishVoice)
      .map(voice => ({
        name: voice.name,
        lang: voice.lang,
        voiceURI: voice.voiceURI,
        default: Boolean(voice.default),
        gender: inferGender(voice)
      }));
  }

  function chooseVoice() {
    if (!voices.length) refreshVoices();

    if (selectedVoiceURI) {
      const exact = voices.find(
        voice => voice.voiceURI === selectedVoiceURI
      );

      if (exact) return exact;
    }

    const turkishVoices = voices.filter(isTurkishVoice);
    const matchingGender = turkishVoices.find(
      voice => inferGender(voice) === selectedGender
    );

    // Gender is not exposed consistently by browser APIs.
    // Use a matching known name when possible; otherwise use the
    // first Turkish voice and report the actual selected voice.
    return matchingGender ||
      turkishVoices.find(voice => voice.default) ||
      turkishVoices[0] ||
      voices.find(voice => voice.default) ||
      voices[0] ||
      null;
  }

  function speak(text, options = {}) {
    const message = String(text || "").trim();

    if (!message) {
      return { ok: false, reason: "empty-text" };
    }

    if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
      return { ok: false, reason: "unsupported" };
    }

    stop();

    const utterance = new SpeechSynthesisUtterance(message);
    const voice = chooseVoice();

    utterance.lang = options.lang || (voice && voice.lang) || "tr-TR";
    utterance.rate = Number.isFinite(options.rate) ? options.rate : 0.96;
    utterance.pitch = Number.isFinite(options.pitch) ? options.pitch : 1;
    utterance.volume = Number.isFinite(options.volume) ? options.volume : 1;

    if (voice) {
      utterance.voice = voice;
      selectedVoiceURI = voice.voiceURI || "";
      savePreferences();
    }

    utterance.onstart = () => {
      window.dispatchEvent(new CustomEvent("zeydal:speech-start", {
        detail: {
          text: message,
          voice: voice ? voice.name : null,
          genderPreference: selectedGender
        }
      }));
    };

    utterance.onend = () => {
      currentUtterance = null;
      window.dispatchEvent(new CustomEvent("zeydal:speech-end"));
    };

    utterance.onerror = event => {
      currentUtterance = null;
      window.dispatchEvent(new CustomEvent("zeydal:speech-error", {
        detail: { error: event.error || "unknown" }
      }));
    };

    currentUtterance = utterance;

    // Calling speak from a user gesture is most reliable on mobile.
    synth.speak(utterance);

    return {
      ok: true,
      voice: voice ? voice.name : null,
      gender: voice ? inferGender(voice) : "unknown"
    };
  }

  function stop() {
    if (!synth) return false;

    synth.cancel();
    currentUtterance = null;
    window.dispatchEvent(new CustomEvent("zeydal:speech-stop"));
    return true;
  }

  function setGender(gender) {
    if (gender !== "female" && gender !== "male") {
      return { ok: false, reason: "invalid-gender" };
    }

    selectedGender = gender;
    selectedVoiceURI = "";
    savePreferences();

    const voice = chooseVoice();

    return {
      ok: true,
      preference: selectedGender,
      voice: voice ? voice.name : null,
      detectedGender: voice ? inferGender(voice) : "unknown",
      availableTurkishVoices: getAvailableVoices()
    };
  }

  function setVoice(voiceURI) {
    const voice = voices.find(
      item => item.voiceURI === String(voiceURI)
    );

    if (!voice || !isTurkishVoice(voice)) {
      return { ok: false, reason: "voice-not-found" };
    }

    selectedVoiceURI = voice.voiceURI;
    savePreferences();

    return {
      ok: true,
      voice: voice.name,
      gender: inferGender(voice)
    };
  }

  function setAutoSpeak(enabled) {
    autoSpeak = Boolean(enabled);
    savePreferences();

    if (!autoSpeak) stop();

    return autoSpeak;
  }

  function getStatus() {
    const selected = chooseVoiceSafe();

    return {
      supported: Boolean(synth),
      autoSpeak,
      genderPreference: selectedGender,
      selectedVoice: selected ? selected.name : null,
      selectedVoiceGender: selected ? inferGender(selected) : "unknown",
      turkishVoiceCount: voices.filter(isTurkishVoice).length,
      availableTurkishVoices: getAvailableVoices()
    };
  }

  function chooseVoiceSafe() {
    if (!voices.length) return null;

    if (selectedVoiceURI) {
      const exact = voices.find(
        voice => voice.voiceURI === selectedVoiceURI
      );
      if (exact) return exact;
    }

    const turkish = voices.filter(isTurkishVoice);
    return turkish.find(
      voice => inferGender(voice) === selectedGender
    ) || turkish.find(voice => voice.default) || turkish[0] || null;
  }

  loadPreferences();

  if (synth) {
    refreshVoices();
    synth.addEventListener("voiceschanged", refreshVoices);
  }

  window.ZEYDAL_VOICE = Object.freeze({
    speak,
    stop,
    setGender,
    setVoice,
    setAutoSpeak,
    refreshVoices,
    getAvailableVoices,
    getStatus
  });

  console.log("ZEYDAL AI: Ayrı ses modülü hazır.", getStatus());
})();
