/* Front-end polish: small, quiet touches. Loaded after sign-in by core.js; every part is optional and
   switches itself off for "reduce motion". No libraries, no inline script (the CSP allows only our own files). */
(function () {
  "use strict";
  const reduce = () => document.documentElement.dataset.motion === "reduce" || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);

  /* 1. Numbers on the stat tiles count up once, when they first appear (the one moment of motion on a dashboard). */
  const done = new WeakSet();
  function countUp(el) {
    if (done.has(el)) return; done.add(el);
    const m = /^(\D*)(\d+(?:\.\d+)?)(\D*)$/.exec(el.textContent.trim()); if (!m) return;
    const end = parseFloat(m[2]), dec = (m[2].split(".")[1] || "").length; if (!isFinite(end) || end === 0 || reduce()) return;
    const t0 = performance.now(), dur = Math.min(900, 350 + end * 4);
    el.setAttribute("aria-label", el.textContent.trim());              // screen readers get the final value at once
    const step = now => { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = m[1] + (end * e).toFixed(dec) + m[3]; if (k < 1) requestAnimationFrame(step); else el.textContent = m[1] + m[2] + m[3]; };
    requestAnimationFrame(step);
  }
  const scan = root => (root.querySelectorAll ? root.querySelectorAll(".stat .num") : []).forEach(countUp);
  scan(document);
  new MutationObserver(list => { for (const r of list) for (const n of r.addedNodes) if (n.nodeType === 1) { if (n.matches && n.matches(".stat .num")) countUp(n); scan(n); } })
    .observe(document.body, { childList: true, subtree: true });

  /* 2. The header gains a soft shadow once the page has scrolled, so it reads as sitting above the content. */
  const hdr = document.querySelector(".hdr");
  if (hdr) { let on = false; const f = () => { const s = window.scrollY > 6; if (s !== on) { on = s; hdr.classList.toggle("scrolled", s); } };
    addEventListener("scroll", f, { passive: true }); f(); }

  /* 3. "Back to top" appears on long pages (results, reports, admin lists) and is a real button, so the keyboard reaches it. */
  const btn = document.createElement("button"); btn.type = "button"; btn.className = "to-top"; btn.hidden = true; btn.setAttribute("aria-label", "Back to top"); btn.textContent = "↑";
  btn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: reduce() ? "auto" : "smooth" }));
  document.body.appendChild(btn);
  let ticking = false;
  addEventListener("scroll", () => { if (ticking) return; ticking = true; requestAnimationFrame(() => { ticking = false; btn.hidden = window.scrollY < 700; }); }, { passive: true });

  /* 4. Progress bars (.meter i) and score rings (.ring) fill from empty after the first paint instead of starting full. */
  function fills(root) {
    (root.querySelectorAll ? root.querySelectorAll(".meter i[style*='width']") : []).forEach(i => {
      if (i.dataset.pl || reduce()) return; i.dataset.pl = "1"; const w = i.style.width; i.style.width = "0"; requestAnimationFrame(() => requestAnimationFrame(() => { i.style.width = w; })); });
  }
  fills(document);
  new MutationObserver(list => { for (const r of list) for (const n of r.addedNodes) if (n.nodeType === 1) fills(n); }).observe(document.body, { childList: true, subtree: true });

  /* 5. Keyboard users: pressing Escape inside the search box or a dialog is handled elsewhere; here we only make
        the first heading focusable so "Skip to content" lands somewhere visible. */
  const main = document.getElementById("main"); if (main && !main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
})();
