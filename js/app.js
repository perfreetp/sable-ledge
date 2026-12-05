/*
 * app.js — 应用主控：状态、预置序列播放、交互接线、主循环与 UI 联动
 */
(function () {
  'use strict';
  var PA = window.PA;
  var P = PA.Physics;
  var $ = function (id) { return document.getElementById(id); };
  var clamp = P.clamp;

  var scenes = P.buildScenes();

  var state = {
    elements: [],
    rows: [],
    selectedId: null,
    scan: 0,
    taper: 'uniform',
    snap: true,
    showLabels: true,
    sceneIndex: -1
  };

  var scanTween = null;
  var dirty = true;
  var lastResult = null;
  var playing = false;
  var playTimer = null;
  var uid = 0;
  var rowSig = '';
  var drag = null;
  var placeDown = null;

  // ---------- 图表与面板 ----------
  var chart = new PA.PatternChart($('patternCanvas'));
  var panel = new PA.PanelView($('stage'), {
    onElementDown: handleElementDown,
    onHoverMath: function (m) {
      $('hudCoords').textContent = m
        ? 'x = ' + m.x.toFixed(2) + ' λ　y = ' + m.y.toFixed(2) + ' λ'
        : '坐标：x=–　y=–（λ）';
    },
    onZoomPct: function (pct) { $('zoomReadout').textContent = pct + '%'; }
  });

  // ---------- 工具 ----------
  function fmtDeg(v) { return (v > 0.4 ? '+' : '') + Math.round(v) + '°'; }

  function paintRange(r) {
    var min = +r.min, max = +r.max, v = +r.value;
    r.style.setProperty('--fill', ((v - min) / (max - min) * 100) + '%');
  }

  function syncScanUI() {
    $('scanSlider').value = Math.round(state.scan);
    $('scanVal').textContent = fmtDeg(state.scan);
    paintRange($('scanSlider'));
  }

  function syncTaperSeg() {
    var btns = document.querySelectorAll('#taperSeg button');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', btns[i].dataset.taper === state.taper);
    }
  }

  // ---------- 预置序列 ----------
  var dots = $('seqDots');
  scenes.forEach(function (s, i) {
    var b = document.createElement('button');
    b.className = 'dot';
    b.type = 'button';
    b.title = s.title;
    b.setAttribute('aria-label', '第 ' + i + ' 步');
    b.textContent = i;
    b.addEventListener('click', function () { stopPlay(); goTo(i); });
    dots.appendChild(b);
  });

  function updateSceneUI() {
    var s = scenes[state.sceneIndex];
    if (!s) return;
    $('seqTitle').textContent = s.title;
    $('seqCaption').textContent = s.caption;
    var children = dots.children;
    for (var i = 0; i < children.length; i++) {
      children[i].classList.toggle('active', i === state.sceneIndex);
    }
  }

  function tweenScanTo(to, dur) {
    scanTween = { from: state.scan, to: to, start: performance.now(), dur: dur || 700 };
  }

  function goTo(i) {
    i = clamp(i, 0, scenes.length - 1);
    var sc = scenes[i];
    state.sceneIndex = i;

    // 按 id 对账：保留的阵元更新目标坐标（面板做平滑/弹入），其余替换
    var oldById = new Map(state.elements.map(function (e) { return [e.id, e]; }));
    var next = [];
    sc.elements.forEach(function (ne) {
      var ex = oldById.get(ne.id);
      if (ex) {
        ex.x = ne.x; ex.y = ne.y; ex.phase = ne.phase || 0;
        next.push(ex);
      } else {
        next.push({ id: ne.id, x: ne.x, y: ne.y, phase: ne.phase || 0 });
      }
    });
    state.elements = next;

    if (state.selectedId && !next.some(function (e) { return e.id === state.selectedId; })) {
      select(null);
    }
    state.taper = sc.taper || 'uniform';
    syncTaperSeg();
    tweenScanTo(sc.scan, 750);

    dirty = true;
    updateSceneUI();
    updateInspector();
    updateRowList();
    updateTopStats();
  }

  function stopPlay() {
    playing = false;
    clearTimeout(playTimer);
    $('btnPlay').textContent = '▶ 自动演示';
  }

  function scheduleTick() {
    clearTimeout(playTimer);
    var i = state.sceneIndex;
    var dwell = (scenes[i] && scenes[i].id === 'intro') ? 2600 : 4000;
    playTimer = setTimeout(function () {
      if (!playing) return;
      if (state.sceneIndex < scenes.length - 1) {
        goTo(state.sceneIndex + 1);
        scheduleTick();
      } else {
        stopPlay();
      }
    }, dwell);
  }

  function startPlay() {
    if (playing) return;
    playing = true;
    $('btnPlay').textContent = '⏸ 暂停';
    scheduleTick();
  }

  $('btnPlay').addEventListener('click', function () {
    if (playing) { stopPlay(); return; }
    if (state.sceneIndex >= scenes.length - 1) goTo(0);
    startPlay();
  });
  $('btnPrev').addEventListener('click', function () { stopPlay(); goTo(state.sceneIndex - 1); });
  $('btnNext').addEventListener('click', function () { stopPlay(); goTo(state.sceneIndex + 1); });
  $('btnReplay').addEventListener('click', function () { stopPlay(); goTo(0); startPlay(); });

  // ---------- 视图工具 ----------
  $('btnZoomIn').addEventListener('click', function () { panel.zoomBy(1.3); });
  $('btnZoomOut').addEventListener('click', function () { panel.zoomBy(1 / 1.3); });
  $('btnFit').addEventListener('click', function () { panel.fitView(); });
  $('btnResetView').addEventListener('click', function () { panel.fitView(); });
  $('chkSnap').addEventListener('change', function (e) { state.snap = e.target.checked; });
  $('chkLabels').addEventListener('change', function (e) { state.showLabels = e.target.checked; });

  // ---------- 扫描角 / 加权 ----------
  var scanSlider = $('scanSlider');
  scanSlider.addEventListener('input', function () {
    scanTween = null;
    state.scan = +scanSlider.value;
    $('scanVal').textContent = fmtDeg(state.scan);
    paintRange(scanSlider);
    dirty = true;
  });
  document.querySelectorAll('[data-scan]').forEach(function (b) {
    b.addEventListener('click', function () {
      scanTween = null;
      state.scan = +b.dataset.scan;
      syncScanUI();
      dirty = true;
    });
  });
  document.querySelectorAll('#taperSeg button').forEach(function (b) {
    b.addEventListener('click', function () {
      state.taper = b.dataset.taper;
      syncTaperSeg();
      dirty = true;
    });
  });

  // ---------- 选中阵元 / 单阵元相位 ----------
  function selectedEl() {
    for (var i = 0; i < state.elements.length; i++) {
      if (state.elements[i].id === state.selectedId) return state.elements[i];
    }
    return null;
  }

  function select(id) {
    state.selectedId = id;
    updateInspector();
  }

  function updateInspectorCoords() {
    var el = selectedEl();
    if (!el) return;
    $('selCoords').textContent = '位置 (x, y) = (' + el.x.toFixed(2) + ', ' + el.y.toFixed(2) + ') λ';
  }

  function updateInspector() {
    var el = selectedEl();
    $('selBody').hidden = !el;
    $('selEmptyHint').hidden = !!el;
    if (el) {
      $('selId').textContent = '阵元 ' + el.id;
      updateInspectorCoords();
      var pd = Math.round(P.wrapDeg(P.deg(el.phase || 0)));
      $('phaseSlider').value = pd;
      $('phaseVal').textContent = fmtDeg(pd);
      paintRange($('phaseSlider'));
    }
  }

  var phaseSlider = $('phaseSlider');
  phaseSlider.addEventListener('input', function () {
    var el = selectedEl();
    if (!el) return;
    var v = +phaseSlider.value;
    el.phase = P.rad(v);
    $('phaseVal').textContent = fmtDeg(v);
    paintRange(phaseSlider);
    dirty = true;
  });
  document.querySelectorAll('[data-phase]').forEach(function (b) {
    b.addEventListener('click', function () {
      var el = selectedEl();
      if (!el) return;
      el.phase = P.rad(+b.dataset.phase);
      updateInspector();
      dirty = true;
    });
  });

  function deleteSelected() {
    var id = state.selectedId;
    if (!id) return;
    state.elements = state.elements.filter(function (e) { return e.id !== id; });
    select(null);
    dirty = true;
    updateRowList();
    updateTopStats();
  }
  $('btnDeleteEl').addEventListener('click', deleteSelected);

  // 键盘：Esc 取消、Delete 删除、方向键微移
  window.addEventListener('keydown', function (e) {
    var ae = document.activeElement;
    var tag = ae ? (ae.tagName || '') : '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === 'Escape') { select(null); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && state.selectedId) {
      e.preventDefault();
      deleteSelected();
      return;
    }
    if (state.selectedId && e.key.indexOf('Arrow') === 0) {
      var el = selectedEl();
      if (!el) return;
      var d = state.snap ? P.SNAP : 0.05;
      var dx = 0, dy = 0;
      if (e.key === 'ArrowLeft') dx = -d;
      if (e.key === 'ArrowRight') dx = d;
      if (e.key === 'ArrowUp') dy = d;       // 数学 y 向上
      if (e.key === 'ArrowDown') dy = -d;
      el.x = clamp(el.x + dx, P.WORLD.xmin + 0.15, P.WORLD.xmax - 0.15);
      el.y = clamp(el.y + dy, P.WORLD.ymin + 0.15, P.WORLD.ymax - 0.15);
      e.preventDefault();
      dirty = true;
      updateInspectorCoords();
    }
  });

  // ---------- 面板交互：拖阵元 / 空白放置 ----------
  function handleElementDown(id, nativeEv) {
    select(id);
    var el = selectedEl();
    if (!el || !nativeEv) return;
    var m = panel.screenToMath(nativeEv.clientX, nativeEv.clientY);
    drag = { id: id, offX: el.x - m.x, offY: el.y - m.y };
    document.body.classList.add('dragging-element');
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', onDragUp);
    window.addEventListener('pointercancel', onDragUp);
  }

  function onDragMove(ev) {
    if (!drag) return;
    var m = panel.screenToMath(ev.clientX, ev.clientY);
    var nx = m.x + drag.offX;
    var ny = m.y + drag.offY;
    if (state.snap) { nx = P.snap(nx); ny = P.snap(ny); }
    nx = clamp(nx, P.WORLD.xmin + 0.15, P.WORLD.xmax - 0.15);
    ny = clamp(ny, P.WORLD.ymin + 0.15, P.WORLD.ymax - 0.15);
    var el = null;
    for (var i = 0; i < state.elements.length; i++) {
      if (state.elements[i].id === drag.id) { el = state.elements[i]; break; }
    }
    if (!el) return;
    el.x = nx; el.y = ny;
    dirty = true;
    updateInspectorCoords();
  }

  function onDragUp() {
    if (!drag) return;
    drag = null;
    document.body.classList.remove('dragging-element');
    window.removeEventListener('pointermove', onDragMove);
    window.removeEventListener('pointerup', onDragUp);
    window.removeEventListener('pointercancel', onDragUp);
    updateRowList();
    updateTopStats();
  }

  // 点击空白网格放置新阵元（移动超过阈值视为平移面板，不放置）
  panel.canvas.addEventListener('pointerdown', function (e) {
    if (e.button !== 0) return;
    placeDown = { x: e.clientX, y: e.clientY };
  });
  panel.canvas.addEventListener('pointerup', function (e) {
    if (!placeDown) return;
    var pd = placeDown;
    placeDown = null;
    if (e.button !== 0) return;
    if (Math.hypot(e.clientX - pd.x, e.clientY - pd.y) > 6) return;
    var m = panel.screenToMath(e.clientX, e.clientY);
    var hit = state.elements.some(function (el) {
      return Math.hypot(el.x - m.x, el.y - m.y) < 0.2;
    });
    if (hit) return;
    var x = m.x, y = m.y;
    if (state.snap) { x = P.snap(x); y = P.snap(y); }
    x = clamp(x, P.WORLD.xmin + 0.1, P.WORLD.xmax - 0.1);
    y = clamp(y, P.WORLD.ymin + 0.1, P.WORLD.ymax - 0.1);
    var el = { id: 'u' + (++uid), x: x, y: y, phase: 0 };
    state.elements.push(el);
    select(el.id);
    dirty = true;
    updateRowList();
    updateTopStats();
  });

  // ---------- 读数 / 监测列表 ----------
  function updateTopStats(r) {
    var st = r ? r.stats : P.computePattern(state.elements, state.scan, state.taper).stats;
    $('topN').textContent = st.n;
    $('topDmax').textContent = st.n ? st.dmax.toFixed(2) + 'λ' : '—';
    $('topOver').textContent = st.overRows;
    var main = r ? r.main : null;
    $('topMain').textContent = (main && !main.flat)
      ? (main.angle >= 0 ? '+' : '') + main.angle.toFixed(0) + '°' : '—';
  }

  function updateReadouts() {
    var r = lastResult;
    if (!r) return;
    var st = r.stats;
    $('roN').textContent = st.n;
    $('roDmax').textContent = st.n ? st.dmax.toFixed(2) + 'λ' : '—';
    $('roOver').textContent = st.overRows;
    $('roMain').textContent = r.main
      ? (r.main.flat ? '无指向' : (r.main.angle >= 0 ? '+' : '') + r.main.angle.toFixed(1) + '°')
      : '—';
    $('roGrating').textContent = r.grating.length;
    updateTopStats(r);

    var banner = $('warnBanner');
    if (st.overRows > 0) {
      banner.hidden = false;
      banner.textContent = '⚠ ' + st.overRows + ' 行间距超过 0.50λ —— 扫描时栅瓣按真实位置出现';
    } else {
      banner.hidden = true;
    }
    updateRowList(r);
  }

  function updateRowList(r) {
    var rows = r ? r.rows : P.analyzeRows(state.elements);
    var sig = Math.round(state.scan) + '|' + rows.map(function (rr) {
      return rr.index + ':' + rr.y.toFixed(2) + ':' + rr.dmax.toFixed(2) + ':' + rr.over + ':' + rr.els.length;
    }).join('|');
    if (sig === rowSig) return;
    rowSig = sig;

    var list = $('rowList');
    list.innerHTML = '';
    if (!rows.length) {
      var empty = document.createElement('p');
      empty.className = 'row-empty';
      empty.textContent = '面板上还没有阵元 —— 点击网格空白处放置，或运行预置演示。';
      list.appendChild(empty);
      return;
    }
    rows.forEach(function (r) {
      var item = document.createElement('div');
      item.className = 'row-item' + (r.over ? ' over' : '');
      var gl = P.theoryGratingAngles(r.dmax, state.scan);
      var glHtml = '';
      if (r.over && gl.length) {
        glHtml = '<div class="row-gl">理论栅瓣角：' + gl.map(function (g) {
          return (g.angle >= 0 ? '+' : '') + g.angle.toFixed(1) + '° <span class="m">(m=' + g.m + ')</span>';
        }).join('　') + '</div>';
      }
      item.innerHTML =
        '<div class="row-line">' +
        '<span class="row-name">第 ' + (r.index + 1) + ' 行<em>y = ' + (r.y >= 0 ? '+' : '') + r.y.toFixed(2) + 'λ</em></span>' +
        '<span class="row-chip ' + (r.over ? 'bad' : 'ok') + '">' + (r.over ? '⚠ 超限' : '✓ 正常') + '</span>' +
        '</div>' +
        '<div class="row-meta">N=' + r.els.length + ' · dmax = ' + r.dmax.toFixed(2) + 'λ' +
        (r.over ? ' · 超限间隙 ' + r.overCount + ' 处（&gt;0.50λ）' : '') + '</div>' +
        glHtml;
      list.appendChild(item);
    });
  }

  // ---------- 主循环 ----------
  var last = performance.now();
  function frame(now) {
    var dt = Math.min(60, now - last);
    last = now;

    if (scanTween) {
      var t = Math.min(1, (now - scanTween.start) / scanTween.dur);
      var e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      state.scan = scanTween.from + (scanTween.to - scanTween.from) * e;
      syncScanUI();
      dirty = true;
      if (t >= 1) scanTween = null;
    }

    if (dirty) {
      lastResult = P.computePattern(state.elements, state.scan, state.taper);
      state.rows = lastResult.rows;
      chart.update(lastResult, state.scan);
      updateReadouts();
      dirty = false;
    }

    panel.sync({
      elements: state.elements,
      rows: state.rows,
      selectedId: state.selectedId,
      showLabels: state.showLabels
    }, dt);

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ---------- 启动：支持 ?step=N / #step=N 直达某一步（供验证/分享） ----------
  paintRange(scanSlider);
  paintRange(phaseSlider);
  syncScanUI();
  syncTaperSeg();

  var params = new URLSearchParams(location.search);
  var hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));
  var stepRaw = params.get('step') != null ? params.get('step') : hashParams.get('step');
  var startStep = parseInt(stepRaw, 10);
  if (!isFinite(startStep)) startStep = -1;

  if (startStep >= 0) {
    goTo(clamp(startStep, 0, scenes.length - 1));
  } else {
    goTo(0);
    setTimeout(function () { if (!playing) startPlay(); }, 600);
  }

  // 调试 / 自动化验证句柄（不影响界面）
  window.__lab = { state: state, panel: panel, chart: chart, scenes: scenes, goTo: goTo };
})();
