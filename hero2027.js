/* =========================================================
   2027 手绘油画笔刷火焰大字渲染引擎（逐笔绘制 + 笔尖火花 + 边缘星尘）
   不规则艺术手写体：炽金 / 朱砂橘红 / 钴蓝笔触，纯 Canvas 2D 视网膜级绘制
   ========================================================= */

class HeroBrush2027 {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    // 逻辑艺术画板尺寸（保持 800 x 300 黄金宽高比）
    this.boardW = 800;
    this.boardH = 300;
    this.dpr = 1;

    // 离屏持久笔触画布：逐笔叠加真实毛刷纹理，绘制完成后零重复渲染开销
    this.paintCanvas = document.createElement('canvas');
    this.paintCtx = this.paintCanvas.getContext('2d');

    this.active = false;
    this.running = false;
    this.elapsed = 0;
    this.lastTime = 0;

    this.strokes = [];
    this.sparks = [];
    this.haloDust = [];

    this._loop = this.loop.bind(this);
    this._onResize = this.resize.bind(this);

    this._buildStrokes();
    this.resize();
    window.addEventListener('resize', this._onResize);
  }

  /** 采样 Catmull-Rom 样条曲线，获得平滑且富有人手律动的曲线点集与法向量 */
  _sampleSpline(ctrlPts, samples = 140) {
    const pts = [];
    const n = ctrlPts.length;
    if (n < 2) return pts;

    // 首尾补镜像端点
    const ext = [
      { x: 2 * ctrlPts[0].x - ctrlPts[1].x, y: 2 * ctrlPts[0].y - ctrlPts[1].y },
      ...ctrlPts,
      { x: 2 * ctrlPts[n - 1].x - ctrlPts[n - 2].x, y: 2 * ctrlPts[n - 1].y - ctrlPts[n - 2].y },
    ];

    const segs = n - 1;
    for (let i = 0; i <= samples; i++) {
      const u = (i / samples) * segs;
      const seg = Math.min(segs - 1, Math.floor(u));
      const t = u - seg;
      const t2 = t * t;
      const t3 = t2 * t;

      const p0 = ext[seg];
      const p1 = ext[seg + 1];
      const p2 = ext[seg + 2];
      const p3 = ext[seg + 3];

      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);

      pts.push({ x, y, t: i / samples, nx: 0, ny: 1 });
    }

    // 计算平滑切线与法向量
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      pts[i].tx = dx / len;
      pts[i].ty = dy / len;
      pts[i].nx = -dy / len;
      pts[i].ny = dx / len;
    }

    return pts;
  }

  /** 在多段色标中平滑插值 RGB */
  _sampleColor(stops, t) {
    const clamped = Math.max(0, Math.min(1, t));
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (clamped >= a.t && clamped <= b.t) {
        const k = (clamped - a.t) / (b.t - a.t || 1);
        return [
          Math.round(a.c[0] + (b.c[0] - a.c[0]) * k),
          Math.round(a.c[1] + (b.c[1] - a.c[1]) * k),
          Math.round(a.c[2] + (b.c[2] - a.c[2]) * k),
        ];
      }
    }
    return stops[stops.length - 1].c;
  }

  /** 为每一笔生成 24 根独立油画刷毛参数（模拟浓厚笔触与飞白质感） */
  _createBristles(seedOffset, count = 24) {
    const bristles = [];
    let seed = 1337 + seedOffset * 97;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < count; i++) {
      const norm = count > 1 ? (i / (count - 1)) * 2 - 1 : 0; // -1 ~ +1
      const isHighlight = i >= count - 5;
      const isUnder = i < 5;
      bristles.push({
        offset: norm * 0.92 + (rand() - 0.5) * 0.16,
        widthScale: isHighlight ? 0.11 + rand() * 0.08 : 0.14 + rand() * 0.15,
        alpha: isHighlight ? 0.58 + rand() * 0.3 : isUnder ? 0.48 + rand() * 0.25 : 0.62 + rand() * 0.28,
        waveAmp: 0.7 + rand() * 2.1,
        waveFreq: 4 + rand() * 6,
        wavePhase: rand() * Math.PI * 2,
        startCut: rand() * 0.055,
        endCut: 1 - rand() * 0.065,
        brightShift: isHighlight ? 46 + rand() * 32 : isUnder ? -38 - rand() * 22 : (rand() - 0.45) * 34,
      });
    }
    return bristles;
  }

  /** 构建富有艺术张力的不规则手绘 2027 全部笔画 */
  _buildStrokes() {
    const FLAME_GOLD_RED = [
      { t: 0.0, c: [255, 232, 92] },
      { t: 0.28, c: [255, 198, 42] },
      { t: 0.58, c: [255, 114, 24] },
      { t: 0.85, c: [236, 48, 22] },
      { t: 1.0, c: [212, 30, 26] },
    ];

    const CRIMSON_ORANGE = [
      { t: 0.0, c: [228, 36, 22] },
      { t: 0.38, c: [248, 72, 20] },
      { t: 0.78, c: [232, 42, 26] },
      { t: 1.0, c: [56, 108, 225] }, // 尾梢一点点蓝靛点缀呼应
    ];

    const ZERO_LOOP = [
      { t: 0.0, c: [255, 226, 78] },
      { t: 0.22, c: [255, 166, 30] },
      { t: 0.5, c: [242, 56, 20] },
      { t: 0.74, c: [255, 118, 24] },
      { t: 1.0, c: [255, 224, 84] },
    ];

    const SECOND_TWO_ARCH = [
      { t: 0.0, c: [255, 240, 102] },
      { t: 0.35, c: [255, 204, 48] },
      { t: 0.72, c: [255, 128, 24] },
      { t: 1.0, c: [238, 62, 22] },
    ];

    const COBALT_WAVE = [
      { t: 0.0, c: [240, 96, 38] },
      { t: 0.14, c: [46, 116, 232] },
      { t: 0.48, c: [64, 158, 255] },
      { t: 0.8, c: [32, 104, 226] },
      { t: 1.0, c: [112, 194, 255] },
    ];

    const SEVEN_TOP = [
      { t: 0.0, c: [255, 218, 68] },
      { t: 0.52, c: [255, 156, 30] },
      { t: 1.0, c: [255, 186, 46] },
    ];

    const SEVEN_STEM = [
      { t: 0.0, c: [255, 182, 42] },
      { t: 0.38, c: [252, 92, 22] },
      { t: 0.78, c: [232, 38, 20] },
      { t: 1.0, c: [255, 134, 34] },
    ];

    const rawDefs = [
      // 第 1 位「2」上弧与斜撇
      {
        pts: [
          { x: 84, y: 112 },
          { x: 108, y: 52 },
          { x: 176, y: 42 },
          { x: 214, y: 84 },
          { x: 194, y: 146 },
          { x: 132, y: 198 },
          { x: 66, y: 248 },
        ],
        width: 34,
        startTime: 0.0,
        duration: 0.44,
        colors: FLAME_GOLD_RED,
        sparkColor: '#ffd966',
      },
      // 第 1 位「2」底部豪放波浪横
      {
        pts: [
          { x: 56, y: 252 },
          { x: 112, y: 238 },
          { x: 170, y: 246 },
          { x: 226, y: 254 },
        ],
        width: 32,
        startTime: 0.38,
        duration: 0.24,
        colors: CRIMSON_ORANGE,
        sparkColor: '#ff9642',
      },
      // 第 2 位「0」手绘微倾饱满圆环（顶部顺滑搭接闭合，无折痕）
      {
        pts: [
          { x: 354, y: 66 },
          { x: 318, y: 50 },
          { x: 274, y: 78 },
          { x: 256, y: 146 },
          { x: 272, y: 220 },
          { x: 326, y: 254 },
          { x: 378, y: 218 },
          { x: 390, y: 138 },
          { x: 368, y: 68 },
          { x: 326, y: 50 },
          { x: 294, y: 60 },
        ],
        width: 34,
        startTime: 0.28,
        duration: 0.54,
        colors: ZERO_LOOP,
        sparkColor: '#ffcf54',
      },
      // 第 3 位「2」大弧线（略微高昂，极具动感）
      {
        pts: [
          { x: 430, y: 98 },
          { x: 460, y: 40 },
          { x: 536, y: 36 },
          { x: 576, y: 84 },
          { x: 548, y: 148 },
          { x: 484, y: 202 },
          { x: 422, y: 250 },
        ],
        width: 35,
        startTime: 0.6,
        duration: 0.44,
        colors: SECOND_TWO_ARCH,
        sparkColor: '#ffe066',
      },
      // 第 3 位「2」标志性电光钴蓝波浪底横
      {
        pts: [
          { x: 414, y: 248 },
          { x: 474, y: 234 },
          { x: 536, y: 246 },
          { x: 594, y: 260 },
        ],
        width: 35,
        startTime: 0.96,
        duration: 0.28,
        colors: COBALT_WAVE,
        sparkColor: '#7ad4ff',
      },
      // 第 4 位「7」飞扬横折顶
      {
        pts: [
          { x: 612, y: 62 },
          { x: 668, y: 72 },
          { x: 720, y: 66 },
          { x: 756, y: 54 },
        ],
        width: 31,
        startTime: 1.02,
        duration: 0.22,
        colors: SEVEN_TOP,
        sparkColor: '#ffd966',
      },
      // 第 4 位「7」凌厉斜撇
      {
        pts: [
          { x: 752, y: 62 },
          { x: 722, y: 124 },
          { x: 690, y: 190 },
          { x: 664, y: 258 },
        ],
        width: 34,
        startTime: 1.2,
        duration: 0.36,
        colors: SEVEN_STEM,
        sparkColor: '#ff9642',
      },
    ];

    this.strokes = rawDefs.map((def, idx) => ({
      ...def,
      samples: this._sampleSpline(def.pts, 130),
      bristles: this._createBristles(idx, 24),
      drawnIdx: 0,
    }));

    // 围绕 2027 笔画外缘生成闪烁碎金星尘点（持续轻盈呼吸）
    this.haloDust = [];
    for (const s of this.strokes) {
      for (let i = 4; i < s.samples.length - 4; i += 5) {
        const pt = s.samples[i];
        const side = Math.random() < 0.5 ? -1 : 1;
        const dist = s.width * (0.58 + Math.random() * 0.72);
        this.haloDust.push({
          x: pt.x + pt.nx * side * dist + (Math.random() - 0.5) * 8,
          y: pt.y + pt.ny * side * dist + (Math.random() - 0.5) * 8,
          r: 0.9 + Math.random() * 1.45,
          revealAt: s.startTime + (i / s.samples.length) * s.duration,
          phase: Math.random() * Math.PI * 2,
          speed: 3.2 + Math.random() * 4.5,
          color: s.sparkColor === '#7ad4ff' && Math.random() < 0.45 ? '#9ce0ff' : Math.random() < 0.65 ? '#ffe79c' : '#ffb86c',
        });
      }
    }
  }

  resize() {
    const cw = this.canvas.clientWidth || 640;
    const ch = this.canvas.clientHeight || 240;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.max(1, Math.round(cw * this.dpr));
    this.canvas.height = Math.max(1, Math.round(ch * this.dpr));

    // 离屏绘制画布锁定高分辨率逻辑尺寸
    const pScale = Math.min(2, Math.max(1.5, this.dpr));
    this.paintScale = pScale;
    this.paintCanvas.width = Math.round(this.boardW * pScale);
    this.paintCanvas.height = Math.round(this.boardH * pScale);
    this.paintCtx.setTransform(pScale, 0, 0, pScale, 0, 0);

    // 若已经处于激活态，重绘已完成部分的笔触
    if (this.active) {
      this._redrawCompletedPaint();
    }
  }

  start() {
    this.active = true;
    this.startTimestamp = performance.now();
    this.elapsed = 0;
    this.sparks = [];
    for (const s of this.strokes) {
      s.drawnIdx = 0;
    }
    this.paintCtx.clearRect(0, 0, this.boardW, this.boardH);

    if (!this.running) {
      this.running = true;
      this.lastTime = performance.now();
      requestAnimationFrame(this._loop);
    }
  }

  stop() {
    this.active = false;
    this.running = false;
    this.elapsed = 0;
    this.sparks = [];
    for (const s of this.strokes) {
      s.drawnIdx = 0;
    }
    this.paintCtx.clearRect(0, 0, this.boardW, this.boardH);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  _redrawCompletedPaint() {
    this.paintCtx.clearRect(0, 0, this.boardW, this.boardH);
    for (const s of this.strokes) {
      const target = s.drawnIdx;
      s.drawnIdx = 0;
      if (target > 1) {
        this._paintStrokeSegment(s, 0, target);
        s.drawnIdx = target;
      }
    }
  }

  /** 将笔画从 fromIdx 到 toIdx 的多根油画刷毛真实印画到离屏画布 */
  _paintStrokeSegment(stroke, fromIdx, toIdx) {
    const pctx = this.paintCtx;
    const samples = stroke.samples;
    const total = samples.length - 1;
    const start = Math.max(1, fromIdx);
    const end = Math.min(total, toIdx);
    if (end < start) return;

    pctx.save();
    pctx.lineCap = 'round';
    pctx.lineJoin = 'round';

    for (let bIdx = 0; bIdx < stroke.bristles.length; bIdx++) {
      const b = stroke.bristles[bIdx];

      for (let i = start; i <= end; i++) {
        const ptA = samples[i - 1];
        const ptB = samples[i];
        const t = ptB.t;

        // 刷毛起落笔自然飞白参差
        if (t < b.startCut || t > b.endCut) continue;

        // 起笔轻、中段饱满、收笔利落的压感宽度曲线
        const taper = Math.sin(Math.min(1, t / 0.14) * (Math.PI / 2)) *
          Math.sin(Math.min(1, (1 - t) / 0.16) * (Math.PI / 2));
        const pressure = 0.52 + 0.48 * Math.max(0.15, taper);
        const halfW = stroke.width * 0.5 * pressure;

        const waveA = Math.sin(ptA.t * b.waveFreq * Math.PI + b.wavePhase) * b.waveAmp;
        const waveB = Math.sin(ptB.t * b.waveFreq * Math.PI + b.wavePhase) * b.waveAmp;

        const offA = b.offset * halfW + waveA;
        const offB = b.offset * halfW + waveB;

        const ax = ptA.x + ptA.nx * offA;
        const ay = ptA.y + ptA.ny * offA;
        const bx = ptB.x + ptB.nx * offB;
        const by = ptB.y + ptB.ny * offB;

        const baseRgb = this._sampleColor(stroke.colors, t);
        const r = Math.max(0, Math.min(255, Math.round(baseRgb[0] + b.brightShift)));
        const g = Math.max(0, Math.min(255, Math.round(baseRgb[1] + b.brightShift)));
        const bl = Math.max(0, Math.min(255, Math.round(baseRgb[2] + b.brightShift)));

        pctx.strokeStyle = `rgba(${r}, ${g}, ${bl}, ${b.alpha.toFixed(2)})`;
        pctx.lineWidth = Math.max(1.2, stroke.width * b.widthScale * pressure);
        pctx.beginPath();
        pctx.moveTo(ax, ay);
        pctx.lineTo(bx, by);
        pctx.stroke();
      }
    }

    pctx.restore();
  }

  /** 在正在挥毫的笔尖位置喷射灼热火星 */
  _emitTipSparks(pt, stroke) {
    const count = 4;
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 2.4;
      const baseAngle = Math.atan2(-pt.ty, -pt.tx) + spread;
      const speed = 35 + Math.random() * 115;
      this.sparks.push({
        x: pt.x + (Math.random() - 0.5) * stroke.width * 0.65,
        y: pt.y + (Math.random() - 0.5) * stroke.width * 0.65,
        vx: Math.cos(baseAngle) * speed,
        vy: Math.sin(baseAngle) * speed - 18,
        age: 0,
        life: 0.32 + Math.random() * 0.45,
        size: 1.1 + Math.random() * 1.9,
        color: Math.random() < 0.35 ? '#fffdf0' : stroke.sparkColor,
      });
    }
  }

  loop(now) {
    if (!this.running) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    // 采用真实时钟差值驱动书写进度，任何帧率下都能严格在 1.6s 内优雅完成 2027 全字绘制
    this.elapsed = (now - this.startTimestamp) / 1000;

    this._update(dt);
    this._render(now / 1000);

    requestAnimationFrame(this._loop);
  }

  _update(dt) {
    const activeTips = [];

    for (const s of this.strokes) {
      if (this.elapsed < s.startTime) continue;
      const rawP = Math.min(1, (this.elapsed - s.startTime) / s.duration);
      // 先快后稳的书写运笔缓动
      const eased = 1 - Math.pow(1 - rawP, 1.65);
      const targetIdx = Math.floor(eased * (s.samples.length - 1));

      if (targetIdx > s.drawnIdx) {
        this._paintStrokeSegment(s, s.drawnIdx, targetIdx);
        s.drawnIdx = targetIdx;
        const tip = s.samples[targetIdx];
        this._emitTipSparks(tip, s);
        if (rawP < 0.99) {
          activeTips.push({ x: tip.x, y: tip.y, color: s.sparkColor });
        }
      }
    }

    this.activeTips = activeTips;

    // 更新笔尖飞溅火星
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.age += dt;
      if (sp.age >= sp.life) {
        this.sparks.splice(i, 1);
        continue;
      }
      sp.vx *= 0.95;
      sp.vy *= 0.95;
      sp.vy += 120 * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
    }
  }

  _render(timeSec) {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    ctx.clearRect(0, 0, cw, ch);

    // 等比缩放居中映射 800x300 艺术画板
    const scale = Math.min(cw / this.boardW, ch / this.boardH);
    const ox = (cw - this.boardW * scale) * 0.5;
    const oy = (ch - this.boardH * scale) * 0.5;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    // 1. 柔和暖火光底层烘托（带呼吸感）
    const breath = 0.86 + 0.14 * Math.sin(timeSec * 2.2);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.24 * breath;
    ctx.filter = 'blur(14px)';
    ctx.drawImage(this.paintCanvas, 0, 0, this.boardW, this.boardH);
    ctx.restore();

    // 2. 清晰锐利的真实多毛刷油画主字形
    ctx.drawImage(this.paintCanvas, 0, 0, this.boardW, this.boardH);

    // 3. 加法混合绘制：外缘闪烁星尘 + 运笔炽热火星 + 笔尖爆闪
    ctx.globalCompositeOperation = 'lighter';

    for (let i = 0; i < this.haloDust.length; i++) {
      const d = this.haloDust[i];
      if (this.elapsed < d.revealAt) continue;
      const appear = Math.min(1, (this.elapsed - d.revealAt) * 3.5);
      const twinkle = 0.18 + 0.82 * Math.pow(0.5 + 0.5 * Math.sin(timeSec * d.speed + d.phase), 2);
      const a = appear * twinkle * 0.92;
      if (a <= 0.03) continue;

      ctx.globalAlpha = a;
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < this.sparks.length; i++) {
      const sp = this.sparks[i];
      const a = Math.max(0, 1 - sp.age / sp.life);
      ctx.globalAlpha = a;
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.size * (0.4 + 0.6 * a), 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.activeTips) {
      for (const tip of this.activeTips) {
        const grad = ctx.createRadialGradient(tip.x, tip.y, 0, tip.x, tip.y, 34);
        grad.addColorStop(0, 'rgba(255, 255, 245, 0.98)');
        grad.addColorStop(0.32, 'rgba(255, 214, 110, 0.65)');
        grad.addColorStop(1, 'rgba(255, 130, 30, 0)');
        ctx.globalAlpha = 1;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 34, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }
}

window.HeroBrush2027 = HeroBrush2027;
