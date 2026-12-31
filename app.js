/* =========================================================
   2026 → 2027 跨年翻页时钟主控逻辑
   ========================================================= */

(() => {
  'use strict';

  const TARGET_2027 = new Date(2027, 0, 1, 0, 0, 0, 0);
  const STORAGE_WISH_KEY = 'ny2027_custom_wish';
  const STORAGE_FORCE_LANDSCAPE_KEY = 'ny2027_force_landscape';

  // 精选 2026 → 2027 跨年诗意寄语（首条还原参考图原句）
  const BLESSINGS = [
    '清辉漫漫，知交如岸，愿我们新年嘉福常驻，万事皆安',
    '告别 2026 的山海星辰，奔赴 2027 的万事胜意',
    '烟火向星辰，所愿皆成真；你好 2027，愿你新岁欢愉',
    '辞暮尔尔，烟火年年，祝你从 2026 温柔跃入 2027',
    '岁序更替，华章日新，愿 2027 所念皆如愿，所行化坦途',
    '凡是过往，皆为序章；2027，愿你眼有星辰，心有繁花',
    '旧岁千般皆如意，新年万事定称心，2027 平安喜乐',
  ];

  const MIDNIGHT_BLESSING = '烟火向星辰，所愿皆成真；你好 2027，愿你新岁欢愉，万事胜意';

  /* ---------- 农历与中文日期格式化 ---------- */
  const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  const LUNAR_DAYS = [
    '', '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
    '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
    '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十',
  ];
  const LUNAR_MONTH_MAP = {
    '1': '正月', '2': '二月', '3': '三月', '4': '四月', '5': '五月', '6': '六月',
    '7': '七月', '8': '八月', '9': '九月', '10': '十月', '11': '十一月', '12': '腊月',
    '一月': '正月', '十二月': '腊月',
  };

  let lunarFormatter = null;
  try {
    lunarFormatter = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
      month: 'long',
      day: 'numeric',
    });
  } catch {
    lunarFormatter = null;
  }

  function getLunarText(date) {
    const y = date.getFullYear();
    const m = date.getMonth() + 1;
    const d = date.getDate();

    // 针对 2026/12/31 与 2027/01/01 兜底精确值
    if (y === 2026 && m === 12 && d === 31) return '农历十一月廿三';
    if (y === 2027 && m === 1 && d === 1) return '农历十一月廿四';

    if (!lunarFormatter) return '';
    try {
      const parts = lunarFormatter.formatToParts(date);
      const monthPart = parts.find((p) => p.type === 'month')?.value || '';
      const dayPart = parts.find((p) => p.type === 'day')?.value || '';
      const cleanMonth = LUNAR_MONTH_MAP[monthPart] || monthPart;
      const dayNum = parseInt(dayPart, 10);
      const cleanDay = LUNAR_DAYS[dayNum] || dayPart;
      if (cleanMonth && cleanDay) {
        return `农历${cleanMonth}${cleanDay}`;
      }
    } catch {
      return '';
    }
    return '';
  }

  function formatDateLine(date) {
    const y = date.getFullYear();
    const m = date.getMonth() + 1;
    const d = date.getDate();
    const lunar = getLunarText(date);
    const week = WEEKDAYS[date.getDay()];
    return lunar ? `${y} 年 ${m} 月 ${d} 日 ${lunar} ${week}` : `${y} 年 ${m} 月 ${d} 日 ${week}`;
  }

  function pad2(n) {
    return String(Math.max(0, Math.floor(n))).padStart(2, '0');
  }

  /* ---------- 3D 机械翻页卡片控制器 ---------- */
  class FlipCard {
    constructor(el, initialValue = '00') {
      this.el = el;
      this.topDigit = el.querySelector('.card-top .digit');
      this.bottomDigit = el.querySelector('.card-bottom .digit');
      this.flipTopDigit = el.querySelector('.flip-top .digit');
      this.flipBottomDigit = el.querySelector('.flip-bottom .digit');
      this.value = initialValue;
      this.timer = null;
      this.setInstant(initialValue);
    }

    setInstant(val) {
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      this.el.classList.remove('is-flipping');
      this.value = val;
      this.topDigit.textContent = val;
      this.bottomDigit.textContent = val;
      this.flipTopDigit.textContent = val;
      this.flipBottomDigit.textContent = val;
    }

    flipTo(nextVal) {
      if (nextVal === this.value) return false;

      // 若上一帧动画尚未结束，先落定旧状态
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
        this.el.classList.remove('is-flipping');
        this.bottomDigit.textContent = this.value;
      }

      const prevVal = this.value;
      this.value = nextVal;

      this.topDigit.textContent = nextVal;
      this.bottomDigit.textContent = prevVal;
      this.flipTopDigit.textContent = prevVal;
      this.flipBottomDigit.textContent = nextVal;

      // 强制回流以保证连续快速翻页依然丝滑触发动画
      void this.el.offsetWidth;
      this.el.classList.add('is-flipping');

      this.timer = setTimeout(() => {
        this.bottomDigit.textContent = this.value;
        this.el.classList.remove('is-flipping');
        this.timer = null;
      }, 540);

      return true;
    }
  }

  /* ---------- DOM 引用 ---------- */
  const viewportProbe = document.getElementById('viewport-probe');
  const canvas = document.getElementById('sky-canvas');
  const dateLineEl = document.getElementById('date-line');
  const badgeTextEl = document.getElementById('badge-text');
  const blessingEl = document.getElementById('blessing-text');
  const subCountdownEl = document.getElementById('sub-countdown');
  const hero2027El = document.getElementById('hero-2027');
  const hero2027Canvas = document.getElementById('hero-2027-canvas');
  const finalPulseEl = document.getElementById('final-pulse');
  const rotateHintEl = document.getElementById('rotate-hint');

  const hudEl = document.getElementById('hud');
  const hudToggleBtn = document.getElementById('hud-toggle');
  const btnMode = document.getElementById('btn-mode');
  const modeLabelEl = document.getElementById('mode-label');
  const btnSimulate = document.getElementById('btn-simulate');
  const simBtnLabelEl = document.getElementById('sim-btn-label');
  const btnRealTime = document.getElementById('btn-real-time');
  const btnFirework = document.getElementById('btn-firework');
  const fwLabelEl = document.getElementById('fw-label');
  const btnSound = document.getElementById('btn-sound');
  const soundIconEl = document.getElementById('sound-icon');
  const soundLabelEl = document.getElementById('sound-label');
  const btnWish = document.getElementById('btn-wish');
  const btnOrientation = document.getElementById('btn-orientation');
  const orientationLabelEl = document.getElementById('orientation-label');

  const wishModalEl = document.getElementById('wish-modal');
  const wishInputEl = document.getElementById('wish-input');
  const wishPresetsEl = document.getElementById('wish-presets');
  const btnWishReset = document.getElementById('btn-wish-reset');
  const btnWishCancel = document.getElementById('btn-wish-cancel');
  const btnWishSave = document.getElementById('btn-wish-save');

  /* ---------- 引擎初始化 ---------- */
  const sound = new window.SoundEngine();
  const fireworks = new window.FireworksEngine(canvas, sound);
  const heroBrush = new window.HeroBrush2027(hero2027Canvas);

  const cardHours = new FlipCard(document.getElementById('card-hours'), '00');
  const cardMinutes = new FlipCard(document.getElementById('card-minutes'), '00');
  const cardSeconds = new FlipCard(document.getElementById('card-seconds'), '00');

  /* ---------- 应用状态 ---------- */
  const state = {
    mode: 'clock', // 'clock'（参考图实时时钟）| 'countdown'（距 2027 倒计时）
    densityIdx: 1, // 0: calm | 1: vivid | 2: festive
    simulating: false,
    simStartRealMs: 0,
    simBaseDateMs: new Date(2026, 11, 31, 23, 59, 50, 0).getTime(),
    celebrated: false,
    lastSecKey: '',
    lastDateStr: '',
    blessingIdx: 0,
    customWish: localStorage.getItem(STORAGE_WISH_KEY) || '',
    forceLandscape: localStorage.getItem(STORAGE_FORCE_LANDSCAPE_KEY) !== 'false',
    isRotatedLandscape: false,
    hudOpen: false,
    exitTimer: null,
    heroTimer: null,
    wakeLock: null,
  };

  const DENSITY_OPTIONS = [
    { key: 'calm', label: '静谧' },
    { key: 'vivid', label: '璀璨' },
    { key: 'festive', label: '狂欢' },
  ];

  /* ---------- 获取当前展示时间（支持真实时间与跨年演练） ---------- */
  function getCurrentDate() {
    if (state.simulating) {
      const elapsed = Date.now() - state.simStartRealMs;
      return new Date(state.simBaseDateMs + elapsed);
    }
    return new Date();
  }

  /* ---------- 寄语展示与柔和切换 ---------- */
  function setBlessingText(text, animated = true) {
    if (blessingEl.textContent.trim() === text.trim()) return;
    if (!animated) {
      blessingEl.textContent = text;
      return;
    }
    blessingEl.classList.add('is-fading');
    setTimeout(() => {
      blessingEl.textContent = text;
      blessingEl.classList.remove('is-fading');
    }, 320);
  }

  function initBlessing() {
    if (state.customWish) {
      setBlessingText(state.customWish, false);
    } else {
      setBlessingText(BLESSINGS[0], false);
    }
  }

  function cycleBlessing() {
    if (state.customWish) {
      openWishModal();
      return;
    }
    state.blessingIdx = (state.blessingIdx + 1) % BLESSINGS.length;
    setBlessingText(BLESSINGS[state.blessingIdx], true);
  }

  /* ---------- 触发十秒微光脉冲环 ---------- */
  function triggerFinalPulse() {
    finalPulseEl.classList.remove('ping');
    void finalPulseEl.offsetWidth;
    finalPulseEl.classList.add('ping');
  }

  /* ---------- 跨入 2027 零点庆典（三段丝滑电影转场：00:00:00 定格 → 卡片交错柔光退场 → 2027 渐显挥毫） ---------- */
  function enterNewYear2027() {
    if (state.celebrated) return;
    state.celebrated = true;

    document.body.classList.remove('state-final10');
    document.body.classList.add('state-celebrate');
    badgeTextEl.textContent = 'HAPPY NEW YEAR';

    if (!state.customWish) {
      setBlessingText(MIDNIGHT_BLESSING, true);
    }

    fireworks.triggerMidnightFinale();

    clearTimeout(state.exitTimer);
    clearTimeout(state.heroTimer);

    // 第 1 拍（0.52s）：「00 00 00」完成翻页定格后，三张卡片交错向后柔光淡出
    state.exitTimer = setTimeout(() => {
      if (!state.celebrated) return;
      document.body.classList.add('clock-exiting');
    }, 520);

    // 第 2 拍（1.08s）：待时钟近乎消隐、无重影干扰时，「2027」柔雾渐显并实时挥毫绘制
    state.heroTimer = setTimeout(() => {
      if (!state.celebrated) return;
      document.body.classList.add('show-hero-2027');
      hero2027El.setAttribute('aria-hidden', 'false');
      heroBrush.resize();
      heroBrush.start();
    }, 1080);
  }

  /* ---------- 重置庆典状态 ---------- */
  function resetCelebrationVisuals() {
    state.celebrated = false;
    clearTimeout(state.exitTimer);
    clearTimeout(state.heroTimer);
    state.exitTimer = null;
    state.heroTimer = null;
    heroBrush.stop();
    document.body.classList.remove('state-celebrate', 'state-final10', 'clock-exiting', 'show-hero-2027');
    hero2027El.setAttribute('aria-hidden', 'true');
    badgeTextEl.textContent = state.mode === 'countdown' ? 'DISTANCE TO 2027' : '2026 → 2027';
    fireworks.setPhase('normal');
  }

  /* ---------- 核心每秒刷新 ---------- */
  function updateClock(forceInstant = false) {
    const now = getCurrentDate();
    const diffMs = TARGET_2027.getTime() - now.getTime();
    const secKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${now.getHours()}-${now.getMinutes()}-${now.getSeconds()}-${state.mode}`;

    if (!forceInstant && secKey === state.lastSecKey) {
      return;
    }
    state.lastSecKey = secKey;

    // 1. 更新顶部公历 + 农历日期
    const dateStr = formatDateLine(now);
    if (dateStr !== state.lastDateStr) {
      state.lastDateStr = dateStr;
      dateLineEl.textContent = dateStr;
    }

    // 2. 判断阶段（常规 / 最后 10 秒 / 已进入 2027）
    const isAfterMidnight = diffMs <= 0;
    const secsLeft = Math.ceil(diffMs / 1000);

    if (isAfterMidnight) {
      if (!state.celebrated) {
        enterNewYear2027();
      }
    } else if (secsLeft <= 10) {
      if (!document.body.classList.contains('state-final10')) {
        document.body.classList.add('state-final10');
        fireworks.setPhase('final10');
      }
      badgeTextEl.textContent = `COUNTDOWN · ${secsLeft}`;
      triggerFinalPulse();
      sound.playCountdownTick(secsLeft);
    } else {
      if (document.body.classList.contains('state-final10')) {
        document.body.classList.remove('state-final10');
        fireworks.setPhase('normal');
      }
      badgeTextEl.textContent = state.mode === 'countdown' ? 'DISTANCE TO 2027' : '2026 → 2027';
    }

    // 3. 计算翻页卡片数字（HH / MM / SS）
    let hh;
    let mm;
    let ss;

    if (state.mode === 'countdown' && !isAfterMidnight) {
      const totalSec = Math.max(0, Math.floor((diffMs + 999) / 1000));
      const hours = Math.floor(totalSec / 3600);
      const mins = Math.floor((totalSec % 3600) / 60);
      const secs = totalSec % 60;
      hh = hours > 99 ? String(hours) : pad2(hours);
      mm = pad2(mins);
      ss = pad2(secs);
    } else if (isAfterMidnight) {
      // 零点跨年退场阶段将翻页卡干净定格在「00 00 00」，避免退场过程中又跳出 01/02
      hh = '00';
      mm = '00';
      ss = '00';
    } else {
      // 实时时钟模式
      hh = pad2(now.getHours());
      mm = pad2(now.getMinutes());
      ss = pad2(now.getSeconds());
    }

    if (forceInstant) {
      cardHours.setInstant(hh);
      cardMinutes.setInstant(mm);
      cardSeconds.setInstant(ss);
    } else {
      const changedH = cardHours.flipTo(hh);
      const changedM = cardMinutes.flipTo(mm);
      const changedS = cardSeconds.flipTo(ss);
      if (changedH || changedM || changedS) {
        sound.playFlip(changedM || changedH ? 0.34 : 0.2);
      }
    }

    // 4. 更新底部柔和副标
    if (isAfterMidnight) {
      subCountdownEl.textContent = `你好 2027 · ${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())} · 愿新岁温柔以待`;
    } else if (secsLeft <= 10) {
      subCountdownEl.textContent = `2026 的最后 ${secsLeft} 秒`;
    } else if (state.mode === 'clock') {
      const totalSec = Math.max(0, Math.floor(diffMs / 1000));
      const hLeft = Math.floor(totalSec / 3600);
      const mLeft = Math.floor((totalSec % 3600) / 60);
      const sLeft = totalSec % 60;
      subCountdownEl.textContent = `距 2027 年还有 ${hLeft} 时 ${pad2(mLeft)} 分 ${pad2(sLeft)} 秒`;
    } else {
      subCountdownEl.textContent = `当前时间 ${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())} · 轻触夜空可放烟花`;
    }
  }

  /* ---------- 模式切换（时钟 / 倒计时） ---------- */
  function toggleMode() {
    state.mode = state.mode === 'clock' ? 'countdown' : 'clock';
    document.body.classList.toggle('mode-countdown', state.mode === 'countdown');
    modeLabelEl.textContent = state.mode === 'clock' ? '时钟' : '倒计时';
    btnMode.classList.toggle('is-active', state.mode === 'countdown');
    updateClock(true);
  }

  /* ---------- 模拟跨年（默认零点前 10 秒） ---------- */
  function startSimulation(secondsBefore = 10) {
    resetCelebrationVisuals();
    state.simulating = true;
    state.simBaseDateMs = TARGET_2027.getTime() - secondsBefore * 1000;
    state.simStartRealMs = Date.now();
    state.lastSecKey = '';

    simBtnLabelEl.textContent = '重播跨年';
    btnSimulate.classList.add('is-active');
    btnRealTime.classList.remove('is-active');

    if (!state.customWish) {
      setBlessingText(BLESSINGS[0], false);
    }

    updateClock(true);
    // 给演练开头一朵轻柔星芒
    fireworks.spawnDelicatePeek();
  }

  /* ---------- 恢复真实时间 ---------- */
  function exitSimulation() {
    state.simulating = false;
    state.lastSecKey = '';

    simBtnLabelEl.textContent = '模拟跨年';
    btnSimulate.classList.remove('is-active');
    btnRealTime.classList.add('is-active');

    resetCelebrationVisuals();
    if (!state.customWish) {
      setBlessingText(BLESSINGS[state.blessingIdx], true);
    }
    updateClock(true);
  }

  /* ---------- 烟花密度切换 ---------- */
  function cycleFireworkDensity() {
    state.densityIdx = (state.densityIdx + 1) % DENSITY_OPTIONS.length;
    const opt = DENSITY_OPTIONS[state.densityIdx];
    fwLabelEl.textContent = opt.label;
    fireworks.setDensity(opt.key);
    fireworks.launchAmbientFirework();
  }

  const SVG_MUTED = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>';
  const SVG_UNMUTED = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>';

  /* ---------- 音效开关 ---------- */
  function toggleSound() {
    const on = sound.toggle();
    soundIconEl.innerHTML = on ? SVG_UNMUTED : SVG_MUTED;
    soundLabelEl.textContent = on ? '音效' : '静音';
    btnSound.classList.toggle('is-active', on);
  }

  /* ---------- 手机竖屏自动 90° 强制横屏（补偿 iOS standalone / 隐藏工具栏少算状态栏的 59px 偏差） ---------- */
  const IS_IOS =
    /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  function getTrueViewport() {
    const rect = viewportProbe ? viewportProbe.getBoundingClientRect() : null;
    const vw = rect && rect.width > 0 ? Math.round(rect.width) : window.innerWidth;
    let vh = rect && rect.height > 0 ? Math.round(rect.height) : window.innerHeight;

    if (IS_IOS && vh > vw) {
      const screenH = Math.max(window.screen.height || 0, window.screen.width || 0);
      const isStandalone =
        window.navigator.standalone === true ||
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches;

      // iOS 17/18 在桌面快捷方式全屏或隐藏工具栏时，100dvh 与 fixed inset:0 会少算灵动岛状态栏高度（约 47~59px）
      if (screenH > vh && (isStandalone || screenH - vh <= 75)) {
        vh = screenH;
      }
    }

    return { vw, vh };
  }

  function syncForcedLandscape() {
    const { vw, vh } = getTrueViewport();
    const isPortraitMobile = vh > vw && vw <= 900;
    const active = state.forceLandscape && isPortraitMobile;

    state.isRotatedLandscape = active;
    const appW = active ? vh : vw;
    const appH = active ? vw : vh;

    document.documentElement.style.setProperty('--app-w', `${appW}px`);
    document.documentElement.style.setProperty('--app-h', `${appH}px`);
    document.documentElement.classList.toggle('force-landscape-root', active);
    document.body.classList.toggle('force-landscape-active', active);

    orientationLabelEl.textContent = state.forceLandscape ? '强制横屏' : '自适应';
    btnOrientation.classList.toggle('is-active', state.forceLandscape);

    requestAnimationFrame(() => {
      fireworks.resize();
      heroBrush.resize();
    });
  }

  function toggleForceLandscape() {
    state.forceLandscape = !state.forceLandscape;
    localStorage.setItem(STORAGE_FORCE_LANDSCAPE_KEY, String(state.forceLandscape));
    syncForcedLandscape();
  }

  /* ---------- 屏幕常亮 (Wake Lock API) ---------- */
  async function requestWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      state.wakeLock = await navigator.wakeLock.request('screen');
      state.wakeLock.addEventListener('release', () => {
        state.wakeLock = null;
      });
    } catch {
      // 某些浏览器需要用户手势或电量策略限制，静默忽略
    }
  }

  /* ---------- 控制栏水平展开 / 收起（点击三点切换） ---------- */
  function setHudOpen(open) {
    state.hudOpen = open;
    hudEl.classList.toggle('is-open', open);
    hudToggleBtn.setAttribute('aria-expanded', String(open));
  }

  function toggleHud() {
    setHudOpen(!state.hudOpen);
  }

  /* ---------- 自定义寄语弹窗 ---------- */
  function buildWishPresets() {
    wishPresetsEl.innerHTML = '';
    BLESSINGS.slice(0, 5).forEach((text) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'preset-chip';
      chip.textContent = text.length > 16 ? `${text.slice(0, 16)}…` : text;
      chip.title = text;
      chip.addEventListener('click', () => {
        wishInputEl.value = text;
        wishInputEl.focus();
      });
      wishPresetsEl.appendChild(chip);
    });
  }

  function openWishModal() {
    wishInputEl.value = state.customWish || blessingEl.textContent.trim();
    wishModalEl.hidden = false;
    setTimeout(() => wishInputEl.focus(), 60);
  }

  function closeWishModal() {
    wishModalEl.hidden = true;
  }

  /* ---------- 夜空交互：点击放烟花 / 上滑三连发（自动适配 90° 旋转坐标） ---------- */
  let pointerStart = null;

  function mapPointerToCanvas(e) {
    if (state.isRotatedLandscape) {
      const { vw } = getTrueViewport();
      return {
        x: e.clientY,
        y: vw - e.clientX,
      };
    }
    return { x: e.clientX, y: e.clientY };
  }

  canvas.addEventListener('pointerdown', (e) => {
    const pt = mapPointerToCanvas(e);
    pointerStart = { x: pt.x, y: pt.y, time: Date.now() };
    if (!state.wakeLock) requestWakeLock();
  });

  canvas.addEventListener('pointerup', (e) => {
    if (!pointerStart) return;
    const pt = mapPointerToCanvas(e);
    const dx = pt.x - pointerStart.x;
    const dy = pt.y - pointerStart.y;
    const dt = Date.now() - pointerStart.time;
    pointerStart = null;

    // 上滑手势：齐发三朵香槟金扇形烟花
    if (dy < -55 && Math.abs(dy) > Math.abs(dx) * 1.2 && dt < 650) {
      fireworks.launchSwipeVolley(pt.x);
      return;
    }

    // 轻触：指哪放哪
    if (Math.hypot(dx, dy) < 28) {
      fireworks.launchInteractive(pt.x, pt.y);
    }
  });

  /* ---------- 事件绑定 ---------- */
  btnMode.addEventListener('click', toggleMode);
  btnSimulate.addEventListener('click', () => startSimulation(10));
  btnRealTime.addEventListener('click', exitSimulation);
  btnFirework.addEventListener('click', cycleFireworkDensity);
  btnSound.addEventListener('click', toggleSound);
  btnWish.addEventListener('click', openWishModal);
  btnOrientation.addEventListener('click', toggleForceLandscape);
  hudToggleBtn.addEventListener('click', toggleHud);
  blessingEl.addEventListener('click', cycleBlessing);

  window.addEventListener('resize', syncForcedLandscape);
  window.addEventListener('pageshow', syncForcedLandscape);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncForcedLandscape);
  }
  window.addEventListener('orientationchange', () => {
    setTimeout(syncForcedLandscape, 140);
  });
  setTimeout(syncForcedLandscape, 300);

  btnWishCancel.addEventListener('click', closeWishModal);
  wishModalEl.addEventListener('click', (e) => {
    if (e.target === wishModalEl) closeWishModal();
  });

  btnWishSave.addEventListener('click', () => {
    const val = wishInputEl.value.trim();
    if (val) {
      state.customWish = val;
      localStorage.setItem(STORAGE_WISH_KEY, val);
      setBlessingText(val, true);
    }
    closeWishModal();
  });

  btnWishReset.addEventListener('click', () => {
    state.customWish = '';
    localStorage.removeItem(STORAGE_WISH_KEY);
    state.blessingIdx = 0;
    setBlessingText(state.celebrated ? MIDNIGHT_BLESSING : BLESSINGS[0], true);
    closeWishModal();
  });

  // 桌面快捷键支持（空格放烟花、S 模拟跨年、M 切换模式）
  window.addEventListener('keydown', (e) => {
    if (!wishModalEl.hidden) {
      if (e.key === 'Escape') closeWishModal();
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      fireworks.launchAmbientFirework();
    } else if (e.key === 's' || e.key === 'S') {
      startSimulation(10);
    } else if (e.key === 'm' || e.key === 'M') {
      toggleMode();
    }
  });

  // 页面回到前台时立即同步时间与屏幕常亮
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      updateClock(true);
      requestWakeLock();
    }
  });

  /* ---------- 启动 ---------- */
  buildWishPresets();
  initBlessing();
  syncForcedLandscape();
  setHudOpen(false);
  updateClock(true);
  fireworks.start();
  requestWakeLock();

  // 每 100ms 校准一次，确保整秒翻页零漂移
  setInterval(() => updateClock(false), 100);

  // 竖屏横置引导：柔和出现 4.8 秒后自动消隐
  setTimeout(() => {
    rotateHintEl.classList.add('visible');
    setTimeout(() => {
      rotateHintEl.classList.remove('visible');
    }, 4800);
  }, 600);
})();
