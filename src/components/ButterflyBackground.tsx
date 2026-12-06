"use client";

import { useEffect, useRef } from "react";

/**
 * Fondo de mariposas amarillas que vuelan por toda la pantalla.
 *
 * - Un solo <canvas> fijo detrás del contenido (no bloquea clics).
 * - Cada mariposa tiene profundidad: las lejanas son más pequeñas, lentas y tenues.
 * - Vuelo errático y suave + aleteo; se apartan del cursor con delicadeza.
 * - Se pausa si la pestaña no está visible y respeta "reducir movimiento".
 */

type Butterfly = {
  x: number;
  y: number;
  heading: number; // radianes, dirección de vuelo
  speed: number; // px/s
  scale: number;
  alpha: number;
  flapPhase: number;
  flapSpeed: number;
  seedA: number;
  seedB: number;
  freqA: number;
  freqB: number;
};

const TAU = Math.PI * 2;
const MARGIN = 70;

// Geometría del ala derecha (la izquierda es el espejo). Eje Y negativo = adelante.
// Path2D solo existe en el navegador, por eso se crean dentro del efecto (no al importar el módulo).
function createShapes() {
  return {
    upper: new Path2D("M0 -3 C 8 -34, 40 -34, 33 -9 C 29 0, 12 3, 0 0 Z"),
    lower: new Path2D("M0 0 C 16 0, 31 6, 24 19 C 18 28, 4 22, 0 7 Z"),
    spotUpper: new Path2D("M23 -17 a3 2.4 -30 1 0 .01 0 Z"),
    spotLower: new Path2D("M16 14 a2.4 2 0 1 0 .01 0 Z"),
  };
}

function rand(min: number, max: number) {
  return min + Math.random() * (max - min);
}

function createButterfly(width: number, height: number): Butterfly {
  // Más "profundidad" = más pequeña, lenta y transparente
  const depth = Math.random(); // 0 = cerca, 1 = lejos
  const scale = 1.35 - depth * 0.85;
  return {
    x: rand(0, width),
    y: rand(0, height),
    heading: rand(0, TAU),
    speed: rand(28, 62) * (1 - depth * 0.45),
    scale,
    alpha: 0.95 - depth * 0.5,
    flapPhase: rand(0, TAU),
    flapSpeed: rand(9, 14) * (1 - depth * 0.15),
    seedA: rand(0, 100),
    seedB: rand(0, 100),
    freqA: rand(0.35, 0.8),
    freqB: rand(1.1, 2.1),
  };
}

export default function ButterflyBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { upper: UPPER_WING, lower: LOWER_WING, spotUpper: SPOT_UPPER, spotLower: SPOT_LOWER } =
      createShapes();
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let butterflies: Butterfly[] = [];
    let raf = 0;
    let last = performance.now();
    let elapsed = 0;
    const pointer = { x: -9999, y: -9999 };

    // Degradado de las alas: se crea una sola vez (usa coordenadas locales)
    const wingGradient = ctx.createLinearGradient(0, -30, 34, 24);
    wingGradient.addColorStop(0, "#fff3a3");
    wingGradient.addColorStop(0.45, "#fbc815");
    wingGradient.addColorStop(1, "#e8920a");

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Cantidad según el área de la pantalla (menos en móvil)
      const target = Math.max(10, Math.min(34, Math.round((width * height) / 52000)));
      if (butterflies.length > target) butterflies.length = target;
      while (butterflies.length < target) butterflies.push(createButterfly(width, height));
    };

    const drawButterfly = (b: Butterfly) => {
      // Aleteo visto desde arriba: las alas se cierran y abren en el eje X
      const flap = 0.2 + 0.8 * Math.abs(Math.sin(b.flapPhase));

      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.heading + Math.PI / 2);
      ctx.scale(b.scale, b.scale);
      ctx.globalAlpha = b.alpha;

      // Sombra suave proyectada (da sensación de volar sobre la página)
      ctx.save();
      ctx.translate(10, 16);
      ctx.globalAlpha = b.alpha * 0.1;
      ctx.fillStyle = "#000";
      ctx.scale(flap, 1);
      ctx.fill(UPPER_WING);
      ctx.scale(-1, 1);
      ctx.fill(UPPER_WING);
      ctx.restore();

      for (const side of [1, -1]) {
        ctx.save();
        ctx.scale(side * flap, 1);
        ctx.fillStyle = wingGradient;
        ctx.fill(UPPER_WING);
        ctx.fill(LOWER_WING);
        ctx.lineWidth = 1.1 / Math.max(flap, 0.3);
        ctx.strokeStyle = "rgba(120, 66, 4, 0.7)";
        ctx.stroke(UPPER_WING);
        ctx.stroke(LOWER_WING);
        ctx.fillStyle = "rgba(92, 48, 4, 0.75)";
        ctx.fill(SPOT_UPPER);
        ctx.fill(SPOT_LOWER);
        ctx.restore();
      }

      // Cuerpo y antenas
      ctx.fillStyle = "#3a2508";
      ctx.beginPath();
      ctx.ellipse(0, 4, 1.9, 13, 0, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -10, 2.4, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "#3a2508";
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-0.8, -11.5);
      ctx.quadraticCurveTo(-5, -19, -9, -20);
      ctx.moveTo(0.8, -11.5);
      ctx.quadraticCurveTo(5, -19, 9, -20);
      ctx.stroke();

      ctx.restore();
    };

    const step = (dt: number) => {
      elapsed += dt;
      for (const b of butterflies) {
        // Vuelo errático: giro suave compuesto por dos ondas lentas
        const turn =
          Math.sin(elapsed * b.freqA + b.seedA) * 0.9 +
          Math.sin(elapsed * b.freqB + b.seedB) * 0.55;
        b.heading += turn * dt;

        // Huye con suavidad del cursor
        const dx = b.x - pointer.x;
        const dy = b.y - pointer.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 150) {
          const away = Math.atan2(dy, dx);
          let diff = away - b.heading;
          diff = Math.atan2(Math.sin(diff), Math.cos(diff));
          b.heading += diff * (1 - dist / 150) * 4 * dt;
        }

        // El aleteo se acelera un poco al ir rápido; "planea" en la parte lenta del giro
        b.flapPhase += b.flapSpeed * dt * (0.8 + 0.4 * Math.abs(Math.sin(elapsed * b.freqA + b.seedB)));

        // Pequeño impulso rítmico (aleteo → avance)
        const pulse = 0.75 + 0.25 * Math.sin(b.flapPhase * 2 - 1);
        b.x += Math.cos(b.heading) * b.speed * pulse * dt;
        b.y += Math.sin(b.heading) * b.speed * pulse * dt;

        // Reaparece por el borde opuesto
        if (b.x < -MARGIN) b.x = width + MARGIN;
        else if (b.x > width + MARGIN) b.x = -MARGIN;
        if (b.y < -MARGIN) b.y = height + MARGIN;
        else if (b.y > height + MARGIN) b.y = -MARGIN;
      }
    };

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      // Las lejanas primero (menor escala), las cercanas encima
      const ordered = [...butterflies].sort((a, c) => a.scale - c.scale);
      for (const b of ordered) drawButterfly(b);
    };

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      step(dt);
      render();
      raf = requestAnimationFrame(frame);
    };

    const start = () => {
      if (raf || reduceMotion) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    const onVisibility = () => (document.hidden ? stop() : start());
    const onPointer = (event: PointerEvent) => {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
    };
    const onPointerLeave = () => {
      pointer.x = pointer.y = -9999;
    };

    resize();
    if (reduceMotion) {
      // Sin animación: una sola imagen con las alas abiertas
      butterflies.forEach((b) => (b.flapPhase = Math.PI / 2));
      render();
    } else {
      start();
    }

    const onResize = () => {
      resize();
      if (reduceMotion) render();
    };

    window.addEventListener("resize", onResize);
    window.addEventListener("pointermove", onPointer, { passive: true });
    document.documentElement.addEventListener("pointerleave", onPointerLeave);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stop();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointer);
      document.documentElement.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0"
    />
  );
}