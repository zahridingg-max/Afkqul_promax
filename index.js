'use strict';
// =====================================================================
//  Minecraft AFK bot boshqaruvchisi (Mineflayer + Telegram) — TO'LIQ VERSIYA
//  Kerak: reconnect-guard.js (shu papkada)
//  O'rnatish:  npm i mineflayer node-telegram-bot-api
//  Ishga tushirish:  TELEGRAM_TOKEN=... ADMIN_ID=... node index.js
// =====================================================================
const fs = require('fs');
const path = require('path');
const TelegramBot = require('node-telegram-bot-api');
const mineflayer = require('mineflayer');
const G = require('./reconnect-guard');

G.installProcessGuards();

// ---------------- SOZLAMALAR ----------------
const envNum = (k, d) => (process.env[k] !== undefined && process.env[k] !== '' ? Number(process.env[k]) : d);
const cleanToken = s => String(s || '').trim().replace(/^["']|["']$/g, '').replace(/^bot/i, '').trim();
const TOKEN = cleanToken(process.env.9057088871:AAEuy_QNGSkwg6uCtR1_tO-wFHTtweCMhGs);           // TOKENNI KODGA YOZMANG!
const ADMIN_ID = String(process.env.ADMIN_ID || '8161736033');
if (!TOKEN) { console.error('TELEGRAM_TOKEN kerak: TELEGRAM_TOKEN=... node index.js'); process.exit(1); }

const DATA_DIR = process.env.DATA_DIR || __dirname;
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch {}
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const DATA_FILE = path.join(DATA_DIR, 'bots.json');
const allowedUsers = new Set([
  ADMIN_ID,
  ...(process.env.ALLOWED_IDS || '').split(',').map(s => s.trim()).filter(Boolean),
]);

// ---------------- DOIMIY BOTLAR (SEED) ----------------
const SEED_OWNER = String(process.env.SEED_OWNER || ADMIN_ID);
const SEED = {
  host: 'online.articraft.uz',
  port: 25565,
  version: '1.21.1',
  password: process.env.SEED_PASSWORD || 'shukrona',
  authMode: 'login',
  commands: ['/server anarxiya2'],
  afterCmd: '/warp afk3',
  rev: 2,   // sozlamani o'zgartirsangiz rev ni oshiring: admin botlari yangilanadi
  list: [
    'Afsona_94', 'Tufon_28', 'Yirtqich_51', 'Qahramon_39', 'Shavkat_46',
    'Zafar_92', 'Mergan_37', 'Sarvar_81', 'Dovyurak_14', 'Ajdahor_63',
    'Golib_25', 'Shirin_74', 'Nizom_83', 'Jasur_19', 'Temur_48',
    'Zahridin_gg', 'egrivoy_', 'togrivoy_', 'worzyu', 'youerzzz',
    'tarvuzxor', 'torgiz_fr', 'emerald_rg', 'ongkute', 'ItzRualme',
  ],
};

const DEFAULT_LOGIN_DELAY_S = envNum('LOGIN_DELAY_SEC', 3);
const DEFAULT_CMD_DELAY_S = envNum('CMD_DELAY_SEC', 15);
const SMART_LOGIN_DELAY_S = envNum('SMART_LOGIN_DELAY_SEC', 2);
const SMART_CMD_DELAY_S = envNum('SMART_CMD_DELAY_SEC', 5);
const LOGIN_OK_DELAY_MS = 2_000;
const SWITCH_WAIT_MS = envNum('SWITCH_WAIT_SEC', 12) * 1000;
const SWITCH_RETRY_MS = envNum('SWITCH_RETRY_SEC', 8) * 1000;
const SWITCH_SETTLE_MS = envNum('SWITCH_SETTLE_SEC', 2.5) * 1000;
const RETURN_PROBE_MS = envNum('RETURN_PROBE_SEC', 180) * 1000;
const CONNECT_TIMEOUT_MS = 60_000;
const CHAT_GAP_MS = envNum('CHAT_GAP_MS', 1_500);
const AFTER_CMD_DELAY_MS = envNum('AFTER_CMD_DELAY_SEC', 5) * 1000;
const PAY_SETTLE_MS = envNum('PAY_SETTLE_MS', 3_000);
const CHAT_LIMIT = 256;
const REPLY_WINDOW_MS = envNum('REPLY_WINDOW_MS', 5_000);
const TICK_MS = envNum('TICK_MS', 10_000);
const AFK_MOVE_MS = 45_000;
const MIN_AUTO_MS = 30_000;
const DAY = 86_400_000;

const PLANS = {
  w1: { label: '1 haftalik', ms: 7 * DAY },
  w2: { label: '2 haftalik', ms: 14 * DAY },
  m1: { label: '1 oylik', ms: 30 * DAY },
  inf: { label: '♾ Cheksiz', ms: null },
};

const tg = new TelegramBot(TOKEN, { polling: true });
tg.on('polling_error', e => console.error('Telegram polling xatosi:', e.message));

// ---------------- YORDAMCHI ----------------
const sleep = ms => new Promise(r => setTimeout(r, ms));
const now = () => Date.now();

function fmtDur(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60), sec = s % 60;
  const p = [];
  if (d) p.push(`${d} kun`);
  if (d || h) p.push(`${h} soat`);
  if (d || h || m) p.push(`${m} daq`);
  p.push(`${sec} sek`);
  return p.join(' ');
}
const fmtDate = ts => new Date(ts).toLocaleString('en-GB', { hour12: false });
function parseDuration(str) {
  const m = /^(\d+(?:\.\d+)?)([smhdw])$/i.exec(String(str || '').trim());
  if (!m) return null;
  const unit = { s: 1e3, m: 6e4, h: 36e5, d: DAY, w: 7 * DAY }[m[2].toLowerCase()];
  return Math.round(Number(m[1]) * unit);
}
function parseHostPort(text) {
  const t = text.trim();
  const i = t.lastIndexOf(':');
  if (i > 0 && /^\d+$/.test(t.slice(i + 1))) return { host: t.slice(0, i), port: Number(t.slice(i + 1)) };
  return { host: t, port: 25565 };
}
const validHost = h => /^[a-zA-Z0-9.-]{3,253}$/.test(h);
const validPort = p => Number.isInteger(p) && p > 0 && p < 65536;
const validNick = n => /^\w{3,16}$/.test(n);
const validVersion = v => /^\d+\.\d+(\.\d+)?$/.test(v);
const normCmd = s => { const t = String(s).trim(); return t.startsWith('/') ? t : '/' + t; };
const isAllowed = id => allowedUsers.has(String(id));
const isAdmin = id => String(id) === ADMIN_ID;

function loadUsers() {
  try {
    if (fs.existsSync(USERS_FILE)) for (const id of JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'))) allowedUsers.add(String(id));
  } catch (e) { console.error("users.json o'qishda xato:", e.message); }
}
function saveUsers() {
  try { fs.writeFileSync(USERS_FILE, JSON.stringify([...allowedUsers], null, 2)); }
  catch (e) { console.error('users.json saqlashda xato:', e.message); }
}

// ---- Balans
const BALANCE_RE = /\bbalance\b[^\d\n]{0,20}?(\d[\d.,]*)\s*([kmbt])?(?![a-z])/i;
const MONEY_UNITS = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 };
function parseBalanceLine(line) {
  const m = BALANCE_RE.exec(line);
  if (!m) return null;
  const v = parseFloat(m[1].replace(/,/g, '').replace(/\.$/, ''));
  if (!Number.isFinite(v)) return null;
  const unit = m[2] ? MONEY_UNITS[m[2].toLowerCase()] : 1;
  return { value: Math.round(v * unit), unit, raw: m[1] + (m[2] || ''), at: now() };
}
function compactMoney(v) {
  for (const [d, u] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) if (v >= d) return `${+(v / d).toFixed(2)}${u}`;
  return String(Math.round(v));
}
const fullMoney = v => Math.round(v).toLocaleString('en-US').replace(/,/g, ' ');
function parsePayAll(text) {
  const m = /^\/?pay\s+(\S+)\s+all$/i.exec(String(text || '').trim());
  return m ? m[1] : null;
}

function splitMessage(text, max = 3800) {
  const out = [];
  let cur = '';
  for (const line of text.split('\n')) {
    if (cur && (cur + '\n' + line).length > max) { out.push(cur); cur = line; }
    else cur = cur ? cur + '\n' + line : line;
  }
  if (cur) out.push(cur);
  return out;
}
function send(chatId, text, extra) {
  return tg.sendMessage(chatId, text, extra).catch(e => console.error('Telegram yuborish xatosi:', e.message));
}
async function sendLong(chatId, text) { for (const p of splitMessage(text)) await send(chatId, p); }

// ---- Kick sababini o'qish
function collectText(node, out) {
  if (node == null) return out;
  if (Array.isArray(node)) { node.forEach(n => collectText(n, out)); return out; }
  if (typeof node !== 'object') return out;
  for (const [k, v] of Object.entries(node)) {
    if (k === 'text') {
      if (typeof v === 'string') out.push(v);
      else if (v && typeof v === 'object' && v.type === 'string') out.push(String(v.value));
      else collectText(v, out);
    } else if (k === 'value' || k === 'extra' || k === 'with') collectText(v, out);
  }
  return out;
}
function decodeReason(reason, bot) {
  try {
    if (bot && bot.registry) {
      const ChatMessage = require('prismarine-chat')(bot.registry);
      const t = ChatMessage.fromNotch(reason).toString().replace(/§./g, '').trim();
      if (t) return t.slice(0, 400);
    }
  } catch {}
  let data = reason;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch { return data.replace(/§./g, '').slice(0, 400); }
  }
  const text = collectText(data, []).join('').replace(/§./g, '').trim();
  return (text || JSON.stringify(reason) || "noma'lum sabab").slice(0, 400);
}
function classifyKick(text) {
  const t = String(text || '');
  if (/throttl|too\s+fast|wait\s+before|rate\s*limit|slow\s+down|tez[\s-]*tez/i.test(t)) return 'throttle';
  if (/already\s+(logged|online|connected|playing)|duplicate|same\s+(name|account)|ghost|allaqachon|уже\s+(в\s+сети|на\s+сервере|играет)/i.test(t)) return 'dup';
  return 'other';
}

// ---- Chat qatorlarini tanish
const LOGIN_PROMPT_RE = /\/l(?:ogin)?\b|\blogin\b|parol|пароль|авториз/i;
const REGISTER_PROMPT_RE = /\/reg(?:ister)?\b|\bregister\b|ro'yxatdan\s+o'ting|регистр/i;
const LOGIN_OK_RE = /successful(?:ly)?\s+(?:log|auth|regist)|logged\s+in\s+successfully|login\s+successful|authenticated|muvaffaqiyatli\s+(?:kirdingiz|tizimga|ro'yxat)|tizimga\s+kirdingiz|ro'yxatdan\s+o'tdingiz|успешн\w*\s+(?:авториз|регистр|вход)|вы\s+(?:успешно\s+)?(?:вошли|авторизовались|зарегистрировались)/i;
const WRONGPASS_RE = /wrong\s+password|incorrect\s+password|invalid\s+password|noto'g'ri\s+parol|parol\s+noto'g'ri|неверн\w*\s+пароль/i;
const SWITCH_FAIL_RE = /could\s*n[o']?t\s+connect|unable\s+to\s+connect|failed\s+to\s+connect|(?:is|currently)\s+(?:offline|down|full|restarting)|not\s+(?:found|available|online)|no\s+such\s+server|unknown\s+server|ulanib\s+bo'lmadi|ulana\s+olmadi|mavjud\s+emas|не\s+удалось|недоступен/i;
const isServerCmd = c => /^\/server\s+\S+/i.test(String(c || '').trim());
const distOf = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);

// ---- Xabar darajalari
const NOTIFY_RANK = { info: 1, warn: 2, crit: 3 };
const NOTIFY_MIN = { all: 1, warn: 2, off: 3 };
const settings = { notify: {}, payNick: {} };
const notifyMode = chatId => settings.notify[String(chatId)] || 'all';
const canNotify = (chatId, level) => NOTIFY_RANK[level] >= NOTIFY_MIN[notifyMode(chatId)];

// ---- Avtomatik o'zbekcha niklar
const UZ_NAMES = [...new Set(`Akmal Alisher Anvar Aziz Azizbek Bahrom Bekzod Behruz Bobur Botir Davron Dilshod Doniyor Elyor Farhod Farrux Feruz Fozil Gayrat Hasan Husan Ibrohim Ikrom Ilhom Islom Jahongir Jamshid Javohir Kamol Komil Laziz Mansur Murod Mirzo Nodir Nurbek Oybek Otabek Olimjon Rustam Rahim Ravshan Sanjar Sardor Sherzod Shoxrux Shahzod Timur Ulugbek Umid Umar Xurshid Yusuf Zokir Ziyod Abbos Asadbek Bunyod Eldor Firdavs Jonibek Rasul Tohir Abror Ozod Quvonch Sherali Bahodir Alibek Hamza Ismoil Madina Malika Nilufar Dilnoza Gulnora Shahnoza Zilola Aziza Barno Dildora Feruza Kamola Laylo Mohira Nigora Sevara Sitora Umida Zarina Zulfiya Afsona Tufon Qahramon Yirtqich Dovyurak Ajdahor Mergan Burgut Lochin Alpomish Yolbars Arslon Shunqor Polvon Sulton Samandar Bektemir Tomiris Jaloliddin Navoiy Zarafshon Registon Oqtosh Chaqmoq Bahor`.split(/\s+/))]
  .filter(n => /^[A-Za-z]{3,13}$/.test(n));
function genUzNicks(count, taken) {
  const used = new Set([...taken].map(s => String(s).toLowerCase()));
  const bases = new Set();
  const out = [];
  for (let guard = 0; out.length < count && guard < 20_000; guard++) {
    const base = UZ_NAMES[Math.floor(Math.random() * UZ_NAMES.length)];
    if (bases.has(base.toLowerCase())) continue;
    const num = 30 + Math.floor(Math.random() * 70);
    const nick = `${Math.random() < 0.2 ? base.toLowerCase() : base}_${num}`;
    if (!validNick(nick) || used.has(nick.toLowerCase())) continue;
    bases.add(base.toLowerCase());
    used.add(nick.toLowerCase());
    out.push(nick);
  }
  return out;
}

const plansKeyboard = id => [
  [{ text: PLANS.w1.label, callback_data: `ext:${id}:w1` }, { text: PLANS.w2.label, callback_data: `ext:${id}:w2` }],
  [{ text: PLANS.m1.label, callback_data: `ext:${id}:m1` }, { text: PLANS.inf.label, callback_data: `ext:${id}:inf` }],
];

// ---------------- UZILISH XABARLARINI YIG'ISH (Telegram spam bo'lmasin) ----------------
const dropBuf = new Map();
let dropTimer = null;
function queueDropNotice(b, reason, delayMs) {
  if (!canNotify(b.owner, 'warn')) return;
  const key = String(b.owner);
  if (!dropBuf.has(key)) dropBuf.set(key, []);
  dropBuf.get(key).push({ b, reason, delayMs });
  if (!dropTimer) dropTimer = setTimeout(flushDrops, 5_000);
}
function flushDrops() {
  dropTimer = null;
  for (const [owner, list] of dropBuf) {
    if (list.length <= 3) {
      for (const d of list) send(owner, `[#${d.b.id} ${d.b.username}] Aloqa uzildi ❌ (${d.reason}).\n${Math.round(d.delayMs / 1000)}s dan keyin qayta ulanadi.`);
    } else {
      const names = list.map(d => `#${d.b.id}`).join(' ');
      const maxDelay = Math.max(...list.map(d => d.delayMs));
      send(owner, `⚠️ ${list.length} ta bot bir vaqtda uzildi (${list[0].reason}).\n${names}\nNavbat bilan qayta ulanadi (eng uzog'i ~${Math.round(maxDelay / 1000)}s).` +
        (G.governor.paused ? "\n🛑 Server ulanishlarni uzayotgani uchun global pauza yoqildi." : ''));
    }
  }
  dropBuf.clear();
}

// ---------------- BOT SINFI ----------------
class AfkBot {
  constructor(cfg) {
    this.id = cfg.id;
    this.owner = String(cfg.owner);
    this.host = cfg.host;
    this.port = Number(cfg.port) || 25565;
    this.username = cfg.username;
    this.password = cfg.password;
    this.commands = cfg.commands || [];
    this.afterCmd = cfg.afterCmd || '';
    this.authMode = cfg.authMode || 'login';
    this.seed = !!cfg.seed;
    this.seedRev = cfg.seedRev || 0;
    this.version = cfg.version || false;
    this.loginDelay = cfg.loginDelay ?? null;
    this.cmdDelay = cfg.cmdDelay ?? null;
    this.unlimited = cfg.unlimited ?? true;
    this.expiresAt = cfg.expiresAt ?? null;
    this.running = cfg.running ?? true;
    this.jobs = cfg.jobs || [];
    this.nextJobId = cfg.nextJobId || (Math.max(0, ...this.jobs.map(j => j.id || 0)) + 1);

    this.bot = null;
    this.stopped = true;
    this.online = false;
    this.epoch = 0;
    this.attempt = 0;
    this.t = {};
    this.status = "to'xtagan";
    this.connectedAt = null;
    this.startedAt = null;
    this.reconnects = 0;
    this.kicks = 0;
    this.lastError = '-';
    this.kickText = '';
    this.chatLog = [];
    this.captures = [];
    this.queue = [];
    this.queueBusy = false;
    this.balance = null;
    this.paying = false;
    this.warned = false;
    this.seqToken = 0;
    this.seqRunning = 0;
    this.seqDoneAt = 0;
    this.afkPos = null;
    this.dropEp = -1;
    this.resetRun();
  }

  resetRun() {
    this.loginSent = false;
    this.registerSent = false;
    this.loginOkSeen = false;
    this.badPass = 0;
    this.switchFail = false;
    this.seqRunning = 0;
    this.seqDoneAt = 0;
    this.afkPos = null;
    this.queue = [];
    this.queueBusy = false;
    this.captures = [];
  }

  toJSON() {
    return {
      id: this.id, owner: this.owner, host: this.host, port: this.port, username: this.username,
      password: this.password, commands: this.commands, afterCmd: this.afterCmd, authMode: this.authMode,
      seed: this.seed, seedRev: this.seedRev, version: this.version, loginDelay: this.loginDelay,
      cmdDelay: this.cmdDelay, unlimited: this.unlimited, expiresAt: this.expiresAt,
      running: this.running, jobs: this.jobs, nextJobId: this.nextJobId,
    };
  }

  // ---------- taymerlar ----------
  setT(name, fn, ms) { clearTimeout(this.t[name]); this.t[name] = setTimeout(() => { this.t[name] = null; fn(); }, ms); }
  clearT(name) { clearTimeout(this.t[name]); this.t[name] = null; }
  clearAllT() { for (const k of Object.keys(this.t)) this.clearT(k); }

  // ---------- holat ----------
  icon() {
    if (this.isExpired()) return '⏳';
    if (this.stopped) return '⚫';
    return this.online ? '🟢' : '🟡';
  }
  notify(text, level = 'info', extra) {
    if (!canNotify(this.owner, level)) return;
    send(this.owner, `[#${this.id} ${this.username}] ${text}`, extra);
  }
  smart() { return this.owner === ADMIN_ID; }
  loginSec() { return this.loginDelay ?? (this.smart() ? SMART_LOGIN_DELAY_S : DEFAULT_LOGIN_DELAY_S); }
  cmdSec() { return this.cmdDelay ?? (this.smart() ? SMART_CMD_DELAY_S : DEFAULT_CMD_DELAY_S); }

  // ---------- muddat ----------
  isExpired() { return !this.unlimited && (this.expiresAt == null || now() >= this.expiresAt); }
  remainingText() {
    if (this.unlimited) return '♾ Cheksiz';
    if (this.expiresAt == null) return 'Muddat berilmagan';
    if (this.isExpired()) return `Tugagan (${fmtDate(this.expiresAt)})`;
    return `${fmtDur(this.expiresAt - now())} qoldi`;
  }
  applyPlan(key) {
    const p = PLANS[key];
    if (!p) return false;
    if (p.ms == null) { this.unlimited = true; this.expiresAt = null; }
    else {
      this.unlimited = false;
      const base = Math.max(now(), this.expiresAt || 0);
      this.expiresAt = base + p.ms;
    }
    this.warned = false;
    return true;
  }
  expire() {
    this.notify(`⏳ Muddat tugadi, bot to'xtatildi. Uzaytirish uchun admin bilan bog'laning.`, 'crit');
    this.stop();
  }

  // ---------- boshqaruv ----------
  start() {
    if (this.isExpired()) { this.status = 'muddat tugagan'; return false; }
    if (!this.stopped) return true;
    this.stopped = false;
    this.running = true;
    this.attempt = 0;
    this.startedAt = now();
    this.status = 'navbatda';
    this.setT('connect', () => this.connect(), G.governor.slot());
    return true;
  }
  stop() {
    this.stopped = true;
    this.running = false;
    this.online = false;
    this.epoch++;
    this.clearAllT();
    G.destroyBot(this.bot);
    this.bot = null;
    this.resetRun();
    this.status = "to'xtagan";
  }
  restart() {
    this.stop();
    setTimeout(() => this.start(), 500);
  }

  // ---------- ulanish ----------
  connect() {
    if (this.stopped) return;
    if (this.isExpired()) return this.expire();
    const ep = ++this.epoch;
    G.destroyBot(this.bot);
    this.bot = null;
    this.resetRun();
    this.connectedAt = null;
    this.kickText = '';
    this.status = 'ulanmoqda';

    let bot;
    try {
      bot = mineflayer.createBot({
        host: this.host, port: this.port, username: this.username,
        version: this.version || false, auth: 'offline', ...G.BOT_OPTS,
      });
    } catch (e) {
      this.lastError = e.message;
      return this.handleDrop(ep, e.message, 'net');
    }
    this.bot = bot;
    const alive = () => ep === this.epoch && !this.stopped;

    this.setT('ctimeout', () => alive() && this.handleDrop(ep, 'ulanish vaqti tugadi', 'net'), CONNECT_TIMEOUT_MS);

    bot.once('login', () => {
      if (!alive()) return;
      this.clearT('ctimeout');
      this.online = true;
      this.connectedAt = now();
      this.status = 'kirdi';
      this.notify('Serverga kirdi ✅', 'info');
      this.setT('auth', () => this.doAuth(), this.loginSec() * 1000);
    });

    bot.on('messagestr', msg => { if (alive()) this.onChat(msg); });

    bot.on('kicked', reason => {
      if (!alive()) return;
      this.kicks++;
      this.kickText = decodeReason(reason, bot);
      this.lastError = `kick: ${this.kickText}`;
      this.handleDrop(ep, `kick: ${this.kickText.slice(0, 80)}`, classifyKick(this.kickText));
    });
    bot.on('error', e => {
      if (!alive()) return;
      this.lastError = String(e && (e.code || e.message) || e);
      this.handleDrop(ep, this.lastError, 'net');
    });
    bot.on('end', r => {
      if (!alive()) return;
      this.handleDrop(ep, String(r || 'socketClosed'), this.kickText ? classifyKick(this.kickText) : 'net');
    });
    bot.on('death', () => { try { bot.respawn(); } catch {} });
  }

  // ---------- uzilish ----------
  handleDrop(ep, reason, kind) {
    if (ep !== this.epoch || this.stopped) return;
    if (this.dropEp === ep) return;
    this.dropEp = ep;
    this.online = false;
    this.clearAllT();
    G.destroyBot(this.bot);
    this.bot = null;
    if (this.isExpired()) return this.expire();
    const { delayMs } = G.computeReconnectDelay(this, kind);
    this.reconnects++;
    this.status = `qayta ulanadi (${Math.round(delayMs / 1000)}s)`;
    queueDropNotice(this, reason, delayMs);
    this.setT('connect', () => this.connect(), delayMs);
  }

  // --------
