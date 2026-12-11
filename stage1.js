(() => {
  "use strict";

  const stage1El = document.getElementById("stage1");
  const matrixCanvas = document.getElementById("matrix");
  const particleCanvas = document.getElementById("particles");
  if (!stage1El || !matrixCanvas || !particleCanvas) return;

  const mCtx = matrixCanvas.getContext("2d");
  const pCtx = particleCanvas.getContext("2d");

  const MATRIX_CHARS = "HAPPYBIRTHDAY";
  const PINK_SHADES = ["#ff4da6", "#ff66b2", "#ff80bf", "#ff99cc", "#ff1a8c"];
  const MATRIX_HEAD_COLOR = "#ffb3d9";
  const PARTICLE_COLORS = ["#ff99cc", "#ff80bf", "#ff66b2", "#ff4da6", "#ff1a8c"];
  const MATRIX_FONT_SIZE = 14;
  const MATRIX_FONT = `900 ${MATRIX_FONT_SIZE}px "Consolas", "Lucida Console", "Courier New", monospace`;

  const FAST_FORWARD = new URLSearchParams(window.location.search).has("fast");
  // 2026-12-12 00:00:00 EST (Washington, D.C. midnight) = 05:00:00 UTC
  const UNLOCK_AT_MS = Date.parse("2026-12-12T05:00:00Z");

  function getDcTimeString(withSeconds = false) {
    try {
      return new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        hour: "numeric",
        minute: "2-digit",
        ...(withSeconds ? { second: "2-digit" } : {}),
        hour12: true,
      }).format(new Date());
    } catch {
      return withSeconds ? "10:50:00 AM" : "10:50 AM";
    }
  }

  const SEQUENCE = [getDcTimeString(false), "HAPPY", "BIRTHDAY", "CUTEE", "LITTLE", "GIRL"];
  const EASING = 0.22;

  let W = 0;
  let H = 0;
  let dpr = 1;
  let stopped = false;

  // ---------- Matrix Rain State ----------
  let columns = 0;
  let drops = [];
  let prevChars = [];
  let prevColors = [];
  let matrixTimer = null;

  // ---------- Particle State ----------
  const offCanvas = document.createElement("canvas");
  const offCtx = offCanvas.getContext("2d", { willReadFrequently: true });
  let particles = [];
  let particleRaf = null;
  let currentWordIndex = 0;
  let wordTimer = null;

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    if (W <= 0 || H <= 0) return;

    dpr = Math.min(window.devicePixelRatio || 1, 2);

    matrixCanvas.width = W * dpr;
    matrixCanvas.height = H * dpr;
    matrixCanvas.style.width = W + "px";
    matrixCanvas.style.height = H + "px";
    mCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    mCtx.fillStyle = "#000000";
    mCtx.fillRect(0, 0, W, H);

    particleCanvas.width = W * dpr;
    particleCanvas.height = H * dpr;
    particleCanvas.style.width = W + "px";
    particleCanvas.style.height = H + "px";
    pCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    offCanvas.width = W;
    offCanvas.height = H;

    const newColumns = Math.max(1, Math.ceil(W / MATRIX_FONT_SIZE));
    if (newColumns !== columns) {
      const oldDrops = drops;
      const oldChars = prevChars;
      const oldColors = prevColors;
      columns = newColumns;
      drops = new Array(columns);
      prevChars = new Array(columns);
      prevColors = new Array(columns);
      for (let i = 0; i < columns; i++) {
        drops[i] = i < oldDrops.length ? oldDrops[i] : Math.floor(Math.random() * -25);
        prevChars[i] = i < oldChars.length ? oldChars[i] : "";
        prevColors[i] = i < oldColors.length ? oldColors[i] : PINK_SHADES[0];
      }
    }

    if (currentWordIndex < SEQUENCE.length) {
      morphToWord(SEQUENCE[currentWordIndex]);
    }
  }

  // ---------- Stage 1A: Pink Matrix Rain (55ms tick) ----------
  function drawMatrixTick() {
    if (stopped || W <= 0 || H <= 0) return;

    mCtx.shadowBlur = 0;
    mCtx.fillStyle = "rgba(0, 0, 0, 0.05)";
    mCtx.fillRect(0, 0, W, H);

    mCtx.font = MATRIX_FONT;
    mCtx.textBaseline = "top";
    mCtx.lineWidth = 1;

    for (let i = 0; i < columns; i++) {
      const x = i * MATRIX_FONT_SIZE;
      const row = drops[i];

      // Repaint the previous head character in pink trail glow
      if (row > 0 && prevChars[i]) {
        const prevY = (row - 1) * MATRIX_FONT_SIZE;
        if (prevY >= 0 && prevY < H) {
          mCtx.shadowBlur = 7;
          mCtx.shadowColor = prevColors[i];
          mCtx.fillStyle = prevColors[i];
          mCtx.strokeStyle = prevColors[i];
          mCtx.strokeText(prevChars[i], x, prevY);
          mCtx.fillText(prevChars[i], x, prevY);
        }
      }

      // Draw leading head character in white with stronger neon glow
      if (row >= 0) {
        const y = row * MATRIX_FONT_SIZE;
        if (y < H) {
          const ch = MATRIX_CHARS.charAt(Math.floor(Math.random() * MATRIX_CHARS.length));
          const shade = PINK_SHADES[Math.floor(Math.random() * PINK_SHADES.length)];

          mCtx.shadowBlur = 14;
          mCtx.shadowColor = MATRIX_HEAD_COLOR;
          mCtx.fillStyle = MATRIX_HEAD_COLOR;
          mCtx.strokeStyle = MATRIX_HEAD_COLOR;
          mCtx.strokeText(ch, x, y);
          mCtx.fillText(ch, x, y);

          prevChars[i] = ch;
          prevColors[i] = shade;
        }
      }

      drops[i]++;
      if (drops[i] * MATRIX_FONT_SIZE > H && Math.random() > 0.975) {
        drops[i] = 0;
        prevChars[i] = "";
      }
    }
  }

  // ---------- Stage 1B: Morphing Dot-Matrix Particles ----------
  function getWordTargets(word) {
    if (W <= 0 || H <= 0) return { targets: [], gap: 4 };

    const isNumber = /^\d+$/.test(word);
    const refSize = 100;
    const fontFamily = '"Arial Black", "Segoe UI", system-ui, sans-serif';

    offCtx.clearRect(0, 0, W, H);
    offCtx.font = `900 ${refSize}px ${fontFamily}`;
    const measuredW = Math.max(1, offCtx.measureText(word).width);

    const maxW = W * (isNumber ? 0.55 : 0.86);
    const maxH = H * (isNumber ? 0.45 : 0.42);
    const fontSize = Math.max(
      28,
      Math.min(240, Math.floor(Math.min((maxW / measuredW) * refSize, maxH)))
    );

    let gap = W < 480 ? 3 : W < 900 ? 4 : 5;
    if (fontSize < 64) gap = 3;

    offCtx.clearRect(0, 0, W, H);
    offCtx.font = `900 ${fontSize}px ${fontFamily}`;
    offCtx.textAlign = "center";
    offCtx.textBaseline = "middle";
    offCtx.fillStyle = "#ffffff";
    offCtx.fillText(word, W / 2, H / 2);

    const data = offCtx.getImageData(0, 0, W, H).data;
    const targets = [];
    for (let y = 0; y < H; y += gap) {
      for (let x = 0; x < W; x += gap) {
        const idx = (y * W + x) * 4;
        if (data[idx + 3] > 128) {
          targets.push({ x, y });
        }
      }
    }

    // Shuffle targets for organic morphing transitions
    for (let i = targets.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = targets[i];
      targets[i] = targets[j];
      targets[j] = tmp;
    }

    return { targets, gap };
  }

  let currentRadius = 1.6;

  function morphToWord(word) {
    const { targets, gap } = getWordTargets(word);
    currentRadius = gap <= 3 ? 1.15 : gap === 4 ? 1.5 : 1.85;

    const needed = targets.length;
    const existing = particles.length;

    // Assign targets to existing particles
    for (let i = 0; i < Math.min(existing, needed); i++) {
      const p = particles[i];
      p.tx = targets[i].x;
      p.ty = targets[i].y;
      p.targetAlpha = 1;
      p.dying = false;
    }

    // Spawn extra particles if needed
    for (let i = existing; i < needed; i++) {
      const t = targets[i];
      const spawnFrom = existing > 0 ? particles[i % existing] : null;
      particles.push({
        x: spawnFrom ? spawnFrom.x + (Math.random() - 0.5) * 40 : W / 2 + (Math.random() - 0.5) * W * 0.5,
        y: spawnFrom ? spawnFrom.y + (Math.random() - 0.5) * 40 : H / 2 + (Math.random() - 0.5) * H * 0.5,
        tx: t.x,
        ty: t.y,
        alpha: 0,
        targetAlpha: 1,
        dying: false,
        color: PARTICLE_COLORS[Math.floor(Math.random() * PARTICLE_COLORS.length)],
      });
    }

    // Fade out excess particles cleanly
    for (let i = needed; i < existing; i++) {
      const p = particles[i];
      p.tx = p.x + (Math.random() - 0.5) * 120;
      p.ty = p.y + (Math.random() - 0.5) * 120;
      p.targetAlpha = 0;
      p.dying = true;
    }
  }

  function renderParticles() {
    if (stopped) return;
    particleRaf = requestAnimationFrame(renderParticles);

    pCtx.clearRect(0, 0, W, H);
    const r = currentRadius;

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += (p.tx - p.x) * EASING;
      p.y += (p.ty - p.y) * EASING;
      p.alpha += (p.targetAlpha - p.alpha) * EASING;

      if (p.dying && p.alpha < 0.03) {
        particles.splice(i, 1);
        continue;
      }

      if (p.alpha <= 0.01) continue;
      pCtx.globalAlpha = p.alpha;
      pCtx.fillStyle = p.color;
      pCtx.beginPath();
      pCtx.arc(p.x, p.y, r, 0, Math.PI * 2);
      pCtx.fill();
    }
    pCtx.globalAlpha = 1;
  }

  function scheduleNextWord() {
    const word = SEQUENCE[currentWordIndex];
    morphToWord(word);

    const holdMs = FAST_FORWARD ? 700 : 2000;

    wordTimer = setTimeout(() => {
      currentWordIndex++;
      if (currentWordIndex < SEQUENCE.length) {
        scheduleNextWord();
      } else {
        transitionToStage2();
      }
    }, holdMs);
  }

  function transitionToStage2() {
    stage1El.classList.add("fade-out");
    if (typeof window.startAsciiPortrait === "function") {
      window.startAsciiPortrait();
    }
    setTimeout(() => {
      stopped = true;
      if (matrixTimer) clearInterval(matrixTimer);
      if (wordTimer) clearTimeout(wordTimer);
      if (particleRaf) cancelAnimationFrame(particleRaf);
      stage1El.classList.add("hidden");
    }, 1250);
  }

  let stage1Started = false;

  function startStage1() {
    if (stage1Started) return;
    stage1Started = true;
    const waitEl = document.getElementById("wait-screen");
    if (waitEl) waitEl.hidden = true;
    stage1El.classList.remove("hidden");
    SEQUENCE[0] = getDcTimeString(false);
    resize();
    matrixTimer = setInterval(drawMatrixTick, 55);
    particleRaf = requestAnimationFrame(renderParticles);
    scheduleNextWord();
  }

  let resizeTimeout = null;
  window.addEventListener("resize", () => {
    if (stopped || !stage1Started) return;
    clearTimeout(resizeTimeout);
    resizeTimeout = setTimeout(resize, 120);
  });

  if (FAST_FORWARD || Date.now() >= UNLOCK_AT_MS) {
    startStage1();
  } else {
    stage1El.classList.add("hidden");
    const waitEl = document.getElementById("wait-screen");
    const clockEl = document.getElementById("wait-clock");
    const countdownEl = document.getElementById("wait-countdown");
    if (waitEl) waitEl.hidden = false;

    const updateWait = () => {
      const diff = UNLOCK_AT_MS - Date.now();
      if (diff <= 0) {
        clearInterval(waitTimer);
        startStage1();
        return;
      }
      if (clockEl) clockEl.textContent = getDcTimeString(true);
      if (countdownEl) {
        const totalSec = Math.ceil(diff / 1000);
        const h = String(Math.floor(totalSec / 3600)).padStart(2, "0");
        const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, "0");
        const s = String(totalSec % 60).padStart(2, "0");
        countdownEl.textContent = `${h}:${m}:${s}`;
      }
    };

    updateWait();
    const waitTimer = setInterval(updateWait, 250);
  }
})();
