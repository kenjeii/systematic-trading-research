/* Small shared helpers. Everything hangs off window.TP (Tidepool) so the app
   runs from file:// with plain <script> tags — no bundler, no server. */
(function () {
  const TP = (window.TP = window.TP || {});

  TP.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  TP.lerp = (a, b, t) => a + (b - a) * t;
  TP.ease = (t) => t * t * (3 - 2 * t);
  TP.easeOut = (t) => 1 - Math.pow(1 - t, 3);
  TP.damp = (current, target, rate, dt) => target + (current - target) * Math.exp(-rate * dt);

  TP.hexToRgb = function (hex) {
    let h = String(hex || "#ccc").replace("#", "");
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  TP.rgba = function (hexOrRgb, a) {
    const c = Array.isArray(hexOrRgb) ? hexOrRgb : TP.hexToRgb(hexOrRgb);
    return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  };
  TP.mixRgb = (a, b, t) => [TP.lerp(a[0], b[0], t), TP.lerp(a[1], b[1], t), TP.lerp(a[2], b[2], t)];

  TP.fmtMoney = function (v, currency) {
    if (v == null || !isFinite(v)) return "—";
    const sym = { USD: "$", EUR: "€", GBP: "£", JPY: "¥", TWD: "NT$", CNY: "¥", HKD: "HK$" }[currency || "USD"] ?? "";
    const abs = Math.abs(v);
    if (abs >= 1e9) return sym + (v / 1e9).toFixed(2) + "B";
    if (abs >= 1e6) return sym + (v / 1e6).toFixed(2) + "M";
    return sym + Math.round(v).toLocaleString("en-US");
  };
  TP.fmtPct = function (v, digits = 2, signed = false) {
    if (v == null || !isFinite(v)) return "—";
    const s = (v * 100).toFixed(digits) + "%";
    return signed && v > 0 ? "+" + s : s;
  };
  TP.fmtNum = (v, d = 2) => (v == null || !isFinite(v) ? "—" : v.toFixed(d));

  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  TP.MONTHS = MONTHS;
  TP.fmtDate = function (s, style) {
    if (!s) return "—";
    const y = s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8, 10);
    const time = s.length > 10 ? " " + s.slice(11, 16) : "";
    if (style === "short") return `${MONTHS[m - 1]} ${d}, ’${y.slice(2)}` + time;
    if (style === "month") return `${MONTHS[m - 1]} ${y}`;
    return `${MONTHS[m - 1]} ${d}, ${y}` + time;
  };

  /* Size a canvas for crisp HiDPI rendering; returns {ctx, w, h} in CSS pixels. */
  TP.fitCanvas = function (canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width)), h = Math.max(1, Math.round(rect.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  };

  /* Deterministic smooth noise for organic drifting. */
  TP.noise = function (t, seed) {
    return (
      Math.sin(t * 0.31 + seed * 1.7) * 0.5 +
      Math.sin(t * 0.17 + seed * 3.1) * 0.3 +
      Math.sin(t * 0.07 + seed * 5.3) * 0.2
    );
  };

  TP.escape = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  TP.toast = function (msg, ms = 2600) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(TP._toastT);
    TP._toastT = setTimeout(() => el.classList.add("hidden"), ms);
  };
})();
