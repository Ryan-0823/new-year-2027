/* =========================================================
   2026 → 2027 电影级高雅烟花与星夜引擎
   升级特性：
   - 3D 球面粒子物理投射（真实立体纵深与亮度分层）
   - 预渲染光学柔光晕贴图（真镜头散景辉光，iPhone 60fps 零卡顿）
   - 6 种真实礼花形态：金冠垂柳(Kamuro)、蕊心牡丹(Pistil)、子母星裂(Crossette)、
     双层星环、参考图细腻星芒、以及零点「20 / 27」星尘烟花字
   - 升空尾迹微摆 + 飘落碎金火星 + 尾声钻石星尘闪烁
   ========================================================= */

class FireworksEngine {
  constructor(canvas, soundEngine) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.sound = soundEngine;

    this.width = 0;
    this.height = 0;
    this.dpr = 1;

    this.stars = [];
    this.shootingStars = [];
    this.rockets = [];
    this.particles = [];
    this.glitters = [];
    this.flashes = [];
    this.rings = [];

    // 氛围密度：'calm'（静谧）| 'vivid'（璀璨）| 'festive'（狂欢）
    this.density = 'vivid';
    this.phase = 'normal'; // 'normal' | 'final10' | 'celebrate'

    this.lastTime = 0;
    this.autoTimer = 0.4;
    this.shootingTimer = 5;

    this.finaleTimers = [];
    this.running = false;

    // 协调高雅的礼花色板（与深黑 OLED 背景与磨砂翻页时钟高度统一）
    this.palettes = [
      {
        name: 'champagne',
        core: '#fffdf5',
        colors: ['#ffebb8', '#ffd378', '#f2ae4c', '#fff6dc'],
        pistil: '#dceaff',
        glow: '255, 212, 130',
        weight: 4.5,
      },
      {
        name: 'roseGold',
        core: '#fff9f5',
        colors: ['#ffdcd0', '#ffb69e', '#f58f84', '#ffe6b8'],
        pistil: '#fff4d6',
        glow: '255, 178, 152',
        weight: 2.6,
      },
      {
        name: 'starlight',
        core: '#ffffff',
        colors: ['#fffaf0', '#f6dfad', '#d8e8ff', '#ffe2a6'],
        pistil: '#ffd47e',
        glow: '240, 228, 200',
        weight: 2.8,
      },
      {
        name: 'amberSilk',
        core: '#fffaf0',
        colors: ['#ffd580', '#ffaa4a', '#ffebb8', '#f29538'],
        pistil: '#fff8e7',
        glow: '255, 176, 84',
        weight: 2.2,
      },
      {
        name: 'moonSilver',
        core: '#ffffff',
        colors: ['#e6f2ff', '#b3d4ff', '#fff9eb', '#f4d694'],
        pistil: '#ffd98a',
        glow: '186, 216, 255',
        weight: 1.8,
      },
      {
        name: 'lavenderGold',
        core: '#fffaff',
        colors: ['#ecd6ff', '#d6b4ff', '#ffe2a8', '#fff4e4'],
        pistil: '#ffd47e',
        glow: '220, 186, 255',
        weight: 1.3,
      },
    ];

    // 预渲染光学柔光贴图缓存（大幅提升移动端辉光质感与帧率）
    this.glowSprites = new Map();
    this._initGlowSprites();

    this._onResize = this.resize.bind(this);
    this._loop = this.loop.bind(this);

    this.resize();
    window.addEventListener('resize', this._onResize);
    window.addEventListener('orientationchange', () => {
      setTimeout(() => this.resize(), 160);
    });
  }

  _initGlowSprites() {
    const createSprite = (rgb) => {
      const size = 48;
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      const gctx = c.getContext('2d');
      const half = size / 2;
      const grad = gctx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      grad.addColorStop(0.22, `rgba(${rgb}, 0.65)`);
      grad.addColorStop(0.55, `rgba(${rgb}, 0.16)`);
      grad.addColorStop(1, `rgba(${rgb}, 0)`);
      gctx.fillStyle = grad;
      gctx.fillRect(0, 0, size, size);
      return c;
    };

    for (const pal of this.palettes) {
      this.glowSprites.set(pal.glow, createSprite(pal.glow));
    }
    this.defaultSprite = createSprite('255, 220, 150');
  }

  _getSprite(rgb) {
    return this.glowSprites.get(rgb) || this.defaultSprite;
  }

  resize() {
    // 使用 clientWidth / clientHeight 获取画布未旋转前的真实逻辑宽高（兼容 90° 强制横屏）
    const cw = this.canvas.clientWidth || this.canvas.parentElement?.clientWidth || window.innerWidth;
    const ch = this.canvas.clientHeight || this.canvas.parentElement?.clientHeight || window.innerHeight;
    this.width = Math.max(1, cw);
    this.height = Math.max(1, ch);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.ctx.fillStyle = '#020204';
    this.ctx.fillRect(0, 0, this.width, this.height);

    this._initStars();
  }

  _initStars() {
    const count = Math.min(115, Math.max(50, Math.floor((this.width * this.height) / 9800)));
    this.stars = [];
    for (let i = 0; i < count; i++) {
      this.stars.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height * 0.9,
        r: Math.random() * 1.1 + 0.25,
        baseAlpha: Math.random() * 0.42 + 0.1,
        twinkleSpeed: Math.random() * 1.6 + 0.5,
        phase: Math.random() * Math.PI * 2,
        warm: Math.random() > 0.42,
      });
    }
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    // 开场即刻绽放两朵精致礼花，马上呈现优雅氛围
    setTimeout(() => this.spawnDelicatePeek(), 360);
    setTimeout(() => this.launchAmbientFirework(), 920);
    requestAnimationFrame(this._loop);
  }

  setDensity(mode) {
    this.density = mode;
  }

  setPhase(phase) {
    this.phase = phase;
    if (phase !== 'celebrate') {
      this._clearFinaleTimers();
    }
  }

  _clearFinaleTimers() {
    this.finaleTimers.forEach((id) => clearTimeout(id));
    this.finaleTimers = [];
  }

  _pickPalette(preferGold = false) {
    if (preferGold) return this.palettes[0];
    const total = this.palettes.reduce((sum, p) => sum + p.weight, 0);
    let r = Math.random() * total;
    for (const p of this.palettes) {
      r -= p.weight;
      if (r <= 0) return p;
    }
    return this.palettes[0];
  }

  /** 参考图同款：时钟边缘与下方悄然绽放的细腻星芒 */
  spawnDelicatePeek() {
    const isLandscape = this.width >= this.height;
    const spots = isLandscape
      ? [
          { x: this.width * 0.5, y: this.height * 0.7 },
          { x: this.width * 0.81, y: this.height * 0.58 },
          { x: this.width * 0.19, y: this.height * 0.55 },
          { x: this.width * 0.84, y: this.height * 0.28 },
          { x: this.width * 0.16, y: this.height * 0.28 },
        ]
      : [
          { x: this.width * 0.5, y: this.height * 0.6 },
          { x: this.width * 0.82, y: this.height * 0.54 },
          { x: this.width * 0.18, y: this.height * 0.34 },
        ];
    const pick = spots[Math.floor(Math.random() * spots.length)];
    const jitterX = (Math.random() - 0.5) * this.width * 0.05;
    const jitterY = (Math.random() - 0.5) * this.height * 0.05;
    this.explode(pick.x + jitterX, pick.y + jitterY, 'delicate', this._pickPalette(true), 0.9);
  }

  /** 环境礼花（横屏下巧妙分布于左右天际、上弧与边缘，构图饱满而不喧宾夺主） */
  launchAmbientFirework() {
    const isLandscape = this.width >= this.height;
    let tx;
    let ty;

    if (isLandscape) {
      const zone = Math.random();
      if (zone < 0.4) {
        // 左侧开阔夜空
        tx = this.width * (0.08 + Math.random() * 0.19);
        ty = this.height * (0.16 + Math.random() * 0.46);
      } else if (zone < 0.8) {
        // 右侧开阔夜空
        tx = this.width * (0.73 + Math.random() * 0.19);
        ty = this.height * (0.16 + Math.random() * 0.46);
      } else {
        // 上空边缘或下方星芒点缀
        tx = this.width * (0.28 + Math.random() * 0.44);
        ty = Math.random() < 0.55
          ? this.height * (0.11 + Math.random() * 0.14)
          : this.height * (0.68 + Math.random() * 0.11);
      }
    } else {
      tx = this.width * (0.12 + Math.random() * 0.76);
      ty = Math.random() < 0.65
        ? this.height * (0.12 + Math.random() * 0.22)
        : this.height * (0.6 + Math.random() * 0.18);
    }

    const types = ['kamuro', 'pistil', 'delicate', 'crossette', 'doubleRing', 'chrysanthemum'];
    const weights = [0.25, 0.22, 0.2, 0.13, 0.1, 0.1];
    let r = Math.random();
    let type = 'kamuro';
    for (let i = 0; i < types.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        type = types[i];
        break;
      }
    }

    this.launchTo(tx, ty, type, this._pickPalette(), 0.86 + Math.random() * 0.26);
  }

  /** 用户轻触屏幕：指哪放哪 */
  launchInteractive(x, y) {
    const types = ['kamuro', 'pistil', 'crossette', 'doubleRing', 'chrysanthemum', 'delicate'];
    const type = types[Math.floor(Math.random() * types.length)];
    const clampedY = Math.max(this.height * 0.08, Math.min(this.height * 0.84, y));
    this.launchTo(x, clampedY, type, this._pickPalette(), 1.0 + Math.random() * 0.24, true);
  }

  /** 用户上滑手势：齐发三朵香槟金扇形礼花 */
  launchSwipeVolley(centerX) {
    const spread = Math.min(this.width * 0.23, 190);
    const offsets = [-spread, 0, spread];
    offsets.forEach((dx, idx) => {
      setTimeout(() => {
        const tx = Math.max(this.width * 0.09, Math.min(this.width * 0.91, centerX + dx));
        const ty = this.height * (0.18 + Math.abs(idx - 1) * 0.08 + Math.random() * 0.07);
        const type = idx === 1 ? 'kamuro' : 'pistil';
        this.launchTo(tx, ty, type, this._pickPalette(idx === 1), 1.12, true);
      }, idx * 115);
    });
  }

  /** 发射一枚带有真实微摆与火星尾迹的礼花弹 */
  launchTo(tx, ty, type = 'kamuro', palette = null, scale = 1, interactive = false) {
    const pal = palette || this._pickPalette();
    const startX = tx + (Math.random() - 0.5) * Math.min(this.width * 0.14, 115);
    const startY = this.height + 8;

    const duration = 0.56 + Math.random() * 0.3;
    const vx = (tx - startX) / duration;
    const gravity = 280;
    const vy = (ty - startY - 0.5 * gravity * duration * duration) / duration;

    this.rockets.push({
      x: startX,
      y: startY,
      vx,
      vy,
      gravity,
      age: 0,
      duration,
      tx,
      ty,
      type,
      palette: pal,
      scale,
      wobbleAmp: 2.2 + Math.random() * 3.4,
      wobbleFreq: 13 + Math.random() * 7,
      wobblePhase: Math.random() * Math.PI * 2,
      trail: [],
    });

    if (interactive || Math.random() < 0.45) {
      this.sound?.playLaunch();
    }
  }

  /** 2027 零点编排盛典交响 */
  triggerMidnightFinale() {
    this._clearFinaleTimers();
    this.phase = 'celebrate';
    this.sound?.playMidnightChime();

    const w = this.width;
    const h = this.height;
    const schedule = (ms, fn) => {
      const id = setTimeout(fn, ms);
      this.finaleTimers.push(id);
    };

    // 第 1 波（0ms）：零点瞬间左右双翼金冠垂柳 + 蕊心牡丹盛放
    schedule(0, () => {
      this.explode(w * 0.14, h * 0.3, 'kamuro', this.palettes[0], 1.28);
      this.explode(w * 0.86, h * 0.3, 'kamuro', this.palettes[0], 1.28);
      this.explode(w * 0.22, h * 0.62, 'delicate', this.palettes[1], 1.05);
      this.explode(w * 0.78, h * 0.62, 'delicate', this.palettes[2], 1.05);
    });

    // 第 2 波（420ms）：横扫天际的六连扇形金浪
    [0.09, 0.21, 0.33, 0.67, 0.79, 0.91].forEach((rx, i) => {
      schedule(320 + i * 135, () => {
        const ty = h * (0.18 + (i % 2) * 0.16);
        const type = i % 3 === 0 ? 'pistil' : i % 3 === 1 ? 'crossette' : 'kamuro';
        this.launchTo(w * rx, ty, type, this._pickPalette(i === 0 || i === 5), 1.14);
      });
    });

    // 第 3 波（1900ms）：左右夜空双翼璀璨绽放金色粒子「20」与「27」
    schedule(1900, () => {
      if (w >= h) {
        this.spawnTextFirework('20', w * 0.135, h * 0.42);
        this.spawnTextFirework('27', w * 0.865, h * 0.42);
      } else {
        this.spawnTextFirework('2027', w * 0.5, h * 0.17);
      }
    });

    // 第 4 波（3400ms）：子母星裂 + 玫瑰金双环呼应
    schedule(3350, () => {
      this.launchTo(w * 0.15, h * 0.26, 'crossette', this.palettes[0], 1.22);
      this.launchTo(w * 0.85, h * 0.26, 'crossette', this.palettes[1], 1.22);
    });
    schedule(4050, () => {
      this.launchTo(w * 0.22, h * 0.54, 'doubleRing', this.palettes[1], 1.1);
      this.launchTo(w * 0.78, h * 0.54, 'doubleRing', this.palettes[4], 1.1);
    });

    // 第 5 波（5200ms ~ 12500ms）：层次丰富的连绵礼花秀
    for (let i = 0; i < 11; i++) {
      schedule(5150 + i * 680, () => {
        const leftSide = i % 2 === 0;
        const rx = leftSide ? 0.08 + Math.random() * 0.18 : 0.74 + Math.random() * 0.18;
        const ry = 0.16 + Math.random() * 0.46;
        const types = ['kamuro', 'pistil', 'crossette', 'doubleRing', 'chrysanthemum', 'delicate'];
        this.launchTo(
          w * rx,
          h * ry,
          types[i % types.length],
          this._pickPalette(i % 3 === 0),
          1.08 + Math.random() * 0.22
        );
      });
    }

    // 第 6 波（13200ms）：盛大谢幕——双翼金雨幕 + 二次「20 / 27」星尘留念
    schedule(13200, () => {
      if (w >= h) {
        this.spawnTextFirework('20', w * 0.135, h * 0.42);
        this.spawnTextFirework('27', w * 0.865, h * 0.42);
      } else {
        this.spawnTextFirework('2027', w * 0.5, h * 0.17);
      }
      this.launchTo(w * 0.12, h * 0.24, 'kamuro', this.palettes[0], 1.3);
      this.launchTo(w * 0.88, h * 0.24, 'kamuro', this.palettes[0], 1.3);
    });
  }

  /** 将「20 / 27」采集成闪烁的香槟金星尘粒子 */
  spawnTextFirework(text, cx, cy) {
    const off = document.createElement('canvas');
    const isLandscape = this.width >= this.height;
    const fontSize = Math.round(
      text.length <= 2 && isLandscape
        ? Math.min(this.width * 0.095, this.height * 0.24, 92)
        : Math.min(this.width * (isLandscape ? 0.13 : 0.22), this.height * 0.22, 118)
    );
    const pad = 20;
    off.width = Math.max(120, Math.round(fontSize * text.length * 0.82 + pad * 2));
    off.height = Math.max(70, Math.round(fontSize * 1.4 + pad * 2));

    const octx = off.getContext('2d');
    octx.clearRect(0, 0, off.width, off.height);
    octx.fillStyle = '#ffffff';
    octx.font = `700 ${fontSize}px "DIN Alternate", "SF Pro Display", "Helvetica Neue", Arial, sans-serif`;
    octx.textAlign = 'center';
    octx.textBaseline = 'middle';
    octx.fillText(text, off.width / 2, off.height / 2);

    const img = octx.getImageData(0, 0, off.width, off.height).data;
    const step = Math.max(3, Math.round(fontSize / 21));
    const points = [];

    for (let y = 0; y < off.height; y += step) {
      for (let x = 0; x < off.width; x += step) {
        const alpha = img[(y * off.width + x) * 4 + 3];
        if (alpha > 128) {
          points.push({ dx: x - off.width / 2, dy: y - off.height / 2 });
        }
      }
    }

    const maxPts = 185;
    const stride = Math.max(1, Math.ceil(points.length / maxPts));
    const pal = this.palettes[0];

    this._triggerFlash(cx, cy, pal.glow, 0.34, fontSize * 1.75);
    this.sound?.playBurst(1.0);

    for (let i = 0; i < points.length; i += stride) {
      const pt = points[i];
      const tx = cx + pt.dx;
      const ty = cy + pt.dy;
      const color = pal.colors[i % pal.colors.length];

      this.particles.push({
        kind: 'text',
        x: cx + pt.dx * 0.12,
        y: cy + pt.dy * 0.12,
        tx,
        ty,
        vx: (Math.random() - 0.5) * 16,
        vy: (Math.random() - 0.5) * 14,
        age: 0,
        holdTime: 1.7 + Math.random() * 0.4,
        life: 3.3 + Math.random() * 0.7,
        size: 1.55 + Math.random() * 1.05,
        color,
        glow: pal.glow,
        twinkle: Math.random() * Math.PI * 2,
        trail: [],
      });
    }
  }

  /** 生成 3D 球面均匀分布的速度向量（让烟花拥有真实立体纵深） */
  _sampleSphereDir() {
    const u = Math.random();
    const v = Math.random();
    const theta = 2 * Math.PI * u;
    const phi = Math.acos(2 * v - 1);
    const sinPhi = Math.sin(phi);
    return {
      dx: sinPhi * Math.cos(theta),
      dy: sinPhi * Math.sin(theta),
      dz: Math.cos(phi), // -1（远）~ +1（近）
    };
  }

  /** 烟花核心绽放算法 */
  explode(x, y, type, palette, scale = 1) {
    const pal = palette || this._pickPalette();
    const minDim = Math.min(this.width, this.height);
    // 按 60fps 阻尼积分计算：让礼花在横屏夜空舒展到约 85~115px 半径，大气而不拥挤
    const baseSpeed = Math.max(120, Math.min(310, minDim * 0.56)) * scale;

    // 移动端与桌面端分别智能控流，保证 60fps 丝滑
    const maxParticles = this.width > 900 ? 1650 : 1050;
    if (this.particles.length > maxParticles) {
      this.particles.splice(0, Math.min(220, this.particles.length - maxParticles + 140));
    }

    this._triggerFlash(x, y, pal.glow, 0.28 * scale, baseSpeed * 0.95);
    this.sound?.playBurst(Math.min(1, 0.72 * scale));

    if (type === 'delicate') {
      // 参考图标志性细腻星芒：温润珍珠光环 + 双层精致放射光点
      this.rings.push({
        x,
        y,
        r: 2,
        maxR: 15 * scale,
        alpha: 0.95,
        color: pal.colors[0],
        lineWidth: 2.1,
      });

      const rays = Math.round(32 + Math.random() * 14);
      for (let i = 0; i < rays; i++) {
        const angle = (Math.PI * 2 * i) / rays + (Math.random() - 0.5) * 0.06;
        for (let l = 0; l < 2; l++) {
          const speed = baseSpeed * (l === 0 ? 0.58 + Math.random() * 0.24 : 0.26 + Math.random() * 0.16);
          this.particles.push({
            kind: 'spark',
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            depth: l === 0 ? 0.85 : 0.55,
            drag: 0.935,
            gravity: 30,
            age: 0,
            life: 1.15 + Math.random() * 0.65,
            size: l === 0 ? 1.6 : 1.05,
            color: pal.colors[(i + l) % pal.colors.length],
            core: pal.core,
            glow: pal.glow,
            strobe: true,
            shedGlitter: l === 0 && i % 3 === 0,
            twinkle: Math.random() * Math.PI * 2,
            trailLen: 6,
            trail: [],
          });
        }
      }
      return;
    }

    if (type === 'kamuro') {
      // 金冠垂柳（Kamuro Willow）：丝绒长金丝、3D 球冠、舒缓垂落、沿途飘落碎金星尘
      const count = Math.round(68 + Math.random() * 18);
      for (let i = 0; i < count; i++) {
        const dir = this._sampleSphereDir();
        const speed = baseSpeed * (0.62 + Math.random() * 0.48);
        const depth = (dir.dz + 1) * 0.5; // 0 ~ 1
        this.particles.push({
          kind: 'spark',
          x,
          y,
          vx: dir.dx * speed,
          vy: dir.dy * speed - 12,
          depth,
          drag: 0.964,
          gravity: 82,
          age: 0,
          life: 2.35 + Math.random() * 1.05,
          size: (1.1 + depth * 0.75) * (0.85 + Math.random() * 0.3),
          color: pal.colors[i % pal.colors.length],
          core: pal.core,
          glow: pal.glow,
          strobe: true,
          shedGlitter: i % 2 === 0,
          twinkle: Math.random() * Math.PI * 2,
          trailLen: 14,
          trail: [],
        });
      }
      return;
    }

    if (type === 'pistil') {
      // 蕊心牡丹（Peony + Pistil）：外层 3D 球面锦簇 + 内层撞色亮蕊
      const outerCount = Math.round(64 + Math.random() * 16);
      const innerCount = Math.round(28 + Math.random() * 8);

      for (let i = 0; i < outerCount; i++) {
        const dir = this._sampleSphereDir();
        const speed = baseSpeed * (0.82 + Math.random() * 0.24);
        const depth = (dir.dz + 1) * 0.5;
        this.particles.push({
          kind: 'spark',
          x,
          y,
          vx: dir.dx * speed,
          vy: dir.dy * speed,
          depth,
          drag: 0.958,
          gravity: 56,
          age: 0,
          life: 1.65 + Math.random() * 0.55,
          size: 1.15 + depth * 0.8,
          color: pal.colors[i % pal.colors.length],
          core: pal.core,
          glow: pal.glow,
          strobe: i % 3 === 0,
          shedGlitter: i % 4 === 0,
          twinkle: Math.random() * Math.PI * 2,
          trailLen: 10,
          trail: [],
        });
      }

      for (let i = 0; i < innerCount; i++) {
        const dir = this._sampleSphereDir();
        const speed = baseSpeed * (0.36 + Math.random() * 0.14);
        const depth = (dir.dz + 1) * 0.5;
        this.particles.push({
          kind: 'spark',
          x,
          y,
          vx: dir.dx * speed,
          vy: dir.dy * speed,
          depth,
          drag: 0.94,
          gravity: 38,
          age: 0,
          life: 1.15 + Math.random() * 0.35,
          size: 1.2 + depth * 0.75,
          color: pal.pistil,
          core: '#ffffff',
          glow: pal.glow,
          strobe: true,
          shedGlitter: false,
          twinkle: Math.random() * Math.PI * 2,
          trailLen: 6,
          trail: [],
        });
      }
      return;
    }

    if (type === 'crossette') {
      // 子母星裂（Crossette）：12 枚明亮母星飞出后在空中二次裂变成星芒
      const count = 12;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.12;
        const speed = baseSpeed * (0.72 + Math.random() * 0.2);
        this.particles.push({
          kind: 'crossette',
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          depth: 0.95,
          drag: 0.958,
          gravity: 44,
          age: 0,
          life: 0.46 + Math.random() * 0.16,
          size: 2.2,
          color: pal.colors[i % pal.colors.length],
          core: pal.core,
          glow: pal.glow,
          palette: pal,
          scale: scale * 0.65,
          trailLen: 10,
          trail: [],
        });
      }
      return;
    }

    if (type === 'doubleRing') {
      // 双层倾斜星环（带微弱 3D 俯仰透视，优雅几何感）
      const tilt = (Math.random() - 0.5) * 0.55;
      const rot = (Math.random() - 0.5) * 0.7;
      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);
      const squashY = Math.max(0.55, Math.cos(tilt));

      const spawnRing = (n, speedFactor, color, size, life) => {
        for (let i = 0; i < n; i++) {
          const a = (Math.PI * 2 * i) / n;
          const rx = Math.cos(a) * baseSpeed * speedFactor;
          const ry = Math.sin(a) * baseSpeed * speedFactor * squashY;
          const vx = rx * cosR - ry * sinR;
          const vy = rx * sinR + ry * cosR;
          this.particles.push({
            kind: 'spark',
            x,
            y,
            vx,
            vy,
            depth: 0.85,
            drag: 0.946,
            gravity: 40,
            age: 0,
            life: life + Math.random() * 0.3,
            size,
            color,
            core: pal.core,
            glow: pal.glow,
            strobe: i % 2 === 0,
            shedGlitter: false,
            twinkle: Math.random() * Math.PI * 2,
            trailLen: 8,
            trail: [],
          });
        }
      };

      spawnRing(38, 0.88, pal.colors[0], 1.75, 1.45);
      spawnRing(22, 0.48, pal.pistil, 1.4, 1.2);
      return;
    }

    // 默认：3D 锦簇菊花（Chrysanthemum）
    const count = Math.round(62 + Math.random() * 18);
    for (let i = 0; i < count; i++) {
      const dir = this._sampleSphereDir();
      const speed = baseSpeed * (0.76 + Math.random() * 0.28);
      const depth = (dir.dz + 1) * 0.5;
      this.particles.push({
        kind: 'spark',
        x,
        y,
        vx: dir.dx * speed,
        vy: dir.dy * speed,
        depth,
        drag: 0.948,
        gravity: 52,
        age: 0,
        life: 1.55 + Math.random() * 0.6,
        size: 1.35 + depth * 0.85,
        color: pal.colors[i % pal.colors.length],
        core: pal.core,
        glow: pal.glow,
        strobe: Math.random() < 0.38,
        shedGlitter: i % 3 === 0,
        twinkle: Math.random() * Math.PI * 2,
        trailLen: 11,
        trail: [],
      });
    }
  }

  /** 子母弹二次裂变 */
  _splitCrossette(parent) {
    const pal = parent.palette;
    const baseAngle = Math.atan2(parent.vy, parent.vx);
    const subSpeed = 52 * (parent.scale || 0.7);
    const branches = 5;

    this._triggerFlash(parent.x, parent.y, pal.glow, 0.14, 26);

    for (let i = 0; i < branches; i++) {
      const a = baseAngle + (Math.PI * 2 * i) / branches + (Math.random() - 0.5) * 0.2;
      const spd = subSpeed * (0.8 + Math.random() * 0.45);
      this.particles.push({
        kind: 'spark',
        x: parent.x,
        y: parent.y,
        vx: parent.vx * 0.25 + Math.cos(a) * spd,
        vy: parent.vy * 0.25 + Math.sin(a) * spd,
        depth: 0.82,
        drag: 0.935,
        gravity: 48,
        age: 0,
        life: 0.75 + Math.random() * 0.4,
        size: 1.35,
        color: pal.colors[i % pal.colors.length],
        core: pal.core,
        glow: pal.glow,
        strobe: true,
        shedGlitter: false,
        twinkle: Math.random() * Math.PI * 2,
        trailLen: 7,
        trail: [],
      });
    }
  }

  /** 飘落的微小碎金星尘 */
  _spawnGlitter(x, y, color) {
    if (this.glitters.length > 260) return;
    this.glitters.push({
      x: x + (Math.random() - 0.5) * 3,
      y: y + (Math.random() - 0.5) * 3,
      vx: (Math.random() - 0.5) * 18,
      vy: 8 + Math.random() * 18,
      age: 0,
      life: 0.42 + Math.random() * 0.48,
      size: 0.7 + Math.random() * 0.85,
      color,
      phase: Math.random() * Math.PI * 2,
    });
  }

  _triggerFlash(x, y, rgb, alpha, radius) {
    this.flashes.push({
      x,
      y,
      r: radius,
      rgb,
      alpha: Math.min(0.46, alpha),
      age: 0,
      life: 0.42,
    });
  }

  _getAutoInterval() {
    if (this.phase === 'celebrate') {
      return this.density === 'calm' ? 0.9 : 0.38 + Math.random() * 0.42;
    }
    if (this.phase === 'final10') {
      return 1.25 + Math.random() * 0.65;
    }
    if (this.density === 'calm') return 2.6 + Math.random() * 2.0;
    if (this.density === 'festive') return 0.58 + Math.random() * 0.58;
    return 1.35 + Math.random() * 1.35;
  }

  _spawnShootingStar() {
    const startX = this.width * (0.2 + Math.random() * 0.7);
    const startY = this.height * (0.04 + Math.random() * 0.22);
    const angle = Math.PI * (0.68 + Math.random() * 0.14);
    const speed = 360 + Math.random() * 220;
    this.shootingStars.push({
      x: startX,
      y: startY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      len: 58 + Math.random() * 48,
      age: 0,
      life: 0.62 + Math.random() * 0.32,
    });
  }

  loop(now) {
    if (!this.running) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    this._update(dt);
    this._render(now / 1000);

    requestAnimationFrame(this._loop);
  }

  _update(dt) {
    // 1. 自动烟花调度
    this.autoTimer -= dt;
    if (this.autoTimer <= 0) {
      if (Math.random() < 0.24 && this.phase === 'normal') {
        this.spawnDelicatePeek();
      } else {
        this.launchAmbientFirework();
      }
      this.autoTimer = this._getAutoInterval();
    }

    // 2. 静谧流星
    this.shootingTimer -= dt;
    if (this.shootingTimer <= 0) {
      if (this.phase === 'normal') {
        this._spawnShootingStar();
      }
      this.shootingTimer = 7 + Math.random() * 9;
    }

    // 3. 更新流星
    for (let i = this.shootingStars.length - 1; i >= 0; i--) {
      const s = this.shootingStars[i];
      s.age += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.age >= s.life) this.shootingStars.splice(i, 1);
    }

    // 4. 更新上升礼花弹（带空气微摆与飘落火星）
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.trail.push({ x: r.x, y: r.y });
      if (r.trail.length > 11) r.trail.shift();

      r.age += dt;
      r.vy += r.gravity * dt;
      const wobble = Math.sin(r.age * r.wobbleFreq + r.wobblePhase) * r.wobbleAmp * dt * 16;
      r.x += r.vx * dt + wobble;
      r.y += r.vy * dt;

      if (Math.random() < 0.55) {
        this._spawnGlitter(r.x, r.y, '#ffe6ad');
      }

      if (r.age >= r.duration) {
        this.explode(r.tx, r.ty, r.type, r.palette, r.scale);
        this.rockets.splice(i, 1);
      }
    }

    // 5. 更新星芒中心光环
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const rg = this.rings[i];
      rg.r += (rg.maxR - rg.r) * Math.min(1, dt * 10);
      rg.alpha -= dt * 1.35;
      if (rg.alpha <= 0) this.rings.splice(i, 1);
    }

    // 6. 更新爆裂辉光
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const fl = this.flashes[i];
      fl.age += dt;
      if (fl.age >= fl.life) this.flashes.splice(i, 1);
    }

    // 7. 更新碎金星尘
    for (let i = this.glitters.length - 1; i >= 0; i--) {
      const g = this.glitters[i];
      g.age += dt;
      if (g.age >= g.life) {
        this.glitters.splice(i, 1);
        continue;
      }
      g.vy += 22 * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
    }

    // 8. 更新主烟花粒子
    const frameFactor = dt * 60;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;

      if (p.age >= p.life) {
        if (p.kind === 'crossette') {
          this._splitCrossette(p);
        }
        this.particles.splice(i, 1);
        continue;
      }

      if (p.kind === 'text') {
        if (p.age < p.holdTime) {
          const ease = Math.min(1, dt * 6.8);
          p.x += (p.tx - p.x) * ease;
          p.y += (p.ty - p.y) * ease;
        } else {
          p.vy += 24 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        }
        continue;
      }

      p.trail.push({ x: p.x, y: p.y });
      if (p.trail.length > p.trailLen) p.trail.shift();

      const damp = Math.pow(p.drag, frameFactor);
      p.vx *= damp;
      p.vy *= damp;
      p.vy += p.gravity * dt;

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // 垂柳与锦冠在下落中后段悄然飘落微光碎金
      if (p.shedGlitter && p.age > 0.25 && Math.random() < 0.16) {
        this._spawnGlitter(p.x, p.y, p.color);
      }
    }
  }

  _render(timeSec) {
    const ctx = this.ctx;

    // 1. 丝绒级长曝光余晖擦除（保持纯黑 OLED 基底 + 柔顺垂柳金丝）
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(2, 2, 4, 0.18)';
    ctx.fillRect(0, 0, this.width, this.height);

    // 2. 深邃夜空微星
    for (let i = 0; i < this.stars.length; i++) {
      const st = this.stars[i];
      const twinkle = 0.5 + 0.5 * Math.sin(timeSec * st.twinkleSpeed + st.phase);
      const a = st.baseAlpha * twinkle;
      ctx.fillStyle = st.warm
        ? `rgba(255, 244, 222, ${a.toFixed(3)})`
        : `rgba(218, 232, 255, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. 加法混合绘制所有发光体（真实光学叠加感）
    ctx.globalCompositeOperation = 'lighter';

    // 3a. 流星
    for (const s of this.shootingStars) {
      const progress = s.age / s.life;
      const alpha = Math.sin(progress * Math.PI) * 0.72;
      const mag = Math.hypot(s.vx, s.vy) || 1;
      const tx = s.x - (s.vx / mag) * s.len;
      const ty = s.y - (s.vy / mag) * s.len;

      const grad = ctx.createLinearGradient(s.x, s.y, tx, ty);
      grad.addColorStop(0, `rgba(255, 250, 238, ${alpha.toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255, 248, 230, 0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }

    // 3b. 爆炸中心柔光氛围晕（局部光学散射，绝不染脏整个夜空）
    for (const fl of this.flashes) {
      const t = fl.age / fl.life;
      const a = fl.alpha * Math.pow(1 - t, 1.8);
      const grad = ctx.createRadialGradient(fl.x, fl.y, 0, fl.x, fl.y, fl.r);
      grad.addColorStop(0, `rgba(255, 250, 235, ${(a * 0.85).toFixed(3)})`);
      grad.addColorStop(0.28, `rgba(${fl.rgb}, ${(a * 0.52).toFixed(3)})`);
      grad.addColorStop(0.65, `rgba(${fl.rgb}, ${(a * 0.12).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${fl.rgb}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(fl.x, fl.y, fl.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3c. 上升礼花弹彗尾 + 光学辉光头
    for (const r of this.rockets) {
      if (r.trail.length > 1) {
        const tail = r.trail[0];
        const grad = ctx.createLinearGradient(r.x, r.y, tail.x, tail.y);
        grad.addColorStop(0, 'rgba(255, 248, 224, 0.92)');
        grad.addColorStop(0.45, 'rgba(255, 208, 130, 0.45)');
        grad.addColorStop(1, 'rgba(255, 190, 100, 0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.0;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(r.x, r.y);
        for (let j = r.trail.length - 1; j >= 0; j--) {
          ctx.lineTo(r.trail[j].x, r.trail[j].y);
        }
        ctx.stroke();
      }

      const sp = this._getSprite(r.palette.glow);
      ctx.globalAlpha = 0.95;
      ctx.drawImage(sp, r.x - 9, r.y - 9, 18, 18);
    }
    ctx.globalAlpha = 1;

    // 3d. 星芒中心光环
    for (const rg of this.rings) {
      ctx.strokeStyle = rg.color;
      ctx.globalAlpha = Math.max(0, rg.alpha);
      ctx.lineWidth = rg.lineWidth;
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 3e. 碎金星尘（闪烁漂浮微粒）
    for (let i = 0; i < this.glitters.length; i++) {
      const g = this.glitters[i];
      const t = g.age / g.life;
      const blink = 0.35 + 0.65 * Math.sin(timeSec * 28 + g.phase);
      const a = (1 - t) * blink * 0.85;
      if (a <= 0.02) continue;
      ctx.globalAlpha = a;
      ctx.fillStyle = g.color;
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3f. 主烟花粒子：渐变拖尾 + 炽白点火核 + 光学光晕贴图
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const progress = p.age / p.life;

      if (p.kind === 'text') {
        const fadeIn = Math.min(1, p.age * 3.8);
        const fadeOut = p.age < p.holdTime ? 1 : Math.max(0, 1 - (p.age - p.holdTime) / (p.life - p.holdTime));
        const shimmer = 0.65 + 0.35 * Math.sin(timeSec * 16 + p.twinkle);
        const alpha = fadeIn * fadeOut * shimmer;
        if (alpha <= 0.02) continue;

        const sp = this._getSprite(p.glow);
        const glowR = p.size * 2.1;
        ctx.globalAlpha = alpha * 0.38;
        ctx.drawImage(sp, p.x - glowR, p.y - glowR, glowR * 2, glowR * 2);

        ctx.globalAlpha = alpha * 0.95;
        ctx.fillStyle = '#fffdf5';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.68, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      const depthFactor = 0.48 + (p.depth ?? 0.8) * 0.52;
      let alpha = (1 - Math.pow(progress, 1.45)) * depthFactor;
      if (p.strobe && progress > 0.32) {
        alpha *= 0.42 + 0.58 * Math.sin(timeSec * 26 + p.twinkle);
      }
      if (alpha <= 0.018) continue;

      // 渐变丝滑尾迹（头亮尾隐）
      if (p.trail.length > 1) {
        const tail = p.trail[0];
        const grad = ctx.createLinearGradient(p.x, p.y, tail.x, tail.y);
        grad.addColorStop(0, p.age < 0.14 ? p.core : p.color);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.strokeStyle = grad;
        ctx.globalAlpha = alpha * 0.78;
        ctx.lineWidth = p.size * 0.78;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        for (let j = p.trail.length - 1; j >= 0; j--) {
          ctx.lineTo(p.trail[j].x, p.trail[j].y);
        }
        ctx.stroke();
      }

      // 光学柔和辉光晕（用预渲染 sprite 替代昂贵的 shadowBlur）
      if (alpha > 0.15) {
        const sp = this._getSprite(p.glow);
        const halo = p.size * (p.age < 0.16 ? 3.8 : 2.6);
        ctx.globalAlpha = alpha * 0.48;
        ctx.drawImage(sp, p.x - halo, p.y - halo, halo * 2, halo * 2);
      }

      // 炽热星核（刚爆裂时呈现白炽亮心，随后过渡到主色）
      ctx.globalAlpha = Math.min(1, alpha * 1.05);
      ctx.fillStyle = p.age < 0.14 ? p.core : p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * 0.78, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}

window.FireworksEngine = FireworksEngine;
