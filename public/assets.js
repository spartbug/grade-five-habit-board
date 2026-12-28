// ==========================================================================
// Visual Assets, Themes, Badges, Decorations & Demo Seed Generator
// ==========================================================================

export const THEMES = [
  { id: 'journal',   label: '📒 溫暖手帳風', desc: '米白紙感＋牛皮紙色點綴', particle: 'none' },
  { id: 'starry',    label: '🌌 星夜冒險風', desc: '深藍星空＋金色星點', particle: 'stars' },
  { id: 'forest',    label: '🌿 森林教室風', desc: '鼠尾草綠＋溫潤木質調', particle: 'leaves' },
  { id: 'christmas', label: '🎄 聖誕飄雪',   desc: '松林綠＋暖紅金＋飄雪', particle: 'snow' },
  { id: 'sakura',    label: '🌸 春季櫻花',   desc: '柔粉春光＋飄落花瓣', particle: 'sakura' },
  { id: 'ocean',     label: '🌊 夏日海洋',   desc: '清透海藍＋柔和氣泡', particle: 'bubbles' },
  { id: 'halloween', label: '🎃 萬聖派對',   desc: '暮夜紫＋南瓜橘星點', particle: 'halloween' },
];

export const SVG_AVATARS = [
  {
    id: 'cat', name: '橘貓',
    svg: `<svg viewBox="0 0 64 64" width="100%" height="100%"><circle cx="32" cy="32" r="32" fill="#fde68a"/><polygon points="15,28 19,12 30,22" fill="#f59e0b"/><polygon points="49,28 45,12 34,22" fill="#f59e0b"/><polygon points="18,25 20,16 26,22" fill="#fed7aa"/><polygon points="46,25 44,16 38,22" fill="#fed7aa"/><ellipse cx="32" cy="37" rx="19" ry="16" fill="#f59e0b"/><ellipse cx="32" cy="42" rx="11" ry="8" fill="#fffbeb"/><path d="M26 24 L28 29 M32 22 L32 28 M38 24 L36 29" stroke="#b45309" stroke-width="2.2" stroke-linecap="round"/><circle cx="24" cy="35" r="2.7" fill="#1f2937"/><circle cx="40" cy="35" r="2.7" fill="#1f2937"/><circle cx="25" cy="34" r="0.9" fill="#fff"/><circle cx="41" cy="34" r="0.9" fill="#fff"/><polygon points="30,39 34,39 32,42" fill="#fb7185"/><path d="M29 43 Q32 46 35 43" fill="none" stroke="#78350f" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  },
  {
    id: 'shiba', name: '柴犬',
    svg: `<svg viewBox="0 0 64 64" width="100%" height="100%"><circle cx="32" cy="32" r="32" fill="#ffedd5"/><polygon points="15,29 18,12 29,22" fill="#d97706"/><polygon points="49,29 46,12 35,22" fill="#d97706"/><ellipse cx="32" cy="38" rx="19" ry="16" fill="#ea8a2e"/><path d="M16 40 Q24 31 32 37 Q40 31 48 40 Q46 53 32 54 Q18 53 16 40 Z" fill="#fff7ed"/><circle cx="24" cy="33" r="2.2" fill="#fff7ed"/><circle cx="40" cy="33" r="2.2" fill="#fff7ed"/><circle cx="24" cy="36" r="2.6" fill="#1f2937"/><circle cx="40" cy="36" r="2.6" fill="#1f2937"/><ellipse cx="32" cy="40" rx="3" ry="2.2" fill="#1f2937"/><path d="M29 44 Q32 47 35 44" fill="none" stroke="#78350f" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  },
  {
    id: 'capybara', name: '水豚',
    svg: `<svg viewBox="0 0 64 64" width="100%" height="100%"><circle cx="32" cy="32" r="32" fill="#e7e5e4"/><circle cx="20" cy="23" r="4.5" fill="#785a46"/><circle cx="44" cy="23" r="4.5" fill="#785a46"/><ellipse cx="32" cy="38" rx="20" ry="15" fill="#9c7559"/><ellipse cx="32" cy="43" rx="12" ry="8" fill="#825f46"/><circle cx="32" cy="21" r="6" fill="#fb923c"/><path d="M32 14 Q35 12 36 16" stroke="#16a34a" stroke-width="2.2" fill="none" stroke-linecap="round"/><line x1="21" y1="34" x2="26" y2="34" stroke="#1f2937" stroke-width="2.3" stroke-linecap="round"/><line x1="38" y1="34" x2="43" y2="34" stroke="#1f2937" stroke-width="2.3" stroke-linecap="round"/><ellipse cx="28" cy="42" rx="1.6" ry="1.2" fill="#3f2d21"/><ellipse cx="36" cy="42" rx="1.6" ry="1.2" fill="#3f2d21"/></svg>`,
  },
  {
    id: 'dino', name: '小恐龍',
    svg: `<svg viewBox="0 0 64 64" width="100%" height="100%"><circle cx="32" cy="32" r="32" fill="#dcfce7"/><polygon points="24,14 29,21 20,21" fill="#15803d"/><polygon points="33,12 38,20 29,20" fill="#15803d"/><polygon points="42,16 45,24 37,22" fill="#15803d"/><ellipse cx="32" cy="38" rx="19" ry="16" fill="#22c55e"/><ellipse cx="32" cy="44" rx="13" ry="8" fill="#bbf7d0"/><circle cx="24" cy="35" r="2.7" fill="#14532d"/><circle cx="40" cy="35" r="2.7" fill="#14532d"/><circle cx="25" cy="34" r="0.9" fill="#fff"/><circle cx="41" cy="34" r="0.9" fill="#fff"/><circle cx="19" cy="40" r="2.6" fill="#fda4af" opacity="0.7"/><circle cx="45" cy="40" r="2.6" fill="#fda4af" opacity="0.7"/><path d="M27 42 Q32 46 37 42" fill="none" stroke="#14532d" stroke-width="2" stroke-linecap="round"/></svg>`,
  },
  {
    id: 'fox', name: '小狐狸',
    svg: `<svg viewBox="0 0 64 64" width="100%" height="100%"><circle cx="32" cy="32" r="32" fill="#ffe4e6"/><polygon points="13,30 16,11 29,23" fill="#ea580c"/><polygon points="51,30 48,11 35,23" fill="#ea580c"/><polygon points="16,25 18,16 25,22" fill="#1f2937"/><polygon points="48,25 46,16 39,22" fill="#1f2937"/><polygon points="13,35 32,20 51,35 32,53" fill="#f97316"/><polygon points="13,35 25,40 32,53" fill="#fff7ed"/><polygon points="51,35 39,40 32,53" fill="#fff7ed"/><circle cx="24" cy="35" r="2.5" fill="#1f2937"/><circle cx="40" cy="35" r="2.5" fill="#1f2937"/><circle cx="32" cy="47" r="2.8" fill="#1f2937"/></svg>`,
  },
  {
    id: 'astro', name: '太空人',
    svg: `<svg viewBox="0 0 64 64" width="100%" height="100%"><circle cx="32" cy="32" r="32" fill="#dbeafe"/><line x1="32" y1="14" x2="32" y2="8" stroke="#64748b" stroke-width="2.5"/><circle cx="32" cy="8" r="2.5" fill="#f59e0b"/><circle cx="32" cy="35" r="19" fill="#ffffff" stroke="#94a3b8" stroke-width="2"/><rect x="18" y="24" width="28" height="20" rx="10" fill="#1e293b"/><path d="M22 28 Q26 26 30 27" stroke="#38bdf8" stroke-width="2.2" stroke-linecap="round" fill="none"/><circle cx="26" cy="34" r="2.3" fill="#f8fafc"/><circle cx="38" cy="34" r="2.3" fill="#f8fafc"/><path d="M29 39 Q32 42 35 39" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round" fill="none"/></svg>`,
  },
  {
    id: 'unicorn', name: '獨角獸',
    svg: `<svg viewBox="0 0 64 64" width="100%" height="100%"><circle cx="32" cy="32" r="32" fill="#f3e8ff"/><polygon points="32,7 27,23 37,23" fill="#fbbf24"/><polygon points="18,27 20,16 27,23" fill="#ffffff"/><polygon points="46,27 44,16 37,23" fill="#ffffff"/><ellipse cx="32" cy="39" rx="18" ry="15" fill="#ffffff"/><path d="M20 26 Q28 20 38 25 Q45 27 46 33 Q38 29 28 31 Z" fill="#f472b6"/><circle cx="25" cy="37" r="2.5" fill="#3b0764"/><circle cx="39" cy="37" r="2.5" fill="#3b0764"/><ellipse cx="32" cy="45" rx="10" ry="6" fill="#fce7f3"/><circle cx="29" cy="45" r="1.2" fill="#db2777"/><circle cx="35" cy="45" r="1.2" fill="#db2777"/></svg>`,
  },
  {
    id: 'panda', name: '小熊貓',
    svg: `<svg viewBox="0 0 64 64" width="100%" height="100%"><circle cx="32" cy="32" r="32" fill="#e0f2fe"/><circle cx="17" cy="20" r="6.5" fill="#1f2937"/><circle cx="47" cy="20" r="6.5" fill="#1f2937"/><ellipse cx="32" cy="37" rx="19" ry="16" fill="#ffffff"/><ellipse cx="23" cy="35" rx="5.5" ry="6.5" transform="rotate(-15 23 35)" fill="#1f2937"/><ellipse cx="41" cy="35" rx="5.5" ry="6.5" transform="rotate(15 41 35)" fill="#1f2937"/><circle cx="24" cy="34" r="1.8" fill="#ffffff"/><circle cx="40" cy="34" r="1.8" fill="#ffffff"/><ellipse cx="32" cy="41" rx="3" ry="2" fill="#1f2937"/><path d="M29 45 Q32 48 35 45" stroke="#1f2937" stroke-width="1.8" stroke-linecap="round" fill="none"/></svg>`,
  },
  {
    id: 'bunny', name: '小兔兔',
    svg: `<svg viewBox="0 0 64 64" width="100%" height="100%"><circle cx="32" cy="32" r="32" fill="#fce7f3"/><ellipse cx="24" cy="18" rx="4.5" ry="12" transform="rotate(-8 24 18)" fill="#ffffff"/><ellipse cx="40" cy="18" rx="4.5" ry="12" transform="rotate(8 40 18)" fill="#ffffff"/><ellipse cx="24" cy="19" rx="2.3" ry="8" transform="rotate(-8 24 19)" fill="#fbcfe8"/><ellipse cx="40" cy="19" rx="2.3" ry="8" transform="rotate(8 40 19)" fill="#fbcfe8"/><ellipse cx="32" cy="40" rx="18" ry="14" fill="#ffffff"/><circle cx="25" cy="38" r="2.4" fill="#1f2937"/><circle cx="39" cy="38" r="2.4" fill="#1f2937"/><circle cx="20" cy="42" r="2.5" fill="#fda4af" opacity="0.65"/><circle cx="44" cy="42" r="2.5" fill="#fda4af" opacity="0.65"/><polygon points="30,41 34,41 32,43.5" fill="#f472b6"/></svg>`,
  },
  {
    id: 'penguin', name: '小企鵝',
    svg: `<svg viewBox="0 0 64 64" width="100%" height="100%"><circle cx="32" cy="32" r="32" fill="#cffafe"/><ellipse cx="32" cy="38" rx="19" ry="18" fill="#334155"/><ellipse cx="26" cy="40" rx="9" ry="12" fill="#ffffff"/><ellipse cx="38" cy="40" rx="9" ry="12" fill="#ffffff"/><circle cx="25" cy="35" r="2.5" fill="#0f172a"/><circle cx="39" cy="35" r="2.5" fill="#0f172a"/><circle cx="26" cy="34" r="0.8" fill="#fff"/><circle cx="40" cy="34" r="0.8" fill="#fff"/><polygon points="28,39 36,39 32,44" fill="#f59e0b"/><circle cx="20" cy="40" r="2.2" fill="#fda4af" opacity="0.7"/><circle cx="44" cy="40" r="2.2" fill="#fda4af" opacity="0.7"/></svg>`,
  },
];

export const EMOJI_CHOICES = ['🐱', '🐶', '🦊', '🐼', '🦖', '🦄', '🚀', '🐰', '🐧', '🐨', '🦁', '🦋'];
export const EMOJI_BGS = ['#fde68a', '#fecdd3', '#bfdbfe', '#bbf7d0', '#ddd6fe', '#fed7aa', '#a5f3fc', '#e2e8f0'];

export const CARD_COLORS = [
  { id: 'cream',   name: '奶油白',   bg: '#ffffff', accent: '#64748b', dark: false },
  { id: 'blue',    name: '晴空藍',   bg: '#e3f0ff', accent: '#3b82f6', dark: false },
  { id: 'pink',    name: '櫻花粉',   bg: '#ffe7ef', accent: '#ec4899', dark: false },
  { id: 'mint',    name: '薄荷綠',   bg: '#e0f7ee', accent: '#10b981', dark: false },
  { id: 'yellow',  name: '奶油黃',   bg: '#fef6d8', accent: '#eab308', dark: false },
  { id: 'purple',  name: '薰衣草',   bg: '#efe8ff', accent: '#8b5cf6', dark: false },
  { id: 'coral',   name: '暖珊瑚',   bg: '#ffe6e1', accent: '#f97316', dark: false },
  { id: 'rainbow', name: '粉彩彩虹', bg: 'linear-gradient(135deg, #ffe3e3 0%, #fff4cc 34%, #daf5e9 67%, #e9dfff 100%)', accent: '#8b5cf6', dark: false },
  { id: 'dark',    name: '星空深藍', bg: '#1e2c42', accent: '#38bdf8', dark: true },
];

export const STAMPS = [
  { id: 'check',  icon: '✓',  name: '經典勾勾', free: true },
  { id: 'paw',    icon: '🐾', name: '貓掌印',   free: false },
  { id: 'star',   icon: '⭐', name: '星星',     free: false },
  { id: 'flower', icon: '🌸', name: '花朵',     free: false },
  { id: 'fire',   icon: '🔥', name: '火焰',     free: false },
  { id: 'rocket', icon: '🚀', name: '火箭',     free: false },
  { id: 'bolt',   icon: '⚡', name: '閃電',     free: false },
  { id: 'heart',  icon: '❤️', name: '愛心',     free: false },
];

export const TEXTURES = [
  { id: 'none',    name: '純色質感', cls: '',            free: true },
  { id: 'dots',    name: '可愛波點', cls: 'tex-dots',    free: false },
  { id: 'grid',    name: '手帳方格', cls: 'tex-grid',    free: false },
  { id: 'stripes', name: '柔光斜紋', cls: 'tex-stripes', free: false },
  { id: 'stars',   name: '夢幻星點', cls: 'tex-stars',   free: false },
  { id: 'clouds',  name: '雲朵柔霧', cls: 'tex-clouds',  free: false },
];

export const STICKERS = [
  { id: 'crown',  icon: '👑', name: '皇冠' },
  { id: 'cat',    icon: '🐱', name: '貓耳' },
  { id: 'bow',    icon: '🎀', name: '蝴蝶結' },
  { id: 'planet', icon: '🪐', name: '星球' },
  { id: 'sun',    icon: '☀️', name: '小太陽' },
  { id: 'trophy', icon: '🏆', name: '獎盃' },
  { id: 'music',  icon: '🎵', name: '音符' },
  { id: 'clover', icon: '🍀', name: '幸運草' },
];

export const BORDERS = [
  { id: 'none',     name: '經典簡約', cls: '',               free: true },
  { id: 'aurora',   name: '極光流光', cls: 'frame-aurora',   free: false },
  { id: 'stardust', name: '金色星塵', cls: 'frame-stardust', free: false },
  { id: 'rainbow',  name: '夢幻彩虹', cls: 'frame-rainbow',  free: false },
];

export const AVATAR_FRAMES = [
  { id: 'none',    name: '無外框',   icon: '○',  free: true },
  { id: 'laurel',  name: '榮譽桂冠', icon: '🌿', free: false },
  { id: 'crown',   name: '黃金皇冠', icon: '👑', free: false },
  { id: 'rainbow', name: '彩虹光環', icon: '🌈', free: false },
];

export const TREE_LEVELS = [
  { level: 1,  min: 0,   icon: '🌱', name: '種子發芽' },
  { level: 2,  min: 60,  icon: '🌿', name: '嫩芽小樹' },
  { level: 3,  min: 140, icon: '🌳', name: '茁壯大樹' },
  { level: 4,  min: 220, icon: '🌸', name: '繁花盛開' },
  { level: 5,  min: 300, icon: '🍎', name: '碩果累累' },
  { level: 6,  min: 390, icon: '✨', name: '星光靈樹' },
  { level: 7,  min: 480, icon: '🌈', name: '彩虹聖樹' },
  { level: 8,  min: 580, icon: '🌲', name: '森之巨木' },
  { level: 9,  min: 680, icon: '☁️', name: '雲端巨樹' },
  { level: 10, min: 760, icon: '💎', name: '水晶星冠樹' },
  { level: 11, min: 840, icon: '🌌', name: '銀河守護樹' },
  { level: 12, min: 920, icon: '👑', name: '傳說世界樹' },
];

export const TREE_ACCESSORIES = [
  { id: 'flowers',   threshold: 60,  icon: '🌼', name: '樹下幸運小花叢' },
  { id: 'bird',      threshold: 120, icon: '🐦', name: '森林知更鳥窩' },
  { id: 'lights',    threshold: 180, icon: '🏮', name: '溫暖小燈串' },
  { id: 'cat',       threshold: 240, icon: '🐱', name: '樹下看書的小橘貓' },
  { id: 'chime',     threshold: 300, icon: '🎀', name: '彩虹祈願風鈴' },
  { id: 'butterfly', threshold: 360, icon: '🦋', name: '飛舞小蝴蝶' },
  { id: 'mushroom',  threshold: 420, icon: '🍄', name: '奇幻蘑菇小屋' },
  { id: 'topstar',   threshold: 480, icon: '⭐', name: '樹頂金色許願星' },
  { id: 'squirrel',  threshold: 540, icon: '🐿️', name: '抱松果的小松鼠' },
  { id: 'swing',     threshold: 600, icon: '🪵', name: '樹下木頭盪鞦韆' },
  { id: 'owl',       threshold: 660, icon: '🦉', name: '樹洞裡的貓頭鷹' },
  { id: 'lanterns',  threshold: 720, icon: '🎇', name: '漂浮祈願小天燈' },
  { id: 'balloon',   threshold: 780, icon: '🎈', name: '雲端彩色熱氣球' },
  { id: 'mooncharm', threshold: 840, icon: '🌙', name: '星月黃金吊飾' },
  { id: 'meteors',   threshold: 900, icon: '🌠', name: '夢幻許願流星雨' },
];

export const STREAK_TIERS = [
  { days: 2,  icon: '✨', name: '好習慣起步' },
  { days: 3,  icon: '🌱', name: '初芽成就' },
  { days: 5,  icon: '🌟', name: '閃亮成就' },
  { days: 7,  icon: '🔥', name: '持續挑戰' },
  { days: 10, icon: '🏆', name: '自律達人' },
  { days: 15, icon: '🚀', name: '習慣高手' },
  { days: 20, icon: '💎', name: '毅力之星' },
];

export const HABIT_CATEGORIES = [
  { id: '自律習慣', icon: '🎒' },
  { id: '學習',     icon: '📚' },
  { id: '閱讀',     icon: '📖' },
  { id: '生活整理', icon: '🧹' },
  { id: '品格感恩', icon: '💛' },
  { id: '其他',     icon: '✨' },
];

export const PRESET_HABITS = [
  { title: '閱讀10分鐘',         category: '閱讀' },
  { title: '打掃座位',           category: '生活整理' },
  { title: '準時繳聯絡簿',       category: '自律習慣' },
  { title: '準時刷牙',           category: '自律習慣' },
  { title: '選修課前收書包',     category: '自律習慣' },
  { title: '作業全交',           category: '學習' },
  { title: '發現一件感恩的事',   category: '品格感恩' },
  { title: '觀察一件同學進步的地方', category: '品格感恩' },
  { title: '選修課認真',         category: '學習' },
  { title: 'ELA認真',            category: '學習' },
  { title: '8:40 前到校',        category: '自律習慣' },
];

export const FIXED_SIX_HABITS = PRESET_HABITS.slice(0, 6);

export const NATIONAL_HOLIDAYS = {
  '2026-10-09': '國慶日補假',
  '2026-10-10': '國慶日',
  '2026-10-25': '臺灣光復節',
  '2026-10-26': '臺灣光復節補假',
  '2026-12-25': '行憲紀念日',
  '2027-01-01': '開國紀念日（元旦）',
};

export const NOTICE_BG_THEMES = [
  { id: 'paper',  name: '白紙',   bg: '#ffffff', defaultText: '#1e293b', dark: false },
  { id: 'sticky', name: '暖黃貼', bg: '#fef9c3', defaultText: '#422006', dark: false },
  { id: 'mint',   name: '薄荷紙', bg: '#e6f9f0', defaultText: '#064e3b', dark: false },
  { id: 'sky',    name: '晴空紙', bg: '#e8f4ff', defaultText: '#0c4a6e', dark: false },
  { id: 'blush',  name: '櫻花紙', bg: '#fff0f5', defaultText: '#4c0519', dark: false },
  { id: 'chalk',  name: '黑板綠', bg: '#1e4638', defaultText: '#fefce8', dark: true },
  { id: 'night',  name: '星空藍', bg: '#1b2845', defaultText: '#f8fafc', dark: true },
];

export const NOTICE_TEXT_COLORS = [
  { color: '#1e293b', name: '深墨黑' },
  { color: '#dc2626', name: '醒目紅' },
  { color: '#ea580c', name: '活力橘' },
  { color: '#15803d', name: '森林綠' },
  { color: '#2563eb', name: '寶石藍' },
  { color: '#7c3aed', name: '皇家紫' },
  { color: '#fde047', name: '粉筆黃' },
  { color: '#ffffff', name: '粉筆白' },
];

export function createDefaultNoticeboard() {
  const today = formatDateISO(new Date());
  return {
    widgets: {
      clock: true,
      timer: false,
      signal: false,
      picker: false,
      clock24h: true,
      trafficLight: 'green',
      workSymbol: 'quiet',
    },
    cards: [
      {
        id: 'nc_contact_default',
        type: 'contact',
        title: `📖 今日聯絡簿（${today.slice(5).replace('-', '/')}）`,
        html: '<ol><li>國語習作</li><li>數學練習</li><li>明天記得帶學用品</li></ol>',
        fontSize: 24,
        textColor: '#fefce8',
        bgId: 'chalk',
        align: 'left',
        wide: false,
        pinned: true,
      },
      {
        id: 'nc_reminder_default',
        type: 'reminder',
        title: '📢 臨時提醒事項',
        html: '<ul><li>下課請記得收拾桌面與椅子靠攏。</li><li><b>中午 12:00 後</b>準時刷牙並完成今日習慣打卡！</li></ul>',
        fontSize: 22,
        textColor: '#422006',
        bgId: 'sticky',
        align: 'left',
        wide: false,
        pinned: false,
      },
    ],
  };
}

export function formatDateISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createDefaultStudentAppearance() {
  return {
    motto: '',
    avatarMode: 'none',
    avatarId: null,
    emoji: '🐱',
    emojiBg: '#fde68a',
    colorId: 'cream',
    stampId: 'check',
    textureId: 'none',
    stickers: [],
    borderId: 'none',
    avatarFrameId: 'none',
  };
}

export function createDemoBoardData() {
  const students = [
    { id: 'stu_1', name: '同學 1', ...createDefaultStudentAppearance() },
    { id: 'stu_2', name: '同學 2', ...createDefaultStudentAppearance() },
    { id: 'stu_3', name: '同學 3', ...createDefaultStudentAppearance() },
    { id: 'stu_4', name: '同學 4', ...createDefaultStudentAppearance() },
    { id: 'stu_5', name: '同學 5', ...createDefaultStudentAppearance() },
    { id: 'stu_6', name: '同學 6', ...createDefaultStudentAppearance() },
    { id: 'stu_7', name: '同學 7', ...createDefaultStudentAppearance() },
  ];

  // Build 22 recent weekdays up to today so streaks, monthly totals, and growth tree come alive immediately
  const today = new Date();
  const days = [];
  const cursor = new Date(today);
  while (days.length < 22) {
    const dow = cursor.getDay();
    if (dow !== 0 && dow !== 6) {
      days.unshift(formatDateISO(cursor));
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  const todayISO = formatDateISO(today);
  if (!days.includes(todayISO)) {
    days.push(todayISO);
  }

  // Per-student target streak profiles (how many recent days fully completed)
  const fullDaysProfile = {
    stu_1: 22, // 22-day streak -> avatar frame unlocked!
    stu_2: 12, // 12-day streak -> shimmer border unlocked!
    stu_3: 6,  // 6-day streak -> texture & stickers unlocked!
    stu_4: 11, // 11-day streak -> shimmer border unlocked!
    stu_5: 5,  // 5-day streak -> texture & stickers unlocked!
    stu_6: 10, // 10-day streak -> shimmer border unlocked! (exempt today)
    stu_7: 2,  // 2-day streak & ~15 total -> starter tier!
  };

  const records = {};
  const totalDays = days.length;

  days.forEach((dateStr, idx) => {
    const isToday = dateStr === todayISO;
    const daysFromEnd = totalDays - 1 - idx;
    records[dateStr] = {};

    students.forEach((s, sIdx) => {
      const targetStreak = fullDaysProfile[s.id] || 2;
      const exempt = isToday && s.id === 'stu_6';

      // For starter student (stu_7), only assign the last 4 days so total stays ~14 (under 20 unlock)
      if (s.id === 'stu_7' && daysFromEnd > 3) {
        return;
      }

      const items = FIXED_SIX_HABITS.map((h, hIdx) => {
        let done = false;
        if (exempt) {
          done = false;
        } else if (isToday) {
          if (s.id === 'stu_1') done = true;
          else if (s.id === 'stu_2') done = hIdx < 5;
          else if (s.id === 'stu_3') done = hIdx < 4;
          else if (s.id === 'stu_4') done = hIdx < 5;
          else if (s.id === 'stu_5') done = hIdx < 3;
          else if (s.id === 'stu_7') done = hIdx < 2;
        } else {
          if (daysFromEnd <= targetStreak) {
            done = true;
          } else {
            // Partial historical record
            done = ((idx + sIdx + hIdx) % 3) !== 0;
          }
        }
        return {
          id: `t_${dateStr}_${s.id}_${hIdx}`,
          title: h.title,
          category: h.category,
          done,
        };
      });

      records[dateStr][s.id] = { exempt, items };
    });
  });

  return {
    version: 1,
    settings: {
      boardTitle: '班級習慣打卡板',
      subtitle: '五年級班級常規與習慣培養',
      theme: 'journal',
      particles: true,
      soundEnabled: true,
      soundPack: 'marimba',
      coverImage: null,
      coverZoom: 100,
      coverX: 50,
      coverY: 50,
      treeAccessories: {
        flowers: true,
        bird: true,
        lights: true,
        cat: true,
        chime: true,
        butterfly: true,
        mushroom: true,
        topstar: true,
        squirrel: true,
        swing: true,
        owl: true,
        lanterns: true,
        balloon: true,
        mooncharm: true,
        meteors: true,
      },
    },
    students,
    records,
    updatedAt: new Date().toISOString(),
  };
}
