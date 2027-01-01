/* ==========================================================================
   CUTNEXA — Dedicated Article Page (post.html) & Gated Download Auth
   Loads full post from ./data.json, updates dynamic SEO/JSON-LD, verifies
   user sessions live against Google Sheets Users tab, and supports GIS login.
   ========================================================================== */

(() => {
  'use strict';

  const DATA_URL = './data.json';
  const API_URL =
    'https://script.google.com/macros/s/AKfycby5NABLXk76HLf7u2vWjrGRjk0lHMlt0G7z8oqaQAyQ3xBp2B9cXBrOoLEd2Il1BPQ9wQ/exec';
  const GOOGLE_CLIENT_ID =
    '923722402747-smbe53ui1tqmii2q3tbfaevho7oanql8.apps.googleusercontent.com';
  const CACHE_KEY = 'cutnexa_data_cache_v1';
  const USER_SESSION_KEY = 'cutnexa_user_session_v1';
  const SITE_ORIGIN = 'https://cutnexa.github.io/';
  const DEFAULT_BRAND = 'CUTNEXA';
  const DEFAULT_AUTHOR = 'Rakibul Malithya';
  const DEFAULT_LOCATION = 'Kolkata';
  const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}rakibul-malithya-video-editor.jpg`;

  const state = {
    brandName: DEFAULT_BRAND,
    authorName: DEFAULT_AUTHOR,
    location: DEFAULT_LOCATION,
    posts: [],
    currentPost: null,
    user: null,
    pendingDownload: false,
    gsiInitialized: false,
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

    els.canonicalLink = document.getElementById('canonical-link');
    els.schemaJsonLd = document.getElementById('post-schema-jsonld');

    els.userSessionBar = document.getElementById('user-session-bar');
    els.userSessionName = document.getElementById('user-session-name');
    els.userLogoutBtn = document.getElementById('user-logout-btn');

    els.postLoading = document.getElementById('post-loading');
    els.postError = document.getElementById('post-error');
    els.postErrorTitle = document.getElementById('post-error-title');
    els.postErrorText = document.getElementById('post-error-text');
    els.postArticle = document.getElementById('post-article');
    els.postCoverWrap = document.getElementById('post-cover-wrap');
    els.postCoverImg = document.getElementById('post-cover-img');
    els.postCategory = document.getElementById('post-category');
    els.postDate = document.getElementById('post-date');
    els.postReadTime = document.getElementById('post-read-time');
    els.postTitle = document.getElementById('post-title');
    els.postAuthor = document.getElementById('post-author');
    els.postBody = document.getElementById('post-body');

    els.downloadBox = document.getElementById('post-download-box');
    els.downloadBtn = document.getElementById('post-download-btn');
    els.downloadLabel = document.getElementById('post-download-label');

    els.recentSection = document.getElementById('recent-posts-section');
    els.recentGrid = document.getElementById('recent-posts-grid');

    els.authModal = document.getElementById('auth-modal');
    els.authCloseBtn = document.getElementById('auth-close-btn');
    els.authTabLogin = document.getElementById('auth-tab-login');
    els.authTabSignup = document.getElementById('auth-tab-signup');
    els.authError = document.getElementById('auth-error');
    els.googleContainer = document.getElementById('google-signin-container');
    els.loginForm = document.getElementById('user-login-form');
    els.loginIdentifier = document.getElementById('user-login-identifier');
    els.loginPassword = document.getElementById('user-login-password');
    els.loginSubmit = document.getElementById('user-login-submit');
    els.loginSubmitLabel = document.getElementById('user-login-submit-label');
    els.signupForm = document.getElementById('user-signup-form');
    els.signupEmail = document.getElementById('user-signup-email');
    els.signupUsername = document.getElementById('user-signup-username');
    els.signupPassword = document.getElementById('user-signup-password');
    els.signupSubmit = document.getElementById('user-signup-submit');
    els.signupSubmitLabel = document.getElementById('user-signup-submit-label');

    els.toast = document.getElementById('toast');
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

  function isPostVisible(rawPost) {
    if (!rawPost || typeof rawPost !== 'object') return false;
    const showVal = getField(rawPost, ['Show', 'Published', 'Visible']).toLowerCase();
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
      if (!Number.isNaN(parsed)) dateObj = new Date(parsed);
    }
    if (!dateObj || Number.isNaN(dateObj.getTime())) {
      return { timestamp: Number.NEGATIVE_INFINITY, iso: '', label: str };
    }

    const yyyy = dateObj.getFullYear();
    const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
    const dd = String(dateObj.getDate()).padStart(2, '0');
    return {
      timestamp: dateObj.getTime(),
      iso: `${yyyy}-${mm}-${dd}`,
      label: dateObj.toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' }),
    };
  }

  function encodeRelativePath(path) {
    return path
      .replace(/^\.?\//, '')
      .split('/')
      .filter(Boolean)
      .map((seg) => encodeURIComponent(decodeSafe(seg)))
      .join('/');
  }

  function decodeSafe(seg) {
    try {
      return decodeURIComponent(seg);
    } catch {
      return seg;
    }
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

    // Relative local path (handles spaces like "Photo gallery/file.webp")
    if (!/^https?:\/\//i.test(cleaned) && !cleaned.startsWith('//') && !/^[a-z][a-z0-9+.-]*:/i.test(cleaned)) {
      if (cleaned.includes('..')) return { candidates: [], absoluteUrl: '' };
      const encoded = encodeRelativePath(cleaned);
      const localSrc = `./${encoded}`;
      const absUrl = `${SITE_ORIGIN}${encoded}`;
      return {
        candidates: [localSrc, absUrl],
        absoluteUrl: absUrl,
      };
    }

    const fullUrl = normalizeExternalUrl(cleaned);
    if (!fullUrl) return { candidates: [], absoluteUrl: '' };

    const driveId = extractDriveId(fullUrl);
    if (driveId) {
      const primary = `https://drive.google.com/thumbnail?id=${driveId}&sz=w1200`;
      const secondary = `https://lh3.googleusercontent.com/d/${driveId}=w1200`;
      return { candidates: [primary, secondary], absoluteUrl: primary };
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

  function createExcerpt(plainText, maxLen = 156) {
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

  function isDownloadEnabled(showVal, downloadUrl) {
    return cleanString(showVal).toLowerCase() === 'show' && Boolean(normalizeExternalUrl(downloadUrl));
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
        const imageAlt = getField(raw, ['Image Alt', 'ImageAlt', 'Image_Alt', 'Alt']) || headline;
        const imageInfo = resolveBlogImage(imageRaw);
        const showDownload = getField(raw, ['ShowDownload', 'Show Download', 'Show_Download']) || 'Hide';
        const downloadUrl = normalizeExternalUrl(getField(raw, ['DownloadUrl', 'Download URL', 'Download_URL', 'Download']));
        const plainText = stripHtmlToText(bodyRaw);
        const rowId = raw && (raw.row !== undefined ? String(raw.row) : raw.Row !== undefined ? String(raw.Row) : String(index + 1));

        let slug = slugify(headline, index);
        let suffix = 2;
        while (seenSlugs.has(slug)) {
          slug = `${slugify(headline, index)}-${suffix}`;
          suffix += 1;
        }
        seenSlugs.add(slug);

        return {
          index,
          id: rowId,
          slug,
          headline,
          category,
          rawDate,
          dateTimestamp: dateInfo.timestamp,
          dateIso: dateInfo.iso,
          dateLabel: dateInfo.label,
          bodyRaw,
          plainText,
          excerpt: createExcerpt(plainText, 156),
          readTime: estimateReadTime(plainText),
          imageCandidates: imageInfo.candidates,
          imageAbsoluteUrl: imageInfo.absoluteUrl,
          imageAlt,
          showDownload,
          downloadUrl,
          downloadEnabled: isDownloadEnabled(showDownload, downloadUrl),
        };
      })
      .sort((a, b) => (a.dateTimestamp !== b.dateTimestamp ? b.dateTimestamp - a.dateTimestamp : a.index - b.index));
  }

  function findPostByParams(posts, searchString) {
    const params = new URLSearchParams(searchString || '');
    const slug = cleanString(params.get('slug')).toLowerCase();
    const id = cleanString(params.get('id'));

    if (slug) {
      const bySlug = posts.find((p) => p.slug.toLowerCase() === slug);
      if (bySlug) return bySlug;
    }
    if (id) {
      const byId = posts.find((p) => String(p.id) === id || String(p.index + 1) === id);
      if (byId) return byId;
    }
    return null;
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
     Safe HTML Sanitizer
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

  const ALLOWED_IFRAME_HOSTS = new Set([
    'youtube.com',
    'www.youtube.com',
    'youtube-nocookie.com',
    'www.youtube-nocookie.com',
    'drive.google.com',
  ]);

  function parseEmbeddableVideoUrl(rawUrl) {
    const normalized = normalizeExternalUrl(rawUrl);
    if (!normalized) return null;

    let parsed;
    try {
      parsed = new URL(normalized);
    } catch {
      return null;
    }

    const host = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname || '';

    // YouTube standard, share, embed & Shorts links
    if (
      host === 'youtu.be' ||
      host === 'youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtube-nocookie.com' ||
      host === 'www.youtube-nocookie.com'
    ) {
      let videoId = '';
      let isVertical = false;
      if (host === 'youtu.be') {
        const m = pathname.match(/^\/([a-zA-Z0-9_-]{6,})/);
        if (m) videoId = m[1];
      } else {
        const shortsMatch = pathname.match(/^\/shorts\/([a-zA-Z0-9_-]{6,})/i);
        const embedMatch = pathname.match(/^\/embed\/([a-zA-Z0-9_-]{6,})/i);
        if (shortsMatch) {
          videoId = shortsMatch[1];
          isVertical = true;
        } else if (embedMatch) {
          videoId = embedMatch[1];
        } else if (pathname === '/watch') {
          const v = cleanString(parsed.searchParams.get('v'));
          if (/^[a-zA-Z0-9_-]{6,}$/.test(v)) videoId = v;
        }
      }

      if (videoId) {
        return {
          embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`,
          isVertical,
          provider: 'youtube',
          title: isVertical ? 'YouTube Shorts video player' : 'YouTube video player',
        };
      }
      return null;
    }

    // Google Drive video links (/file/d/<ID>/view, /preview, or /file/d/<ID>)
    if (host === 'drive.google.com') {
      const m = pathname.match(/^\/file\/d\/([a-zA-Z0-9_-]+)(?:\/(?:view|preview|edit))?\/?$/i);
      if (m && m[1]) {
        return {
          embedUrl: `https://drive.google.com/file/d/${m[1]}/preview`,
          isVertical: false,
          provider: 'drive',
          title: 'Google Drive video player',
        };
      }
      return null;
    }

    return null;
  }

  function parseAllowedIframeSrc(iframeNode) {
    const rawSrc = cleanString(iframeNode.getAttribute('src'));
    if (!rawSrc) return null;

    const normalized = normalizeExternalUrl(rawSrc);
    if (!normalized) return null;

    let parsed;
    try {
      parsed = new URL(normalized);
    } catch {
      return null;
    }

    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_IFRAME_HOSTS.has(host)) return null;

    const embedInfo = parseEmbeddableVideoUrl(normalized);
    if (!embedInfo) return null;

    const w = Number(iframeNode.getAttribute('width'));
    const h = Number(iframeNode.getAttribute('height'));
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > w) {
      embedInfo.isVertical = true;
    }

    return embedInfo;
  }

  function createVideoEmbedElement(embedInfo) {
    const figure = makeEl('figure', embedInfo.isVertical ? 'post-video-embed is-vertical' : 'post-video-embed');
    const frame = makeEl('div', embedInfo.isVertical ? 'post-video-frame is-vertical' : 'post-video-frame');
    const iframe = document.createElement('iframe');
    iframe.src = embedInfo.embedUrl;
    iframe.title = embedInfo.title || 'Embedded video player';
    iframe.loading = 'lazy';
    iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
    iframe.setAttribute('allowfullscreen', '');
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    frame.appendChild(iframe);
    figure.appendChild(frame);
    return figure;
  }

  function extractStandaloneVideoFromElement(el) {
    const nonEmptyChildren = Array.from(el.childNodes).filter((child) => {
      if (child.nodeType === Node.TEXT_NODE) return cleanString(child.nodeValue) !== '';
      if (child.nodeType === Node.ELEMENT_NODE) return child.tagName.toUpperCase() !== 'BR';
      return false;
    });

    if (nonEmptyChildren.length !== 1) return null;
    const sole = nonEmptyChildren[0];

    if (sole.nodeType === Node.TEXT_NODE) {
      const text = cleanString(sole.nodeValue);
      if (/\s/.test(text)) return null;
      return parseEmbeddableVideoUrl(text);
    }

    if (sole.nodeType === Node.ELEMENT_NODE && sole.tagName.toUpperCase() === 'A') {
      const href = cleanString(sole.getAttribute('href'));
      const label = cleanString(sole.textContent);
      // Only convert standalone bare/URL links, NOT prose links with custom anchor text
      if (!href) return null;
      if (label && /\s/.test(label)) return null;
      const normHref = normalizeExternalUrl(href);
      const normLabel = normalizeExternalUrl(label);
      if (normHref && (!label || normLabel === normHref || label === href)) {
        return parseEmbeddableVideoUrl(normHref);
      }
    }

    return null;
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
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'OBJECT' || tag === 'EMBED') return;

    // Safely allow ONLY YouTube & Google Drive iframe embeds
    if (tag === 'IFRAME') {
      const embedInfo = parseAllowedIframeSrc(srcNode);
      if (embedInfo) {
        destParent.appendChild(createVideoEmbedElement(embedInfo));
      }
      return;
    }

    // Automatically convert standalone YouTube / Google Drive links on their own line/paragraph
    if (tag === 'P' || tag === 'DIV') {
      const standalone = extractStandaloneVideoFromElement(srcNode);
      if (standalone) {
        destParent.appendChild(createVideoEmbedElement(standalone));
        return;
      }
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
      str
        .split(/\r?\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
        .forEach((para) => {
          const lines = para.split(/\r?\n/);
          let bufferedLines = [];

          const flushLines = () => {
            if (!bufferedLines.length) return;
            const pEl = document.createElement('p');
            bufferedLines.forEach((line, idx) => {
              appendLinkedText(pEl, line);
              if (idx < bufferedLines.length - 1) pEl.appendChild(document.createElement('br'));
            });
            container.appendChild(pEl);
            bufferedLines = [];
          };

          lines.forEach((line) => {
            const trimmed = line.trim();
            const embedInfo = trimmed && !/\s/.test(trimmed) ? parseEmbeddableVideoUrl(trimmed) : null;
            if (embedInfo) {
              flushLines();
              container.appendChild(createVideoEmbedElement(embedInfo));
            } else {
              bufferedLines.push(line);
            }
          });
          flushLines();
        });
      return;
    }

    const parsed = new DOMParser().parseFromString(str, 'text/html');
    Array.from(parsed.body.childNodes).forEach((node) => sanitizeNodeInto(node, container));
  }

  /* ------------------------------------------------------------------------
     Dynamic SEO & BlogPosting JSON-LD
     ------------------------------------------------------------------------ */

  function setMetaContent(selector, value) {
    const el = document.querySelector(selector);
    if (el) el.setAttribute('content', value);
  }

  function buildPostSchema(post) {
    const postUrl = `${SITE_ORIGIN}post.html?slug=${encodeURIComponent(post.slug)}`;
    const schema = {
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: post.headline,
      description: post.excerpt || `${post.headline} — ${state.brandName}`,
      url: postUrl,
      mainEntityOfPage: {
        '@type': 'WebPage',
        '@id': postUrl,
      },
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
    if (post.dateIso) schema.datePublished = post.dateIso;
    if (post.imageAbsoluteUrl) schema.image = post.imageAbsoluteUrl;
    return schema;
  }

  function updateDynamicSeo(post) {
    const title = `${post.headline} | ${state.brandName}`;
    const desc = post.excerpt || `Read ${post.headline} on ${state.brandName} by ${state.authorName}.`;
    const canonicalUrl = `${SITE_ORIGIN}post.html?slug=${encodeURIComponent(post.slug)}`;
    const ogImg = post.imageAbsoluteUrl || DEFAULT_OG_IMAGE;

    document.title = title;
    if (els.canonicalLink) els.canonicalLink.setAttribute('href', canonicalUrl);

    setMetaContent('meta[name="description"]', desc);
    setMetaContent('meta[name="application-name"]', state.brandName);
    setMetaContent('meta[property="og:type"]', 'article');
    setMetaContent('meta[property="og:site_name"]', state.brandName);
    setMetaContent('meta[property="og:title"]', title);
    setMetaContent('meta[property="og:description"]', desc);
    setMetaContent('meta[property="og:url"]', canonicalUrl);
    setMetaContent('meta[property="og:image"]', ogImg);
    setMetaContent('meta[name="twitter:title"]', title);
    setMetaContent('meta[name="twitter:description"]', desc);
    setMetaContent('meta[name="twitter:image"]', ogImg);

    if (els.schemaJsonLd) {
      els.schemaJsonLd.textContent = JSON.stringify(buildPostSchema(post), null, 2);
    }
  }

  /* ------------------------------------------------------------------------
     Toast & Auth Session Management (localStorage + Live Users Verification)
     ------------------------------------------------------------------------ */

  let toastTimer = null;

  function showToast(message) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 3000);
  }

  function readUserSession() {
    try {
      const raw = localStorage.getItem(USER_SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.email && parsed.username && parsed.token) {
        return parsed;
      }
    } catch {
      return null;
    }
    return null;
  }

  function saveUserSession(userObj) {
    state.user = userObj;
    try {
      localStorage.setItem(USER_SESSION_KEY, JSON.stringify(userObj));
    } catch {
      // Ignore storage errors
    }
    updateUserSessionBar();
  }

  function clearUserSession() {
    state.user = null;
    try {
      localStorage.removeItem(USER_SESSION_KEY);
    } catch {
      // Ignore storage errors
    }
    updateUserSessionBar();
  }

  function updateUserSessionBar() {
    if (!els.userSessionBar || !els.userSessionName) return;
    if (state.user && state.user.username) {
      els.userSessionName.textContent = `@${state.user.username}`;
      els.userSessionBar.hidden = false;
    } else {
      els.userSessionBar.hidden = true;
      els.userSessionName.textContent = '';
    }
  }

  async function apiPost(payload) {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow',
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = JSON.parse(await response.text());
    return data;
  }

  async function verifySessionLive() {
    if (!state.user) return false;
    try {
      const res = await apiPost({
        action: 'verifyUser',
        email: state.user.email,
        username: state.user.username,
        token: state.user.token,
      });
      if (res && res.status === 'success' && res.valid) {
        return true;
      }
      clearUserSession();
      return false;
    } catch {
      // On network outage, do not abruptly crash — require explicit retry on download
      return null;
    }
  }

  function triggerDownload(url) {
    if (!url) return;
    window.open(url, '_blank', 'noopener,noreferrer');
    showToast('Download started.');
  }

  async function handleDownloadClick() {
    if (!state.currentPost || !state.currentPost.downloadEnabled) return;

    if (!state.user) {
      state.pendingDownload = true;
      openAuthModal('login');
      return;
    }

    const origText = els.downloadLabel.textContent;
    els.downloadBtn.disabled = true;
    els.downloadLabel.textContent = 'Checking…';

    try {
      const valid = await verifySessionLive();
      if (valid === true) {
        triggerDownload(state.currentPost.downloadUrl);
      } else if (valid === false) {
        state.pendingDownload = true;
        openAuthModal('login', 'Your account session is no longer active. Please sign in or create an account to continue.');
      } else {
        showToast('Could not verify session right now. Please try again.');
      }
    } finally {
      els.downloadBtn.disabled = false;
      els.downloadLabel.textContent = origText;
    }
  }

  /* ------------------------------------------------------------------------
     Auth Modal & Google Identity Services
     ------------------------------------------------------------------------ */

  function setAuthError(msg) {
    if (!els.authError) return;
    if (!msg) {
      els.authError.hidden = true;
      els.authError.textContent = '';
    } else {
      els.authError.textContent = msg;
      els.authError.hidden = false;
    }
  }

  function setAuthTab(tab) {
    const isLogin = tab === 'login';
    els.authTabLogin.classList.toggle('is-active', isLogin);
    els.authTabLogin.setAttribute('aria-selected', String(isLogin));
    els.authTabSignup.classList.toggle('is-active', !isLogin);
    els.authTabSignup.setAttribute('aria-selected', String(!isLogin));
    els.loginForm.hidden = !isLogin;
    els.signupForm.hidden = isLogin;
    setAuthError('');
  }

  function initGoogleButton() {
    if (!els.googleContainer) return;
    if (typeof google === 'undefined' || !google.accounts || !google.accounts.id) return;

    if (!state.gsiInitialized) {
      google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: handleGoogleCredentialResponse,
        auto_select: false,
      });
      state.gsiInitialized = true;
    }

    els.googleContainer.textContent = '';
    google.accounts.id.renderButton(els.googleContainer, {
      theme: 'filled_black',
      size: 'large',
      shape: 'pill',
      text: 'continue_with',
      width: 300,
    });
  }

  function openAuthModal(tab = 'login', noticeMsg = '') {
    state.lastFocusedEl = document.activeElement;
    setAuthTab(tab);
    if (noticeMsg) setAuthError(noticeMsg);
    els.authModal.hidden = false;
    document.body.classList.add('modal-open');
    initGoogleButton();
    if (tab === 'login') els.loginIdentifier.focus();
    else els.signupEmail.focus();
  }

  function closeAuthModal() {
    if (!els.authModal || els.authModal.hidden) return;
    els.authModal.hidden = true;
    document.body.classList.remove('modal-open');
    setAuthError('');
    if (state.lastFocusedEl && typeof state.lastFocusedEl.focus === 'function') {
      state.lastFocusedEl.focus();
    }
  }

  function finishAuthSuccess(userObj) {
    saveUserSession(userObj);
    const shouldDownload = state.pendingDownload;
    state.pendingDownload = false;
    closeAuthModal();
    showToast(`Signed in as @${userObj.username}`);
    if (shouldDownload && state.currentPost && state.currentPost.downloadEnabled) {
      triggerDownload(state.currentPost.downloadUrl);
    }
  }

  async function handleGoogleCredentialResponse(response) {
    if (!response || !response.credential) {
      setAuthError('Google sign-in did not return a credential.');
      return;
    }
    setAuthError('');
    try {
      const res = await apiPost({
        action: 'googleAuth',
        credential: response.credential,
      });
      if (!res || res.status !== 'success' || !res.user) {
        throw new Error((res && res.message) || 'Google sign-in failed.');
      }
      finishAuthSuccess(res.user);
    } catch (err) {
      setAuthError(err.message || 'Could not complete Google sign-in.');
    }
  }

  async function handleUserLoginSubmit(event) {
    event.preventDefault();
    const identifier = cleanString(els.loginIdentifier.value);
    const password = els.loginPassword.value;
    if (!identifier || !password) {
      setAuthError('Please enter your email/username and password.');
      return;
    }

    setAuthError('');
    els.loginSubmit.disabled = true;
    els.loginSubmitLabel.textContent = 'Signing in…';
    try {
      const res = await apiPost({ action: 'userLogin', identifier, password });
      if (!res || res.status !== 'success' || !res.user) {
        throw new Error((res && res.message) || 'Invalid credentials.');
      }
      finishAuthSuccess(res.user);
    } catch (err) {
      setAuthError(err.message || 'Could not sign in.');
    } finally {
      els.loginSubmit.disabled = false;
      els.loginSubmitLabel.textContent = 'Log In';
    }
  }

  async function handleUserSignupSubmit(event) {
    event.preventDefault();
    const email = cleanString(els.signupEmail.value);
    const username = cleanString(els.signupUsername.value);
    const password = els.signupPassword.value;
    if (!email || !username || !password) {
      setAuthError('Please fill in all fields.');
      return;
    }

    setAuthError('');
    els.signupSubmit.disabled = true;
    els.signupSubmitLabel.textContent = 'Creating account…';
    try {
      const res = await apiPost({ action: 'userSignup', email, username, password });
      if (!res || res.status !== 'success' || !res.user) {
        throw new Error((res && res.message) || 'Could not create account.');
      }
      finishAuthSuccess(res.user);
    } catch (err) {
      setAuthError(err.message || 'Could not create account.');
    } finally {
      els.signupSubmit.disabled = false;
      els.signupSubmitLabel.textContent = 'Create Account';
    }
  }

  /* ------------------------------------------------------------------------
     Rendering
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
    state.brandName = getField(profile, ['Website Name', 'Website_Name', 'WebsiteName']) || DEFAULT_BRAND;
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
  }

  function renderPost(post) {
    state.currentPost = post;
    els.postLoading.hidden = true;
    els.postLoading.style.display = 'none';
    els.postError.hidden = true;
    els.postError.style.display = 'none';
    els.postArticle.hidden = false;
    els.postArticle.style.display = '';

    // Prominent Featured Image
    if (post.imageCandidates.length > 0) {
      els.postCoverWrap.hidden = false;
      els.postCoverImg.alt = post.imageAlt;
      let idx = 0;
      els.postCoverImg.onerror = () => {
        idx += 1;
        if (idx < post.imageCandidates.length) {
          els.postCoverImg.src = post.imageCandidates[idx];
        } else {
          els.postCoverWrap.hidden = true;
        }
      };
      els.postCoverImg.src = post.imageCandidates[idx];
    } else {
      els.postCoverImg.src = '';
      els.postCoverWrap.hidden = true;
    }

    els.postCategory.textContent = post.category;
    els.postCategory.hidden = !post.category;

    if (post.dateLabel) {
      els.postDate.textContent = post.dateLabel;
      if (post.dateIso) els.postDate.setAttribute('datetime', post.dateIso);
      els.postDate.hidden = false;
    } else {
      els.postDate.hidden = true;
    }

    els.postReadTime.textContent = post.readTime;
    els.postReadTime.hidden = !post.readTime;
    els.postTitle.textContent = post.headline;
    els.postAuthor.textContent = state.authorName;

    renderSanitizedBlogBody(els.postBody, post.bodyRaw);

    // Per-post Download box: ONLY shown when ShowDownload === "Show" and URL exists
    els.downloadBox.hidden = !post.downloadEnabled;

    updateDynamicSeo(post);
    renderRecentPosts(post);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function renderRecentPosts(currentPost) {
    const others = state.posts.filter((p) => p.slug !== currentPost.slug).slice(0, 3);
    if (!others.length) {
      els.recentSection.hidden = true;
      return;
    }

    els.recentGrid.textContent = '';
    others.forEach((post) => {
      const card = makeEl('a', 'glass-card blog-card');
      card.href = `./post.html?slug=${encodeURIComponent(post.slug)}`;
      card.setAttribute('aria-label', `Read article: ${post.headline}`);

      const thumb = makeEl('div', 'blog-card-thumb');
      if (post.imageCandidates.length > 0) {
        const img = document.createElement('img');
        img.className = 'blog-card-img';
        img.alt = post.imageAlt;
        img.loading = 'lazy';
        img.decoding = 'async';
        let idx = 0;
        img.src = post.imageCandidates[idx];
        img.addEventListener('error', () => {
          idx += 1;
          if (idx < post.imageCandidates.length) {
            img.src = post.imageCandidates[idx];
          } else {
            img.remove();
            const fb = makeEl('div', 'portfolio-thumb-fallback');
            fb.appendChild(makeEl('span', 'fallback-monogram', state.brandName));
            thumb.appendChild(fb);
          }
        });
        thumb.appendChild(img);
      } else {
        const fb = makeEl('div', 'portfolio-thumb-fallback');
        fb.appendChild(makeEl('span', 'fallback-monogram', state.brandName));
        thumb.appendChild(fb);
      }
      card.appendChild(thumb);

      const body = makeEl('div', 'blog-card-body');
      const meta = makeEl('div', 'blog-meta-row');
      meta.appendChild(makeEl('span', 'badge-category', post.category));
      if (post.dateLabel) {
        const t = makeEl('time', 'blog-date', post.dateLabel);
        if (post.dateIso) t.setAttribute('datetime', post.dateIso);
        meta.appendChild(t);
      }
      body.appendChild(meta);
      body.appendChild(makeEl('h3', 'blog-card-title', post.headline));
      if (post.excerpt) body.appendChild(makeEl('p', 'blog-card-excerpt', createExcerpt(post.plainText, 120)));
      card.appendChild(body);

      els.recentGrid.appendChild(card);
    });

    els.recentSection.hidden = false;
  }

  function renderNotFound(title, message) {
    els.postLoading.hidden = true;
    els.postLoading.style.display = 'none';
    els.postArticle.hidden = true;
    els.postArticle.style.display = 'none';
    els.recentSection.hidden = true;
    els.recentSection.style.display = 'none';
    els.postErrorTitle.textContent = title;
    els.postErrorText.textContent = message;
    els.postError.hidden = false;
    els.postError.style.display = '';
  }

  /* ------------------------------------------------------------------------
     Data Load & Events
     ------------------------------------------------------------------------ */

  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.status === 'success' ? parsed : null;
    } catch {
      return null;
    }
  }

  function writeCache(payload) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ ...payload, _cachedAt: Date.now() }));
    } catch {
      // Ignore storage errors
    }
  }

  async function loadArticle() {
    let payload = null;
    try {
      const resp = await fetch(DATA_URL, { method: 'GET', cache: 'no-cache' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      payload = JSON.parse(await resp.text());
      if (!payload || payload.status !== 'success') throw new Error('Invalid payload');
      writeCache(payload);
    } catch {
      payload = readCache();
    }

    if (!payload) {
      renderNotFound('Unable to load article', 'Content is taking longer than usual to load. Please refresh the page.');
      return;
    }

    const profile = payload.profile || payload.Profile_About || {};
    const rawBlog = payload.blog || payload.Blog || payload.posts || payload.Posts || [];
    applyBrand(profile);
    state.posts = buildNormalizedPosts(rawBlog);

    const found = findPostByParams(state.posts, window.location.search);
    if (!found) {
      renderNotFound('Article not found', 'The article you requested could not be found or has been unpublished.');
      return;
    }

    renderPost(found);
  }

  function toggleMobileDrawer(forceOpen) {
    const isExpanded = els.menuToggle.getAttribute('aria-expanded') === 'true';
    const nextState = typeof forceOpen === 'boolean' ? forceOpen : !isExpanded;
    els.menuToggle.setAttribute('aria-expanded', String(nextState));
    els.mobileDrawer.hidden = !nextState;
  }

  function bindEvents() {
    window.addEventListener(
      'scroll',
      () => {
        if (els.header) els.header.classList.toggle('scrolled', window.scrollY > 18);
      },
      { passive: true }
    );

    if (els.menuToggle) {
      els.menuToggle.addEventListener('click', () => toggleMobileDrawer());
    }
    els.mobileNavLinks.forEach((link) => {
      link.addEventListener('click', () => toggleMobileDrawer(false));
    });

    els.downloadBtn.addEventListener('click', handleDownloadClick);
    els.userLogoutBtn.addEventListener('click', () => {
      clearUserSession();
      showToast('Logged out.');
    });

    els.authCloseBtn.addEventListener('click', () => {
      state.pendingDownload = false;
      closeAuthModal();
    });
    els.authTabLogin.addEventListener('click', () => setAuthTab('login'));
    els.authTabSignup.addEventListener('click', () => setAuthTab('signup'));
    els.loginForm.addEventListener('submit', handleUserLoginSubmit);
    els.signupForm.addEventListener('submit', handleUserSignupSubmit);

    els.authModal.addEventListener('click', (event) => {
      if (event.target === els.authModal) {
        state.pendingDownload = false;
        closeAuthModal();
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (!els.authModal.hidden) {
          state.pendingDownload = false;
          closeAuthModal();
        } else if (!els.mobileDrawer.hidden) {
          toggleMobileDrawer(false);
        }
      }
    });
  }

  function init() {
    cacheElements();
    if (els.postError) {
      els.postError.hidden = true;
      els.postError.style.display = 'none';
    }
    if (els.footerYear) els.footerYear.textContent = String(new Date().getFullYear());
    state.user = readUserSession();
    updateUserSessionBar();
    bindEvents();
    loadArticle();
    // Live-verify persisted user session against Google Sheets Users tab
    if (state.user) {
      verifySessionLive();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
