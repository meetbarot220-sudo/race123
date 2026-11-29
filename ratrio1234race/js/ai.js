(function (global) {
  "use strict";

  const AI_PROFILES = [
    {
      id: "ai-red",
      name: "Blaze",
      color: "#ff3d3d",
      accent: "#ffd54f",
      laneOffset: -12,
      personality: {
        topSpeed: 233,
        lookAhead: 66,
        cornerSlowdown: 0.28,
        preferredLane: -10,
        overtakeAggression: 1.0
      }
    },
    {
      id: "ai-yellow",
      name: "Sunny",
      color: "#ffb300",
      accent: "#ffffff",
      laneOffset: 12,
      personality: {
        topSpeed: 228,
        lookAhead: 72,
        cornerSlowdown: 0.34,
        preferredLane: 10,
        overtakeAggression: 0.75
      }
    },
    {
      id: "ai-purple",
      name: "Viper",
      color: "#9c27b0",
      accent: "#80deea",
      laneOffset: 0,
      personality: {
        topSpeed: 224,
        lookAhead: 78,
        cornerSlowdown: 0.42,
        preferredLane: 0,
        overtakeAggression: 0.6
      }
    }
  ];

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function computeAIControl(car, allCars, track, dt) {
    const p = car.personality;
    const L = track.totalLength;

    // Stuck detection & recovery
    if (car.speed < 28) {
      car.stuckTimer += dt;
      if (car.stuckTimer > 1.0) {
        car.recoverTimer = 0.5;
        car.stuckTimer = 0;
      }
    } else {
      car.stuckTimer = Math.max(0, car.stuckTimer - dt * 2);
    }

    if (car.recoverTimer > 0) {
      car.recoverTimer -= dt;
      const aheadPt = track.getPointAtS(car.s + 35);
      const desired = Math.atan2(aheadPt.y - car.y, aheadPt.x - car.x);
      const diff = normalizeAngle(desired - car.angle);
      return {
        steer: Math.max(-1, Math.min(1, -diff * 1.5)),
        throttle: 0,
        brake: true
      };
    }

    // Overtaking lane adjustment
    let targetLane = p.preferredLane;
    for (let i = 0; i < allCars.length; i++) {
      const other = allCars[i];
      if (other === car) continue;

      let ds = other.s - car.s;
      if (ds < 0) ds += L;
      if (ds > 6 && ds < 62) {
        // Check lateral proximity
        const dx = other.x - car.x;
        const dy = other.y - car.y;
        const pt = track.getPointAtS(car.s);
        const otherLat = (other.x - pt.x) * pt.nx + (other.y - pt.y) * pt.ny;
        const myLat = (car.x - pt.x) * pt.nx + (car.y - pt.y) * pt.ny;
        if (Math.abs(otherLat - myLat) < 22 && Math.hypot(dx, dy) < 62) {
          targetLane = otherLat > 0 ? -20 : 20;
          break;
        }
      }
    }

    car.laneOffset += (targetLane - car.laneOffset) * Math.min(1, 3.2 * dt);

    // Look ahead along track spline (shorter when off-road to return quickly)
    const lookDist = car.surface === "grass" ? 42 : p.lookAhead;
    const targetPt = track.getPointAtS(car.s + lookDist);
    const tx = targetPt.x + targetPt.nx * car.laneOffset;
    const ty = targetPt.y + targetPt.ny * car.laneOffset;

    const desiredAngle = Math.atan2(ty - car.y, tx - car.x);
    const angleDiff = normalizeAngle(desiredAngle - car.angle);

    const steer = Math.max(-1, Math.min(1, angleDiff / 0.52));

    // Curvature-aware throttle so bots take corners smoothly
    const midPt = track.getPointAtS(car.s + 50);
    const farPt = track.getPointAtS(car.s + 95);
    const maxCurv = Math.max(midPt.curvature, farPt.curvature);
    let throttle = 1.0;
    if (car.surface === "road" && maxCurv > 0.35) {
      throttle = Math.max(0.72, 1.0 - (maxCurv - 0.35) * p.cornerSlowdown);
    }

    return {
      steer,
      throttle,
      brake: false
    };
  }

  global.MiniRace = global.MiniRace || {};
  global.MiniRace.AI_PROFILES = AI_PROFILES;
  global.MiniRace.computeAIControl = computeAIControl;
})(window);
