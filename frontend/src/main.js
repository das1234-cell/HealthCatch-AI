import './style.css';

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = document.getElementById('embers');

if (canvas && !prefersReducedMotion) {
  const ctx = canvas.getContext('2d', { alpha: true });

  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = null;
  let lastTime = 0;
  let embers = [];

  const pointer = {
    x: -9999,
    y: -9999,
    active: false,
  };

  const rand = (min, max) => min + Math.random() * (max - min);

  function createEmber(randomY = false) {
    const depth = rand(0.35, 1); // 1 = closer, brighter, faster
    const size = depth * rand(1.1, 3.2);
    const speedY = depth * rand(28, 92);
    const huePick = Math.random();

    // Molten ember palette: deep red -> bright orange -> white-hot gold
    let color;
    if (huePick < 0.25) {
      color = [255, 42, 0];
    } else if (huePick < 0.72) {
      color = [255, 106, 0];
    } else if (huePick < 0.92) {
      color = [255, 184, 36];
    } else {
      color = [255, 232, 170];
    }

    return {
      x: rand(0, width),
      y: randomY ? rand(0, height) : height + rand(10, 60),
      vx: rand(-14, 14) * depth,
      vy: -speedY,
      size,
      depth,
      alpha: rand(0.35, 0.95) * depth,
      flickerSpeed: rand(2.5, 7.5),
      flickerPhase: rand(0, Math.PI * 2),
      swayAmp: rand(8, 28) * depth,
      swayFreq: rand(0.6, 1.8),
      swayPhase: rand(0, Math.PI * 2),
      color,
    };
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;

    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const targetCount = width < 640 ? 48 : width < 1200 ? 78 : 108;
    if (embers.length < targetCount) {
      while (embers.length < targetCount) {
        embers.push(createEmber(true));
      }
    } else if (embers.length > targetCount) {
      embers.length = targetCount;
    }
  }

  function step(now) {
    if (!lastTime) lastTime = now;
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    const t = now / 1000;

    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'lighter';

    for (let i = 0; i < embers.length; i++) {
      const e = embers[i];

      // Subtle upward turbulence
      const sway = Math.sin(t * e.swayFreq + e.swayPhase) * e.swayAmp;
      e.x += (e.vx + sway) * dt;
      e.y += e.vy * dt;

      // Gentle cursor/touch repel
      if (pointer.active) {
        const dx = e.x - pointer.x;
        const dy = e.y - pointer.y;
        const distSq = dx * dx + dy * dy;
        const radius = 130;
        if (distSq > 1 && distSq < radius * radius) {
          const dist = Math.sqrt(distSq);
          const force = (1 - dist / radius) * 140 * e.depth * dt;
          e.x += (dx / dist) * force;
          e.y += (dy / dist) * force;
        }
      }

      // Recycle off-screen embers
      if (e.y < -30 || e.x < -40 || e.x > width + 40) {
        embers[i] = createEmber(false);
        continue;
      }

      // Smooth fade at top & bottom edges
      const lifeRatio = 1 - Math.max(0, Math.min(1, e.y / height));
      const topFade = lifeRatio > 0.82 ? 1 - (lifeRatio - 0.82) / 0.18 : 1;
      const bottomFade = e.y > height - 20 ? (height + 40 - e.y) / 60 : 1;
      const flicker = 0.68 + 0.32 * Math.sin(t * e.flickerSpeed + e.flickerPhase);
      const alpha = Math.max(0, Math.min(1, e.alpha * flicker * topFade * bottomFade));

      const [r, g, b] = e.color;
      const glowRadius = e.size * 4.2;

      const grad = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, glowRadius);
      grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`);
      grad.addColorStop(0.32, `rgba(${r}, ${Math.floor(g * 0.6)}, 0, ${(alpha * 0.45).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${r}, 0, 0, 0)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(e.x, e.y, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      // Hot center spark
      ctx.fillStyle = `rgba(255, 240, 210, ${(alpha * 0.9).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.size * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = 'source-over';
    rafId = requestAnimationFrame(step);
  }

  function handlePointerMove(ev) {
    pointer.x = ev.clientX;
    pointer.y = ev.clientY;
    pointer.active = true;
  }

  function handlePointerLeave() {
    pointer.active = false;
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTime = 0;
    } else if (rafId === null) {
      rafId = requestAnimationFrame(step);
    }
  }

  resize();
  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('pointermove', handlePointerMove, { passive: true });
  window.addEventListener('pointerleave', handlePointerLeave, { passive: true });
  document.addEventListener('visibilitychange', handleVisibilityChange);

  rafId = requestAnimationFrame(step);
}
