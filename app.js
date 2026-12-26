// ============================================
//  STREAMVAULT — Application Logic
//  Rendering, Filtering, Sorting, Interactions
// ============================================

(function () {
  'use strict';

  // Load the episodes database dynamically to keep app.js lightweight
  const script = document.createElement('script');
  script.src = 'episodes_data.js';
  document.head.appendChild(script);

  // ── State ──
  let currentStudioFilter = 'all';
  let currentSortBy = 'rating';
  let currentRegionFilter = 'all';
  let currentSearchQuery = '';
  let currentTab = 'series';
  let currentSuggestions = [];
  let activeSuggestionIndex = -1;
  let aiChatHistory = [
    { role: 'assistant', content: "Hi! Tell me what you're in the mood for — genre, mood, length, similar shows you love — and I'll find the perfect match from StreamVault's catalogue." }
  ];

  // ── DOM Refs ──
  const seriesGrid = document.getElementById('seriesGrid');
  const franchiseGrid = document.getElementById('franchiseGrid');
  const regionGrid = document.getElementById('regionGrid');
  const sentimentGrid = document.getElementById('sentimentGrid');
  const awardsTableBody = document.getElementById('awardsTableBody');
  const globalSearchInput = document.getElementById('globalSearchInput');
  const clearSearchBtn = document.getElementById('clearSearchBtn');
  const searchSuggestions = document.getElementById('searchSuggestions');
  const globalSearchSummary = document.getElementById('globalSearchSummary');
  const filterToggleBtn = document.getElementById('filterToggleBtn');
  const globalSearchFilters = document.getElementById('globalSearchFilters');
  const searchFilterType = document.getElementById('searchFilterType');
  const searchFilterGenre = document.getElementById('searchFilterGenre');
  const searchFilterRating = document.getElementById('searchFilterRating');
  const searchFilterAwards = document.getElementById('searchFilterAwards');
  const ratingValue = document.getElementById('ratingValue'); // may be null now
  const sortSelect = document.getElementById('sortSelect');
  const resultCount = document.getElementById('resultCount');

  const aiFab = document.getElementById('aiFab');
  const aiChatPanel = document.getElementById('aiChatPanel');
  const aiChatClose = document.getElementById('aiChatClose');
  const aiChatMessages = document.getElementById('aiChatMessages');
  const aiChatInput = document.getElementById('aiChatInput');
  const aiChatSend = document.getElementById('aiChatSend');

  const shortcutsOverlay = document.getElementById('shortcutsOverlay');
  const shortcutsClose = document.getElementById('shortcutsClose');

  // ── Initialize ──
  function init() {
    restoreStateFromURL(); // FIRST — before any render
    showSkeletonCards(8); // Show skeletons instantly

    // Real renders after skeletons (with a tiny timeout to ensure smooth shimmer transition)
    setTimeout(() => {
      renderStudioOverview();
      renderSearchViews(); // replaces skeleton cards
      renderRegionalCards();
      renderSentimentCards();
      renderAwardsTable();
      renderWatchlist(); // Feature 4 compatibility
      renderAnalyticsCharts(); // Feature 5
      initCustomDropdowns();
      animateHeroNumbers();
      initScrollObserver();
      bindEvents(); // Register all event bindings
      initAIChat(); // Feature 7
      initKeyboardShortcuts(); // Feature 10
      document.body.classList.remove('preload');
    }, 150);
  }

  // ── Event Bindings ──
  function bindEvents() {
    // Studio filter buttons
    document.querySelectorAll('[data-studio-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-studio-filter]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentStudioFilter = btn.dataset.studioFilter;
        renderSearchViews();
        renderSentimentCards();
        syncStateToURL();
      });
    });

    // Region filter buttons
    document.querySelectorAll('[data-region-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-region-filter]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentRegionFilter = btn.dataset.regionFilter;
        renderSearchViews();
        syncStateToURL();
      });
    });

    // Sort select
    if (sortSelect) {
      sortSelect.addEventListener('change', () => {
        currentSortBy = sortSelect.value;
        renderSearchViews();
        renderAwardsTable();
        syncStateToURL();
      });
    }

    // Global Search & Filters
    if (filterToggleBtn) {
      filterToggleBtn.addEventListener('click', () => {
        globalSearchFilters.classList.toggle('active');
      });
    }
    
    const triggerSearch = () => {
      currentSearchQuery = normalizeSearchValue(globalSearchInput ? globalSearchInput.value : '');

      updateClearSearchButton();
      renderSearchSuggestions();
      renderSearchViews();
      syncStateToURL();
    };

    if (globalSearchInput) {
      let searchTimeout;
      globalSearchInput.addEventListener('input', () => {
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(triggerSearch, 200);
      });
      globalSearchInput.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          moveActiveSuggestion(1);
          return;
        }

        if (e.key === 'ArrowUp') {
          e.preventDefault();
          moveActiveSuggestion(-1);
          return;
        }

        if (e.key === 'Escape') {
          hideSearchSuggestions();
          return;
        }

        if (e.key === 'Enter') {
          clearTimeout(searchTimeout);
          if (activeSuggestionIndex >= 0 && currentSuggestions[activeSuggestionIndex]) {
            selectSuggestion(currentSuggestions[activeSuggestionIndex]);
          } else {
            triggerSearch();
            hideSearchSuggestions();
            scrollToSearchResults();
          }
        }
      });
    }

    if (clearSearchBtn && globalSearchInput) {
      clearSearchBtn.addEventListener('click', () => {
        globalSearchInput.value = '';
        triggerSearch();
        hideSearchSuggestions();
        globalSearchInput.focus();
      });
    }

    if (searchSuggestions) {
      searchSuggestions.addEventListener('mousedown', (e) => {
        e.preventDefault();
      });

      searchSuggestions.addEventListener('click', (e) => {
        const item = e.target.closest('[data-suggestion-index]');
        if (!item) return;
        selectSuggestion(currentSuggestions[parseInt(item.dataset.suggestionIndex, 10)]);
      });
    }

    [searchFilterType, searchFilterGenre, searchFilterAwards, searchFilterRating].forEach(el => {
      if (el) {
        el.addEventListener('change', () => {
          renderSearchViews();
          renderGlobalSearchSummary();
          renderSearchSuggestions();
          syncStateToURL();
        });
      }
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.global-search-container')) {
        hideSearchSuggestions();
      }
    });

    // Tab buttons
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        currentTab = tab;
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        document.querySelectorAll('.tab-content').forEach(tc => tc.classList.remove('active'));
        const tc = document.getElementById(`tab-${tab}`);
        if (tc) tc.classList.add('active');
        syncStateToURL();
      });
    });

    // Navbar scroll effect
    window.addEventListener('scroll', () => {
      const navbar = document.querySelector('.navbar');
      if (navbar) {
        if (window.scrollY > 50) {
          navbar.classList.add('scrolled');
        } else {
          navbar.classList.remove('scrolled');
        }
      }
    });

    // Smooth scroll for nav links (defers to motion-ui smooth scroll engine when active)
    document.querySelectorAll('.nav-links a[href^="#"]').forEach(link => {
      link.addEventListener('click', (e) => {
        if (typeof window.svSmoothScrollTo === 'function') return;
        e.preventDefault();
        const target = document.querySelector(link.getAttribute('href'));
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

    // Navbar ScrollSpy
    const sections = document.querySelectorAll('section[id]');
    const navLinksList = document.querySelectorAll('.nav-links a[href^="#"]');
    
    window.addEventListener('scroll', () => {
      let current = '';
      
      if (window.scrollY < Math.max(300, window.innerHeight * 0.55)) {
        current = 'home';
      } else {
        sections.forEach(section => {
          const id = section.getAttribute('id');
          const hasNavLink = Array.from(navLinksList).some(link => link.getAttribute('href') === `#${id}`);
          if (!hasNavLink) return;

          const sectionTop = section.offsetTop;
          if (window.scrollY >= sectionTop - 150) {
            current = id;
          }
        });
      }

      if (current) {
        navLinksList.forEach(link => {
          link.classList.remove('active');
          if (link.getAttribute('href') === `#${current}`) {
            link.classList.add('active');
          }
        });
      }
    });

    // Clicking a series card opens detail modal
    if (seriesGrid) {
      seriesGrid.addEventListener('click', (e) => {
        const card = e.target.closest('.series-card');
        if (card && card.dataset.id) {
          openSeriesModal(parseInt(card.dataset.id, 10));
        }
      });
    }

    // Modal backdrop click or close button
    document.getElementById('seriesModalClose')?.addEventListener('click', closeSeriesModal);
    document.getElementById('seriesModalBackdrop')?.addEventListener('click', (e) => {
      if (e.target === document.getElementById('seriesModalBackdrop')) {
        closeSeriesModal();
      }
    });

    // Clicking a franchise card opens the movie detail modal
    if (franchiseGrid) {
      franchiseGrid.addEventListener('click', (e) => {
        const card = e.target.closest('.franchise-card');
        if (card && card.dataset.franchiseId) {
          openFranchiseModal(card.dataset.franchiseId);
        }
      });
    }

    // Export CSV Button click
    const exportCsvBtn = document.getElementById('exportCsvBtn');
    if (exportCsvBtn) {
      exportCsvBtn.addEventListener('click', exportToCSV);
    }

    // Surprise Me Button click
    const surpriseBtn = document.getElementById('surpriseBtn');
    if (surpriseBtn) {
      surpriseBtn.addEventListener('click', surpriseMe);
    }

    // Hamburger Mobile Menu toggle
    const hamburgerBtn = document.getElementById('hamburgerBtn');
    const navLinks = document.querySelector('.nav-links');
    if (hamburgerBtn && navLinks) {
      hamburgerBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = hamburgerBtn.classList.toggle('open');
        hamburgerBtn.setAttribute('aria-expanded', isOpen);
        navLinks.classList.toggle('mobile-open', isOpen);
      });
      
      // Close mobile menu on clicking any link
      navLinks.querySelectorAll('a').forEach(link => {
        link.addEventListener('click', () => {
          hamburgerBtn.classList.remove('open');
          hamburgerBtn.setAttribute('aria-expanded', 'false');
          navLinks.classList.remove('mobile-open');
        });
      });

      // Close mobile menu on clicking outside
      document.addEventListener('click', (e) => {
        if (!hamburgerBtn.contains(e.target) && !navLinks.contains(e.target)) {
          hamburgerBtn.classList.remove('open');
          hamburgerBtn.setAttribute('aria-expanded', 'false');
          navLinks.classList.remove('mobile-open');
        }
      });
    }

    // Browser back/forward navigation
    window.addEventListener('popstate', () => {
      restoreStateFromURL();
      renderSearchViews();
      renderSentimentCards();
      renderAwardsTable();
    });
  }

  // ── Filter & Sort Logic ──
  function getFilterValue(el, fallback = 'all') {
    const value = el ? el.value : fallback;
    return value;
  }


  function normalizeSearchValue(value) {
    return String(value || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function getSearchTokens() {
    return currentSearchQuery.split(' ').filter(Boolean);
  }

  function matchesSearchText(...values) {
    const tokens = getSearchTokens();
    if (tokens.length === 0) return true;

    const searchableText = normalizeSearchValue(values.filter(Boolean).join(' '));
    return tokens.every(token => searchableText.includes(token));
  }

  function escapeHTML(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function makeSuggestion(label, type, meta, value, targetId, searchText) {
    return {
      label,
      type,
      meta,
      value: value || label,
      targetId,
      searchText: `${label} ${getAcronym(label)} ${type} ${meta || ''} ${searchText || ''}`,
    };
  }

  function getAcronym(value) {
    const skipWords = new Set(['a', 'an', 'and', 'of', 'the']);
    const words = normalizeSearchValue(value).split(' ').filter(Boolean);
    const fullAcronym = words
      .map(word => word.charAt(0))
      .join('');
    const shortAcronym = words
      .filter(word => !skipWords.has(word))
      .map(word => word.charAt(0))
      .join('');

    return `${fullAcronym} ${shortAcronym}`;
  }

  function buildSuggestionPool() {
    const suggestions = [];
    const seen = new Set();

    function addSuggestion(suggestion) {
      const key = normalizeSearchValue(`${suggestion.type} ${suggestion.label}`);
      if (seen.has(key)) return;
      seen.add(key);
      suggestions.push(suggestion);
    }

    TV_SERIES.forEach(series => {
      const studio = STUDIOS[series.studio];
      const awards = (series.awards || []).map(a => `${a.type} ${a.label}`).join(' ');

      addSuggestion(makeSuggestion(
        series.title,
        'TV Series',
        `${studio ? studio.name : series.studio} - ${series.genre} - ${series.rating}`,
        series.title,
        'series',
        `${series.year} ${series.region} ${series.description} ${awards}`
      ));
    });

    MOVIE_FRANCHISES.forEach(franchise => {
      addSuggestion(makeSuggestion(
        franchise.name,
        'Franchise',
        `${franchise.studio} - ${franchise.genre} - ${franchise.avgRating}`,
        franchise.name,
        'franchises',
        `${franchise.era} ${franchise.publicReception} ${franchise.totalOscars} ${franchise.films.map(f => f.title).join(' ')}`
      ));

      franchise.films.forEach(film => {
        addSuggestion(makeSuggestion(
          film.title,
          'Movie',
          `${franchise.name} - ${film.year} - ${film.rating}`,
          film.title,
          'franchises',
          `${franchise.genre} ${franchise.studio}`
        ));
      });
    });

    Object.entries(STUDIOS).forEach(([key, studio]) => {
      addSuggestion(makeSuggestion(
        studio.name,
        'Studio',
        `${TV_SERIES.filter(series => series.studio === key).length} tracked series`,
        studio.name,
        'series',
        key
      ));
    });

    const genres = new Set();
    [...TV_SERIES.map(series => series.genre), ...MOVIE_FRANCHISES.map(franchise => franchise.genre || '')]
      .join(',')
      .split(',')
      .map(genre => genre.trim())
      .filter(Boolean)
      .forEach(genre => genres.add(genre));

    genres.forEach(genre => {
      addSuggestion(makeSuggestion(genre, 'Genre', 'Search by genre', genre, 'series'));
    });

    const awards = new Set();
    TV_SERIES.forEach(series => {
      (series.awards || []).forEach(award => {
        awards.add(award.type.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' '));
      });
    });

    awards.forEach(award => {
      addSuggestion(makeSuggestion(award, 'Award', 'Search award-winning titles', award, 'series'));
    });

    return suggestions;
  }

  function scoreSuggestion(suggestion, query) {
    const normalizedLabel = normalizeSearchValue(suggestion.label);
    const normalizedType = normalizeSearchValue(suggestion.type);
    const normalizedText = normalizeSearchValue(suggestion.searchText);
    const tokens = query.split(' ').filter(Boolean);

    if (tokens.length === 0 || !tokens.every(token => normalizedText.includes(token))) {
      return 0;
    }

    let score = 10;
    if (normalizedLabel === query) score += 120;
    if (normalizedLabel.startsWith(query)) score += 80;
    if (normalizedLabel.split(' ').some(word => word.startsWith(query))) score += 50;
    if (normalizedType.includes(query)) score += 20;

    tokens.forEach(token => {
      if (normalizedLabel.includes(token)) score += 15;
    });

    return score;
  }

  function getSearchSuggestions(query) {
    if (!query) return [];

    return buildSuggestionPool()
      .map(suggestion => ({ ...suggestion, score: scoreSuggestion(suggestion, query) }))
      .filter(suggestion => suggestion.score > 0)
      .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label))
      .slice(0, 8);
  }

  function renderSearchSuggestions() {
    if (!searchSuggestions) return;

    currentSuggestions = getSearchSuggestions(currentSearchQuery);
    activeSuggestionIndex = -1;

    if (currentSuggestions.length === 0) {
      hideSearchSuggestions();
      return;
    }

    searchSuggestions.hidden = false;
    searchSuggestions.innerHTML = currentSuggestions.map((suggestion, index) => `
      <button class="search-suggestion" type="button" role="option" aria-selected="false" data-suggestion-index="${index}">
        <span class="search-suggestion-main">
          <span class="search-suggestion-title">${escapeHTML(suggestion.label)}</span>
          <span class="search-suggestion-meta">${escapeHTML(suggestion.meta)}</span>
        </span>
        <span class="search-suggestion-type">${escapeHTML(suggestion.type)}</span>
      </button>
    `).join('');
  }

  function hideSearchSuggestions() {
    currentSuggestions = [];
    activeSuggestionIndex = -1;
    if (!searchSuggestions) return;
    searchSuggestions.hidden = true;
    searchSuggestions.innerHTML = '';
  }

  function moveActiveSuggestion(direction) {
    if (!searchSuggestions || currentSuggestions.length === 0) return;

    activeSuggestionIndex += direction;
    if (activeSuggestionIndex < 0) activeSuggestionIndex = currentSuggestions.length - 1;
    if (activeSuggestionIndex >= currentSuggestions.length) activeSuggestionIndex = 0;

    searchSuggestions.querySelectorAll('.search-suggestion').forEach((item, index) => {
      const isActive = index === activeSuggestionIndex;
      item.classList.toggle('active', isActive);
      item.setAttribute('aria-selected', isActive ? 'true' : 'false');
      if (isActive) item.scrollIntoView({ block: 'nearest' });
    });
  }

  function selectSuggestion(suggestion) {
    if (!suggestion || !globalSearchInput) return;

    globalSearchInput.value = suggestion.value;
    currentSearchQuery = normalizeSearchValue(suggestion.value);
    updateClearSearchButton();
    hideSearchSuggestions();
    renderSearchViews();

    const target = document.getElementById(suggestion.targetId);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function seriesMatchesSearch(series) {
    const studio = STUDIOS[series.studio];
    const awardText = (series.awards || []).map(a => `${a.type} ${a.label}`).join(' ');

    return matchesSearchText(
      series.title,
      getAcronym(series.title),
      series.genre,
      series.studio,
      studio && studio.name,
      series.year,
      series.region,
      series.description,
      series.publicQuote,
      awardText,
      series.rating,
      series.metascore
    );
  }

  function franchiseMatchesSearch(franchise) {
    const filmText = franchise.films
      .map(film => `${film.title} ${getAcronym(film.title)} ${film.year} ${film.rating} ${film.oscars}`)
      .join(' ');

    return matchesSearchText(
      franchise.name,
      getAcronym(franchise.name),
      franchise.genre,
      franchise.studio,
      franchise.era,
      franchise.publicReception,
      franchise.totalGross,
      franchise.totalOscars,
      filmText
    );
  }

  function filtersAreActive() {
    return currentStudioFilter !== 'all' ||
      currentRegionFilter !== 'all' ||
      getFilterValue(searchFilterType) !== 'all' ||
      getFilterValue(searchFilterGenre) !== 'all' ||
      getFilterValue(searchFilterAwards) !== 'all' ||
      getFilterValue(searchFilterRating, '5') !== '5';
  }

  function updateClearSearchButton() {
    if (!clearSearchBtn) return;
    clearSearchBtn.hidden = currentSearchQuery.length === 0;
  }

  function renderSearchViews() {
    renderSeriesCards();
    renderFranchiseCards();
    renderGlobalSearchSummary();
  }

  function renderGlobalSearchSummary() {
    if (!globalSearchSummary) return;

    if (!currentSearchQuery && !filtersAreActive()) {
      globalSearchSummary.hidden = true;
      globalSearchSummary.textContent = '';
      return;
    }

    const seriesCount = getFilteredSeries().length;
    const franchiseCount = getFilteredFranchises().length;
    const queryText = globalSearchInput ? globalSearchInput.value.trim() : '';
    const seriesLabel = `${seriesCount} series`;
    const franchiseLabel = `${franchiseCount} franchise${franchiseCount === 1 ? '' : 's'}`;
    const suffix = queryText ? ` for "${queryText}"` : '';

    globalSearchSummary.hidden = false;
    globalSearchSummary.textContent = `Showing ${seriesLabel} and ${franchiseLabel}${suffix}.`;
  }

  function scrollToSearchResults() {
    const seriesCount = getFilteredSeries().length;
    const franchiseCount = getFilteredFranchises().length;
    const targetId = seriesCount > 0 ? 'series' : (franchiseCount > 0 ? 'franchises' : 'global-search');
    const target = document.getElementById(targetId);

    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function seriesMatchesType(series) {
    const selectedType = getFilterValue(searchFilterType);
    if (selectedType === 'all' || selectedType === 'series') return true;
    if (selectedType === 'limited-series') return series.seasons === 1;
    if (selectedType === 'animated-series') return series.genre.toLowerCase().includes('animation');
    if (selectedType === 'documentary') return series.genre.toLowerCase().includes('documentary');
    return false;
  }

  function franchiseMatchesType() {
    const selectedType = getFilterValue(searchFilterType);
    return selectedType === 'all' || selectedType === 'movie' || selectedType === 'franchise';
  }

  function matchesAwardFilter(awards, awardType) {
    if (awardType === 'all') return true;
    if (awardType === 'award-winning') return awards.length > 0;
    if (awardType === 'no-awards') return awards.length === 0;
    return awards.some(a => a.type.toLowerCase() === awardType);
  }

  function getFilteredSeries() {
    let filtered = [...TV_SERIES];

    // Studio filter
    if (currentStudioFilter !== 'all') {
      filtered = filtered.filter(s => s.studio === currentStudioFilter);
    }

    // Region filter
    if (currentRegionFilter !== 'all') {
      filtered = filtered.filter(s => s.region.toLowerCase() === currentRegionFilter.toLowerCase());
    }

    // Global filters
    filtered = filtered.filter(seriesMatchesType);

    if (searchFilterGenre && searchFilterGenre.value !== 'all') {
      filtered = filtered.filter(s => {
        const genres = s.genre.toLowerCase().split(',').map(g => g.trim());
        return genres.some(genre => genre.includes(searchFilterGenre.value));
      });

    }

    if (searchFilterRating) {
      const rating = parseFloat(searchFilterRating.value);
      filtered = filtered.filter(s => s.rating >= rating);
    }


    if (searchFilterAwards && searchFilterAwards.value !== 'all') {
      const targetAward = searchFilterAwards.value.toLowerCase();
      filtered = filtered.filter(s => matchesAwardFilter(s.awards || [], targetAward));
    }


    // Search
    if (currentSearchQuery) {
      filtered = filtered.filter(seriesMatchesSearch);
    }


    // Sort
    switch (currentSortBy) {
      case 'rating':
        filtered.sort((a, b) => b.rating - a.rating);
        break;
      case 'votes':
        filtered.sort((a, b) => parseVotes(b.votes) - parseVotes(a.votes));
        break;
      case 'awards':
        filtered.sort((a, b) => b.awards.length - a.awards.length);
        break;
      case 'sentiment':
        filtered.sort((a, b) => b.sentiment.positive - a.sentiment.positive);
        break;
      case 'name':
        filtered.sort((a, b) => a.title.localeCompare(b.title));
        break;
      case 'year':
        filtered.sort((a, b) => {
          const yearA = parseInt(a.year);
          const yearB = parseInt(b.year);
          return yearB - yearA;
        });
        break;
    }

    return filtered;

  }

  function parseVotes(voteStr) {
    const clean = voteStr.replace(/[^0-9.KMB]/gi, '');
    if (clean.includes('M')) return parseFloat(clean) * 1000000;
    if (clean.includes('K')) return parseFloat(clean) * 1000;
    if (clean.includes('B')) return parseFloat(clean) * 1000000000;
    return parseInt(clean) || 0;
  }

  // ── Render: Studio Overview ──
  function renderStudioOverview() {
    const container = document.getElementById('studioOverview');
    if (!container) return;

    const studioStats = {};
    TV_SERIES.forEach(s => {
      if (!studioStats[s.studio]) {
        studioStats[s.studio] = { count: 0, totalRating: 0, totalAwards: 0 };
      }
      studioStats[s.studio].count++;
      studioStats[s.studio].totalRating += s.rating;
      studioStats[s.studio].totalAwards += s.awards.length;
    });

    let html = '';
    Object.entries(STUDIOS).forEach(([key, studio]) => {
      const stats = studioStats[key];
      if (!stats) return;
      const avgRating = (stats.totalRating / stats.count).toFixed(1);
      const isActive = currentStudioFilter === key;

      html += `
        <button
          class="studio-stat-card"
          type="button"
          data-studio-card="${key}"
          aria-pressed="${isActive ? 'true' : 'false'}"
          style="--studio-color: ${studio.color}"
        >
          <div style="position:absolute;top:0;left:0;right:0;height:3px;background:${studio.color};"></div>

          <div class="studio-logo-wrap">
            ${studio.logoUrl
              ? `<img src="${studio.logoUrl}" alt="${studio.name} logo" class="studio-logo-img studio-logo-${key}" loading="lazy" decoding="async" />`
              : `<span class="studio-emoji">${studio.emoji}</span>`}
          </div>
          <div class="studio-name">${studio.name}</div>
          <div class="studio-count">${stats.count} title${stats.count > 1 ? 's' : ''} tracked</div>
          <div class="studio-avg-rating">★ ${avgRating}</div>
        </button>
      `;
    });

    container.innerHTML = html;

    // Click to filter results
    container.querySelectorAll('[data-studio-card]').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.studioCard;
        currentStudioFilter = key;

        // Visually mark this studio card
        container.querySelectorAll('[data-studio-card]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        // Re-render views based on studio filter
        renderSearchViews();
        renderSentimentCards();
        renderAwardsTable();

        // Scroll to results smoothly via Lenis when available
        const target = document.getElementById('series');
        if (target && typeof window.lenis !== 'undefined' && window.lenis) {
          window.lenis.scrollTo(target, { offset: -72, duration: 0.8 });
        } else if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });
  }

  // ── Render: Series Cards ──

  function renderOriginalSeriesGrid(filtered) {
    if (!seriesGrid) return;
    if (window.StreamVaultFlexCarousel && typeof window.StreamVaultFlexCarousel.unmount === 'function') {
      window.StreamVaultFlexCarousel.unmount();
    }
    let html = '';
    filtered.forEach((series, i) => {
      const studio = STUDIOS[series.studio];
      const posterHTML = series.posterUrl 
        ? `<img src="${series.posterUrl}" alt="${series.title}" class="poster-image" style="width: 100%; height: 100%; object-fit: cover; position: absolute; top: 0; left: 0; border-radius: var(--radius-md) var(--radius-md) 0 0;" />`
        : `<div class="poster-gradient" style="background: ${series.posterGradient};"></div><div class="poster-text">${series.title}</div>`;

      html += `
        <div class="series-card" data-id="${series.id}" style="animation-delay: ${i * 0.05}s; cursor: pointer;">
          <div class="series-card-poster">
            ${posterHTML}
            <div class="card-studio-badge card-studio-badge-logo" style="border-color: ${studio.color};">
              ${studio.logoUrl ? `<img src="${studio.logoUrl}" alt="${studio.name}" class="badge-studio-logo" />` : studio.name}
            </div>
            <div class="card-rating-badge">
              <span class="star">⭐</span> ${series.rating}
            </div>
            <div class="card-region-badge">📍 ${series.region}</div>
          </div>
          <div class="series-card-body">
            <div class="card-title">${series.title}</div>
            <div class="card-meta">
              <span>${series.year}</span>
              <span class="card-meta-sep"></span>
              <span>${series.seasons} Season${series.seasons > 1 ? 's' : ''}</span>
              <span class="card-meta-sep"></span>
              <span>${series.genre}</span>
            </div>
            <div class="card-description">${series.description}</div>
            ${renderAwardPills(series.awards)}
            <div class="card-stats">
              <div class="card-stat-item">
                <div class="card-stat-value">${series.votes}</div>
                <div class="card-stat-label">Votes</div>
              </div>
              <div class="card-stat-item">
                <div class="card-stat-value">${series.metascore}</div>
                <div class="card-stat-label">Metascore</div>
              </div>
              <div class="card-stat-item">
                <div class="card-stat-value" style="color: ${getSentimentColor(series.sentiment.positive)};">${series.sentiment.positive}%</div>
                <div class="card-stat-label">Positive</div>
              </div>
            </div>
          </div>
        </div>
      `;
    });
    seriesGrid.innerHTML = html;
  }

  function renderSeriesCards() {
    if (!seriesGrid) return;
    const filtered = getFilteredSeries();

    if (resultCount) {
      resultCount.textContent = `${filtered.length} title${filtered.length !== 1 ? 's' : ''} found`;
    }

    if (filtered.length === 0) {
      if (window.StreamVaultFlexCarousel && typeof window.StreamVaultFlexCarousel.unmount === 'function') {
        window.StreamVaultFlexCarousel.unmount();
      }
      seriesGrid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <div class="empty-state-icon">🎬</div>
          <div class="empty-state-text">No series match your filters</div>
        </div>
      `;
      return;
    }

    // Mount official React Bits FlexCarousel island if WebGL2 is supported
    if (
      window.StreamVaultFlexCarousel &&
      typeof window.StreamVaultFlexCarousel.render === 'function'
    ) {
      const mounted = window.StreamVaultFlexCarousel.render(
        seriesGrid,
        filtered,
        STUDIOS,
        () => renderOriginalSeriesGrid(filtered)
      );
      if (mounted) return;
    }

    // Automatic fallback to the original DOM grid when WebGL2 is unavailable
    renderOriginalSeriesGrid(filtered);
  }

  function renderAwardPills(awards) {
    if (!awards || awards.length === 0) return '<div class="card-awards"><span style="font-size:0.72rem;color:var(--text-tertiary);">No major awards</span></div>';
    let html = '<div class="card-awards">';
    awards.forEach(a => {
      html += `<span class="award-pill ${a.type}">🏆 ${a.label}</span>`;
    });
    html += '</div>';
    return html;
  }

  function getSentimentColor(positive) {
    if (positive >= 90) return 'var(--accent-emerald)';
    if (positive >= 75) return 'var(--accent-amber)';
    return 'var(--accent-rose)';
  }

  function getFilteredFranchises() {
    let filtered = [...MOVIE_FRANCHISES];
    
    if (!franchiseMatchesType()) {
      return [];
    }

    if (searchFilterGenre && searchFilterGenre.value !== 'all') {
      filtered = filtered.filter(f => (f.genre || '').toLowerCase().includes(searchFilterGenre.value));
    }

    if (searchFilterRating) {
      const rating = parseFloat(searchFilterRating.value);
      filtered = filtered.filter(f => f.avgRating >= rating);
    }

    if (searchFilterAwards && searchFilterAwards.value !== 'all') {
      const targetAward = searchFilterAwards.value.toLowerCase();
      if (targetAward === 'award-winning') {
        filtered = filtered.filter(f => f.totalOscars > 0);
      } else if (targetAward === 'no-awards') {
        filtered = filtered.filter(f => f.totalOscars === 0);
      } else if (targetAward === 'oscar') {
        filtered = filtered.filter(f => f.totalOscars > 0);
      } else {
        // Movies in franchises generally just have Oscars in our data
        return [];
      }
    }

    if (currentSearchQuery) {
      filtered = filtered.filter(franchiseMatchesSearch);
    }

    return filtered;
  }

  // ── Render: Franchise Cards ──
  function renderFranchiseCards() {
    if (!franchiseGrid) return;

    const filtered = getFilteredFranchises();
    
    if (filtered.length === 0) {
      franchiseGrid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <div class="empty-state-icon">🍿</div>
          <div class="empty-state-text">No franchises match your filters</div>
        </div>
      `;
      return;
    }

    let html = '';
    filtered.forEach(franchise => {
      const iconHTML = franchise.posterUrl
        ? `<img src="${franchise.posterUrl}" alt="${franchise.name}" class="franchise-poster" style="width: 60px; height: 90px; object-fit: cover; border-radius: var(--radius-sm); box-shadow: var(--shadow-sm);" />`
        : `<span class="franchise-icon">${franchise.icon}</span>`;

      html += `
        <div class="franchise-card" data-franchise-id="${franchise.id}" style="cursor: pointer;">
          <div class="franchise-card-top">
            <div>
              ${iconHTML}
            </div>
            <div style="text-align:right;">
              <div class="franchise-rating-big">${franchise.avgRating}</div>
              <div class="franchise-rating-label">Avg IMDB</div>
            </div>
          </div>
          <div class="franchise-name">${franchise.name}</div>
          <div class="franchise-meta">${franchise.studio} · ${franchise.era} · ${franchise.publicReception}</div>
          <ul class="franchise-films">
            ${franchise.films.map(f => `
              <li class="franchise-film-item">
                <span class="franchise-film-name">${f.title} (${f.year})</span>
                <span class="franchise-film-rating">★ ${f.rating}</span>
              </li>
            `).join('')}
          </ul>
          <div class="franchise-stats">
            <div class="franchise-stat">
              <div class="franchise-stat-val" style="color: var(--rating-gold);">${franchise.totalOscars}</div>
              <div class="franchise-stat-lbl">Oscars</div>
            </div>
            <div class="franchise-stat">
              <div class="franchise-stat-val">${franchise.totalGross}</div>
              <div class="franchise-stat-lbl">Box Office</div>
            </div>
            <div class="franchise-stat">
              <div class="franchise-stat-val">${franchise.films.length}</div>
              <div class="franchise-stat-lbl">Films</div>
            </div>
          </div>
        </div>
      `;
    });
    franchiseGrid.innerHTML = html;
  }

  // ── Render: Region Cards ──
  function renderRegionalCards() {
    if (!regionGrid) return;

    let html = '';
    REGIONAL_DATA.forEach(region => {
      html += `
        <div class="region-card">
          <div class="region-card-header">
            <span class="region-flag">${region.flag}</span>
            <div>
              <div class="region-name">${region.region}</div>
              <div class="region-info">${region.totalViewers} viewers · Top: ${region.topPlatform}</div>
            </div>
          </div>
          <ul class="region-top-list">
            ${region.topShows.map((show, i) => {
              const rankClass = i === 0 ? 'gold' : i === 1 ? 'silver' : i === 2 ? 'bronze' : '';
              return `
                <li class="region-top-item">
                  <span class="region-top-rank ${rankClass}">${i + 1}</span>
                  <span class="region-top-title">${show.title}</span>
                  <span class="region-top-rating">★ ${show.rating}</span>
                </li>
              `;
            }).join('')}
          </ul>
        </div>
      `;
    });
    regionGrid.innerHTML = html;
  }

  // ── Render: Public Sentiment Cards ──
  function renderSentimentCards() {
    if (!sentimentGrid) return;

    let series = [...TV_SERIES];
    if (currentStudioFilter !== 'all') {
      series = series.filter(s => s.studio === currentStudioFilter);
    }
    // Pick top 6 by rating
    series.sort((a, b) => b.rating - a.rating);
    const top = series.slice(0, 6);

    let html = '';
    top.forEach(s => {
      const studio = STUDIOS[s.studio];
      html += `
        <div class="sentiment-card">
          <div class="sentiment-title">${s.title}</div>
          <div class="sentiment-studio" style="color:${studio.color};">
            ${studio.logoUrl
              ? `<img src="${studio.logoUrl}" alt="${studio.name}" class="sentiment-studio-logo" title="${studio.name}" />`
              : `${studio.emoji} ${studio.name}`}
          </div>
          
          <div class="sentiment-bar-container">
            <div class="sentiment-bar-label">
              <span>Positive</span>
              <span>${s.sentiment.positive}%</span>
            </div>
            <div class="sentiment-bar">
              <div class="sentiment-bar-fill positive" style="width: ${s.sentiment.positive}%;"></div>
            </div>
          </div>
          
          <div class="sentiment-bar-container">
            <div class="sentiment-bar-label">
              <span>Mixed</span>
              <span>${s.sentiment.mixed}%</span>
            </div>
            <div class="sentiment-bar">
              <div class="sentiment-bar-fill mixed" style="width: ${s.sentiment.mixed}%;"></div>
            </div>
          </div>
          
          <div class="sentiment-bar-container">
            <div class="sentiment-bar-label">
              <span>Negative</span>
              <span>${s.sentiment.negative}%</span>
            </div>
            <div class="sentiment-bar">
              <div class="sentiment-bar-fill negative" style="width: ${s.sentiment.negative}%;"></div>
            </div>
          </div>
          
          <div class="sentiment-quotes">
            <div class="sentiment-quote">
              "${s.publicQuote}"
              <div class="sentiment-quote-source">— Audience Consensus</div>
            </div>
          </div>
        </div>
      `;
    });
    sentimentGrid.innerHTML = html;
  }

  // ── Render: Awards Table ──
  function renderAwardsTable() {
    if (!awardsTableBody) return;

    const sorted = [...TV_SERIES]
      .filter(s => s.awards.length > 0)
      .sort((a, b) => {
        if (currentSortBy === 'rating') return b.rating - a.rating;
        if (currentSortBy === 'awards') return b.awards.length - a.awards.length;
        return b.rating - a.rating;
      })
      .slice(0, 15);

    let html = '';
    sorted.forEach((s, i) => {
      const studio = STUDIOS[s.studio];
      html += `
        <tr>
          <td><span class="table-rank">${i + 1}</span></td>
          <td>
            <div class="table-title-cell">
              <span class="table-studio-dot" style="background:${studio.color};"></span>
              <span class="table-title">${s.title}</span>
            </div>
          </td>
          <td>
            ${studio.logoUrl
              ? `<span class="awards-studio-cell" title="${studio.name}"><img src="${studio.logoUrl}" alt="${studio.name}" class="awards-studio-logo" /></span>`
              : `<span style="color:${studio.color};font-size:0.78rem;font-weight:600;">${studio.name}</span>`}
          </td>
          <td><span class="table-rating">★ ${s.rating}</span></td>
          <td><span class="table-awards-count">${s.awards.length}</span></td>
          <td>${s.awards.map(a => `<span class="award-pill ${a.type}" style="font-size:0.62rem;padding:2px 8px;">${a.label}</span>`).join(' ')}</td>
          <td><span style="font-family:var(--font-mono);font-size:0.82rem;">${s.votes}</span></td>
        </tr>
      `;
    });
    awardsTableBody.innerHTML = html;
  }

  // ── Animate Hero Counter Numbers ──
  function animateHeroNumbers() {
    document.querySelectorAll('[data-count-to]').forEach(el => {
      const target = parseInt(el.dataset.countTo);
      const suffix = el.dataset.countSuffix || '';
      const duration = 2000;
      const startTime = performance.now();

      function update(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3); // ease-out cubic
        const current = Math.round(target * eased);
        el.textContent = current + suffix;
        if (progress < 1) requestAnimationFrame(update);
      }
      requestAnimationFrame(update);
    });
  }

  // ── Scroll-triggered animations ──
  function initScrollObserver() {
    const observerOptions = {
      threshold: 0.1,
      rootMargin: '0px 0px -50px 0px'
    };

    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('fade-in-up');
          observer.unobserve(entry.target);
        }
      });
    }, observerOptions);

    document.querySelectorAll('.section').forEach(section => {
      observer.observe(section);
    });
  }

  // ── Custom 3D Dropdown Logic ──
  function initCustomDropdowns() {
    const dropdowns = document.querySelectorAll('.custom-dropdown');

    dropdowns.forEach(dropdown => {
      const selected = dropdown.querySelector('.custom-dropdown-selected');
      const menu = dropdown.querySelector('.custom-dropdown-menu');
      const items = menu.querySelectorAll('li');
      const textEl = dropdown.querySelector('.custom-dropdown-text');
      const targetId = dropdown.dataset.target;
      const hiddenSelect = document.getElementById(targetId);

      // Toggle open/close
      selected.addEventListener('click', (e) => {
        e.stopPropagation();
        // Close all other dropdowns first
        dropdowns.forEach(d => {
          if (d !== dropdown) d.classList.remove('open');
        });
        dropdown.classList.toggle('open');
      });

      // Item selection
      items.forEach(item => {
        item.addEventListener('click', (e) => {
          e.stopPropagation();
          const value = item.dataset.value;
          const label = item.textContent.trim();



          // Update visual
          items.forEach(i => i.classList.remove('active'));
          item.classList.add('active');
          textEl.textContent = label;

          // Sync hidden select
          if (hiddenSelect) {
            hiddenSelect.value = value;
            hiddenSelect.dispatchEvent(new Event('change'));

          }

          // Close with delay for visual feedback
          setTimeout(() => dropdown.classList.remove('open'), 150);
        });
      });
    });

    // Close all dropdowns on outside click
    document.addEventListener('click', () => {
      dropdowns.forEach(d => d.classList.remove('open'));
    });
  }

  // ── FEATURE 4 — Watchlist Compatibility ──
  function renderWatchlist() {
    console.log('Watchlist module initialized');
  }

  // ── FEATURE 5 — Studio Analytics Charts ──
  function renderAnalyticsCharts() {
    const chartDefaults = {
      color: '#9d9da6',
      borderColor: 'rgba(255,255,255,0.08)',
      backgroundColor: 'rgba(255,152,162,0.16)',
    };
    
    if (typeof Chart === 'undefined') {
      console.warn('Chart.js is not loaded.');
      return;
    }

    Chart.defaults.color = chartDefaults.color;
    Chart.defaults.borderColor = chartDefaults.borderColor;

    // Radar: Studio Comparison
    const studioKeys = Object.keys(STUDIOS);
    const radarData = studioKeys.map(key => {
      const series = TV_SERIES.filter(s => s.studio === key);
      if (series.length === 0) return null;
      const avgRating = series.reduce((a, b) => a + b.rating, 0) / series.length;
      const avgSentiment = series.reduce((a, b) => a + b.sentiment.positive, 0) / series.length;
      const totalAwards = series.reduce((a, b) => a + b.awards.length, 0);
      const normalizedAwards = Math.min(totalAwards / 2, 10);
      return { 
        key, 
        name: STUDIOS[key].name, 
        color: STUDIOS[key].color, 
        values: [avgRating, avgSentiment / 10, normalizedAwards, series.length] 
      };
    }).filter(Boolean);

    const radarCtx = document.getElementById('radarChart')?.getContext('2d');
    if (radarCtx) {
      new Chart(radarCtx, {
        type: 'radar',
        data: {
          labels: ['Avg Rating', 'Sentiment (÷10)', 'Awards (÷2)', 'Titles'],
          datasets: radarData.map(d => ({
            label: d.name,
            data: d.values,
            borderColor: d.color,
            backgroundColor: d.color + '22',
            pointBackgroundColor: d.color,
            borderWidth: 1.5,
          }))
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            r: {
              min: 0,
              max: 10,
              ticks: { stepSize: 2 }
            }
          },
          plugins: {
            legend: {
              position: 'bottom',
              labels: {
                font: { size: 10 },
                boxWidth: 8,
                padding: 10
              }
            }
          }
        }
      });
    }

    // Bar: Rating Distribution
    const bins = ['6.0–7.0','7.0–8.0','8.0–8.5','8.5–9.0','9.0–9.5','9.5+'];
    const binCounts = [0,0,0,0,0,0];
    TV_SERIES.forEach(s => {
      if (s.rating >= 9.5) binCounts[5]++;
      else if (s.rating >= 9.0) binCounts[4]++;
      else if (s.rating >= 8.5) binCounts[3]++;
      else if (s.rating >= 8.0) binCounts[2]++;
      else if (s.rating >= 7.0) binCounts[1]++;
      else binCounts[0]++;
    });

    const histCtx = document.getElementById('histogramChart')?.getContext('2d');
    if (histCtx) {
      new Chart(histCtx, {
        type: 'bar',
        data: {
          labels: bins,
          datasets: [{
            label: 'Series',
            data: binCounts,
            backgroundColor: '#ff98a2',
            hoverBackgroundColor: '#ffc2c9',
            borderRadius: 2
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              display: false
            }
          },
          scales: {
            y: {
              beginAtZero: true,
              ticks: {
                stepSize: 1
              }
            }
          }
        }
      });
    }

    // Doughnut: Genre Breakdown
    const genreCounts = {};
    TV_SERIES.forEach(s => {
      s.genre.split(',').forEach(g => {
        const genre = g.trim();
        genreCounts[genre] = (genreCounts[genre] || 0) + 1;
      });
    });

    const topGenres = Object.entries(genreCounts).sort((a,b) => b[1]-a[1]).slice(0,8);
    const genreColors = ['#ff98a2','#efefef','#8a8a96','#ff6479','#52525e','#d4d4dc','#b86874','#383842'];

    const genreCtx = document.getElementById('genreChart')?.getContext('2d');
    if (genreCtx) {
      new Chart(genreCtx, {
        type: 'doughnut',
        data: {
          labels: topGenres.map(([g]) => g),
          datasets: [{
            data: topGenres.map(([,c]) => c),
            backgroundColor: genreColors,
            borderWidth: 0
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'right',
              labels: {
                font: { size: 10 },
                padding: 8,
                boxWidth: 8
              }
            }
          }
        }
      });
    }
  }

  // ── FEATURE 6 — URL State / Deep Linking ──
  function syncStateToURL() {
    const params = new URLSearchParams();
    if (currentSearchQuery) params.set('q', currentSearchQuery);
    if (currentStudioFilter !== 'all') params.set('studio', currentStudioFilter);
    if (currentRegionFilter !== 'all') params.set('region', currentRegionFilter);
    if (currentSortBy !== 'rating') params.set('sort', currentSortBy);
    if (currentTab !== 'series') params.set('tab', currentTab);
    const qs = params.toString();
    history.replaceState({ q: currentSearchQuery, studio: currentStudioFilter }, '', qs ? `?${qs}` : location.pathname);
  }

  function restoreStateFromURL() {
    const params = new URLSearchParams(location.search);
    if (params.has('q')) {
      currentSearchQuery = params.get('q');
      if (globalSearchInput) globalSearchInput.value = currentSearchQuery;
    } else {
      currentSearchQuery = '';
      if (globalSearchInput) globalSearchInput.value = '';
    }
    
    if (params.has('studio')) {
      currentStudioFilter = params.get('studio');
      document.querySelectorAll('[data-studio-filter]').forEach(b => {
        b.classList.toggle('active', b.dataset.studioFilter === currentStudioFilter);
      });
    } else {
      currentStudioFilter = 'all';
      document.querySelectorAll('[data-studio-filter]').forEach(b => {
        b.classList.toggle('active', b.dataset.studioFilter === 'all');
      });
    }
    
    if (params.has('region')) {
      currentRegionFilter = params.get('region');
      document.querySelectorAll('[data-region-filter]').forEach(b => {
        b.classList.toggle('active', b.dataset.regionFilter === currentRegionFilter);
      });
    } else {
      currentRegionFilter = 'all';
      document.querySelectorAll('[data-region-filter]').forEach(b => {
        b.classList.toggle('active', b.dataset.regionFilter === 'all');
      });
    }
    
    if (params.has('sort')) {
      currentSortBy = params.get('sort');
      if (sortSelect) sortSelect.value = currentSortBy;
    } else {
      currentSortBy = 'rating';
      if (sortSelect) sortSelect.value = 'rating';
    }
    
    if (params.has('tab')) {
      currentTab = params.get('tab');
      const tabBtn = document.querySelector(`.tab-btn[data-tab="${currentTab}"]`);
      if (tabBtn) {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        tabBtn.classList.add('active');
        document.querySelectorAll('.tab-content').forEach(tc => tc.classList.remove('active'));
        const tc = document.getElementById(`tab-${currentTab}`);
        if (tc) tc.classList.add('active');
      }
    } else {
      currentTab = 'series';
      const tabBtn = document.querySelector(`.tab-btn[data-tab="series"]`);
      if (tabBtn) {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        tabBtn.classList.add('active');
        document.querySelectorAll('.tab-content').forEach(tc => tc.classList.remove('active'));
        const tc = document.getElementById(`tab-series`);
        if (tc) tc.classList.add('active');
      }
    }

    // Sync custom 3D dropdowns visuals to matches target select values
    document.querySelectorAll('.custom-dropdown').forEach(dropdown => {
      const targetId = dropdown.dataset.target;
      const hiddenSelect = document.getElementById(targetId);
      if (hiddenSelect) {
        const val = hiddenSelect.value;
        const textEl = dropdown.querySelector('.custom-dropdown-text');
        const items = dropdown.querySelectorAll('.custom-dropdown-menu li');
        items.forEach(item => {
          if (item.dataset.value === val) {
            items.forEach(i => i.classList.remove('active'));
            item.classList.add('active');
            if (textEl) textEl.textContent = item.textContent.trim();
          }
        });
      }
    });
  }

  // ── FEATURE 7 — AI Recommender Engine ──
  function initAIChat() {
    if (!aiFab || !aiChatPanel) return;

    aiFab.addEventListener('click', () => {
      aiChatPanel.hidden = !aiChatPanel.hidden;
      if (!aiChatPanel.hidden && aiChatInput) {
        aiChatInput.focus();
      }
    });

    if (aiChatClose) {
      aiChatClose.addEventListener('click', () => {
        aiChatPanel.hidden = true;
      });
    }

    if (aiChatSend && aiChatInput) {
      const handleSend = () => {
        const text = aiChatInput.value.trim();
        if (text) {
          aiChatInput.value = '';
          sendAIMessage(text);
        }
      };
      aiChatSend.addEventListener('click', handleSend);
      aiChatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          handleSend();
        }
      });
    }
  }

  function buildAISystemPrompt() {
    return `You are StreamVault's resident entertainment bot. 
We analyze premium television series and franchises. Here is our client-side database:
${JSON.stringify(TV_SERIES.map(s => ({ title: s.title, studio: s.studio, rating: s.rating, genre: s.genre, seasons: s.seasons, region: s.region, description: s.description })))}
Recommend relevant titles matching user queries. Keep answers conversational, fun, and concise (under 3 sentences).`;
  }

  async function sendAIMessage(userMessage) {
    if (!aiChatMessages) return;

    // User bubble
    const userMsgEl = document.createElement('div');
    userMsgEl.className = 'ai-message user';
    userMsgEl.textContent = userMessage;
    aiChatMessages.appendChild(userMsgEl);
    aiChatMessages.scrollTop = aiChatMessages.scrollHeight;

    aiChatHistory.push({ role: 'user', content: userMessage });

    // Thinking bubble
    const thinkingEl = document.createElement('div');
    thinkingEl.className = 'ai-message ai thinking';
    thinkingEl.textContent = 'Thinking...';
    aiChatMessages.appendChild(thinkingEl);
    aiChatMessages.scrollTop = aiChatMessages.scrollHeight;

    try {
      // Simulate API call for local fallback to show "Thinking..." state gracefully
      await new Promise(resolve => setTimeout(resolve, 800));
      
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'claude-sonnet-4-20250514',
          max_tokens: 1000,
          system: buildAISystemPrompt(),
          messages: aiChatHistory
        })
      });
      if (!response.ok) {
        throw new Error('Anthropic API request failed');
      }
      const data = await response.json();
      const reply = data.content?.[0]?.text || 'Sorry, I could not generate recommendations right now.';
      aiChatHistory.push({ role: 'assistant', content: reply });
      thinkingEl.className = 'ai-message ai';
      thinkingEl.innerHTML = reply.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
    } catch (err) {
      // Offline smart local fallback generator!
      const reply = generateLocalRecommendation(userMessage);
      aiChatHistory.push({ role: 'assistant', content: reply });
      thinkingEl.className = 'ai-message ai';
      thinkingEl.innerHTML = reply.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
    }
    aiChatMessages.scrollTop = aiChatMessages.scrollHeight;
  }

  function generateLocalRecommendation(query) {
    const q = query.toLowerCase();
    let matches = [];
    
    TV_SERIES.forEach(s => {
      let score = 0;
      const title = s.title.toLowerCase();
      const genre = s.genre.toLowerCase();
      const desc = s.description.toLowerCase();
      const studioName = (STUDIOS[s.studio]?.name || '').toLowerCase();
      const region = s.region.toLowerCase();
      
      if (q.includes(title)) score += 100;
      if (q.includes(studioName)) score += 40;
      if (q.includes(region)) score += 30;
      
      genre.split(',').map(x => x.trim()).forEach(g => {
        if (q.includes(g)) score += 30;
      });
      
      if (q.includes('war') && genre.includes('war')) score += 20;
      if (q.includes('scifi') || q.includes('sci-fi') || q.includes('space')) {
        if (genre.includes('sci-fi')) score += 25;
      }
      if (q.includes('funny') || q.includes('comedy') || q.includes('laugh')) {
        if (genre.includes('comedy')) score += 25;
      }
      if (q.includes('crime') || q.includes('cop') || q.includes('police') || q.includes('mafia') || q.includes('drugs')) {
        if (genre.includes('crime')) score += 25;
      }
      if (q.includes('fantasy') || q.includes('dragon') || q.includes('magic')) {
        if (genre.includes('fantasy')) score += 25;
      }
      if (q.includes('history') || q.includes('true story') || q.includes('past')) {
        if (genre.includes('history') || genre.includes('biography')) score += 25;
      }
      if (q.includes('masterpiece') || q.includes('best') || q.includes('top')) {
        if (s.rating >= 9.0) score += 15;
      }
      
      if (desc.split(' ').some(word => q.includes(word))) {
        score += 5;
      }
      
      if (score > 0) {
        matches.push({ series: s, score });
      }
    });
    
    matches.sort((a, b) => b.score - a.score || b.series.rating - a.series.rating);
    const topMatches = matches.slice(0, 3).map(m => m.series);
    
    if (topMatches.length === 0) {
      const highRated = [...TV_SERIES].sort((a,b) => b.rating - a.rating).slice(0, 2);
      return `I couldn't find series matching that exact description, but here are some of StreamVault's absolute best masterpieces:\n\n` + 
        highRated.map(s => `• **${s.title}** (IMDB: ${s.rating}) — ${s.description}`).join('\n\n');
    }
    
    return `Based on what you're in the mood for, I highly recommend these titles from our catalogue:\n\n` +
      topMatches.map(s => `• **${s.title}** (IMDB: ${s.rating}) — This matches your request as a premier ${s.genre} title. ${s.description}`).join('\n\n') +
      `\n\nEnjoy watching!`;
  }

  // ── FEATURE 9 — Export Filtered Results ──
  function exportToCSV() {
    const filtered = getFilteredSeries();
    if (filtered.length === 0) {
      alert('No series matches the current filters to export.');
      return;
    }

    const headers = ['Title', 'Studio', 'IMDB Rating', 'Votes', 'Metascore', 'Year', 'Seasons', 'Genre', 'Region'];
    const rows = filtered.map(s => [
      `"${s.title.replace(/"/g, '""')}"`,
      `"${(STUDIOS[s.studio]?.name || s.studio).replace(/"/g, '""')}"`,
      s.rating,
      `"${s.votes}"`,
      s.metascore,
      s.year,
      s.seasons,
      `"${s.genre}"`,
      `"${s.region}"`
    ]);

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `streamvault_export_${new Date().toISOString().slice(0,10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  // ── FEATURE 10 — Keyboard Shortcuts ──
  function initKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
      if ((e.key === '/' || (e.ctrlKey && e.key === 'k')) && document.activeElement !== globalSearchInput) {
        e.preventDefault();
        if (globalSearchInput) {
          globalSearchInput.focus();
          globalSearchInput.select();
        }
        return;
      }

      if (e.key === '?' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
        e.preventDefault();
        if (shortcutsOverlay) {
          shortcutsOverlay.hidden = !shortcutsOverlay.hidden;
        }
        return;
      }

      if (e.key === 'Escape') {
        if (shortcutsOverlay && !shortcutsOverlay.hidden) {
          shortcutsOverlay.hidden = true;
          return;
        }
        if (document.getElementById('seriesModalBackdrop')?.classList.contains('open')) {
          closeSeriesModal();
          return;
        }
        if (globalSearchInput && globalSearchInput.value) {
          globalSearchInput.value = '';
          currentSearchQuery = '';
          updateClearSearchButton();
          renderSearchViews();
          syncStateToURL();
          return;
        }
      }
    });

    if (shortcutsClose) {
      shortcutsClose.addEventListener('click', () => {
        if (shortcutsOverlay) shortcutsOverlay.hidden = true;
      });
    }

    if (shortcutsOverlay) {
      shortcutsOverlay.addEventListener('click', (e) => {
        if (e.target === shortcutsOverlay) {
          shortcutsOverlay.hidden = true;
        }
      });
    }
  }

  // ── FEATURE 11 — Skeleton Loading Screens ──
  function showSkeletonCards(count = 8) {
    if (!seriesGrid) return;
    const skeletonHTML = Array(count).fill(0).map(() => `
      <div class="skeleton-card">
        <div class="skeleton-block skeleton-poster"></div>
        <div class="skeleton-body">
          <div class="skeleton-block skeleton-line wide"></div>
          <div class="skeleton-block skeleton-line med"></div>
          <div class="skeleton-block skeleton-line short"></div>
        </div>
      </div>
    `).join('');
    seriesGrid.innerHTML = skeletonHTML;
  }

  // ── FEATURE 12 — "Surprise Me" Random Pick ──
  function surpriseMe() {
    currentStudioFilter = 'all';
    currentRegionFilter = 'all';
    currentSearchQuery = '';
    currentSortBy = 'rating';
    
    if (globalSearchInput) globalSearchInput.value = '';
    updateClearSearchButton();

    document.querySelectorAll('[data-studio-filter]').forEach(b => {
      b.classList.toggle('active', b.dataset.studioFilter === 'all');
    });
    document.querySelectorAll('[data-region-filter]').forEach(b => {
      b.classList.toggle('active', b.dataset.regionFilter === 'all');
    });
    if (sortSelect) sortSelect.value = 'rating';

    document.querySelectorAll('.custom-dropdown').forEach(dropdown => {
      const selected = dropdown.querySelector('.custom-dropdown-selected');
      const textEl = dropdown.querySelector('.custom-dropdown-text');
      const items = dropdown.querySelectorAll('.custom-dropdown-menu li');
      if (items.length > 0) {
        items.forEach(i => i.classList.remove('active'));
        items[0].classList.add('active');
        if (textEl) textEl.textContent = items[0].textContent.trim();
      }
    });

    renderSearchViews();
    renderSentimentCards();
    renderAwardsTable();
    syncStateToURL();

    const highlyRated = TV_SERIES.filter(s => s.rating >= 8.5);
    if (highlyRated.length === 0) return;
    
    const pick = highlyRated[Math.floor(Math.random() * highlyRated.length)];
    
    const card = seriesGrid?.querySelector(`[data-id="${pick.id}"]`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card.classList.add('surprise-highlight');
      setTimeout(() => {
        card.classList.remove('surprise-highlight');
      }, 1000);
    }
    
    setTimeout(() => openSeriesModal(pick.id), 400);
  }

  // ── Series Detail Modal Functions ──
  function openSeriesModal(id) {
    const series = TV_SERIES.find(s => s.id === id);
    if (!series) return;
    
    const backdrop = document.getElementById('seriesModalBackdrop');
    const content = document.getElementById('seriesModalContent');
    if (!backdrop || !content) return;
    
    const studio = STUDIOS[series.studio];
    const posterHTML = series.posterUrl 
      ? `<img src="${series.posterUrl}" alt="${series.title}" class="modal-poster-img" />`
      : `<div class="modal-poster-fallback" style="background: ${series.posterGradient};"><span class="modal-fallback-text">${series.title}</span></div>`;

    const awardsHTML = series.awards && series.awards.length > 0
      ? series.awards.map(a => `<span class="award-pill ${a.type}">🏆 ${a.label}</span>`).join(' ')
      : '<span style="color: var(--text-tertiary);">No major awards won.</span>';

    content.innerHTML = `
      <div class="modal-layout">
        <div class="modal-left">
          <div class="modal-poster-container">
            ${posterHTML}
          </div>
        </div>
        <div class="modal-right">
          <div class="modal-header-info">
            <span class="modal-studio-tag modal-studio-tag-logo" style="border-color: ${studio.color};">
              ${studio.logoUrl ? `<img src="${studio.logoUrl}" alt="${studio.name}" class="modal-studio-logo" />` : studio.name}
            </span>
            <span class="modal-rating-tag">⭐ ${series.rating} <span class="modal-votes-count">(${series.votes} votes)</span></span>
          </div>
          <h2 class="modal-series-title">${series.title}</h2>
          <div class="modal-series-meta">
            <span>${series.year}</span>
            <span class="meta-dot"></span>
            <span>${series.seasons} Season${series.seasons > 1 ? 's' : ''}</span>
            <span class="meta-dot"></span>
            <span>${series.genre}</span>
            <span class="meta-dot"></span>
            <span>📍 ${series.region}</span>
          </div>

          <!-- Elegant Modal Tabs Selector -->
          <div class="modal-tabs">
            <button class="modal-tab-btn active" data-modal-tab="overview" type="button">Overview</button>
            <button class="modal-tab-btn" data-modal-tab="episodes" type="button">Episodes</button>
          </div>

          <!-- Tab Panel 1: Overview -->
          <div class="modal-tab-panel active" id="modalPanel-overview">
            <p class="modal-series-desc">${series.description}</p>
            
            <div class="modal-section-title">Awards & Recognition</div>
            <div class="modal-awards-list">
              ${awardsHTML}
            </div>

            <div class="modal-section-title">Audience Sentiment Analysis</div>
            <div class="modal-sentiment-block">
              <div class="sentiment-metrics">
                <div class="sentiment-metric-item">
                  <span class="metric-value" style="color: var(--accent-emerald);">${series.sentiment.positive}%</span>
                  <span class="metric-label">Positive</span>
                </div>
                <div class="sentiment-metric-item">
                  <span class="metric-value" style="color: var(--accent-amber);">${series.sentiment.mixed}%</span>
                  <span class="metric-label">Mixed</span>
                </div>
                <div class="sentiment-metric-item">
                  <span class="metric-value" style="color: var(--accent-rose);">${series.sentiment.negative}%</span>
                  <span class="metric-label">Negative</span>
                </div>
                <div class="sentiment-metric-item">
                  <span class="metric-value">${series.metascore}</span>
                  <span class="metric-label">Metascore</span>
                </div>
              </div>
              <div class="sentiment-bar-multi">
                <div class="sentiment-fill positive" style="width: ${series.sentiment.positive}%;"></div>
                <div class="sentiment-fill mixed" style="width: ${series.sentiment.mixed}%;"></div>
                <div class="sentiment-fill negative" style="width: ${series.sentiment.negative}%;"></div>
              </div>
              <div class="modal-consensus-quote">
                <strong>Consensus:</strong> "${series.publicQuote}"
              </div>
            </div>
          </div>

          <!-- Tab Panel 2: Episodes -->
          <div class="modal-tab-panel" id="modalPanel-episodes">
            <!-- Season Switcher Pills -->
            <div class="season-selector-row">
              ${Array.from({ length: series.seasons }, (_, i) => `
                <button class="season-btn ${i === 0 ? 'active' : ''}" data-season="${i + 1}" type="button">Season ${i + 1}</button>
              `).join('')}
            </div>
            <!-- Episode List Container -->
            <div class="modal-episodes-list" id="modalEpisodesList">
              <!-- Dynamically injected episode cards -->
            </div>
          </div>

        </div>
      </div>
    `;

    // Tab switching event binding
    const tabButtons = content.querySelectorAll('.modal-tab-btn');
    const tabPanels = content.querySelectorAll('.modal-tab-panel');
    
    tabButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.modalTab;
        tabButtons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        
        tabPanels.forEach(p => {
          p.classList.remove('active');
          if (p.id === `modalPanel-${tab}`) {
            p.classList.add('active');
          }
        });
        
        // If episodes tab is active, trigger rendering episodes for the active season
        if (tab === 'episodes') {
          const activeSeasonBtn = content.querySelector('.season-btn.active') || content.querySelector('.season-btn');
          if (activeSeasonBtn) {
            const season = parseInt(activeSeasonBtn.dataset.season, 10);
            renderModalEpisodes(series, season, content.querySelector('#modalEpisodesList'));
          }
        }
      });
    });

    // Season switcher event binding
    const seasonButtons = content.querySelectorAll('.season-btn');
    seasonButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        seasonButtons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const season = parseInt(btn.dataset.season, 10);
        renderModalEpisodes(series, season, content.querySelector('#modalEpisodesList'));
      });
    });

    // Render initial season 1 episodes
    const episodesListContainer = content.querySelector('#modalEpisodesList');
    if (episodesListContainer) {
      renderModalEpisodes(series, 1, episodesListContainer);
    }
    
    backdrop.hidden = false;
    backdrop.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  // ── Curated episodes database for flagship series ──
  const CURATED_EPISODES = {
    // Chernobyl (id: 1)
    1: {
      1: [
        { num: 1, title: "1:23:45", rating: 9.3, desc: "The core of the RBMK reactor explodes, launching a desperate race to understand and contain the disaster." },
        { num: 2, title: "Please Remain Calm", rating: 9.5, desc: "As the deadly radiation spreads, scientists Valery Legasov and Boris Shcherbina attempt to prevent a second, even larger explosion." },
        { num: 3, title: "Open Wide, O Earth", rating: 9.6, desc: "Mineworkers are recruited to dig a heat exchanger under the reactor, while liquidators work under extreme radiation." },
        { num: 4, title: "The Happiness of All Mankind", rating: 9.5, desc: "Clean-up operations begin on the lethal graphite roof, while citizens are evacuated from the exclusion zone." },
        { num: 5, title: "Vichnaya Pamyat", rating: 9.8, desc: "Legasov, Shcherbina, and Khomyuk risk their lives and reputations to expose the truth about Chernobyl at the trial." }
      ]
    },
    // Breaking Bad (id: 14)
    14: {
      1: [
        { num: 1, title: "Pilot", rating: 9.0, desc: "Diagnosed with terminal lung cancer, high school chemistry teacher Walter White decides to manufacture meth with former student Jesse Pinkman." },
        { num: 2, title: "Cat's in the Bag...", rating: 8.6, desc: "Walt and Jesse attempt to dispose of two bodies, which becomes much more complicated when one of them survives." },
        { num: 3, title: "And the Bag's in the River", rating: 8.7, desc: "Walt struggles with the moral dilemma of whether to kill Krazy-8, while Marie suspects Junior is smoking weed." },
        { num: 4, title: "Cancer Man", rating: 8.2, desc: "Walt tells his family about his cancer diagnosis, while Jesse tries to go back to his middle-class family home." },
        { num: 5, title: "Gray Matter", rating: 8.3, desc: "Walt rejects a generous financial offer from a wealthy former business associate, choosing to continue cooking meth instead." },
        { num: 6, title: "Crazy Handful of Nothin'", rating: 9.3, desc: "Faced with chemotherapy side effects, Walt adopts the persona of 'Heisenberg' and confronts local drug kingpin Tuco Salamanca." },
        { num: 7, title: "A No-Rough-Stuff-Type Deal", rating: 8.8, desc: "Walt and Jesse face massive production hurdles, leading to a daring chemical heist to steal methylamine." }
      ]
    },
    // Succession (id: 6)
    6: {
      1: [
        { num: 1, title: "Celebration", rating: 7.9, desc: "On his 80th birthday, media tycoon Logan Roy shocks his children by announcing he will not step down as CEO of Waystar Royco." },
        { num: 2, title: "Shit Show at the Fuck Factory", rating: 8.1, desc: "Logan's sudden stroke throws the family into chaos as the siblings scramble for power and corporate control." },
        { num: 3, title: "Lifeboats", rating: 8.0, desc: "Kendall discovers a massive $3 billion debt that threatens to bankrupt the entire Waystar empire." },
        { num: 4, title: "Sad Sack Wasp Trap", rating: 8.0, desc: "The family attends the annual RECNY charity gala, where Kendall prepares to make a critical move against Logan." },
        { num: 5, title: "I Went to Market", rating: 8.3, desc: "A Thanksgiving family dinner turns into a psychological warzone as Logan returns to active duty." },
        { num: 6, title: "Which Side Are You On?", rating: 8.7, desc: "Kendall attempts to orchestrate a vote of no confidence to remove Logan from the CEO position." },
        { num: 7, title: "Austerlitz", rating: 8.6, desc: "The Roys gather for a family therapy session at Connor's ranch in New Mexico, exposing deep emotional scars." },
        { num: 8, title: "Prague", rating: 8.6, desc: "Tom's bachelor party in a sketchy underground club leads to intense deal-making and personal confrontations." },
        { num: 9, title: "Pre-Prandial", rating: 8.7, desc: "The family arrives in England for Shiv and Tom's wedding, while Kendall seeks backers for a hostile takeover." },
        { num: 10, title: "Nobody Is Ever Missing", rating: 9.3, desc: "A dramatic turn of events at Shiv and Tom's wedding leaves Kendall cornered and forced back into Logan's grip." }
      ]
    },
    // The Last of Us (id: 8)
    8: {
      1: [
        { num: 1, title: "When You're Lost in the Darkness", rating: 9.1, desc: "Twenty years after a fungal pandemic destroys civilization, smuggler Joel is tasked with escorting young Ellie out of a quarantine zone." },
        { num: 2, title: "Infected", rating: 9.2, desc: "Joel, Tess, and Ellie navigate the ruins of Boston, facing deadly clickers and making a tragic sacrifice." },
        { num: 3, title: "Long, Long Time", rating: 9.6, desc: "The beautiful, decades-long love story of survivalist Bill and artist Frank unfolds in an isolated sanctuary." },
        { num: 4, title: "Please Hold to My Hand", rating: 8.6, desc: "Joel and Ellie travel west in their truck, encountering a dangerous group of rebel militia in Kansas City." },
        { num: 5, title: "Endure and Survive", rating: 9.5, desc: "Allied with a young deaf boy and his brother, Joel and Ellie attempt to escape a horde of infected underneath the city." },
        { num: 6, title: "Kin", rating: 9.0, desc: "Joel reunites with his brother Tommy in a thriving community, but fears his failing health makes him unable to protect Ellie." },
        { num: 7, title: "Left Behind", rating: 8.6, desc: "A flashback reveals Ellie's past at a military school and her life-changing night with her best friend Riley." },
        { num: 8, title: "When We Are in Need", rating: 9.3, desc: "Ellie crosses paths with David, a charismatic preacher leading a desperate and starving cult in the winter." },
        { num: 9, title: "Look for the Light", rating: 9.0, desc: "Arriving at the hospital, Joel makes a devastating, violent choice to save Ellie's life, forever altering their future." }
      ]
    },
    // The Bear (id: 31)
    31: {
      1: [
        { num: 1, title: "System", rating: 8.0, desc: "Carmy attempts to modernize his late brother's gritty Chicago beef shop amidst mounting debt and staff resistance." },
        { num: 2, title: "Beef", rating: 8.1, desc: "A surprise health inspection forces Carmy to confront the shop's structural and financial disasters." },
        { num: 3, title: "Brigade", rating: 8.2, desc: "Carmy introduces a classic French kitchen hierarchy system, leading to clashes with Sydney and Richie." },
        { num: 4, title: "Dogs", rating: 8.0, desc: "Carmy and Richie cater a children's birthday party, while Sydney works to gain the respect of the veteran kitchen staff." },
        { num: 5, title: "Sheridan", rating: 8.1, desc: "A plumbing crisis threatens the restaurant's opening, testing Carmy's sanity and Richie's resourcefulness." },
        { num: 6, title: "Ceres", rating: 8.3, desc: "Carmy deals with erratic neighborhood dynamics, while Sydney discovers a new signature dish." },
        { num: 7, title: "Review", rating: 9.5, desc: "A glowing review drives an overwhelming rush of orders, triggering a chaotic 20-minute kitchen meltdown." },
        { num: 8, title: "Braciole", rating: 9.3, desc: "A small kitchen fire forces a dramatic realization, and Carmy discovers a life-changing secret hidden in tomato cans." }
      ]
    },
    // Andor (id: 20)
    20: {
      1: [
        { num: 1, title: "Kassa", rating: 7.7, desc: "On the industrial planet Morlana One, thief Cassian Andor's search for his sister leads him into a lethal confrontation." },
        { num: 2, title: "That Would Be Me", rating: 7.8, desc: "Cassian prepares to flee Ferrix as local security forces close in on his position." },
        { num: 3, title: "Reckoning", rating: 8.8, desc: "A dangerous skirmish erupts on Ferrix as Rebel recruiter Luthen Rael arrives to extract Cassian." },
        { num: 4, title: "Aldhani", rating: 8.0, desc: "Cassian is embedded in a small, desperate team planning a daring heist on an Imperial garrison." },
        { num: 5, title: "The Ax Forgets", rating: 8.0, desc: "Suspicion grows within the Aldhani rebel cell as they prepare for their near-impossible mission." },
        { num: 6, title: "The Eye", rating: 9.6, desc: "Under the cover of a spectacular celestial event, the rebels launch their high-stakes garrison heist." },
        { num: 7, title: "Announcement", rating: 8.4, desc: "The heist triggers a brutal Imperial crackdown, forcing Senator Mon Mothma to tread dangerous ground." },
        { num: 8, title: "Narkina 5", rating: 8.6, desc: "Cassian is arrested by the Empire under an alias and sent to a high-security offshore factory prison." },
        { num: 9, title: "Nobody's Listening!", rating: 8.8, desc: "As the prison conditions worsen, Cassian seeks a way out and discovers a dark secret about their sentences." },
        { num: 10, title: "One Way Out", rating: 9.7, desc: "Led by floor manager Kino Loy, the prisoners orchestrate a massive, thrilling breakout from Narkina 5." },
        { num: 11, title: "Daughter of Ferrix", rating: 8.7, desc: "Cassian learns of a devastating personal loss, while the Empire and Luthen close in on Ferrix." },
        { num: 12, title: "Rix Road", rating: 9.5, desc: "A crowded funeral on Ferrix erupts into a spectacular rebellion, cementing Cassian's path into the Alliance." }
      ]
    },
    // Ted Lasso (id: 25)
    25: {
      1: [
        { num: 1, title: "Pilot", rating: 7.8, desc: "Optimistic American football coach Ted Lasso arrives in England, completely unaware of soccer rules or why he was hired." },
        { num: 2, title: "Biscuits", rating: 8.1, desc: "Ted tries to win over team owner Rebecca Welton with fresh-baked biscuits, while handling a locker room conflict." },
        { num: 3, title: "Trent Crimm: The Independent", rating: 8.5, desc: "A cynical reporter spends a day with Ted, expecting a fraud but finding something unexpectedly genuine." },
        { num: 4, title: "For the Children", rating: 8.1, desc: "Rebecca hosts the annual charity gala, forcing Ted to navigate a feud between star player Jamie Tartt and Roy Kent." },
        { num: 5, title: "Tan Lines", rating: 8.3, desc: "Ted's supportive wife and son visit from America, exposing the emotional strain on their marriage." },
        { num: 6, title: "Two Aces", rating: 8.7, desc: "The signing of a talented new player, Dani Rojas, brings joy but triggers Jamie Tartt's deepest insecurities." },
        { num: 7, title: "Make Rebecca Great Again", rating: 8.8, desc: "The team travels to Liverpool for a crucial match, where Ted suffers a sudden panic attack during celebration." },
        { num: 8, title: "The Diamond Dogs", rating: 8.9, desc: "Ted creates a support group of coaches to discuss relationship issues, while Roy Kent takes a step toward Keeley." },
        { num: 9, title: "All Apologies", rating: 9.0, desc: "Ted makes a tough decision regarding Roy Kent's starting role, while Rebecca finds herself wracked with guilt." },
        { num: 10, title: "The Hope That Kills You", rating: 9.2, desc: "AFC Richmond plays their final match of the season to avoid relegation, resulting in a dramatic, emotional finish." }
      ]
    }
  };

  // Procedural generator for standard shows
  function getEpisodesForShow(series, seasonNum) {
    const showId = series.id;
    const db = window.CURATED_EPISODES || CURATED_EPISODES;
    if (db[showId] && db[showId][seasonNum]) {
      return db[showId][seasonNum];
    }

    const genres = series.genre.split(',').map(g => g.trim().toLowerCase());
    const ratingAvg = series.rating;
    
    const actionTitles = ["The Set Up", "Extraction", "High Value Target", "Under Fire", "The Fall Out", "Retaliation", "End Game", "Zero Hour"];
    const dramaTitles = ["The Fracture", "Quiet Confessions", "Turning Point", "A House Divided", "Compromises", "Unspoken Paths", "Echoes of Truth", "Closing Statements"];
    const comedyTitles = ["The Big Idea", "Awkward Silences", "Misunderstandings", "Out of Bounds", "Double Booking", "The Roast", "Cold Feet", "The Big Win"];
    const sciFiTitles = ["Singularity", "Vector Zero", "The Threshold", "Parallel Paths", "Anomaly Detected", "Time Dilated", "Beyond the Rim", "Event Horizon"];
    const crimeTitles = ["The Suspect", "Evidence Locker", "Alibi", "Undercurrents", "The Stakeout", "Interrogation", "The Verdict", "Sentence Served"];
    
    let titlePool = dramaTitles;
    if (genres.includes('sci-fi') || genres.includes('fantasy')) titlePool = sciFiTitles;
    else if (genres.includes('action') || genres.includes('adventure')) titlePool = actionTitles;
    else if (genres.includes('crime') || genres.includes('mystery')) titlePool = crimeTitles;
    else if (genres.includes('comedy')) titlePool = comedyTitles;
    
    const epCount = series.seasons === 1 && series.id === 1 ? 5 : 8;
    const episodes = [];
    
    for (let i = 1; i <= epCount; i++) {
      let title = titlePool[i - 1] || `Chapter ${i}`;
      if (i === 1) title = "Pilot";
      if (i === epCount) title = "The Reckoning";
      
      let epRating = ratingAvg + Math.sin(i) * 0.4 + (i === epCount ? 0.3 : -0.1);
      epRating = Math.min(Math.max(parseFloat(epRating.toFixed(1)), 5.0), 9.9);
      
      const descWords = series.description.split(' ');
      const descStart = descWords.slice(0, 10).join(' ');
      
      let desc = "";
      if (i === 1) {
        desc = `In the series premiere, we are introduced to the central conflict as ${descStart.toLowerCase()}... setting a high-stakes tone.`;
      } else if (i === epCount) {
        desc = `In the dramatic season finale, tensions boil over and key secrets are revealed, resolving the core narrative arc while leaving major questions.`;
      } else {
        const triggers = [
          "characters face unexpected betrayals that threaten their long-term plans",
          "a dangerous mission pushes alliances to the absolute breaking point",
          "unexpected revelations force the group to re-evaluate their survival strategy",
          "conflicts deepen as pressure mounts from all sides, leading to high-stakes confrontations",
          "a quiet moment of reflection exposes deep emotional wounds and past regrets",
          "a shocking discovery changes the playing field, making their path forward much more treacherous"
        ];
        const trigger = triggers[(i * 3) % triggers.length];
        desc = `As the story unfolds, ${trigger} while ${descStart.toLowerCase()}... remains at the center of the storm.`;
      }
      
      episodes.push({
        num: i,
        title,
        rating: epRating,
        desc
      });
    }
    
    return episodes;
  }

  function renderModalEpisodes(series, season, container) {
    if (!container) return;
    const episodes = getEpisodesForShow(series, season);
    
    container.innerHTML = episodes.map((ep, index) => `
      <div class="modal-episode-card" style="animation-delay: ${index * 0.05}s;">
        <div class="episode-card-header">
          <span class="episode-num-badge">EP ${ep.num}</span>
          <span class="episode-title">${escapeHTML(ep.title)}</span>
          <span class="episode-rating">⭐ ${ep.rating}</span>
        </div>
        <div class="episode-card-body">
          <p class="episode-desc">${escapeHTML(ep.desc)}</p>
        </div>
      </div>
    `).join('');
  }

  // ── Curated film plot synopses database ──
  const FRANCHISE_FILM_SYNOPSES = {
    'lotr': {
      'The Fellowship of the Ring': "A young hobbit, Frodo Baggins, is tasked with destroying the Dark Lord Sauron's One Ring, forming a fellowship of nine companions to guide him to Mount Doom.",
      'The Two Towers': "Frodo and Sam continue their journey to Mordor with the help of the untrustworthy Gollum, while Aragorn, Legolas, and Gimli defend Rohan from Saruman's armies.",
      'The Return of the King': "Aragorn is revealed as the heir to the ancient kings, leading the forces of good in a final battle against Sauron's legions to draw attention away from Frodo and Sam."
    },
    'dark-knight': {
      'Batman Begins': "After training in exile, Bruce Wayne returns to Gotham City to fight its systemic corruption, adopting the persona of Batman to strike fear into criminals.",
      'The Dark Knight': "Batman faces his ultimate psychological challenge when a mysterious anarchist mastermind known as the Joker emerges, throwing Gotham into absolute chaos.",
      'The Dark Knight Rises': "Eight years after the Joker's reign, a brutal revolutionary leader named Bane forces an aging Bruce Wayne out of retirement and back into the cape."
    },
    'godfather': {
      'The Godfather': "The aging patriarch of an organized crime dynasty transfers control of his clandestine empire to his reluctant youngest son, Michael.",
      'The Godfather Part II': "The early life and career of Vito Corleone in 1920s New York is portrayed, while his son, Michael, expands and tightens his grip on the family syndicate.",
      'The Godfather Part III': "In the final chapter, an aging Michael Corleone seeks to legitimize his family's interests and extricate himself from the violent underworld, facing deep regrets."
    },
    'mcu': {
      'Avengers: Endgame': "After the devastating events of Infinity War, the surviving members of the Avengers attempt to reverse Thanos's actions and restore balance to the universe.",
      'Avengers: Infinity War': "The Avengers and their allies must be willing to sacrifice all in an attempt to defeat the powerful Thanos before his blitz of devastation ruins the universe.",
      'Iron Man': "After being held captive in an Afghan cave, billionaire engineer Tony Stark creates a unique weaponized suit of armor to fight evil, becoming Iron Man.",
      'Black Panther': "T'Challa, heir to the hidden kingdom of Wakanda, must step forward to lead his people into a new era while confronting a dangerous challenger from his past.",
      'Guardians of the Galaxy Vol.3': "Still reeling from a major loss, Peter Quill rallies his team to defend the universe and protect Rocket, a mission that could lead to the end of the Guardians."
    },
    'star-wars': {
      'Star Wars: A New Hope': "Luke Skywalker joins forces with a Jedi Master, a cocky pilot, and a couple of droids to save the galaxy from the Empire's world-destroying battle station.",
      'The Empire Strikes Back': "After the Rebels are brutally dispersed by the Empire on the ice planet Hoth, Luke begins Jedi training with Yoda, while his friends are pursued across the galaxy.",
      'Return of the Jedi': "Luke attempts to bring his father, Darth Vader, back to the light side, while the Rebel Alliance launches a final, desperate assault on the second Death Star."
    },
    'harry-potter': {
      'Deathly Hallows Part 2': "Harry, Ron, and Hermione search for Voldemort's remaining Horcruxes in their effort to destroy the Dark Lord, culminating in the battle of Hogwarts.",
      'Prisoner of Azkaban': "Harry Potter, Ron, and Hermione return for their third year at Hogwarts, where they investigate an escaped killer, Sirius Black, who is targeting Harry.",
      'Goblet of Fire': "Harry finds himself selected as an underaged competitor in a dangerous multi-school wizarding tournament, unaware of a dark conspiracy unfolding.",
      'Order of the Phoenix': "With their warning about Lord Voldemort's return scoffed at, Harry and Dumbledore are targeted by a repressive Ministry bureaucrat, leading Harry to train students in secret."
    },
    'mission-impossible': {
      'Fallout': "Ethan Hunt and his IMF team, along with some familiar allies, race against time after a plutonium heist goes wrong, pursued by a lethal CIA assassin.",
      'Dead Reckoning Part One': "Ethan Hunt and his IMF team must track down a terrifying new rogue AI weapon that threatens all of humanity before it falls into the wrong hands.",
      'Rogue Nation': "Ethan and team take on their most impossible mission yet, eradicating the Syndicate - an international rogue organization committed to destroying the IMF.",
      'Ghost Protocol': "The IMF is shut down when it's implicated in the bombing of the Kremlin, causing Ethan Hunt and a new team to go rogue to clear their organization's name."
    },
    'nolan': {
      'Inception': "A thief who steals corporate secrets through the use of dream-sharing technology is given the inverse task of planting an idea into the mind of a C.E.O.",
      'Interstellar': "When Earth becomes uninhabitable, a team of explorers travels through a wormhole in space in an attempt to ensure humanity's survival on a new home.",
      'Oppenheimer': "The story of American scientist J. Robert Oppenheimer and his role in the development of the atomic bomb, and the subsequent political fallout."
    }
  };

  function getMovieSynopsis(franchiseId, movieTitle) {
    if (FRANCHISE_FILM_SYNOPSES[franchiseId] && FRANCHISE_FILM_SYNOPSES[franchiseId][movieTitle]) {
      return FRANCHISE_FILM_SYNOPSES[franchiseId][movieTitle];
    }
    return "An epic instalment in the franchise, following major conflicts, character transformations, and spectacular set-pieces that have captivated audiences globally.";
  }

  function openFranchiseModal(franchiseId) {
    const franchise = MOVIE_FRANCHISES.find(f => f.id === franchiseId);
    if (!franchise) return;
    
    const backdrop = document.getElementById('seriesModalBackdrop');
    const content = document.getElementById('seriesModalContent');
    if (!backdrop || !content) return;
    
    const posterHTML = franchise.posterUrl 
      ? `<img src="${franchise.posterUrl}" alt="${franchise.name}" class="modal-poster-img" />`
      : `<div class="modal-poster-fallback" style="background: linear-gradient(135deg, #1a1a2e 0%, #7f77dd 100%);"><span class="modal-fallback-text">${franchise.name}</span></div>`;

    content.innerHTML = `
      <div class="modal-layout">
        <div class="modal-left">
          <div class="modal-poster-container">
            ${posterHTML}
          </div>
        </div>
        <div class="modal-right">
          <div class="modal-header-info">
            <span class="modal-studio-tag" style="background: var(--accent-violet);">${franchise.studio}</span>
            <span class="modal-rating-tag">⭐ ${franchise.avgRating} <span class="modal-votes-count">(Avg Rating)</span></span>
          </div>
          <h2 class="modal-series-title">${franchise.name}</h2>
          <div class="modal-series-meta">
            <span>${franchise.era}</span>
            <span class="meta-dot"></span>
            <span>${franchise.films.length} Films</span>
            <span class="meta-dot"></span>
            <span>${franchise.genre}</span>
            <span class="meta-dot"></span>
            <span>${franchise.publicReception}</span>
          </div>

          <div class="modal-section-title">Franchise Performance Metrics</div>
          <div class="sentiment-metrics" style="margin-bottom: var(--gap-lg);">
            <div class="sentiment-metric-item">
              <span class="metric-value" style="color: var(--rating-gold);">${franchise.totalOscars}</span>
              <span class="metric-label">Total Oscars</span>
            </div>
            <div class="sentiment-metric-item">
              <span class="metric-value" style="color: var(--accent-cyan);">${franchise.totalGross}</span>
              <span class="metric-label">Box Office</span>
            </div>
            <div class="sentiment-metric-item">
              <span class="metric-value">${franchise.films.length}</span>
              <span class="metric-label">Film Count</span>
            </div>
            <div class="sentiment-metric-item">
              <span class="metric-value" style="color: var(--accent-emerald);">A+</span>
              <span class="metric-label">Reception</span>
            </div>
          </div>

          <div class="modal-section-title">Filmography & Plot Breakdowns</div>
          <div class="modal-movie-list">
            ${franchise.films.map((film, index) => `
              <div class="modal-movie-card" style="animation-delay: ${index * 0.05}s;">
                <div class="movie-card-header">
                  <span class="movie-index">Film ${index + 1}</span>
                  <span class="movie-title">${escapeHTML(film.title)} (${film.year})</span>
                  <span class="movie-rating">★ ${film.rating}</span>
                </div>
                <div class="movie-card-body">
                  <p class="movie-desc">${escapeHTML(getMovieSynopsis(franchise.id, film.title))}</p>
                  ${film.oscars > 0 ? `<span class="movie-oscars-badge">🏆 ${film.oscars} Oscar${film.oscars > 1 ? 's' : ''} Won</span>` : ''}
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
    
    backdrop.hidden = false;
    backdrop.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  window.openFranchiseModal = openFranchiseModal; // Expose globally

  window.openSeriesModal = openSeriesModal; // Expose globally for surpriseMe and external calls

  function closeSeriesModal() {
    const backdrop = document.getElementById('seriesModalBackdrop');
    if (!backdrop) return;
    backdrop.classList.remove('open');
    setTimeout(() => {
      backdrop.hidden = true;
      document.body.style.overflow = '';
    }, 300);
  }

  window.closeSeriesModal = closeSeriesModal; // Expose globally

  // ── Start ──
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
