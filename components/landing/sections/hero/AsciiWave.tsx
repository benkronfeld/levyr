"use client";

import { useEffect, useRef } from "react";

// "Violet ASCII Wave": a slowly folding silk field drawn as characters.

const CELL = 12;
const CHARS = " .:-=+*#%@";
const STOPS = ["#140B2E", "#3C02A4", "#6D4AFF"];
const TINT = "#6D4AFF";
const TINT_OPACITY = 0.25;
const BRIGHTNESS = 0.9;
const CONTRAST = 1.3;
const BLOOM = 0.2;
const LEVELS = 64;
const FRAME_MS = 1000 / 30;

type Rgb = [number, number, number];

function rgb(hex: string): Rgb {
  const value = parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

/** The color of one level: along the stops, tinted (multiply), then adjusted. */
function levelColor(t: number): string {
  const stops = STOPS.map(rgb);
  const at = t * (stops.length - 1);
  const from = Math.min(Math.floor(at), stops.length - 2);
  const tint = rgb(TINT);
  const channels = stops[from].map((start, i) => {
    const base = start + (stops[from + 1][i] - start) * (at - from);
    const tinted = base * (1 - TINT_OPACITY + (TINT_OPACITY * tint[i]) / 255);
    return Math.round((tinted * BRIGHTNESS - 128) * CONTRAST + 128);
  });
  return `rgb(${channels.map((c) => Math.max(0, Math.min(255, c))).join(",")})`;
}

/** One sprite per level, so a frame is only image copies. */
function drawSprites(scale: number): HTMLCanvasElement {
  const size = Math.round(CELL * scale);
  const atlas = document.createElement("canvas");
  atlas.width = size * LEVELS;
  atlas.height = size;
  const ctx = atlas.getContext("2d");
  if (!ctx) return atlas;
  ctx.font = `700 ${size}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let level = 0; level < LEVELS; level++) {
    const t = level / (LEVELS - 1);
    ctx.fillStyle = levelColor(t);
    ctx.fillText(
      CHARS[Math.round(t * (CHARS.length - 1))],
      size * (level + 0.5),
      size / 2,
    );
  }
  return atlas;
}

/** Brightness of the silk at a point, 0 to 1. */
function silk(x: number, y: number, time: number): number {
  const wave = y + 0.035 * Math.sin(x * 9 - time * 1.5);
  const u = x * 1.3;
  const v = wave * 1.3 + 0.03 * Math.sin(8 * u - time * 0.6);
  const fold = Math.sin(
    5 * (u + v + Math.cos(3 * u + 5 * v) + 0.04 * time) +
      Math.sin(12 * (u + v - 0.05 * time)),
  );
  const edge = (x - 0.5) ** 2 + (y - 0.5) ** 2;
  return Math.max(0, (0.5 + 0.5 * fold) ** 1.2 * (1 - 0.7 * edge));
}

export default function AsciiWave() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    // A small copy stretched back over the picture makes the bloom.
    const glow = document.createElement("canvas");
    const glowCtx = glow.getContext("2d");
    let sprites = drawSprites(1);
    let scale = 1;
    let frame = 0;
    let last = 0;
    let time = 0;
    let visible = true;

    function draw() {
      if (!canvas || !ctx) return;
      const size = sprites.height;
      const columns = Math.ceil(canvas.width / size);
      const rows = Math.ceil(canvas.height / size);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
          const t = silk(
            (column + 0.5) / columns,
            (row + 0.5) / rows,
            time,
          );
          const level = Math.round(Math.min(1, t) * (LEVELS - 1));
          ctx.drawImage(
            sprites,
            level * size,
            0,
            size,
            size,
            column * size,
            row * size,
            size,
            size,
          );
        }
      }
      if (!glowCtx || glow.width === 0 || glow.height === 0) return;
      glowCtx.clearRect(0, 0, glow.width, glow.height);
      glowCtx.drawImage(canvas, 0, 0, glow.width, glow.height);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = BLOOM;
      ctx.drawImage(glow, 0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    }

    function tick(now: number) {
      frame = window.requestAnimationFrame(tick);
      if (now - last < FRAME_MS) return;
      // A long gap, such as a hidden tab, does not jump the picture ahead.
      time += Math.min(now - last, 100) / 1000;
      last = now;
      draw();
    }

    function run() {
      window.cancelAnimationFrame(frame);
      if (visible && !reduced.matches) {
        frame = window.requestAnimationFrame(tick);
      }
    }

    const resize = new ResizeObserver(() => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(canvas.clientWidth * ratio);
      canvas.height = Math.round(canvas.clientHeight * ratio);
      glow.width = Math.round(canvas.width / 8);
      glow.height = Math.round(canvas.height / 8);
      if (ratio !== scale) {
        scale = ratio;
        sprites = drawSprites(ratio);
      }
      draw();
    });
    resize.observe(canvas);

    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      run();
    });
    seen.observe(canvas);
    reduced.addEventListener("change", run);

    return () => {
      window.cancelAnimationFrame(frame);
      resize.disconnect();
      seen.disconnect();
      reduced.removeEventListener("change", run);
    };
  }, []);

  return <canvas ref={canvasRef} className="hero-ascii" aria-hidden="true" />;
}
