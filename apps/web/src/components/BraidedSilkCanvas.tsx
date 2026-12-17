/**
 * ARCHITECTURE:
 *   ROLE: Smooth hand-blown borosilicate glass-silk S-curve braid canvas wrapping the 3 audience sections on the SilkRail landing page.
 *   CALLED BY: apps/web/src/app/page.tsx inside the "SilkRail is for you" section.
 *   CALLS: HTML5 Canvas 2D API and DOM ResizeObserver / offset measurements for beat alignment.
 *   ASSETS & STATE: Offscreen-cached 3-strand continuous quadratic-spline crystal braid + separated granite floor reflection + live 60fps pulses.
 *   SECURITY INVARIANT: Purely decorative pointer-events-none canvas; honors paused & prefers-reduced-motion flags.
 */

"use client";

import React, { useEffect, useRef } from "react";

interface Props {
  stageRef: React.RefObject<HTMLDivElement | null>;
  beatIds: [string, string, string];
  paused?: boolean;
  rebuildKey?: string;
}

interface SpinePoint {
  x: number;
  y: number;
  s: number;
  bend: number;
  tx: number;
  ty: number;
  nx: number;
  ny: number;
}

interface StrandPoint {
  x: number;
  y: number;
  z: number;
  s: number;
  tx: number;
  ty: number;
  snx: number;
  sny: number;
}

export function BraidedSilkCanvas({ stageRef, beatIds, paused = false, rebuildKey }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let sw = 0;
    let sh = 0;
    let dpr = 1;
    let spine: SpinePoint[] = [];
    let totalLen = 1;
    let mobileMode = false;
    let staticBraid: HTMLCanvasElement | null = null;
    let strandPts: [StrandPoint[], StrandPoint[], StrandPoint[]] = [[], [], []];
    let rafId = 0;

    const buildRoundedPath = (pts: Array<{ x: number; y: number }>, radius: number) => {
      const dense: Array<{ x: number; y: number; bend: number }> = [];
      for (let i = 0; i < pts.length; i++) {
        const prev = pts[i - 1];
        const curr = pts[i];
        const next = pts[i + 1];
        if (!prev || !next) {
          dense.push({ x: curr.x, y: curr.y, bend: 0 });
          continue;
        }
        const v1x = curr.x - prev.x;
        const v1y = curr.y - prev.y;
        const v2x = next.x - curr.x;
        const v2y = next.y - curr.y;
        const l1 = Math.hypot(v1x, v1y);
        const l2 = Math.hypot(v2x, v2y);
        if (l1 < 0.001 || l2 < 0.001) {
          dense.push({ x: curr.x, y: curr.y, bend: 0 });
          continue;
        }
        const r = Math.min(radius, l1 * 0.44, l2 * 0.44);
        const pA = { x: curr.x - (v1x / l1) * r, y: curr.y - (v1y / l1) * r };
        const pB = { x: curr.x + (v2x / l2) * r, y: curr.y + (v2y / l2) * r };
        const arcSteps = 22;
        for (let j = 0; j <= arcSteps; j++) {
          const u = j / arcSteps;
          const mt = 1 - u;
          dense.push({
            x: mt * mt * pA.x + 2 * mt * u * curr.x + u * u * pB.x,
            y: mt * mt * pA.y + 2 * mt * u * curr.y + u * u * pB.y,
            bend: Math.sin(u * Math.PI),
          });
        }
      }

      const cum = [0];
      for (let i = 1; i < dense.length; i++) {
        cum.push(cum[i - 1] + Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y));
      }
      const total = cum[cum.length - 1] || 1;
      const step = 5;
      const out: SpinePoint[] = [];
      let segIdx = 0;

      for (let d = 0; d <= total; d += step) {
        while (segIdx < cum.length - 2 && cum[segIdx + 1] < d) segIdx++;
        const segLen = Math.max(0.0001, cum[segIdx + 1] - cum[segIdx]);
        const f = (d - cum[segIdx]) / segLen;
        out.push({
          x: dense[segIdx].x + (dense[segIdx + 1].x - dense[segIdx].x) * f,
          y: dense[segIdx].y + (dense[segIdx + 1].y - dense[segIdx].y) * f,
          s: d,
          bend: dense[segIdx].bend + (dense[segIdx + 1].bend - dense[segIdx].bend) * f,
          tx: 0,
          ty: 1,
          nx: -1,
          ny: 0,
        });
      }

      for (let i = 0; i < out.length; i++) {
        const a = out[Math.max(0, i - 3)];
        const b = out[Math.min(out.length - 1, i + 3)];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        out[i].tx = dx / len;
        out[i].ty = dy / len;
        out[i].nx = -out[i].ty;
        out[i].ny = out[i].tx;
      }

      return { samples: out, total };
    };

    const computeAllStrandPoints = (): [StrandPoint[], StrandPoint[], StrandPoint[]] => {
      const ampBase = mobileMode ? 14 : 40;
      const wavelength = mobileMode ? 148 : 315;
      const k = (Math.PI * 2) / wavelength;
      const phases = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];
      const entryOffsets = mobileMode ? [-18, 0, 18] : [-48, 0, 48];
      const result: [StrandPoint[], StrandPoint[], StrandPoint[]] = [[], [], []];

      for (let si = 0; si < 3; si++) {
        const arr = result[si];
        for (let i = 0; i < spine.length; i++) {
          const p = spine[i];
          const rawConv = Math.min(1, p.s / (mobileMode ? 100 : 215));
          const conv = rawConv * rawConv * (3 - 2 * rawConv);
          const cornerTaper = 1 - 0.3 * p.bend;
          const phi = p.s * k + phases[si];
          const braidOffset = Math.sin(phi) * ampBase * cornerTaper;
          const off = entryOffsets[si] * (1 - conv) + braidOffset * conv;
          arr.push({
            x: p.x + p.nx * off,
            y: p.y + p.ny * off,
            z: Math.cos(phi) * conv,
            s: p.s,
            tx: p.tx,
            ty: p.ty,
            snx: p.nx,
            sny: p.ny,
          });
        }
        for (let i = 0; i < arr.length; i++) {
          const a = arr[Math.max(0, i - 2)];
          const b = arr[Math.min(arr.length - 1, i + 2)];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.hypot(dx, dy) || 1;
          arr[i].snx = -dy / len;
          arr[i].sny = dx / len;
        }
      }
      return result;
    };

    const traceOffsetCurve = (
      g: CanvasRenderingContext2D,
      pts: Array<{ x: number; y: number; snx: number; sny: number }>,
      iStart: number,
      iEnd: number,
      offsetPx: number,
    ) => {
      if (iEnd <= iStart) return;
      const p0 = pts[iStart];
      g.beginPath();
      g.moveTo(p0.x + p0.snx * offsetPx, p0.y + p0.sny * offsetPx);
      for (let i = iStart + 1; i < iEnd; i++) {
        const curr = pts[i];
        const next = pts[i + 1];
        const cx = curr.x + curr.snx * offsetPx;
        const cy = curr.y + curr.sny * offsetPx;
        const nx = next.x + next.snx * offsetPx;
        const ny = next.y + next.sny * offsetPx;
        g.quadraticCurveTo(cx, cy, (cx + nx) * 0.5, (cy + ny) * 0.5);
      }
      const pLast = pts[iEnd];
      g.lineTo(pLast.x + pLast.snx * offsetPx, pLast.y + pLast.sny * offsetPx);
    };

    const strokeBlownGlassTube = (
      g: CanvasRenderingContext2D,
      pts: StrandPoint[],
      iStart: number,
      iEnd: number,
      tubeR: number,
      alphaScale: number,
      feathered: boolean,
    ) => {
      if (iEnd - iStart < 2) return;
      g.save();
      g.lineCap = "round";
      g.lineJoin = "round";

      const makeStyle = (r: number, gr: number, b: number, a: number) => {
        const alpha = a * alphaScale;
        if (!feathered) return `rgba(${r},${gr},${b},${alpha})`;
        const pA = pts[iStart];
        const pB = pts[iEnd];
        const grad = g.createLinearGradient(pA.x, pA.y, pB.x, pB.y);
        grad.addColorStop(0, `rgba(${r},${gr},${b},0)`);
        grad.addColorStop(0.18, `rgba(${r},${gr},${b},${alpha})`);
        grad.addColorStop(0.82, `rgba(${r},${gr},${b},${alpha})`);
        grad.addColorStop(1, `rgba(${r},${gr},${b},0)`);
        return grad;
      };

      traceOffsetCurve(g, pts, iStart, iEnd, 0);
      g.strokeStyle = makeStyle(57, 255, 20, 0.14);
      g.lineWidth = tubeR * 2.95;
      g.stroke();

      traceOffsetCurve(g, pts, iStart, iEnd, 0);
      g.strokeStyle = makeStyle(4, 24, 11, 0.9);
      g.lineWidth = tubeR * 1.88;
      g.stroke();

      traceOffsetCurve(g, pts, iStart, iEnd, 0);
      g.strokeStyle = makeStyle(18, 92, 42, 0.34);
      g.lineWidth = tubeR * 1.18;
      g.stroke();

      traceOffsetCurve(g, pts, iStart, iEnd, -tubeR * 0.72);
      g.strokeStyle = makeStyle(68, 255, 115, 0.8);
      g.lineWidth = tubeR * 0.42;
      g.stroke();

      traceOffsetCurve(g, pts, iStart, iEnd, -tubeR * 0.74);
      g.strokeStyle = makeStyle(232, 255, 240, 0.96);
      g.lineWidth = tubeR * 0.18;
      g.stroke();

      traceOffsetCurve(g, pts, iStart, iEnd, tubeR * 0.72);
      g.strokeStyle = makeStyle(42, 232, 86, 0.66);
      g.lineWidth = tubeR * 0.36;
      g.stroke();

      traceOffsetCurve(g, pts, iStart, iEnd, tubeR * 0.75);
      g.strokeStyle = makeStyle(192, 255, 214, 0.64);
      g.lineWidth = tubeR * 0.13;
      g.stroke();

      traceOffsetCurve(g, pts, iStart, iEnd, -tubeR * 0.24);
      g.strokeStyle = makeStyle(138, 255, 168, 0.28);
      g.lineWidth = Math.max(0.9, tubeR * 0.1);
      g.stroke();

      traceOffsetCurve(g, pts, iStart, iEnd, tubeR * 0.22);
      g.strokeStyle = makeStyle(86, 242, 128, 0.22);
      g.lineWidth = Math.max(0.8, tubeR * 0.09);
      g.stroke();

      g.restore();
    };

    const renderStaticBraidLayer = (): HTMLCanvasElement => {
      const off = document.createElement("canvas");
      off.width = Math.max(1, Math.floor(sw * dpr));
      off.height = Math.max(1, Math.floor(sh * dpr));
      const g = off.getContext("2d");
      if (!g) return off;
      g.scale(dpr, dpr);

      const tubeR = mobileMode ? 5.6 : 10.6;
      const n = spine.length;
      if (n < 4) return off;

      // Floor spill + separated granite mirror reflection
      g.save();
      g.lineCap = "round";
      g.lineJoin = "round";
      g.beginPath();
      g.moveTo(spine[0].x, spine[0].y + 18);
      for (let i = 1; i < n; i++) g.lineTo(spine[i].x, spine[i].y + 18);
      g.strokeStyle = "rgba(26, 200, 62, 0.055)";
      g.lineWidth = mobileMode ? 50 : 136;
      g.stroke();

      if (!mobileMode) {
        for (let si = 0; si < 3; si++) {
          const refl = strandPts[si].map((p) => {
            const horiz = Math.abs(p.tx);
            return {
              x: p.x + p.ty * 10,
              y: p.y + (22 + horiz * 32),
              snx: p.snx,
              sny: p.sny,
            };
          });
          traceOffsetCurve(g, refl, 0, n - 1, 0);
          g.strokeStyle = "rgba(32, 185, 68, 0.10)";
          g.lineWidth = tubeR * 1.9;
          g.stroke();

          traceOffsetCurve(g, refl, 0, n - 1, -tubeR * 0.65);
          g.strokeStyle = "rgba(135, 255, 165, 0.18)";
          g.lineWidth = tubeR * 0.3;
          g.stroke();

          traceOffsetCurve(g, refl, 0, n - 1, tubeR * 0.65);
          g.strokeStyle = "rgba(72, 235, 112, 0.13)";
          g.lineWidth = tubeR * 0.24;
          g.stroke();
        }
      }
      g.restore();

      for (let si = 0; si < 3; si++) {
        strokeBlownGlassTube(g, strandPts[si], 0, n - 1, tubeR, 0.72, false);
      }

      const arches: Array<{ si: number; start: number; end: number; peakZ: number }> = [];
      for (let si = 0; si < 3; si++) {
        const pts = strandPts[si];
        let inArch = false;
        let start = 0;
        let peakZ = -2;
        for (let i = 0; i < n; i++) {
          if (pts[i].z > -0.04) {
            if (!inArch) {
              inArch = true;
              start = Math.max(0, i - 1);
              peakZ = pts[i].z;
            } else if (pts[i].z > peakZ) {
              peakZ = pts[i].z;
            }
          } else if (inArch) {
            arches.push({ si, start, end: Math.min(n - 1, i + 1), peakZ });
            inArch = false;
          }
        }
        if (inArch) arches.push({ si, start, end: n - 1, peakZ });
      }
      arches.sort((a, b) => a.peakZ - b.peakZ);

      for (const arch of arches) {
        strokeBlownGlassTube(g, strandPts[arch.si], arch.start, arch.end, tubeR * 1.03, 1, true);
      }

      g.save();
      g.globalCompositeOperation = "lighter";
      for (const arch of arches) {
        const mid = Math.floor((arch.start + arch.end) * 0.5);
        const p = strandPts[arch.si][mid];
        if (!p || p.s < 70) continue;
        const gr = g.createRadialGradient(
          p.x - p.snx * tubeR * 0.5,
          p.y - p.sny * tubeR * 0.5,
          0,
          p.x,
          p.y,
          tubeR * 2.1,
        );
        gr.addColorStop(0, "rgba(235, 255, 242, 0.24)");
        gr.addColorStop(0.45, "rgba(57, 255, 20, 0.10)");
        gr.addColorStop(1, "rgba(57, 255, 20, 0)");
        g.fillStyle = gr;
        g.beginPath();
        g.arc(p.x, p.y, tubeR * 2.1, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();

      g.save();
      g.globalCompositeOperation = "destination-in";
      const fadeH = Math.min(38, sh);
      const topMask = g.createLinearGradient(0, 0, 0, sh);
      topMask.addColorStop(0, "rgba(0, 0, 0, 0.05)");
      topMask.addColorStop(Math.min(0.99, fadeH / Math.max(1, sh)), "rgba(0, 0, 0, 1)");
      topMask.addColorStop(1, "rgba(0, 0, 0, 1)");
      g.fillStyle = topMask;
      g.fillRect(0, 0, sw, sh);
      g.restore();

      return off;
    };

    const rebuild = () => {
      const rect = stage.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      sw = rect.width;
      sh = stage.scrollHeight;
      if (sw < 10 || sh < 10) return;

      canvas.width = Math.max(1, Math.floor(sw * dpr));
      canvas.height = Math.max(1, Math.floor(sh * dpr));
      // Match Tailwind lg: (1024px) breakpoint so the S-curve never cuts across mobile-gutter cards
      mobileMode = window.innerWidth < 1024;

      const b1 = document.getElementById(beatIds[0]);
      const b2 = document.getElementById(beatIds[1]);
      const b3 = document.getElementById(beatIds[2]);
      if (!b1 || !b2 || !b3) return;

      const yB1Bottom = b1.offsetTop + b1.offsetHeight - 74;
      const yB2Bottom = b2.offsetTop + b2.offsetHeight - 74;
      const yEnd = b3.offsetTop + b3.offsetHeight - 18;

      const waypoints = mobileMode
        ? [
            { x: 24, y: 0 },
            { x: 24, y: yEnd },
          ]
        : [
            { x: 78, y: 0 },
            { x: 78, y: yB1Bottom },
            { x: sw - 78, y: yB1Bottom },
            { x: sw - 78, y: yB2Bottom },
            { x: 78, y: yB2Bottom },
            { x: 78, y: yEnd },
          ];

      const built = buildRoundedPath(waypoints, mobileMode ? 24 : 118);
      spine = built.samples;
      totalLen = built.total;
      strandPts = computeAllStrandPoints();
      staticBraid = renderStaticBraidLayer();
    };

    const pulses = [
      { strand: 0, speed: 0.072, offset: 0.0, tail: 250 },
      { strand: 1, speed: 0.068, offset: 0.34, tail: 240 },
      { strand: 2, speed: 0.076, offset: 0.68, tail: 230 },
      { strand: 0, speed: 0.064, offset: 0.5, tail: 195 },
    ];

    let elapsed = 0;
    let lastTs = performance.now();
    let resizeRaf = 0;
    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const shouldAnimate = !paused && !prefersReduced;

    const paint = () => {
      if (spine.length < 4 || !staticBraid) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, sw, sh);
      ctx.drawImage(staticBraid, 0, 0, sw, sh);

      const tubeR = mobileMode ? 5.6 : 10.6;
      const n = spine.length;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      for (const pl of pulses) {
        const headDist = ((elapsed * pl.speed + pl.offset) % 1) * totalLen;
        const tailDist = Math.max(0, headDist - pl.tail);
        const iTail = Math.max(0, Math.floor(tailDist / 5));
        const iHead = Math.min(n - 1, Math.floor(headDist / 5));
        if (iHead - iTail < 3) continue;

        const pts = strandPts[pl.strand];
        const pTail = pts[iTail];
        const pHead = pts[iHead];

        const gOuter = ctx.createLinearGradient(pTail.x, pTail.y, pHead.x, pHead.y);
        gOuter.addColorStop(0, "rgba(57, 255, 20, 0)");
        gOuter.addColorStop(0.55, "rgba(57, 255, 20, 0.24)");
        gOuter.addColorStop(0.9, "rgba(130, 255, 162, 0.42)");
        gOuter.addColorStop(1, "rgba(235, 255, 242, 0)");
        traceOffsetCurve(ctx, pts, iTail, iHead, 0);
        ctx.strokeStyle = gOuter;
        ctx.lineWidth = tubeR * 2.1;
        ctx.stroke();

        const gSpec = ctx.createLinearGradient(pTail.x, pTail.y, pHead.x, pHead.y);
        gSpec.addColorStop(0, "rgba(230, 255, 238, 0)");
        gSpec.addColorStop(0.65, "rgba(180, 255, 202, 0.56)");
        gSpec.addColorStop(0.92, "rgba(248, 255, 250, 0.88)");
        gSpec.addColorStop(1, "rgba(255, 255, 255, 0)");
        traceOffsetCurve(ctx, pts, iTail, iHead, -tubeR * 0.72);
        ctx.strokeStyle = gSpec;
        ctx.lineWidth = tubeR * 0.34;
        ctx.stroke();
      }
      ctx.restore();
      ctx.restore();
    };

    const frame = (now: number) => {
      const dt = Math.min((now - lastTs) * 0.001, 0.05);
      lastTs = now;
      elapsed += dt;
      paint();
      rafId = requestAnimationFrame(frame);
    };

    const rebuildAndPaint = () => {
      rebuild();
      paint();
    };

    const scheduleRebuild = () => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        rebuildAndPaint();
      });
    };

    rebuildAndPaint();
    const ro = new ResizeObserver(scheduleRebuild);
    ro.observe(stage);
    window.addEventListener("resize", scheduleRebuild);
    const tId = window.setTimeout(rebuildAndPaint, 220);
    if (shouldAnimate) {
      rafId = requestAnimationFrame(frame);
    }

    return () => {
      ro.disconnect();
      window.removeEventListener("resize", scheduleRebuild);
      window.clearTimeout(tId);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [stageRef, beatIds, rebuildKey, paused]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[2] h-full w-full"
    />
  );
}
