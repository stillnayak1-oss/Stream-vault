import React from 'react';
import { createRoot } from 'react-dom/client';
import FlexCarousel from './components/FlexCarousel.jsx';
import './island.css';

let root = null;
let mountedContainer = null;
let fallbackCache = new Map();

function supportsWebGL2() {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false });
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_lose_context');
    if (ext) ext.loseContext();
    return true;
  } catch {
    return false;
  }
}

function extractGradientStops(gradientStr) {
  if (!gradientStr) return ['#1a1a24', '#08080c'];
  const matches = gradientStr.match(/#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)/g);
  if (!matches || matches.length === 0) return ['#1a1a24', '#08080c'];
  if (matches.length === 1) return [matches[0], '#08080c'];
  return matches;
}

// Generate crisp local portrait PNG data URL for any series missing posterUrl (zero dummy images)
function buildFallbackPoster(series, studiosMap) {
  const key = `${series.id}:${series.title}`;
  if (fallbackCache.has(key)) return fallbackCache.get(key);

  const W = 600;
  const H = 900;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const stops = extractGradientStops(series.posterGradient);
  const grad = ctx.createLinearGradient(0, 0, W, H);
  stops.forEach((c, idx) => {
    grad.addColorStop(stops.length === 1 ? 0 : idx / (stops.length - 1), c);
  });
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle dark bottom vignette for crisp title contrast
  const vig = ctx.createLinearGradient(0, H * 0.35, 0, H);
  vig.addColorStop(0, 'rgba(0,0,0,0.08)');
  vig.addColorStop(1, 'rgba(0,0,0,0.82)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  // Fine inner border
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, W - 40, H - 40);

  const studios = studiosMap || {};
  const studioName = (studios[series.studio] && studios[series.studio].name) || series.studio || 'SERIES';

  // Studio eyebrow
  ctx.fillStyle = '#ff98a2';
  ctx.font = '600 22px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(studioName.toUpperCase(), 48, H - 230);

  // Wrap title cleanly
  ctx.fillStyle = '#efefef';
  ctx.font = '700 54px system-ui, -apple-system, sans-serif';
  const words = String(series.title || '').split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > W - 96 && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  lines.slice(0, 4).forEach((ln, idx) => {
    ctx.fillText(ln, 48, H - 165 + idx * 62);
  });

  // Rating / Year footer
  ctx.fillStyle = 'rgba(239,239,239,0.72)';
  ctx.font = '500 22px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(`★ ${series.rating}  ·  ${series.year || ''}`, 48, H - 56);

  const url = canvas.toDataURL('image/png');
  fallbackCache.set(key, url);
  return url;
}

function mapSeriesToItems(seriesList, studiosMap) {
  const studios = studiosMap || {};
  return seriesList.map((series) => {
    const studioName = (studios[series.studio] && studios[series.studio].name) || series.studio || '';
    const src = series.posterUrl || buildFallbackPoster(series, studios);
    return {
      id: series.id,
      src,
      alt: `${series.title} (${series.year}) — ${studioName}, IMDB ${series.rating}`,
      title: series.title,
      subtitle: `${studioName} · ★ ${series.rating} · ${series.year}`,
      url: `#series-${series.id}`
    };
  });
}

class CarouselErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(err) {
    console.warn('FlexCarousel unavailable, falling back to grid:', err);
    if (typeof this.props.onFallback === 'function') {
      this.props.onFallback();
    }
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

function SeriesFlexIsland({ seriesList, studiosMap, onFallback }) {
  const items = mapSeriesToItems(seriesList, studiosMap);
  const carouselKey = items.map((i) => i.id).join(',');

  return (
    <div className="flex-carousel-root">
      <CarouselErrorBoundary onFallback={onFallback}>
        <FlexCarousel
          key={carouselKey}
          items={items}
          preset="liquid"
          intro="rise"
          fit="portrait"
          cardHeight={0.5}
          gap={12}
          radius={12}
          squeeze={0.2}
          liquid={0}
          followCursor={false}
          autoplay={false}
          interval={4}
          captions={true}
          captureWheel={false}
          focusOnClick={false}
          onSelect={(_index, item) => {
            if (item && item.id != null && typeof window.openSeriesModal === 'function') {
              window.openSeriesModal(item.id);
            }
          }}
        />
      </CarouselErrorBoundary>
      <div className="flex-carousel-hint" aria-hidden="true">
        Drag · Swipe · ← → Keys · Click to Inspect
      </div>
    </div>
  );
}

const api = {
  isSupported: supportsWebGL2,

  render(container, seriesList, studiosMap, onFallback) {
    if (!container || !supportsWebGL2()) return false;
    if (!Array.isArray(seriesList) || seriesList.length === 0) {
      api.unmount();
      return false;
    }

    if (mountedContainer !== container) {
      api.unmount();
      container.innerHTML = '';
      mountedContainer = container;
      root = createRoot(container);
    }

    container.classList.add('is-flex-carousel');
    root.render(<SeriesFlexIsland seriesList={seriesList} studiosMap={studiosMap} onFallback={onFallback} />);
    return true;
  },

  unmount() {
    if (root) {
      try {
        root.unmount();
      } catch {
        // ignore unmount errors
      }
      root = null;
    }
    if (mountedContainer) {
      mountedContainer.classList.remove('is-flex-carousel');
      mountedContainer = null;
    }
  }
};

export default api;
