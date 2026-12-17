/**
 * ARCHITECTURE:
 *   ROLE: Full-viewport glossy Black Galaxy polished granite floor canvas and clearcoat glaze shared across SilkRail pages.
 *   CALLED BY: apps/web/src/app/page.tsx and apps/web/src/components/PortalShell.tsx.
 *   CALLS: HTML5 Canvas 2D API.
 *   ASSETS & STATE: Procedural deterministic granite tile + subtle mineral crystal glints; supports reduced-motion / calm portal dimming.
 *   SECURITY INVARIANT: Purely decorative pointer-events-none canvas in root background layer; zero external network requests.
 */

"use client";

import React, { useEffect, useRef } from "react";

interface Props {
  calm?: boolean;
  paused?: boolean;
}

function seededRand(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function buildGraniteTile(): HTMLCanvasElement {
  const size = 512;
  const off = document.createElement("canvas");
  off.width = size;
  off.height = size;
  const g = off.getContext("2d");
  if (!g) return off;

  const rand = seededRand(84071);
  const img = g.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = rand();
    let v: number;
    if (r < 0.38) v = 2 + Math.floor(rand() * 3);
    else if (r < 0.82) v = 5 + Math.floor(rand() * 7);
    else if (r < 0.97) v = 11 + Math.floor(rand() * 10);
    else v = 20 + Math.floor(rand() * 12);
    d[i] = v;
    d[i + 1] = Math.min(255, v + 1);
    d[i + 2] = v;
    d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);

  for (let i = 0; i < 40; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 22 + rand() * 52;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, `rgba(26, 31, 29, ${0.13 + rand() * 0.13})`);
    grd.addColorStop(1, "rgba(0, 0, 0, 0)");
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, y, rad, 0, Math.PI * 2);
    g.fill();
  }

  for (let i = 0; i < 220; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const a = 0.07 + rand() * 0.22;
    g.fillStyle =
      rand() > 0.35
        ? `rgba(218, 224, 220, ${a})`
        : `rgba(182, 206, 192, ${a * 0.88})`;
    g.fillRect(x, y, 1, 1);
  }

  for (let i = 0; i < 22; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const a = 0.28 + rand() * 0.38;
    g.fillStyle =
      rand() > 0.25
        ? `rgba(242, 245, 243, ${a})`
        : `rgba(212, 236, 220, ${a * 0.9})`;
    g.fillRect(x, y, 1 + rand() * 1.1, 1 + rand() * 0.9);
  }

  for (let i = 0; i < 6; i++) {
    const x = rand() * size;
    const y = rand() * size;
    g.fillStyle = `rgba(255, 255, 255, ${0.62 + rand() * 0.26})`;
    g.fillRect(x, y, 1.4, 1.4);
  }

  return off;
}

export function BlackGalaxyBackdrop({ calm = false, paused = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let W = 0;
    let H = 0;
    let dpr = 1;
    let rafId = 0;
    const slabTile = buildGraniteTile();
    const pattern = ctx.createPattern(slabTile, "repeat");
    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const animate = !paused && !prefersReduced;
    let glints: Array<{
      x: number;
      y: number;
      r: number;
      base: number;
      amp: number;
      speed: number;
      phase: number;
      tint: string;
    }> = [];

    const draw = (now: number) => {
      const t = now * 0.001;
      ctx.save();
      ctx.scale(dpr, dpr);
      if (pattern) {
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, W, H);
      }
      for (const s of glints) {
        const alpha = Math.max(
          0.06,
          Math.min(0.88, s.base + Math.sin(t * s.speed + s.phase) * s.amp),
        );
        ctx.fillStyle = `rgba(${s.tint}, ${alpha})`;
        ctx.fillRect(s.x, s.y, s.r * 1.4, s.r * 1.4);
      }
      ctx.restore();
    };

    const rebuild = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = Math.floor(W * dpr);
      canvas.height = Math.floor(H * dpr);

      const rand = seededRand(202691);
      glints = [];
      const count = calm ? 18 : Math.min(44, Math.max(22, Math.floor((W * H) / 38000)));
      for (let i = 0; i < count; i++) {
        glints.push({
          x: rand() * W,
          y: rand() * H,
          r: 0.75 + rand() * 0.85,
          base: calm ? 0.2 : 0.32 + rand() * 0.34,
          amp: calm ? 0.08 : 0.16 + rand() * 0.26,
          speed: 0.2 + rand() * 0.58,
          phase: rand() * Math.PI * 2,
          tint: rand() > 0.78 ? "210, 255, 224" : "244, 247, 245",
        });
      }
      draw(performance.now());
    };

    const loop = (now: number) => {
      draw(now);
      rafId = requestAnimationFrame(loop);
    };

    rebuild();
    window.addEventListener("resize", rebuild);
    if (animate) {
      rafId = requestAnimationFrame(loop);
    }

    return () => {
      window.removeEventListener("resize", rebuild);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [calm, paused]);

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-20 h-screen w-screen"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background: calm
            ? "radial-gradient(ellipse 90% 50% at 50% 0%, rgba(255,255,255,0.03) 0%, transparent 56%), radial-gradient(ellipse 115% 100% at 50% 50%, rgba(2,3,3,0.45) 40%, rgba(0,0,0,0.88) 100%)"
            : "radial-gradient(ellipse 88% 48% at 50% 0%, rgba(255,255,255,0.045) 0%, transparent 58%), linear-gradient(122deg, transparent 10%, rgba(255,255,255,0.030) 25%, rgba(255,255,255,0.005) 33%, transparent 45%), linear-gradient(122deg, transparent 58%, rgba(255,255,255,0.024) 72%, rgba(255,255,255,0.004) 78%, transparent 88%), radial-gradient(ellipse 118% 100% at 50% 50%, transparent 52%, rgba(0,0,0,0.80) 100%)",
        }}
      />
    </>
  );
}
