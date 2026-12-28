import {
  THEMES,
  SVG_AVATARS,
  EMOJI_CHOICES,
  EMOJI_BGS,
  CARD_COLORS,
  STAMPS,
  TEXTURES,
  STICKERS,
  BORDERS,
  AVATAR_FRAMES,
  TREE_LEVELS,
  TREE_ACCESSORIES,
  STREAK_TIERS,
  HABIT_CATEGORIES,
  PRESET_HABITS,
  FIXED_SIX_HABITS,
  NATIONAL_HOLIDAYS,
  NOTICE_BG_THEMES,
  NOTICE_TEXT_COLORS,
  createDefaultNoticeboard,
  formatDateISO,
  createDefaultStudentAppearance,
  createDemoBoardData,
} from './assets.js?v=20261228b';

// ==========================================================================
// Application State & Persistence Layer (Server Sync + LocalStorage Fallback)
// ==========================================================================

const LOCAL_KEY = 'g5_habit_board_v2';
const LOCAL_PWD_KEY = 'g5_habit_board_pwd_v2';
const LOCAL_PWD_HASH_KEY = 'g5_habit_board_pwd_hash_v2';
const CLOUD_PWD_SESSION_KEY = 'g5_cloud_pwd_v1';
const LAST_TERM_DATE = '2027-01-21'; // 民國 116 年 1 月 21 日為最後一天
const LAST_TERM_LABEL = '116年1月21日';
const NOON_LOCKED_TASK = '準時刷牙'; // 每天中午 12:00 後才開放打卡

// Supabase Cloud Realtime Sync (Publishable key only; private data stays in password-gated vault)
const SUPABASE_CONFIG = {
  url: 'https://wzqfrfbzxvshvudxvjxt.supabase.co',
  publishableKey: 'sb_publishable_ykJQvys2ALl_qmlN3eNEQQ_Ok-U6d15',
};

function isNoonTaskLocked(taskTitle, dateStr) {
  if (String(taskTitle || '').trim() !== NOON_LOCKED_TASK) return false;
  if (dateStr !== getTodayISO()) return false;
  return new Date().getHours() < 12;
}

function getTodayISO() {
  return formatDateISO(new Date());
}

function getMaxEditableDate() {
  const today = getTodayISO();
  return today > LAST_TERM_DATE ? LAST_TERM_DATE : today;
}

function isPastDate(dateStr) {
  return dateStr < getTodayISO();
}

function isFutureDate(dateStr) {
  return dateStr > getTodayISO();
}

function isAfterTermEnd(dateStr) {
  return dateStr > LAST_TERM_DATE;
}

function getHolidayName(dateStr) {
  return NATIONAL_HOLIDAYS[dateStr] || '';
}

function isNationalHoliday(dateStr) {
  return Boolean(getHolidayName(dateStr));
}

function isDateEditable(dateStr) {
  return Boolean(dateStr) && dateStr === getTodayISO() && !isAfterTermEnd(dateStr) && !isNationalHoliday(dateStr);
}

function getDateLockMessage(dateStr) {
  const holiday = getHolidayName(dateStr);
  if (holiday) {
    return `🎌 ${formatChineseDate(dateStr)} 為「${holiday}」（全國放假）：當日不上課，不列入上課天數與連續打卡計算。`;
  }
  if (isAfterTermEnd(dateStr)) {
    return `🔒 本打卡板最後一天為 ${LAST_TERM_LABEL}（2027/01/21），超過該日不可新增任務或更動。`;
  }
  if (isFutureDate(dateStr)) {
    return `🔒 ${formatChineseDate(dateStr)} 尚未到達：未到的日期不可新增任務或提前打卡（仍可預先「設為免計」）。`;
  }
  if (isPastDate(dateStr)) {
    return `🔒 ${formatChineseDate(dateStr)} 已過期：過去的日期不可回溯新增任務或修改打卡（仍可補設「設為免計」）。`;
  }
  return '';
}

const initDate = getMaxEditableDate();
const [initY, initM] = initDate.split('-').map(Number);

const ui = {
  cloudMode: Boolean(SUPABASE_CONFIG.url && SUPABASE_CONFIG.publishableKey),
  cloudVersion: 0,
  cloudSaving: false,
  cloudChannel: null,
  cloudPollTimer: null,
  serverMode: false,
  authEnabled: false,
  activeTab: 'daily',
  viewDate: initDate,
  monthYear: initY,
  monthIndex: initM - 1, // 0-11
  weekdaysOnly: true,
  editMode: false,
  selectedPresets: new Set(),
  activeCustomStudentId: null,
  coverEditing: false,
  coverBackup: null,
  dragStart: null,
  saveTimer: null,
  toastTimer: null,
  undoAction: null,
  noticeFullscreen: false,
  clockTimer: null,
  timerSecondsLeft: 300,
  timerInitialSeconds: 300,
  timerInterval: null,
  pickerRemainingIds: [],
  pickerSpinning: false,
};

let board = null;
let audioCtx = null;

// ---------- Helpers ----------
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getCategoryIcon(cat) {
  const found = HABIT_CATEGORIES.find((c) => c.id === cat);
  return found ? found.icon : '✨';
}

function formatChineseDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const days = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  return `${y}年${m}月${d}日 ${days[dt.getDay()]}`;
}

function shiftDateISO(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return formatDateISO(dt);
}

function setSyncStatus(text, saving = false) {
  const dot = document.getElementById('syncDot');
  const label = document.getElementById('syncStatusText');
  if (dot) dot.classList.toggle('saving', saving);
  if (label) label.textContent = text;
}

function showToast(text, actionLabel = null, onAction = null) {
  const bar = document.getElementById('toastBar');
  const txt = document.getElementById('toastText');
  const btn = document.getElementById('toastAction');
  txt.textContent = text;
  ui.undoAction = onAction;
  if (actionLabel && onAction) {
    btn.textContent = actionLabel;
    btn.classList.remove('hidden');
  } else {
    btn.classList.add('hidden');
  }
  bar.classList.remove('hidden');
  clearTimeout(ui.toastTimer);
  ui.toastTimer = setTimeout(() => {
    bar.classList.add('hidden');
    ui.undoAction = null;
  }, 4500);
}

// ---------- Sound & Confetti ----------
function playSound(celebrate = false) {
  if (!board?.settings?.soundEnabled) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const pack = board.settings.soundPack || 'marimba';
    const now = audioCtx.currentTime;

    let notes = celebrate ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 880];
    let wave = 'sine';
    let step = 0.075;

    if (pack === 'bubble') {
      notes = celebrate ? [440, 660, 880, 1174.66] : [480, 760];
      wave = 'triangle';
      step = 0.06;
    } else if (pack === 'arcade') {
      notes = celebrate ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [659.25, 987.77];
      wave = 'square';
      step = 0.055;
    }

    notes.forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + i * step);
      const peak = wave === 'square' ? 0.045 : 0.1;
      gain.gain.setValueAtTime(0.001, now + i * step);
      gain.gain.exponentialRampToValueAtTime(peak, now + i * step + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * step + 0.26);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + i * step);
      osc.stop(now + i * step + 0.28);
    });
  } catch {
    // AudioContext might be blocked before user gesture
  }
}

function launchConfetti(x, y, count = 24) {
  const colors = ['#f43f5e', '#fbbf24', '#34d399', '#38bdf8', '#a78bfa', '#fb923c'];
  for (let i = 0; i < count; i++) {
    const el = document.createElement('div');
    el.className = 'confetti-bit';
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
    const dist = 55 + Math.random() * 105;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.background = colors[i % colors.length];
    el.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
    el.style.setProperty('--dy', `${Math.sin(angle) * dist - 24}px`);
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 980);
  }
}

// ---------- Supabase Cloud Realtime Sync Layer ----------
function getCloudHeaders() {
  return {
    apikey: SUPABASE_CONFIG.publishableKey,
    'Content-Type': 'application/json',
  };
}

function getSessionCloudPwd() {
  return sessionStorage.getItem(CLOUD_PWD_SESSION_KEY) || '';
}

async function cloudRpc(fnName, body) {
  const res = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: getCloudHeaders(),
    body: JSON.stringify(body),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { ok: res.ok, status: res.status, json };
}

async function fetchLatestFromCloud(silent = true) {
  const pwd = getSessionCloudPwd();
  if (!pwd || ui.cloudSaving) return false;
  try {
    const res = await cloudRpc('get_habit_board', { p_password: pwd });
    if (res.status === 401 || res.status === 403) {
      stopCloudRealtime();
      sessionStorage.removeItem(CLOUD_PWD_SESSION_KEY);
      showAuthGate();
      return false;
    }
    if (!res.ok || !res.json?.ok || !res.json?.data) return false;
    const remoteVer = Number(res.json.version || 0);
    if (!silent || remoteVer > ui.cloudVersion || !board) {
      ui.cloudVersion = remoteVer;
      board = res.json.data;
      // Avoid interrupting typing inside an active text input or noticeboard editor
      const activeEl = document.activeElement;
      const editingText =
        (activeEl?.tagName === 'INPUT' && (activeEl.type === 'text' || activeEl.type === 'number')) ||
        Boolean(activeEl?.isContentEditable);
      if (!editingText) {
        renderAll();
      }
      setSyncStatus('雲端即時同步已連線');
    }
    return true;
  } catch {
    setSyncStatus('雲端連線重試中...', true);
    return false;
  }
}

async function checkCloudPulse() {
  if (!ui.cloudMode || !getSessionCloudPwd() || ui.cloudSaving || document.hidden) return;
  try {
    const res = await fetch(
      `${SUPABASE_CONFIG.url}/rest/v1/habit_board_pulse?id=eq.main&select=version`,
      { headers: { apikey: SUPABASE_CONFIG.publishableKey }, cache: 'no-store' }
    );
    if (!res.ok) return;
    const rows = await res.json();
    const remoteVer = Number(rows?.[0]?.version || 0);
    if (remoteVer > ui.cloudVersion) {
      await fetchLatestFromCloud(true);
    }
  } catch {
    // Transient network hiccup; next tick retries
  }
}

async function startCloudRealtime() {
  stopCloudRealtime();
  if (!ui.cloudMode || !getSessionCloudPwd()) return;

  // Lightweight REST pulse fallback (works even behind strict school Wi-Fi firewalls)
  ui.cloudPollTimer = setInterval(checkCloudPulse, 3500);

  // Sub-second WebSocket push via Supabase Realtime (best-effort)
  try {
    const mod = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm');
    const sb = mod.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    ui.cloudChannel = sb
      .channel('habit-board-pulse-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'habit_board_pulse', filter: 'id=eq.main' },
        async (payload) => {
          const remoteVer = Number(payload?.new?.version || 0);
          if (remoteVer > ui.cloudVersion && !ui.cloudSaving) {
            await fetchLatestFromCloud(true);
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setSyncStatus('雲端即時同步已連線（即時推播）');
        }
      });
  } catch {
    setSyncStatus('雲端即時同步已連線');
  }
}

function stopCloudRealtime() {
  if (ui.cloudPollTimer) {
    clearInterval(ui.cloudPollTimer);
    ui.cloudPollTimer = null;
  }
  if (ui.cloudChannel) {
    try {
      ui.cloudChannel.unsubscribe();
    } catch {
      // ignore
    }
    ui.cloudChannel = null;
  }
}

// ---------- Persistence ----------
async function detectServerAndAuth() {
  if (ui.cloudMode) {
    ui.authEnabled = true;
    const savedPwd = getSessionCloudPwd();
    if (!savedPwd) return false;
    const ok = await fetchLatestFromCloud(false);
    if (ok) {
      startCloudRealtime();
      return true;
    }
    return false;
  }

  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      const health = await res.json();
      if (health?.ok) {
        ui.serverMode = true;
        const authRes = await fetch('/api/auth/status', { cache: 'no-store' });
        const auth = await authRes.json();
        ui.authEnabled = Boolean(auth.enabled);
        return auth.authorized;
      }
    }
  } catch {
    ui.serverMode = false;
  }

  const localPwdHash = localStorage.getItem(LOCAL_PWD_HASH_KEY);
  const localPwdLegacy = localStorage.getItem(LOCAL_PWD_KEY);
  ui.authEnabled = Boolean(localPwdHash || localPwdLegacy);

  if (ui.authEnabled && sessionStorage.getItem('g5_local_unlocked') !== '1') {
    return false;
  }
  return true;
}

async function loadBoardData() {
  if (ui.cloudMode) {
    if (board) {
      setSyncStatus('雲端即時同步已連線');
      return true;
    }
    const ok = await fetchLatestFromCloud(false);
    if (ok) startCloudRealtime();
    return ok;
  }

  if (ui.serverMode) {
    const res = await fetch('/api/state', { cache: 'no-store' });
    if (res.status === 401) {
      showAuthGate();
      return false;
    }
    const json = await res.json();
    if (json.data) {
      board = json.data;
    } else {
      board = createDemoBoardData();
      await persistNow();
    }
    setSyncStatus('本機伺服器已同步');
    return true;
  }

  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    board = raw ? JSON.parse(raw) : createDemoBoardData();
  } catch {
    board = createDemoBoardData();
  }
  localStorage.setItem(LOCAL_KEY, JSON.stringify(board));
  setSyncStatus('本機瀏覽器儲存已就緒');
  return true;
}

function scheduleSave() {
  setSyncStatus('雲端同步儲存中...', true);
  clearTimeout(ui.saveTimer);
  ui.saveTimer = setTimeout(() => persistNow(false), 220);
}

async function persistNow(replaceAll = false) {
  if (!board) return;
  board.updatedAt = new Date().toISOString();

  if (ui.cloudMode) {
    const pwd = getSessionCloudPwd();
    if (!pwd) {
      showAuthGate();
      return;
    }
    ui.cloudSaving = true;
    setSyncStatus('雲端同步中...', true);
    try {
      const res = await cloudRpc('save_habit_board', {
        p_password: pwd,
        p_board_data: board,
        p_replace_all: Boolean(replaceAll),
      });
      if (res.ok && res.json?.ok) {
        ui.cloudVersion = Number(res.json.version || ui.cloudVersion + 1);
        setSyncStatus('雲端紀錄已即時同步');
      } else if (res.status === 401 || res.status === 403) {
        stopCloudRealtime();
        sessionStorage.removeItem(CLOUD_PWD_SESSION_KEY);
        showAuthGate();
      } else {
        setSyncStatus('雲端同步失敗，請稍後重試', true);
      }
    } catch {
      setSyncStatus('網路中斷，暫無法同步雲端', true);
    } finally {
      ui.cloudSaving = false;
    }
    return;
  }

  if (ui.serverMode) {
    try {
      const payload = replaceAll ? { ...board, _replaceAll: true } : board;
      const res = await fetch('/api/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setSyncStatus('本機伺服器已同步');
      } else {
        setSyncStatus('同步失敗，請檢查連線', true);
      }
    } catch {
      setSyncStatus('離線模式（暫存本機）', true);
    }
  } else {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(board));
    setSyncStatus('已儲存至本機瀏覽器');
  }
}

// ==========================================================================
// Analytics: Streaks, Unlocks & Monthly Totals
// ==========================================================================

function ensureStudentDay(dateStr, studentId) {
  if (!board.records[dateStr]) board.records[dateStr] = {};
  if (!board.records[dateStr][studentId]) {
    board.records[dateStr][studentId] = { exempt: false, items: [] };
  }
  return board.records[dateStr][studentId];
}

function getMonthlySchoolDays(year, monthIndex) {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  let count = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, monthIndex, d);
    const iso = formatDateISO(dt);
    if (iso > LAST_TERM_DATE) break;
    const dow = dt.getDay();
    if (dow !== 0 && dow !== 6 && !isNationalHoliday(iso)) count += 1;
  }
  return Math.max(1, count);
}

function getMonthlyStreakTiers(schoolDays) {
  const base = STREAK_TIERS.filter((t) => t.days < schoolDays);
  return [...base, { days: schoolDays, icon: '👑', name: '本月全勤冠軍' }];
}

function computeMonthStreakForStudent(studentId, year, monthIndex) {
  const prefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}-`;
  const schoolDays = getMonthlySchoolDays(year, monthIndex);
  const dates = Object.keys(board.records)
    .filter((d) => d.startsWith(prefix) && d <= LAST_TERM_DATE)
    .sort();

  const todayISO = getTodayISO();
  let monthDone = 0;
  let monthAssigned = 0;
  let running = 0;
  let best = 0;
  const scheduled = [];

  for (const d of dates) {
    if (isNationalHoliday(d)) continue;
    const rec = board.records[d]?.[studentId];
    if (!rec || rec.exempt) continue;
    const items = rec.items || [];
    if (!items.length) continue;

    const done = items.filter((i) => i.done).length;
    monthDone += done;
    monthAssigned += items.length;
    const isFull = done === items.length;
    scheduled.push({ date: d, isFull });

    if (isFull) {
      running = Math.min(schoolDays, running + 1);
      if (running > best) best = running;
    } else {
      running = 0;
    }
  }

  let current = 0;
  for (let i = scheduled.length - 1; i >= 0; i--) {
    const entry = scheduled[i];
    if (entry.isFull) {
      current = Math.min(schoolDays, current + 1);
    } else if (entry.date === todayISO && i === scheduled.length - 1) {
      continue;
    } else {
      break;
    }
  }

  if (current > best) best = current;
  return {
    schoolDays,
    monthDone,
    monthAssigned,
    currentStreak: current,
    bestStreak: best,
    fullMonthAchieved: best >= schoolDays,
  };
}

function computeStudentStats(studentId, refDateStr = ui.viewDate) {
  const [ry, rm] = (refDateStr || getMaxEditableDate()).split('-').map(Number);
  const viewMonth = computeMonthStreakForStudent(studentId, ry, rm - 1);

  // Across all recorded months: compute cumulative totals and best single-month streak for permanent decoration unlocks
  let totalDone = 0;
  let totalAssigned = 0;
  const monthKeys = new Set();
  for (const [d, dayMap] of Object.entries(board.records)) {
    if (d > LAST_TERM_DATE) continue;
    monthKeys.add(d.slice(0, 7));
    const rec = dayMap?.[studentId];
    if (!rec || rec.exempt) continue;
    const items = rec.items || [];
    totalAssigned += items.length;
    totalDone += items.filter((i) => i.done).length;
  }

  let bestMonthlyStreakEver = viewMonth.bestStreak;
  let everHitFullMonth = viewMonth.fullMonthAchieved;
  for (const mk of monthKeys) {
    const [y, m] = mk.split('-').map(Number);
    if (!y || !m) continue;
    const ms = computeMonthStreakForStudent(studentId, y, m - 1);
    if (ms.bestStreak > bestMonthlyStreakEver) bestMonthlyStreakEver = ms.bestStreak;
    if (ms.fullMonthAchieved) everHitFullMonth = true;
  }

  const avatarFrameReq = Math.min(20, viewMonth.schoolDays);
  const unlocks = {
    stamps: totalDone >= 20,
    textureAndStickers: bestMonthlyStreakEver >= 5,
    border: bestMonthlyStreakEver >= 10,
    avatarFrame: bestMonthlyStreakEver >= 20 || everHitFullMonth,
  };

  return {
    totalDone,
    totalAssigned,
    monthDone: viewMonth.monthDone,
    monthAssigned: viewMonth.monthAssigned,
    currentStreak: viewMonth.currentStreak,
    bestStreak: viewMonth.bestStreak,
    bestMonthlyStreakEver,
    schoolDays: viewMonth.schoolDays,
    avatarFrameReq,
    monthLabel: `${ry} 年 ${rm} 月`,
    tiers: getMonthlyStreakTiers(viewMonth.schoolDays),
    unlocks,
  };
}

function getTierForDays(days, tiers = STREAK_TIERS) {
  let earned = null;
  let next = tiers[0] || null;
  for (const t of tiers) {
    if (days >= t.days) {
      earned = t;
    } else {
      next = t;
      break;
    }
  }
  if (earned && tiers.length && earned.days === tiers[tiers.length - 1].days) {
    next = null;
  }
  return { earned, next };
}

function computeMonthlyClassTotal(year, monthIndex) {
  const prefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}-`;
  let done = 0;
  let total = 0;
  for (const [dateStr, dayMap] of Object.entries(board.records)) {
    if (!dateStr.startsWith(prefix)) continue;
    for (const stu of board.students) {
      const rec = dayMap?.[stu.id];
      if (!rec || rec.exempt) continue;
      for (const item of rec.items || []) {
        total += 1;
        if (item.done) done += 1;
      }
    }
  }
  return { done, total };
}

// ==========================================================================
// Rendering: Theme, Particles, Hero & Cover
// ==========================================================================

function applyThemeAndHero() {
  const s = board.settings;
  document.body.setAttribute('data-theme', s.theme || 'journal');

  const themeObj = THEMES.find((t) => t.id === s.theme) || THEMES[0];
  document.getElementById('heroTitle').textContent = s.boardTitle || '班級習慣打卡板';
  document.getElementById('heroSubtitle').textContent = s.subtitle || '五年級班級常規與習慣培養';
  document.getElementById('heroDateText').textContent = formatChineseDate(ui.viewDate);
  document.getElementById('heroThemeBadge').textContent = themeObj.label;

  // Sound toggle
  document.getElementById('soundIcon').textContent = s.soundEnabled ? '🔔' : '🔕';
  document.getElementById('soundText').textContent = s.soundEnabled ? '音效：開' : '音效：關';

  // Cover photo
  const hero = document.getElementById('boardHero');
  if (s.coverImage) {
    hero.classList.add('has-cover');
    hero.style.backgroundImage = `url("${s.coverImage}")`;
    hero.style.backgroundSize = s.coverZoom > 100 ? `${s.coverZoom}% auto` : 'cover';
    hero.style.backgroundPosition = `${s.coverX ?? 50}% ${s.coverY ?? 50}%`;
  } else {
    hero.classList.remove('has-cover');
    hero.style.backgroundImage = '';
    hero.style.backgroundSize = '';
    hero.style.backgroundPosition = '';
  }

  // Quick theme pills
  const strip = document.getElementById('quickThemeStrip');
  strip.innerHTML = THEMES.map(
    (t) => `<button type="button" class="theme-pill ${t.id === s.theme ? 'active' : ''}" data-theme-id="${t.id}">${t.label}</button>`
  ).join('');

  renderParticles();
}

function renderParticles() {
  const layer = document.getElementById('particleLayer');
  layer.innerHTML = '';
  if (!board.settings.particles) return;

  const themeObj = THEMES.find((t) => t.id === board.settings.theme);
  if (!themeObj || themeObj.particle === 'none') return;

  if (themeObj.particle === 'stars') {
    for (let i = 0; i < 24; i++) {
      const el = document.createElement('span');
      el.className = 'twinkle-star';
      el.textContent = i % 3 === 0 ? '✦' : '·';
      el.style.color = i % 2 === 0 ? '#fde68a' : '#bfdbfe';
      el.style.left = `${Math.random() * 98}vw`;
      el.style.top = `${Math.random() * 92}vh`;
      el.style.fontSize = `${10 + Math.random() * 10}px`;
      el.style.animationDuration = `${2.2 + Math.random() * 3}s`;
      el.style.animationDelay = `${Math.random() * 3}s`;
      layer.appendChild(el);
    }
    return;
  }

  const map = {
    snow: ['❄️', '❅', '•'],
    sakura: ['🌸', '❀'],
    bubbles: ['🫧', '○'],
    leaves: ['🍃', '🌿'],
    halloween: ['✨', '🦇', '🎃'],
  };
  const glyphs = map[themeObj.particle] || ['✨'];
  for (let i = 0; i < 14; i++) {
    const el = document.createElement('span');
    el.className = 'fall-particle';
    el.textContent = glyphs[i % glyphs.length];
    el.style.left = `${Math.random() * 96}vw`;
    el.style.fontSize = `${12 + Math.random() * 10}px`;
    el.style.animationDuration = `${8 + Math.random() * 9}s`;
    el.style.animationDelay = `${Math.random() * 7}s`;
    layer.appendChild(el);
  }
}

// ==========================================================================
// Rendering: Shared Class Growth Tree
// ==========================================================================

function renderGrowthTree() {
  const [vy, vm] = ui.viewDate.split('-').map(Number);
  const total = computeMonthlyClassTotal(vy, vm - 1).done;

  document.getElementById('treeMonthLabel').textContent = `${vm}月`;
  document.getElementById('treeMonthlyTotal').textContent = total;

  // Determine Tree Level (Lv.1 ~ Lv.8)
  let curLvl = TREE_LEVELS[0];
  let nextLvl = TREE_LEVELS[1] || null;
  for (let i = 0; i < TREE_LEVELS.length; i++) {
    if (total >= TREE_LEVELS[i].min) {
      curLvl = TREE_LEVELS[i];
      nextLvl = TREE_LEVELS[i + 1] || null;
    } else {
      break;
    }
  }
  const stage = curLvl.level;
  document.getElementById('treeStageBadge').textContent = `Lv.${curLvl.level} ${curLvl.icon} ${curLvl.name}`;

  const lvlPct = nextLvl
    ? Math.max(0, Math.min(100, Math.round(((total - curLvl.min) / (nextLvl.min - curLvl.min)) * 100)))
    : 100;
  document.getElementById('treeLevelFill').style.width = `${lvlPct}%`;
  document.getElementById('treeLevelNextText').textContent = nextLvl
    ? `距 Lv.${nextLvl.level} 還差 ${nextLvl.min - total} 次`
    : '👑 已達最高等級 Lv.12！';

  const nextAcc = TREE_ACCESSORIES.find((a) => total < a.threshold);
  document.getElementById('treeNextHint').textContent = nextAcc
    ? `下一個配件：${nextAcc.icon} ${nextAcc.name}（還差 ${nextAcc.threshold - total} 次）`
    : '🎉 本月 15 款班級樹配件已全部解鎖！';

  const theme = board.settings.theme;
  const isNight = theme === 'starry' || theme === 'halloween';

  const palettes = {
    sakura:    { deep: '#d9578c', main: '#f48fb1', light: '#ffc1d6', hi: '#ffe4ee', halo: '#fbcfe8', hillA: '#a3cf96', hillB: '#7cb570', blossomA: '#ffffff', blossomB: '#fce7f3' },
    christmas: { deep: '#14532d', main: '#1e7444', light: '#349961', hi: '#6cc08e', halo: '#bae6fd', hillA: '#dbeafe', hillB: '#bfdbfe', blossomA: '#ef4444', blossomB: '#fde047' },
    starry:    { deep: '#164e63', main: '#0f766e', light: '#2dd4bf', hi: '#99f6e4', halo: '#38bdf8', hillA: '#1e3a5f', hillB: '#162c4a', blossomA: '#fef08a', blossomB: '#bae6fd' },
    halloween: { deep: '#4c1d95', main: '#6d28d9', light: '#9333ea', hi: '#c084fc', halo: '#fb923c', hillA: '#3b2459', hillB: '#2a1842', blossomA: '#fdba74', blossomB: '#fef08a' },
    ocean:     { deep: '#166534', main: '#22a06b', light: '#4ade80', hi: '#86efac', halo: '#bae6fd', hillA: '#9ed9a5', hillB: '#76bf82', blossomA: '#fef08a', blossomB: '#bae6fd' },
    forest:    { deep: '#1b5e3c', main: '#2e8b57', light: '#52b778', hi: '#8cd9a4', halo: '#d9f99d', hillA: '#94c989', hillB: '#6da865', blossomA: '#fef08a', blossomB: '#fed7aa' },
    journal:   { deep: '#246642', main: '#388e5c', light: '#5fb67d', hi: '#97d8a8', halo: '#fde68a', hillA: '#a6cf91', hillB: '#7fb06b', blossomA: '#fef08a', blossomB: '#fda4af' },
  };
  const pal = palettes[theme] || palettes.journal;

  // Helper to draw a dainty 5-petal blossom
  const drawBlossom = (cx, cy, r, fill, center = '#fbbf24') => `
    <g transform="translate(${cx} ${cy})">
      <circle cx="0" cy="${-r}" r="${r * 0.72}" fill="${fill}"/>
      <circle cx="${r * 0.95}" cy="${-r * 0.31}" r="${r * 0.72}" fill="${fill}"/>
      <circle cx="${r * 0.59}" cy="${r * 0.81}" r="${r * 0.72}" fill="${fill}"/>
      <circle cx="${-r * 0.59}" cy="${r * 0.81}" r="${r * 0.72}" fill="${fill}"/>
      <circle cx="${-r * 0.95}" cy="${-r * 0.31}" r="${r * 0.72}" fill="${fill}"/>
      <circle cx="0" cy="0" r="${r * 0.52}" fill="${center}"/>
    </g>
  `;

  // Sky / Ambient scene backdrop (320 x 300 taller canvas so tree grows skyward)
  const skyBackdrop = isNight
    ? `
      <circle cx="160" cy="130" r="118" fill="url(#treeHaloGrad)" opacity="0.55"/>
      <path d="M54 34 A14 14 0 1 0 70 50 A11 11 0 1 1 54 34 Z" fill="#fef08a" opacity="0.9"/>
      <circle cx="256" cy="36" r="2" fill="#fef08a" opacity="0.85"/>
      <circle cx="276" cy="64" r="1.4" fill="#e0f2fe" opacity="0.75"/>
      <circle cx="40" cy="78" r="1.5" fill="#fef08a" opacity="0.7"/>
      <circle cx="232" cy="24" r="1.3" fill="#bae6fd" opacity="0.7"/>
      <circle cx="96" cy="28" r="1.4" fill="#fef08a" opacity="0.65"/>
    `
    : `
      <circle cx="160" cy="128" r="122" fill="url(#treeHaloGrad)" opacity="0.62"/>
      <g opacity="0.52" fill="#ffffff">
        <path d="M32 54 Q36 44 46 46 Q53 38 63 45 Q72 45 72 54 Z"/>
        <path d="M244 62 Q247 54 256 56 Q262 49 271 55 Q279 55 279 62 Z"/>
        <path d="M124 30 Q127 24 134 25 Q139 20 146 25 Q152 25 152 30 Z" opacity="0.7"/>
      </g>
    `;

  // Progressive vertical growth across Lv.1 ~ Lv.12 (ground sits at y = 264)
  let trunkSvg = '';
  let canopySvg = '';
  let canopyShiftY = 46;
  let hollowY = 228;
  let starY = 58;

  if (stage === 1) {
    // Lv.1: Tiny sprouting seed/acorn on the meadow (~68px tall)
    canopyShiftY = 66;
    hollowY = 246;
    starY = 178;
    trunkSvg = `
      <ellipse cx="160" cy="258" rx="18" ry="6" fill="#7c5234" opacity="0.45"/>
      <ellipse cx="160" cy="254" rx="11" ry="8" fill="url(#trunkGrad)"/>
      <path d="M160 250 Q158 228 160 210" stroke="#4d8b31" stroke-width="5.5" stroke-linecap="round" fill="none"/>
      <path d="M160 224 Q165 216 171 212" stroke="#65a30d" stroke-width="2.5" stroke-linecap="round" fill="none"/>
    `;
    canopySvg = `
      <g>
        <path d="M159 214 C142 210 128 198 132 186 C144 186 156 198 159 214 Z" fill="${pal.light}"/>
        <path d="M158 212 Q146 201 137 191" stroke="${pal.deep}" stroke-width="1.4" fill="none" opacity="0.55"/>
        <path d="M161 212 C178 206 192 194 187 182 C174 183 164 196 161 212 Z" fill="${pal.main}"/>
        <path d="M162 210 Q173 199 182 188" stroke="${pal.deep}" stroke-width="1.4" fill="none" opacity="0.55"/>
        <circle cx="144" cy="195" r="2.2" fill="#ffffff" opacity="0.65"/>
      </g>
    `;
  } else if (stage === 2) {
    // Lv.2: Graceful young sapling (~116px tall)
    canopyShiftY = 48;
    hollowY = 232;
    starY = 114;
    trunkSvg = `
      <path d="M148 262 Q155 234 155 186 L166 186 Q166 234 174 262 Q161 265 148 262 Z" fill="url(#trunkGrad)"/>
      <path d="M157 214 Q142 202 130 192" stroke="#7c5234" stroke-width="5" stroke-linecap="round" fill="none"/>
      <path d="M164 204 Q178 194 190 184" stroke="#7c5234" stroke-width="5" stroke-linecap="round" fill="none"/>
      <path d="M159 242 Q161 222 160 202" stroke="#b07c52" stroke-width="1.8" stroke-linecap="round" opacity="0.45" fill="none"/>
    `;
    canopySvg = `
      <g>
        <circle cx="128" cy="182" r="26" fill="${pal.deep}"/>
        <circle cx="192" cy="178" r="25" fill="${pal.deep}"/>
        <circle cx="160" cy="160" r="38" fill="${pal.main}"/>
        <circle cx="136" cy="172" r="24" fill="${pal.light}"/>
        <circle cx="182" cy="170" r="23" fill="${pal.light}"/>
        <circle cx="156" cy="146" r="22" fill="${pal.hi}" opacity="0.48"/>
        <circle cx="148" cy="156" r="14" fill="${pal.hi}" opacity="0.28"/>
      </g>
    `;
  } else {
    // Lv.3 ~ Lv.12: Progressively taller trunk & rising canopy!
    // extraH grows smoothly from 0px (Lv.3) up to +50px (Lv.12), plus a towering upper crown spire at Lv.8+
    const heightMap = [0, 0, 0, 0, 6, 12, 18, 24, 30, 35, 40, 45, 50];
    const extraH = heightMap[Math.min(stage, 12)] || 0;
    const dy = 46 - extraH; // canopy vertical offset: +46 at Lv.3 -> -4 at Lv.12
    const trunkTopY = 178 - extraH;
    const boughBaseY = 202 - extraH;
    const trunkHalf = stage >= 10 ? 15 : stage >= 8 ? 14 : 13;
    const rootSpread = stage >= 10 ? 32 : stage >= 8 ? 29 : 26;
    const sc =
      stage === 3 ? 0.91
      : stage === 4 ? 0.95
      : stage <= 6 ? 0.99
      : stage <= 8 ? 1.02
      : stage <= 10 ? 1.04
      : 1.06;

    canopyShiftY = dy;
    hollowY = Math.round(228 - extraH * 0.45);
    starY = stage >= 8 ? Math.max(20, 32 + dy) : Math.max(24, 42 + dy);

    // Extra lower side twig for tall giant trunks (Lv.8+)
    const lowerSideBranch = stage >= 8
      ? `
        <path d="M${160 - trunkHalf + 2} ${hollowY + 6} Q${136} ${hollowY - 6} ${124} ${hollowY - 12}"
              stroke="#6f4425" stroke-width="5.5" stroke-linecap="round" fill="none"/>
        <ellipse cx="121" cy="${hollowY - 15}" rx="12" ry="8" fill="${pal.main}"/>
        <ellipse cx="118" cy="${hollowY - 17}" rx="7" ry="4.5" fill="${pal.light}"/>
      `
      : '';

    trunkSvg = `
      <path d="M${160 - rootSpread} 264
               C${160 - trunkHalf - 5} 252 ${160 - trunkHalf + 1} ${228 - extraH * 0.4} ${160 - trunkHalf} ${trunkTopY}
               L${160 + trunkHalf} ${trunkTopY}
               C${160 + trunkHalf - 1} ${228 - extraH * 0.4} ${160 + trunkHalf + 5} 252 ${160 + rootSpread} 264
               C${160 + rootSpread - 11} 266 170 263 164 260
               C158 265 146 267 ${160 - rootSpread} 264 Z"
            fill="url(#trunkGrad)"/>
      <!-- Left & Right Boughs rising with tree height -->
      <path d="M150 ${boughBaseY} Q128 ${boughBaseY - 14} 108 ${boughBaseY - 32}" stroke="#6f4425" stroke-width="10" stroke-linecap="round" fill="none"/>
      <path d="M169 ${boughBaseY - 8} Q194 ${boughBaseY - 20} 216 ${boughBaseY - 34}" stroke="#6f4425" stroke-width="9.5" stroke-linecap="round" fill="none"/>
      <path d="M160 ${boughBaseY - 12} Q158 ${boughBaseY - 34} 152 ${boughBaseY - 50}" stroke="#6f4425" stroke-width="7" stroke-linecap="round" fill="none"/>
      ${lowerSideBranch}
      <!-- Bark Highlights & Cozy Tree Hollow -->
      <path d="M153 250 Q155 ${224 - extraH * 0.35} 154 ${trunkTopY + 18}" stroke="#b9875d" stroke-width="2" stroke-linecap="round" opacity="0.45" fill="none"/>
      <path d="M166 252 Q165 ${228 - extraH * 0.35} 167 ${trunkTopY + 24}" stroke="#472814" stroke-width="1.8" stroke-linecap="round" opacity="0.35" fill="none"/>
      <ellipse cx="160" cy="${hollowY}" rx="7" ry="9.5" fill="#3f2312"/>
      <ellipse cx="159.5" cy="${hollowY}" rx="5" ry="7.2" fill="#261409"/>
      <path d="M165.5 ${hollowY - 5} Q168.5 ${hollowY} 165.5 ${hollowY + 6}" stroke="#b9875d" stroke-width="1.4" fill="none" opacity="0.5"/>
    `;

    // Lv.4+ Blossoms
    const blossomsSvg = stage >= 4
      ? `
        ${drawBlossom(118, 98,  4.2, pal.blossomA)}
        ${drawBlossom(196, 86,  4.5, pal.blossomB)}
        ${drawBlossom(162, 114, 3.8, pal.blossomA)}
        ${drawBlossom(104, 126, 3.8, pal.blossomB)}
        ${drawBlossom(214, 118, 4.2, pal.blossomA)}
        ${drawBlossom(150, 74,  4.0, pal.blossomB)}
        ${stage >= 8 ? drawBlossom(160, 52, 4.2, pal.blossomA) : ''}
      `
      : '';

    // Lv.5+ Lucky Golden-Red Fruits
    const drawFruit = (cx, cy, color = '#ef4444') => `
      <g transform="translate(${cx} ${cy})">
        <path d="M0 -5 Q2 -8 4 -7" stroke="#15803d" stroke-width="1.4" stroke-linecap="round" fill="none"/>
        <circle cx="0" cy="0" r="5" fill="${color}"/>
        <circle cx="-1.6" cy="-1.6" r="1.5" fill="#ffffff" opacity="0.55"/>
      </g>
    `;
    const fruitsSvg = stage >= 5
      ? `
        ${drawFruit(130, 112, '#f43f5e')}
        ${drawFruit(184, 108, '#fbbf24')}
        ${drawFruit(152, 92,  '#f43f5e')}
        ${drawFruit(202, 126, '#fb923c')}
        ${drawFruit(114, 118, '#fbbf24')}
      `
      : '';

    // Lv.6+ Starlight Spirit Halo & Sparkles
    const starlightAura = stage >= 6
      ? `
        <circle cx="160" cy="96" r="88" fill="none" stroke="#fde047" stroke-width="1.6" stroke-dasharray="4 6" opacity="0.5" class="tree-glow"/>
        <g fill="#fef08a" class="tree-glow">
          <path d="M84 68 L86 73 L91 75 L86 77 L84 82 L82 77 L77 75 L82 73 Z"/>
          <path d="M236 62 L237.8 66.5 L242 68 L237.8 69.5 L236 74 L234.2 69.5 L230 68 L234.2 66.5 Z"/>
          <circle cx="102" cy="54" r="2.2"/>
          <circle cx="222" cy="96" r="2"/>
        </g>
      `
      : '';

    // Lv.7+ Pastel Rainbow Arch Behind Canopy (rides upward with canopy)
    const rainbowArch = stage >= 7
      ? `
        <g transform="translate(0 ${dy})" opacity="0.55" fill="none" stroke-linecap="round">
          <path d="M44 150 A116 116 0 0 1 276 150" stroke="#fb7185" stroke-width="5"/>
          <path d="M49 150 A111 111 0 0 1 271 150" stroke="#fbbf24" stroke-width="5"/>
          <path d="M54 150 A106 106 0 0 1 266 150" stroke="#4ade80" stroke-width="5"/>
          <path d="M59 150 A101 101 0 0 1 261 150" stroke="#38bdf8" stroke-width="5"/>
          <path d="M64 150 A96 96 0 0 1 256 150"  stroke="#a78bfa" stroke-width="5"/>
        </g>
      `
      : '';

    // Lv.8+ Forest Giant: Taller Upper Crown Spire + Graceful Hanging Ivy Vines
    const upperCrownTier = stage >= 8
      ? `
        <circle cx="136" cy="64" r="24" fill="${pal.deep}"/>
        <circle cx="184" cy="64" r="24" fill="${pal.deep}"/>
        <circle cx="160" cy="54" r="30" fill="${pal.main}"/>
        <circle cx="144" cy="58" r="20" fill="${pal.light}"/>
        <circle cx="176" cy="58" r="19" fill="${pal.light}"/>
        <ellipse cx="156" cy="42" rx="15" ry="9" fill="${pal.hi}" opacity="0.52"/>
        <!-- Hanging sunlit vines -->
        <path d="M96 140 Q94 156 97 170 M103 144 Q101 154 103 163 M224 138 Q226 155 223 169"
              stroke="${pal.light}" stroke-width="2" stroke-linecap="round" fill="none" opacity="0.85"/>
        <circle cx="96" cy="152" r="2.6" fill="${pal.light}"/>
        <circle cx="97" cy="166" r="2.2" fill="${pal.hi}"/>
        <circle cx="224" cy="150" r="2.6" fill="${pal.light}"/>
        <circle cx="223" cy="164" r="2.2" fill="${pal.hi}"/>
      `
      : '';

    // Lv.9+ Cloud-Piercing Giant: Soft Fluffy Clouds Drifting Around Mid-Height
    const cloudBelt = stage >= 9
      ? `
        <g transform="translate(0 ${dy})" opacity="0.82" fill="#ffffff">
          <g class="tree-float" style="animation-delay:0.4s;">
            <path d="M22 162 Q28 148 42 151 Q51 141 64 149 Q75 148 79 162 Z"/>
            <path d="M242 154 Q248 141 262 144 Q271 135 284 143 Q295 142 299 154 Z"/>
          </g>
        </g>
      `
      : '';

    // Lv.10+ Crystal Star Crown: Glowing Floating Diamond Crystals Around Crown
    const drawCrystal = (cx, cy, c1, c2, scale = 1) => `
      <g transform="translate(${cx} ${cy}) scale(${scale})">
        <g class="tree-glow">
          <polygon points="0,-10 6,0 0,10 -6,0" fill="${c1}" stroke="#ffffff" stroke-width="0.9"/>
          <polygon points="0,-10 6,0 0,2" fill="${c2}" opacity="0.7"/>
        </g>
      </g>
    `;
    const crystalAccents = stage >= 10
      ? `
        ${drawCrystal(82,  92,  '#67e8f9', '#e0f2fe', 0.95)}
        ${drawCrystal(238, 86,  '#c4b5fd', '#f5f3ff', 0.95)}
        ${drawCrystal(106, 48,  '#f9a8d4', '#fdf2f8', 0.8)}
        ${drawCrystal(214, 48,  '#67e8f9', '#ecfeff', 0.8)}
      `
      : '';

    // Lv.11+ Galaxy Guardian Tree: Tilted Glowing Starlight Orbit Ring
    const galaxyOrbit = stage >= 11
      ? `
        <g transform="rotate(-14 160 88)">
          <ellipse cx="160" cy="88" rx="108" ry="30" fill="none" stroke="url(#galaxyRingGrad)" stroke-width="2.6" stroke-dasharray="10 6" opacity="0.72" class="tree-glow"/>
          <circle cx="56"  cy="94" r="3.4" fill="#fef08a" class="tree-glow"/>
          <circle cx="264" cy="82" r="3.2" fill="#7dd3fc" class="tree-glow"/>
          <circle cx="212" cy="114" r="2.4" fill="#f9a8d4" class="tree-glow"/>
        </g>
      `
      : '';

    // Lv.12 Legendary World Tree: Double Celestial Golden Halo & Crown Sparkles
    const worldTreeRing = stage >= 12
      ? `
        <circle cx="160" cy="86" r="102" fill="none" stroke="#fde047" stroke-width="1.8" stroke-dasharray="3 6" opacity="0.68" class="tree-glow"/>
        <circle cx="160" cy="86" r="92"  fill="none" stroke="#38bdf8" stroke-width="1.5" stroke-dasharray="2 7" opacity="0.6" class="tree-glow"/>
        <circle cx="160" cy="86" r="78"  fill="url(#treeHaloGrad)" opacity="0.52"/>
        <g fill="#fde047" class="tree-glow">
          <path d="M114 26 L115.8 30.5 L120 32 L115.8 33.5 L114 38 L112.2 33.5 L108 32 L112.2 30.5 Z"/>
          <path d="M206 26 L207.8 30.5 L212 32 L207.8 33.5 L206 38 L204.2 33.5 L200 32 L204.2 30.5 Z"/>
        </g>
      `
      : '';

    const snowCaps = theme === 'christmas'
      ? `
        <path d="M126 ${stage >= 8 ? 40 : 56} Q160 ${stage >= 8 ? 24 : 40} 194 ${stage >= 8 ? 40 : 56} Q182 ${stage >= 8 ? 48 : 64} 160 ${stage >= 8 ? 42 : 58} Q138 ${stage >= 8 ? 48 : 64} 126 ${stage >= 8 ? 40 : 56} Z" fill="#ffffff" opacity="0.88"/>
        <path d="M84 102 Q104 90 124 102 Q112 108 84 102 Z" fill="#ffffff" opacity="0.78"/>
        <path d="M196 100 Q216 88 236 100 Q222 106 196 100 Z" fill="#ffffff" opacity="0.78"/>
      `
      : '';

    canopySvg = `
      ${rainbowArch}
      ${cloudBelt}
      <g transform="translate(0 ${dy})">
        <g transform="translate(160 112) scale(${sc}) translate(-160 -112)">
          ${worldTreeRing}
          ${galaxyOrbit}
          ${starlightAura}
          <!-- Deep Back Shadow Foliage -->
          <circle cx="106" cy="124" r="36" fill="${pal.deep}"/>
          <circle cx="214" cy="122" r="36" fill="${pal.deep}"/>
          <circle cx="160" cy="130" r="42" fill="${pal.deep}"/>
          <circle cx="122" cy="88"  r="34" fill="${pal.deep}"/>
          <circle cx="198" cy="88"  r="34" fill="${pal.deep}"/>

          <!-- Main Lush Canopy -->
          <circle cx="110" cy="116" r="34" fill="${pal.main}"/>
          <circle cx="210" cy="115" r="34" fill="${pal.main}"/>
          <circle cx="160" cy="88"  r="46" fill="${pal.main}"/>
          <circle cx="130" cy="100" r="34" fill="${pal.main}"/>
          <circle cx="190" cy="100" r="34" fill="${pal.main}"/>
          <circle cx="160" cy="118" r="38" fill="${pal.main}"/>

          <!-- Sunlit Upper Leaf Clusters -->
          <circle cx="136" cy="86"  r="26" fill="${pal.light}"/>
          <circle cx="182" cy="84"  r="24" fill="${pal.light}"/>
          <circle cx="112" cy="108" r="22" fill="${pal.light}"/>
          <circle cx="204" cy="106" r="21" fill="${pal.light}"/>
          <circle cx="158" cy="104" r="24" fill="${pal.light}"/>

          <!-- Delicate Sun Highlights -->
          <ellipse cx="144" cy="70" rx="20" ry="12" fill="${pal.hi}" opacity="0.45"/>
          <ellipse cx="186" cy="76" rx="14" ry="9"  fill="${pal.hi}" opacity="0.36"/>
          <ellipse cx="116" cy="98" rx="12" ry="8"  fill="${pal.hi}" opacity="0.3"/>

          ${upperCrownTier}
          ${snowCaps}
          ${blossomsSvg}
          ${fruitsSvg}
          ${crystalAccents}
        </g>
      </g>
    `;
  }

  const accState = board.settings.treeAccessories || {};
  const isOn = (id, threshold) => total >= threshold && accState[id] !== false;

  let accSvg = '';

  // 1. 60次: 🌼 樹下幸運小花叢 (Illustrated Meadow Flowers)
  if (isOn('flowers', 60)) {
    accSvg += `
      <g>
        <path d="M56 266 Q54 254 58 246 M72 268 Q74 258 70 250 M248 266 Q246 255 250 246 M264 266 Q267 257 263 250"
              stroke="#4d8b31" stroke-width="2" stroke-linecap="round" fill="none"/>
        ${drawBlossom(58, 244, 4.6, '#ffffff', '#facc15')}
        ${drawBlossom(70, 250, 3.8, '#fbcfe8', '#f59e0b')}
        ${drawBlossom(250, 244, 4.5, '#fef08a', '#f97316')}
        ${drawBlossom(263, 250, 3.8, '#ffffff', '#facc15')}
      </g>
    `;
  }

  // 2. 120次: 🐦 森林知更鳥窩 (Woven Twig Nest + Cute Illustrated Robin)
  if (isOn('bird', 120)) {
    accSvg += `
      <g transform="translate(198, ${128 + canopyShiftY})">
        <!-- Twig Nest -->
        <path d="M-15 6 Q0 16 15 6 L12 13 Q0 19 -12 13 Z" fill="#92400e"/>
        <ellipse cx="0" cy="6" rx="15" ry="5" fill="#78350f"/>
        <path d="M-12 9 Q0 14 12 9 M-9 12 Q0 16 9 12" stroke="#b45309" stroke-width="1.3" fill="none"/>
        <!-- Plump Little Robin -->
        <ellipse cx="1" cy="0" rx="8.5" ry="7.2" fill="#3b82f6"/>
        <path d="M-5 1 Q0 8 6 2 Q3 6 -3 5 Z" fill="#fb923c"/>
        <circle cx="-4" cy="-3.5" r="5" fill="#2563eb"/>
        <circle cx="-5.5" cy="-4.5" r="1.4" fill="#ffffff"/>
        <circle cx="-5.8" cy="-4.5" r="0.7" fill="#0f172a"/>
        <polygon points="-9,-3.5 -13,-2.5 -9,-1" fill="#f59e0b"/>
        <path d="M2 -2 Q9 -3 11 2 Q6 3 2 1 Z" fill="#1d4ed8"/>
      </g>
    `;
  }

  // 3. 180次: 🏮 溫暖小燈串 (Warm Glowing Fairy Light Garland)
  if (isOn('lights', 180)) {
    const bulbs = [
      { x: 112, y: 122, c: '#fde047' },
      { x: 130, y: 131, c: '#fb7185' },
      { x: 149, y: 136, c: '#38bdf8' },
      { x: 169, y: 136, c: '#fde047' },
      { x: 188, y: 131, c: '#4ade80' },
      { x: 206, y: 122, c: '#fb923c' },
    ];
    accSvg += `
      <g transform="translate(0, ${canopyShiftY})">
        <path d="M98 112 Q160 152 222 110" fill="none" stroke="#fef3c7" stroke-width="1.6" opacity="0.85"/>
        ${bulbs
          .map(
            (b) => `
              <g class="tree-glow">
                <circle cx="${b.x}" cy="${b.y}" r="8" fill="${b.c}" opacity="0.28"/>
                <circle cx="${b.x}" cy="${b.y}" r="4.2" fill="${b.c}" stroke="#ffffff" stroke-width="0.9"/>
              </g>
            `
          )
          .join('')}
      </g>
    `;
  }

  // 4. 240次: 🐱 樹下看書的小橘貓 (Custom Illustrated Orange Tabby Reading a Book)
  if (isOn('cat', 240)) {
    accSvg += `
      <g transform="translate(104, 246)">
        <!-- Shadow -->
        <ellipse cx="4" cy="14" rx="22" ry="4.5" fill="#1f3b1e" opacity="0.22"/>
        <!-- Curled Tail -->
        <path d="M-12 10 Q-23 6 -20 -2 Q-17 -6 -13 -2" stroke="#f59e0b" stroke-width="4.2" stroke-linecap="round" fill="none"/>
        <!-- Body -->
        <ellipse cx="-2" cy="5" rx="12" ry="10" fill="#f59e0b"/>
        <ellipse cx="0" cy="7" rx="7" ry="6.5" fill="#fffbeb"/>
        <!-- Head & Ears -->
        <polygon points="-11,-7 -9,-18 -2,-11" fill="#f59e0b"/>
        <polygon points="7,-7 5,-18 -2,-11" fill="#f59e0b"/>
        <polygon points="-9,-9 -8,-15 -4,-11" fill="#fed7aa"/>
        <polygon points="5,-9 4,-15 0,-11" fill="#fed7aa"/>
        <ellipse cx="-2" cy="-6" rx="11" ry="9" fill="#f59e0b"/>
        <ellipse cx="-2" cy="-3" rx="6" ry="4.5" fill="#fffbeb"/>
        <!-- Forehead Tabby Stripes -->
        <path d="M-5 -13 L-4 -10 M-2 -14 L-2 -10 M1 -13 L0 -10" stroke="#b45309" stroke-width="1.3" stroke-linecap="round"/>
        <!-- Happy Reading Eyes & Nose -->
        <path d="M-7 -6 Q-5.5 -8 -4 -6" stroke="#1f2937" stroke-width="1.4" stroke-linecap="round" fill="none"/>
        <path d="M0 -6 Q1.5 -8 3 -6" stroke="#1f2937" stroke-width="1.4" stroke-linecap="round" fill="none"/>
        <polygon points="-3,-3 -1,-3 -2,-1.5" fill="#fb7185"/>
        <!-- Open Picture Book -->
        <g transform="translate(11, 5)">
          <path d="M-9 7 L0 9 L9 7 L11 0 L0 2 L-11 0 Z" fill="#fffdf7" stroke="#94a3b8" stroke-width="1"/>
          <line x1="0" y1="2" x2="0" y2="9" stroke="#cbd5e1" stroke-width="1"/>
          <line x1="-7" y1="3" x2="-2" y2="4" stroke="#60a5fa" stroke-width="1"/>
          <line x1="2" y1="4" x2="7" y2="3" stroke="#f472b6" stroke-width="1"/>
        </g>
        <!-- Tiny Paws on Book -->
        <ellipse cx="4" cy="9" rx="3" ry="2.2" fill="#fffbeb"/>
      </g>
    `;
  }

  // 5. 300次: 🎀 彩虹祈願風鈴 (Swaying Glass Furin Wind Chime + Ribbon)
  if (isOn('chime', 300)) {
    accSvg += `
      <g transform="translate(222, ${138 + canopyShiftY})">
        <g class="tree-sway">
          <line x1="0" y1="0" x2="0" y2="10" stroke="#d97706" stroke-width="1.5"/>
          <!-- Pastel Bow -->
          <path d="M0 9 L-7 5 L-6 12 Z M0 9 L7 5 L6 12 Z" fill="#f472b6"/>
          <circle cx="0" cy="9" r="2.2" fill="#db2777"/>
          <!-- Translucent Glass Bell -->
          <path d="M-9 22 C-9 12 9 12 9 22 C9 26 6 27 0 27 C-6 27 -9 26 -9 22 Z" fill="#bae6fd" opacity="0.88" stroke="#38bdf8" stroke-width="1.2"/>
          <path d="M-5 16 Q-2 14 1 16" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" fill="none" opacity="0.85"/>
          <!-- Wish Strip (Tanzaku) -->
          <line x1="0" y1="26" x2="0" y2="31" stroke="#f59e0b" stroke-width="1.1"/>
          <rect x="-4.5" y="31" width="9" height="19" rx="2" fill="url(#rainbowStrip)" stroke="#ffffff" stroke-width="0.9"/>
        </g>
      </g>
    `;
  }

  // 6. 360次: 🦋 飛舞小蝴蝶 (Pair of Illustrated Fluttering Butterflies)
  if (isOn('butterfly', 360)) {
    accSvg += `
      <g transform="translate(74, ${84 + canopyShiftY})">
        <g class="tree-flutter">
          <ellipse cx="-6" cy="-3" rx="6.5" ry="4.5" transform="rotate(-24 -6 -3)" fill="#38bdf8"/>
          <ellipse cx="6"  cy="-3" rx="6.5" ry="4.5" transform="rotate(24 6 -3)"  fill="#38bdf8"/>
          <ellipse cx="-4.5" cy="3.5" rx="4.5" ry="3.2" transform="rotate(20 -4.5 3.5)" fill="#7dd3fc"/>
          <ellipse cx="4.5"  cy="3.5" rx="4.5" ry="3.2" transform="rotate(-20 4.5 3.5)" fill="#7dd3fc"/>
          <ellipse cx="0" cy="0" rx="1.4" ry="5.5" fill="#1e293b"/>
        </g>
      </g>
      <g transform="translate(244, ${74 + canopyShiftY}) scale(0.88)">
        <g class="tree-flutter" style="animation-delay:1.1s;">
          <ellipse cx="-6" cy="-3" rx="6.5" ry="4.5" transform="rotate(-24 -6 -3)" fill="#fbbf24"/>
          <ellipse cx="6"  cy="-3" rx="6.5" ry="4.5" transform="rotate(24 6 -3)"  fill="#fbbf24"/>
          <ellipse cx="-4.5" cy="3.5" rx="4.5" ry="3.2" transform="rotate(20 -4.5 3.5)" fill="#fde68a"/>
          <ellipse cx="4.5"  cy="3.5" rx="4.5" ry="3.2" transform="rotate(-20 4.5 3.5)" fill="#fde68a"/>
          <ellipse cx="0" cy="0" rx="1.4" ry="5.5" fill="#78350f"/>
        </g>
      </g>
    `;
  }

  // 7. 420次: 🍄 奇幻蘑菇小屋 (Storybook Red-Cap Fairy Mushroom Cottage)
  if (isOn('mushroom', 420)) {
    accSvg += `
      <g transform="translate(218, 246)">
        <ellipse cx="0" cy="14" rx="19" ry="4.5" fill="#1f3b1e" opacity="0.22"/>
        <!-- Cream Cottage Stem -->
        <path d="M-11 13 Q-12 2 -8 -5 L8 -5 Q12 2 11 13 Z" fill="#fef3c7" stroke="#d6b888" stroke-width="1"/>
        <!-- Tiny Arched Wooden Door & Glowing Window -->
        <path d="M-4 13 L-4 4 A4 4 0 0 1 4 4 L4 13 Z" fill="#92400e"/>
        <circle cx="2" cy="8.5" r="0.9" fill="#fde047"/>
        <circle cx="-6.5" cy="1.5" r="2.6" fill="#fef08a" stroke="#92400e" stroke-width="0.9"/>
        <!-- Spotted Red Mushroom Roof -->
        <path d="M-18 -3 C-16 -20 16 -20 18 -3 C12 0 -12 0 -18 -3 Z" fill="#ef4444"/>
        <circle cx="-8" cy="-10" r="2.6" fill="#ffffff" opacity="0.9"/>
        <circle cx="4"  cy="-13" r="2.2" fill="#ffffff" opacity="0.9"/>
        <circle cx="10" cy="-7"  r="2.4" fill="#ffffff" opacity="0.9"/>
        <circle cx="-1" cy="-6"  r="1.7" fill="#ffffff" opacity="0.85"/>
        <!-- Baby Companion Mushroom -->
        <g transform="translate(20, 7)">
          <rect x="-2.2" y="0" width="4.4" height="6.5" rx="1.8" fill="#fef3c7"/>
          <path d="M-7 1 C-6 -7 6 -7 7 1 Z" fill="#f97316"/>
          <circle cx="-2" cy="-2.5" r="1.1" fill="#ffffff"/>
          <circle cx="2.5" cy="-1.5" r="1" fill="#ffffff"/>
        </g>
      </g>
    `;
  }

  // 8. 480次: ⭐ 樹頂金色許願星 (Radiant Golden Wishing Star Crown, rises with tree peak)
  if (isOn('topstar', 480)) {
    accSvg += `
      <g transform="translate(160, ${starY})">
        <g class="tree-glow">
          <circle cx="0" cy="0" r="21" fill="#fde047" opacity="0.26"/>
          <circle cx="0" cy="0" r="13" fill="#fef08a" opacity="0.38"/>
          <polygon points="0,-14 3.8,-4.6 14,-4.2 6,2 8.8,12 0,6.2 -8.8,12 -6,2 -14,-4.2 -3.8,-4.6"
                   fill="url(#starGoldGrad)" stroke="#f59e0b" stroke-width="1.2" stroke-linejoin="round"/>
          <polygon points="0,-10 2.2,-3.4 9,-3 3.8,1.2 5.4,8 0,4.2" fill="#fffbeb" opacity="0.5"/>
          <path d="M-24 8 L-22.5 11.5 L-19 13 L-22.5 14.5 L-24 18 L-25.5 14.5 L-29 13 L-25.5 11.5 Z" fill="#fde047"/>
          <path d="M25 6 L26.2 9 L29 10.2 L26.2 11.4 L25 14.4 L23.8 11.4 L21 10.2 L23.8 9 Z" fill="#fef08a"/>
        </g>
      </g>
    `;
  }

  // 9. 540次: 🐿️ 抱松果的小松鼠 (Fluffy Red-Brown Squirrel Perched on Left Bough)
  if (isOn('squirrel', 540)) {
    accSvg += `
      <g transform="translate(122, ${134 + canopyShiftY})">
        <!-- Fluffy Curled Tail -->
        <path d="M-5 4 C-18 2 -20 -14 -9 -15 C-3 -15 -3 -7 -7 -6" fill="#c2591a"/>
        <path d="M-7 2 C-14 0 -15 -10 -9 -11" fill="#ea8a46" opacity="0.6"/>
        <!-- Plump Body & Cream Belly -->
        <ellipse cx="0" cy="2" rx="7.5" ry="6.5" fill="#d96b27"/>
        <ellipse cx="3" cy="3" rx="3.8" ry="4.5" fill="#fef3c7"/>
        <!-- Head & Ear -->
        <circle cx="3" cy="-5.5" r="5.2" fill="#d96b27"/>
        <ellipse cx="0.5" cy="-10.5" rx="2" ry="3" fill="#c2591a"/>
        <circle cx="5" cy="-6.2" r="1.3" fill="#1f2937"/>
        <circle cx="5.4" cy="-6.6" r="0.45" fill="#ffffff"/>
        <circle cx="8" cy="-4.5" r="1.1" fill="#78350f"/>
        <!-- Tiny Acorn in Paws -->
        <ellipse cx="9" cy="2" rx="3.2" ry="3.6" fill="#a16207"/>
        <path d="M5.6 0.2 Q9 -2.5 12.4 0.2 Z" fill="#713f12"/>
      </g>
    `;
  }

  // 10. 600次: 🪵 樹下木頭盪鞦韆 (Swaying Wooden Rope Swing Hanging from Left Branch)
  if (isOn('swing', 600)) {
    accSvg += `
      <g transform="translate(78, ${128 + canopyShiftY})">
        <g class="tree-sway" style="animation-delay:0.6s;">
          <line x1="-8" y1="0" x2="-9" y2="42" stroke="#d4a373" stroke-width="1.5"/>
          <line x1="8"  y1="0" x2="9"  y2="42" stroke="#d4a373" stroke-width="1.5"/>
          <rect x="-14" y="41" width="28" height="5.5" rx="2.5" fill="#9c6644" stroke="#7f4f24" stroke-width="1"/>
          <circle cx="-9" cy="42" r="1.3" fill="#fef3c7"/>
          <circle cx="9"  cy="42" r="1.3" fill="#fef3c7"/>
        </g>
      </g>
    `;
  }

  // 11. 660次: 🦉 樹洞裡的貓頭鷹 (Cozy Little Owl Peeking from Center Tree Hollow)
  if (isOn('owl', 660)) {
    accSvg += `
      <g transform="translate(160, ${hollowY + 1})">
        <ellipse cx="0" cy="1" rx="5.2" ry="6.2" fill="#8b5e3c"/>
        <ellipse cx="0" cy="3" rx="3.5" ry="3.8" fill="#fde68a"/>
        <!-- Ear Tufts -->
        <polygon points="-4.5,-4 -3,-7.5 -1,-4.5" fill="#6f4425"/>
        <polygon points="4.5,-4 3,-7.5 1,-4.5" fill="#6f4425"/>
        <!-- Big Round Owl Eyes -->
        <circle cx="-2.2" cy="-1.2" r="2.2" fill="#fef9c3"/>
        <circle cx="2.2"  cy="-1.2" r="2.2" fill="#fef9c3"/>
        <circle cx="-2.1" cy="-1.2" r="1.1" fill="#0f172a"/>
        <circle cx="2.1"  cy="-1.2" r="1.1" fill="#0f172a"/>
        <circle cx="-2.5" cy="-1.6" r="0.4" fill="#ffffff"/>
        <circle cx="1.7"  cy="-1.6" r="0.4" fill="#ffffff"/>
        <polygon points="-1.2,0.8 1.2,0.8 0,2.6" fill="#f59e0b"/>
      </g>
    `;
  }

  // 12. 720次: 🎇 漂浮祈願小天燈 (Warm Floating Wishing Sky Lanterns)
  if (isOn('lanterns', 720)) {
    const drawLantern = (x, y, scale, delay) => `
      <g transform="translate(${x}, ${y}) scale(${scale})">
        <g class="tree-float" style="animation-delay:${delay}s;">
          <circle cx="0" cy="2" r="14" fill="#fb923c" opacity="0.22"/>
          <path d="M-7 -9 Q0 -13 7 -9 L5.5 7 Q0 9.5 -5.5 7 Z" fill="url(#lanternGlow)" stroke="#ea580c" stroke-width="0.9"/>
          <ellipse cx="0" cy="7.5" rx="4.5" ry="1.8" fill="#fef08a"/>
          <circle cx="0" cy="5.5" r="2.2" fill="#ffffff" opacity="0.85"/>
        </g>
      </g>
    `;
    accSvg += drawLantern(40, 44, 0.9, 0) + drawLantern(280, 50, 0.84, 1.5);
  }

  // 13. 780次: 🎈 雲端彩色熱氣球 (Colorful Striped Hot-Air Balloon Floating High in the Sky)
  if (isOn('balloon', 780)) {
    accSvg += `
      <g transform="translate(54, 108)">
        <g class="tree-float" style="animation-delay:0.8s;">
          <!-- Balloon Envelope -->
          <path d="M0 -20 C13 -20 16 -6 10 5 C7 10 4 12 4 14 L-4 14 C-4 12 -7 10 -10 5 C-16 -6 -13 -20 0 -20 Z"
                fill="#fb7185" stroke="#be123c" stroke-width="0.9"/>
          <!-- Golden Center Stripe -->
          <path d="M0 -20 C6 -20 7 -6 4 5 C3 10 2 12 2 14 L-2 14 C-2 12 -3 10 -4 5 C-7 -6 -6 -20 0 -20 Z"
                fill="#fde047"/>
          <!-- Sky-Blue Accent Band -->
          <path d="M-12 -5 Q0 0 12 -5 L11 0 Q0 5 -11 0 Z" fill="#38bdf8" opacity="0.92"/>
          <!-- Highlight -->
          <path d="M-7 -15 Q-10 -9 -8 -2" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" fill="none" opacity="0.6"/>
          <!-- Ropes & Wicker Basket -->
          <line x1="-3.5" y1="14" x2="-4" y2="20" stroke="#92400e" stroke-width="1"/>
          <line x1="3.5"  y1="14" x2="4"  y2="20" stroke="#92400e" stroke-width="1"/>
          <rect x="-5.5" y="19.5" width="11" height="7" rx="1.8" fill="#d97706" stroke="#78350f" stroke-width="0.9"/>
          <line x1="-5" y1="22.8" x2="5" y2="22.8" stroke="#fef3c7" stroke-width="0.8" opacity="0.7"/>
        </g>
      </g>
    `;
  }

  // 14. 840次: 🌙 星月黃金吊飾 (Swaying Golden Crescent Moon & Hanging Star Charm)
  if (isOn('mooncharm', 840)) {
    accSvg += `
      <g transform="translate(248, ${114 + canopyShiftY})">
        <g class="tree-sway" style="animation-delay:1.2s;">
          <line x1="0" y1="0" x2="0" y2="12" stroke="#f59e0b" stroke-width="1.3"/>
          <circle cx="0" cy="18" r="12" fill="#fde047" opacity="0.22"/>
          <!-- Golden Crescent Moon -->
          <path d="M3 10 A9 9 0 1 0 3 27 A6.8 6.8 0 1 1 3 10 Z" fill="url(#starGoldGrad)" stroke="#d97706" stroke-width="0.9"/>
          <!-- Tiny Hanging Star -->
          <line x1="1" y1="26" x2="1" y2="33" stroke="#fbbf24" stroke-width="1"/>
          <polygon points="1,31 2.4,34.4 6,34.6 3.1,36.8 4.1,40.2 1,38.1 -2.1,40.2 -1.1,36.8 -4,34.6 -0.4,34.4"
                   fill="#fef08a" stroke="#f59e0b" stroke-width="0.7"/>
        </g>
      </g>
    `;
  }

  // 15. 900次: 🌠 夢幻許願流星雨 (Graceful Diagonal Shooting Stars Across Upper Sky)
  if (isOn('meteors', 900)) {
    const drawMeteor = (x, y, len, scale = 1, delay = 0) => `
      <g transform="translate(${x}, ${y}) scale(${scale})">
        <g class="tree-glow" style="animation-delay:${delay}s;">
          <line x1="0" y1="0" x2="${len}" y2="${-len * 0.42}" stroke="url(#meteorTrail)" stroke-width="2.6" stroke-linecap="round"/>
          <circle cx="0" cy="0" r="5" fill="#fef08a" opacity="0.35"/>
          <path d="M0 -5 L1.3 -1.3 L5 0 L1.3 1.3 L0 5 L-1.3 1.3 L-5 0 L-1.3 -1.3 Z" fill="#ffffff"/>
        </g>
      </g>
    `;
    accSvg +=
      drawMeteor(84, 34, 42, 0.95, 0) +
      drawMeteor(214, 24, 46, 1.0, 0.9) +
      drawMeteor(258, 86, 32, 0.78, 1.7);
  }

  document.getElementById('growthTreeSvg').innerHTML = `
    <defs>
      <radialGradient id="treeHaloGrad" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${pal.halo}" stop-opacity="0.9"/>
        <stop offset="100%" stop-color="${pal.halo}" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="trunkGrad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#9e663e"/>
        <stop offset="55%" stop-color="#754727"/>
        <stop offset="100%" stop-color="#57331a"/>
      </linearGradient>
      <linearGradient id="starGoldGrad" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#fef08a"/>
        <stop offset="55%" stop-color="#fbbf24"/>
        <stop offset="100%" stop-color="#d97706"/>
      </linearGradient>
      <linearGradient id="rainbowStrip" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#fbcfe8"/>
        <stop offset="50%" stop-color="#fef08a"/>
        <stop offset="100%" stop-color="#bae6fd"/>
      </linearGradient>
      <linearGradient id="lanternGlow" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#fb923c"/>
        <stop offset="60%" stop-color="#fde047"/>
        <stop offset="100%" stop-color="#fffbeb"/>
      </linearGradient>
      <linearGradient id="galaxyRingGrad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#38bdf8"/>
        <stop offset="50%" stop-color="#c084fc"/>
        <stop offset="100%" stop-color="#fde047"/>
      </linearGradient>
      <linearGradient id="meteorTrail" x1="0%" y1="100%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#fef08a" stop-opacity="0.95"/>
        <stop offset="50%" stop-color="#7dd3fc" stop-opacity="0.55"/>
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
      </linearGradient>
    </defs>

    ${skyBackdrop}

    <!-- Soft Layered Meadow Mound (anchored low at y=272 so the tree has sky to grow tall) -->
    <ellipse cx="160" cy="272" rx="138" ry="24" fill="${pal.hillA}" opacity="0.65"/>
    <ellipse cx="160" cy="268" rx="116" ry="17" fill="${pal.hillB}" opacity="0.72"/>
    <ellipse cx="160" cy="262" rx="46"  ry="6.5" fill="#1f3b1e" opacity="0.18"/>

    <!-- Tiny Grass Blades -->
    <path d="M84 262 L81 254 M86 262 L88 256 M234 262 L232 255 M237 262 L240 256"
          stroke="${pal.deep}" stroke-width="1.6" stroke-linecap="round" opacity="0.45"/>

    ${trunkSvg}
    ${canopySvg}
    ${accSvg}
  `;

  const unlockedCount = TREE_ACCESSORIES.filter((a) => total >= a.threshold).length;
  document.getElementById('treeAccCount').textContent = `${unlockedCount} / ${TREE_ACCESSORIES.length}`;

  document.getElementById('treeAccList').innerHTML = TREE_ACCESSORIES.map((a) => {
    const unlocked = total >= a.threshold;
    const enabled = accState[a.id] !== false;
    return `
      <button type="button" class="tree-acc-btn ${unlocked ? 'unlocked' : ''} ${unlocked && enabled ? 'active' : ''}"
              data-tree-acc="${a.id}" ${unlocked ? '' : 'disabled'}>
        <span>${unlocked ? a.icon : '🔒'} ${a.name}</span>
        <span class="tree-acc-tag">${unlocked ? (enabled ? '已掛上' : '已收納') : `${a.threshold} 次解鎖`}</span>
      </button>
    `;
  }).join('');
}

// ==========================================================================
// Rendering: Avatars, Daily Progress & Student Cards
// ==========================================================================

function renderAvatarHtml(student, unlocks, size = 48, showEmptyPlaceholder = false) {
  const mode = student.avatarMode || 'none';
  if (mode === 'none') {
    if (!showEmptyPlaceholder) return '';
    const initial = escapeHtml((student.name || '?').slice(0, 1));
    return `
      <div class="avatar-box avatar-frame-none" style="width:${size}px; height:${size}px;">
        <div class="avatar-circle" style="background:var(--surface-soft); color:var(--text-muted); font-weight:800; font-size:${Math.round(size * 0.42)}px;">${initial}</div>
      </div>
    `;
  }

  const frame = unlocks.avatarFrame ? (student.avatarFrameId || 'none') : 'none';
  let innerHtml = '';
  if (mode === 'emoji') {
    innerHtml = `<div style="width:100%;height:100%;display:grid;place-items:center;background:${student.emojiBg || '#fde68a'};font-size:${Math.round(size * 0.54)}px;">${escapeHtml(student.emoji || '🐱')}</div>`;
  } else {
    const av = SVG_AVATARS.find((a) => a.id === student.avatarId) || SVG_AVATARS[0];
    innerHtml = av.svg;
  }

  let ornament = '';
  if (frame === 'crown') ornament = `<span class="avatar-ornament-crown">👑</span>`;
  else if (frame === 'laurel') ornament = `<span class="avatar-ornament-laurel-l">🌿</span><span class="avatar-ornament-laurel-r">🌿</span>`;
  else if (frame === 'rainbow') ornament = `<span class="avatar-ornament-sparkle">✨</span>`;

  const wrappedInner = frame === 'rainbow' ? `<div class="avatar-inner">${innerHtml}</div>` : innerHtml;
  return `
    <div class="avatar-box avatar-frame-${frame}" style="width:${size}px; height:${size}px;">
      <div class="avatar-circle">${wrappedInner}</div>
      ${ornament}
    </div>
  `;
}

function renderDailyView() {
  if (isAfterTermEnd(ui.viewDate)) {
    ui.viewDate = LAST_TERM_DATE;
  }
  const editable = isDateEditable(ui.viewDate);
  if (!editable && ui.editMode) {
    ui.editMode = false;
  }

  document.getElementById('heroDateText').textContent = formatChineseDate(ui.viewDate);
  const viewDateInput = document.getElementById('inputViewDate');
  viewDateInput.value = ui.viewDate;
  viewDateInput.max = LAST_TERM_DATE;
  document.getElementById('btnNextDay').disabled = ui.viewDate >= LAST_TERM_DATE;

  document.getElementById('editModePill').classList.toggle('hidden', !ui.editMode);
  const readonlyPill = document.getElementById('futureReadonlyPill');
  readonlyPill.classList.toggle('hidden', editable);
  if (!editable) {
    const holiday = getHolidayName(ui.viewDate);
    readonlyPill.textContent = holiday
      ? `🎌 國定假日・${holiday}`
      : isPastDate(ui.viewDate)
      ? '🔒 已過期・僅供查閱'
      : isAfterTermEnd(ui.viewDate)
      ? '🔒 已逾截止日・僅供查閱'
      : '🔒 未到日期・僅供檢視';
  }
  const editBtn = document.getElementById('btnToggleEditMode');
  editBtn.disabled = !editable;
  editBtn.textContent = ui.editMode ? '✅ 完成整理' : '✏️ 整理任務';
  const taskDrawerBtn = document.getElementById('btnToggleTaskDrawer');
  taskDrawerBtn.disabled = !editable;
  if (!editable) {
    document.getElementById('taskDrawer').classList.add('hidden');
  }

  const lockBanner = document.getElementById('futureLockBanner');
  if (!editable) {
    lockBanner.textContent = getDateLockMessage(ui.viewDate);
    lockBanner.classList.remove('hidden');
  } else {
    lockBanner.classList.add('hidden');
  }

  let classDone = 0;
  let classTotal = 0;
  let exemptItemsCount = 0;
  const heroes = [];

  const cardsHtml = board.students.map((stu) => {
    const stats = computeStudentStats(stu.id);
    const dayRec = board.records[ui.viewDate]?.[stu.id] || { exempt: false, items: [] };
    const items = dayRec.items || [];
    const exempt = Boolean(dayRec.exempt);
    const doneToday = items.filter((i) => i.done).length;
    const totalToday = items.length;
    const allDoneToday = !exempt && totalToday > 0 && doneToday === totalToday;

    if (exempt) {
      exemptItemsCount += totalToday || 1;
    } else {
      classDone += doneToday;
      classTotal += totalToday;
      if (allDoneToday) heroes.push(stu);
    }

    const color = CARD_COLORS.find((c) => c.id === stu.colorId) || CARD_COLORS[0];
    const stamp = STAMPS.find((st) => st.id === (stats.unlocks.stamps ? stu.stampId : 'check')) || STAMPS[0];
    const texture = TEXTURES.find((tx) => tx.id === (stats.unlocks.textureAndStickers ? stu.textureId : 'none')) || TEXTURES[0];
    const border = BORDERS.find((b) => b.id === (stats.unlocks.border ? stu.borderId : 'none')) || BORDERS[0];
    const stickers = stats.unlocks.textureAndStickers ? (stu.stickers || []).slice(0, 3) : [];

    const { earned } = getTierForDays(stats.currentStreak || stats.bestStreak, stats.tiers);
    const badgeLabel = stats.currentStreak >= 2 && earned
      ? `${earned.icon} ${earned.name}・本月 ${stats.currentStreak} 天`
      : stats.bestStreak >= 2 && earned
      ? `${earned.icon} 本月最高 ${stats.bestStreak} 天`
      : '🏆 查看本月成就';

    const pctToday = totalToday ? Math.round((doneToday / totalToday) * 100) : 0;

    const stickersHtml = stickers
      .map((sid, idx) => {
        const stObj = STICKERS.find((x) => x.id === sid);
        return stObj ? `<span class="card-sticker pos-${idx}">${stObj.icon}</span>` : '';
      })
      .join('');

    return `
      <div class="card-border-wrap ${border.cls}">
        <article class="student-card ${color.dark ? 'is-dark' : ''} ${exempt ? 'is-exempt' : ''} ${stickers.length ? 'has-stickers' : ''} ${texture.cls}" style="background:${color.bg};">
          <div class="card-ribbon" style="background:${color.accent};"></div>
          ${stickersHtml}
          <div class="card-body">
            <div class="card-head">
              <div class="student-identity">
                ${renderAvatarHtml(stu, stats.unlocks, 48)}
                <div class="student-name-wrap">
                  <h3 class="student-name">
                    <span>${escapeHtml(stu.name)}</span>
                    ${allDoneToday ? '<span class="full-badge">全達成</span>' : ''}
                    ${exempt ? '<span class="full-badge" style="background:#64748b;">當日免計</span>' : ''}
                  </h3>
                  ${stu.motto ? `<p class="student-motto" title="${escapeHtml(stu.motto)}">${escapeHtml(stu.motto)}</p>` : ''}
                </div>
              </div>
              <button type="button" class="card-chip-btn" data-open-custom="${stu.id}">🎨 裝扮</button>
            </div>

            <div class="card-controls">
              <button type="button" class="streak-pill" data-open-trophy="${stu.id}">${badgeLabel}</button>
              <div class="card-mini-actions">
                <button type="button" class="card-chip-btn" data-toggle-exempt="${stu.id}" ${isAfterTermEnd(ui.viewDate) ? 'disabled' : ''}>${exempt ? '取消免計' : '設為免計'}</button>
              </div>
            </div>

            <div class="card-progress-row">
              <div class="card-progress-track">
                <div class="card-progress-fill" style="width:${exempt ? 100 : pctToday}%; background:${exempt ? '#94a3b8' : allDoneToday ? '#10b981' : color.accent};"></div>
              </div>
              <span style="font-weight:700;">${exempt ? '免計' : `${doneToday}/${totalToday}`}</span>
            </div>

            ${
              items.length === 0
                ? `<div class="card-empty">${editable ? '這天尚未安排習慣任務' : isNationalHoliday(ui.viewDate) ? `🎌 ${getHolidayName(ui.viewDate)}（全國放假）` : isPastDate(ui.viewDate) ? '當日無習慣任務紀錄' : '尚未到達此日期，屆時開放安排與打卡'}</div>`
                : `<ul class="habit-list">${items
                    .map((item) => {
                      const noonLocked = editable && !exempt && isNoonTaskLocked(item.title, ui.viewDate);
                      const isDisabled = exempt || !editable || noonLocked;
                      return `
                        <li class="habit-item ${item.done ? 'done' : ''}">
                          <button type="button" class="tick-btn ${item.done ? 'done' : ''} ${stamp.id !== 'check' ? 'is-emoji' : ''}"
                                  data-toggle-task="${stu.id}|${item.id}" ${isDisabled ? 'disabled' : ''}
                                  title="${noonLocked ? '每天中午 12:00 開放打卡' : escapeHtml(item.title)}"
                                  aria-label="${escapeHtml(item.title)}">
                            <span class="${item.done ? 'stamp-pop' : ''}">${item.done ? stamp.icon : noonLocked ? '🕛' : '○'}</span>
                          </button>
                          <div class="habit-text">
                            <div class="habit-title">${escapeHtml(item.title)}</div>
                            <div class="habit-cat">${getCategoryIcon(item.category)} ${escapeHtml(item.category)}${noonLocked ? ' · 🕛 12:00 開放' : ''}</div>
                          </div>
                          ${
                            ui.editMode && editable
                              ? `<button type="button" class="habit-del-btn" data-del-task="${stu.id}|${item.id}">刪除</button>`
                              : ''
                          }
                        </li>
                      `;
                    })
                    .join('')}</ul>`
            }

            <div class="card-footer-meta">
              <span>累積完成 ${stats.totalDone} / ${stats.totalAssigned}</span>
              <span>${stats.unlocks.stamps ? `${stamp.icon} 印章已解鎖` : `差 ${Math.max(0, 20 - stats.totalDone)} 次解鎖印章`}</span>
            </div>
          </div>
        </article>
      </div>
    `;
  });

  document.getElementById('studentGrid').innerHTML = cardsHtml.join('');

  // Update Today Class Progress Panel
  const pct = classTotal ? Math.round((classDone / classTotal) * 100) : 0;
  document.getElementById('todayPctText').textContent = `${pct}%`;
  document.getElementById('todayBarFill').style.width = `${pct}%`;
  const circumference = 207.35;
  document.getElementById('todayRingCircle').style.strokeDashoffset = String(circumference * (1 - pct / 100));

  document.getElementById('todayBreakdownText').textContent =
    `${classDone} / ${classTotal} 項已完成${exemptItemsCount ? ` · ${exemptItemsCount} 項免計` : ''}`;

  document.getElementById('heroesCount').textContent = `${heroes.length} 位`;
  document.getElementById('todayHeroesList').innerHTML = heroes.length
    ? heroes.map((h) => `<span class="hero-chip">🎉 ${escapeHtml(h.name)}</span>`).join('')
    : `<span style="color:var(--text-muted); font-size:0.8rem;">尚無人全部完成，加油衝刺！</span>`;

  renderGrowthTree();
}

// ==========================================================================
// Rendering: Task Assignment Drawer Controls
// ==========================================================================

function renderTaskDrawerOptions() {
  document.getElementById('presetChipsWrap').innerHTML = PRESET_HABITS.map((h) => {
    const selected = ui.selectedPresets.has(h.title);
    return `<button type="button" class="preset-chip ${selected ? 'selected' : ''}" data-preset="${escapeHtml(h.title)}">${selected ? '✓ ' : ''}${escapeHtml(h.title)}</button>`;
  }).join('');

  const catSel = document.getElementById('selectCategory');
  if (!catSel.options.length) {
    catSel.innerHTML = HABIT_CATEGORIES.map((c) => `<option value="${c.id}">${c.icon} ${c.id}</option>`).join('');
  }

  const targetSel = document.getElementById('selectTargetStudent');
  const prevVal = targetSel.value || 'all';
  targetSel.innerHTML =
    `<option value="all">全班（${board.students.length} 位學生）</option>` +
    board.students.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
  targetSel.value = prevVal;

  const dateInput = document.getElementById('inputTaskDate');
  const todayISO = getTodayISO();
  const maxEditable = getMaxEditableDate();
  dateInput.min = todayISO <= LAST_TERM_DATE ? todayISO : LAST_TERM_DATE;
  dateInput.max = maxEditable;
  dateInput.value = maxEditable;
  updateTaskDateLockState();
}

function updateTaskDateLockState() {
  const dateInput = document.getElementById('inputTaskDate');
  const val = dateInput.value;
  const ok = isDateEditable(val);
  document.getElementById('btnAddTasks').disabled = !ok;
  document.getElementById('btnRebuildSix').disabled = !ok;
  const hint = document.getElementById('taskDateLockHint');
  if (!ok && val) {
    hint.textContent = getDateLockMessage(val);
    hint.classList.remove('hidden');
  } else {
    hint.classList.add('hidden');
  }
}

// ==========================================================================
// Rendering: Monthly Overview Heatmap
// ==========================================================================

function renderMonthlyView() {
  // Prevent viewing past Jan 2027 (last day 2027-01-21)
  if (ui.monthYear > 2027 || (ui.monthYear === 2027 && ui.monthIndex > 0)) {
    ui.monthYear = 2027;
    ui.monthIndex = 0;
  }
  const year = ui.monthYear;
  const monthIdx = ui.monthIndex;
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const todayISO = getTodayISO();

  document.getElementById('monthLabelText').textContent = `${year} 年 ${monthIdx + 1} 月`;
  document.getElementById('chkWeekdaysOnly').checked = ui.weekdaysOnly;
  document.getElementById('btnNextMonth').disabled = year > 2027 || (year === 2027 && monthIdx >= 0);

  const cols = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, monthIdx, d);
    const iso = formatDateISO(dt);
    if (iso > LAST_TERM_DATE) break;
    const dow = dt.getDay();
    const holidayName = getHolidayName(iso);
    const isWeekend = dow === 0 || dow === 6;
    if (ui.weekdaysOnly && (isWeekend || Boolean(holidayName))) continue;
    cols.push({
      day: d,
      iso,
      isWeekend,
      holidayName,
      isFuture: iso > todayISO,
    });
  }

  const classMonth = computeMonthlyClassTotal(year, monthIdx);
  const classPct = classMonth.total ? Math.round((classMonth.done / classMonth.total) * 100) : 0;
  const isFinalMonth = year === 2027 && monthIdx === 0;
  document.getElementById('monthlySummaryText').textContent =
    `全班本月完成 ${classMonth.done} / ${classMonth.total} 項（${classPct}%）${isFinalMonth ? ` · 本學期最後一天為 ${LAST_TERM_LABEL}` : ''}`;

  let thead = `<thead><tr><th class="sticky-col">學生</th>`;
  for (const c of cols) {
    thead += `<th style="${c.isWeekend || c.holidayName || c.isFuture ? 'opacity:0.55;' : ''}" title="${c.holidayName ? `${c.iso} ${c.holidayName}` : c.iso}">${c.day}</th>`;
  }
  thead += `<th>本月</th></tr></thead>`;

  let tbody = '<tbody>';
  for (const stu of board.students) {
    let sDone = 0;
    let sTotal = 0;
    tbody += `<tr><td class="sticky-col" title="${escapeHtml(stu.name)}">${escapeHtml(stu.name)}</td>`;
    for (const c of cols) {
      const rec = board.records[c.iso]?.[stu.id];
      let cls = 'st-empty';
      let label = '—';
      if (c.holidayName) {
        cls = 'st-holiday';
        label = '休';
      } else if (rec?.exempt) {
        cls = 'st-exempt';
        label = '免計';
      } else if (rec?.items?.length) {
        const done = rec.items.filter((i) => i.done).length;
        const tot = rec.items.length;
        sDone += done;
        sTotal += tot;
        label = `${done}/${tot}`;
        if (done === 0) cls = 'st-zero';
        else if (done === tot) cls = 'st-full';
        else cls = 'st-partial';
      }
      const tip = c.holidayName
        ? `${c.iso}（${c.holidayName}・全國放假）`
        : c.isFuture
        ? `${c.iso}（尚未到達，僅供檢視）`
        : c.iso < todayISO
        ? `${c.iso}（歷史紀錄，僅供查閱）`
        : `${c.iso}（今日，點擊查看打卡）`;
      tbody += `<td class="day-cell ${cls}" style="${c.isFuture && !c.holidayName ? 'opacity:0.6;' : ''}" data-jump-date="${c.iso}" title="${tip}">${label}</td>`;
    }
    const sPct = sTotal ? `${Math.round((sDone / sTotal) * 100)}%` : '—';
    tbody += `<td style="font-weight:800;">${sPct}</td></tr>`;
  }
  tbody += '</tbody>';

  document.getElementById('monthlyTable').innerHTML = thead + tbody;
}

// ==========================================================================
// Modals: Student Customization Studio
// ==========================================================================

function openCustomizeModal(studentId) {
  ui.activeCustomStudentId = studentId;
  renderCustomizeModal();
  document.getElementById('modalCustomize').classList.remove('hidden');
}

function renderCustomizeModal() {
  const stu = board.students.find((s) => s.id === ui.activeCustomStudentId);
  if (!stu) return;
  const stats = computeStudentStats(stu.id);
  const u = stats.unlocks;

  document.getElementById('customModalAvatar').innerHTML = renderAvatarHtml(stu, u, 48, true);
  document.getElementById('customModalTitle').textContent = `裝扮「${stu.name}」的專屬卡片`;
  document.getElementById('customModalSubtitle').textContent =
    `累積完成 ${stats.totalDone} 次 · 本月連續 ${stats.currentStreak}/${stats.schoolDays} 天 · 單月最高 ${stats.bestMonthlyStreakEver} 天`;

  const avMode = stu.avatarMode || 'none';
  const avatarPicker =
    avMode === 'none'
      ? `<div style="font-size:0.82rem; color:var(--text-muted); padding:10px 12px; border-radius:12px; background:var(--surface-soft);">目前為「無頭像」，點上方「可愛插畫」或「Emoji＋圓底色」即可挑選頭像。</div>`
      : avMode === 'emoji'
      ? `
        <div class="option-row">${EMOJI_CHOICES.map(
          (e) => `<button type="button" class="opt-pill ${stu.emoji === e ? 'active' : ''}" data-c-field="emoji" data-c-val="${e}" style="font-size:1.15rem;padding:6px 10px;">${e}</button>`
        ).join('')}</div>
        <div class="option-row" style="align-items:center; margin-top:4px;">
          <span style="font-size:0.78rem; color:var(--text-muted);">圓底色：</span>
          ${EMOJI_BGS.map(
            (bg) => `<button type="button" class="opt-pill ${stu.emojiBg === bg ? 'active' : ''}" data-c-field="emojiBg" data-c-val="${bg}" style="padding:5px;"><span class="swatch" style="background:${bg};"></span></button>`
          ).join('')}
        </div>
      `
      : `
        <div class="avatar-grid">${SVG_AVATARS.map(
          (a) => `
            <button type="button" class="avatar-opt ${stu.avatarId === a.id ? 'active' : ''}" data-c-field="avatarId" data-c-val="${a.id}">
              <div style="width:42px;height:42px;border-radius:50%;overflow:hidden;">${a.svg}</div>
              <span>${a.name}</span>
            </button>
          `
        ).join('')}</div>
      `;

  document.getElementById('customModalBody').innerHTML = `
    <div class="picker-section">
      <div class="picker-title-row">
        <span>💬 個人稱號／小簽名（獨立顯示於名字下方，留空即不顯示）</span>
        <span class="unlock-tag unlocked">免費</span>
      </div>
      <input id="inputStudentMotto" type="text" maxlength="24" class="input" value="${escapeHtml(stu.motto || '')}" placeholder="預設為無，可自由輸入個人稱號或小簽名" />
    </div>

    <div class="picker-section">
      <div class="picker-title-row">
        <span>🐾 專屬頭像／代表動物</span>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <button type="button" class="btn btn-sm ${avMode === 'none' ? 'btn-primary' : ''}" data-c-field="avatarMode" data-c-val="none">無頭像</button>
          <button type="button" class="btn btn-sm ${avMode === 'svg' ? 'btn-primary' : ''}" data-c-field="avatarMode" data-c-val="svg">可愛插畫</button>
          <button type="button" class="btn btn-sm ${avMode === 'emoji' ? 'btn-primary' : ''}" data-c-field="avatarMode" data-c-val="emoji">Emoji＋圓底色</button>
        </div>
      </div>
      ${avatarPicker}
    </div>

    <div class="picker-section">
      <div class="picker-title-row">
        <span>🎨 卡片配色</span>
        <span class="unlock-tag unlocked">免費任選</span>
      </div>
      <div class="option-row">${CARD_COLORS.map(
        (c) => `<button type="button" class="opt-pill ${stu.colorId === c.id ? 'active' : ''}" data-c-field="colorId" data-c-val="${c.id}"><span class="swatch" style="background:${c.bg};"></span>${c.name}</button>`
      ).join('')}</div>
    </div>

    <div class="picker-section">
      <div class="picker-title-row">
        <span>💮 專屬「打卡印章」造型</span>
        <span class="unlock-tag ${u.stamps ? 'unlocked' : ''}">${u.stamps ? '🔓 已解鎖全部印章' : `🔒 累積 20 次解鎖（還差 ${Math.max(0, 20 - stats.totalDone)} 次）`}</span>
      </div>
      <div class="option-row">${STAMPS.map((st) => {
        const ok = st.free || u.stamps;
        const active = (u.stamps ? stu.stampId : 'check') === st.id;
        return `<button type="button" class="opt-pill ${active ? 'active' : ''}" ${ok ? '' : 'disabled'} data-c-field="stampId" data-c-val="${st.id}">${ok ? st.icon : '🔒'} ${st.name}</button>`;
      }).join('')}</div>
    </div>

    <div class="picker-section">
      <div class="picker-title-row">
        <span>🧶 卡片底紋材質</span>
        <span class="unlock-tag ${u.textureAndStickers ? 'unlocked' : ''}">${u.textureAndStickers ? '🔓 已解鎖' : `🔒 單月連續 5 天解鎖（還差 ${Math.max(0, 5 - stats.bestMonthlyStreakEver)} 天）`}</span>
      </div>
      <div class="option-row">${TEXTURES.map((tx) => {
        const ok = tx.free || u.textureAndStickers;
        const active = (u.textureAndStickers ? stu.textureId : 'none') === tx.id;
        return `<button type="button" class="opt-pill ${active ? 'active' : ''}" ${ok ? '' : 'disabled'} data-c-field="textureId" data-c-val="${tx.id}">${ok ? tx.name : `🔒 ${tx.name}`}</button>`;
      }).join('')}</div>
    </div>

    <div class="picker-section">
      <div class="picker-title-row">
        <span>✨ 卡片角落貼紙（可挑 1～3 張）</span>
        <span class="unlock-tag ${u.textureAndStickers ? 'unlocked' : ''}">${u.textureAndStickers ? `🔓 已選 ${(stu.stickers || []).length} / 3 張` : `🔒 單月連續 5 天解鎖（還差 ${Math.max(0, 5 - stats.bestMonthlyStreakEver)} 天）`}</span>
      </div>
      <div class="option-row">${STICKERS.map((sk) => {
        const ok = u.textureAndStickers;
        const active = ok && (stu.stickers || []).includes(sk.id);
        return `<button type="button" class="opt-pill ${active ? 'active' : ''}" ${ok ? '' : 'disabled'} data-toggle-sticker="${sk.id}">${ok ? sk.icon : '🔒'} ${sk.name}</button>`;
      }).join('')}</div>
    </div>

    <div class="picker-section">
      <div class="picker-title-row">
        <span>🌟 流光漸層／星塵邊框</span>
        <span class="unlock-tag ${u.border ? 'unlocked' : ''}">${u.border ? '🔓 已解鎖' : `🔒 單月連續 10 天解鎖（還差 ${Math.max(0, 10 - stats.bestMonthlyStreakEver)} 天）`}</span>
      </div>
      <div class="option-row">${BORDERS.map((b) => {
        const ok = b.free || u.border;
        const active = (u.border ? stu.borderId : 'none') === b.id;
        return `<button type="button" class="opt-pill ${active ? 'active' : ''}" ${ok ? '' : 'disabled'} data-c-field="borderId" data-c-val="${b.id}">${ok ? b.name : `🔒 ${b.name}`}</button>`;
      }).join('')}</div>
    </div>

    <div class="picker-section">
      <div class="picker-title-row">
        <span>👑 限定頭像框</span>
        <span class="unlock-tag ${u.avatarFrame ? 'unlocked' : ''}">${u.avatarFrame ? '🔓 已解鎖' : `🔒 單月連續 ${stats.avatarFrameReq} 天或當月全勤解鎖（還差 ${Math.max(0, stats.avatarFrameReq - stats.bestMonthlyStreakEver)} 天）`}</span>
      </div>
      <div class="option-row">${AVATAR_FRAMES.map((f) => {
        const ok = f.free || u.avatarFrame;
        const active = (u.avatarFrame ? stu.avatarFrameId : 'none') === f.id;
        return `<button type="button" class="opt-pill ${active ? 'active' : ''}" ${ok ? '' : 'disabled'} data-c-field="avatarFrameId" data-c-val="${f.id}">${ok ? f.icon : '🔒'} ${f.name}</button>`;
      }).join('')}</div>
    </div>
  `;

  document.getElementById('inputStudentMotto').addEventListener('input', (e) => {
    stu.motto = e.target.value;
    scheduleSave();
    renderDailyView();
  });
}

// ==========================================================================
// Modals: Achievement Trophy Cabinet & Badge Guide
// ==========================================================================

function openTrophyModal(studentId = null) {
  const titleEl = document.getElementById('trophyModalTitle');
  const bodyEl = document.getElementById('trophyModalBody');
  const [vy, vm] = ui.viewDate.split('-').map(Number);
  const viewSchoolDays = getMonthlySchoolDays(vy, vm - 1);
  const viewTiers = getMonthlyStreakTiers(viewSchoolDays);
  const viewMonthLabel = `${vy} 年 ${vm} 月`;

  if (!studentId) {
    titleEl.textContent = `🏆 ${viewMonthLabel} 連續達成徽章（共 ${viewTiers.length} 階）`;
    bodyEl.innerHTML = `
      <p style="margin:0; font-size:0.86rem; color:var(--text-muted);">
        計算規則：<strong>徽章每月 1 日重新計算</strong>，上限為當月上課天數（${viewMonthLabel} 共 <strong>${viewSchoolDays} 個上課日</strong>）。凡有安排任務且非免計的日子，當日全部完成即累計 1 天；免計日自動跳過不中斷。已解鎖的個人化裝飾會永久保留！
      </p>
      <div class="trophy-grid">
        ${viewTiers.map(
          (t) => `<div class="trophy-card earned"><div class="trophy-icon">${t.icon}</div><div style="font-weight:800;font-size:0.86rem;">${t.name}</div><div style="font-size:0.76rem;color:var(--text-muted);">本月連續 ${t.days} 天</div></div>`
        ).join('')}
      </div>
    `;
  } else {
    const stu = board.students.find((s) => s.id === studentId);
    if (!stu) return;
    const stats = computeStudentStats(stu.id, ui.viewDate);
    const { next } = getTierForDays(stats.currentStreak, stats.tiers);
    const pctNext = next ? Math.min(100, Math.round((stats.currentStreak / next.days) * 100)) : 100;

    titleEl.textContent = `🏆 ${stu.name} 的 ${stats.monthLabel} 成就獎盃櫃`;
    bodyEl.innerHTML = `
      <p style="margin:0; font-size:0.82rem; color:var(--text-muted);">
        📅 徽章每月 1 日刷新，${stats.monthLabel} 最多可累積 <strong>${stats.schoolDays} 個上課日</strong>。
      </p>
      <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:10px; text-align:center;">
        <div style="padding:12px; border-radius:14px; background:var(--surface-soft);">
          <div style="font-size:0.76rem; color:var(--text-muted);">本月目前連續</div>
          <div style="font-size:1.3rem; font-weight:800; color:var(--accent);">${stats.currentStreak} / ${stats.schoolDays} 天</div>
        </div>
        <div style="padding:12px; border-radius:14px; background:var(--surface-soft);">
          <div style="font-size:0.76rem; color:var(--text-muted);">本月最高連續</div>
          <div style="font-size:1.3rem; font-weight:800;">${stats.bestStreak} 天</div>
        </div>
        <div style="padding:12px; border-radius:14px; background:var(--surface-soft);">
          <div style="font-size:0.76rem; color:var(--text-muted);">本月完成次數</div>
          <div style="font-size:1.3rem; font-weight:800;">${stats.monthDone} 次</div>
        </div>
      </div>

      <div style="padding:12px 14px; border-radius:14px; background:var(--surface-soft);">
        <div style="font-size:0.84rem; font-weight:700; margin-bottom:6px;">
          ${next ? `距離下一個本月徽章「${next.icon} ${next.name}（${next.days} 天）」還差 ${next.days - stats.currentStreak} 天` : `🎉 太棒了！已經征服 ${stats.monthLabel} 全勤冠軍（${stats.schoolDays} 天）！`}
        </div>
        <div class="linear-track"><div class="linear-fill" style="width:${pctNext}%;"></div></div>
      </div>

      <div class="trophy-grid">
        ${stats.tiers.map((t) => {
          const earned = stats.bestStreak >= t.days;
          return `
            <div class="trophy-card ${earned ? 'earned' : 'locked'}">
              <div class="trophy-icon">${earned ? t.icon : '🔒'}</div>
              <div style="font-weight:800; font-size:0.84rem;">${t.name}</div>
              <div style="font-size:0.74rem; color:var(--text-muted);">${earned ? '本月已獲得' : `連續 ${t.days} 天`}</div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  document.getElementById('modalTrophy').classList.remove('hidden');
}

// ==========================================================================
// Modals: Appearance & Settings
// ==========================================================================

function openAppearanceModal() {
  const s = board.settings;
  document.getElementById('chkParticles').checked = s.particles !== false;
  document.getElementById('selectSoundPack').value = s.soundPack || 'marimba';
  document.getElementById('appearanceThemeList').innerHTML = THEMES.map(
    (t) => `<button type="button" class="opt-pill ${s.theme === t.id ? 'active' : ''}" data-app-theme="${t.id}"><span>${t.label}</span></button>`
  ).join('');
  document.getElementById('btnOpenCoverPos').disabled = !s.coverImage;
  document.getElementById('modalAppearance').classList.remove('hidden');
}

function openSettingsModal() {
  document.getElementById('inputBoardTitle').value = board.settings.boardTitle || '';
  document.getElementById('inputBoardSubtitle').value = board.settings.subtitle || '';
  renderRosterList();
  updatePwdStatusUI();
  document.getElementById('modalSettings').classList.remove('hidden');
}

function updatePwdStatusUI() {
  const tag = document.getElementById('pwdStatusTag');
  tag.textContent = ui.authEnabled ? '🔒 已啟用密碼保護' : '目前未設密碼';
  tag.classList.toggle('unlocked', ui.authEnabled);
  document.getElementById('btnLockNow').disabled = !ui.authEnabled;
}

function renderRosterList() {
  document.getElementById('rosterList').innerHTML = board.students
    .map(
      (s, idx) => `
      <div class="roster-row">
        <span style="font-size:0.82rem; font-weight:700; color:var(--text-muted); text-align:center;">#${idx + 1}</span>
        <input type="text" class="input" data-roster-rename="${s.id}" value="${escapeHtml(s.name)}" />
        <div style="display:flex; gap:4px;">
          <button type="button" class="btn btn-sm" data-roster-move="${idx}|-1" ${idx === 0 ? 'disabled' : ''} title="上移">↑</button>
          <button type="button" class="btn btn-sm" data-roster-move="${idx}|1" ${idx === board.students.length - 1 ? 'disabled' : ''} title="下移">↓</button>
          <button type="button" class="btn btn-sm btn-danger" data-roster-del="${s.id}" ${board.students.length <= 1 ? 'disabled' : ''}>移除</button>
        </div>
      </div>
    `
    )
    .join('');
}

// ==========================================================================
// Cover Image Upload & Drag Framing
// ==========================================================================

function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const maxW = 1600;
        const scale = Math.min(1, maxW / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function startCoverPositioning() {
  if (!board.settings.coverImage) return;
  ui.coverEditing = true;
  ui.coverBackup = {
    coverZoom: board.settings.coverZoom ?? 100,
    coverX: board.settings.coverX ?? 50,
    coverY: board.settings.coverY ?? 50,
  };
  document.getElementById('modalAppearance').classList.add('hidden');
  document.getElementById('coverEditorBar').classList.remove('hidden');
  document.getElementById('boardHero').classList.add('dragging-cover');
  syncCoverSliders();
}

function syncCoverSliders() {
  const z = board.settings.coverZoom ?? 100;
  const x = Math.round(board.settings.coverX ?? 50);
  const y = Math.round(board.settings.coverY ?? 50);
  document.getElementById('rangeCoverZoom').value = z;
  document.getElementById('rangeCoverX').value = x;
  document.getElementById('rangeCoverY').value = y;
  document.getElementById('valCoverZoom').textContent = `${z}%`;
  document.getElementById('valCoverX').textContent = `${x}%`;
  document.getElementById('valCoverY').textContent = `${y}%`;
  applyThemeAndHero();
}

function stopCoverPositioning(save) {
  if (!save && ui.coverBackup) {
    Object.assign(board.settings, ui.coverBackup);
  } else if (save) {
    scheduleSave();
    showToast('已套用封面背景位置');
  }
  ui.coverEditing = false;
  ui.coverBackup = null;
  document.getElementById('coverEditorBar').classList.add('hidden');
  document.getElementById('boardHero').classList.remove('dragging-cover');
  applyThemeAndHero();
}

// ==========================================================================
// Legacy CSV Historical Records Merger
// ==========================================================================

function parseCsvLine(line) {
  const cols = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cols.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

function findOrCreateStudentByCsvName(csvName) {
  const name = String(csvName || '').trim();
  if (!name) return null;
  let stu =
    board.students.find((s) => s.name === name) ||
    board.students.find((s) => s.name.endsWith(name) || s.name.includes(name) || name.includes(s.name));
  if (!stu) {
    stu = {
      id: `stu_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      ...createDefaultStudentAppearance(),
    };
    board.students.push(stu);
  }
  return stu;
}

function mergeLegacyCsvText(csvText) {
  const clean = csvText.replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) throw new Error('EMPTY_CSV');

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const idxOf = (key) => headers.indexOf(key);
  const iTask = idxOf('task_name');
  const iSubj = idxOf('subject');
  const iDate = idxOf('target_date');
  const iDone = idxOf('completed');
  const iType = idxOf('record_type');
  const iName = idxOf('student_name');

  if (iDate === -1 || iName === -1) throw new Error('MISSING_HEADERS');

  let tasksAdded = 0;
  let skipped = 0;
  const touchedDates = new Set();

  for (let r = 1; r < lines.length; r++) {
    const cols = parseCsvLine(lines[r]);
    const recType = (iType >= 0 ? cols[iType] : 'task').toLowerCase();
    const stuName = cols[iName];
    const dateStr = cols[iDate];

    if (!stuName || !dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;
    const stu = findOrCreateStudentByCsvName(stuName);
    if (!stu) continue;

    if (recType === 'exempt' || recType === 'exemption') {
      const rec = ensureStudentDay(dateStr, stu.id);
      rec.exempt = true;
      touchedDates.add(dateStr);
      continue;
    }

    if (recType && recType !== 'task') continue;
    const title = iTask >= 0 ? cols[iTask] : '';
    if (!title) continue;

    const category = (iSubj >= 0 && cols[iSubj]) ? cols[iSubj] : '自律習慣';
    const done = String(iDone >= 0 ? cols[iDone] : '').toUpperCase() === 'TRUE';
    const rec = ensureStudentDay(dateStr, stu.id);
    const existing = rec.items.find((x) => x.title === title);
    if (existing) {
      existing.done = done;
      skipped += 1;
    } else {
      rec.items.push({
        id: `csv_${dateStr}_${stu.id}_${rec.items.length}_${Math.random().toString(36).slice(2, 5)}`,
        title,
        category,
        done,
      });
      tasksAdded += 1;
    }
    touchedDates.add(dateStr);
  }

  return { tasksAdded, skipped, datesCount: touchedDates.size };
}

// ==========================================================================
// Auth Gate
// ==========================================================================

function showAuthGate() {
  document.getElementById('authOverlay').classList.remove('hidden');
  document.getElementById('authPassword').value = '';
  document.getElementById('authError').textContent = '';
  setTimeout(() => document.getElementById('authPassword').focus(), 60);
}

function hideAuthGate() {
  document.getElementById('authOverlay').classList.add('hidden');
}

// ==========================================================================
// Event Binding & Bootstrapping
// ==========================================================================

function bindEvents() {
  // Auth form
  document.getElementById('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pwd = document.getElementById('authPassword').value;
    const err = document.getElementById('authError');
    err.textContent = '';

    if (ui.cloudMode) {
      const res = await cloudRpc('get_habit_board', { p_password: pwd });
      if (!res.ok || !res.json?.ok || !res.json?.data) {
        err.textContent = '密碼不正確，請再試一次。';
        return;
      }
      sessionStorage.setItem(CLOUD_PWD_SESSION_KEY, pwd);
      board = res.json.data;
      ui.cloudVersion = Number(res.json.version || 0);
      hideAuthGate();
      renderAll();
      startCloudRealtime();
      return;
    }

    if (ui.serverMode) {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pwd }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        err.textContent = json.error || '密碼不正確';
        return;
      }
    } else {
      const customLegacy = localStorage.getItem(LOCAL_PWD_KEY);
      if (customLegacy && pwd !== customLegacy) {
        err.textContent = '密碼不正確，請再試一次。';
        return;
      }
      sessionStorage.setItem('g5_local_unlocked', '1');
    }
    hideAuthGate();
    await loadBoardData();
    renderAll();
  });

  // Tabs
  document.getElementById('tabDaily').addEventListener('click', () => switchTab('daily'));
  document.getElementById('tabMonthly').addEventListener('click', () => switchTab('monthly'));
  document.getElementById('tabNotice').addEventListener('click', () => switchTab('notice'));
  bindNoticeEvents();

  // Hero actions
  document.getElementById('btnSoundToggle').addEventListener('click', () => {
    board.settings.soundEnabled = !board.settings.soundEnabled;
    applyThemeAndHero();
    scheduleSave();
    if (board.settings.soundEnabled) playSound(false);
  });

  document.getElementById('btnAppearance').addEventListener('click', openAppearanceModal);
  document.getElementById('btnSettings').addEventListener('click', openSettingsModal);

  // Quick theme strip
  document.getElementById('quickThemeStrip').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-theme-id]');
    if (!btn) return;
    board.settings.theme = btn.dataset.themeId;
    applyThemeAndHero();
    renderGrowthTree();
    scheduleSave();
  });

  // Task Drawer
  document.getElementById('btnToggleTaskDrawer').addEventListener('click', () => {
    const drawer = document.getElementById('taskDrawer');
    drawer.classList.toggle('hidden');
    if (!drawer.classList.contains('hidden')) {
      document.getElementById('inputTaskDate').value = isDateEditable(ui.viewDate) ? ui.viewDate : getMaxEditableDate();
      renderTaskDrawerOptions();
    }
  });
  document.getElementById('inputTaskDate').addEventListener('change', updateTaskDateLockState);
  document.getElementById('btnCloseTaskDrawer').addEventListener('click', () => {
    document.getElementById('taskDrawer').classList.add('hidden');
  });
  document.getElementById('btnToggleEditMode').addEventListener('click', () => {
    if (!isDateEditable(ui.viewDate)) {
      showToast(getDateLockMessage(ui.viewDate));
      return;
    }
    ui.editMode = !ui.editMode;
    renderDailyView();
  });

  document.getElementById('presetChipsWrap').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preset]');
    if (!btn) return;
    const title = btn.dataset.preset;
    if (ui.selectedPresets.has(title)) ui.selectedPresets.delete(title);
    else ui.selectedPresets.add(title);
    renderTaskDrawerOptions();
  });

  document.getElementById('btnAddTasks').addEventListener('click', () => {
    const customTitle = document.getElementById('inputCustomTask').value.trim();
    const cat = document.getElementById('selectCategory').value;
    const target = document.getElementById('selectTargetStudent').value;
    const dateStr = document.getElementById('inputTaskDate').value || getMaxEditableDate();

    if (!isDateEditable(dateStr)) {
      showToast(getDateLockMessage(dateStr));
      return;
    }

    const toAdd = [];
    if (customTitle) toAdd.push({ title: customTitle, category: cat });
    for (const pTitle of ui.selectedPresets) {
      const preset = PRESET_HABITS.find((h) => h.title === pTitle);
      toAdd.push({ title: pTitle, category: preset ? preset.category : cat });
    }
    if (!toAdd.length) {
      showToast('請輸入自訂任務或勾選常用任務！');
      return;
    }

    const targets = target === 'all' ? board.students : board.students.filter((s) => s.id === target);
    let added = 0;
    for (const stu of targets) {
      const rec = ensureStudentDay(dateStr, stu.id);
      for (const h of toAdd) {
        if (rec.items.some((x) => x.title === h.title)) continue;
        rec.items.push({
          id: `t_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          title: h.title,
          category: h.category,
          done: false,
        });
        added += 1;
      }
    }

    document.getElementById('inputCustomTask').value = '';
    ui.selectedPresets.clear();
    ui.viewDate = dateStr;
    renderTaskDrawerOptions();
    renderDailyView();
    scheduleSave();
    showToast(added ? `已新增 ${added} 項打卡任務！` : '所選任務皆已存在於卡片中。');
  });

  document.getElementById('btnRebuildSix').addEventListener('click', () => {
    const dateStr = document.getElementById('inputTaskDate').value || getMaxEditableDate();
    if (!isDateEditable(dateStr)) {
      showToast(getDateLockMessage(dateStr));
      return;
    }
    let added = 0;
    for (const stu of board.students) {
      const rec = ensureStudentDay(dateStr, stu.id);
      for (const h of FIXED_SIX_HABITS) {
        if (rec.items.some((x) => x.title === h.title)) continue;
        rec.items.push({
          id: `t_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          title: h.title,
          category: h.category,
          done: false,
        });
        added += 1;
      }
    }
    ui.viewDate = dateStr;
    renderDailyView();
    scheduleSave();
    showToast(added ? `已補齊當日六項固定任務（共新增 ${added} 筆）` : '全班今日六項固定任務皆已齊全！');
  });

  // Date navigation
  document.getElementById('inputViewDate').addEventListener('change', (e) => {
    if (!e.target.value) return;
    if (isAfterTermEnd(e.target.value)) {
      ui.viewDate = LAST_TERM_DATE;
      showToast(`本打卡板最後一天為 ${LAST_TERM_LABEL}（2027/01/21）`);
    } else {
      ui.viewDate = e.target.value;
    }
    renderDailyView();
  });
  document.getElementById('btnPrevDay').addEventListener('click', () => {
    ui.viewDate = shiftDateISO(ui.viewDate, -1);
    renderDailyView();
  });
  document.getElementById('btnNextDay').addEventListener('click', () => {
    const next = shiftDateISO(ui.viewDate, 1);
    if (isAfterTermEnd(next)) {
      showToast(`本打卡板最後一天為 ${LAST_TERM_LABEL}（2027/01/21）`);
      return;
    }
    ui.viewDate = next;
    renderDailyView();
  });
  document.getElementById('btnToday').addEventListener('click', () => {
    const today = getTodayISO();
    if (isAfterTermEnd(today)) {
      ui.viewDate = LAST_TERM_DATE;
      showToast(`已抵達學期最後一天 ${LAST_TERM_LABEL}`);
    } else {
      ui.viewDate = today;
    }
    renderDailyView();
  });
  document.getElementById('btnOpenBadgeGuide').addEventListener('click', () => openTrophyModal(null));

  // Growth Tree interactions
  document.getElementById('treeAccList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tree-acc]');
    if (!btn || btn.disabled) return;
    const id = btn.dataset.treeAcc;
    if (!board.settings.treeAccessories) board.settings.treeAccessories = {};
    board.settings.treeAccessories[id] = board.settings.treeAccessories[id] === false;
    renderGrowthTree();
    scheduleSave();
  });

  // Student Grid Delegation
  document.getElementById('studentGrid').addEventListener('click', (e) => {
    const tickBtn = e.target.closest('[data-toggle-task]');
    if (tickBtn && !tickBtn.disabled) {
      if (!isDateEditable(ui.viewDate)) {
        showToast(getDateLockMessage(ui.viewDate));
        return;
      }
      const [stuId, itemId] = tickBtn.dataset.toggleTask.split('|');
      const rec = ensureStudentDay(ui.viewDate, stuId);
      const item = rec.items.find((i) => i.id === itemId);
      if (!item) return;
      if (isNoonTaskLocked(item.title, ui.viewDate)) {
        showToast('🕛「準時刷牙」每天中午 12:00 才開放打卡喔！');
        return;
      }

      const beforeStats = computeStudentStats(stuId);
      item.done = !item.done;
      const afterStats = computeStudentStats(stuId);

      if (item.done) {
        const allDone = rec.items.length > 0 && rec.items.every((i) => i.done);
        playSound(allDone);
        if (allDone) {
          const rect = tickBtn.getBoundingClientRect();
          launchConfetti(rect.left + rect.width / 2, rect.top + rect.height / 2, 26);
        }
        // Announce new decoration unlock!
        if (!beforeStats.unlocks.stamps && afterStats.unlocks.stamps) {
          showToast('🎉 累積達 20 次！已解鎖「專屬打卡印章」造型！');
        } else if (!beforeStats.unlocks.textureAndStickers && afterStats.unlocks.textureAndStickers) {
          showToast('🎉 連續達 5 天！已解鎖「卡片底紋與角落貼紙」！');
        } else if (!beforeStats.unlocks.border && afterStats.unlocks.border) {
          showToast('🎉 連續達 10 天！已解鎖「流光漸層／星塵邊框」！');
        } else if (!beforeStats.unlocks.avatarFrame && afterStats.unlocks.avatarFrame) {
          showToast('🎉 連續達 20 天！已解鎖「限定頭像框」！');
        }
      }

      renderDailyView();
      scheduleSave();
      return;
    }

    const delBtn = e.target.closest('[data-del-task]');
    if (delBtn) {
      if (!isDateEditable(ui.viewDate)) {
        showToast(getDateLockMessage(ui.viewDate));
        return;
      }
      const [stuId, itemId] = delBtn.dataset.delTask.split('|');
      const rec = ensureStudentDay(ui.viewDate, stuId);
      const idx = rec.items.findIndex((i) => i.id === itemId);
      if (idx === -1) return;
      const [removed] = rec.items.splice(idx, 1);
      renderDailyView();
      scheduleSave();
      showToast(`已刪除「${removed.title}」`, '復原', () => {
        rec.items.splice(idx, 0, removed);
        renderDailyView();
        scheduleSave();
      });
      return;
    }

    const exBtn = e.target.closest('[data-toggle-exempt]');
    if (exBtn && !exBtn.disabled) {
      if (isAfterTermEnd(ui.viewDate)) {
        showToast(getDateLockMessage(ui.viewDate));
        return;
      }
      const stuId = exBtn.dataset.toggleExempt;
      const rec = ensureStudentDay(ui.viewDate, stuId);
      rec.exempt = !rec.exempt;
      renderDailyView();
      scheduleSave();
      return;
    }

    const custBtn = e.target.closest('[data-open-custom]');
    if (custBtn) {
      openCustomizeModal(custBtn.dataset.openCustom);
      return;
    }

    const trophyBtn = e.target.closest('[data-open-trophy]');
    if (trophyBtn) {
      openTrophyModal(trophyBtn.dataset.openTrophy);
    }
  });

  // Customize Modal Delegation
  document.getElementById('customModalBody').addEventListener('click', (e) => {
    const stu = board.students.find((s) => s.id === ui.activeCustomStudentId);
    if (!stu) return;

    const opt = e.target.closest('[data-c-field]');
    if (opt && !opt.disabled) {
      const field = opt.dataset.cField;
      const val = opt.dataset.cVal;
      stu[field] = val;
      if (field === 'avatarMode' && val === 'svg' && !stu.avatarId) {
        stu.avatarId = SVG_AVATARS[0].id;
      }
      if (field === 'avatarMode' && val === 'emoji' && !stu.emoji) {
        stu.emoji = EMOJI_CHOICES[0];
      }
      renderCustomizeModal();
      renderDailyView();
      scheduleSave();
      return;
    }

    const skBtn = e.target.closest('[data-toggle-sticker]');
    if (skBtn && !skBtn.disabled) {
      const sid = skBtn.dataset.toggleSticker;
      const list = stu.stickers || [];
      if (list.includes(sid)) stu.stickers = list.filter((x) => x !== sid);
      else if (list.length < 3) stu.stickers = [...list, sid];
      else stu.stickers = [...list.slice(1), sid];
      renderCustomizeModal();
      renderDailyView();
      scheduleSave();
    }
  });

  // Monthly Overview Controls
  document.getElementById('chkWeekdaysOnly').addEventListener('change', (e) => {
    ui.weekdaysOnly = e.target.checked;
    renderMonthlyView();
  });
  document.getElementById('btnPrevMonth').addEventListener('click', () => {
    ui.monthIndex -= 1;
    if (ui.monthIndex < 0) { ui.monthIndex = 11; ui.monthYear -= 1; }
    renderMonthlyView();
  });
  document.getElementById('btnNextMonth').addEventListener('click', () => {
    if (ui.monthYear > 2027 || (ui.monthYear === 2027 && ui.monthIndex >= 0)) return;
    ui.monthIndex += 1;
    if (ui.monthIndex > 11) { ui.monthIndex = 0; ui.monthYear += 1; }
    renderMonthlyView();
  });
  document.getElementById('monthlyTable').addEventListener('click', (e) => {
    const cell = e.target.closest('[data-jump-date]');
    if (!cell) return;
    ui.viewDate = cell.dataset.jumpDate;
    switchTab('daily');
    showToast(`已跳轉至 ${formatChineseDate(ui.viewDate)}`);
  });

  // Appearance Modal
  document.getElementById('appearanceThemeList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-app-theme]');
    if (!btn) return;
    board.settings.theme = btn.dataset.appTheme;
    applyThemeAndHero();
    renderGrowthTree();
    openAppearanceModal();
    scheduleSave();
  });
  document.getElementById('chkParticles').addEventListener('change', (e) => {
    board.settings.particles = e.target.checked;
    renderParticles();
    scheduleSave();
  });
  document.getElementById('selectSoundPack').addEventListener('change', (e) => {
    board.settings.soundPack = e.target.value;
    scheduleSave();
    playSound(false);
  });
  document.getElementById('inputCoverFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file);
      board.settings.coverImage = dataUrl;
      board.settings.coverZoom = 100;
      board.settings.coverX = 50;
      board.settings.coverY = 50;
      applyThemeAndHero();
      scheduleSave();
      startCoverPositioning();
    } catch {
      showToast('讀取圖片失敗，請換一張圖片試試。');
    }
    e.target.value = '';
  });
  document.getElementById('btnOpenCoverPos').addEventListener('click', startCoverPositioning);
  document.getElementById('btnResetCoverImg').addEventListener('click', () => {
    board.settings.coverImage = null;
    applyThemeAndHero();
    openAppearanceModal();
    scheduleSave();
    showToast('已還原主題漸層背景');
  });

  // Cover Sliders & Hero Dragging
  document.getElementById('rangeCoverZoom').addEventListener('input', (e) => {
    board.settings.coverZoom = Number(e.target.value);
    syncCoverSliders();
  });
  document.getElementById('rangeCoverX').addEventListener('input', (e) => {
    board.settings.coverX = Number(e.target.value);
    syncCoverSliders();
  });
  document.getElementById('rangeCoverY').addEventListener('input', (e) => {
    board.settings.coverY = Number(e.target.value);
    syncCoverSliders();
  });
  document.getElementById('btnCoverResetPos').addEventListener('click', () => {
    board.settings.coverZoom = 100;
    board.settings.coverX = 50;
    board.settings.coverY = 50;
    syncCoverSliders();
  });
  document.getElementById('btnCoverCancel').addEventListener('click', () => stopCoverPositioning(false));
  document.getElementById('btnCoverApply').addEventListener('click', () => stopCoverPositioning(true));

  const hero = document.getElementById('boardHero');
  hero.addEventListener('pointerdown', (e) => {
    if (!ui.coverEditing) return;
    ui.dragStart = {
      x: e.clientX,
      y: e.clientY,
      startX: board.settings.coverX ?? 50,
      startY: board.settings.coverY ?? 50,
    };
    hero.setPointerCapture(e.pointerId);
  });
  hero.addEventListener('pointermove', (e) => {
    if (!ui.coverEditing || !ui.dragStart) return;
    const dx = e.clientX - ui.dragStart.x;
    const dy = e.clientY - ui.dragStart.y;
    board.settings.coverX = Math.max(0, Math.min(100, ui.dragStart.startX - dx * 0.18));
    board.settings.coverY = Math.max(0, Math.min(100, ui.dragStart.startY - dy * 0.28));
    syncCoverSliders();
  });
  hero.addEventListener('pointerup', () => {
    ui.dragStart = null;
  });

  // Settings Modal (Roster + Password + Export/Import)
  document.getElementById('rosterList').addEventListener('click', (e) => {
    const moveBtn = e.target.closest('[data-roster-move]');
    if (moveBtn) {
      const [idxStr, dirStr] = moveBtn.dataset.rosterMove.split('|');
      const idx = Number(idxStr);
      const target = idx + Number(dirStr);
      if (target >= 0 && target < board.students.length) {
        const tmp = board.students[idx];
        board.students[idx] = board.students[target];
        board.students[target] = tmp;
        renderRosterList();
        renderAll();
        scheduleSave();
      }
      return;
    }
    const delBtn = e.target.closest('[data-roster-del]');
    if (delBtn && board.students.length > 1) {
      const sid = delBtn.dataset.rosterDel;
      board.students = board.students.filter((s) => s.id !== sid);
      renderRosterList();
      renderAll();
      scheduleSave();
    }
  });

  document.getElementById('btnAddStudent').addEventListener('click', () => {
    const inp = document.getElementById('inputNewStudentName');
    const name = inp.value.trim();
    if (!name) return;
    const newStu = {
      id: `stu_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      ...createDefaultStudentAppearance(),
    };
    board.students.push(newStu);
    // Assign fixed six habits only when today is editable
    const todayISO = getTodayISO();
    if (isDateEditable(todayISO)) {
      const rec = ensureStudentDay(todayISO, newStu.id);
      rec.items = FIXED_SIX_HABITS.map((h, i) => ({
        id: `t_${Date.now()}_${i}`,
        title: h.title,
        category: h.category,
        done: false,
      }));
    }
    inp.value = '';
    renderRosterList();
    renderAll();
    scheduleSave();
    showToast(`已新增學生「${name}」`);
  });

  document.getElementById('btnSaveSettingsMeta').addEventListener('click', () => {
    board.settings.boardTitle = document.getElementById('inputBoardTitle').value.trim() || '班級習慣打卡板';
    board.settings.subtitle = document.getElementById('inputBoardSubtitle').value.trim() || '五年級班級常規與習慣培養';
    document.querySelectorAll('[data-roster-rename]').forEach((inp) => {
      const stu = board.students.find((s) => s.id === inp.dataset.rosterRename);
      if (stu && inp.value.trim()) stu.name = inp.value.trim();
    });
    document.getElementById('modalSettings').classList.add('hidden');
    renderAll();
    scheduleSave();
    showToast('班級設定已儲存');
  });

  // Password configuration
  document.getElementById('btnSavePassword').addEventListener('click', async () => {
    const pwd = document.getElementById('inputSitePassword').value.trim();
    if (!pwd || pwd.length < 4) {
      showToast('請輸入至少 4 碼的新密碼');
      return;
    }
    if (ui.cloudMode) {
      const oldPwd = getSessionCloudPwd();
      const res = await cloudRpc('change_habit_board_password', {
        p_old_password: oldPwd,
        p_new_password: pwd,
      });
      if (!res.ok || !res.json?.ok) {
        showToast('更新雲端密碼失敗，請稍後再試');
        return;
      }
      sessionStorage.setItem(CLOUD_PWD_SESSION_KEY, pwd);
      document.getElementById('inputSitePassword').value = '';
      updatePwdStatusUI();
      showToast('🔒 雲端密碼已更新（所有裝置立即生效）');
      return;
    }
    if (ui.serverMode) {
      const res = await fetch('/api/auth/configure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: true, password: pwd }),
      });
      if (!res.ok) return showToast('密碼設定失敗');
    } else {
      localStorage.setItem(LOCAL_PWD_KEY, pwd);
      sessionStorage.setItem('g5_local_unlocked', '1');
    }
    ui.authEnabled = true;
    document.getElementById('inputSitePassword').value = '';
    updatePwdStatusUI();
    showToast('🔒 已啟用網站密碼保護');
  });

  document.getElementById('btnDisablePassword').addEventListener('click', async () => {
    if (ui.cloudMode) {
      showToast('為保護全班雲端資料安全，雲端模式需保持密碼保護（可隨時更換新密碼）');
      return;
    }
    if (ui.serverMode) {
      await fetch('/api/auth/configure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: false, password: '' }),
      });
    } else {
      localStorage.removeItem(LOCAL_PWD_KEY);
      localStorage.removeItem(LOCAL_PWD_HASH_KEY);
      sessionStorage.removeItem('g5_local_unlocked');
    }
    ui.authEnabled = false;
    updatePwdStatusUI();
    showToast('已關閉網站密碼保護');
  });

  document.getElementById('btnLockNow').addEventListener('click', async () => {
    if (!ui.authEnabled) return;
    if (ui.cloudMode) {
      stopCloudRealtime();
      sessionStorage.removeItem(CLOUD_PWD_SESSION_KEY);
      board = null;
    } else if (ui.serverMode) {
      await fetch('/api/auth/logout', { method: 'POST' });
    } else {
      sessionStorage.removeItem('g5_local_unlocked');
    }
    document.getElementById('modalSettings').classList.add('hidden');
    showAuthGate();
  });

  // Backup Export / Import / CSV Merge / Demo / Clear
  document.getElementById('inputImportCsv').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const res = mergeLegacyCsvText(String(reader.result || ''));
        renderAll();
        renderRosterList();
        scheduleSave();
        showToast(`📥 已匯入 ${res.datesCount} 天、共 ${res.tasksAdded} 筆任務紀錄（略過重複 ${res.skipped} 筆）`);
      } catch {
        showToast('CSV 檔案格式無法解析，請確認欄位名稱。');
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  });

  document.getElementById('btnExportJson').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(board, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `grade-five-habit-board-${formatDateISO(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('inputImportJson').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!Array.isArray(parsed.students) || !parsed.records) throw new Error('Invalid');
        board = parsed;
        renderAll();
        renderRosterList();
        persistNow(true);
        showToast('備份資料還原成功！');
      } catch {
        showToast('備份檔案格式不正確');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  document.getElementById('btnLoadDemo').addEventListener('click', () => {
    board = createDemoBoardData();
    ui.viewDate = getMaxEditableDate();
    renderAll();
    renderRosterList();
    persistNow(true);
    showToast('✨ 已載入完整示範資料');
  });

  document.getElementById('btnClearRecords').addEventListener('click', () => {
    const today = getMaxEditableDate();
    board.records = { [today]: {} };
    for (const stu of board.students) {
      board.records[today][stu.id] = {
        exempt: false,
        items: FIXED_SIX_HABITS.map((h, i) => ({
          id: `t_${Date.now()}_${stu.id}_${i}`,
          title: h.title,
          category: h.category,
          done: false,
        })),
      };
    }
    ui.viewDate = today;
    renderAll();
    persistNow(true);
    showToast('已清空歷史紀錄並建立今日六項固定任務');
  });

  // Modal Close Buttons & Backdrop Click
  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.close).classList.add('hidden');
    });
  });
  document.querySelectorAll('.modal-backdrop').forEach((bg) => {
    bg.addEventListener('click', (e) => {
      if (e.target === bg) bg.classList.add('hidden');
    });
  });

  // Toast Undo Button
  document.getElementById('toastAction').addEventListener('click', () => {
    if (typeof ui.undoAction === 'function') ui.undoAction();
    document.getElementById('toastBar').classList.add('hidden');
    ui.undoAction = null;
  });
}

function switchTab(tab) {
  ui.activeTab = tab;
  document.getElementById('tabDaily').classList.toggle('active', tab === 'daily');
  document.getElementById('tabMonthly').classList.toggle('active', tab === 'monthly');
  document.getElementById('tabNotice').classList.toggle('active', tab === 'notice');
  document.getElementById('viewDaily').classList.toggle('hidden', tab !== 'daily');
  document.getElementById('viewMonthly').classList.toggle('hidden', tab !== 'monthly');
  document.getElementById('viewNotice').classList.toggle('hidden', tab !== 'notice');
  if (tab === 'monthly') renderMonthlyView();
  else if (tab === 'notice') renderNoticeboardView();
  else renderDailyView();
}

function renderAll() {
  applyThemeAndHero();
  renderTaskDrawerOptions();
  renderDailyView();
  if (ui.activeTab === 'monthly') renderMonthlyView();
  if (ui.activeTab === 'notice') renderNoticeboardView();
}

// ==========================================================================
// TAB 3: ClassroomScreen-style Noticeboard & Interactive Classroom Widgets
// ==========================================================================

function ensureNoticeboard() {
  if (!board.noticeboard || !Array.isArray(board.noticeboard.cards)) {
    board.noticeboard = createDefaultNoticeboard();
  }
  if (!board.noticeboard.widgets) {
    board.noticeboard.widgets = createDefaultNoticeboard().widgets;
  }
  return board.noticeboard;
}

function sanitizeNoticeHtml(rawHtml) {
  const tpl = document.createElement('template');
  tpl.innerHTML = String(rawHtml || '');
  const allowedTags = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'MARK', 'BR', 'P', 'DIV', 'UL', 'OL', 'LI', 'SPAN', 'FONT']);

  function cleanNode(node) {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent || '');
    if (node.nodeType !== Node.ELEMENT_NODE) return document.createTextNode('');

    const tag = node.tagName.toUpperCase();
    if (!allowedTags.has(tag)) {
      const frag = document.createDocumentFragment();
      for (const child of Array.from(node.childNodes)) frag.appendChild(cleanNode(child));
      return frag;
    }

    const outTag = tag === 'FONT' ? 'SPAN' : tag;
    const el = document.createElement(outTag);

    // Keep only safe color / background-color styles
    if (tag === 'FONT' && node.getAttribute('color')) {
      const c = node.getAttribute('color').trim();
      if (/^(#[0-9a-fA-F]{3,8}|rgb\([0-9,\s]+\)|[a-zA-Z]+)$/.test(c)) {
        el.style.color = c;
      }
    }
    if (node.style) {
      if (node.style.color) el.style.color = node.style.color;
      if (node.style.backgroundColor) el.style.backgroundColor = node.style.backgroundColor;
      if (node.style.fontWeight) el.style.fontWeight = node.style.fontWeight;
      if (node.style.textDecoration) el.style.textDecoration = node.style.textDecoration;
    }

    for (const child of Array.from(node.childNodes)) {
      el.appendChild(cleanNode(child));
    }
    return el;
  }

  const wrapper = document.createElement('div');
  for (const child of Array.from(tpl.content.childNodes)) {
    wrapper.appendChild(cleanNode(child));
  }
  return wrapper.innerHTML;
}

function getSelectionInside(editorEl) {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
  const range = sel.getRangeAt(0);
  if (editorEl.contains(range.commonAncestorContainer)) return range;
  return null;
}

function updateClockDisplay() {
  if (!board) return;
  const nb = ensureNoticeboard();
  const now = new Date();
  const use24 = nb.widgets.clock24h !== false;
  let hh = now.getHours();
  let prefix = '';
  if (!use24) {
    prefix = hh >= 12 ? '下午 ' : '上午 ';
    hh = hh % 12 || 12;
  }
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const timeEl = document.getElementById('cwClockTime');
  const dateEl = document.getElementById('cwClockDate');
  const fmtBtn = document.getElementById('btnClockFormat');
  const clockSize = Math.max(24, Math.min(110, Number(nb.widgets.clockSize) || 48));
  const sizeSlider = document.getElementById('rangeClockSize');
  const sizeLabel = document.getElementById('valClockSize');
  if (timeEl) {
    timeEl.textContent = `${prefix}${String(hh).padStart(2, '0')}:${mm}:${ss}`;
    timeEl.style.fontSize = `${clockSize}px`;
  }
  if (dateEl) {
    dateEl.textContent = formatChineseDate(formatDateISO(now));
    dateEl.style.fontSize = `${Math.max(12, Math.round(clockSize * 0.28))}px`;
  }
  if (sizeSlider && document.activeElement !== sizeSlider) {
    sizeSlider.value = String(clockSize);
  }
  if (sizeLabel) sizeLabel.textContent = `${clockSize}px`;
  if (fmtBtn) fmtBtn.textContent = use24 ? '24H' : '12H';
}

function formatTimerClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function updateTimerDisplay() {
  const disp = document.getElementById('cwTimerDisplay');
  const startBtn = document.getElementById('btnTimerStart');
  if (disp) {
    disp.textContent = formatTimerClock(ui.timerSecondsLeft);
    disp.classList.toggle('urgent', ui.timerSecondsLeft > 0 && ui.timerSecondsLeft <= 10);
  }
  if (startBtn) {
    startBtn.textContent = ui.timerInterval ? '⏸ 暫停' : '▶ 開始';
  }
}

function syncPickerPool() {
  if (!board) return;
  const validIds = new Set(board.students.map((s) => s.id));
  ui.pickerRemainingIds = ui.pickerRemainingIds.filter((id) => validIds.has(id));
  if (ui.pickerRemainingIds.length === 0) {
    ui.pickerRemainingIds = board.students.map((s) => s.id);
  }
  const lbl = document.getElementById('cwPickerPoolLabel');
  if (lbl) lbl.textContent = `不重複抽籤（剩餘 ${ui.pickerRemainingIds.length} 人）`;
}

function renderNoticeWidgets() {
  const nb = ensureNoticeboard();
  const w = nb.widgets;

  const anyOpen = Boolean(w.clock || w.timer || w.signal || w.picker);
  document.getElementById('noticeWidgetsRow').classList.toggle('hidden', !anyOpen);

  document.getElementById('widgetClock').classList.toggle('hidden', !w.clock);
  document.getElementById('widgetTimer').classList.toggle('hidden', !w.timer);
  document.getElementById('widgetSignal').classList.toggle('hidden', !w.signal);
  document.getElementById('widgetPicker').classList.toggle('hidden', !w.picker);

  document.getElementById('btnWidgetClock').classList.toggle('active', Boolean(w.clock));
  document.getElementById('btnWidgetTimer').classList.toggle('active', Boolean(w.timer));
  document.getElementById('btnWidgetSignal').classList.toggle('active', Boolean(w.signal));
  document.getElementById('btnWidgetPicker').classList.toggle('active', Boolean(w.picker));

  // Clock loop
  if (w.clock && ui.activeTab === 'notice') {
    updateClockDisplay();
    if (!ui.clockTimer) ui.clockTimer = setInterval(updateClockDisplay, 1000);
  } else if (ui.clockTimer) {
    clearInterval(ui.clockTimer);
    ui.clockTimer = null;
  }

  // Timer
  updateTimerDisplay();

  // Traffic Light & Work Symbols
  document.querySelectorAll('[data-tl]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tl === (w.trafficLight || 'green'));
  });
  document.querySelectorAll('[data-ws]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.ws === (w.workSymbol || 'quiet'));
  });

  // Random Name Picker
  syncPickerPool();
}

function renderNoticeboardView() {
  const nb = ensureNoticeboard();
  renderNoticeWidgets();

  // Sort pinned cards first while preserving relative order
  const ordered = [
    ...nb.cards.filter((c) => c.pinned),
    ...nb.cards.filter((c) => !c.pinned),
  ];

  const grid = document.getElementById('noticeCardsGrid');
  if (ordered.length === 0) {
    grid.innerHTML = `
      <div class="panel" style="grid-column:1/-1; text-align:center; padding:40px 20px; color:var(--text-muted);">
        <div style="font-size:2rem; margin-bottom:8px;">📢</div>
        <div style="font-weight:700; margin-bottom:6px;">目前還沒有公告事項或聯絡簿卡片</div>
        <div style="font-size:0.86rem;">點上方「＋ 當日聯絡簿」或「＋ 臨時提醒事項」開始建立吧！</div>
      </div>
    `;
    return;
  }

  grid.innerHTML = ordered
    .map((card, idx) => {
      const bgTheme = NOTICE_BG_THEMES.find((b) => b.id === card.bgId) || NOTICE_BG_THEMES[0];
      const fontSize = Math.max(14, Math.min(56, Number(card.fontSize) || 22));
      const textColor = card.textColor || bgTheme.defaultText;
      const align = card.align === 'center' ? 'center' : 'left';
      const isContact = card.type === 'contact';
      const safeHtml = sanitizeNoticeHtml(card.html || '');

      const toolsCollapsed = Boolean(card.toolsCollapsed);
      return `
        <article class="notice-card ${card.wide ? 'is-wide' : ''} ${card.pinned ? 'is-pinned' : ''} ${bgTheme.dark ? 'is-dark-board' : ''} ${toolsCollapsed ? 'tools-collapsed' : ''}"
                 data-notice-id="${card.id}"
                 style="background:${bgTheme.bg}; color:${bgTheme.defaultText};">
          <div class="nc-head">
            <div class="nc-title-group">
              <span class="nc-badge">${isContact ? '📖 聯絡簿' : '📢 提醒'}</span>
              <input type="text" class="nc-title-input" data-nc-title="${card.id}" value="${escapeHtml(card.title || '')}" placeholder="輸入公告標題..." />
            </div>
            <div class="nc-head-actions">
              <button type="button" class="nc-icon-btn ${!toolsCollapsed ? 'active' : ''}" data-nc-action="toggle-tools" data-nc-id="${card.id}" title="${toolsCollapsed ? '展開編輯工具列' : '收合編輯工具列（放大內容空間）'}">🎨</button>
              <button type="button" class="nc-icon-btn ${card.pinned ? 'active' : ''}" data-nc-action="pin" data-nc-id="${card.id}" title="置頂卡片">📌</button>
              <button type="button" class="nc-icon-btn ${card.wide ? 'active' : ''}" data-nc-action="wide" data-nc-id="${card.id}" title="切換全寬／半寬">${card.wide ? '⤢ 半寬' : '⤢ 全寬'}</button>
              <button type="button" class="nc-icon-btn" data-nc-action="move-up" data-nc-id="${card.id}" ${idx === 0 ? 'disabled' : ''} title="往前移">←</button>
              <button type="button" class="nc-icon-btn" data-nc-action="move-down" data-nc-id="${card.id}" ${idx === ordered.length - 1 ? 'disabled' : ''} title="往後移">→</button>
              <button type="button" class="nc-icon-btn" data-nc-action="delete" data-nc-id="${card.id}" title="刪除卡片">🗑️</button>
            </div>
          </div>

          <div class="nc-toolbar" data-nc-toolbar="${card.id}">
            <!-- Font Size Controls -->
            <div class="nc-tool-group" title="調整字體大小">
              <button type="button" class="nc-icon-btn" data-nc-size-delta="-2" data-nc-id="${card.id}">A-</button>
              <input type="range" min="14" max="56" step="2" value="${fontSize}" data-nc-size-slider="${card.id}" style="width:44px; height:14px;" aria-label="字體大小" />
              <span class="nc-size-readout" data-nc-size-label="${card.id}">${fontSize}px</span>
              <button type="button" class="nc-icon-btn" data-nc-size-delta="2" data-nc-id="${card.id}">A+</button>
            </div>

            <span class="nc-tool-sep"></span>

            <!-- Text Color Swatches + Custom Color Picker -->
            <div class="nc-tool-group" title="文字顏色（選取局部文字可只改該段顏色）">
              ${NOTICE_TEXT_COLORS.map(
                (tc) => `<button type="button" class="nc-color-dot ${textColor.toLowerCase() === tc.color.toLowerCase() ? 'active' : ''}" data-nc-color="${tc.color}" data-nc-id="${card.id}" style="background:${tc.color};" title="${tc.name}"></button>`
              ).join('')}
              <input type="color" class="nc-color-picker" value="${/^#[0-9a-fA-F]{6}$/.test(textColor) ? textColor : '#1e293b'}" data-nc-custom-color="${card.id}" title="自訂文字顏色" />
            </div>

            <span class="nc-tool-sep"></span>

            <!-- Rich Text Formatting -->
            <div class="nc-tool-group">
              <button type="button" class="nc-icon-btn" data-nc-cmd="bold" data-nc-id="${card.id}" title="粗體"><strong>B</strong></button>
              <button type="button" class="nc-icon-btn" data-nc-cmd="underline" data-nc-id="${card.id}" title="底線"><u>U</u></button>
              <button type="button" class="nc-icon-btn" data-nc-cmd="highlight" data-nc-id="${card.id}" title="螢光重點標記">🖍️</button>
              <button type="button" class="nc-icon-btn" data-nc-cmd="insertUnorderedList" data-nc-id="${card.id}" title="項目符號">•</button>
              <button type="button" class="nc-icon-btn" data-nc-cmd="insertOrderedList" data-nc-id="${card.id}" title="數字編號">1.</button>
              <button type="button" class="nc-icon-btn ${align === 'center' ? 'active' : ''}" data-nc-action="align" data-nc-id="${card.id}" title="切換置左／置中">${align === 'center' ? '中' : '左'}</button>
            </div>

            <span class="nc-tool-sep"></span>

            <!-- Card Background Palette -->
            <div class="nc-tool-group" title="切換卡片底色（含黑板模式）">
              ${NOTICE_BG_THEMES.map(
                (b) => `<button type="button" class="nc-bg-chip ${b.id === bgTheme.id ? 'active' : ''}" data-nc-bg="${b.id}" data-nc-id="${card.id}" style="background:${b.bg};" title="${b.name}"></button>`
              ).join('')}
            </div>
          </div>

          <div class="nc-editor"
               contenteditable="true"
               data-nc-editor="${card.id}"
               data-placeholder="${isContact ? '在此輸入今日回家作業、攜帶物品或家長簽名事項...' : '在此輸入臨時提醒事項（可選取文字局部改色或調大字體投影給全班看）...'}"
               style="font-size:${fontSize}px; color:${textColor}; text-align:${align};">${safeHtml}</div>

          ${
            isContact
              ? `
                <div class="nc-templates">
                  <span style="opacity:0.7; font-weight:700;">快速插入：</span>
                  <button type="button" class="nc-icon-btn" data-nc-tpl="📝 回家作業：" data-nc-id="${card.id}">📝 回家作業</button>
                  <button type="button" class="nc-icon-btn" data-nc-tpl="🎒 明日攜帶：" data-nc-id="${card.id}">🎒 明日攜帶</button>
                  <button type="button" class="nc-icon-btn" data-nc-tpl="📌 請家長簽名：" data-nc-id="${card.id}">📌 家長簽名</button>
                </div>
              `
              : ''
          }
        </article>
      `;
    })
    .join('');
}

function toggleNoticeFullscreen(forceState = null) {
  const workspace = document.getElementById('viewNotice');
  const next = forceState === null ? !ui.noticeFullscreen : Boolean(forceState);
  ui.noticeFullscreen = next;
  workspace.classList.toggle('is-fullscreen', next);
  document.getElementById('btnNoticeFullscreen').textContent = next ? '✕ 退出全螢幕' : '🖥️ 全螢幕投影';

  if (next) {
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  } else if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => {});
  }
}

function bindNoticeEvents() {
  let savedCustomColorRange = null;

  // Add Contact Book / Temporary Reminder Cards
  document.getElementById('btnAddContactCard').addEventListener('click', () => {
    const nb = ensureNoticeboard();
    const today = formatDateISO(new Date());
    nb.cards.unshift({
      id: `nc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'contact',
      title: `📖 今日聯絡簿（${today.slice(5).replace('-', '/')}）`,
      html: '<ol><li></li></ol>',
      fontSize: 24,
      textColor: '#fefce8',
      bgId: 'chalk',
      align: 'left',
      wide: false,
      pinned: true,
    });
    renderNoticeboardView();
    scheduleSave();
    showToast('已新增「當日聯絡簿」卡片');
  });

  document.getElementById('btnAddReminderCard').addEventListener('click', () => {
    const nb = ensureNoticeboard();
    nb.cards.unshift({
      id: `nc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'reminder',
      title: '📢 臨時提醒事項',
      html: '',
      fontSize: 24,
      textColor: '#422006',
      bgId: 'sticky',
      align: 'left',
      wide: false,
      pinned: false,
    });
    renderNoticeboardView();
    scheduleSave();
    showToast('已新增「臨時提醒事項」卡片');
  });

  // Widget Toggle Buttons
  const toggleWidget = (key) => {
    const nb = ensureNoticeboard();
    nb.widgets[key] = !nb.widgets[key];
    renderNoticeWidgets();
    scheduleSave();
  };
  document.getElementById('btnWidgetClock').addEventListener('click', () => toggleWidget('clock'));
  document.getElementById('btnWidgetTimer').addEventListener('click', () => toggleWidget('timer'));
  document.getElementById('btnWidgetSignal').addEventListener('click', () => toggleWidget('signal'));
  document.getElementById('btnWidgetPicker').addEventListener('click', () => toggleWidget('picker'));

  document.querySelectorAll('[data-close-widget]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nb = ensureNoticeboard();
      nb.widgets[btn.dataset.closeWidget] = false;
      renderNoticeWidgets();
      scheduleSave();
    });
  });

  // Fullscreen Projector Mode
  document.getElementById('btnNoticeFullscreen').addEventListener('click', () => toggleNoticeFullscreen());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && ui.noticeFullscreen) toggleNoticeFullscreen(false);
  });
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && ui.noticeFullscreen) {
      toggleNoticeFullscreen(false);
    }
  });

  // Clock Format & Font Size Controls
  const applyClockSize = (val) => {
    const nb = ensureNoticeboard();
    const sz = Math.max(24, Math.min(110, Number(val) || 48));
    nb.widgets.clockSize = sz;
    const slider = document.getElementById('rangeClockSize');
    if (slider) slider.value = String(sz);
    updateClockDisplay();
    scheduleSave();
  };
  document.getElementById('btnClockSizeDown').addEventListener('click', () => {
    const nb = ensureNoticeboard();
    applyClockSize((Number(nb.widgets.clockSize) || 48) - 6);
  });
  document.getElementById('btnClockSizeUp').addEventListener('click', () => {
    const nb = ensureNoticeboard();
    applyClockSize((Number(nb.widgets.clockSize) || 48) + 6);
  });
  const clockSlider = document.getElementById('rangeClockSize');
  clockSlider.addEventListener('input', (e) => applyClockSize(e.target.value));
  clockSlider.addEventListener('change', (e) => applyClockSize(e.target.value));
  document.getElementById('btnClockFormat').addEventListener('click', () => {
    const nb = ensureNoticeboard();
    nb.widgets.clock24h = nb.widgets.clock24h === false;
    updateClockDisplay();
    scheduleSave();
  });

  // Countdown Timer Controls
  const setTimerMinutes = (mins) => {
    const m = Math.max(1, Math.min(120, Number(mins) || 5));
    if (ui.timerInterval) {
      clearInterval(ui.timerInterval);
      ui.timerInterval = null;
    }
    ui.timerInitialSeconds = m * 60;
    ui.timerSecondsLeft = m * 60;
    document.getElementById('cwTimerCustomMin').value = String(m);
    updateTimerDisplay();
  };

  document.querySelectorAll('[data-timer-min]').forEach((btn) => {
    btn.addEventListener('click', () => setTimerMinutes(btn.dataset.timerMin));
  });
  document.getElementById('btnTimerSet').addEventListener('click', () => {
    setTimerMinutes(document.getElementById('cwTimerCustomMin').value);
  });
  document.getElementById('btnTimerStart').addEventListener('click', () => {
    if (ui.timerInterval) {
      clearInterval(ui.timerInterval);
      ui.timerInterval = null;
      updateTimerDisplay();
      return;
    }
    if (ui.timerSecondsLeft <= 0) {
      ui.timerSecondsLeft = ui.timerInitialSeconds;
    }
    ui.timerInterval = setInterval(() => {
      ui.timerSecondsLeft -= 1;
      updateTimerDisplay();
      if (ui.timerSecondsLeft <= 0) {
        clearInterval(ui.timerInterval);
        ui.timerInterval = null;
        updateTimerDisplay();
        playSound(true);
        showToast('⏱️ 倒數計時時間到！');
      }
    }, 1000);
    updateTimerDisplay();
  });
  document.getElementById('btnTimerReset').addEventListener('click', () => {
    if (ui.timerInterval) {
      clearInterval(ui.timerInterval);
      ui.timerInterval = null;
    }
    ui.timerSecondsLeft = ui.timerInitialSeconds;
    updateTimerDisplay();
  });

  // Traffic Light & Work Symbols (Cloud-synced)
  document.querySelectorAll('[data-tl]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nb = ensureNoticeboard();
      nb.widgets.trafficLight = btn.dataset.tl;
      renderNoticeWidgets();
      scheduleSave();
    });
  });
  document.querySelectorAll('[data-ws]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nb = ensureNoticeboard();
      nb.widgets.workSymbol = btn.dataset.ws;
      renderNoticeWidgets();
      scheduleSave();
    });
  });

  // Random Name Picker
  document.getElementById('btnPickerSpin').addEventListener('click', (e) => {
    if (ui.pickerSpinning || !board?.students?.length) return;
    const noRepeat = document.getElementById('chkPickerNoRepeat').checked;
    syncPickerPool();
    const pool = noRepeat
      ? board.students.filter((s) => ui.pickerRemainingIds.includes(s.id))
      : board.students;
    if (!pool.length) return;

    ui.pickerSpinning = true;
    const stage = document.getElementById('cwPickerResult');
    let ticks = 0;
    const maxTicks = 14;
    const spinTimer = setInterval(() => {
      const randomPreview = pool[Math.floor(Math.random() * pool.length)];
      stage.textContent = `✨ ${randomPreview.name}`;
      ticks += 1;
      if (ticks >= maxTicks) {
        clearInterval(spinTimer);
        const winner = pool[Math.floor(Math.random() * pool.length)];
        stage.textContent = `🎉 ${winner.name}`;
        if (noRepeat) {
          ui.pickerRemainingIds = ui.pickerRemainingIds.filter((id) => id !== winner.id);
          syncPickerPool();
        }
        playSound(true);
        const rect = e.currentTarget.getBoundingClientRect();
        launchConfetti(rect.left + rect.width / 2, rect.top, 20);
        ui.pickerSpinning = false;
      }
    }, 75);
  });

  document.getElementById('btnPickerReset').addEventListener('click', () => {
    ui.pickerRemainingIds = (board?.students || []).map((s) => s.id);
    syncPickerPool();
    document.getElementById('cwPickerResult').textContent = '點擊開始抽籤';
  });

  // Notice Cards Grid Delegation
  const grid = document.getElementById('noticeCardsGrid');

  // Keep text selection alive when clicking toolbar buttons
  grid.addEventListener('mousedown', (e) => {
    if (e.target.closest('[data-nc-color], [data-nc-cmd], [data-nc-tpl]')) {
      e.preventDefault();
    }
    const picker = e.target.closest('[data-nc-custom-color]');
    if (picker) {
      const editor = grid.querySelector(`[data-nc-editor="${picker.dataset.ncCustomColor}"]`);
      const range = editor ? getSelectionInside(editor) : null;
      savedCustomColorRange = range ? { cardId: picker.dataset.ncCustomColor, range: range.cloneRange() } : null;
    }
  });

  // Live typing inside card title or rich-text editor
  grid.addEventListener('input', (e) => {
    const nb = ensureNoticeboard();

    const titleInp = e.target.closest('[data-nc-title]');
    if (titleInp) {
      const card = nb.cards.find((c) => c.id === titleInp.dataset.ncTitle);
      if (card) {
        card.title = titleInp.value;
        scheduleSave();
      }
      return;
    }

    const editor = e.target.closest('[data-nc-editor]');
    if (editor) {
      const card = nb.cards.find((c) => c.id === editor.dataset.ncEditor);
      if (card) {
        card.html = sanitizeNoticeHtml(editor.innerHTML);
        scheduleSave();
      }
      return;
    }

    const sizeSlider = e.target.closest('[data-nc-size-slider]');
    if (sizeSlider) {
      const cid = sizeSlider.dataset.ncSizeSlider;
      const card = nb.cards.find((c) => c.id === cid);
      if (!card) return;
      const sz = Math.max(14, Math.min(56, Number(sizeSlider.value) || 22));
      card.fontSize = sz;
      const ed = grid.querySelector(`[data-nc-editor="${cid}"]`);
      const lbl = grid.querySelector(`[data-nc-size-label="${cid}"]`);
      if (ed) ed.style.fontSize = `${sz}px`;
      if (lbl) lbl.textContent = `${sz}px`;
      scheduleSave();
      return;
    }

    const customColor = e.target.closest('[data-nc-custom-color]');
    if (customColor) {
      const cid = customColor.dataset.ncCustomColor;
      const card = nb.cards.find((c) => c.id === cid);
      const ed = grid.querySelector(`[data-nc-editor="${cid}"]`);
      if (!card || !ed) return;
      const val = customColor.value;
      if (savedCustomColorRange && savedCustomColorRange.cardId === cid) {
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(savedCustomColorRange.range);
        document.execCommand('foreColor', false, val);
        card.html = sanitizeNoticeHtml(ed.innerHTML);
      } else {
        card.textColor = val;
        ed.style.color = val;
      }
      scheduleSave();
    }
  });

  // Toolbar & Card Header Actions
  grid.addEventListener('click', (e) => {
    const nb = ensureNoticeboard();

    // Font Size +/- Buttons
    const sizeDeltaBtn = e.target.closest('[data-nc-size-delta]');
    if (sizeDeltaBtn) {
      const cid = sizeDeltaBtn.dataset.ncId;
      const card = nb.cards.find((c) => c.id === cid);
      if (!card) return;
      const sz = Math.max(14, Math.min(56, (Number(card.fontSize) || 22) + Number(sizeDeltaBtn.dataset.ncSizeDelta)));
      card.fontSize = sz;
      const ed = grid.querySelector(`[data-nc-editor="${cid}"]`);
      const lbl = grid.querySelector(`[data-nc-size-label="${cid}"]`);
      const sl = grid.querySelector(`[data-nc-size-slider="${cid}"]`);
      if (ed) ed.style.fontSize = `${sz}px`;
      if (lbl) lbl.textContent = `${sz}px`;
      if (sl) sl.value = String(sz);
      scheduleSave();
      return;
    }

    // Text Color Swatches (selected range OR full card)
    const colorBtn = e.target.closest('[data-nc-color]');
    if (colorBtn) {
      const cid = colorBtn.dataset.ncId;
      const col = colorBtn.dataset.ncColor;
      const card = nb.cards.find((c) => c.id === cid);
      const ed = grid.querySelector(`[data-nc-editor="${cid}"]`);
      if (!card || !ed) return;

      if (getSelectionInside(ed)) {
        document.execCommand('foreColor', false, col);
        card.html = sanitizeNoticeHtml(ed.innerHTML);
      } else {
        card.textColor = col;
        ed.style.color = col;
        grid.querySelectorAll(`[data-nc-toolbar="${cid}"] [data-nc-color]`).forEach((b) => {
          b.classList.toggle('active', b.dataset.ncColor.toLowerCase() === col.toLowerCase());
        });
        const picker = grid.querySelector(`[data-nc-custom-color="${cid}"]`);
        if (picker && /^#[0-9a-fA-F]{6}$/.test(col)) picker.value = col;
      }
      scheduleSave();
      return;
    }

    // Rich-text formatting commands
    const cmdBtn = e.target.closest('[data-nc-cmd]');
    if (cmdBtn) {
      const cid = cmdBtn.dataset.ncId;
      const cmd = cmdBtn.dataset.ncCmd;
      const card = nb.cards.find((c) => c.id === cid);
      const ed = grid.querySelector(`[data-nc-editor="${cid}"]`);
      if (!card || !ed) return;
      ed.focus();
      if (cmd === 'highlight') {
        const bgTheme = NOTICE_BG_THEMES.find((b) => b.id === card.bgId) || NOTICE_BG_THEMES[0];
        document.execCommand('hiliteColor', false, bgTheme.dark ? '#b45309' : '#fef08a');
      } else {
        document.execCommand(cmd, false, null);
      }
      card.html = sanitizeNoticeHtml(ed.innerHTML);
      scheduleSave();
      return;
    }

    // Contact Book Quick-Insert Templates
    const tplBtn = e.target.closest('[data-nc-tpl]');
    if (tplBtn) {
      const cid = tplBtn.dataset.ncId;
      const card = nb.cards.find((c) => c.id === cid);
      const ed = grid.querySelector(`[data-nc-editor="${cid}"]`);
      if (!card || !ed) return;
      const line = document.createElement('div');
      line.innerHTML = `<strong>${escapeHtml(tplBtn.dataset.ncTpl)}</strong> `;
      ed.appendChild(line);
      ed.focus();
      card.html = sanitizeNoticeHtml(ed.innerHTML);
      scheduleSave();
      return;
    }

    // Card Background Theme Switcher
    const bgBtn = e.target.closest('[data-nc-bg]');
    if (bgBtn) {
      const cid = bgBtn.dataset.ncId;
      const newBgId = bgBtn.dataset.ncBg;
      const card = nb.cards.find((c) => c.id === cid);
      if (!card) return;
      const oldBg = NOTICE_BG_THEMES.find((b) => b.id === card.bgId) || NOTICE_BG_THEMES[0];
      const newBg = NOTICE_BG_THEMES.find((b) => b.id === newBgId) || NOTICE_BG_THEMES[0];
      card.bgId = newBg.id;
      // Auto-adapt default text color when flipping between light paper and dark chalkboard
      if (oldBg.dark !== newBg.dark || card.textColor === oldBg.defaultText) {
        card.textColor = newBg.defaultText;
      }
      renderNoticeboardView();
      scheduleSave();
      return;
    }

    // Header actions: pin / wide / align / move / delete
    const actBtn = e.target.closest('[data-nc-action]');
    if (actBtn && !actBtn.disabled) {
      const cid = actBtn.dataset.ncId;
      const act = actBtn.dataset.ncAction;
      const idx = nb.cards.findIndex((c) => c.id === cid);
      if (idx === -1) return;
      const card = nb.cards[idx];

      if (act === 'toggle-tools') {
        const cardEl = grid.querySelector(`[data-notice-id="${cid}"]`);
        if (ui.noticeFullscreen && cardEl) {
          cardEl.classList.toggle('tools-force-open');
          return;
        }
        card.toolsCollapsed = !card.toolsCollapsed;
      } else if (act === 'pin') {
        card.pinned = !card.pinned;
      } else if (act === 'wide') {
        card.wide = !card.wide;
      } else if (act === 'align') {
        card.align = card.align === 'center' ? 'left' : 'center';
      } else if (act === 'move-up' && idx > 0) {
        [nb.cards[idx - 1], nb.cards[idx]] = [nb.cards[idx], nb.cards[idx - 1]];
      } else if (act === 'move-down' && idx < nb.cards.length - 1) {
        [nb.cards[idx], nb.cards[idx + 1]] = [nb.cards[idx + 1], nb.cards[idx]];
      } else if (act === 'delete') {
        const [removed] = nb.cards.splice(idx, 1);
        renderNoticeboardView();
        scheduleSave();
        showToast(`已刪除「${removed.title || '公告卡片'}」`, '復原', () => {
          nb.cards.splice(idx, 0, removed);
          renderNoticeboardView();
          scheduleSave();
        });
        return;
      }

      renderNoticeboardView();
      scheduleSave();
    }
  });
}

// ---------- Boot ----------
async function init() {
  bindEvents();
  const authorized = await detectServerAndAuth();
  if (!authorized) {
    showAuthGate();
    return;
  }
  const ok = await loadBoardData();
  if (ok) renderAll();

  // Auto-unlock "準時刷牙" at 12:00 sharp and refresh lock state if date rolls over
  let lastAfterNoon = new Date().getHours() >= 12;
  let lastDay = getTodayISO();
  setInterval(() => {
    if (!board) return;
    const nowAfterNoon = new Date().getHours() >= 12;
    const nowDay = getTodayISO();
    if (nowAfterNoon !== lastAfterNoon || nowDay !== lastDay) {
      lastAfterNoon = nowAfterNoon;
      lastDay = nowDay;
      renderAll();
    }
  }, 30000);
}

init();
