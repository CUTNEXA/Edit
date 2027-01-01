/* ==========================================================================
   CUTNEXA CMS — WordPress-Style Blog Admin Controller
   Handles session auth, Quill.js editor, base64 image uploads, and post CRUD
   against the Google Apps Script Web App API via CORS-safe POST requests.
   ========================================================================== */

(() => {
  'use strict';

  const API_URL =
    'https://script.google.com/macros/s/AKfycby5NABLXk76HLf7u2vWjrGRjk0lHMlt0G7z8oqaQAyQ3xBp2B9cXBrOoLEd2Il1BPQ9wQ/exec';
  const SESSION_KEY = 'cutnexa_admin_session_v1';

  const state = {
    session: null,
    quill: null,
    posts: [],
    editingRow: null,
    imagePath: '',
    isUploading: false,
    isSaving: false,
  };

  const els = {};

  function cacheElements() {
    els.loginView = document.getElementById('login-view');
    els.loginForm = document.getElementById('login-form');
    els.loginUsername = document.getElementById('login-username');
    els.loginPassword = document.getElementById('login-password');
    els.passwordToggle = document.getElementById('password-toggle');
    els.loginError = document.getElementById('login-error');
    els.loginSubmitBtn = document.getElementById('login-submit-btn');
    els.loginSubmitLabel = document.getElementById('login-submit-label');

    els.dashboardView = document.getElementById('dashboard-view');
    els.sidebarToggle = document.getElementById('sidebar-toggle');
    els.sidebar = document.getElementById('wp-sidebar');
    els.sidebarOverlay = document.getElementById('sidebar-overlay');
    els.topbarUser = document.getElementById('topbar-user');
    els.logoutBtn = document.getElementById('logout-btn');

    els.navWrite = document.getElementById('nav-write');
    els.navPosts = document.getElementById('nav-posts');
    els.sidebarPostCount = document.getElementById('sidebar-post-count');

    els.notice = document.getElementById('admin-notice');
    els.noticeText = document.getElementById('admin-notice-text');
    els.noticeDismiss = document.getElementById('admin-notice-dismiss');

    els.viewWrite = document.getElementById('view-write');
    els.editorPageTitle = document.getElementById('editor-page-title');
    els.editingBadge = document.getElementById('editing-badge');
    els.resetEditorBtn = document.getElementById('reset-editor-btn');
    els.postForm = document.getElementById('post-form');
    els.postHeadline = document.getElementById('post-headline');
    els.postDate = document.getElementById('post-date');
    els.postCategory = document.getElementById('post-category');
    els.publishModeLabel = document.getElementById('publish-mode-label');
    els.cancelEditBtn = document.getElementById('cancel-edit-btn');
    els.publishBtn = document.getElementById('publish-btn');
    els.publishBtnLabel = document.getElementById('publish-btn-label');

    els.postImageFile = document.getElementById('post-image-file');
    els.uploadStatus = document.getElementById('upload-status');
    els.imagePreviewWrap = document.getElementById('image-preview-wrap');
    els.imagePreviewImg = document.getElementById('image-preview-img');
    els.imagePathWrap = document.getElementById('image-path-wrap');
    els.imagePathDisplay = document.getElementById('image-path-display');
    els.removeImageBtn = document.getElementById('remove-image-btn');
    els.postImageAlt = document.getElementById('post-image-alt');
    els.postShowDownload = document.getElementById('post-show-download');
    els.postDownloadUrl = document.getElementById('post-download-url');

    els.viewPosts = document.getElementById('view-posts');
    els.refreshPostsBtn = document.getElementById('refresh-posts-btn');
    els.addNewFromListBtn = document.getElementById('add-new-from-list-btn');
    els.postsTable = document.getElementById('posts-table');
    els.postsTbody = document.getElementById('posts-tbody');
    els.postsState = document.getElementById('posts-state');

    els.toast = document.getElementById('admin-toast');
  }

  /* ------------------------------------------------------------------------
     Helpers
     ------------------------------------------------------------------------ */

  function cleanString(value) {
    if (value === null || value === undefined) return '';
    return String(value).trim();
  }

  function todayIso() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  function normalizeDateInput(raw) {
    const str = cleanString(raw);
    if (!str) return todayIso();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (dmy) {
      return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    }
    const parsed = Date.parse(str);
    if (!Number.isNaN(parsed)) {
      const d = new Date(parsed);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    return todayIso();
  }

  const SITE_ORIGIN = 'https://cutnexa.github.io/';

  function decodeSafe(seg) {
    try {
      return decodeURIComponent(seg);
    } catch {
      return seg;
    }
  }

  function encodeRelativePath(raw) {
    return raw
      .replace(/^\.?\//, '')
      .split('/')
      .filter(Boolean)
      .map((seg) => encodeURIComponent(decodeSafe(seg)))
      .join('/');
  }

  function resolvePreviewCandidates(rawPath) {
    const str = cleanString(rawPath);
    if (!str) return [];
    if (str.startsWith('data:image/')) return [str];
    if (/^(?:https?:)?\/\//i.test(str)) {
      const url = str.startsWith('//') ? `https:${str}` : str;
      const driveMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i) ||
        url.match(/drive\.google\.com\/(?:open|uc|thumbnail)\?[^#]*\bid=([a-zA-Z0-9_-]+)/i);
      if (driveMatch && driveMatch[1]) {
        return [
          `https://drive.google.com/thumbnail?id=${driveMatch[1]}&sz=w1200`,
          `https://lh3.googleusercontent.com/d/${driveMatch[1]}=w1200`,
        ];
      }
      return [url];
    }
    if (str.includes('..')) return [];
    const encoded = encodeRelativePath(str);
    return [`./${encoded}`, `${SITE_ORIGIN}${encoded}`];
  }

  function resolvePreviewSrc(rawPath) {
    const candidates = resolvePreviewCandidates(rawPath);
    return candidates.length > 0 ? candidates[0] : '';
  }

  function applyImgWithFallback(imgEl, candidates, onAllFailed) {
    if (!imgEl || !candidates || candidates.length === 0) {
      if (onAllFailed) onAllFailed();
      return;
    }
    let idx = 0;
    imgEl.onerror = () => {
      idx += 1;
      if (idx < candidates.length) {
        imgEl.src = candidates[idx];
      } else {
        imgEl.onerror = null;
        if (onAllFailed) onAllFailed();
      }
    };
    imgEl.src = candidates[0];
  }

  function getPostField(post, keys) {
    if (!post || typeof post !== 'object') return '';
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(post, key)) {
        const val = cleanString(post[key]);
        if (val) return val;
      }
    }
    const lowerMap = {};
    Object.keys(post).forEach((k) => {
      lowerMap[k.toLowerCase()] = post[k];
    });
    for (const key of keys) {
      const val = cleanString(lowerMap[key.toLowerCase()]);
      if (val) return val;
    }
    return '';
  }

  function setButtonLoading(btn, labelEl, isLoading, loadingText, defaultText) {
    if (!btn || !labelEl) return;
    btn.disabled = isLoading;
    const existingSpinner = btn.querySelector('.spinner');
    if (isLoading) {
      if (!existingSpinner) {
        const sp = document.createElement('span');
        sp.className = 'spinner';
        sp.setAttribute('aria-hidden', 'true');
        btn.insertBefore(sp, labelEl);
      }
      labelEl.textContent = loadingText;
    } else {
      if (existingSpinner) existingSpinner.remove();
      labelEl.textContent = defaultText;
    }
  }

  function showNotice(type, message) {
    if (!els.notice || !els.noticeText) return;
    els.notice.className = `wp-notice wp-notice-${type}`;
    els.noticeText.textContent = message;
    els.notice.hidden = false;
  }

  function hideNotice() {
    if (!els.notice) return;
    els.notice.hidden = true;
  }

  let toastTimer = null;

  function showToast(message, type = 'success') {
    if (!els.toast) return;
    els.toast.className = `wp-toast is-${type}`;
    els.toast.textContent = message;
    els.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 3200);
  }

  function saveSession(username, password) {
    state.session = { username, password };
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(state.session));
    } catch {
      // Ignore storage errors
    }
  }

  function readSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.username && parsed.password) {
        return { username: String(parsed.username), password: String(parsed.password) };
      }
    } catch {
      return null;
    }
    return null;
  }

  function clearSession() {
    state.session = null;
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  /* ------------------------------------------------------------------------
     API Client (CORS-safe text/plain POST for Google Apps Script)
     ------------------------------------------------------------------------ */

  async function apiPost(payload) {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
      redirect: 'follow',
    });

    if (!response.ok) {
      throw new Error(`Server returned HTTP ${response.status}`);
    }

    const rawText = await response.text();
    let data;
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error('Unexpected response from server. Ensure the Apps Script Web App is deployed with public access.');
    }

    const ok = data && (data.status === 'success' || data.success === true);
    if (!ok) {
      throw new Error((data && (data.message || data.error)) || 'Request failed.');
    }

    return data;
  }

  /* ------------------------------------------------------------------------
     Quill.js Rich Text Editor
     ------------------------------------------------------------------------ */

  function initQuill() {
    if (state.quill || typeof Quill === 'undefined') return;
    state.quill = new Quill('#editor-container', {
      theme: 'snow',
      placeholder: 'Write your article here…',
      modules: {
        toolbar: [
          [{ header: [2, 3, false] }],
          ['bold', 'italic', 'underline', 'strike'],
          ['blockquote'],
          [{ list: 'ordered' }, { list: 'bullet' }],
          ['link'],
          ['clean'],
        ],
      },
    });
  }

  function getEditorHtml() {
    if (!state.quill) return '';
    const html = cleanString(state.quill.root.innerHTML);
    const plain = cleanString(state.quill.getText());
    if (!plain && (!html || html === '<p><br></p>')) return '';
    return html;
  }

  function setEditorHtml(html) {
    if (!state.quill) return;
    const value = cleanString(html);
    if (!value) {
      state.quill.setText('');
      return;
    }
    state.quill.clipboard.dangerouslyPasteHTML(value);
  }

  /* ------------------------------------------------------------------------
     View Navigation & Sidebar
     ------------------------------------------------------------------------ */

  function setSidebarOpen(isOpen) {
    if (!els.sidebar || !els.sidebarOverlay || !els.sidebarToggle) return;
    els.sidebar.classList.toggle('is-open', isOpen);
    els.sidebarOverlay.hidden = !isOpen;
    els.sidebarToggle.setAttribute('aria-expanded', String(isOpen));
  }

  function switchView(viewName) {
    const showWrite = viewName === 'write';
    els.viewWrite.hidden = !showWrite;
    els.viewPosts.hidden = showWrite;
    els.navWrite.classList.toggle('is-active', showWrite);
    els.navPosts.classList.toggle('is-active', !showWrite);
    setSidebarOpen(false);

    if (!showWrite) {
      fetchPosts();
    }
  }

  function showLoginScreen() {
    els.dashboardView.hidden = true;
    els.loginView.hidden = false;
    els.loginPassword.value = '';
    els.loginError.hidden = true;
    setSidebarOpen(false);
    hideNotice();
    if (els.loginUsername) els.loginUsername.focus();
  }

  function showDashboard() {
    els.loginView.hidden = true;
    els.dashboardView.hidden = false;
    if (els.topbarUser && state.session) {
      els.topbarUser.textContent = state.session.username;
    }
    initQuill();
    if (!els.postDate.value) {
      els.postDate.value = todayIso();
    }
    switchView('write');
    fetchPosts({ silent: true });
  }

  /* ------------------------------------------------------------------------
     Editor & Featured Image Logic
     ------------------------------------------------------------------------ */

  function setUploadStatus(text, { loading = false, tone = '' } = {}) {
    if (!els.uploadStatus) return;
    els.uploadStatus.textContent = '';
    els.uploadStatus.className = 'upload-status';
    if (tone === 'success') els.uploadStatus.classList.add('is-success');
    if (tone === 'error') els.uploadStatus.classList.add('is-error');

    if (loading) {
      const sp = document.createElement('span');
      sp.className = 'spinner spinner-dark';
      sp.setAttribute('aria-hidden', 'true');
      els.uploadStatus.appendChild(sp);
    }
    els.uploadStatus.appendChild(document.createTextNode(text));
    els.uploadStatus.hidden = false;
  }

  function updateImagePreview(previewInput, storedPath) {
    state.imagePath = cleanString(storedPath);
    const candidates = Array.isArray(previewInput)
      ? previewInput
      : previewInput
      ? resolvePreviewCandidates(previewInput)
      : [];

    if (candidates.length > 0) {
      els.imagePreviewWrap.hidden = false;
      applyImgWithFallback(els.imagePreviewImg, candidates, () => {
        // Hide broken thumbnail visual, but NEVER wipe state.imagePath!
        els.imagePreviewWrap.hidden = true;
      });
    } else {
      els.imagePreviewImg.onerror = null;
      els.imagePreviewImg.src = '';
      els.imagePreviewWrap.hidden = true;
    }

    if (state.imagePath) {
      els.imagePathDisplay.textContent = state.imagePath;
      els.imagePathWrap.hidden = false;
    } else {
      els.imagePathDisplay.textContent = '';
      els.imagePathWrap.hidden = true;
    }
  }

  function resetEditor() {
    state.editingRow = null;
    els.editorPageTitle.textContent = 'Add New Post';
    els.editingBadge.hidden = true;
    els.resetEditorBtn.hidden = true;
    els.cancelEditBtn.hidden = true;
    els.publishModeLabel.textContent = 'New Draft';
    els.publishBtnLabel.textContent = 'Publish Post';

    els.postHeadline.value = '';
    els.postDate.value = todayIso();
    els.postCategory.value = 'Video Editing';
    els.postImageAlt.value = '';
    els.postImageFile.value = '';
    if (els.postShowDownload) els.postShowDownload.value = 'Hide';
    if (els.postDownloadUrl) els.postDownloadUrl.value = '';
    els.uploadStatus.hidden = true;
    updateImagePreview([], '');
    setEditorHtml('');
  }

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const stripped = result.replace(/^data:image\/[^;]+;base64,/i, '');
        resolve({ dataUrl: result, base64Content: stripped });
      };
      reader.onerror = () => reject(new Error('Failed to read selected image file.'));
      reader.readAsDataURL(file);
    });
  }

  async function handleImageUpload(event) {
    const file = event.target.files && event.target.files[0];
    if (!file || !state.session) return;

    if (!file.type.startsWith('image/')) {
      setUploadStatus('Please select a valid image file.', { tone: 'error' });
      els.postImageFile.value = '';
      return;
    }

    state.isUploading = true;
    els.publishBtn.disabled = true;
    setUploadStatus(`Uploading ${file.name}…`, { loading: true });

    try {
      const { dataUrl, base64Content } = await readFileAsBase64(file);
      els.imagePreviewImg.src = dataUrl;
      els.imagePreviewWrap.hidden = false;

      const res = await apiPost({
        action: 'uploadImage',
        username: state.session.username,
        password: state.session.password,
        fileName: file.name,
        base64Content,
      });

      const returnedPath = cleanString(res.imagePath || res.path || res.filePath || res.url || '');
      if (!returnedPath) {
        throw new Error('Upload succeeded, but no imagePath was returned by the server.');
      }

      updateImagePreview(dataUrl, returnedPath);
      setUploadStatus('Image uploaded successfully.', { tone: 'success' });
      showToast('Featured image uploaded.', 'success');
    } catch (err) {
      setUploadStatus(err.message || 'Image upload failed.', { tone: 'error' });
      showNotice('error', `Image upload failed: ${err.message || 'Unknown error'}`);
      els.postImageFile.value = '';
    } finally {
      state.isUploading = false;
      els.publishBtn.disabled = state.isSaving;
    }
  }

  async function handlePostSubmit(event) {
    event.preventDefault();
    if (!state.session || state.isUploading || state.isSaving) return;

    hideNotice();
    const headline = cleanString(els.postHeadline.value);
    const date = cleanString(els.postDate.value) || todayIso();
    const category = cleanString(els.postCategory.value) || 'Video Editing';
    const blogHtml = getEditorHtml();
    const imageAlt = cleanString(els.postImageAlt.value) || headline;

    if (!headline) {
      showNotice('error', 'Please enter a post headline before publishing.');
      els.postHeadline.focus();
      return;
    }

    if (!blogHtml) {
      showNotice('error', 'Please write some article content in the editor.');
      if (state.quill) state.quill.focus();
      return;
    }

    const isEditing = state.editingRow !== null && state.editingRow !== undefined && state.editingRow !== '';
    const action = isEditing ? 'updatePost' : 'savePost';
    const showDownload = els.postShowDownload && els.postShowDownload.value === 'Show' ? 'Show' : 'Hide';
    const downloadUrl = els.postDownloadUrl ? cleanString(els.postDownloadUrl.value) : '';
    const payload = {
      action,
      username: state.session.username,
      password: state.session.password,
      Date: date,
      Headline: headline,
      Category: category,
      Blog: blogHtml,
      Image: state.imagePath,
      ImageAlt: imageAlt,
      ShowDownload: showDownload,
      DownloadUrl: downloadUrl,
    };
    if (isEditing) {
      payload.row = state.editingRow;
      if (!state.imagePath) {
        payload.RemoveImage = true;
      }
    }

    state.isSaving = true;
    setButtonLoading(
      els.publishBtn,
      els.publishBtnLabel,
      true,
      isEditing ? 'Updating…' : 'Publishing…',
      isEditing ? 'Update Post' : 'Publish Post'
    );

    try {
      await apiPost(payload);
      const msg = isEditing ? 'Post updated successfully.' : 'Post published successfully.';
      showNotice('success', msg);
      showToast(msg, 'success');
      resetEditor();
      fetchPosts({ silent: true });
    } catch (err) {
      showNotice('error', err.message || 'Could not save the post. Please try again.');
      showToast('Failed to save post.', 'error');
    } finally {
      state.isSaving = false;
      const nowEditing = state.editingRow !== null && state.editingRow !== undefined && state.editingRow !== '';
      setButtonLoading(
        els.publishBtn,
        els.publishBtnLabel,
        false,
        '',
        nowEditing ? 'Update Post' : 'Publish Post'
      );
    }
  }

  /* ------------------------------------------------------------------------
     All Posts Table
     ------------------------------------------------------------------------ */

  function renderTableMessage(text, { loading = false } = {}) {
    els.postsTbody.textContent = '';
    els.postsTable.hidden = true;
    els.postsState.textContent = '';
    if (loading) {
      const sp = document.createElement('span');
      sp.className = 'spinner spinner-dark';
      sp.setAttribute('aria-hidden', 'true');
      els.postsState.appendChild(sp);
    }
    const p = document.createElement('span');
    p.textContent = text;
    els.postsState.appendChild(p);
    els.postsState.hidden = false;
  }

  function loadPostIntoEditor(post) {
    const row = post.row !== undefined ? post.row : post.Row;
    const headline = getPostField(post, ['Headline', 'Title']);
    const category = getPostField(post, ['Category']) || 'Video Editing';
    const date = normalizeDateInput(getPostField(post, ['Date']));
    const bodyHtml = getPostField(post, ['Blog', 'Content', 'Body']);
    const imgPath = getPostField(post, ['Image', 'Image_URL', 'Thumbnail']);
    const imgAlt = getPostField(post, ['ImageAlt', 'Image Alt', 'Image_Alt']);
    const showDownload = getPostField(post, ['ShowDownload', 'Show Download', 'Show_Download']);
    const downloadUrl = getPostField(post, ['DownloadUrl', 'Download URL', 'Download_URL', 'Download']);

    state.editingRow = row;
    els.editorPageTitle.textContent = 'Edit Post';
    els.editingBadge.hidden = false;
    els.resetEditorBtn.hidden = false;
    els.cancelEditBtn.hidden = false;
    els.publishModeLabel.textContent = 'Editing Published';
    els.publishBtnLabel.textContent = 'Update Post';

    els.postHeadline.value = headline;
    els.postDate.value = date;
    els.postCategory.value = category === 'Journal' ? 'Journal' : 'Video Editing';
    els.postImageAlt.value = imgAlt;
    if (els.postShowDownload) {
      els.postShowDownload.value = showDownload.toLowerCase() === 'show' ? 'Show' : 'Hide';
    }
    if (els.postDownloadUrl) {
      els.postDownloadUrl.value = downloadUrl;
    }
    els.postImageFile.value = '';
    els.uploadStatus.hidden = true;
    // Always populate preview & preserve saved Image path even without a fresh upload
    updateImagePreview(resolvePreviewCandidates(imgPath), imgPath);
    setEditorHtml(bodyHtml);

    switchView('write');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function deletePost(post) {
    if (!state.session) return;
    const row = post.row !== undefined ? post.row : post.Row;
    const headline = getPostField(post, ['Headline', 'Title']) || 'this post';
    const confirmed = window.confirm(`Are you sure you want to delete "${headline}"? This cannot be undone.`);
    if (!confirmed) return;

    try {
      await apiPost({
        action: 'deletePost',
        username: state.session.username,
        password: state.session.password,
        row,
      });
      if (state.editingRow === row) {
        resetEditor();
      }
      showNotice('success', `Deleted "${headline}".`);
      showToast('Post deleted.', 'success');
      fetchPosts();
    } catch (err) {
      showNotice('error', err.message || 'Could not delete the post.');
      showToast('Delete failed.', 'error');
    }
  }

  function renderPostsTable(posts) {
    els.sidebarPostCount.textContent = String(posts.length);

    if (!posts.length) {
      renderTableMessage('No posts found yet. Click "Add New" to publish your first article.');
      return;
    }

    els.postsState.hidden = true;
    els.postsTable.hidden = false;
    els.postsTbody.textContent = '';

    posts.forEach((post) => {
      const tr = document.createElement('tr');
      const headline = getPostField(post, ['Headline', 'Title']) || 'Untitled Post';
      const category = getPostField(post, ['Category']) || 'Journal';
      const date = getPostField(post, ['Date']) || '—';
      const imgPath = getPostField(post, ['Image', 'Image_URL', 'Thumbnail']);
      const imgAlt = getPostField(post, ['ImageAlt', 'Image Alt', 'Image_Alt']) || headline;
      const previewCandidates = resolvePreviewCandidates(imgPath);

      // Thumbnail
      const tdThumb = document.createElement('td');
      if (previewCandidates.length > 0) {
        const img = document.createElement('img');
        img.className = 'table-thumb';
        img.alt = imgAlt;
        img.loading = 'lazy';
        applyImgWithFallback(img, previewCandidates, () => {
          const emptyBox = document.createElement('div');
          emptyBox.className = 'table-thumb-empty';
          emptyBox.textContent = 'No img';
          tdThumb.replaceChildren(emptyBox);
        });
        tdThumb.appendChild(img);
      } else {
        const emptyBox = document.createElement('div');
        emptyBox.className = 'table-thumb-empty';
        emptyBox.textContent = 'No img';
        tdThumb.appendChild(emptyBox);
      }
      tr.appendChild(tdThumb);

      // Headline
      const tdTitle = document.createElement('td');
      const titleLink = document.createElement('button');
      titleLink.type = 'button';
      titleLink.className = 'wp-btn-link table-headline';
      titleLink.textContent = headline;
      titleLink.addEventListener('click', () => loadPostIntoEditor(post));
      tdTitle.appendChild(titleLink);
      tr.appendChild(tdTitle);

      // Category
      const tdCat = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = `badge ${category.toLowerCase() === 'journal' ? 'badge-cat-journal' : 'badge-cat-video'}`;
      badge.textContent = category;
      tdCat.appendChild(badge);
      tr.appendChild(tdCat);

      // Date
      const tdDate = document.createElement('td');
      tdDate.textContent = date;
      tr.appendChild(tdDate);

      // Actions
      const tdActions = document.createElement('td');
      const actionsWrap = document.createElement('div');
      actionsWrap.className = 'table-actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'wp-btn-link';
      editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', () => loadPostIntoEditor(post));

      const sep = document.createElement('span');
      sep.className = 'action-sep';
      sep.textContent = '|';
      sep.setAttribute('aria-hidden', 'true');

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'wp-btn-danger-link';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', () => deletePost(post));

      actionsWrap.appendChild(editBtn);
      actionsWrap.appendChild(sep);
      actionsWrap.appendChild(delBtn);
      tdActions.appendChild(actionsWrap);
      tr.appendChild(tdActions);

      els.postsTbody.appendChild(tr);
    });
  }

  async function fetchPosts({ silent = false } = {}) {
    if (!state.session) return;
    if (!silent) {
      renderTableMessage('Loading posts…', { loading: true });
    }
    els.refreshPostsBtn.disabled = true;

    try {
      const res = await apiPost({
        action: 'getPosts',
        username: state.session.username,
        password: state.session.password,
      });
      const posts = Array.isArray(res.posts)
        ? res.posts
        : Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.blog)
        ? res.blog
        : [];
      state.posts = posts;
      renderPostsTable(posts);
    } catch (err) {
      if (!silent) {
        renderTableMessage(err.message || 'Unable to load posts.');
        showNotice('error', err.message || 'Failed to load posts.');
      }
    } finally {
      els.refreshPostsBtn.disabled = false;
    }
  }

  /* ------------------------------------------------------------------------
     Authentication
     ------------------------------------------------------------------------ */

  async function handleLoginSubmit(event) {
    event.preventDefault();
    const username = cleanString(els.loginUsername.value);
    const password = els.loginPassword.value;

    els.loginError.hidden = true;
    if (!username || !password) {
      els.loginError.textContent = 'Please enter both username and password.';
      els.loginError.hidden = false;
      return;
    }

    setButtonLoading(els.loginSubmitBtn, els.loginSubmitLabel, true, 'Signing in…', 'Log In');

    try {
      await apiPost({ action: 'login', username, password });
      saveSession(username, password);
      showDashboard();
      showToast('Signed in successfully.', 'success');
    } catch (err) {
      els.loginError.textContent = err.message || 'Invalid username or password.';
      els.loginError.hidden = false;
    } finally {
      setButtonLoading(els.loginSubmitBtn, els.loginSubmitLabel, false, '', 'Log In');
    }
  }

  function handleLogout() {
    clearSession();
    state.posts = [];
    resetEditor();
    els.sidebarPostCount.textContent = '0';
    showLoginScreen();
    showToast('Logged out.', 'success');
  }

  /* ------------------------------------------------------------------------
     Events & Init
     ------------------------------------------------------------------------ */

  function bindEvents() {
    els.loginForm.addEventListener('submit', handleLoginSubmit);

    els.passwordToggle.addEventListener('click', () => {
      const showing = els.loginPassword.type === 'text';
      els.loginPassword.type = showing ? 'password' : 'text';
      els.passwordToggle.textContent = showing ? 'Show' : 'Hide';
      els.passwordToggle.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
    });

    els.logoutBtn.addEventListener('click', handleLogout);

    els.sidebarToggle.addEventListener('click', () => {
      const open = els.sidebar.classList.contains('is-open');
      setSidebarOpen(!open);
    });
    els.sidebarOverlay.addEventListener('click', () => setSidebarOpen(false));

    els.navWrite.addEventListener('click', () => switchView('write'));
    els.navPosts.addEventListener('click', () => switchView('posts'));

    els.noticeDismiss.addEventListener('click', hideNotice);

    els.postImageFile.addEventListener('change', handleImageUpload);
    els.removeImageBtn.addEventListener('click', () => {
      els.postImageFile.value = '';
      els.uploadStatus.hidden = true;
      updateImagePreview('', '');
    });

    els.postForm.addEventListener('submit', handlePostSubmit);
    els.resetEditorBtn.addEventListener('click', resetEditor);
    els.cancelEditBtn.addEventListener('click', resetEditor);

    els.refreshPostsBtn.addEventListener('click', () => fetchPosts());
    els.addNewFromListBtn.addEventListener('click', () => {
      resetEditor();
      switchView('write');
    });
  }

  function init() {
    cacheElements();
    bindEvents();
    els.postDate.value = todayIso();

    const existing = readSession();
    if (existing) {
      state.session = existing;
      showDashboard();
    } else {
      showLoginScreen();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
