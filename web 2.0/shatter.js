/**
 * CEMSTEX Web 2.0 — 3D Architectural Kinetic Blades Entry Controller
 * Renders a seamless full-bleed crimson architectural wall over the page,
 * reacts subtly in 3D to pointer movement, and cascades open across 12
 * vertical 3D pivoting louver blades from the click/origin point outward.
 */
(function () {
  'use strict';

  let gateEl = null;
  let bladesRowEl = null;
  let coreEl = null;
  let glintEl = null;
  let siteShellEl = null;

  let bladeEls = [];
  let hasEntered = false;
  let isAnimating = false;
  let tiltRafId = null;
  let closeTimer = null;

  let targetRx = 0;
  let targetRy = 0;
  let currentRx = 0;
  let currentRy = 0;

  function playBladesAudio() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      // Soft filtered architectural air sweep + warm low chime
      const bufSize = Math.floor(ctx.sampleRate * 0.42);
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufSize) * Math.PI);
      }

      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuf;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(620, now);
      filter.frequency.exponentialRampToValueAtTime(1400, now + 0.32);
      filter.Q.setValueAtTime(1.4, now);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.08, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);

      const osc = ctx.createOscillator();
      const oGain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(196, now);
      osc.frequency.exponentialRampToValueAtTime(98, now + 0.48);
      oGain.gain.setValueAtTime(0.09, now);
      oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      osc.connect(oGain);
      oGain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.52);

      setTimeout(() => {
        if (ctx.state !== 'closed') ctx.close().catch(() => {});
      }, 700);
    } catch (_) {
      // Optional audio feedback
    }
  }

  function buildBlades() {
    if (!bladesRowEl) return;
    const count = window.innerWidth <= 768 ? 8 : 12;
    bladesRowEl.innerHTML = '';
    bladeEls = [];
    for (let i = 0; i < count; i++) {
      const blade = document.createElement('div');
      blade.className = 'kinetic-blade';
      blade.innerHTML = '<div class="blade-face"></div><div class="blade-depth"></div>';
      bladesRowEl.appendChild(blade);
      bladeEls.push(blade);
    }
  }

  function revealWebsiteShell() {
    if (siteShellEl) siteShellEl.classList.add('is-revealed');
  }

  function finishEntry() {
    isAnimating = false;
    hasEntered = true;
    if (tiltRafId) {
      cancelAnimationFrame(tiltRafId);
      tiltRafId = null;
    }
    document.body.classList.remove('is-locked');
    document.body.classList.add('has-entered');
    if (gateEl) {
      gateEl.classList.add('is-gone');
      gateEl.setAttribute('aria-hidden', 'true');
    }
    revealWebsiteShell();
    window.dispatchEvent(new CustomEvent('cemstex:entered'));
  }

  function startTiltLoop() {
    if (tiltRafId || hasEntered || isAnimating) return;
    const step = () => {
      if (hasEntered || isAnimating) {
        tiltRafId = null;
        return;
      }
      currentRx += (targetRx - currentRx) * 0.12;
      currentRy += (targetRy - currentRy) * 0.12;
      if (coreEl) {
        coreEl.style.transform = `translate3d(0, 0, 42px) rotateX(${currentRx.toFixed(2)}deg) rotateY(${currentRy.toFixed(2)}deg)`;
      }
      if (Math.abs(targetRx - currentRx) > 0.02 || Math.abs(targetRy - currentRy) > 0.02) {
        tiltRafId = requestAnimationFrame(step);
      } else {
        tiltRafId = null;
      }
    };
    tiltRafId = requestAnimationFrame(step);
  }

  function triggerBladesOpen(clientX) {
    if (isAnimating || hasEntered) return;
    isAnimating = true;
    clearTimeout(closeTimer);

    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      revealWebsiteShell();
      if (gateEl) {
        gateEl.style.transition = 'opacity 0.4s ease';
        gateEl.style.opacity = '0';
      }
      closeTimer = setTimeout(finishEntry, 420);
      return;
    }

    playBladesAudio();
    if (glintEl) glintEl.style.opacity = '0';
    if (coreEl) coreEl.style.transform = '';

    const W = Math.max(1, window.innerWidth);
    const originX = typeof clientX === 'number' ? clientX : W * 0.5;
    const n = bladeEls.length || 12;

    bladeEls.forEach((blade, idx) => {
      const centerX = ((idx + 0.5) / n) * W;
      const distNorm = Math.abs(centerX - originX) / W;
      const delayMs = Math.round(distNorm * 240);
      const rotDeg = centerX < originX ? -92 : 92;
      blade.style.setProperty('--blade-delay', `${delayMs}ms`);
      blade.style.setProperty('--blade-rot', `${rotDeg}deg`);
    });

    revealWebsiteShell();
    requestAnimationFrame(() => {
      if (gateEl) gateEl.classList.add('is-opening');
    });

    closeTimer = setTimeout(finishEntry, 960);
  }

  function resetToBladesGate() {
    clearTimeout(closeTimer);
    if (tiltRafId) {
      cancelAnimationFrame(tiltRafId);
      tiltRafId = null;
    }
    hasEntered = false;
    isAnimating = false;
    targetRx = 0;
    targetRy = 0;
    currentRx = 0;
    currentRy = 0;

    window.scrollTo({ top: 0, behavior: 'instant' });
    document.body.classList.remove('has-entered');
    document.body.classList.add('is-locked');

    if (siteShellEl) siteShellEl.classList.remove('is-revealed');
    if (coreEl) coreEl.style.transform = '';
    buildBlades();
    if (gateEl) {
      gateEl.style.opacity = '1';
      gateEl.style.transition = '';
      gateEl.classList.remove('is-gone', 'is-opening');
      gateEl.setAttribute('aria-hidden', 'false');
    }
  }

  function initBladesGate() {
    gateEl = document.getElementById('shatter-gate');
    bladesRowEl = document.getElementById('blades-row');
    coreEl = document.getElementById('shatter-static-layer');
    glintEl = document.getElementById('shatter-hover-glint');
    siteShellEl = document.getElementById('site-shell');

    if (!gateEl || !bladesRowEl || !coreEl) return;

    buildBlades();

    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reducedMotion) {
      gateEl.addEventListener('pointermove', (e) => {
        if (isAnimating || hasEntered) return;
        const nx = (e.clientX / Math.max(1, window.innerWidth)) - 0.5;
        const ny = (e.clientY / Math.max(1, window.innerHeight)) - 0.5;
        targetRy = nx * 13;
        targetRx = -ny * 10;
        startTiltLoop();

        if (glintEl) {
          glintEl.style.opacity = '1';
          glintEl.style.background = `radial-gradient(340px circle at ${e.clientX}px ${e.clientY}px, rgba(255, 255, 255, 0.16), rgba(255, 255, 255, 0.03) 48%, transparent 74%)`;
        }
      });

      gateEl.addEventListener('pointerleave', () => {
        targetRx = 0;
        targetRy = 0;
        startTiltLoop();
        if (glintEl) glintEl.style.opacity = '0';
      });
    }

    gateEl.addEventListener('click', (e) => triggerBladesOpen(e.clientX));

    window.addEventListener('keydown', (e) => {
      if (hasEntered || isAnimating) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        triggerBladesOpen(window.innerWidth / 2);
      }
    });

    gateEl.addEventListener('wheel', () => {
      if (!hasEntered && !isAnimating) {
        triggerBladesOpen(window.innerWidth / 2);
      }
    }, { passive: true });

    window.addEventListener('resize', () => {
      if (!hasEntered && !isAnimating) {
        const expected = window.innerWidth <= 768 ? 8 : 12;
        if (bladeEls.length !== expected) buildBlades();
      }
    }, { passive: true });

    window.replayCemstexShatter = resetToBladesGate;
  }

  document.addEventListener('DOMContentLoaded', initBladesGate);
})();
