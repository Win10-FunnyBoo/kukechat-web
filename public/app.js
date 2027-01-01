/* =========================================================
   KukeChat 网页版 —— 纯静态逻辑（无依赖、无构建）
   接口/鉴权/代理约定参考 KukeChat-Client：
   - src/api/client.ts      请求头、客户端证明、URL 拼接
   - src/api/auth.ts        登录
   - src/api/conversations.ts / messages.ts
   - docs/bot-api.md        Bot API
   ========================================================= */
(function () {
  'use strict';

  /* ---------------- 常量 ---------------- */
  const CONFIG_KEY = 'kukechat-web-config';
  const DEVICE_KEY = 'kukechat-web-device';
  const DEFAULT_CONFIG = {
    apiBase: 'https://chat-api.kuke.ink',
    proxy: 'direct',
    proxyTemplate: '',
    proxyKey: '',
    authMode: 'user',
    token: '',
    username: '',
    theme: 'light',
    avatarShape: 'square',
    pollingMs: 3000,
    sendProof: true
  };
  const EMOJIS = [
    '😀','😄','😂','🙂','😉','😍','😘','😎','🤔','😭','😡','🥰',
    '👍','👎','👏','🙏','💪','🤝','✌️','👌','🫡','🎉','❤️','🔥',
    '✨','🌟','💡','🌈','☕','🍕','🐱','🐶','🚀','💯','✅','❌'
  ];

  /* ---------------- 状态 ---------------- */
  let config = loadConfig();
  const state = {
    me: null,
    conversations: [],
    currentConvId: null,
    messages: [],
    hasMore: false,
    search: '',
    pollingTimer: null,
    polling: false,
    pollWarned: false,
    convSignature: '',
    loadingOlder: false,
    backBtn: null,
    quote: null,
    mentions: [],
    mentionAll: false,
    members: [],
    membersConvId: null,
    mentionQuery: null,
    mentionIndex: 0,
    nearBottom: true,
    favoriteStickers: [],
    stickersLoaded: false,
    pickerTab: 'emoji',
    pickerMode: 'insert',
    pickerTargetId: null,
    menuMessage: null,
    pollDrafts: {},
    pollClosing: {},
    pollBusy: false,
    pollVoters: null,
    pollClockTimer: null,
    pokeBusy: false,
    memberMenuTarget: null
  };

  /* ---------------- DOM ---------------- */
  const $ = (sel) => document.querySelector(sel);
  const el = {
    authScreen: $('#auth-screen'),
    mainScreen: $('#main-screen'),
    authError: $('#auth-error'),
    userForm: $('#user-login-form'),
    botForm: $('#bot-login-form'),
    authPassword: $('#auth-password'),
    proxyHint: $('#proxy-hint'),
    proxyTemplateField: $('#proxy-template-field'),
    setProxyTemplateField: $('#set-proxy-template-field'),
    proxyKeyField: $('#proxy-key-field'),
    setProxyKeyField: $('#set-proxy-key-field'),
    localhostNotice: $('#localhost-notice'),
    convList: $('#conversation-list'),
    convEmpty: $('#conv-empty'),
    convSearch: $('#conv-search'),
    conversationPane: $('.conversation-pane'),
    chatPane: $('.chat-pane'),
    settingsPage: $('#settings-page'),
    helpPage: $('#help-page'),
    userPopover: $('#user-popover'),
    userPopoverAvatar: $('#user-popover-avatar'),
    userPopoverName: $('#user-popover-name'),
    userPopoverRole: $('#user-popover-role'),
    userPopoverHandle: $('#user-popover-handle'),
    navMe: $('#nav-me'),
    messages: $('#messages'),
    messagesInner: $('#messages-inner'),
    mentionPicker: $('#mention-picker'),
    quoteBar: $('#quote-bar'),
    quoteBarName: $('#quote-bar-name'),
    quoteBarPreview: $('#quote-bar-preview'),
    quoteCancel: $('#quote-cancel'),
    mentionBtn: $('#mention-btn'),
    chatTitle: $('#chat-title'),
    chatSubtitle: $('#chat-subtitle'),
    chatAvatar: $('#chat-avatar'),
    messageInput: $('#message-input'),
    sendBtn: $('#send-btn'),
    emojiBtn: $('#emoji-btn'),
    stickerBtn: $('#sticker-btn'),
    emojiPicker: $('#emoji-picker'),
    pickerTabs: $('#picker-tabs'),
    pickerEmojiGrid: $('#picker-emoji-grid'),
    pickerStickerGrid: $('#picker-sticker-grid'),
    stickerFileInput: $('#sticker-file-input'),
    messageMenu: $('#message-menu'),
    imageBtn: $('#image-btn'),
    imageInput: $('#image-input'),
    pollBtn: $('#poll-btn'),
    pollDialog: $('#poll-dialog'),
    pollDialogClose: $('#poll-dialog-close'),
    pollDialogCancel: $('#poll-dialog-cancel'),
    pollDialogSubmit: $('#poll-dialog-submit'),
    pollDialogError: $('#poll-dialog-error'),
    pollTitleInput: $('#poll-title-input'),
    pollTitleCount: $('#poll-title-count'),
    pollOptionsList: $('#poll-options-list'),
    pollOptionsCount: $('#poll-options-count'),
    pollAddOption: $('#poll-add-option'),
    pollMode: $('#poll-mode'),
    pollDeadline: $('#poll-deadline'),
    pollAnonymous: $('#poll-anonymous'),
    pollVotersDialog: $('#poll-voters-dialog'),
    pollVotersTitle: $('#poll-voters-title'),
    pollVotersClose: $('#poll-voters-close'),
    pollVotersTotal: $('#poll-voters-total'),
    pollVotersList: $('#poll-voters-list'),
    pollVotersEmpty: $('#poll-voters-empty'),
    pollVotersMore: $('#poll-voters-more'),
    toastContainer: $('#toast-container'),
    navMeAvatar: $('#nav-me-avatar')
  };

  // 「加载更早的消息」插在消息列表顶部，而不是独立横条
  const loadMoreWrap = make('div', 'load-more-wrap');
  const loadMoreBtn = make('button', 'btn btn-secondary btn-sm', '加载更早的消息');
  loadMoreBtn.type = 'button';
  loadMoreWrap.appendChild(loadMoreBtn);

  /* ---------------- 通用工具 ---------------- */
  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  // 与原版 lucide-react 一致的矢量图标（poll=ChartColumn，check=Check）
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const POLL_ICON_PATHS = ['M3 3v16a2 2 0 0 0 2 2h16', 'M18 17V9', 'M13 17V5', 'M8 17v-3'];
  const CHECK_ICON_PATHS = ['M20 6 9 17l-5-5'];
  function svgIcon(paths, className, size) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    if (className) svg.setAttribute('class', className);
    if (size) { svg.setAttribute('width', String(size)); svg.setAttribute('height', String(size)); }
    paths.forEach((d) => {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    });
    return svg;
  }

  // Chrome 60 没有 Element.replaceChildren，用这两个兼容助手代替
  function clearNode(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
    return node;
  }
  function setChildren(node, children) {
    clearNode(node);
    children.forEach((child) => { if (child) node.appendChild(child); });
    return node;
  }

  function isHttpUrl(value) {
    if (typeof value !== 'string') return false;
    try {
      const url = new URL(value, window.location.href);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch (_) {
      return false;
    }
  }

  // 后端返回的图片地址可能是 /uploads/... 相对路径，要指向 API 源而不是当前页面源
  function resolveAssetUrl(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim().replace(/^\/api\/v1\/uploads\//, '/uploads/');
    if (!trimmed) return null;
    if (/^blob:/i.test(trimmed)) return trimmed;
    try {
      const parsed = new URL(trimmed, window.location.href);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      if (!/^https?:\/\//i.test(trimmed) && trimmed.charAt(0) === '/') {
        const base = String(config.apiBase || '').trim().replace(/\/+$/, '');
        const origin = /^https?:\/\//i.test(base) ? new URL(base).origin : '';
        if (origin) return origin + trimmed;
      }
      return parsed.toString();
    } catch (_) {
      return null;
    }
  }

  function toast(message, type) {
    const node = make('div', 'toast' + (type ? ' ' + type : ''), message);
    el.toastContainer.appendChild(node);
    setTimeout(() => node.remove(), 3600);
  }

  function randomHex(length) {
    const bytes = new Uint8Array(Math.ceil(length / 2));
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').slice(0, length);
  }

  async function sha256Hex(input) {
    const bytes = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function timeLabel(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    if (isNaN(date.getTime())) return '';
    const now = new Date();
    const sameDay = date.toDateString() === now.toDateString();
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    return sameDay ? `${hh}:${mm}` : `${date.getMonth() + 1}月${date.getDate()}日 ${hh}:${mm}`;
  }

  function readErrorMessage(detail, status) {
    if (typeof detail === 'string') {
      const text = detail.trim();
      return text && !text.startsWith('<') ? text : `请求失败：${status}`;
    }
    if (detail && typeof detail === 'object') {
      if (detail.detail && typeof detail.detail === 'object' && typeof detail.detail.message === 'string') return detail.detail.message;
      if (typeof detail.detail === 'string' && detail.detail) return detail.detail;
      if (Array.isArray(detail.detail)) {
        const parts = detail.detail.map((item) => {
          if (typeof item === 'string') return item;
          if (item && typeof item === 'object') return item.msg || item.message || '';
          return '';
        }).filter(Boolean);
        if (parts.length) return `提交的内容不符合要求（${parts.slice(0, 3).join('；')}）`;
      }
      if (typeof detail.message === 'string' && detail.message) return detail.message;
    }
    return `请求失败：${status}`;
  }

  class ApiError extends Error {
    constructor(status, detail) {
      super(readErrorMessage(detail, status));
      this.name = 'ApiError';
      this.status = status;
      this.detail = detail;
    }
  }

  /* ---------------- 配置 ---------------- */
  function loadConfig() {
    try {
      const raw = localStorage.getItem(CONFIG_KEY);
      const saved = raw ? JSON.parse(raw) : {};
      return Object.assign({}, DEFAULT_CONFIG, saved && typeof saved === 'object' ? saved : {});
    } catch (_) {
      return Object.assign({}, DEFAULT_CONFIG);
    }
  }

  function saveConfig() {
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
    } catch (_) {
      /* 隐私模式下 localStorage 不可写，忽略 */
    }
  }

  function applyTheme() {
    document.documentElement.dataset.theme = config.theme || 'light';
  }

  function applyAvatarShape() {
    document.documentElement.dataset.avatar = config.avatarShape === 'circle' ? 'circle' : 'square';
  }

  function updateProxyHint() {
    const proxy = config.proxy;
    const needsKey = proxy === 'corsproxy' || proxy === 'corsproxydev';
    el.proxyTemplateField.hidden = proxy !== 'custom';
    el.setProxyTemplateField.hidden = proxy !== 'custom';
    el.proxyKeyField.hidden = !needsKey;
    el.setProxyKeyField.hidden = !needsKey;

    if (el.localhostNotice) {
      el.localhostNotice.hidden = proxy !== 'direct';
      if (window.location.protocol === 'file:') {
        el.localhostNotice.textContent = '当前是 file:// 打开，来源为 null，官方后端不会放行。请用本地静态服务器打开（python3 -m http.server 8000），再访问 http://localhost:8000。';
      }
    }

    if (el.proxyHint) {
      if (proxy === 'worker') {
        el.proxyHint.textContent = `自动使用当前域名 ${window.location.origin}/proxy 转发 API，无需 API Key 或额外配置。`;
      } else if (proxy === 'direct') {
        el.proxyHint.textContent = '官方后端允许 localhost / 127.0.0.1 来源，推荐用本地服务器打开并直连。其他来源需后端 CORS 放行。';
      } else if (needsKey) {
        el.proxyHint.textContent = '该代理现在所有请求（含 OPTIONS 预检）都要求 API Key，请填写 Key，否则会返回 401。';
      } else if (proxy === 'allorigins') {
        el.proxyHint.textContent = 'AllOrigins 只能读公开 GET，且不转发 Authorization 头：不能登录、不能发消息。';
      } else if (proxy === 'codetabs') {
        el.proxyHint.textContent = 'api.codetabs.com 近期常返回 521（服务不可用），不建议依赖。';
      } else {
        el.proxyHint.textContent = '自定义模板需支持转发 GET/POST 与自定义请求头；自建代理最可靠。';
      }
    }
  }

  function bindConfigInputs() {
    document.querySelectorAll('[data-config]').forEach((input) => {
      const key = input.dataset.config;
      const evt = input.type === 'checkbox' || input.tagName === 'SELECT' ? 'change' : 'input';
      input.addEventListener(evt, () => {
        let value = input.type === 'checkbox' ? input.checked : input.value;
        if (key === 'pollingMs') value = Math.min(60000, Math.max(1500, Number(value) || 3000));
        config[key] = value;
        saveConfig();
        syncConfigInputs(input);
        if (key === 'theme') applyTheme();
        if (key === 'avatarShape') applyAvatarShape();
        if (key === 'proxy') updateProxyHint();
      });
      // 离开输入框时把省略的协议补全，避免代理收到无 scheme 的目标地址
      if (key === 'apiBase') {
        input.addEventListener('change', () => {
          const value = input.value.trim();
          if (value && !/^https?:\/\//i.test(value)) {
            input.value = 'https://' + value;
            config.apiBase = input.value;
            saveConfig();
            syncConfigInputs(input);
          }
        });
      }
    });
  }

  function syncConfigInputs(except) {
    document.querySelectorAll('[data-config]').forEach((input) => {
      if (input === except) return;
      const key = input.dataset.config;
      if (input.type === 'checkbox') input.checked = Boolean(config[key]);
      else input.value = config[key] === undefined || config[key] === null ? '' : String(config[key]);
    });
  }

  function showAuthTab(mode) {
    config.authMode = mode === 'bot' ? 'bot' : 'user';
    saveConfig();
    document.querySelectorAll('[data-auth-tab]').forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.authTab === config.authMode);
    });
    el.userForm.hidden = config.authMode !== 'user';
    el.botForm.hidden = config.authMode !== 'bot';
  }

  /* ---------------- 代理层 ---------------- */
  function buildApiUrl(path) {
    let base = String(config.apiBase || '').trim().replace(/\/+$/, '');
    if (!base) throw new Error('请先填写后端 API 地址');
    // 用户常只填域名（如 chat-api.kuke.ink）。缺少协议时 corsproxy.io 会把
    // 目标当无效 URL，OPTIONS 预检返回 405，这里统一补 https://。
    if (!/^https?:\/\//i.test(base)) base = 'https://' + base;
    const cleanPath = path.startsWith('/') ? path : '/' + path;
    const prefix = base.endsWith('/api/v1') ? '' : '/api/v1';
    const target = base + prefix + cleanPath;
    const encoded = encodeURIComponent(target);

    const key = encodeURIComponent(String(config.proxyKey || '').trim());
    switch (config.proxy) {
      case 'worker':
        if (window.location.protocol === 'file:') {
          throw new Error('file:// 打开时没有同源 Worker 代理，请用 Worker 域名或本地 wrangler dev 打开');
        }
        return window.location.origin + '/proxy?url=' + encoded;
      case 'allorigins':
        return 'https://api.allorigins.win/raw?url=' + encoded;
      case 'corsproxy':
        return 'https://corsproxy.io/?' + (key ? 'key=' + key + '&' : '') + 'url=' + encoded;
      case 'corsproxydev':
        return 'https://api.corsproxy.dev/proxy?url=' + encoded + (key ? '&key=' + key : '');
      case 'codetabs':
        return 'https://api.codetabs.com/v1/proxy?quest=' + encoded;
      case 'custom': {
        const template = String(config.proxyTemplate || '').trim();
        if (!template) throw new Error('请填写自定义代理模板');
        if (!template.includes('{url}') && !template.includes('{encoded}')) {
          throw new Error('代理模板里需要包含 {url} 或 {encoded} 占位符');
        }
        return template.replace('{encoded}', encoded).replace('{url}', target);
      }
      default:
        return target;
    }
  }

  function deviceHeaders() {
    const headers = { 'X-Kuke-Platform': 'web' };
    try {
      const fpSource = [navigator.userAgent, navigator.language, Intl.DateTimeFormat().resolvedOptions().timeZone, screen.width + 'x' + screen.height].join('|');
      // 简单稳定的 32 位哈希（指纹只是防滥用，不是安全凭据）
      let hash = 5381;
      for (let i = 0; i < fpSource.length; i++) hash = ((hash << 5) + hash + fpSource.charCodeAt(i)) | 0;
      headers['X-Kuke-Fp'] = 'w' + (hash >>> 0).toString(16);
    } catch (_) {
      /* 读不到浏览器信息就少带一个头 */
    }
    try {
      const token = localStorage.getItem(DEVICE_KEY);
      if (token) headers['X-Kuke-Device'] = token;
    } catch (_) {
      /* 忽略 */
    }
    return headers;
  }

  async function proofHeaders(method, path) {
    if (!config.sendProof) return {};
    if (typeof crypto === 'undefined' || !crypto.subtle) {
      throw new Error('当前页面不是安全上下文（需 HTTPS 或 localhost），无法计算客户端证明头。请改用 HTTPS 地址或 localhost 打开。');
    }
    const timestamp = Date.now().toString();
    const nonce = randomHex(16);
    const proofPath = path.split('?')[0] || path;
    const signature = await sha256Hex(`${method.toUpperCase()}|${proofPath}|${timestamp}|${nonce}|KukeChat`);
    return {
      'X-Kuke-Client': 'kukechat-web/0.2.0',
      'X-Kuke-Timestamp': timestamp,
      'X-Kuke-Nonce': nonce,
      'X-Kuke-Proof': signature
    };
  }

  function authHeader() {
    if (!config.token) return {};
    return config.authMode === 'bot'
      ? { Authorization: 'Bot ' + config.token }
      : { Authorization: 'Bearer ' + config.token };
  }

  function explainProxyFailure(err) {
    const message = err && err.message ? err.message : '';
    switch (config.proxy) {
      case 'worker':
        return `同源 Worker 代理（${window.location.origin}/proxy）连接失败：该代理仅允许 https://chat-api.kuke.ink，请确认 Worker 已部署且后端地址正确。${message}`;
      case 'corsproxy':
      case 'corsproxydev':
        return `通过 ${config.proxy} 连接失败：该代理现在要求 API Key（连 OPTIONS 预检也要），请确认已填写；也可能是预检头未被允许。${message}`;
      case 'codetabs':
        return `api.codetabs.com 连接失败（常见为 521 服务不可用），建议改用 localhost 直连。${message}`;
      case 'allorigins':
        return `AllOrigins 连接失败：它只支持公开 GET，不能登录或发消息。建议改用 localhost 直连。${message}`;
      case 'direct':
        return `直连失败：后端可能未放行当前来源 ${window.location.origin}，或地址/网络有误。请用 localhost 打开本页，或检查后端 CORS。${message}`;
      default:
        return `通过自定义代理连接失败：${message}`;
    }
  }

  /**
   * 统一请求。path 是 /api/v1 之后的路径；代理只改外层 URL，真实 path 保持不变。
   */
  async function api(path, options) {
    const opts = options || {};
    const method = opts.method || 'GET';
    const url = buildApiUrl(path);
    const headers = Object.assign({}, opts.headers || {}, deviceHeaders());
    if (opts.token !== null) Object.assign(headers, authHeader());

    let body = opts.body;
    if (body !== undefined && body !== null && !(body instanceof FormData) && !(body instanceof URLSearchParams)) {
      body = JSON.stringify(body);
      headers['Content-Type'] = 'application/json';
    }

    Object.assign(headers, await proofHeaders(method, path));

    let response;
    try {
      response = await fetch(url, { method, headers, body, cache: 'no-store' });
    } catch (err) {
      throw new Error(explainProxyFailure(err));
    }

    try {
      const issued = response.headers.get('X-Kuke-Device-Issue');
      if (issued) localStorage.setItem(DEVICE_KEY, issued);
    } catch (_) {
      /* 代理可能没暴露响应头 */
    }

    const text = await response.text();
    let payload;
    if (text) {
      try { payload = JSON.parse(text); } catch (_) { payload = text; }
    }
    if (!response.ok) {
      const error = new ApiError(response.status, payload);
      if (response.status === 401 && (config.proxy === 'corsproxy' || config.proxy === 'corsproxydev')) {
        error.message = '代理返回 401：需要有效的 API Key（OPTIONS 预检也一样）。请在配置里填写 Key，或改用 localhost 直连。';
      }
      if (response.status === 403 && /invalid client/i.test(error.message) && config.proxy !== 'direct') {
        error.message = '后端返回 Invalid client：代理很可能剥离了 X-Kuke-* 客户端证明头。请改用 localhost 直连，或换一个会转发自定义头的代理。';
      }
      throw error;
    }
    return payload;
  }

  /* ---------------- 业务接口 ---------------- */
  function isBot() { return config.authMode === 'bot'; }

  async function verifySession() {
    return api(isBot() ? '/bot-api/me' : '/auth/me');
  }

  async function login(username, password) {
    const payload = await api('/auth/login', {
      method: 'POST',
      token: null,
      body: { username_or_email: username, password, remember_me: true }
    });
    // api() 会自动带 token；登录时 config.token 可能为空，这里直接读返回值
    if (!payload || typeof payload.access_token !== 'string') throw new Error('登录响应里没有 access_token');
    return payload;
  }

  function normalizeConversations(payload) {
    if (Array.isArray(payload)) return payload;
    if (payload && Array.isArray(payload.items)) return payload.items;
    return [];
  }

  async function getConversations() {
    const payload = await api(isBot() ? '/bot-api/conversations' : '/conversations');
    return normalizeConversations(payload);
  }

  async function getMessages(convId, options) {
    const opts = options || {};
    const params = new URLSearchParams();
    if (opts.beforeId) params.set('before_id', String(opts.beforeId));
    if (opts.limit) params.set('limit', String(opts.limit));
    const query = params.toString();
    const path = isBot()
      ? `/bot-api/conversations/${convId}/messages${query ? '?' + query : ''}`
      : `/conversations/${convId}/messages${query ? '?' + query : ''}`;
    const payload = await api(path);
    const list = normalizeConversations(payload);
    return list.sort((a, b) => (a.id || 0) - (b.id || 0));
  }

  async function getConversationMembers(convId) {
    const path = isBot()
      ? `/bot-api/conversations/${convId}/members`
      : `/conversations/${convId}/members`;
    const payload = await api(path);
    return normalizeConversations(payload);
  }

  function buildBotMessage(text, quote, mentions, mentionAll) {
    let body = String(text || '');
    (mentions || []).forEach((item) => {
      if (item.user_id && item.name) body = body.replace('@' + item.name, `<at id="${item.user_id}"/>`);
    });
    if (mentionAll) body += ' <at_all/>';
    const prefix = quote && quote.message_id ? `<quote id="${quote.message_id}"/>` : '';
    return (prefix ? prefix + ' ' : '') + body.trim();
  }

  async function sendText(convId, text, extra) {
    const opts = extra || {};
    const path = isBot()
      ? `/bot-api/conversations/${convId}/messages`
      : `/conversations/${convId}/messages`;
    let body;
    if (isBot()) {
      body = { message: buildBotMessage(text, opts.quote, opts.mentions, opts.mentionAll) };
    } else {
      body = { content: text, type: 'text' };
      const metadata = {};
      if (opts.quote) metadata.quote = opts.quote;
      if (opts.mentions && opts.mentions.length) metadata.mentions = opts.mentions;
      if (opts.mentionAll) metadata.mention_all = true;
      if (Object.keys(metadata).length) body.metadata = metadata;
    }
    return api(path, { method: 'POST', body });
  }

  async function markRead(convId, lastMessageId) {
    if (isBot()) return;
    try {
      await api(`/conversations/${convId}/read`, {
        method: 'POST',
        body: { last_read_message_id: lastMessageId || null }
      });
    } catch (_) {
      /* 已读失败不影响聊天 */
    }
  }

  async function recallMessage(convId, messageId) {
    const path = isBot()
      ? `/bot-api/conversations/${convId}/messages/${messageId}/recall`
      : `/conversations/${convId}/messages/${messageId}/recall`;
    return api(path, { method: 'POST' });
  }

  async function toggleReaction(convId, messageId, emoji) {
    const path = isBot()
      ? `/bot-api/conversations/${convId}/messages/${messageId}/reactions`
      : `/conversations/${convId}/messages/${messageId}/reactions`;
    return api(path, { method: 'POST', body: { emoji } });
  }

  /* ---------------- 投票接口（与原版 /api/v1/conversations/{cid}/polls 一致） ---------------- */
  function createPoll(convId, payload) {
    return api(`/conversations/${convId}/polls`, { method: 'POST', body: payload });
  }
  function getPollState(convId, pollId) {
    return api(`/conversations/${convId}/polls/${pollId}`);
  }
  function votePoll(convId, pollId, optionIds) {
    return api(`/conversations/${convId}/polls/${pollId}/vote`, { method: 'PUT', body: { option_ids: optionIds } });
  }
  function closePoll(convId, pollId) {
    return api(`/conversations/${convId}/polls/${pollId}/close`, { method: 'POST' });
  }
  function getPollVoters(convId, pollId, optionId, offset, limit) {
    return api(`/conversations/${convId}/polls/${pollId}/options/${optionId}/voters?limit=${limit}&offset=${offset}`);
  }

  function getPokeOptions() {
    return api('/users/poke-options');
  }
  function pokeMember(convId, userId, action) {
    return api(`/conversations/${convId}/members/${userId}/poke`, {
      method: 'POST',
      body: action ? { action } : undefined
    });
  }

  async function uploadImage(file) {
    const form = new FormData();
    form.append('file', file);
    const path = isBot() ? '/bot-api/uploads/image' : '/uploads/message-image';
    const result = await api(path, { method: 'POST', body: form });
    if (!result || typeof result.url !== 'string') throw new Error('上传响应里没有图片地址');
    return result.url;
  }

  async function getFavoriteStickers() {
    const payload = await api('/stickers/favorites');
    return normalizeConversations(payload).filter((item) => item && typeof item.url === 'string');
  }

  async function addFavoriteSticker(sourceUrl) {
    return api('/stickers/favorites', { method: 'POST', body: { source_url: sourceUrl } });
  }

  async function removeFavoriteSticker(assetId) {
    return api(`/stickers/favorites/${assetId}`, { method: 'DELETE' });
  }

  async function sendSticker(url, assetId) {
    if (state.currentConvId == null || !url) return;
    const path = isBot()
      ? `/bot-api/conversations/${state.currentConvId}/messages`
      : `/conversations/${state.currentConvId}/messages`;
    let body;
    if (isBot()) {
      body = { message: `<img src="${url}"/>` };
    } else {
      const metadata = { sticker: true };
      if (assetId) metadata.sticker_asset_id = assetId;
      if (state.quote) metadata.quote = state.quote;
      body = { content: url, type: 'image', metadata };
    }
    const message = await api(path, { method: 'POST', body });
    state.quote = null;
    updateQuoteBar();
    if (message && message.id) appendMessages([message]);
    else await refreshMessages();
  }

  /* ---------------- 渲染：会话列表 ---------------- */
  function conversationTitle(conv) {
    if (!conv) return '会话';
    return conv.display_title || conv.title ||
      (conv.direct_user && (conv.direct_user.nickname || conv.direct_user.username)) ||
      (conv.name) || '未命名会话';
  }

  function avatarNode(name, url, className) {
    const node = make('span', 'avatar ' + (className || ''));
    const label = String(name || '?').trim().charAt(0).toUpperCase() || '?';
    if (isHttpUrl(url)) {
      const img = make('img');
      img.src = url;
      img.alt = '';
      img.addEventListener('error', () => { img.remove(); node.textContent = label; });
      node.appendChild(img);
    } else {
      node.textContent = label;
    }
    return node;
  }

  function renderConversations() {
    clearNode(el.convList);
    const keyword = state.search.trim().toLowerCase();
    const list = state.conversations.filter((conv) => {
      if (!keyword) return true;
      const preview = conv.last_message && conv.last_message.content ? String(conv.last_message.content) : '';
      return (conversationTitle(conv) + ' ' + preview).toLowerCase().includes(keyword);
    });

    el.convEmpty.hidden = list.length > 0;
    list.forEach((conv) => {
      const item = make('div', 'conv-item' +
        (conv.id === state.currentConvId ? ' active' : '') +
        (Number(conv.unread_count || 0) > 0 ? ' has-unread' : ''));
      item.addEventListener('click', () => openConversation(conv.id));

      item.appendChild(avatarNode(conversationTitle(conv), conv.avatar_url || (conv.direct_user && conv.direct_user.avatar_url), 'avatar-sm'));

      const main = make('div', 'conv-main');
      const line1 = make('div', 'conv-line1');
      line1.appendChild(make('span', 'conv-name', conversationTitle(conv)));
      if (conv.last_message && conv.last_message.created_at) {
        line1.appendChild(make('span', 'conv-time', timeLabel(conv.last_message.created_at)));
      }
      main.appendChild(line1);

      const line2 = make('div', 'conv-line2');
      let previewText = '';
      if (conv.last_message) {
        const m = conv.last_message;
        const p = pollOf(m);
        previewText = m.recalled_at ? '消息已撤回'
          : p ? `[投票] ${p.title || ''}`.trim()
          : isStickerMessage(m) ? '[表情包]'
          : m.content || (m.type === 'image' ? '[图片]' : '');
      }
      line2.appendChild(make('span', 'conv-preview', previewText || '暂无消息'));
      const unread = Number(conv.unread_count || 0);
      if (conv.mention_pending) line2.appendChild(make('span', 'conv-mention', '@我'));
      if (unread > 0) line2.appendChild(make('span', 'unread-badge', unread > 99 ? '99+' : String(unread)));
      main.appendChild(line2);
      item.appendChild(main);
      el.convList.appendChild(item);
    });
  }

  function convSignature(list) {
    return list.map((c) => [
      c.id,
      c.last_message && c.last_message.id,
      c.last_message && c.last_message.content,
      c.last_message && c.last_message.recalled_at,
      c.unread_count || 0,
      c.mention_pending || '',
      conversationTitle(c)
    ].join(':')).join('|');
  }

  /* ---------------- 渲染：消息 ---------------- */
  function senderName(message) {
    if (message.sender_display_name) return message.sender_display_name;
    const s = message.sender;
    if (s) return s.nickname || s.username || '用户';
    return '用户';
  }

  function isMine(message) {
    if (!state.me) return false;
    const myId = state.me.id !== undefined ? state.me.id : state.me.user_id;
    return myId !== undefined && message.sender_id === myId;
  }

  const AT_TAG_PATTERN = /<(at|mention|at_all|mention_all)\b([^<>]*?)(?:\/\s*>|>([\s\S]*?)<\s*\/\s*\1\s*>)/gi;
  const MENTION_FALLBACK_PATTERN = /(^|[\s(（])@(全体成员|[\u4e00-\u9fffA-Za-z0-9_.\-\/]+)/g;
  const MD_PATTERN = /(!\[([^\]]*)\]\(([^)\s]+)\))|(<img[^>]*src=["']([^"']+)["'][^>]*\/?>)|(\[([^\]]+)\]\(([^)\s]+)\))|(\*\*([^*]+)\*\*)|(\*[^*]+\*)|(_[^_]+_)|(`([^`]+)`)/g;

  function renderSegment(container, segment) {
    let lastIndex = 0;
    let match;
    MD_PATTERN.lastIndex = 0;
    while ((match = MD_PATTERN.exec(segment)) !== null) {
      if (match.index > lastIndex) container.appendChild(document.createTextNode(segment.slice(lastIndex, match.index)));
      if (match[1]) {
        const src = resolveAssetUrl(match[3]);
        if (src) {
          const img = make('img');
          img.src = src;
          img.alt = match[2] || '[图片]';
          container.appendChild(img);
        } else {
          container.appendChild(document.createTextNode(match[1]));
        }
      } else if (match[4]) {
        const src = resolveAssetUrl(match[5]);
        if (src) {
          const img = make('img');
          img.src = src;
          img.alt = '[图片]';
          container.appendChild(img);
        } else {
          container.appendChild(document.createTextNode(match[4]));
        }
      } else if (match[6]) {
        if (isHttpUrl(match[8])) {
          const a = make('a', null, match[7]);
          a.href = match[8];
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          container.appendChild(a);
        } else {
          container.appendChild(document.createTextNode(match[7]));
        }
      } else if (match[9]) {
        container.appendChild(make('span', 'md-bold', match[10]));
      } else if (match[11]) {
        container.appendChild(make('span', 'md-italic', match[11].slice(1, -1)));
      } else if (match[12]) {
        container.appendChild(make('span', 'md-italic', match[12].slice(1, -1)));
      } else if (match[13]) {
        container.appendChild(make('code', 'md-code', match[14]));
      }
      lastIndex = MD_PATTERN.lastIndex;
    }
    if (lastIndex < segment.length) container.appendChild(document.createTextNode(segment.slice(lastIndex)));
  }

  /** 安全的内联 Markdown + @：只用 DOM 节点构造，链接仅放行 http(s) */
  function renderRichText(container, text, metadata) {
    const mentions = metadata && Array.isArray(metadata.mentions) ? metadata.mentions : [];
    const mentionAll = Boolean(metadata && metadata.mention_all);
    let stripped = String(text == null ? '' : text).replace(/<\/?markdown>/gi, '');
    stripped = stripped.replace(/<quote[^>]*\/?>/gi, '');

    // 与原版一致：优先按 metadata.mentions 的精确名字高亮，长名字优先，连字符等字符不会截断
    const names = mentions.map((m) => m && m.name).filter(Boolean);
    if (mentionAll && names.indexOf('全体成员') === -1) names.push('全体成员');
    names.sort((a, b) => String(b).length - String(a).length);
    const exactPattern = names.length
      ? new RegExp('@(' + names.map((n) => String(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'g')
      : null;

    // 结构化 <at id="123" name="123-456"/> 或 <at id="123">123-456</at>
    AT_TAG_PATTERN.lastIndex = 0;
    let cursor = 0;
    let tag;
    while ((tag = AT_TAG_PATTERN.exec(stripped)) !== null) {
      if (tag.index > cursor) renderTextWithMentions(container, stripped.slice(cursor, tag.index), exactPattern);
      const tagName = tag[1].toLowerCase();
      if (tagName === 'at_all' || tagName === 'mention_all') {
        container.appendChild(make('span', 'mention-token', '@全体成员'));
      } else {
        const attrs = tag[2] || '';
        const idMatch = attrs.match(/\bid\s*=\s*["']?(\d+)["']?/i);
        const id = idMatch ? idMatch[1] : '';
        const nameMatch = attrs.match(/\b(?:name|nickname|username)\s*=\s*["']([^"']*)["']/i);
        const found = mentions.find((item) => String(item.user_id) === id);
        const inner = tag[3] ? tag[3].replace(/<[^>]+>/g, '').trim() : '';
        const name = (nameMatch && nameMatch[1].trim()) || inner || (found && found.name) || (id ? '成员' + id : '成员');
        container.appendChild(make('span', 'mention-token', '@' + name));
      }
      cursor = AT_TAG_PATTERN.lastIndex;
    }
    if (cursor < stripped.length) renderTextWithMentions(container, stripped.slice(cursor), exactPattern);
  }

  function renderTextWithMentions(container, text, exactPattern) {
    if (!exactPattern) { renderMentionFallback(container, text); return; }
    exactPattern.lastIndex = 0;
    let last = 0;
    let hit;
    while ((hit = exactPattern.exec(text)) !== null) {
      if (hit.index > last) renderMentionFallback(container, text.slice(last, hit.index));
      container.appendChild(make('span', 'mention-token', hit[0]));
      last = exactPattern.lastIndex;
    }
    if (last < text.length) renderMentionFallback(container, text.slice(last));
  }

  function renderMentionFallback(container, text) {
    MENTION_FALLBACK_PATTERN.lastIndex = 0;
    let last = 0;
    let hit;
    while ((hit = MENTION_FALLBACK_PATTERN.exec(text)) !== null) {
      const at = hit.index + hit[1].length;
      if (at > last) renderSegment(container, text.slice(last, at));
      if (hit[1]) container.appendChild(document.createTextNode(hit[1]));
      container.appendChild(make('span', 'mention-token', '@' + hit[2]));
      last = MENTION_FALLBACK_PATTERN.lastIndex;
    }
    if (last < text.length) renderSegment(container, text.slice(last));
  }

  function pollOf(message) {
    return message && message.type === 'poll' && message.metadata && message.metadata.poll ? message.metadata.poll : null;
  }

  function renderMessageContent(bubble, message) {
    const content = String(message.content || '');
    const sticker = isStickerMessage(message);

    if (pollOf(message)) {
      bubble.classList.add('bubble--poll');
      renderPollCard(bubble, message);
      return;
    }

    if (message.type === 'voice') {
      const voice = make('span', 'voice');
      const transcript = message.voice_transcript;
      voice.appendChild(document.createTextNode(transcript ? String(transcript) : '语音消息'));
      bubble.appendChild(voice);
      return;
    }

    if (message.type === 'image') {
      const url = messageImageUrls(message)[0];
      if (url) {
        bubble.classList.add('bubble--media');
        if (sticker) bubble.classList.add('bubble--sticker');
        const img = make('img');
        img.src = url;
        img.alt = sticker ? '[表情包]' : '[图片]';
        bubble.appendChild(img);
      } else {
        renderRichText(bubble, content, message.metadata);
      }
      return;
    }

    // 文字消息：正文照常渲染，附带在 metadata.images / metadata.elements 里的图片跟在文字下方
    if (content) renderRichText(bubble, content, message.metadata);
    const urls = messageImageUrls(message);
    if (urls.length) {
      if (sticker) bubble.classList.add('bubble--sticker');
      const grid = make('div', 'msg-image-grid' + (urls.length === 1 ? ' single' : ''));
      urls.forEach((url) => {
        const img = make('img');
        img.src = url;
        img.alt = '[图片]';
        grid.appendChild(img);
      });
      bubble.appendChild(grid);
    }
  }

  function isStickerMessage(message) {
    const meta = message.metadata || {};
    if (message.type === 'sticker' || meta.sticker === true) return true;
    if (Array.isArray(meta.elements) && meta.elements.some((e) => e && (e.type === 'sticker' || e.type === 'face'))) return true;
    return /\/uploads\/stickers\//i.test(String(message.content || '')) || /\/stickers\//i.test(String(message.content || ''));
  }

  // 与原版一致：type=image 取 content，其它类型取 metadata.images 与 metadata.elements 中的 img/image
  function messageImageUrls(message) {
    const out = [];
    const push = (value) => {
      const url = resolveAssetUrl(value);
      if (url && out.indexOf(url) === -1) out.push(url);
    };
    if (message.type === 'image') {
      const content = String(message.content || '');
      const match = content.match(/<img[^>]*src=["']([^"']+)["']/i);
      push(match ? match[1] : content);
    }
    const meta = message.metadata || {};
    if (Array.isArray(meta.images)) meta.images.forEach(push);
    if (Array.isArray(meta.elements)) {
      meta.elements.forEach((element) => {
        if (!element || typeof element !== 'object') return;
        const kind = String(element.type || element.name || '').toLowerCase().replace(/-/g, '_');
        if (kind !== 'img' && kind !== 'image') return;
        const attrs = element.attrs || {};
        push(attrs.src || attrs.url || element.content);
      });
    }
    return out;
  }

  function copyText(text) {
    const value = String(text == null ? '' : text);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).then(() => toast('已复制', 'success')).catch(() => fallbackCopy(value));
    } else {
      fallbackCopy(value);
    }
  }

  function fallbackCopy(value) {
    const input = make('textarea');
    input.value = value;
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    try {
      document.execCommand('copy');
      toast('已复制', 'success');
    } catch (_) {
      toast('复制失败', 'error');
    }
    input.remove();
  }

  function isSystemMessage(message) {
    return Boolean(message.recalled_at) || message.type === 'system';
  }

  function systemText(message) {
    if (message.recalled_at) return '消息已撤回';
    const meta = message.metadata || {};
    if ((meta.system_event === 'poke' || meta.system_event === 'conversation.member.poked') && (meta.actor_name || meta.user_name)) {
      const word = String(meta.action || '戳').trim() || '戳';
      const nameOf = (id, fallback) => (state.me && state.me.id === id ? '你' : fallback);
      return [
        nameOf(meta.actor_id, meta.actor_name),
        `${word}了${word}`,
        nameOf(meta.user_id, meta.user_name),
        typeof meta.suffix === 'string' ? meta.suffix.trim() : ''
      ].filter(Boolean).join(' ');
    }
    return String(message.content || '') || '系统消息';
  }

  function quotePreview(message) {
    if (message.recalled_at) return '消息已撤回';
    if (isStickerMessage(message)) return '[表情包]';
    if (message.type === 'image') return '[图片]';
    if (message.type === 'voice') return '[语音]';
    const poll = pollOf(message);
    if (poll) return `[投票] ${poll.title || ''}`.trim();
    const images = messageImageUrls(message);
    const prefix = images.length ? (images.length > 1 ? `[图片] ${images.length}张图片 ` : '[图片] ') : '';
    return (prefix + String(message.content || '').replace(/<[^>]+>/g, ' ').trim()).trim() || '[消息]';
  }

  function makeQuoteObject(message) {
    return {
      message_id: message.id,
      sender_id: message.sender_id,
      sender_name: senderName(message),
      preview: quotePreview(message),
      type: message.type,
      content: String(message.content || ''),
      created_at: message.created_at
    };
  }

  function isGroupConversation() {
    const conv = state.conversations.find((c) => c.id === state.currentConvId);
    if (!conv) return false;
    if (conv.type) return conv.type !== 'direct' && conv.type !== 'self';
    return Number(conv.member_count || 0) > 1;
  }

  function renderMessageRow(message) {
    // 戳一戳、撤回等系统消息：居中灰色文字，不带头像和气泡
    if (isSystemMessage(message)) {
      const notice = make('div', 'msg-notice', systemText(message));
      notice.dataset.messageId = String(message.id);
      return notice;
    }
    const mine = isMine(message);
    const row = make('div', 'msg-row' + (mine ? ' mine' : ''));
    row.dataset.messageId = String(message.id);
    if (message.sender_id) row.dataset.senderId = String(message.sender_id);
    row.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      openMessageMenu(message, null, event.clientX, event.clientY);
    });
    const name = senderName(message);
    // 每条消息都单独带头像，不把同一人的连续消息合并（按用户要求）
    const avatar = avatarNode(name, message.sender && message.sender.avatar_url, 'avatar');
    const targetUserId = message.sender_id || (message.sender && message.sender.id);
    if (!mine && targetUserId) {
      avatar.classList.add('avatar-clickable');
      avatar.title = '点击打开菜单 · 双击戳一戳';
      let tapTimer = null;
      avatar.addEventListener('click', (event) => {
        event.stopPropagation();
        const x = event.clientX;
        const y = event.clientY;
        if (tapTimer) {
          clearTimeout(tapTimer);
          tapTimer = null;
          closeMessageMenu();
          pokeMemberAction(targetUserId);
          return;
        }
        tapTimer = setTimeout(() => {
          tapTimer = null;
          openMemberMenu({ clientX: x, clientY: y, preventDefault: function () {}, stopPropagation: function () {} }, message);
        }, 280);
      });
      avatar.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (tapTimer) { clearTimeout(tapTimer); tapTimer = null; }
        openMemberMenu(event, message);
      });
      avatar.addEventListener('dblclick', (event) => { event.stopPropagation(); event.preventDefault(); });
    }
    row.appendChild(avatar);

    const content = make('div', 'msg-content');
    const meta = make('div', 'msg-meta');
    const isBotSender = Boolean(message.sender && message.sender.is_bot);
    if (isGroupConversation() && message.sender_level && !isBotSender) {
      const tag = message.sender_title && String(message.sender_title).trim()
        ? `LV${message.sender_level} ${String(message.sender_title).trim()}`
        : `LV${message.sender_level}`;
      meta.appendChild(make('span', 'msg-level-tag', tag));
    }
    meta.appendChild(document.createTextNode(`${mine ? '我' : name} · ${timeLabel(message.created_at)}`));
    content.appendChild(meta);

    const bubble = make('div', 'bubble');
    bubble.appendChild(make('span', 'tail'));
    const quote = message.metadata && message.metadata.quote;
    if (quote) {
      const q = make('div', 'quote-block');
      q.title = quote.message_id ? '点击跳转至原消息' : '引用';
      q.appendChild(make('span', 'quote-name', quote.sender_name || '引用'));
      q.appendChild(make('span', 'quote-preview', quote.preview || quote.content || '[消息]'));
      if (quote.message_id) {
        q.addEventListener('click', (event) => {
          event.stopPropagation();
          jumpToQuote(quote.message_id);
        });
      }
      bubble.appendChild(q);
    }
    renderMessageContent(bubble, message);
    content.appendChild(bubble);

    {
      const actions = make('div', 'msg-actions');
      const moreBtn = make('button', 'msg-more-btn', '⋯');
      moreBtn.type = 'button';
      moreBtn.title = '更多操作';
      moreBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        openMessageMenu(message, moreBtn);
      });
      actions.appendChild(moreBtn);
      content.appendChild(actions);

      if (Array.isArray(message.reactions) && message.reactions.length) {
        const reactions = make('div', 'reactions');
        message.reactions.forEach((r) => {
          const emoji = r.emoji || r.emoji_id || '👍';
          const chip = make('button', 'reaction' + (r.mine ? ' mine' : ''), `${emoji} ${r.count || r.user_count || 1}`);
          chip.type = 'button';
          chip.addEventListener('click', () => onToggleReaction(message.id, emoji));
          reactions.appendChild(chip);
        });
        content.appendChild(reactions);
      }
    }

    row.appendChild(content);
    return row;
  }

  function renderMessages() {
    const nearBottom = state.nearBottom;
    const previousHeight = el.messages.scrollHeight;
    const previousTop = el.messages.scrollTop;
    clearNode(el.messagesInner);

    // 「加载更早的消息」放在已加载第一条消息上方
    if (state.hasMore) el.messagesInner.insertBefore(loadMoreWrap, el.messagesInner.firstChild);

    if (!state.messages.length) {
      el.messagesInner.appendChild(make('div', 'empty-state', '还没有消息，发一条试试吧'));
    } else {
      state.messages.forEach((m) => el.messagesInner.appendChild(renderMessageRow(m)));
    }

    if (state.loadingOlder) {
      el.messages.scrollTop = el.messages.scrollHeight - previousHeight + previousTop;
      state.loadingOlder = false;
    } else if (nearBottom) {
      el.messages.scrollTop = el.messages.scrollHeight;
    } else {
      el.messages.scrollTop = previousTop;
    }
  }

  function markNewRows(ids) {
    if (!ids || !ids.length) return;
    const rows = el.messagesInner.querySelectorAll('.msg-row, .msg-notice');
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (row.dataset.messageId && ids.indexOf(row.dataset.messageId) >= 0) {
        row.classList.add('is-new');
        setTimeout(() => row.classList.remove('is-new'), 420);
      }
    }
  }

  function appendMessages(incoming) {
    if (!incoming || !incoming.length) return;
    const known = new Set(state.messages.map((m) => m.id));
    const fresh = incoming.filter((m) => !known.has(m.id));
    if (!fresh.length) return;
    state.messages = state.messages.concat(fresh).sort((a, b) => (a.id || 0) - (b.id || 0));
    renderMessages();
    markNewRows(fresh.map((m) => String(m.id)));
    if (state.currentConvId != null) {
      const lastId = state.messages[state.messages.length - 1].id;
      markRead(state.currentConvId, lastId);
    }
  }

  // 拉取当前会话最新消息并合并：补上新消息，同时同步撤回、回应等已有消息的变化
  async function syncMessages() {
    if (state.currentConvId == null) return;
    const convId = state.currentConvId;
    const incoming = await getMessages(convId, { limit: 50 });
    if (state.currentConvId !== convId || !incoming.length) return;
    const byId = new Map(state.messages.map((m) => [m.id, m]));
    let changed = false;
    const newIds = [];
    incoming.forEach((m) => {
      const old = byId.get(m.id);
      if (!old) {
        byId.set(m.id, m);
        changed = true;
        newIds.push(String(m.id));
      } else if (JSON.stringify(old) !== JSON.stringify(m)) {
        byId.set(m.id, m);
        changed = true;
      }
    });
    if (!changed) return;
    state.messages = Array.from(byId.values()).sort((a, b) => (a.id || 0) - (b.id || 0));
    renderMessages();
    markNewRows(newIds);
    if (newIds.length) markRead(convId, state.messages[state.messages.length - 1].id);
  }

  function updateChatHeader() {
    const conv = state.conversations.find((c) => c.id === state.currentConvId);
    if (!conv) {
      el.chatTitle.textContent = '选择一个会话';
      el.chatSubtitle.textContent = '';
      el.chatAvatar.textContent = '?';
      return;
    }
    const title = conversationTitle(conv);
    el.chatTitle.textContent = title;
    el.chatSubtitle.textContent = conv.member_count ? `${conv.member_count} 位成员` : (conv.type ? String(conv.type) : '');
    const av = avatarNode(title, conv.avatar_url || (conv.direct_user && conv.direct_user.avatar_url), '');
    el.chatAvatar.replaceWith(av);
    av.id = 'chat-avatar';
    el.chatAvatar = av;
  }

  /* ---------------- 交互 ---------------- */
  async function openConversation(convId) {
    if (state.currentConvId === convId) return;
    state.currentConvId = convId;
    state.messages = [];
    state.hasMore = false;
    state.quote = null;
    state.mentions = [];
    state.mentionAll = false;
    state.members = [];
    state.membersConvId = null;
    state.mentionQuery = null;
    state.nearBottom = true;
    closeMentionPicker();
    closeMessageMenu();
    closeEmojiPicker();
    updateQuoteBar();
    state.convSignature = convSignature(state.conversations);
    renderConversations();
    updateChatHeader();
    el.messageInput.disabled = false;
    el.sendBtn.disabled = false;
    el.pollBtn.disabled = false;
    clearNode(el.messagesInner);
    el.messagesInner.appendChild(make('div', 'empty-state', '正在加载消息…'));
    el.mainScreen.classList.add('mobile-chat');
    if (state.backBtn) state.backBtn.hidden = false;

    try {
      const list = await getMessages(convId, { limit: 30 });
      state.messages = list;
      state.hasMore = list.length >= 30;
      renderMessages();
      if (list.length) markRead(convId, list[list.length - 1].id);
    } catch (err) {
      clearNode(el.messagesInner);
      el.messagesInner.appendChild(make('div', 'empty-state', '加载失败：' + err.message));
      toast(err.message, 'error');
    }
  }

  async function loadOlder() {
    if (!state.messages.length) return;
    const oldest = state.messages[0].id;
    try {
      const older = await getMessages(state.currentConvId, { beforeId: oldest, limit: 30 });
      if (!older.length) {
        state.hasMore = false;
        renderMessages();
        return;
      }
      state.loadingOlder = true;
      const known = new Set(state.messages.map((m) => m.id));
      state.messages = older.filter((m) => !known.has(m.id)).concat(state.messages).sort((a, b) => (a.id || 0) - (b.id || 0));
      state.hasMore = older.length >= 30;
      renderMessages();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function findMessage(id) {
    return state.messages.find((m) => m.id === Number(id)) || null;
  }

  function highlightMessage(id) {
    const rows = el.messagesInner.querySelectorAll('.msg-row');
    for (let i = 0; i < rows.length; i++) {
      if (Number(rows[i].dataset.messageId) === Number(id)) {
        const row = rows[i];
        row.classList.add('is-highlighted');
        el.messages.scrollTop = Math.max(0, row.offsetTop - (el.messages.clientHeight - row.offsetHeight) / 2);
        setTimeout(() => row.classList.remove('is-highlighted'), 2500);
        return;
      }
    }
  }

  /** 点击引用跳转：最多向前查 100 条，找不到提示「无法跳转」 */
  async function jumpToQuote(targetId) {
    if (!targetId || state.currentConvId == null) {
      toast('无法跳转');
      return;
    }
    const convId = state.currentConvId;
    let target = findMessage(targetId);
    while (!target && state.messages.length < 100 && state.hasMore && state.messages.length) {
      const remaining = 100 - state.messages.length;
      const limit = Math.min(30, remaining);
      const oldest = state.messages[0].id;
      let older;
      try {
        older = await getMessages(convId, { beforeId: oldest, limit });
      } catch (_) {
        toast('无法跳转');
        return;
      }
      if (convId !== state.currentConvId) return;
      if (!older.length) {
        state.hasMore = false;
        break;
      }
      state.loadingOlder = true;
      state.nearBottom = false;
      const known = new Set(state.messages.map((m) => m.id));
      const fresh = older.filter((m) => !known.has(m.id));
      state.messages = fresh.concat(state.messages).sort((a, b) => (a.id || 0) - (b.id || 0));
      state.hasMore = older.length >= limit;
      target = findMessage(targetId);
      renderMessages();
    }
    if (!target) {
      toast('无法跳转');
      return;
    }
    highlightMessage(targetId);
  }

  async function onSend() {
    const text = el.messageInput.value.trim();
    if (!text || state.currentConvId == null) return;
    syncMentionsFromText();
    const extra = {
      quote: state.quote,
      mentions: state.mentions.slice(),
      mentionAll: state.mentionAll
    };
    el.messageInput.value = '';
    state.quote = null;
    state.mentions = [];
    state.mentionAll = false;
    closeMentionPicker();
    updateQuoteBar();
    autoResizeInput();
    try {
      state.nearBottom = true;
      const message = await sendText(state.currentConvId, text, extra);
      if (message && message.id) appendMessages([message]);
      else await refreshMessages();
    } catch (err) {
      el.messageInput.value = text;
      state.quote = extra.quote;
      state.mentions = extra.mentions;
      state.mentionAll = extra.mentionAll;
      updateQuoteBar();
      toast(err.message, 'error');
    }
  }

  async function onImageSelected(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file || state.currentConvId == null) return;
    if (!file.type.startsWith('image/')) {
      toast('请选择图片文件', 'error');
      return;
    }
    try {
      toast('正在上传图片…');
      const url = await uploadImage(file);
      const path = isBot()
        ? `/bot-api/conversations/${state.currentConvId}/messages`
        : `/conversations/${state.currentConvId}/messages`;
      const body = isBot() ? { message: `<img src="${url}"/>` } : { content: url, type: 'image' };
      const message = await api(path, { method: 'POST', body });
      if (message && message.id) appendMessages([message]);
      else await refreshMessages();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function onRecall(messageId) {
    if (state.currentConvId == null) return;
    try {
      const updated = await recallMessage(state.currentConvId, messageId);
      const target = state.messages.find((m) => m.id === messageId);
      if (target) {
        target.recalled_at = updated && updated.recalled_at ? updated.recalled_at : new Date().toISOString();
        renderMessages();
      }
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function onToggleReaction(messageId, emoji) {
    if (state.currentConvId == null) return;
    try {
      const summary = await toggleReaction(state.currentConvId, messageId, emoji);
      const target = state.messages.find((m) => m.id === messageId);
      if (target) {
        target.reactions = Array.isArray(summary) ? summary : target.reactions;
        renderMessages();
      }
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function autoResizeInput() {
    el.messageInput.style.height = 'auto';
    el.messageInput.style.height = Math.min(140, el.messageInput.scrollHeight) + 'px';
  }

  function updateQuoteBar() {
    el.quoteBar.hidden = !state.quote;
    if (state.quote) {
      el.quoteBarName.textContent = state.quote.sender_name || '引用';
      el.quoteBarPreview.textContent = state.quote.preview || '';
    }
  }

  function onQuote(message) {
    state.quote = makeQuoteObject(message);
    updateQuoteBar();
    el.messageInput.focus();
    toast('已引用 ' + state.quote.sender_name + ' 的消息');
  }

  function closeMentionPicker() {
    el.mentionPicker.hidden = true;
    state.mentionQuery = null;
    state.mentionIndex = 0;
    clearNode(el.mentionPicker);
  }

  function memberId(member) {
    return member.user_id || member.id || (member.user && member.user.id) || null;
  }

  function memberName(member) {
    return member.display_name || member.nickname || member.username ||
      member.name || (member.user && (member.user.nickname || member.user.username)) || '';
  }

  function loadMembers(convId, onDone) {
    if (state.membersConvId === convId && state.members.length) {
      if (onDone) onDone();
      return;
    }
    getConversationMembers(convId).then((list) => {
      if (state.currentConvId !== convId) return;
      state.members = list;
      state.membersConvId = convId;
      if (onDone) onDone();
    }).catch(() => {
      /* 成员列表拿不到时仍可手动输入 @名字 */
      if (onDone) onDone();
    });
  }

  function mentionOptions(query) {
    const q = String(query || '').trim().toLowerCase();
    const options = [];
    const conv = state.conversations.find((c) => c.id === state.currentConvId);
    if (conv && (conv.type === 'group' || conv.member_count > 1)) {
      if (!q || '全体成员'.indexOf(q) >= 0) {
        options.push({ name: '全体成员', mentionAll: true, sub: '通知群内所有人' });
      }
    }
    state.members.forEach((member) => {
      const name = memberName(member);
      if (!name) return;
      if (q && name.toLowerCase().indexOf(q) < 0 && String(member.username || '').toLowerCase().indexOf(q) < 0) return;
      options.push({ name, userId: memberId(member), sub: member.username && member.username !== name ? '@' + member.username : '' });
    });
    // 直接对话时把对方也作为候选项
    if (conv && conv.direct_user && conv.type === 'direct') {
      const du = conv.direct_user;
      const name = du.nickname || du.username;
      if (name && (!q || name.toLowerCase().indexOf(q) >= 0) && !options.some((o) => o.userId === du.id)) {
        options.push({ name, userId: du.id, sub: '' });
      }
    }
    return options.slice(0, 8);
  }

  function renderMentionPicker() {
    clearNode(el.mentionPicker);
    const options = mentionOptions(state.mentionQuery ? state.mentionQuery.query : '');
    if (!options.length) {
      closeMentionPicker();
      return;
    }
    if (state.mentionIndex >= options.length) state.mentionIndex = 0;
    options.forEach((option, index) => {
      const btn = make('button', 'mention-option' + (index === state.mentionIndex ? ' active' : ''));
      btn.type = 'button';
      btn.appendChild(avatarNode(option.name, '', 'avatar-sm'));
      btn.appendChild(make('span', 'mention-name', '@' + option.name));
      if (option.sub) btn.appendChild(make('span', 'mention-sub', option.sub));
      btn.addEventListener('mousedown', (event) => {
        event.preventDefault();
        insertMention(option, state.mentionQuery.start);
      });
      el.mentionPicker.appendChild(btn);
    });
    el.mentionPicker.hidden = false;
  }

  function openMentionPicker(query) {
    state.mentionQuery = query;
    state.mentionIndex = 0;
    loadMembers(state.currentConvId, renderMentionPicker);
  }

  function insertMention(option, start) {
    const input = el.messageInput;
    const caret = input.selectionStart !== null ? input.selectionStart : input.value.length;
    const from = typeof start === 'number' ? start : caret;
    const text = '@' + option.name + ' ';
    input.value = input.value.slice(0, from) + text + input.value.slice(caret);
    const pos = from + text.length;
    input.focus();
    try { input.setSelectionRange(pos, pos); } catch (_) { /* 忽略 */ }
    if (option.mentionAll) {
      state.mentionAll = true;
    } else if (option.userId) {
      if (!state.mentions.some((item) => item.user_id === option.userId)) {
        state.mentions.push({ user_id: option.userId, name: option.name });
      }
    }
    closeMentionPicker();
    autoResizeInput();
  }

  function detectMentionQuery() {
    const value = el.messageInput.value;
    const pos = el.messageInput.selectionStart !== null ? el.messageInput.selectionStart : value.length;
    const before = value.slice(0, pos);
    const match = before.match(/(?:^|\s)@([^\s@]*)$/);
    if (!match) return null;
    return { query: match[1], start: pos - match[1].length - 1 };
  }

  function syncMentionsFromText() {
    const value = el.messageInput.value;
    state.mentions = state.mentions.filter((item) => value.indexOf('@' + item.name) >= 0);
    if (value.indexOf('@全体成员') < 0) state.mentionAll = false;
  }

  function closeEmojiPicker() {
    el.emojiPicker.hidden = true;
    state.pickerTargetId = null;
    state.pickerMode = 'insert';
  }

  function setPickerTab(tab) {
    state.pickerTab = tab;
    el.pickerTabs.querySelectorAll('[data-picker-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.pickerTab === tab);
    });
    const showSticker = tab === 'sticker' && state.pickerMode !== 'react';
    el.pickerEmojiGrid.hidden = tab !== 'emoji';
    el.pickerStickerGrid.hidden = !showSticker;
    if (showSticker) loadFavoriteStickers(false);
  }

  function renderStickerGrid() {
    clearNode(el.pickerStickerGrid);
    const list = state.favoriteStickers;
    if (!list.length) {
      el.pickerStickerGrid.appendChild(make('div', 'sticker-empty', '还没有收藏的表情包，点「+ 添加」上传'));
    }
    list.forEach((item) => {
      const cell = make('div', 'sticker-cell');
      cell.title = '点击发送';
      const img = make('img');
      img.src = item.url;
      img.alt = '[表情包]';
      cell.appendChild(img);
      const del = make('button', 'sticker-del', '×');
      del.type = 'button';
      del.title = '取消收藏';
      del.addEventListener('click', (event) => {
        event.stopPropagation();
        removeFavoriteSticker(item.asset_id).then(() => {
          state.favoriteStickers = state.favoriteStickers.filter((x) => x.asset_id !== item.asset_id);
          renderStickerGrid();
          toast('已取消收藏', 'success');
        }).catch((err) => toast(err.message, 'error'));
      });
      cell.appendChild(del);
      cell.addEventListener('click', () => {
        closeEmojiPicker();
        sendSticker(item.url, item.asset_id).catch((err) => toast(err.message, 'error'));
      });
      el.pickerStickerGrid.appendChild(cell);
    });
    const add = make('button', 'sticker-add', '+ 添加');
    add.type = 'button';
    add.addEventListener('click', () => el.stickerFileInput.click());
    el.pickerStickerGrid.appendChild(add);
  }

  function loadFavoriteStickers(force) {
    if (state.stickersLoaded && !force) {
      renderStickerGrid();
      return;
    }
    getFavoriteStickers().then((list) => {
      state.favoriteStickers = list;
      state.stickersLoaded = true;
      renderStickerGrid();
    }).catch((err) => {
      state.favoriteStickers = [];
      renderStickerGrid();
      if (force) toast('加载收藏表情失败：' + err.message, 'error');
    });
  }

  async function onAddStickerFile(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file || !file.type.startsWith('image/')) {
      toast('请选择图片文件', 'error');
      return;
    }
    try {
      toast('正在上传表情包…');
      const url = await uploadImage(file);
      const item = await addFavoriteSticker(url);
      state.favoriteStickers = [item].concat(state.favoriteStickers.filter((x) => x.asset_id !== item.asset_id));
      state.stickersLoaded = true;
      renderStickerGrid();
      toast('已收藏表情包', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function openEmojiPicker(anchor, mode, targetId, tab, x, y) {
    state.pickerMode = mode || 'insert';
    state.pickerTargetId = targetId || null;
    clearNode(el.pickerEmojiGrid);
    EMOJIS.forEach((emoji) => {
      const btn = make('button', null, emoji);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        const reactId = state.pickerTargetId;
        closeEmojiPicker();
        if (reactId) {
          onToggleReaction(Number(reactId), emoji);
        } else {
          el.messageInput.value += emoji;
          autoResizeInput();
          el.messageInput.focus();
        }
      });
      el.pickerEmojiGrid.appendChild(btn);
    });
    el.pickerTabs.hidden = state.pickerMode === 'react';
    setPickerTab(state.pickerMode === 'react' ? 'emoji' : (tab || state.pickerTab || 'emoji'));
    el.emojiPicker.hidden = false;
    const rect = anchor ? anchor.getBoundingClientRect() : { left: x || 100, top: y || 100 };
    el.emojiPicker.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 288)) + 'px';
    el.emojiPicker.style.top = Math.max(8, Math.min(rect.top - 240, window.innerHeight - 330)) + 'px';
  }

  function closeMessageMenu() {
    el.messageMenu.hidden = true;
    clearNode(el.messageMenu);
    state.menuMessage = null;
    state.memberMenuTarget = null;
  }

  function positionPopup(node, x, y) {
    node.hidden = false;
    const w = node.offsetWidth || 160;
    const h = node.offsetHeight || 120;
    node.style.left = Math.max(8, Math.min(x, window.innerWidth - w - 8)) + 'px';
    node.style.top = Math.max(8, Math.min(y, window.innerHeight - h - 8)) + 'px';
  }

  function pokeActionLabel(action) {
    const word = String(action || '戳').trim() || '戳';
    return `${word}一${word}`;
  }

  async function pokeMemberAction(userId, action) {
    if (state.currentConvId == null || state.pokeBusy) return;
    state.pokeBusy = true;
    try {
      const message = await pokeMember(state.currentConvId, userId, action);
      if (message && message.id) appendMessages([message]);
      else await refreshMessages();
      shakePokedAvatars(userId);
    } catch (err) {
      toast(err.message || '戳一戳失败', 'error');
    } finally {
      state.pokeBusy = false;
    }
  }

  function shakePokedAvatars(userId) {
    const rows = el.messagesInner.querySelectorAll('.msg-row');
    for (let i = 0; i < rows.length; i++) {
      if (Number(rows[i].dataset.senderId) !== Number(userId)) continue;
      const avatar = rows[i].querySelector('.avatar');
      if (!avatar) continue;
      avatar.classList.remove('is-poked');
      void avatar.offsetWidth;
      avatar.classList.add('is-poked');
      setTimeout(() => avatar.classList.remove('is-poked'), 700);
    }
  }

  function openMemberMenu(event, message) {
    event.preventDefault();
    event.stopPropagation();
    closeEmojiPicker();
    closeMessageMenu();
    const userId = message.sender_id || (message.sender && message.sender.id);
    if (!userId || isMine(message)) return;
    const name = senderName(message);
    state.memberMenuTarget = { userId, name, sender_id: userId };
    const x = event.clientX;
    const y = event.clientY;

    function add(label, action, cls) {
      const btn = make('button', cls || '', label);
      btn.type = 'button';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        action();
      });
      el.messageMenu.appendChild(btn);
      return btn;
    }

    add('@' + name, () => {
      closeMessageMenu();
      insertMention({ name, userId });
    });
    add('戳一戳', () => {
      closeMessageMenu();
      pokeMemberAction(userId);
    });
    add('选择互动动作 ›', () => {
      showPokeActions(userId, x, y);
    });
    positionPopup(el.messageMenu, x, y);
  }

  async function showPokeActions(userId, x, y) {
    clearNode(el.messageMenu);
    const back = make('button', '', '‹ 返回');
    back.type = 'button';
    back.addEventListener('click', (event) => {
      event.stopPropagation();
      if (state.memberMenuTarget) openMemberMenu({ clientX: x, clientY: y, preventDefault: function () {}, stopPropagation: function () {} }, state.memberMenuTarget);
    });
    el.messageMenu.appendChild(back);
    const loading = make('button', '', '正在加载动作…');
    loading.type = 'button';
    loading.disabled = true;
    el.messageMenu.appendChild(loading);
    positionPopup(el.messageMenu, x, y);

    let options = null;
    try { options = await getPokeOptions(); } catch (_) { /* 旧后端没有动作列表时回退到默认动作 */ }
    if (!state.memberMenuTarget || state.memberMenuTarget.userId !== userId) return;
    clearNode(el.messageMenu);
    el.messageMenu.appendChild(back);
    const actions = options && Array.isArray(options.actions) ? options.actions.filter((a) => typeof a === 'string' && a.trim()) : [];
    const preferred = options && options.default_action;
    if (preferred && actions.indexOf(preferred) >= 0) {
      actions.splice(actions.indexOf(preferred), 1);
      actions.unshift(preferred);
    }
    if (!actions.length) actions.push('戳');
    actions.forEach((action) => {
      const btn = make('button', '', pokeActionLabel(action) + (action === preferred ? '（TA 的默认）' : ''));
      btn.type = 'button';
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        closeMessageMenu();
        pokeMemberAction(userId, action);
      });
      el.messageMenu.appendChild(btn);
    });
    positionPopup(el.messageMenu, x, y);
  }

  function onFavoriteSticker(url) {
    if (!url || !isHttpUrl(url)) {
      toast('无法收藏该表情包', 'error');
      return;
    }
    addFavoriteSticker(url).then(() => {
      state.stickersLoaded = false;
      toast('已收藏表情包', 'success');
    }).catch((err) => toast(err.message, 'error'));
  }

  function openMessageMenu(message, anchor, x, y) {
    closeEmojiPicker();
    closeMessageMenu();
    state.menuMessage = message;
    clearNode(el.messageMenu);

    const menuX = typeof x === 'number' ? x : (anchor ? anchor.getBoundingClientRect().left : 100);
    const menuY = typeof y === 'number' ? y : (anchor ? anchor.getBoundingClientRect().bottom : 100);

    function add(label, action, danger) {
      const btn = make('button', danger ? 'danger' : '', label);
      btn.type = 'button';
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        closeMessageMenu();
        action();
      });
      el.messageMenu.appendChild(btn);
    }

    const poll = pollOf(message);
    const copyValue = poll
      ? `[投票] ${poll.title || ''}\n${(poll.options || []).map((o) => `${o.text}：${o.votes || 0} 票`).join('\n')}`
      : (message.content || '');
    add('复制', () => copyText(copyValue));
    add('回应', () => openEmojiPicker(null, 'react', message.id, null, menuX, menuY));
    add('引用', () => onQuote(message));
    if (isStickerMessage(message)) {
      const stickerUrl = messageImageUrls(message)[0] || message.content;
      add('收藏表情包', () => onFavoriteSticker(stickerUrl));
    }
    if (isMine(message)) {
      add('撤回', () => onRecall(message.id), true);
    }

    positionPopup(el.messageMenu, menuX, menuY);
  }

  /* ---------------- 视图与账号 ---------------- */
  function fillAvatar(node, name, url) {
    const label = String(name || '?').charAt(0).toUpperCase() || '?';
    const imgUrl = isHttpUrl(url) ? url : null;
    if (imgUrl) {
      const img = make('img');
      img.src = imgUrl;
      img.alt = '';
      img.addEventListener('error', () => { img.remove(); node.textContent = label; });
      setChildren(node, [img]);
    } else {
      node.textContent = label;
    }
  }

  function updateMeAvatar() {
    const me = state.me || {};
    const name = me.nickname || me.display_name || me.username || me.name || 'K';
    fillAvatar(el.navMeAvatar, name, me.avatar_url);
    el.navMe.title = name;
  }

  function updateUserPopover() {
    const me = state.me || {};
    const username = me.username || me.name || '';
    const name = me.nickname || me.display_name || username || '未登录';
    fillAvatar(el.userPopoverAvatar, name, me.avatar_url);
    el.userPopoverName.textContent = name;
    el.userPopoverRole.textContent = isBot() ? '机器人账号' : '用户账号';
    const id = me.id !== undefined ? me.id : me.user_id;
    const parts = [];
    if (username) parts.push('@' + username);
    if (id !== undefined) parts.push('ID ' + id);
    el.userPopoverHandle.textContent = parts.join(', ');
  }

  function closeUserPopover() {
    el.userPopover.hidden = true;
  }

  function toggleUserPopover() {
    if (!el.userPopover.hidden) {
      closeUserPopover();
      return;
    }
    updateUserPopover();
    el.userPopover.hidden = false;
  }

  function switchView(view) {
    const isChat = view === 'chat';
    el.conversationPane.hidden = !isChat;
    el.chatPane.hidden = !isChat;
    el.settingsPage.hidden = view !== 'settings';
    el.helpPage.hidden = view !== 'help';
    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === view);
    });
    closeUserPopover();
    if (view === 'settings') {
      syncConfigInputs();
      updateProxyHint();
    }
  }

  /* ---------------- 投票：卡片与弹窗 ---------------- */
  function userName(user) {
    return (user && (user.nickname || user.display_name || user.username)) || '用户';
  }

  function parseDate(iso) {
    if (!iso) return null;
    const time = Date.parse(iso);
    return isNaN(time) ? null : time;
  }

  function remainingLabel(ms) {
    const minutes = Math.round(ms / 60000);
    if (minutes < 1) return '即将截止';
    if (minutes < 60) return `${minutes} 分钟后截止`;
    const hours = Math.round(minutes / 60);
    return hours < 24 ? `${hours} 小时后截止` : `${Math.round(hours / 24)} 天后截止`;
  }

  function sameChoice(left, right) {
    return left.length === right.length && left.every((id) => right.indexOf(id) >= 0);
  }

  function canClosePoll(message) {
    const me = state.me;
    if (!me) return false;
    if (isMine(message)) return true;
    if (!isGroupConversation()) return false;
    const role = String(me.role || me.group_role || '').toLowerCase();
    return role === 'owner' || role === 'admin' || role === 'administrator';
  }

  function renderPollCard(bubble, message) {
    const poll = pollOf(message);
    const closesAt = parseDate(poll.closes_at);
    const now = Date.now();
    const closed = Boolean(poll.closed) || (closesAt !== null && closesAt <= now);
    const mine = Array.isArray(poll.my_option_ids) ? poll.my_option_ids : [];
    const voted = mine.length > 0;
    const showResults = voted || closed;
    const draft = state.pollDrafts[message.id];
    const picked = closed ? mine : (draft || mine);
    const dirty = !closed && draft != null && !sameChoice(draft, mine);
    const options = Array.isArray(poll.options) ? poll.options : [];
    const topVotes = options.reduce((max, o) => Math.max(max, Number(o.votes || 0)), 0);

    const card = make('div', 'poll-card' + (closed ? ' is-closed' : '') + (voted ? ' is-voted' : ''));
    const head = make('div', 'poll-head');
    head.appendChild(svgIcon(POLL_ICON_PATHS, 'poll-head-icon', 16));
    head.appendChild(make('span', null, poll.title || '投票'));
    card.appendChild(head);

    const tags = make('div', 'poll-tags');
    tags.appendChild(make('span', 'poll-tag', poll.multiple ? '多选' : '单选'));
    tags.appendChild(make('span', 'poll-tag', poll.anonymous ? '匿名' : '实名'));
    card.appendChild(tags);

    const list = make('div', 'poll-options');
    options.forEach((option) => {
      const selected = picked.indexOf(option.id) >= 0;
      const votes = Number(option.votes || 0);
      const percent = poll.total_voters > 0 ? Math.round((votes / poll.total_voters) * 100) : 0;
      const leading = closed && topVotes > 0 && votes === topVotes;
      const row = make('div', 'poll-option' +
        (selected ? ' is-selected' : '') +
        (leading ? ' is-leading' : ''));
      if (showResults) {
        const fill = make('span', 'poll-option-fill');
        fill.style.width = percent + '%';
        row.appendChild(fill);
      }
      const main = make('button', 'poll-option-main');
      main.type = 'button';
      main.disabled = closed || state.pollBusy;
      const mark = make('span', 'poll-mark' + (poll.multiple ? ' multi' : ''));
      if (selected) mark.appendChild(svgIcon(CHECK_ICON_PATHS, null, 12));
      main.appendChild(mark);
      main.appendChild(make('span', 'poll-option-text', option.text || ''));
      if (!closed && !poll.multiple && selected) main.title = '再点一次撤回投票';
      main.addEventListener('click', (event) => {
        event.stopPropagation();
        pickPollOption(message, option.id);
      });
      row.appendChild(main);

      if (showResults) {
        if (!poll.anonymous && votes > 0) {
          const btn = make('button', 'poll-option-count');
          btn.type = 'button';
          btn.title = '查看投票人';
          btn.appendChild(document.createTextNode(`${votes} 票`));
          btn.appendChild(make('span', 'poll-option-percent', percent + '%'));
          btn.addEventListener('click', (event) => {
            event.stopPropagation();
            openPollVoters(message, option);
          });
          row.appendChild(btn);
        } else {
          const count = make('span', 'poll-option-count');
          count.appendChild(document.createTextNode(`${votes} 票`));
          count.appendChild(make('span', 'poll-option-percent', percent + '%'));
          row.appendChild(count);
        }
      }
      list.appendChild(row);
    });
    card.appendChild(list);

    const foot = make('div', 'poll-foot');
    if (state.pollClosing[message.id] && canClosePoll(message)) {
      foot.appendChild(make('span', 'poll-foot-text', '结束后不能再投票，确定结束？'));
      const cancel = make('button', 'btn btn-secondary btn-sm', '取消');
      cancel.type = 'button';
      cancel.addEventListener('click', (event) => {
        event.stopPropagation();
        delete state.pollClosing[message.id];
        renderMessages();
      });
      const confirm = make('button', 'btn btn-secondary btn-sm btn-danger', state.pollBusy ? '处理中…' : '结束');
      confirm.type = 'button';
      confirm.disabled = state.pollBusy;
      confirm.addEventListener('click', (event) => {
        event.stopPropagation();
        submitClosePoll(message);
      });
      foot.appendChild(cancel);
      foot.appendChild(confirm);
    } else {
      const detail = closed
        ? ' · 已结束'
        : closesAt !== null ? ' · ' + remainingLabel(closesAt - now) : '';
      foot.appendChild(make('span', 'poll-foot-text', `${Number(poll.total_voters || 0)} 人参与${detail}`));
      if (!closed && canClosePoll(message)) {
        const closeBtn = make('button', 'btn btn-secondary btn-sm', '结束投票');
        closeBtn.type = 'button';
        closeBtn.addEventListener('click', (event) => {
          event.stopPropagation();
          state.pollClosing[message.id] = true;
          renderMessages();
        });
        foot.appendChild(closeBtn);
      }
      if (poll.multiple && !closed && (!voted || dirty)) {
        const voteBtn = make('button', 'btn btn-primary btn-sm', !voted ? '投票' : picked.length === 0 ? '撤回投票' : '修改投票');
        voteBtn.type = 'button';
        voteBtn.disabled = state.pollBusy;
        voteBtn.addEventListener('click', (event) => {
          event.stopPropagation();
          submitVotePoll(message, picked);
        });
        foot.appendChild(voteBtn);
      }
    }
    card.appendChild(foot);
    bubble.appendChild(card);
  }

  function pickPollOption(message, optionId) {
    const poll = pollOf(message);
    if (!poll || poll.closed || state.pollBusy) return;
    const closesAt = parseDate(poll.closes_at);
    if (closesAt !== null && closesAt <= Date.now()) return;
    const mine = Array.isArray(poll.my_option_ids) ? poll.my_option_ids : [];
    const picked = state.pollDrafts[message.id] || mine;
    const chosen = picked.indexOf(optionId) >= 0;
    if (poll.multiple) {
      const next = chosen ? picked.filter((id) => id !== optionId) : picked.concat([optionId]);
      if (sameChoice(next, mine)) delete state.pollDrafts[message.id];
      else state.pollDrafts[message.id] = next;
      renderMessages();
    } else {
      submitVotePoll(message, chosen ? [] : [optionId]);
    }
  }

  function applyPollState(message, result) {
    const poll = pollOf(message);
    if (!poll || !result) return;
    const votes = new Map((Array.isArray(result.options) ? result.options : []).map((o) => [o.id, o.votes]));
    (Array.isArray(poll.options) ? poll.options : []).forEach((option) => {
      if (votes.has(option.id)) option.votes = votes.get(option.id);
    });
    if (typeof result.total_voters === 'number') poll.total_voters = result.total_voters;
    poll.closed = Boolean(result.closed);
    if (result.closed_at !== undefined) poll.closed_at = result.closed_at;
    if (Array.isArray(result.my_option_ids)) poll.my_option_ids = result.my_option_ids;
    delete state.pollDrafts[message.id];
    delete state.pollClosing[message.id];
  }

  async function refreshPollState(message) {
    const poll = pollOf(message);
    if (!poll) return;
    try {
      const result = await getPollState(message.conversation_id || state.currentConvId, poll.id);
      applyPollState(message, result);
      renderMessages();
    } catch (_) {
      /* 保持现状 */
    }
  }

  async function submitVotePoll(message, optionIds) {
    const poll = pollOf(message);
    if (!poll || state.pollBusy) return;
    state.pollBusy = true;
    try {
      const result = await votePoll(message.conversation_id || state.currentConvId, poll.id, optionIds);
      applyPollState(message, result);
      state.pollBusy = false;
      renderMessages();
    } catch (err) {
      state.pollBusy = false;
      toast(err.message || '投票失败', 'error');
      refreshPollState(message);
    } finally {
      state.pollBusy = false;
    }
  }

  async function submitClosePoll(message) {
    const poll = pollOf(message);
    if (!poll || state.pollBusy) return;
    state.pollBusy = true;
    try {
      const result = await closePoll(message.conversation_id || state.currentConvId, poll.id);
      applyPollState(message, result);
      renderMessages();
      toast('投票已结束', 'success');
    } catch (err) {
      toast(err.message || '结束投票失败', 'error');
      refreshPollState(message);
    } finally {
      state.pollBusy = false;
      renderMessages();
    }
  }

  /* 发起投票弹窗 */
  function addPollOptionRow(value) {
    if (el.pollOptionsList.children.length >= 10) return;
    const row = make('div', 'poll-option-edit');
    const input = make('input');
    input.type = 'text';
    input.maxLength = 40;
    input.placeholder = `选项 ${el.pollOptionsList.children.length + 1}`;
    input.value = value || '';
    input.addEventListener('input', () => updatePollOptionCount());
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      const inputs = el.pollOptionsList.querySelectorAll('input');
      const index = Array.prototype.indexOf.call(inputs, input);
      if (inputs[index + 1]) inputs[index + 1].focus();
      else addPollOptionRow();
    });
    const del = make('button', '', '×');
    del.type = 'button';
    del.title = '删除这个选项';
    del.addEventListener('click', () => {
      if (el.pollOptionsList.children.length <= 2) return;
      row.remove();
      updatePollOptionCount();
    });
    row.appendChild(input);
    row.appendChild(del);
    el.pollOptionsList.appendChild(row);
    updatePollOptionCount();
    return input;
  }

  function updatePollOptionCount() {
    const rows = el.pollOptionsList.children.length;
    el.pollOptionsCount.textContent = `${rows}/10`;
    for (let i = 0; i < rows; i++) {
      el.pollOptionsList.children[i].querySelector('button').disabled = rows <= 2;
    }
    el.pollAddOption.hidden = rows >= 10;
    el.pollTitleCount.textContent = `${el.pollTitleInput.value.length}/80`;
  }

  function openCreatePollDialog() {
    if (state.currentConvId == null) return;
    el.pollDialogError.hidden = true;
    el.pollTitleInput.value = '';
    el.pollMode.value = 'single';
    el.pollDeadline.value = '0';
    el.pollAnonymous.checked = false;
    clearNode(el.pollOptionsList);
    addPollOptionRow();
    addPollOptionRow();
    el.pollDialog.hidden = false;
    el.pollTitleInput.focus();
  }

  function closeCreatePollDialog() {
    el.pollDialog.hidden = true;
  }

  function pollDialogError(message) {
    if (!message) {
      el.pollDialogError.hidden = true;
      el.pollDialogError.textContent = '';
      return;
    }
    el.pollDialogError.textContent = message;
    el.pollDialogError.hidden = false;
  }

  async function submitCreatePoll() {
    if (state.currentConvId == null || state.pollBusy) return;
    const title = el.pollTitleInput.value.trim();
    const options = Array.prototype.map.call(el.pollOptionsList.querySelectorAll('input'), (i) => i.value.trim()).filter(Boolean);
    if (!title) { pollDialogError('请填写投票标题。'); el.pollTitleInput.focus(); return; }
    if (options.length < 2) { pollDialogError('至少要填 2 个选项。'); return; }
    const duplicate = options.filter((text, index) => options.indexOf(text) !== index)[0];
    if (duplicate) { pollDialogError(`选项「${duplicate}」重复了。`); return; }
    const hours = Number(el.pollDeadline.value) || 0;
    const payload = {
      title,
      options,
      multiple: el.pollMode.value === 'multiple',
      anonymous: el.pollAnonymous.checked,
      closes_at: hours > 0 ? new Date(Date.now() + hours * 3600000).toISOString() : null
    };
    state.pollBusy = true;
    el.pollDialogSubmit.disabled = true;
    el.pollDialogSubmit.textContent = '发起中…';
    try {
      const message = await createPoll(state.currentConvId, payload);
      state.pollBusy = false;
      closeCreatePollDialog();
      if (message && message.id) appendMessages([message]);
      else await refreshMessages();
      toast('投票已发起', 'success');
    } catch (err) {
      pollDialogError(err.message || '发起投票失败');
    } finally {
      state.pollBusy = false;
      el.pollDialogSubmit.disabled = false;
      el.pollDialogSubmit.textContent = '发起投票';
    }
  }

  /* 投票人名单弹窗 */
  function openPollVoters(message, option) {
    const poll = pollOf(message);
    if (!poll || poll.anonymous) return;
    state.pollVoters = {
      convId: message.conversation_id || state.currentConvId,
      pollId: poll.id,
      optionId: option.id,
      offset: 0,
      total: 0,
      items: [],
      loading: false
    };
    el.pollVotersTitle.textContent = `「${option.text}」的投票人`;
    el.pollVotersDialog.hidden = false;
    loadPollVoters(true);
  }

  function closePollVoters() {
    state.pollVoters = null;
    el.pollVotersDialog.hidden = true;
  }

  function renderPollVoters() {
    const ctx = state.pollVoters;
    if (!ctx) return;
    clearNode(el.pollVotersList);
    ctx.items.forEach((user) => {
      const name = userName(user);
      const row = make('div', 'voter-row');
      row.appendChild(avatarNode(name, user.avatar_url, 'avatar-sm'));
      row.appendChild(make('span', 'voter-name', name));
      el.pollVotersList.appendChild(row);
    });
    el.pollVotersTotal.textContent = ctx.items.length ? `共 ${ctx.total} 人` : '';
    el.pollVotersEmpty.hidden = ctx.items.length > 0;
    el.pollVotersMore.hidden = ctx.items.length >= ctx.total;
    el.pollVotersMore.textContent = `加载更多（${ctx.items.length}/${ctx.total}）`;
  }

  async function loadPollVoters(reset) {
    const ctx = state.pollVoters;
    if (!ctx || ctx.loading) return;
    if (reset) { ctx.offset = 0; ctx.items = []; }
    ctx.loading = true;
    el.pollVotersMore.disabled = true;
    try {
      const page = await getPollVoters(ctx.convId, ctx.pollId, ctx.optionId, ctx.offset, 50);
      const items = normalizeConversations(page && page.items ? page.items : page);
      ctx.items = ctx.items.concat(items);
      ctx.total = page && typeof page.total === 'number' ? page.total : ctx.items.length;
      ctx.offset = ctx.items.length;
      renderPollVoters();
    } catch (err) {
      toast(err.message || '加载投票人失败', 'error');
    } finally {
      ctx.loading = false;
      el.pollVotersMore.disabled = false;
    }
  }

  function startPollClock() {
    if (state.pollClockTimer) return;
    state.pollClockTimer = setInterval(() => {
      if (document.hidden || !state.messages.length) return;
      const now = Date.now();
      const relevant = state.messages.some((m) => {
        const poll = pollOf(m);
        return poll && !poll.closed && poll.closes_at && parseDate(poll.closes_at) !== null;
      });
      if (relevant) renderMessages();
    }, 60000);
  }

  /* ---------------- 轮询 ---------------- */

  async function refreshMessages() {
    if (state.currentConvId == null) return;
    try {
      state.messages = await getMessages(state.currentConvId, { limit: 30 });
      state.hasMore = state.messages.length >= 30;
      renderMessages();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function poll() {
    if (state.polling) return;
    state.polling = true;
    try {
      const list = await getConversations();
      const sig = convSignature(list);
      const changed = sig !== state.convSignature;
      if (changed) {
        state.convSignature = sig;
        state.conversations = list;
        renderConversations();
        if (state.currentConvId != null) updateChatHeader();
      }
      if (state.currentConvId != null) {
        const conv = list.find((c) => c.id === state.currentConvId);
        const serverLast = conv && conv.last_message ? Number(conv.last_message.id || 0) : 0;
        const lastId = state.messages.length ? state.messages[state.messages.length - 1].id : 0;
        if (changed || serverLast > lastId) {
          await syncMessages();
        }
      }
      state.pollWarned = false;
    } catch (err) {
      if (!state.pollWarned) {
        toast('轮询失败：' + err.message, 'error');
        state.pollWarned = true;
      }
    } finally {
      state.polling = false;
    }
  }

  function startPolling() {
    stopPolling();
    const interval = Math.min(60000, Math.max(1500, Number(config.pollingMs) || 3000));
    state.pollingTimer = setInterval(poll, interval);
    poll();
  }

  function stopPolling() {
    if (state.pollingTimer) clearInterval(state.pollingTimer);
    state.pollingTimer = null;
  }

  /* ---------------- 进入 / 退出 ---------------- */
  function showAuthError(message) {
    el.authError.textContent = message || '';
    el.authError.hidden = !message;
  }

  async function enterMain() {
    showAuthError('');
    try {
      if (isBot()) {
        if (!config.token.trim()) throw new Error('请填写 Bot Key');
        state.me = await verifySession();
      } else {
        const username = String(config.username || '').trim();
        const password = el.authPassword.value;
        if (!username || !password) throw new Error('请填写用户名和密码');
        const result = await login(username, password);
        config.token = result.access_token;
        saveConfig();
        syncConfigInputs();
        state.me = result.user || (await verifySession());
      }
    } catch (err) {
      showAuthError(err.message);
      return;
    }

    el.authScreen.hidden = true;
    el.mainScreen.hidden = false;
    updateMeAvatar();
    switchView('chat');

    try {
      state.conversations = await getConversations();
      state.convSignature = convSignature(state.conversations);
      renderConversations();
      if (state.conversations.length) await openConversation(state.conversations[0].id);
      startPolling();
      startPollClock();
    } catch (err) {
      renderConversations();
      toast('加载会话失败：' + err.message, 'error');
    }
  }

  function leaveMain() {
    stopPolling();
    state.currentConvId = null;
    state.conversations = [];
    state.messages = [];
    state.convSignature = '';
    state.quote = null;
    state.mentions = [];
    state.mentionAll = false;
    closeMentionPicker();
    closeMessageMenu();
    closeEmojiPicker();
    updateQuoteBar();
    state.me = null;
    el.mainScreen.hidden = true;
    el.authScreen.hidden = false;
    el.messageInput.disabled = true;
    el.sendBtn.disabled = true;
    el.pollBtn.disabled = true;
    clearNode(el.convList);
    clearNode(el.messagesInner);
    closeUserPopover();
    switchView('chat');
    el.mainScreen.classList.remove('mobile-chat');
    if (state.backBtn) state.backBtn.hidden = true;
  }

  /* ---------------- 事件绑定 ---------------- */
  function bindEvents() {
    document.querySelectorAll('[data-auth-tab]').forEach((tab) => {
      tab.addEventListener('click', () => showAuthTab(tab.dataset.authTab));
    });

    $('#auth-submit').addEventListener('click', enterMain);
    el.userForm.addEventListener('submit', (e) => { e.preventDefault(); enterMain(); });
    el.botForm.addEventListener('submit', (e) => { e.preventDefault(); enterMain(); });

    $('#test-connection').addEventListener('click', async () => {
      showAuthError('');
      try {
        // 用当前已有 token 验证；没 token 时至少验证地址与代理能否连通
        if (config.token) {
          const me = await verifySession();
          toast('连接成功：' + (me.username || me.name || '已认证'), 'success');
        } else {
          await api('/auth/account-lookup?username=' + encodeURIComponent('kukechat-probe'));
          toast('代理与后端连通（接口有响应）', 'success');
        }
      } catch (err) {
        showAuthError(err.message);
      }
    });

    el.convSearch.addEventListener('input', () => {
      state.search = el.convSearch.value;
      renderConversations();
    });
    $('#refresh-conversations').addEventListener('click', async () => {
      try {
        state.conversations = await getConversations();
        state.convSignature = convSignature(state.conversations);
        renderConversations();
        updateChatHeader();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    $('#logout-btn').addEventListener('click', () => {
      config.token = '';
      saveConfig();
      syncConfigInputs();
      closeUserPopover();
      leaveMain();
    });

    loadMoreBtn.addEventListener('click', loadOlder);
    el.messages.addEventListener('scroll', () => {
      const gap = el.messages.scrollHeight - el.messages.scrollTop - el.messages.clientHeight;
      state.nearBottom = gap < 60;
    });
    el.sendBtn.addEventListener('click', onSend);
    el.quoteCancel.addEventListener('click', () => {
      state.quote = null;
      updateQuoteBar();
    });
    el.messageInput.addEventListener('input', () => {
      autoResizeInput();
      syncMentionsFromText();
      const query = detectMentionQuery();
      if (query) openMentionPicker(query);
      else if (!el.mentionPicker.hidden) closeMentionPicker();
    });
    el.messageInput.addEventListener('keydown', (e) => {
      if (!el.mentionPicker.hidden) {
        const options = mentionOptions(state.mentionQuery ? state.mentionQuery.query : '');
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          state.mentionIndex = (state.mentionIndex + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length;
          renderMentionPicker();
          return;
        }
        if (e.key === 'Enter' || e.key === 'Tab') {
          e.preventDefault();
          if (options[state.mentionIndex]) insertMention(options[state.mentionIndex], state.mentionQuery.start);
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          closeMentionPicker();
          return;
        }
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        onSend();
      }
    });
    el.mentionBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      const input = el.messageInput;
      if (input.disabled) return;
      const pos = input.selectionStart !== null ? input.selectionStart : input.value.length;
      const before = input.value.slice(0, pos);
      const prefix = before && !/\s$/.test(before) ? ' ' : '';
      input.value = before + prefix + '@' + input.value.slice(pos);
      const caret = pos + prefix.length + 1;
      input.focus();
      try { input.setSelectionRange(caret, caret); } catch (_) { /* 忽略 */ }
      openMentionPicker({ query: '', start: caret - 1 });
    });

    el.emojiBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      openEmojiPicker(el.emojiBtn, 'insert', null, 'emoji');
    });
    el.stickerBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      openEmojiPicker(el.stickerBtn, 'insert', null, 'sticker');
    });
    el.pickerTabs.querySelectorAll('[data-picker-tab]').forEach((btn) => {
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        if (state.pickerMode !== 'react') setPickerTab(btn.dataset.pickerTab);
      });
    });
    el.stickerFileInput.addEventListener('change', onAddStickerFile);
    el.imageBtn.addEventListener('click', () => el.imageInput.click());
    el.imageInput.addEventListener('change', onImageSelected);

    el.pollBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      openCreatePollDialog();
    });
    el.pollDialogClose.addEventListener('click', closeCreatePollDialog);
    el.pollDialogCancel.addEventListener('click', closeCreatePollDialog);
    el.pollDialog.addEventListener('click', (event) => {
      if (event.target === el.pollDialog) closeCreatePollDialog();
    });
    el.pollTitleInput.addEventListener('input', () => {
      el.pollTitleCount.textContent = `${el.pollTitleInput.value.length}/80`;
      pollDialogError('');
    });
    el.pollAddOption.addEventListener('click', () => addPollOptionRow());
    el.pollDialogSubmit.addEventListener('click', submitCreatePoll);
    el.pollVotersClose.addEventListener('click', closePollVoters);
    el.pollVotersDialog.addEventListener('click', (event) => {
      if (event.target === el.pollVotersDialog) closePollVoters();
    });
    el.pollVotersMore.addEventListener('click', () => loadPollVoters(false));
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (!el.pollVotersDialog.hidden) closePollVoters();
      else if (!el.pollDialog.hidden) closeCreatePollDialog();
    });

    document.addEventListener('click', (e) => {
      if (!el.emojiPicker.hidden && !el.emojiPicker.contains(e.target) && e.target !== el.emojiBtn && e.target !== el.stickerBtn) {
        closeEmojiPicker();
      }
      if (!el.messageMenu.hidden && !el.messageMenu.contains(e.target) && !e.target.classList.contains('msg-more-btn')) {
        closeMessageMenu();
      }
      if (!el.mentionPicker.hidden && !el.mentionPicker.contains(e.target) && !$('#composer').contains(e.target)) {
        closeMentionPicker();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.pollingTimer) poll();
    });

    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.nav));
    });
    el.navMe.addEventListener('click', (event) => {
      event.stopPropagation();
      toggleUserPopover();
    });
    document.addEventListener('click', (event) => {
      if (!el.userPopover.hidden && !el.userPopover.contains(event.target) && !el.navMe.contains(event.target)) {
        closeUserPopover();
      }
    });
    $('#set-reenter').addEventListener('click', () => {
      saveConfig();
      syncConfigInputs();
      applyTheme();
      updateProxyHint();
      leaveMain();
      toast('配置已保存，请重新登录', 'success');
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth > 640) {
        el.mainScreen.classList.remove('mobile-chat');
        if (state.backBtn) state.backBtn.hidden = true;
      }
    });

    // 手机端返回按钮（仅窄屏显示）
    const back = make('button', 'icon-btn chat-back', '‹');
    back.type = 'button';
    back.title = '返回会话列表';
    back.hidden = true;
    back.addEventListener('click', () => {
      el.mainScreen.classList.remove('mobile-chat');
      back.hidden = true;
    });
    const heading = $('.chat-heading');
    if (heading) heading.insertBefore(back, heading.firstChild);
    state.backBtn = back;
  }

  /* ---------------- 启动 ---------------- */
  /** 部署在 Worker 域名上时默认走同源 /proxy；用户已有配置则不覆盖 */
  function detectWorkerProxy() {
    let saved = null;
    try { saved = localStorage.getItem(CONFIG_KEY); } catch (_) { /* 忽略 */ }
    if (saved) return;
    if (window.location.protocol === 'file:') return;
    if (['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)) return;
    config.proxy = 'worker';
    saveConfig();
  }

  function init() {
    detectWorkerProxy();
    applyTheme();
    applyAvatarShape();
    bindConfigInputs();
    syncConfigInputs();
    showAuthTab(config.authMode);
    updateProxyHint();
    bindEvents();
    el.messageInput.disabled = true;
    el.sendBtn.disabled = true;
    el.pollBtn.disabled = true;
    if (window.location.protocol === 'file:') {
      setTimeout(() => toast('当前是 file:// 打开，来源为 null，官方后端不会放行。请用本地静态服务器访问（见帮助）。', 'error'), 300);
    }
  }

  init();
})();
