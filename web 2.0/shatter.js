/**
 * CEMSTEX Web 2.0 — Physics-Based Glass Shatter Intro Controller
 * Renders only the full-bleed crimson (#B82415) screen and CemSteax logo,
 * then shatters into radial 3D-tumbling glass shards from the click/tap impact point
 * to reveal the marketing website underneath.
 */
(function () {
  'use strict';

  const BRAND_RED = '#B52415';
  const BRAND_CREAM = '#F3F1E5';

  let gateEl = null;
  let staticLayerEl = null;
  let logoFrameEl = null;
  let logoImgEl = null;
  let taglineEl = null;
  let canvasEl = null;
  let glintEl = null;
  let siteShellEl = null;
  let hasShattered = false;
  let isAnimating = false;
  let animFrameId = null;

  function playShatterAudio() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      // 1. Short crisp noise crack burst
      const bufferSize = Math.floor(ctx.sampleRate * 0.28);
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.045));
      }

      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.setValueAtTime(3400, now);
      bandpass.Q.setValueAtTime(1.2, now);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.22, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);

      noise.connect(bandpass);
      bandpass.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noise.start(now);

      // 2. High-frequency glass tinkle partials
      const freqs = [2480, 3620, 4890, 5910, 6840];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f + Math.random() * 240, now + idx * 0.012);
        gain.gain.setValueAtTime(0.035, now + idx * 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.16 + idx * 0.04);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.012);
        osc.stop(now + 0.24 + idx * 0.04);
      });

      setTimeout(() => {
        if (ctx.state !== 'closed') ctx.close().catch(() => {});
      }, 650);
    } catch (_) {
      // Audio playback is optional and strictly non-blocking
    }
  }

  function drawTrackedText(ctx, text, cx, cy, trackingPx) {
    const chars = Array.from(text);
    if (!chars.length) return;
    let totalW = 0;
    const widths = chars.map((ch, idx) => {
      const w = ctx.measureText(ch).width;
      totalW += w + (idx < chars.length - 1 ? trackingPx : 0);
      return w;
    });
    let x = cx - totalW / 2;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], x, cy);
      x += widths[i] + trackingPx;
    }
  }

  function buildOffscreenRedLogoBuffer(W, H, dpr) {
    const offscreen = document.createElement('canvas');
    offscreen.width = Math.max(1, Math.round(W * dpr));
    offscreen.height = Math.max(1, Math.round(H * dpr));
    const ctx = offscreen.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Solid full-bleed CemSteax crimson matching icon background
    ctx.fillStyle = BRAND_RED;
    ctx.fillRect(0, 0, W, H);

    // Match exact rendered DOM wordmark box so transition from static DOM to shards is zero-jump
    let rect = logoFrameEl ? logoFrameEl.getBoundingClientRect() : null;
    if (!rect || rect.width < 20 || rect.height < 20) {
      const w = Math.min(W * 0.74, 390);
      const h = w * (286 / 1024);
      rect = {
        left: (W - w) / 2,
        top: (H - h) / 2,
        width: w,
        height: h
      };
    }

    if (logoImgEl && logoImgEl.complete && logoImgEl.naturalWidth > 0) {
      const natW = logoImgEl.naturalWidth;
      const natH = logoImgEl.naturalHeight;
      const sy = natH * (310 / 1024);
      const sh = natH * (286 / 1024);
      ctx.drawImage(logoImgEl, 0, sy, natW, sh, rect.left, rect.top, rect.width, rect.height);

      // Soft elliptical edge feather so wordmark strip merges 100% into #B52415
      ctx.save();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      ctx.translate(cx, cy);
      ctx.scale(rect.width / 2, rect.height / 2);
      const feather = ctx.createRadialGradient(0, 0, 0.72, 0, 0, 1.0);
      feather.addColorStop(0, 'rgba(181, 36, 21, 0)');
      feather.addColorStop(1, 'rgba(181, 36, 21, 1)');
      ctx.fillStyle = feather;
      ctx.fillRect(-1.05, -1.05, 2.1, 2.1);
      ctx.restore();
    } else {
      // Crisp fallback vector wordmark if image is still decoding
      const cx = W / 2;
      const cy = H / 2;
      ctx.fillStyle = BRAND_CREAM;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const fontSize = Math.max(36, Math.min(W * 0.11, 86));
      ctx.font = `900 ${fontSize}px Inter, system-ui, sans-serif`;
      ctx.fillText('CEMSTEX', cx, cy);
    }

    // Draw lower-middle tagline into shatter buffer at exact DOM position
    ctx.save();
    ctx.fillStyle = BRAND_CREAM;
    if (taglineEl) {
      const tRect = taglineEl.getBoundingClientRect();
      const cs = window.getComputedStyle(taglineEl);
      const fontPx = parseFloat(cs.fontSize) || 13;
      const tracking = parseFloat(cs.letterSpacing) || fontPx * 0.28;
      ctx.font = `${cs.fontWeight || '700'} ${fontPx}px ${cs.fontFamily || 'Inter, system-ui, sans-serif'}`;
      const cx = tRect.width > 0 ? (tRect.left + tRect.width / 2) : (W / 2);
      const cy = tRect.height > 0 ? (tRect.top + tRect.height / 2) : (H - Math.max(46, Math.min(H * 0.14, 128)) - fontPx * 0.75);
      if (tRect.height > fontPx * 2.1) {
        const lineH = fontPx * 1.45;
        drawTrackedText(ctx, 'YOUR TRADE,', cx, cy - lineH * 0.5, tracking);
        drawTrackedText(ctx, 'SIMPLIFIED', cx, cy + lineH * 0.5, tracking);
      } else {
        drawTrackedText(ctx, (taglineEl.textContent || 'YOUR TRADE, SIMPLIFIED').trim(), cx, cy, tracking);
      }
    } else {
      const fontPx = Math.max(11, Math.min(W * 0.0135, 14.5));
      ctx.font = `700 ${fontPx}px Inter, system-ui, sans-serif`;
      const cy = H - Math.max(46, Math.min(H * 0.14, 128)) - fontPx * 0.75;
      drawTrackedText(ctx, 'YOUR TRADE, SIMPLIFIED', W / 2, cy, fontPx * 0.28);
    }
    ctx.restore();

    return offscreen;
  }

  function createShardGeometry(W, H, impactX, impactY) {
    const maxR = Math.hypot(
      Math.max(impactX, W - impactX),
      Math.max(impactY, H - impactY)
    ) * 1.15;

    const ringFactors = [0, 0.045, 0.105, 0.19, 0.31, 0.47, 0.68, 0.92, 1.15];
    const numRays = 20;

    // Build irregular angular rays
    const baseAngles = [];
    let angleCursor = Math.random() * Math.PI * 2;
    const rawSteps = [];
    let sumSteps = 0;
    for (let i = 0; i < numRays; i++) {
      const step = 0.65 + Math.random() * 0.7;
      rawSteps.push(step);
      sumSteps += step;
    }
    for (let i = 0; i < numRays; i++) {
      baseAngles.push(angleCursor);
      angleCursor += (rawSteps[i] / sumSteps) * Math.PI * 2;
    }

    // Build ring vertices with organic glass crack jitter
    const rings = ringFactors.map((factor, rIdx) => {
      if (rIdx === 0) {
        return Array.from({ length: numRays }, () => ({ x: impactX, y: impactY }));
      }
      const prevFactor = ringFactors[rIdx - 1];
      const nextFactor = ringFactors[Math.min(ringFactors.length - 1, rIdx + 1)];
      return baseAngles.map((ang) => {
        const radiusJitter = (Math.random() - 0.5) * (nextFactor - prevFactor) * 0.34;
        const r = Math.max(8, (factor + radiusJitter) * maxR);
        const aJitter = (Math.random() - 0.5) * (Math.PI / numRays) * 0.55;
        return {
          x: impactX + Math.cos(ang + aJitter) * r,
          y: impactY + Math.sin(ang + aJitter) * r
        };
      });
    });

    const shards = [];
    const crackSegments = [];

    function pushShard(pts, ringIndex) {
      // Skip shards completely outside the viewport
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      let cx = 0, cy = 0;
      for (const p of pts) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
        cx += p.x;
        cy += p.y;
      }
      if (maxX < -10 || minX > W + 10 || maxY < -10 || minY > H + 10) return;

      cx /= pts.length;
      cy /= pts.length;

      const dx = cx - impactX;
      const dy = cy - impactY;
      const dist = Math.hypot(dx, dy) || 1;
      const normDist = dist / maxR;

      const dirX = dx / dist;
      const dirY = dy / dist;

      // Stronger blast impulse near impact, cascading outward
      const burstSpeed = (360 + Math.random() * 440) * (1.25 - Math.min(0.8, normDist * 0.85));

      shards.push({
        cx,
        cy,
        localPts: pts.map(p => ({ x: p.x - cx, y: p.y - cy })),
        vx: dirX * burstSpeed + (Math.random() - 0.5) * 180,
        vy: dirY * burstSpeed - (140 + Math.random() * 190),
        angle: 0,
        vr: (Math.random() - 0.5) * (5.8 + (1 - normDist) * 4),
        tilt: 0,
        tiltSpeed: (Math.random() - 0.5) * 6.5,
        gravity: 1750 + Math.random() * 550,
        delayMs: normDist * 75 + Math.random() * 28,
        normDist,
        ringIndex
      });
    }

    for (let r = 0; r < rings.length - 1; r++) {
      for (let a = 0; a < numRays; a++) {
        const nextA = (a + 1) % numRays;
        const p00 = rings[r][a];
        const p01 = rings[r][nextA];
        const p10 = rings[r + 1][a];
        const p11 = rings[r + 1][nextA];

        crackSegments.push({ x1: p00.x, y1: p00.y, x2: p10.x, y2: p10.y, distNorm: ringFactors[r + 1] });
        if (r > 0) {
          crackSegments.push({ x1: p00.x, y1: p00.y, x2: p01.x, y2: p01.y, distNorm: ringFactors[r] });
        }

        if (r === 0) {
          pushShard([p00, p10, p11], r);
        } else if (Math.random() < 0.58) {
          // Split quad diagonally into 2 sharp glass triangles
          if (Math.random() < 0.5) {
            pushShard([p00, p10, p11], r);
            pushShard([p00, p11, p01], r);
            crackSegments.push({ x1: p00.x, y1: p00.y, x2: p11.x, y2: p11.y, distNorm: ringFactors[r + 1] });
          } else {
            pushShard([p00, p10, p01], r);
            pushShard([p10, p11, p01], r);
            crackSegments.push({ x1: p10.x, y1: p10.y, x2: p01.x, y2: p01.y, distNorm: ringFactors[r + 1] });
          }
        } else {
          pushShard([p00, p10, p11, p01], r);
        }
      }
    }

    // Fine flying glass splinters from impact center
    const splinters = Array.from({ length: 36 }, () => {
      const ang = Math.random() * Math.PI * 2;
      const spd = 280 + Math.random() * 720;
      const len = 4 + Math.random() * 11;
      return {
        x: impactX + (Math.random() - 0.5) * 18,
        y: impactY + (Math.random() - 0.5) * 18,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 160,
        len,
        angle: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 14,
        gravity: 1900
      };
    });

    return { shards, crackSegments, splinters };
  }

  function revealWebsiteShell() {
    if (!siteShellEl) return;
    siteShellEl.classList.add('is-revealed');
  }

  function finishShatter() {
    isAnimating = false;
    hasShattered = true;
    document.body.classList.remove('is-locked');
    document.body.classList.add('has-entered');
    if (gateEl) {
      gateEl.classList.add('is-gone');
      gateEl.setAttribute('aria-hidden', 'true');
    }
    revealWebsiteShell();
    window.dispatchEvent(new CustomEvent('cemstex:entered'));
  }

  function triggerShatter(clientX, clientY) {
    if (isAnimating || hasShattered) return;
    isAnimating = true;

    const W = window.innerWidth;
    const H = window.innerHeight;
    const impactX = typeof clientX === 'number' ? clientX : W / 2;
    const impactY = typeof clientY === 'number' ? clientY : H / 2;

    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      revealWebsiteShell();
      gateEl.style.transition = 'opacity 0.45s ease';
      gateEl.style.opacity = '0';
      setTimeout(finishShatter, 460);
      return;
    }

    playShatterAudio();

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvasEl.width = Math.max(1, Math.round(W * dpr));
    canvasEl.height = Math.max(1, Math.round(H * dpr));
    canvasEl.style.width = `${W}px`;
    canvasEl.style.height = `${H}px`;
    const ctx = canvasEl.getContext('2d');

    const offscreen = buildOffscreenRedLogoBuffer(W, H, dpr);
    const { shards, crackSegments, splinters } = createShardGeometry(W, H, impactX, impactY);

    // Draw the initial intact frame synchronously BEFORE hiding the static layer (zero flicker)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.drawImage(offscreen, 0, 0, offscreen.width, offscreen.height, 0, 0, W, H);

    staticLayerEl.style.opacity = '0';
    gateEl.style.background = 'transparent';
    gateEl.classList.add('is-shaking');
    revealWebsiteShell();

    const CRACK_PHASE_MS = 115;
    const TOTAL_MAX_MS = 1350;
    const startTime = performance.now();

    function frame(now) {
      const elapsed = now - startTime;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // Phase 1: Fracture web grows across intact red glass
      if (elapsed < CRACK_PHASE_MS) {
        const crackProgress = Math.min(1, elapsed / (CRACK_PHASE_MS * 0.85));
        ctx.drawImage(offscreen, 0, 0, offscreen.width, offscreen.height, 0, 0, W, H);

        // Impact flash
        const flashAlpha = Math.max(0, 0.55 * (1 - elapsed / CRACK_PHASE_MS));
        const flashGrad = ctx.createRadialGradient(impactX, impactY, 0, impactX, impactY, 180);
        flashGrad.addColorStop(0, `rgba(255, 255, 255, ${flashAlpha})`);
        flashGrad.addColorStop(0.5, `rgba(255, 230, 224, ${flashAlpha * 0.35})`);
        flashGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = flashGrad;
        ctx.fillRect(0, 0, W, H);

        ctx.strokeStyle = 'rgba(255, 248, 244, 0.9)';
        ctx.lineWidth = 1.65;
        ctx.beginPath();
        for (const seg of crackSegments) {
          if (seg.distNorm <= crackProgress * 1.15) {
            ctx.moveTo(seg.x1, seg.y1);
            ctx.lineTo(seg.x2, seg.y2);
          }
        }
        ctx.stroke();

        animFrameId = requestAnimationFrame(frame);
        return;
      }

      if (gateEl.classList.contains('is-shaking')) {
        gateEl.classList.remove('is-shaking');
      }

      // Phase 2: Flying 3D-tumbling red glass shards
      const flyElapsedMs = elapsed - CRACK_PHASE_MS;
      let anyVisible = false;

      for (const s of shards) {
        const activeMs = flyElapsedMs - s.delayMs;
        if (activeMs <= 0) {
          // Shard hasn't broken loose yet: draw intact at rest
          anyVisible = true;
          ctx.save();
          ctx.beginPath();
          for (let i = 0; i < s.localPts.length; i++) {
            const p = s.localPts[i];
            if (i === 0) ctx.moveTo(s.cx + p.x, s.cy + p.y);
            else ctx.lineTo(s.cx + p.x, s.cy + p.y);
          }
          ctx.closePath();
          ctx.clip();
          ctx.drawImage(offscreen, 0, 0, offscreen.width, offscreen.height, 0, 0, W, H);
          ctx.restore();

          ctx.save();
          ctx.strokeStyle = 'rgba(255, 242, 238, 0.85)';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          for (let i = 0; i < s.localPts.length; i++) {
            const p = s.localPts[i];
            if (i === 0) ctx.moveTo(s.cx + p.x, s.cy + p.y);
            else ctx.lineTo(s.cx + p.x, s.cy + p.y);
          }
          ctx.closePath();
          ctx.stroke();
          ctx.restore();
          continue;
        }

        const t = activeMs / 1000;
        const curX = s.cx + s.vx * t;
        const curY = s.cy + s.vy * t + 0.5 * s.gravity * t * t;
        const curAngle = s.angle + s.vr * t;
        const curTilt = s.tilt + s.tiltSpeed * t;

        const fadeOut = Math.max(0, 1 - Math.max(0, (flyElapsedMs - 560) / 560));
        if (curY > H + 340 || curX < -360 || curX > W + 360 || fadeOut <= 0.01) {
          continue;
        }
        anyVisible = true;

        const scaleY = Math.max(0.14, Math.abs(Math.cos(curTilt)));

        ctx.save();
        ctx.globalAlpha = fadeOut;
        ctx.translate(curX, curY);
        ctx.rotate(curAngle);
        ctx.scale(1, scaleY);

        ctx.beginPath();
        for (let i = 0; i < s.localPts.length; i++) {
          const p = s.localPts[i];
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(offscreen, 0, 0, offscreen.width, offscreen.height, -s.cx, -s.cy, W, H);

        // Specular light catch on rotating shard face
        const sheen = Math.max(0, Math.sin(curTilt * 2)) * 0.28;
        if (sheen > 0.015) {
          ctx.fillStyle = `rgba(255, 255, 255, ${sheen.toFixed(3)})`;
          ctx.fill();
        }
        ctx.restore();

        // Crisp glowing glass edge highlight
        ctx.save();
        ctx.globalAlpha = fadeOut * 0.78;
        ctx.translate(curX, curY);
        ctx.rotate(curAngle);
        ctx.scale(1, scaleY);
        ctx.beginPath();
        for (let i = 0; i < s.localPts.length; i++) {
          const p = s.localPts[i];
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
        ctx.strokeStyle = 'rgba(255, 236, 230, 0.8)';
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.restore();
      }

      // Micro glass splinters
      const spTime = flyElapsedMs / 1000;
      const spAlpha = Math.max(0, 1 - spTime / 0.72);
      if (spAlpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = spAlpha;
        ctx.fillStyle = 'rgba(255, 248, 244, 0.9)';
        for (const sp of splinters) {
          const sx = sp.x + sp.vx * spTime;
          const sy = sp.y + sp.vy * spTime + 0.5 * sp.gravity * spTime * spTime;
          if (sy > H + 40) continue;
          anyVisible = true;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(sp.angle + sp.vr * spTime);
          ctx.beginPath();
          ctx.moveTo(-sp.len, 0);
          ctx.lineTo(0, -sp.len * 0.32);
          ctx.lineTo(sp.len * 0.7, sp.len * 0.22);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }

      if (anyVisible && elapsed < TOTAL_MAX_MS) {
        animFrameId = requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, W, H);
        finishShatter();
      }
    }

    animFrameId = requestAnimationFrame(frame);
  }

  function resetToRedLogoPage() {
    if (animFrameId) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
    hasShattered = false;
    isAnimating = false;

    window.scrollTo({ top: 0, behavior: 'instant' });
    document.body.classList.remove('has-entered');
    document.body.classList.add('is-locked');

    if (siteShellEl) {
      siteShellEl.classList.remove('is-revealed');
    }
    if (canvasEl) {
      const ctx = canvasEl.getContext('2d');
      ctx && ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    }
    if (staticLayerEl) {
      staticLayerEl.style.opacity = '1';
    }
    if (gateEl) {
      gateEl.style.background = BRAND_RED;
      gateEl.style.opacity = '1';
      gateEl.classList.remove('is-gone', 'is-shaking');
      gateEl.setAttribute('aria-hidden', 'false');
    }
  }

  function initShatterGate() {
    gateEl = document.getElementById('shatter-gate');
    staticLayerEl = document.getElementById('shatter-static-layer');
    logoFrameEl = document.getElementById('shatter-logo-frame');
    logoImgEl = document.getElementById('shatter-logo-img');
    taglineEl = document.getElementById('shatter-tagline');
    canvasEl = document.getElementById('shatter-canvas');
    glintEl = document.getElementById('shatter-hover-glint');
    siteShellEl = document.getElementById('site-shell');

    if (!gateEl || !staticLayerEl || !canvasEl) return;

    // Subtle specular glass sheen following pointer over the red pane
    gateEl.addEventListener('pointermove', (e) => {
      if (isAnimating || hasShattered || !glintEl) return;
      glintEl.style.opacity = '1';
      glintEl.style.background = `radial-gradient(280px circle at ${e.clientX}px ${e.clientY}px, rgba(255, 255, 255, 0.14), rgba(255, 255, 255, 0.03) 45%, transparent 72%)`;
    });

    gateEl.addEventListener('pointerleave', () => {
      if (glintEl) glintEl.style.opacity = '0';
    });

    // Click or tap anywhere on the red logo page shatters from impact point
    gateEl.addEventListener('click', (e) => {
      triggerShatter(e.clientX, e.clientY);
    });

    // Keyboard accessibility (Enter / Space) & wheel/swipe fallback so visitors never get stuck
    window.addEventListener('keydown', (e) => {
      if (hasShattered || isAnimating) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        triggerShatter(window.innerWidth / 2, window.innerHeight / 2);
      }
    });

    gateEl.addEventListener('wheel', () => {
      if (!hasShattered && !isAnimating) {
        triggerShatter(window.innerWidth / 2, window.innerHeight / 2);
      }
    }, { passive: true });

    window.replayCemstexShatter = resetToRedLogoPage;
  }

  document.addEventListener('DOMContentLoaded', initShatterGate);
})();
