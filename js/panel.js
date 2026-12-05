/*
 * panel.js — 基于 PixiJS v6 + pixi-viewport 的可缩放平移相控阵面板
 *
 * 坐标：模型使用数学坐标（单位 λ，y 向上）。Pixi 世界容器 world 做 scale.y=-1
 * 翻转以符合“y 轴向上”的读图习惯；所有文字再反向缩放抵消翻转，保证不镜像。
 * viewport 本地坐标即 λ 世界坐标，viewport.scale.x = 屏幕像素 / λ。
 */
(function () {
  'use strict';
  var PA = window.PA || (window.PA = {});
  var P = PA.Physics;
  var PIXI = window.PIXI;

  var COL = {
    panelBg: 0x0c1426,
    border: 0x2a3d66,
    gridMinor: 0x182742,
    gridMajor: 0x2c4068,
    axis: 0x51709f,
    textDim: 0x6f84ad,
    elem: 0x38bdf8,
    elemStroke: 0x0c4a6e,
    elemDot: 0xe0f2fe,
    select: 0xffffff,
    warn: 0xf59e0b,
    warnText: 0xfcd34d,
    dim: 0x7f96c4,
    dimText: 0x9fb4d8,
    phase: 0xa78bfa,
    phaseDot: 0xc4b5fd,
    pillBg: 0x090f1e
  };

  var FONT = '"Segoe UI","Microsoft YaHei",system-ui,sans-serif';
  var measureCtx = document.createElement('canvas').getContext('2d');

  /** 创建世界坐标文字：designSize 为光栅化设计字号(px)，worldH 为期望世界高度(λ) */
  function makeLabel(text, opts) {
    opts = opts || {};
    var designSize = opts.size || 26;
    var worldH = opts.worldH || 0.16;
    var ts = worldH / designSize;
    var t = new PIXI.Text(text || '', new PIXI.TextStyle({
      fontFamily: FONT,
      fontSize: designSize,
      fontWeight: opts.weight || '600',
      fill: opts.fill == null ? COL.dimText : opts.fill,
      stroke: opts.stroke == null ? 0x0a1224 : opts.stroke,
      strokeThickness: opts.strokeThickness || 3,
      align: 'center',
      lineJoin: 'round'
    }));
    t.anchor.set(0.5);
    // 抵消 world 的 y 翻转，同时把设计字号缩放到世界尺寸
    t.scale.set(ts, -ts);
    t._ts = ts;
    t._designSize = designSize;
    return t;
  }

  function labelWorldWidth(t, text) {
    measureCtx.font = '600 ' + t._designSize + 'px ' + FONT;
    return measureCtx.measureText(text == null ? t.text : text).width * t._ts;
  }

  // Pixi v6 的 Graphics.drawCircle 会按坐标量级自适应细分（n=ceil(2.3√(r+r))），
  // 在 λ 量级坐标下半径 0.09 只分出 4 段 → 圆变成菱形。
  // 这里用固定高段数多边形自绘平滑圆 / 圆角矩形（坐标单位仍为 λ）。
  function circlePoints(cx, cy, r, seg) {
    seg = seg || 44;
    var p = [];
    for (var i = 0; i < seg; i++) {
      var a = i / seg * Math.PI * 2;
      p.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    return p;
  }

  function smoothCircle(g, cx, cy, r, seg) {
    g.drawPolygon(circlePoints(cx, cy, r, seg || 44));
  }

  function roundRectPoints(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    var pts = [];
    var corners = [
      { cx: x + w - r, cy: y + r, a0: -Math.PI / 2, a1: 0 },
      { cx: x + w - r, cy: y + h - r, a0: 0, a1: Math.PI / 2 },
      { cx: x + r, cy: y + h - r, a0: Math.PI / 2, a1: Math.PI },
      { cx: x + r, cy: y + r, a0: Math.PI, a1: Math.PI * 1.5 }
    ];
    var per = 7;
    corners.forEach(function (c) {
      for (var i = 0; i <= per; i++) {
        var a = c.a0 + (c.a1 - c.a0) * (i / per);
        pts.push(c.cx + Math.cos(a) * r, c.cy + Math.sin(a) * r);
      }
    });
    return pts;
  }

  function smoothRoundRect(g, x, y, w, h, r) {
    g.drawPolygon(roundRectPoints(x, y, w, h, r));
  }

  /** 阵元视图：本体 Graphics + 交互容器 */
  function ElView(el, panel) {
    this.id = el.id;
    this.panel = panel;
    this.c = new PIXI.Container();
    this.g = new PIXI.Graphics();
    this.c.addChild(this.g);
    this.c.interactive = true;
    this.c.cursor = 'pointer';
    this.c.hitArea = new PIXI.Circle(0, 0, 0.18);
    var self = this;
    this.c.on('pointerdown', function (ev) {
      // 阻止事件冒泡到 viewport 的拖拽插件（否则拖阵元会同时平移面板）
      ev.stopPropagation();
      var ne = (ev.data && ev.data.originalEvent) || ev.nativeEvent || ev;
      panel.cb.onElementDown && panel.cb.onElementDown(self.id, ne);
    });
    this.c.on('pointerover', function () { panel.hoverId = self.id; panel._drawEl(self, true); });
    this.c.on('pointerout', function () {
      if (panel.hoverId === self.id) { panel.hoverId = null; panel._drawEl(self, true); }
    });
    this.born = 0;
    this.leaveStart = 0;
    this.sig = '';
    this.setPos(el);
  }

  ElView.prototype.setPos = function (el) {
    this.c.position.set(el.x, el.y);
  };

  ElView.prototype.draw = function (st) {
    var pulseBucket = st.selected ? Math.round(st.pulse * 10) : 0;
    var sig = [st.selected ? 1 : 0, st.over ? 1 : 0, st.hover ? 1 : 0,
    (st.phase || 0).toFixed(3), pulseBucket].join('|');
    if (sig === this.sig) return;
    this.sig = sig;
    var g = this.g;
    g.clear();
    var phase = st.phase || 0;

    // 常态淡环，保证密集排布时每个阵元仍可辨
    if (!st.over) {
      g.lineStyle(0.008, COL.elem, st.hover ? 0.9 : 0.45);
      smoothCircle(g, 0, 0, st.hover ? 0.078 : 0.072, 40);
    }

    // 超限行：琥珀色光晕 + 外环
    if (st.over) {
      g.beginFill(COL.warn, 0.14 + 0.06 * st.pulse);
      smoothCircle(g, 0, 0, 0.155, 44);
      g.endFill();
      g.lineStyle(0.018, COL.warn, 0.95);
      smoothCircle(g, 0, 0, 0.125, 44);
    }

    // 选中：白色脉冲环 + 琥珀外环
    if (st.selected) {
      g.lineStyle(0.02, COL.select, 0.55 + 0.45 * st.pulse);
      smoothCircle(g, 0, 0, 0.15 + 0.01 * st.pulse, 48);
      g.lineStyle(0.012, COL.warnText, 0.9);
      smoothCircle(g, 0, 0, 0.178, 48);
    } else if (st.hover) {
      g.lineStyle(0.014, 0xffffff, 0.55);
      smoothCircle(g, 0, 0, 0.108, 40);
    }

    // 阵元本体（半径 0.052λ：d=0.1 密阵时恰好相切不重叠）
    g.beginFill(st.over ? COL.warn : COL.elem, 1);
    g.lineStyle(0.01, st.over ? 0x7c2d12 : COL.elemStroke, 1);
    smoothCircle(g, 0, 0, 0.052, 40);
    g.endFill();
    // 高光
    g.beginFill(0xffffff, 0.5);
    smoothCircle(g, -0.016, -0.018, 0.015, 20);
    g.endFill();

    // 独立相位标记（紫色针点，角度 = Δφ）
    if (Math.abs(phase) > 0.004) {
      var px = Math.cos(phase) * 0.088;
      var py = Math.sin(phase) * 0.088;
      g.lineStyle(0.01, COL.phase, 0.95);
      g.moveTo(0, 0);
      g.lineTo(px, py);
      g.beginFill(COL.phaseDot, 1);
      smoothCircle(g, px, py, 0.018, 20);
      g.endFill();
    } else {
      g.beginFill(COL.elemDot, 0.9);
      smoothCircle(g, 0, 0, 0.013, 18);
      g.endFill();
    }
  };

  /** 单个间距标注（尺寸线 + 读数药丸），按 gap 键复用 */
  function Ann(key) {
    this.key = key;
    this.c = new PIXI.Container();
    this.g = new PIXI.Graphics();
    this.t = makeLabel('', { size: 24, worldH: 0.15, fill: COL.dimText, weight: '700' });
    this.t.position.set(0, 0.145);
    this.c.addChild(this.g);
    this.c.addChild(this.t);
    this.sig = '';
  }

  Ann.prototype.update = function (gap, rowY, scale, showLabels) {
    var d = gap.d;
    var active = showLabels && (gap.over || d * scale > 26);
    this.c.visible = active;
    if (!active) return;
    var mx = (gap.a.x + gap.b.x) / 2;
    this.c.position.set(mx, rowY + 0.46);

    var over = gap.over;
    var label = d.toFixed(2) + 'λ';
    var sig = label + '|' + (over ? 1 : 0);
    if (sig === this.sig) return;
    this.sig = sig;

    this.t.text = label;
    try { this.t.style.fill = over ? COL.warnText : COL.dimText; this.t.updateText(); } catch (e) { /* ignore */ }

    var g = this.g;
    g.clear();
    var col = over ? COL.warn : COL.dim;
    var ts = this.t._ts;
    var tw = labelWorldWidth(this.t, label);
    var pw = tw + 0.11, ph = 24 * ts + 0.075;
    var cy = 0.145;

    // 读数药丸
    g.beginFill(COL.pillBg, 0.9);
    g.lineStyle(0.008, col, over ? 0.85 : 0.5);
    smoothRoundRect(g, -pw / 2, cy - ph / 2, pw, ph, 0.05);
    g.endFill();

    // 延伸线 + 尺寸线
    var half = d / 2;
    g.lineStyle(0.006, col, 0.45);
    g.moveTo(-half, -0.36); g.lineTo(-half, 0.07);
    g.moveTo(half, -0.36); g.lineTo(half, 0.07);
    g.lineStyle(over ? 0.014 : 0.01, col, 0.95);
    g.moveTo(-half, 0); g.lineTo(half, 0);
    // 端点短斜划
    g.lineStyle(0.01, col, 0.95);
    g.moveTo(-half - 0.03, -0.035); g.lineTo(-half + 0.03, 0.035);
    g.moveTo(half - 0.03, 0.035); g.lineTo(half + 0.03, -0.035);
  };

  function PanelView(container, cb) {
    this.container = container;
    this.cb = cb || {};
    this.views = new Map();
    this.leaving = [];
    this.ann = new Map();
    this.rowTags = [];
    this.hoverId = null;
    this.selectedId = null;
    this.showLabels = true;
    this._overlayDirty = true;
    this._lastScale = 0;
    this._lastPct = -1;
    this._fitted = false;

    PIXI.settings.RESOLUTION = Math.min(window.devicePixelRatio || 1, 2);
    this._initPixi();
    this._buildGrid();
    this._buildSelTag();
    this._bindNative();

    var self = this;
    this._ro = new ResizeObserver(function () { self.resize(); });
    this._ro.observe(container);
    this.resize();
  }

  PanelView.prototype._initPixi = function () {
    var W = P.WORLD;
    var w = this.container.clientWidth || 900;
    var h = this.container.clientHeight || 600;

    this.app = new PIXI.Application({
      width: w, height: h,
      antialias: true,
      backgroundAlpha: 0,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true
    });
    this.canvas = this.app.view;
    this.canvas.style.display = 'block';
    this.canvas.style.touchAction = 'none';
    this.canvas.style.outline = 'none';
    this.container.appendChild(this.canvas);

    this.vp = new PIXI.Viewport({
      screenWidth: w,
      screenHeight: h,
      worldWidth: W.xmax - W.xmin,
      worldHeight: W.ymax - W.ymin,
      interaction: this.app.renderer.plugins.interaction,
      divWheel: this.container,
      passiveWheel: false,
      threshold: 6
    });
    this.app.stage.addChild(this.vp);

    this.world = new PIXI.Container();
    this.world.scale.set(1, -1); // 数学 y 向上
    this.vp.addChild(this.world);

    this.gridG = new PIXI.Graphics();
    this.gridLabelLayer = new PIXI.Container();
    this.bandG = new PIXI.Graphics();
    this.rowTagLayer = new PIXI.Container();
    this.annoLayer = new PIXI.Container();
    this.elLayer = new PIXI.Container();
    this.selLayer = new PIXI.Container();
    this.world.addChild(this.gridG, this.gridLabelLayer, this.bandG,
      this.rowTagLayer, this.annoLayer, this.elLayer, this.selLayer);

    this.vp.drag().decelerate().wheel({ percent: 0.12 });
    this.vp.on('zoomed', () => { this._overlayDirty = true; });

    this.fitScale = Math.min(w / (W.xmax - W.xmin), h / (W.ymax - W.ymin));
    this._minScale = this.fitScale * 0.5;
    this._maxScale = this.fitScale * 9;
    this.fitView();
  };

  PanelView.prototype._buildGrid = function () {
    var g = this.gridG, W = P.WORLD;
    var x0 = W.xmin, x1 = W.xmax, y0 = W.ymin, y1 = W.ymax;
    var step = P.GRID_STEP;

    g.beginFill(COL.panelBg, 1);
    g.drawRect(x0, y0, x1 - x0, y1 - y0);
    g.endFill();
    g.lineStyle(0.014, COL.border, 1);
    g.drawRect(x0, y0, x1 - x0, y1 - y0);

    for (var x = Math.ceil(x0 / step) * step; x <= x1 + 1e-9; x += step) {
      var major = Math.abs((x / 0.5) - Math.round(x / 0.5)) < 1e-6;
      g.lineStyle(major ? 0.011 : 0.005, major ? COL.gridMajor : COL.gridMinor, major ? 0.95 : 0.75);
      g.moveTo(x, y0); g.lineTo(x, y1);
    }
    for (var y = Math.ceil(y0 / step) * step; y <= y1 + 1e-9; y += step) {
      var majorY = Math.abs((y / 0.5) - Math.round(y / 0.5)) < 1e-6;
      g.lineStyle(majorY ? 0.011 : 0.005, majorY ? COL.gridMajor : COL.gridMinor, majorY ? 0.95 : 0.75);
      g.moveTo(x0, y); g.lineTo(x1, y);
    }

    // 坐标轴
    g.lineStyle(0.017, COL.axis, 1);
    g.moveTo(x0, 0); g.lineTo(x1, 0);
    g.moveTo(0, y0); g.lineTo(0, y1);
    g.beginFill(COL.axis);
    g.drawPolygon([x1, 0, x1 - 0.13, 0.055, x1 - 0.13, -0.055]);
    g.drawPolygon([x0, 0, x0 + 0.13, 0.055, x0 + 0.13, -0.055]);
    g.drawPolygon([0, y1, 0.055, y1 - 0.13, -0.055, y1 - 0.13]);
    g.drawPolygon([0, y0, 0.055, y0 + 0.13, -0.055, y0 + 0.13]);
    g.endFill();

    // 刻度数字（单位 λ 由工具栏坐标读数与 HUD 说明给出，避免与刻度重叠）
    var i, t;
    for (i = -3; i <= 3; i++) {
      t = makeLabel(String(i), { size: 22, worldH: 0.16, fill: COL.textDim, weight: '500', strokeThickness: 2 });
      t.position.set(i, y0 + 0.24);
      this.gridLabelLayer.addChild(t);
    }
    for (i = -2; i <= 2; i++) {
      if (i === 0) continue; // 0 已在 x 轴刻度标出
      t = makeLabel(String(i), { size: 22, worldH: 0.16, fill: COL.textDim, weight: '500', strokeThickness: 2 });
      t.anchor.set(1, 0.5);
      t.position.set(x0 + 0.26, i);
      this.gridLabelLayer.addChild(t);
    }
  };

  PanelView.prototype._buildSelTag = function () {
    this.selTag = { c: new PIXI.Container(), g: new PIXI.Graphics(), t: null, sig: '' };
    this.selTag.t = makeLabel('', { size: 24, worldH: 0.155, fill: 0xeaf1ff, weight: '700' });
    this.selTag.t.position.set(0, 0);
    this.selTag.c.addChild(this.selTag.g);
    this.selTag.c.addChild(this.selTag.t);
    this.selTag.c.visible = false;
    this.selLayer.addChild(this.selTag.c);
  };

  PanelView.prototype._bindNative = function () {
    var self = this;
    this._onCanvasMove = function (e) {
      var m = self.screenToMath(e.clientX, e.clientY);
      self.cb.onHoverMath && self.cb.onHoverMath(m);
    };
    this._onCanvasLeave = function () { self.cb.onHoverMath && self.cb.onHoverMath(null); };
    this.canvas.addEventListener('pointermove', this._onCanvasMove);
    this.canvas.addEventListener('pointerleave', this._onCanvasLeave);
  };

  /** 客户端像素坐标 → 模型数学坐标（λ，y 向上） */
  PanelView.prototype.screenToMath = function (clientX, clientY) {
    var rect = this.canvas.getBoundingClientRect();
    var sx = clientX - rect.left;
    var sy = clientY - rect.top;
    var p = this.vp.toWorld(sx, sy);
    return { x: p.x, y: -p.y }; // world 容器做了 y 翻转
  };

  PanelView.prototype.resize = function () {
    var w = this.container.clientWidth;
    var h = this.container.clientHeight;
    if (!w || !h) return;
    this.app.renderer.resize(w, h);
    this.vp.resize(w, h, P.WORLD.xmax - P.WORLD.xmin, P.WORLD.ymax - P.WORLD.ymin);
    this.fitScale = Math.min(w / (P.WORLD.xmax - P.WORLD.xmin), h / (P.WORLD.ymax - P.WORLD.ymin));
    this._minScale = this.fitScale * 0.5;
    this._maxScale = this.fitScale * 9;
    this._overlayDirty = true;
    if (!this._fitted) { this._fitted = true; this.fitView(); }
  };

  PanelView.prototype.fitView = function () {
    var W = P.WORLD;
    this.vp.fit(false, W.xmax - W.xmin, W.ymax - W.ymin);
    this.vp.moveCenter(0, 0);
    this._overlayDirty = true;
    this._emitZoom(true);
  };

  PanelView.prototype.zoomBy = function (f) {
    var s = this.vp.scale.x * f;
    s = Math.max(this._minScale, Math.min(this._maxScale, s));
    this.vp.setZoom(s, true);
    this._overlayDirty = true;
    this._emitZoom(true);
  };

  PanelView.prototype._emitZoom = function (force) {
    var pct = Math.round(this.vp.scale.x / this.fitScale * 100);
    if (force || pct !== this._lastPct) {
      this._lastPct = pct;
      this.cb.onZoomPct && this.cb.onZoomPct(pct);
    }
  };

  PanelView.prototype._drawEl = function (v, pulse) {
    var el = null;
    // 从当前模型找（少量视图，直接由 sync 传 state；hover 事件时用缓存）
    if (this._modelById) el = this._modelById.get(v.id);
    if (!el) return;
    var over = this._overIds && this._overIds.has(v.id);
    v.draw({
      selected: this.selectedId === v.id,
      over: !!over,
      hover: this.hoverId === v.id,
      phase: el.phase || 0,
      pulse: pulse ? (0.5 + 0.5 * Math.sin(performance.now() / 260)) : 0.5
    });
  };

  /** 每帧同步：对账视图、位置、动画、高亮与标注 */
  PanelView.prototype.sync = function (state, dt) {
    dt = dt || 16;
    var now = performance.now();
    this.elements = state.elements;
    this.rows = state.rows || [];
    this.selectedId = state.selectedId || null;
    this.showLabels = state.showLabels !== false;

    var byId = new Map();
    var overIds = new Set();
    this.rows.forEach(function (r) {
      r.els.forEach(function (e) { if (r.over) overIds.add(e.id); });
    });
    this._modelById = byId;
    this._overIds = overIds;

    var alive = new Set();
    var self = this;

    this.elements.forEach(function (el) {
      alive.add(el.id);
      byId.set(el.id, el);
      var v = self.views.get(el.id);
      if (!v) {
        v = new ElView(el, self);
        self.views.set(el.id, v);
        self.elLayer.addChild(v.c);
        v.born = now;
      }
      v.setPos(el);

      // 弹入动画（easeOutBack，墙钟驱动，避免帧间隔异常时卡住）
      var pt = Math.min(1, (now - v.born) / 340);
      if (pt < 1) {
        var c1 = 1.70158, c3 = c1 + 1;
        var s = 1 + c3 * Math.pow(pt - 1, 3) + c1 * Math.pow(pt - 1, 2);
        v.c.scale.set(Math.max(0.02, s));
      } else {
        v.c.scale.set(1);
      }

      var pulse = 0.5 + 0.5 * Math.sin(now / 260);
      v.draw({
        selected: self.selectedId === el.id,
        over: overIds.has(el.id),
        hover: self.hoverId === el.id,
        phase: el.phase || 0,
        pulse: pulse
      });
    });

    // 消失的阵元淡出后销毁
    Array.from(this.views.keys()).forEach(function (id) {
      if (!alive.has(id)) {
        var v = self.views.get(id);
        self.views.delete(id);
        v.c.interactive = false;
        v.leaveStart = now;
        self.leaving.push(v);
      }
    });
    for (var i = this.leaving.length - 1; i >= 0; i--) {
      var lv = this.leaving[i];
      var lt = Math.min(1, (now - lv.leaveStart) / 240);
      lv.c.alpha = 1 - lt;
      lv.c.scale.set(1 - 0.7 * lt);
      if (lt >= 1) {
        this.elLayer.removeChild(lv.c);
        lv.c.destroy({ children: true });
        this.leaving.splice(i, 1);
      }
    }

    this._updateSelTag(byId);
    this._refreshOverlays();
    this._emitZoom(false);
  };

  PanelView.prototype._updateSelTag = function (byId) {
    var el = this.selectedId ? byId.get(this.selectedId) : null;
    var tag = this.selTag;
    if (!el) { tag.c.visible = false; return; }
    tag.c.visible = true;
    tag.c.position.set(el.x, el.y + 0.30);
    var pd = P.wrapDeg(P.deg(el.phase || 0));
    var txt = '(' + el.x.toFixed(2) + ', ' + el.y.toFixed(2) + ')λ  Δφ ' + (pd >= 0 ? '+' : '') + Math.round(pd) + '°';
    if (tag.sig !== txt) {
      tag.sig = txt;
      tag.t.text = txt;
      var g = tag.g;
      g.clear();
      var ts = tag.t._ts;
      var tw = labelWorldWidth(tag.t, txt);
      var pw = tw + 0.12, ph = 24 * ts + 0.08;
      g.beginFill(COL.pillBg, 0.92);
      g.lineStyle(0.009, COL.warnText, 0.8);
      smoothRoundRect(g, -pw / 2, -ph / 2, pw, ph, 0.05);
      g.endFill();
    }
  };

  PanelView.prototype._syncRowTags = function () {
    var self = this;
    var selRowIdx = -1;
    if (this.selectedId) {
      for (var k = 0; k < this.rows.length; k++) {
        if (this.rows[k].els.some(function (e) { return e.id === self.selectedId; })) { selRowIdx = k; break; }
      }
    }
    this.rows.forEach(function (r, i) {
      var t = self.rowTags[i];
      if (!t) {
        t = makeLabel('', { size: 24, worldH: 0.14, fill: COL.dimText, weight: '700' });
        t.anchor.set(0, 0.5);
        self.rowTagLayer.addChild(t);
        self.rowTags.push(t);
      }
      // 选中阵元所在行由选中坐标标签展示，隐藏行标签避免重叠
      if (i === selRowIdx) { t.visible = false; return; }
      var over = r.over;
      var txt = '行' + (r.index + 1) + ' · ' + r.dmax.toFixed(2) + 'λ' + (over ? ' ⚠' : '');
      if (t.text !== txt) {
        t.text = txt;
        try { t.style.fill = over ? COL.warnText : 0x93a8d0; t.updateText(); } catch (e) { /* ignore */ }
      }
      t.position.set(r.xmin + 0.1, r.y + 0.205);
      t.visible = true;
    });
    for (var i = this.rows.length; i < this.rowTags.length; i++) this.rowTags[i].visible = false;
  };

  PanelView.prototype._refreshOverlays = function () {
    var g = this.bandG;
    g.clear();
    var scale = this.vp.scale.x;
    var self = this;

    // 行泳道 / 超限高亮带
    this.rows.forEach(function (r) {
      var x0 = r.xmin - 0.42, x1 = r.xmax + 0.42;
      var y0 = r.y - 0.30, y1 = r.y + 0.30;
      if (r.over) {
        g.beginFill(COL.warn, 0.10);
        g.lineStyle(0.012, COL.warn, 0.65);
        smoothRoundRect(g, x0, y0, x1 - x0, y1 - y0, 0.08);
        g.endFill();
        g.lineStyle(0.035, COL.warnText, 0.9);
        g.moveTo(x0 + 0.02, y0 + 0.1);
        g.lineTo(x0 + 0.02, y1 - 0.1);
      } else {
        g.beginFill(0x2b3f66, 0.05);
        g.lineStyle(0.006, 0x2c4068, 0.28);
        smoothRoundRect(g, x0, y0, x1 - x0, y1 - y0, 0.08);
        g.endFill();
      }
    });

    this._syncRowTags();

    // 间距标注对账
    var desired = new Map();
    this.rows.forEach(function (r) {
      r.gaps.forEach(function (gap) {
        desired.set(gap.a.id + '|' + gap.b.id, { gap: gap, rowY: r.y });
      });
    });
    desired.forEach(function (info, key) {
      var a = self.ann.get(key);
      if (!a) {
        a = new Ann(key);
        self.ann.set(key, a);
        self.annoLayer.addChild(a.c);
      }
      a.update(info.gap, info.rowY, scale, self.showLabels);
    });
    this.ann.forEach(function (a, key) {
      if (!desired.has(key)) {
        self.annoLayer.removeChild(a.c);
        a.c.destroy({ children: true });
        self.ann.delete(key);
      }
    });
  };

  PA.PanelView = PanelView;
})();
