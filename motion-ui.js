/* ============================================
   STREAMVAULT — Lenis Smooth Scroll & Motion UI
   Powered by official darkroomengineering/lenis
   - Lenis smooth wheel, inertia & velocity API
   - Live Darkroom Scroll Telemetry HUD (below hero)
   - Velocity-reactive horizontal Marquee & skew
   - TargetCursor (viewfinder reticle snapping)
   - SpotlightCard & TiltedCard (delegated GPU)
   - Magnet, PillNav sliding pills, SplitText, FadeContent
   NOTE: Keeps #flowGalleryHero completely untouched.
   ============================================ */

(function () {
  'use strict';

  const isFinePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let lenisInstance = null;

  // ── 1. Official Lenis Smooth Scroll + Telemetry HUD + Marquee ──
  function initLenisEngine() {
    // Mark scrollable inner containers so Lenis never traps inner modal/chat/dropdown scroll
    const preventSelectors = [
      '.modal-card',
      '.modal-backdrop',
      '.ai-chat-messages',
      '.custom-dropdown-menu',
      '.search-suggestions',
      '.shortcuts-panel'
    ];
    preventSelectors.forEach(sel => {
      document.querySelectorAll(sel).forEach(el => el.setAttribute('data-lenis-prevent', ''));
    });

    // Progress hairline
    const progWrap = document.createElement('div');
    progWrap.className = 'sv-scroll-progress';
    progWrap.setAttribute('aria-hidden', 'true');
    const progBar = document.createElement('div');
    progBar.className = 'sv-scroll-progress-bar';
    progWrap.appendChild(progBar);
    document.body.appendChild(progWrap);

    // Back-to-top button
    const backTop = document.createElement('button');
    backTop.type = 'button';
    backTop.className = 'sv-back-top';
    backTop.setAttribute('aria-label', 'Scroll back to top');
    backTop.setAttribute('data-cursor-label', 'TOP');
    backTop.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="m18 15-6-6-6 6"></path>
      </svg>
    `;
    document.body.appendChild(backTop);

    // Darkroom Telemetry HUD (strictly visible BELOW the untouched Flow Gallery hero)
    const hud = document.createElement('div');
    hud.className = 'lenis-hud';
    hud.setAttribute('aria-hidden', 'true');
    hud.innerHTML = `
      <span class="lenis-hud-brand"><span class="lenis-hud-dot"></span>LENIS</span>
      <span class="lenis-hud-stat">Y<b id="hudScrollY">0</b></span>
      <span class="lenis-hud-stat">VEL<b id="hudVel">0.0</b></span>
      <span class="lenis-hud-stat"><b id="hudPct">0%</b></span>
      <span class="lenis-hud-stat" id="hudDir">●</span>
    `;
    document.body.appendChild(hud);
    const hudY = hud.querySelector('#hudScrollY');
    const hudVel = hud.querySelector('#hudVel');
    const hudPct = hud.querySelector('#hudPct');
    const hudDir = hud.querySelector('#hudDir');

    // Velocity-reactive marquee track (only animates when in viewport)
    const marqueeWrap = document.querySelector('.lenis-marquee');
    const marqueeTrack = document.getElementById('lenisMarqueeTrack');
    let marqueeX = 0;
    let marqueeInView = true;
    let currentVelocity = 0;
    if (marqueeWrap && 'IntersectionObserver' in window) {
      const mObs = new IntersectionObserver((entries) => {
        marqueeInView = entries.some(e => e.isIntersecting);
      }, { threshold: 0.01 });
      mObs.observe(marqueeWrap);
    }

    const hero = document.getElementById('flowGalleryHero');

    function scrollToTarget(target, offset) {
      if (lenisInstance) {
        lenisInstance.scrollTo(target, {
          offset: offset || 0,
          duration: 0.75,
          easing: (t) => 1 - Math.pow(1 - t, 3)
        });
      } else if (typeof target === 'number') {
        window.scrollTo({ top: target + (offset || 0), behavior: prefersReducedMotion ? 'auto' : 'smooth' });
      } else if (target && target.scrollIntoView) {
        target.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
      }
    }

    window.svSmoothScrollTo = (y) => scrollToTarget(y, 0);

    backTop.addEventListener('click', () => scrollToTarget(0, 0));

    let lastHudY = '';
    let lastHudVel = '';
    let lastHudPct = '';
    let lastHudDir = '';
    let lastPastHero = null;

    function updateChrome(scrollY, limit, velocity, direction) {
      const progress = limit > 0 ? Math.max(0, Math.min(1, scrollY / limit)) : 0;
      progBar.style.transform = `scaleX(${progress.toFixed(4)})`;

      const heroBottom = hero ? hero.offsetHeight * 0.72 : 420;
      const pastHero = scrollY > heroBottom;
      if (pastHero !== lastPastHero) {
        lastPastHero = pastHero;
        document.body.classList.toggle('past-hero', pastHero);
        backTop.classList.toggle('is-visible', pastHero);
        hud.classList.toggle('is-visible', pastHero);
      }

      if (pastHero) {
        const yStr = String(Math.round(scrollY));
        const vStr = Math.abs(velocity).toFixed(1);
        const pStr = `${Math.round(progress * 100)}%`;
        const dStr = direction > 0 ? '↓' : direction < 0 ? '↑' : '●';
        if (yStr !== lastHudY) { lastHudY = yStr; hudY.textContent = yStr; }
        if (vStr !== lastHudVel) { lastHudVel = vStr; hudVel.textContent = vStr; }
        if (pStr !== lastHudPct) { lastHudPct = pStr; hudPct.textContent = pStr; }
        if (dStr !== lastHudDir) { lastHudDir = dStr; hudDir.textContent = dStr; }
      }
    }

    // Initialize official Lenis instance tuned for crisp, snappy 120fps feel
    if (typeof window.Lenis === 'function' && !prefersReducedMotion) {
      lenisInstance = new window.Lenis({
        lerp: 0.16,
        wheelMultiplier: 1.2,
        touchMultiplier: 1.2,
        orientation: 'vertical',
        gestureOrientation: 'vertical',
        smoothWheel: true,
        syncTouch: false,
        autoRaf: true
      });
      window.lenis = lenisInstance;

      lenisInstance.on('scroll', (e) => {
        currentVelocity = e.velocity || 0;
        updateChrome(e.scroll, e.limit, e.velocity || 0, e.direction || 0);
      });

      // Automatically pause Lenis when Series/Franchise Modal opens
      const modalBackdrop = document.getElementById('seriesModalBackdrop');
      if (modalBackdrop && 'MutationObserver' in window) {
        const modalObs = new MutationObserver(() => {
          const isOpen = modalBackdrop.classList.contains('open') && !modalBackdrop.hidden;
          if (isOpen) lenisInstance.stop();
          else lenisInstance.start();
        });
        modalObs.observe(modalBackdrop, { attributes: true, attributeFilter: ['class', 'hidden'] });
      }
    } else {
      // Native scroll fallback (also used when prefers-reduced-motion is enabled)
      let prevY = window.scrollY;
      window.addEventListener('scroll', () => {
        const y = window.scrollY;
        const limit = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const dir = y > prevY ? 1 : y < prevY ? -1 : 0;
        currentVelocity = (y - prevY) * 0.4;
        prevY = y;
        updateChrome(y, limit, currentVelocity, dir);
      }, { passive: true });
    }

    // Smooth anchor navigation via Lenis
    document.querySelectorAll('a[href^="#"]').forEach(link => {
      link.addEventListener('click', (e) => {
        const href = link.getAttribute('href');
        if (!href || href === '#') return;
        const target = document.querySelector(href);
        if (!target) return;
        e.preventDefault();
        if (href === '#home') {
          scrollToTarget(0, 0);
        } else {
          scrollToTarget(target, -72);
        }
      });
    });

    // Animation loop strictly for kinetic marquee when visible (zero grid skew repaint lag!)
    if (!prefersReducedMotion && marqueeTrack) {
      let smoothVel = 0;
      function kineticLoop() {
        requestAnimationFrame(kineticLoop);
        if (!marqueeInView) return;
        smoothVel += (currentVelocity - smoothVel) * 0.14;
        currentVelocity *= 0.9;

        const baseSpeed = 0.7;
        const velBoost = Math.max(-10, Math.min(10, smoothVel * 0.35));
        marqueeX -= baseSpeed + velBoost;
        const halfWidth = marqueeTrack.scrollWidth / 2;
        if (halfWidth > 0) {
          if (marqueeX <= -halfWidth) marqueeX += halfWidth;
          if (marqueeX > 0) marqueeX -= halfWidth;
        }
        marqueeTrack.style.transform = `translate3d(${marqueeX.toFixed(1)}px, 0, 0)`;
      }
      requestAnimationFrame(kineticLoop);
    }

    // Initial chrome state
    updateChrome(window.scrollY, Math.max(1, document.documentElement.scrollHeight - window.innerHeight), 0, 0);
  }

  // ── 2. Custom TargetCursor (Cinema Viewfinder Reticle) ──
  function initTargetCursor() {
    if (!isFinePointer || prefersReducedMotion) return;

    let enabled = true;
    try {
      const saved = localStorage.getItem('sv_custom_cursor');
      if (saved === 'off') enabled = false;
    } catch (_) {}

    const root = document.createElement('div');
    root.className = 'sv-cursor-root';
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = `
      <div class="sv-cursor-reticle">
        <div class="sv-cursor-spin">
          <span class="sv-corner tl"></span>
          <span class="sv-corner tr"></span>
          <span class="sv-corner bl"></span>
          <span class="sv-corner br"></span>
        </div>
      </div>
      <div class="sv-cursor-dot"></div>
      <div class="sv-cursor-label"></div>
    `;
    document.body.appendChild(root);

    const reticle = root.querySelector('.sv-cursor-reticle');
    const dot = root.querySelector('.sv-cursor-dot');
    const label = root.querySelector('.sv-cursor-label');

    const TARGET_SELECTOR = [
      '.fg-tile',
      '.series-card',
      '.franchise-card',
      '.studio-stat-card',
      '.custom-dropdown-selected',
      '.filter-btn',
      '.nav-links a',
      '.fg-btn-primary',
      '.fg-btn-ghost',
      '.fg-search-trigger',
      '.fg-ctrl-btn',
      '.sv-back-top',
      '.ai-fab',
      '.export-btn',
      '.surprise-btn',
      '.modal-close-btn',
      '.filter-toggle-btn',
      '.awards-table tbody tr'
    ].join(',');

    function getCursorLabel(el) {
      if (!el) return '';
      if (el.dataset && el.dataset.cursorLabel) return el.dataset.cursorLabel;
      if (el.matches('.fg-tile')) return 'INSPECT';
      if (el.matches('.series-card')) return 'DETAILS';
      if (el.matches('.franchise-card')) return 'EXPLORE';
      if (el.matches('.studio-stat-card')) return 'FILTER';
      if (el.matches('.fg-search-trigger')) return 'SEARCH';
      if (el.matches('.ai-fab')) return 'ASK AI';
      if (el.matches('.surprise-btn')) return 'RANDOM';
      if (el.matches('.export-btn')) return 'CSV';
      if (el.matches('.modal-close-btn')) return 'CLOSE';
      if (el.matches('.awards-table tbody tr')) return 'VIEW';
      return '';
    }

    const state = {
      mx: window.innerWidth / 2,
      my: window.innerHeight / 2,
      dotX: window.innerWidth / 2,
      dotY: window.innerHeight / 2,
      retX: window.innerWidth / 2 - 17,
      retY: window.innerHeight / 2 - 17,
      retW: 34,
      retH: 34,
      activeTarget: null,
      visible: false
    };

    function applyEnabledState() {
      document.documentElement.classList.toggle('sv-custom-cursor', enabled);
      if (!enabled) {
        root.classList.remove('is-visible', 'is-snapped', 'is-labeled');
      }
      const btn = document.getElementById('fgToggleCursor');
      if (btn) {
        btn.classList.toggle('is-active', enabled);
        btn.setAttribute('aria-pressed', String(enabled));
        btn.textContent = enabled ? 'Reticle' : 'Cursor';
      }
    }

    applyEnabledState();

    const cursorToggleBtn = document.getElementById('fgToggleCursor');
    if (cursorToggleBtn) {
      cursorToggleBtn.addEventListener('click', () => {
        enabled = !enabled;
        try {
          localStorage.setItem('sv_custom_cursor', enabled ? 'on' : 'off');
        } catch (_) {}
        applyEnabledState();
      });
    }

    window.addEventListener('pointermove', (e) => {
      if (!enabled || e.pointerType === 'touch') return;
      state.mx = e.clientX;
      state.my = e.clientY;
      if (!state.visible) {
        state.visible = true;
        state.dotX = e.clientX;
        state.dotY = e.clientY;
        state.retX = e.clientX - 17;
        state.retY = e.clientY - 17;
        root.classList.add('is-visible');
      }

      const targetEl = document.elementFromPoint(e.clientX, e.clientY);
      const isText = targetEl && targetEl.closest('input, textarea');
      root.classList.toggle('is-text-mode', Boolean(isText));

      if (isText) {
        state.activeTarget = null;
        root.classList.remove('is-snapped', 'is-labeled');
        return;
      }

      const snapEl = targetEl ? targetEl.closest(TARGET_SELECTOR) : null;
      if (snapEl !== state.activeTarget) {
        state.activeTarget = snapEl;
        if (snapEl) {
          root.classList.add('is-snapped');
          const txt = getCursorLabel(snapEl);
          if (txt) {
            label.textContent = txt;
            root.classList.add('is-labeled');
          } else {
            root.classList.remove('is-labeled');
          }
        } else {
          root.classList.remove('is-snapped', 'is-labeled');
        }
      }
    }, { passive: true });

    document.addEventListener('pointerleave', () => {
      state.visible = false;
      root.classList.remove('is-visible', 'is-snapped', 'is-labeled');
      state.activeTarget = null;
    });

    document.addEventListener('pointerdown', (e) => {
      if (!enabled || e.pointerType === 'touch') return;
      root.classList.add('is-down');
      const ripple = document.createElement('div');
      ripple.className = 'sv-cursor-ripple';
      ripple.style.left = `${e.clientX}px`;
      ripple.style.top = `${e.clientY}px`;
      document.body.appendChild(ripple);
      ripple.addEventListener('animationend', () => ripple.remove());
    }, { passive: true });

    document.addEventListener('pointerup', () => {
      root.classList.remove('is-down');
    }, { passive: true });

    function tick() {
      requestAnimationFrame(tick);
      if (!enabled || !state.visible) return;

      state.dotX += (state.mx - state.dotX) * 0.48;
      state.dotY += (state.my - state.dotY) * 0.48;
      dot.style.transform = `translate3d(${state.dotX.toFixed(1)}px, ${state.dotY.toFixed(1)}px, 0)`;

      let targetX = state.mx - 17;
      let targetY = state.my - 17;
      let targetW = 34;
      let targetH = 34;

      if (state.activeTarget && document.body.contains(state.activeTarget)) {
        const r = state.activeTarget.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          const pad = r.width > 200 ? 6 : 5;
          targetX = r.left - pad;
          targetY = r.top - pad;
          targetW = r.width + pad * 2;
          targetH = r.height + pad * 2;
        } else {
          state.activeTarget = null;
          root.classList.remove('is-snapped', 'is-labeled');
        }
      }

      const ease = state.activeTarget ? 0.22 : 0.17;
      state.retX += (targetX - state.retX) * ease;
      state.retY += (targetY - state.retY) * ease;
      state.retW += (targetW - state.retW) * ease;
      state.retH += (targetH - state.retH) * ease;

      reticle.style.transform = `translate3d(${state.retX.toFixed(1)}px, ${state.retY.toFixed(1)}px, 0)`;
      reticle.style.width = `${state.retW.toFixed(1)}px`;
      reticle.style.height = `${state.retH.toFixed(1)}px`;

      if (root.classList.contains('is-labeled')) {
        const lx = state.retX + state.retW / 2;
        const ly = state.retY > 36 ? state.retY - 26 : state.retY + state.retH + 10;
        label.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0) translateX(-50%)`;
      }
    }
    requestAnimationFrame(tick);
  }

  // ── 3. SpotlightCard & TiltedCard (Delegated GPU Sheen + 3D Tilt) ──
  function initSpotlightAndTilt() {
    const SPOT_SELECTOR = '.studio-stat-card, .series-card, .franchise-card, .region-card, .sentiment-card, .analytics-card, .awards-table-wrapper';
    const TILT_SELECTOR = '.series-card, .franchise-card';

    function decorateCards() {
      document.querySelectorAll(SPOT_SELECTOR).forEach(card => {
        if (!card.classList.contains('sv-spotlight')) {
          card.classList.add('sv-spotlight');
        }
        if (card.matches(TILT_SELECTOR) && !card.querySelector('.sv-glare')) {
          const glare = document.createElement('div');
          glare.className = 'sv-glare';
          glare.setAttribute('aria-hidden', 'true');
          card.appendChild(glare);
        }
      });
    }

    decorateCards();
    const observer = new MutationObserver(() => decorateCards());
    ['seriesGrid', 'franchiseGrid', 'studioOverview', 'regionGrid', 'sentimentGrid'].forEach(id => {
      const container = document.getElementById(id);
      if (container) observer.observe(container, { childList: true });
    });

    if (!isFinePointer) return;

    let activeCard = null;
    let lastTiltCard = null;

    document.addEventListener('pointermove', (e) => {
      const card = e.target.closest ? e.target.closest(SPOT_SELECTOR) : null;

      if (activeCard && activeCard !== card) {
        activeCard.style.setProperty('--spot-opacity', '0');
        activeCard = null;
      }

      if (lastTiltCard && lastTiltCard !== card) {
        lastTiltCard.classList.remove('is-tilting');
        lastTiltCard.style.transform = '';
        lastTiltCard = null;
      }

      if (!card) return;
      activeCard = card;

      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      card.style.setProperty('--spot-x', `${x.toFixed(1)}px`);
      card.style.setProperty('--spot-y', `${y.toFixed(1)}px`);
      card.style.setProperty('--spot-opacity', '1');

      if (!prefersReducedMotion && card.matches(TILT_SELECTOR)) {
        lastTiltCard = card;
        card.classList.add('is-tilting');
        const nx = (x / Math.max(1, rect.width)) * 2 - 1;
        const ny = (y / Math.max(1, rect.height)) * 2 - 1;
        const maxTilt = 5.2;
        const rx = (-ny * maxTilt).toFixed(2);
        const ry = (nx * maxTilt).toFixed(2);
        card.style.transform = `perspective(900px) translateY(-6px) rotateX(${rx}deg) rotateY(${ry}deg)`;
      }
    }, { passive: true });

    document.addEventListener('pointerleave', () => {
      if (activeCard) {
        activeCard.style.setProperty('--spot-opacity', '0');
        activeCard = null;
      }
      if (lastTiltCard) {
        lastTiltCard.classList.remove('is-tilting');
        lastTiltCard.style.transform = '';
        lastTiltCard = null;
      }
    });
  }

  // ── 4. Magnetic Buttons ──
  function initMagnetButtons() {
    if (!isFinePointer || prefersReducedMotion) return;

    const MAG_SELECTOR = '.fg-btn-primary, .fg-btn-ghost, .ai-fab, .sv-back-top, .surprise-btn';
    let current = null;

    document.addEventListener('pointermove', (e) => {
      const btn = e.target.closest ? e.target.closest(MAG_SELECTOR) : null;
      if (current && current !== btn) {
        current.style.transform = '';
        current = null;
      }
      if (!btn) return;
      current = btn;
      const r = btn.getBoundingClientRect();
      const dx = Math.max(-7, Math.min(7, (e.clientX - (r.left + r.width / 2)) * 0.22));
      const dy = Math.max(-7, Math.min(7, (e.clientY - (r.top + r.height / 2)) * 0.22));
      btn.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    }, { passive: true });

    document.addEventListener('pointerleave', () => {
      if (current) {
        current.style.transform = '';
        current = null;
      }
    });
  }

  // ── 5. PillNav & RubberSegment Sliding Active Pill ──
  function initSlidingPills(containerSelector, itemSelector) {
    document.querySelectorAll(containerSelector).forEach(group => {
      if (group.querySelector('.sv-pill-thumb')) return;

      const thumb = document.createElement('span');
      thumb.className = 'sv-pill-thumb';
      thumb.setAttribute('aria-hidden', 'true');
      group.insertBefore(thumb, group.firstChild);
      group.classList.add('has-pill-thumb');

      function positionThumb() {
        const active = group.querySelector(`${itemSelector}.active`);
        if (!active) {
          thumb.style.opacity = '0';
          return;
        }
        const gRect = group.getBoundingClientRect();
        const aRect = active.getBoundingClientRect();
        if (aRect.width === 0 || gRect.width === 0) return;

        const left = aRect.left - gRect.left;
        const top = aRect.top - gRect.top;
        thumb.style.opacity = '1';
        thumb.style.width = `${aRect.width}px`;
        thumb.style.height = `${aRect.height}px`;
        thumb.style.transform = `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0)`;
      }

      const mo = new MutationObserver(() => requestAnimationFrame(positionThumb));
      mo.observe(group, { subtree: true, attributes: true, attributeFilter: ['class'] });

      window.addEventListener('resize', () => requestAnimationFrame(positionThumb), { passive: true });
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => requestAnimationFrame(positionThumb));
      }
      setTimeout(positionThumb, 120);
      setTimeout(positionThumb, 450);
    });
  }

  // ── 6. FadeContent Scroll Reveals (strictly below hero so hero stays untouched) ──
  function initScrollReveals() {
    if (prefersReducedMotion || !('IntersectionObserver' in window)) return;

    const targets = document.querySelectorAll('.section-header, .global-search-container, .filter-bar, .awards-table-wrapper, .analytics-card');
    targets.forEach((el, idx) => {
      el.classList.add('sv-fade');
      if (el.classList.contains('analytics-card')) {
        el.style.setProperty('--fade-delay', `${(idx % 3) * 85}ms`);
      }
    });

    const io = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -36px 0px' });

    targets.forEach(el => io.observe(el));
  }

  // ── 7. Subtle Filter Transitions ──
  function initFilterTransitions() {
    const grid = document.getElementById('seriesGrid');
    if (!grid) return;
    document.querySelectorAll('[data-studio-filter], [data-region-filter], #sortSelect').forEach(ctrl => {
      const evt = ctrl.tagName === 'SELECT' ? 'change' : 'click';
      ctrl.addEventListener(evt, () => {
        grid.classList.add('is-filtering');
        setTimeout(() => grid.classList.remove('is-filtering'), 200);
      });
    });
  }

  function boot() {
    initLenisEngine();
    initTargetCursor();
    initSpotlightAndTilt();
    initMagnetButtons();
    initSlidingPills('.nav-links', 'a');
    initSlidingPills('#filterBar .filter-group', '.filter-btn');
    initScrollReveals();
    initFilterTransitions();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
