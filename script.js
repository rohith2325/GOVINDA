(() => {
  const canvas = document.getElementById("artCanvas");
  const ctx = canvas.getContext("2d");

  const image = new Image();

  const play = document.getElementById("playBtn");
  const replay = document.getElementById("replayBtn");
  const fullscreen = document.getElementById("fullscreenBtn");
  const status = document.getElementById("statusText");
  const caption = document.getElementById("stageCaption");
  const loading = document.getElementById("loading");

  const W = 1280;
  const H = 720;
  const FPS = 30;

  const REVEAL_TIME = 5;
  const REFINE_TIME = 2;
  const NEON_HOLD = 3;
  const CROSSFADE_TIME = 2;
  const FINAL_HOLD = 3;

  canvas.width = W;
  canvas.height = H;

  let originalCanvas;
  let neonCanvas;
  let revealCanvas;

  let particles = [];
  let animationId = null;
  let running = false;
  let startTime = 0;
  let lastFrame = 0;

  let revealIndex = 0;

  function createCanvas() {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    return c;
  }

  function fitImage(img) {
    const c = createCanvas();
    const g = c.getContext("2d");

    const scale = Math.min(
      W / img.width,
      H / img.height
    );

    const width = img.width * scale;
    const height = img.height * scale;

    g.fillStyle = "#050403";
    g.fillRect(0, 0, W, H);

    g.drawImage(
      img,
      (W - width) / 2,
      (H - height) / 2,
      width,
      height
    );

    return c;
  }

  function createNeonArtwork(base) {
    const source = base.getContext("2d", {
      willReadFrequently: true
    }).getImageData(0, 0, W, H);

    const pixels = source.data;

    const gray = new Float32Array(W * H);

    for (let i = 0, j = 0; i < pixels.length; i += 4, j++) {
      gray[j] =
        0.299 * pixels[i] +
        0.587 * pixels[i + 1] +
        0.114 * pixels[i + 2];
    }

    const edgeCanvas = createCanvas();
    const edgeCtx = edgeCanvas.getContext("2d");

    const edgeImage = edgeCtx.createImageData(W, H);
    const output = edgeImage.data;

    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;

        const gx =
          -gray[i - W - 1] +
          gray[i - W + 1] -
          2 * gray[i - 1] +
          2 * gray[i + 1] -
          gray[i + W - 1] +
          gray[i + W + 1];

        const gy =
          -gray[i - W - 1] -
          2 * gray[i - W] -
          gray[i - W + 1] +
          gray[i + W - 1] +
          2 * gray[i + W] +
          gray[i + W + 1];

        const strength = Math.sqrt(gx * gx + gy * gy);

        if (strength > 65) {
          const p = i * 4;

          const intensity = Math.min(
            255,
            120 + strength * 0.7
          );

          output[p] = 255;
          output[p + 1] = 190 + Math.floor(intensity * 0.15);
          output[p + 2] = 65;
          output[p + 3] = Math.min(255, intensity);
        }
      }
    }

    edgeCtx.putImageData(edgeImage, 0, 0);

    const glowCanvas = createCanvas();
    const glowCtx = glowCanvas.getContext("2d");

    glowCtx.fillStyle = "#030201";
    glowCtx.fillRect(0, 0, W, H);

    glowCtx.save();
    glowCtx.globalCompositeOperation = "screen";

    glowCtx.filter = "blur(15px)";
    glowCtx.globalAlpha = 0.8;
    glowCtx.drawImage(edgeCanvas, 0, 0);

    glowCtx.filter = "blur(5px)";
    glowCtx.globalAlpha = 0.9;
    glowCtx.drawImage(edgeCanvas, 0, 0);

    glowCtx.filter = "none";
    glowCtx.globalAlpha = 1;
    glowCtx.drawImage(edgeCanvas, 0, 0);

    glowCtx.restore();

    return glowCanvas;
  }

  function createParticles(base) {
    const data = base.getContext("2d", {
      willReadFrequently: true
    }).getImageData(0, 0, W, H).data;

    const list = [];

    const STEP = 5;

    for (let y = 0; y < H; y += STEP) {
      for (let x = 0; x < W; x += STEP) {
        const i = (y * W + x) * 4;

        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];

        const brightness =
          0.299 * r +
          0.587 * g +
          0.114 * b;

        if (brightness < 15) continue;

        list.push({
          x,
          y,
          radius: 1.5 + Math.random() * 1.5,
          color: `rgb(
            ${Math.min(255, r + 35)},
            ${Math.min(255, g + 25)},
            ${Math.min(255, b + 5)}
          )`
        });
      }
    }

    // Random particle order.
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));

      [list[i], list[j]] = [
        list[j],
        list[i]
      ];
    }

    return list;
  }

  function drawReflection(sourceCanvas) {
    const reflectionHeight = 120;

    ctx.save();

    ctx.globalAlpha = 0.25;

    ctx.translate(0, H + reflectionHeight);
    ctx.scale(1, -1);

    ctx.drawImage(
      sourceCanvas,
      0,
      H - reflectionHeight,
      W,
      reflectionHeight,
      0,
      0,
      W,
      reflectionHeight
    );

    ctx.restore();

    const fade = ctx.createLinearGradient(
      0,
      H - reflectionHeight,
      0,
      H
    );

    fade.addColorStop(0, "rgba(0,0,0,0)");
    fade.addColorStop(1, "rgba(0,0,0,0.95)");

    ctx.fillStyle = fade;

    ctx.fillRect(
      0,
      H - reflectionHeight,
      W,
      reflectionHeight
    );
  }

  function drawParticles(progress) {
    const target = Math.floor(
      particles.length * progress
    );

    const amount = target - revealIndex;

    if (amount > 0) {
      revealCanvas.getContext("2d").save();

      const g = revealCanvas.getContext("2d");

      for (
        let i = revealIndex;
        i < target;
        i++
      ) {
        const p = particles[i];

        g.beginPath();

        g.arc(
          p.x,
          p.y,
          p.radius,
          0,
          Math.PI * 2
        );

        g.fillStyle = p.color;
        g.shadowColor = "#ffbd55";
        g.shadowBlur = 5;

        g.fill();
      }

      g.restore();

      revealIndex = target;
    }

    ctx.fillStyle = "#030201";
    ctx.fillRect(0, 0, W, H);

    ctx.drawImage(revealCanvas, 0, 0);

    drawReflection(canvas);
  }

  function setPhase(message) {
    status.textContent = message;
    caption.textContent = message.toUpperCase();
  }

  function blend(a, b, progress) {
    ctx.clearRect(0, 0, W, H);

    ctx.globalAlpha = 1;
    ctx.drawImage(a, 0, 0);

    ctx.globalAlpha = progress;
    ctx.drawImage(b, 0, 0);

    ctx.globalAlpha = 1;
  }

  function finish() {
    running = false;

    cancelAnimationFrame(animationId);

    ctx.drawImage(originalCanvas, 0, 0);

    setPhase("OM NAMO VENKATESAYA");

    play.disabled = false;
    replay.disabled = false;

    play.textContent = "▶ Play again";
  }

  function animate(now) {
    if (!running) return;

    if (now - lastFrame < 1000 / FPS) {
      animationId = requestAnimationFrame(animate);
      return;
    }

    lastFrame = now;

    const elapsed = (now - startTime) / 1000;

    if (elapsed < REVEAL_TIME) {
      const progress = elapsed / REVEAL_TIME;

      drawParticles(progress);

      setPhase("Golden particles awakening");

    } else if (elapsed < REVEAL_TIME + REFINE_TIME) {
      const progress =
        (elapsed - REVEAL_TIME) / REFINE_TIME;

      blend(
        revealCanvas,
        neonCanvas,
        progress
      );

      setPhase("Refining the golden artwork");

    } else if (
      elapsed < REVEAL_TIME + REFINE_TIME + NEON_HOLD
    ) {
      ctx.drawImage(neonCanvas, 0, 0);

      drawReflection(canvas);

      setPhase("Golden divine radiance");

    } else if (
      elapsed <
      REVEAL_TIME +
      REFINE_TIME +
      NEON_HOLD +
      CROSSFADE_TIME
    ) {
      const progress =
        (elapsed - REVEAL_TIME - REFINE_TIME - NEON_HOLD) /
        CROSSFADE_TIME;

      blend(
        neonCanvas,
        originalCanvas,
        progress
      );

      setPhase("A moment of divine light");

    } else if (
      elapsed <
      REVEAL_TIME +
      REFINE_TIME +
      NEON_HOLD +
      CROSSFADE_TIME +
      FINAL_HOLD
    ) {
      ctx.drawImage(originalCanvas, 0, 0);

      setPhase("OM NAMO VENKATESAYA");

    } else {
      finish();
      return;
    }

    animationId = requestAnimationFrame(animate);
  }

  function startAnimation() {
    if (!originalCanvas) return;

    cancelAnimationFrame(animationId);

    revealIndex = 0;

    const g = revealCanvas.getContext("2d");
    g.clearRect(0, 0, W, H);

    running = true;
    startTime = performance.now();
    lastFrame = 0;

    play.disabled = true;
    replay.disabled = true;

    play.textContent = "Playing...";

    setPhase("Beginning the experience");

    animationId = requestAnimationFrame(animate);
  }

  image.onload = () => {
    try {
      originalCanvas = fitImage(image);

      setPhase("Preparing golden artwork");

      // Prepare effects once, not on every animation frame.
      neonCanvas = createNeonArtwork(originalCanvas);

      particles = createParticles(originalCanvas);

      revealCanvas = createCanvas();

      // Start with a genuinely dark screen.
      ctx.fillStyle = "#030201";
      ctx.fillRect(0, 0, W, H);

      loading.style.display = "none";

      play.disabled = false;
      replay.disabled = false;
      fullscreen.disabled = false;

      setPhase("Ready to begin");

    } catch (error) {
      console.error(error);

      status.textContent = "Could not prepare animation";
      loading.textContent = error.message;
    }
  };

  image.onerror = () => {
    loading.innerHTML =
      "<span>Image could not be loaded.</span>" +
      "<span>Check assets/Govinda.png</span>";

    status.textContent = "Image loading failed";
  };

  image.src = "assets/Govinda.png";

  play.addEventListener("click", startAnimation);
  replay.addEventListener("click", startAnimation);

  fullscreen.addEventListener("click", async () => {
    try {
      const stage = document.getElementById("stage");

      if (!document.fullscreenElement) {
        await stage.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch (error) {
      status.textContent = "Fullscreen unavailable";
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && running) {
      running = false;
      cancelAnimationFrame(animationId);

      play.disabled = false;
      replay.disabled = false;

      play.textContent = "▶ Resume experience";
    }
  });
})();