'use strict';
/* ReviseAI recreation v3 — plain SPA.
   Real backend: Supabase Auth + data sync + AI tutor via backend.js and
   /api/config + /api/tutor, with localStorage demo fallback until the
   Cloudflare env vars are set. See README "Real backend". */

const $ = (s, el) => (el || document).querySelector(s);
const app = $('#app');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------------- theme ---------------- */
function theme() { return document.documentElement.dataset.theme || 'light'; }
const sunIcon = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const moonIcon = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
function applyTheme(next) {
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('reviseai-theme', next); } catch (e) {}
  document.querySelectorAll('[data-theme-btn]').forEach(b => { b.innerHTML = next === 'dark' ? sunIcon : moonIcon; });
}
/* Item 18: dark-mode wipe from the toggle (View Transitions), instant
   fallback / reduced-motion. Item 19: toggle squash on the button. */
function toggleTheme(btn) {
  const next = theme() === 'dark' ? 'light' : 'dark';
  if (btn) { btn.classList.remove('squash'); void btn.offsetWidth; btn.classList.add('squash'); }
  if (!reducedMotion() && document.startViewTransition) {
    if (btn) {
      const r = btn.getBoundingClientRect();
      document.documentElement.style.setProperty('--wipe-x', (r.left + r.width / 2) + 'px');
      document.documentElement.style.setProperty('--wipe-y', (r.top + r.height / 2) + 'px');
    }
    document.startViewTransition(() => applyTheme(next));
  } else applyTheme(next);
}
const themeBtn = () =>
  `<button class="icon-btn" data-theme-btn aria-label="Toggle theme" title="Toggle theme">${theme() === 'dark' ? sunIcon : moonIcon}</button>`;

/* ---------------- toasts (item 13: stack, cap 3, tap/swipe dismiss) ---------------- */
function restackToasts() {
  const box = $('#toasts'); if (!box) return;
  const items = [...box.children];
  items.forEach((t, i) => {
    const depth = items.length - 1 - i; // 0 = newest (front)
    t.style.transform = 'translateY(' + (-depth * 8) + 'px) scale(' + (1 - depth * 0.04) + ')';
    t.style.opacity = depth > 2 ? '0' : String(1 - depth * 0.18);
    t.style.zIndex = String(10 - depth);
  });
}
function dismissToast(t) {
  if (!t || !t.isConnected) return;
  t.classList.add('toast-out');
  setTimeout(() => { t.remove(); restackToasts(); }, reducedMotion() ? 0 : 180);
}
/* opts: { actionLabel, onAction, duration } — used for delete-undo (item 14). */
function toast(msg, kind, opts) {
  opts = opts || {};
  const box = $('#toasts'); if (!box) return;
  while (box.children.length >= 3) box.firstElementChild.remove();
  const t = document.createElement('div');
  t.className = 'toast' + (kind ? ' ' + kind : '');
  t.setAttribute('role', 'status');
  const span = document.createElement('span');
  span.textContent = msg;
  t.appendChild(span);
  if (opts.actionLabel && opts.onAction) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'toast-action'; b.textContent = opts.actionLabel;
    b.onclick = e => { e.stopPropagation(); dismissToast(t); opts.onAction(); };
    t.appendChild(b);
  }
  const fuse=document.createElement('i'); fuse.className='rb-toast-fuse'; t.appendChild(fuse);
  box.appendChild(t);
  fuse.style.animationDuration=(opts.duration||4200)+'ms';
  restackToasts();
  const timer = setTimeout(() => dismissToast(t), opts.duration || 4200);
  t.addEventListener('click', () => { clearTimeout(timer); dismissToast(t); });
  /* swipe sideways to dismiss; vertical scroll untouched */
  let sx = 0, sy = 0, dragging = false;
  t.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; dragging = false; });
  t.addEventListener('pointermove', e => {
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (!dragging && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.4) dragging = true;
    if (dragging) { t.style.transition = 'none'; t.style.transform = 'translateX(' + dx + 'px)'; t.style.opacity = String(Math.max(0.25, 1 - Math.abs(dx) / 220)); }
  });
  t.addEventListener('pointerup', e => {
    if (!dragging) return;
    t.style.transition = '';
    if (Math.abs(e.clientX - sx) > 70) { clearTimeout(timer); dismissToast(t); }
    else restackToasts();
    dragging = false;
  });
}

/* ---------------- UI/UX Tier 2 helpers ---------------- */
/* Item 14: collapse a row/card away, then run cb (the actual delete). */
function collapseThen(el, cb) {
  if (!el || reducedMotion()) { cb(); return; }
  el.style.pointerEvents = 'none';
  el.style.height = el.offsetHeight + 'px';
  el.style.overflow = 'hidden';
  requestAnimationFrame(() => {
    el.classList.add('collapsing');
    el.style.height = '0px';
    el.style.opacity = '0';
    el.style.paddingTop = '0'; el.style.paddingBottom = '0';
    el.style.marginTop = '0'; el.style.marginBottom = '0';
  });
  setTimeout(cb, 300);
}
/* Item 15: swipe-to-reveal actions. Markup:
   .swipe-wrap > .swipe-actions (buttons) + .swipe-front (the row).
   Horizontal intent only, so vertical scrolling is never hijacked.
   Visible buttons stay in the row — swipe is a shortcut, not the only route. */
function attachSwipe(wrap) {
  const front = wrap.querySelector('.swipe-front');
  const actions = wrap.querySelector('.swipe-actions');
  if (!front || !actions) return;
  const width = () => actions.offsetWidth || 160;
  let sx = 0, sy = 0, base = 0, mode = null, moved = false;
  front.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    sx = e.clientX; sy = e.clientY; mode = null; moved = false;
    base = wrap.classList.contains('swipe-open') ? -width() : 0;
  });
  front.addEventListener('pointermove', e => {
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (!mode) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      mode = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'h' : 'v';
      if (mode === 'h') { front.style.transition = 'none'; try { front.setPointerCapture(e.pointerId); } catch (err) {} }
    }
    if (mode !== 'h') return;
    moved = true;
    const x = Math.max(-width(), Math.min(0, base + dx));
    front.style.transform = 'translateX(' + x + 'px)';
  });
  const end = e => {
    if (mode !== 'h') return;
    front.style.transition = '';
    const x = Math.max(-width(), Math.min(0, base + (e.clientX - sx)));
    const open = x < -width() * 0.4;
    wrap.classList.toggle('swipe-open', open);
    front.style.transform = open ? 'translateX(' + (-width()) + 'px)' : '';
    if (moved) { // swallow the click that follows a swipe
      const stop = ev => { ev.preventDefault(); ev.stopPropagation(); };
      front.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => front.removeEventListener('click', stop, { capture: true }), 350);
    }
    mode = null;
  };
  front.addEventListener('pointerup', end);
  front.addEventListener('pointercancel', end);
}
function attachSwipes(root) { (root || document).querySelectorAll('.swipe-wrap').forEach(attachSwipe); }
/* Item 16: drag a bottom sheet down to dismiss, spring settle on release. */
function attachSheetDrag(sheet, onClose) { if(rbLenis) rbLenis.stop();
  const handle = sheet.querySelector('.sheet-handle') || sheet;
  let sy = 0, dy = 0, dragging = false;
  handle.addEventListener('pointerdown', e => {
    sy = e.clientY; dy = 0; dragging = true;
    sheet.style.transition = 'none';
    try { handle.setPointerCapture(e.pointerId); } catch (err) {}
  });
  handle.addEventListener('pointermove', e => {
    if (!dragging) return;
    dy = Math.max(0, e.clientY - sy);
    sheet.style.transform = 'translateY(' + dy + 'px)';
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    sheet.style.transition = '';
    sheet.style.transform = '';
    if (dy > 90) onClose();
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}
/* Item 24: drag-lift reorder via a handle. onReorder(newIndexOrder) receives
   the data-index values in their new DOM order; caller persists + redraws.
   Up/down buttons beside the handle give the keyboard route. */
function attachDragReorder(listEl, itemSel, handleSel, onReorder) {
  if (!listEl) return;
  listEl.querySelectorAll(handleSel).forEach(handle => {
    handle.addEventListener('pointerdown', e => {
      const item = handle.closest(itemSel);
      if (!item) return;
      e.preventDefault();
      const items = () => [...listEl.querySelectorAll(':scope > ' + itemSel)];
      let startY = e.clientY;
      let lastY = startY;
      item.classList.add('drag-lift');
      try { handle.setPointerCapture(e.pointerId); } catch (err) {}
      const move = ev => {
        lastY = ev.clientY;
        const apply = () => {
          item.style.transform = 'translateY(' + (lastY - startY) + 'px) rotate(1.2deg)';
        };
        apply();
        const sibs = items().filter(x => x !== item);
        for (const sib of sibs) {
          const r = sib.getBoundingClientRect();
          const mid = r.top + r.height / 2;
          const mine = item.getBoundingClientRect();
          let target = null;
          if (lastY < mid && mine.top < r.top && item.nextSibling !== sib) target = sib;
          if (lastY > mid && mine.bottom > r.bottom && sib.nextSibling !== item) target = sib.nextSibling;
          if (target !== null || (lastY > mid && mine.bottom > r.bottom && !sib.nextSibling)) {
            const beforeTop = item.offsetTop;
            listEl.insertBefore(item, target);
            startY += item.offsetTop - beforeTop; // compensate layout shift
            apply();
            break;
          }
        }
      };
      const up = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        handle.removeEventListener('pointercancel', up);
        item.classList.remove('drag-lift');
        item.style.transform = '';
        onReorder(items().map(x => Number(x.dataset.index)));
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
      handle.addEventListener('pointercancel', up);
    });
  });
}
/* Item 21: sliding underline under the active tab/chip in a container. */
function mountUnderline(container) {
  if (!container || container.querySelector('.tab-underline')) return;
  container.classList.add('tabbar');
  const bar = document.createElement('span');
  bar.className = 'tab-underline';
  bar.setAttribute('aria-hidden', 'true');
  container.appendChild(bar);
  const place = () => {
    const active = container.querySelector('.chip.active');
    if (!active || !container.isConnected) { bar.style.opacity = '0'; return; }
    bar.style.opacity = '1';
    bar.style.left = active.offsetLeft + 'px';
    bar.style.top = (active.offsetTop + active.offsetHeight + 3) + 'px';
    bar.style.width = active.offsetWidth + 'px';
  };
  container.addEventListener('click', () => setTimeout(place, 0));
  requestAnimationFrame(place);
  setTimeout(place, 350);
}

/* ---------------- UI/UX Tier 1 helpers ---------------- */
const reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
/* ---- Premium layer: vanilla ports of React Bits effects (rb* prefixed) ---- */
function rbHoverOK() {
  try { return matchMedia('(hover: hover) and (pointer: fine)').matches && !reducedMotion(); }
  catch (e) { return false; }
}
/* SpotlightCard / MagicBento cursor edge-light (desktop hover only) */
function rbSpotlight(root) {
  if (!rbHoverOK() || !root) return;
  root.querySelectorAll('.feature,.rb-subject,.continue-card').forEach(el => {
    el.addEventListener('pointermove', e => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100) + '%');
      el.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100) + '%');
    });
  });
}
/* CountUp: real numbers only, via existing animateCount */
function rbCountUps(root) {
  if (!root) return;
  const els = [...root.querySelectorAll('[data-rb-count]')];
  if (!els.length) return;
  const run = el => animateCount(el, Number(el.dataset.rbCount) || 0);
  if (reducedMotion() || !('IntersectionObserver' in window)) { els.forEach(run); return; }
  const io = new IntersectionObserver(es => es.forEach(en => {
    if (en.isIntersecting) { run(en.target); io.unobserve(en.target); }
  }), { threshold: 0.4 });
  els.forEach(el => io.observe(el));
}
/* RotatingText hero subjects */
function rbRotating(el, words) {
  if (!el || reducedMotion()) return;
  let i = 0, busy = false;
  const tick = () => {
    if (!el.isConnected) { clearInterval(timer); return; }
    if (busy || document.hidden) return;
    const b = el.querySelector('b'); if (!b) return;
    busy = true;
    b.classList.remove('rb-in'); b.classList.add('rb-out');
    setTimeout(() => {
      i = (i + 1) % words.length;
      b.textContent = words[i];
      b.classList.remove('rb-out'); b.classList.add('rb-in');
      setTimeout(() => { b.classList.remove('rb-in', 'rb-out'); busy = false; }, 500);
    }, 320);
    /* Safety: the word must never stay invisible if a timer is throttled. */
    setTimeout(() => { b.classList.remove('rb-in', 'rb-out'); busy = false; }, 1400);
  };
  const timer = setInterval(tick, 2400);
}
/* CardSwap flashcard demo (landing) */
function rbCardSwap(el) {
  if (!el) return;
  const cards = [
    ['Biology · GCSE', 'What does the mitochondria do?', 'Releases energy from glucose in respiration — the cell\'s power station.', '#dcfce7', '#147a39'],
    ['Business · BTEC', 'What does a Merit answer add?', 'Analysis: explain why, with evidence from the scenario — not just description.', '#fef3c7', '#92600a'],
    ['Psychology · A-level', 'Define conformity.', 'A change in behaviour or belief due to real or imagined group pressure.', '#ede9fe', '#5b4bc4'],
    ['Chemistry · GCSE', 'What is an exothermic reaction?', 'One that transfers energy to the surroundings — the temperature rises.', '#e0f2fe', '#0369a1']
  ];
  let order = cards.map((_, i) => i), timer = null;
  const draw = () => {
    el.innerHTML = order.map((ci, pos) => {
      const c = cards[ci];
      return `<div class="rb-fcard" style="z-index:${10 - pos};transform:translateY(${pos * 14}px) scale(${1 - pos * 0.045}) rotate(${pos * 1.6 - 1.6}deg);opacity:${pos > 2 ? 0 : 1}">
        <span class="rb-tag" style="background:${c[3]};color:${c[4]}">${c[0]}</span>
        <div class="rb-q">${c[1]}</div><div class="rb-a">${c[2]}</div>
        <div class="rb-foot"><span>Flashcard</span><span>${ci + 1} / ${cards.length}</span></div></div>`;
    }).join('');
  };
  const next = () => { order.push(order.shift()); draw(); };
  draw();
  el.onclick = next;
  el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); next(); } };
  if (!reducedMotion()) {
    timer = setInterval(() => { if (!el.isConnected) { clearInterval(timer); return; } next(); }, 3600);
    el.addEventListener('pointerenter', () => clearInterval(timer));
  }
}
/* ClickSpark: one-shot celebration burst (deck finished / quiz >=70% only) */
function rbClickSpark(anchorEl) {
  if (!anchorEl || reducedMotion()) return;
  const r = anchorEl.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + Math.min(r.height / 2, 90);
  for (let i = 0; i < 14; i++) {
    const sp = document.createElement('span');
    sp.className = 'rb-spark';
    const ang = (i / 14) * Math.PI * 2, dist = 70 + Math.random() * 70;
    sp.style.left = cx + 'px'; sp.style.top = cy + 'px';
    sp.style.setProperty('--dx', Math.cos(ang) * dist + 'px');
    sp.style.setProperty('--dy', Math.sin(ang) * dist - 30 + 'px');
    document.body.appendChild(sp);
    setTimeout(() => sp.remove(), 760);
  }
}
/* Show/hide password toggle (visual only; type=button, never submits) */
function rbPwToggle(input) {
  if (!input || !input.parentNode || input.dataset.rbPw) return;
  input.dataset.rbPw = '1';
  const wrap = document.createElement('span');
  wrap.className = 'rb-pw-wrap';
  input.parentNode.insertBefore(wrap, input);
  wrap.appendChild(input);
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'rb-pw-toggle';
  btn.setAttribute('aria-label', 'Show password'); btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>';
  btn.onclick = () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.setAttribute('aria-pressed', String(show));
    btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    input.focus();
  };
  wrap.appendChild(btn);
}
/* ElasticSlider preview wiring (landing demo; onboarding has its own) */
function rbElasticPreview(root) {
  const slider = root && root.querySelector('[data-rb-elastic]');
  if (!slider) return;
  const out = root.querySelector('[data-rb-elastic-out]');
  const paint = () => {
    const pct = ((slider.value - slider.min) / (slider.max - slider.min)) * 100;
    slider.style.setProperty('--fill', pct + '%');
    if (out) out.textContent = slider.value + ' minutes a day';
  };
  slider.addEventListener('input', paint); paint();
}


/* ===== Inner-app motion system (fix pass): nothing teleports =====
   Vanilla ports: AnimatedList stagger, Stack/FlipCard, Stepper,
   Counter, RubberSegment/PillNav glide, SwipeToast fuse. */
const RB_EASE='cubic-bezier(.32,.72,0,1)';
let rbNavDir='fade', rbLastPath=location.pathname, rbTransitioning=false, rbRenderQueued=false;
let rbPrevTab={}; // container key -> {left,top,width,height} for FLIP pill
function rbDepth(path){
  if(path==='/'||path==='') return 0;
  if(path.startsWith('/auth')) return 1;
  if(path==='/app') return 2;
  if(path.startsWith('/app/')) return 3;
  return 1;
}
function rbDirection(from,to){
  const appTab=p=>p==='/app'||/^\/app\/[^/]+$/.test(p);
  if(appTab(from)&&appTab(to)&&from!==to) return 'fade'; // tabs are peers
  const a=rbDepth(from),b=rbDepth(to);
  return b>a?'forward':b<a?'back':'fade';
}
/* Wrap a synchronous DOM swap in a view transition / WAAPI fallback.
   Re-entrancy safe: rapid taps queue only the latest render. */
function rbTransition(update,dir){
  if(reducedMotion()){ update(); rbEnhance(app); rbViewFX(); return; }
  if(rbTransitioning){ rbRenderQueued=true; rbQueuedUpdate=update; rbQueuedDir=dir; return; }
  const run=()=>{ update(); rbEnhance(app); rbViewFX(); };
  if(document.startViewTransition){
    rbTransitioning=true;
    document.documentElement.dataset.rbNav=dir||'fade';
    let vt;
    try{ vt=document.startViewTransition(run); }
    catch(e){ rbTransitioning=false; delete document.documentElement.dataset.rbNav; run(); return; }
    const done=()=>{ rbTransitioning=false; delete document.documentElement.dataset.rbNav;
      if(rbRenderQueued){ rbRenderQueued=false; const u=rbQueuedUpdate,d=rbQueuedDir;
        rbQueuedUpdate=null; if(u) rbTransition(u,d); } };
    if(vt&&vt.finished&&vt.finished.then) vt.finished.then(done,done); else done();
    if(vt&&vt.ready&&vt.ready.catch) vt.ready.catch(()=>{});
  }else{
    run();
    if(app.animate){
      const x=dir==='forward'?28:dir==='back'?-28:0;
      app.animate([{opacity:.35,transform:'translateX('+x+'px)'},{opacity:1,transform:'none'}],
        {duration:280,easing:RB_EASE});
    }
  }
}
let rbQueuedUpdate=null, rbQueuedDir='fade';
/* Stagger + bars + numbers + pills for newly inserted inner content */
function rbEnhance(root){
  if(!root||!root.querySelectorAll) return;
  const inner=root.querySelectorAll('.app-shell .main,.auth-shell');
  const scopes=inner.length?[...inner]:[];
  scopes.forEach(scope=>{
    if(reducedMotion()) return;
    const items=scope.querySelectorAll('.card:not(.rb-face),.row,.search-hit,.option,.stat,table tbody tr');
    let n=0;
    items.forEach(el=>{
      if(el.dataset.rbIn||el.closest('.skeleton')) return;
      el.dataset.rbIn='1';
      el.style.setProperty('--rb-delay',(Math.min(n++,8)*40)+'ms');
      el.classList.add('rb-stagger-in');
    });
  });
  /* progress bars: width% -> scaleX from previous value, never jump */
  root.querySelectorAll('.bar i').forEach(el=>{
    if(el.dataset.rbBar) return; el.dataset.rbBar='1';
    const pct=parseFloat(el.style.width)||0;
    el.style.width='100%'; el.style.transformOrigin='left center';
    el.style.transform='scaleX(0)';
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      el.style.transition=reducedMotion()?'none':'transform .55s '+RB_EASE;
      el.style.transform='scaleX('+(pct/100)+')';
    }));
  });
  root.querySelectorAll('[data-rb-num]').forEach(el=>{
    if(el.dataset.rbNumDone) return; el.dataset.rbNumDone='1';
    animateCount(el,Number(el.dataset.rbNum)||0,el.dataset.rbSuffix||'');
  });
  rbMountPills(root);
  if(typeof rbLibEnhance==='function') rbLibEnhance(root);
  if(typeof fxSessionContent==='function') fxSessionContent(root);
}
/* FLIP-gliding active pill for bottom nav + sidebar */
function rbMountPills(root){
  [['.bottom-nav','bottom'],['.side nav','side']].forEach(([sel,key])=>{
    const nav=root.querySelector?root.querySelector(sel):null;
    if(!nav||nav.dataset.rbPill) return;
    const active=nav.querySelector('a.active,button.active');
    if(!active) return;
    nav.dataset.rbPill='1'; nav.classList.add('rb-pill-nav');
    const pill=document.createElement('span');
    pill.className='rb-tab-pill'; pill.setAttribute('aria-hidden','true');
    nav.insertBefore(pill,nav.firstChild);
    const place=(animate)=>{
      const nr=nav.getBoundingClientRect(), ar=active.getBoundingClientRect();
      const target={left:ar.left-nr.left+nav.scrollLeft,top:ar.top-nr.top+nav.scrollTop,
        width:ar.width,height:ar.height};
      const prev=rbPrevTab[key];
      const from=(animate&&prev&&!reducedMotion())?prev:target;
      pill.style.width=target.width+'px'; pill.style.height=target.height+'px';
      pill.style.transform='translate('+from.left+'px,'+from.top+'px) scaleX('+(from.width/Math.max(1,target.width))+')';
      pill.style.transformOrigin='left center';
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        pill.style.transition=reducedMotion()?'none':'transform .32s '+RB_EASE;
        pill.style.transform='translate('+target.left+'px,'+target.top+'px) scaleX(1)';
      }));
      rbPrevTab[key]=target;
    };
    place(true);
    setTimeout(()=>place(false),380);
  });
}
/* Auto-enhance async inner content (catalog loads, lists) once inserted */
if(window.MutationObserver){
  let rbObsTimer=null;
  new MutationObserver(()=>{
    if(rbObsTimer) return;
    rbObsTimer=setTimeout(()=>{ rbObsTimer=null; rbEnhance(app); },30);
  }).observe(app,{childList:true,subtree:true});
}


/* ===== GSAP + Lenis premium layer (graceful: everything works without CDN) ===== */
let rbLenis=null, rbLenisTick=null, rbGsapReady=false;
function rbHasGsap(){ return typeof window!=='undefined' && !!window.gsap; }
function rbGsapInit(){
  if(rbGsapReady||!rbHasGsap()) return rbGsapReady;
  try{ if(window.ScrollTrigger) gsap.registerPlugin(ScrollTrigger); rbGsapReady=true; }catch(e){}
  return rbGsapReady;
}
function rbKillScrollFX(){
  if(rbHasGsap()&&window.ScrollTrigger){ try{ ScrollTrigger.getAll().forEach(s=>s.kill()); }catch(e){} }
  rbStopLenis();
}
function rbStopLenis(){
  if(rbLenis){ try{ rbLenis.destroy(); }catch(e){} rbLenis=null; }
  if(rbLenisTick&&rbHasGsap()){ try{ gsap.ticker.remove(rbLenisTick); }catch(e){} rbLenisTick=null; }
  document.documentElement.classList.remove('lenis','lenis-smooth');
}
function rbStartLenis(){
  /* Landing + desktop app hub pages. Never sessions/auth/onboarding,
     never touch (syncTouch off, fine-pointer + wide only inside app). */
  if(reducedMotion()||typeof window==='undefined'||!window.Lenis) return;
  const p=location.pathname.replace(/\/+$/,'')||'/';
  const session=['/app/study','/app/study/flip','/app/learn/unit','/app/learn/lesson',
    '/app/quizzes/test','/app/quizzes/match','/app/coursework/unit',
    '/app/decks/create','/app/decks/import','/app/onboarding'].includes(p);
  if(session||p.startsWith('/auth')) return;
  if(p.startsWith('/app')&&(!window.matchMedia||
    !window.matchMedia('(hover:hover) and (pointer:fine) and (min-width:900px)').matches)) return;
  if(p!=='/'&&!p.startsWith('/app')) return;
  rbStopLenis();
  try{
    rbLenis=new Lenis({ syncTouch:false, smoothWheel:true, lerp:.09 });
    if(rbGsapInit()&&window.ScrollTrigger){
      rbLenis.on('scroll',ScrollTrigger.update);
      rbLenisTick=t=>{ if(rbLenis) rbLenis.raf(t*1000); };
      gsap.ticker.add(rbLenisTick); gsap.ticker.lagSmoothing(0);
    }else{
      const raf=t=>{ if(rbLenis){ rbLenis.raf(t); requestAnimationFrame(raf); } };
      requestAnimationFrame(raf);
    }
  }catch(e){ rbLenis=null; }
}
/* Readiness / score ring: SVG stroke draw, GSAP or CSS fallback */
function rbSetRing(wrap,pct){
  if(!wrap) return;
  pct=Math.max(0,Math.min(100,Math.round(pct||0)));
  const circle=wrap.querySelector('.rb-ring-fg'), label=wrap.querySelector('.rb-ring-num');
  if(circle){
    const r=Number(circle.getAttribute('r'))||34, c=2*Math.PI*r;
    circle.style.strokeDasharray=String(c);
    const target=c*(1-pct/100);
    if(rbGsapInit()&&!reducedMotion()){
      gsap.fromTo(circle,{strokeDashoffset:c},{strokeDashoffset:target,duration:.9,ease:'power3.out',overwrite:true});
    }else{ circle.style.transition=reducedMotion()?'none':'stroke-dashoffset .8s '+RB_EASE;
      circle.style.strokeDashoffset=String(c);
      requestAnimationFrame(()=>{ circle.style.strokeDashoffset=String(target); }); }
  }
  if(label){ label.dataset.rbNum=pct; label.dataset.rbSuffix='%'; delete label.dataset.rbNumDone;
    animateCount(label,pct,'%'); }
}
function rbRingHTML(pct,label){
  return `<div class="rb-ring-wrap rb-uiarc-donut" data-rb-ring="${pct||0}" role="img" aria-label="${esc(label||'Progress')} ${pct||0} percent">
    <svg class="rb-ring" viewBox="0 0 84 84" aria-hidden="true">
      <circle class="rb-ring-bg" cx="42" cy="42" r="34"/>
      <circle class="rb-ring-fg" cx="42" cy="42" r="34"/>
    </svg><span class="rb-ring-num">0%</span></div>`;
}
function rbGsapStagger(scope,sel){
  if(!scope||reducedMotion()||!rbGsapInit()) return;
  const els=[...scope.querySelectorAll(sel)].slice(0,12);
  if(!els.length) return;
  gsap.from(els,{y:18,opacity:0,duration:.55,ease:'power3.out',stagger:.05,clearProps:'transform,opacity',overwrite:'auto'});
}
/* Interactive AI demo tabs (landing) */
function rbDemoTabs(root){
  const wrap=root.querySelector('[data-rb-demo]'); if(!wrap||wrap.dataset.rbDemoOn) return;
  wrap.dataset.rbDemoOn='1';
  const tabs=[...wrap.querySelectorAll('[role="tab"]')], panels=[...wrap.querySelectorAll('[role="tabpanel"]')];
  const show=i=>{
    tabs.forEach((tb,j)=>{ tb.classList.toggle('active',j===i); tb.setAttribute('aria-selected',j===i?'true':'false'); });
    panels.forEach((pn,j)=>{
      const on=j===i; pn.hidden=!on; pn.classList.toggle('active',on);
      if(on){
        pn.querySelectorAll('[data-rb-ring]').forEach(r=>rbSetRing(r,Number(r.dataset.rbRing)||0));
        pn.querySelectorAll('.rb-demo-check path').forEach(path=>{
          path.style.animation='none'; void path.getBoundingClientRect(); path.style.animation=''; });
        if(rbGsapInit()&&!reducedMotion())
          gsap.from(pn.children,{y:14,opacity:0,duration:.45,ease:'power3.out',stagger:.06,clearProps:'transform,opacity'});
        const type=pn.querySelector('[data-rb-type]');
        if(type&&!reducedMotion()){
          const full=type.dataset.rbType; type.textContent=''; let k=0;
          clearInterval(type._rbT);
          type._rbT=setInterval(()=>{ k+=2; type.textContent=full.slice(0,k);
            if(k>=full.length) clearInterval(type._rbT); },24);
        }else if(type){ type.textContent=type.dataset.rbType; }
      }
    });
  };
  tabs.forEach((tb,i)=>{ tb.addEventListener('click',()=>show(i)); });
  show(0);
}
/* FAQ smooth height (details stays semantic + no-JS safe) */
function rbFaqFX(root){
  root.querySelectorAll('details.rb-faq').forEach(d=>{
    if(d.dataset.rbFaqOn) return; d.dataset.rbFaqOn='1';
    const sum=d.querySelector('summary'); if(!sum) return;
    sum.addEventListener('click',e=>{
      if(reducedMotion()||!rbGsapInit()) return;
      e.preventDefault();
      const body=[...d.children].filter(c=>c!==sum);
      if(d.open){
        gsap.to(body,{height:0,opacity:0,duration:.28,ease:'power2.inOut',
          onComplete:()=>{ d.open=false; gsap.set(body,{clearProps:'height,opacity'}); }});
      }else{
        d.open=true;
        gsap.from(body,{height:0,opacity:0,duration:.38,ease:'power3.out',clearProps:'height,opacity'});
      }
    });
  });
}

/* ===== 10-library pattern ports (own vanilla code; no external code) =====
   MotionSites=hero depth/timing · HorizonX=liquid-glass chrome/motion-kit
   Libraries.dev=border-beam + thinking-orb · Bencho=physical micro-interactions
   BoardUI=dashboard tokens/stat cards · beUI=morphing icons/animated tabs+accordion
   Transitions.dev=t-* CSS transitions · UIArc=calm tokens/gliding groups/donut morph
   Kobra=Cmd-K search/toast swipe/streaming/morph icons · EvilCharts=designed SVG charts */
let rbLibCmdKBound=false;
function rbLibGlide(container){
  /* UIArc gliding button-group + beUI animated tabs: one pill slides under
     the active item (demo tabs, tutor mode, topic/subject chip filters). */
  if(!container||container.dataset.rbLibGlide) return;
  const items=()=>[...container.querySelectorAll(':scope > button, :scope > a')];
  if(items().length<2) return;
  container.dataset.rbLibGlide='1'; container.classList.add('rb-lib-glide-wrap');
  const pill=document.createElement('span'); pill.className='rb-lib-glide'; pill.setAttribute('aria-hidden','true');
  container.insertBefore(pill,container.firstChild);
  const place=()=>{
    const active=container.querySelector(':scope > .active, :scope > [aria-selected="true"]');
    if(!active||!container.isConnected){ pill.style.opacity='0'; return; }
    pill.style.opacity='1';
    pill.style.width=active.offsetWidth+'px'; pill.style.height=active.offsetHeight+'px';
    pill.style.transform='translate('+active.offsetLeft+'px,'+active.offsetTop+'px)';
  };
  container.addEventListener('click',()=>requestAnimationFrame(()=>setTimeout(place,0)));
  requestAnimationFrame(place); setTimeout(place,350);
  if(window.ResizeObserver) new ResizeObserver(place).observe(container);
}
function rbLibHeroParallax(root){
  /* MotionSites: layered depth — aurora (back) > mascot > flashcard (front),
     desktop pointer only, transform-only, exact small travel. */
  const hero=root.querySelector?root.querySelector('.rb-motionsites-hero'):null;
  if(!hero||hero.dataset.rbLibHero||!rbHoverOK()) return;
  hero.dataset.rbLibHero='1';
  hero.addEventListener('pointermove',e=>{
    const r=hero.getBoundingClientRect();
    const x=(e.clientX-r.left)/r.width-.5, y=(e.clientY-r.top)/r.height-.5;
    hero.style.setProperty('--rb-hero-x',(x*14).toFixed(1)+'px');
    hero.style.setProperty('--rb-hero-y',(y*10).toFixed(1)+'px');
    hero.style.setProperty('--rb-hero-x2',(x*-8).toFixed(1)+'px');
  });
  hero.addEventListener('pointerleave',()=>{
    hero.style.setProperty('--rb-hero-x','0px'); hero.style.setProperty('--rb-hero-y','0px');
    hero.style.setProperty('--rb-hero-x2','0px');
  });
}
function rbLibStreamHTML(el,html){
  /* Kobra streaming text: words fade in throttled; structure/links kept.
     Reduced motion / long answers render instantly and fully. */
  el.innerHTML=html;
  if(reducedMotion()) return;
  const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
  const nodes=[]; let total=0;
  while(walker.nextNode()){ const n=walker.currentNode;
    if(n.parentElement&&n.parentElement.closest('.se-cites,.badge')) continue;
    const words=n.textContent.split(/(\s+)/).filter(Boolean);
    total+=words.length; nodes.push([n,words]); }
  if(total>420) return;
  let i=0;
  nodes.forEach(([n,words])=>{
    const frag=document.createDocumentFragment();
    words.forEach(w=>{
      if(/^\s+$/.test(w)){ frag.appendChild(document.createTextNode(w)); return; }
      const sp=document.createElement('span'); sp.className='rb-stream-word';
      sp.style.animationDelay=Math.min(900,(i++)*14)+'ms'; sp.textContent=w;
      frag.appendChild(sp);
    });
    n.replaceWith(frag);
  });
}
function rbLibFling(cardEl,dir){
  /* Bencho fling-out on grade (WAAPI, interruptible, transform only). */
  if(!cardEl||reducedMotion()||!cardEl.animate){ if(cardEl) cardEl.style.transform=''; return; }
  cardEl.animate([
    {transform:cardEl.style.transform||'none',opacity:1},
    {transform:'translateX('+(dir*130)+'%) rotate('+(dir*10)+'deg)',opacity:.15}
  ],{duration:190,easing:'cubic-bezier(.32,.72,0,1)',fill:'forwards'});
}
function rbLibSpringBack(cardEl,dx){
  /* Bencho spring physics: overshoot settle back to rest. */
  if(!cardEl) return;
  const from=cardEl.style.transform; cardEl.style.transform='';
  if(reducedMotion()||!cardEl.animate||!dx) return;
  cardEl.animate([
    {transform:from},
    {transform:'translateX('+(-dx*.12)+'px) rotate('+(-dx/140)+'deg)',offset:.55},
    {transform:'translateX('+(dx*.04)+'px)',offset:.78},
    {transform:'none'}
  ],{duration:380,easing:'cubic-bezier(.34,1.4,.64,1)'});
}
function rbLibEnhance(root){
  if(!root||!root.querySelectorAll) return;
  /* HorizonX liquid-glass chrome + Kobra morphing nav icons */
  root.querySelectorAll('.nav,.bottom-nav,.side,.app-top,.search-results,.more-sheet')
    .forEach(el=>el.classList.add('rb-liquid-glass'));
  root.querySelectorAll('.bottom-nav a span,.bottom-nav button span,.side nav a span')
    .forEach(el=>el.classList.add('rb-morph-icon'));
  /* Libraries.dev border-beam: exactly ONE key card per view */
  const beam=root.querySelector('.rb-demo')||root.querySelector('.continue-card');
  if(beam&&!root.querySelector('.rb-border-beam')) beam.classList.add('rb-border-beam');
  /* BoardUI stat/chart cards + EvilCharts */
  root.querySelectorAll('.stat,.rb-dash-progress,.rb-progress-card')
    .forEach(el=>el.classList.add('rb-board-card'));
  /* UIArc/beUI gliding groups */
  root.querySelectorAll('.rb-demo-tabs,.chips').forEach(rbLibGlide);
  rbLibHeroParallax(root);
  /* Kobra command-menu search: Cmd/Ctrl-K opens course search */
  if(!rbLibCmdKBound){
    rbLibCmdKBound=true;
    document.addEventListener('keydown',e=>{
      if(!(e.metaKey||e.ctrlKey)||e.key.toLowerCase()!=='k') return;
      const btn=document.querySelector('#search-toggle'), box=document.querySelector('#search-box'),
            input=document.querySelector('#search-input');
      if(!btn||!box||!input) return; /* landing/auth: leave browser shortcut alone */
      e.preventDefault();
      if(!box.classList.contains('open')) btn.click(); else input.focus();
      box.classList.add('rb-command-menu');
    });
  }
}

/* Landing: GSAP hero timeline + ScrollTrigger reveals/parallax + Lenis */
function rbLandingFX(){
  rbDemoTabs(app); rbFaqFX(app); rbLibEnhance(app);
  app.querySelectorAll('[data-rb-ring]').forEach(r=>rbSetRing(r,Number(r.dataset.rbRing)||0));
  if(reducedMotion()) return;
  rbStartLenis();
  if(!rbGsapInit()) return;
  const tl=gsap.timeline({defaults:{ease:'expo.out'},onComplete:()=>gsap.set('.hero .pill,.hero .rb-rot-line,.hero .sub,.hero-ctas .btn,.hero .ticks span,.rb-swap',{clearProps:'transform,opacity'})});
  tl.from('.hero .pill',{y:16,opacity:0,duration:.7})
    .from('.hero .rb-rot-line',{y:18,opacity:0,duration:.7},'-=.45')
    .from('.hero .sub',{y:18,opacity:0,duration:.7},'-=.5')
    .from('.hero-ctas .btn',{y:16,opacity:0,duration:.6,stagger:.08},'-=.45')
    .from('.hero .ticks span',{y:10,opacity:0,duration:.5,stagger:.06},'-=.4')
    .from('.mascot-zone img',{y:26,opacity:0,scale:.96,duration:.9},'-=.7')
    .from('.rb-swap',{y:30,opacity:0,duration:.8},'-=.65');
  setTimeout(()=>{document.querySelectorAll('.hero-ctas .btn,.hero .sub,.hero .pill,.hero .rb-rot-line').forEach(el=>{el.style.opacity='';el.style.transform='';});},2500);
  gsap.to('.mascot-zone img',{y:-10,duration:2.6,ease:'sine.inOut',yoyo:true,repeat:-1});
  if(window.ScrollTrigger){
    gsap.to('.mascot-zone',{y:-36,ease:'none',
      scrollTrigger:{trigger:'.hero',start:'top top',end:'bottom top',scrub:.6}});
    app.querySelectorAll('.block').forEach(sec=>{
      const cards=sec.querySelectorAll('.card,.rb-subject,.rb-step,.rb-stat,.rb-demo-panel,.rb-progress-card');
      if(cards.length) gsap.from(cards,{y:28,opacity:0,duration:.7,ease:'power3.out',stagger:.07,
        clearProps:'transform,opacity',
        scrollTrigger:{trigger:sec,start:'top 82%',once:true}});
      const h=sec.querySelector('h2');
      if(h) gsap.from(h,{y:20,opacity:0,filter:'blur(6px)',duration:.7,ease:'power3.out',
        clearProps:'transform,opacity,filter',
        scrollTrigger:{trigger:sec,start:'top 85%',once:true}});
    });
    ScrollTrigger.refresh();
  }
}
/* ===== Inside-app colour + motion (GSAP timelines, own-code React Bits
   patterns: BlurText, SpotlightCard, AnimatedList, Counter, SpringCheck).
   Progressive enhancement: initial states set by GSAP only, so content
   is fully visible if the CDN fails. Reduced motion = instant. ===== */
const FX_HUES=[150,190,230,265,310,20,45,95];
function fxHueAssign(root){
  if(!root||!root.querySelectorAll) return;
  root.querySelectorAll('.unit-row,.se-path-row,.mode-card').forEach((el,i)=>{
    if(!el.style.getPropertyValue('--hue'))
      el.style.setProperty('--hue',String(FX_HUES[i%FX_HUES.length]));
  });
}
function fxConfetti(card){
  if(!card||reducedMotion()||!rbGsapInit()) return;
  const colours=['#22c55e','#14b8a6','#38bdf8','#8b5cf6','#ec4899','#f59e0b'];
  for(let i=0;i<42;i++){
    const p=document.createElement('span');
    p.className='fx-confetti'; p.setAttribute('aria-hidden','true');
    p.style.left=(4+Math.random()*92)+'%';
    p.style.background=colours[i%colours.length];
    card.appendChild(p);
    gsap.to(p,{y:card.offsetHeight+40,x:(Math.random()-.5)*130,
      rotation:(Math.random()-.5)*560,opacity:0,
      duration:1.15+Math.random()*.8,delay:Math.random()*.25,ease:'power1.in',
      onComplete:()=>p.remove()});
  }
}
function fxXpFloat(card,xp){
  if(!card||!xp||reducedMotion()||!rbGsapInit()) return;
  const el=document.createElement('span');
  el.className='fx-xp-float'; el.textContent='+'+xp+' XP';
  el.setAttribute('aria-hidden','true'); card.appendChild(el);
  gsap.fromTo(el,{y:8,opacity:0,scale:.8},{y:-34,opacity:1,scale:1.12,duration:.5,ease:'back.out(2)'});
  gsap.to(el,{opacity:0,y:-52,delay:.75,duration:.4,onComplete:()=>el.remove()});
}
/* Animate newly-inserted session content (called from rbEnhance, which
   the MutationObserver already runs on every DOM swap). */
function fxSessionContent(root){
  if(!root||!root.querySelectorAll) return;
  fxHueAssign(root);
  /* verdict pop + XP float + wrong shake */
  root.querySelectorAll('.se-verdict:not([data-fx])').forEach(v=>{
    v.dataset.fx='1';
    const card=v.closest('.se-round,.card');
    const m=v.textContent.match(/\+(\d+)\s*XP/);
    if(v.classList.contains('rb-feedback-ok')) fxXpFloat(card,m?Number(m[1]):0);
    if(reducedMotion()||!rbGsapInit()) return;
    gsap.from(v,{y:10,opacity:0,scale:.97,duration:.32,ease:'back.out(1.8)',clearProps:'transform,opacity'});
    if(v.classList.contains('rb-feedback-no')&&card)
      gsap.fromTo(card,{x:0},{x:-5,duration:.05,repeat:5,yoyo:true,clearProps:'x'});
  });
  if(reducedMotion()||!rbGsapInit()) return;
  /* question / lesson / complete cards */
  root.querySelectorAll('.se-round:not([data-fx]),.lesson-card:not([data-fx]),.se-complete:not([data-fx])')
  .forEach(card=>{
    card.dataset.fx='1';
    const prompt=card.querySelector('.se-prompt,.se-lesson-text,h2');
    const opts=card.querySelectorAll('.se-option,.se-match-grid .option,.se-pills .btn');
    const tl=gsap.timeline({defaults:{ease:'power3.out'}});
    tl.from(card,{y:22,opacity:0,scale:.985,duration:.38,clearProps:'transform,opacity'});
    if(prompt) tl.from(prompt,{y:14,opacity:0,filter:'blur(6px)',duration:.34,
      clearProps:'transform,opacity,filter'},'-=.22');
    if(opts.length) tl.from(opts,{y:14,opacity:0,duration:.3,stagger:.045,
      clearProps:'transform,opacity'},'-=.2');
    const tag=card.querySelector('.badge.red,.badge.amber');
    if(tag) tag.classList.add('fx-tag-pop');
    if(card.classList.contains('se-complete')) fxConfetti(card);
  });
  /* tutor bubbles + chips, criteria rows, preview rows */
  root.querySelectorAll('.msg:not([data-fx])').forEach(m=>{
    m.dataset.fx='1';
    gsap.from(m,{y:12,opacity:0,scale:.98,duration:.3,ease:'power3.out',clearProps:'transform,opacity'});
  });
  const chips=[...root.querySelectorAll('.se-follow-chips .chip:not([data-fx]),.se-cites .badge:not([data-fx])')];
  if(chips.length){ chips.forEach(c=>c.dataset.fx='1');
    gsap.from(chips,{y:8,opacity:0,scale:.9,duration:.28,stagger:.05,ease:'back.out(2)',clearProps:'transform,opacity'}); }
  const crit=[...root.querySelectorAll('.crit-row:not([data-fx])')].slice(0,16);
  if(crit.length){ crit.forEach(c=>c.dataset.fx='1');
    gsap.from(crit,{x:-14,opacity:0,duration:.32,stagger:.03,ease:'power3.out',clearProps:'transform,opacity'}); }
  /* match timer urgency + test timer */
  root.querySelectorAll('[id*="timer"],[class*="timer"]').forEach(t=>{
    const secs=parseFloat(t.textContent);
    if(!isNaN(secs)&&secs>0&&secs<=10) t.classList.add('fx-timer-urgent');
  });
}
/* Dashboard spotlight + tilt (desktop pointer only) */
function fxSpotlight(root){
  const card=root.querySelector?root.querySelector('.continue-card'):null;
  if(!card||card.dataset.fxSpot||reducedMotion()||card.classList.contains('rb-border-beam')) return; /* Libraries.dev: never two effects on one element */
  if(!window.matchMedia||!window.matchMedia('(hover:hover) and (pointer:fine)').matches) return;
  card.dataset.fxSpot='1';
  card.addEventListener('pointermove',e=>{
    const r=card.getBoundingClientRect();
    card.style.setProperty('--mx',((e.clientX-r.left)/r.width*100)+'%');
    card.style.setProperty('--my',((e.clientY-r.top)/r.height*100)+'%');
    if(rbGsapInit()) gsap.to(card,{rotateX:-((e.clientY-r.top)/r.height-.5)*2.4,
      rotateY:((e.clientX-r.left)/r.width-.5)*2.4,transformPerspective:900,duration:.4,ease:'power2.out'});
  });
  card.addEventListener('pointerleave',()=>{
    if(rbGsapInit()) gsap.to(card,{rotateX:0,rotateY:0,duration:.5,ease:'power3.out',clearProps:'transform'});
  });
}
/* Per-view FX after every render */
function rbViewFX(){
  const path=location.pathname.replace(/\/+$/,'')||'/';
  if(path!=='/') rbKillScrollFX();
  if(path==='/'){ rbLandingFX(); return; }
  fxHueAssign(app);
  app.querySelectorAll('[data-rb-ring]').forEach(r=>rbSetRing(r,Number(r.dataset.rbRing)||0));
  if(path==='/auth'){ if(!reducedMotion()) rbGsapStagger(app,'.auth-inner > *'); return; }
  if(!path.startsWith('/app')) return;
  /* greeting gradient + streak flame (dashboard) */
  const h1=app.querySelector('.main h1');
  if(h1&&path==='/app'&&!h1.dataset.fxGrad){
    h1.dataset.fxGrad='1';
    h1.innerHTML=h1.innerHTML.replace(/^(Hey,\s*)(.+)$/,'$1<span class="fx-grad-text">$2</span>');
  }
  app.querySelectorAll('.stat .lbl').forEach(l=>{
    if(/Day streak/.test(l.textContent)&&!l.dataset.fxFlame){
      l.dataset.fxFlame='1'; l.innerHTML='<span class="fx-flame" aria-hidden="true">🔥</span> '+l.innerHTML; }
  });
  fxSpotlight(app);
  fxSessionContent(app);
  if(reducedMotion()) return;
  rbStartLenis();
  if(!rbGsapInit()) return;
  /* page timeline: header blur-rise, then cards/rows stagger */
  const main=app.querySelector('.main');
  if(main){
    const tl=gsap.timeline({defaults:{ease:'power3.out'}});
    const head=main.querySelectorAll(':scope > h1,:scope > .lede,:scope > .screen-head,:scope > .small');
    if(head.length) tl.from(head,{y:18,opacity:0,filter:'blur(6px)',duration:.4,stagger:.06,
      clearProps:'transform,opacity,filter'});
    const blocks=[...main.querySelectorAll(':scope > .card,:scope > .stats,:scope > .grid2,:scope > .mode-grid,:scope > .unit-list,:scope > .btn-row,:scope > p.mt')]
      .filter(el=>!el.classList.contains('se-round')&&!el.classList.contains('se-complete'));
    if(blocks.length) tl.from(blocks.slice(0,10),{y:24,opacity:0,scale:.99,duration:.42,stagger:.06,
      clearProps:'transform,opacity'},'-=.25');
    const rows=main.querySelectorAll('.unit-row,.mode-card,.se-path-row');
    if(rows.length) tl.from([...rows].slice(0,12),{x:-16,opacity:0,duration:.36,stagger:.04,
      clearProps:'transform,opacity'},'-=.3');
  }
  const rects=app.querySelectorAll('.main svg rect:not(.rb-evil-bar)'); /* EvilCharts bars animate via CSS */
  if(rects.length) gsap.from(rects,{scaleY:0,transformOrigin:'50% 100%',duration:.6,ease:'power3.out',stagger:.05,clearProps:'transform'});
  const dots=app.querySelectorAll('.rb-week-dot.on');
  if(dots.length) gsap.from(dots,{scale:0,duration:.4,ease:'back.out(2)',stagger:.05,clearProps:'transform'});
  /* rings below the fold draw in on scroll */
  if(window.ScrollTrigger){
    app.querySelectorAll('[data-rb-ring]').forEach(r=>{
      const rect=r.getBoundingClientRect();
      if(rect.top>window.innerHeight){
        ScrollTrigger.create({trigger:r,start:'top 88%',once:true,
          onEnter:()=>rbSetRing(r,Number(r.dataset.rbRing)||0)});
      }
    });
    ScrollTrigger.refresh();
  }
}

/* Skeleton handoff: grey shapes matching content, never a bare text card. */
function skeletonHTML(rows) {
  const n = rows || 3;
  return '<div class="skeleton t-skeleton" role="status" aria-label="Loading">' +
    '<div class="sk sk-title"></div>' +
    Array.from({ length: n }, () => '<div class="sk sk-row"></div>').join('') + '</div>';
}
/* Button-to-progress + drawn tick (item 8). */
function btnBusy(btn, label) {
  if (!btn) return;
  btn.disabled = true; btn.dataset.label = btn.innerHTML;
  btn.classList.add('t-text-swap'); btn.innerHTML = '<span class="spinner" aria-hidden="true"></span>' + esc(label || 'Working…');
}
function btnDone(btn, label) {
  if (!btn) return;
  btn.innerHTML = '<svg class="tick-draw" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5"/></svg>' + esc(label || 'Done');
  setTimeout(() => { if (btn.isConnected) { btn.disabled = false; if (btn.dataset.label) btn.innerHTML = btn.dataset.label; } }, 1400);
}
function btnReset(btn) {
  if (!btn) return;
  btn.disabled = false;
  if (btn.dataset.label) btn.innerHTML = btn.dataset.label;
}
/* Number odometer (item 9): counts from last shown value to new value. */
function animateCount(el, to, suffix) {
  if (!el) return;
  suffix = suffix || '';
  const key = 'reviseai_count_' + (el.dataset.countKey || '');
  let from = 0;
  try { from = Number(sessionStorage.getItem(key)) || 0; } catch (e) {}
  try { sessionStorage.setItem(key, String(to)); } catch (e) {}
  el.classList.add('t-number-pop');
  if (reducedMotion() || from === to) { el.textContent = to + suffix; return; }
  const t0 = performance.now(), dur = 400;
  const step = now => {
    const k = Math.min(1, (now - t0) / dur);
    el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))) + suffix;
    if (k < 1 && el.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
/* Continue where you left off + smart-default prefs (items 1, 6). */
function trackActivity(d, type, label, path, meta) {
  ensureData(d);
  d.lastActivity = { type, label, path, at: new Date().toISOString(), meta: meta || {} };
  saveData(d);
}
function setPref(d, key, val) { ensureData(d); d.prefs[key] = val; saveData(d); }

/* ---------------- logo + mascot (original artwork, embedded in assets.js) ---------------- */
const ASSETS = window.REVISEAI_ASSETS || {};
const icon = paths => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const ICONS = {
  sparkle: icon('<path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>'),
  target: icon('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>'),
  trophy: icon('<path d="M8 21h8M12 17v4M7 4h10v6a5 5 0 0 1-10 0z"/><path d="M7 6H4a2 2 0 0 0 2 4h1M17 6h3a2 2 0 0 1-2 4h-1"/>'),
  brain: icon('<path d="M9.5 4A3.5 3.5 0 0 0 6 7.5c-1.7.6-2.5 2-2.5 3.5 0 .5.1 1 .4 1.4C3.4 13 3 14 3 15a3.5 3.5 0 0 0 3.5 3.5c.4 1.4 1.7 2.5 3.5 2.5V4z"/><path d="M14.5 4A3.5 3.5 0 0 1 18 7.5c1.7.6 2.5 2 2.5 3.5 0 .5-.1 1-.4 1.4.5.6.9 1.6.9 2.6a3.5 3.5 0 0 1-3.5 3.5c-.4 1.4-1.7 2.5-3.5 2.5V4z"/>'),
  layers: icon('<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>'),
  book: icon('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a2 2 0 0 0-2-2H6.5A2.5 2.5 0 0 0 4 4.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>'),
  openBook: icon('<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>'),
  gradCap: icon('<path d="M22 10L12 5 2 10l10 5 10-5z"/><path d="M6 12.5V16c0 1.7 2.7 3 6 3s6-1.3 6-3v-3.5"/><path d="M22 10v6"/>'),
  arrowRight: icon('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  arrowLeft: icon('<path d="M19 12H5M11 18l-6-6 6-6"/>'),
  check: icon('<path d="M20 6L9 17l-5-5"/>')
};
const logo = () => `<a class="logo" href="/" data-link><img src="${ASSETS.logo}" alt=""><span>Revise<span class="ai">AI</span></span></a>`;

/* ---------------- storage / demo accounts ---------------- */
const store = {
  get(k, fallback) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
/* Demo only: a non-cryptographic hash so passwords are not kept in plain text.
   Production replaces this whole layer with Supabase Auth (see README). */
function demoHash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return 'h' + h.toString(36);
}
const Backend = window.ReviseAIBackend || null;
const backendOn = () => !!(Backend && Backend.enabled());
function syncStatusLabel() {
  if (!backendOn()) return 'Saved on this device only (demo mode)';
  const st = Backend.syncStatus ? Backend.syncStatus() : { state: 'idle' };
  const when = st.lastSyncAt ? ' · last synced ' +
    new Date(st.lastSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
  if (st.state === 'saving') return 'Saving to your account…';
  if (st.state === 'saved') return '✓ Saved to your account' + when;
  if (st.state === 'offline') return 'Offline — changes saved on this device, will sync when you reconnect';
  if (st.state === 'error') return 'Sync problem — changes are safe on this device and will retry';
  return '✓ Signed in — your progress saves to your account automatically';
}
const users = () => store.get('reviseai_users', {});
const session = () => store.get('reviseai_session', null);
function currentUser() {
  const s = session();
  let u = s ? (users()[s.email] || null) : null;
  if (!u && backendOn() && Backend.user && Backend.user()) {
    /* Real Supabase session exists but the local mirror was lost:
       rebuild it instead of bouncing the student to /auth. */
    if (Backend.ensureMirror) Backend.ensureMirror();
    const s2 = session();
    u = s2 ? (users()[s2.email] || null) : null;
  }
  return u;
}

/* Brand-new accounts start completely empty: no preset XP, streak,
   activity, weak topics or starter deck. Everything on the dashboard
   is earned by the student. */
function emptyState() {
  return {
    xp: 0, streak: 0, lastActive: null,
    activity: [0, 0, 0, 0, 0, 0, 0],
    weakTopics: [],
    exams: [], quizScores: [], lessonsDone: [], subtopicsDone: [],
    course: null, courses: [], friends: [],
    outcomes: {}, criteriaTicks: {},
    streakInfo: { freezes: 0, lastStudy: null, prevStreak: 0, repairFor: null, freezeAwarded: [] },
    decks: [], onboarding: null, lastActivity: null, prefs: {},
    starred: {}, studySettings: null, dailyQuest: null, matchBest: {}, lessonProgress: {},
    reminders: null, diagnostic: null,
    keys: 8, coins: 0, archivedDecks: [], liveRoom: null
  };
}
function data() {
  const u = currentUser(); if (!u) return ensureData(emptyState());
  return ensureData(store.get('reviseai_data_' + u.email, null) || emptyState());
}
function saveData(d) {
  const u = currentUser(); if (!u) return;
  store.set('reviseai_data_' + u.email, d); // local cache first (offline-safe)
  if (backendOn()) Backend.scheduleSync(() => data(), u.name);
}
/* After Supabase login/boot: remote state wins if it exists, otherwise
   upload whatever is in the local cache (empty new account or demo progress). */
async function syncDown() {
  const u = currentUser(); if (!u || !backendOn()) return;
  try {
    const remote = await Backend.loadRemoteState();
    if (remote && remote.state && Object.keys(remote.state).length) {
      const merged = Object.assign(emptyState(), remote.state);
      if (remote.profile) {
        if (typeof remote.profile.xp === 'number') merged.xp = remote.profile.xp;
        if (typeof remote.profile.streak === 'number') merged.streak = remote.profile.streak;
        if (remote.profile.selected_course) merged.course = remote.profile.selected_course;
      }
      store.set('reviseai_data_' + u.email, merged);
    } else {
      await Backend.pushState(data(), u.name);
    }
  } catch (e) {
    /* Keep the local cache usable offline, but do not pretend the account synced. */
    if (Backend.syncStatus && Backend.syncStatus().state !== 'error') {
      /* loadRemoteState already records HTTP failures; network errors land here. */
    }
  }
}
function addXP(d, n) { ensureData(d); d.xp += n; d.coins = (d.coins||0) + Math.max(1, Math.ceil(n/2)); d.activity[6] += n; touchStreak(d); }


/* ---------------- ReviseAI content backend (data/ built by tools/build-data.py) ---------------- */
const _jsonCache = new Map();
function fetchJSON(path) {
  if (!_jsonCache.has(path)) {
    _jsonCache.set(path, fetch('/' + path).then(r => {
      if (!r.ok) throw new Error(path + ' returned ' + r.status);
      return r.json();
    }).catch(e => { _jsonCache.delete(path); throw e; }));
  }
  return _jsonCache.get(path);
}
const loadCatalog = () => fetchJSON('data/catalog.json').then(j => j.courses.filter(c => c.offered));
const courseKey = c => c.level + '|' + c.board + '|' + c.slug;
function currentCourse(d, catalog) {
  const found = catalog.find(c => d.course && courseKey(c) === courseKey(d.course));
  const course = found || catalog.find(c => c.level === 'BTEC' && c.slug === 'business') || catalog[0];
  d.course = { level: course.level, board: course.board, slug: course.slug };
  return course;
}
const courseLabel = c => c.level + ' ' + c.subject + ' · ' + c.boardLabel + (c.specCode ? ' (' + c.specCode + ')' : '');
function overlayInner(overlay) {
  return overlay && overlay.overlay && typeof overlay.overlay === 'object' ? overlay.overlay : null;
}
function overlayPracticals(overlay) {
  const inner = overlayInner(overlay);
  const raw = inner && inner.required_practicals;
  if (!raw) return null;
  const list = Array.isArray(raw) ? raw : [raw];
  const practicals = list.map(item => {
    if (item && typeof item === 'object') {
      return { name: String(item.name || item.title || '').trim(),
               detail: String(item.detail || item.description || '').trim() };
    }
    const text = String(item || '').trim();
    return text ? { name: text, detail: '' } : null;
  }).filter(p => p && p.name);
  return practicals.length ? practicals : null;
}
function applyOverlayToCore(core, overlay) {
  if (!core) return core;
  const practicals = overlayPracticals(overlay);
  if (!practicals) return core;
  return Object.assign({}, core, { practicals });
}
function loadCourseData(course) {
  return Promise.all([
    fetchJSON(course.dataPath),
    course.overlayPath ? fetchJSON(course.overlayPath) : Promise.resolve(null)
  ]).then(([core, overlay]) => ({ core: applyOverlayToCore(core, overlay), overlay }));
}
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const loadingHTML = what => `<div class="card" aria-label="Loading ${esc(what)}">${skeletonHTML(3)}</div>`;
const errorHTML = what => `<div class="card empty">Could not load ${esc(what)}. Check your connection and refresh the page.</div>`;

/* Level -> Board -> Subject picker, only offered courses. Persists d.course. */
function mountCoursePicker(el, d, onChange) {
  el.innerHTML = loadingHTML('subjects');
  loadCatalog().then(catalog => {
    let course = currentCourse(d, catalog);
    let sheetOpen = false; // item 16: picker becomes a bottom sheet on phones
    function draw() {
      const levels = [...new Set(catalog.map(c => c.level))];
      const boards = [...new Map(catalog.filter(c => c.level === course.level)
        .map(c => [c.board, c.boardLabel])).entries()];
      const subjects = catalog.filter(c => c.level === course.level && c.board === course.board);
      el.innerHTML = `<div class="card picker-card ${sheetOpen ? 'sheet-open' : ''}">
        <div class="sheet-handle" aria-hidden="true"></div>
        <h2>Your subject</h2>
        <p class="picker-summary small">${esc(courseLabel(course))}</p>
        <p class="picker-open-row"><button type="button" class="btn btn-ghost btn-sm" data-picker-open>Change subject</button></p>
        <div class="picker-fields">
        <label>Level</label><select data-cp="level">${levels.map(l =>
          `<option ${l === course.level ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <label>Exam board</label><select data-cp="board">${boards.map(([b, label]) =>
          `<option value="${b}" ${b === course.board ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>
        <label>Subject</label><select data-cp="subject">${subjects.map(c =>
          `<option value="${c.slug}" ${c.slug === course.slug ? 'selected' : ''}>${esc(c.subject)}${c.specCode ? ' (' + esc(c.specCode) + ')' : ''}</option>`).join('')}</select>
        <p class="small mt">${course.counts.flashcards} flashcards · ${course.counts.questions} questions ·
          ${course.counts.subtopics} lesson topics · ${course.counts.glossary} glossary terms</p>
        ${suiteNote(course)}
        <div id="picker-overlay">${course.overlayPath ? '<p class="small mt">Loading exam-board details…</p>' : ''}</div>
        <p class="picker-close-row mt"><button type="button" class="btn btn-green btn-sm" data-picker-close>Done</button></p>
        </div></div>`;
      const overlaySlot = el.querySelector('#picker-overlay');
      if (overlaySlot && course.overlayPath) {
        fetchJSON(course.overlayPath).then(ov => {
          const slot = el.querySelector('#picker-overlay');
          if (!slot) return;
          slot.outerHTML = overlayHTML(course, ov) || '';
        }).catch(() => {
          const slot = el.querySelector('#picker-overlay');
          if (slot) slot.innerHTML = '<p class="small mt">Could not load this board\'s specification details.</p>';
        });
      }
      const card = el.querySelector('.picker-card');
      const openBtn = el.querySelector('[data-picker-open]');
      if (openBtn) openBtn.onclick = () => {
        sheetOpen = true;
        /* item 20: grow from the tapped button */
        const r = openBtn.getBoundingClientRect();
        card.style.transformOrigin = (r.left + r.width / 2) + 'px ' + (window.innerHeight - r.top) + 'px';
        draw();
      };
      const closeBtn = el.querySelector('[data-picker-close]');
      if (closeBtn) closeBtn.onclick = () => { sheetOpen = false; draw(); };
      if (sheetOpen && card) attachSheetDrag(card, () => { sheetOpen = false; draw(); });
      el.querySelectorAll('[data-cp]').forEach(sel => sel.onchange = () => {
        const level = el.querySelector('[data-cp="level"]').value;
        let board = el.querySelector('[data-cp="board"]').value;
        let slug = el.querySelector('[data-cp="subject"]').value;
        if (sel.dataset.cp === 'level' || !catalog.some(c => c.level === level && c.board === board)) {
          board = catalog.find(c => c.level === level).board;
        }
        if (sel.dataset.cp !== 'subject' ||
            !catalog.some(c => c.level === level && c.board === board && c.slug === slug)) {
          slug = catalog.find(c => c.level === level && c.board === board).slug;
        }
        course = catalog.find(c => c.level === level && c.board === board && c.slug === slug);
        d.course = { level, board, slug };
        saveData(d); draw(); onChange(course);
      });
    }
    draw(); onChange(course);
  }).catch(() => { el.innerHTML = errorHTML('the subject list'); });
}
function overlayHTML(course, overlay) {
  const o = overlayInner(overlay);
  if (!o) return '';
  const pretty = k => k.replace(/_/g, ' ').replace(/\b\w/g, ch => ch.toUpperCase())
    .replace(/\bAo\b/g, 'AO');
  const linkify = s => esc(s).replace(/https?:\/\/[^\s<]+/g, url =>
    `<a href="${url}" target="_blank" rel="noopener">${url}</a>`);
  const cleanLine = line => {
    const raw = String(line || '').trim();
    const m = raw.match(/^(paper|route|code|topics|content|duration|marks|weighting|tiers|sections|question_types|spec_code|qualification_number|qualification|size|glh|structure)\s*:\s*(.*)$/i);
    if (!m) return raw;
    const label = m[1].replace(/_/g, ' ').replace(/\b\w/g, ch => ch.toUpperCase());
    if (/^(paper|route|qualification)$/i.test(m[1])) return m[2].trim();
    if (m[2].trim().toLowerCase().startsWith(m[1].toLowerCase())) return m[2].trim();
    return label + ': ' + m[2].trim();
  };
  const tidy = s => {
    s = String(s == null ? '' : s).trim();
    /* build-data.py caps overlay strings, which can cut a sentence mid-word. */
    if (s.length >= 480 && /[A-Za-z0-9]$/.test(s)) {
      const cut = Math.max(s.lastIndexOf('. '), s.lastIndexOf('\n'), s.lastIndexOf('; '));
      if (cut > 80) s = s.slice(0, cut + 1).trim();
    }
    return s;
  };
  const val = v => (Array.isArray(v) ? v : [v]).map(x => {
    const s = tidy(x);
    if (/^https?:\/\//.test(s)) return `<a href="${esc(s)}" target="_blank" rel="noopener">${esc(s)}</a>`;
    return s.split('\n').map(cleanLine).filter(Boolean).map(linkify).join('<br>');
  }).join('<br>');
  const preferred = ['qualification', 'papers', 'components', 'assessment_overview', 'sizes',
    'required_practicals', 'examined_topics', 'topic_mapping', 'differences_from_core',
    'topic_differences', 'options', 'optional_topics', 'exam_technique', 'routes',
    'route_note', 'suite', 'official_subject_page', 'official_past_papers', 'official_links'];
  const skip = new Set(['board', 'spec_code', 'spec_codes', 'status', 'availability']);
  const keys = [];
  preferred.forEach(k => { if (o[k] != null && o[k] !== '' && !keys.includes(k)) keys.push(k); });
  Object.keys(o).forEach(k => { if (!skip.has(k) && !keys.includes(k)) keys.push(k); });
  const rows = keys.slice(0, 12).map(k => `<div class="row"><span><strong style="color:var(--heading)">${esc(pretty(k))}</strong><br>
      <span class="small">${val(o[k])}</span></span></div>`).join('');
  if (!rows) return '';
  const spec = course.specCode || overlay.specCode || o.spec_code || '';
  return `<details class="card mt overlay-card" open><summary><strong>${esc(course.boardLabel)} specification</strong>
    <span class="small"> — ${esc(course.level)} ${esc(course.subject)}${spec ? ' · ' + esc(spec) : ''}</span></summary>
    ${rows}</details>`;
}

/* ---------------- router ---------------- */
function go(path) {
  const from=location.pathname;
  history.pushState({}, '', path);
  rbNavDir=rbDirection(from,path.split('?')[0]);
  render(); if(rbLenis){ try{ rbLenis.scrollTo(0,{immediate:true}); }catch(e){ window.scrollTo(0,0); } } else window.scrollTo(0, 0);
}
document.addEventListener('click', e => {
  const a = e.target.closest('[data-link]');
  if (a) { e.preventDefault(); go(a.getAttribute('href')); }
  const tb = e.target.closest('[data-theme-btn]');
  if (tb) toggleTheme(tb);
});
window.addEventListener('popstate', () => { rbNavDir='back'; render(); });

function render() {
  const dir=rbNavDir; rbNavDir='fade';
  rbTransition(rbRenderNow,dir);
}
function rbRenderNow() {
  const path = location.pathname.replace(/\/+$/, '') || '/';
  rbLastPath=path;
  if (path === '/') return viewLanding();
  if (path === '/auth') return viewAuth();
  if (path === '/app' || path.startsWith('/app/')) {
    if (!currentUser()) {
      const next = path + location.search;
      return go('/auth?mode=login&next=' + encodeURIComponent(next));
    }
    const d = data();
    const redo = new URLSearchParams(location.search).get('redo') === '1';
    if (path === '/app/onboarding') return viewOnboarding(d, redo);
    if (needsOnboarding(d)) return viewOnboarding(d, false);
    return viewApp(path);
  }
  app.innerHTML = `<div class="wrap" style="padding:90px 24px;text-align:center">
    <h1 style="font-size:52px">Page not found</h1>
    <p>That page doesn't exist (yet).</p>
    <p class="mt"><a class="btn btn-grad" href="/" data-link>Back home</a></p></div>`;
}

/* ---------------- landing ---------------- */
function viewLanding() {
  const loggedIn = !!currentUser();
  const features = [
    ['tile-primary', ICONS.target, 'Exam Ready', 'A plan built around your exam date.'],
    ['tile-accent', ICONS.openBook, 'AI Flashcards', 'Turn notes into decks instantly.'],
    ['tile-info', ICONS.gradCap, 'Learn', 'Spec-matched lessons for every subject.'],
    ['tile-destructive', ICONS.brain, 'AI Tutor', 'Ask, get marked, improve.']
  ];
  const free = [
    'Unlimited flashcards & decks', 'Unlimited AI quizzes', 'Full AI tutor',
    'Exam-date study planner', 'BTEC coursework criteria coach',
    'Import decks from CSV or pasted text (Quizlet/Anki export format)',
    'XP leaderboard', 'Full GCSE, A-Level, AS Level & BTEC content',
    'Wrong answers resurface until you know them', 'Readiness by unit, weakest first'
  ];
  const signup = loggedIn ? '/app' : '/auth?mode=signup';
  app.innerHTML = `
  <div class="wrap">
    <header class="nav" data-effect="PillNav GlassSurface">${logo()}<div class="nav-right">${themeBtn()}
      ${loggedIn
        ? `<a class="btn btn-green" href="/app" data-link>Dashboard</a>`
        : `<a class="btn btn-ghostnav nav-login" href="/auth?mode=login" data-link>Log in</a>
           <a class="btn btn-green" href="/auth?mode=signup" data-link>Sign up free</a>`}
    </div></header>
    <section class="hero rb-motionsites-hero" data-effect="SoftAurora MotionSites" data-motion-spec="depth:aurora>mascot>cards;enter:700ms expo.out stagger80;parallax:desktop-pointer">
      <div class="hero-left">
        <span class="pill">${ICONS.sparkle}Built for GCSE, A-Level, AS Level &amp; BTEC</span>
        <h1 class="rb-blurtext" data-effect="BlurText"><span style="animation-delay:.05s">Plan</span> <span style="animation-delay:.15s">smarter.</span>
        <span class="rb-grad-text" style="animation-delay:.3s">Revise</span> <span class="rb-grad-text" style="animation-delay:.42s">faster.</span>
        <span style="animation-delay:.55s">Achieve</span> <span style="animation-delay:.65s">more.</span></h1>
        <div class="rb-rot-line" data-effect="RotatingText" aria-label="Revise your subjects today">Revise <span class="rb-rot" id="rb-rot"><b>Biology</b></span> today.</div>
        <p class="sub">ReviseAI is the all-in-one revision platform for GCSE, A-Level, AS Level and BTEC.
        Spec-matched lessons, AI flashcards, quizzes by topic, an AI tutor and a BTEC coursework coach.</p>
        <div class="hero-ctas">
          <a class="btn btn-grad btn-xl" href="${signup}" data-link>Start free ${ICONS.arrowRight}</a>
          <a class="btn btn-outline btn-xl" href="/app" data-link>Open dashboard</a>
        </div>
        <p class="free-upfront">Everything free. No card, no paywall.</p>
        <div class="ticks"><span><span class="tick-green">${ICONS.check}</span>Everything free for now</span><span><span class="tick-green">${ICONS.check}</span>203 live courses</span><span><span class="tick-green">${ICONS.check}</span>No card needed</span></div>
      </div>
      <div class="mascot-zone"><img src="${ASSETS.mascot}" alt="ReviseAI green brain mascot wearing glasses, with books and stars">
        <div class="rb-swap" id="rb-swap" data-effect="CardSwap" role="button" tabindex="0" aria-label="Flashcard demo. Activate to see the next card."></div>
        <p class="rb-swap-hint">Tap the cards — this is how flashcards feel</p>
      </div>
    </section>
    <section class="block" style="padding-top:8px" data-effect="CountUp">
      <div class="rb-stats reveal">
        <div class="rb-stat"><div class="rb-n"><span data-rb-count="203">203</span></div><p>live courses across GCSE, A-level and BTEC</p></div>
        <div class="rb-stat"><div class="rb-n"><span data-rb-count="3">3</span></div><p>pathways, organised by exam board and subject</p></div>
        <div class="rb-stat"><div class="rb-n"><em>Free</em></div><p>everything, for now — no paywalls or caps</p></div>
      </div>
    </section>
    <section class="block" id="how">
      <h2>Everything you need, in <span class="green">one place</span></h2>
      <p class="lede">Four core tools. No setup. Start in seconds.</p>
      <div class="grid4" data-effect="MagicBento">
        ${features.map(f => `<article class="card feature reveal"><div class="tile ${f[0]}">${f[1]}</div><h3>${f[2]}</h3><p>${f[3]}</p></article>`).join('')}
      </div>
    </section>
    <section class="block" id="subjects">
      <p class="rb-eyebrow">Subjects</p>
      <h2>Your subjects, <span class="green">your board.</span></h2>
      <p class="lede">203 live courses organised by level, exam board and subject. A few examples:</p>
      <div class="rb-subjects" data-effect="SpotlightCard">
        ${[['Biology','GCSE and A-level, matched to your board\'s specification.','#dcfce7','#147a39','Bi'],
           ['Business','BTEC and GCSE, including coursework criteria coaching.','#fef3c7','#92600a','Bu'],
           ['Psychology','Topics, studies and exam technique, board by board.','#ede9fe','#5b4bc4','Ps'],
           ['Chemistry','Formulas, required practicals and topic quizzes.','#e0f2fe','#0369a1','Ch'],
           ['Applied Science','BTEC units with Pass, Merit and Distinction criteria.','#dcfce7','#147a39','Sc'],
           ['Mathematics','Worked methods and questions by topic.','#ffe4e6','#9f1239','Ma']]
          .map(x => `<a class="rb-subject reveal" href="${signup}" data-link><span class="rb-tile" style="background:${x[2]};color:${x[3]}">${x[4]}</span><h3>${x[0]}</h3><p>${x[1]}</p></a>`).join('')}
      </div>
    </section>
    <section class="block" id="how-it-works">
      <p class="rb-eyebrow">How it works</p>
      <h2>Pick. Study. <span class="green">Track readiness.</span></h2>
      <p class="lede">No setup marathon. Answer a few questions and your subjects are ready.</p>
      <div class="rb-steps" data-effect="Stepper ScrollReveal">
        <article class="rb-step reveal"><div class="rb-num">1</div><h3>Pick your subjects</h3><p>Choose your level, exam board and up to six subjects. Your first pick opens first.</p></article>
        <article class="rb-step reveal"><div class="rb-num">2</div><h3>Study in short bursts</h3><p>Flashcards, lessons, quizzes by topic and an AI tutor when you get stuck.</p></article>
        <article class="rb-step reveal"><div class="rb-num">3</div><h3>Fix what you got wrong</h3><p>Wrong answers resurface on a spaced schedule, and readiness shows your weakest units first.</p></article>
      </div>
    </section>

    <section class="block" id="ai-demo">
      <p class="rb-eyebrow">Try the tools</p>
      <h2>See ReviseAI <span class="green">think.</span></h2>
      <p class="lede">Tap a tool. This is the real experience, in miniature.</p>
      <div class="rb-demo" data-rb-demo data-lib="Libraries.dev border-beam + UIArc/beUI gliding tabs">
        <div class="rb-demo-tabs" role="tablist" aria-label="ReviseAI tool demos">
          <button type="button" role="tab" aria-selected="true">Flashcards</button>
          <button type="button" role="tab" aria-selected="false">AI Tutor</button>
          <button type="button" role="tab" aria-selected="false">Quiz</button>
          <button type="button" role="tab" aria-selected="false">Coursework</button>
        </div>
        <div class="rb-demo-panel" role="tabpanel">
          <span class="rb-tag">Biology · Cells</span>
          <p class="rb-demo-q">What does the mitochondria release?</p>
          <p class="rb-demo-a">Energy from respiration — tap, flip, grade yourself, and weak cards come back sooner.</p>
          <div class="rb-demo-foot"><span>Deck progress</span><span class="bar"><i style="width:72%"></i></span><b>72%</b></div>
        </div>
        <div class="rb-demo-panel" role="tabpanel" hidden>
          <span class="rb-tag">AI Tutor</span>
          <p class="rb-demo-q">Why does demand fall when price rises?</p>
          <p class="rb-demo-a" data-rb-type="Fewer buyers can afford it, and substitutes look better value — so quantity demanded contracts along the curve."></p>
          <div class="rb-demo-foot"><span>Feedback on what was good and what to fix next</span></div>
        </div>
        <div class="rb-demo-panel" role="tabpanel" hidden>
          <span class="rb-tag">Quiz · by topic</span>
          <p class="rb-demo-q">Questions matched to your specification, weakest topics first.</p>
          <div class="rb-demo-score">${rbRingHTML(80,'Example quiz score')}<p>Score, XP and wrong answers tracked automatically — missed questions resurface in 1, 3 and 7 days.</p></div>
        </div>
        <div class="rb-demo-panel" role="tabpanel" hidden>
          <span class="rb-tag">BTEC Coursework Coach</span>
          <p class="rb-demo-q">Your draft, checked against real criteria.</p>
          <ul class="rb-demo-criteria">
            <li><svg class="rb-demo-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5"/></svg>Pass criteria met</li>
            <li><svg class="rb-demo-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5"/></svg>Merit: analysis evidenced</li>
            <li class="pending"><span class="rb-demo-dot"></span>Distinction: one more evaluation point</li>
          </ul>
        </div>
      </div>
      <div class="rb-progress-grid">
        <article class="card rb-progress-card reveal">${rbRingHTML(64,'Example readiness')}<h3>Readiness by unit</h3><p>Red, amber, green per unit — weakest first, so every session counts.</p></article>
        <article class="card rb-progress-card reveal"><div class="rb-week-dots" aria-hidden="true">${['M','T','W','T','F','S','S'].map((x,i)=>`<span class="rb-week-dot${i<5?' on':''}">${x}</span>`).join('')}</div><h3>Streaks that forgive</h3><p>Little and often, with freezes banked for busy days.</p></article>
        <article class="card rb-progress-card reveal"><div class="rb-mini-bars" aria-hidden="true">${[38,55,44,70,62,86].map(h=>`<i style="height:${h}%"></i>`).join('')}</div><h3>XP you can see</h3><p>Every deck, lesson and quiz moves the graph.</p></article>
      </div>
    </section>
    <section class="block">
      <div class="rb-app-grid">
        <div class="reveal" data-effect="ScrollReveal">
          <p class="rb-eyebrow" style="text-align:left">Inside the app</p>
          <h2 style="text-align:left">Continue where<br>you left off.</h2>
          <p class="lede" style="text-align:left;margin:16px 0 0">Your dashboard keeps your streak, XP, due wrong answers and readiness by unit in one calm place.</p>
          <div class="rb-dock" data-effect="Dock" aria-hidden="true"><span>Home</span><span>Cards</span><span>Learn</span><span>Quiz</span><span>Tutor</span></div>
        </div>
        <div class="rb-list reveal" data-effect="AnimatedList">
          ${[['Continue flashcards','Your last deck, ready to flip','#dcfce7','#147a39','72%'],
             ['Wrong answers due','Missed questions resurface in time','#fef3c7','#92600a','45%'],
             ['Readiness by unit','Weakest units first, red / amber / green','#e0f2fe','#0369a1','58%'],
             ['Coursework coach','BTEC criteria, checked against your draft','#ede9fe','#5b4bc4','64%']]
            .map(x => `<div class="rb-row"><span class="rb-dot" style="background:${x[2]};color:${x[3]}">${ICONS.check}</span>
              <span><b>${x[0]}</b><small>${x[1]}</small><span class="bar" style="display:block"><i style="width:${x[4]}"></i></span></span>
              <span class="rb-go" aria-hidden="true">›</span></div>`).join('')}
        </div>
      </div>
      <div class="card reveal" style="margin-top:28px" data-effect="Stepper ElasticSlider">
        <h3>Set a daily goal you will actually keep</h3>
        <p class="small">Little and often beats one big cram. Try the slider:</p>
        <div class="rb-slider-row">
          <label for="rb-goal-demo"><span>Daily goal</span><output data-rb-elastic-out>20 minutes a day</output></label>
          <input class="rb-slider" id="rb-goal-demo" data-rb-elastic type="range" min="10" max="60" step="10" value="20" aria-label="Daily goal preview in minutes">
          <div class="rb-slider-ticks"><span>10</span><span>20</span><span>30</span><span>40</span><span>50</span><span>60</span></div>
        </div>
      </div>
    </section>
    <section class="block">
      <h2>Free for <span class="green">every student.</span> Forever.</h2>
      <p class="lede">No plans, no paywalls, no upgrades. Every tool is unlocked from day one.</p>
      <div class="card free-card reveal">
        <ul class="free-list">${free.map(f => `<li><span class="check">${ICONS.check}</span>${esc(f)}</li>`).join('')}</ul>
        <div class="free-cta"><a class="btn btn-grad btn-lg" href="${signup}" data-link>Start revising — it's free</a></div>
      </div>
    </section>
    <section class="block" id="faq">
      <p class="rb-eyebrow">Questions</p>
      <h2>Before you <span class="green">start</span></h2>
      <p class="lede">The honest answers, up front.</p>
      <div data-effect="FadeContent">
        <details class="rb-faq reveal"><summary>Is ReviseAI really free?</summary>
          <p>Yes — everything is free for now. No card, no paywall, no caps on flashcards, quizzes or the AI tutor.</p></details>
        <details class="rb-faq reveal"><summary>Which levels and boards are covered?</summary>
          <p>GCSE, A-level and BTEC, organised by exam board and subject across 203 live courses. Pick your board during setup so lessons match your specification.</p></details>
        <details class="rb-faq reveal"><summary>How does the BTEC coursework coach work?</summary>
          <p>It checks your draft against your unit's actual Pass, Merit and Distinction criteria and tells you what is met, what is not yet, and the next fix. It never writes your assessed work for you.</p></details>
        <details class="rb-faq reveal"><summary>Who can use ReviseAI?</summary>
          <p>Students aged 13 and over. Setup asks your age, year, board and subjects so your revision is ready straight away.</p></details>
      </div>
    </section>
    <section class="block closing">
      <div class="closing-card reveal">
        <h2>Plan smarter. Revise faster. Achieve more.</h2>
        <p>Join the students who plan, practise, and pass with ReviseAI.</p>
        <a class="btn btn-yellow btn-xl" href="${signup}" data-link>Get started — it's free</a>
      </div>
    </section>
    <footer><div style="display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap;text-align:left">
      <span><strong style="color:var(--heading)">ReviseAI</strong><br>Plan smarter. Revise faster. Achieve more.</span>
      <span>GCSE · A-level · BTEC<br><a href="/courses/">Courses</a> · <a href="/btec/">BTEC units</a><br>203 live courses · Everything free for now</span>
      <span>© 2026 ReviseAI</span></div></footer>
  </div>`;
  rbSpotlight(app); rbCountUps(app); rbElasticPreview(app);
  rbRotating($('#rb-rot'), ['Biology', 'Business', 'Psychology', 'Chemistry', 'Maths', 'History']);
  rbCardSwap($('#rb-swap'));
  /* Item 22: scroll-reveal stagger, landing only, once. Content is visible
     by default; the hidden state is only added by JS when IO exists and
     motion is allowed, so no-JS / reduced-motion never hides anything. */
  const revealEls = [...app.querySelectorAll('.reveal')];
  if (reducedMotion() || !('IntersectionObserver' in window)) {
    revealEls.forEach(el => el.classList.add('in-view'));
  } else {
    app.classList.add('reveal-init');
    const io = new IntersectionObserver(entries => {
      entries.forEach(en => {
        if (!en.isIntersecting) return;
        const sibs = [...en.target.parentElement.querySelectorAll(':scope > .reveal')];
        en.target.style.transitionDelay = (Math.max(0, sibs.indexOf(en.target)) * 90) + 'ms';
        en.target.classList.add('in-view');
        io.unobserve(en.target);
      });
    }, { threshold: 0.15 });
    revealEls.forEach(el => io.observe(el));
  }
}

/* ---------------- auth ---------------- */
function seoNextPath() {
  const params = new URLSearchParams(location.search);
  let next = params.get('next') || '';
  try { if (!next) next = sessionStorage.getItem('reviseai-next') || ''; } catch (e) {}
  if (!next.startsWith('/app') || next.startsWith('//') || next.includes('://')) return '';
  try { sessionStorage.setItem('reviseai-next', next); } catch (e) {}
  return next;
}
function consumeSeoNext() {
  const next = seoNextPath();
  try { sessionStorage.removeItem('reviseai-next'); } catch (e) {}
  return next || '/app';
}
function applySeoSubject(d, catalog) {
  const slug = new URLSearchParams(location.search).get('subject');
  if (!slug || !catalog) return;
  const course = catalog.find(c => c.level === 'BTEC' && c.slug === slug);
  if (!course) return;
  d.course = { level: course.level, board: course.board, slug: course.slug };
  saveData(d);
}
function viewAuth() {
  if (currentUser()) return go(consumeSeoNext());
  const params = new URLSearchParams(location.search);
  seoNextPath();
  let mode = params.get('mode') === 'signup' ? 'signup' : 'login'; // plain /auth = login, like the original
  let email = '';
  let checkEmail = null;   // set after signup when email confirmation is on
  let notice = null;       // { text, resendEmail } inline auth notice
  async function resend(to, btn) {
    if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
    try {
      await Backend.resendConfirmation(to);
      toast('Confirmation email sent to ' + to + '. Check your inbox and spam folder.', 'success');
    } catch (e) {
      toast('Could not resend just now — wait a minute and try again.', 'error');
    }
    if (btn) { btn.disabled = false; btn.textContent = 'Resend confirmation email'; }
  }
  function drawCheckEmail() {
    app.innerHTML = `
    <div class="auth-shell"><div class="wrap">
      <div class="auth-top"><a class="back" href="/" data-link>${ICONS.arrowLeft} Back home</a>${themeBtn()}</div>
    </div>
      <main class="auth-main"><div class="auth-inner">
        <div class="auth-head">
          <img src="${ASSETS.logo}" alt="ReviseAI">
          <h1>Check your email</h1>
          <p>We've sent a confirmation link to <strong>${esc(checkEmail)}</strong>.</p>
        </div>
        <div class="auth-form">
          <p>Tap the link in that email to confirm your account — it will bring you
          straight back here, signed in. Then we'll ask a few quick questions to
          set up your subjects.</p>
          <p class="small">No email after a few minutes? Check your spam/junk folder,
          or resend it below. You can't log in until the account is confirmed.</p>
          <button class="btn btn-green btn-lg btn-block" type="button" id="resend-confirm">Resend confirmation email</button>
          <p class="switch"><button type="button" id="check-login">Already confirmed? Log in</button></p>
          <p class="switch"><button type="button" id="check-different">Use a different email</button></p>
        </div>
      </div></main>
    </div>`;
    $('#resend-confirm').onclick = e => resend(checkEmail, e.target);
    $('#check-login').onclick = () => {
      email = checkEmail; checkEmail = null; mode = 'login';
      history.replaceState({}, '', '/auth?mode=login'); draw();
    };
    $('#check-different').onclick = () => {
      checkEmail = null; mode = 'signup';
      history.replaceState({}, '', '/auth?mode=signup'); draw();
    };
  }
  function draw() {
    if (checkEmail) return drawCheckEmail();
    const signup = mode === 'signup';
    app.innerHTML = `
    <div class="auth-shell"><div class="wrap">
      <div class="auth-top"><a class="back" href="/" data-link>${ICONS.arrowLeft} Back home</a>${themeBtn()}</div>
    </div>
      <main class="auth-main"><div class="auth-inner">
        <div class="auth-head">
          <img src="${ASSETS.logo}" alt="ReviseAI">
          <h1>${signup ? 'Join ReviseAI' : 'Welcome back'}</h1>
          <p>${signup ? 'Plan smarter. Revise faster. Achieve more.' : 'Pick up where you left off.'}</p>
        </div>
        <form class="auth-form" id="auth-form" novalidate>
          ${signup ? `<div class="field"><label for="f-name">What's your name?</label><input id="f-name" name="name" type="text" autocomplete="name" required maxlength="50" placeholder="Alex" aria-describedby="err-name"><p class="field-msg" id="err-name" role="alert"></p></div>` : ''}
          <div class="field"><label for="f-email">Email</label>
          <input id="f-email" name="email" type="email" autocomplete="email" required placeholder="you@school.com" value="${esc(email)}" aria-describedby="err-email"><p class="field-msg" id="err-email" role="alert"></p></div>
          <div class="field"><label for="f-pass">Password</label>
          <input id="f-pass" name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" required minlength="6" placeholder="••••••••" aria-describedby="err-pass"><p class="field-msg" id="err-pass" role="alert"></p>
          ${signup ? '<div class="pw-meter" aria-hidden="true"><i id="pw-bar"></i></div>' : ''}
          ${signup ? '' : '<button type="button" class="forgot" id="forgot">Forgot password?</button>'}</div>
          ${notice ? `<div class="auth-notice" role="alert"><p>${esc(notice.text)}</p>
            ${notice.resendEmail ? '<button type="button" class="btn btn-ghost btn-sm" id="notice-resend">Resend confirmation email</button>' : ''}
            </div>` : ''}
          <button class="btn btn-green btn-lg btn-block" type="submit">${signup ? 'Create my account' : 'Log in'}</button>
          ${signup ? '<p class="free-upfront center">Everything free. No card, no paywall.</p>' : ''}
        </form>
        <p class="switch">${signup ? 'Already a member? ' : 'New here? '}
          <button type="button" id="switch">${signup ? 'Log in' : 'Sign up free'}</button></p>
      </div></main>
    </div>`;
    /* Inline validation: error under the field, tick when fixed. */
    const setMsg = (input, msg, ok) => {
      const el = document.getElementById('err-' + input.id.slice(2));
      if (!el) return;
      el.textContent = msg || '';
      el.className = 'field-msg' + (msg ? (ok ? ' ok' : ' bad') : '');
      input.classList.toggle('invalid', !!msg && !ok);
      input.classList.toggle('valid', !!ok);
      el.classList.add('t-text-swap');
      if (msg && !ok && !reducedMotion()) { input.classList.remove('t-error-shake'); void input.offsetWidth; input.classList.add('t-error-shake'); }
    };
    const checkName = () => {
      const el = $('#f-name'); if (!el) return true;
      const v = el.value.trim();
      if (!v) { setMsg(el, 'Tell us your name so we can say hello properly.'); return false; }
      setMsg(el, '✓ Looks good', true); return true;
    };
    const checkEmailField = () => {
      const el = $('#f-email'), v = el.value.trim();
      if (!v) { setMsg(el, 'Enter your email address.'); return false; }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(v)) { setMsg(el, 'That email looks incomplete — check for an @ and a domain like gmail.com.'); return false; }
      setMsg(el, '✓ Email looks good', true); return true;
    };
    const checkPass = () => {
      const el = $('#f-pass'), v = el.value;
      const bar = $('#pw-bar');
      if (bar) {
        const score = Math.min(4, (v.length >= 6) + (v.length >= 10) + (/\d/.test(v)) + (/[A-Z]/.test(v) || /[^A-Za-z0-9]/.test(v)));
        bar.style.width = (score * 25) + '%';
        bar.className = score <= 1 ? 'weak' : score <= 2 ? 'okay' : 'strong';
      }
      if (!v) { setMsg(el, 'Enter your password.'); return false; }
      if (signup && v.length < 6) { setMsg(el, 'Password needs at least 6 characters.'); return false; }
      setMsg(el, signup ? (v.length >= 10 && /\d/.test(v) ? '✓ Strong password' : '✓ Okay — longer with a number is stronger') : '✓ Ready', true);
      return true;
    };
    [['#f-name', checkName], ['#f-email', checkEmailField], ['#f-pass', checkPass]].forEach(([sel, fn]) => {
      const el = $(sel); if (!el) return;
      el.addEventListener('blur', fn);
      el.addEventListener('input', () => { if (el.classList.contains('invalid') || sel === '#f-pass') fn(); });
    });
    rbPwToggle($('#f-pass'));
    const nr = $('#notice-resend');
    if (nr) nr.onclick = e => resend(notice.resendEmail, e.target);
    $('#switch').onclick = () => {
      notice = null;
      email = $('#f-email').value;
      mode = signup ? 'login' : 'signup';
      history.replaceState({}, '', '/auth?mode=' + mode);
      rbTransition(draw, signup ? 'back' : 'forward');
    };
    const forgot = $('#forgot');
    if (forgot) forgot.onclick = async () => {
      const em = $('#f-email').value.trim().toLowerCase();
      if (!em) return toast('Enter your email first, then tap Forgot password.', 'error');
      if (backendOn()) {
        try { await Backend.recover(em); } catch (e) { /* generic toast either way */ }
        return toast('If that email has an account, a password reset link is on its way. Check your inbox.', 'success');
      }
      if (!users()[em]) return toast('No account found for that email. Check it or sign up free.', 'error');
      toast('Demo build: password reset emails need Supabase connected. Your account is saved in this browser.', 'success');
    };
    $('#auth-form').onsubmit = async e => {
      e.preventDefault();
      const form = e.target;
      const checks = [checkEmailField(), checkPass()];
      if (signup) checks.unshift(checkName());
      if (checks.includes(false)) {
        const bad = form.querySelector('input.invalid');
        if (bad) bad.focus();
        return;
      }
      const em = $('#f-email').value.trim().toLowerCase();
      const pass = $('#f-pass').value;
      const btn = form.querySelector('button[type="submit"]');
      email = em;
      btnBusy(btn, signup ? 'Creating account…' : 'Logging in…');
      if (backendOn()) {
        try {
          if (signup) {
            const name = $('#f-name').value.trim();
            const res = await Backend.signUp(name, em, pass);
            if (res.needsConfirmation) {
              checkEmail = em;
              draw();
              return;
            }
            if (!store.get('reviseai_data_' + em, null)) store.set('reviseai_data_' + em, emptyState());
            await syncDown();
            btnDone(btn, 'Account created');
            toast('Welcome to ReviseAI, ' + name.split(' ')[0] + '!', 'success');
            go(consumeSeoNext());
          } else {
            await Backend.signIn(em, pass);
            await syncDown();
            const u = currentUser();
            btnDone(btn, 'Welcome back');
            toast('Welcome back' + (u ? ', ' + u.name.split(' ')[0] : '') + '!', 'success');
            go(consumeSeoNext());
          }
        } catch (err) {
          const msg = String(err && err.message || '');
          const code = String(err && err.code || '');
          if (code === 'email_not_confirmed' || /email not confirmed/i.test(msg)) {
            notice = {
              text: 'Your account isn\'t confirmed yet. Tap the link in the email we sent to ' +
                em + ' (check spam too), or resend it here.',
              resendEmail: em
            };
          } else if (code === 'invalid_credentials' || /invalid login credentials/i.test(msg)) {
            notice = { text: 'Incorrect email or password. Check both and try again, or use Forgot password.' };
          } else if (code === 'user_already_exists' || /already registered|already exists/i.test(msg)) {
            notice = { text: 'An account with that email already exists. Log in instead — or if you never confirmed it, resend the confirmation email.', resendEmail: em };
          } else if (/password/i.test(msg) && /weak|short|least/i.test(msg)) {
            notice = { text: 'That password is too weak. Use at least 6 characters, with a mix of letters and numbers.' };
          } else {
            notice = { text: msg || 'Something went wrong. Please try again.' };
          }
          draw();
        }
        return;
      }
      /* Demo fallback (no Supabase config): localStorage accounts. */
      const all = users();
      if (signup) {
        const name = $('#f-name').value.trim();
        if (all[em]) { notice = { text: 'An account with that email already exists. Log in instead.' }; draw(); return; }
        all[em] = { name, email: em, passHash: demoHash(em + ':' + pass), created: Date.now() };
        store.set('reviseai_users', all);
        store.set('reviseai_data_' + em, emptyState());
        store.set('reviseai_session', { email: em });
        toast('Welcome to ReviseAI, ' + name.split(' ')[0] + '!', 'success');
        go(consumeSeoNext());
      } else {
        const u = all[em];
        if (!u) { notice = { text: 'No account found for that email. Sign up free to get started.' }; draw(); return; }
        if (u.passHash !== demoHash(em + ':' + pass)) { notice = { text: 'Incorrect password. Try again or use Forgot password.' }; draw(); return; }
        store.set('reviseai_session', { email: em });
        toast('Welcome back, ' + u.name.split(' ')[0] + '!', 'success');
        go(consumeSeoNext());
      }
    };
  }
  draw();
}


/* ---------------- forgiving search (item 2) ---------------- */
const SEARCH_SYNONYMS = {
  chem: 'chemistry', bio: 'biology', phys: 'physics', maths: 'mathematics maths',
  math: 'mathematics maths', eng: 'english', lit: 'literature', lang: 'language',
  psych: 'psychology', biz: 'business', econ: 'economics', geo: 'geography',
  hist: 'history', cs: 'computer science', computing: 'computer science',
  pe: 'physical education sport', re: 'religious studies', rs: 'religious studies',
  dt: 'design technology', hsc: 'health social care', it: 'information technology',
  criteria: 'coursework coach', pmd: 'coursework coach', 'p/m/d': 'coursework coach',
  assignment: 'coursework coach', coursework: 'coursework coach',
  cards: 'flashcards', deck: 'flashcards', test: 'quizzes', exam: 'quizzes planner'
};
const normText = s => String(s || '').toLowerCase().replace(/[^a-z0-9/ ]/g, ' ').replace(/\s+/g, ' ').trim();
function editDist(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    dp[i][j] = Math.min(dp[i-1][j] + 1, dp[i][j-1] + 1, dp[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
  return dp[a.length][b.length];
}
function lcsLen(a, b) {
  const dp = new Array(b.length + 1).fill(0);
  for (const ca of a) { let prev = 0;
    for (let j = 1; j <= b.length; j++) { const tmp = dp[j];
      dp[j] = ca === b[j-1] ? prev + 1 : Math.max(dp[j], dp[j-1]); prev = tmp; } }
  return dp[b.length];
}
const isSubseq = (q, s) => { let i = 0; for (const ch of s) if (ch === q[i]) i++; return i >= q.length; };
/* Score a query against a label: exact/partial/synonym/typo tolerant. */
function fuzzyScore(query, label) {
  const q = normText(query), l = normText(label);
  if (!q) return 0;
  const expanded = q.split(' ').map(w => SEARCH_SYNONYMS[w] || w).join(' ');
  if (l.includes(expanded) || l.includes(q)) return 100 - Math.min(40, l.length);
  let score = 0;
  for (const qw of expanded.split(' ')) {
    let best = 0;
    for (const lw of l.split(' ')) {
      if (lw.length < 3) continue;
      if (lw.startsWith(qw) || (lw.length >= 4 && qw.startsWith(lw))) best = Math.max(best, 30);
      else if (lw.includes(qw)) best = Math.max(best, 22);
      else if (qw.length >= 4 && editDist(qw, lw) <= (qw.length > 6 ? 2 : 1)) best = Math.max(best, 26);
      else if (qw.length >= 5 && lcsLen(qw, lw) / Math.min(qw.length, lw.length) >= 0.7) best = Math.max(best, 24);
      else if (qw.length >= 3 && isSubseq(qw, lw)) best = Math.max(best, 10);
    }
    if (!best) return 0; // every query word must match somehow
    score += best;
  }
  return score;
}
function mountSearch(root, d) {
  const btn = root.querySelector('#search-toggle');
  const box = root.querySelector('#search-box');
  const input = root.querySelector('#search-input');
  const results = root.querySelector('#search-results');
  let catalog = null, timer = null;
  btn.onclick = () => {
    const open = box.classList.toggle('open');
    btn.setAttribute('aria-expanded', open);
    if (open) { input.focus(); if (!catalog) loadCatalog().then(c => { catalog = c; }).catch(() => {}); }
    else results.innerHTML = '';
  };
  function goCourse(course, dest) {
    d.course = { level: course.level, board: course.board, slug: course.slug };
    setPref(d, 'lastCourse', courseKey(course));
    go(dest || '/app/learn');
  }
  function render(q) {
    if (!q.trim()) { results.innerHTML = ''; return; }
    if (!catalog) { results.innerHTML = skeletonHTML(2); return; }
    const nq = normText(q);
    const dest = /flashcard|deck|cards/.test(nq) ? '/app/flashcards'
      : /quiz|test|question/.test(nq) ? '/app/quizzes' : '/app/learn';
    let html = '';
    if (/criteria|p\/m\/d|pmd|coursework|assignment/.test(nq))
      html += `<button type="button" class="search-hit" data-go="/app/coursework">
        <strong>Coursework Coach</strong><span>P/M/D criteria, unit by unit</span></button>`;
    const hits = catalog.map(c => ({ c, s: fuzzyScore(q, c.subject + ' ' + c.level + ' ' + c.boardLabel) }))
      .filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 8);
    html += hits.map(({ c }) => `<button type="button" class="search-hit" data-course="${esc(courseKey(c))}">
      <strong>${esc(c.subject)}</strong><span>${esc(c.level)} · ${esc(c.boardLabel)}${c.specCode ? ' · ' + esc(c.specCode) : ''}</span></button>`).join('');
    results.innerHTML = html || '<p class="small search-none">No matches — try a subject name, e.g. Chemistry or Business.</p>';
    results.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
    results.querySelectorAll('[data-course]').forEach(b => b.onclick = () => {
      const c = catalog.find(x => courseKey(x) === b.dataset.course);
      if (c) goCourse(c, dest);
    });
    /* Topics inside the current course (one course file, cached). */
    const cur = d.course && catalog.find(c => courseKey(c) === courseKey(d.course));
    if (cur && q.trim().length >= 3) loadCourseData(cur).then(({ core }) => {
      if (input.value !== q || !results.isConnected) return;
      const topics = [];
      (core.topics || []).forEach(tp => {
        if (fuzzyScore(q, tp.title) > 0) topics.push(tp.title);
        (tp.subtopics || []).forEach(st => { if (fuzzyScore(q, st.title) > 0) topics.push(st.title); });
      });
      const uniq = [...new Set(topics)].slice(0, 4);
      if (!uniq.length) return;
      const none = results.querySelector('.search-none'); if (none) none.remove();
      results.insertAdjacentHTML('beforeend', uniq.map(tp =>
        `<button type="button" class="search-hit" data-topic="${esc(tp)}">
          <strong>${esc(tp)}</strong><span>Topic in ${esc(courseLabel(cur))} — practise it</span></button>`).join(''));
      results.querySelectorAll('[data-topic]').forEach(b => b.onclick = () => {
        try { localStorage.setItem('reviseai_practise', JSON.stringify(
          { course: courseKey(cur), topic: b.dataset.topic })); } catch (e) {}
        go('/app/study?topic=' + encodeURIComponent(b.dataset.topic));
      });
    }).catch(() => {});
  }
  input.oninput = () => { clearTimeout(timer); timer = setTimeout(() => render(input.value), 140); };
  input.onkeydown = e => {
    if (e.key === 'Escape') { box.classList.remove('open'); results.innerHTML = ''; btn.focus(); }
    if (e.key === 'Enter') { const first = results.querySelector('.search-hit'); if (first) first.click(); }
  };
}

/* ---------------- logged-in app ---------------- */
const RB_NAV_ICONS = {
  home: icon('<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9 21v-6h6v6"/>'),
  target: ICONS.target, layers: ICONS.layers, book: ICONS.openBook, sparkle: ICONS.sparkle,
  help: icon('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.8.3-.9 1-.9 1.7"/><circle cx="12" cy="17" r=".6"/>'),
  pen: icon('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
  clock: icon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  trophy: ICONS.trophy,
  user: icon('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>'),
  menu: icon('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  search: icon('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>'),
  logout: icon('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>')
};
const NAV = [
  ['/app', RB_NAV_ICONS.home, 'Dashboard'], ['/app/planner', RB_NAV_ICONS.target, 'Exam Ready'],
  ['/app/flashcards', RB_NAV_ICONS.layers, 'Flashcards'], ['/app/learn', RB_NAV_ICONS.book, 'Learn'],
  ['/app/tutor', RB_NAV_ICONS.sparkle, 'AI Tutor'], ['/app/quizzes', RB_NAV_ICONS.help, 'Quizzes'],
  ['/app/coursework', RB_NAV_ICONS.pen, 'Coursework Coach'],
  ['/app/friends', RB_NAV_ICONS.trophy, 'Friends']
];
const BOTTOM_NAV = [
  ['/app', RB_NAV_ICONS.home, 'Dashboard'], ['/app/flashcards', RB_NAV_ICONS.layers, 'Flashcards'],
  ['/app/learn', RB_NAV_ICONS.book, 'Learn'], ['/app/quizzes', RB_NAV_ICONS.help, 'Quizzes']
];
const MORE_NAV = [
  ['/app/planner', RB_NAV_ICONS.target, 'Exam Ready planner'], ['/app/tutor', RB_NAV_ICONS.sparkle, 'AI Tutor'],
  ['/app/coursework', RB_NAV_ICONS.pen, 'Coursework Coach'],
  ['/app/friends', RB_NAV_ICONS.trophy, 'Friends'], ['/app/account', RB_NAV_ICONS.user, 'Account']
];
const SESSION_ROUTES = ['/app/study', '/app/study/flip', '/app/diagnostic', '/app/learn/unit',
  '/app/learn/lesson', '/app/quizzes/test', '/app/quizzes/match',
  '/app/coursework/unit', '/app/decks/create', '/app/decks/import'];
function navActive(path, href) {
  if (href === '/app') return path === '/app';
  if (href === '/app/flashcards') return path === href || path.startsWith('/app/study') || path.startsWith('/app/decks');
  if (href === '/app/learn') return path === href || path.startsWith('/app/learn/');
  if (href === '/app/quizzes') return path === href || path.startsWith('/app/quizzes/');
  if (href === '/app/coursework') return path === href || path.startsWith('/app/coursework/');
  return path === href;
}
function viewApp(path) {
  const u = currentUser();
  const d = data();
  ensureData(d);
  if (path === '/app/set-tasks') { history.replaceState({}, '', '/app'); path = '/app'; }
  const session = SESSION_ROUTES.includes(path);
  const links = NAV.map(n =>
    `<a href="${n[0]}" data-link class="${navActive(path, n[0]) ? 'active' : ''}"><span>${n[1]}</span>${n[2]}</a>`).join('');
  const inMore = MORE_NAV.some(n => navActive(path, n[0]));
  app.innerHTML = `
  <div class="app-shell${session ? ' is-session' : ''}">
    <aside class="side">${logo()}<nav>${links}
      <a href="/app/account" data-link class="${path === '/app/account' ? 'active' : ''}"><span>${RB_NAV_ICONS.user}</span>Account</a></nav>
      <div class="who"><a href="/app/account" data-link style="padding:0"><strong style="color:var(--heading)">${esc(u.name)}</strong></a><br>${esc(u.email)}
        <p><button class="btn btn-ghost btn-sm" id="logout">Log out</button> ${themeBtn()}</p></div>
    </aside>
    <div class="app-main-wrap">
      <header class="app-top">
        <span class="app-top-logo">${logo()}</span>
        <div class="search-wrap" id="search-box">
          <button type="button" class="icon-btn" id="search-toggle" aria-label="Search subjects and topics" aria-expanded="false">${RB_NAV_ICONS.search}</button>
          <input id="search-input" type="search" placeholder="Search subjects, topics, criteria…" aria-label="Search subjects and topics" autocomplete="off"><kbd class="rb-cmdk-hint" aria-hidden="true">⌘K</kbd>
          <div class="search-results" id="search-results"></div>
        </div>
      </header>
      <main class="main page-in" id="main"></main>
    </div>
  </div>
    <nav class="bottom-nav" aria-label="Main" data-effect="GlassSurface GooeyNav">${BOTTOM_NAV.map(n =>
      `<a href="${n[0]}" data-link class="${navActive(path, n[0]) ? 'active' : ''}"><span>${n[1]}</span>${n[2]}</a>`).join('')}
      <button type="button" class="more-btn ${inMore ? 'active' : ''}" id="more-btn" aria-haspopup="true" aria-expanded="false">
        <span>${RB_NAV_ICONS.menu}</span>More</button>
    </nav>
    <div class="rb-backdrop" id="rb-backdrop" hidden></div>
    <div class="more-sheet" id="more-sheet" hidden role="menu" aria-label="More">
      <div class="sheet-handle" aria-hidden="true"></div>
      ${MORE_NAV.map(n => `<a href="${n[0]}" data-link role="menuitem" class="${path === n[0] ? 'active' : ''}"><span>${n[1]}</span>${n[2]}</a>`).join('')}
      <button type="button" class="more-logout" id="logout-more"><span>${RB_NAV_ICONS.logout}</span>Log out</button>
    </div>`;
  mountSearch(app, d);
  const sheet = $('#more-sheet'), moreBtn = $('#more-btn');
  const backdrop = $('#rb-backdrop');
  const closeSheet = () => {
    sheet.hidden = true;
    if (backdrop) backdrop.hidden = true;
    app.querySelector('.app-shell').classList.remove('rb-sheet-open');
    sheet.classList.remove('open');
    moreBtn.setAttribute('aria-expanded', 'false');
  };
  moreBtn.onclick = () => {
    const open = sheet.hidden;
    if (!open) { closeSheet(); return; }
    sheet.hidden = false;
    if (backdrop) { backdrop.hidden = false; backdrop.onclick = closeSheet; }
    app.querySelector('.app-shell').classList.add('rb-sheet-open');
    moreBtn.setAttribute('aria-expanded', 'true');
    /* item 20: grow out of the More button; item 16: spring settle */
    const br = moreBtn.getBoundingClientRect(), sr = sheet.getBoundingClientRect();
    sheet.style.transformOrigin = (br.left + br.width / 2 - sr.left) + 'px ' + (br.top - sr.top) + 'px';
    sheet.classList.remove('open'); void sheet.offsetWidth; sheet.classList.add('open');
  };
  attachSheetDrag(sheet, closeSheet);
  sheet.querySelectorAll('a').forEach(a => a.onclick = closeSheet);
  const lo = $('#logout');
  if (lo) lo.onclick = logout;
  const lo2 = $('#logout-more');
  if (lo2) lo2.onclick = logout;
  const main = $('#main');
  window.scrollTo(0, 0);
  if (path === '/app') return viewDashboard(main, u, d);
  if (path === '/app/planner') return viewPlanner(main, d);
  if (path === '/app/flashcards') return viewFlashcards(main, d);
  if (path === '/app/study') return viewStudySession(main, d, false);
  if (path === '/app/study/flip') return viewStudySession(main, d, true);
  if (path === '/app/diagnostic') return viewDiagnostic(main, d);
  if (path === '/app/decks/create') return viewDeckCreate(main, d);
  if (path === '/app/decks/import') return viewDeckImport(main, d);
  if (path === '/app/decks/youtube') return viewDeckYouTube(main, d);
  if (path === '/app/decks/record') return viewDeckRecord(main, d);
  if (path === '/app/decks/manual') return viewDeckManual(main, d);
  if (path === '/app/decks/course') return viewDeckCourse(main, d);
  if (path === '/app/live') return viewLive(main, u, d);
  if (path === '/app/learn') return viewLearn(main, d);
  if (path === '/app/learn/unit') return viewLearnUnit(main, d);
  if (path === '/app/learn/lesson') return viewLearnLesson(main, d);
  if (path === '/app/tutor') return viewTutor(main, d);
  if (path === '/app/quizzes') return viewQuizzes(main, d);
  if (path === '/app/quizzes/test') return viewTestPage(main, d);
  if (path === '/app/quizzes/match') return viewMatchPage(main, d);
  if (path === '/app/coursework') return viewCoursework(main, d);
  if (path === '/app/coursework/unit') return viewCourseworkUnit(main, d);
  if (path === '/app/friends') return viewFriends(main, u, d);
  if (path === '/app/account') return viewAccount(main, u, d);
  main.innerHTML = '<h1>Not found</h1><p><a href="/app" data-link>Back to dashboard</a></p>';
}
async function logout() {
  if (backendOn()) { try { await Backend.signOut(); } catch (e) {} }
  try { localStorage.removeItem('reviseai_session'); } catch (e) {}
  toast('Logged out. See you soon!', 'success');
  go('/');
}
function head(title, lede) { return `<h1>${title}</h1><p class="lede">${lede}</p>`; }
/* Dedicated screen header: back, title, quiet subtitle. Every session
   (study/lesson/test/match/coursework unit/create/import) is its own
   clean page — never a block appended under a hub. */
function screenHead(backHref, backLabel, title, sub) {
  return `<div class="screen-head">
    <a class="back-link" href="${backHref}" data-link aria-label="Back to ${esc(backLabel)}">← ${esc(backLabel)}</a>
    <h1>${esc(title)}</h1>${sub ? `<p class="screen-sub">${esc(sub)}</p>` : ''}</div>`;
}
function withCurrentCourse(d, main, what, fn) {
  main.innerHTML = loadingHTML(what);
  loadCatalog().then(catalog => {
    const course = currentCourse(d, catalog);
    return loadCourseData(course).then(({ core, overlay }) => fn(course, core, overlay));
  }).catch(() => { main.innerHTML = errorHTML(what); });
}


/* Reminders, honestly: no push server exists, so this is (a) a browser
   Notification when ReviseAI is open at/after your time, plus (b) a
   calendar .ics daily reminder that works when the site is closed. */
function reminderICS(time) {
  const [hh, mm] = String(time || '17:00').split(':');
  const dt = new Date(); dt.setHours(Number(hh) || 17, Number(mm) || 0, 0, 0);
  const stamp = dt.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ReviseAI//Reminder//EN',
    'BEGIN:VEVENT', 'UID:reviseai-daily-' + Date.now() + '@reviseaii.co.uk',
    'DTSTAMP:' + stamp, 'DTSTART:' + stamp, 'RRULE:FREQ=DAILY',
    'SUMMARY:ReviseAI — today\'s revision plan',
    'DESCRIPTION:Open https://reviseaii.co.uk/app and do your Today plan. Everything free.',
    'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY',
    'DESCRIPTION:ReviseAI — today\'s revision plan', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}
function maybeNotifyReminder(d) {
  ensureData(d);
  const r = d.reminders;
  if (!r || !r.enabled || !r.time) return;
  const now = new Date();
  const [hh, mm] = r.time.split(':').map(Number);
  const due = now.getHours() > hh || (now.getHours() === hh && now.getMinutes() >= mm);
  if (!due || r.lastNotified === todayStr()) return;
  if (seDailyCount(d) >= seDailyTarget(d)) return; // goal already done
  r.lastNotified = todayStr(); saveData(d);
  const msg = 'Your Today plan is waiting — ' +
    Math.max(0, seDailyTarget(d) - seDailyCount(d)) + ' questions to your daily goal.';
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification('ReviseAI', { body: msg });
    }
  } catch (e) {}
  toast(msg, null);
}
function reminderCardHTML(d) {
  ensureData(d);
  const r = d.reminders || {};
  const perm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
  return `<div class="card mt" id="reminder-card"><h2>Daily reminder</h2>
    <p class="small">Pick a time. Browser notifications fire when ReviseAI is open;
    the calendar reminder works even when it is closed — we have no push server, so we won't pretend otherwise.</p>
    <p class="btn-row"><label>Time <input type="time" id="reminder-time" value="${esc(r.time || '17:00')}"></label>
    <button type="button" class="btn btn-green btn-sm" id="reminder-enable">${r.enabled ? 'Reminder on ✓' : 'Turn on reminder'}</button>
    <button type="button" class="btn btn-ghost btn-sm" id="reminder-ics">Add to calendar (.ics)</button></p>
    <p class="small">${perm === 'granted' ? 'Browser notifications allowed.' :
      perm === 'denied' ? 'Browser notifications blocked in your browser settings — the calendar reminder still works.' :
      perm === 'unsupported' ? 'This browser does not support notifications — use the calendar reminder.' :
      'We will ask your browser for notification permission.'}</p></div>`;
}
function wireReminderCard(main, d) {
  const enable = main.querySelector('#reminder-enable');
  if (enable) enable.onclick = async () => {
    const time = (main.querySelector('#reminder-time') || {}).value || '17:00';
    d.reminders = { time, enabled: true, lastNotified: null };
    saveData(d);
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        await Notification.requestPermission();
      }
    } catch (e) {}
    toast('Daily reminder set for ' + time + '.', 'success');
    const card = main.querySelector('#reminder-card');
    if (card) { card.outerHTML = reminderCardHTML(d); wireReminderCard(main, d); }
  };
  const ics = main.querySelector('#reminder-ics');
  if (ics) ics.onclick = () => {
    const time = (main.querySelector('#reminder-time') || {}).value || '17:00';
    const blob = new Blob([reminderICS(time)], { type: 'text/calendar' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'reviseai-daily-reminder.ics';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('Calendar reminder downloaded — open it to add it.', 'success');
  };
}

/* ---- PWA: installable app, offline shell, update prompt ---- */
function pwaStandalone() {
  try {
    return window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
  } catch (e) { return false; }
}
function pwaIsIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
function pwaInstallCardHTML(compact) {
  if (pwaStandalone()) return '';
  try { if (localStorage.getItem('reviseai-install-dismissed')) return ''; } catch (e) {}
  const ios = pwaIsIOS();
  if (compact) return `<div class="install-banner" id="pwa-install-card">
    <span>📱 <strong style="color:var(--heading)">Get the app</strong> — full-screen, works offline.</span>
    <span class="btn-row"><button type="button" class="btn btn-green btn-sm" id="pwa-install-btn">${ios ? 'Show me how' : 'Install'}</button>
    <button type="button" class="btn btn-ghost btn-sm" id="pwa-install-dismiss" aria-label="Dismiss install banner">✕</button></span></div>`;
  return `<div class="card mt pwa-install-card" id="pwa-install-card">
    <h2>📱 Install the ReviseAI app</h2>
    <p class="small">Add ReviseAI to your home screen — opens full-screen like a real app,
    works offline with your downloaded subjects, and your progress still syncs to your account.</p>
    <p class="btn-row">
      <button type="button" class="btn btn-green btn-sm" id="pwa-install-btn">${ios ? 'Show me how' : 'Install app'}</button>
      <button type="button" class="btn btn-ghost btn-sm" id="pwa-install-dismiss">Not now</button>
    </p></div>`;
}
function pwaIOSSheet() {
  const old = document.getElementById('pwa-ios-sheet');
  if (old) old.remove();
  const el = document.createElement('div');
  el.id = 'pwa-ios-sheet';
  el.className = 'pwa-sheet-backdrop';
  el.innerHTML = `<div class="pwa-sheet" role="dialog" aria-label="Install ReviseAI on iPhone">
    <h2>Add ReviseAI to your Home Screen</h2>
    <ol class="pwa-steps">
      <li>Tap the <strong>Share</strong> button in Safari's toolbar
        <span aria-hidden="true">(square with an arrow pointing up)</span>.</li>
      <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
      <li>Tap <strong>Add</strong> — ReviseAI now sits on your home screen like an app.</li>
    </ol>
    <p class="small">iPhone doesn't allow one-tap install buttons, so this is the official way.
    Open it from the home-screen icon and it runs full-screen, offline included.</p>
    <p class="btn-row"><button type="button" class="btn btn-green" id="pwa-ios-close">Got it</button></p>
  </div>`;
  document.body.appendChild(el);
  el.addEventListener('click', e => { if (e.target === el) el.remove(); });
  el.querySelector('#pwa-ios-close').onclick = () => el.remove();
}
function wirePwaInstallCard(main) {
  const btn = main.querySelector('#pwa-install-btn');
  if (!btn) return;
  const dismiss = main.querySelector('#pwa-install-dismiss');
  if (dismiss) dismiss.onclick = () => {
    try { localStorage.setItem('reviseai-install-dismissed', '1'); } catch (e) {}
    const card = main.querySelector('#pwa-install-card');
    if (card) card.remove();
  };
  btn.onclick = async () => {
    if (pwaIsIOS()) return pwaIOSSheet();
    const prompt = window.__pwaInstallPrompt;
    if (!prompt) {
      toast('Your browser has not offered install yet — use its menu: "Install app" or "Add to Home screen".', null);
      return;
    }
    prompt.prompt();
    try {
      const choice = await prompt.userChoice;
      if (choice && choice.outcome === 'accepted') {
        toast('ReviseAI installed 🎉 Find it on your home screen.', 'success');
        const card = main.querySelector('#pwa-install-card');
        if (card) card.remove();
      }
    } catch (e) {}
    window.__pwaInstallPrompt = null;
  };
}
function pwaOfflineBanner() {
  let el = document.getElementById('pwa-offline');
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (!offline) { if (el) el.remove(); return; }
  if (el) return;
  el = document.createElement('div');
  el.id = 'pwa-offline';
  el.className = 'pwa-offline-banner';
  el.setAttribute('role', 'status');
  el.textContent = 'You are offline — studying still works with downloaded subjects. ' +
    'Progress saves on this device and syncs to your account when you are back online. ' +
    'AI tutor and marking need a connection.';
  document.body.appendChild(el);
}
function pwaInit() {
  if (pwaStandalone()) document.documentElement.classList.add('pwa-standalone');
  window.addEventListener('offline', pwaOfflineBanner);
  window.addEventListener('online', () => {
    pwaOfflineBanner();
    toast('Back online — your progress will sync.', 'success');
  });
  pwaOfflineBanner();
  window.addEventListener('appinstalled', () => {
    const card = document.getElementById('pwa-install-card');
    if (card) card.remove();
  });
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/sw.js').then(reg => {
    const offerUpdate = worker => {
      if (!worker) return;
      toast('A new version of ReviseAI is ready.', 'success', {
        actionLabel: 'Update now',
        onAction: () => worker.postMessage({ type: 'SKIP_WAITING' })
      });
    };
    if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          offerUpdate(worker);
        }
      });
    });
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded) return;
    reloaded = true;
    window.location.reload();
  });
}

function viewDashboard(main, u, d) {
  /* Decluttered home (21 Dec): greeting, one Continue hero, compact
     Today plan, one stats row. Subject path/readiness detail live in
     Learn, decks in Flashcards, exam plan in Exam Ready, reminder +
     week XP + install in Account (More sheet). Nothing deleted. */
  const nextExam = d.exams.slice().sort((a, b) => a.date < b.date ? -1 : 1)[0];
  const daysLeft = nextExam ? Math.max(0, Math.ceil((new Date(nextExam.date) - Date.now()) / 864e5)) : null;
  ensureData(d);
  const la = d.lastActivity;
  const dueCount = dueItems(d, null, null).length;
  const dailyDone = seDailyCount(d), dailyTarget = seDailyTarget(d);
  const jumpHref = (() => {
    if (!la) return '/app/study';
    const meta = la.meta || {};
    const topicQ = meta.topic ? '?topic=' + encodeURIComponent(meta.topic) : '';
    if (la.type === 'lesson' && meta.topic) return '/app/learn';
    if (la.type === 'coursework') return '/app/coursework';
    if (meta.mode === 'flip') return '/app/study/flip' + topicQ;
    if (meta.mode === 'test') return '/app/quizzes/test' + topicQ;
    if (meta.mode === 'match') return '/app/quizzes/match' + topicQ;
    return '/app/study' + topicQ;
  })();
  main.innerHTML = `
    ${head('Hey, ' + esc(u.name.split(' ')[0]), 'Here is your revision at a glance. Keep the streak alive.')}
    <p class="small hud-pills"><span class="sync-pill" id="sync-indicator">${esc(syncStatusLabel())}</span>
      <span class="hud-pill" title="Coins — earned studying, spend on keys and streak freezes">🪙 <b data-count-key="coins">0</b></span>
      <span class="hud-pill" title="Day streak">🔥 <b>${d.streak}</b></span>
      <span class="hud-pill" title="Hint keys">🔑 <b>${d.keys}</b></span>
      <a class="hud-pill live-pill" href="/app/live" data-link><span class="live-dot"></span>Live</a></p>
    <div class="card continue-card rb-board-card" data-lib="Libraries.dev border-beam (one per view) + BoardUI">
      <h2>${la ? 'Jump back in' : 'Ready when you are'}</h2>
      <p>${la ? esc(la.label) : 'Start your first study round — mixed questions, misses come back, everything free.'}
        ${d.streakInfo && d.streakInfo.freezes ? '<span class="badge badge-pop">' + d.streakInfo.freezes + ' streak freeze' + (d.streakInfo.freezes > 1 ? 's' : '') + ' banked</span>' : ''}</p>
      <p class="btn-row">
        <a class="btn btn-grad btn-lg" href="${esc(jumpHref)}" data-link>${la ? 'Continue studying' : 'Start studying'}</a>
        ${dueCount ? '<a class="btn btn-ghost btn-sm" href="/app/study?due=1&all=1" data-link>Review ' + dueCount + ' due</a>' : ''}
      </p>
      <div class="se-daily">
        <p class="small"><strong style="color:var(--heading)">Daily quest:</strong>
          ${Math.min(dailyDone, dailyTarget)}/${dailyTarget} questions
          ${dailyDone >= dailyTarget ? '· done for today 🎉' : ''}
          ${dueCount ? '· <strong style="color:var(--heading)">' + dueCount + ' due today</strong> across your subjects' : ''}</p>
        <div class="bar"><i style="width:${Math.min(100, dailyDone / dailyTarget * 100)}%"></i></div>
      </div>
    </div>
    <div class="card mt today-card"><h2>Today plan</h2><div id="today-plan">${loadingHTML('your today plan')}</div></div>
    <div class="stats stats-compact mt">
      <div class="card stat rb-board-stat"><div class="num"><span data-count-key="streak">0</span></div><div class="lbl">🔥 Day streak</div></div>
      <div class="card stat rb-board-stat"><div class="num"><span data-count-key="xp">0</span></div><div class="lbl">Total XP</div></div>
      <div class="card stat rb-board-stat"><div class="num" id="dash-readiness">—</div><div class="lbl">Readiness</div></div>
      <div class="card stat rb-board-stat"><div class="num">${nextExam ? '<span data-rb-num="'+daysLeft+'">0</span>' : dueCount}</div><div class="lbl">${nextExam ? 'Days to ' + esc(nextExam.subject) : 'Due today'}</div></div>
    </div>
    ${pwaInstallCardHTML(true)}`;
  wirePwaInstallCard(main);
  maybeNotifyReminder(d);
  animateCount(main.querySelector('[data-count-key="streak"]'), d.streak);
  animateCount(main.querySelector('[data-count-key="xp"]'), d.xp);
  animateCount(main.querySelector('[data-count-key="coins"]'), d.coins);
  /* streak repair (real data, honest empty state) */
  ensureData(d);
  if (d.streakInfo.repairFor === todayStr(-1) && d.streakInfo.prevStreak > 1) {
    const card = document.createElement('div');
    card.className = 'card mt';
    card.innerHTML = `<h2>Missed yesterday?</h2><p>No stress — repair your
      ${d.streakInfo.prevStreak}-day streak free, once. Study anything today to keep it going.</p>
      <p class="btn-row"><button class="btn btn-green" id="repair-streak">Repair streak free</button></p>`;
    main.querySelector('.continue-card').after(card);
    card.querySelector('#repair-streak').onclick = () => {
      d.streak = d.streakInfo.prevStreak;
      d.streakInfo.repairFor = null;
      touchStreak(d); saveData(d);
      toast('Streak repaired — ' + d.streak + ' days.', 'success');
      viewDashboard(main, u, d);
    };
  }
  loadCatalog().then(async catalog => {
    /* Today plan across ALL chosen subjects, one compact row each. */
    try {
      const courses = chosenCourses(d, catalog);
      const perSubject = Math.max(3, Math.round(dailyTarget / courses.length));
      const rows = [];
      for (const c of courses) {
        try {
          const { core } = await loadCourseData(c);
          const pool = seBuildItems(core);
          const due = pool.filter(i => seIsDue(d, c, i)).length;
          const readiness = readinessRows(d, c, core, pool);
          const weak = readiness.slice().sort((a, b) =>
            (a.pct == null ? -1 : a.pct) - (b.pct == null ? -1 : b.pct))[0];
          rows.push({ c, due, weak });
        } catch (e) {}
      }
      const tp = $('#today-plan');
      if (tp) {
        const nextExamRow = nextExam
          ? `<p class="small"><strong style="color:var(--heading)">${daysLeft} days to ${esc(nextExam.subject)}</strong>${daysLeft <= 14 ? ' — cram mode: weakest high-yield topics first.' : ''}</p>` : '';
        tp.innerHTML = nextExamRow + (rows.length ? rows.map(({ c, due, weak }) =>
          `<div class="row today-row"><span class="today-meta"><strong style="color:var(--heading)">${esc(c.subject)}</strong>
            <span class="small">${perSubject} Q today${due ? ' · ' + due + ' due' : ''}${weak ? ' · weakest: ' + esc(weak.title) + (weak.pct != null ? ' (' + weak.pct + '%)' : '') : ''}</span></span>
            <a class="btn btn-grad btn-sm" href="/app/study?course=${encodeURIComponent(courseKey(c))}${weak ? '&topic=' + encodeURIComponent(weak.title) : ''}" data-link>Study</a></div>`).join('')
          : '<p>Pick subjects in setup and your daily plan appears here.</p>');
      }
    } catch (e) { const tp = $('#today-plan'); if (tp) tp.innerHTML = errorHTML('your today plan'); }
    /* Compact readiness stat: whole-course average, unstarted units
       count as 0 (detail by unit lives in Learn). */
    try {
      const course = currentCourse(d, catalog);
      const { core } = await loadCourseData(course);
      const rows = readinessRows(d, course, core, seBuildItems(core));
      const el = $('#dash-readiness');
      if (el && rows.length) {
        el.textContent = Math.round(rows.reduce((n, r) => n + (r.pct || 0), 0) / rows.length) + '%';
      }
    } catch (e) {}
  }).catch(() => {});
}

/* ---------------- Exam Ready planner ---------------- */
function viewPlanner(main, d) {
  const today = new Date().toISOString().slice(0, 10);
  let course = null;
  main.innerHTML = `
    ${head('Exam Ready', 'Tell us the exact exam date. Your plan is personalised: weakest high-yield topics first, built backwards from the date. Inside 14 days it switches to cram mode — triaged topics and compressed review intervals.')}
    <div id="planner-picker"></div>
    <div class="card mt"><h2>Add an exam</h2>
      <form id="exam-form">
        <label for="e-date">Exam date</label>
        <input id="e-date" type="date" required min="${today}" value="${(() => {
          const w = (d.onboarding && d.onboarding.examWindow) || '';
          const m = { 'January 2027': '2027-01-15', 'May/June 2027': '2027-05-15',
                      'January 2028': '2028-01-15', 'May/June 2028': '2028-05-15' }[w];
          return m && m > today ? m : '';
        })()}">
        <label for="e-per">Sessions per week</label>
        <select id="e-per">${[2,3,4,5].map(n => {
          const goal = d.onboarding && d.onboarding.dailyGoalMins;
          const def = goal >= 60 ? 5 : goal >= 30 ? 4 : goal >= 20 ? 3 : goal ? 2 : 3;
          return `<option ${n === def ? 'selected' : ''}>${n}</option>`;
        }).join('')}</select>
        <p class="mt"><button class="btn btn-grad" type="submit">Build my plan</button></p>
      </form></div>
    <div id="exam-list" class="mt"></div>`;
  mountCoursePicker($('#planner-picker'), d, c => { course = c; });
  function drawList() {
    const listEl = $('#exam-list');
    if (!listEl) return;
    listEl.innerHTML = d.exams.length ? d.exams.map((x, xi) => {
      const left = Math.max(0, Math.ceil((new Date(x.date) - Date.now()) / 864e5));
      return `<div class="card mt exam-card" data-exam="${xi}"><h2>${esc(x.subject)} <span class="badge">${esc(x.level)}</span>
        <span class="badge amber">${left} days left</span>${x.cram || left <= 14 ? ' <span class="badge red">Cram mode</span>' : ''}</h2>
        <p class="small">Exam date: ${esc(x.date)} · ${x.perWeek} sessions/week</p>
        <div class="session-list" data-exam-list="${xi}">
        ${x.plan.map((s, si) => `<div class="swipe-wrap session-wrap" data-index="${si}">
          <div class="swipe-actions">
            <button type="button" class="swipe-act act-done" data-swipe-done="${xi}:${si}">${s.done ? 'Undo' : 'Done'}</button>
            <button type="button" class="swipe-act act-del" data-del-session="${xi}:${si}">Delete</button>
          </div>
          <div class="row swipe-front"><span><input type="checkbox" class="toggle-check" data-done="${xi}:${si}" ${s.done ? 'checked' : ''}
            style="width:auto;margin-right:9px" aria-label="Mark session done"><strong style="color:var(--heading)">${esc(s.topic)}</strong>
            <br><span class="small">${esc(s.when)} · ${s.mins} mins</span></span>
            <span class="row-tools"><a class="btn btn-green btn-sm" href="/app/study?topic=${encodeURIComponent(s.topic)}" data-link>Study</a>${s.done ? '<span class="badge">Done +20 XP</span>' : ''}
            <button type="button" class="mini-btn" data-move-session="${xi}:${si}:-1" aria-label="Move session up" ${si === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" class="mini-btn" data-move-session="${xi}:${si}:1" aria-label="Move session down" ${si === x.plan.length - 1 ? 'disabled' : ''}>↓</button>
            <button type="button" class="mini-btn drag-handle" aria-label="Drag to reorder session" title="Drag to reorder">⠿</button>
            <button type="button" class="mini-btn" data-del-session="${xi}:${si}" aria-label="Delete session">✕</button></span></div>
        </div>`).join('')}
        </div>
        <p class="btn-row"><button class="btn btn-ghost btn-sm" data-del="${xi}">Delete exam</button></p></div>`;
    }).join('') : '<div class="card empty">No exams yet — add your first one above.</div>';
    attachSwipes(listEl);
    const toggleDone = (xi, si, checked) => {
      const sess = d.exams[xi] && d.exams[xi].plan[si];
      if (!sess) return;
      if (checked && !sess.done) { sess.done = true; addXP(d, 20); toast('+20 XP — session done!', 'success'); }
      if (!checked) sess.done = false;
      saveData(d); drawList();
    };
    main.querySelectorAll('[data-done]').forEach(cb => cb.onchange = () => {
      const [xi, si] = cb.dataset.done.split(':').map(Number);
      toggleDone(xi, si, cb.checked);
    });
    main.querySelectorAll('[data-swipe-done]').forEach(b => b.onclick = () => {
      const [xi, si] = b.dataset.swipeDone.split(':').map(Number);
      toggleDone(xi, si, !(d.exams[xi] && d.exams[xi].plan[si] && d.exams[xi].plan[si].done));
    });
    /* items 14+15: delete session/exam collapses away, undo restores */
    main.querySelectorAll('[data-del-session]').forEach(b => b.onclick = () => {
      const [xi, si] = b.dataset.delSession.split(':').map(Number);
      const wrap = b.closest('.session-wrap');
      collapseThen(wrap, () => {
        if (!d.exams[xi]) return;
        const removed = d.exams[xi].plan.splice(si, 1)[0];
        saveData(d); drawList();
        toast('Session deleted.', null, { actionLabel: 'Undo', duration: 6000, onAction: () => {
          if (d.exams[xi]) { d.exams[xi].plan.splice(si, 0, removed); saveData(d); drawList(); }
        } });
      });
    });
    main.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
      const xi = Number(b.dataset.del);
      collapseThen(b.closest('.exam-card'), () => {
        const removed = d.exams.splice(xi, 1)[0];
        saveData(d); drawList();
        toast('Exam deleted.', null, { actionLabel: 'Undo', duration: 6000, onAction: () => {
          d.exams.splice(xi, 0, removed); saveData(d); drawList();
        } });
      });
    });
    /* item 24: drag-lift + up/down reorder, order persists in the state blob */
    main.querySelectorAll('[data-move-session]').forEach(b => b.onclick = () => {
      const [xi, si, dir] = b.dataset.moveSession.split(':').map(Number);
      const plan = d.exams[xi] && d.exams[xi].plan;
      if (!plan || !plan[si + dir]) return;
      [plan[si], plan[si + dir]] = [plan[si + dir], plan[si]];
      saveData(d); drawList();
    });
    listEl.querySelectorAll('.session-list').forEach(sl => {
      const xi = Number(sl.dataset.examList);
      attachDragReorder(sl, '.session-wrap', '.drag-handle', order => {
        const plan = d.exams[xi] && d.exams[xi].plan;
        if (!plan || order.length !== plan.length) { drawList(); return; }
        d.exams[xi].plan = order.map(i => plan[i]);
        saveData(d); drawList();
      });
    });
  }
  drawList();
  $('#exam-form').onsubmit = async e => {
    e.preventDefault();
    if (!course) return toast('Subjects are still loading — try again in a second.', 'error');
    const date = $('#e-date').value, perWeek = Number($('#e-per').value);
    const days = Math.ceil((new Date(date) - Date.now()) / 864e5);
    if (days < 1) return toast('Pick a future exam date.', 'error');
    /* Personalised triage: rank units by weakness x yield (exam-question
       count), weakest high-yield first. Cram mode (<=14 days) allocates
       more sessions to the top units and compresses spacing. */
    let ranked = [];
    try {
      const { core } = await loadCourseData(course);
      const pool = seBuildItems(core);
      const rows = readinessRows(d, course, core, pool);
      ranked = core.topics.map((t, ti) => {
        const yieldCount = pool.filter(i => i.kind === 'question' && i.topic === t.title).length;
        const pct = rows[ti] && rows[ti].pct != null ? rows[ti].pct : 0;
        const weakPicked = (d.weakTopics || []).some(w => w.endsWith(': ' + t.title));
        return { title: t.title, score: (100 - pct) * (1 + yieldCount) * (weakPicked ? 1.5 : 1) };
      }).sort((a, b) => b.score - a.score);
    } catch (err) { /* fall back below */ }
    if (!ranked.length) ranked = ['Core knowledge', 'Exam technique', 'Past paper practice']
      .map(title => ({ title, score: 1 }));
    const cram = days <= 14;
    const total = cram
      ? Math.max(4, Math.min(28, days * 2))
      : Math.max(3, Math.min(30, Math.round((days / 7) * perWeek)));
    /* Weighted topic sequence: top-ranked units repeat most. */
    const bag = [];
    ranked.forEach((r, ri) => {
      const weight = Math.max(1, Math.round((ranked.length - ri) / Math.max(1, ranked.length / 3)));
      for (let w = 0; w < weight; w++) bag.push(r.title);
    });
    const plan = [];
    for (let i = 0; i < total; i++) {
      const when = new Date(Date.now() + (days * (i + 1) / (total + 1)) * 864e5);
      plan.push({
        topic: bag[i % bag.length],
        when: when.toISOString().slice(0, 10), mins: i === total - 1 ? 60 : 35, done: false
      });
    }
    d.exams.push({ subject: course.subject, level: course.level, board: course.boardLabel, date, perWeek, cram, plan });
    saveData(d); drawList();
    toast((cram ? 'Cram plan built: ' : 'Plan built: ') + total + ' sessions, weakest high-yield topics first, before your ' + course.subject + ' exam.', 'success');
  };
}

/* ---------------- flashcards ---------------- */

/* ================================================================
   STUDY ENGINE — one question loop for Learn / Flashcards / Quizzes
   (Gizmo/Quizlet study, 20 Dec 2026). Formats generated from the
   existing backend: glossary, keyPoints, misconceptions,
   flashcards, exam questions. Everything free, no hearts/lockout.
   Pure logic first (testable in Node via tools/test-study-engine.mjs),
   then the round/flip/test/match/lesson UI.
   ================================================================ */
const SE_FORMATS = ['mcq', 'cloze', 'typed', 'truefalse', 'matching', 'exam'];
function seDefaultSettings() {
  return { mcq: true, cloze: true, typed: true, truefalse: true,
           matching: true, exam: true, hideOptions: false };
}
function seNorm(s) {
  return String(s == null ? '' : s).toLowerCase()
    .replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ').trim()
    .replace(/^(the|a|an) /, '');
}
function seEditDist(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}
/* Forgiving typed grading: case/punctuation/articles ignored, small
   typos accepted, aliases/synonyms accepted, word order for short
   answers tolerated. Conceptually different answers still fail. */
function seGradeTyped(input, answer, aliases) {
  const got = seNorm(input);
  if (!got) return false;
  const cands = [answer].concat(aliases || []).map(seNorm).filter(Boolean);
  for (const want of cands) {
    if (got === want) return true;
    const gw = got.split(' '), ww = want.split(' ');
    if (gw.length === ww.length && gw.slice().sort().join(' ') === ww.slice().sort().join(' ')) return true;
    const tol = want.length <= 4 ? 0 : want.length <= 22 ? 1 : 2;
    if (tol && Math.abs(got.length - want.length) <= tol && seEditDist(got, want) <= tol) return true;
    /* contained key phrase: "it is limited liability" for "limited liability" */
    if (want.length >= 5 && (' ' + got + ' ').includes(' ' + want + ' ')) return true;
  }
  return false;
}
function seAliasesFor(term) {
  const t = String(term || '');
  const out = [];
  const paren = t.match(/\(([^)]+)\)/);
  if (paren) { out.push(paren[1]); out.push(t.replace(/\s*\([^)]+\)/, '')); }
  t.split(/\s*\/\s*/).forEach(p => { if (p && p !== t) out.push(p); });
  return out;
}
function seFindTopic(core, text) {
  const hay = String(text || '').toLowerCase();
  if (!hay) return { topic: '', subtopic: '' };
  for (const t of core.topics || []) {
    for (const st of t.subtopics || []) {
      const blob = (st.title + ' ' + (st.keyPoints || []).join(' ') + ' ' + st.notes).toLowerCase();
      if (blob.includes(hay)) return { topic: t.title, subtopic: st.title };
    }
  }
  return { topic: '', subtopic: '' };
}

/* Misconception polarity (audit roadmap, 21 Dec 2026). The data mixes
   false statements ("Automation always improves quality") with true
   corrections ("Marketing is not just advertising") and behaviour
   fragments ("Treating heritage as only old buildings"). Serving all
   as "False" taught wrong answers, so only confidently classified
   statements become true/false questions; the rest stay paused.
   Runtime classifier (no 21MB data re-push): validated on a
   hand-labelled random sample of 100 misconceptions across subjects
   (seed 21): 30 confidently classified, 30/30 correct; 70 paused as
   ambiguous. Corpus: ~1,219 true-corrections + ~223 false-statements
   served of 5,184; the rest remain unserved until tagged in data. */
function seMisconceptionPolarity(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  if (/^(treating|using|assuming|saying|confusing|ignoring|forgetting|writing|listing|copying|calling|claiming|describing|applying|keeping|romanticising|attempting|adding|crediting|retelling|increasing|giving|choosing|mixing|believing|thinking|presenting|reading|looking|focusing|relying|depending|starting|ending|leaving|putting|taking|making|doing|getting|showing|telling|asking|answering|working|studying|installing|restoring|setting)\b/i.test(t)) return null;
  const neg = /\b(is not|are not|does not|do not|did not|isn't|aren't|doesn't|don't|cannot|can't|won't|not just|not only|not always|not automatically|not necessarily|not the same|not mainly|not simply|not enough)\b|,\s*not\s|\bnot\s+'|^not all\b|\bdo have\b|\bstill (contain|respire|need)\b/i;
  if (/rather than/i.test(t) || t.includes(' — ')) return neg.test(t) ? 'true' : null;
  if (neg.test(t)) return 'true';
  if (/\bnever proves\b|\balone\b/i.test(t)) return null;
  if (/\bonly (comparable|valid|safe|possible|meaningful)\b/i.test(t)) return null;
  const overclaim = /(\balways\b|\b(is|are) only\b|\bonly (when|by|makes?|does|do)\b|\bproves\b|\bunlimited\b|\bentirely\b|\bautomatically\b|\bevery\b[^.]*\bcan\b|\ball\b[^.]*\bsame\b|\bwhenever\b|\bfixes every\b|\bimproves all\b|\bguarantees?\b)/i;
  const verb = /\b(is|are|means?|proves?|improves?|fixes|can|should|contains?|stores?|do|does|has|have|gives?|makes?|counts?|need|learn|used|improve|breaks?)\b/i;
  if (overclaim.test(t) && verb.test(t)) return 'false';
  return null;
}
/* Difficulty proxy (honest: data has no tier field). Exam questions by
   type+marks; terms/flashcards = recall basics; keypoints/misconceptions
   = middle. Used to order/filter rounds by tier+target, never shown as
   an official grade. */
function seItemDifficulty(item) {
  if (item.kind === 'question') {
    const type = String(item.qtype || '').toLowerCase();
    const marks = item.marks || 2;
    if (/evaluate|extended|essay/.test(type) || marks >= 6) return 3;
    if (/explain|analyse|analyze|discuss|compare/.test(type) || marks >= 3) return 2;
    return 1;
  }
  if (item.kind === 'keypoint' || item.kind === 'misconception') return 2;
  return 1;
}
/* Learner profile from onboarding: tier + target + confidence decide
   stretch (grade 8-9 / A* / D*), essentials (Foundation / Pass aim /
   struggling) or standard rounds. */
function seProfile(d) {
  const o = (d && d.onboarding) || {};
  const target = String(o.targetGrade || '');
  const tier = String(o.tier || '');
  const conf = o.confidence && typeof o.confidence === 'object'
    ? Object.values(o.confidence) : [];
  const struggling = conf.length && conf.filter(c => c === 'Struggling').length >= Math.ceil(conf.length / 2);
  if (/Grade [89]|A\*|Distinction/.test(target) || tier === 'Stretch' || /Distinction/.test(tier) ||
      (tier === 'Higher' && /Grade [789]/.test(target))) return 'stretch';
  if (tier === 'Foundation' || /Pass/.test(tier) || target === 'Pass' || target === 'Grade 5' || struggling) return 'essentials';
  return 'standard';
}
/* Build the item pool for a course core. Item:
   {id, kind, term, definition, prompt, answer, topic, subtopic,
    explain, aliases, outcomeKind, outcomeText, marks, markingPoints,
    modelAnswer} */
function seBuildItems(core) {
  const items = [];
  const gloss = core.glossary || [];
  gloss.forEach(g => {
    if (!g.term || !g.definition) return;
    const where = seFindTopic(core, g.term);
    items.push({
      id: 'term:' + itemId(g.term), kind: 'term',
      term: g.term, definition: g.definition,
      prompt: g.term, answer: g.definition,
      topic: where.topic, subtopic: where.subtopic,
      explain: g.term + ' — ' + g.definition + (g.example ? ' Example: ' + g.example : ''),
      aliases: seAliasesFor(g.term),
      outcomeKind: 'term', outcomeText: g.term
    });
  });
  (core.topics || []).forEach(t => (t.subtopics || []).forEach(st => {
    (st.keyPoints || []).forEach(kp => {
      if (!kp || kp.length < 8) return;
      items.push({
        id: 'kp:' + itemId(t.title + st.title + kp), kind: 'keypoint',
        term: '', definition: kp, prompt: kp, answer: kp,
        topic: t.title, subtopic: st.title,
        explain: kp + ' (' + t.title + ' → ' + st.title + ')',
        aliases: [], outcomeKind: 'keypoint', outcomeText: kp
      });
    });
    (st.misconceptions || []).forEach(mc => {
      if (!mc || mc.length < 8) return;
      items.push({
        id: 'mc:' + itemId(t.title + st.title + mc), kind: 'misconception',
        term: '', definition: mc, prompt: mc, answer: mc,
        polarity: seMisconceptionPolarity(mc),
        topic: t.title, subtopic: st.title,
        explain: 'Watch out: ' + mc + ' (' + t.title + ' → ' + st.title + ')',
        aliases: [], outcomeKind: 'misconception', outcomeText: mc
      });
    });
  }));
  (core.flashcards || []).forEach(c => {
    if (!c.front || !c.back) return;
    const where = c.topic ? { topic: c.topic, subtopic: '' } : seFindTopic(core, '');
    items.push({
      id: 'fc:' + itemId(c.front), kind: 'flashcard',
      term: c.front, definition: c.back,
      prompt: c.front, answer: c.back,
      topic: c.topic || where.topic, subtopic: where.subtopic,
      explain: c.front + ' ' + c.back,
      aliases: [], outcomeKind: 'flashcard', outcomeText: c.front
    });
  });
  (core.questions || []).forEach(q => {
    if (!q.stem) return;
    items.push({
      id: 'q:' + itemId(q.stem), kind: 'question',
      term: '', definition: q.modelAnswer || (q.markingPoints || []).join('; '),
      prompt: q.stem, answer: q.modelAnswer || '',
      topic: q.topic || '', subtopic: '',
      explain: (q.markingPoints || []).join('; '),
      aliases: [], outcomeKind: 'question', outcomeText: q.stem,
      marks: q.marks || null, markingPoints: q.markingPoints || [],
      modelAnswer: q.modelAnswer || '', qtype: q.type || ''
    });
  });
  return items;
}
function seDeckItems(deck) {
  return (deck.cards || []).map((c, i) => ({
    id: 'deck:' + itemId(deck.title + c.q), kind: 'deckcard',
    term: c.q, definition: c.a, prompt: c.q, answer: c.a,
    topic: deck.title, subtopic: '', explain: c.q + ' — ' + c.a,
    aliases: [], outcomeKind: 'deckcard', outcomeText: deck.title + '|' + c.q,
    cardIndex: i
  }));
}
function seOutcomeKey(course, item) {
  return (course ? courseKey(course) : 'own-deck') + '|' + item.outcomeKind + '|' + itemId(item.outcomeText);
}
function seStageOf(d, course, item) {
  const o = d.outcomes && d.outcomes[seOutcomeKey(course, item)];
  return o ? (o.stage || 0) : 0;
}
function seIsDue(d, course, item) {
  const o = d.outcomes && d.outcomes[seOutcomeKey(course, item)];
  return !!(o && (o.right + o.wrong) > 0 && o.due <= todayStr());
}
function seSeen(d, course, item) {
  const o = d.outcomes && d.outcomes[seOutcomeKey(course, item)];
  return !!(o && (o.right + o.wrong) > 0);
}
/* Cloze: blank a glossary term inside a sentence (Gizmo highlight model). */
function seCloze(text, glossTerms) {
  const s = String(text || '');
  const terms = (glossTerms || []).filter(t => t && t.length >= 4)
    .sort((a, b) => b.length - a.length);
  for (const term of terms) {
    const idx = s.toLowerCase().indexOf(term.toLowerCase());
    if (idx >= 0 && s.length > term.length + 12) {
      return { text: s.slice(0, idx) + '_____' + s.slice(idx + term.length),
               answer: s.slice(idx, idx + term.length) };
    }
  }
  return null;
}
function seDistractors(pool, correct, n, pick) {
  const seen = new Set([seNorm(correct)]);
  const out = [];
  for (const cand of shuffle(pool)) {
    const v = pick(cand);
    if (!v || seen.has(seNorm(v))) continue;
    seen.add(seNorm(v)); out.push(v);
    if (out.length >= n) break;
  }
  return out;
}
/* One question from one item. stage drives escalation:
   0/new = MCQ, 1/familiar = cloze or true/false, 2+ = typed recall.
   Falls back through enabled formats until one can be built. */
function seMakeQuestion(item, pool, glossTerms, stage, settings, forceFormat) {
  /* Misconceptions: only confidently polarity-classified statements
     become true/false (see seMisconceptionPolarity). Ambiguous ones
     build no question in any format — a cloze blank inside a false
     statement would present it as fact just as surely. */
  const s0 = Object.assign(seDefaultSettings(), settings || {});
  if (item.kind === 'misconception') {
    if (!item.polarity || !s0.truefalse) return null;
    return { item, format: 'truefalse', prompt: item.prompt,
      answer: item.polarity === 'true' ? 'True' : 'False',
      why: item.polarity === 'true'
        ? 'This one is a correct idea — a common trap is believing the opposite.'
        : 'This is the misconception. The correction: ' + item.prompt.replace(/\b(always|entirely|automatically|unlimited)\b/i, 'not always') + ' — check the lesson notes for the full picture.' };
  }
  const s = Object.assign(seDefaultSettings(), settings || {});
  const terms = pool.filter(i => i.kind === 'term' || i.kind === 'deckcard');
  const tryFormats = [];
  if (forceFormat) tryFormats.push(forceFormat);
  if (stage >= 2) tryFormats.push('typed', 'cloze', 'mcq', 'truefalse');
  else if (stage === 1) tryFormats.push('cloze', 'truefalse', 'mcq', 'typed');
  else tryFormats.push('mcq', 'truefalse', 'cloze', 'typed');
  for (const fmt of [...new Set(tryFormats)]) {
    if (!s[fmt] && fmt !== forceFormat) continue;
    if (fmt === 'exam' && item.kind === 'question') {
      return { item, format: 'exam', prompt: item.prompt };
    }
    if (item.kind === 'question') continue; // exam stems only via exam/test
    if (fmt === 'mcq') {
      if (item.kind === 'term') {
        const reverse = Math.random() < 0.5;
        if (reverse) {
          const ds = seDistractors(terms, item.term, 3, i => i.term);
          if (ds.length >= 2) return { item, format: 'mcq', reverse: true,
            prompt: 'Which term means: “' + item.definition + '”?',
            options: shuffle([item.term].concat(ds)), answer: item.term,
            why: item.term + ' — ' + item.definition,
            optionWhy: Object.fromEntries(terms.filter(i => ds.includes(i.term))
              .map(i => [i.term, i.term + ' means: ' + i.definition])) };
        } else {
          const sameTopic = terms.filter(i => i.topic && i.topic === item.topic);
          const ds = seDistractors(sameTopic.length >= 4 ? sameTopic : terms,
            item.definition, 3, i => i.definition);
          if (ds.length >= 2) return { item, format: 'mcq',
            prompt: 'What is ' + item.term + '?',
            options: shuffle([item.definition].concat(ds)), answer: item.definition,
            why: item.term + ' — ' + item.definition,
            optionWhy: Object.fromEntries(terms.filter(i => ds.includes(i.definition))
              .map(i => [i.definition, 'That describes ' + i.term + '.'])) };
        }
      } else if (item.kind === 'flashcard' || item.kind === 'deckcard') {
        const others = pool.filter(i => i.kind === item.kind);
        const ds = seDistractors(others, item.answer, 3, i => i.answer);
        return { item, format: 'mcq',
          prompt: item.prompt, options: shuffle([item.answer].concat(ds)),
          answer: item.answer, why: item.explain || item.answer };
      }
    }
    if (fmt === 'cloze') {
      const source = item.kind === 'term' ? item.definition
        : item.kind === 'flashcard' || item.kind === 'deckcard' ? item.answer
        : item.prompt;
      const cz = seCloze(source, item.kind === 'term' ? [item.term] : glossTerms);
      if (cz) return { item, format: 'cloze',
        prompt: 'Fill in the blank: ' + cz.text, answer: cz.answer,
        why: item.explain || cz.text.replace('_____', cz.answer),
        aliases: item.kind === 'term' ? item.aliases : seAliasesFor(cz.answer) };
      if (item.kind === 'term' && item.definition.length > 20) {
        return { item, format: 'cloze',
          prompt: 'Fill in the blank: _____ — ' + item.definition,
          answer: item.term, aliases: item.aliases,
          why: item.term + ' — ' + item.definition };
      }
    }
    if (fmt === 'typed') {
      if (item.kind === 'term') return { item, format: 'typed',
        prompt: 'Type the term: “' + item.definition + '”',
        answer: item.term, aliases: item.aliases,
        why: item.term + ' — ' + item.definition };
      if ((item.kind === 'flashcard' || item.kind === 'deckcard') &&
          item.answer.split(/\s+/).length <= 8) {
        return { item, format: 'typed', prompt: item.prompt,
          answer: item.answer, aliases: [], why: item.explain || item.answer };
      }
    }
    if (fmt === 'truefalse') {
      /* Misconceptions handled at the top of this function, only when
         polarity is confidently classified. */
      if (item.kind === 'misconception') continue;
      if (item.kind === 'keypoint') return { item, format: 'truefalse',
        prompt: item.prompt, answer: 'True', why: item.explain || item.prompt };
      if (item.kind === 'term') {
        const other = shuffle(terms.filter(i => i.id !== item.id))[0];
        if (other && Math.random() < 0.5) return { item, format: 'truefalse',
          prompt: item.term + ' means: ' + other.definition, answer: 'False',
          why: 'That definition belongs to ' + other.term + '. ' +
            item.term + ' — ' + item.definition };
        return { item, format: 'truefalse',
          prompt: item.term + ' means: ' + item.definition, answer: 'True',
          why: item.term + ' — ' + item.definition };
      }
    }
  }
  return null;
}
function seMatchingQuestion(pool, n) {
  const terms = shuffle(pool.filter(i => i.kind === 'term' || i.kind === 'deckcard'))
    .slice(0, n || 5);
  if (terms.length < 4) return null;
  return { format: 'matching', item: terms[0], pairs: terms.map(i => ({
    id: i.id, left: i.kind === 'term' ? i.term : i.prompt,
    right: i.definition, item: i })) };
}
/* Build a round queue: due first, then weak, then new; distinct items;
   one matching question slotted in when enabled. */
function seBuildRound(d, course, pool, opts) {
  opts = opts || {};
  const count = opts.count || 10;
  const settings = Object.assign(seDefaultSettings(), opts.settings || {});
  const glossTerms = pool.filter(i => i.kind === 'term').map(i => i.term);
  let items = pool.filter(i => opts.includeExam || i.kind !== 'question');
  if (opts.topic) {
    const t = opts.topic.toLowerCase();
    /* Exact topic first; fuzzy substring only as fallback, and never for
       short topic codes — a flashcard tagged "B" substring-matches any
       unit title containing the letter b, flooding topic rounds with
       off-topic cards. Misconceptions don't count toward the pool size
       because they build no question (polarity untagged). */
    const exact = items.filter(i => (i.kind !== 'misconception' || i.polarity) &&
      (i.topic || '').toLowerCase() === t);
    if (exact.length >= 4) items = exact;
    else {
      const filtered = items.filter(i => {
        const it = (i.topic || '').toLowerCase();
        return it === t || it.includes(t) || (it.length >= 4 && t.includes(it));
      });
      if (filtered.length >= 4) items = filtered;
    }
  }
  if (opts.subtopic) {
    const filtered = items.filter(i => i.subtopic === opts.subtopic);
    if (filtered.length >= 3) items = filtered;
  }
  if (opts.onlyIds) items = items.filter(i => opts.onlyIds.includes(i.id));
  const rank = i => {
    const o = d.outcomes && d.outcomes[seOutcomeKey(course, i)];
    if (o && (o.right + o.wrong) > 0 && o.due <= todayStr()) return 0; // due
    if (o && o.wrong > o.right) return 1;                               // weak
    if (!o || !(o.right + o.wrong)) return 2;                           // new
    return 3;                                                           // known, not due
  };
  /* Tier/target profile: stretch prioritises hard applied questions,
     essentials prioritises recall/method basics and holds back long
     exam questions until basics land. Difficulty is a proxy (type +
     marks), not an official tier — see seItemDifficulty. */
  const profile = opts.profile || seProfile(d);
  if (profile === 'essentials') {
    const basics = items.filter(i => seItemDifficulty(i) <= 2);
    if (basics.length >= count) items = basics;
  }
  const diffScore = i => {
    const diff = seItemDifficulty(i);
    if (profile === 'stretch') return -diff;
    if (profile === 'essentials') return diff;
    return Math.abs(diff - 2);
  };
  const ordered = shuffle(items).sort((a, b) =>
    (rank(a) - rank(b)) || (diffScore(a) - diffScore(b)));
  const queue = [];
  const used = new Set();
  for (const item of ordered) {
    if (queue.length >= count) break;
    if (used.has(item.id)) continue;
    const stage = opts.forceStage != null ? opts.forceStage : seStageOf(d, course, item);
    const q = seMakeQuestion(item, pool, glossTerms, stage, settings,
      item.kind === 'question' ? 'exam' : null);
    if (!q) continue;
    q.tag = seIsDue(d, course, item) ? 'Due'
      : !seSeen(d, course, item) ? 'New'
      : stage >= 2 ? 'Mastered?' : 'Familiar';
    q.stage = stage;
    queue.push(q); used.add(item.id);
  }
  /* Daily rounds must include applied exam questions, not only recall
     (audit High): slot in up to 2 (3 on stretch) explain/evaluate/
     analyse questions, replacing the tail of the queue if full. */
  if (opts.includeExam && settings.exam && !opts.onlyIds) {
    const wantExam = profile === 'stretch' ? 3 : 2;
    const haveExam = queue.filter(q => q.format === 'exam').length;
    if (haveExam < wantExam) {
      const examPool = ordered.filter(i => i.kind === 'question' && !used.has(i.id) &&
        (profile !== 'essentials' || seItemDifficulty(i) <= 2));
      for (const item of examPool) {
        if (queue.filter(q => q.format === 'exam').length >= wantExam) break;
        const q = seMakeQuestion(item, pool, glossTerms, seStageOf(d, course, item), settings, 'exam');
        if (!q) continue;
        q.tag = seIsDue(d, course, item) ? 'Due' : 'Exam';
        q.stage = seStageOf(d, course, item);
        if (queue.length >= count) {
          /* replace distinct tail slots, never an exam/matching slot */
          let slot = queue.length - 1;
          while (slot > 0 && (queue[slot].format === 'exam' || queue[slot].format === 'matching')) slot--;
          queue[slot] = q;
        } else queue.push(q);
        used.add(item.id);
      }
    }
  }
  if (settings.matching && !opts.noMatching && queue.length >= 6) {
    const mq = seMatchingQuestion(items, 5);
    if (mq) { mq.tag = 'Match'; queue.splice(Math.min(3, queue.length), 0, mq); }
  }
  return queue;
}
/* Mastery % for a set of items: stage-weighted over the WHOLE set.
   Unseen items count 0, so % reflects real coverage of the unit/course
   (the old best-40 denominator let 40 easy items show ~100% of a
   several-hundred-item pool — audit 21 Dec 2026). Exam questions are
   excluded (self-marked in Test mode) and misconceptions are excluded
   while they are not served (see seMakeQuestion), so neither drags or
   inflates the figure. */
function seMastery(d, course, items) {
  const usable = items.filter(i => i.kind !== 'question' &&
    (i.kind !== 'misconception' || i.polarity));
  if (!usable.length) return 0;
  const sum = usable.reduce((n, i) => n + Math.min(seStageOf(d, course, i), 4) / 4, 0);
  return Math.round(sum / usable.length * 100);
}
function seDailyTarget(d) {
  const mins = (d.onboarding && d.onboarding.dailyGoalMins) || 20;
  return mins >= 60 ? 50 : mins >= 30 ? 30 : mins >= 20 ? 20 : 10;
}
function seDailyCount(d) {
  ensureData(d);
  return d.dailyQuest && d.dailyQuest.date === todayStr() ? d.dailyQuest.count : 0;
}
function seBumpDaily(d, n) {
  ensureData(d);
  if (!d.dailyQuest || d.dailyQuest.date !== todayStr()) {
    d.dailyQuest = { date: todayStr(), count: 0 };
  }
  d.dailyQuest.count += (n || 1);
}
const StudyEngine = { seNorm, seGradeTyped, seBuildItems, seDeckItems,
  seMakeQuestion, seBuildRound, seMastery, seCloze, seMatchingQuestion,
  seStageOf, seIsDue, seDailyTarget, seDefaultSettings,
  seMisconceptionPolarity, seItemDifficulty, seProfile };
if (typeof globalThis !== 'undefined') globalThis.StudyEngine = StudyEngine;


/* ---------------- Study round UI ----------------
   opts: {course, core, pool, topic, subtopic, title, count, settings,
          includeExam, onlyIds, deck, onDone(result), onExit}
   result: {answered, correct, xp, misses:[item], forgottenCleared} */
function seSettings(d) {
  ensureData(d);
  d.studySettings = Object.assign(seDefaultSettings(), d.studySettings || {});
  return d.studySettings;
}
function seStarKey(course, item) {
  return (course ? courseKey(course) : 'own-deck') + '|' + item.id;
}
function seIsStarred(d, course, item) {
  ensureData(d);
  return !!(d.starred && d.starred[seStarKey(course, item)]);
}
function seToggleStar(d, course, item) {
  ensureData(d);
  const k = seStarKey(course, item);
  if (d.starred[k]) delete d.starred[k]; else d.starred[k] = true;
  saveData(d);
  return !!d.starred[k];
}
function mountStudyRound(zone, d, opts) {
  ensureData(d);
  const course = opts.course || null;
  const pool = opts.pool;
  const settings = Object.assign(seSettings(d), opts.settings || {});
  const glossTerms = pool.filter(i => i.kind === 'term').map(i => i.term);
  const topicItems = opts.topic
    ? pool.filter(i => (i.topic || '').toLowerCase() === opts.topic.toLowerCase())
    : pool;
  const masteryBefore = seMastery(d, course, topicItems.length ? topicItems : pool);
  let queue = seBuildRound(d, course, pool, {
    count: opts.count || 10, topic: opts.topic, subtopic: opts.subtopic,
    settings, includeExam: opts.includeExam, onlyIds: opts.onlyIds,
    noMatching: opts.noMatching
  });
  const total0 = queue.length;
  const result = { answered: 0, correct: 0, xp: 0, misses: [], forgottenCleared: 0 };
  const missedIds = new Set();
  let idx = 0, settingsOpen = false;
  let hearts = 10, correctRun = 0; // session lives — display only, never locks study
  if (!queue.length) {
    zone.innerHTML = `<div class="card empty"><h2>Nothing to study here yet</h2>
      <p>Try another topic or subject — everything is free.</p></div>`;
    if (opts.onDone) opts.onDone(result);
    return;
  }
  trackActivity(d, 'study', 'Study — ' + (opts.title || (course ? courseLabel(course) : 'deck')),
    opts.path || '/app/flashcards',
    { course: course ? courseKey(course) : null, topic: opts.topic || '', mode: opts.mode || 'round' });
  function xpFor(q, how) {
    const base = { typed: 12, cloze: 10, mcq: 8, truefalse: 6, exam: 10, matching: 10 }[q.format] || 8;
    if (how === 'first') return q.hintUsed ? Math.ceil(base / 2) : base;
    if (how === 'retry') return Math.max(1, Math.ceil(base / 4));
    if (how === 'override') return Math.ceil(base / 2);
    return 0;
  }
  function award(q, how) {
    const xp = xpFor(q, how);
    if (xp) { addXP(d, xp); result.xp += xp; }
    return xp;
  }
  function record(q, correct, typed) {
    recordOutcome(d, course, q.item.outcomeKind, q.item.outcomeText,
      q.item.topic, correct, { typed: !!typed });
    seBumpDaily(d, 1);
    touchStreak(d);
    saveData(d);
  }
  function requeue(q) {
    if (q.requeued) return;
    q.requeued = true;
    missedIds.add(q.item.id);
    if (!result.misses.some(m => m.id === q.item.id)) result.misses.push(q.item);
    const stage = Math.max(0, seStageOf(d, course, q.item));
    const easier = seMakeQuestion(q.item, pool, glossTerms,
      Math.min(stage, 1), settings, q.item.kind === 'question' ? 'exam' : null);
    if (easier) {
      easier.tag = 'Forgotten'; easier.isRequeue = true;
      const at = Math.min(queue.length, idx + 3);
      queue.splice(at, 0, easier);
    }
  }
  function finish() {
    document.removeEventListener('keydown', onKey);
    d.keys++; d.coins += 10; saveData(d); // round-complete bonus
    const masteryAfter = seMastery(d, course, topicItems.length ? topicItems : pool);
    const pct = result.answered ? Math.round(result.correct / result.answered * 100) : 0;
    zone.innerHTML = `<div class="card center se-complete">
      <h2>Round complete 🎉</h2>
      <div class="rb-demo-score" style="justify-content:center">${rbRingHTML(pct, 'Accuracy')}</div>
      <p style="font-size:19px"><strong style="color:var(--heading)">${result.correct}/${result.answered} correct</strong>
        · +${result.xp} XP · 🔑 +1 key · 🪙 +10 coins${result.forgottenCleared ? ' · ' + result.forgottenCleared + ' forgotten cleared' : ''}</p>
      <p class="small">${opts.topic ? esc(opts.topic) + ' mastery' : 'Mastery'}:
        ${masteryBefore}% → <strong style="color:var(--heading)">${masteryAfter}%</strong>
        · Daily quest ${Math.min(seDailyCount(d), seDailyTarget(d))}/${seDailyTarget(d)} questions</p>
      ${result.misses.length ? `<p class="small">Still to lock in: ${result.misses.slice(0, 5)
        .map(m => esc(m.term || m.prompt.slice(0, 60))).join(' · ')}</p>` : '<p class="small">No misses — clean round.</p>'}
      <p class="btn-row sticky-actions" style="justify-content:center">
        <button class="btn btn-grad btn-lg" id="se-next-round">Next round</button>
        ${result.misses.length ? '<button class="btn btn-green" id="se-review-misses">Review misses</button>' : ''}
        <button class="btn btn-ghost" id="se-done">Done</button></p></div>`;
    rbEnhance(zone);
    zone.querySelectorAll('[data-rb-ring]').forEach(r => rbSetRing(r, Number(r.dataset.rbRing) || 0));
    if (pct >= 70) rbClickSpark(zone.querySelector('.card'));
    zone.querySelector('#se-next-round').onclick = () =>
      mountStudyRound(zone, d, opts);
    const rm = zone.querySelector('#se-review-misses');
    if (rm) rm.onclick = () => mountStudyRound(zone, d, Object.assign({}, opts, {
      onlyIds: result.misses.map(m => m.id), count: result.misses.length,
      title: 'Review misses', noMatching: true }));
    zone.querySelector('#se-done').onclick = () => {
      if (opts.onDone) opts.onDone(result);
      else if (opts.onExit) opts.onExit();
      else go('/app');
    };
    if (opts.onRoundComplete) opts.onRoundComplete(result);
  }
  function explainHTML(q) {
    const cite = [q.item.topic, q.item.subtopic].filter(Boolean).join(' → ');
    return `<div class="se-explain" id="se-explain" hidden>
      <p>${esc(q.item.explain || q.answer || '')}</p>
      ${cite ? `<p class="small"><span class="badge">${esc(cite)}</span></p>` : ''}
      <p class="btn-row"><button type="button" class="btn btn-ghost btn-sm" id="se-ai-explain">Ask AI to explain</button></p>
      <div id="se-ai-out"></div></div>`;
  }
  function wireExplain(q) {
    const btn = zone.querySelector('#se-explain-btn');
    const box = zone.querySelector('#se-explain');
    if (btn && box) btn.onclick = () => { box.hidden = !box.hidden; };
    const ai = zone.querySelector('#se-ai-explain');
    if (ai) ai.onclick = async () => {
      const out = zone.querySelector('#se-ai-out');
      ai.disabled = true; ai.textContent = 'Asking AI…';
      let reply = null;
      try {
        const r = await fetch('/api/tutor', { method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ mode: 'ask',
            message: 'Explain this simply with one example: ' +
              (q.item.term || q.prompt) + ' — ' + (q.item.explain || ''),
            context: { course: course ? courseLabel(course) : '',
              snippets: [q.item.explain || ''] } }) });
        const j = await r.json().catch(() => null);
        if (r.ok && j && j.reply) reply = j.reply;
      } catch (e) {}
      out.innerHTML = reply
        ? `<div class="se-ai-reply">${mdHTML(reply)}</div>`
        : `<p class="small">AI is busy right now — the explanation above is from your subject notes.</p>`;
      ai.disabled = false; ai.textContent = 'Ask AI to explain';
    };
  }
  function settingsHTML() {
    if (!settingsOpen) return '';
    const labels = { mcq: 'Multiple choice', cloze: 'Fill in the blank',
      typed: 'Type the answer', truefalse: 'True / false',
      matching: 'Matching', exam: 'Exam questions', hideOptions: 'Hide options first' };
    return `<div class="card se-settings"><h3>Round settings</h3>
      ${Object.keys(labels).map(k => `<label class="se-set-row">
        <input type="checkbox" data-se-set="${k}" ${settings[k] ? 'checked' : ''}> ${labels[k]}</label>`).join('')}
      <p class="small">Applies from the next round. Everything free, always.</p></div>`;
  }
  function wireSettings() {
    zone.querySelectorAll('[data-se-set]').forEach(cb => cb.onchange = () => {
      settings[cb.dataset.seSet] = cb.checked;
      d.studySettings = Object.assign(seDefaultSettings(), settings);
      saveData(d);
    });
  }
  function headerHTML(q) {
    const done = Math.min(idx, total0);
    const pct = total0 ? done / total0 * 100 : 0;
    const topics = [...new Set(pool.map(i => i.topic).filter(Boolean))];
    const shields = (d.streakInfo && d.streakInfo.freezes) || 0;
    return `<div class="se-head">
      <select id="se-topic" class="se-topic-select" aria-label="Switch topic" ${topics.length ? '' : 'disabled'}>
        <option value="">${esc(opts.title || 'All topics')}</option>
        ${topics.map(t => `<option value="${esc(t)}" ${opts.topic === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
      </select>
      <span class="small">${Math.min(idx + 1, queue.length)} of ${queue.length}</span>
      <span class="badge ${q.tag === 'Forgotten' ? 'red' : q.tag === 'Due' ? 'amber' : ''}">${esc(q.tag || 'New')}</span>
      <button type="button" class="icon-btn" id="se-cog" aria-label="Round settings" aria-expanded="${settingsOpen}">⚙</button>
      <button type="button" class="icon-btn" id="se-star" aria-label="Star this item"
        aria-pressed="${seIsStarred(d, course, q.item)}">${seIsStarred(d, course, q.item) ? '★' : '☆'}</button>
    </div>
    <div class="se-progress"><i style="width:${pct}%"></i><span class="se-progress-dot" style="left:${pct}%"></span></div>
    <div class="se-hud">
      <span class="hud-pill" title="Hint keys — earn 1 per 5 correct">🔑 <b>${d.keys}</b></span>
      <span class="hud-pill hearts" title="Session hearts — refills free, never locks study">❤️ <b>${hearts}</b></span>
      <span class="hud-pill shields" title="Blue hearts: streak shields from streak milestones">💙 <b>${shields}</b></span>
      <span class="hud-pill xp-pill" id="se-xp-pill">+${result.xp} XP</span>
    </div>
    ${settingsHTML()}`;
  }
  function wireHeader(q) {
    const topicSel = zone.querySelector('#se-topic');
    if (topicSel) topicSel.onchange = () => {
      mountStudyRound(zone, d, Object.assign({}, opts,
        { topic: topicSel.value || undefined, title: topicSel.value || opts.title }));
    };
    const cog = zone.querySelector('#se-cog');
    if (cog) cog.onclick = () => { settingsOpen = !settingsOpen; draw(); };
    const star = zone.querySelector('#se-star');
    if (star) star.onclick = () => {
      const on = seToggleStar(d, course, q.item);
      star.textContent = on ? '★' : '☆';
      star.setAttribute('aria-pressed', on);
      toast(on ? 'Starred — find it in Starred study.' : 'Star removed.', 'success');
    };
    wireSettings();
  }
  function pillsHTML(q) {
    return `<div class="se-pills">
      <button type="button" class="btn btn-ghost se-pill" id="se-hint">🔑 Hint</button>
      <button type="button" class="btn btn-ghost se-pill" id="se-reveal">🔍 Reveal</button>
      <button type="button" class="btn btn-ghost se-pill" id="se-explain-btn">✨ Explain</button>
      <button type="button" class="btn btn-ghost se-pill" id="se-ask-friend">💬 Ask a friend</button>
    </div>
    <div id="se-friend-box" hidden>
      <p class="btn-row">
        <button type="button" class="btn btn-green btn-sm" id="se-share-q">Share question</button>
        <button type="button" class="btn btn-ghost btn-sm" id="se-ai-friend">Ask AI friend</button>
      </p><div id="se-friend-out"></div>
    </div>${explainHTML(q)}`;
  }
  function wireAskFriend(q) {
    const btn = zone.querySelector('#se-ask-friend');
    const box = zone.querySelector('#se-friend-box');
    if (!btn || !box) return;
    btn.onclick = () => { box.hidden = !box.hidden;
      if (!box.hidden && rbHasGsap() && !reducedMotion())
        gsap.from(box, { y: 10, opacity: 0, duration: .3, ease: 'back.out(1.8)', clearProps: 'transform,opacity' }); };
    const share = zone.querySelector('#se-share-q');
    if (share) share.onclick = async () => {
      const text = 'Can you help me with this? ' + q.prompt +
        (q.options && q.options.length ? '\nOptions: ' + q.options.join(' / ') : '') +
        '\n— studying on ReviseAI (free): https://reviseaii.co.uk';
      try {
        if (navigator.share) { await navigator.share({ title: 'ReviseAI question', text }); return; }
        throw new Error('no share');
      } catch (e) {
        try { await navigator.clipboard.writeText(text); toast('Question copied — paste it to a friend.', 'success'); }
        catch (e2) { toast('Copy this: ' + text.slice(0, 120), null); }
      }
    };
    const ai = zone.querySelector('#se-ai-friend');
    if (ai) ai.onclick = async () => {
      const out = zone.querySelector('#se-friend-out');
      ai.disabled = true; ai.textContent = 'AI friend thinking…';
      let reply = null;
      try {
        const r = await fetch('/api/tutor', { method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ mode: 'ask',
            message: 'A friend is stuck on this question. Give a nudge and explain the idea, then let them answer: ' + q.prompt,
            context: { course: course ? courseLabel(course) : '', snippets: [q.item.explain || ''] } }) });
        const j = await r.json().catch(() => null);
        if (r.ok && j && j.reply) reply = j.reply;
      } catch (e) {}
      out.innerHTML = reply ? `<div class="se-ai-reply">${mdHTML(reply)}</div>`
        : `<p class="small">AI friend is busy — try Explain, or share the question with a real friend.</p>`;
      ai.disabled = false; ai.textContent = 'Ask AI friend';
    };
  }
  function next() { idx++; draw(); }
  function verdictHTML(kind, text, xp) {
    return `<p class="rb-feedback ${kind === 'ok' ? 'rb-feedback-ok' : 'rb-feedback-no'} se-verdict">
      ${kind === 'ok'
        ? '<svg class="rb-check-draw" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5"/></svg>'
        : ''} ${esc(text)}${xp ? ' +' + xp + ' XP' : ''}</p>`;
  }
  function draw() {
    if (idx >= queue.length) return finish();
    const q = queue[idx];
    q.attempts = q.attempts || 0;
    if (q.format === 'matching') return drawMatching(q);
    if (q.format === 'exam') return drawExam(q);
    const isChoice = q.format === 'mcq' || q.format === 'truefalse';
    const options = q.format === 'truefalse' ? ['True', 'False'] : (q.options || []);
    zone.innerHTML = `<div class="card se-round">
      ${headerHTML(q)}
      <h2 class="se-prompt">${esc(q.prompt)}</h2>
      ${q.item.topic ? `<p class="small"><span class="badge">${esc(q.item.topic)}</span></p>` : ''}
      <div id="se-body">
      ${isChoice ? `
        ${settings.hideOptions && !q.optionsShown
          ? `<p class="btn-row"><button type="button" class="btn btn-ghost" id="se-show-options">Think first — then show options</button></p>`
          : `<div class="se-options">${options.map((o, i) => `<button type="button" class="option se-option" data-opt="${i}"
              ${q.eliminated && q.eliminated.includes(i) ? 'disabled style="opacity:.35"' : ''}>
              <span class="se-key">${i + 1}</span> ${esc(o)}</button>`).join('')}</div>`}`
      : `<form id="se-typed-form">
          <label for="se-typed">${q.format === 'cloze' ? 'Type the missing word/phrase' : 'Type your answer'}</label>
          <input id="se-typed" type="text" autocomplete="off" autocapitalize="off"
            placeholder="Type here…" value="${esc(q.typedValue || '')}">
          <p class="small" id="se-typed-hint"></p>
          <p class="btn-row mt sticky-actions"><button class="btn btn-grad btn-lg" type="submit">Check</button></p>
        </form>`}
      </div>
      <div id="se-feedback">${q.feedback || ''}</div>
      ${pillsHTML(q)}
    </div>`;
    wireHeader(q); wireExplain(q); wireAskFriend(q);
    const showOpt = zone.querySelector('#se-show-options');
    if (showOpt) showOpt.onclick = () => { q.optionsShown = true; draw(); };
    const input = zone.querySelector('#se-typed');
    if (input && !q.resolved) setTimeout(() => { try { input.focus(); } catch (e) {} }, 60);
    zone.querySelectorAll('.se-option').forEach(btn => btn.onclick = () =>
      answerChoice(q, options[Number(btn.dataset.opt)], btn));
    const form = zone.querySelector('#se-typed-form');
    if (form) form.onsubmit = e => {
      e.preventDefault();
      answerTyped(q, zone.querySelector('#se-typed').value);
    };
    wirePills(q);
    if (q.resolved) showResolved(q);
  }
  function resolveCorrect(q, how) {
    q.resolved = true;
    result.answered++; result.correct++;
    correctRun++;
    if (correctRun % 5 === 0) { d.keys++; setTimeout(() => toast('🔑 +1 key — 5 correct. Keys unlock hints.', 'success'), 250); }
    if (q.isRequeue && missedIds.has(q.item.id)) result.forgottenCleared++;
    record(q, true, q.format === 'typed' || q.format === 'cloze');
    const xp = award(q, how);
    q.feedback = verdictHTML('ok',
      how === 'override' ? 'Marked correct — you knew it.' : 'Correct — nice work.', xp);
    saveData(d);
  }
  function resolveWrong(q, text) {
    q.resolved = true;
    result.answered++;
    hearts = Math.max(0, hearts - 1);
    if (hearts === 0) { hearts = 10;
      setTimeout(() => toast('💚 Hearts refilled free — ReviseAI never locks you out. Keep going.', 'success'), 250); }
    record(q, false, false);
    /* Default inline why-feedback: why the correct answer is correct,
       and (for MCQ) why the chosen option was wrong where data allows. */
    const whyBits = [];
    if (q.chosenWhy) whyBits.push(q.chosenWhy);
    if (q.why) whyBits.push('Why: ' + q.why);
    q.feedback = verdictHTML('no', text || ('Not quite — the answer is: ' + q.answer), 0) +
      (whyBits.length ? `<p class="se-why">${esc(whyBits.join(' '))}</p>` : '');
    requeue(q);
    saveData(d);
  }
  function showResolved(q) {
    const fb = zone.querySelector('#se-feedback');
    if (fb) fb.innerHTML = q.feedback || '';
    zone.querySelectorAll('.se-option').forEach(btn => {
      btn.disabled = true;
      const label = btn.textContent.replace(/^\s*\d\s*/, '').trim();
      if (seNorm(label) === seNorm(q.answer)) btn.classList.add('right');
    });
    const input = zone.querySelector('#se-typed');
    if (input) input.disabled = true;
    const body = zone.querySelector('#se-body');
    if (body && !zone.querySelector('#se-continue')) {
      const p = document.createElement('p');
      p.className = 'btn-row mt sticky-actions';
      p.innerHTML = `<button type="button" class="btn btn-grad btn-lg" id="se-continue">
        ${idx === queue.length - 1 ? 'See result' : 'Continue'}</button>
        ${q.offerOverride ? '<button type="button" class="btn btn-ghost" id="se-override">I was correct</button>' : ''}`;
      body.after(p);
      p.querySelector('#se-continue').onclick = next;
      const ov = p.querySelector('#se-override');
      if (ov) ov.onclick = () => {
        /* undo the wrong record: re-record as correct override */
        result.correct++;
        if (q.isRequeue && missedIds.has(q.item.id)) result.forgottenCleared++;
        recordOutcome(d, course, q.item.outcomeKind, q.item.outcomeText,
          q.item.topic, true, { typed: true });
        const xp = award(q, 'override');
        q.feedback = verdictHTML('ok', 'Marked correct — you knew it.', xp);
        q.offerOverride = false;
        saveData(d); draw();
      };
      setTimeout(() => { const c = zone.querySelector('#se-continue'); if (c) c.focus(); }, 60);
    }
    const ex = zone.querySelector('#se-explain');
    if (ex && !q.correctFirst) ex.hidden = false;
  }
  function answerChoice(q, chosen, btn) {
    if (q.resolved) return;
    q.attempts++;
    if (seNorm(chosen) === seNorm(q.answer)) {
      q.correctFirst = q.attempts === 1;
      resolveCorrect(q, q.attempts === 1 ? 'first' : 'retry');
      draw();
    } else if (q.attempts === 1) {
      btn.disabled = true; btn.style.opacity = '.35';
      btn.classList.add('se-shake');
      q.chosenWhy = q.optionWhy && q.optionWhy[chosen]
        ? 'Your pick: ' + q.optionWhy[chosen] : '';
      const fb = zone.querySelector('#se-feedback');
      if (fb) fb.innerHTML = verdictHTML('no', 'Not that one — try again.', 0) +
        (q.chosenWhy ? `<p class="se-why">${esc(q.chosenWhy)}</p>` : '');
    } else {
      if (q.optionWhy && q.optionWhy[chosen]) q.chosenWhy = 'Your pick: ' + q.optionWhy[chosen];
      resolveWrong(q);
      draw();
    }
  }
  function answerTyped(q, value) {
    if (q.resolved) return;
    q.typedValue = value;
    q.attempts++;
    if (seGradeTyped(value, q.answer, q.aliases || q.item.aliases)) {
      q.correctFirst = q.attempts === 1;
      resolveCorrect(q, q.attempts === 1 ? 'first' : 'retry');
      draw();
    } else if (q.attempts === 1) {
      const fb = zone.querySelector('#se-feedback');
      if (fb) fb.innerHTML = verdictHTML('no',
        'Not quite — one more try. Hint: starts with “' +
        String(q.answer).trim().charAt(0).toUpperCase() + '”.', 0);
      const input = zone.querySelector('#se-typed');
      if (input) { input.select(); input.focus(); }
    } else {
      q.offerOverride = true;
      resolveWrong(q);
      draw();
    }
  }
  function wirePills(q) {
    const hint = zone.querySelector('#se-hint');
    if (hint) hint.onclick = () => {
      if (q.resolved || q.hintUsed) return;
      if (d.keys > 0) { d.keys--; }
      else if (d.coins >= 20) { d.coins -= 20; toast('🪙 20 coins spent on a hint.', null); }
      else { toast('No keys left — earn 1 per 5 correct, or finish the round. Study is never locked.', null); return; }
      q.hintUsed = true; saveData(d);
      if (q.format === 'mcq') {
        const wrongIdx = q.options.map((o, i) => i)
          .filter(i => seNorm(q.options[i]) !== seNorm(q.answer) &&
            !(q.eliminated || []).includes(i));
        if (wrongIdx.length) {
          q.eliminated = (q.eliminated || []).concat(shuffle(wrongIdx)[0]);
          draw();
          const fb = zone.querySelector('#se-feedback');
          if (fb) fb.innerHTML = verdictHTML('no', 'Hint used — one wrong option removed. XP halved.', 0);
        }
      } else {
        const el = zone.querySelector('#se-typed-hint');
        if (el) el.textContent = 'Hint: starts with “' +
          String(q.answer).trim().charAt(0).toUpperCase() + '”, ' +
          String(q.answer).trim().split(/\s+/).length + ' word(s). XP halved.';
      }
    };
    const reveal = zone.querySelector('#se-reveal');
    if (reveal) reveal.onclick = () => {
      if (q.resolved) return;
      q.offerOverride = q.format === 'typed' || q.format === 'cloze';
      resolveWrong(q, 'The answer is: ' + q.answer);
      draw();
    };
  }
  function drawMatching(q) {
    q.matched = q.matched || new Set();
    q.selected = q.selected || null;
    q.wrongPairs = q.wrongPairs || 0;
    const rights = q.rights || (q.rights = shuffle(q.pairs));
    zone.innerHTML = `<div class="card se-round">
      ${headerHTML(q)}
      <h2 class="se-prompt">Match the pairs</h2>
      <p class="small">Tap a term, then its meaning. ${q.matched.size}/${q.pairs.length} matched
        ${q.wrongPairs ? '· ' + q.wrongPairs + ' wrong tries' : ''}</p>
      <div class="se-match-grid">
        <div>${q.pairs.map(p => `<button type="button" class="option se-match-left"
          data-id="${esc(p.id)}" ${q.matched.has(p.id) ? 'disabled' : ''}
          style="${q.selected === p.id ? 'border-color:var(--primary)' : ''}${q.matched.has(p.id) ? ';opacity:.4' : ''}">
          ${esc(p.left)}</button>`).join('')}</div>
        <div>${rights.map(p => `<button type="button" class="option se-match-right"
          data-id="${esc(p.id)}" ${q.matched.has(p.id) ? 'disabled' : ''}
          style="${q.matched.has(p.id) ? 'opacity:.4' : ''}">${esc(p.right)}</button>`).join('')}</div>
      </div>
      <div id="se-feedback">${q.feedback || ''}</div>
      ${pillsHTML(q)}
    </div>`;
    wireHeader(q); wireExplain(q); wireAskFriend(q);
    zone.querySelectorAll('.se-match-left').forEach(b => b.onclick = () => {
      q.selected = b.dataset.id; drawMatching(q);
    });
    zone.querySelectorAll('.se-match-right').forEach(b => b.onclick = () => {
      if (!q.selected) return;
      if (b.dataset.id === q.selected) {
        q.matched.add(q.selected); q.selected = null;
        if (q.matched.size === q.pairs.length) {
          q.resolved = true;
          result.answered++;
          const clean = q.wrongPairs === 0;
          if (clean) result.correct++;
          q.pairs.forEach(p => recordOutcome(d, course, p.item.outcomeKind,
            p.item.outcomeText, p.item.topic, clean, {}));
          seBumpDaily(d, q.pairs.length); touchStreak(d);
          const xp = award(q, clean ? 'first' : 'retry');
          q.feedback = verdictHTML(clean ? 'ok' : 'no',
            clean ? 'All matched — clean sweep.' : 'All matched.', xp);
          saveData(d);
        }
      } else {
        q.wrongPairs++;
        b.classList.add('se-shake');
        const fb = zone.querySelector('#se-feedback');
        if (fb) fb.innerHTML = verdictHTML('no', 'Not a pair — try another meaning.', 0);
        return;
      }
      drawMatching(q);
      if (q.resolved) {
        const body = zone.querySelector('.se-match-grid');
        const p = document.createElement('p');
        p.className = 'btn-row mt sticky-actions';
        p.innerHTML = `<button type="button" class="btn btn-grad btn-lg" id="se-continue">
          ${idx === queue.length - 1 ? 'See result' : 'Continue'}</button>`;
        body.after(p);
        p.querySelector('#se-continue').onclick = next;
      }
    });
    const reveal = zone.querySelector('#se-reveal');
    if (reveal) reveal.onclick = () => {
      if (q.resolved) return;
      q.pairs.forEach(p => q.matched.add(p.id));
      q.resolved = true; result.answered++;
      q.pairs.forEach(p => recordOutcome(d, course, p.item.outcomeKind,
        p.item.outcomeText, p.item.topic, false, {}));
      seBumpDaily(d, q.pairs.length); touchStreak(d); saveData(d);
      q.feedback = verdictHTML('no', 'Pairs revealed — they will come back for review.', 0);
      drawMatching(q);
      const body = zone.querySelector('.se-match-grid');
      const p = document.createElement('p');
      p.className = 'btn-row mt sticky-actions';
      p.innerHTML = `<button type="button" class="btn btn-grad btn-lg" id="se-continue">Continue</button>`;
      body.after(p);
      p.querySelector('#se-continue').onclick = next;
    };
    const hint = zone.querySelector('#se-hint');
    if (hint) hint.onclick = () => toast('Hint: match the one you are surest about first.', null);
  }
  function drawExam(q) {
    zone.innerHTML = `<div class="card se-round">
      ${headerHTML(q)}
      <p class="small"><span class="badge">Exam question</span>
        ${q.item.marks ? ' · ' + q.item.marks + ' marks' : ''}
        ${q.item.topic ? ' · ' + esc(q.item.topic) : ''}</p>
      <h2 class="se-prompt">${esc(q.prompt)}</h2>
      <label for="se-exam-answer">Write your answer</label>
      <textarea id="se-exam-answer" placeholder="Write it like you would in the exam…">${esc(q.typedValue || '')}</textarea>
      ${q.aiFeedback ? `<div class="rb-reveal"><h3>AI marking</h3>${mdHTML(q.aiFeedback)}
        <p class="small">Marked against this question's marking points. If the AI is busy, reveal the points and self-mark instead.</p></div>` : ''}
      <div id="se-feedback">${q.feedback || ''}</div>
      ${q.revealed ? `<div class="rb-reveal">
        ${q.item.markingPoints.length ? `<h3 class="mt">Marking points</h3>
          <ul>${q.item.markingPoints.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
        ${q.item.modelAnswer ? `<h3 class="mt">Model answer</h3><p>${esc(q.item.modelAnswer)}</p>` : ''}
        </div>` : ''}
      ${pillsHTML(q)}
    </div>`;
    wireHeader(q); wireExplain(q); wireAskFriend(q);
    const ta = zone.querySelector('#se-exam-answer');
    if (ta) ta.oninput = () => { q.typedValue = ta.value; };
    const reveal = zone.querySelector('#se-reveal');
    if (reveal) {
      reveal.textContent = q.revealed ? 'Marking points shown' : 'Reveal marking points';
      reveal.onclick = () => { q.revealed = true; drawExam(q); };
    }
    /* AI marking against the real marking points; honest fallback to
       self-marking with the model points when AI is unavailable. */
    const pills = zone.querySelector('.se-pills');
    if (pills && !q.resolved && !zone.querySelector('#se-ai-mark')) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn btn-green btn-sm'; b.id = 'se-ai-mark';
      b.textContent = q.aiMarking ? 'Marking…' : 'Mark my answer with AI';
      b.disabled = !!q.aiMarking;
      pills.appendChild(b);
      b.onclick = async () => {
        const ans = (zone.querySelector('#se-exam-answer') || {}).value || q.typedValue || '';
        if (ans.trim().split(/\s+/).filter(Boolean).length < 5) {
          toast('Write a fuller answer first — at least a sentence or two.', 'error'); return;
        }
        q.typedValue = ans; q.aiMarking = true; drawExam(q);
        let reply = null;
        try {
          const r = await fetch('/api/tutor', { method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ mode: 'mark',
              message: 'Mark this exam answer. Question (' + (q.item.marks || '?') +
                ' marks): ' + q.prompt + '\nMarking points: ' +
                (q.item.markingPoints || []).join('; ') +
                (q.item.modelAnswer ? '\nModel answer outline: ' + q.item.modelAnswer : '') +
                '\nStudent answer: ' + ans +
                '\nGive: marks awarded out of the stated total, which marking points were hit, which were missed and why, and one sentence on how to improve. Do not rewrite the answer for them.',
              context: { course: course ? courseLabel(course) : '',
                snippets: [(q.item.markingPoints || []).join('; ')] } }) });
          const j = await r.json().catch(() => null);
          if (r.ok && j && j.reply) reply = j.reply;
        } catch (e) {}
        q.aiMarking = false;
        if (reply) { q.aiFeedback = reply; q.revealed = true; }
        else {
          q.revealed = true;
          toast('AI marker is busy — marking points shown, self-mark honestly below.', null);
        }
        drawExam(q);
      };
    }
    const hint = zone.querySelector('#se-hint');
    if (hint) hint.onclick = () => toast('Hint: one marking point per developed idea — link back to the question.', null);
    if (q.revealed && !q.resolved) {
      const p = document.createElement('p');
      p.className = 'btn-row mt sticky-actions';
      p.innerHTML = `<button type="button" class="btn btn-ghost rb-grade" id="se-exam-missed">Missed it</button>
        <button type="button" class="btn btn-green rb-grade" id="se-exam-got">Got it</button>`;
      zone.querySelector('.se-round').appendChild(p);
      p.querySelector('#se-exam-got').onclick = () => {
        q.correctFirst = true; resolveCorrect(q, 'first'); drawExam(q); showExamContinue(q);
      };
      p.querySelector('#se-exam-missed').onclick = () => {
        resolveWrong(q, 'Not yet — those marking points will come back.'); drawExam(q); showExamContinue(q);
      };
    } else if (q.resolved) showExamContinue(q);
  }
  function showExamContinue(q) {
    const card = zone.querySelector('.se-round');
    if (!card || zone.querySelector('#se-continue')) return;
    const p = document.createElement('p');
    p.className = 'btn-row mt sticky-actions';
    p.innerHTML = `<button type="button" class="btn btn-grad btn-lg" id="se-continue">
      ${idx === queue.length - 1 ? 'See result' : 'Continue'}</button>`;
    card.appendChild(p);
    p.querySelector('#se-continue').onclick = next;
  }
  function onKey(e) {
    if (!zone.isConnected) { document.removeEventListener('keydown', onKey); return; }
    const q = queue[idx];
    if (!q) return;
    const tag = (e.target && e.target.tagName) || '';
    if (q.resolved && (e.key === 'Enter' || e.key === ' ')) {
      if (tag !== 'TEXTAREA') { e.preventDefault(); next(); }
      return;
    }
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (/^[1-4]$/.test(e.key) && (q.format === 'mcq' || q.format === 'truefalse')) {
      const opts = q.format === 'truefalse' ? ['True', 'False'] : q.options;
      const chosen = opts[Number(e.key) - 1];
      if (chosen != null) {
        const btn = zone.querySelectorAll('.se-option')[Number(e.key) - 1];
        if (btn && !btn.disabled) answerChoice(q, chosen, btn);
      }
    }
  }
  document.addEventListener('keydown', onKey);
  draw();
}

/* ---------------- Flashcards flip style (inside Study) ----------------
   cards: [{front, back, item}] — still-learning re-queued until known
   (max 3 passes), star, shuffle, keyboard, swipe. */
function mountFlipCards(zone, d, opts) {
  ensureData(d);
  const course = opts.course || null;
  let cards = shuffle(opts.cards.slice());
  let idx = 0, flipped = false, pass = 1;
  const still = [];
  let knownCount = 0, xpEarned = 0;
  const total = cards.length;
  if (!total) {
    zone.innerHTML = '<div class="card empty"><p>No cards here yet.</p></div>';
    return;
  }
  trackActivity(d, 'deck', 'Flashcards — ' + (opts.title || ''),
    '/app/flashcards', { course: course ? courseKey(course) : null,
      topic: opts.topic || '', mode: 'flip' });
  function finish() {
    document.removeEventListener('keydown', onKey);
    zone.innerHTML = `<div class="card center se-complete">
      <h2>Deck finished 🎉</h2>
      <p style="font-size:19px">You know <strong style="color:var(--heading)">${knownCount} of ${total}</strong>
        · +${xpEarned} XP${still.length ? ' · ' + still.length + ' still learning (they will resurface)' : ''}</p>
      <p class="btn-row sticky-actions" style="justify-content:center">
        <button class="btn btn-grad btn-lg" id="flip-again">Study again</button>
        ${still.length ? '<button class="btn btn-green" id="flip-still">Drill still-learning</button>' : ''}
        <button class="btn btn-ghost" id="flip-done">Done</button></p></div>`;
    rbClickSpark(zone.querySelector('.card'));
    zone.querySelector('#flip-again').onclick = () => mountFlipCards(zone, d, opts);
    const st = zone.querySelector('#flip-still');
    if (st) st.onclick = () => mountStudyRound(zone, d, {
      course, pool: opts.pool, onlyIds: still.map(c => c.item.id),
      count: still.length, title: 'Still learning', noMatching: true,
      onDone: opts.onDone, onExit: opts.onExit });
    zone.querySelector('#flip-done').onclick = () => {
      if (opts.onDone) opts.onDone({ known: knownCount, total });
      else if (opts.onExit) opts.onExit();
      else zone.innerHTML = '';
    };
  }
  function draw() {
    if (idx >= cards.length) {
      if (still.length && pass < 3) {
        pass++; cards = shuffle(still.splice(0)); idx = 0; flipped = false;
        toast('Pass ' + pass + ' — ' + cards.length + ' still-learning cards again.', null);
        return draw();
      }
      return finish();
    }
    const c = cards[idx];
    const starred = c.item ? seIsStarred(d, course, c.item) : !!c.starred;
    zone.innerHTML = `
      <p class="small"><strong style="color:var(--heading)">${esc(opts.title || 'Flashcards')}</strong>
        · card ${idx + 1} of ${cards.length}${pass > 1 ? ' · pass ' + pass : ''}
        · Know pile ${knownCount} · Still learning ${still.length}
        <button type="button" class="btn btn-ghost btn-sm" id="flip-shuffle">Shuffle</button>
        <button type="button" class="icon-btn" id="flip-star" aria-label="Star card"
          aria-pressed="${starred}">${starred ? '★' : '☆'}</button></p>
      <div class="bar" style="margin-bottom:14px"><i style="width:${idx / cards.length * 100}%"></i></div>
      <div class="rb-flip ${flipped ? 'rb-flipped' : ''}" id="flip-card" role="button" tabindex="0"
           aria-label="Flashcard, tap or space to flip, swipe right know, left still learning">
        <div class="rb-flip-inner">
          <div class="card flash rb-face rb-face-front"><div class="q">${esc(c.front)}</div>
            <div class="hint">Tap to flip · swipe or ←/→ to grade</div></div>
          <div class="card flash rb-face rb-face-back"><div class="q">${esc(c.back)}</div>
            <div class="hint">Answer</div></div>
        </div>
      </div>
      <div class="btn-row sticky-actions" style="justify-content:center">
        <button class="btn btn-ghost rb-grade" id="flip-dont">Still learning</button>
        <button class="btn btn-green rb-grade" id="flip-know">Know it</button>
      </div>`;
    const cardEl = zone.querySelector('#flip-card');
    let graded = false;
    const grade = known => {
      if (graded) return; graded = true;
      cardEl.classList.add(known ? 'rb-grade-good' : 'rb-grade-bad');
      const advance = () => { try {
        if (c.item) {
          recordOutcome(d, course, c.item.outcomeKind, c.item.outcomeText,
            c.item.topic, known, {});
          seBumpDaily(d, 1);
        }
        if (opts.deck && c.cardIndex != null && opts.deck.cards[c.cardIndex]) {
          opts.deck.cards[c.cardIndex].known = known;
        }
        if (known) {
          if (!c.countedKnown) { knownCount++; c.countedKnown = true; }
          if (pass === 1 && !c.xpPaid) { addXP(d, 5); xpEarned += 5; c.xpPaid = true; }
          const at = still.indexOf(c); if (at >= 0) still.splice(at, 1);
        } else {
          touchStreak(d);
          if (!still.includes(c)) still.push(c);
        }
        saveData(d);
        } catch (err) { /* never strand the student on a graded card */ }
        idx++; flipped = false; draw();
      };
      if (reducedMotion()) advance(); else setTimeout(advance, 180);
    };
    const flip = () => {
      flipped = !flipped;
      cardEl.classList.toggle('rb-flipped', flipped);
    };
    cardEl.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault(); e.stopPropagation(); flip();
      }
    };
    let sx = 0, sy = 0, dx = 0, dragging = false, lastX = 0, lastT = 0, vel = 0; /* Bencho physical drag */
    cardEl.addEventListener('pointerdown', e => {
      sx = e.clientX; sy = e.clientY; dx = 0; dragging = false; lastX = e.clientX; lastT = performance.now(); vel = 0;
      try { cardEl.setPointerCapture(e.pointerId); } catch (err) {}
    });
    cardEl.addEventListener('pointermove', e => {
      const mx = e.clientX - sx, my = e.clientY - sy;
      if (!dragging && Math.abs(mx) > 10 && Math.abs(mx) > Math.abs(my)) {
        dragging = true; cardEl.classList.add('rb-dragging');
      }
      if (!dragging) return;
      dx = mx;
      const now = performance.now(); if (now > lastT) vel = (e.clientX - lastX) / (now - lastT);
      lastX = e.clientX; lastT = now;
      cardEl.style.transform = 'translateX(' + dx + 'px) rotate(' +
        Math.max(-10, Math.min(10, dx / 16)) + 'deg) scale(' + (1 - Math.min(.04, Math.abs(dx) / 4000)) + ')';
      cardEl.classList.toggle('rb-swipe-know', dx > 40);
      cardEl.classList.toggle('rb-swipe-learn', dx < -40);
    });
    cardEl.addEventListener('pointerup', () => {
      cardEl.classList.remove('rb-dragging', 'rb-swipe-know', 'rb-swipe-learn');
      if (!dragging) { flip(); return; }
      dragging = false;
      const fling = Math.abs(vel) > 0.55 && Math.abs(dx) > 36; /* Bencho: velocity counts, not just distance */
      if (dx > 90 || (fling && vel > 0)) { rbLibFling(cardEl, 1); grade(true); }
      else if (dx < -90 || (fling && vel < 0)) { rbLibFling(cardEl, -1); grade(false); }
      else rbLibSpringBack(cardEl, dx);
    });
    cardEl.addEventListener('pointercancel', () => {
      dragging = false; dx = 0;
      cardEl.classList.remove('rb-dragging', 'rb-swipe-know', 'rb-swipe-learn');
      cardEl.style.transform = '';
    });
    zone.querySelector('#flip-know').onclick = () => grade(true);
    zone.querySelector('#flip-dont').onclick = () => grade(false);
    zone.querySelector('#flip-shuffle').onclick = () => {
      cards = shuffle(cards.slice(idx)).concat(cards.slice(0, idx));
      idx = 0; flipped = false; draw();
      toast('Shuffled.', null);
    };
    zone.querySelector('#flip-star').onclick = e => {
      let on;
      if (c.item) on = seToggleStar(d, course, c.item);
      else { c.starred = !c.starred; on = c.starred; saveData(d); }
      if (opts.deck && c.cardIndex != null && opts.deck.cards[c.cardIndex]) {
        opts.deck.cards[c.cardIndex].starred = on; saveData(d);
      }
      e.target.textContent = on ? '★' : '☆';
      e.target.setAttribute('aria-pressed', on);
    };
    zone._flipGrade = grade;
    zone._flipFlip = flip;
  }
  function onKey(e) {
    if (!zone.isConnected) { document.removeEventListener('keydown', onKey); return; }
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if ((tag === 'BUTTON' || tag === 'A') && (e.key === ' ' || e.key === 'Enter')) return;
    if (e.key === 'ArrowRight' || e.key === '2') zone._flipGrade && zone._flipGrade(true);
    else if (e.key === 'ArrowLeft' || e.key === '1') zone._flipGrade && zone._flipGrade(false);
    else if (e.key === ' ') { e.preventDefault(); zone._flipFlip && zone._flipFlip(); }
  }
  document.addEventListener('keydown', onKey);
  draw();
}

/* ---------------- Match game (6 pairs, timer, +1s wrong) ---------------- */
function mountMatchGame(zone, d, opts) {
  ensureData(d);
  const course = opts.course || null;
  const mq = seMatchingQuestion(
    opts.topic ? opts.pool.filter(i => i.topic === opts.topic) : opts.pool, 6);
  if (!mq || mq.pairs.length < 4) {
    zone.innerHTML = '<div class="card empty"><p>Not enough key terms here for Match yet.</p></div>';
    return;
  }
  const bestKey = course ? courseKey(course) : 'deck';
  let matched = new Set(), selected = null, wrong = 0;
  let start = Date.now(), timer = null, elapsed = 0;
  const rights = shuffle(mq.pairs);
  function fmt(ms) { return (ms / 1000).toFixed(1) + 's'; }
  function draw() {
    const best = d.matchBest && d.matchBest[bestKey];
    zone.innerHTML = `<div class="card se-round">
      <div class="se-head"><span class="small"><strong style="color:var(--heading)">Match</strong>
        · ${matched.size}/${mq.pairs.length} pairs · ${wrong} wrong (+1s each)</span>
        <span class="badge amber" id="match-clock">${fmt(elapsed + wrong * 1000)}</span>
        ${best ? `<span class="badge">Best ${fmt(best)}</span>` : ''}</div>
      <h2 class="se-prompt">Match each term to its meaning — fast.</h2>
      <div class="se-match-grid">
        <div>${mq.pairs.map(p => `<button type="button" class="option se-match-left"
          data-id="${esc(p.id)}" ${matched.has(p.id) ? 'disabled' : ''}
          style="${selected === p.id ? 'border-color:var(--primary)' : ''}${matched.has(p.id) ? ';opacity:.4' : ''}">
          ${esc(p.left)}</button>`).join('')}</div>
        <div>${rights.map(p => `<button type="button" class="option se-match-right"
          data-id="${esc(p.id)}" ${matched.has(p.id) ? 'disabled' : ''}
          style="${matched.has(p.id) ? 'opacity:.4' : ''}">${esc(p.right)}</button>`).join('')}</div>
      </div>
      <div id="se-feedback"></div>
      <p class="btn-row"><button type="button" class="btn btn-ghost btn-sm" id="match-restart">Restart</button>
      <button type="button" class="btn btn-ghost btn-sm" id="match-done">Done</button></p>
    </div>`;
    zone.querySelector('#match-restart').onclick = () => {
      clearInterval(timer); mountMatchGame(zone, d, opts);
    };
    zone.querySelector('#match-done').onclick = () => {
      clearInterval(timer);
      if (opts.onDone) opts.onDone(); else zone.innerHTML = '';
    };
    zone.querySelectorAll('.se-match-left').forEach(b => b.onclick = () => {
      selected = b.dataset.id; draw();
    });
    zone.querySelectorAll('.se-match-right').forEach(b => b.onclick = () => {
      if (!selected) return;
      if (b.dataset.id === selected) {
        matched.add(selected); selected = null;
        if (matched.size === mq.pairs.length) return finish();
      } else {
        wrong++;
        b.classList.add('se-shake');
        const fb = zone.querySelector('#se-feedback');
        if (fb) fb.innerHTML = '<p class="rb-feedback rb-feedback-no">Wrong pair — +1 second.</p>';
        const clock = zone.querySelector('#match-clock');
        if (clock) clock.textContent = fmt(elapsed + wrong * 1000);
        return;
      }
      draw();
    });
  }
  function finish() {
    clearInterval(timer);
    elapsed = Date.now() - start;
    const total = elapsed + wrong * 1000;
    d.matchBest = d.matchBest || {};
    const isBest = !d.matchBest[bestKey] || total < d.matchBest[bestKey];
    if (isBest) d.matchBest[bestKey] = total;
    mq.pairs.forEach(p => recordOutcome(d, course, p.item.outcomeKind,
      p.item.outcomeText, p.item.topic, wrong === 0, {}));
    seBumpDaily(d, mq.pairs.length);
    addXP(d, wrong === 0 ? 15 : 8);
    saveData(d);
    zone.innerHTML = `<div class="card center se-complete">
      <h2>Match complete ⚡</h2>
      <p style="font-size:22px"><strong style="color:var(--heading)">${fmt(total)}</strong>
        ${wrong ? '(' + fmt(elapsed) + ' + ' + wrong + 's penalties)' : '— clean sweep!'}
        ${isBest ? ' · New best time!' : ' · Best ' + fmt(d.matchBest[bestKey])}</p>
      <p class="btn-row sticky-actions" style="justify-content:center">
        <button class="btn btn-grad btn-lg" id="match-again">Play again</button>
        <button class="btn btn-ghost" id="match-done2">Done</button></p></div>`;
    rbClickSpark(zone.querySelector('.card'));
    zone.querySelector('#match-again').onclick = () => mountMatchGame(zone, d, opts);
    zone.querySelector('#match-done2').onclick = () => {
      if (opts.onDone) opts.onDone(); else zone.innerHTML = '';
    };
  }
  timer = setInterval(() => {
    if (!zone.isConnected) { clearInterval(timer); return; }
    elapsed = Date.now() - start;
    const clock = zone.querySelector('#match-clock');
    if (clock) clock.textContent = fmt(elapsed + wrong * 1000);
  }, 100);
  draw();
}

/* ---------------- Test mode (timed, marks-weighted) ---------------- */
function mountTestMode(zone, d, opts) {
  ensureData(d);
  const course = opts.course;
  let pool = opts.pool.filter(i => i.kind === 'question');
  if (opts.topic) {
    const f = pool.filter(i => i.topic === opts.topic);
    if (f.length >= 3) pool = f;
  }
  if (opts.onlyIds) pool = pool.filter(i => opts.onlyIds.includes(i.id));
  const questions = shuffle(pool).slice(0, opts.count || 10);
  if (!questions.length) {
    zone.innerHTML = '<div class="card empty"><p>No exam questions here yet.</p></div>';
    return;
  }
  const totalMarks = questions.reduce((n, q) => n + (q.marks || 2), 0);
  let idx = 0, earned = 0, revealed = false;
  const answers = [];
  const deadline = Date.now() + Math.max(5, totalMarks) * 60 * 1000; // ~1 min/mark
  let timer = null;
  trackActivity(d, 'test', 'Test — ' + courseLabel(course), '/app/quizzes',
    { course: courseKey(course), topic: opts.topic || '', mode: 'test' });
  function clockText() {
    const left = Math.max(0, deadline - Date.now());
    const m = Math.floor(left / 60000), s = Math.floor(left % 60000 / 1000);
    return m + ':' + String(s).padStart(2, '0') + ' left';
  }
  function draw() {
    if (idx >= questions.length) return finish();
    const q = questions[idx];
    zone.innerHTML = `<div class="card se-round">
      <div class="se-head"><span class="small"><strong style="color:var(--heading)">Test mode</strong>
        · Question ${idx + 1} of ${questions.length} · ${q.marks || 2} marks</span>
        <span class="badge amber" id="test-clock">${clockText()}</span></div>
      <div class="bar" style="margin:10px 0 16px"><i style="width:${idx / questions.length * 100}%"></i></div>
      <h2 class="se-prompt">${esc(q.prompt)}</h2>
      <label for="test-answer">Your answer</label>
      <textarea id="test-answer" placeholder="Write it like you would in the exam…">${esc(q._draft || '')}</textarea>
      ${revealed ? `<div class="rb-reveal">
        ${q.markingPoints.length ? `<h3 class="mt">Marking points</h3>
          <ul>${q.markingPoints.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
        ${q.modelAnswer ? `<h3 class="mt">Model answer</h3><p>${esc(q.modelAnswer)}</p>` : ''}
        <p class="small">Mark yourself honestly against the points above.</p></div>
        <p class="btn-row mt sticky-actions">
          <button type="button" class="btn btn-ghost rb-grade" data-mark="0">Missed it</button>
          <button type="button" class="btn btn-ghost rb-grade" data-mark="0.5">Partial</button>
          <button type="button" class="btn btn-green rb-grade" data-mark="1">Got it</button></p>`
      : `<p class="btn-row mt sticky-actions">
          <button type="button" class="btn btn-grad btn-lg" id="test-reveal">Reveal marking points</button></p>`}
    </div>`;
    const ta = zone.querySelector('#test-answer');
    if (ta) ta.oninput = () => { q._draft = ta.value; };
    const reveal = zone.querySelector('#test-reveal');
    if (reveal) reveal.onclick = () => { revealed = true; draw(); };
    zone.querySelectorAll('[data-mark]').forEach(b => b.onclick = () => {
      const frac = Number(b.dataset.mark);
      const marks = q.marks || 2;
      earned += Math.round(marks * frac * 2) / 2;
      answers.push({ q, frac, draft: q._draft || '' });
      recordOutcome(d, course, 'question', q.outcomeText, q.topic, frac >= 0.5, {});
      seBumpDaily(d, 1);
      if (frac > 0) addXP(d, Math.max(2, Math.round(marks * frac * 2)));
      touchStreak(d); saveData(d);
      idx++; revealed = false; draw();
    });
  }
  function finish() {
    clearInterval(timer);
    const pct = totalMarks ? Math.round(earned / totalMarks * 100) : 0;
    d.quizScores.push({ date: todayStr(), score: earned, total: totalMarks,
      pct, subject: courseLabel(course) + ' (test)' });
    saveData(d);
    const misses = answers.filter(a => a.frac < 1);
    zone.innerHTML = `<div class="card se-complete">
      <div class="center"><h2>${pct >= 70 ? 'Strong work!' : 'Test complete'}</h2>
      <div class="rb-demo-score" style="justify-content:center">${rbRingHTML(pct, 'Test score')}</div>
      <p style="font-size:20px"><strong style="color:var(--heading)">${earned}/${totalMarks} marks (${pct}%)</strong></p></div>
      <h3 class="mt">Review</h3>
      ${answers.map((a, i) => `<div class="row"><span><strong style="color:var(--heading)">Q${i + 1}.</strong>
        ${esc(a.q.prompt.slice(0, 120))}<br><span class="small">${a.frac === 1 ? 'Got it' : a.frac === 0.5 ? 'Partial' : 'Missed'}
        · ${a.q.marks || 2} marks${a.q.markingPoints.length ? ' · Key points: ' + esc(a.q.markingPoints.slice(0, 3).join('; ')) : ''}</span></span>
        <span class="badge ${a.frac === 1 ? '' : a.frac === 0.5 ? 'amber' : 'red'}">${a.frac === 1 ? '✓' : a.frac === 0.5 ? '½' : '✗'}</span></div>`).join('')}
      <p class="btn-row mt sticky-actions" style="justify-content:center">
        ${misses.length ? '<button class="btn btn-grad btn-lg" id="test-retake">Retake misses</button>' : ''}
        <button class="btn btn-green" id="test-new">New test</button>
        <button class="btn btn-ghost" id="test-done">Done</button></p></div>`;
    rbEnhance(zone);
    zone.querySelectorAll('[data-rb-ring]').forEach(r => rbSetRing(r, Number(r.dataset.rbRing) || 0));
    if (pct >= 70) rbClickSpark(zone.querySelector('.card'));
    const rt = zone.querySelector('#test-retake');
    if (rt) rt.onclick = () => mountStudyRound(zone, d, {
      course, pool: opts.pool, onlyIds: misses.map(a => a.q.id),
      count: misses.length, title: 'Retake misses', includeExam: true,
      noMatching: true, onDone: opts.onDone, onExit: opts.onExit });
    zone.querySelector('#test-new').onclick = () => mountTestMode(zone, d, opts);
    zone.querySelector('#test-done').onclick = () => {
      if (opts.onDone) opts.onDone(); else go('/app');
    };
    if (opts.onRoundComplete) opts.onRoundComplete({ pct, earned, totalMarks });
  }
  timer = setInterval(() => {
    if (!zone.isConnected) { clearInterval(timer); return; }
    const clock = zone.querySelector('#test-clock');
    if (clock) { clock.textContent = clockText();
      clock.classList.toggle('fx-timer-urgent', deadline - Date.now() < 60000); }
    if (Date.now() > deadline && idx < questions.length) {
      toast('Time up — finishing your test with what you have.', null);
      idx = questions.length; draw();
    }
  }, 1000);
  draw();
}

/* Simple safe markdown: escape first, then bold/italic/code/lists. */
function mdHTML(text) {
  const lines = String(text || '').split(/\n/);
  let html = '', inList = false;
  const inline = s => esc(s)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
  for (const line of lines) {
    const li = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (li) {
      if (!inList) { html += '<ul>'; inList = true; }
      html += '<li>' + inline(li[1]) + '</li>';
    } else {
      if (inList) { html += '</ul>'; inList = false; }
      if (line.trim()) html += '<p>' + inline(line.trim()) + '</p>';
    }
  }
  if (inList) html += '</ul>';
  return html;
}
/* Split lesson notes into short teach segments. */
function seLessonSegments(st) {
  const sentences = String(st.notes || '')
    .split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);
  const segments = [];
  let cur = [];
  let words = 0;
  for (const s of sentences) {
    cur.push(s); words += s.split(/\s+/).length;
    if (words >= 55 && segments.length < 4) {
      segments.push(cur.join(' ')); cur = []; words = 0;
    }
  }
  if (cur.length) segments.push(cur.join(' '));
  return segments.slice(0, 5).length ? segments.slice(0, 5) : [st.notes || ''];
}


function cardsFromNotes(notes) {
  const cards = [];
  notes.split(/\n+/).map(s => s.trim()).filter(Boolean).forEach(line => {
    const m = line.split(/\s*(?::|—|–|-)\s+/);
    if (m.length >= 2 && m[0].length > 1 && m[0].length < 90) {
      cards.push({ q: 'What is ' + m[0].replace(/\?$/, '') + '?', a: m.slice(1).join(' — '), known: null });
    } else {
      line.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(s => s.length > 25).forEach(sent => {
        const words = sent.replace(/[.!?]$/, '').split(/\s+/);
        if (words.length > 5) {
          const cut = Math.max(3, Math.floor(words.length / 2));
          cards.push({ q: 'Complete: "' + words.slice(0, cut).join(' ') + ' …"', a: sent, known: null });
        }
      });
    }
  });
  return cards.slice(0, 60);
}
/* ---------------- dedicated session screens ----------------
   Each session is its own clean page (own route, back header, scroll
   top). Hubs only navigate here; nothing renders under a picker. */

/* Sequential rounds across several courses (diagnostic, cross-subject
   due review, Today plan). Each segment records outcomes under its own
   course, so readiness/due stay honest per subject. */
function mountMultiCourseRound(zone, d, segments, opts) {
  opts = opts || {};
  const segs = segments.filter(sg => sg.pool && sg.pool.length && sg.count > 0);
  if (!segs.length) {
    zone.innerHTML = '<div class="card empty"><h2>Nothing due right now</h2><p>Study anything and due items will appear here across all your subjects.</p></div>';
    return;
  }
  let i = 0; const totals = { answered: 0, correct: 0, xp: 0 };
  function run() {
    if (i >= segs.length) {
      zone.innerHTML = `<div class="card center se-complete"><h2>${esc(opts.doneTitle || 'All done')} 🎉</h2>
        <p style="font-size:19px"><strong style="color:var(--heading)">${totals.correct}/${totals.answered} correct</strong> · +${totals.xp} XP</p>
        <p class="small">${esc(opts.doneText || 'Your weakest topics now lead your Today plan.')}</p>
        <p class="btn-row sticky-actions" style="justify-content:center">
        <a class="btn btn-grad btn-lg" href="/app" data-link>Go to dashboard</a></p></div>`;
      if (opts.onDone) opts.onDone(totals);
      return;
    }
    const sg = segs[i];
    zone.innerHTML = `<p class="small"><strong style="color:var(--heading)">${esc(sg.title)}</strong>
      · subject ${i + 1} of ${segs.length}</p><div id="multi-zone"></div>`;
    mountStudyRound(zone.querySelector('#multi-zone'), d, {
      course: sg.course, core: sg.core, pool: sg.pool, topic: sg.topic,
      title: sg.title, count: sg.count, onlyIds: sg.onlyIds,
      includeExam: sg.includeExam !== false, noMatching: !!opts.noMatching,
      onRoundComplete: r => { totals.answered += r.answered; totals.correct += r.correct; totals.xp += r.xp; },
      onDone: () => { i++; run(); }, onExit: () => { i++; run(); }
    });
  }
  run();
}
function chosenCourses(d, catalog) {
  const keys = (d.courses || []).map(c => c.level + '|' + c.board + '|' + c.slug);
  const chosen = catalog.filter(c => keys.includes(courseKey(c)));
  return chosen.length ? chosen : [currentCourse(d, catalog)];
}
function viewDiagnostic(main, d) {
  ensureData(d);
  main.innerHTML = screenHead('/app', 'Dashboard', 'Diagnostic',
    '10 questions across your subjects — honest answers build your plan.') +
    '<div id="session-zone">' + loadingHTML('your diagnostic') + '</div>';
  loadCatalog().then(async catalog => {
    const courses = chosenCourses(d, catalog).slice(0, 6);
    const per = Math.max(2, Math.round(10 / courses.length));
    const segments = [];
    for (const course of courses) {
      try {
        const { core } = await loadCourseData(course);
        segments.push({ course, core, pool: seBuildItems(core),
          title: 'Diagnostic — ' + course.subject, count: per });
      } catch (e) {}
    }
    const zone = $('#session-zone'); if (!zone) return;
    mountMultiCourseRound(zone, d, segments, {
      noMatching: true, doneTitle: 'Diagnostic complete',
      doneText: 'Your answers seeded your readiness and due queue — weakest topics lead your Today plan.',
      onDone: totals => {
        d.diagnostic = { completedAt: new Date().toISOString(),
          answered: totals.answered, correct: totals.correct };
        saveData(d);
      } });
  }).catch(() => { const z = $('#session-zone'); if (z) z.innerHTML = errorHTML('your diagnostic'); });
}

function viewStudySession(main, d, flip) {
  ensureData(d);
  const params = new URLSearchParams(location.search);
  const topic = params.get('topic') || '';
  const deckIdx = params.get('deck');
  const back = () => go('/app/flashcards');
  if (deckIdx !== null && d.decks[Number(deckIdx)]) {
    const deck = d.decks[Number(deckIdx)];
    const items = seDeckItems(deck);
    main.innerHTML = screenHead('/app/flashcards', 'Study', deck.title,
      flip ? 'Flip each card, then grade yourself honestly.' : 'Mixed questions from your deck. Misses come back.') +
      '<div id="session-zone"></div>';
    const zone = $('#session-zone');
    if (flip) {
      mountFlipCards(zone, d, { course: null, title: deck.title, deck, pool: items,
        cards: deck.cards.map((c, i) => ({ front: c.q, back: c.a, item: items[i], cardIndex: i, starred: !!c.starred })),
        onDone: back, onExit: back });
    } else {
      mountStudyRound(zone, d, { course: null, pool: items, title: deck.title,
        count: 10, onDone: back, onExit: back });
    }
    return;
  }
  main.innerHTML = screenHead('/app/flashcards', 'Study',
    flip ? 'Flip cards' : 'Study round', 'Loading your subject…') +
    '<div id="session-zone">' + loadingHTML('your study session') + '</div>';
  loadCatalog().then(async catalog => {
    /* Cross-subject due review: every chosen subject, weakest/due first. */
    if (!flip && params.get('due') === '1' && params.get('all') === '1') {
      const segments = [];
      for (const c of chosenCourses(d, catalog)) {
        try {
          const { core } = await loadCourseData(c);
          const pool = seBuildItems(core);
          const due = pool.filter(i => seIsDue(d, c, i));
          if (due.length) segments.push({ course: c, core, pool,
            title: 'Due — ' + c.subject, count: Math.min(10, due.length),
            onlyIds: due.map(i => i.id) });
        } catch (e) {}
      }
      const zone0 = $('#session-zone'); if (!zone0) return;
      const head0 = main.querySelector('.screen-head');
      if (head0) head0.outerHTML = screenHead('/app', 'Dashboard', 'Due today — all subjects',
        'Due items across every subject you chose, one subject at a time.');
      mountMultiCourseRound($('#session-zone'), d, segments, { doneTitle: 'Due review complete' });
      return;
    }
    const wanted = params.get('course');
    const course = (wanted && catalog.find(c => courseKey(c) === wanted)) || currentCourse(d, catalog);
    return loadCourseData(course).then(({ core }) => {
      const zone = $('#session-zone'); if (!zone) return;
      const pool = seBuildItems(core);
      const title = course.subject + (topic ? ' — ' + topic : '');
      const headEl = main.querySelector('.screen-head');
      if (headEl) headEl.outerHTML = screenHead('/app/flashcards', 'Study', title,
        flip ? 'Flip each card, then grade yourself honestly. Still-learning cards come back.'
             : 'One question at a time. Misses return later in the round, then resurface over days.');
      const z2 = $('#session-zone');
      if (flip) {
        const items = pool.filter(i => (i.kind === 'term' || i.kind === 'flashcard') &&
          (!topic || i.topic === topic));
        if (!items.length) { z2.innerHTML = '<div class="card empty"><p>No cards for that topic yet.</p></div>'; return; }
        mountFlipCards(z2, d, { course, pool, title, topic,
          cards: shuffle(items).slice(0, 30).map(i => ({
            front: i.kind === 'term' ? i.term : i.prompt,
            back: i.kind === 'term' ? i.definition : i.answer, item: i })),
          onDone: back, onExit: back });
        return;
      }
      let onlyIds = null, roundTitle = title;
      if (params.get('due') === '1') {
        const due = pool.filter(i => seIsDue(d, course, i));
        if (due.length) { onlyIds = due.map(i => i.id); roundTitle = 'Due today — ' + course.subject; }
      } else if (params.get('starred') === '1') {
        const starred = pool.filter(i => seIsStarred(d, course, i) && (!topic || i.topic === topic));
        if (!starred.length) {
          z2.innerHTML = '<div class="card empty"><p>No starred items yet — tap ☆ during a round to star one.</p>' +
            '<p class="btn-row mt"><a class="btn btn-grad" href="/app/study" data-link>Start a round</a></p></div>';
          return;
        }
        onlyIds = starred.map(i => i.id); roundTitle = 'Starred — ' + course.subject;
      }
      mountStudyRound(z2, d, { course, core, pool, topic: topic || undefined,
        title: roundTitle, count: onlyIds ? Math.min(15, onlyIds.length) : 10,
        onlyIds, includeExam: true, onDone: back, onExit: back });
    });
  }).catch(() => { const z = $('#session-zone'); if (z) z.innerHTML = errorHTML('your study session'); });
}

function viewTestPage(main, d) {
  ensureData(d);
  const params = new URLSearchParams(location.search);
  main.innerHTML = screenHead('/app/quizzes', 'Quizzes', 'Test mode',
    'Timed exam questions, marked against the real marking points.') +
    '<div id="session-zone">' + loadingHTML('test mode') + '</div>';
  loadCatalog().then(catalog => {
    const course = currentCourse(d, catalog);
    return loadCourseData(course).then(({ core }) => {
      const zone = $('#session-zone'); if (!zone) return;
      const pool = seBuildItems(core);
      const topics = core.topics.map(t => t.title);
      let chosen = topics.includes(params.get('topic')) ? params.get('topic') : '';
      let count = 10;
      function drawStart() {
        const qs = pool.filter(i => i.kind === 'question' && (!chosen || i.topic === chosen));
        const usable = qs.length >= 3 ? qs : pool.filter(i => i.kind === 'question');
        const estMarks = usable.slice(0, count).reduce((n, q) => n + (q.marks || 2), 0);
        zone.innerHTML = `<div class="card start-card">
          <h2>${esc(courseLabel(course))}</h2>
          <p>Write each answer like you would in the exam, reveal the marking
          points, then mark yourself honestly. The timer starts when you press
          Start — about one minute per mark.</p>
          <label>Topic / unit</label>
          <div class="chips" id="test-topics">
            <button type="button" class="chip ${!chosen ? 'active' : ''}" data-ttopic="">All topics</button>
            ${topics.map(t => `<button type="button" class="chip ${t === chosen ? 'active' : ''}" data-ttopic="${esc(t)}">${esc(t)}</button>`).join('')}
          </div>
          <label>Questions</label>
          <div class="chips" id="test-counts">
            ${[5, 10, 15].map(n => `<button type="button" class="chip ${n === count ? 'active' : ''}" data-tcount="${n}">${n} questions</button>`).join('')}
          </div>
          <p class="small mt">${Math.min(count, usable.length)} questions · roughly ${estMarks} marks · about ${Math.max(5, estMarks)} minutes once you start.</p>
          <p class="btn-row mt sticky-actions"><button class="btn btn-grad btn-lg" id="test-start" ${usable.length ? '' : 'disabled'}>Start test</button></p>
          ${usable.length ? '' : '<p class="small">No exam questions for this subject yet.</p>'}
        </div>`;
        zone.querySelectorAll('[data-ttopic]').forEach(ch => ch.onclick = () => { chosen = ch.dataset.ttopic; drawStart(); });
        zone.querySelectorAll('[data-tcount]').forEach(ch => ch.onclick = () => { count = Number(ch.dataset.tcount); drawStart(); });
        zone.querySelector('#test-start').onclick = () => {
          mountTestMode(zone, d, { course, pool, topic: chosen || undefined, count,
            onDone: () => go('/app/quizzes'), onExit: () => go('/app/quizzes') });
          window.scrollTo(0, 0);
        };
      }
      drawStart();
    });
  }).catch(() => { const z = $('#session-zone'); if (z) z.innerHTML = errorHTML('test mode'); });
}

function viewMatchPage(main, d) {
  ensureData(d);
  const params = new URLSearchParams(location.search);
  const topic = params.get('topic') || '';
  main.innerHTML = screenHead('/app/quizzes', 'Quizzes', 'Match',
    'Six terms, six meanings. Pair them all as fast as you can.') +
    '<div id="session-zone">' + loadingHTML('match') + '</div>';
  loadCatalog().then(catalog => {
    const course = currentCourse(d, catalog);
    return loadCourseData(course).then(({ core }) => {
      const zone = $('#session-zone'); if (!zone) return;
      const pool = seBuildItems(core);
      const best = d.matchBest && d.matchBest[courseKey(course)];
      zone.innerHTML = `<div class="card start-card">
        <h2>How Match works</h2>
        <ul class="start-rules">
          <li>Tap a term on the left, then tap its meaning on the right.</li>
          <li>Correct pairs lock in. A wrong pair adds <strong>+1 second</strong> to your time.</li>
          <li>The clock starts when you press Start — not before.</li>
          <li>Finish all 6 pairs for XP${best ? ' and to beat your best of <strong>' + (best / 1000).toFixed(1) + 's</strong>' : ''}.</li>
        </ul>
        <p class="small">${esc(courseLabel(course))}${topic ? ' · ' + esc(topic) : ''}</p>
        <p class="btn-row mt sticky-actions"><button class="btn btn-grad btn-lg" id="match-start">Start Match</button></p>
      </div>`;
      zone.querySelector('#match-start').onclick = () => {
        mountMatchGame(zone, d, { course, pool, topic: topic || undefined,
          onDone: () => go('/app/quizzes') });
        window.scrollTo(0, 0);
      };
    });
  }).catch(() => { const z = $('#session-zone'); if (z) z.innerHTML = errorHTML('match'); });
}

/* Create-from-notes and Import: dedicated pages, step -> preview -> save. */
function deckPreviewHTML(cards) {
  return cards.map((c, i) => `<div class="row preview-row"><span>
    <strong style="color:var(--heading)">${esc(c.q)}</strong><br>
    <span class="small">${esc(c.a)}</span></span>
    <button type="button" class="mini-btn" data-drop-card="${i}" aria-label="Remove card ${i + 1}">✕</button></div>`).join('');
}
function wireDeckPreview(zone, cards, redraw) {
  zone.querySelectorAll('[data-drop-card]').forEach(b => b.onclick = () => {
    cards.splice(Number(b.dataset.dropCard), 1); redraw();
  });
}
function viewDeckCreate(main, d) {
  ensureData(d);
  let cards = null, aiUsed = false;
  main.innerHTML = screenHead('/app/flashcards', 'Study', 'Create from notes',
    'Paste your notes, preview the cards, then save the deck.') + `
    <div class="card start-card">
      <p class="steps"><span class="step on">1 · Notes</span><span class="step">2 · Preview</span><span class="step">3 · Save</span></p>
      <form id="deck-form" novalidate>
        <label for="d-title">Deck title</label>
        <input id="d-title" placeholder="e.g. Biology — Photosynthesis">
        <p class="field-msg" id="err-d-title" role="alert"></p>
        <label for="d-notes">Your notes</label>
        <textarea id="d-notes" style="min-height:180px" placeholder="One fact per line works best, e.g.&#10;Mitochondria: releases energy in respiration&#10;Chlorophyll: green pigment that absorbs light"></textarea>
        <p class="field-msg" id="err-d-notes" role="alert"></p>
        <p class="btn-row mt sticky-actions"><button class="btn btn-grad btn-lg" type="submit">Generate cards</button></p>
        <p class="small">AI generation when available; otherwise local rules from your notes. You preview and edit before anything is saved.</p>
      </form>
      <div id="deck-preview" class="mt"></div>
    </div>`;
  function drawPreview() {
    const zone = $('#deck-preview');
    if (!cards || !cards.length) {
      zone.innerHTML = cards ? '<p class="small">No cards left — generate again from your notes.</p>' : '';
      return;
    }
    zone.innerHTML = `<h2>Preview — ${cards.length} cards${aiUsed ? ' (AI)' : ''}</h2>
      <p class="small">Remove anything wrong, then save. The deck joins the same Study engine as your subjects.</p>
      ${deckPreviewHTML(cards)}
      <p class="btn-row mt sticky-actions"><button class="btn btn-grad btn-lg" id="deck-save">Save deck</button>
      <button class="btn btn-ghost" id="deck-regen">Regenerate</button></p>`;
    wireDeckPreview(zone, cards, drawPreview);
    zone.querySelector('#deck-regen').onclick = () => $('#deck-form').requestSubmit();
    zone.querySelector('#deck-save').onclick = () => {
      const title = $('#d-title').value.trim();
      if (!title) { $('#err-d-title').textContent = 'Give the deck a title first.'; $('#d-title').focus(); return; }
      d.decks.unshift({ id: 'd' + Date.now(), title, cards: cards.slice() });
      saveData(d);
      toast('Deck saved with ' + cards.length + ' cards.', 'success');
      go('/app/flashcards');
    };
  }
  $('#deck-form').onsubmit = async e => {
    e.preventDefault();
    const notes = $('#d-notes').value;
    const title = $('#d-title').value.trim();
    $('#err-d-title').textContent = title ? '' : 'Give the deck a title.';
    $('#err-d-notes').textContent = notes.trim().length >= 20 ? '' : 'Add a few lines of notes — one fact per line works best.';
    if (!title || notes.trim().length < 20) return;
    const btn = e.target.querySelector('button[type="submit"]');
    btnBusy(btn, 'Generating…');
    cards = null; aiUsed = false;
    try {
      const r = await fetch('/api/tutor', { method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'flashcards', message: notes.slice(0, 20000), context: { course: '' } }) });
      const j = await r.json().catch(() => null);
      if (r.ok && j && Array.isArray(j.cards) && j.cards.length) {
        cards = j.cards.map(c => ({ q: String(c.q), a: String(c.a), known: null }));
        aiUsed = true;
      }
    } catch (err) { /* local rules below */ }
    if (!cards) cards = cardsFromNotes(notes);
    btnReset(btn);
    if (!cards.length) {
      $('#err-d-notes').textContent = 'Could not make cards from that — try one fact per line, like “Term: definition”.';
      return;
    }
    drawPreview();
    $('#deck-preview').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
  };
}
function parseImportText(text) {
  return String(text || '').split(/\r?\n/).map(line => {
    const sep = line.includes('\t') ? '\t' : ',';
    const i = line.indexOf(sep);
    if (i < 1) return null;
    const q = line.slice(0, i).replace(/^"|"$/g, '').trim();
    const a = line.slice(i + 1).replace(/^"|"$/g, '').trim();
    return q && a ? { q, a, known: null } : null;
  }).filter(Boolean);
}
function viewDeckImport(main, d) {
  ensureData(d);
  let cards = null;
  main.innerHTML = screenHead('/app/flashcards', 'Study', 'Import a deck',
    'Bring cards from Quizlet, Anki or a spreadsheet — preview first, then save.') + `
    <div class="card start-card">
      <p class="steps"><span class="step on">1 · File or paste</span><span class="step">2 · Preview</span><span class="step">3 · Save</span></p>
      <label for="csv-title">Deck title</label>
      <input id="csv-title" placeholder="Imported deck">
      <label for="csv-file">CSV / text file</label>
      <input id="csv-file" type="file" accept=".csv,.txt,.tsv,text/csv,text/plain">
      <p class="small">One card per line: <strong style="color:var(--heading)">question,answer</strong> — or tab-separated, which is how Quizlet and Anki export.</p>
      <label for="csv-paste">…or paste rows here</label>
      <textarea id="csv-paste" style="min-height:140px" placeholder="Mitochondria,Releases energy in respiration&#10;Chlorophyll,Green pigment that absorbs light"></textarea>
      <p class="field-msg" id="err-import" role="alert"></p>
      <p class="btn-row mt sticky-actions"><button class="btn btn-grad btn-lg" id="csv-preview-btn" type="button">Preview cards</button></p>
      <div id="import-preview" class="mt"></div>
    </div>`;
  function drawPreview() {
    const zone = $('#import-preview');
    if (!cards || !cards.length) { zone.innerHTML = ''; return; }
    zone.innerHTML = `<h2>Preview — ${cards.length} cards</h2>
      <p class="small">Remove anything wrong, then save.</p>
      ${deckPreviewHTML(cards.slice(0, 60))}
      ${cards.length > 60 ? '<p class="small">…and ' + (cards.length - 60) + ' more.</p>' : ''}
      <p class="btn-row mt sticky-actions"><button class="btn btn-grad btn-lg" id="import-save">Save deck</button></p>`;
    wireDeckPreview(zone, cards, drawPreview);
    zone.querySelector('#import-save').onclick = () => {
      const title = $('#csv-title').value.trim() || 'Imported deck';
      d.decks.unshift({ id: 'd' + Date.now(), title, cards: cards.slice() });
      saveData(d);
      toast('Imported ' + cards.length + ' cards.', 'success');
      go('/app/flashcards');
    };
  }
  $('#csv-preview-btn').onclick = async () => {
    const file = $('#csv-file').files[0];
    const paste = $('#csv-paste').value.trim();
    let text = paste;
    if (file) {
      try { text = await file.text(); }
      catch (e) { $('#err-import').textContent = 'Could not read that file — try pasting the rows instead.'; return; }
      if (!$('#csv-title').value.trim()) $('#csv-title').value = file.name.replace(/\.(csv|txt|tsv)$/i, '');
    }
    if (!text) { $('#err-import').textContent = 'Choose a file or paste some rows first.'; return; }
    cards = parseImportText(text);
    if (!cards.length) {
      $('#err-import').textContent = 'No question/answer rows found. Each line needs a comma or tab between question and answer.';
      return;
    }
    $('#err-import').textContent = '';
    drawPreview();
    $('#import-preview').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
  };
}

function hexRingHTML(pct, hue) {
  const p = Math.max(0, Math.min(100, Math.round(pct || 0)));
  const per = 6 * 15; // hexagon perimeter approx for r=15 sides
  return `<svg class="hex-ring" viewBox="0 0 40 40" role="img" aria-label="${p}% mastery">
    <polygon points="20,3 35,11.5 35,28.5 20,37 5,28.5 5,11.5" class="hex-bg"/>
    <polygon points="20,3 35,11.5 35,28.5 20,37 5,28.5 5,11.5" class="hex-fg"
      style="stroke:hsl(${hue} 85% 55%);stroke-dasharray:${per};stroke-dashoffset:${per * (1 - p / 100)}"/>
    <text x="20" y="24" text-anchor="middle" class="hex-text">${p}%</text></svg>`;
}
const deckHue = str => { let h = 0; for (const ch of String(str)) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };

function viewFlashcards(main, d) {
  ensureData(d);
  const params = new URLSearchParams(location.search);
  /* Legacy deep links land on the dedicated session pages. */
  if (params.get('autostart') === '1' || params.get('due') === '1') {
    const q = new URLSearchParams();
    if (params.get('topic')) q.set('topic', params.get('topic'));
    if (params.get('due') === '1') q.set('due', '1');
    history.replaceState({}, '', (params.get('mode') === 'flip' ? '/app/study/flip' : '/app/study') +
      (q.toString() ? '?' + q.toString() : ''));
    return viewApp(params.get('mode') === 'flip' ? '/app/study/flip' : '/app/study');
  }
  let tab = params.get('tab') === 'official' ? 'official' : 'mine';
  let subjectFilter = 'All';
  let showArchived = false;
  let catalog = null, chosen = [];
  main.innerHTML = `
    <div class="decks-head">
      <h1>Decks</h1>
      <span class="hud-pills">
        <span class="hud-pill" title="Day streak">🔥 <b>${d.streak}</b></span>
        <span class="hud-pill" title="Coins — earned studying">🪙 <b id="deck-coins">${d.coins}</b></span>
        <span class="hud-pill" title="Hint keys">🔑 <b id="deck-keys">${d.keys}</b></span>
        <a class="hud-pill live-pill" href="/app/live" data-link><span class="live-dot"></span>Live</a>
      </span>
    </div>
    <div class="deck-tabs" role="tablist">
      <button type="button" role="tab" data-deck-tab="mine" class="${tab === 'mine' ? 'active' : ''}">My decks</button>
      <button type="button" role="tab" data-deck-tab="official" class="${tab === 'official' ? 'active' : ''}">Official decks</button>
    </div>
    <div class="chips deck-filters" id="deck-filters"></div>
    <div id="deck-zone" class="mt">${loadingHTML('your decks')}</div>
    <div class="card mt coin-shop"><h2>Spend coins</h2>
      <p class="small">Coins are earned by studying — never bought. Everything stays free.</p>
      <p class="btn-row">
        <button type="button" class="btn btn-ghost btn-sm" id="buy-key">🔑 Key · 20 coins</button>
        <button type="button" class="btn btn-ghost btn-sm" id="buy-freeze">💙 Streak shield · 50 coins</button>
      </p></div>
    <button type="button" class="fab-create" id="fab-create" aria-label="Create a deck">+</button>`;
  $('#fab-create').onclick = () => openCreateSheet(d);
  $('#buy-key').onclick = () => {
    if (d.coins < 20) { toast('Earn more coins by studying — 20 needed for a key.', null); return; }
    d.coins -= 20; d.keys++; saveData(d);
    $('#deck-coins').textContent = d.coins; $('#deck-keys').textContent = d.keys;
    toast('🔑 Key added — hints unlocked.', 'success');
  };
  $('#buy-freeze').onclick = () => {
    if (d.coins < 50) { toast('Earn more coins by studying — 50 needed for a shield.', null); return; }
    if ((d.streakInfo.freezes || 0) >= 2) { toast('You already hold 2 shields — the max.', null); return; }
    d.coins -= 50; d.streakInfo.freezes = (d.streakInfo.freezes || 0) + 1; saveData(d);
    $('#deck-coins').textContent = d.coins;
    toast('💙 Streak shield banked — a missed day is covered.', 'success');
  };
  main.querySelectorAll('[data-deck-tab]').forEach(b => b.onclick = () => {
    tab = b.dataset.deckTab;
    main.querySelectorAll('[data-deck-tab]').forEach(x =>
      x.classList.toggle('active', x.dataset.deckTab === tab));
    draw();
  });
  function animateCards(zone) {
    if (rbHasGsap() && !reducedMotion())
      gsap.from(zone.querySelectorAll('.deck-card'),
        { y: 16, opacity: 0, duration: .4, stagger: .05, ease: 'power3.out', clearProps: 'transform,opacity' });
  }
  function drawFilters() {
    const el = $('#deck-filters'); if (!el) return;
    const subjects = ['All', ...new Set(chosen.map(c => c.subject))];
    el.innerHTML = subjects.map(s =>
      `<button type="button" class="chip ${s === subjectFilter ? 'active' : ''}" data-filter="${esc(s)}">${esc(s)}</button>`).join('');
    el.querySelectorAll('[data-filter]').forEach(ch => ch.onclick = () => {
      subjectFilter = ch.dataset.filter; drawFilters(); draw();
    });
  }
  function ownDeckCard(x, i, archived) {
    const known = x.cards.filter(c => c.known === true).length;
    const pct = x.cards.length ? known / x.cards.length * 100 : 0;
    const hue = deckHue(x.title);
    return `<div class="deck-card" style="--hue:${hue}">
      <span class="deck-edge"></span>
      <span class="deck-meta"><strong>${esc(x.title)}</strong>
        <span class="small">${x.cards.length} cards · ${known} known</span>
        <span class="deck-actions">
          <a class="btn btn-grad btn-sm" href="/app/study?deck=${i}" data-link>Study</a>
          <a class="btn btn-ghost btn-sm" href="/app/study/flip?deck=${i}" data-link>Flip</a>
          <button type="button" class="btn btn-ghost btn-sm" data-archive-deck="${i}">${archived ? 'Unarchive' : 'Archive'}</button>
          <button type="button" class="btn btn-ghost btn-sm" data-del-deck="${i}">Delete</button>
        </span></span>
      ${hexRingHTML(pct, hue)}</div>`;
  }
  function drawMine(zone) {
    const archivedIds = new Set(d.archivedDecks || []);
    const subjectDecks = chosen.filter(c =>
      (subjectFilter === 'All' || c.subject === subjectFilter) &&
      (showArchived ? archivedIds.has(courseKey(c)) : !archivedIds.has(courseKey(c))));
    const own = d.decks.map((x, i) => ({ x, i })).filter(({ x }) =>
      (subjectFilter === 'All' || x.title.toLowerCase().includes(subjectFilter.toLowerCase())) &&
      (showArchived ? archivedIds.has(x.id) : !archivedIds.has(x.id)));
    zone.innerHTML = `
      <div id="subject-decks">${subjectDecks.map(c => {
        const hue = deckHue(c.subject);
        return `<div class="deck-card" style="--hue:${hue}" data-course-card="${esc(courseKey(c))}">
          <span class="deck-edge"></span>
          <span class="deck-meta"><strong>${esc(c.subject)}</strong>
            <span class="small" data-card-count>${esc(c.level)} · ${esc(c.boardLabel)} · loading cards…</span>
            <span class="deck-actions">
              <a class="btn btn-grad btn-sm" href="/app/study?course=${encodeURIComponent(courseKey(c))}" data-link>Study</a>
              <a class="btn btn-ghost btn-sm" href="/app/study/flip?course=${encodeURIComponent(courseKey(c))}" data-link>Flip</a>
              <a class="btn btn-ghost btn-sm" href="/app/learn" data-link>Lessons</a>
              <button type="button" class="btn btn-ghost btn-sm" data-archive-course="${esc(courseKey(c))}">${showArchived ? 'Unarchive' : 'Archive'}</button>
            </span></span>
          <span data-hex>${hexRingHTML(0, hue)}</span></div>`;
      }).join('')}</div>
      ${own.map(({ x, i }) => ownDeckCard(x, i, showArchived)).join('')}
      ${!subjectDecks.length && !own.length
        ? `<div class="card empty"><p>${showArchived ? 'Nothing archived.' :
            'No decks here yet — tap + to create one from YouTube, notes, a lecture or a course.'}</p></div>` : ''}
      <p class="center mt"><button type="button" class="btn btn-ghost" id="toggle-archived">
        🗄️ ${showArchived ? 'Back to my decks' : 'View archived decks'}</button></p>
      <p class="center"><a class="search-pill" href="/app/decks/course" data-link>🔍 Find official course decks</a></p>`;
    animateCards(zone);
    /* Fill real card counts + mastery per subject deck. */
    subjectDecks.forEach(c => loadCourseData(c).then(({ core }) => {
      const card = zone.querySelector(`[data-course-card="${CSS.escape(courseKey(c))}"]`);
      if (!card) return;
      const pool = seBuildItems(core);
      const countEl = card.querySelector('[data-card-count]');
      if (countEl) countEl.textContent =
        `${c.level} · ${c.boardLabel} · ${pool.length} cards`;
      const hex = card.querySelector('[data-hex]');
      if (hex) hex.innerHTML = hexRingHTML(seMastery(d, c, pool), deckHue(c.subject));
    }).catch(() => {}));
    zone.querySelector('#toggle-archived').onclick = () => { showArchived = !showArchived; draw(); };
    zone.querySelectorAll('[data-archive-course]').forEach(b => b.onclick = () => {
      const k = b.dataset.archiveCourse;
      d.archivedDecks = showArchived
        ? d.archivedDecks.filter(x => x !== k) : [...new Set([...d.archivedDecks, k])];
      saveData(d); draw();
    });
    zone.querySelectorAll('[data-archive-deck]').forEach(b => b.onclick = () => {
      const deck = d.decks[Number(b.dataset.archiveDeck)]; if (!deck) return;
      d.archivedDecks = showArchived
        ? d.archivedDecks.filter(x => x !== deck.id) : [...new Set([...d.archivedDecks, deck.id])];
      saveData(d); draw();
    });
    zone.querySelectorAll('[data-del-deck]').forEach(b => b.onclick = () => {
      const i = Number(b.dataset.delDeck);
      collapseThen(b.closest('.deck-card'), () => {
        const removed = d.decks.splice(i, 1)[0];
        saveData(d); draw();
        toast('Deck deleted.', null, { actionLabel: 'Undo', duration: 6000, onAction: () => {
          d.decks.splice(i, 0, removed); saveData(d); draw();
        } });
      });
    });
  }
  function drawOfficial(zone) {
    zone.innerHTML = `
      <label for="official-search">Find official course decks</label>
      <input id="official-search" placeholder="Search 203 courses — subject, level, board…" autocomplete="off">
      <div id="official-list" class="mt"></div>`;
    const list = zone.querySelector('#official-list');
    function drawList(q) {
      const needle = String(q || '').toLowerCase();
      const hits = (catalog || []).filter(c =>
        (subjectFilter === 'All' || c.subject === subjectFilter) &&
        (!needle || (c.level + ' ' + c.subject + ' ' + c.boardLabel).toLowerCase().includes(needle))
      ).slice(0, 40);
      list.innerHTML = hits.length ? hits.map(c => {
        const hue = deckHue(c.subject);
        const added = (d.courses || []).some(x => courseKey(x) === courseKey(c));
        return `<div class="deck-card" style="--hue:${hue}">
          <span class="deck-edge"></span>
          <span class="deck-meta"><strong>${esc(c.subject)}</strong>
            <span class="small">${esc(c.level)} · ${esc(c.boardLabel)}${c.specCode ? ' · ' + esc(c.specCode) : ''}</span>
            <span class="deck-actions">
              <button type="button" class="btn ${added ? 'btn-ghost' : 'btn-green'} btn-sm"
                data-add-course="${esc(courseKey(c))}" ${added ? 'disabled' : ''}>${added ? 'In my decks ✓' : 'Add deck'}</button>
              <a class="btn btn-ghost btn-sm" href="/app/study?course=${encodeURIComponent(courseKey(c))}" data-link>Study</a>
            </span></span>
          ${hexRingHTML(0, hue)}</div>`;
      }).join('') : '<p class="small">No official decks match — try a subject name.</p>';
      animateCards(list);
      list.querySelectorAll('[data-add-course]').forEach(b => b.onclick = () => {
        const c = catalog.find(x => courseKey(x) === b.dataset.addCourse);
        if (!c) return;
        d.courses = d.courses || [];
        if (!d.courses.some(x => courseKey(x) === courseKey(c)))
          d.courses.push({ level: c.level, board: c.board, slug: c.slug });
        d.course = { level: c.level, board: c.board, slug: c.slug };
        d.archivedDecks = (d.archivedDecks || []).filter(k => k !== courseKey(c));
        saveData(d);
        chosen = chosenCourses(d, catalog);
        drawFilters();
        toast(c.subject + ' added to My decks.', 'success');
        drawList(zone.querySelector('#official-search').value);
      });
    }
    drawList('');
    zone.querySelector('#official-search').oninput = e => drawList(e.target.value);
  }
  function draw() {
    const zone = $('#deck-zone'); if (!zone) return;
    if (!catalog) { zone.innerHTML = loadingHTML('your decks'); return; }
    if (tab === 'official') drawOfficial(zone); else drawMine(zone);
  }
  loadCatalog().then(c => {
    catalog = c;
    chosen = chosenCourses(d, catalog);
    drawFilters();
    draw();
  }).catch(() => { const z = $('#deck-zone'); if (z) z.innerHTML = errorHTML('decks'); });
}

/* ---------------- Create sheet + deck creation flows ----------------
   Gizmo-style create options, ReviseAI design: bottom sheet springs
   up, each option opens its own dedicated page. */
function openCreateSheet(d) {
  ensureData(d);
  closeCreateSheet();
  const wrap = document.createElement('div');
  wrap.id = 'create-sheet-wrap';
  const opts = [
    ['▶️', 'YouTube', 'Paste a video link — captions become flashcards', '/app/decks/youtube'],
    ['📝', 'Notes', 'Paste notes — AI makes the cards', '/app/decks/create'],
    ['🎙️', 'Record lecture', 'Speak or type — transcript becomes cards', '/app/decks/record'],
    ['🟦', 'Quizlet / Anki', 'Import an exported deck', '/app/decks/import'],
    ['🗂️', 'Deck', 'Build a deck card by card', '/app/decks/manual'],
    ['🎓', 'Course', 'Add an official course deck', '/app/decks/course']
  ];
  wrap.innerHTML = `<div class="sheet-backdrop" id="create-backdrop"></div>
    <div class="create-sheet" role="dialog" aria-modal="true" aria-label="Create">
      <div class="sheet-grab" aria-hidden="true"></div>
      <h2>What shall we study?</h2>
      ${opts.map(o => `<a class="create-opt" href="${o[3]}" data-link>
        <span class="create-ico" aria-hidden="true">${o[0]}</span>
        <span><strong>${o[1]}</strong><span class="small">${o[2]}</span></span>
        <span class="unit-go" aria-hidden="true">›</span></a>`).join('')}
      <p class="btn-row mt"><button type="button" class="btn btn-ghost" id="create-close">Close</button></p>
    </div>`;
  document.body.appendChild(wrap);
  const sheet = wrap.querySelector('.create-sheet');
  if (rbHasGsap() && !reducedMotion()) {
    gsap.from(sheet, { y: 420, duration: .55, ease: 'back.out(1.4)', clearProps: 'transform' });
    gsap.from(wrap.querySelectorAll('.create-opt'),
      { y: 18, opacity: 0, duration: .4, stagger: .05, delay: .08, ease: 'power3.out', clearProps: 'transform,opacity' });
  }
  wrap.querySelector('#create-backdrop').onclick = closeCreateSheet;
  wrap.querySelector('#create-close').onclick = closeCreateSheet;
  wrap.querySelectorAll('a').forEach(a => a.onclick = closeCreateSheet);
  attachSheetDrag(sheet, closeCreateSheet);
}
function closeCreateSheet() {
  const w = document.getElementById('create-sheet-wrap');
  if (w) w.remove();
}
async function generateCardsFromText(text) {
  try {
    const r = await fetch('/api/tutor', { method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mode: 'flashcards', message: String(text).slice(0, 20000), context: { course: '' } }) });
    const j = await r.json().catch(() => null);
    if (r.ok && j && Array.isArray(j.cards) && j.cards.length)
      return { cards: j.cards.map(c => ({ q: String(c.q), a: String(c.a), known: null })), ai: true };
  } catch (e) { /* local rules below */ }
  return { cards: cardsFromNotes(text), ai: false };
}
function mountCardPreview(zone, d, cards, aiUsed, defaultTitle) {
  function draw() {
    if (!cards.length) { zone.innerHTML = '<p class="small">No cards left — generate again.</p>'; return; }
    zone.innerHTML = `<h2>Preview — ${cards.length} cards${aiUsed ? ' (AI)' : ''}</h2>
      <p class="small">Remove anything wrong, then save. The deck joins the same Study engine as your subjects.</p>
      ${deckPreviewHTML(cards.slice(0, 60))}
      <label for="save-deck-title">Deck title</label>
      <input id="save-deck-title" value="${esc(defaultTitle || '')}">
      <p class="btn-row mt sticky-actions"><button class="btn btn-grad btn-lg" id="save-deck-btn">Save deck</button></p>`;
    wireDeckPreview(zone, cards, draw);
    if (rbHasGsap() && !reducedMotion())
      gsap.from(zone.querySelectorAll('.preview-row'),
        { y: 12, opacity: 0, duration: .35, stagger: .03, ease: 'power3.out', clearProps: 'transform,opacity' });
    zone.querySelector('#save-deck-btn').onclick = () => {
      const title = zone.querySelector('#save-deck-title').value.trim() || 'My deck';
      d.decks.unshift({ id: 'd' + Date.now(), title, cards: cards.slice() });
      saveData(d);
      toast('Deck saved with ' + cards.length + ' cards.', 'success');
      go('/app/flashcards');
    };
  }
  draw();
}
function viewDeckYouTube(main, d) {
  ensureData(d);
  main.innerHTML = screenHead('/app/flashcards', 'Decks', 'YouTube → flashcards',
    'Paste a video link. If the video has captions, we turn them into flashcards.') + `
    <div class="card start-card">
      <form id="yt-form" novalidate>
        <label for="yt-url">YouTube link</label>
        <input id="yt-url" placeholder="https://www.youtube.com/watch?v=…" inputmode="url">
        <p class="field-msg" id="err-yt" role="alert"></p>
        <p class="btn-row mt sticky-actions"><button class="btn btn-grad btn-lg" type="submit">Make flashcards</button></p>
        <p class="small">Works when the video has captions (most educational videos do, including auto-captions). No captions = no transcript — we will say so honestly instead of inventing cards.</p>
      </form>
      <div id="yt-preview" class="mt"></div>
    </div>`;
  $('#yt-form').onsubmit = async e => {
    e.preventDefault();
    const url = $('#yt-url').value.trim();
    const err = $('#err-yt');
    if (!/youtube\.com|youtu\.be/.test(url)) { err.textContent = 'Paste a YouTube link first.'; return; }
    err.textContent = '';
    const btn = e.target.querySelector('button[type="submit"]');
    btnBusy(btn, 'Fetching captions…');
    let data = null;
    try {
      const r = await fetch('/api/youtube', { method: 'POST',
        headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }) });
      data = await r.json().catch(() => null);
      if (!r.ok || !data || !data.transcript) {
        err.textContent = (data && data.error) ||
          'Could not get captions for that video. Try another video, or paste notes instead.';
        btnReset(btn); return;
      }
    } catch (e2) {
      err.textContent = 'Could not reach the caption service — check your connection and try again.';
      btnReset(btn); return;
    }
    btnBusy(btn, 'Making cards…');
    const { cards, ai } = await generateCardsFromText(data.transcript);
    btnReset(btn);
    if (!cards.length) { err.textContent = 'Captions found, but no clear facts to card. Try a more factual video.'; return; }
    mountCardPreview($('#yt-preview'), d, cards, ai, data.title || 'YouTube deck');
    $('#yt-preview').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
  };
}
function viewDeckRecord(main, d) {
  ensureData(d);
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  main.innerHTML = screenHead('/app/flashcards', 'Decks', 'Record lecture',
    'Speak and watch it transcribe, or type/paste the transcript — then make cards.') + `
    <div class="card start-card">
      <p class="btn-row">
        <button type="button" class="btn btn-grad" id="rec-toggle" ${SR ? '' : 'disabled'}>
          🎙️ ${SR ? 'Start recording' : 'Speech not supported here'}</button>
        <label class="btn btn-ghost" for="rec-audio">Upload audio note</label>
        <input id="rec-audio" type="file" accept="audio/*" hidden>
      </p>
      <p class="small" id="rec-status">${SR
        ? 'Live transcription uses your browser speech engine — best in Chrome. Check the transcript before making cards.'
        : 'This browser has no live speech transcription. Record on your phone voice app, then type or paste the key points below — or upload the audio to listen back while you type.'}</p>
      <div id="rec-player"></div>
      <label for="rec-text">Transcript</label>
      <textarea id="rec-text" style="min-height:180px" placeholder="Your lecture transcript appears here…"></textarea>
      <p class="field-msg" id="err-rec" role="alert"></p>
      <p class="btn-row mt sticky-actions"><button type="button" class="btn btn-grad btn-lg" id="rec-make">Make flashcards</button></p>
      <div id="rec-preview" class="mt"></div>
    </div>`;
  let recog = null, recording = false;
  const toggle = $('#rec-toggle');
  if (SR && toggle) toggle.onclick = () => {
    if (recording) { try { recog.stop(); } catch (e) {} return; }
    recog = new SR();
    recog.lang = 'en-GB'; recog.continuous = true; recog.interimResults = true;
    let finalText = $('#rec-text').value;
    recog.onresult = ev => {
      let interim = '';
      for (const res of ev.results) {
        if (res.isFinal) finalText += (finalText && !/\s$/.test(finalText) ? ' ' : '') + res[0].transcript;
        else interim += res[0].transcript;
      }
      $('#rec-text').value = finalText + (interim ? ' ' + interim : '');
    };
    recog.onend = () => { recording = false; toggle.textContent = '🎙️ Start recording';
      $('#rec-status').textContent = 'Recording stopped — tidy the transcript, then make cards.'; };
    recog.onerror = ev => { recording = false; toggle.textContent = '🎙️ Start recording';
      $('#rec-status').textContent = 'Speech stopped (' + (ev.error || 'error') +
        '). Check microphone permission, or type the transcript.'; };
    try { recog.start(); recording = true; toggle.textContent = '⏹ Stop recording';
      $('#rec-status').textContent = 'Listening… speak clearly, one idea at a time.'; }
    catch (e) { $('#rec-status').textContent = 'Could not start the microphone.'; }
  };
  $('#rec-audio').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    $('#rec-player').innerHTML =
      `<p class="small">Audio note: ${esc(f.name)} — listen back and type the key points (we do not fake a transcript).</p>
       <audio controls src="${URL.createObjectURL(f)}" style="width:100%"></audio>`;
  };
  $('#rec-make').onclick = async () => {
    const text = $('#rec-text').value.trim();
    if (text.length < 40) { $('#err-rec').textContent = 'Add a bit more transcript first — a few sentences minimum.'; return; }
    $('#err-rec').textContent = '';
    const btn = $('#rec-make'); btnBusy(btn, 'Making cards…');
    const { cards, ai } = await generateCardsFromText(text);
    btnReset(btn);
    if (!cards.length) { $('#err-rec').textContent = 'No clear facts found — add one fact per line and try again.'; return; }
    mountCardPreview($('#rec-preview'), d, cards, ai, 'Lecture deck');
    $('#rec-preview').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
  };
}
function viewDeckManual(main, d) {
  ensureData(d);
  let rows = [{ q: '', a: '' }, { q: '', a: '' }, { q: '', a: '' }];
  main.innerHTML = screenHead('/app/flashcards', 'Decks', 'Build a deck',
    'Write your own cards, one question and answer at a time.') + `
    <div class="card start-card">
      <label for="man-title">Deck title</label>
      <input id="man-title" placeholder="e.g. Chemistry — Ionic bonding">
      <div id="man-rows" class="mt"></div>
      <p class="btn-row mt"><button type="button" class="btn btn-ghost" id="man-add">+ Add card</button></p>
      <p class="field-msg" id="err-man" role="alert"></p>
      <p class="btn-row mt sticky-actions"><button type="button" class="btn btn-grad btn-lg" id="man-save">Save deck</button></p>
    </div>`;
  function draw() {
    $('#man-rows').innerHTML = rows.map((r, i) => `
      <div class="manual-row">
        <input data-man-q="${i}" placeholder="Question ${i + 1}" value="${esc(r.q)}">
        <input data-man-a="${i}" placeholder="Answer" value="${esc(r.a)}">
        <button type="button" class="mini-btn" data-man-del="${i}" aria-label="Remove card ${i + 1}">✕</button>
      </div>`).join('');
    main.querySelectorAll('[data-man-q]').forEach(inp =>
      inp.oninput = () => { rows[Number(inp.dataset.manQ)].q = inp.value; });
    main.querySelectorAll('[data-man-a]').forEach(inp =>
      inp.oninput = () => { rows[Number(inp.dataset.manA)].a = inp.value; });
    main.querySelectorAll('[data-man-del]').forEach(b => b.onclick = () => {
      rows.splice(Number(b.dataset.manDel), 1); if (!rows.length) rows.push({ q: '', a: '' }); draw();
    });
    if (rbHasGsap() && !reducedMotion())
      gsap.from('#man-rows .manual-row:last-child',
        { y: 10, opacity: 0, duration: .3, ease: 'back.out(1.8)', clearProps: 'transform,opacity' });
  }
  draw();
  $('#man-add').onclick = () => { rows.push({ q: '', a: '' }); draw(); };
  $('#man-save').onclick = () => {
    const title = $('#man-title').value.trim();
    const cards = rows.filter(r => r.q.trim() && r.a.trim())
      .map(r => ({ q: r.q.trim(), a: r.a.trim(), known: null }));
    if (!title) { $('#err-man').textContent = 'Give the deck a title.'; return; }
    if (!cards.length) { $('#err-man').textContent = 'Write at least one full card.'; return; }
    d.decks.unshift({ id: 'd' + Date.now(), title, cards });
    saveData(d);
    toast('Deck saved with ' + cards.length + ' cards.', 'success');
    go('/app/flashcards');
  };
}
function viewDeckCourse(main, d) {
  ensureData(d);
  main.innerHTML = screenHead('/app/flashcards', 'Decks', 'Official course decks',
    '203 spec-matched courses. Add one and it joins your decks and Today plan.') + `
    <div class="card start-card">
      <label for="course-search">Find official course decks</label>
      <input id="course-search" placeholder="Search subject, level or board…" autocomplete="off">
      <div id="course-list" class="mt">${loadingHTML('courses')}</div>
    </div>`;
  loadCatalog().then(catalog => {
    const list = $('#course-list'); if (!list) return;
    function draw(q) {
      const needle = String(q || '').toLowerCase();
      const hits = catalog.filter(c => !needle ||
        (c.level + ' ' + c.subject + ' ' + c.boardLabel).toLowerCase().includes(needle)).slice(0, 40);
      list.innerHTML = hits.length ? hits.map(c => {
        const added = (d.courses || []).some(x => courseKey(x) === courseKey(c));
        return `<div class="row"><span><strong style="color:var(--heading)">${esc(c.subject)}</strong><br>
          <span class="small">${esc(c.level)} · ${esc(c.boardLabel)}${c.specCode ? ' · ' + esc(c.specCode) : ''}</span></span>
          <span class="row-tools">
            <button type="button" class="btn ${added ? 'btn-ghost' : 'btn-green'} btn-sm"
              data-add-course="${esc(courseKey(c))}" ${added ? 'disabled' : ''}>${added ? 'Added ✓' : 'Add deck'}</button>
            <a class="btn btn-ghost btn-sm" href="/app/study?course=${encodeURIComponent(courseKey(c))}" data-link>Study</a>
          </span></div>`;
      }).join('') : '<p class="small">No courses match — try a subject name.</p>';
      list.querySelectorAll('[data-add-course]').forEach(b => b.onclick = () => {
        const c = catalog.find(x => courseKey(x) === b.dataset.addCourse);
        if (!c) return;
        d.courses = d.courses || [];
        if (!d.courses.some(x => courseKey(x) === courseKey(c)))
          d.courses.push({ level: c.level, board: c.board, slug: c.slug });
        d.course = { level: c.level, board: c.board, slug: c.slug };
        d.archivedDecks = (d.archivedDecks || []).filter(k => k !== courseKey(c));
        saveData(d);
        toast(c.subject + ' added to your decks.', 'success');
        draw($('#course-search').value);
      });
      if (rbHasGsap() && !reducedMotion())
        gsap.from(list.querySelectorAll('.row'),
          { y: 10, opacity: 0, duration: .3, stagger: .02, ease: 'power3.out', clearProps: 'transform,opacity' });
    }
    draw('');
    $('#course-search').oninput = e => draw(e.target.value);
  }).catch(() => { const l = $('#course-list'); if (l) l.innerHTML = errorHTML('courses'); });
}

/* ---------------- Live (honest lite) ----------------
   No realtime backend yet, so Live is: a shareable room code, the
   real leaderboard, your friends list, and a group-round timer.
   It never invents other students or fake presence. */
function viewLive(main, u, d) {
  ensureData(d);
  const room = d.liveRoom;
  main.innerHTML = `
    ${head('Live study room', 'Study at the same time as friends: share the room code, start the group timer, climb the real leaderboard.')}
    <div class="card">
      <h2>${room ? 'Room ' + esc(room.code) : 'Start or join a room'}</h2>
      ${room ? `<p class="small">Share this code with friends so you study together. Live sync is lite for now — scores come from the real leaderboard, nobody is faked.</p>
        <p class="btn-row"><button type="button" class="btn btn-green" id="live-share">Share room code</button>
        <button type="button" class="btn btn-ghost" id="live-leave">Leave room</button></p>`
      : `<p class="btn-row"><button type="button" class="btn btn-grad" id="live-create">Create room</button></p>
        <form id="live-join-form"><label for="live-code">Join with a code</label>
        <input id="live-code" placeholder="e.g. K7PX2" maxlength="8" style="text-transform:uppercase">
        <p class="btn-row mt"><button class="btn btn-green" type="submit">Join room</button></p></form>`}
    </div>
    <div class="card mt"><h2>Group round</h2>
      <p class="small">Everyone starts together: 10-minute focused round, then compare XP.</p>
      <p class="live-timer" id="live-timer">10:00</p>
      <p class="btn-row"><button type="button" class="btn btn-grad btn-lg" id="live-start">Start group round</button>
      <a class="btn btn-ghost" href="/app/study" data-link>Study now</a></p>
    </div>
    <div class="card mt"><h2>Leaderboard</h2><div id="live-board">${loadingHTML('leaderboard')}</div>
      <p class="small mt" id="live-board-note"></p>
      ${d.friends.length ? `<h3 class="mt">Your friends</h3>${d.friends.map(f =>
        `<div class="row"><span>${esc(f)}</span><span class="badge">Invite with room code</span></div>`).join('')}`
      : '<p class="small mt">No friends added yet — add them in Friends, then share your room code.</p>'}
    </div>`;
  const create = $('#live-create');
  if (create) create.onclick = () => {
    const code = Array.from({ length: 5 },
      () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join('');
    d.liveRoom = { code, joinedAt: Date.now() };
    saveData(d);
    toast('Room ' + code + ' created — share the code.', 'success');
    viewLive(main, u, d);
  };
  const joinForm = $('#live-join-form');
  if (joinForm) joinForm.onsubmit = e => {
    e.preventDefault();
    const code = $('#live-code').value.trim().toUpperCase();
    if (code.length < 4) { toast('Enter the room code your friend shared.', 'error'); return; }
    d.liveRoom = { code, joinedAt: Date.now() };
    saveData(d);
    toast('Joined room ' + code + '.', 'success');
    viewLive(main, u, d);
  };
  const share = $('#live-share');
  if (share) share.onclick = async () => {
    const text = 'Join my ReviseAI live study room — code ' + d.liveRoom.code +
      ' at https://reviseaii.co.uk/app/live (free)';
    try {
      if (navigator.share) { await navigator.share({ title: 'ReviseAI Live', text }); return; }
      throw new Error('no share');
    } catch (e) {
      try { await navigator.clipboard.writeText(text); toast('Room invite copied.', 'success'); }
      catch (e2) { toast(text, null); }
    }
  };
  const leave = $('#live-leave');
  if (leave) leave.onclick = () => { d.liveRoom = null; saveData(d); viewLive(main, u, d); };
  let timer = null;
  $('#live-start').onclick = () => {
    let left = 600;
    const el = $('#live-timer');
    clearInterval(timer);
    toast('Group round started — 10 minutes, go!', 'success');
    timer = setInterval(() => {
      left--;
      if (!document.body.contains(el)) { clearInterval(timer); return; }
      el.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
      if (left <= 0) { clearInterval(timer); el.textContent = 'Done 🎉';
        toast('Group round finished — check the leaderboard.', 'success'); }
    }, 1000);
  };
  const board = rows => `<table><thead><tr><th>#</th><th>Student</th><th>XP</th></tr></thead><tbody>
    ${rows.map((r, i) => `<tr class="${r[2] ? 'me' : ''}"><td>${i + 1}</td>
      <td>${esc(r[0])}${r[2] ? ' (you)' : ''}</td><td>${r[1]}</td></tr>`).join('')}</tbody></table>`;
  const el = $('#live-board');
  if (backendOn()) {
    Backend.leaderboard(20).then(rows => {
      if (!el || !document.body.contains(el)) return;
      const me = Backend.user();
      const real = (rows || []).map(r => [r.display_name, r.xp, !!(me && r.id === me.id)]);
      if (!real.some(r => r[2])) real.push([u.name, d.xp, true]);
      real.sort((a, b) => b[1] - a[1]);
      el.innerHTML = board(real);
      $('#live-board-note').textContent = real.length > 1
        ? 'Real students, ranked by XP.'
        : 'Just you so far — invite friends with your room code.';
    }).catch(() => { if (el) el.innerHTML = board([[u.name, d.xp, true]]); });
  } else if (el) {
    el.innerHTML = board([[u.name, d.xp, true]]);
    $('#live-board-note').textContent = 'Demo mode on this device: only your own XP shows.';
  }
}

/* ---------------- Learn: units -> unit page -> lesson page ---------------- */
function learnDoneKey(course, st) { return course.level + ':' + course.slug + ':' + st.title; }
function viewLearn(main, d) {
  ensureData(d);
  main.innerHTML = `
    ${head('Learn', 'Choose a unit. Each lesson teaches in short parts, checks you, then tests you.')}
    <div id="learn-picker"></div>
    <div id="learn-zone" class="mt">${loadingHTML('units')}</div>`;
  mountCoursePicker($('#learn-picker'), d, course => {
    const zone = $('#learn-zone');
    zone.innerHTML = loadingHTML(course.subject + ' units');
    loadCourseData(course).then(({ core, overlay }) => {
      if (!$('#learn-zone')) return;
      const pool = seBuildItems(core);
      const total = core.topics.reduce((n, t) => n + t.subtopics.length, 0);
      const done = core.topics.reduce((n, t) =>
        n + t.subtopics.filter(st => d.subtopicsDone.includes(learnDoneKey(course, st))).length, 0);
      zone.innerHTML = `
        <div class="card"><h2>${esc(courseLabel(course))}</h2>
          <p class="small">${done} of ${total} lessons completed · mastery ${seMastery(d, course, pool)}%</p>
          <div class="bar"><i style="width:${total ? (done / total) * 100 : 0}%"></i></div></div>
        <div class="unit-list mt">
        ${core.topics.map((t, ti) => {
          const mastery = seMastery(d, course, pool.filter(i => i.topic === t.title));
          const unitDone = t.subtopics.filter(st => d.subtopicsDone.includes(learnDoneKey(course, st))).length;
          return `<a class="unit-row" href="/app/learn/unit?unit=${ti}" data-link>
            <span class="unit-ring">${rbRingHTML(mastery, esc(t.title) + ' mastery')}</span>
            <span class="unit-meta"><strong>${esc(t.title)}</strong>
            <span class="small">${t.subtopics.length} lessons · ${unitDone} done · ${mastery}% mastery</span></span>
            <span class="unit-go" aria-hidden="true">›</span></a>`;
        }).join('')}
        </div>`;
      zone.querySelectorAll('[data-rb-ring]').forEach(r => rbSetRing(r, Number(r.dataset.rbRing) || 0));
    }).catch(() => { zone.innerHTML = errorHTML('units'); });
  });
}
function viewLearnUnit(main, d) {
  ensureData(d);
  const ti = Number(new URLSearchParams(location.search).get('unit') || 0);
  main.innerHTML = screenHead('/app/learn', 'Learn', 'Unit', 'Loading…') +
    '<div id="unit-zone">' + loadingHTML('unit') + '</div>';
  loadCatalog().then(catalog => {
    const course = currentCourse(d, catalog);
    return loadCourseData(course).then(({ core }) => {
      const zone = $('#unit-zone'); if (!zone) return;
      const topic = core.topics[ti] || core.topics[0];
      if (!topic) { zone.innerHTML = errorHTML('this unit'); return; }
      const pool = seBuildItems(core);
      const mastery = seMastery(d, course, pool.filter(i => i.topic === topic.title));
      main.querySelector('.screen-head').outerHTML = screenHead('/app/learn', 'Learn', topic.title,
        courseLabel(course) + ' · ' + mastery + '% mastery');
      const z2 = $('#unit-zone');
      z2.innerHTML = `
        <p class="btn-row"><a class="btn btn-grad" href="/app/study?topic=${encodeURIComponent(topic.title)}" data-link>Study this unit</a>
        ${course.level === 'BTEC' ? '<a class="btn btn-ghost" href="/app/coursework" data-link>Coursework Coach</a>' : ''}</p>
        <div class="unit-list mt">
        ${topic.subtopics.map((st, si) => {
          const prog = d.lessonProgress[learnDoneKey(course, st)];
          const isDone = d.subtopicsDone.includes(learnDoneKey(course, st));
          return `<a class="unit-row" href="/app/learn/lesson?unit=${ti}&lesson=${si}" data-link>
            <span class="lesson-num">${isDone ? '✓' : si + 1}</span>
            <span class="unit-meta"><strong>${esc(st.title)}</strong>
            <span class="small">${isDone ? 'Completed' : 'Teach · check · apply'}${prog && prog.checksTotal ? ' · checks ' + prog.checksCorrect + '/' + prog.checksTotal : ''}</span></span>
            <span class="unit-go" aria-hidden="true">›</span></a>`;
        }).join('')}
        </div>
        ${(core.glossary.length || core.formulas.length || core.practicals.length) ? `
        <details class="card mt reference-card"><summary><strong style="color:var(--heading)">Reference</strong>
          <span class="small"> — glossary, formulas and practicals, only if you need them</span></summary>
          ${core.glossary.length ? '<h3 class="mt">Glossary</h3>' + core.glossary.map(g =>
            `<div class="row"><span><strong style="color:var(--heading)">${esc(g.term)}</strong><br>
            <span class="small">${esc(g.definition)}${g.example ? ' — ' + esc(g.example) : ''}</span></span></div>`).join('') : ''}
          ${core.formulas.length ? '<h3 class="mt">Formulas &amp; procedures</h3>' + core.formulas.map(f =>
            `<div class="row"><span><strong style="color:var(--heading)">${esc(f.name)}</strong><br>
            <span class="small">${esc(f.formula)}${f.when ? '<br>Use: ' + esc(f.when) : ''}${f.example ? '<br>Example: ' + esc(f.example) : ''}</span></span></div>`).join('') : ''}
          ${core.practicals.length ? '<h3 class="mt">Required practicals</h3>' + core.practicals.map(pr =>
            `<div class="row"><span><strong style="color:var(--heading)">${esc(pr.name)}</strong>
            ${pr.detail ? `<br><span class="small">${esc(pr.detail)}</span>` : ''}</span></div>`).join('') : ''}
        </details>` : ''}`;
    });
  }).catch(() => { const z = $('#unit-zone'); if (z) z.innerHTML = errorHTML('this unit'); });
}
function viewLearnLesson(main, d) {
  ensureData(d);
  const params = new URLSearchParams(location.search);
  const ti = Number(params.get('unit') || 0), si = Number(params.get('lesson') || 0);
  main.innerHTML = screenHead('/app/learn/unit?unit=' + ti, 'Unit', 'Lesson', 'Loading…') +
    '<div id="lesson-zone">' + loadingHTML('lesson') + '</div>';
  loadCatalog().then(catalog => {
    const course = currentCourse(d, catalog);
    return loadCourseData(course).then(({ core }) => {
      const zone = $('#lesson-zone'); if (!zone) return;
      const topic = core.topics[ti] || core.topics[0];
      const st = topic && (topic.subtopics[si] || topic.subtopics[0]);
      if (!topic || !st) { zone.innerHTML = errorHTML('this lesson'); return; }
      trackActivity(d, 'lesson', 'Lesson — ' + st.title + ' (' + courseLabel(course) + ')',
        '/app/learn/lesson?unit=' + ti + '&lesson=' + si,
        { course: courseKey(course), topic: topic.title, subtopic: st.title });
      setPref(d, 'learnTopic', topic.title);
      const pool = seBuildItems(core);
      const segments = seLessonSegments(st);
      const subItems = pool.filter(i => i.subtopic === st.title);
      const checkPool = subItems.length >= 3 ? subItems : pool.filter(i => i.topic === topic.title);
      let seg = 0, checksCorrect = 0, checksTotal = 0;
      const checksAttempted = new Set(); let applyAttempted = false;
      const backHref = '/app/learn/unit?unit=' + ti;
      function setHead(sub) {
        const h = main.querySelector('.screen-head');
        if (h) h.outerHTML = screenHead(backHref, topic.title, st.title, sub);
      }
      function drawSegment() {
        if (seg >= segments.length) return drawApply();
        setHead('Part ' + (seg + 1) + ' of ' + segments.length + ' · ' + courseLabel(course));
        const kp = (st.keyPoints || [])[seg % Math.max(1, (st.keyPoints || []).length)];
        const z = $('#lesson-zone');
        z.innerHTML = `<div class="card lesson-card">
          <div class="bar" style="margin-bottom:18px"><i style="width:${seg / segments.length * 100}%"></i></div>
          <p class="se-lesson-text">${esc(segments[seg])}</p>
          ${kp ? `<p class="se-keypoint"><strong style="color:var(--heading)">Key point:</strong> ${esc(kp)}</p>` : ''}
          ${seg === segments.length - 1 && (st.examTips || []).length
            ? `<p class="small"><strong style="color:var(--heading)">Exam tip:</strong> ${esc(st.examTips[0])}</p>` : ''}
          <p class="btn-row mt sticky-actions">
            <button class="btn btn-grad btn-lg" id="lesson-check">Check me</button>
            <button class="btn btn-ghost" id="lesson-skip">Skip check</button></p>
        </div>`;
        window.scrollTo(0, 0);
        z.querySelector('#lesson-skip').onclick = () => { seg++; drawSegment(); };
        /* Skipping a check is allowed, but the lesson only counts as
           Completed once every check and the Apply round are attempted. */
        z.querySelector('#lesson-check').onclick = () => {
          setHead('Quick check · part ' + (seg + 1) + ' of ' + segments.length);
          const z2 = $('#lesson-zone');
          z2.innerHTML = '<div id="lesson-check-zone"></div>';
          window.scrollTo(0, 0);
          mountStudyRound(z2.querySelector('#lesson-check-zone'), d, {
            course, core, pool: checkPool.length ? checkPool : pool,
            subtopic: checkPool === subItems ? st.title : undefined,
            topic: checkPool === subItems ? undefined : topic.title,
            count: 1, noMatching: true, title: 'Quick check',
            onRoundComplete: r => { checksTotal += r.answered; checksCorrect += r.correct;
              if (r.answered > 0) checksAttempted.add(seg); },
            onDone: () => { seg++; drawSegment(); },
            onExit: () => { seg++; drawSegment(); }
          });
        };
      }
      function drawApply() {
        setHead('Apply it · short round on this lesson');
        const z = $('#lesson-zone');
        z.innerHTML = '<div id="lesson-apply-zone"></div>';
        window.scrollTo(0, 0);
        mountStudyRound(z.querySelector('#lesson-apply-zone'), d, {
          course, core, pool: checkPool.length ? checkPool : pool,
          subtopic: checkPool === subItems ? st.title : undefined,
          topic: checkPool === subItems ? undefined : topic.title,
          count: 8, title: st.title,
          onRoundComplete: r => {
            checksTotal += r.answered; checksCorrect += r.correct;
            applyAttempted = r.answered > 0;
            const gated = applyAttempted && checksAttempted.size >= segments.length;
            d.lessonProgress[learnDoneKey(course, st)] = {
              checksCorrect, checksTotal, checksAttempted: checksAttempted.size,
              checksRequired: segments.length, applyAttempted,
              completedAt: gated ? new Date().toISOString() : null };
            if (gated && !d.subtopicsDone.includes(learnDoneKey(course, st))) {
              d.subtopicsDone.push(learnDoneKey(course, st));
            }
            saveData(d);
          },
          onDone: () => {
            const gated = applyAttempted && checksAttempted.size >= segments.length;
            if (gated) return go(backHref);
            const firstSkipped = segments.findIndex((_, i) => !checksAttempted.has(i));
            const z3 = $('#lesson-zone');
            if (!z3) return go(backHref);
            z3.innerHTML = `<div class="card center"><h2>Nearly there</h2>
              <p>This lesson counts as Completed once every quick check and the
              Apply round are attempted (${checksAttempted.size}/${segments.length} checks done).
              Skipping is fine — it just doesn't tick the lesson off.</p>
              <p class="btn-row sticky-actions" style="justify-content:center">
              <button class="btn btn-grad btn-lg" id="lesson-redo-checks">Do the missed checks</button>
              <button class="btn btn-ghost" id="lesson-back-unit">Back to unit</button></p></div>`;
            z3.querySelector('#lesson-redo-checks').onclick = () => {
              seg = Math.max(0, firstSkipped); drawSegment(); };
            z3.querySelector('#lesson-back-unit').onclick = () => go(backHref);
          },
          onExit: () => go(backHref)
        });
      }
      drawSegment();
    });
  }).catch(() => { const z = $('#lesson-zone'); if (z) z.innerHTML = errorHTML('this lesson'); });
}


/* ---------------- AI tutor (demo brain + API stub) ---------------- */
function demoTutorReply(q) {
  const s = q.toLowerCase();
  if (/(quadratic|factoris|algebra|equation)/.test(s))
    return 'For quadratics: try factorising first — two numbers that multiply to c and add to b. No luck? Use x = (−b ± √(b²−4ac)) / 2a. Paste your exact question and I will walk it through step by step.';
  if (/(cell|mitochondria|biology|photosynthesis)/.test(s))
    return 'Key cell facts: mitochondria release energy in respiration, ribosomes make proteins, the membrane controls entry/exit, and chloroplasts (plants only) do photosynthesis. Want a 5-question quiz on this?';
  if (/(essay|english|paragraph|structure)/.test(s))
    return 'Use PEEL: Point, Evidence, Explain, Link. Short quotes, analyse single words, and link back to the question every paragraph. Paste a paragraph below in marking mode and I will give feedback.';
  if (/(exam|plan|revise|revision|timetable)/.test(s))
    return 'Best plan: little and often. Add your exam in Exam Ready and I will spread sessions backwards from the date, weakest topics first. Short daily sessions beat one huge cram.';
  if (/(break.?even|finance|business)/.test(s))
    return 'Break-even = fixed costs ÷ (selling price − variable cost per unit). Show formula, substitute the numbers, then write a one-line conclusion. That structure picks up the method marks.';
  if (/(memory|psychology)/.test(s))
    return 'Multi-store model: sensory register → short-term memory (7±2 items, about 18–30 seconds) → long-term memory, via rehearsal. Link each store to capacity, duration and coding for full marks.';
  if (/^(hi|hello|hey)\b/.test(s))
    return 'Hey! Ask me about a topic, or paste an answer and I will mark it. Try: "Explain quadratic equations" or "How do I structure an essay?"';
  return 'Good question — I could not reach the AI or find that in your notes just now. Try asking about a topic from your subject, or pick your subject above so I can search its notes.';
}
function markingFeedback(text) {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const paras = text.trim().split(/\n\s*\n/).filter(Boolean).length;
  const hasEvidence = /["“”']/.test(text) || /\bfor example\b/i.test(text);
  const hasLink = /\b(therefore|this shows|overall|in conclusion|because)\b/i.test(text);
  const score = Math.min(10, 3 + (words > 80 ? 2 : words > 40 ? 1 : 0) + (paras > 1 ? 2 : 0) + (hasEvidence ? 2 : 0) + (hasLink ? 1 : 0));
  return `Local marking estimate: ${score}/10 · ${words} words · ${paras} paragraph(s).\n` +
    (hasEvidence ? '✓ You used evidence/examples. ' : '✗ Add a short quotation or example as evidence. ') +
    (hasLink ? '✓ You linked points with connectives. ' : '✗ Link back with "this shows…" or "therefore…". ') +
    (words < 60 ? 'Develop each point further — aim for 100+ words.' : 'Good length. Now tighten your opening point.') +
    '\nThis is a local estimate while the AI marker is busy — paste it again in a minute for full AI marking.';
}

const STOPWORDS = new Set('what is the a an how do does why when where which who can you explain tell me about of in on for to and or with it this that are was were be been i my we'.split(' '));
function tutorHits(core, q) {
  const words = [...new Set(q.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/)
    .filter(w => w.length > 2 && !STOPWORDS.has(w)))];
  if (!words.length) return null;
  const score = text => { const t = text.toLowerCase(); return words.reduce((n, w) => n + (t.includes(w) ? 1 : 0), 0); };
  const hits = [];
  core.glossary.forEach(g => {
    const sc = score(g.term) * 3 + score(g.definition);
    if (sc) hits.push({ sc, text: g.term + ': ' + g.definition + (g.example ? ' Example: ' + g.example : ''), where: 'Glossary' });
  });
  core.topics.forEach(t => t.subtopics.forEach(st => {
    const sc = score(st.title) * 3 + score(st.notes) + score(st.keyPoints.join(' '));
    if (sc) hits.push({ sc, text: st.notes.slice(0, 700) + (st.keyPoints.length ? '\nKey points: ' + st.keyPoints.slice(0, 4).join('; ') : ''),
                        where: t.title + ' → ' + st.title });
  }));
  core.flashcards.forEach(c => {
    const sc = score(c.front) * 2 + score(c.back);
    if (sc) hits.push({ sc, text: c.front + '\n' + c.back, where: c.topic || 'Flashcards' });
  });
  hits.sort((a, b) => b.sc - a.sc);
  return hits;
}
function backendTutorReply(core, course, q) {
  const hits = tutorHits(core, q);
  if (!hits.length || hits[0].sc < 2) return null;
  return 'From your ' + courseLabel(course) + ' notes (' + hits[0].where + '):\n' + hits[0].text +
    (hits[1] && hits[1].where !== hits[0].where ? '\n\nRelated (' + hits[1].where + '): ' + hits[1].text.slice(0, 350) : '');
}

function viewTutor(main, d) {
  ensureData(d);
  main.innerHTML = `
    ${head('AI Tutor', 'Ask, get marked, improve. Answers are grounded in your subject notes, with citations — and the tutor remembers this conversation.')}
    <div id="tutor-picker"></div>
    <div class="card mt">
      <div class="chat" id="chat">
        <div class="msg bot"><strong>ReviseAI Tutor:</strong> Hey! Ask me about your subject, paste an answer to be marked, or tap “Quiz me” after an answer and I'll test you on it.</div>
      </div>
      <div class="chips pill-glide mt">
        <button class="chip active" id="mode-ask">Ask a question</button>
        <button class="chip" id="mode-mark">Get marked</button>
      </div>
      <form id="tutor-form">
        <label for="t-input" id="t-label">Your question</label>
        <textarea id="t-input" required placeholder="e.g. Explain limited liability simply"></textarea>
        <p class="btn-row mt"><button class="btn btn-grad" type="submit">Send</button>
        <span class="small" id="t-count"></span></p>
      </form>
    </div>`;
  let mode = d.prefs.tutorMode === 'mark' ? 'mark' : 'ask', course = null;
  const history = []; // {role, content} — sent to /api/tutor, capped server-side
  let lastTopic = '';
  mountCoursePicker($('#tutor-picker'), d, c => { course = c; });
  const setMode = m => {
    mode = m;
    $('#mode-ask').classList.toggle('active', m === 'ask');
    $('#mode-mark').classList.toggle('active', m === 'mark');
    $('#t-label').textContent = m === 'ask' ? 'Your question' : 'Paste your answer to be marked';
    $('#t-input').placeholder = m === 'ask'
      ? 'e.g. Explain limited liability simply'
      : 'Paste your paragraph or essay answer here… (feedback only — I never rewrite assessed work)';
  };
  /* gliding pill (rbLibGlide) is the sole mode indicator — no underline */
  $('#mode-ask').onclick = () => { setMode('ask'); setPref(d, 'tutorMode', 'ask'); };
  $('#mode-mark').onclick = () => { setMode('mark'); setPref(d, 'tutorMode', 'mark'); };
  setMode(mode);
  $('#t-input').addEventListener('input', e => {
    const cap = mode === 'mark' ? 12000 : 4000;
    $('#t-count').textContent = e.target.value.length + ' / ' + cap;
  });
  function chatAtBottom(chat) {
    return chat.scrollHeight - chat.scrollTop - chat.clientHeight < 90;
  }
  function bubble(html, me, isHTML) {
    const chat = $('#chat');
    const stick = chatAtBottom(chat);
    const div = document.createElement('div');
    div.className = 'msg rb-msg-in ' + (me ? 'me' : 'bot');
    if (isHTML) div.innerHTML = html; else div.textContent = html;
    chat.appendChild(div);
    if (stick || me) chat.scrollTop = chat.scrollHeight;
    return div;
  }
  function followChips(topic) {
    const chat = $('#chat');
    const row = document.createElement('div');
    row.className = 'chips se-follow-chips';
    row.innerHTML = `
      <button type="button" class="chip" data-follow="quiz">Quiz me on this</button>
      <button type="button" class="chip" data-follow="simpler">Explain simpler</button>
      <button type="button" class="chip" data-follow="exam">Exam-style question</button>`;
    chat.appendChild(row);
    chat.scrollTop = chat.scrollHeight;
    row.querySelector('[data-follow="quiz"]').onclick = () => {
      go('/app/study' + (topic ? '?topic=' + encodeURIComponent(topic) : ''));
    };
    row.querySelector('[data-follow="simpler"]').onclick = () =>
      send('Explain that more simply, with a everyday example.', 'ask');
    row.querySelector('[data-follow="exam"]').onclick = () =>
      send('Give me one exam-style question on this topic, then wait for my answer before marking it.', 'ask');
  }
  async function send(text, sendMode) {
    text = String(text || '').trim();
    if (!text) return;
    bubble(text, true);
    history.push({ role: 'user', content: text.slice(0, 2000) });
    const thinking = bubble('<span class="rb-typing" aria-label="Thinking"><i></i><i></i><i></i></span>', false, true);
    const rbOrbTimer = setTimeout(() => { /* Libraries.dev thinking-orb: only if wait >2s */
      if (thinking.isConnected && thinking.querySelector('.rb-typing'))
        thinking.innerHTML = '<span class="rb-thinking-orb" role="status" aria-label="AI tutor is thinking"></span><span class="small">Thinking…</span>';
    }, 2000);
    let core = null;
    if (course) { try { core = (await loadCourseData(course)).core; } catch (err) {} }
    const hits = core ? tutorHits(core, text) : [];
    const snippets = hits.slice(0, 3).map(h => h.where + ': ' + h.text.slice(0, 1000));
    if (hits.length) lastTopic = String(hits[0].where).split(' → ')[0];
    let reply = null, source = 'ai';
    try {
      const r = await fetch('/api/tutor', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: sendMode, message: text,
          history: history.slice(-12),
          context: { course: course ? courseLabel(course) : '', snippets } })
      });
      const j = await r.json().catch(() => null);
      if (r.ok && j && j.reply) reply = j.reply;
    } catch (err) { /* fall through to honest local fallback */ }
    if (!reply && sendMode === 'mark') { reply = markingFeedback(text); source = 'local-marking'; }
    if (!reply && course && core) {
      reply = backendTutorReply(core, course, text);
      source = 'notes';
      if (!reply) {
        reply = 'I could not find that in your ' + courseLabel(course) +
          ' notes. Try a keyword from one of these topics: ' +
          core.topics.slice(0, 6).map(t => t.title).join(', ') + '.';
        source = 'notes';
      }
    }
    if (!reply) { reply = demoTutorReply(text); source = 'local'; }
    history.push({ role: 'assistant', content: String(reply).slice(0, 2000) });
    const sourceLabel = source === 'ai' ? ''
      : source === 'local-marking' ? '<p class="small"><span class="badge amber">Local marking estimate — AI busy</span></p>'
      : source === 'notes' ? '<p class="small"><span class="badge amber">From your subject notes — AI busy</span></p>'
      : '<p class="small"><span class="badge amber">Offline help</span></p>';
    const cites = hits.slice(0, 3).map(h =>
      `<span class="badge se-cite">${esc(h.where)}</span>`).join(' ');
    clearTimeout(rbOrbTimer);
    rbLibStreamHTML(thinking, sourceLabel + mdHTML(reply) +
      (cites ? `<p class="se-cites">${cites}</p>` : '')); /* Kobra streaming text */
    const chat = $('#chat');
    chat.scrollTop = chat.scrollHeight;
    followChips(lastTopic);
    trackActivity(d, 'tutor', 'AI Tutor — ' + (course ? courseLabel(course) : ''),
      '/app/tutor', { course: course ? courseKey(course) : null, topic: lastTopic });
  }
  $('#tutor-form').onsubmit = e => {
    e.preventDefault();
    const text = $('#t-input').value.trim();
    if (!text) return;
    $('#t-input').value = '';
    $('#t-count').textContent = '';
    send(text, mode);
  };
}


/* ---------------- quizzes hub: mode cards -> dedicated pages ---------------- */
function viewQuizzes(main, d) {
  ensureData(d);
  const params = new URLSearchParams(location.search);
  /* Legacy deep links land on the dedicated pages. */
  if (params.get('mode') === 'test' || params.get('mode') === 'match' || params.get('due') === '1') {
    const dest = params.get('mode') === 'test' ? '/app/quizzes/test'
      : params.get('mode') === 'match' ? '/app/quizzes/match' : '/app/study?due=1';
    const tq = params.get('topic') ? (dest.includes('?') ? '&' : '?') + 'topic=' + encodeURIComponent(params.get('topic')) : '';
    history.replaceState({}, '', dest + tq);
    return viewApp(dest.split('?')[0]);
  }
  main.innerHTML = `
    ${head('Quizzes & Tests', 'Choose a mode. Each opens its own screen — timers only start when you do.')}
    <div id="quiz-picker"></div>
    <div id="quiz-zone" class="mt">${loadingHTML('quizzes')}</div>
    <div class="card mt"><h2>Past scores</h2><div id="score-list"></div></div>`;
  function drawScores() {
    const el = $('#score-list');
    if (!el) return;
    el.innerHTML = d.quizScores.length
      ? d.quizScores.slice().reverse().slice(0, 12).map(s =>
        `<div class="row"><span>${esc(s.date)}${s.subject ? ' · ' + esc(s.subject) : ''}</span>
         <span class="badge ${s.pct >= 70 ? '' : 'amber'}">${s.score}/${s.total} · ${s.pct}%</span></div>`).join('')
      : '<p class="small">No tests yet — your scores will show here.</p>';
  }
  mountCoursePicker($('#quiz-picker'), d, course => {
    const zone = $('#quiz-zone');
    zone.innerHTML = loadingHTML(course.subject + ' quizzes');
    loadCourseData(course).then(({ core, overlay }) => {
      if (!$('#quiz-zone')) return;
      const pool = seBuildItems(core);
      const topics = core.topics.map(t => t.title);
      let chosen = topics.includes(params.get('topic')) ? params.get('topic')
        : (topics.includes(d.prefs.quizTopic) ? d.prefs.quizTopic : '');
      const due = pool.filter(i => seIsDue(d, course, i));
      function drawHub() {
        const tq = chosen ? '?topic=' + encodeURIComponent(chosen) : '';
        zone.innerHTML = `<div class="card">
          <h2>${esc(courseLabel(course))}</h2>
          <p class="small">Mastery ${seMastery(d, course, pool)}%${due.length ? ' · ' + due.length + ' due today' : ''} · Daily quest ${Math.min(seDailyCount(d), seDailyTarget(d))}/${seDailyTarget(d)}</p>
          <label>Topic / unit</label>
          <div class="chips" id="quiz-topics">
            <button type="button" class="chip ${!chosen ? 'active' : ''}" data-qtopic="">All topics</button>
            ${topics.map(t => `<button type="button" class="chip ${t === chosen ? 'active' : ''}" data-qtopic="${esc(t)}">${esc(t)}</button>`).join('')}
          </div>
          <div class="mode-grid mt">
            <a class="mode-card primary" href="/app/study${tq}" data-link>
              <strong>Study round</strong><span>10 mixed questions — MCQ, fill-in-blank, typed recall, matching. Misses re-asked.</span></a>
            <a class="mode-card" href="/app/quizzes/test${tq}" data-link>
              <strong>Test mode</strong><span>Timed exam questions, marks-weighted, per-question review. Timer starts on Start.</span></a>
            <a class="mode-card" href="/app/quizzes/match${tq}" data-link>
              <strong>Match</strong><span>6 term pairs against the clock. Wrong pair = +1 second.</span></a>
            <a class="mode-card" href="/app/study/flip${tq}" data-link>
              <strong>Flip cards</strong><span>Classic flashcards with Know / Still-learning piles.</span></a>
            ${due.length ? `<a class="mode-card" href="/app/study?due=1" data-link>
              <strong>Due today (${due.length})</strong><span>Spaced review of what your memory needs now.</span></a>` : ''}
          </div></div>`;
        zone.querySelectorAll('[data-qtopic]').forEach(ch => ch.onclick = () => {
          chosen = ch.dataset.qtopic;
          setPref(d, 'quizTopic', chosen);
          drawHub();
        });
      }
      drawHub();
    }).catch(() => { zone.innerHTML = errorHTML('quizzes'); });
  });
  drawScores();
}


/* ---------------- friends / leaderboard ---------------- */
function viewFriends(main, u, d) {
  /* Real students only: no preset/demo names or invented XP, ever.
     Until other real accounts appear on the leaderboard, the board
     honestly shows just you. */
  function boardHTML(rows) {
    return `<table><thead><tr><th>#</th><th>Student</th><th>XP</th></tr></thead><tbody>
      ${rows.map((r, i) => `<tr class="${r[2] ? 'me' : ''}">
        <td><span class="rb-rank ${i < 3 ? 'rb-rank-top' : ''}">${i + 1}</span></td><td>${esc(r[0])}${r[2] ? ' (you)' : ''}</td><td>${r[1]}</td></tr>`).join('')}
      </tbody></table>`;
  }
  /* Item 23: stacked initial avatars of REAL board students only; tap fans
     them out with names. One student = one avatar, honest empty state. */
  function avatarStackHTML(rows) {
    const initials = name => String(name || '?').trim().split(/\s+/).slice(0, 2)
      .map(w => w[0] || '').join('').toUpperCase() || '?';
    return `<button type="button" class="avatar-stack" id="avatar-stack"
      aria-label="${rows.length} student${rows.length === 1 ? '' : 's'} on the board — tap to spread avatars" aria-expanded="false">
      ${rows.slice(0, 8).map((r, i) =>
        `<span class="avatar ${r[2] ? 'me' : ''}" style="--i:${i};z-index:${20 - i}" title="${esc(r[0])}${r[2] ? ' (you)' : ''}">${esc(initials(r[0]))}</span>`).join('')}
      </button>
      <p class="small avatar-names" id="avatar-names" hidden>${rows.slice(0, 8).map(r => esc(r[0]) + (r[2] ? ' (you)' : '')).join(' · ')}</p>`;
  }
  function mountAvatarStack(rows) {
    const holder = $('#avatar-holder');
    if (!holder) return;
    holder.innerHTML = avatarStackHTML(rows);
    const stack = $('#avatar-stack'), names = $('#avatar-names');
    if (stack) stack.onclick = () => {
      const open = stack.classList.toggle('fanned');
      stack.setAttribute('aria-expanded', open);
      if (names) names.hidden = !open;
    };
  }
  main.innerHTML = `
    ${head('Friends & leaderboard', 'Friendly competition: climb the board with XP from flashcards, lessons and quizzes.')}
    <div class="grid2">
      <div class="card"><h2>Leaderboard</h2><div id="avatar-holder"></div><div id="board">${boardHTML([[u.name, d.xp, true]])}</div>
        <p class="small mt" id="board-note">${backendOn()
          ? 'Just you so far — as more students join ReviseAI and earn XP, they will appear here.'
          : 'Demo mode on this device: only your own XP shows here.'}</p></div>
      <div class="card"><h2>Add a friend</h2>
        <form id="friend-form">
          <label for="friend-name">Friend's name</label>
          <input id="friend-name" required placeholder="Friend's name">
          <p class="mt"><button class="btn btn-green" type="submit">Add friend</button></p>
        </form>
        <h3 class="mt">Your friends</h3>
        <div id="friend-list">${d.friends.length ? d.friends.map(f => `<div class="row"><span>${esc(f)}</span><span class="badge">Friend</span></div>`).join('') : '<p>No friends added yet. Invite a friend to join ReviseAI and compete on XP.</p>'}</div>
      </div>
    </div>`;
  mountAvatarStack([[u.name, d.xp, true]]);
  if (backendOn()) {
    Backend.leaderboard(20).then(rows => {
      if (!rows || !rows.length || !$('#board')) return;
      const me = Backend.user();
      const real = rows.map(r => [r.display_name, r.xp, !!(me && r.id === me.id)]);
      if (!real.some(r => r[2])) real.push([u.name, d.xp, true]);
      real.sort((a, b) => b[1] - a[1]);
      $('#board').innerHTML = boardHTML(real);
      mountAvatarStack(real);
      const note = $('#board-note');
      if (note) note.textContent = real.length > 1
        ? 'Real students, ranked by XP.'
        : 'Just you so far — as more students join ReviseAI and earn XP, they will appear here.';
    }).catch(() => {});
  }
  $('#friend-form').onsubmit = e => {
    e.preventDefault();
    const name = $('#friend-name').value.trim();
    if (!name) return;
    d.friends.push(name); saveData(d);
    toast(name + ' added to your friends list.', 'success');
    viewFriends(main, u, d);
  };
}

/* ---------------- outcomes, spaced resurface, streaks (all free) ---------------- */
const todayStr = (offsetDays) => new Date(Date.now() + (offsetDays || 0) * 864e5).toISOString().slice(0, 10);
function ensureData(d) {
  d.outcomes = d.outcomes || {};           // itemKey -> outcome record
  d.criteriaTicks = d.criteriaTicks || {}; // course|unit|code -> true
  d.streakInfo = d.streakInfo || { freezes: 0, lastStudy: null, prevStreak: 0, repairFor: null, freezeAwarded: [] };
  d.subtopicsDone = d.subtopicsDone || [];
  d.quizScores = d.quizScores || [];
  d.exams = d.exams || [];
  d.decks = d.decks || [];
  d.friends = d.friends || [];
  d.activity = d.activity && d.activity.length === 7 ? d.activity : [0, 0, 0, 0, 0, 0, 0];
  d.courses = d.courses || [];
  d.weakTopics = d.weakTopics || [];
  if (typeof d.xp !== 'number') d.xp = 0;
  if (typeof d.streak !== 'number') d.streak = 0;
  if (!('onboarding' in d)) d.onboarding = null;
  if (!('lastActivity' in d)) d.lastActivity = null;
  d.prefs = d.prefs || {};
  d.starred = d.starred || {};
  if (!('studySettings' in d)) d.studySettings = null;
  if (!('dailyQuest' in d)) d.dailyQuest = null;
  d.matchBest = d.matchBest || {};
  d.lessonProgress = d.lessonProgress || {};
  d.reminders = d.reminders || null;      // {time, enabled, lastNotified}
  if (!('diagnostic' in d)) d.diagnostic = null;
  if (typeof d.keys !== 'number') d.keys = 8;      // hint tokens, start 8
  if (typeof d.coins !== 'number') d.coins = 0;    // earned studying, never bought
  d.archivedDecks = d.archivedDecks || [];
  if (!('liveRoom' in d)) d.liveRoom = null;
  return d;
}
const itemId = s => { let h = 5381; s = String(s); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); };
/* Spaced schedule: miss -> resurface next session; then correct answers
   push it out 1 day, 3 days, 7 days, 14 days. */
const SPACED_DAYS = [0, 1, 3, 7, 14];
/* Cram compression: with an exam inside 14 days intervals shrink so
   items resurface before the exam, not after it. */
function spacedDaysFor(d) {
  ensureData(d);
  const next = (d.exams || []).map(x => x.date).filter(Boolean).sort()[0];
  if (!next) return SPACED_DAYS;
  const days = Math.ceil((new Date(next) - Date.now()) / 864e5);
  if (days <= 3) return [0, 0, 1, 1, 2];
  if (days <= 14) return [0, 1, 2, 4, 7];
  return SPACED_DAYS;
}
function recordOutcome(d, course, kind, text, topic, correct, opts) {
  ensureData(d);
  if (!text) return;
  const ck = course ? courseKey(course) : 'own-deck';
  const key = ck + '|' + kind + '|' + itemId(text);
  const o = d.outcomes[key] || { course: ck,
    courseLabel: course ? courseLabel(course) : 'Your decks',
    kind, text: String(text).slice(0, 300), topic: topic || '', right: 0, wrong: 0, stage: 0, due: todayStr() };
  if (correct) {
    o.right++;
    /* typed recall is harder evidence: jump two stages (longer interval) */
    o.stage = Math.min(o.stage + (opts && opts.typed ? 2 : 1), SPACED_DAYS.length - 1);
    o.due = todayStr(spacedDaysFor(d)[o.stage]);
  } else {
    o.wrong++;
    o.stage = Math.max(0, o.stage - 1); // demote one level, re-ask sooner
    o.due = todayStr(1); // resurface tomorrow (and again this round)
  }
  o.last = todayStr();
  if (topic) o.topic = topic;
  d.outcomes[key] = o;
}
function dueItems(d, course, kind) {
  ensureData(d);
  return Object.values(d.outcomes).filter(o =>
    (o.right + o.wrong) > 0 && o.due <= todayStr() &&
    (!course || o.course === courseKey(course)) &&
    (!kind || o.kind === kind));
}
function memoryStrength(d, course) {
  ensureData(d);
  const items = Object.values(d.outcomes).filter(o => !course || o.course === courseKey(course));
  if (!items.length) return null;
  const score = items.reduce((n, o) => n + (o.stage / (SPACED_DAYS.length - 1)), 0) / items.length;
  return { pct: Math.round(score * 100), seen: items.length,
           due: items.filter(o => (o.right + o.wrong) > 0 && o.due <= todayStr()).length };
}
function touchStreak(d) {
  ensureData(d);
  const s = d.streakInfo, today = todayStr();
  if (s.lastStudy === today) return;
  const yesterday = todayStr(-1), twoDaysAgo = todayStr(-2);
  if (s.lastStudy === yesterday) {
    d.streak = (d.streak || 0) + 1;
  } else if (s.lastStudy === twoDaysAgo && s.freezes > 0) {
    s.freezes--; // a banked freeze covers the missed day automatically
    d.streak = (d.streak || 0) + 1;
    setTimeout(() => toast('A streak freeze covered yesterday — streak kept. ❄️', 'success'), 300);
  } else if (s.lastStudy) {
    s.prevStreak = d.streak || 0;
    s.repairFor = yesterday; // free repair offered on the dashboard
    d.streak = 1;
  } else {
    d.streak = Math.max(d.streak || 0, 1);
  }
  s.lastStudy = today;
  d.lastActive = today;
  if (d.streak > 0 && d.streak % 7 === 0 && !s.freezeAwarded.includes(d.streak)) {
    s.freezeAwarded.push(d.streak);
    if (s.freezes < 2) { s.freezes++; setTimeout(() => toast('7-day streak — you earned a streak freeze. ❄️', 'success'), 300); }
  }
  if ([3, 7, 14, 30, 60, 100].includes(d.streak)) {
    setTimeout(() => toast(d.streak + '-day streak! Keep it going.', 'success'), 300);
  }
}
function suiteNote(course) {
  if (!course || course.level !== 'BTEC') return '';
  const suite = course.suite || '';
  const isAAQ = /AAQ/.test(suite) && !/RQF/.test(suite.split('AAQ')[0].slice(-30));
  if (/AAQ/.test(suite) && /RQF/.test(suite)) {
    return `<p class="small mt"><strong style="color:var(--heading)">Check your suite:</strong>
      this subject has an older RQF version and a new AAQ version (from Sept 2025) with different units.
      The notes label which is which — make sure you revise your college's version.</p>`;
  }
  if (isAAQ) {
    return `<p class="small mt"><strong style="color:var(--heading)">Suite: AAQ (new from Sept 2025).</strong>
      This replaced the older RQF subject — unit numbers differ, so don't mix resources from the old course.</p>`;
  }
  return `<p class="small mt"><strong style="color:var(--heading)">Suite: RQF.</strong>
    Some colleges now teach the new AAQ version of BTEC subjects with different units — check yours is RQF before revising.</p>`;
}

/* ---------------- Coursework Criteria Coach (BTEC) ---------------- */
function normaliseCriteria(doc) {
  /* Defensive: criteria research files may vary in shape. Returns
     [{number, title, aims:[{title, criteria:[{code, grade, text, evidence, examiner, failures}]}]}] */
  if (!doc) return null;
  const unitsRaw = doc.units || doc.criteria_by_unit || doc;
  const units = Array.isArray(unitsRaw) ? unitsRaw : Object.values(unitsRaw || {});
  const out = [];
  const crit = c => ({
    code: String(c.code || c.criterion || c.id || ''),
    grade: String(c.grade || c.level || (String(c.code || '').match(/^[PMD]/i) || [''])[0]).toUpperCase(),
    text: String(c.paraphrase || c.text || c.description || c.criterion_text || ''),
    evidence: c.evidence || c.evidence_types || c.evidence_expected || '',
    examiner: c.examiner_notes || c.examiner || c.marking_notes || '',
    failures: c.common_failures || c.common_mistakes || c.failures || ''
  });
  units.forEach(u => {
    if (!u || typeof u !== 'object') return;
    const aimsRaw = u.learning_aims || u.learningAims || u.aims || null;
    let aims = [];
    if (Array.isArray(aimsRaw)) {
      aims = aimsRaw.map(a => ({
        title: String(a.title || a.code || a.learning_aim || 'Learning aim'),
        criteria: (a.criteria || []).map(crit).filter(c => c.code || c.text)
      }));
    }
    if (!aims.length && Array.isArray(u.criteria)) {
      const byGrade = {};
      u.criteria.map(crit).forEach(c => { (byGrade[c.grade || 'Criteria'] = byGrade[c.grade || 'Criteria'] || []).push(c); });
      aims = Object.entries(byGrade).map(([g, cs]) => ({ title: g === 'P' ? 'Pass' : g === 'M' ? 'Merit' : g === 'D' ? 'Distinction' : g, criteria: cs }));
    }
    if (aims.some(a => a.criteria.length)) {
      out.push({ number: u.number != null ? u.number : u.unit, title: String(u.title || ''), aims });
    }
  });
  return out.length ? out : null;
}
const flatCriteria = unit => unit.aims.flatMap(a => a.criteria.map(c => ({ ...c, aim: a.title })));
function courseworkUnits(course, core) {
  const internal = (core.units || []).filter(u => /internal/i.test(u.assessment || ''));
  return internal.length ? internal : (core.units || []);
}
function loadCoursework(course) {
  return Promise.all([
    loadCourseData(course),
    course.criteriaPath ? fetchJSON(course.criteriaPath).catch(() => null)
      : fetchJSON('data/criteria/' + course.slug + '.json').catch(() => null)
  ]).then(([{ core, overlay }, criteriaDoc]) => ({ core, overlay, criteriaUnits: normaliseCriteria(criteriaDoc) }));
}
function critUnitFor(criteriaUnits, u) {
  if (!criteriaUnits) return null;
  return criteriaUnits.find(cu => String(cu.number) === String(u.number)) ||
    criteriaUnits.find(cu => cu.title && u.title &&
      cu.title.toLowerCase().includes(u.title.toLowerCase().slice(0, 12))) || null;
}
function viewCoursework(main, d) {
  ensureData(d);
  main.innerHTML = `
    ${head('Coursework Coach', 'Pick a unit. See exactly what Pass, Merit and Distinction need, tick criteria off, and check your draft.')}
    <div id="cw-picker"></div>
    <div id="cw-zone" class="mt">${loadingHTML('coursework units')}</div>`;
  loadCatalog().then(catalog => applySeoSubject(d, catalog)).catch(() => {});
  mountCoursePicker($('#cw-picker'), d, course => {
    const zone = $('#cw-zone');
    if (course.level !== 'BTEC') {
      zone.innerHTML = `<div class="card empty">The Coursework Coach is for BTEC assignments.
        Pick a BTEC subject above — GCSE and A-level guidance lives in Learn.</div>`;
      return;
    }
    zone.innerHTML = loadingHTML(course.subject + ' units');
    loadCoursework(course).then(({ core, overlay, criteriaUnits }) => {
      if (!$('#cw-zone')) return;
      const units = courseworkUnits(course, core);
      if (!units.length) { zone.innerHTML = errorHTML('units for this subject'); return; }
      zone.innerHTML = `
        <div class="card"><h2>${esc(courseLabel(course))}</h2>${suiteNote(course)}</div>
        <div class="unit-list mt">
        ${units.map(u => {
          const cu = critUnitFor(criteriaUnits, u);
          const total = cu ? flatCriteria(cu).length : 0;
          const ticked = cu ? flatCriteria(cu).filter(c =>
            d.criteriaTicks[courseKey(course) + '|U' + u.number + '|' + c.code]).length : 0;
          const pct = total ? Math.round(ticked / total * 100) : 0;
          return `<a class="unit-row" href="/app/coursework/unit?unit=${encodeURIComponent(u.number)}" data-link>
            <span class="lesson-num">${esc(u.number)}</span>
            <span class="unit-meta"><strong>Unit ${esc(u.number)}: ${esc(u.title)}</strong>
            <span class="small">${total ? ticked + ' of ' + total + ' criteria ticked' : 'Criteria checklist and draft check'}</span>
            ${total ? `<span class="bar unit-bar"><i style="width:${pct}%"></i></span>` : ''}</span>
            <span class="unit-go" aria-hidden="true">›</span></a>`;
        }).join('')}
        </div>`;
    }).catch(() => { zone.innerHTML = errorHTML('coursework units'); });
  });
}
function viewCourseworkUnit(main, d) {
  ensureData(d);
  const unitNo = new URLSearchParams(location.search).get('unit') || '';
  main.innerHTML = screenHead('/app/coursework', 'Coursework Coach', 'Unit ' + unitNo, 'Loading…') +
    '<div id="cw-zone">' + loadingHTML('unit criteria') + '</div>';
  loadCatalog().then(catalog => {
    applySeoSubject(d, catalog);
    const course = currentCourse(d, catalog);
    if (course.level !== 'BTEC') {
      $('#cw-zone').innerHTML = '<div class="card empty">The Coursework Coach is for BTEC assignments. ' +
        '<a href="/app/coursework" data-link>Pick a BTEC subject</a>.</div>';
      return null;
    }
    return loadCoursework(course).then(({ core, criteriaUnits }) => {
      const zone = $('#cw-zone'); if (!zone) return;
      const units = courseworkUnits(course, core);
      const selected = units.find(u => String(u.number) === String(unitNo)) || units[0];
      if (!selected) { zone.innerHTML = errorHTML('this unit'); return; }
      const cu = critUnitFor(criteriaUnits, selected);
      const gd = (core.gradeDescriptors || {}).internal_assignment || {};
      const tickKey = code => courseKey(course) + '|U' + selected.number + '|' + code;
      let openAim = 0;
      trackActivity(d, 'coursework', 'Coursework — Unit ' + selected.number + ': ' + selected.title +
        ' (' + courseLabel(course) + ')', '/app/coursework/unit?unit=' + selected.number,
        { course: courseKey(course), unit: selected.number });
      main.querySelector('.screen-head').outerHTML = screenHead('/app/coursework', 'Coursework Coach',
        'Unit ' + selected.number + ': ' + selected.title, courseLabel(course));
      function draw() {
        const z = $('#cw-zone'); if (!z) return;
        const total = cu ? flatCriteria(cu).length : 0;
        const ticked = cu ? flatCriteria(cu).filter(c => d.criteriaTicks[tickKey(c.code)]).length : 0;
        z.innerHTML = `
          ${selected.learningAims && selected.learningAims.length ? `<div class="card">
            <h2>Learning aims</h2><ul>${selected.learningAims.map(a => `<li>${esc(a)}</li>`).join('')}</ul></div>` : ''}
          <div class="card mt"><h2>Criteria checklist</h2>
          ${cu ? `<p class="small">${ticked} of ${total} criteria ticked for this unit.</p>
            <div class="bar" style="margin-bottom:14px"><i style="width:${total ? ticked / total * 100 : 0}%"></i></div>` +
            cu.aims.map((a, ai) => `<div class="accordion ${ai === openAim ? 'open' : ''}">
            <button type="button" class="accordion-head" data-aim="${ai}" aria-expanded="${ai === openAim}">${esc(a.title)}
              <span class="accordion-chev" aria-hidden="true">▾</span></button>
            <div class="accordion-body"><div class="accordion-inner">` + a.criteria.map(c => {
              const isTicked = !!d.criteriaTicks[tickKey(c.code)];
              const grade = String(c.grade || '').toUpperCase();
              return `<div class="row crit-row"><span>
                <input type="checkbox" data-tick="${esc(c.code)}" ${isTicked ? 'checked' : ''} aria-label="Tick ${esc(c.code)}">
                <span class="badge grade-${grade.toLowerCase()}">${esc(c.code)}</span>
                <strong style="color:var(--heading)">${esc(c.text)}</strong>
                ${c.evidence ? `<br><span class="small">Evidence: ${esc(Array.isArray(c.evidence) ? c.evidence.join('; ') : c.evidence)}</span>` : ''}
                ${c.examiner ? `<br><span class="small">Examiner notes: ${esc(c.examiner)}</span>` : ''}
                ${c.failures ? `<br><span class="small">Common failures: ${esc(Array.isArray(c.failures) ? c.failures.join('; ') : c.failures)}</span>` : ''}
                </span></div>`;
            }).join('') + '</div></div></div>').join('')
          : `<p>Detailed P/M/D criteria for this subject are being researched and checked right now.
              Until they land, use the grade descriptors — this is what separates the grades:</p>
             ${Object.entries(gd).map(([g, t]) => `<div class="row"><span>
               <span class="badge ${g === 'Distinction' ? '' : g === 'Merit' ? 'amber' : ''}">${esc(g)}</span>
               <span class="small">${esc(typeof t === 'string' ? t : JSON.stringify(t))}</span></span></div>`).join('')}
             ${selected.examTechnique ? `<h3 class="mt">Unit guidance</h3><p class="small">${esc(selected.examTechnique).replace(/\n/g, '<br>')}</p>` : ''}`}
          </div>
          <div class="card mt"><h2>Draft check</h2>
            <p class="small">Paste your draft and get feedback criterion by criterion: met or not yet,
              the evidence in your words, and the next fix. <strong style="color:var(--heading)">The coach never writes
              or rewrites your assessed work for you</strong> — it marks against the criteria like an examiner,
              and the writing stays yours. Always follow your college's rules on AI help with coursework.</p>
            <label for="cw-draft">Your draft</label>
            <textarea id="cw-draft" style="min-height:180px" placeholder="Paste your assignment draft for Unit ${esc(selected.number)} here…"></textarea>
            <p class="mt sticky-actions"><button class="btn btn-grad btn-lg" id="cw-check">Check my draft</button></p>
            <div id="cw-result" class="mt"></div>
          </div>`;
        z.querySelectorAll('.accordion-head').forEach(h => h.onclick = () => {
          const acc = h.closest('.accordion');
          const willOpen = !acc.classList.contains('open');
          z.querySelectorAll('.accordion.open').forEach(x => {
            x.classList.remove('open');
            x.querySelector('.accordion-head').setAttribute('aria-expanded', 'false');
          });
          openAim = willOpen ? Number(h.dataset.aim) : -1;
          if (willOpen) { acc.classList.add('open'); h.setAttribute('aria-expanded', 'true'); }
        });
        z.querySelectorAll('[data-tick]').forEach(cb => cb.onchange = () => {
          if (cb.checked) d.criteriaTicks[tickKey(cb.dataset.tick)] = true;
          else delete d.criteriaTicks[tickKey(cb.dataset.tick)];
          touchStreak(d); saveData(d);
          const draftVal = ($('#cw-draft') || {}).value || '';
          draw();
          const ta = $('#cw-draft'); if (ta) ta.value = draftVal;
        });
        $('#cw-check').onclick = async () => {
          const draft = $('#cw-draft').value.trim();
          const result = $('#cw-result');
          if (draft.length < 80) return toast('Paste a fuller draft first — at least a few paragraphs.', 'error');
          const checkBtn = $('#cw-check'); btnBusy(checkBtn, 'Checking…');
          result.innerHTML = skeletonHTML(4);
          const critList = cu ? flatCriteria(cu).map(c => c.code + ' (' + c.aim + '): ' + c.text).join('\n')
            : Object.entries(gd).map(([g, t]) => g + ': ' + (typeof t === 'string' ? t : '')).join('\n');
          const prompt = 'COURSEWORK CRITERIA CHECK. You are an examiner giving feedback only. ' +
            'INTEGRITY RULE: never write, rewrite or improve the student\'s assessed work, never provide sentences to copy. ' +
            'For EACH criterion below reply only: code, MET or NOT YET, a short quote from the draft as evidence (or "no evidence found"), and one next fix described in your own words. ' +
            'Do NOT give a numeric score, marks per criterion, a total, or a predicted grade — BTEC criteria are met or not yet, they are not worth marks. ' +
            'Do NOT invent statistics, company facts or evidence; if evidence would help, say what kind the student should find themselves. ' +
            'Finish with the single highest-value fix only.\n\n' +
            'Unit ' + selected.number + ': ' + selected.title + ' (' + courseLabel(course) + ')\nCriteria:\n' + critList +
            '\n\nSTUDENT DRAFT:\n' + draft;
          let reply = null;
          try {
            const r = await fetch('/api/tutor', {
              method: 'POST', headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ mode: 'mark', message: prompt.slice(0, 12000),
                context: { course: courseLabel(course), snippets: [] } })
            });
            const j = await r.json().catch(() => null);
            if (r.ok && j && j.reply) reply = j.reply;
          } catch (err) { /* local fallback below */ }
          if (!reply) {
            const low = draft.toLowerCase();
            const lines = cu ? flatCriteria(cu).map(c => {
              const words = [...new Set(c.text.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/)
                .filter(w => w.length > 4 && !STOPWORDS.has(w)))];
              const hit = words.filter(w => low.includes(w));
              const covered = words.length && hit.length / words.length >= 0.35;
              return (covered ? '◐ Likely covered: ' : '○ No clear evidence yet: ') + c.code + ' — ' + c.text +
                (hit.length ? ' (found: ' + hit.slice(0, 5).join(', ') + ')' : '');
            }) : ['Detailed criteria for this subject are still being checked — use the grade descriptors above and tick criteria off yourself.'];
            reply = 'Local draft check (keyword coverage while the AI examiner is busy — not real marking):\n\n' +
              lines.join('\n') + '\n\nTick each criterion above only when you can point to the evidence in your draft.';
          }
          result.innerHTML = `<div class="card fade-in feedback-card"><h3>Feedback</h3>${mdHTML(reply)}</div>`;
          btnDone(checkBtn, 'Checked');
          addXP(d, 5); saveData(d);
        };
      }
      draw();
    });
  }).catch(() => { const z = $('#cw-zone'); if (z) z.innerHTML = errorHTML('this unit'); });
}

/* ---------------- readiness by unit (dashboard) ---------------- */
function readinessRows(d, course, core, pool) {
  ensureData(d);
  const outcomes = Object.values(d.outcomes).filter(o => o.course === courseKey(course));
  return core.topics.map((t, ti) => {
    const subTotal = t.subtopics.length;
    const subDone = t.subtopics.filter(st =>
      d.subtopicsDone.includes(course.level + ':' + course.slug + ':' + st.title)).length;
    const rel = outcomes.filter(o => o.topic && (
      o.topic.toLowerCase().includes(t.title.toLowerCase().slice(0, 14)) ||
      t.title.toLowerCase().includes(String(o.topic).toLowerCase().slice(0, 14))));
    const attempts = rel.reduce((n, o) => n + o.right + o.wrong, 0);
    const ticked = Object.keys(d.criteriaTicks).filter(k =>
      k.startsWith(courseKey(course) + '|') &&
      t.title.toLowerCase().includes('unit ' + (k.split('|')[1] || '').replace('U', ''))).length;
    /* Coverage, not accuracy: one correct answer used to read as ~50%
       ready. Readiness = half item mastery over the unit's whole pool
       (unseen = 0, via seMastery) + half lessons completed. Criteria
       ticks no longer inflate it (no honest denominator here). */
    let pct = null;
    if (attempts || subDone) {
      const mastery = pool ? seMastery(d, course, pool.filter(i => i.topic === t.title)) / 100 : 0;
      const lessons = subTotal ? subDone / subTotal : 0;
      pct = Math.round((mastery + lessons) / 2 * 100);
    }
    return { title: t.title, pct, attempts, subDone, subTotal };
  });
}


/* ---------------- onboarding questionnaire ----------------
   Gizmo-style setup flow, adapted for UK GCSE / A-level / AS / BTEC.
   No school/university question. Everything stays free. */
function needsOnboarding(d) {
  ensureData(d);
  return !(d.onboarding && (d.onboarding.completed || d.onboarding.skipped));
}
function onboardingSummaryHTML(d) {
  ensureData(d);
  const o = d.onboarding;
  if (!o || !o.completed) {
    return '<p class="small">You haven\'t finished setting up yet. Tell us your level, ' +
      'subjects and target grade so ReviseAI opens on the right course.</p>';
  }
  const rows = [
    ['Age', o.age], ['Studying', o.purpose], ['Year', o.year],
    ['Exam board', o.boardLabel || o.board], ['Tier / aim', o.tier],
    ['Target grade', o.targetGrade],
    ['Weak topics', (o.weakTopics || []).join(', ') || null],
    ['Daily goal', o.dailyGoalMins ? o.dailyGoalMins + ' minutes' : null],
    ['Exams', o.examWindow],
    ['Subjects', (o.subjectLabels || []).join(', ') || null]
  ].filter(r => r[1]);
  return rows.map(r => `<div class="row"><span>${esc(r[0])}</span><span class="badge">${esc(r[1])}</span></div>`).join('');
}
function viewOnboarding(d, redo) {
  ensureData(d);
  const u = currentUser();
  const prev = (d.onboarding && d.onboarding.completed) ? d.onboarding : {};
  const ans = {
    age: prev.age || '', purpose: prev.purpose || '', year: prev.year || '',
    board: prev.board || '', boardLabel: prev.boardLabel || '',
    subjects: (prev.subjects || []).slice(), subjectLabels: (prev.subjectLabels || []).slice(),
    targetGrade: prev.targetGrade || '', dailyGoalMins: prev.dailyGoalMins || '',
    examWindow: prev.examWindow || '', hearAbout: prev.hearAbout || '',
    tier: prev.tier || '', confidence: Object.assign({}, prev.confidence || {}),
    weakTopics: (prev.weakTopics || []).slice()
  };
  let weakTopicOptions = null, weakTopicsLoading = false;
  const hasProgress = d.xp > 0 || d.decks.length || d.exams.length || d.quizScores.length ||
    Object.keys(d.outcomes).length || d.subtopicsDone.length;
  let catalog = null, catalogError = false;
  loadCatalog().then(c => { catalog = c; draw(); })
    .catch(() => { catalogError = true; draw(); });

  const levelFor = () => ({ 'GCSEs': 'GCSE', 'A-levels': 'A-Level', 'AS level': 'A-Level',
    'BTEC': 'BTEC', 'Other': 'GCSE' }[ans.purpose] || 'GCSE');
  function steps() {
    const s = ['age', 'purpose', 'year'];
    if (ans.purpose && ans.purpose !== 'BTEC') s.push('board');
    s.push('subjects', 'tier', 'target', 'confidence', 'weak', 'daily', 'exam', 'hear');
    return s;
  }
  let stepIdx = 0;
  let rbObDir = 1, rbObAnimate = true; /* direction-aware, once per step */
  const stepKey = () => steps()[Math.min(stepIdx, steps().length - 1)];

  function valid(key) {
    if (key === 'age') { const a = Number(ans.age); return Number.isInteger(a) && a >= 13 && a <= 99; }
    if (key === 'purpose') return !!ans.purpose;
    if (key === 'year') return !!ans.year;
    if (key === 'board') return !!ans.board;
    if (key === 'subjects') return ans.subjects.length >= 1;
    if (key === 'tier') return !!ans.tier;
    if (key === 'target') return !!ans.targetGrade;
    if (key === 'confidence') return ans.subjectLabels.every(l => ans.confidence[l]);
    if (key === 'weak') return true; // optional picks
    if (key === 'daily') return !!ans.dailyGoalMins;
    if (key === 'exam') return !!ans.examWindow;
    if (key === 'hear') return !!ans.hearAbout;
    return false;
  }
  function optionsFor(key) {
    if (key === 'purpose') return ['GCSEs', 'A-levels', 'BTEC', 'AS level', 'Other'];
    if (key === 'year') {
      if (ans.purpose === 'GCSEs' || ans.purpose === 'Other') return ['Year 9', 'Year 10', 'Year 11', 'Other'];
      if (ans.purpose === 'BTEC') return ['Year 12', 'Year 13', 'Level 2', 'Other'];
      return ['Year 12', 'Year 13', 'Other'];
    }
    if (key === 'target') {
      if (ans.purpose === 'BTEC') return ['Distinction*', 'Distinction', 'Merit', 'Pass'];
      if (ans.purpose === 'A-levels' || ans.purpose === 'AS level') return ['A*', 'A', 'B', 'C', 'Pass'];
      return ['Grade 9', 'Grade 8', 'Grade 7', 'Grade 6', 'Grade 5', 'Pass'];
    }
    if (key === 'tier') {
      if (ans.purpose === 'BTEC') return ['Pass aim', 'Merit aim', 'Distinction aim'];
      if (ans.purpose === 'A-levels' || ans.purpose === 'AS level') return ['Standard', 'Stretch', 'Not sure yet'];
      return ['Foundation', 'Higher', 'Not sure yet'];
    }
    if (key === 'daily') return [10, 20, 30, 60].map(m => m + ' minutes');
    if (key === 'exam') return ['January 2027', 'May/June 2027', 'January 2028', 'May/June 2028', 'Not sure yet'];
    if (key === 'hear') return ['TikTok', 'Instagram', 'A friend', 'School/college', 'Google', 'Other'];
    return [];
  }
  const TITLES = {
    age: ['How old are you?', 'ReviseAI is for students aged 13 and over.'],
    purpose: ['What brings you to ReviseAI?', 'We\'ll set up the right level for you.'],
    year: ['What year are you in?', ''],
    board: ['Which exam board?', 'Pick the board your school or college uses. You can change subjects later.'],
    subjects: ['Which subjects are you studying?', 'Pick up to 6. Your first pick opens first — switch any time.'],
    tier: ['Which tier or aim?', 'So questions match your level — Foundation basics or Higher stretch.'],
    target: ['What grade are you aiming for?', 'Aim high — we\'ll build your revision around it.'],
    confidence: ['How confident are you in each subject?', 'Honest answers help us start you in the right place.'],
    weak: ['Any topics you already know are weak?', 'Pick up to 8, or skip — we will find gaps as you study.'],
    daily: ['How much revision per day?', 'Little and often beats one big cram.'],
    exam: ['When are your exams?', 'So your plan counts down to the real thing.'],
    hear: ['How did you hear about us?', 'Last one — this helps us reach more students.']
  };
  function selectedValue(key) {
    if (key === 'daily') return ans.dailyGoalMins ? ans.dailyGoalMins + ' minutes' : '';
    return ans[{ purpose: 'purpose', year: 'year', target: 'targetGrade',
      tier: 'tier', exam: 'examWindow', hear: 'hearAbout' }[key]] || '';
  }
  function setValue(key, val) {
    if (key === 'purpose' && val !== ans.purpose) {
      ans.purpose = val; ans.year = ''; ans.board = ''; ans.boardLabel = '';
      ans.subjects = []; ans.subjectLabels = []; ans.targetGrade = '';
      ans.tier = ''; ans.confidence = {}; ans.weakTopics = []; weakTopicOptions = null;
      if (val === 'BTEC') { ans.board = 'pearson-btec'; ans.boardLabel = 'Pearson BTEC'; }
    }
    else if (key === 'year') ans.year = val;
    else if (key === 'tier') ans.tier = val;
    else if (key === 'target') ans.targetGrade = val;
    else if (key === 'daily') ans.dailyGoalMins = Number(val.split(' ')[0]);
    else if (key === 'exam') ans.examWindow = val;
    else if (key === 'hear') ans.hearAbout = val;
  }
  function skipSetup() {
    d.onboarding = Object.assign({}, d.onboarding || {}, ans,
      { completed: false, skipped: true, skippedAt: new Date().toISOString() });
    saveData(d);
    go('/app');
  }
  function finish() {
    const first = ans.subjects[0];
    const parts = first ? first.split('|') : null;
    d.onboarding = {
      completed: true, skipped: false,
      age: Number(ans.age), purpose: ans.purpose, year: ans.year,
      board: ans.board, boardLabel: ans.boardLabel,
      subjects: ans.subjects, subjectLabels: ans.subjectLabels,
      tier: ans.tier || null, targetGrade: ans.targetGrade,
      confidence: ans.confidence, weakTopics: ans.weakTopics,
      dailyGoalMins: ans.dailyGoalMins,
      examWindow: ans.examWindow || null, hearAbout: ans.hearAbout || null,
      completedAt: new Date().toISOString()
    };
    d.courses = ans.subjects.map(k => {
      const p = k.split('|'); return { level: p[0], board: p[1], slug: p[2] };
    });
    if (parts) d.course = { level: parts[0], board: parts[1], slug: parts[2] };
    if (ans.weakTopics.length) d.weakTopics = ans.weakTopics.slice();
    saveData(d);
    toast('You\'re all set' + (u ? ', ' + u.name.split(' ')[0] : '') +
      '! Your subjects are ready — everything is free.', 'success');
    if (redo) { go('/app/account'); return; }
    /* Diagnostic offer: 10 questions across chosen subjects seeds real
       outcomes/readiness instead of guessing. Skippable. */
    app.innerHTML = `<div class="auth-shell"><div class="wrap">
      <div class="auth-top"><span class="back">${logo()}</span>${themeBtn()}</div></div>
      <main class="auth-main"><div class="auth-inner">
        <div class="auth-head"><img src="${ASSETS.mascot}" alt="">
          <h1>Quick diagnostic?</h1>
          <p>10 questions across your subjects so your plan starts from
          what you actually know — weakest topics first. Takes about
          3 minutes, everything free.</p></div>
        <div class="auth-form">
          <p class="btn-row mt"><button type="button" class="btn btn-green btn-lg" id="ob-diagnostic">Start diagnostic</button>
          <button type="button" class="btn btn-ghost" id="ob-skip-diagnostic">Skip — go to dashboard</button></p>
        </div></div></main></div>`;
    $('#ob-diagnostic').onclick = () => go('/app/diagnostic');
    $('#ob-skip-diagnostic').onclick = () => go('/app');
  }
  function bodyHTML(key) {
    if (key === 'age') {
      const a = Number(ans.age);
      const under = ans.age !== '' && Number.isInteger(a) && a < 13;
      return `<div class="field"><label for="ob-age">Your age</label>
        <input id="ob-age" type="number" inputmode="numeric" min="5" max="99"
          placeholder="e.g. 16" value="${esc(ans.age)}"></div>
        ${under ? '<p class="auth-notice" role="alert">Sorry — ReviseAI is only for students aged 13 and over, so we can\'t set up an account for you yet.</p>'
          : (ans.age !== '' && Number.isInteger(a) && a >= 13 ? '<p class="field-msg ok">✓ Thanks — you\'re in the right place.</p>'
            : (ans.age !== '' ? '<p class="field-msg bad">Enter your age as a number, e.g. 16.</p>' : ''))}`;
    }
    if (key === 'board' || key === 'subjects') {
      if (catalogError) return '<p class="auth-notice" role="alert">Could not load the subject list. Check your connection and refresh.</p>';
      if (!catalog) return loadingHTML('subjects');
      if (key === 'board') {
        const boards = [...new Map(catalog.filter(c => c.level === levelFor())
          .map(c => [c.board, c.boardLabel])).entries()];
        return boards.map(([b, label]) =>
          `<button type="button" class="option ob-opt ${ans.board === b ? 'right' : ''}"
            data-board="${esc(b)}" data-board-label="${esc(label)}">${esc(label)}</button>`).join('');
      }
      const subjects = catalog.filter(c => c.level === levelFor() && c.board === ans.board)
        .sort((a, b) => a.subject.localeCompare(b.subject));
      if (!subjects.length) return '<p>No subjects found for that board — go back and pick another.</p>';
      return `<p class="small">${ans.subjects.length} of 6 chosen</p><div class="chips">` +
        subjects.map(c => {
          const k = courseKey(c);
          return `<button type="button" class="chip ob-subject ${ans.subjects.includes(k) ? 'active' : ''}"
            data-course="${esc(k)}" data-label="${esc(c.subject)}">${esc(c.subject)}</button>`;
        }).join('') + '</div>';
    }
    if (key === 'confidence') {
      return ans.subjectLabels.map(label => `<div class="card mt"><strong style="color:var(--heading)">${esc(label)}</strong>
        <div class="chips mt">${['Struggling', 'OK', 'Confident'].map(c =>
          `<button type="button" class="chip ob-conf ${ans.confidence[label] === c ? 'active' : ''}"
            data-subject="${esc(label)}" data-conf="${c}">${c}</button>`).join('')}</div></div>`).join('');
    }
    if (key === 'weak') {
      if (!weakTopicOptions && !weakTopicsLoading && catalog) {
        weakTopicsLoading = true;
        const chosen = catalog.filter(c => ans.subjects.includes(courseKey(c)));
        Promise.all(chosen.map(c => loadCourseData(c)
          .then(({ core }) => core.topics.map(t => c.subject + ': ' + t.title))
          .catch(() => [])))
          .then(lists => { weakTopicOptions = lists.flat(); weakTopicsLoading = false; draw(); });
      }
      if (!weakTopicOptions) return loadingHTML('topics');
      if (!weakTopicOptions.length) return '<p>No topic list loaded — skip this step.</p>';
      return `<p class="small">${ans.weakTopics.length} of 8 chosen</p><div class="chips">` +
        weakTopicOptions.map(t => `<button type="button" class="chip ob-weak ${ans.weakTopics.includes(t) ? 'active' : ''}"
          data-weak="${esc(t)}">${esc(t)}</button>`).join('') + '</div>';
    }
    if (key === 'daily') {
      const vals = [10, 20, 30, 60];
      const cur = ans.dailyGoalMins || 20;
      const idx = Math.max(0, vals.indexOf(cur));
      return `<div class="rb-slider-row" data-effect="ElasticSlider">
        <label for="ob-daily"><span>Daily goal</span><output id="ob-daily-out">${cur} minutes a day</output></label>
        <input class="rb-slider" id="ob-daily" type="range" min="0" max="3" step="1" value="${idx}"
          aria-label="Daily goal in minutes" style="--fill:${idx / 3 * 100}%">
        <div class="rb-slider-ticks"><span>10</span><span>20</span><span>30</span><span>60</span></div>
        <p class="small mt">Drag to choose. You can change this later.</p></div>`;
    }
    const sel = selectedValue(key);
    return optionsFor(key).map(o =>
      `<button type="button" class="option ob-opt ${sel === o ? 'right' : ''}" data-val="${esc(o)}">${esc(o)}</button>`).join('');
  }
  function draw() {
    const all = steps();
    stepIdx = Math.min(stepIdx, all.length - 1);
    const key = stepKey();
    const pct = Math.round(((stepIdx + 1) / all.length) * 100);
    const last = stepIdx === all.length - 1;
    const canSkipStep = key === 'exam' || key === 'hear';
    app.innerHTML = `
    <div class="auth-shell"><div class="wrap">
      <div class="auth-top"><span class="back">${logo()}</span>${themeBtn()}</div>
    </div>
      <main class="auth-main"><div class="auth-inner ${rbObAnimate ? (rbObDir >= 0 ? 'rb-step-in-r' : 'rb-step-in-l') : ''}">
        <div class="rb-stepper" data-effect="Stepper" role="progressbar" aria-label="Setup progress"
          aria-valuemin="1" aria-valuemax="${all.length}" aria-valuenow="${stepIdx + 1}">
          ${all.map((_, i) => `<span class="rb-step-seg ${i < stepIdx ? 'rb-done' : i === stepIdx ? 'rb-current' : ''}"><i></i></span>`).join('')}
        </div>
        <p class="small">Step ${stepIdx + 1} of ${all.length}</p>
        <div class="auth-head">
          <img src="${ASSETS.mascot}" alt="">
          <h1>${esc(TITLES[key][0])}</h1>
          ${TITLES[key][1] ? `<p>${esc(TITLES[key][1])}</p>` : ''}
        </div>
        <div class="auth-form">
          <div id="ob-body">${bodyHTML(key)}</div>
          <p class="btn-row mt">
            ${stepIdx > 0 ? '<button type="button" class="btn btn-ghost" id="ob-back">Back</button>' : ''}
            <button type="button" class="btn btn-green btn-lg" id="ob-next" ${valid(key) ? '' : 'disabled'}>
              ${last ? 'Finish setup' : 'Continue'}</button>
          </p>
          ${canSkipStep ? '<p class="switch"><button type="button" id="ob-skip-step">Skip this question</button></p>' : ''}
          ${redo
            ? '<p class="switch"><button type="button" id="ob-cancel">Cancel — back to my account</button></p>'
            : (hasProgress
              ? '<p class="switch"><button type="button" id="ob-skip">Skip for now</button></p>' : '')}
        </div>
      </div></main>
    </div>`;
    const dailySlider = $('#ob-daily');
    if (dailySlider) {
      const vals = [10, 20, 30, 60];
      if (!ans.dailyGoalMins) ans.dailyGoalMins = vals[Number(dailySlider.value)];
      const nextBtn = $('#ob-next');
      if (nextBtn && valid(key)) nextBtn.disabled = false;
      dailySlider.oninput = () => {
        const v = vals[Number(dailySlider.value)];
        ans.dailyGoalMins = v;
        dailySlider.style.setProperty('--fill', (Number(dailySlider.value) / 3 * 100) + '%');
        const out = $('#ob-daily-out');
        if (out) out.textContent = v + ' minutes a day';
        if (nextBtn) nextBtn.disabled = false;
      };
    }
    const ageInput = $('#ob-age');
    if (ageInput) {
      ageInput.oninput = () => { ans.age = ageInput.value; draw(); const el = $('#ob-age'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); };
    }
    app.querySelectorAll('.ob-opt').forEach(b => b.onclick = () => {
      if (b.dataset.board) {
        if (ans.board !== b.dataset.board) { ans.subjects = []; ans.subjectLabels = []; }
        ans.board = b.dataset.board; ans.boardLabel = b.dataset.boardLabel;
      } else setValue(key, b.dataset.val);
      draw();
    });
    app.querySelectorAll('.ob-subject').forEach(b => b.onclick = () => {
      const k = b.dataset.course, label = b.dataset.label;
      const i = ans.subjects.indexOf(k);
      if (i >= 0) { ans.subjects.splice(i, 1); ans.subjectLabels.splice(i, 1); }
      else if (ans.subjects.length < 6) { ans.subjects.push(k); ans.subjectLabels.push(label); }
      else { toast('Pick up to 6 subjects — you can add more later.', 'error'); return; }
      draw();
    });
    app.querySelectorAll('.ob-conf').forEach(b => b.onclick = () => {
      ans.confidence[b.dataset.subject] = b.dataset.conf; draw();
    });
    app.querySelectorAll('.ob-weak').forEach(b => b.onclick = () => {
      const t = b.dataset.weak, i = ans.weakTopics.indexOf(t);
      if (i >= 0) ans.weakTopics.splice(i, 1);
      else if (ans.weakTopics.length < 8) ans.weakTopics.push(t);
      else { toast('Pick up to 8 weak topics.', 'error'); return; }
      draw();
    });
    rbObAnimate = false;
    const back = $('#ob-back');
    if (back) back.onclick = () => { rbObDir = -1; rbObAnimate = true; stepIdx = Math.max(0, stepIdx - 1); draw(); };
    $('#ob-next').onclick = () => {
      if (!valid(key)) return;
      if (last) return finish();
      rbObDir = 1; rbObAnimate = true; stepIdx++; draw(); window.scrollTo(0, 0);
    };
    const skipStep = $('#ob-skip-step');
    if (skipStep) skipStep.onclick = () => { if (last) return finish(); rbObDir = 1; rbObAnimate = true; stepIdx++; draw(); };
    const skip = $('#ob-skip');
    if (skip) skip.onclick = skipSetup;
    const cancel = $('#ob-cancel');
    if (cancel) cancel.onclick = () => go('/app/account');
  }
  draw();
}

/* ---------------- account ---------------- */
function weekXpCardHTML(d) {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Today'];
  const max = Math.max.apply(null, (d.activity || []).concat([10]));
  const bars = (d.activity || []).map((v, i) => {
    const h = Math.round((v / max) * 110) + 4;
    return `<g><rect class="rb-evil-bar" style="--i:${i}" x="${18 + i * 52}" y="${130 - h}" width="34" height="${h}" rx="8" fill="${i === 6 ? 'url(#rbXpGrad)' : 'url(#rbXpPattern)'}"/>
      <text x="${35 + i * 52}" y="150" text-anchor="middle" font-size="12" fill="currentColor">${days[i]}</text>
      <text x="${35 + i * 52}" y="${122 - h}" text-anchor="middle" font-size="12" font-weight="700" fill="currentColor">${v}</text></g>`;
  }).join('');
  return `<div class="card rb-board-card rb-evil-card"><h2>Progress this week (XP)</h2>
    <svg class="rb-evil-chart" viewBox="0 0 390 160" width="100%" role="img" aria-label="XP earned each day this week"><defs>
      <linearGradient id="rbXpGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#34d399"/><stop offset="1" stop-color="#15803d"/></linearGradient>
      <pattern id="rbXpPattern" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="rgba(120,120,128,.28)"/><rect width="3" height="7" fill="rgba(120,120,128,.5)"/></pattern>
    </defs>${bars}</svg>
    <p class="small">${(d.activity || []).some(v => v > 0) ? 'Earn XP from flashcards, lessons and quizzes.' : 'No XP yet this week — study anything and these bars grow with your real XP.'}</p></div>`;
}
function viewAccount(main, u, d) {
  ensureData(d);
  const bu = backendOn() && Backend.user ? Backend.user() : null;
  const memberSince = (bu && bu.created_at) || (u.created ? new Date(u.created).toISOString() : null);
  const outcomeCount = Object.keys(d.outcomes || {}).length;
  const tickCount = Object.values(d.criteriaTicks || {}).filter(Boolean).length;
  const cardCount = d.decks.reduce((n, x) => n + x.cards.length, 0);
  const savedRows = [
    ['Selected course', d.course ? esc(d.course.level + ' · ' + d.course.board + ' · ' + d.course.slug) : 'Not chosen yet'],
    ['Planner / exams', d.exams.length + ' exam plan' + (d.exams.length === 1 ? '' : 's')],
    ['Flashcard decks', d.decks.length + ' decks · ' + cardCount + ' cards'],
    ['Quiz scores', d.quizScores.length + ' saved'],
    ['Wrong answers / spaced review', outcomeCount + ' tracked items'],
    ['Coursework criteria ticks', tickCount + ' ticked'],
    ['Lessons completed', (d.subtopicsDone || []).length + ' topics'],
    ['XP / streak', d.xp + ' XP · ' + d.streak + ' day streak']
  ];
  main.innerHTML = `
    ${head('My account', 'Your login details and everything saved to your account.')}
    <div class="grid2">
      <div class="card"><h2>Your details</h2>
        <form id="name-form">
          <label for="a-name">Display name</label>
          <input id="a-name" type="text" required maxlength="50" autocomplete="name" value="${esc(u.name)}">
          <label for="a-email">Email (this is your login)</label>
          <input id="a-email" type="email" value="${esc(u.email)}" readonly>
          <p class="small">Your email is how you log in, so it can't be changed here.
          You stay signed in on this device until you log out.</p>
          <p class="mt"><button class="btn btn-green" type="submit">Save name</button></p>
        </form>
        <div class="row"><span>Course</span><span class="badge" id="a-course">${d.course ? '…' : 'Not chosen yet'}</span></div>
        <div class="row"><span>XP / streak</span><span class="badge"><span data-rb-num="${d.xp}">0</span> XP · <span data-rb-num="${d.streak}">0</span> day streak</span></div>
        ${memberSince ? `<div class="row"><span>Member since</span><span class="badge">${esc(new Date(memberSince).toLocaleDateString())}</span></div>` : ''}
      </div>
      <div class="card"><h2>Saved to your account</h2>
        <p class="small" id="a-sync">${esc(syncStatusLabel())}</p>
        ${backendOn() ? '' : '<p class="small">Demo mode: details are saved on this device only, not to an online account.</p>'}
        ${savedRows.map(r => `<div class="row"><span>${r[0]}</span><span class="badge">${r[1]}</span></div>`).join('')}
        <p class="btn-row mt"><button class="btn btn-ghost btn-sm" id="a-export">⬇ Export my data (JSON)</button></p>
      </div>
      <div class="card"><h2>Your setup</h2>
        ${onboardingSummaryHTML(d)}
        <p class="btn-row mt"><a class="btn btn-ghost btn-sm" href="/app/onboarding?redo=1" data-link>${d.onboarding && d.onboarding.completed ? 'Redo setup' : 'Complete setup'}</a></p>
      </div>
      <div class="card"><h2>Change password</h2>
        <form id="pass-form">
          <label for="a-pass">New password</label>
          <input id="a-pass" type="password" required minlength="6" autocomplete="new-password" placeholder="••••••••">
          <label for="a-pass2">Confirm new password</label>
          <input id="a-pass2" type="password" required minlength="6" autocomplete="new-password" placeholder="••••••••">
          <p class="mt"><button class="btn btn-green" type="submit">Change password</button></p>
        </form>
      </div>
      ${weekXpCardHTML(d)}
      ${reminderCardHTML(d)}
      ${pwaInstallCardHTML()}
      <div class="card"><h2>Log out &amp; delete</h2>
        <p class="btn-row"><button class="btn btn-ghost" id="a-logout">Log out</button></p>
        <p class="mt"><button class="btn btn-ghost hold-btn" id="a-delete" aria-describedby="a-delete-hint">
          <span class="hold-fill" aria-hidden="true"></span><span class="hold-label">Hold to delete my saved data</span></button></p>
        <p class="small" id="a-delete-hint">Press and hold for a second — letting go cancels. You'll still get a final confirmation.</p>
        <p class="small">Deleting removes your saved progress (course, plans, decks, scores,
        wrong answers, criteria ticks, XP and streak) and resets the app.
        Your login account itself (email + password) stays, so you can sign back in —
        full account deletion needs a server-side step we haven't switched on yet.</p>
      </div>
    </div>`;
  if (d.course) loadCatalog().then(catalog => {
    const el = $('#a-course'); if (!el) return;
    const c = catalog.find(x => courseKey(x) === courseKey(d.course));
    el.textContent = c ? courseLabel(c) : d.course.level + ' · ' + d.course.slug;
  }).catch(() => {});
  if (backendOn() && Backend.onSync) {
    const off = Backend.onSync(() => {
      const el = $('#a-sync');
      if (!el) { off(); return; }
      el.textContent = syncStatusLabel();
    });
  }
  wirePwaInstallCard(main);
  wireReminderCard(main, d);
  rbPwToggle($('#a-pass')); rbPwToggle($('#a-pass2'));
  $('#name-form').onsubmit = async e => {
    e.preventDefault();
    const name = $('#a-name').value.trim();
    if (!name) return toast('Enter a name first.', 'error');
    try {
      if (backendOn()) await Backend.updateDisplayName(name);
      const all = users();
      if (all[u.email]) { all[u.email].name = name; store.set('reviseai_users', all); }
      u.name = name;
      saveData(d); // pushes display_name to profile too
      toast('Name saved ✓', 'success');
      viewApp('/app/account');
    } catch (err) { toast(String(err.message || 'Could not save your name.'), 'error'); }
  };
  $('#pass-form').onsubmit = async e => {
    e.preventDefault();
    const p1 = $('#a-pass').value, p2 = $('#a-pass2').value;
    if (p1.length < 6) return toast('Password needs at least 6 characters.', 'error');
    if (p1 !== p2) return toast('Passwords do not match. Try again.', 'error');
    try {
      if (backendOn()) {
        await Backend.updatePassword(p1);
      } else {
        const all = users();
        if (all[u.email]) { all[u.email].passHash = demoHash(u.email + ':' + p1); store.set('reviseai_users', all); }
      }
      e.target.reset();
      toast('Password changed ✓ Use it next time you log in.', 'success');
    } catch (err) { toast(String(err.message || 'Could not change your password.'), 'error'); }
  };
  $('#a-export').onclick = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      profile: { name: u.name, email: u.email, course: d.course, xp: d.xp,
                 streak: d.streak, memberSince },
      state: d
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'reviseai-my-data.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('Your data download has started.', 'success');
  };
  $('#a-logout').onclick = logout;
  /* Item 17: hold-to-confirm (progress fill, release cancels) AND the
     existing confirm dialog afterwards — stronger, never weaker. */
  const delBtn = $('#a-delete');
  let holdTimer = null, holdStart = 0, holdRaf = null;
  const holdReset = () => {
    clearTimeout(holdTimer); holdTimer = null;
    if (holdRaf) cancelAnimationFrame(holdRaf);
    delBtn.style.setProperty('--hold', '0');
    delBtn.classList.remove('holding');
  };
  const holdBegin = e => {
    if (e.type === 'keydown' && e.repeat) return;
    if (e.type === 'keydown' && ![' ', 'Enter'].includes(e.key)) return;
    if (e.type === 'keydown') e.preventDefault();
    holdReset();
    delBtn.classList.add('holding');
    holdStart = performance.now();
    const step = now => {
      const k = Math.min(1, (now - holdStart) / 1100);
      delBtn.style.setProperty('--hold', String(k));
      if (k < 1 && delBtn.classList.contains('holding')) holdRaf = requestAnimationFrame(step);
    };
    holdRaf = requestAnimationFrame(step);
    holdTimer = setTimeout(() => { holdReset(); deleteSavedData(); }, 1100);
  };
  delBtn.addEventListener('pointerdown', holdBegin);
  delBtn.addEventListener('pointerup', holdReset);
  delBtn.addEventListener('pointerleave', holdReset);
  delBtn.addEventListener('pointercancel', holdReset);
  delBtn.addEventListener('keydown', holdBegin);
  delBtn.addEventListener('keyup', holdReset);
  delBtn.addEventListener('click', e => e.preventDefault()); // hold only, no tap-delete
  async function deleteSavedData() {
    if (!confirm('Delete all your saved ReviseAI progress? This resets your course, plans, decks, scores, XP and streak. Your login account stays.')) return;
    const fresh = emptyState();
    store.set('reviseai_data_' + u.email, fresh);
    if (backendOn()) {
      const done = await Backend.deleteSavedData(u.name);
      toast(done ? 'Saved data deleted. Fresh start.'
                 : 'Reset on this device — account copy will clear when you reconnect.',
            done ? 'success' : 'error');
    } else {
      toast('Saved data deleted from this device. Fresh start.', 'success');
    }
    go('/app');
  }
}

/* Set-new-password screen after a Supabase recovery email link. */
function viewSetPassword() {
  app.innerHTML = `
  <div class="auth-shell"><div class="wrap">
    <div class="auth-top"><a class="back" href="/" data-link>${ICONS.arrowLeft} Back home</a>${themeBtn()}</div>
  </div>
    <main class="auth-main"><div class="auth-inner">
      <div class="auth-head">
        <img src="${ASSETS.logo}" alt="ReviseAI">
        <h1>Set a new password</h1>
        <p>Choose a new password for your account.</p>
      </div>
      <form class="auth-form" id="reset-form" novalidate>
        <div class="field"><label for="r-pass">New password</label>
        <input id="r-pass" type="password" autocomplete="new-password" required minlength="6" placeholder="••••••••"></div>
        <div class="field"><label for="r-pass2">Confirm new password</label>
        <input id="r-pass2" type="password" autocomplete="new-password" required minlength="6" placeholder="••••••••"></div>
        <button class="btn btn-green btn-lg btn-block" type="submit">Save new password</button>
      </form>
    </div></main>
  </div>`;
  rbPwToggle($('#r-pass')); rbPwToggle($('#r-pass2'));
  $('#reset-form').onsubmit = async e => {
    e.preventDefault();
    const p1 = $('#r-pass').value, p2 = $('#r-pass2').value;
    if (p1.length < 6) return toast('Password needs at least 6 characters.', 'error');
    if (p1 !== p2) return toast('Passwords do not match. Try again.', 'error');
    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true; btn.textContent = 'Saving...';
    try {
      await Backend.updatePassword(p1);
      await syncDown();
      toast('Password updated — you are signed in ✓', 'success');
      go('/app');
    } catch (err) {
      btn.disabled = false; btn.textContent = 'Save new password';
      toast(String(err.message || 'That reset link may have expired. Request a new one.'), 'error');
    }
  };
}

/* Boot: restore Supabase session (if configured) before first render so
   signed-in state is correct; demo mode renders immediately after the
   config check fails/absent. */
(async () => {
  try { pwaInit(); } catch (e) {}
  let event = null;
  if (Backend) {
    try {
      await Backend.init({ onLogin: () => syncDown() });
      event = Backend.authEvent ? Backend.authEvent() : null;
    } catch (e) {}
  }
  if (event && event.type === 'recovery' && currentUser()) return viewSetPassword();
  if (event && (event.type === 'signup' || event.type === 'magiclink') && currentUser()) {
    history.replaceState({}, '', '/app');
    render();
    toast('Email confirmed — welcome to ReviseAI!', 'success');
    return;
  }
  if (event && event.type === 'error') {
    history.replaceState({}, '', '/auth?mode=login');
    render();
    toast('That email link has expired or was already used. Log in or request a new link.', 'error');
    return;
  }
  render();
})();
