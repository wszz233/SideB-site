(function () {
  var STORAGE_KEY = "sideb_lang";

  function detectLang() {
    try {
      var params = new URLSearchParams(window.location.search);
      var q = params.get("lang");
      if (q === "zh" || q === "en") return q;
    } catch (e) {}

    try {
      var saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "zh" || saved === "en") return saved;
    } catch (e) {}

    var nav = (navigator.language || navigator.userLanguage || "en").toLowerCase();
    return nav.indexOf("zh") === 0 ? "zh" : "en";
  }

  function applyLang(lang, persist) {
    var root = document.documentElement;
    root.dataset.lang = lang;
    root.setAttribute("lang", lang === "zh" ? "zh-Hans" : "en");

    var title = lang === "zh" ? root.dataset.titleZh : root.dataset.titleEn;
    if (title) document.title = title;

    var buttons = document.querySelectorAll("[data-set-lang]");
    buttons.forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.dataset.setLang === lang ? "true" : "false");
    });

    if (persist) {
      try {
        window.localStorage.setItem(STORAGE_KEY, lang);
      } catch (e) {}
    }
  }

  applyLang(detectLang(), false);

  // Web Audio API synthesized 4-bar 120 BPM Rhodes + subtle groove Hook loop (8.0s)
  var LOOP_DURATION = 8.0; // 4 bars at 120 BPM
  var RING_CIRCUMFERENCE = 2 * Math.PI * 114; // ~716.28

  function createHookBuffer(ctx) {
    var sampleRate = 44100;
    var totalSamples = Math.floor(sampleRate * LOOP_DURATION);
    var buffer = ctx.createBuffer(2, totalSamples, sampleRate);
    var left = buffer.getChannelData(0);
    var right = buffer.getChannelData(1);

    // Chords: Fm9 -> Bb13 -> Ebmaj9 -> C7#9 (Hz)
    var chords = [
      { start: 0.0, root: 87.31, notes: [174.61, 207.65, 261.63, 311.13, 392.0] },
      { start: 2.0, root: 116.54, notes: [233.08, 293.66, 349.23, 415.3, 466.16] },
      { start: 4.0, root: 77.78, notes: [155.56, 196.0, 233.08, 293.66, 349.23] },
      { start: 6.0, root: 65.41, notes: [130.81, 164.81, 233.08, 311.13, 392.0] }
    ];

    var twoPi = Math.PI * 2;
    var chordLen = 2.0;

    // 1. Warm Rhodes chords + soft sub bass
    for (var c = 0; c < chords.length; c++) {
      var chord = chords[c];
      var startIdx = Math.floor(chord.start * sampleRate);
      var lenSamples = Math.floor(chordLen * sampleRate);

      for (var i = 0; i < lenSamples; i++) {
        var idx = startIdx + i;
        if (idx >= totalSamples) break;
        var t = i / sampleRate;

        // Soft attack & warm exponential decay
        var atk = Math.min(1, t / 0.018);
        var env = atk * Math.exp(-t * 0.95);
        var trem = 1 + 0.08 * Math.sin(twoPi * 3.0 * t);

        var sigL = 0;
        var sigR = 0;

        for (var n = 0; n < chord.notes.length; n++) {
          var freq = chord.notes[n];
          // Subtle stereo spread across chord tones
          var pan = (n / (chord.notes.length - 1)) * 2 - 1; // -1..1
          var gainL = 0.5 * (1 - pan * 0.38);
          var gainR = 0.5 * (1 + pan * 0.38);
          var bell = 0.22 * Math.exp(-t * 4.5) * Math.sin(twoPi * freq * 2 * t);
          var tone = Math.sin(twoPi * freq * t) + bell;
          var noteGain = 0.095;
          sigL += tone * gainL * noteGain;
          sigR += tone * gainR * noteGain;
        }

        // Warm sub bass on root
        var bassEnv = Math.min(1, t / 0.012) * Math.exp(-t * 1.1);
        var bass = 0.16 * bassEnv * (Math.sin(twoPi * chord.root * t) + 0.18 * Math.sin(twoPi * chord.root * 2 * t));

        left[idx] += sigL * env * trem + bass;
        right[idx] += sigR * env * trem + bass;
      }
    }

    // 2. Subtle lo-fi soft kick on beats (0, 1.5, 2, 3.5 ...)
    var kickBeats = [0, 1.5, 2.0, 3.5, 4.0, 5.5, 6.0, 7.25];
    var kickLen = Math.floor(0.24 * sampleRate);
    for (var k = 0; k < kickBeats.length; k++) {
      var kStart = Math.floor(kickBeats[k] * sampleRate);
      var phase = 0;
      for (var ki = 0; ki < kickLen; ki++) {
        var kIdx = kStart + ki;
        if (kIdx >= totalSamples) break;
        var kt = ki / sampleRate;
        var kFreq = 46 + 88 * Math.exp(-kt * 26);
        phase += (twoPi * kFreq) / sampleRate;
        var kEnv = Math.min(1, kt / 0.004) * Math.exp(-kt * 14);
        var kSample = 0.26 * kEnv * Math.sin(phase);
        left[kIdx] += kSample;
        right[kIdx] += kSample;
      }
    }

    // 3. Soft brushed hi-hat on 8th notes (deterministic pseudo-noise)
    var seed = 1337;
    function nextNoise() {
      seed = (seed * 16807) % 2147483647;
      return (seed / 1073741824) - 1;
    }

    var hatLen = Math.floor(0.055 * sampleRate);
    for (var beat = 0; beat < 16; beat++) {
      var hTime = beat * 0.5;
      var hStart = Math.floor(hTime * sampleRate);
      var accent = beat % 2 === 1 ? 0.042 : 0.022;
      var prev = 0;
      for (var hi = 0; hi < hatLen; hi++) {
        var hIdx = hStart + hi;
        if (hIdx >= totalSamples) break;
        var ht = hi / sampleRate;
        var raw = nextNoise();
        var hp = raw - prev; // simple 1-pole highpass
        prev = raw;
        var hEnv = Math.min(1, ht / 0.002) * Math.exp(-ht * 68);
        var hSample = accent * hEnv * hp;
        left[hIdx] += hSample * 0.9;
        right[hIdx] += hSample * 1.1;
      }
    }

    // 4. Soft clip / gentle headroom ceiling (~0.55 peak)
    var peak = 0;
    for (var p = 0; p < totalSamples; p++) {
      var aL = Math.abs(left[p]);
      var aR = Math.abs(right[p]);
      if (aL > peak) peak = aL;
      if (aR > peak) peak = aR;
    }
    var scale = peak > 0.001 ? 0.55 / peak : 1;
    for (var s = 0; s < totalSamples; s++) {
      left[s] *= scale;
      right[s] *= scale;
    }

    // 5. 10ms cosine fade-in / fade-out on buffer boundaries for zero-pop looping
    var fadeSamples = Math.floor(0.01 * sampleRate);
    for (var f = 0; f < fadeSamples; f++) {
      var w = 0.5 * (1 - Math.cos((Math.PI * f) / fadeSamples));
      left[f] *= w;
      right[f] *= w;
      var endIdx = totalSamples - 1 - f;
      left[endIdx] *= w;
      right[endIdx] *= w;
    }

    return buffer;
  }

  document.addEventListener("DOMContentLoaded", function () {
    applyLang(document.documentElement.dataset.lang || detectLang(), false);

    document.querySelectorAll("[data-set-lang]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        applyLang(btn.dataset.setLang, true);
      });
    });

    // Interactive vinyl loop preview
    var vinylBtn = document.getElementById("vinyl-demo-btn");
    var vinylCard = document.getElementById("vinyl-demo-card");
    var statusEl = document.getElementById("vinyl-demo-status");
    var ringBar = vinylCard ? vinylCard.querySelector(".ring-bar") : null;
    var hookBars = vinylCard ? Array.prototype.slice.call(vinylCard.querySelectorAll(".wf-bar.in-hook")) : [];

    var audioCtx = null;
    var hookBuffer = null;
    var sourceNode = null;
    var gainNode = null;
    var rafId = null;
    var isPlaying = false;
    var loopStartCtxTime = 0;
    var fallbackStartMs = 0;

    function clearHeadBars() {
      for (var i = 0; i < hookBars.length; i++) {
        hookBars[i].classList.remove("is-head");
      }
    }

    function updateStatus(playing) {
      if (!statusEl) return;
      var zh = statusEl.querySelector(".zh");
      var en = statusEl.querySelector(".en");
      if (zh) zh.textContent = playing ? "LOOP 播放中 · 点击暂停" : "HOOK 就绪 · 点击试听";
      if (en) en.textContent = playing ? "LOOPING · TAP TO PAUSE" : "HOOK READY · TAP TO PLAY";
    }

    function stopRaf() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    function tick() {
      if (!isPlaying) return;
      var elapsed;
      if (audioCtx) {
        elapsed = audioCtx.currentTime - loopStartCtxTime;
      } else {
        elapsed = (performance.now() - fallbackStartMs) / 1000;
      }
      var progress = ((elapsed % LOOP_DURATION) + LOOP_DURATION) % LOOP_DURATION / LOOP_DURATION;

      if (ringBar) {
        ringBar.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - progress));
      }
      if (hookBars.length > 0) {
        var headIdx = Math.min(hookBars.length - 1, Math.floor(progress * hookBars.length));
        for (var i = 0; i < hookBars.length; i++) {
          hookBars[i].classList.toggle("is-head", i === headIdx);
        }
      }

      rafId = requestAnimationFrame(tick);
    }

    function startPlayback() {
      isPlaying = true;
      vinylCard.classList.add("is-playing");
      vinylBtn.setAttribute("aria-pressed", "true");
      updateStatus(true);

      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        try {
          if (!audioCtx) {
            audioCtx = new AudioCtx();
          }
          if (audioCtx.state === "suspended") {
            audioCtx.resume();
          }
          if (!hookBuffer) {
            hookBuffer = createHookBuffer(audioCtx);
          }

          if (sourceNode) {
            try {
              sourceNode.stop();
            } catch (e) {}
            sourceNode.disconnect();
            sourceNode = null;
          }

          gainNode = audioCtx.createGain();
          var now = audioCtx.currentTime;
          gainNode.gain.setValueAtTime(0, now);
          gainNode.gain.linearRampToValueAtTime(1, now + 0.01);
          gainNode.connect(audioCtx.destination);

          sourceNode = audioCtx.createBufferSource();
          sourceNode.buffer = hookBuffer;
          sourceNode.loop = true;
          sourceNode.connect(gainNode);
          sourceNode.start(now);

          loopStartCtxTime = now;
        } catch (err) {
          audioCtx = null;
          fallbackStartMs = performance.now();
        }
      } else {
        fallbackStartMs = performance.now();
      }

      stopRaf();
      tick();
    }

    function stopPlayback() {
      isPlaying = false;
      vinylCard.classList.remove("is-playing");
      vinylBtn.setAttribute("aria-pressed", "false");
      updateStatus(false);
      stopRaf();
      clearHeadBars();
      if (ringBar) {
        ringBar.style.strokeDashoffset = String(RING_CIRCUMFERENCE);
      }

      if (audioCtx && gainNode && sourceNode) {
        try {
          var nodeToStop = sourceNode;
          var now = audioCtx.currentTime;
          gainNode.gain.cancelScheduledValues(now);
          gainNode.gain.setValueAtTime(gainNode.gain.value, now);
          gainNode.gain.linearRampToValueAtTime(0, now + 0.025);
          nodeToStop.stop(now + 0.03);
          sourceNode = null;
        } catch (e) {}
      }
    }

    if (vinylBtn && vinylCard) {
      vinylBtn.addEventListener("click", function () {
        if (isPlaying) {
          stopPlayback();
        } else {
          startPlayback();
        }
      });
    }
  });
})();
