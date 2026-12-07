(function (global) {
  "use strict";

  const TOTAL_LAPS = 3;
  const CAR_RADIUS = 13;
  const OFF_TRACK_LIMIT = 5.0;
  const ROAD_RETURN_CONFIRM = 0.45;

  function createCar(config) {
    return {
      id: config.id,
      name: config.name,
      color: config.color,
      accent: config.accent,
      isPlayer: Boolean(config.isPlayer),
      personality: config.personality || null,

      // Spatial state
      x: 0,
      y: 0,
      prevX: 0,
      prevY: 0,
      angle: -Math.PI / 2,
      vx: 0,
      vy: 0,
      speed: 0,
      steerInput: 0,

      // Track, checkpoint & anti-cheat state
      surface: "road",
      s: 0,
      lastS: 0,
      nextCheckpoint: 1,
      checkpointsPassed: 0,
      lap: 1,
      totalProgress: 0,
      offTrackTimer: 0,
      onRoadConfirmTimer: 0,
      disqualified: false,
      score: null,
      finished: false,
      finishTime: null,

      // AI / recovery helpers
      laneOffset: config.laneOffset || 0,
      stuckTimer: 0,
      recoverTimer: 0
    };
  }

  function placeCarsOnGrid(cars, track) {
    // 2x2 staggered starting grid just behind the start/finish line (s = 0)
    const offsets = [
      { back: 28, side: -16 },
      { back: 28, side: 16 },
      { back: 62, side: -16 },
      { back: 62, side: 16 }
    ];

    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      const slot = offsets[i % offsets.length];
      const s = track.totalLength - slot.back;
      const pt = track.getPointAtS(s);

      car.x = pt.x + pt.nx * slot.side;
      car.y = pt.y + pt.ny * slot.side;
      car.prevX = car.x;
      car.prevY = car.y;
      car.angle = Math.atan2(pt.ty, pt.tx);
      car.vx = 0;
      car.vy = 0;
      car.speed = 0;
      car.steerInput = 0;
      car.surface = "road";
      car.s = s;
      car.lastS = s;
      car.nextCheckpoint = 1;
      car.checkpointsPassed = 0;
      car.lap = 1;
      car.totalProgress = -slot.back;
      car.offTrackTimer = 0;
      car.onRoadConfirmTimer = 0;
      car.disqualified = false;
      car.score = null;
      car.finished = false;
      car.finishTime = null;
      car.stuckTimer = 0;
      car.recoverTimer = 0;
    }
  }

  function updateCarPhysics(car, control, track, dt, raceTime) {
    if (car.disqualified) {
      car.vx = 0;
      car.vy = 0;
      car.speed = 0;
      return;
    }

    if (car.finished) {
      // Gently coast to a stop after crossing finish
      car.vx *= Math.exp(-3.5 * dt);
      car.vy *= Math.exp(-3.5 * dt);
      car.x += car.vx * dt;
      car.y += car.vy * dt;
      car.speed = Math.hypot(car.vx, car.vy);
      return;
    }

    car.prevX = car.x;
    car.prevY = car.y;

    const surfInfo = track.getSurfaceAt(car.x, car.y);
    car.surface = surfInfo.surface;

    // 5-Second Off-Track Rule:
    // Must genuinely return to the road surface (for ROAD_RETURN_CONFIRM) to clear the timer.
    if (car.surface === "grass") {
      car.onRoadConfirmTimer = 0;
      car.offTrackTimer += dt;
      if (car.offTrackTimer >= OFF_TRACK_LIMIT) {
        car.offTrackTimer = OFF_TRACK_LIMIT;
        car.disqualified = true;
        car.score = 0;
        car.totalProgress = -99999;
        car.vx = 0;
        car.vy = 0;
        car.speed = 0;
        return;
      }
    } else if (car.surface === "road") {
      if (car.offTrackTimer > 0) {
        car.onRoadConfirmTimer += dt;
        if (car.onRoadConfirmTimer >= ROAD_RETURN_CONFIRM) {
          car.offTrackTimer = 0;
          car.onRoadConfirmTimer = 0;
        }
      }
    } else {
      // On curb/border: does not confirm genuine road return
      car.onRoadConfirmTimer = 0;
    }

    const topSpeedBase = car.isPlayer ? 236 : (car.personality ? car.personality.topSpeed : 230);
    let maxSpeed = topSpeedBase;
    let accel = 265;
    let grip = 9.5;

    if (car.surface === "curb") {
      maxSpeed = topSpeedBase * 0.86;
      accel = 230;
      grip = 8.5;
    } else if (car.surface === "grass") {
      maxSpeed = topSpeedBase * 0.37; // Dramatic slowdown off-road
      accel = 155;
      grip = 12.0; // Easy to steer back onto the track
    }

    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    const rx = -fy;
    const ry = fx;

    let forwardSpeed = car.vx * fx + car.vy * fy;
    let lateralSpeed = car.vx * rx + car.vy * ry;

    // Smooth steering input
    const targetSteer = Math.max(-1, Math.min(1, control.steer || 0));
    car.steerInput += (targetSteer - car.steerInput) * Math.min(1, 14 * dt);

    // Steering rate scales with speed, reverses when backing up
    const speedNorm = Math.min(1, Math.abs(forwardSpeed) / 75);
    const turnDir = forwardSpeed >= -10 ? 1 : -1;
    const turnRate = (car.surface === "grass" ? 3.8 : 3.45) * (0.35 + 0.65 * speedNorm);
    car.angle += car.steerInput * turnRate * turnDir * dt;

    // Throttle / Brake / Reverse
    if (control.brake) {
      if (forwardSpeed > 12) {
        forwardSpeed -= 380 * dt;
      } else {
        forwardSpeed = Math.max(-95, forwardSpeed - 190 * dt);
      }
    } else {
      const targetMax = maxSpeed * Math.max(0.2, Math.min(1, control.throttle != null ? control.throttle : 1));
      if (forwardSpeed < targetMax) {
        forwardSpeed = Math.min(targetMax, forwardSpeed + accel * dt);
      } else {
        // Drag down smoothly when entering grass or lifting
        const drag = car.surface === "grass" ? 5.2 : 2.2;
        forwardSpeed += (targetMax - forwardSpeed) * Math.min(1, drag * dt);
      }
    }

    // Slight arcade drift on sharp road corners
    const isDrifting = car.surface === "road" && Math.abs(car.steerInput) > 0.55 && forwardSpeed > 150;
    const effectiveGrip = isDrifting ? 6.6 : grip;
    lateralSpeed *= Math.exp(-effectiveGrip * dt);

    // Reconstruct world velocity along updated heading
    const nfx = Math.cos(car.angle);
    const nfy = Math.sin(car.angle);
    const nrx = -nfy;
    const nry = nfx;

    car.vx = nfx * forwardSpeed + nrx * lateralSpeed;
    car.vy = nfy * forwardSpeed + nry * lateralSpeed;
    car.speed = Math.hypot(car.vx, car.vy);

    car.x += car.vx * dt;
    car.y += car.vy * dt;

    // Keep car inside arena bounds
    const pad = 20;
    if (car.x < pad) {
      car.x = pad;
      car.vx = Math.abs(car.vx) * 0.4;
    } else if (car.x > track.width - pad) {
      car.x = track.width - pad;
      car.vx = -Math.abs(car.vx) * 0.4;
    }
    if (car.y < pad + 56) {
      car.y = pad + 56;
      car.vy = Math.abs(car.vy) * 0.4;
    } else if (car.y > track.height - pad) {
      car.y = track.height - pad;
      car.vy = -Math.abs(car.vy) * 0.4;
    }

    // Trackside obstacle collisions (buildings, barrier blocks)
    if (track.obstacles && track.obstacles.length > 0) {
      for (let i = 0; i < track.obstacles.length; i++) {
        const obs = track.obstacles[i];
        if (obs.type === "rect") {
          const cx = Math.max(obs.x, Math.min(car.x, obs.x + obs.w));
          const cy = Math.max(obs.y, Math.min(car.y, obs.y + obs.h));
          const dx = car.x - cx;
          const dy = car.y - cy;
          const dist = Math.hypot(dx, dy);
          if (dist < CAR_RADIUS) {
            let nx = 0;
            let ny = -1;
            if (dist > 0.001) {
              nx = dx / dist;
              ny = dy / dist;
            }
            const push = CAR_RADIUS - dist;
            car.x += nx * push;
            car.y += ny * push;
            const vn = car.vx * nx + car.vy * ny;
            if (vn < 0) {
              car.vx -= 1.35 * vn * nx;
              car.vy -= 1.35 * vn * ny;
            }
          }
        }
      }
    }

    // Update lap & progress
    updateLapProgress(car, track, raceTime);
  }

  function updateLapProgress(car, track, raceTime) {
    const nearest = track.getNearest(car.x, car.y);
    const L = track.totalLength;
    car.lastS = car.s;
    car.s = nearest.s;

    // Teleport / jump guard
    const stepDist = Math.hypot(car.x - car.prevX, car.y - car.prevY);
    if (stepDist > 120) {
      return;
    }

    const cps = track.checkpoints;
    const N = cps.length;
    const cp = cps[car.nextCheckpoint];

    // Sequential checkpoint validation (must be on/near track corridor & moving forward)
    const dx = car.x - cp.x;
    const dy = car.y - cp.y;
    const along = dx * cp.tx + dy * cp.ty;
    const lat = Math.abs(dx * cp.nx + dy * cp.ny);
    const prevAlong = (car.prevX - cp.x) * cp.tx + (car.prevY - cp.y) * cp.ty;
    const forwardVel = car.vx * cp.tx + car.vy * cp.ty;

    const inCorridor = lat <= track.borderHalfWidth + 14;
    const crossedForward = prevAlong <= 0 && along >= 0 && Math.abs(along) < 42;
    const nearForward = Math.abs(along) < 26 && forwardVel > 5;

    if (inCorridor && (crossedForward || nearForward)) {
      if (car.nextCheckpoint === 0) {
        // Finish line only counts if ALL checkpoints (1..N-1) were passed in sequence
        if (car.checkpointsPassed === N - 1) {
          car.lap += 1;
          car.checkpointsPassed = 0;
          car.nextCheckpoint = 1;
          if (car.lap > TOTAL_LAPS) {
            car.lap = TOTAL_LAPS;
            car.finished = true;
            car.finishTime = raceTime;
          }
        }
      } else {
        car.checkpointsPassed += 1;
        car.nextCheckpoint = (car.nextCheckpoint + 1) % N;
      }
    }

    // Validated progress: prevents shortcutters from appearing ahead in standings
    const cpSegLen = L / N;
    const prevCpS = (car.checkpointsPassed / N) * L;
    let localS = 0;
    if (car.lap === 1 && car.checkpointsPassed === 0 && car.s > L * 0.75) {
      localS = car.s - L; // Behind start line before crossing s=0
    } else {
      const delta = car.s - prevCpS;
      if (delta >= -20 && delta <= cpSegLen + 35) {
        localS = Math.max(0, Math.min(cpSegLen, delta));
      }
    }
    car.totalProgress = (car.lap - 1) * L + prevCpS + localS;
  }

  function resolveCarCollisions(cars) {
    const minDist = CAR_RADIUS * 2;
    for (let i = 0; i < cars.length; i++) {
      for (let j = i + 1; j < cars.length; j++) {
        const a = cars[i];
        const b = cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.001 && dist < minDist) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minDist - dist) * 0.5;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          // Gentle elastic bump
          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal < 0) {
            const impulse = -0.65 * velAlongNormal;
            a.vx -= nx * impulse;
            a.vy -= ny * impulse;
            b.vx += nx * impulse;
            b.vy += ny * impulse;
          }
        }
      }
    }
  }

  function drawCar(ctx, car) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    roundRect(ctx, -14, -9 + 2.5, 28, 18, 6);
    ctx.fill();

    // 4 Wheels
    ctx.fillStyle = "#1f2937";
    ctx.fillRect(-10, -11, 7, 3.5);
    ctx.fillRect(4, -11, 7, 3.5);
    ctx.fillRect(-10, 7.5, 7, 3.5);
    ctx.fillRect(4, 7.5, 7, 3.5);

    // Main car body
    ctx.fillStyle = car.color;
    roundRect(ctx, -14, -9, 28, 18, 6);
    ctx.fill();

    // White outline for crisp cartoon readability
    ctx.strokeStyle = car.isPlayer ? "#ffffff" : "rgba(255,255,255,0.7)";
    ctx.lineWidth = car.isPlayer ? 2 : 1.4;
    ctx.stroke();

    // Racing stripe
    ctx.fillStyle = car.accent;
    ctx.fillRect(-12, -2.2, 24, 4.4);

    // Windshield & rear glass
    ctx.fillStyle = "#1e293b";
    roundRect(ctx, 2, -6.2, 6, 12.4, 2);
    ctx.fill();
    roundRect(ctx, -9, -5.6, 4.5, 11.2, 1.5);
    ctx.fill();

    // Headlights
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(11.5, -6.5, 2.5, 3);
    ctx.fillRect(11.5, 3.5, 2.5, 3);

    ctx.restore();

    // Small "YOU" indicator above player car
    if (car.isPlayer) {
      ctx.save();
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#1e3a8a";
      ctx.lineWidth = 3;
      ctx.font = "900 10px Trebuchet MS, sans-serif";
      ctx.textAlign = "center";
      ctx.strokeText("YOU", car.x, car.y - 17);
      ctx.fillText("YOU", car.x, car.y - 17);
      ctx.restore();
    }
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  global.MiniRace = global.MiniRace || {};
  global.MiniRace.TOTAL_LAPS = TOTAL_LAPS;
  global.MiniRace.createCar = createCar;
  global.MiniRace.placeCarsOnGrid = placeCarsOnGrid;
  global.MiniRace.updateCarPhysics = updateCarPhysics;
  global.MiniRace.resolveCarCollisions = resolveCarCollisions;
  global.MiniRace.drawCar = drawCar;
})(window);
