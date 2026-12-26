/* ============================================
   STREAMVAULT — Flow Gallery Engine
   A drifting curved wall of cinema posters that
   smudge under the pointer & lift into focus
   when you pause.
   (Pure Vanilla JS · Zero CORS tainting · 60fps)
   ============================================ */

(function () {
  'use strict';

  const DEFAULT_CONFIG = {
    tileWidth: 196,
    tileRatio: 1.48,          // cinematic portrait-leaning 1:1.48 poster frame
    gap: 16,
    borderRadius: 12,
    curvature: 1,             // 0 = flat, 1.3 = dramatic cylindrical curve
    speed: 18,                // vertical drift px/sec
    opacity: 0.92,
    fade: 0.16,
    smudge: 1.0,              // pointer velocity fluid smear strength
    brushSize: 125,           // smudge influence radius in px
    hoverDelay: 320,          // ms pause before lifting card into focus
    lift: 64,                 // px z-lift when focused
    grayscale: false,
    dark: true,
    paused: false
  };

  function buildGalleryItems() {
    const items = [];

    if (typeof TV_SERIES !== 'undefined' && Array.isArray(TV_SERIES)) {
      TV_SERIES.forEach(s => {
        const studio = (typeof STUDIOS !== 'undefined' && STUDIOS[s.studio]) || { name: s.studio, color: '#e6c575' };
        items.push({
          kind: 'series',
          id: s.id,
          title: s.title,
          subtitle: `${studio.name} · ${s.year}`,
          badge: studio.name,
          badgeColor: studio.color,
          rating: s.rating ? Number(s.rating).toFixed(1) : '—',
          year: s.year || '',
          genre: (s.genre || '').split(',')[0].trim(),
          src: s.posterUrl || '',
          gradient: s.posterGradient || 'linear-gradient(145deg, #1b1b22 0%, #0d0d12 100%)'
        });
      });
    }

    if (typeof MOVIE_FRANCHISES !== 'undefined' && Array.isArray(MOVIE_FRANCHISES)) {
      MOVIE_FRANCHISES.forEach(f => {
        const studio = (typeof STUDIOS !== 'undefined' && STUDIOS[f.studio]) || { name: f.studio || 'Cinema', color: '#e6c575' };
        items.push({
          kind: 'franchise',
          id: f.id,
          title: f.name,
          subtitle: `${studio.name} · ${f.films ? f.films.length : 0} Films`,
          badge: 'Franchise',
          badgeColor: '#e6c575',
          rating: f.avgRating ? Number(f.avgRating).toFixed(1) : '—',
          year: f.era || '',
          genre: (f.genre || '').split(',')[0].trim(),
          src: f.posterUrl || '',
          gradient: 'linear-gradient(145deg, #272219 0%, #0f0e0c 100%)'
        });
      });
    }

    // Prioritize items with real poster URLs, deterministic editorial shuffle
    const withPosters = items.filter(i => Boolean(i.src));
    const withoutPosters = items.filter(i => !i.src);
    const pool = [...withPosters, ...withoutPosters];

    // Deterministic Fisher-Yates so visual composition is balanced every load
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool;
  }

  function escapeAttr(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function initFlowGallery() {
    const hero = document.getElementById('flowGalleryHero');
    const wall = document.getElementById('flowGalleryWall');
    const canvas = document.getElementById('flowGalleryCanvas');
    if (!hero || !wall || !canvas) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    const items = buildGalleryItems();
    if (!items.length) return;

    const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const state = {
      ...DEFAULT_CONFIG,
      paused: prefersReducedMotion,
      smudge: prefersReducedMotion ? 0 : DEFAULT_CONFIG.smudge,
      grayscale: false,
      width: 0,
      height: 0,
      dpr: Math.min(window.devicePixelRatio || 1, 2),
      colCount: 0,
      colWidth: 0,
      tileHeight: 0,
      columns: [],        // { el, trackOffset, speedFactor, baseCurveX, tiles: [...] }
      pointer: {
        x: -9999,
        y: -9999,
        prevX: -9999,
        prevY: -9999,
        vx: 0,
        vy: 0,
        smoothVx: 0,
        smoothVy: 0,
        speed: 0,
        inside: false,
        lastMoveTime: 0,
        idleMs: 0
      },
      driftScale: 1,      // smoothly eases toward 0 when hovering a focused tile or paused
      targetDriftScale: 1,
      hoverCandidate: null,
      focusedTile: null,
      hoverTimer: null,
      splats: [],         // liquid smudge trails on canvas overlay
      inView: true,
      rafId: null,
      lastFrame: performance.now(),
      isDraggingTouch: false
    };

    // Build responsive columns & seamless wrapping tracks
    function buildWall() {
      const rect = hero.getBoundingClientRect();
      state.width = Math.max(rect.width, 320);
      state.height = Math.max(rect.height, 480);

      // Resize canvas cleanly
      canvas.width = Math.round(state.width * state.dpr);
      canvas.height = Math.round(state.height * state.dpr);
      canvas.style.width = `${state.width}px`;
      canvas.style.height = `${state.height}px`;
      ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);

      // Determine column count for lush edge-to-edge density
      const targetW = state.width < 640 ? 132 : state.width < 1024 ? 164 : state.tileWidth;
      const colGap = state.width < 640 ? 12 : state.gap;
      const minCols = Math.max(4, Math.ceil((state.width + targetW * 1.4) / (targetW + colGap)));
      state.colCount = Math.min(minCols, 11);
      state.colWidth = targetW;
      state.tileHeight = Math.round(targetW * state.tileRatio);
      state.gap = colGap;

      // Clear previous wall & state
      clearFocus(true);
      wall.innerHTML = '';
      state.columns = [];

      const totalWallWidth = state.colCount * state.colWidth + (state.colCount - 1) * state.gap;
      const startX = (state.width - totalWallWidth) / 2;
      const stepY = state.tileHeight + state.gap;
      const visibleRows = Math.ceil(state.height / stepY) + 3; // extra buffer for wrap + tilt

      for (let c = 0; c < state.colCount; c++) {
        const colEl = document.createElement('div');
        colEl.className = 'fg-column';

        // Normalized position across viewport [-1, +1] for cylindrical curvature
        const normX = state.colCount > 1 ? (c / (state.colCount - 1)) * 2 - 1 : 0;
        const curveAbs = normX * normX; // 0 at center, 1 at outer edges
        const baseX = startX + c * (state.colWidth + state.gap);
        const curveZ = curveAbs * 115 * state.curvature; // bend edges toward viewer
        const rotateY = -normX * 15 * state.curvature;

        colEl.style.width = `${state.colWidth}px`;
        colEl.style.left = `${baseX}px`;
        colEl.style.transform = `translate3d(0, 0, ${curveZ}px) rotateY(${rotateY}deg)`;

        // Alternate subtle drift directions & speeds for cinematic parallax flow
        const dir = c % 2 === 0 ? -1 : 1;
        const speedVariance = 0.72 + ((c * 37) % 10) * 0.06;
        const colOffsetInitial = (c % 3) * (stepY * 0.36);

        const tiles = [];
        for (let r = 0; r < visibleRows; r++) {
          const itemIdx = (c * 5 + r * 3 + (c % 2) * 7) % items.length;
          const item = items[itemIdx];
          const tileEl = createTileElement(item, state.colWidth, state.tileHeight);
          colEl.appendChild(tileEl);

          tiles.push({
            el: tileEl,
            item,
            colIndex: c,
            rowIndex: r,
            baseY: r * stepY,
            y: r * stepY,
            cx: baseX + state.colWidth / 2,
            cy: r * stepY + state.tileHeight / 2,
            // Smooth spring physics for pointer smudge displacement
            dx: 0,
            dy: 0,
            targetDx: 0,
            targetDy: 0,
            skewX: 0,
            skewY: 0,
            blur: 0,
            scale: 1,
            smudgeEnergy: 0,
            focused: false,
            dimmed: false
          });
        }

        wall.appendChild(colEl);
        state.columns.push({
          el: colEl,
          index: c,
          normX,
          curveZ,
          rotateY,
          baseX,
          stepY,
          trackHeight: visibleRows * stepY,
          offset: colOffsetInitial,
          speedFactor: dir * speedVariance,
          tiles
        });
      }
    }

    function createTileElement(item, width, height) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'fg-tile';
      tile.style.width = `${width}px`;
      tile.style.height = `${height}px`;
      tile.style.borderRadius = `${state.borderRadius}px`;
      tile.setAttribute('aria-label', `${item.title} (${item.rating} IMDB) — Click to inspect`);

      const imgMarkup = item.src
        ? `<img src="${escapeAttr(item.src)}" alt="${escapeAttr(item.title)}" loading="eager" decoding="async" draggable="false">`
        : '';

      tile.innerHTML = `
        <div class="fg-tile-inner" style="background: ${escapeAttr(item.gradient)};">
          ${imgMarkup}
          <div class="fg-tile-fallback">
            <span class="fg-tile-fallback-badge">${escapeAttr(item.badge)}</span>
            <span class="fg-tile-fallback-title">${escapeAttr(item.title)}</span>
          </div>
          <div class="fg-tile-sheen"></div>
          <div class="fg-tile-caption">
            <div class="fg-tile-meta">
              <span class="fg-tile-studio">
                <span class="fg-tile-dot" style="background:${escapeAttr(item.badgeColor)};"></span>
                ${escapeAttr(item.badge)}
              </span>
              <span class="fg-tile-rating">★ ${escapeAttr(item.rating)}</span>
            </div>
            <div class="fg-tile-title">${escapeAttr(item.title)}</div>
            <div class="fg-tile-action">
              <span>${escapeAttr(item.year || item.genre)}</span>
              <span class="fg-tile-inspect">Inspect →</span>
            </div>
          </div>
        </div>
      `;

      // Graceful image error fallback
      const img = tile.querySelector('img');
      if (img) {
        img.addEventListener('error', () => {
          img.remove();
          tile.classList.add('fg-no-img');
        });
        img.addEventListener('load', () => {
          tile.classList.add('fg-loaded');
        });
        if (img.complete && img.naturalWidth > 0) {
          tile.classList.add('fg-loaded');
        }
      } else {
        tile.classList.add('fg-no-img');
      }

      // Click opens StreamVault detail modal
      tile.addEventListener('click', (e) => {
        e.stopPropagation();
        if (item.kind === 'franchise' && typeof window.openFranchiseModal === 'function') {
          window.openFranchiseModal(item.id);
        } else if (item.kind === 'series' && typeof window.openSeriesModal === 'function') {
          window.openSeriesModal(item.id);
        }
      });

      // Keyboard focus lifts card cleanly
      tile.addEventListener('focus', () => {
        const ref = findTileRefByEl(tile);
        if (ref) setFocusTile(ref);
      });
      tile.addEventListener('blur', () => {
        if (state.focusedTile && state.focusedTile.el === tile) {
          clearFocus();
        }
      });

      return tile;
    }

    function findTileRefByEl(el) {
      for (const col of state.columns) {
        for (const t of col.tiles) {
          if (t.el === el) return t;
        }
      }
      return null;
    }

    function setFocusTile(tileRef) {
      if (state.focusedTile === tileRef) return;
      clearFocus(false);
      state.focusedTile = tileRef;
      tileRef.focused = true;
      tileRef.el.classList.add('is-focused');
      tileRef.el.closest('.fg-column')?.classList.add('has-focus');
      hero.classList.add('has-focused-tile');
      state.targetDriftScale = 0.06; // graceful near-stop pause
    }

    function clearFocus(instant) {
      if (state.hoverTimer) {
        clearTimeout(state.hoverTimer);
        state.hoverTimer = null;
      }
      if (state.focusedTile) {
        state.focusedTile.focused = false;
        state.focusedTile.el.classList.remove('is-focused');
        state.focusedTile.el.closest('.fg-column')?.classList.remove('has-focus');
        state.focusedTile = null;
      }
      state.hoverCandidate = null;
      hero.classList.remove('has-focused-tile');
      state.targetDriftScale = state.paused ? 0 : 1;
      if (instant) {
        state.driftScale = state.targetDriftScale;
      }
    }

    function hitTestTile(px, py) {
      // Skip if hovering directly over center hero stage or HUD controls
      const el = document.elementFromPoint(px + hero.getBoundingClientRect().left, py + hero.getBoundingClientRect().top);
      if (!el) return null;
      if (el.closest('.fg-center-stage') || el.closest('.fg-controls') || el.closest('.navbar')) {
        return null;
      }
      const tileEl = el.closest('.fg-tile');
      if (!tileEl) return null;
      return findTileRefByEl(tileEl);
    }

    // Spawn a soft liquid smudge ribbon splat along pointer motion
    function spawnSplat(x, y, vx, vy) {
      if (state.smudge <= 0.01) return;
      const speed = Math.hypot(vx, vy);
      if (speed < 2.2) return;
      const strength = Math.min(speed / 28, 1.4) * state.smudge;
      state.splats.push({
        x,
        y,
        vx: vx * 0.22,
        vy: vy * 0.22,
        radius: state.brushSize * (0.45 + strength * 0.45),
        angle: Math.atan2(vy, vx),
        stretch: Math.min(1 + speed / 22, 3.2),
        life: 1,
        decay: 0.022 + Math.random() * 0.012,
        alpha: Math.min(0.16 * strength, 0.22)
      });
      if (state.splats.length > 52) {
        state.splats.shift();
      }
    }

    // Pointer tracking
    function onPointerMove(clientX, clientY) {
      const rect = hero.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const p = state.pointer;

      if (!p.inside) {
        p.prevX = x;
        p.prevY = y;
        p.inside = true;
      }

      const rawVx = x - p.prevX;
      const rawVy = y - p.prevY;
      p.prevX = p.x;
      p.prevY = p.y;
      p.x = x;
      p.y = y;
      p.vx = Math.max(-90, Math.min(90, rawVx));
      p.vy = Math.max(-90, Math.min(90, rawVy));
      p.speed = Math.hypot(p.vx, p.vy);
      p.lastMoveTime = performance.now();
      p.idleMs = 0;

      spawnSplat(x, y, p.vx, p.vy);

      // If pointer moves briskly away, release focused card immediately so smudging feels responsive
      const candidate = hitTestTile(x, y);
      if (p.speed > 14 && state.focusedTile) {
        clearFocus(false);
      } else if (candidate !== state.focusedTile && state.focusedTile) {
        clearFocus(false);
      }

      if (candidate !== state.hoverCandidate) {
        state.hoverCandidate = candidate;
        if (state.hoverTimer) clearTimeout(state.hoverTimer);
        if (candidate && !candidate.focused) {
          state.hoverTimer = setTimeout(() => {
            if (state.hoverCandidate === candidate && state.pointer.inside) {
              setFocusTile(candidate);
            }
          }, state.hoverDelay);
        }
      }
    }

    hero.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      onPointerMove(e.clientX, e.clientY);
    }, { passive: true });

    hero.addEventListener('pointerleave', () => {
      state.pointer.inside = false;
      state.pointer.x = -9999;
      state.pointer.y = -9999;
      clearFocus(false);
    });

    // Clear focus if user enters center content card so clicks work cleanly
    const centerStage = hero.querySelector('.fg-center-stage');
    if (centerStage) {
      centerStage.addEventListener('pointerenter', () => clearFocus(false));
    }

    // Pause animation when scrolled past hero to keep scrolling buttery at 60fps
    if ('IntersectionObserver' in window) {
      const obs = new IntersectionObserver((entries) => {
        state.inView = entries.some(e => e.isIntersecting);
      }, { threshold: 0.02 });
      obs.observe(hero);
    }

    // Controls HUD bindings
    const btnDrift = document.getElementById('fgToggleDrift');
    const btnMono = document.getElementById('fgToggleMono');
    const btnSmudge = document.getElementById('fgToggleSmudge');

    function syncControlLabels() {
      if (btnDrift) {
        btnDrift.classList.toggle('is-active', !state.paused);
        btnDrift.setAttribute('aria-pressed', String(!state.paused));
        btnDrift.innerHTML = state.paused
          ? '<span class="fg-ctrl-dot"></span><span>Drift</span>'
          : '<span class="fg-ctrl-dot"></span><span>Live</span>';
      }
      if (btnMono) {
        btnMono.classList.toggle('is-active', state.grayscale);
        btnMono.setAttribute('aria-pressed', String(state.grayscale));
        btnMono.textContent = state.grayscale ? 'Mono' : 'Color';
      }
      if (btnSmudge) {
        const label = state.smudge === 0 ? 'Smudge Off' : state.smudge >= 1.4 ? 'Smudge Max' : 'Smudge';
        btnSmudge.classList.toggle('is-active', state.smudge > 0);
        btnSmudge.setAttribute('aria-pressed', String(state.smudge > 0));
        btnSmudge.textContent = label;
      }
      hero.classList.toggle('fg-grayscale', state.grayscale);
    }

    if (btnDrift) {
      btnDrift.addEventListener('click', () => {
        state.paused = !state.paused;
        if (!state.focusedTile) {
          state.targetDriftScale = state.paused ? 0 : 1;
        }
        syncControlLabels();
      });
    }

    if (btnMono) {
      btnMono.addEventListener('click', () => {
        state.grayscale = !state.grayscale;
        syncControlLabels();
      });
    }

    if (btnSmudge) {
      btnSmudge.addEventListener('click', () => {
        if (state.smudge === 1.0) state.smudge = 1.65;
        else if (state.smudge > 1.0) state.smudge = 0;
        else state.smudge = 1.0;
        syncControlLabels();
      });
    }

    // Hero CTA bindings
    const heroSurpriseBtn = document.getElementById('heroSurpriseBtn');
    if (heroSurpriseBtn) {
      heroSurpriseBtn.addEventListener('click', () => {
        const realBtn = document.getElementById('surpriseBtn');
        if (realBtn) realBtn.click();
      });
    }

    const heroSearchTrigger = document.getElementById('heroSearchTrigger');
    if (heroSearchTrigger) {
      heroSearchTrigger.addEventListener('click', () => {
        const searchSection = document.getElementById('global-search');
        const input = document.getElementById('globalSearchInput');
        if (searchSection) {
          searchSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        setTimeout(() => input && input.focus(), 420);
      });
    }

    // Render loop
    function render(now) {
      state.rafId = requestAnimationFrame(render);
      if (!state.inView) {
        state.lastFrame = now;
        return;
      }

      const dt = Math.min((now - state.lastFrame) / 1000, 0.05);
      state.lastFrame = now;

      // Smooth pointer velocity decay
      const p = state.pointer;
      p.smoothVx += (p.vx - p.smoothVx) * 0.24;
      p.smoothVy += (p.vy - p.smoothVy) * 0.24;
      p.vx *= 0.84;
      p.vy *= 0.84;
      p.speed = Math.hypot(p.smoothVx, p.smoothVy);
      p.idleMs = p.inside ? now - p.lastMoveTime : 9999;

      // Smooth drift scale (eases cleanly into pause on hover)
      state.driftScale += (state.targetDriftScale - state.driftScale) * Math.min(dt * 6, 1);

      const brushR = state.brushSize;
      const brushRSq = brushR * brushR;
      const smudgeAmt = state.smudge;

      // Update columns & tiles
      for (const col of state.columns) {
        col.offset += state.speed * col.speedFactor * state.driftScale * dt;
        const h = col.trackHeight;
        // Wrap offset into [0, h)
        const normOffset = ((col.offset % h) + h) % h;

        for (const t of col.tiles) {
          // Seamless wrap around viewport with extra top padding
          let y = (t.baseY + normOffset) % h;
          y -= state.tileHeight + state.gap;
          t.y = y;
          t.cy = y + state.tileHeight / 2;

          // Compute pointer smudge influence if not currently focused
          let targetDx = 0;
          let targetDy = 0;
          let targetSkewX = 0;
          let targetSkewY = 0;
          let targetBlur = 0;
          let targetScale = 1;

          if (!t.focused && p.inside && smudgeAmt > 0 && p.speed > 0.6) {
            const diffX = t.cx - p.x;
            const diffY = t.cy - p.y;
            const distSq = diffX * diffX + diffY * diffY;
            if (distSq < brushRSq * 2.4) {
              const dist = Math.sqrt(distSq);
              const falloff = Math.exp(-distSq / (brushRSq * 1.15));
              const drag = falloff * smudgeAmt;
              targetDx = p.smoothVx * drag * 0.72;
              targetDy = p.smoothVy * drag * 0.72;
              // Gentle outward silk-parting ripple
              if (dist > 1) {
                const push = Math.min(p.speed, 32) * drag * 0.28;
                targetDx += (diffX / dist) * push;
                targetDy += (diffY / dist) * push;
              }
              targetSkewX = Math.max(-7, Math.min(7, p.smoothVx * drag * 0.14));
              targetSkewY = Math.max(-5, Math.min(5, p.smoothVy * drag * 0.10));
              targetBlur = Math.min(5.5, p.speed * drag * 0.14);
              targetScale = 1 - Math.min(0.035, p.speed * drag * 0.0012);
            }
          }

          // Smooth spring damping
          const lerp = t.focused ? 0.18 : 0.14;
          t.dx += (targetDx - t.dx) * lerp;
          t.dy += (targetDy - t.dy) * lerp;
          t.skewX += (targetSkewX - t.skewX) * lerp;
          t.skewY += (targetSkewY - t.skewY) * lerp;
          t.blur += (targetBlur - t.blur) * lerp;
          t.scale += (targetScale - t.scale) * lerp;

          const liftZ = t.focused ? state.lift : 0;
          const finalScale = t.focused ? 1.14 : t.scale;

          t.el.style.transform = `translate3d(${t.dx.toFixed(2)}px, ${(y + t.dy).toFixed(2)}px, ${liftZ}px) skew(${t.skewX.toFixed(2)}deg, ${t.skewY.toFixed(2)}deg) scale(${finalScale.toFixed(3)})`;

          if (t.blur > 0.15 && !t.focused) {
            t.el.style.filter = `blur(${t.blur.toFixed(2)}px) saturate(${(1 + t.blur * 0.06).toFixed(2)})`;
          } else {
            t.el.style.filter = '';
          }
        }
      }

      // Draw fluid smudge overlay ribbons on Canvas
      ctx.clearRect(0, 0, state.width, state.height);
      if (state.splats.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        for (let i = state.splats.length - 1; i >= 0; i--) {
          const s = state.splats[i];
          s.x += s.vx;
          s.y += s.vy;
          s.vx *= 0.94;
          s.vy *= 0.94;
          s.life -= s.decay;
          if (s.life <= 0) {
            state.splats.splice(i, 1);
            continue;
          }

          ctx.save();
          ctx.translate(s.x, s.y);
          ctx.rotate(s.angle);
          ctx.scale(s.stretch, 1);

          const r = s.radius * (1.25 - s.life * 0.25);
          const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
          const a = s.alpha * s.life * s.life;
          // Subtle warm champagne + cool silver glass smear
          grad.addColorStop(0, `rgba(244, 240, 228, ${a.toFixed(4)})`);
          grad.addColorStop(0.42, `rgba(230, 197, 117, ${(a * 0.36).toFixed(4)})`);
          grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }
    }

    // Handle responsive resize smoothly
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(buildWall, 140);
    }, { passive: true });

    // Initialize!
    buildWall();
    syncControlLabels();
    state.rafId = requestAnimationFrame(render);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initFlowGallery);
  } else {
    initFlowGallery();
  }
})();
