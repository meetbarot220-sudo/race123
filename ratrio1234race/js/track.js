(function (global) {
  "use strict";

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

  function createSeededRandom(seedInit) {
    let seed = seedInit;
    return function rand() {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
  }

  function traceCenterline(ctx, points) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    ctx.closePath();
  }

  function drawCheckeredLine(ctx, startPt, roadHalfWidth) {
    ctx.save();
    ctx.translate(startPt.x, startPt.y);
    ctx.rotate(Math.atan2(startPt.ty, startPt.tx));

    const cols = 2;
    const rows = 8;
    const cellW = 8;
    const cellH = (roadHalfWidth * 2) / rows;
    const startX = -(cols * cellW) / 2;
    const startY = -roadHalfWidth;

    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        ctx.fillStyle = (c + r) % 2 === 0 ? "#ffffff" : "#1f2937";
        ctx.fillRect(startX + c * cellW, startY + r * cellH, cellW, cellH + 0.5);
      }
    }
    ctx.restore();
  }

  function drawCartoonTree(ctx, x, y, r, hueShift) {
    ctx.fillStyle = "rgba(18, 60, 18, 0.24)";
    ctx.beginPath();
    ctx.arc(x + 3, y + 5, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = hueShift > 0.5 ? "#2e8b3c" : "#257a35";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = hueShift > 0.5 ? "#43b549" : "#38a644";
    ctx.beginPath();
    ctx.arc(x - r * 0.14, y - r * 0.14, r * 0.76, 0, Math.PI * 2);
    ctx.fill();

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

  function drawBarrierBlock(ctx, x, y, w, h) {
    ctx.save();
    ctx.translate(x, y);
    // Shadow
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.fillRect(2, 3, w, h);

    // Clip and draw diagonal red/white stripes
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = "#dc2626";
    for (let sx = -h; sx < w + h; sx += 12) {
      ctx.beginPath();
      ctx.moveTo(sx, h);
      ctx.lineTo(sx + 6, h);
      ctx.lineTo(sx + 6 + h, 0);
      ctx.lineTo(sx + h, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0, 0, w, h);
    ctx.restore();
  }

  function drawPyramidBuilding(ctx, x, y, size) {
    ctx.save();
    ctx.translate(x, y);
    // Shadow
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.fillRect(5, 6, size, size);

    const cx = size / 2;
    const cy = size / 2;

    // 4 roof facets
    const facets = [
      { pts: [[0, 0], [size, 0], [cx, cy]], color: "#e2e8f0" },
      { pts: [[size, 0], [size, size], [cx, cy]], color: "#94a3b8" },
      { pts: [[size, size], [0, size], [cx, cy]], color: "#64748b" },
      { pts: [[0, size], [0, 0], [cx, cy]], color: "#cbd5e1" }
    ];
    for (let i = 0; i < facets.length; i++) {
      const f = facets[i];
      ctx.fillStyle = f.color;
      ctx.beginPath();
      ctx.moveTo(f.pts[0][0], f.pts[0][1]);
      ctx.lineTo(f.pts[1][0], f.pts[1][1]);
      ctx.lineTo(f.pts[2][0], f.pts[2][1]);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0, 0, size, size);
    ctx.restore();
  }

  function drawWaterLake(ctx, cx, cy, rx, ry, rot) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot || 0);

    // Outer shore/sand rim
    ctx.fillStyle = "#86efac";
    ctx.beginPath();
    ctx.ellipse(0, 0, rx + 5, ry + 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Main water
    ctx.fillStyle = "#0ea5e9";
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lighter inner ripple
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.ellipse(-rx * 0.14, -ry * 0.14, rx * 0.65, ry * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    // Specular shine
    ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
    ctx.beginPath();
    ctx.ellipse(-rx * 0.3, -ry * 0.28, rx * 0.22, ry * 0.14, -0.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawTrophySilhouette(ctx, x, y, scale, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot || 0);
    ctx.scale(scale, scale);
    ctx.fillStyle = "rgba(22, 101, 52, 0.16)";
    // Cup
    ctx.beginPath();
    ctx.moveTo(-14, -16);
    ctx.lineTo(14, -16);
    ctx.quadraticCurveTo(12, 4, 0, 6);
    ctx.quadraticCurveTo(-12, 4, -14, -16);
    ctx.fill();
    // Stem & base
    ctx.fillRect(-3, 5, 6, 10);
    ctx.fillRect(-10, 14, 20, 5);
    ctx.restore();
  }

  function drawCrossedFlags(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    const angles = [-0.55, 0.55];
    for (let a = 0; a < 2; a++) {
      ctx.save();
      ctx.rotate(angles[a]);
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(-2, -32, 4, 58);

      const dir = a === 0 ? -1 : 1;
      const fx = dir > 0 ? 2 : -30;
      const fy = -32;
      const cols = 4;
      const rows = 3;
      const cw = 7;
      const ch = 6;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? "#ffffff" : "#111827";
          ctx.fillRect(fx + c * cw, fy + r * ch, cw, ch);
        }
      }
      ctx.restore();
    }
    ctx.restore();
  }

  // ============================================================================
  // 5 PLAYABLE MAPS
  // ============================================================================
  const MAP_DEFINITIONS = [
    // --------------------------------------------------------------------------
    // MAP 1 — Compact obstacle circuit
    // --------------------------------------------------------------------------
    {
      id: "map1",
      number: 1,
      name: "Obstacle Circuit",
      width: 660,
      height: 720,
      roadHalfWidth: 40,
      borderHalfWidth: 51,
      sampleCount: 420,
      startIndex: 14,
      controlPoints: [
        { x: 138, y: 525 },
        { x: 138, y: 380 },
        { x: 138, y: 215 },
        { x: 168, y: 128 },
        { x: 265, y: 118 },
        { x: 358, y: 132 },
        { x: 396, y: 205 },
        { x: 396, y: 295 },
        { x: 448, y: 348 },
        { x: 545, y: 365 },
        { x: 576, y: 455 },
        { x: 552, y: 562 },
        { x: 472, y: 618 },
        { x: 325, y: 622 },
        { x: 200, y: 616 },
        { x: 148, y: 582 }
      ],
      obstacles: [
        { type: "rect", x: 235, y: 205, w: 58, h: 58 },
        { type: "rect", x: 290, y: 420, w: 58, h: 58 },
        { type: "rect", x: 222, y: 292, w: 26, h: 74 },
        { type: "rect", x: 222, y: 395, w: 26, h: 74 },
        { type: "rect", x: 432, y: 442, w: 26, h: 72 },
        { type: "rect", x: 64, y: 280, w: 22, h: 72 },
        { type: "rect", x: 64, y: 395, w: 22, h: 72 }
      ],
      renderBackground(ctx, w, h) {
        ctx.fillStyle = "#62b535";
        ctx.fillRect(0, 0, w, h);

        // Subtle lawn texture dots
        ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
        for (let x = 16; x < w; x += 24) {
          for (let y = 16; y < h; y += 24) {
            ctx.fillRect(x, y, 3, 3);
          }
        }

        // Sand/tan zone on the right side matching reference
        ctx.fillStyle = "#f3d5a5";
        ctx.beginPath();
        ctx.moveTo(410, 200);
        ctx.quadraticCurveTo(490, 175, 560, 225);
        ctx.lineTo(635, 295);
        ctx.lineTo(635, 685);
        ctx.quadraticCurveTo(510, 705, 405, 675);
        ctx.quadraticCurveTo(375, 510, 410, 200);
        ctx.closePath();
        ctx.fill();

        // Subtle horizontal sand texture lines
        ctx.strokeStyle = "rgba(180, 130, 70, 0.14)";
        ctx.lineWidth = 2;
        for (let y = 210; y < 685; y += 12) {
          ctx.beginPath();
          ctx.moveTo(400, y);
          ctx.lineTo(630, y);
          ctx.stroke();
        }
      },
      renderTrackSurface(ctx, points, roadHW, borderHW) {
        ctx.lineJoin = "round";
        ctx.lineCap = "round";

        // Drop shadow
        ctx.save();
        ctx.translate(0, 5);
        traceCenterline(ctx, points);
        ctx.strokeStyle = "rgba(0,0,0,0.22)";
        ctx.lineWidth = borderHW * 2 + 4;
        ctx.stroke();
        ctx.restore();

        // Dark outer rim
        traceCenterline(ctx, points);
        ctx.strokeStyle = "#334155";
        ctx.lineWidth = borderHW * 2 + 3;
        ctx.stroke();

        // White curb base
        traceCenterline(ctx, points);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = borderHW * 2;
        ctx.stroke();

        // Red dashed curb stripes around the entire track
        ctx.save();
        traceCenterline(ctx, points);
        ctx.setLineDash([14, 14]);
        ctx.strokeStyle = "#dc2626";
        ctx.lineWidth = borderHW * 2;
        ctx.stroke();
        ctx.restore();

        // Grey asphalt road
        traceCenterline(ctx, points);
        ctx.strokeStyle = "#7c8492";
        ctx.lineWidth = roadHW * 2;
        ctx.stroke();

        // Subtle inner road surface
        traceCenterline(ctx, points);
        ctx.strokeStyle = "#868e9c";
        ctx.lineWidth = roadHW * 2 - 10;
        ctx.stroke();

        drawCheckeredLine(ctx, points[0], roadHW);
      },
      renderDecorations(ctx) {
        // Pyramid-roofed trackside buildings
        drawPyramidBuilding(ctx, 235, 205, 58);
        drawPyramidBuilding(ctx, 290, 420, 58);

        // Red-and-white barrier blocks
        drawBarrierBlock(ctx, 222, 292, 26, 74);
        drawBarrierBlock(ctx, 222, 395, 26, 74);
        drawBarrierBlock(ctx, 432, 442, 26, 72);
        drawBarrierBlock(ctx, 64, 280, 22, 72);
        drawBarrierBlock(ctx, 64, 395, 22, 72);
        drawBarrierBlock(ctx, 560, 240, 32, 24);
        drawBarrierBlock(ctx, 305, 678, 72, 20);

        // Trees
        const trees = [
          { x: 44, y: 270, r: 20, h: 0.7 },
          { x: 44, y: 390, r: 21, h: 0.2 },
          { x: 278, y: 325, r: 22, h: 0.8 },
          { x: 278, y: 425, r: 20, h: 0.3 },
          { x: 410, y: 465, r: 20, h: 0.6 },
          { x: 465, y: 205, r: 22, h: 0.4 },
          { x: 555, y: 205, r: 22, h: 0.8 },
          { x: 618, y: 350, r: 20, h: 0.3 },
          { x: 618, y: 470, r: 21, h: 0.7 },
          { x: 618, y: 585, r: 20, h: 0.2 },
          { x: 525, y: 678, r: 20, h: 0.6 },
          { x: 425, y: 678, r: 21, h: 0.3 }
        ];
        for (let i = 0; i < trees.length; i++) {
          drawCartoonTree(ctx, trees[i].x, trees[i].y, trees[i].r, trees[i].h);
        }
      }
    },

    // --------------------------------------------------------------------------
    // MAP 2 — Scenic winding circuit
    // --------------------------------------------------------------------------
    {
      id: "map2",
      number: 2,
      name: "Scenic Circuit",
      width: 660,
      height: 820,
      roadHalfWidth: 38,
      borderHalfWidth: 48,
      sampleCount: 460,
      startIndex: 14,
      controlPoints: [
        { x: 430, y: 745 },
        { x: 290, y: 745 },
        { x: 165, y: 722 },
        { x: 96, y: 662 },
        { x: 106, y: 586 },
        { x: 198, y: 572 },
        { x: 306, y: 556 },
        { x: 332, y: 462 },
        { x: 256, y: 404 },
        { x: 142, y: 394 },
        { x: 92, y: 302 },
        { x: 98, y: 185 },
        { x: 188, y: 116 },
        { x: 302, y: 132 },
        { x: 356, y: 225 },
        { x: 358, y: 356 },
        { x: 438, y: 416 },
        { x: 512, y: 348 },
        { x: 536, y: 238 },
        { x: 600, y: 270 },
        { x: 598, y: 396 },
        { x: 526, y: 515 },
        { x: 504, y: 648 }
      ],
      obstacles: [],
      renderBackground(ctx, w, h) {
        ctx.fillStyle = "#79c242";
        ctx.fillRect(0, 0, w, h);

        // Subtle meadow variation
        ctx.fillStyle = "#6db538";
        for (let y = 0; y < h; y += 70) {
          ctx.fillRect(0, y, w, 34);
        }
      },
      renderTrackSurface(ctx, points, roadHW, borderHW) {
        ctx.lineJoin = "round";
        ctx.lineCap = "round";

        // Shadow
        ctx.save();
        ctx.translate(0, 4);
        traceCenterline(ctx, points);
        ctx.strokeStyle = "rgba(0,0,0,0.22)";
        ctx.lineWidth = borderHW * 2 + 2;
        ctx.stroke();
        ctx.restore();

        // Red-and-white curbs on outer edges
        traceCenterline(ctx, points);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = borderHW * 2;
        ctx.stroke();

        ctx.save();
        traceCenterline(ctx, points);
        ctx.setLineDash([12, 12]);
        ctx.strokeStyle = "#dc2626";
        ctx.lineWidth = borderHW * 2;
        ctx.stroke();
        ctx.restore();

        // Dark asphalt
        traceCenterline(ctx, points);
        ctx.strokeStyle = "#262930";
        ctx.lineWidth = roadHW * 2;
        ctx.stroke();

        // Dashed white center markings
        ctx.save();
        traceCenterline(ctx, points);
        ctx.setLineDash([14, 14]);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();

        drawCheckeredLine(ctx, points[0], roadHW);
      },
      renderDecorations(ctx) {
        // Small blue lake in lower-middle area
        drawWaterLake(ctx, 405, 622, 48, 36, -0.35);

        // Groups of lush trees
        const treeClusters = [
          // Top-left island cluster
          { x: 205, y: 225, r: 22, h: 0.6 },
          { x: 240, y: 205, r: 20, h: 0.2 },
          { x: 255, y: 255, r: 24, h: 0.8 },
          { x: 185, y: 265, r: 19, h: 0.4 },
          { x: 220, y: 295, r: 21, h: 0.7 },
          // Mid-left cluster
          { x: 135, y: 485, r: 20, h: 0.3 },
          { x: 180, y: 480, r: 22, h: 0.8 },
          { x: 225, y: 490, r: 19, h: 0.5 },
          // Mid-right cluster
          { x: 435, y: 495, r: 18, h: 0.6 },
          { x: 452, y: 528, r: 16, h: 0.2 },
          // Outer right trees
          { x: 582, y: 558, r: 18, h: 0.7 },
          { x: 598, y: 592, r: 17, h: 0.3 }
        ];
        for (let i = 0; i < treeClusters.length; i++) {
          const t = treeClusters[i];
          drawCartoonTree(ctx, t.x, t.y, t.r, t.h);
        }
      }
    },

    // --------------------------------------------------------------------------
    // MAP 3 — Horizontal snake circuit
    // --------------------------------------------------------------------------
    {
      id: "map3",
      number: 3,
      name: "Snake Circuit",
      width: 960,
      height: 600,
      roadHalfWidth: 36,
      borderHalfWidth: 45,
      sampleCount: 520,
      startIndex: 48,
      controlPoints: [
        { x: 165, y: 122 },
        { x: 360, y: 122 },
        { x: 560, y: 122 },
        { x: 720, y: 122 },
        { x: 785, y: 168 },
        { x: 760, y: 236 },
        { x: 660, y: 246 },
        { x: 605, y: 308 },
        { x: 645, y: 386 },
        { x: 750, y: 376 },
        { x: 845, y: 336 },
        { x: 900, y: 398 },
        { x: 885, y: 496 },
        { x: 800, y: 526 },
        { x: 620, y: 526 },
        { x: 420, y: 526 },
        { x: 240, y: 526 },
        { x: 175, y: 476 },
        { x: 205, y: 406 },
        { x: 340, y: 400 },
        { x: 465, y: 390 },
        { x: 485, y: 320 },
        { x: 425, y: 276 },
        { x: 260, y: 276 },
        { x: 125, y: 276 },
        { x: 72, y: 215 },
        { x: 88, y: 145 }
      ],
      obstacles: [],
      renderBackground(ctx, w, h) {
        ctx.fillStyle = "#6cc030";
        ctx.fillRect(0, 0, w, h);

        // Subtle watermark-style trophy silhouettes matching reference
        drawTrophySilhouette(ctx, 545, 200, 1.1, 0.18);
        drawTrophySilhouette(ctx, 865, 225, 1.0, 0.15);
        drawTrophySilhouette(ctx, 92, 430, 1.1, -0.2);

        // Crossed checkered flags in top-right corner
        drawCrossedFlags(ctx, 882, 118);
      },
      renderTrackSurface(ctx, points, roadHW, borderHW) {
        ctx.lineJoin = "round";
        ctx.lineCap = "round";

        // Drop shadow
        ctx.save();
        ctx.translate(0, 4);
        traceCenterline(ctx, points);
        ctx.strokeStyle = "rgba(0, 0, 0, 0.22)";
        ctx.lineWidth = borderHW * 2 + 2;
        ctx.stroke();
        ctx.restore();

        // Yellow road borders
        traceCenterline(ctx, points);
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = borderHW * 2;
        ctx.stroke();

        // Dark asphalt road
        traceCenterline(ctx, points);
        ctx.strokeStyle = "#22262c";
        ctx.lineWidth = roadHW * 2;
        ctx.stroke();

        // White dashed center markings
        ctx.save();
        traceCenterline(ctx, points);
        ctx.setLineDash([14, 14]);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.78)";
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();

        drawCheckeredLine(ctx, points[0], roadHW);
      },
      renderDecorations() {
        // Clean minimal style matching reference
      }
    },

    // --------------------------------------------------------------------------
    // MAP 4 — Vertical winding circuit
    // --------------------------------------------------------------------------
    {
      id: "map4",
      number: 4,
      name: "Desert Circuit",
      width: 660,
      height: 760,
      roadHalfWidth: 40,
      borderHalfWidth: 50,
      sampleCount: 420,
      startIndex: 385,
      controlPoints: [
        { x: 430, y: 635 },
        { x: 325, y: 635 },
        { x: 245, y: 668 },
        { x: 185, y: 622 },
        { x: 192, y: 505 },
        { x: 182, y: 405 },
        { x: 112, y: 345 },
        { x: 96, y: 235 },
        { x: 128, y: 132 },
        { x: 228, y: 104 },
        { x: 332, y: 136 },
        { x: 425, y: 146 },
        { x: 515, y: 202 },
        { x: 554, y: 318 },
        { x: 564, y: 458 },
        { x: 534, y: 576 }
      ],
      obstacles: [],
      renderBackground(ctx, w, h) {
        ctx.fillStyle = "#78c83c";
        ctx.fillRect(0, 0, w, h);

        // Darker green decorative foliage blobs around corners
        ctx.fillStyle = "#5da82a";
        const blobs = [
          { x: 50, y: 480, rx: 28, ry: 65, rot: 0.1 },
          { x: 560, y: 95, rx: 65, ry: 25, rot: -0.1 },
          { x: 610, y: 680, rx: 50, ry: 32, rot: 0.25 }
        ];
        for (let i = 0; i < blobs.length; i++) {
          const b = blobs[i];
          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.rotate(b.rot);
          ctx.beginPath();
          ctx.ellipse(0, 0, b.rx, b.ry, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      },
      renderTrackSurface(ctx, points, roadHW, borderHW) {
        ctx.lineJoin = "round";
        ctx.lineCap = "round";

        // Subtle shadow
        ctx.save();
        ctx.translate(0, 4);
        traceCenterline(ctx, points);
        ctx.strokeStyle = "rgba(0,0,0,0.18)";
        ctx.lineWidth = borderHW * 2 + 2;
        ctx.stroke();
        ctx.restore();

        // Crisp white borders
        traceCenterline(ctx, points);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = borderHW * 2;
        ctx.stroke();

        // Grey road
        traceCenterline(ctx, points);
        ctx.strokeStyle = "#6e7178";
        ctx.lineWidth = roadHW * 2;
        ctx.stroke();

        // White dashed center markings
        ctx.save();
        traceCenterline(ctx, points);
        ctx.setLineDash([14, 14]);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.8)";
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();

        drawCheckeredLine(ctx, points[0], roadHW);
      },
      renderDecorations(ctx) {
        // Sand patches with decorative rocks/pebbles inside the track
        const sandPatches = [
          { x: 225, y: 245, rx: 52, ry: 34, rot: 0.2 },
          { x: 355, y: 365, rx: 68, ry: 88, rot: -0.1 },
          { x: 465, y: 425, rx: 28, ry: 54, rot: 0.08 },
          { x: 335, y: 528, rx: 64, ry: 22, rot: -0.15 }
        ];
        for (let i = 0; i < sandPatches.length; i++) {
          const p = sandPatches[i];
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = "#f2cc80";
          ctx.beginPath();
          ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, Math.PI * 2);
          ctx.fill();

          // Decorative rocks/pebbles
          ctx.fillStyle = "#c99752";
          ctx.beginPath();
          ctx.ellipse(-p.rx * 0.35, -p.ry * 0.25, 6, 4, 0.3, 0, Math.PI * 2);
          ctx.ellipse(p.rx * 0.25, p.ry * 0.15, 7, 5, -0.2, 0, Math.PI * 2);
          ctx.ellipse(p.rx * 0.05, -p.ry * 0.35, 4, 4, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    },

    // --------------------------------------------------------------------------
    // MAP 5 — Original 1234 Player Games map
    // --------------------------------------------------------------------------
    {
      id: "map5",
      number: 5,
      name: "Classic Oval",
      width: 600,
      height: 900,
      roadHalfWidth: 44,
      borderHalfWidth: 55,
      sampleCount: 420,
      startIndex: 24,
      controlPoints: [
        { x: 125, y: 580 },
        { x: 125, y: 420 },
        { x: 132, y: 260 },
        { x: 185, y: 155 },
        { x: 315, y: 142 },
        { x: 445, y: 185 },
        { x: 485, y: 288 },
        { x: 418, y: 382 },
        { x: 352, y: 438 },
        { x: 452, y: 522 },
        { x: 485, y: 645 },
        { x: 415, y: 742 },
        { x: 270, y: 755 },
        { x: 148, y: 698 }
      ],
      obstacles: [],
      renderBackground(ctx, w, h) {
        ctx.fillStyle = "#52bd4d";
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = "#4ab245";
        for (let y = 0; y < h; y += 60) {
          ctx.fillRect(0, y, w, 30);
        }

        ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
        for (let i = 0; i < 45; i++) {
          const gx = ((i * 137) % (w - 40)) + 20;
          const gy = ((i * 251) % (h - 40)) + 20;
          ctx.beginPath();
          ctx.arc(gx, gy, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      renderTrackSurface(ctx, points, roadHW, borderHW) {
        ctx.lineJoin = "round";
        ctx.lineCap = "round";

        // Drop shadow
        ctx.save();
        ctx.translate(0, 5);
        traceCenterline(ctx, points);
        ctx.strokeStyle = "rgba(22, 66, 22, 0.28)";
        ctx.lineWidth = borderHW * 2 + 4;
        ctx.stroke();
        ctx.restore();

        // Outer gold outline
        traceCenterline(ctx, points);
        ctx.strokeStyle = "#d9a426";
        ctx.lineWidth = borderHW * 2 + 4;
        ctx.stroke();

        // Yellow/Cream border
        traceCenterline(ctx, points);
        ctx.strokeStyle = "#ffe58f";
        ctx.lineWidth = borderHW * 2;
        ctx.stroke();

        // Main smooth asphalt road
        traceCenterline(ctx, points);
        ctx.strokeStyle = "#4b5563";
        ctx.lineWidth = roadHW * 2;
        ctx.stroke();

        // Inner road highlight + dashed center lane
        traceCenterline(ctx, points);
        ctx.strokeStyle = "#566171";
        ctx.lineWidth = roadHW * 2 - 12;
        ctx.stroke();

        ctx.save();
        traceCenterline(ctx, points);
        ctx.setLineDash([16, 18]);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();

        drawCheckeredLine(ctx, points[0], roadHW);
      },
      renderDecorations(ctx, getNearest, w, h, borderHW) {
        // Blue water feature in the green central island
        drawWaterLake(ctx, 252, 565, 42, 30, -0.2);

        const rand = createSeededRandom(4219);
        const items = [];
        for (let i = 0; i < 150; i++) {
          const x = 32 + rand() * (w - 64);
          const y = 92 + rand() * (h - 124);
          if (x < 145 && y > 745) continue;
          if (Math.hypot(x - 252, y - 565) < 64) continue;

          const isTree = rand() > 0.42;
          const radius = isTree ? 16 + rand() * 8 : 10 + rand() * 6;
          const nearest = getNearest(x, y);
          if (nearest.dist < borderHW + radius + 14) continue;

          let overlaps = false;
          for (let j = 0; j < items.length; j++) {
            const other = items[j];
            if (Math.hypot(x - other.x, y - other.y) < radius + other.radius + 8) {
              overlaps = true;
              break;
            }
          }
          if (overlaps) continue;
          items.push({ type: isTree ? "tree" : "bush", x, y, radius, hueShift: rand() });
        }

        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (item.type === "tree") {
            drawCartoonTree(ctx, item.x, item.y, item.radius, item.hueShift);
          } else {
            drawCartoonBush(ctx, item.x, item.y, item.radius, item.hueShift);
          }
        }
      }
    }
  ];

  // ============================================================================
  // TRACK BUILDER
  // ============================================================================
  function buildTrack(mapDef) {
    const def = mapDef || MAP_DEFINITIONS[4];
    const cp = def.controlPoints;
    const n = cp.length;
    const dense = [];
    const stepsPerSeg = 32;

    for (let i = 0; i < n; i++) {
      const p0 = cp[(i - 1 + n) % n];
      const p1 = cp[i];
      const p2 = cp[(i + 1) % n];
      const p3 = cp[(i + 2) % n];
      for (let s = 0; s < stepsPerSeg; s++) {
        dense.push(catmullRom(p0, p1, p2, p3, s / stepsPerSeg));
      }
    }

    const cumLen = [0];
    let totalLen = 0;
    for (let i = 1; i < dense.length; i++) {
      totalLen += Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y);
      cumLen.push(totalLen);
    }
    totalLen += Math.hypot(dense[0].x - dense[dense.length - 1].x, dense[0].y - dense[dense.length - 1].y);

    const sampleCount = def.sampleCount || 420;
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
      const dot = Math.max(-1, Math.min(1, pPrev.tx * pNext.tx + pPrev.ty * pNext.ty));
      points[i].curvature = Math.acos(dot);
    }

    const startIndex = ((def.startIndex || 0) % sampleCount + sampleCount) % sampleCount;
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
      if (nearest.dist <= def.roadHalfWidth) {
        return { surface: "road", nearest };
      }
      if (nearest.dist <= def.borderHalfWidth) {
        return { surface: "curb", nearest };
      }
      return { surface: "grass", nearest };
    }

    const checkpointCount = 10;
    const checkpoints = [];
    for (let k = 0; k < checkpointCount; k++) {
      const s = (k / checkpointCount) * totalLen;
      const pt = getPointAtS(s);
      checkpoints.push({
        index: k,
        s: s,
        x: pt.x,
        y: pt.y,
        tx: pt.tx,
        ty: pt.ty,
        nx: pt.nx,
        ny: pt.ny
      });
    }

    const offscreen = document.createElement("canvas");
    offscreen.width = def.width;
    offscreen.height = def.height;
    const ctx = offscreen.getContext("2d");

    def.renderBackground(ctx, def.width, def.height);
    def.renderTrackSurface(ctx, ordered, def.roadHalfWidth, def.borderHalfWidth);
    def.renderDecorations(ctx, getNearest, def.width, def.height, def.borderHalfWidth);

    return {
      id: def.id,
      number: def.number,
      name: def.name,
      width: def.width,
      height: def.height,
      roadHalfWidth: def.roadHalfWidth,
      borderHalfWidth: def.borderHalfWidth,
      totalLength: totalLen,
      points: ordered,
      checkpoints: checkpoints,
      obstacles: def.obstacles || [],
      getPointAtS,
      getNearest,
      getSurfaceAt,
      offscreen
    };
  }

  // ============================================================================
  // SHUFFLED 5-MAP ROTATION SYSTEM (NO CONSECUTIVE REPEATS)
  // ============================================================================
  function createMapRotator(builtTracks) {
    let queue = [];
    let lastPlayedId = null;

    function refillQueue() {
      const pool = builtTracks.slice();
      // Fisher-Yates shuffle
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = pool[i];
        pool[i] = pool[j];
        pool[j] = tmp;
      }
      // Guarantee no back-to-back repeat across cycle boundaries
      if (lastPlayedId && pool.length > 1 && pool[0].id === lastPlayedId) {
        const swapIdx = 1 + Math.floor(Math.random() * (pool.length - 1));
        const tmp = pool[0];
        pool[0] = pool[swapIdx];
        pool[swapIdx] = tmp;
      }
      queue = pool;
    }

    function nextMap() {
      if (queue.length === 0) {
        refillQueue();
      }
      const selected = queue.shift();
      lastPlayedId = selected.id;
      return selected;
    }

    return {
      nextMap,
      getLastMapId: function () { return lastPlayedId; }
    };
  }

  function createAllTracks() {
    return MAP_DEFINITIONS.map(buildTrack);
  }

  global.MiniRace = global.MiniRace || {};
  global.MiniRace.MAP_DEFINITIONS = MAP_DEFINITIONS;
  global.MiniRace.createTrack = function (idx) {
    return buildTrack(MAP_DEFINITIONS[idx || 0]);
  };
  global.MiniRace.createAllTracks = createAllTracks;
  global.MiniRace.createMapRotator = createMapRotator;
})(window);
