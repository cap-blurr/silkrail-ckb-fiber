/**
 * ARCHITECTURE:
 *   ROLE: Animated 3D Starry-Night Black & Neon-Green Earth globe wrapped by a rotating 3-strand braided borosilicate silk planetary ring for the SilkRail Hero.
 *   CALLED BY: apps/web/src/app/page.tsx inside the Hero section.
 *   CALLS: HTML5 Canvas 2D API, ResizeObserver, requestAnimationFrame.
 *   ASSETS & STATE: Precomputed spherical continent dot-matrix (Africa, Eurasia/China, Americas, Australia), real 3D Z-sorted front/back braided 3-strand glass-silk orbital ring, and Africa<->China geodesic corridor spark.
 *   SECURITY INVARIANT: Purely decorative pointer-events-none canvas; honors paused & prefers-reduced-motion flags with zero external runtime network requests.
 */

"use client";

import React, { useEffect, useRef } from "react";

interface Props {
  paused?: boolean;
  zh?: boolean;
}

interface GlobePoint {
  lat: number;
  lon: number;
  x0: number;
  y0: number;
  z0: number;
  highlight: boolean; // Africa & East Asia/China trade corridor continents
  size: number;
}

interface StarSpec {
  x: number;
  y: number;
  r: number;
  a: number;
  phase: number;
}

interface RingSample {
  x: number;
  y: number;
  z: number; // >0 in front of Earth, <0 behind Earth
  nx: number;
  ny: number;
  strandZ: number; // local braid depth for strand-over-strand sorting
  scale: number;
}

// Simplified geographic continent polygons [lonDeg, latDeg] for clean spherical dot-matrix projection
const CONTINENT_POLYGONS: Array<{ highlight: boolean; poly: Array<[number, number]> }> = [
  // Africa (prominent hero corridor hub)
  {
    highlight: true,
    poly: [
      [-17, 15], [-13, 28], [-6, 36], [10, 37], [25, 32], [33, 31],
      [43, 12], [51, 12], [49, 4], [41, -2], [40, -14], [35, -26],
      [28, -33], [18, -35], [14, -22], [11, -12], [9, 3], [2, 6],
      [-8, 5], [-16, 11],
    ],
  },
  // Madagascar
  {
    highlight: true,
    poly: [[44, -25], [47, -25], [50, -13], [47, -13], [44, -19]],
  },
  // China, Hong Kong & East/South-East Asia (prominent hero corridor hub)
  {
    highlight: true,
    poly: [
      [73, 39], [85, 48], [105, 50], [122, 53], [134, 48], [131, 41],
      [125, 39], [122, 31], [120, 23], [114, 21], [108, 16], [105, 9],
      [100, 14], [97, 21], [90, 22], [80, 28], [74, 34],
    ],
  },
  // India & Middle East
  {
    highlight: false,
    poly: [
      [35, 31], [42, 37], [56, 38], [72, 35], [88, 26], [85, 19],
      [77, 8], [72, 19], [66, 25], [58, 22], [53, 16], [44, 13], [36, 22],
    ],
  },
  // Northern Eurasia / Siberia
  {
    highlight: false,
    poly: [
      [28, 56], [45, 67], [75, 72], [115, 73], [155, 68], [175, 65],
      [162, 55], [142, 52], [125, 52], [95, 49], [65, 48], [45, 46], [30, 47],
    ],
  },
  // Europe
  {
    highlight: false,
    poly: [
      [-9, 37], [-9, 43], [-2, 48], [4, 53], [10, 58], [18, 68],
      [30, 68], [32, 55], [26, 42], [16, 40], [8, 44], [0, 39],
    ],
  },
  // Australia
  {
    highlight: false,
    poly: [
      [114, -22], [129, -14], [142, -12], [153, -27], [149, -38],
      [137, -36], [122, -34], [114, -31],
    ],
  },
  // North America
  {
    highlight: false,
    poly: [
      [-165, 62], [-140, 69], [-100, 70], [-65, 58], [-60, 46],
      [-76, 35], [-81, 25], [-97, 25], [-105, 20], [-118, 32],
      [-125, 48], [-148, 60],
    ],
  },
  // South America
  {
    highlight: false,
    poly: [
      [-80, 9], [-62, 10], [-48, 0], [-35, -7], [-40, -22],
      [-56, -37], [-68, -54], [-74, -46], [-72, -18], [-81, -4],
    ],
  },
  // Greenland
  {
    highlight: false,
    poly: [[-52, 60], [-38, 65], [-20, 76], [-45, 81], [-60, 74]],
  },
];

function pointInPolygon(lon: number, lat: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect =
      yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function latLonToUnit(latDeg: number, lonDeg: number): [number, number, number] {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const cosLat = Math.cos(lat);
  return [cosLat * Math.sin(lon), Math.sin(lat), cosLat * Math.cos(lon)];
}

function buildGlobeLandPoints(): GlobePoint[] {
  const pts: GlobePoint[] = [];
  const totalSamples = 2400;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < totalSamples; i++) {
    const y = 1 - (i / (totalSamples - 1)) * 2;
    const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    const x = Math.cos(theta) * radiusAtY;
    const z = Math.sin(theta) * radiusAtY;

    const latDeg = (Math.asin(y) * 180) / Math.PI;
    const lonDeg = (Math.atan2(x, z) * 180) / Math.PI;

    let matched = false;
    let highlight = false;
    for (const c of CONTINENT_POLYGONS) {
      if (pointInPolygon(lonDeg, latDeg, c.poly)) {
        matched = true;
        if (c.highlight) highlight = true;
        break;
      }
    }
    if (matched) {
      pts.push({
        lat: latDeg,
        lon: lonDeg,
        x0: x,
        y0: y,
        z0: z,
        highlight,
        size: highlight ? 1.85 : 1.35,
      });
    }
  }
  return pts;
}

function buildOceanStars(): Array<{ x0: number; y0: number; z0: number; a: number; r: number }> {
  const out: Array<{ x0: number; y0: number; z0: number; a: number; r: number }> = [];
  let s = 42071;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 160; i++) {
    const u = rnd() * 2 - 1;
    const theta = rnd() * Math.PI * 2;
    const rxy = Math.sqrt(Math.max(0, 1 - u * u));
    out.push({
      x0: rxy * Math.cos(theta),
      y0: u,
      z0: rxy * Math.sin(theta),
      a: 0.14 + rnd() * 0.34,
      r: 0.45 + rnd() * 0.75,
    });
  }
  return out;
}

export function HeroEarthSilkCanvas({ paused = false, zh = false }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const landPoints = buildGlobeLandPoints();
    const oceanStars = buildOceanStars();

    // Nairobi & Shenzhen/Hong Kong corridor endpoints
    const nairobiUnit = latLonToUnit(-1.29, 36.82);
    const shenzhenUnit = latLonToUnit(22.54, 114.06);

    // Subtle ambient cosmic starfield around the globe
    const ambientStars: StarSpec[] = [];
    {
      let seed = 918273;
      const rnd = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let i = 0; i < 65; i++) {
        ambientStars.push({
          x: rnd(),
          y: rnd(),
          r: 0.5 + rnd() * 1.15,
          a: 0.18 + rnd() * 0.55,
          phase: rnd() * Math.PI * 2,
        });
      }
    }

    let w = 0;
    let h = 0;
    let dpr = 1;
    let rafId = 0;
    let lastElapsed = 0.6;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isStatic = paused || reducedMotion;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      w = Math.max(280, rect.width);
      h = Math.max(300, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      if (isStatic) {
        renderFrame(lastElapsed);
      }
    };

    // 3D rotation helper: rotate around Y (spin), then X (axial tilt), then Z (orbital roll)
    const projectPoint3D = (
      x: number,
      y: number,
      z: number,
      rotY: number,
      tiltX: number,
      rollZ: number,
    ): [number, number, number] => {
      const cy = Math.cos(rotY);
      const sy = Math.sin(rotY);
      const x1 = x * cy + z * sy;
      const z1 = -x * sy + z * cy;
      const y1 = y;

      const cx = Math.cos(tiltX);
      const sx = Math.sin(tiltX);
      const y2 = y1 * cx - z1 * sx;
      const z2 = y1 * sx + z1 * cx;

      const cz = Math.cos(rollZ);
      const sz = Math.sin(rollZ);
      const x3 = x1 * cz - y2 * sz;
      const y3 = x1 * sz + y2 * cz;

      return [x3, -y3, z2]; // Canvas Y points downward
    };

    // Build 3-strand braided silk planetary ring samples matching BraidedSilkCanvas airy open-loop pitch
    const buildBraidedRing = (
      cx: number,
      cy: number,
      earthR: number,
      t: number,
    ): [RingSample[], RingSample[], RingSample[]] => {
      const samples = 270;
      const ringRadius = earthR * 1.54;
      const braidRadialAmp = earthR * 0.135;
      const braidVerticalAmp = earthR * 0.064;
      const braidFreq = 6; // Wide flowing open-loop pitch matching BraidedSilkCanvas below
      const ringTiltX = 0.42; // ~24 deg planetary ring tilt
      const ringRollZ = -0.22; // ~-12.5 deg graceful orbital sweep
      const orbitSpin = t * 0.24;
      const twistFlow = t * 0.62;
      const fov = earthR * 5.6;

      const strands: [RingSample[], RingSample[], RingSample[]] = [[], [], []];
      const phases = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];

      for (let si = 0; si < 3; si++) {
        const raw: Array<{ x: number; y: number; z: number; strandZ: number; scale: number }> = [];
        for (let i = 0; i <= samples; i++) {
          const u = i / samples;
          const theta = u * Math.PI * 2 + orbitSpin;
          const phi = u * Math.PI * 2 * braidFreq - twistFlow + phases[si];

          const rLocal = ringRadius + Math.sin(phi) * braidRadialAmp;
          const yLocal = Math.cos(phi) * braidVerticalAmp;

          // Position in un-tilted equatorial ring plane
          const px0 = Math.cos(theta) * rLocal;
          const pz0 = Math.sin(theta) * rLocal;
          const py0 = yLocal;

          // Apply X tilt then Z roll
          const cosT = Math.cos(ringTiltX);
          const sinT = Math.sin(ringTiltX);
          const py1 = py0 * cosT - pz0 * sinT;
          const pz1 = py0 * sinT + pz0 * cosT;

          const cosR = Math.cos(ringRollZ);
          const sinR = Math.sin(ringRollZ);
          const px2 = px0 * cosR - py1 * sinR;
          const py2 = px0 * sinR + py1 * cosR;

          const scale = fov / (fov - pz1);
          raw.push({
            x: cx + px2 * scale,
            y: cy - py2 * scale,
            z: pz1,
            strandZ: Math.cos(phi),
            scale,
          });
        }

        // Compute smooth 2D screen normals for borosilicate tube edge highlights
        const out: RingSample[] = [];
        for (let i = 0; i <= samples; i++) {
          const prev = raw[(i - 1 + samples) % samples];
          const next = raw[(i + 1) % samples];
          const dx = next.x - prev.x;
          const dy = next.y - prev.y;
          const len = Math.hypot(dx, dy) || 1;
          out.push({
            ...raw[i],
            nx: -dy / len,
            ny: dx / len,
          });
        }
        strands[si] = out;
      }
      return strands;
    };

    // Exact 9-stroke hand-blown borosilicate glass shader matching BraidedSilkCanvas.tsx below
    const strokeBorosilicateRun = (
      pts: RingSample[],
      iStart: number,
      iEnd: number,
      baseTubeR: number,
      alphaScale: number,
      feathered: boolean,
    ) => {
      if (iEnd - iStart < 2) return;
      const midPt = pts[Math.floor((iStart + iEnd) * 0.5)];
      const tubeR = baseTubeR * (0.86 + 0.22 * (midPt?.scale ?? 1));

      const traceOffset = (offset: number) => {
        ctx.beginPath();
        const p0 = pts[iStart];
        ctx.moveTo(p0.x + p0.nx * offset, p0.y + p0.ny * offset);
        for (let i = iStart + 1; i < iEnd; i++) {
          const p = pts[i];
          const q = pts[i + 1];
          const px = p.x + p.nx * offset;
          const py = p.y + p.ny * offset;
          const qx = q.x + q.nx * offset;
          const qy = q.y + q.ny * offset;
          ctx.quadraticCurveTo(px, py, (px + qx) * 0.5, (py + qy) * 0.5);
        }
        const pe = pts[iEnd];
        ctx.lineTo(pe.x + pe.nx * offset, pe.y + pe.ny * offset);
      };

      const makeStyle = (r: number, gr: number, b: number, a: number) => {
        const alpha = a * alphaScale;
        if (!feathered) return `rgba(${r},${gr},${b},${alpha.toFixed(3)})`;
        const pA = pts[iStart];
        const pB = pts[iEnd];
        const grad = ctx.createLinearGradient(pA.x, pA.y, pB.x, pB.y);
        grad.addColorStop(0, `rgba(${r},${gr},${b},0)`);
        grad.addColorStop(0.18, `rgba(${r},${gr},${b},${alpha.toFixed(3)})`);
        grad.addColorStop(0.82, `rgba(${r},${gr},${b},${alpha.toFixed(3)})`);
        grad.addColorStop(1, `rgba(${r},${gr},${b},0)`);
        return grad;
      };

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // 1. Subtle outer borosilicate aura
      traceOffset(0);
      ctx.strokeStyle = makeStyle(57, 255, 20, 0.14);
      ctx.lineWidth = tubeR * 2.95;
      ctx.stroke();

      // 2. Deep dark crystal tube casing (hollow optical glass look)
      traceOffset(0);
      ctx.strokeStyle = makeStyle(4, 24, 11, 0.9);
      ctx.lineWidth = tubeR * 1.88;
      ctx.stroke();

      // 3. Subtle emerald interior refraction body
      traceOffset(0);
      ctx.strokeStyle = makeStyle(18, 92, 42, 0.34);
      ctx.lineWidth = tubeR * 1.18;
      ctx.stroke();

      // 4. Upper neon-green glass rim wall
      traceOffset(-tubeR * 0.72);
      ctx.strokeStyle = makeStyle(68, 255, 115, 0.8);
      ctx.lineWidth = tubeR * 0.42;
      ctx.stroke();

      // 5. Upper crisp luminous white specular highlight filament
      traceOffset(-tubeR * 0.74);
      ctx.strokeStyle = makeStyle(232, 255, 240, 0.96);
      ctx.lineWidth = Math.max(0.85, tubeR * 0.18);
      ctx.stroke();

      // 6. Lower neon-green glass rim wall
      traceOffset(tubeR * 0.72);
      ctx.strokeStyle = makeStyle(42, 232, 86, 0.66);
      ctx.lineWidth = tubeR * 0.36;
      ctx.stroke();

      // 7. Lower fine specular filament
      traceOffset(tubeR * 0.75);
      ctx.strokeStyle = makeStyle(192, 255, 214, 0.64);
      ctx.lineWidth = Math.max(0.65, tubeR * 0.13);
      ctx.stroke();

      // 8 & 9. Twin fine inner glass refraction caustics (signature BraidedSilkCanvas detail)
      traceOffset(-tubeR * 0.24);
      ctx.strokeStyle = makeStyle(138, 255, 168, 0.28);
      ctx.lineWidth = Math.max(0.75, tubeR * 0.1);
      ctx.stroke();

      traceOffset(tubeR * 0.22);
      ctx.strokeStyle = makeStyle(86, 242, 128, 0.22);
      ctx.lineWidth = Math.max(0.65, tubeR * 0.09);
      ctx.stroke();

      ctx.restore();
    };

    // Draw either the back half (z < 0) or front half (z >= 0) of all 3 braided silk strands
    const drawRingHalf = (
      strands: [RingSample[], RingSample[], RingSample[]],
      isFront: boolean,
      baseTubeR: number,
      t: number,
    ) => {
      const alphaMult = isFront ? 1.0 : 0.48;
      const runs: Array<{ si: number; start: number; end: number }> = [];

      // Collect contiguous runs on the requested side of Earth
      for (let si = 0; si < 3; si++) {
        const pts = strands[si];
        let inRun = false;
        let start = 0;
        for (let i = 0; i < pts.length; i++) {
          const match = isFront ? pts[i].z >= -4 : pts[i].z <= 4;
          if (match) {
            if (!inRun) {
              inRun = true;
              start = i;
            }
          } else if (inRun) {
            runs.push({ si, start, end: i - 1 });
            inRun = false;
          }
        }
        if (inRun) runs.push({ si, start, end: pts.length - 1 });
      }

      // Subtle ghosted translucent reflection echo underneath front braid (exact BraidedSilkCanvas touch)
      if (isFront) {
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (const r of runs) {
          const pts = strands[r.si];
          if (r.end - r.start < 2) continue;
          const traceRefl = (offY: number, offN: number) => {
            ctx.beginPath();
            const p0 = pts[r.start];
            ctx.moveTo(p0.x + p0.nx * offN, p0.y + offY + p0.ny * offN);
            for (let i = r.start + 1; i < r.end; i++) {
              const p = pts[i];
              const q = pts[i + 1];
              const px = p.x + p.nx * offN;
              const py = p.y + offY + p.ny * offN;
              const qx = q.x + q.nx * offN;
              const qy = q.y + offY + q.ny * offN;
              ctx.quadraticCurveTo(px, py, (px + qx) * 0.5, (py + qy) * 0.5);
            }
            const pe = pts[r.end];
            ctx.lineTo(pe.x + pe.nx * offN, pe.y + offY + pe.ny * offN);
          };
          traceRefl(20, 0);
          ctx.strokeStyle = "rgba(32, 185, 68, 0.08)";
          ctx.lineWidth = baseTubeR * 1.85;
          ctx.stroke();

          traceRefl(20, -baseTubeR * 0.65);
          ctx.strokeStyle = "rgba(135, 255, 165, 0.14)";
          ctx.lineWidth = baseTubeR * 0.28;
          ctx.stroke();

          traceRefl(20, baseTubeR * 0.65);
          ctx.strokeStyle = "rgba(72, 235, 112, 0.11)";
          ctx.lineWidth = baseTubeR * 0.22;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Base pass for all runs on this side
      for (const r of runs) {
        strokeBorosilicateRun(strands[r.si], r.start, r.end, baseTubeR, alphaMult * 0.72, false);
      }

      // Feathered over-arch pass for crisp strand-over-strand 3D braid weaving
      const arches: Array<{ si: number; start: number; end: number; peakZ: number }> = [];
      for (const r of runs) {
        const pts = strands[r.si];
        let inArch = false;
        let aStart = r.start;
        let peakZ = -2;
        for (let i = r.start; i <= r.end; i++) {
          if (pts[i].strandZ > -0.04) {
            if (!inArch) {
              inArch = true;
              aStart = Math.max(r.start, i - 1);
              peakZ = pts[i].strandZ;
            } else if (pts[i].strandZ > peakZ) {
              peakZ = pts[i].strandZ;
            }
          } else if (inArch) {
            arches.push({ si: r.si, start: aStart, end: Math.min(r.end, i + 1), peakZ });
            inArch = false;
          }
        }
        if (inArch) arches.push({ si: r.si, start: aStart, end: r.end, peakZ });
      }
      arches.sort((a, b) => a.peakZ - b.peakZ);
      for (const a of arches) {
        strokeBorosilicateRun(
          strands[a.si],
          a.start,
          a.end,
          baseTubeR * 1.03,
          alphaMult,
          true,
        );
      }

      // Smooth directional comet pulses racing along the upper specular rim (matching BraidedSilkCanvas!)
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const totalPts = strands[0].length - 1;
      const tailLen = 22;
      for (let pIdx = 0; pIdx < 3; pIdx++) {
        const progress = ((t * 0.18 + pIdx / 3) % 1 + 1) % 1;
        const iHead = Math.floor(progress * totalPts);
        const iTail = Math.max(0, iHead - tailLen);
        if (iHead - iTail < 3) continue;
        const pts = strands[pIdx];
        const pTail = pts[iTail];
        const pHead = pts[iHead];
        if (!pTail || !pHead) continue;
        const onSide = isFront ? pHead.z >= 0 && pTail.z >= -8 : pHead.z < 0 && pTail.z < 8;
        if (!onSide) continue;

        const gOuter = ctx.createLinearGradient(pTail.x, pTail.y, pHead.x, pHead.y);
        gOuter.addColorStop(0, "rgba(57, 255, 20, 0)");
        gOuter.addColorStop(0.55, `rgba(57, 255, 20, ${(0.24 * alphaMult).toFixed(3)})`);
        gOuter.addColorStop(0.9, `rgba(130, 255, 162, ${(0.42 * alphaMult).toFixed(3)})`);
        gOuter.addColorStop(1, "rgba(235, 255, 242, 0)");
        ctx.beginPath();
        ctx.moveTo(pTail.x, pTail.y);
        for (let i = iTail + 1; i <= iHead; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.strokeStyle = gOuter;
        ctx.lineWidth = baseTubeR * 2.0;
        ctx.stroke();

        const gSpec = ctx.createLinearGradient(pTail.x, pTail.y, pHead.x, pHead.y);
        gSpec.addColorStop(0, "rgba(230, 255, 238, 0)");
        gSpec.addColorStop(0.65, `rgba(180, 255, 202, ${(0.58 * alphaMult).toFixed(3)})`);
        gSpec.addColorStop(0.92, `rgba(248, 255, 250, ${(0.92 * alphaMult).toFixed(3)})`);
        gSpec.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.beginPath();
        const off = -baseTubeR * 0.72;
        ctx.moveTo(pTail.x + pTail.nx * off, pTail.y + pTail.ny * off);
        for (let i = iTail + 1; i <= iHead; i++) {
          ctx.lineTo(pts[i].x + pts[i].nx * off, pts[i].y + pts[i].ny * off);
        }
        ctx.strokeStyle = gSpec;
        ctx.lineWidth = baseTubeR * 0.34;
        ctx.stroke();
      }
      ctx.restore();
    };

    const renderFrame = (t: number) => {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const cx = w * 0.5;
      const cy = h * 0.49;
      const earthR = Math.min(w * 0.275, h * 0.37, 205);
      const baseTubeR = Math.max(4.4, earthR * 0.036);

      // 0. Subtle starry-night cosmic aura & star flecks around the planet
      const aura = ctx.createRadialGradient(cx, cy, earthR * 0.3, cx, cy, earthR * 2.35);
      aura.addColorStop(0, "rgba(22, 130, 52, 0.16)");
      aura.addColorStop(0.5, "rgba(10, 65, 26, 0.08)");
      aura.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, w, h);

      for (const st of ambientStars) {
        const twinkle = 0.65 + 0.35 * Math.sin(t * 1.4 + st.phase);
        ctx.fillStyle = `rgba(232, 255, 240, ${(st.a * twinkle).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(st.x * w, st.y * h, st.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Subtle dark granite horizon reflection below the planet
      const floorY = cy + earthR * 1.38;
      const floorGrad = ctx.createRadialGradient(
        cx,
        floorY,
        earthR * 0.08,
        cx,
        floorY,
        earthR * 1.65,
      );
      floorGrad.addColorStop(0, "rgba(57, 255, 20, 0.11)");
      floorGrad.addColorStop(0.55, "rgba(32, 175, 68, 0.035)");
      floorGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = floorGrad;
      ctx.beginPath();
      ctx.ellipse(cx, floorY, earthR * 1.65, earthR * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();

      // Build rotating braided silk planetary rings
      const strands = buildBraidedRing(cx, cy, earthR, t);

      // PASS 1: Back half of the 3-strand braided silk ring (passes BEHIND the Earth)
      drawRingHalf(strands, false, baseTubeR, t);

      // PASS 2: Starry-Night Black & Neon-Green 3D Earth Sphere
      // Start centered on Africa <-> China corridor (lon ~ 72E) and rotate smoothly
      const globeSpin = -1.25 + t * 0.14;
      const globeTiltX = 0.22;
      const globeRollZ = -0.08;

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, earthR, 0, Math.PI * 2);
      ctx.clip();

      // Glossy obsidian dark-space ocean base
      const sphereGrad = ctx.createRadialGradient(
        cx - earthR * 0.34,
        cy - earthR * 0.36,
        earthR * 0.06,
        cx + earthR * 0.1,
        cy + earthR * 0.1,
        earthR * 1.15,
      );
      sphereGrad.addColorStop(0, "#0d2415");
      sphereGrad.addColorStop(0.32, "#05110a");
      sphereGrad.addColorStop(0.72, "#020704");
      sphereGrad.addColorStop(1, "#010302");
      ctx.fillStyle = sphereGrad;
      ctx.fillRect(cx - earthR, cy - earthR, earthR * 2, earthR * 2);

      // Starry black granite micro-flecks rotating inside the obsidian ocean
      for (const os of oceanStars) {
        const [rx, ry, rz] = projectPoint3D(os.x0, os.y0, os.z0, globeSpin, globeTiltX, globeRollZ);
        if (rz < 0.05) continue;
        ctx.fillStyle = `rgba(220, 248, 230, ${(os.a * rz * 0.65).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(cx + rx * earthR, cy + ry * earthR, os.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Faint latitude/longitude meridian hairlines
      ctx.strokeStyle = "rgba(57, 255, 20, 0.075)";
      ctx.lineWidth = 0.75;
      for (let lat = -60; lat <= 60; lat += 30) {
        ctx.beginPath();
        let started = false;
        for (let lon = -180; lon <= 180; lon += 10) {
          const [ux, uy, uz] = latLonToUnit(lat, lon);
          const [rx, ry, rz] = projectPoint3D(ux, uy, uz, globeSpin, globeTiltX, globeRollZ);
          if (rz > 0) {
            const sx = cx + rx * earthR;
            const sy = cy + ry * earthR;
            if (!started) {
              ctx.moveTo(sx, sy);
              started = true;
            } else {
              ctx.lineTo(sx, sy);
            }
          } else {
            started = false;
          }
        }
        ctx.stroke();
      }
      for (let lon = 0; lon < 360; lon += 30) {
        ctx.beginPath();
        let started = false;
        for (let lat = -80; lat <= 80; lat += 8) {
          const [ux, uy, uz] = latLonToUnit(lat, lon);
          const [rx, ry, rz] = projectPoint3D(ux, uy, uz, globeSpin, globeTiltX, globeRollZ);
          if (rz > 0) {
            const sx = cx + rx * earthR;
            const sy = cy + ry * earthR;
            if (!started) {
              ctx.moveTo(sx, sy);
              started = true;
            } else {
              ctx.lineTo(sx, sy);
            }
          } else {
            started = false;
          }
        }
        ctx.stroke();
      }

      // Continent dot-matrix (back-hemisphere faint ghost + front-hemisphere luminous neon green)
      for (const gp of landPoints) {
        const [rx, ry, rz] = projectPoint3D(gp.x0, gp.y0, gp.z0, globeSpin, globeTiltX, globeRollZ);
        const sx = cx + rx * earthR;
        const sy = cy + ry * earthR;
        if (rz < 0) {
          // Subtle back-side translucency
          ctx.fillStyle = "rgba(42, 195, 86, 0.08)";
          ctx.beginPath();
          ctx.arc(sx, sy, gp.size * 0.65, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const lum = 0.3 + 0.7 * rz;
          if (gp.highlight) {
            ctx.fillStyle = `rgba(68, 255, 112, ${(0.92 * lum).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(sx, sy, gp.size * (0.78 + 0.35 * rz), 0, Math.PI * 2);
            ctx.fill();
            if (rz > 0.55) {
              ctx.fillStyle = `rgba(225, 255, 236, ${(0.42 * lum).toFixed(3)})`;
              ctx.beginPath();
              ctx.arc(sx, sy, gp.size * 0.45, 0, Math.PI * 2);
              ctx.fill();
            }
          } else {
            ctx.fillStyle = `rgba(45, 218, 88, ${(0.52 * lum).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(sx, sy, gp.size * (0.7 + 0.28 * rz), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Subtle cast ring shadow diagonally across the globe
      ctx.save();
      ctx.translate(cx, cy + earthR * 0.12);
      ctx.rotate(-0.26);
      ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
      ctx.beginPath();
      ctx.ellipse(0, 0, earthR * 1.12, earthR * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Glossy top-left dome reflection
      const domeSpec = ctx.createRadialGradient(
        cx - earthR * 0.38,
        cy - earthR * 0.4,
        earthR * 0.04,
        cx - earthR * 0.25,
        cy - earthR * 0.25,
        earthR * 0.62,
      );
      domeSpec.addColorStop(0, "rgba(215, 255, 228, 0.14)");
      domeSpec.addColorStop(0.5, "rgba(57, 255, 20, 0.04)");
      domeSpec.addColorStop(1, "rgba(57, 255, 20, 0)");
      ctx.fillStyle = domeSpec;
      ctx.fillRect(cx - earthR, cy - earthR, earthR * 2, earthR * 2);

      // Inner atmospheric Fresnel edge shading
      const innerRim = ctx.createRadialGradient(cx, cy, earthR * 0.74, cx, cy, earthR);
      innerRim.addColorStop(0, "rgba(57, 255, 20, 0)");
      innerRim.addColorStop(0.75, "rgba(57, 255, 20, 0.12)");
      innerRim.addColorStop(1, "rgba(165, 255, 192, 0.42)");
      ctx.fillStyle = innerRim;
      ctx.beginPath();
      ctx.arc(cx, cy, earthR, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore(); // End globe clip

      // Crisp exterior neon-green Fresnel atmospheric limb ring
      ctx.save();
      ctx.strokeStyle = "rgba(57, 255, 20, 0.42)";
      ctx.lineWidth = 1.5;
      ctx.shadowColor = "#39ff14";
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(cx, cy, earthR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Luminous Africa <-> China elevated geodesic trade corridor arc (when facing camera)
      {
        const arcSteps = 32;
        const arcPts: Array<{ x: number; y: number; z: number }> = [];
        for (let i = 0; i <= arcSteps; i++) {
          const u = i / arcSteps;
          // Spherical linear interpolation + altitude lift
          const ix = nairobiUnit[0] * (1 - u) + shenzhenUnit[0] * u;
          const iy = nairobiUnit[1] * (1 - u) + shenzhenUnit[1] * u;
          const iz = nairobiUnit[2] * (1 - u) + shenzhenUnit[2] * u;
          const len = Math.hypot(ix, iy, iz) || 1;
          const lift = 1 + Math.sin(u * Math.PI) * 0.2;
          const [rx, ry, rz] = projectPoint3D(
            (ix / len) * lift,
            (iy / len) * lift,
            (iz / len) * lift,
            globeSpin,
            globeTiltX,
            globeRollZ,
          );
          arcPts.push({ x: cx + rx * earthR, y: cy + ry * earthR, z: rz });
        }

        const visibleArc = arcPts.filter((p) => p.z > -0.05);
        if (visibleArc.length > 4) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.beginPath();
          let started = false;
          for (const p of arcPts) {
            if (p.z > -0.05) {
              if (!started) {
                ctx.moveTo(p.x, p.y);
                started = true;
              } else {
                ctx.lineTo(p.x, p.y);
              }
            } else {
              started = false;
            }
          }
          ctx.strokeStyle = "rgba(57, 255, 20, 0.55)";
          ctx.lineWidth = 1.8;
          ctx.stroke();

          // Traveling settlement spark along Africa -> China arc
          const sparkIdx = Math.floor((((t * 0.45) % 1) + 1) % 1 * arcSteps);
          const sp = arcPts[sparkIdx];
          if (sp && sp.z > 0) {
            const sg = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, 9);
            sg.addColorStop(0, "rgba(245, 255, 248, 0.98)");
            sg.addColorStop(0.4, "rgba(57, 255, 20, 0.7)");
            sg.addColorStop(1, "rgba(57, 255, 20, 0)");
            ctx.fillStyle = sg;
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, 9, 0, Math.PI * 2);
            ctx.fill();
          }

          // Pulsing hub beacons at Africa & China endpoints
          for (const endPt of [arcPts[0], arcPts[arcPts.length - 1]]) {
            if (endPt.z > 0.08) {
              const pulse = 3.5 + 2.2 * Math.sin(t * 3.2);
              ctx.fillStyle = "rgba(235, 255, 240, 0.95)";
              ctx.beginPath();
              ctx.arc(endPt.x, endPt.y, 2.4, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = "rgba(57, 255, 20, 0.65)";
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.arc(endPt.x, endPt.y, pulse, 0, Math.PI * 2);
              ctx.stroke();
            }
          }
          ctx.restore();
        }
      }

      // PASS 3: Front half of the 3-strand braided silk ring (wraps IN FRONT of the Earth!)
      drawRingHalf(strands, true, baseTubeR, t);

      ctx.restore();
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    if (isStatic) {
      renderFrame(lastElapsed);
      return () => {
        ro.disconnect();
      };
    }

    const tStart = performance.now();
    const tick = (now: number) => {
      lastElapsed = (now - tStart) * 0.001;
      renderFrame(lastElapsed);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [paused]);

  return (
    <div
      ref={containerRef}
      className="relative h-[400px] w-full select-none sm:h-[500px] lg:h-[580px]"
      aria-label={
        zh
          ? "丝路轨地球与旋转三股霓虹绿丝绸轨道环动画"
          : "Rotating starry-black and neon-green Earth wrapped by braided three-strand SilkRail planetary rings"
      }
    >
      <canvas ref={canvasRef} className="pointer-events-none block h-full w-full" />
    </div>
  );
}
