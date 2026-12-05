/*
 * physics.js — 相控阵物理模型与预置演示场景
 * 纯函数，不依赖 DOM / Pixi，可在 Node 下直接 require 做数值校验。
 *
 * 坐标约定：世界坐标单位 = 波长 λ；x 沿阵面水平方向（方位切面），
 * y 沿阵面竖直方向（仅用于面板二维排布）。
 * 观察方向 θ 为相对阵面法线（broadside）的方位角，+θ 朝 +x。
 *
 * 每个阵元存储：
 *   x, y     位置（λ）
 *   phase    该阵元的附加相位 Δφ（弧度，相对全局扫描相位律之外的独立相位）
 *
 * 相干叠加（方位切面，观察方向单位矢量在 x 上的投影为 sinθ）：
 *   ψ_i(θ) = 2π·(x_i/λ)·(sinθ − sinθ0) + Δφ_i
 *   F(θ)   = Σ_i w_i · exp(j·ψ_i)
 * 其中 θ0 为全局扫描角，等价于给全部阵元施加梯度相位 φ_i = −2π(x_i/λ)sinθ0。
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.PA = root.PA || {};
    root.PA.Physics = factory();
  }
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  var DEG = Math.PI / 180;
  var SNAP = 0.05;          // 拖拽/放置吸附步长（λ）
  var GRID_STEP = 0.1;      // 背景细网格（λ）
  var HALF_LAMBDA = 0.5;    // 半波长间距阈值
  var ANG_MIN = -90;
  var ANG_MAX = 90;
  var ANG_STEP = 0.25;      // 方向图角度采样间隔（度）

  // 面板世界范围（λ，数学坐标 y 向上；PanelView 内部做 y 翻转）
  var WORLD = { xmin: -3.6, xmax: 3.6, ymin: -2.2, ymax: 2.2 };

  function rad(d) { return d * DEG; }
  function deg(r) { return r / DEG; }

  /** 把角度折回 [-180, 180) */
  function wrapDeg(d) {
    d = ((d + 180) % 360 + 360) % 360 - 180;
    return d;
  }

  function snap(v, step) {
    step = step || SNAP;
    return Math.round(v / step) * step;
  }

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function E(id, x, y, phase) {
    return { id: id, x: x, y: y || 0, phase: phase || 0 };
  }

  /**
   * 预置「从稀疏到填满」的分步场景。
   * 同 id 的阵元在步骤间由 PanelView 平滑过渡（移动/保留），
   * 新 id 以弹入动画出现，消失的 id 淡出。
   */
  function buildScenes() {
    var scenes = [];

    scenes.push({
      id: 'intro',
      title: '准备 · 一块可缩放平移的相控阵面板',
      scan: 0,
      taper: 'uniform',
      caption: '网格以波长 λ 为单位，细格 0.10λ、粗格 0.50λ。滚轮缩放、拖动空白处平移；点击网格空白可逐个放置阵元，拖动阵元即可改变间距与排布。下面用预置步骤演示从稀疏到填满的全过程。',
      elements: []
    });

    scenes.push({
      id: 'one',
      title: '① 放入第 1 个阵元 —— 没有方向性',
      scan: 0,
      taper: 'uniform',
      caption: '单个阵元的相干叠加幅度与观察方向无关，右侧方向图是一条 0 dB 的直线：一个阵元只能辐射/接收，形不成波束，更没有栅瓣。'
    , elements: [E('a0', 0, 0)]
    });

    scenes.push({
      id: 'pair',
      title: '② 两个阵元，间距 d = 0.50λ —— 宽主瓣形成',
      scan: 0,
      taper: 'uniform',
      caption: '两个等幅同相阵元相距 0.50λ，波程差随观察角变化产生干涉：θ=0° 处同相叠加形成主瓣，±90° 处反相抵消。主瓣很宽（半功率宽约 60°），但已经能看到“指向”。'
    , elements: [E('pL', -0.25, 0), E('pR', 0.25, 0)]
    });

    scenes.push({
      id: 'steer',
      title: '③ 施加梯度相位 —— 主瓣指向 +30°',
      scan: 30,
      taper: 'uniform',
      caption: '给两个阵元施加 φᵢ = −2π(xᵢ/λ)sinθ₀ 的梯度相位，恰好补偿 θ₀=+30° 方向的波程差，主瓣平滑转到 +30°（注意右侧紫色扫描线）。d=0.50λ 在该扫角下仍满足无栅瓣条件 d < λ/(1+sin30°) ≈ 0.67λ。'
    , elements: [E('pL', -0.25, 0), E('pR', 0.25, 0)]
    });

    var sparse = [E('s0', -1.2, 0), E('s1', -0.4, 0), E('s2', 0.4, 0), E('s3', 1.2, 0)];
    scenes.push({
      id: 'sparse',
      title: '④ 稀疏拉开 d = 0.80λ —— 栅瓣按真实位置冒出',
      scan: 30,
      taper: 'uniform',
      caption: '把间距拉大到 0.80λ（超过半波长，该行已高亮警示）并保持 +30° 扫描：周期采样发生空间混叠，在 θ≈−48.6° 处出现与主瓣等高的栅瓣，位置严格满足 sinθg = sinθ₀ − λ/d。右侧琥珀色三角就是按当前真实坐标算出的栅瓣峰。'
    , elements: sparse
    });

    var densify = sparse.concat([E('g0', -0.8, 0), E('g1', 0, 0), E('g2', 0.8, 0)]);
    densify.sort(function (a, b) { return a.x - b.x; });
    scenes.push({
      id: 'densify',
      title: '⑤ 空隙中补入阵元 —— d 减半到 0.40λ，栅瓣被压掉',
      scan: 30,
      taper: 'uniform',
      caption: '在每两个稀疏阵元之间补入阵元，相邻间距减半为 0.40λ（回到半波长以内，高亮解除）。此时 λ/d=2.5，栅瓣对应的 sinθg=−2 超出可见区 [−1,1]，栅瓣从方向图上消失；口径不变，主瓣宽度基本保持。'
    , elements: densify
    });

    // ⑥ 沿 0.10λ 细格填满整条行：x = -2.0 .. 2.0
    var full = [];
    var skeletonPos = { s0: -1.2, s1: -0.4, s2: 0.4, s3: 1.2, g0: -0.8, g1: 0, g2: 0.8 };
    Object.keys(skeletonPos).forEach(function (id) { full.push(E(id, skeletonPos[id], 0)); });
    for (var k = -20; k <= 20; k++) {
      var x = Math.round(k * GRID_STEP * 100) / 100;
      var occupied = Object.keys(skeletonPos).some(function (id) { return Math.abs(skeletonPos[id] - x) < 1e-6; });
      if (!occupied) { full.push(E('f' + k, x, 0)); }
    }
    full.sort(function (a, b) { return a.x - b.x; });
    scenes.push({
      id: 'full',
      title: '⑥ 按 0.10λ 网格填满整行（41 阵元）—— 主瓣显著变窄',
      scan: 30,
      taper: 'uniform',
      caption: '继续把整行按 0.10λ 填满，口径扩大到 4.0λ、共 41 个阵元：主瓣随口径增大而明显变窄（半功率宽约 15°），旁瓣结构清晰，全程没有栅瓣。可切换右上角「汉明加权」观察旁瓣被压低、主瓣略微展宽。'
    , elements: full
    });

    // ⑦ 扩展为三行二维面阵（y = -0.5 / 0 / +0.5），共 123 阵元
    var planar = full.map(function (e) { return E(e.id, e.x, e.y, e.phase); });
    [-0.5, 0.5].forEach(function (y) {
      for (var kk = -20; kk <= 20; kk++) {
        var xx = Math.round(kk * GRID_STEP * 100) / 100;
        planar.push(E((y < 0 ? 'rm' : 'rp') + kk, xx, y));
      }
    });
    planar.sort(function (a, b) { return (a.y - b.y) || (a.x - b.x); });
    scenes.push({
      id: 'planar',
      title: '⑦ 扩展为 3 行二维面阵（123 阵元）—— 自由实验',
      scan: 30,
      taper: 'uniform',
      caption: '同一列的三行阵元在方位切面上同相叠加，方向图与单行一致；面板已成为真正的二维相控阵。现在可以：点选任意阵元单独改相位、拖动阵元制造非均匀排布、把某行间距拉过 0.50λ 看栅瓣重现，或用全局扫描角让主瓣扫到任意方向。'
    , elements: planar
    });

    return scenes;
  }

  /** 检测方向图曲线上的局部峰（db 数组已归一化到全局最大 0 dB） */
  function detectPeaks(db, angles) {
    var peaks = [];
    var N = db.length;
    var i = 1;
    while (i < N - 1) {
      if (db[i] > db[i - 1] && db[i] >= db[i + 1]) {
        var j = i;
        var maxV = db[i], maxI = i;
        while (j + 1 < N && db[j + 1] === db[j]) {
          j++;
          if (db[j] > maxV) { maxV = db[j]; maxI = j; }
        }
        if (db[j] >= db[j + 1] && maxV > -42) {
          peaks.push({ index: maxI, angle: angles[maxI], db: maxV });
          i = j + 1;
          continue;
        }
      }
      i++;
    }
    peaks.sort(function (a, b) { return b.db - a.db; });
    return peaks;
  }

  /**
   * 按 y 坐标聚类成行，统计每行相邻阵元间距与超限情况。
   * 聚类容差 0.16λ（吸附步长 0.05，标准行距 0.5）。
   */
  function analyzeRows(elements) {
    var sorted = elements.slice().sort(function (a, b) { return (a.y - b.y) || (a.x - b.x); });
    var rows = [];
    sorted.forEach(function (e) {
      var row = null;
      for (var i = 0; i < rows.length; i++) {
        if (Math.abs(rows[i].anchorY - e.y) <= 0.16) { row = rows[i]; break; }
      }
      if (!row) { row = { anchorY: e.y, els: [] }; rows.push(row); }
      row.els.push(e);
    });

    rows.forEach(function (r, idx) {
      r.els.sort(function (a, b) { return a.x - b.x; });
      r.y = r.els.reduce(function (s, e) { return s + e.y; }, 0) / r.els.length;
      r.gaps = [];
      for (var i = 0; i < r.els.length - 1; i++) {
        var d = r.els[i + 1].x - r.els[i].x;
        r.gaps.push({ a: r.els[i], b: r.els[i + 1], d: d, over: d > HALF_LAMBDA + 1e-9 });
      }
      r.dmax = r.gaps.reduce(function (m, g) { return Math.max(m, g.d); }, 0);
      r.overCount = r.gaps.filter(function (g) { return g.over; }).length;
      r.over = r.overCount > 0;
      r.xmin = r.els[0].x;
      r.xmax = r.els[r.els.length - 1].x;
      r.index = idx;
    });
    rows.sort(function (a, b) { return a.y - b.y; });
    rows.forEach(function (r, i) { r.index = i; });
    return rows;
  }

  /**
   * 理论栅瓣角（均匀周期间距 d 时）：sinθg = sinθ0 + m·λ/d，m = ±1,±2…
   * 返回落在可见区 [-90,90] 内的预测角（度）。
   */
  function theoryGratingAngles(d, scanDeg) {
    var out = [];
    if (!(d > 1e-6)) return out;
    var s0 = Math.sin(rad(scanDeg));
    var inv = 1 / d; // λ/d（坐标以 λ 为单位）
    for (var m = -3; m <= 3; m++) {
      if (m === 0) continue;
      var s = s0 + m * inv;
      if (s >= -1 - 1e-9 && s <= 1 + 1e-9) {
        var a = deg(Math.asin(clamp(s, -1, 1)));
        out.push({ m: m, angle: a });
      }
    }
    return out.sort(function (a, b) { return a.angle - b.angle; });
  }

  /**
   * 核心：相干叠加计算方向图。
   * 返回角度数组、dB 数组（归一化峰值 0 dB，下限 -100）、峰、主瓣/栅瓣分类、行分析与统计。
   */
  function computePattern(elements, scanDeg, taper) {
    var n = elements.length;
    var N = Math.round((ANG_MAX - ANG_MIN) / ANG_STEP) + 1;
    var angles = new Float64Array(N);
    var db = new Float64Array(N);
    var mag = new Float64Array(N);

    var s0 = Math.sin(rad(scanDeg || 0));

    var xmin = Infinity, xmax = -Infinity;
    elements.forEach(function (e) { if (e.x < xmin) xmin = e.x; if (e.x > xmax) xmax = e.x; });
    var span = Math.max(1e-9, xmax - xmin);
    var weights = new Float64Array(n);
    for (var j = 0; j < n; j++) {
      var e0 = elements[j];
      weights[j] = taper === 'hamming'
        ? (0.54 - 0.46 * Math.cos(2 * Math.PI * (e0.x - xmin) / span))
        : 1;
    }

    var maxMag = 0;
    for (var i = 0; i < N; i++) {
      var a = ANG_MIN + i * ANG_STEP;
      angles[i] = a;
      var u = Math.sin(rad(a)) - s0;
      var re = 0, im = 0;
      for (var k = 0; k < n; k++) {
        var e = elements[k];
        var psi = 2 * Math.PI * e.x * u + (e.phase || 0);
        var c = Math.cos(psi), sn = Math.sin(psi);
        re += weights[k] * c;
        im += weights[k] * sn;
      }
      var m = Math.sqrt(re * re + im * im);
      mag[i] = m;
      if (m > maxMag) maxMag = m;
    }

    for (var ii = 0; ii < N; ii++) {
      db[ii] = maxMag > 0 ? 20 * Math.log10(Math.max(mag[ii] / maxMag, 1e-5)) : -100;
    }

    var peaks = detectPeaks(db, angles);

    // 主瓣 = 距指令扫描角最近的强峰（单阵元时为平坦直线）
    var main = null;
    if (n === 1) {
      main = { index: Math.floor(N / 2), angle: 0, db: 0, flat: true };
    } else if (peaks.length) {
      var best = null, bd = Infinity;
      peaks.forEach(function (p) {
        var d = Math.abs(p.angle - scanDeg);
        if (d < bd) { bd = d; best = p; }
      });
      main = best;
    }

    var rows = analyzeRows(elements);

    // 其余与主瓣分离、电平高于 -8 dB 的强峰视为栅瓣/强峰
    // （均匀周期阵列栅瓣与主瓣等高；非均匀/相位扰动产生的次级峰标为“强峰”）
    var grating = [];
    if (main) {
      rows.forEach(function (r) {
        if (r.dmax > HALF_LAMBDA + 1e-9) {
          r._theory = theoryGratingAngles(r.dmax, scanDeg);
        }
      });
      peaks.forEach(function (p) {
        if (p === main) return;
        if (p.db >= -8 && Math.abs(p.angle - main.angle) > 5) {
          var kind = 'peak';
          for (var ri = 0; ri < rows.length; ri++) {
            var th = rows[ri]._theory || [];
            for (var ti = 0; ti < th.length; ti++) {
              if (Math.abs(th[ti].angle - p.angle) < 3.0) { kind = 'grating'; break; }
            }
            if (kind === 'grating') break;
          }
          p.kind = kind;
          grating.push(p);
        }
      });
      grating.sort(function (a, b) { return Math.abs(a.angle - scanDeg) - Math.abs(b.angle - scanDeg); });
    }

    var dmax = rows.reduce(function (m, r) { return Math.max(m, r.dmax); }, 0);
    var overRows = rows.filter(function (r) { return r.over; }).length;
    var aperture = n ? (xmax - xmin) : 0;

    return {
      angles: angles, db: db, mag: mag,
      peaks: peaks, main: main, grating: grating,
      rows: rows,
      stats: {
        n: n,
        rows: rows.length,
        dmax: dmax,
        overRows: overRows,
        aperture: aperture,
        maxDb: 0
      }
    };
  }

  return {
    DEG: DEG, SNAP: SNAP, GRID_STEP: GRID_STEP, HALF_LAMBDA: HALF_LAMBDA,
    WORLD: WORLD, ANG_MIN: ANG_MIN, ANG_MAX: ANG_MAX, ANG_STEP: ANG_STEP,
    rad: rad, deg: deg, wrapDeg: wrapDeg, snap: snap, clamp: clamp,
    buildScenes: buildScenes, computePattern: computePattern,
    analyzeRows: analyzeRows, theoryGratingAngles: theoryGratingAngles
  };
});
