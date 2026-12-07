(function (global) {
  "use strict";

  const MR = global.MiniRace;

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const hudEl = document.getElementById("hud");
  const posEl = document.getElementById("hud-position");
  const lapEl = document.getElementById("hud-lap");
  const timerEl = document.getElementById("hud-timer");
  const speedEl = document.getElementById("hud-speed");
  const mapEl = document.getElementById("hud-map");
  const standingsStripEl = document.getElementById("standings-strip");

  const offtrackWarningEl = document.getElementById("offtrack-warning");
  const offtrackSecondsEl = document.getElementById("offtrack-seconds");
  const offtrackCountEl = document.getElementById("offtrack-count");

  const startOverlay = document.getElementById("start-overlay");
  const countdownOverlay = document.getElementById("countdown-overlay");
  const countdownText = document.getElementById("countdown-text");
  const pauseOverlay = document.getElementById("pause-overlay");
  const finishOverlay = document.getElementById("finish-overlay");

  const winnerHeadline = document.getElementById("winner-headline");
  const cheatSubheadlineEl = document.getElementById("cheat-subheadline");
  const winnerSubtext = document.getElementById("winner-subtext");
  const finalScoreLineEl = document.getElementById("final-score-line");
  const finalStandingsEl = document.getElementById("final-standings");
  const trophyBurstEl = document.getElementById("trophy-burst");

  const btnStart = document.getElementById("btn-start");
  const btnPause = document.getElementById("btn-pause");
  const btnResume = document.getElementById("btn-resume");
  const btnRestartPause = document.getElementById("btn-restart-pause");
  const btnRestart = document.getElementById("btn-restart");
  const btnMenu = document.getElementById("btn-menu");

  const allTracks = MR.createAllTracks();
  const mapRotator = MR.createMapRotator(allTracks);
  let track = mapRotator.nextMap();
  const input = MR.createInputManager();

  // Create 4 cars: 1 player + 3 AI bots
  const playerCar = MR.createCar({
    id: "player",
    name: "You",
    color: "#2979ff",
    accent: "#ffffff",
    isPlayer: true
  });

  const cars = [playerCar];
  for (let i = 0; i < MR.AI_PROFILES.length; i++) {
    cars.push(MR.createCar(MR.AI_PROFILES[i]));
  }

  // Lightweight fixed-size particle pool (no memory churn)
  const MAX_PARTICLES = 40;
  const particles = [];
  for (let i = 0; i < MAX_PARTICLES; i++) {
    particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 0, color: "#fff", size: 3 });
  }
  let particleCursor = 0;

  function spawnParticle(x, y, vx, vy, color, size, life) {
    const p = particles[particleCursor];
    particleCursor = (particleCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.color = color;
    p.size = size;
    p.life = life;
    p.maxLife = life;
  }

  // Game State
  let state = "menu"; // "menu" | "countdown" | "racing" | "paused" | "finished"
  let countdownTimer = 0;
  let lastCountdownLabel = "";
  let goBannerTimer = 0;
  let raceTime = 0;
  let lastFrameTime = 0;

  // Responsive canvas scaling keeping entire 600x900 track visible
  function resizeCanvas() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const aspect = track.width / track.height;

    let cssW = vw;
    let cssH = vw / aspect;
    if (cssH > vh) {
      cssH = vh;
      cssW = vh * aspect;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = Math.floor(cssW) + "px";
    canvas.style.height = Math.floor(cssH) + "px";
    canvas.width = Math.floor(track.width * dpr);
    canvas.height = Math.floor(track.height * dpr);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();

  function formatTime(sec) {
    const mins = Math.floor(sec / 60);
    const secs = Math.floor(sec % 60);
    const tenths = Math.floor((sec * 10) % 10);
    return (
      String(mins).padStart(2, "0") +
      ":" +
      String(secs).padStart(2, "0") +
      "." +
      tenths
    );
  }

  function ordinal(n) {
    if (n === 1) return "1st";
    if (n === 2) return "2nd";
    if (n === 3) return "3rd";
    return n + "th";
  }

  function getSortedStandings() {
    return cars.slice().sort(function (a, b) {
      if (a.disqualified && !b.disqualified) return 1;
      if (!a.disqualified && b.disqualified) return -1;
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
  }

  function clearParticles() {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      particles[i].active = false;
    }
  }

  function selectNextMap() {
    track = mapRotator.nextMap();
    resizeCanvas();
  }

  function startCountdown() {
    MR.placeCarsOnGrid(cars, track);
    clearParticles();
    input.resetJoystick();
    raceTime = 0;
    countdownTimer = 3.0;
    lastCountdownLabel = "";
    goBannerTimer = 0;
    state = "countdown";

    startOverlay.classList.add("hidden");
    pauseOverlay.classList.add("hidden");
    finishOverlay.classList.add("hidden");
    offtrackWarningEl.classList.add("hidden");
    cheatSubheadlineEl.classList.add("hidden");
    finalScoreLineEl.classList.add("hidden");
    winnerHeadline.classList.remove("is-cheat");
    hudEl.classList.remove("hidden");
    standingsStripEl.classList.remove("hidden");
    countdownOverlay.classList.remove("hidden");
    input.updateDeviceUI(true);

    updateHUD();
  }

  function restartWithNewMap() {
    selectNextMap();
    startCountdown();
  }

  function triggerDisqualification() {
    state = "finished";
    input.updateDeviceUI(false);
    input.resetJoystick();
    countdownOverlay.classList.add("hidden");
    offtrackWarningEl.classList.add("hidden");

    trophyBurstEl.textContent = "🚫";
    winnerHeadline.textContent = "YOU TRIED TO CUT THE LAP!";
    winnerHeadline.classList.add("is-cheat");
    cheatSubheadlineEl.classList.remove("hidden");
    winnerSubtext.textContent = "Disqualified • No Position or Rewards";
    finalScoreLineEl.textContent = "FINAL SCORE: 0";
    finalScoreLineEl.classList.remove("hidden");

    const standings = getSortedStandings();
    finalStandingsEl.innerHTML = "";
    for (let i = 0; i < standings.length; i++) {
      const c = standings[i];
      const row = document.createElement("div");
      row.className = "standing-row" + (c.isPlayer ? " is-player" : "");

      const left = document.createElement("div");
      left.className = "standing-left";
      left.innerHTML =
        '<span class="standing-pos">' + (c.disqualified ? "DQ" : ordinal(i + 1)) + '</span>' +
        '<span class="mini-car-dot" style="background:' + c.color + ';width:10px;height:10px;border-width:1.5px;"></span>' +
        '<span>' + c.name + '</span>';

      const right = document.createElement("div");
      right.className = "standing-right";
      right.textContent = c.disqualified
        ? "SCORE: 0"
        : (c.finished ? formatTime(c.finishTime) : "Lap " + c.lap + "/" + MR.TOTAL_LAPS);

      row.appendChild(left);
      row.appendChild(right);
      finalStandingsEl.appendChild(row);
    }

    finishOverlay.classList.remove("hidden");
  }

  function triggerFinish(winnerCar) {
    state = "finished";
    input.updateDeviceUI(false);
    input.resetJoystick();
    countdownOverlay.classList.add("hidden");
    offtrackWarningEl.classList.add("hidden");
    cheatSubheadlineEl.classList.add("hidden");
    finalScoreLineEl.classList.add("hidden");
    winnerHeadline.classList.remove("is-cheat");

    const standings = getSortedStandings();
    const playerRank = standings.indexOf(playerCar) + 1;

    if (winnerCar.isPlayer) {
      trophyBurstEl.textContent = "🏆";
      winnerHeadline.textContent = "YOU WIN!";
      winnerSubtext.textContent = "1st Place • " + formatTime(raceTime);
    } else {
      trophyBurstEl.textContent = "🏁";
      winnerHeadline.textContent = winnerCar.name.toUpperCase() + " WINS!";
      winnerSubtext.textContent = "You finished " + ordinal(playerRank) + " • " + formatTime(raceTime);
    }

    // Celebratory confetti burst
    const confettiColors = ["#ffd54f", "#2979ff", "#ff3d3d", "#4ade80", "#ffffff"];
    for (let i = 0; i < 24; i++) {
      const ang = (Math.PI * 2 * i) / 24;
      const spd = 80 + Math.random() * 140;
      spawnParticle(
        winnerCar.x,
        winnerCar.y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        confettiColors[i % confettiColors.length],
        4.5,
        1.1
      );
    }

    // Build standings list
    finalStandingsEl.innerHTML = "";
    for (let i = 0; i < standings.length; i++) {
      const c = standings[i];
      const row = document.createElement("div");
      row.className = "standing-row" + (c.isPlayer ? " is-player" : "");

      const left = document.createElement("div");
      left.className = "standing-left";
      left.innerHTML =
        '<span class="standing-pos">' + ordinal(i + 1) + '</span>' +
        '<span class="mini-car-dot" style="background:' + c.color + ';width:10px;height:10px;border-width:1.5px;"></span>' +
        '<span>' + c.name + '</span>';

      const right = document.createElement("div");
      right.className = "standing-right";
      right.textContent = c.finished
        ? formatTime(c.finishTime)
        : "Lap " + c.lap + "/" + MR.TOTAL_LAPS;

      row.appendChild(left);
      row.appendChild(right);
      finalStandingsEl.appendChild(row);
    }

    finishOverlay.classList.remove("hidden");
  }

  function updateHUD() {
    const standings = getSortedStandings();
    const playerRank = standings.indexOf(playerCar) + 1;

    posEl.textContent = ordinal(playerRank);
    lapEl.textContent = Math.min(playerCar.lap, MR.TOTAL_LAPS) + "/" + MR.TOTAL_LAPS;
    timerEl.textContent = formatTime(raceTime);
    speedEl.textContent = Math.round(playerCar.speed * 0.55);
    if (mapEl) {
      mapEl.textContent = track.number + "/5";
      mapEl.title = track.name;
    }

    // Compact opponent lap strip
    let stripHtml = "";
    for (let i = 0; i < standings.length; i++) {
      const c = standings[i];
      if (c.isPlayer) continue;
      stripHtml +=
        '<div class="strip-chip">' +
        '<span class="strip-dot" style="background:' + c.color + '"></span>' +
        '<span>' + c.name + " L" + Math.min(c.lap, MR.TOTAL_LAPS) + '</span>' +
        '</div>';
    }
    standingsStripEl.innerHTML = stripHtml;
  }

  function setCountdownDisplay(label, isGo) {
    if (lastCountdownLabel === label) return;
    lastCountdownLabel = label;
    countdownText.textContent = label;
    countdownText.className = isGo ? "countdown-text countdown-go" : "countdown-text";
    // Retrigger pop animation
    countdownText.style.animation = "none";
    void countdownText.offsetWidth;
    countdownText.style.animation = "";
  }

  function update(dt) {
    // Update particles in all non-paused states
    if (state !== "paused") {
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = particles[i];
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= Math.exp(-3 * dt);
        p.vy *= Math.exp(-3 * dt);
      }
    }

    if (state === "countdown") {
      countdownTimer -= dt;
      if (countdownTimer > 2) {
        setCountdownDisplay("3", false);
      } else if (countdownTimer > 1) {
        setCountdownDisplay("2", false);
      } else if (countdownTimer > 0) {
        setCountdownDisplay("1", false);
      } else {
        state = "racing";
        goBannerTimer = 0.7;
        setCountdownDisplay("GO!", true);
      }
      return;
    }

    if (state !== "racing") return;

    if (goBannerTimer > 0) {
      goBannerTimer -= dt;
      if (goBannerTimer <= 0) {
        countdownOverlay.classList.add("hidden");
      }
    }

    raceTime += dt;

    // Update each car
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      const ctrl = car.isPlayer
        ? input.getPlayerControl(car.angle)
        : MR.computeAIControl(car, cars, track, dt);

      MR.updateCarPhysics(car, ctrl, track, dt, raceTime);

      // Subtle grass dust particles when off-road at speed
      if (car.surface === "grass" && car.speed > 45 && Math.random() < 0.35) {
        spawnParticle(
          car.x - Math.cos(car.angle) * 10 + (Math.random() - 0.5) * 8,
          car.y - Math.sin(car.angle) * 10 + (Math.random() - 0.5) * 8,
          (Math.random() - 0.5) * 24,
          (Math.random() - 0.5) * 24,
          "#86efac",
          3.2,
          0.35
        );
      }

      if (car.isPlayer && car.disqualified) {
        triggerDisqualification();
        return;
      }

      if (car.finished) {
        triggerFinish(car);
        return;
      }
    }

    // Off-track 5-second warning banner for player
    if (playerCar.offTrackTimer > 0 && !playerCar.disqualified) {
      const secsLeft = Math.max(1, Math.ceil(5.0 - playerCar.offTrackTimer));
      offtrackSecondsEl.textContent = String(secsLeft);
      offtrackCountEl.textContent = String(secsLeft);
      offtrackWarningEl.classList.remove("hidden");
    } else {
      offtrackWarningEl.classList.add("hidden");
    }

    MR.resolveCarCollisions(cars);
    updateHUD();
  }

  function render() {
    ctx.clearRect(0, 0, track.width, track.height);
    ctx.drawImage(track.offscreen, 0, 0);

    // Draw particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles[i];
      if (!p.active) continue;
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Draw cars (player last so player is always crisp on top)
    for (let i = 0; i < cars.length; i++) {
      if (!cars[i].isPlayer) MR.drawCar(ctx, cars[i]);
    }
    MR.drawCar(ctx, playerCar);
  }

  function loop(timestamp) {
    if (!lastFrameTime) lastFrameTime = timestamp;
    const rawDt = (timestamp - lastFrameTime) / 1000;
    lastFrameTime = timestamp;
    // Clamp dt to avoid physics jumps on tab switch
    const dt = Math.min(rawDt, 0.05);

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // UI Button Wiring
  btnStart.addEventListener("click", startCountdown);
  btnRestart.addEventListener("click", restartWithNewMap);
  btnRestartPause.addEventListener("click", restartWithNewMap);

  btnPause.addEventListener("click", function () {
    if (state === "racing") {
      state = "paused";
      input.resetJoystick();
      pauseOverlay.classList.remove("hidden");
    }
  });

  btnResume.addEventListener("click", function () {
    if (state === "paused") {
      state = "racing";
      pauseOverlay.classList.add("hidden");
    }
  });

  btnMenu.addEventListener("click", function () {
    state = "menu";
    selectNextMap();
    MR.placeCarsOnGrid(cars, track);
    finishOverlay.classList.add("hidden");
    offtrackWarningEl.classList.add("hidden");
    hudEl.classList.add("hidden");
    standingsStripEl.classList.add("hidden");
    countdownOverlay.classList.add("hidden");
    input.updateDeviceUI(false);
    startOverlay.classList.remove("hidden");
  });

  // Initialize grid preview behind start modal & start loop
  MR.placeCarsOnGrid(cars, track);
  input.updateDeviceUI(false);
  requestAnimationFrame(loop);
})(window);
