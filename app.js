/* ==========================================================================
   CUTNEXA — Portfolio Data Sync & UI Controller
   Fetches synced static portfolio data from ./data.json with local caching.
   ========================================================================== */

(() => {
  'use strict';

  const DATA_URL = './data.json';
  const CACHE_KEY = 'cutnexa_data_cache_v1';
  const DEFAULT_BRAND = 'CUTNEXA';

  // Static fallback defaults used only if ./data.json is unavailable
  const FALLBACK_PROFILE = {
    'Website Name': DEFAULT_BRAND,
    Name: 'Rakibul Malithya',
    Headline: 'Video Editor & Motion Graphics Artist crafting sharp, story-driven visuals.',
    Bio_Short:
      'Personal portfolio showcasing high-retention video edits, kinetic typography, and polished motion graphics.',
    About_Text:
      'I am Rakibul Malithya — welcome to CUTNEXA, my personal video editing and motion graphics portfolio based in Kolkata (originally from Karimpur, Nadia).\n\nEvery frame is cut with rhythm, clarity, and narrative intent. From fast-paced social reels and brand visuals to sleek title sequences and edits, my goal is to turn ideas into memorable motion that holds attention from the very first second.',
    Current_Location: 'Kolkata',
    Hometown: 'Karimpur, Nadia',
    Portfolio_URL: 'https://cutnexa.github.io/',
    Email: '',
    LinkedIn_URL: '',
    Instagram_URL: '',
    YouTube_URL: '',
    Facebook_URL: '',
    Phone: '',
  };

  const state = {
    brandName: DEFAULT_BRAND,
    profile: { ...FALLBACK_PROFILE },
    portfolio: [],
    experience: [],
    education: [],
    activeCategory: 'All',
    lastFocusedEl: null,
  };

  const els = {};

  function cacheElements() {
    els.header = document.getElementById('site-header');
    els.menuToggle = document.getElementById('menu-toggle');
    els.mobileDrawer = document.getElementById('mobile-drawer');
    els.navLinks = Array.from(document.querySelectorAll('.nav-link'));
    els.mobileNavLinks = Array.from(document.querySelectorAll('.mobile-nav-link'));

    els.navBrandLink = document.getElementById('nav-brand-link');
    els.navBrandWordmark = document.getElementById('nav-brand-wordmark');
    els.heroBrandTitle = document.getElementById('hero-brand-title');
    els.heroFounderName = document.getElementById('hero-founder-name');
    els.heroLocation = document.getElementById('hero-location');
    els.heroHeadline = document.getElementById('hero-headline');
    els.heroBio = document.getElementById('hero-bio');

    els.cmsBanner = document.getElementById('cms-banner');
    els.cmsBannerText = document.getElementById('cms-banner-text');
    els.cmsRetryBtn = document.getElementById('cms-retry-btn');

    els.metricProjects = document.getElementById('metric-projects');
    els.metricRoles = document.getElementById('metric-roles');
    els.metricTools = document.getElementById('metric-tools');
    els.metricBase = document.getElementById('metric-base');

    els.portfolioFilters = document.getElementById('portfolio-filters');
    els.portfolioGrid = document.getElementById('portfolio-grid');

    els.aboutBrandName = document.getElementById('about-brand-name');
    els.aboutPersonLabel = document.getElementById('about-person-label');
    els.aboutText = document.getElementById('about-text');
    els.aboutCurrentLocation = document.getElementById('about-current-location');
    els.aboutHometown = document.getElementById('about-hometown');
    els.aboutToolsCloud = document.getElementById('about-tools-cloud');

    els.experienceList = document.getElementById('experience-list');
    els.educationGrid = document.getElementById('education-grid');

    els.contactBrandName = document.getElementById('contact-brand-name');
    els.contactEmailLink = document.getElementById('contact-email-link');
    els.contactEmailLabel = document.getElementById('contact-email-label');
    els.copyEmailBtn = document.getElementById('copy-email-btn');
    els.contactPhoneLink = document.getElementById('contact-phone-link');
    els.contactPhoneLabel = document.getElementById('contact-phone-label');
    els.contactWhatsappLink = document.getElementById('contact-whatsapp-link');
    els.contactFallbackNote = document.getElementById('contact-fallback-note');
    els.socialLinks = document.getElementById('social-links');

    els.footerBrandLink = document.getElementById('footer-brand-link');
    els.footerBrandWordmark = document.getElementById('footer-brand-wordmark');
    els.footerFounderName = document.getElementById('footer-founder-name');
    els.footerLocation = document.getElementById('footer-location');
    els.footerYear = document.getElementById('footer-year');
    els.footerCopyBrand = document.getElementById('footer-copy-brand');
    els.footerCopyFounder = document.getElementById('footer-copy-founder');

    els.schemaJsonLd = document.getElementById('schema-jsonld');

    els.videoModal = document.getElementById('video-modal');
    els.modalPlayerFrame = document.querySelector('.modal-player-frame');
    els.modalCategory = document.getElementById('modal-category');
    els.modalTitle = document.getElementById('modal-title');
    els.modalCloseBtn = document.getElementById('modal-close-btn');
    els.modalLoader = document.getElementById('modal-loader');
    els.modalIframe = document.getElementById('modal-iframe');
    els.modalTools = document.getElementById('modal-tools');
    els.modalExternalLink = document.getElementById('modal-external-link');
    els.modalExternalLabel = document.getElementById('modal-external-label');

    els.toast = document.getElementById('toast');
  }

  /* ------------------------------------------------------------------------
     Normalization & Security Helpers
     ------------------------------------------------------------------------ */

  function cleanString(value) {
    if (value === null || value === undefined) return '';
    return String(value).trim();
  }

  function isShown(item) {
    if (!item || typeof item !== 'object') return false;
    const raw = item.Show;
    if (raw === true) return true;
    const val = cleanString(raw).toLowerCase();
    return val === 'yes' || val === 'true' || val === '1';
  }

  function sortByOrder(items, direction = 'asc') {
    if (!Array.isArray(items)) return [];
    const descending = direction === 'desc';
    return items
      .map((item, index) => {
        const raw = item && item.Order;
        const parsed = Number(raw);
        const hasOrder = cleanString(raw) !== '' && Number.isFinite(parsed);
        return {
          item,
          index,
          hasOrder,
          order: hasOrder ? parsed : Number.POSITIVE_INFINITY,
        };
      })
      .sort((a, b) => {
        if (a.hasOrder !== b.hasOrder) return a.hasOrder ? -1 : 1;
        if (a.hasOrder && a.order !== b.order) {
          return descending ? b.order - a.order : a.order - b.order;
        }
        return a.index - b.index;
      })
      .map((entry) => entry.item);
  }

  function getBrandName(profile) {
    if (!profile || typeof profile !== 'object') return DEFAULT_BRAND;
    return (
      cleanString(profile['Website Name']) ||
      cleanString(profile.Website_Name) ||
      cleanString(profile.WebsiteName) ||
      DEFAULT_BRAND
    );
  }

  function getField(profile, candidates) {
    if (!profile || typeof profile !== 'object') return '';
    for (const key of candidates) {
      const val = cleanString(profile[key]);
      if (val) return val;
    }
    const lowerMap = {};
    Object.keys(profile).forEach((k) => {
      lowerMap[k.toLowerCase()] = profile[k];
    });
    for (const key of candidates) {
      const val = cleanString(lowerMap[key.toLowerCase()]);
      if (val) return val;
    }
    return '';
  }

  function extractUrl(raw) {
    const str = cleanString(raw);
    if (!str) return '';

    // Handle markdown-wrapped URLs such as [https://...](https://...)
    const mdMatch = str.match(/\[[^\]]*\]\(([^)\s]+)\)/i);
    let candidate = (mdMatch ? mdMatch[1] : str).trim();
    if (!candidate) return '';

    // Reject explicitly unsafe or non-web schemes
    if (/^(?:javascript|data|vbscript|mailto|tel):/i.test(candidate)) {
      return '';
    }

    // Normalize protocol-relative or bare domain URLs (e.g. linkedin.com/in/editan)
    if (candidate.startsWith('//')) {
      candidate = `https:${candidate}`;
    } else if (!/^https?:\/\//i.test(candidate)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(candidate)) {
        return '';
      }
      if (/^[^\s/]+\.[^\s]+/.test(candidate)) {
        candidate = `https://${candidate}`;
      } else {
        return '';
      }
    }

    try {
      const parsed = new URL(candidate);
      if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && parsed.hostname) {
        return parsed.href;
      }
    } catch {
      return '';
    }
    return '';
  }

  function extractDriveId(url) {
    if (!url) return '';
    const patterns = [
      /drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i,
      /drive\.google\.com\/(?:open|uc|thumbnail)\?[^#]*\bid=([a-zA-Z0-9_-]+)/i,
      /lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/i,
    ];
    for (const pattern of patterns) {
      const match = url.match(pattern);
      if (match && match[1]) return match[1];
    }
    return '';
  }

  function normalizeVideoEmbed(raw) {
    const url = extractUrl(raw);
    if (!url) {
      return { embedUrl: '', externalUrl: '', provider: 'unknown', driveId: '', isVertical: false };
    }

    const driveId = extractDriveId(url);
    if (driveId) {
      return {
        embedUrl: `https://drive.google.com/file/d/${driveId}/preview`,
        externalUrl: `https://drive.google.com/file/d/${driveId}/view`,
        provider: 'drive',
        driveId,
        isVertical: false,
      };
    }

    // YouTube & YouTube Shorts support
    const ytMatch = url.match(
      /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/i
    );
    if (ytMatch && ytMatch[1]) {
      const id = ytMatch[1];
      const isVertical = /youtube\.com\/shorts\//i.test(url);
      return {
        embedUrl: `https://www.youtube-nocookie.com/embed/${id}?rel=0&autoplay=1`,
        externalUrl: isVertical ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`,
        provider: 'youtube',
        driveId: '',
        isVertical,
      };
    }

    // Vimeo support
    const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
    if (vimeoMatch && vimeoMatch[1]) {
      const id = vimeoMatch[1];
      return {
        embedUrl: `https://player.vimeo.com/video/${id}?autoplay=1`,
        externalUrl: `https://vimeo.com/${id}`,
        provider: 'vimeo',
        driveId: '',
        isVertical: false,
      };
    }

    return { embedUrl: url, externalUrl: url, provider: 'external', driveId: '', isVertical: false };
  }

  function buildWhatsAppUrl(phone) {
    let digits = cleanString(phone).replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('00')) {
      digits = digits.slice(2);
    }
    if (digits.length === 11 && digits.startsWith('0')) {
      digits = digits.slice(1);
    }
    if (digits.length === 10) {
      digits = `91${digits}`;
    }
    if (digits.length < 10 || digits.length > 15) return '';
    return `https://wa.me/${digits}`;
  }

  function getThumbnailCandidates(thumbRaw, embedRaw) {
    const candidates = [];
    const seen = new Set();

    const add = (u) => {
      if (u && !seen.has(u)) {
        seen.add(u);
        candidates.push(u);
      }
    };

    const thumbUrl = extractUrl(thumbRaw);
    if (thumbUrl) {
      const thumbDriveId = extractDriveId(thumbUrl);
      if (thumbDriveId) {
        add(`https://drive.google.com/thumbnail?id=${thumbDriveId}&sz=w1200`);
        add(`https://lh3.googleusercontent.com/d/${thumbDriveId}=w1200`);
      } else {
        add(thumbUrl);
      }
    }

    const embedInfo = normalizeVideoEmbed(embedRaw);
    if (embedInfo.driveId) {
      add(`https://drive.google.com/thumbnail?id=${embedInfo.driveId}&sz=w1200`);
      add(`https://lh3.googleusercontent.com/d/${embedInfo.driveId}=w1200`);
    } else if (embedInfo.provider === 'youtube') {
      const ytIdMatch = embedInfo.embedUrl.match(/\/embed\/([a-zA-Z0-9_-]+)/i);
      if (ytIdMatch && ytIdMatch[1]) {
        add(`https://i.ytimg.com/vi/${ytIdMatch[1]}/hqdefault.jpg`);
      }
    }

    return candidates;
  }

  function splitTokens(raw) {
    const str = cleanString(raw);
    if (!str) return [];
    return str
      .split(/[,|;•\n]+/)
      .map((token) => token.trim())
      .filter(Boolean);
  }

  function splitHighlights(raw) {
    const str = cleanString(raw);
    if (!str) return [];
    return str
      .split(/(?:\r?\n|•)+/)
      .map((line) => line.replace(/^[-–—*]\s*/, '').trim())
      .filter(Boolean);
  }

  function shortLocationLabel(location) {
    const cleaned = cleanString(location);
    if (!cleaned) return 'Kolkata';
    if (/kolkata/i.test(cleaned)) return 'Kolkata, India';
    const parts = cleaned.split(',').map((p) => p.trim()).filter(Boolean);
    return parts.slice(0, 2).join(', ') || cleaned;
  }

  function shortCityLabel(location) {
    const cleaned = cleanString(location);
    if (!cleaned) return 'Kolkata';
    if (/kolkata/i.test(cleaned)) return 'Kolkata';
    const parts = cleaned.split(',').map((p) => p.trim()).filter(Boolean);
    return parts[0] || 'Kolkata';
  }

  function makeEl(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function createSvg(pathStrings, { width = 18, height = 18, fill = 'none', stroke = 'currentColor', strokeWidth = 2 } = {}) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.setAttribute('fill', fill);
    if (stroke !== 'none') {
      svg.setAttribute('stroke', stroke);
      svg.setAttribute('stroke-width', String(strokeWidth));
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
    }
    svg.setAttribute('aria-hidden', 'true');
    for (const d of pathStrings) {
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    }
    return svg;
  }

  /* ------------------------------------------------------------------------
     Data Fetch & Local Cache
     ------------------------------------------------------------------------ */

  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.status === 'success') return parsed;
    } catch {
      return null;
    }
    return null;
  }

  function writeCache(payload) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ ...payload, _cachedAt: Date.now() }));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }

  function applyPayload(payload) {
    const incomingProfile =
      payload && typeof payload.profile === 'object' && payload.profile
        ? payload.profile
        : payload && typeof payload.Profile_About === 'object' && payload.Profile_About
        ? payload.Profile_About
        : {};
    const mergedProfile = { ...FALLBACK_PROFILE };
    for (const key of Object.keys(incomingProfile)) {
      const val = cleanString(incomingProfile[key]);
      if (val) mergedProfile[key] = val;
    }

    state.profile = mergedProfile;
    state.brandName = getBrandName(mergedProfile);
    state.portfolio = sortByOrder((payload && Array.isArray(payload.portfolio) ? payload.portfolio : []).filter(isShown), 'asc');
    // Always sort Experience newest-first (descending by numeric Order)
    state.experience = sortByOrder((payload && Array.isArray(payload.experience) ? payload.experience : []).filter(isShown), 'desc');
    state.education = sortByOrder((payload && Array.isArray(payload.education) ? payload.education : []).filter(isShown), 'asc');
  }

  function createLoadingIndicator() {
    const wrap = makeEl('div', 'loading-indicator');
    wrap.setAttribute('aria-live', 'polite');
    const dot = makeEl('span', 'pulse-dot');
    dot.setAttribute('aria-hidden', 'true');
    wrap.appendChild(dot);
    wrap.appendChild(makeEl('span', '', 'Loading...'));
    return wrap;
  }

  function createRetryButton() {
    const btn = makeEl('button', 'btn btn-glass btn-sm');
    btn.type = 'button';
    btn.appendChild(createSvg(['M21 12a9 9 0 1 1-2.64-6.36', 'M21 3v6h-6'], { width: 15, height: 15 }));
    btn.appendChild(makeEl('span', '', 'Retry'));
    btn.addEventListener('click', () => loadCmsData());
    return btn;
  }

  function renderLoadingSkeletons() {
    if (els.portfolioGrid) {
      els.portfolioGrid.textContent = '';
      els.portfolioGrid.appendChild(createLoadingIndicator());
      for (let i = 0; i < 3; i += 1) {
        const card = makeEl('article', 'glass-card portfolio-skeleton is-skeleton-card');
        card.setAttribute('aria-hidden', 'true');
        card.appendChild(makeEl('div', 'skeleton skeleton-thumb'));
        const body = makeEl('div', 'skeleton-body');
        body.appendChild(makeEl('span', 'skeleton skeleton-chip'));
        body.appendChild(makeEl('span', 'skeleton skeleton-line skeleton-md'));
        const row = makeEl('div', 'skeleton-chips-row');
        row.appendChild(makeEl('span', 'skeleton skeleton-chip-sm'));
        row.appendChild(makeEl('span', 'skeleton skeleton-chip-sm'));
        body.appendChild(row);
        card.appendChild(body);
        els.portfolioGrid.appendChild(card);
      }
    }

    if (els.experienceList) {
      els.experienceList.textContent = '';
      els.experienceList.appendChild(createLoadingIndicator());
      for (let i = 0; i < 2; i += 1) {
        const item = makeEl('div', 'timeline-item');
        item.setAttribute('aria-hidden', 'true');
        item.appendChild(makeEl('span', 'timeline-dot'));
        const card = makeEl('article', 'glass-card timeline-card is-skeleton-card');
        card.appendChild(makeEl('span', 'skeleton skeleton-chip'));
        card.appendChild(makeEl('span', 'skeleton skeleton-line skeleton-md'));
        card.appendChild(makeEl('span', 'skeleton skeleton-line'));
        card.appendChild(makeEl('span', 'skeleton skeleton-line skeleton-short'));
        item.appendChild(card);
        els.experienceList.appendChild(item);
      }
    }

    if (els.educationGrid) {
      els.educationGrid.textContent = '';
      els.educationGrid.appendChild(createLoadingIndicator());
      for (let i = 0; i < 2; i += 1) {
        const card = makeEl('article', 'glass-card edu-card is-skeleton-card');
        card.setAttribute('aria-hidden', 'true');
        card.appendChild(makeEl('span', 'skeleton skeleton-chip'));
        card.appendChild(makeEl('span', 'skeleton skeleton-line skeleton-md'));
        card.appendChild(makeEl('span', 'skeleton skeleton-line skeleton-short'));
        els.educationGrid.appendChild(card);
      }
    }

    if (els.contactFallbackNote) {
      els.contactFallbackNote.textContent = '';
      els.contactFallbackNote.appendChild(createLoadingIndicator());
      els.contactFallbackNote.hidden = false;
    }
  }

  function showBanner(message) {
    if (!els.cmsBanner || !els.cmsBannerText) return;
    els.cmsBannerText.textContent = message;
    els.cmsBanner.hidden = false;
  }

  function hideBanner() {
    if (!els.cmsBanner) return;
    els.cmsBanner.hidden = true;
  }

  async function loadCmsData() {
    if (els.cmsRetryBtn) els.cmsRetryBtn.disabled = true;
    hideBanner();
    renderLoadingSkeletons();

    try {
      const response = await fetch(DATA_URL, {
        method: 'GET',
        cache: 'no-cache',
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const rawText = await response.text();
      let payload;
      try {
        payload = JSON.parse(rawText);
      } catch {
        throw new Error('Non-JSON response');
      }

      if (!payload || payload.status !== 'success') {
        throw new Error('Unexpected payload status');
      }

      writeCache(payload);
      applyPayload(payload);
      hideBanner();
      renderAll({ usedLiveData: true });
    } catch {
      const cached = readCache();
      if (cached) {
        applyPayload(cached);
        showBanner('Showing saved content while reconnecting.');
        renderAll({ usedLiveData: false, usingCache: true });
      } else {
        applyPayload({});
        showBanner('Content is taking longer than usual to load. Please refresh the page.');
        renderAll({ usedLiveData: false, usingCache: false });
      }
    } finally {
      if (els.cmsRetryBtn) els.cmsRetryBtn.disabled = false;
    }
  }

  /* ------------------------------------------------------------------------
     Rendering
     ------------------------------------------------------------------------ */

  function renderAll(meta) {
    renderProfile();
    renderPortfolioFilters();
    renderPortfolioGrid(meta);
    renderExperience(meta);
    renderEducation(meta);
    renderContact();
    renderMetrics();
    observeReveals();
  }

  function renderBrandWordmark(el, brandName, accentClass) {
    if (!el) return;
    el.textContent = '';
    if (brandName.toUpperCase() === 'CUTNEXA') {
      el.appendChild(document.createTextNode('CUT'));
      el.appendChild(makeEl('span', accentClass, 'NEXA'));
    } else {
      el.textContent = brandName;
    }
  }

  function updateBrandMetadata(brandName, founderName, currentLocation, hometown, headline, bioShort) {
    const title = `${brandName} by ${founderName}`;
    const description = `${brandName} by ${founderName} — Personal portfolio based in ${currentLocation} (originally from ${hometown}).`;
    document.title = title;

    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', description);
    const ogSiteName = document.querySelector('meta[property="og:site_name"]');
    if (ogSiteName) ogSiteName.setAttribute('content', brandName);
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', title);
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', description);
    const twitterTitle = document.querySelector('meta[name="twitter:title"]');
    if (twitterTitle) twitterTitle.setAttribute('content', title);
    const twitterDesc = document.querySelector('meta[name="twitter:description"]');
    if (twitterDesc) twitterDesc.setAttribute('content', description);

    if (els.schemaJsonLd) {
      try {
        const schema = JSON.parse(els.schemaJsonLd.textContent);
        if (schema && Array.isArray(schema['@graph'])) {
          const cleanHeadline = cleanString(headline);
          const cleanBio = cleanString(bioShort);
          schema['@graph'].forEach((node) => {
            if (!node || typeof node !== 'object') return;
            if (node['@type'] === 'Organization') {
              node.name = brandName;
              node.description = description;
              if (!node.location || typeof node.location !== 'object') {
                node.location = { '@type': 'Place', name: currentLocation };
              } else {
                node.location.name = currentLocation;
              }
            } else if (node['@type'] === 'WebSite') {
              node.name = brandName;
              node.description = cleanBio || description;
            } else if (node['@type'] === 'Person') {
              node.name = founderName;
              node.description = description;
              if (cleanHeadline) {
                node.jobTitle = cleanHeadline;
              }
              if (!node.homeLocation || typeof node.homeLocation !== 'object') {
                node.homeLocation = {
                  '@type': 'Place',
                  name: currentLocation,
                  address: {
                    '@type': 'PostalAddress',
                    addressLocality: currentLocation,
                    addressCountry: 'IN',
                  },
                };
              } else {
                node.homeLocation.name = currentLocation;
                if (!node.homeLocation.address || typeof node.homeLocation.address !== 'object') {
                  node.homeLocation.address = {
                    '@type': 'PostalAddress',
                    addressLocality: currentLocation,
                    addressCountry: 'IN',
                  };
                } else {
                  node.homeLocation.address.addressLocality = currentLocation;
                  node.homeLocation.address.addressCountry = node.homeLocation.address.addressCountry || 'IN';
                }
              }
              if (!node.birthPlace || typeof node.birthPlace !== 'object') {
                node.birthPlace = { '@type': 'Place', name: hometown };
              } else {
                node.birthPlace.name = hometown;
              }
            }
          });
          els.schemaJsonLd.textContent = JSON.stringify(schema, null, 2);
        }
      } catch {
        // Leave existing static JSON-LD untouched if parsing fails
      }
    }
  }

  function renderProfile() {
    const p = state.profile;
    const brandName = state.brandName || DEFAULT_BRAND;
    const founderName = p.Name || FALLBACK_PROFILE.Name;
    const currentLocation = p.Current_Location || FALLBACK_PROFILE.Current_Location;
    const hometown = p.Hometown || FALLBACK_PROFILE.Hometown;

    renderBrandWordmark(els.navBrandWordmark, brandName, 'brand-accent');
    renderBrandWordmark(els.footerBrandWordmark, brandName, 'brand-accent');
    renderBrandWordmark(els.heroBrandTitle, brandName, 'brand-gradient');
    if (els.navBrandLink) els.navBrandLink.setAttribute('aria-label', `${brandName} Home`);
    if (els.footerBrandLink) els.footerBrandLink.setAttribute('aria-label', `${brandName} Home`);
    if (els.aboutBrandName) els.aboutBrandName.textContent = brandName;
    if (els.contactBrandName) els.contactBrandName.textContent = brandName;
    if (els.footerCopyBrand) els.footerCopyBrand.textContent = brandName;
    if (els.footerCopyFounder) els.footerCopyFounder.textContent = founderName;
    if (els.footerFounderName) els.footerFounderName.textContent = founderName;
    if (els.footerLocation) els.footerLocation.textContent = currentLocation;

    updateBrandMetadata(brandName, founderName, currentLocation, hometown, p.Headline, p.Bio_Short);

    if (els.heroFounderName) {
      els.heroFounderName.textContent = founderName;
    }
    if (els.heroLocation) {
      els.heroLocation.textContent = shortLocationLabel(currentLocation);
    }
    if (els.heroHeadline) {
      els.heroHeadline.removeAttribute('data-loading');
      els.heroHeadline.textContent = p.Headline || FALLBACK_PROFILE.Headline;
    }
    if (els.heroBio) {
      els.heroBio.removeAttribute('data-loading');
      els.heroBio.textContent = p.Bio_Short || FALLBACK_PROFILE.Bio_Short;
    }
    if (els.aboutPersonLabel) {
      els.aboutPersonLabel.textContent = `${founderName} · Personal Portfolio`;
    }
    if (els.aboutText) {
      els.aboutText.removeAttribute('data-loading');
      els.aboutText.textContent = '';
      const rawAbout = cleanString(p.About_Text || FALLBACK_PROFILE.About_Text);
      const paragraphs = rawAbout
        .split(/\r?\n+/)
        .map((para) => para.trim())
        .filter(Boolean);
      if (paragraphs.length === 0) {
        els.aboutText.appendChild(makeEl('p', '', FALLBACK_PROFILE.About_Text));
      } else {
        paragraphs.forEach((para) => {
          els.aboutText.appendChild(makeEl('p', '', para));
        });
      }
    }
    if (els.aboutCurrentLocation) {
      els.aboutCurrentLocation.textContent = currentLocation;
    }
    if (els.aboutHometown) {
      els.aboutHometown.textContent = hometown;
    }

    // Aggregate unique tools & skills from portfolio and experience
    const tools = collectUniqueTools();
    if (els.aboutToolsCloud) {
      els.aboutToolsCloud.textContent = '';
      const list = tools.length > 0 ? tools.slice(0, 14) : ['Video Editing', 'Motion Graphics', 'Color Grading', 'Visual Storytelling'];
      list.forEach((tool) => {
        els.aboutToolsCloud.appendChild(makeEl('span', 'chip', tool));
      });
    }
  }

  function collectUniqueTools() {
    const seen = new Set();
    const result = [];
    const add = (token) => {
      const key = token.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        result.push(token);
      }
    };
    state.portfolio.forEach((item) => splitTokens(item.Tools_Used).forEach(add));
    state.experience.forEach((item) => splitTokens(item.Skills).forEach(add));
    return result;
  }

  function renderMetrics() {
    const toolCount = collectUniqueTools().length;
    if (els.metricProjects) {
      els.metricProjects.textContent = state.portfolio.length > 0 ? String(state.portfolio.length) : '—';
    }
    if (els.metricRoles) {
      els.metricRoles.textContent = state.experience.length > 0 ? String(state.experience.length) : '—';
    }
    if (els.metricTools) {
      els.metricTools.textContent = toolCount > 0 ? String(toolCount) : '—';
    }
    if (els.metricBase) {
      els.metricBase.textContent = shortCityLabel(state.profile.Current_Location);
    }
  }

  function renderPortfolioFilters() {
    if (!els.portfolioFilters) return;
    els.portfolioFilters.textContent = '';

    const categories = [];
    const seen = new Set();
    state.portfolio.forEach((item) => {
      const cat = cleanString(item.Category);
      if (cat && !seen.has(cat.toLowerCase())) {
        seen.add(cat.toLowerCase());
        categories.push(cat);
      }
    });

    if (categories.length <= 1) {
      state.activeCategory = 'All';
      els.portfolioFilters.hidden = true;
      return;
    }

    const allCats = ['All', ...categories];
    if (!allCats.includes(state.activeCategory)) {
      state.activeCategory = 'All';
    }

    allCats.forEach((category) => {
      const btn = makeEl('button', 'filter-pill', category);
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(state.activeCategory === category));
      btn.addEventListener('click', () => {
        state.activeCategory = category;
        renderPortfolioFilters();
        renderPortfolioGrid({ usedLiveData: true });
      });
      els.portfolioFilters.appendChild(btn);
    });

    els.portfolioFilters.hidden = false;
  }

  function createFallbackThumb() {
    const fallback = makeEl('div', 'portfolio-thumb-fallback');
    fallback.appendChild(makeEl('span', 'fallback-monogram', state.brandName || DEFAULT_BRAND));
    return fallback;
  }

  function renderPortfolioGrid(meta = {}) {
    if (!els.portfolioGrid) return;
    els.portfolioGrid.textContent = '';

    const items =
      state.activeCategory === 'All'
        ? state.portfolio
        : state.portfolio.filter((item) => cleanString(item.Category) === state.activeCategory);

    if (items.length === 0) {
      const empty = makeEl('div', 'glass-card empty-state');
      const iconWrap = makeEl('span', 'empty-state-icon');
      iconWrap.appendChild(createSvg(['M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z', 'M10 9l5 3-5 3V9z'], { width: 24, height: 24 }));
      empty.appendChild(iconWrap);
      if (meta.usedLiveData || meta.usingCache) {
        empty.appendChild(makeEl('h3', 'empty-state-title', 'No projects in this category yet'));
        empty.appendChild(makeEl('p', 'empty-state-text', 'Select another filter to view additional work.'));
      } else {
        empty.appendChild(makeEl('p', 'empty-state-text', 'Content is taking longer than usual to load. Please refresh the page.'));
        empty.appendChild(createRetryButton());
      }
      els.portfolioGrid.appendChild(empty);
      return;
    }

    items.forEach((item) => {
      const title = cleanString(item.Title) || 'Untitled Project';
      const category = cleanString(item.Category);
      const tools = splitTokens(item.Tools_Used);
      const videoInfo = normalizeVideoEmbed(item.Drive_Embed_Link);
      const hasVideo = Boolean(videoInfo.embedUrl);
      const thumbCandidates = getThumbnailCandidates(item.Thumbnail_URL, item.Drive_Embed_Link);

      const card = makeEl(hasVideo ? 'button' : 'article', hasVideo ? 'glass-card portfolio-card' : 'glass-card portfolio-card is-static');
      if (hasVideo) {
        card.type = 'button';
        card.setAttribute('aria-label', `Play preview: ${title}`);
      }

      const thumbWrap = makeEl('div', 'portfolio-thumb-wrap');
      if (thumbCandidates.length > 0) {
        const img = document.createElement('img');
        img.className = 'portfolio-thumb-img';
        img.alt = `${title} preview thumbnail`;
        img.loading = 'lazy';
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';

        let candidateIndex = 0;
        img.src = thumbCandidates[candidateIndex];
        img.addEventListener('error', () => {
          candidateIndex += 1;
          if (candidateIndex < thumbCandidates.length) {
            img.src = thumbCandidates[candidateIndex];
          } else {
            img.remove();
            thumbWrap.insertBefore(createFallbackThumb(), thumbWrap.firstChild);
          }
        });
        thumbWrap.appendChild(img);
      } else {
        thumbWrap.appendChild(createFallbackThumb());
      }

      if (category) {
        const badgeWrap = makeEl('div', 'portfolio-thumb-badge');
        badgeWrap.appendChild(makeEl('span', 'badge-category', category));
        thumbWrap.appendChild(badgeWrap);
      }

      if (hasVideo) {
        const overlay = makeEl('div', 'portfolio-thumb-overlay');
        const playCircle = makeEl('span', 'play-btn-visual');
        playCircle.appendChild(createSvg(['M8 5.5L19 12L8 18.5V5.5Z'], { width: 22, height: 22, fill: 'currentColor', stroke: 'none' }));
        overlay.appendChild(playCircle);
        thumbWrap.appendChild(overlay);
      }

      const metaDiv = makeEl('div', 'portfolio-meta');
      metaDiv.appendChild(makeEl('h3', 'portfolio-title', title));

      const footer = makeEl('div', 'portfolio-card-footer');
      const chips = makeEl('div', 'chip-cloud');
      tools.slice(0, 3).forEach((tool) => {
        chips.appendChild(makeEl('span', 'chip', tool));
      });
      footer.appendChild(chips);

      if (hasVideo) {
        const watchHint = makeEl('span', 'portfolio-watch-hint');
        watchHint.appendChild(document.createTextNode('Watch'));
        watchHint.appendChild(createSvg(['M7 17L17 7', 'M7 7h10v10'], { width: 13, height: 13 }));
        footer.appendChild(watchHint);
      }

      metaDiv.appendChild(footer);
      card.appendChild(thumbWrap);
      card.appendChild(metaDiv);

      if (hasVideo) {
        card.addEventListener('click', () => openVideoModal(item, videoInfo));
      }
      els.portfolioGrid.appendChild(card);
    });
  }

  function renderExperience(meta = {}) {
    if (!els.experienceList) return;
    els.experienceList.textContent = '';

    if (state.experience.length === 0) {
      const empty = makeEl('div', 'glass-card empty-state');
      if (meta.usedLiveData || meta.usingCache) {
        empty.appendChild(makeEl('p', 'empty-state-text', 'No experience entries to display right now.'));
      } else {
        empty.appendChild(makeEl('p', 'empty-state-text', 'Content is taking longer than usual to load. Please refresh the page.'));
        empty.appendChild(createRetryButton());
      }
      els.experienceList.appendChild(empty);
      return;
    }

    state.experience.forEach((exp) => {
      const wrapper = makeEl('div', 'timeline-item reveal is-visible');
      wrapper.appendChild(makeEl('span', 'timeline-dot'));

      const card = makeEl('article', 'glass-card timeline-card');
      const top = makeEl('div', 'timeline-top');

      const roleGroup = document.createElement('div');
      roleGroup.appendChild(makeEl('h3', 'timeline-role', cleanString(exp.Role) || 'Creative Role'));
      const companyLine = [cleanString(exp.Company), cleanString(exp.Location)].filter(Boolean).join(' · ');
      if (companyLine) {
        roleGroup.appendChild(makeEl('p', 'timeline-company', companyLine));
      }
      top.appendChild(roleGroup);

      const metaPills = makeEl('div', 'timeline-meta-pills');
      if (cleanString(exp.Duration)) {
        metaPills.appendChild(makeEl('span', 'meta-pill meta-pill-accent', cleanString(exp.Duration)));
      }
      if (cleanString(exp.Type)) {
        metaPills.appendChild(makeEl('span', 'meta-pill', cleanString(exp.Type)));
      }
      if (metaPills.childNodes.length > 0) {
        top.appendChild(metaPills);
      }

      card.appendChild(top);

      const highlights = splitHighlights(exp.Highlights);
      if (highlights.length > 1) {
        const ul = makeEl('ul', 'timeline-highlights');
        highlights.forEach((line) => ul.appendChild(makeEl('li', '', line)));
        card.appendChild(ul);
      } else if (highlights.length === 1) {
        card.appendChild(makeEl('p', 'timeline-text', highlights[0]));
      }

      const skills = splitTokens(exp.Skills);
      if (skills.length > 0) {
        const skillCloud = makeEl('div', 'chip-cloud');
        skills.forEach((skill) => skillCloud.appendChild(makeEl('span', 'chip', skill)));
        card.appendChild(skillCloud);
      }

      wrapper.appendChild(card);
      els.experienceList.appendChild(wrapper);
    });
  }

  function renderEducation(meta = {}) {
    if (!els.educationGrid) return;
    els.educationGrid.textContent = '';

    if (state.education.length === 0) {
      const empty = makeEl('div', 'glass-card empty-state');
      if (meta.usedLiveData || meta.usingCache) {
        empty.appendChild(makeEl('p', 'empty-state-text', 'No education entries to display right now.'));
      } else {
        empty.appendChild(makeEl('p', 'empty-state-text', 'Content is taking longer than usual to load. Please refresh the page.'));
        empty.appendChild(createRetryButton());
      }
      els.educationGrid.appendChild(empty);
      return;
    }

    state.education.forEach((edu) => {
      const card = makeEl('article', 'glass-card edu-card reveal is-visible');

      const top = makeEl('div', 'edu-top');
      if (cleanString(edu.Duration)) {
        top.appendChild(makeEl('span', 'meta-pill meta-pill-accent', cleanString(edu.Duration)));
      }
      if (cleanString(edu.Grade)) {
        top.appendChild(makeEl('span', 'meta-pill', cleanString(edu.Grade)));
      }
      if (top.childNodes.length > 0) {
        card.appendChild(top);
      }

      card.appendChild(makeEl('h3', 'edu-degree', cleanString(edu.Degree) || 'Degree'));
      if (cleanString(edu.Institution)) {
        card.appendChild(makeEl('p', 'edu-institution', cleanString(edu.Institution)));
      }

      const highlights = splitHighlights(edu.Highlights);
      if (highlights.length > 1) {
        const ul = makeEl('ul', 'timeline-highlights');
        highlights.forEach((line) => ul.appendChild(makeEl('li', '', line)));
        card.appendChild(ul);
      } else if (highlights.length === 1) {
        card.appendChild(makeEl('p', 'timeline-text', highlights[0]));
      }

      els.educationGrid.appendChild(card);
    });
  }

  function renderContact() {
    const p = state.profile;
    const email = cleanString(p.Email);
    const phone = cleanString(p.Phone);
    let hasDirectContact = false;

    if (email) {
      hasDirectContact = true;
      els.contactEmailLink.href = `mailto:${email}`;
      els.contactEmailLabel.textContent = email;
      els.contactEmailLink.hidden = false;
      els.copyEmailBtn.hidden = false;
    } else {
      els.contactEmailLink.hidden = true;
      els.copyEmailBtn.hidden = true;
    }

    if (phone) {
      hasDirectContact = true;
      const sanitizedTel = phone.replace(/[^\d+]/g, '');
      els.contactPhoneLink.href = `tel:${sanitizedTel || phone}`;
      els.contactPhoneLabel.textContent = phone;
      els.contactPhoneLink.hidden = false;
    } else {
      els.contactPhoneLink.hidden = true;
    }

    if (els.contactWhatsappLink) {
      const waUrl = buildWhatsAppUrl(phone);
      if (waUrl) {
        hasDirectContact = true;
        els.contactWhatsappLink.href = waUrl;
        els.contactWhatsappLink.hidden = false;
      } else {
        els.contactWhatsappLink.hidden = true;
      }
    }

    if (els.socialLinks) {
      els.socialLinks.textContent = '';
      // Explicitly exclude Portfolio_URL because this site itself is the portfolio
      const socials = [
        { key: 'Instagram_URL', label: 'Instagram', url: extractUrl(getField(p, ['Instagram_URL', 'Instagram'])) },
        { key: 'YouTube_URL', label: 'YouTube', url: extractUrl(getField(p, ['YouTube_URL', 'Youtube_URL', 'YouTube', 'Youtube'])) },
        { key: 'Facebook_URL', label: 'Facebook', url: extractUrl(getField(p, ['Facebook_URL', 'Facebook'])) },
        { key: 'LinkedIn_URL', label: 'LinkedIn', url: extractUrl(getField(p, ['LinkedIn_URL', 'Linkedin_URL', 'LinkedIn', 'Linkedin'])) },
      ].filter((item) => item.key !== 'Portfolio_URL' && Boolean(item.url));

      socials.forEach((social) => {
        const a = makeEl('a', 'social-pill');
        a.href = social.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.appendChild(document.createTextNode(social.label));
        a.appendChild(createSvg(['M7 17L17 7', 'M7 7h10v10'], { width: 14, height: 14 }));
        els.socialLinks.appendChild(a);
      });

      els.socialLinks.hidden = socials.length === 0;
      if (socials.length > 0) hasDirectContact = true;
    }

    if (els.contactFallbackNote) {
      if (hasDirectContact) {
        els.contactFallbackNote.hidden = true;
      } else {
        els.contactFallbackNote.textContent = 'Content is taking longer than usual to load. Please refresh the page.';
        els.contactFallbackNote.hidden = false;
      }
    }
  }

  /* ------------------------------------------------------------------------
     Video Lightbox Modal
     ------------------------------------------------------------------------ */

  function openVideoModal(item, videoInfo) {
    if (!els.videoModal || !videoInfo || !videoInfo.embedUrl) return;

    state.lastFocusedEl = document.activeElement;

    const title = cleanString(item.Title) || 'Project Preview';
    const category = cleanString(item.Category);
    const tools = splitTokens(item.Tools_Used);

    els.modalTitle.textContent = title;

    if (category) {
      els.modalCategory.textContent = category;
      els.modalCategory.hidden = false;
    } else {
      els.modalCategory.hidden = true;
    }

    els.modalTools.textContent = '';
    tools.forEach((tool) => els.modalTools.appendChild(makeEl('span', 'chip', tool)));

    if (videoInfo.externalUrl) {
      els.modalExternalLink.href = videoInfo.externalUrl;
      els.modalExternalLabel.textContent =
        videoInfo.provider === 'drive'
          ? 'Open in Google Drive'
          : videoInfo.provider === 'youtube'
          ? 'Watch on YouTube'
          : videoInfo.provider === 'vimeo'
          ? 'Watch on Vimeo'
          : 'Open Project Link';
      els.modalExternalLink.hidden = false;
    } else {
      els.modalExternalLink.hidden = true;
    }

    if (els.modalPlayerFrame) {
      els.modalPlayerFrame.classList.toggle('is-vertical', Boolean(videoInfo.isVertical));
    }

    els.modalLoader.hidden = false;
    els.modalIframe.src = videoInfo.embedUrl;

    els.videoModal.hidden = false;
    document.body.classList.add('modal-open');
    els.modalCloseBtn.focus();
  }

  function closeVideoModal() {
    if (!els.videoModal || els.videoModal.hidden) return;
    els.videoModal.hidden = true;
    document.body.classList.remove('modal-open');
    if (els.modalPlayerFrame) {
      els.modalPlayerFrame.classList.remove('is-vertical');
    }
    // Unload iframe immediately so audio/video playback stops
    els.modalIframe.src = '';
    els.modalLoader.hidden = false;
    if (state.lastFocusedEl && typeof state.lastFocusedEl.focus === 'function') {
      state.lastFocusedEl.focus();
    }
  }

  /* ------------------------------------------------------------------------
     Toast Notification
     ------------------------------------------------------------------------ */

  let toastTimer = null;

  function showToast(message) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2600);
  }

  async function copyEmailToClipboard() {
    const email = cleanString(state.profile.Email);
    if (!email) return;
    try {
      await navigator.clipboard.writeText(email);
      showToast('Email copied to clipboard');
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = email;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        showToast('Email copied to clipboard');
      } catch {
        showToast(email);
      }
      textarea.remove();
    }
  }

  /* ------------------------------------------------------------------------
     Navigation, Scroll Effects & Listeners
     ------------------------------------------------------------------------ */

  function toggleMobileDrawer(forceOpen) {
    if (!els.menuToggle || !els.mobileDrawer) return;
    const isExpanded = els.menuToggle.getAttribute('aria-expanded') === 'true';
    const nextState = typeof forceOpen === 'boolean' ? forceOpen : !isExpanded;
    els.menuToggle.setAttribute('aria-expanded', String(nextState));
    els.mobileDrawer.hidden = !nextState;
  }

  function observeReveals() {
    const items = document.querySelectorAll('.reveal:not(.is-visible)');
    if (!items.length) return;

    if (!('IntersectionObserver' in window)) {
      items.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries, obs) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -30px 0px' }
    );

    items.forEach((el) => observer.observe(el));
  }

  function setupScrollSpy() {
    const sections = ['portfolio', 'about', 'experience', 'education', 'contact']
      .map((id) => document.getElementById(id))
      .filter(Boolean);

    if (!('IntersectionObserver' in window) || !sections.length) return;

    const spy = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const activeId = entry.target.id;
            els.navLinks.forEach((link) => {
              link.classList.toggle('active', link.getAttribute('data-nav') === activeId);
            });
          }
        });
      },
      { rootMargin: '-40% 0px -50% 0px', threshold: 0 }
    );

    sections.forEach((sec) => spy.observe(sec));
  }

  function bindEvents() {
    window.addEventListener(
      'scroll',
      () => {
        if (els.header) {
          els.header.classList.toggle('scrolled', window.scrollY > 18);
        }
      },
      { passive: true }
    );

    if (els.menuToggle) {
      els.menuToggle.addEventListener('click', () => toggleMobileDrawer());
    }

    els.mobileNavLinks.forEach((link) => {
      link.addEventListener('click', () => toggleMobileDrawer(false));
    });

    if (els.cmsRetryBtn) {
      els.cmsRetryBtn.addEventListener('click', () => loadCmsData());
    }

    if (els.copyEmailBtn) {
      els.copyEmailBtn.addEventListener('click', copyEmailToClipboard);
    }

    if (els.modalCloseBtn) {
      els.modalCloseBtn.addEventListener('click', closeVideoModal);
    }

    if (els.modalIframe) {
      els.modalIframe.addEventListener('load', () => {
        if (els.modalIframe.src && els.modalLoader) {
          els.modalLoader.hidden = true;
        }
      });
    }

    if (els.videoModal) {
      els.videoModal.addEventListener('click', (event) => {
        if (event.target === els.videoModal) {
          closeVideoModal();
        }
      });
    }

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (els.videoModal && !els.videoModal.hidden) {
          closeVideoModal();
        } else if (els.mobileDrawer && !els.mobileDrawer.hidden) {
          toggleMobileDrawer(false);
        }
      }
    });
  }

  /* ------------------------------------------------------------------------
     Init
     ------------------------------------------------------------------------ */

  function init() {
    cacheElements();
    if (els.footerYear) {
      els.footerYear.textContent = String(new Date().getFullYear());
    }
    bindEvents();
    observeReveals();
    setupScrollSpy();
    loadCmsData();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
