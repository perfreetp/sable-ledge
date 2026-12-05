/*
 * chart.js — 右侧实时方向图（Canvas 2D）
 * 输入 Physics.computePattern 的结果，按设备像素比清晰绘制。
 * 不依赖 Pixi；由 app 在每次状态变化 / 扫描动画帧调用 update()。
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.PA = root.PA || {};
    root.PA.PatternChart = factory();
  }
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  var DB_MIN = -45;
  var DB_MAX = 3;
  var M = { l: 46, r: 16, t: 22, b: 30 };

  var C = {
    grid: 'rgba(148,163,184,0.13)',
    gridZero: 'rgba(148,163,184,0.30)',
    axisText: '#7e91b8',
    curve: '#22d3ee',
    curveGlow: 'rgba(34,211,238,0.18)',
    scan: '#a78bfa',
    main: '#34d399',
    grating: '#fbbf24',
    text: '#dbe6ff',
    pillBg: 'rgba(9,15,30,0.88)',
    pillBorder: 'rgba(120,144,190,0.35)'
  };

  function PatternChart(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.data = null;
    this.scanDeg = 0;
    this.w = 300;
    this.h = 240;
    this.dpr = 1;
    this._raf = 0;
    this._ro = null;

    var self = this;
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(function () { self.resize(); });
      this._ro.observe(canvas);
    }
    window.addEventListener('resize', function () { self.resize(); });
    this.resize();
  }

  PatternChart.prototype.resize = function () {
    var rect = this.cv.getBoundingClientRect();
    var w = Math.max(120, rect.width || this.cv.parentElement.clientWidth || 300);
    var h = Math.max(120, rect.height || 240);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = w; this.h = h;
    this.cv.width = Math.round(w * this.dpr);
    this.cv.height = Math.round(h * this.dpr);
    this.schedule();
  };

  PatternChart.prototype.update = function (data, scanDeg) {
    this.data = data;
    this.scanDeg = scanDeg || 0;
    this.schedule();
  };

  PatternChart.prototype.schedule = function () {
    if (this._raf) return;
    var self = this;
    this._raf = requestAnimationFrame(function () {
      self._raf = 0;
      self.draw();
    });
  };

  PatternChart.prototype._x = function (a) {
    var pw = this.w - M.l - M.r;
    return M.l + (a + 90) / 180 * pw;
  };

  PatternChart.prototype._y = function (db) {
    var ph = this.h - M.t - M.b;
    var v = Math.max(DB_MIN, Math.min(DB_MAX, db));
    return M.t + (DB_MAX - v) / (DB_MAX - DB_MIN) * ph;
  };

  PatternChart.prototype._pill = function (text, cx, cy, color, align) {
    var ctx = this.ctx;
    ctx.font = '600 11px "Segoe UI","Microsoft YaHei",system-ui,sans-serif';
    var tw = ctx.measureText(text).width;
    var pw = tw + 12, ph = 17;
    var x = cx - pw / 2;
    var y = cy - ph / 2;
    x = Math.max(M.l - 2, Math.min(this.w - M.r - pw + 2, x));
    y = Math.max(2, Math.min(this.h - M.b - ph + 6, y));
    ctx.beginPath();
    var r = 8;
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + pw, y, x + pw, y + ph, r);
    ctx.arcTo(x + pw, y + ph, x, y + ph, r);
    ctx.arcTo(x, y + ph, x, y, r);
    ctx.arcTo(x, y, x + pw, y, r);
    ctx.closePath();
    ctx.fillStyle = C.pillBg;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.55;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + pw / 2, y + ph / 2 + 0.5);
    return { x: x, y: y, w: pw, h: ph };
  };

  PatternChart.prototype.draw = function () {
    var ctx = this.ctx, w = this.w, h = this.h, dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    var pw = w - M.l - M.r, ph = h - M.t - M.b;
    var self = this;

    // ---- 网格与坐标 ----
    ctx.font = '10.5px "Segoe UI","Microsoft YaHei",system-ui,sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    [-40, -30, -20, -10, 0].forEach(function (db) {
      var y = self._y(db);
      ctx.strokeStyle = db === 0 ? C.gridZero : C.grid;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(M.l, y + 0.5); ctx.lineTo(w - M.r, y + 0.5); ctx.stroke();
      ctx.fillStyle = C.axisText;
      ctx.fillText(db + ' dB', M.l - 7, y);
    });

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    [-90, -60, -30, 0, 30, 60, 90].forEach(function (a) {
      var x = self._x(a);
      ctx.strokeStyle = C.grid;
      ctx.beginPath(); ctx.moveTo(x + 0.5, M.t); ctx.lineTo(x + 0.5, h - M.b); ctx.stroke();
      ctx.fillStyle = C.axisText;
      var label = (a > 0 ? '+' : '') + a + '°';
      ctx.fillText(label, x, h - M.b + 8);
    });

    // 轴标题
    ctx.fillStyle = C.axisText;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('归一化增益', 8, 6);
    ctx.textAlign = 'right';
    ctx.fillText('观察角 θ', w - M.r, h - 14);

    // 绘图区裁剪
    ctx.save();
    ctx.beginPath();
    ctx.rect(M.l, M.t - 4, pw, ph + 8);
    ctx.clip();

    var data = this.data;

    // ---- 扫描角线 ----
    if (data && data.n > 0) {
      var xs = this._x(this.scanDeg);
      ctx.strokeStyle = C.scan;
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.moveTo(xs, M.t - 2); ctx.lineTo(xs, h - M.b); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    if (!data || data.n === 0) {
      ctx.restore();
      this._emptyMessage('面板为空：点击网格放置阵元，或运行预置演示');
      return;
    }

    var angles = data.angles, db = data.db, N = angles.length;

    // ---- 填充 ----
    var grad = ctx.createLinearGradient(0, M.t, 0, h - M.b);
    grad.addColorStop(0, 'rgba(34,211,238,0.30)');
    grad.addColorStop(0.6, 'rgba(34,211,238,0.08)');
    grad.addColorStop(1, 'rgba(34,211,238,0.01)');
    ctx.beginPath();
    ctx.moveTo(this._x(angles[0]), this._y(DB_MIN));
    for (var i = 0; i < N; i++) {
      ctx.lineTo(this._x(angles[i]), this._y(db[i]));
    }
    ctx.lineTo(this._x(angles[N - 1]), this._y(DB_MIN));
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // ---- 曲线（辉光 + 主线） ----
    ctx.beginPath();
    for (var j = 0; j < N; j++) {
      var px = this._x(angles[j]), py = this._y(db[j]);
      if (j === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = C.curveGlow;
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = C.curve;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();

    // ---- 标记 ----
    // 栅瓣（琥珀三角 + 标签，错位避免重叠）
    var used = [];
    data.grating.forEach(function (p, idx) {
      var x = self._x(p.angle), y = self._y(p.db);
      // 三角
      ctx.beginPath();
      ctx.moveTo(x, y - 7);
      ctx.lineTo(x - 6, y + 5);
      ctx.lineTo(x + 6, y + 5);
      ctx.closePath();
      ctx.fillStyle = C.grating;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(9,15,30,0.9)';
      ctx.stroke();
      var label = (p.kind === 'peak' ? '强峰 ' : '栅瓣 ') +
        (p.angle > 0 ? '+' : '') + p.angle.toFixed(1) + '°';
      var ly = y + 20 + (idx % 2) * 16;
      var box = self._pill(label, x, ly, C.grating);
      used.push(box);
    });

    // 主瓣（绿色圆点 + 标签）
    if (data.main) {
      var m = data.main;
      var mx = this._x(m.angle), my = this._y(m.db);
      ctx.beginPath();
      ctx.arc(mx, my, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = C.main;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#06281c';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(mx, my, 2, 0, Math.PI * 2);
      ctx.fillStyle = '#eafff6';
      ctx.fill();

      var mLabel = m.flat ? '单阵元 · 无指向（0 dB）' : '主瓣 ' + (m.angle >= 0 ? '+' : '') + m.angle.toFixed(1) + '°';
      var mY = my - 16;
      if (mY < M.t + 10) mY = my + 20;
      this._pill(mLabel, mx, mY, C.main);
    }

    // 扫描角小标签（顶部，避开主瓣标签时仍保留）
    if (data.n > 1) {
      var sx = this._x(this.scanDeg);
      var sLabel = 'θ₀ ' + (this.scanDeg >= 0 ? '+' : '') + Math.round(this.scanDeg) + '°';
      ctx.font = '600 10.5px "Segoe UI","Microsoft YaHei",sans-serif';
      var tw = ctx.measureText(sLabel).width + 10;
      var bx = Math.max(M.l, Math.min(w - M.r - tw, sx - tw / 2));
      ctx.fillStyle = 'rgba(167,139,250,0.16)';
      ctx.strokeStyle = 'rgba(167,139,250,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(bx, 2, tw, 15, 7) : ctx.rect(bx, 2, tw, 15);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = C.scan;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sLabel, bx + tw / 2, 10);
    }
  };

  PatternChart.prototype._emptyMessage = function (msg) {
    var ctx = this.ctx;
    ctx.fillStyle = '#7e91b8';
    ctx.font = '13px "Segoe UI","Microsoft YaHei",system-ui,sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(msg, this.w / 2, this.h / 2);
  };

  return PatternChart;
});
