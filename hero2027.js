/* =========================================================
   2027 手绘油画笔刷火焰大字渲染引擎（丝滑连续毛刷 + 运笔火花 + 边缘星尘）
   840 x 300 黄金协调比例：四位数字体量均衡、丝滑连续油画笔触无断节
   ========================================================= */

class HeroBrush2027 {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    // 840 x 300 宽画板，给四个大字（尤其舒展的「7」）充裕协调的呼吸比例
    this.boardW = 840;
    this.boardH = 300;
    this.dpr = 1;

    // 离屏持久笔触画布
    this.paintCanvas = document.createElement('canvas');
    this.paintCtx = this.paintCanvas.getContext('2d');

    this.active = false;
    this.running = false;
    this.startTimestamp = 0;
    this.elapsed = 0;
    this.lastTime = 0;

    this.strokes = [];
    this.sparks = [];
    this.haloDust = [];
    this.activeTips = [];

    this._loop = this.loop.bind(this);
    this._onResize = this.resize.bind(this);

    this._buildStrokes();
    this.resize();
    window.addEventListener('resize', this._onResize);
  }

  /** 采样 Catmull-Rom 样条曲线，返回平滑坐标与单位切线/法向量 */
  _sampleSpline(ctrlPts, samples = 136) {
    const pts = [];
    const n = ctrlPts.length;
    if (n < 2) return pts;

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

      pts.push({ x, y, t: i / samples, tx: 1, ty: 0, nx: 0, ny: 1 });
    }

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

  /** 多色标平滑 RGB 插值 */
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

  /** 生成 26 根连续顺滑油画刷毛（含底层阴影毛、主体厚涂毛与顶部高光毛） */
  _createBristles(seedOffset, count = 26) {
    const bristles = [];
    let seed = 2027 + seedOffset * 131;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < count; i++) {
      const norm = count > 1 ? (i / (count - 1)) * 2 - 1 : 0; // -1 ~ +1
      const isHighlight = i >= count - 6;
      const isUnder = i < 5;
      bristles.push({
        offset: norm * 0.94 + (rand() - 0.5) * 0.14,
        widthScale: isHighlight ? 0.08 + rand() * 0.07 : isUnder ? 0.16 + rand() * 0.12 : 0.12 + rand() * 0.11,
        alpha: isHighlight ? 0.52 + rand() * 0.34 : isUnder ? 0.55 + rand() * 0.25 : 0.68 + rand() * 0.26,
        waveAmp: 0.35 + rand() * 1.15,
        waveFreq: 1.5 + rand() * 2.5,
        wavePhase: rand() * Math.PI * 2,
        startCut: rand() * 0.045,
        endCut: 1 - rand() * 0.055,
        brightShift: isHighlight ? 48 + rand() * 36 : isUnder ? -42 - rand() * 20 : (rand() - 0.45) * 32,
      });
    }
    return bristles;
  }

  /** 协调大气的手绘 2027 笔画定义（四位等高舒展，「7」饱满挺拔） */
  _buildStrokes() {
    const FLAME_GOLD_RED = [
      { t: 0.0, c: [255, 234, 96] },
      { t: 0.28, c: [255, 196, 40] },
      { t: 0.58, c: [252, 108, 22] },
      { t: 0.86, c: [234, 44, 20] },
      { t: 1.0, c: [212, 28, 24] },
    ];

    const CRIMSON_ORANGE = [
      { t: 0.0, c: [228, 34, 20] },
      { t: 0.42, c: [248, 68, 20] },
      { t: 0.8, c: [230, 38, 24] },
      { t: 1.0, c: [58, 112, 228] },
    ];

    const ZERO_LOOP = [
      { t: 0.0, c: [255, 228, 82] },
      { t: 0.24, c: [255, 162, 28] },
      { t: 0.5, c: [240, 52, 20] },
      { t: 0.76, c: [255, 118, 24] },
      { t: 1.0, c: [255, 226, 86] },
    ];

    const SECOND_TWO_ARCH = [
      { t: 0.0, c: [255, 240, 104] },
      { t: 0.34, c: [255, 202, 46] },
      { t: 0.72, c: [254, 122, 22] },
      { t: 1.0, c: [236, 56, 20] },
    ];

    const COBALT_WAVE = [
      { t: 0.0, c: [236, 88, 36] },
      { t: 0.14, c: [44, 114, 232] },
      { t: 0.48, c: [66, 162, 255] },
      { t: 0.82, c: [30, 102, 224] },
      { t: 1.0, c: [118, 200, 255] },
    ];

    const SEVEN_TOP = [
      { t: 0.0, c: [255, 228, 82] },
      { t: 0.48, c: [255, 168, 32] },
      { t: 0.85, c: [255, 148, 28] },
      { t: 1.0, c: [255, 194, 48] },
    ];

    const SEVEN_STEM = [
      { t: 0.0, c: [255, 192, 46] },
      { t: 0.34, c: [252, 98, 22] },
      { t: 0.72, c: [234, 40, 20] },
      { t: 1.0, c: [218, 28, 22] },
    ];

    const rawDefs = [
      // 第 1 位「2」上弧与斜撇（x: 56..226, y: 42..254）
      {
        pts: [
          { x: 84, y: 112 },
          { x: 108, y: 52 },
          { x: 174, y: 42 },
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
      // 第 1 位「2」底部波浪横
      {
        pts: [
          { x: 56, y: 252 },
          { x: 112, y: 240 },
          { x: 170, y: 248 },
          { x: 224, y: 254 },
        ],
        width: 32,
        startTime: 0.38,
        duration: 0.24,
        colors: CRIMSON_ORANGE,
        sparkColor: '#ff9642',
      },
      // 第 2 位「0」饱满手绘椭圆（x: 254..392, y: 48..254）
      {
        pts: [
          { x: 356, y: 66 },
          { x: 320, y: 48 },
          { x: 274, y: 78 },
          { x: 256, y: 148 },
          { x: 274, y: 222 },
          { x: 328, y: 254 },
          { x: 380, y: 218 },
          { x: 392, y: 138 },
          { x: 368, y: 66 },
          { x: 326, y: 48 },
          { x: 294, y: 60 },
        ],
        width: 34,
        startTime: 0.28,
        duration: 0.54,
        colors: ZERO_LOOP,
        sparkColor: '#ffcf54',
      },
      // 第 3 位「2」高昂大弧线（x: 416..594, y: 38..258）
      {
        pts: [
          { x: 432, y: 98 },
          { x: 462, y: 42 },
          { x: 536, y: 38 },
          { x: 576, y: 84 },
          { x: 548, y: 148 },
          { x: 484, y: 202 },
          { x: 424, y: 250 },
        ],
        width: 35,
        startTime: 0.6,
        duration: 0.44,
        colors: SECOND_TWO_ARCH,
        sparkColor: '#ffe066',
      },
      // 第 3 位「2」电光钴蓝波浪底横
      {
        pts: [
          { x: 416, y: 248 },
          { x: 476, y: 236 },
          { x: 538, y: 246 },
          { x: 594, y: 258 },
        ],
        width: 35,
        startTime: 0.96,
        duration: 0.28,
        colors: COBALT_WAVE,
        sparkColor: '#7ad4ff',
      },
      // 第 4 位「7」高耸舒展的顶横（x: 608..786, y: 42..56，与「2」等高同宽！）
      {
        pts: [
          { x: 608, y: 48 },
          { x: 668, y: 56 },
          { x: 730, y: 50 },
          { x: 784, y: 42 },
        ],
        width: 34,
        startTime: 1.02,
        duration: 0.24,
        colors: SEVEN_TOP,
        sparkColor: '#ffd966',
      },
      // 第 4 位「7」挺拔舒展的斜撇（顺势拉长至与「2」「0」底部视觉基线完全齐平）
      {
        pts: [
          { x: 780, y: 48 },
          { x: 740, y: 120 },
          { x: 696, y: 202 },
          { x: 656, y: 280 },
        ],
        width: 36,
        startTime: 1.22,
        duration: 0.38,
        colors: SEVEN_STEM,
        sparkColor: '#ff9642',
      },
    ];

    this.strokes = rawDefs.map((def, idx) => ({
      ...def,
      samples: this._sampleSpline(def.pts, 136),
      bristles: this._createBristles(idx, 26),
      drawnProgress: 0,
    }));

    // 围绕四位数字外缘生成轻盈闪烁的碎金星尘
    this.haloDust = [];
    for (const s of this.strokes) {
      for (let i = 4; i < s.samples.length - 4; i += 5) {
        const pt = s.samples[i];
        const side = Math.random() < 0.5 ? -1 : 1;
        const dist = s.width * (0.58 + Math.random() * 0.72);
        this.haloDust.push({
          x: pt.x + pt.nx * side * dist + (Math.random() - 0.5) * 8,
          y: pt.y + pt.ny * side * dist + (Math.random() - 0.5) * 8,
          r: 0.9 + Math.random() * 1.4,
          revealAt: s.startTime + (i / s.samples.length) * s.duration,
          phase: Math.random() * Math.PI * 2,
          speed: 3.2 + Math.random() * 4.5,
          color:
            s.sparkColor === '#7ad4ff' && Math.random() < 0.45
              ? '#9ce0ff'
              : Math.random() < 0.65
                ? '#ffe79c'
                : '#ffb86c',
        });
      }
    }
  }

  resize() {
    const cw = this.canvas.clientWidth || 672;
    const ch = this.canvas.clientHeight || 240;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.max(1, Math.round(cw * this.dpr));
    this.canvas.height = Math.max(1, Math.round(ch * this.dpr));

    const pScale = Math.min(2, Math.max(1.5, this.dpr));
    this.paintScale = pScale;
    this.paintCanvas.width = Math.round(this.boardW * pScale);
    this.paintCanvas.height = Math.round(this.boardH * pScale);
    this.paintCtx.setTransform(pScale, 0, 0, pScale, 0, 0);

    if (this.active) {
      this._renderAllPaintToOffscreen();
    }
  }

  start() {
    this.active = true;
    this.startTimestamp = performance.now();
    this.elapsed = 0;
    this.sparks = [];
    this.activeTips = [];
    for (const s of this.strokes) {
      s.drawnProgress = 0;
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
    this.activeTips = [];
    for (const s of this.strokes) {
      s.drawnProgress = 0;
    }
    this.paintCtx.clearRect(0, 0, this.boardW, this.boardH);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /**
   * 丝滑连续油画刷毛绘制：
   * 每根刷毛按长段（带线性色标渐变）整条一笔描出，彻底消除分段圆帽造成的断节环纹！
   */
  _drawSmoothStroke(pctx, stroke, maxIdx) {
    const samples = stroke.samples;
    const endIdx = Math.min(samples.length - 1, maxIdx);
    if (endIdx < 2) return;

    const CHUNK = 18; // 每 18 个采样点一段渐变长路径，兼顾顺滑色彩过渡与零接缝毛刷纹理

    pctx.save();
    pctx.lineJoin = 'round';

    for (let bIdx = 0; bIdx < stroke.bristles.length; bIdx++) {
      const b = stroke.bristles[bIdx];

      // 预计算该刷毛在 0..endIdx 的所有平滑顶点
      const bPts = [];
      for (let i = 0; i <= endIdx; i++) {
        const pt = samples[i];
        const t = pt.t;
        if (t < b.startCut || t > b.endCut) continue;

        const taper =
          Math.sin(Math.min(1, t / 0.1) * (Math.PI / 2)) *
          Math.sin(Math.min(1, (1 - t) / 0.12) * (Math.PI / 2));
        const pressure = 0.64 + 0.36 * Math.max(0.18, taper);
        const halfW = stroke.width * 0.5 * pressure;
        const wave = Math.sin(t * b.waveFreq * Math.PI + b.wavePhase) * b.waveAmp;
        const off = b.offset * halfW + wave;

        bPts.push({
          x: pt.x + pt.nx * off,
          y: pt.y + pt.ny * off,
          t,
          pressure,
        });
      }

      if (bPts.length < 2) continue;

      const lastIndex = bPts.length - 1;
      for (let start = 0; start < lastIndex; start += CHUNK) {
        const stop = Math.min(lastIndex, start + CHUNK);
        const pA = bPts[start];
        const pB = bPts[stop];

        const rgbA = this._sampleColor(stroke.colors, pA.t);
        const rgbB = this._sampleColor(stroke.colors, pB.t);
        const shift = (rgb) => [
          Math.max(0, Math.min(255, Math.round(rgb[0] + b.brightShift))),
          Math.max(0, Math.min(255, Math.round(rgb[1] + b.brightShift))),
          Math.max(0, Math.min(255, Math.round(rgb[2] + b.brightShift))),
        ];
        const cA = shift(rgbA);
        const cB = shift(rgbB);

        const grad = pctx.createLinearGradient(pA.x, pA.y, pB.x, pB.y);
        grad.addColorStop(0, `rgba(${cA[0]}, ${cA[1]}, ${cA[2]}, ${b.alpha.toFixed(2)})`);
        grad.addColorStop(1, `rgba(${cB[0]}, ${cB[1]}, ${cB[2]}, ${b.alpha.toFixed(2)})`);

        const midP = (pA.pressure + pB.pressure) * 0.5;
        pctx.strokeStyle = grad;
        pctx.lineWidth = Math.max(1.3, stroke.width * b.widthScale * midP);
        // 仅真实首尾端点用圆帽，中段用平帽确保零叠加亮圈
        pctx.lineCap = start === 0 || stop === lastIndex ? 'round' : 'butt';

        pctx.beginPath();
        pctx.moveTo(bPts[start].x, bPts[start].y);
        for (let k = start + 1; k <= stop; k++) {
          pctx.lineTo(bPts[k].x, bPts[k].y);
        }
        pctx.stroke();
      }
    }

    pctx.restore();
  }

  _renderAllPaintToOffscreen() {
    this.paintCtx.clearRect(0, 0, this.boardW, this.boardH);
    for (const s of this.strokes) {
      if (s.drawnProgress <= 0) continue;
      const maxIdx = Math.floor(s.drawnProgress * (s.samples.length - 1));
      if (maxIdx >= 2) {
        this._drawSmoothStroke(this.paintCtx, s, maxIdx);
      }
    }
  }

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
    this.elapsed = (now - this.startTimestamp) / 1000;

    this._update(dt);
    this._render(now / 1000);

    requestAnimationFrame(this._loop);
  }

  _update(dt) {
    const activeTips = [];
    let dirty = false;

    for (const s of this.strokes) {
      if (this.elapsed < s.startTime) continue;
      const rawP = Math.min(1, (this.elapsed - s.startTime) / s.duration);
      const eased = 1 - Math.pow(1 - rawP, 1.6);

      if (eased > s.drawnProgress) {
        s.drawnProgress = eased;
        dirty = true;

        const tipIdx = Math.min(s.samples.length - 1, Math.floor(eased * (s.samples.length - 1)));
        const tip = s.samples[tipIdx];
        this._emitTipSparks(tip, s);
        if (rawP < 0.99) {
          activeTips.push({ x: tip.x, y: tip.y, color: s.sparkColor });
        }
      }
    }

    // 仅在运笔进行中的 ~1.6 秒内重绘离屏画布，绘完后彻底静态缓存、零开销！
    if (dirty) {
      this._renderAllPaintToOffscreen();
    }

    this.activeTips = activeTips;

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

    const scale = Math.min(cw / this.boardW, ch / this.boardH);
    const ox = (cw - this.boardW * scale) * 0.5;
    const oy = (ch - this.boardH * scale) * 0.5;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    // 1. 柔和暖火光底层呼吸晕
    const breath = 0.86 + 0.14 * Math.sin(timeSec * 2.2);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.24 * breath;
    ctx.filter = 'blur(14px)';
    ctx.drawImage(this.paintCanvas, 0, 0, this.boardW, this.boardH);
    ctx.restore();

    // 2. 丝滑真实多毛刷油画主字形
    ctx.drawImage(this.paintCanvas, 0, 0, this.boardW, this.boardH);

    // 3. 外缘碎金星尘 + 运笔火星 + 笔尖炽热闪光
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
