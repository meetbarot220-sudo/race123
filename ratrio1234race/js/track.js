(function (global) {
  "use strict";

  const LOGICAL_WIDTH = 600;
  const LOGICAL_HEIGHT = 900;
  const ROAD_HALF_WIDTH = 44;
  const BORDER_HALF_WIDTH = 55;

  // Clockwise winding loop inspired by 1234 Player Games Car Race
  const CONTROL_POINTS = [
    { x: 125, y: 580 }, // Start/finish approach
    { x: 125, y: 420 }, // Start/finish straight (going up)
    { x: 132, y: 260 },
    { x: 185, y: 155 }, // Top-left turn
    { x: 315, y: 142 },
    { x: 445, y: 185 }, // Top-right turn
    { x: 485, y: 288 },
    { x: 418, y: 382 }, // Mid-right chicane in
    { x: 352, y: 438 },
    { x: 452, y: 522 }, // Mid-right chicane out
    { x: 485, y: 645 },
    { x: 415, y: 742 }, // Bottom-right sweep
    { x: 270, y: 755 },
    { x: 148, y: 698 }  // Bottom-left sweep
  ];

  function catmullRom(p0, p1, p2, p3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    return {
      x: 0.5 * (
        (2 * p1.x) +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3
      ),
      y: 0.5 * (
        (2 * p1.y) +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3
      )
    };
  }

  function buildTrack() {
    // 1. Oversample spline densely, then resample to uniform arc-length steps
    const dense = [];
    const n = CONTROL_POINTS.length;
    const stepsPerSeg = 32;
    for (let i = 0; i < n; i++) {
      const p0 = CONTROL_POINTS[(i - 1 + n) % n];
      const p1 = CONTROL_POINTS[i];
      const p2 = CONTROL_POINTS[(i + 1) % n];
      const p3 = CONTROL_POINTS[(i + 2) % n];
      for (let s = 0; s < stepsPerSeg; s++) {
        dense.push(catmullRom(p0, p1, p2, p3, s / stepsPerSeg));
      }
    }

    // Compute cumulative arc length
    const cumLen = [0];
    let totalLen = 0;
    for (let i = 1; i < dense.length; i++) {
      const dx = dense[i].x - dense[i - 1].x;
      const dy = dense[i].y - dense[i - 1].y;
      totalLen += Math.hypot(dx, dy);
      cumLen.push(totalLen);
    }
    // Close loop length
    const closeDx = dense[0].x - dense[dense.length - 1].x;
    const closeDy = dense[0].y - dense[dense.length - 1].y;
    totalLen += Math.hypot(closeDx, closeDy);

    // Resample to 420 uniform points
    const sampleCount = 420;
    const points = [];
    let dIdx = 0;
    for (let i = 0; i < sampleCount; i++) {
      const targetS = (i / sampleCount) * totalLen;
      while (dIdx < dense.length - 1 && cumLen[dIdx + 1] < targetS) {
        dIdx++;
      }
      const pA = dense[dIdx];
      const pB = dense[(dIdx + 1) % dense.length];
      const sA = cumLen[dIdx];
      const sB = dIdx + 1 < dense.length ? cumLen[dIdx + 1] : totalLen;
      const segLen = Math.max(0.0001, sB - sA);
      const frac = Math.min(1, Math.max(0, (targetS - sA) / segLen));
      points.push({
        x: pA.x + (pB.x - pA.x) * frac,
        y: pA.y + (pB.y - pA.y) * frac,
        s: targetS,
        tx: 0,
        ty: 0,
        nx: 0,
        ny: 0,
        curvature: 0
      });
    }

    // Compute tangents, normals, and curvature
    for (let i = 0; i < sampleCount; i++) {
      const prev = points[(i - 2 + sampleCount) % sampleCount];
      const next = points[(i + 2) % sampleCount];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      points[i].tx = dx / len;
      points[i].ty = dy / len;
      points[i].nx = -points[i].ty;
      points[i].ny = points[i].tx;
    }

    for (let i = 0; i < sampleCount; i++) {
      const pPrev = points[(i - 4 + sampleCount) % sampleCount];
      const pNext = points[(i + 4) % sampleCount];
      const dot = pPrev.tx * pNext.tx + pPrev.ty * pNext.ty;
      const clamped = Math.max(-1, Math.min(1, dot));
      points[i].curvature = Math.acos(clamped);
    }

    // Start/finish line at index 24 (on the clean left vertical straightaway)
    const startIndex = 24;
    // Rotate points so index 0 IS the start/finish line!
    const ordered = [];
    for (let i = 0; i < sampleCount; i++) {
      const src = points[(startIndex + i) % sampleCount];
      ordered.push({
        x: src.x,
        y: src.y,
        s: (i / sampleCount) * totalLen,
        tx: src.tx,
        ty: src.ty,
        nx: src.nx,
        ny: src.ny,
        curvature: src.curvature
      });
    }

    function getPointAtS(s) {
      const wrapped = ((s % totalLen) + totalLen) % totalLen;
      const fIdx = (wrapped / totalLen) * sampleCount;
      const i0 = Math.floor(fIdx) % sampleCount;
      const i1 = (i0 + 1) % sampleCount;
      const t = fIdx - Math.floor(fIdx);
      const a = ordered[i0];
      const b = ordered[i1];
      const tx = a.tx + (b.tx - a.tx) * t;
      const ty = a.ty + (b.ty - a.ty) * t;
      const tLen = Math.hypot(tx, ty) || 1;
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        s: wrapped,
        tx: tx / tLen,
        ty: ty / tLen,
        nx: -(ty / tLen),
        ny: tx / tLen,
        curvature: a.curvature + (b.curvature - a.curvature) * t
      };
    }

    function getNearest(x, y) {
      let bestDistSq = Infinity;
      let bestIdx = 0;
      for (let i = 0; i < sampleCount; i++) {
        const p = ordered[i];
        const dx = x - p.x;
        const dy = y - p.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
      const p = ordered[bestIdx];
      return {
        index: bestIdx,
        s: p.s,
        dist: Math.sqrt(bestDistSq),
        point: p
      };
    }

    function getSurfaceAt(x, y) {
      const nearest = getNearest(x, y);
      if (nearest.dist <= ROAD_HALF_WIDTH) {
        return { surface: "road", nearest };
      }
      if (nearest.dist <= BORDER_HALF_WIDTH) {
        return { surface: "curb", nearest };
      }
      return { surface: "grass", nearest };
    }

    // Generate cartoon trees & bushes safely away from road & borders
    const scenery = generateScenery(getNearest);

    // Pre-render static track canvas
    const offscreen = renderStaticTrack(ordered, scenery);

    return {
      width: LOGICAL_WIDTH,
      height: LOGICAL_HEIGHT,
      roadHalfWidth: ROAD_HALF_WIDTH,
      borderHalfWidth: BORDER_HALF_WIDTH,
      totalLength: totalLen,
      points: ordered,
      getPointAtS,
      getNearest,
      getSurfaceAt,
      offscreen
    };
  }

  function generateScenery(getNearest) {
    // Deterministic pseudo-random generator for consistent cheerful layout
    let seed = 4219;
    function rand() {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    }

    const items = [];
    const candidates = 150;
    for (let i = 0; i < candidates; i++) {
      const x = 32 + rand() * (LOGICAL_WIDTH - 64);
      const y = 92 + rand() * (LOGICAL_HEIGHT - 124);
      // Keep bottom-left corner clear for mobile joystick
      if (x < 145 && y > 745) continue;

      const isTree = rand() > 0.42;
      const radius = isTree ? 16 + rand() * 8 : 10 + rand() * 6;
      const nearest = getNearest(x, y);
      if (nearest.dist < BORDER_HALF_WIDTH + radius + 14) continue;

      // Avoid overlapping other scenery
      let overlaps = false;
      for (let j = 0; j < items.length; j++) {
        const other = items[j];
        if (Math.hypot(x - other.x, y - other.y) < radius + other.radius + 8) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      items.push({
        type: isTree ? "tree" : "bush",
        x,
        y,
        radius,
        hueShift: rand()
      });
    }
    return items;
  }

  function renderStaticTrack(points, scenery) {
    const canvas = document.createElement("canvas");
    canvas.width = LOGICAL_WIDTH;
    canvas.height = LOGICAL_HEIGHT;
    const ctx = canvas.getContext("2d");

    // 1. Cheerful grassy background with subtle alternating mowing bands
    ctx.fillStyle = "#52bd4d";
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    ctx.fillStyle = "#4ab245";
    for (let y = 0; y < LOGICAL_HEIGHT; y += 60) {
      ctx.fillRect(0, y, LOGICAL_WIDTH, 30);
    }

    // Subtle grass tufts
    ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
    for (let i = 0; i < 45; i++) {
      const gx = ((i * 137) % (LOGICAL_WIDTH - 40)) + 20;
      const gy = ((i * 251) % (LOGICAL_HEIGHT - 40)) + 20;
      ctx.beginPath();
      ctx.arc(gx, gy, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    function traceCenterline() {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y);
      }
      ctx.closePath();
    }

    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // 2. Soft drop shadow under the track
    ctx.save();
    ctx.translate(0, 5);
    traceCenterline();
    ctx.strokeStyle = "rgba(22, 66, 22, 0.28)";
    ctx.lineWidth = BORDER_HALF_WIDTH * 2 + 4;
    ctx.stroke();
    ctx.restore();

    // 3. Outer dark outline around the cream/yellow border
    traceCenterline();
    ctx.strokeStyle = "#d9a426";
    ctx.lineWidth = BORDER_HALF_WIDTH * 2 + 4;
    ctx.stroke();

    // 4. Yellow/Cream border around the road
    traceCenterline();
    ctx.strokeStyle = "#ffe58f";
    ctx.lineWidth = BORDER_HALF_WIDTH * 2;
    ctx.stroke();

    // 5. Main smooth asphalt road
    traceCenterline();
    ctx.strokeStyle = "#4b5563";
    ctx.lineWidth = ROAD_HALF_WIDTH * 2;
    ctx.stroke();

    // 6. Subtle inner road highlight + dashed center lane
    traceCenterline();
    ctx.strokeStyle = "#566171";
    ctx.lineWidth = ROAD_HALF_WIDTH * 2 - 12;
    ctx.stroke();

    ctx.save();
    traceCenterline();
    ctx.setLineDash([16, 18]);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    // 7. Checkered Start / Finish Line at points[0]
    const startPt = points[0];
    ctx.save();
    ctx.translate(startPt.x, startPt.y);
    ctx.rotate(Math.atan2(startPt.ty, startPt.tx));

    const cols = 2;
    const rows = 8;
    const cellW = 8;
    const cellH = (ROAD_HALF_WIDTH * 2) / rows;
    const startX = -(cols * cellW) / 2;
    const startY = -ROAD_HALF_WIDTH;

    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        ctx.fillStyle = (c + r) % 2 === 0 ? "#ffffff" : "#1f2937";
        ctx.fillRect(startX + c * cellW, startY + r * cellH, cellW, cellH + 0.5);
      }
    }
    ctx.restore();

    // 8. Cartoon trees & bushes
    for (let i = 0; i < scenery.length; i++) {
      const item = scenery[i];
      if (item.type === "tree") {
        drawCartoonTree(ctx, item.x, item.y, item.radius, item.hueShift);
      } else {
        drawCartoonBush(ctx, item.x, item.y, item.radius, item.hueShift);
      }
    }

    return canvas;
  }

  function drawCartoonTree(ctx, x, y, r, hueShift) {
    // Shadow
    ctx.fillStyle = "rgba(18, 60, 18, 0.24)";
    ctx.beginPath();
    ctx.arc(x + 3, y + 5, r, 0, Math.PI * 2);
    ctx.fill();

    // Dark green outer canopy
    ctx.fillStyle = hueShift > 0.5 ? "#2e8b3c" : "#257a35";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    // Brighter layered canopy
    ctx.fillStyle = hueShift > 0.5 ? "#43b549" : "#38a644";
    ctx.beginPath();
    ctx.arc(x - r * 0.14, y - r * 0.14, r * 0.76, 0, Math.PI * 2);
    ctx.fill();

    // Highlight puff
    ctx.fillStyle = "#6ee062";
    ctx.beginPath();
    ctx.arc(x - r * 0.28, y - r * 0.28, r * 0.36, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCartoonBush(ctx, x, y, r, hueShift) {
    ctx.fillStyle = "rgba(18, 60, 18, 0.2)";
    ctx.beginPath();
    ctx.arc(x + 2, y + 3, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = hueShift > 0.5 ? "#359e41" : "#2d8f3b";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#5ad158";
    ctx.beginPath();
    ctx.arc(x - r * 0.2, y - r * 0.2, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }

  global.MiniRace = global.MiniRace || {};
  global.MiniRace.createTrack = buildTrack;
})(window);
