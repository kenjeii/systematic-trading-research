/* Tidepool — app state, separated view switching, playback loop & UI wiring. */
(function () {
  const TP = window.TP;
  const $ = (id) => document.getElementById(id);
  const VIEWS = ["bounce", "garden", "analytics"];
  const SPEEDS = [
    { v: 3, label: "drift" }, { v: 8, label: "stroll" }, { v: 16, label: "walk" },
    { v: 40, label: "glide" }, { v: 100, label: "fly" },
  ];
  const store = {
    get(k, d) { try { const v = localStorage.getItem("tidepool." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem("tidepool." + k, JSON.stringify(v)); } catch { /* ignore */ } },
  };

  const state = {
    traces: [], ti: 0, model: null, S: null, compares: new Set(),
    view: store.get("view", "bounce"),
    x: 0, playing: false, speed: store.get("speed", 16),
    opts: { log: store.get("log", true), reveal: false, trades: true },
    lastJournalKey: "", lastStats: 0, zen: false,
  };
  if (!VIEWS.includes(state.view)) state.view = "bounce";

  let sky, arena, chart, garden, timeline;

  /* ───────────── loading ───────────── */
  function loadScript(src) {
    return new Promise((res) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = res; document.body.appendChild(s); });
  }

  async function boot() {
    sky = new TP.Sky($("sky"));
    arena = new TP.BounceArena($("arena"));
    chart = new TP.EquityChart($("chart"), $("tooltip"));
    garden = new TP.Garden($("garden"));
    timeline = new TP.Timeline($("timeline"), (x) => seek(x));
    buildSpeedChips();
    setView(state.view, false);
    wireUI();

    window.STRATEGY_TRACES = window.STRATEGY_TRACES || [];
    const files = (window.STRATEGY_TRACE_FILES || []).slice().sort((a, b) => {
      const rank = (f) => (f.startsWith("study") ? 0 : f.startsWith("example") ? 2 : 1);
      return rank(a) - rank(b) || a.localeCompare(b);
    });
    for (const f of files) await loadScript("traces/" + f);
    for (const raw of window.STRATEGY_TRACES) addTrace(raw, false);
    addTrace(TP.buildBasketDemoTrace(), false);
    addTrace(TP.buildDemoTrace(), false);
    renderTraceSelect();
    selectTrace(0);
    requestAnimationFrame(loop);
    setTimeout(() => TP.toast("Press Space to play · V to switch views · M for sound · click or drag inside the arena", 4600), 600);
  }

  function setView(v, save = true) {
    if (!VIEWS.includes(v)) return;
    state.view = v;
    if (save) store.set("view", v);
    document.querySelectorAll(".view").forEach((el) => el.classList.toggle("active", el.id === "view-" + v));
    document.querySelectorAll(".view-tab").forEach((el) => el.classList.toggle("on", el.dataset.view === v));
  }

  function addTrace(raw, select = true) {
    try {
      const model = TP.Trace.prepare(raw);
      state.traces.push(model);
      if (select) { renderTraceSelect(); selectTrace(state.traces.length - 1); TP.toast(`Loaded “${model.meta.name}”`); }
      return true;
    } catch (e) {
      console.error(e); TP.toast(e.message, 5000); return false;
    }
  }

  function renderTraceSelect() {
    $("traceSelect").innerHTML = state.traces.map((m, k) => `<option value="${k}">${TP.escape(m.meta.name)}</option>`).join("");
    $("traceSelect").value = state.ti;
  }

  function selectTrace(k) {
    state.ti = k; state.model = state.traces[k];
    $("traceSelect").value = k;
    const m = state.model;
    $("traceName").textContent = `${m.meta.name} · ${m.dates[0]} → ${m.dates[m.n - 1]}`;
    const strategies = m.strategies.filter((s) => s.kind !== "benchmark").concat(m.strategies.filter((s) => s.kind === "benchmark"));
    $("strategySelect").innerHTML = strategies.map((s) => `<option value="${TP.escape(s.id)}">${TP.escape(s.name)}${s.kind === "benchmark" ? " (benchmark)" : ""}</option>`).join("");
    state.compares = new Set(m.strategies.filter((s) => s.kind === "benchmark").map((s) => s.id));
    chart.setModel(m); timeline.setModel(m);
    selectStrategy(strategies[0].id);
    seek(0); state.playing = false; syncPlay();
  }

  function selectStrategy(id) {
    const m = state.model;
    state.S = m.strategyById[id];
    state.compares.delete(id);
    $("strategySelect").value = id;
    arena.setModel(m, state.S);
    garden.setModel(m, state.S);
    $("gardenSub").textContent = state.S.weights ? "each orb is a holding · size = weight · light flows on rebalance" : "no holdings in this trace — showing the portfolio as one orb";
    renderCompareChips();
    state.lastJournalKey = "";
  }

  function renderCompareChips() {
    const m = state.model;
    $("compareChips").innerHTML = m.strategies.filter((s) => s.id !== state.S.id).map((s) =>
      `<button class="chip ${state.compares.has(s.id) ? "on" : ""}" data-id="${TP.escape(s.id)}"><span class="sw" style="background:${s.color}"></span>${TP.escape(s.name)}</button>`).join("");
  }

  function buildSpeedChips() {
    $("speedChips").innerHTML = SPEEDS.map((s) => `<button class="chip ${s.v === state.speed ? "on" : ""}" data-v="${s.v}" title="${s.v} bars per second">${s.label}</button>`).join("");
  }

  /* ───────────── playback ───────────── */
  function seek(x) {
    const n = state.model.n;
    state.x = TP.clamp(x, 0, n - 1);
    state.lastJournalKey = "";
  }
  function togglePlay(force) {
    if (!state.model) return;
    state.playing = force ?? !state.playing;
    if (state.playing && state.x >= state.model.n - 1) seek(0);
    syncPlay();
  }
  function syncPlay() {
    $("btnPlay").classList.toggle("playing", state.playing);
    $("playIcon").innerHTML = state.playing ? '<path d="M7 5h4v14H7zM13 5h4v14h-4z"/>' : '<path d="M8 5v14l11-7z"/>';
  }

  let lastT = performance.now();
  function loop(now) {
    const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    const m = state.model, S = state.S;
    if (m && S) {
      if (state.playing) {
        const prev = state.x;
        state.x = Math.min(m.n - 1, state.x + state.speed * dt);
        crossings(prev, state.x);
        if (state.x >= m.n - 1) { state.playing = false; syncPlay(); finale(); }
      }
      const cur = Math.min(Math.floor(state.x), m.n - 1);
      const r = m.regimeAt[cur] >= 0 ? m.regimes[m.regimeAt[cur]] : null;
      const storm = r && r.mood !== "calm" && r.mood !== "warm" ? 1 : 0;
      const glow = S.dd[cur] > -0.004 ? 1 : 0;
      sky.set(storm, glow);
      if (TP.audio.storm !== storm) TP.audio.setStorm(storm);

      const compares = m.strategies.filter((s) => state.compares.has(s.id));
      // Render only the active stage for silky-smooth 60fps
      if (state.view === "bounce") arena.draw(state.x, dt, { storm, playing: state.playing });
      else if (state.view === "garden") garden.draw(state.x, dt);
      else chart.draw(state.x, dt, Object.assign({ strategy: S, compares }, state.opts));

      timeline.draw(state.x, S);
      if (now - state.lastStats > 90) { state.lastStats = now; updatePanels(cur, compares, r, storm); }
    }
    sky.frame(dt);
    requestAnimationFrame(loop);
  }

  /* Things that happen when the playhead passes a bar: trades, highs, drawdowns. */
  function crossings(prev, x) {
    const S = state.S, a = Math.floor(prev), b = Math.floor(x);
    if (b <= a) return;
    const days = S.tradeDays;
    let lo = 0, hi = days.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (days[mid] <= a) lo = mid + 1; else hi = mid; }
    const many = b - a > 3;
    for (let k = lo; k < days.length && days[k] <= b; k++) {
      const aNotes = arena.onTradeDay(days[k], many ? 0.5 : 1);
      const gNotes = garden.onTradeDay(days[k], many ? 0.5 : 1);
      const notes = state.view === "bounce" ? aNotes : gNotes;
      if (notes.length) TP.audio.tradeDay(notes);
    }
    for (const e of S.journal) {
      if (e.i <= a) continue; if (e.i > b) break;
      if (e.kind === "high") TP.audio.highNote();
      else if (e.kind === "dd") TP.audio.lowNote();
    }
  }

  function finale() {
    const S = state.S, st = S.statsAt(state.model.n - 1);
    TP.toast(`Journey complete · ${S.name}: ${TP.fmtPct(st.total, 1, true)} total, CAGR ${TP.fmtPct(st.cagr)}, Sharpe ${TP.fmtNum(st.sharpe)}, max DD ${TP.fmtPct(st.mdd)}`, 7000);
  }

  /* ───────────── panels ───────────── */
  function updatePanels(cur, compares, regime, storm) {
    const m = state.model, S = state.S, st = S.statsAt(cur), cur$ = m.meta.currency;
    const B = compares[0], bs = B ? B.statsAt(cur) : null;
    const dateStr = TP.fmtDate(m.dates[cur]);
    const eqStr = TP.fmtMoney(st.equity, cur$);

    // Bounce Arena HUD
    $("arenaDate").textContent = dateStr;
    $("arenaEquity").textContent = eqStr;
    const aRet = $("arenaRet");
    aRet.textContent = TP.fmtPct(st.total, 1, true);
    aRet.className = "v " + (st.total >= 0 ? "good" : "bad");
    const aDd = $("arenaDd");
    aDd.textContent = st.dd > -0.004 ? "at high ✦" : TP.fmtPct(st.dd, 1);
    aDd.className = "v " + (st.dd < -0.05 ? "bad" : "");
    const pill = $("arenaRegime");
    pill.textContent = regime ? regime.label : "Calm skies";
    pill.classList.toggle("storm", !!storm);

    // Garden HUD
    $("gardenDate").textContent = dateStr;
    $("gardenEquity").textContent = eqStr;
    $("gardenSharpe").textContent = TP.fmtNum(st.sharpe);

    // Analytics Stats + Date
    const at_end = cur === m.n - 1;
    const head = (m.meta.headline || {})[S.id] || {};
    const sub = (k, fmt) => (at_end && head[k] ? `reported ${head[k]}` : bs ? `${short(B.name)} ${fmt(bs)}` : "");
    const cells = [
      ["Equity", eqStr, bs ? `${short(B.name)} ${TP.fmtMoney(bs.equity, cur$)}` : ""],
      ["Return", TP.fmtPct(st.total, 1, true), sub("Return", (b) => TP.fmtPct(b.total, 1, true)), st.total >= 0 ? "good" : "bad"],
      ["CAGR", TP.fmtPct(st.cagr), sub("CAGR", (b) => TP.fmtPct(b.cagr))],
      ["Sharpe", TP.fmtNum(st.sharpe), sub("Sharpe", (b) => TP.fmtNum(b.sharpe))],
      ["Max DD", TP.fmtPct(st.mdd), sub("Max DD", (b) => TP.fmtPct(b.mdd))],
      ["Drawdown", TP.fmtPct(st.dd, 1), st.dd > -0.004 ? "at the high ✦" : `peak ${TP.fmtMoney(st.peak, cur$)}`, st.dd < -0.05 ? "bad" : ""],
      ["Volatility", TP.fmtPct(st.vol, 1), bs ? `${short(B.name)} ${TP.fmtPct(bs.vol, 1)}` : ""],
      ["Orders", st.trades.toLocaleString(), `${S.tradeDays.filter((d) => d <= cur).length} rebalance days`],
    ];
    $("stats").innerHTML = cells.map(([k, v, s, cls]) => `<div class="stat"><div class="k">${k}</div><div class="v ${cls || ""}">${v}</div><div class="s">${s || "&nbsp;"}</div></div>`).join("");

    $("bigDate").textContent = dateStr;
    $("progressText").textContent = Math.round((cur / (m.n - 1)) * 100) + "%";
    $("zenDate").textContent = TP.fmtDate(m.dates[cur], "month");
    $("zenValue").textContent = eqStr;

    // Journal + Arena whisper (re-render only when count changes)
    let count = 0; while (count < S.journal.length && S.journal[count].i <= cur) count++;
    const key = S.id + ":" + count;
    if (key !== state.lastJournalKey) {
      const wasCount = +(state.lastJournalKey.split(":")[1] || 0), sameS = state.lastJournalKey.startsWith(S.id + ":");
      state.lastJournalKey = key;
      const items = S.journal.slice(Math.max(0, count - 80), count).reverse();
      $("journal").innerHTML = items.map((e, k) => {
        const fresh = sameS && k < count - wasCount && count > wasCount;
        return `<li class="${e.kind}" style="${fresh ? "" : "animation:none"}"><span class="d">${TP.fmtDate(m.dates[e.i], "short")}</span><span class="t">${e.html}</span></li>`;
      }).join("") || `<li style="animation:none"><span class="d"></span><span class="t" style="color:var(--faint)">The journal fills in as the bot acts. Press Space to start.</span></li>`;
      $("journalCount").textContent = `${count} entries`;
      if (items.length) {
        $("arenaWhisper").innerHTML = `<span style="color:var(--faint);margin-right:8px">${TP.fmtDate(m.dates[items[0].i], "short")}</span>${items[0].html}`;
      } else {
        $("arenaWhisper").textContent = "Press Space to watch the bot ricochet between assets · click to nudge · drag to flick a marble";
      }
    }
  }
  const short = (name) => name.replace(/\s*\(.*\)/, "").replace(/ Buy&Hold$/, "").slice(0, 14);

  /* ───────────── modals ───────────── */
  function openModal(html) { $("modalBody").innerHTML = html; $("modal").classList.remove("hidden"); }
  function closeModal() { $("modal").classList.add("hidden"); }

  function infoHTML() {
    const m = state.model, meta = m.meta;
    const rows = (obj) => Object.entries(obj || {}).map(([k, v]) => `<tr><td>${TP.escape(k)}</td><td>${TP.escape(v)}</td></tr>`).join("");
    const perf = m.strategies.map((s) => {
      const st = s.statsAt(m.n - 1);
      return `<tr><td><span class="sw" style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${s.color};margin-right:6px"></span>${TP.escape(s.name)}</td><td>CAGR <b>${TP.fmtPct(st.cagr)}</b> · Sharpe <b>${TP.fmtNum(st.sharpe)}</b> · Max DD <b>${TP.fmtPct(st.mdd)}</b> · Vol ${TP.fmtPct(st.vol, 1)}</td></tr>`;
    }).join("");
    const head = Object.entries(meta.headline || {}).map(([sid, h]) => `<tr><td>${TP.escape(m.strategyById[sid]?.name || sid)}</td><td>${Object.entries(h).map(([k, v]) => `${TP.escape(k)} <b>${TP.escape(v)}</b>`).join(" · ")}</td></tr>`).join("");
    const wins = m.windows.map((w) => `<tr><td>${TP.escape(w.label)}</td><td>${w.start} → ${w.end} (${w.kind})</td></tr>`).join("");
    const regs = m.regimes.map((r) => `<tr><td style="color:${r.color}">${TP.escape(r.label)}</td><td>${TP.escape(r.description || "")} ${r.spans.length} episodes</td></tr>`).join("");
    const links = (meta.links || []).map((l) => `<a href="${TP.escape(l.href)}" target="_blank" rel="noopener">${TP.escape(l.label)}</a>`).join(" · ");
    return `<h2>${TP.escape(meta.name)}</h2><p>${TP.escape(meta.description || "")}</p>
      ${links ? `<p>${links}</p>` : ""}
      <h3>Computed in your browser (full period, ${m.years} years)</h3><table>${perf}</table>
      ${head ? `<h3>Officially reported</h3><table>${head}</table>` : ""}
      ${wins ? `<h3>Windows</h3><table>${wins}</table>` : ""}
      ${regs ? `<h3>Regimes</h3><table>${regs}</table>` : ""}
      ${Object.keys(meta.params || {}).length ? `<h3>Rules & parameters</h3><table>${rows(meta.params)}</table>` : ""}
      <h3>Source</h3><p style="color:var(--muted)">${TP.escape(meta.source || "—")} · ${m.n.toLocaleString()} bars · ${meta.frequency}</p>`;
  }

  function helpHTML() {
    return `<h2>Tidepool</h2>
      <p>Three separated ways to experience any systematic trading strategy:</p>
      <p><b>Bounce</b> — a kinetic ball-rolling &amp; wall-bouncing arena where each glowing elastic wall is an asset in the portfolio. Rebalances ricochet capital between walls with squash &amp; stretch, shockwaves, sparks, and pentatonic chimes. Click to nudge or drag to flick bonus marbles.<br/>
      <b>Garden</b> — breathing orbs sized by portfolio weight with glowing capital flows.<br/>
      <b>Analytics</b> — dedicated equity journey, drawdown tide, live metrics, and bot journal.</p>
      <h3>Keys</h3><table>
        <tr><td><kbd>Space</kbd></td><td>play / pause</td></tr>
        <tr><td><kbd>V</kbd></td><td>switch view: Bounce → Garden → Analytics</td></tr>
        <tr><td><kbd>←</kbd> <kbd>→</kbd></td><td>step one bar (hold <kbd>Shift</kbd> for a month)</td></tr>
        <tr><td><kbd>1</kbd>–<kbd>5</kbd></td><td>pace: drift · stroll · walk · glide · fly</td></tr>
        <tr><td><kbd>Home</kbd> / <kbd>End</kbd></td><td>jump to start / end</td></tr>
        <tr><td><kbd>M</kbd></td><td>ambient sound (each asset wall rings its own bell)</td></tr>
        <tr><td><kbd>Z</kbd></td><td>zen mode</td></tr>
        <tr><td><kbd>L</kbd> · <kbd>R</kbd></td><td>log scale · reveal full path (in Analytics)</td></tr>
        <tr><td><kbd>I</kbd> · <kbd>H</kbd></td><td>strategy info · this help</td></tr>
      </table>`;
  }

  /* ───────────── wiring ───────────── */
  function wireUI() {
    $("viewTabs").onclick = (e) => {
      const b = e.target.closest(".view-tab"); if (!b) return;
      setView(b.dataset.view);
    };
    $("traceSelect").onchange = (e) => { selectTrace(+e.target.value); e.target.blur(); };
    $("strategySelect").onchange = (e) => { selectStrategy(e.target.value); e.target.blur(); };
    $("compareChips").onclick = (e) => {
      const b = e.target.closest(".chip"); if (!b) return;
      const id = b.dataset.id; state.compares.has(id) ? state.compares.delete(id) : state.compares.add(id); renderCompareChips();
    };
    $("speedChips").onclick = (e) => { const b = e.target.closest(".chip"); if (!b) return; setSpeed(+b.dataset.v); };
    $("btnPlay").onclick = () => togglePlay();
    $("btnSound").onclick = () => toggleSound();
    $("volume").value = store.get("volume", 0.55);
    TP.audio.setVolume(+$("volume").value);
    $("volume").oninput = (e) => { TP.audio.setVolume(+e.target.value); store.set("volume", +e.target.value); };
    $("btnZen").onclick = () => toggleZen();
    $("btnInfo").onclick = () => openModal(infoHTML());
    $("btnHelp").onclick = () => openModal(helpHTML());
    $("modalClose").onclick = closeModal;
    $("modal").onclick = (e) => { if (e.target.id === "modal") closeModal(); };
    $("optLog").checked = state.opts.log;
    $("optLog").onchange = (e) => { state.opts.log = e.target.checked; store.set("log", e.target.checked); };
    $("optFuture").onchange = (e) => (state.opts.reveal = e.target.checked);
    $("optTrades").onchange = (e) => (state.opts.trades = e.target.checked);
    $("btnLoad").onclick = () => $("fileInput").click();
    $("fileInput").onchange = (e) => { [...e.target.files].forEach(readFile); e.target.value = ""; };

    let dragDepth = 0;
    window.addEventListener("dragenter", (e) => { e.preventDefault(); dragDepth++; $("dropHint").classList.remove("hidden"); });
    window.addEventListener("dragleave", () => { if (--dragDepth <= 0) $("dropHint").classList.add("hidden"); });
    window.addEventListener("dragover", (e) => e.preventDefault());
    window.addEventListener("drop", (e) => { e.preventDefault(); dragDepth = 0; $("dropHint").classList.add("hidden"); [...e.dataTransfer.files].forEach(readFile); });

    window.addEventListener("keydown", (e) => {
      if (e.target.tagName === "SELECT" || (e.target.tagName === "INPUT" && e.target.type !== "checkbox" && e.target.type !== "range")) return;
      const k = e.key;
      if (k === " ") { e.preventDefault(); togglePlay(); }
      else if (k === "v" || k === "V") { setView(VIEWS[(VIEWS.indexOf(state.view) + 1) % VIEWS.length]); }
      else if (k === "ArrowRight") { seek(Math.floor(state.x) + (e.shiftKey ? 21 : 1)); }
      else if (k === "ArrowLeft") { seek(Math.ceil(state.x) - (e.shiftKey ? 21 : 1)); }
      else if (k === "Home") seek(0);
      else if (k === "End") seek(state.model.n - 1);
      else if (k >= "1" && k <= "5") setSpeed(SPEEDS[+k - 1].v);
      else if (k === "m" || k === "M") toggleSound();
      else if (k === "z" || k === "Z") toggleZen();
      else if (k === "l" || k === "L") { $("optLog").click(); }
      else if (k === "r" || k === "R") { $("optFuture").click(); }
      else if (k === "i" || k === "I") openModal(infoHTML());
      else if (k === "h" || k === "H" || k === "?") openModal(helpHTML());
      else if (k === "Escape") { closeModal(); if (state.zen) toggleZen(); }
    });
  }

  function readFile(file) {
    const r = new FileReader();
    r.onload = () => { try { addTrace(TP.Trace.parseText(String(r.result))); } catch (err) { TP.toast(err.message, 5000); } };
    r.readAsText(file);
  }
  function setSpeed(v) { state.speed = v; store.set("speed", v); buildSpeedChips(); }
  async function toggleSound() {
    const on = await TP.audio.setEnabled(!TP.audio.enabled);
    $("btnSound").classList.toggle("on", !!on);
    TP.toast(on ? "Bounce sound on (classic ball-bounce acoustics with cooldown limiter)" : "Sound off", 2200);
  }
  function toggleZen() {
    state.zen = !state.zen;
    document.body.classList.toggle("zen", state.zen);
    $("zenCaption").classList.toggle("hidden", !state.zen);
    $("btnZen").classList.toggle("on", state.zen);
    if (state.zen && !state.playing) togglePlay(true);
  }

  window.addEventListener("DOMContentLoaded", boot);
  TP.state = state;
})();
