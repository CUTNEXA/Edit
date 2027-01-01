/* ==========================================================================
   CUTNEXA — Blog & Journal Controller
   Reads blog posts from ./data.json with category filters, featured latest
   post, safe HTML reader modal, and dynamic BlogPosting JSON-LD schema.
   ========================================================================== */

(() => {
  'use strict';

  const DATA_URL = './data.json';
  const CACHE_KEY = 'cutnexa_data_cache_v1';
  const SITE_ORIGIN = 'https://cutnexa.github.io/';
  const DEFAULT_BRAND = 'CUTNEXA';
  const DEFAULT_AUTHOR = 'Rakibul Malithya';
  const DEFAULT_LOCATION = 'Kolkata';
  const DEFAULT_CATEGORIES = ['Video Editing', 'Journal'];

  const state = {
    brandName: DEFAULT_BRAND,
    authorName: DEFAULT_AUTHOR,
    location: DEFAULT_LOCATION,
    posts: [],
    activeCategory: 'All',
    lastFocusedEl: null,
  };

  const els = {};

  function cacheElements() {
    els.header = document.getElementById('site-header');
    els.menuToggle = document.getElementById('menu-toggle');
    els.mobileDrawer = document.getElementById('mobile-drawer');
    els.mobileNavLinks = Array.from(document.querySelectorAll('.mobile-nav-link'));

    els.navBrandLink = document.getElementById('nav-brand-link');
    els.navBrandWordmark = document.getElementById('nav-brand-wordmark');
    els.footerBrandLink = document.getElementById('footer-brand-link');
    els.footerBrandWordmark = document.getElementById('footer-brand-wordmark');
    els.footerFounderName = document.getElementById('footer-founder-name');
    els.footerLocation = document.getElementById('footer-location');
    els.footerYear = document.getElementById('footer-year');
    els.footerCopyBrand = document.getElementById('footer-copy-brand');
    els.footerCopyFounder = document.getElementById('footer-copy-founder');
    els.blogAuthorName = document.getElementById('blog-author-name');

    els.statusBanner = document.getElementById('blog-status-banner');
    els.statusText = document.getElementById('blog-status-text');
    els.retryBtn = document.getElementById('blog-retry-btn');

    els.filters = document.getElementById('blog-filters');
    els.featuredPost = document.getElementById('featured-post');
    els.blogGrid = document.getElementById('blog-grid');
    els.schemaJsonLd = document.getElementById('blog-schema-jsonld');

    els.modal = document.getElementById('blog-modal');
    els.readerCategory = document.getElementById('reader-category');
    els.readerDate = document.getElementById('reader-date');
    els.readerReadTime = document.getElementById('reader-read-time');
    els.readerCloseBtn = document.getElementById('reader-close-btn');
    els.readerTitle = document.getElementById('reader-title');
    els.readerImageWrap = document.getElementById('reader-image-wrap');
    els.readerImage = document.getElementById('reader-image');
    els.readerBody = document.getElementById('reader-body');
  }

  /* ------------------------------------------------------------------------
     Helpers
     ------------------------------------------------------------------------ */

  function cleanString(value) {
    if (value === null || value === undefined) return '';
    return String(value).trim();
  }

  function getField(obj, candidates) {
    if (!obj || typeof obj !== 'object') return '';
    for (const key of candidates) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        const val = cleanString(obj[key]);
        if (val) return val;
      }
    }
    const lowerMap = {};
    Object.keys(obj).forEach((k) => {
      lowerMap[k.toLowerCase()] = obj[k];
    });
    for (const key of candidates) {
      const val = cleanString(lowerMap[key.toLowerCase()]);
      if (val) return val;
    }
    return '';
  }

  function getBrandName(profile) {
    return getField(profile, ['Website Name', 'Website_Name', 'WebsiteName']) || DEFAULT_BRAND;
  }

  function isPostVisible(rawPost) {
    if (!rawPost || typeof rawPost !== 'object') return false;
    const showVal = getField(rawPost, ['Show', 'Published', 'Visible']).toLowerCase();
    // Default to visible if the Blog sheet omits a Show column
    if (!showVal) return true;
    return showVal === 'yes' || showVal === 'true' || showVal === '1';
  }

  function slugify(text, fallbackIndex = 0) {
    const base = cleanString(text)
      .toLowerCase()
      .replace(/[^\w\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 64);
    return base || `post-${fallbackIndex + 1}`;
  }

  function parsePostDate(rawDate) {
    const str = cleanString(rawDate);
    if (!str) return { timestamp: Number.NEGATIVE_INFINITY, iso: '', label: '' };

    // Handle DD/MM/YYYY or DD-MM-YYYY explicitly when day > 12 or ambiguous
    let dateObj = null;
    const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (dmy) {
      const p1 = Number(dmy[1]);
      const p2 = Number(dmy[2]);
      const year = Number(dmy[3]);
      if (p1 >= 1 && p1 <= 31 && p2 >= 1 && p2 <= 12) {
        dateObj = new Date(year, p2 - 1, p1);
      }
    }

    if (!dateObj || Number.isNaN(dateObj.getTime())) {
      const parsed = Date.parse(str);
      if (!Number.isNaN(parsed)) {
        dateObj = new Date(parsed);
      }
    }

    if (!dateObj || Number.isNaN(dateObj.getTime())) {
      return { timestamp: Number.NEGATIVE_INFINITY, iso: '', label: str };
    }

    const yyyy = dateObj.getFullYear();
    const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
    const dd = String(dateObj.getDate()).padStart(2, '0');
    const iso = `${yyyy}-${mm}-${dd}`;
    const label = dateObj.toLocaleDateString('en-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    return { timestamp: dateObj.getTime(), iso, label };
  }

  function normalizeExternalUrl(raw) {
    const str = cleanString(raw);
    if (!str) return '';

    const mdMatch = str.match(/\[[^\]]*\]\(([^)\s]+)\)/i);
    let candidate = (mdMatch ? mdMatch[1] : str).trim();
    if (!candidate) return '';

    if (/^(?:javascript|data|vbscript):/i.test(candidate)) return '';
    if (/^(?:mailto|tel):/i.test(candidate)) return candidate;

    if (candidate.startsWith('//')) {
      candidate = `https:${candidate}`;
    } else if (!/^https?:\/\//i.test(candidate)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(candidate)) return '';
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

  function resolveBlogImage(raw) {
    const str = cleanString(raw);
    if (!str) return { candidates: [], absoluteUrl: '' };

    const mdMatch = str.match(/\[[^\]]*\]\(([^)\s]+)\)/i);
    const cleaned = (mdMatch ? mdMatch[1] : str).trim();
    if (!cleaned || /^(?:javascript|data|vbscript):/i.test(cleaned)) {
      return { candidates: [], absoluteUrl: '' };
    }

    // Relative local path like images/blog/filename.webp
    if (!/^https?:\/\//i.test(cleaned) && !cleaned.startsWith('//') && !/^[a-z][a-z0-9+.-]*:/i.test(cleaned)) {
      if (cleaned.includes('..')) return { candidates: [], absoluteUrl: '' };
      const normalizedRel = cleaned.startsWith('./') || cleaned.startsWith('/') ? cleaned : `./${cleaned}`;
      const absPath = cleaned.replace(/^\.?\//, '');
      return {
        candidates: [normalizedRel],
        absoluteUrl: `${SITE_ORIGIN}${absPath}`,
      };
    }

    const fullUrl = normalizeExternalUrl(cleaned);
    if (!fullUrl) return { candidates: [], absoluteUrl: '' };

    const driveId = extractDriveId(fullUrl);
    if (driveId) {
      const primary = `https://drive.google.com/thumbnail?id=${driveId}&sz=w1200`;
      const secondary = `https://lh3.googleusercontent.com/d/${driveId}=w1200`;
      return {
        candidates: [primary, secondary],
        absoluteUrl: primary,
      };
    }

    return { candidates: [fullUrl], absoluteUrl: fullUrl };
  }

  function stripHtmlToText(raw) {
    const str = cleanString(raw);
    if (!str) return '';
    if (typeof DOMParser !== 'undefined') {
      const doc = new DOMParser().parseFromString(str, 'text/html');
      return cleanString(doc.body.textContent || '').replace(/\s+/g, ' ');
    }
    return str.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function createExcerpt(plainText, maxLen = 155) {
    const text = cleanString(plainText);
    if (!text) return '';
    if (text.length <= maxLen) return text;
    return `${text.slice(0, maxLen).replace(/\s+\S*$/, '')}…`;
  }

  function estimateReadTime(plainText) {
    const words = cleanString(plainText).split(/\s+/).filter(Boolean).length;
    const mins = Math.max(1, Math.round(words / 200));
    return `${mins} min read`;
  }

  function buildNormalizedPosts(rawPosts) {
    if (!Array.isArray(rawPosts)) return [];
    const seenSlugs = new Set();

    return rawPosts
      .filter(isPostVisible)
      .map((raw, index) => {
        const headline = getField(raw, ['Headline', 'Title']) || 'Untitled Post';
        const category = getField(raw, ['Category']) || 'Journal';
        const rawDate = getField(raw, ['Date']);
        const dateInfo = parsePostDate(rawDate);
        const bodyRaw = getField(raw, ['Blog', 'Content', 'Body']);
        const imageRaw = getField(raw, ['Image', 'Image_URL', 'Thumbnail', 'Thumbnail_URL']);
        const imageAlt = getField(raw, ['Image Alt', 'Image_Alt', 'Alt']) || headline;
        const imageInfo = resolveBlogImage(imageRaw);
        const plainText = stripHtmlToText(bodyRaw);

        let slug = slugify(headline, index);
        let suffix = 2;
        while (seenSlugs.has(slug)) {
          slug = `${slugify(headline, index)}-${suffix}`;
          suffix += 1;
        }
        seenSlugs.add(slug);

        return {
          index,
          slug,
          headline,
          category,
          rawDate,
          dateTimestamp: dateInfo.timestamp,
          dateIso: dateInfo.iso,
          dateLabel: dateInfo.label,
          bodyRaw,
          plainText,
          excerpt: createExcerpt(plainText, 160),
          featuredExcerpt: createExcerpt(plainText, 240),
          readTime: estimateReadTime(plainText),
          imageCandidates: imageInfo.candidates,
          imageAbsoluteUrl: imageInfo.absoluteUrl,
          imageAlt,
        };
      })
      .sort((a, b) => {
        if (a.dateTimestamp !== b.dateTimestamp) {
          return b.dateTimestamp - a.dateTimestamp;
        }
        return a.index - b.index;
      });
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
     Safe HTML Sanitizer & Auto-Linker for Blog Reader Body
     ------------------------------------------------------------------------ */

  const ALLOWED_TAGS = new Set([
    'P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'S',
    'A', 'UL', 'OL', 'LI', 'H2', 'H3', 'H4',
    'BLOCKQUOTE', 'CODE', 'PRE', 'HR', 'SPAN',
  ]);

  function appendLinkedText(target, text) {
    const urlRegex = /(https?:\/\/[^\s<]+)/gi;
    let lastIndex = 0;
    let match;
    while ((match = urlRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        target.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      let rawUrl = match[0];
      let trailing = '';
      while (/[.,;:!?)]$/.test(rawUrl)) {
        trailing = rawUrl.slice(-1) + trailing;
        rawUrl = rawUrl.slice(0, -1);
      }
      const safeHref = normalizeExternalUrl(rawUrl);
      if (safeHref) {
        const a = document.createElement('a');
        a.href = safeHref;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = rawUrl;
        target.appendChild(a);
      } else {
        target.appendChild(document.createTextNode(rawUrl));
      }
      if (trailing) target.appendChild(document.createTextNode(trailing));
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < text.length) {
      target.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
  }

  function sanitizeNodeInto(srcNode, destParent) {
    if (srcNode.nodeType === Node.TEXT_NODE) {
      const text = srcNode.nodeValue || '';
      if (destParent.tagName === 'A' || destParent.tagName === 'CODE' || destParent.tagName === 'PRE') {
        destParent.appendChild(document.createTextNode(text));
      } else {
        appendLinkedText(destParent, text);
      }
      return;
    }

    if (srcNode.nodeType !== Node.ELEMENT_NODE) return;

    const tag = srcNode.tagName.toUpperCase();
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME' || tag === 'OBJECT' || tag === 'EMBED') {
      return;
    }

    if (!ALLOWED_TAGS.has(tag)) {
      Array.from(srcNode.childNodes).forEach((child) => sanitizeNodeInto(child, destParent));
      return;
    }

    const cleanEl = document.createElement(tag.toLowerCase());
    if (tag === 'A') {
      const href = normalizeExternalUrl(srcNode.getAttribute('href'));
      if (href) {
        cleanEl.setAttribute('href', href);
        if (/^https?:/i.test(href)) {
          cleanEl.setAttribute('target', '_blank');
          cleanEl.setAttribute('rel', 'noopener noreferrer');
        }
      } else {
        // Unwrap links with invalid/unsafe hrefs
        Array.from(srcNode.childNodes).forEach((child) => sanitizeNodeInto(child, destParent));
        return;
      }
    }

    Array.from(srcNode.childNodes).forEach((child) => sanitizeNodeInto(child, cleanEl));
    destParent.appendChild(cleanEl);
  }

  function renderSanitizedBlogBody(container, rawContent) {
    container.textContent = '';
    const str = cleanString(rawContent);
    if (!str) {
      container.appendChild(makeEl('p', '', 'No additional article content provided.'));
      return;
    }

    const hasHtml = /<\/?[a-z][\s\S]*>/i.test(str);
    if (!hasHtml) {
      const paragraphs = str.split(/\r?\n{2,}/).map((p) => p.trim()).filter(Boolean);
      paragraphs.forEach((para) => {
        const pEl = document.createElement('p');
        const lines = para.split(/\r?\n/);
        lines.forEach((line, idx) => {
          appendLinkedText(pEl, line);
          if (idx < lines.length - 1) pEl.appendChild(document.createElement('br'));
        });
        container.appendChild(pEl);
      });
      return;
    }

    const parser = new DOMParser();
    const parsed = parser.parseFromString(str, 'text/html');
    Array.from(parsed.body.childNodes).forEach((node) => sanitizeNodeInto(node, container));
  }

  /* ------------------------------------------------------------------------
     Schema.org Blog & BlogPosting Sync
     ------------------------------------------------------------------------ */

  function buildBlogSchema(posts) {
    const blogTitle = `Blog — ${state.brandName} by ${state.authorName}`;
    return {
      '@context': 'https://schema.org',
      '@type': 'Blog',
      '@id': `${SITE_ORIGIN}blog.html#blog`,
      name: blogTitle,
      description: `Video editing tutorials, motion graphics workflows, and personal journal entries on ${state.brandName} by ${state.authorName}.`,
      url: `${SITE_ORIGIN}blog.html`,
      inLanguage: 'en-IN',
      author: { '@id': `${SITE_ORIGIN}#person` },
      publisher: { '@id': `${SITE_ORIGIN}#organization` },
      blogPost: posts.map((post) => {
        const item = {
          '@type': 'BlogPosting',
          headline: post.headline,
          url: `${SITE_ORIGIN}blog.html#post-${post.slug}`,
          mainEntityOfPage: `${SITE_ORIGIN}blog.html#post-${post.slug}`,
          articleSection: post.category,
          author: {
            '@type': 'Person',
            '@id': `${SITE_ORIGIN}#person`,
            name: state.authorName,
          },
          publisher: {
            '@type': 'Organization',
            '@id': `${SITE_ORIGIN}#organization`,
            name: state.brandName,
          },
        };
        if (post.dateIso) item.datePublished = post.dateIso;
        if (post.excerpt) item.description = post.excerpt;
        if (post.imageAbsoluteUrl) item.image = post.imageAbsoluteUrl;
        return item;
      }),
    };
  }

  function updateBlogSchema(posts) {
    if (!els.schemaJsonLd) return;
    try {
      els.schemaJsonLd.textContent = JSON.stringify(buildBlogSchema(posts), null, 2);
    } catch {
      // Preserve static schema if serialization fails
    }
  }

  /* ------------------------------------------------------------------------
     Brand, Fetch & Cache
     ------------------------------------------------------------------------ */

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

  function applyBrand(profile) {
    state.brandName = getBrandName(profile);
    state.authorName = getField(profile, ['Name']) || DEFAULT_AUTHOR;
    state.location = getField(profile, ['Current_Location', 'Current Location']) || DEFAULT_LOCATION;

    renderBrandWordmark(els.navBrandWordmark, state.brandName, 'brand-accent');
    renderBrandWordmark(els.footerBrandWordmark, state.brandName, 'brand-accent');
    if (els.navBrandLink) els.navBrandLink.setAttribute('aria-label', `${state.brandName} Home`);
    if (els.footerBrandLink) els.footerBrandLink.setAttribute('aria-label', `${state.brandName} Home`);
    if (els.footerFounderName) els.footerFounderName.textContent = state.authorName;
    if (els.footerLocation) els.footerLocation.textContent = state.location;
    if (els.footerCopyBrand) els.footerCopyBrand.textContent = state.brandName;
    if (els.footerCopyFounder) els.footerCopyFounder.textContent = state.authorName;
    if (els.blogAuthorName) els.blogAuthorName.textContent = state.authorName;

    const title = `Blog — ${state.brandName} by ${state.authorName}`;
    document.title = title;
    const ogSite = document.querySelector('meta[property="og:site_name"]');
    if (ogSite) ogSite.setAttribute('content', state.brandName);
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', title);
    const twTitle = document.querySelector('meta[name="twitter:title"]');
    if (twTitle) twTitle.setAttribute('content', title);
  }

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
      // Ignore quota / privacy mode issues
    }
  }

  function showBanner(msg) {
    if (!els.statusBanner || !els.statusText) return;
    els.statusText.textContent = msg;
    els.statusBanner.hidden = false;
  }

  function hideBanner() {
    if (!els.statusBanner) return;
    els.statusBanner.hidden = true;
  }

  function renderLoadingState() {
    if (els.featuredPost) {
      els.featuredPost.textContent = '';
      const indicator = makeEl('div', 'loading-indicator');
      const dot = makeEl('span', 'pulse-dot');
      dot.setAttribute('aria-hidden', 'true');
      indicator.appendChild(dot);
      indicator.appendChild(makeEl('span', '', 'Loading...'));
      els.featuredPost.appendChild(indicator);

      const card = makeEl('article', 'glass-card featured-post-card is-skeleton-card');
      card.setAttribute('aria-hidden', 'true');
      card.appendChild(makeEl('div', 'skeleton featured-skeleton-media'));
      const body = makeEl('div', 'featured-skeleton-body');
      body.appendChild(makeEl('span', 'skeleton skeleton-chip'));
      body.appendChild(makeEl('span', 'skeleton skeleton-line skeleton-lg'));
      body.appendChild(makeEl('span', 'skeleton skeleton-line'));
      body.appendChild(makeEl('span', 'skeleton skeleton-line skeleton-short'));
      card.appendChild(body);
      els.featuredPost.appendChild(card);
    }

    if (els.blogGrid) {
      els.blogGrid.textContent = '';
      for (let i = 0; i < 3; i += 1) {
        const card = makeEl('article', 'glass-card portfolio-skeleton is-skeleton-card');
        card.setAttribute('aria-hidden', 'true');
        card.appendChild(makeEl('div', 'skeleton skeleton-thumb'));
        const body = makeEl('div', 'skeleton-body');
        body.appendChild(makeEl('span', 'skeleton skeleton-chip'));
        body.appendChild(makeEl('span', 'skeleton skeleton-line skeleton-md'));
        body.appendChild(makeEl('span', 'skeleton skeleton-line skeleton-short'));
        card.appendChild(body);
        els.blogGrid.appendChild(card);
      }
    }
  }

  function applyPayload(payload) {
    const profile = payload && (payload.profile || payload.Profile_About) ? payload.profile || payload.Profile_About : {};
    const rawBlog = payload ? payload.blog || payload.Blog || payload.posts || payload.Posts || [] : [];
    applyBrand(profile);
    state.posts = buildNormalizedPosts(rawBlog);
    updateBlogSchema(state.posts);
  }

  async function loadBlogData() {
    if (els.retryBtn) els.retryBtn.disabled = true;
    hideBanner();
    renderLoadingState();

    try {
      const response = await fetch(DATA_URL, {
        method: 'GET',
        cache: 'no-cache',
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = JSON.parse(await response.text());
      if (!payload || payload.status !== 'success') throw new Error('Invalid payload');

      writeCache(payload);
      applyPayload(payload);
      renderFilters();
      renderPosts({ loaded: true });
      maybeOpenFromHash();
    } catch {
      const cached = readCache();
      if (cached) {
        applyPayload(cached);
        showBanner('Showing saved posts while reconnecting.');
        renderFilters();
        renderPosts({ loaded: true });
        maybeOpenFromHash();
      } else {
        applyPayload({});
        showBanner('Content is taking longer than usual to load. Please refresh the page.');
        renderFilters();
        renderPosts({ loaded: false });
      }
    } finally {
      if (els.retryBtn) els.retryBtn.disabled = false;
    }
  }

  /* ------------------------------------------------------------------------
     Rendering
     ------------------------------------------------------------------------ */

  function renderFilters() {
    if (!els.filters) return;
    els.filters.textContent = '';

    const categories = ['All'];
    const seen = new Set(['all']);

    DEFAULT_CATEGORIES.forEach((cat) => {
      if (!seen.has(cat.toLowerCase())) {
        seen.add(cat.toLowerCase());
        categories.push(cat);
      }
    });

    state.posts.forEach((post) => {
      const key = post.category.toLowerCase();
      if (post.category && !seen.has(key)) {
        seen.add(key);
        categories.push(post.category);
      }
    });

    if (!categories.includes(state.activeCategory)) {
      state.activeCategory = 'All';
    }

    categories.forEach((category) => {
      const btn = makeEl('button', 'filter-pill', category);
      btn.type = 'button';
      btn.dataset.category = category;
      btn.setAttribute('aria-pressed', String(state.activeCategory === category));
      btn.addEventListener('click', () => {
        state.activeCategory = category;
        renderFilters();
        renderPosts({ loaded: true });
      });
      els.filters.appendChild(btn);
    });
  }

  function createFallbackMedia(className) {
    const fallback = makeEl('div', className);
    fallback.appendChild(makeEl('span', 'fallback-monogram', state.brandName || DEFAULT_BRAND));
    return fallback;
  }

  function createPostMedia(post, wrapClass, imgClass, { eager = false } = {}) {
    const wrap = makeEl('div', wrapClass);
    if (post.imageCandidates.length > 0) {
      const img = document.createElement('img');
      img.className = imgClass;
      img.alt = post.imageAlt;
      img.loading = eager ? 'eager' : 'lazy';
      img.decoding = 'async';
      if (eager) img.setAttribute('fetchpriority', 'high');
      if (/drive\.google\.com|googleusercontent\.com/i.test(post.imageCandidates[0])) {
        img.referrerPolicy = 'no-referrer';
      }
      let idx = 0;
      img.src = post.imageCandidates[idx];
      img.addEventListener('error', () => {
        idx += 1;
        if (idx < post.imageCandidates.length) {
          img.src = post.imageCandidates[idx];
        } else {
          img.remove();
          wrap.appendChild(createFallbackMedia('portfolio-thumb-fallback'));
        }
      });
      wrap.appendChild(img);
    } else {
      wrap.appendChild(createFallbackMedia('portfolio-thumb-fallback'));
    }
    return wrap;
  }

  function renderEmptyState(container, meta) {
    const empty = makeEl('div', 'glass-card empty-state');
    const iconWrap = makeEl('span', 'empty-state-icon');
    iconWrap.appendChild(createSvg(['M4 4h16v16H4z', 'M8 9h8', 'M8 13h8', 'M8 17h5'], { width: 22, height: 22 }));
    empty.appendChild(iconWrap);

    if (meta.loaded) {
      empty.appendChild(makeEl('h2', 'empty-state-title', state.activeCategory === 'All' ? 'No posts published yet' : `No ${state.activeCategory} posts yet`));
      empty.appendChild(makeEl('p', 'empty-state-text', state.activeCategory === 'All' ? 'New articles and behind-the-scenes notes will appear here soon.' : 'Select another category to explore more posts.'));
    } else {
      empty.appendChild(makeEl('p', 'empty-state-text', 'Content is taking longer than usual to load. Please refresh the page.'));
      const retry = makeEl('button', 'btn btn-glass btn-sm');
      retry.type = 'button';
      retry.appendChild(makeEl('span', '', 'Retry'));
      retry.addEventListener('click', () => loadBlogData());
      empty.appendChild(retry);
    }
    container.appendChild(empty);
  }

  function renderPosts(meta = {}) {
    if (!els.featuredPost || !els.blogGrid) return;
    els.featuredPost.textContent = '';
    els.blogGrid.textContent = '';

    const filtered =
      state.activeCategory === 'All'
        ? state.posts
        : state.posts.filter((p) => p.category.toLowerCase() === state.activeCategory.toLowerCase());

    if (filtered.length === 0) {
      renderEmptyState(els.featuredPost, meta);
      return;
    }

    const [latest, ...rest] = filtered;

    // Featured Latest Post (image left, details right on desktop; stacked on mobile)
    const featuredCard = makeEl('button', 'glass-card featured-post-card');
    featuredCard.type = 'button';
    featuredCard.setAttribute('aria-label', `Read featured post: ${latest.headline}`);

    featuredCard.appendChild(createPostMedia(latest, 'featured-post-media', 'featured-post-img', { eager: true }));

    const fBody = makeEl('div', 'featured-post-body');
    const fMeta = makeEl('div', 'blog-meta-row');
    fMeta.appendChild(makeEl('span', 'badge-category', latest.category));
    if (latest.dateLabel) {
      const timeEl = makeEl('time', 'blog-date', latest.dateLabel);
      if (latest.dateIso) timeEl.setAttribute('datetime', latest.dateIso);
      fMeta.appendChild(timeEl);
    }
    fMeta.appendChild(makeEl('span', 'blog-read-time', latest.readTime));
    fBody.appendChild(fMeta);

    fBody.appendChild(makeEl('h2', 'featured-post-title', latest.headline));
    if (latest.featuredExcerpt) {
      fBody.appendChild(makeEl('p', 'featured-post-excerpt', latest.featuredExcerpt));
    }

    const readCta = makeEl('span', 'blog-read-cta');
    readCta.appendChild(document.createTextNode('Read Article'));
    readCta.appendChild(createSvg(['M5 12h14', 'm12 5 7 7-7 7'], { width: 15, height: 15 }));
    fBody.appendChild(readCta);

    featuredCard.appendChild(fBody);
    featuredCard.addEventListener('click', () => openReaderModal(latest));
    els.featuredPost.appendChild(featuredCard);

    // Remaining Posts Grid
    rest.forEach((post) => {
      const card = makeEl('button', 'glass-card blog-card');
      card.type = 'button';
      card.setAttribute('aria-label', `Read article: ${post.headline}`);

      card.appendChild(createPostMedia(post, 'blog-card-thumb', 'blog-card-img', { eager: false }));

      const body = makeEl('div', 'blog-card-body');
      const metaRow = makeEl('div', 'blog-meta-row');
      metaRow.appendChild(makeEl('span', 'badge-category', post.category));
      if (post.dateLabel) {
        const timeEl = makeEl('time', 'blog-date', post.dateLabel);
        if (post.dateIso) timeEl.setAttribute('datetime', post.dateIso);
        metaRow.appendChild(timeEl);
      }
      body.appendChild(metaRow);

      body.appendChild(makeEl('h3', 'blog-card-title', post.headline));
      if (post.excerpt) {
        body.appendChild(makeEl('p', 'blog-card-excerpt', post.excerpt));
      }

      const footer = makeEl('div', 'blog-card-footer');
      footer.appendChild(makeEl('span', 'blog-read-time', post.readTime));
      const hint = makeEl('span', 'portfolio-watch-hint');
      hint.appendChild(document.createTextNode('Read'));
      hint.appendChild(createSvg(['M5 12h14', 'm12 5 7 7-7 7'], { width: 13, height: 13 }));
      footer.appendChild(hint);

      body.appendChild(footer);
      card.appendChild(body);
      card.addEventListener('click', () => openReaderModal(post));
      els.blogGrid.appendChild(card);
    });
  }

  /* ------------------------------------------------------------------------
     Reader Modal
     ------------------------------------------------------------------------ */

  function openReaderModal(post) {
    if (!els.modal || !post) return;
    state.lastFocusedEl = document.activeElement;

    els.readerCategory.textContent = post.category;
    els.readerCategory.hidden = !post.category;

    if (post.dateLabel) {
      els.readerDate.textContent = post.dateLabel;
      if (post.dateIso) els.readerDate.setAttribute('datetime', post.dateIso);
      else els.readerDate.removeAttribute('datetime');
      els.readerDate.hidden = false;
    } else {
      els.readerDate.hidden = true;
    }

    els.readerReadTime.textContent = post.readTime;
    els.readerReadTime.hidden = !post.readTime;
    els.readerTitle.textContent = post.headline;

    if (post.imageCandidates.length > 0) {
      els.readerImageWrap.hidden = false;
      els.readerImage.alt = post.imageAlt;
      let idx = 0;
      els.readerImage.onerror = () => {
        idx += 1;
        if (idx < post.imageCandidates.length) {
          els.readerImage.src = post.imageCandidates[idx];
        } else {
          els.readerImageWrap.hidden = true;
        }
      };
      els.readerImage.src = post.imageCandidates[idx];
    } else {
      els.readerImage.src = '';
      els.readerImageWrap.hidden = true;
    }

    renderSanitizedBlogBody(els.readerBody, post.bodyRaw);

    els.modal.hidden = false;
    els.modal.scrollTop = 0;
    document.body.classList.add('modal-open');
    els.readerCloseBtn.focus();

    if (history.replaceState) {
      history.replaceState(null, '', `#post-${post.slug}`);
    }
  }

  function closeReaderModal() {
    if (!els.modal || els.modal.hidden) return;
    els.modal.hidden = true;
    document.body.classList.remove('modal-open');
    if (history.replaceState && window.location.hash.startsWith('#post-')) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    if (state.lastFocusedEl && typeof state.lastFocusedEl.focus === 'function') {
      state.lastFocusedEl.focus();
    }
  }

  function maybeOpenFromHash() {
    const hash = window.location.hash;
    if (!hash || !hash.startsWith('#post-')) return;
    const slug = hash.slice(6);
    const match = state.posts.find((p) => p.slug === slug);
    if (match) openReaderModal(match);
  }

  /* ------------------------------------------------------------------------
     Navigation & Events
     ------------------------------------------------------------------------ */

  function toggleMobileDrawer(forceOpen) {
    if (!els.menuToggle || !els.mobileDrawer) return;
    const isExpanded = els.menuToggle.getAttribute('aria-expanded') === 'true';
    const nextState = typeof forceOpen === 'boolean' ? forceOpen : !isExpanded;
    els.menuToggle.setAttribute('aria-expanded', String(nextState));
    els.mobileDrawer.hidden = !nextState;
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

    if (els.retryBtn) {
      els.retryBtn.addEventListener('click', () => loadBlogData());
    }

    if (els.readerCloseBtn) {
      els.readerCloseBtn.addEventListener('click', closeReaderModal);
    }

    if (els.modal) {
      els.modal.addEventListener('click', (event) => {
        if (event.target === els.modal) closeReaderModal();
      });
    }

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (els.modal && !els.modal.hidden) closeReaderModal();
        else if (els.mobileDrawer && !els.mobileDrawer.hidden) toggleMobileDrawer(false);
      }
    });
  }

  function init() {
    cacheElements();
    if (els.footerYear) {
      els.footerYear.textContent = String(new Date().getFullYear());
    }
    bindEvents();
    loadBlogData();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
