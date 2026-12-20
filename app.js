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
  let i = 0;
  const tick = () => {
    if (!el.isConnected) { clearInterval(timer); return; }
    const b = el.querySelector('b'); if (!b) return;
    b.classList.add('rb-out');
    setTimeout(() => {
      i = (i + 1) % words.length;
      b.textContent = words[i];
      b.classList.remove('rb-out'); b.classList.add('rb-in');
      setTimeout(() => b.classList.remove('rb-in'), 500);
    }, 320);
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
    const items=scope.querySelectorAll('.card,.row,.search-hit,.option,.stat,table tbody tr');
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
  /* Landing / long marketing scroll only. Never app/auth/onboarding/sheets. */
  if(reducedMotion()||typeof window==='undefined'||!window.Lenis||location.pathname!=='/') return;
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
  return `<div class="rb-ring-wrap" data-rb-ring="${pct||0}" role="img" aria-label="${esc(label||'Progress')} ${pct||0} percent">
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
/* Landing: GSAP hero timeline + ScrollTrigger reveals/parallax + Lenis */
function rbLandingFX(){
  rbDemoTabs(app); rbFaqFX(app);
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
  setTimeout(()=>{document.querySelectorAll('.hero-ctas .btn,.hero .sub,.hero .pill').forEach(el=>{el.style.opacity='';el.style.transform='';});},2500);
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
/* Per-view FX after every render: kill old triggers, Lenis landing-only */
function rbViewFX(){
  const path=location.pathname.replace(/\/+$/,'')||'/';
  if(path!=='/') rbKillScrollFX();
  if(path==='/'){ rbLandingFX(); return; }
  app.querySelectorAll('[data-rb-ring]').forEach(r=>rbSetRing(r,Number(r.dataset.rbRing)||0));
  if(reducedMotion()) return;
  if(path.startsWith('/app')){
    rbGsapStagger(app,'.main .card');
    if(rbGsapInit()){
      const rects=app.querySelectorAll('.main svg rect');
      if(rects.length) gsap.from(rects,{scaleY:0,transformOrigin:'50% 100%',duration:.6,ease:'power3.out',stagger:.05,clearProps:'transform'});
      const dots=app.querySelectorAll('.rb-week-dot.on');
      if(dots.length) gsap.from(dots,{scale:0,duration:.4,ease:'back.out(2)',stagger:.05,clearProps:'transform'});
    }
  }
  if(path==='/auth') rbGsapStagger(app,'.auth-inner > *');
}

/* Skeleton handoff: grey shapes matching content, never a bare text card. */
function skeletonHTML(rows) {
  const n = rows || 3;
  return '<div class="skeleton" role="status" aria-label="Loading">' +
    '<div class="sk sk-title"></div>' +
    Array.from({ length: n }, () => '<div class="sk sk-row"></div>').join('') + '</div>';
}
/* Button-to-progress + drawn tick (item 8). */
function btnBusy(btn, label) {
  if (!btn) return;
  btn.disabled = true; btn.dataset.label = btn.innerHTML;
  btn.innerHTML = '<span class="spinner" aria-hidden="true"></span>' + esc(label || 'Working…');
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
    decks: [], onboarding: null, lastActivity: null, prefs: {}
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
  } catch (e) { /* offline / RLS not set up yet: local cache keeps working */ }
}
function addXP(d, n) { ensureData(d); d.xp += n; d.activity[6] += n; touchStreak(d); }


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
function loadCourseData(course) {
  return Promise.all([
    fetchJSON(course.dataPath),
    course.overlayPath ? fetchJSON(course.overlayPath).catch(() => null) : Promise.resolve(null)
  ]).then(([core, overlay]) => ({ core, overlay }));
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
        <p class="picker-close-row mt"><button type="button" class="btn btn-green btn-sm" data-picker-close>Done</button></p>
        </div></div>`;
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
  if (!overlay || !overlay.overlay) return '';
  const o = overlay.overlay;
  const pretty = k => k.replace(/_/g, ' ').replace(/\b\w/g, ch => ch.toUpperCase());
  const val = v => (Array.isArray(v) ? v : [v]).map(x =>
    /^https?:\/\//.test(x) ? `<a href="${esc(x)}" target="_blank" rel="noopener">${esc(x)}</a>` : esc(x)).join('<br>');
  const rows = Object.entries(o)
    .filter(([k]) => !['board', 'spec_code', 'status', 'availability'].includes(k))
    .slice(0, 8)
    .map(([k, v]) => `<div class="row"><span><strong style="color:var(--heading)">${esc(pretty(k))}</strong><br>
      <span class="small">${val(v)}</span></span></div>`).join('');
  return `<div class="card mt"><h2>${esc(courseLabel(course))}</h2>${rows}</div>`;
}

/* ---------------- router ---------------- */
function go(path) {
  const from=location.pathname;
  history.pushState({}, '', path);
  rbNavDir=rbDirection(from,path.split('?')[0]);
  render(); window.scrollTo(0, 0);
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
    if (!currentUser()) return go('/auth?mode=login');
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
    'Advanced study planner', 'YouTube → flashcards', 'Import from Anki, Quizlet, CSV, Excel',
    'Friends & leaderboards', 'Full GCSE, A-Level, AS Level & BTEC content',
    'Personalised weak-topic recommendations', 'Progress tracking with charts'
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
    <section class="hero" data-effect="SoftAurora">
      <div class="hero-left">
        <span class="pill">${ICONS.sparkle}Built for GCSE, A-Level, AS Level &amp; BTEC</span>
        <h1 class="rb-blurtext" data-effect="BlurText"><span style="animation-delay:.05s">Plan</span> <span style="animation-delay:.15s">smarter.</span>
        <span class="rb-grad-text" style="animation-delay:.3s">Revise</span> <span class="rb-grad-text" style="animation-delay:.42s">faster.</span>
        <span style="animation-delay:.55s">Achieve</span> <span style="animation-delay:.65s">more.</span></h1>
        <div class="rb-rot-line" data-effect="RotatingText" aria-label="Revise your subjects today">Revise <span class="rb-rot" id="rb-rot"><b>Biology</b></span> today.</div>
        <p class="sub">ReviseAI is the all-in-one revision platform for GCSE, A-Level, AS Level and BTEC.
        Personalised plans, AI flashcards, mock quizzes, an AI tutor, and friendly competition.</p>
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
      <div class="rb-demo" data-rb-demo>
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
          <div class="rb-demo-foot"><span>Marked against your board's scheme</span></div>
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
      <span>GCSE · A-level · BTEC<br>203 live courses · Everything free for now</span>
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
function viewAuth() {
  if (currentUser()) return go('/app');
  const params = new URLSearchParams(location.search);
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
            go('/app');
          } else {
            await Backend.signIn(em, pass);
            await syncDown();
            const u = currentUser();
            btnDone(btn, 'Welcome back');
            toast('Welcome back' + (u ? ', ' + u.name.split(' ')[0] : '') + '!', 'success');
            go('/app');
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
        go('/app');
      } else {
        const u = all[em];
        if (!u) { notice = { text: 'No account found for that email. Sign up free to get started.' }; draw(); return; }
        if (u.passHash !== demoHash(em + ':' + pass)) { notice = { text: 'Incorrect password. Try again or use Forgot password.' }; draw(); return; }
        store.set('reviseai_session', { email: em });
        toast('Welcome back, ' + u.name.split(' ')[0] + '!', 'success');
        go('/app');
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
        go('/app/quizzes');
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
  ['/app/coursework', RB_NAV_ICONS.pen, 'Coursework Coach'], ['/app/set-tasks', RB_NAV_ICONS.clock, 'Set Tasks'],
  ['/app/friends', RB_NAV_ICONS.trophy, 'Friends']
];
const BOTTOM_NAV = [
  ['/app', RB_NAV_ICONS.home, 'Dashboard'], ['/app/flashcards', RB_NAV_ICONS.layers, 'Flashcards'],
  ['/app/learn', RB_NAV_ICONS.book, 'Learn'], ['/app/quizzes', RB_NAV_ICONS.help, 'Quizzes']
];
const MORE_NAV = [
  ['/app/planner', RB_NAV_ICONS.target, 'Exam Ready planner'], ['/app/tutor', RB_NAV_ICONS.sparkle, 'AI Tutor'],
  ['/app/coursework', RB_NAV_ICONS.pen, 'Coursework Coach'], ['/app/set-tasks', RB_NAV_ICONS.clock, 'Set Tasks'],
  ['/app/friends', RB_NAV_ICONS.trophy, 'Friends'], ['/app/account', RB_NAV_ICONS.user, 'Account']
];
function viewApp(path) {
  const u = currentUser();
  const d = data();
  ensureData(d);
  const links = NAV.map(n =>
    `<a href="${n[0]}" data-link class="${path === n[0] ? 'active' : ''}"><span>${n[1]}</span>${n[2]}</a>`).join('');
  const inMore = MORE_NAV.some(n => n[0] === path);
  app.innerHTML = `
  <div class="app-shell">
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
          <input id="search-input" type="search" placeholder="Search subjects, topics, criteria…" aria-label="Search subjects and topics" autocomplete="off">
          <div class="search-results" id="search-results"></div>
        </div>
      </header>
      <main class="main" id="main"></main>
    </div>
    <nav class="bottom-nav" aria-label="Main" data-effect="GlassSurface GooeyNav">${BOTTOM_NAV.map(n =>
      `<a href="${n[0]}" data-link class="${path === n[0] ? 'active' : ''}"><span>${n[1]}</span>${n[2]}</a>`).join('')}
      <button type="button" class="more-btn ${inMore ? 'active' : ''}" id="more-btn" aria-haspopup="true" aria-expanded="false">
        <span>${RB_NAV_ICONS.menu}</span>More</button>
    </nav>
    <div class="rb-backdrop" id="rb-backdrop" hidden></div>
    <div class="more-sheet" id="more-sheet" hidden role="menu" aria-label="More">
      <div class="sheet-handle" aria-hidden="true"></div>
      ${MORE_NAV.map(n => `<a href="${n[0]}" data-link role="menuitem" class="${path === n[0] ? 'active' : ''}"><span>${n[1]}</span>${n[2]}</a>`).join('')}
      <button type="button" class="more-logout" id="logout-more"><span>${RB_NAV_ICONS.logout}</span>Log out</button>
    </div>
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
  if (path === '/app') return viewDashboard(main, u, d);
  if (path === '/app/planner') return viewPlanner(main, d);
  if (path === '/app/flashcards') return viewFlashcards(main, d);
  if (path === '/app/learn') return viewLearn(main, d);
  if (path === '/app/tutor') return viewTutor(main, d);
  if (path === '/app/quizzes') return viewQuizzes(main, d);
  if (path === '/app/coursework') return viewCoursework(main, d);
  if (path === '/app/set-tasks') return viewSetTasks(main, d);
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

function viewDashboard(main, u, d) {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Today'];
  const max = Math.max.apply(null, d.activity.concat([10]));
  const bars = d.activity.map((v, i) => {
    const h = Math.round((v / max) * 110) + 4;
    return `<g><rect x="${18 + i * 52}" y="${130 - h}" width="34" height="${h}" rx="8" fill="${i === 6 ? '#1a9e4b' : 'rgba(120,120,128,.45)'}"/>
      <text x="${35 + i * 52}" y="150" text-anchor="middle" font-size="12" fill="currentColor">${days[i]}</text>
      <text x="${35 + i * 52}" y="${122 - h}" text-anchor="middle" font-size="12" font-weight="700" fill="currentColor">${v}</text></g>`;
  }).join('');
  const nextExam = d.exams.slice().sort((a, b) => a.date < b.date ? -1 : 1)[0];
  const daysLeft = nextExam ? Math.max(0, Math.ceil((new Date(nextExam.date) - Date.now()) / 864e5)) : null;
  ensureData(d);
  const la = d.lastActivity;
  const dueCount = dueItems(d, null, null).length;
  main.innerHTML = `
    ${head('Hey, ' + esc(u.name.split(' ')[0]), 'Here is your revision at a glance. Keep the streak alive.')}
    <p class="small"><span class="sync-pill" id="sync-indicator">${esc(syncStatusLabel())}</span></p>
    <div class="card continue-card">
      <h2>${la ? 'Continue where you left off' : 'Ready when you are'}</h2>
      <p>${la ? esc(la.label) : 'Pick a subject and start your first lesson, deck or quiz — everything is free.'}
        ${dueCount ? '<span class="badge red badge-pop" id="due-badge">' + dueCount + ' wrong answer' + (dueCount > 1 ? 's' : '') + ' due</span>' : ''}
        ${d.streakInfo && d.streakInfo.freezes ? '<span class="badge badge-pop">' + d.streakInfo.freezes + ' streak freeze' + (d.streakInfo.freezes > 1 ? 's' : '') + ' banked</span>' : ''}</p>
      <p class="btn-row">
        <a class="btn btn-grad btn-lg" href="${la ? esc(la.path) : '/app/learn'}" data-link>${la ? 'Continue studying' : 'Start studying'}</a>
        <a class="btn btn-ghost btn-sm" href="/app/quizzes" data-link>Practise</a>
        <a class="btn btn-ghost btn-sm" href="/app/learn" data-link>Lessons</a>
        <a class="btn btn-ghost btn-sm" href="/app/flashcards" data-link>Flashcards</a>
      </p>
    </div>
    <div class="stats mt">
      <div class="card stat"><div class="num"><span data-count-key="streak">0</span></div><div class="lbl">Day streak${d.streakInfo && d.streakInfo.freezes ? ' · ' + d.streakInfo.freezes + ' freeze' + (d.streakInfo.freezes > 1 ? 's' : '') : ''}</div></div>
      <div class="card stat"><div class="num"><span data-count-key="xp">0</span></div><div class="lbl">Total XP</div></div>
      <div class="card stat"><div class="num"><span data-rb-num="${d.decks.reduce((n, x) => n + x.cards.length, 0)}">0</span></div><div class="lbl">Flashcards</div></div>
      <div class="card stat"><div class="num">${nextExam ? '<span data-rb-num="'+daysLeft+'">0</span>' : '—'}</div><div class="lbl">${nextExam ? 'Days to ' + esc(nextExam.subject) : 'No exam set'}</div></div>
    </div>

    <div class="card rb-dash-progress">
      <div class="rb-dash-ring">${rbRingHTML(0,'Overall readiness')}<div><h2>Overall readiness</h2>
      <p class="small" id="rb-ready-label">Study anything and this ring fills with your real readiness.</p></div></div>
      <div class="rb-week-dots" aria-label="Active days this week">${d.activity.map((v,i)=>`<span class="rb-week-dot${v>0?' on':''}" title="${days[i]}: ${v} XP">${days[i][0]}</span>`).join('')}</div>
    </div>
    <div class="grid2">
      <div class="card"><h2>Progress this week (XP)</h2>
        <svg viewBox="0 0 390 160" width="100%" role="img" aria-label="XP earned each day this week">${bars}</svg>
        <p class="small">Earn XP from flashcards, lessons and quizzes.</p></div>
      <div class="card"><h2>Readiness by unit</h2><div id="readiness">${loadingHTML('your readiness')}</div>
        <p class="btn-row"><a class="btn btn-ghost btn-sm" href="/app/quizzes" data-link>Practise now</a>
        <a class="btn btn-ghost btn-sm" href="/app/learn" data-link>Open lessons</a></p></div>
      <div class="card"><h2>Your decks</h2>
        ${d.decks.length ? d.decks.map(x => `<div class="row"><span>${esc(x.title)}</span><span class="badge">${x.cards.length} cards</span></div>`).join('')
          : '<p>No decks yet.</p>'}
        <p class="btn-row"><a class="btn btn-ghost btn-sm" href="/app/flashcards" data-link>Study flashcards</a></p></div>
      <div class="card"><h2>Exam plan</h2>
        ${d.exams.length ? d.exams.map(x => `<div class="row"><span><strong style="color:var(--heading)">${esc(x.subject)}</strong>
          <br><span class="small">${esc(x.level)} · ${esc(x.date)}</span></span><span class="badge">${x.plan.length} sessions</span></div>`).join('')
          : '<p>No exams yet. Add one and we will build your plan around the date.</p>'}
        <p class="btn-row"><a class="btn btn-ghost btn-sm" href="/app/planner" data-link>Open Exam Ready</a></p></div>
    </div>
    <p class="mt btn-row"><a class="btn btn-ghost btn-sm" href="/app/account" data-link>My account</a>
    <button class="btn btn-ghost btn-sm" id="logout2">Log out</button> ${themeBtn()}</p>`;
  $('#logout2').onclick = logout;
  rbSpotlight(main);
  animateCount(main.querySelector('[data-count-key="streak"]'), d.streak);
  animateCount(main.querySelector('[data-count-key="xp"]'), d.xp);
  /* streak repair + readiness (real data, honest empty state) */
  ensureData(d);
  if (d.streakInfo.repairFor === todayStr(-1) && d.streakInfo.prevStreak > 1) {
    const card = document.createElement('div');
    card.className = 'card mt';
    card.innerHTML = `<h2>Missed yesterday?</h2><p>No stress — repair your
      ${d.streakInfo.prevStreak}-day streak free, once. Study anything today to keep it going.</p>
      <p class="btn-row"><button class="btn btn-green" id="repair-streak">Repair streak free</button></p>`;
    main.querySelector('.stats').after(card);
    card.querySelector('#repair-streak').onclick = () => {
      d.streak = d.streakInfo.prevStreak;
      d.streakInfo.repairFor = null;
      touchStreak(d); saveData(d);
      toast('Streak repaired — ' + d.streak + ' days.', 'success');
      viewDashboard(main, u, d);
    };
  }
  loadCatalog().then(catalog => {
    const course = currentCourse(d, catalog);
    return loadCourseData(course).then(({ core }) => {
      const el = $('#readiness'); if (!el) return;
      const rows = readinessRows(d, course, core);
      const scored = rows.filter(r => r.pct !== null).sort((a, b) => a.pct - b.pct);
      const ms = memoryStrength(d, course);
      if (!scored.length) {
        el.innerHTML = `<p>No readiness data yet for <strong style="color:var(--heading)">${esc(courseLabel(course))}</strong>.
          Study flashcards, finish a lesson or take a quiz and this fills in with your real
          red / amber / green per unit — weakest first.</p>`;
        return;
      }
      const rbAvg=Math.round(scored.reduce((n,r)=>n+r.pct,0)/scored.length);
      rbSetRing(main.querySelector('.rb-dash-ring [data-rb-ring]'),rbAvg);
      const rbLbl=$('#rb-ready-label'); if(rbLbl) rbLbl.textContent='Average across '+scored.length+' scored units in '+courseLabel(course)+'. Weakest units first, below.';
      el.innerHTML = `<p class="small">${esc(courseLabel(course))}${ms ? ' · Memory Strength ' + ms.pct + '%' : ''}
        ${ms && ms.due ? ' · <a href="/app/flashcards" data-link>' + ms.due + ' wrong answers due</a>' : ''}</p>` +
        scored.slice(0, 6).map(r => `<div class="row"><span><strong style="color:var(--heading)">${esc(r.title)}</strong><br>
          <span class="small">${r.subDone}/${r.subTotal} topics read${r.attempts ? ' · ' + r.attempts + ' answers' : ''}</span></span>
          <span class="badge badge-pop ${r.pct < 40 ? 'red' : r.pct < 70 ? 'amber' : ''}" data-rb-num="${r.pct}" data-rb-suffix="%">0%</span></div>
          <div class="bar"><i style="width:${r.pct}%"></i></div>`).join('');
    });
  }).catch(() => { const el = $('#readiness'); if (el) el.innerHTML = errorHTML('readiness'); });
}

/* ---------------- Exam Ready planner ---------------- */
function viewPlanner(main, d) {
  const today = new Date().toISOString().slice(0, 10);
  let course = null;
  main.innerHTML = `
    ${head('Exam Ready', 'Tell us the exam date. We build the plan backwards from it, using your real subject topics.')}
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
        <span class="badge amber">${left} days left</span></h2>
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
            <span class="row-tools">${s.done ? '<span class="badge">Done +20 XP</span>' : ''}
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
    let topics = [];
    try {
      const { core } = await loadCourseData(course);
      topics = core.topics.flatMap(t => t.subtopics.map(st => st.title));
    } catch (err) { /* fall back below */ }
    if (!topics.length) topics = ['Core knowledge', 'Exam technique', 'Past paper practice'];
    const total = Math.max(3, Math.min(30, Math.round((days / 7) * perWeek)));
    const plan = [];
    for (let i = 0; i < total; i++) {
      const when = new Date(Date.now() + (days * (i + 1) / (total + 1)) * 864e5);
      plan.push({
        topic: topics[Math.floor(i * topics.length / total) % topics.length],
        when: when.toISOString().slice(0, 10), mins: i === total - 1 ? 60 : 35, done: false
      });
    }
    d.exams.push({ subject: course.subject, level: course.level, board: course.boardLabel, date, perWeek, plan });
    saveData(d); drawList();
    toast('Plan built: ' + total + ' sessions before your ' + course.subject + ' exam.', 'success');
  };
}

/* ---------------- flashcards ---------------- */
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
function viewFlashcards(main, d) {
  let study = null; // {deck, idx, flipped}
  main.innerHTML = `
    ${head('Flashcards', 'Study your subject deck, or paste notes and get your own. Flip, mark know / don\'t know, repeat the weak ones.')}
    <div id="fc-picker"></div>
    <div class="card mt"><h2>Study your subject</h2><div id="fc-subject">${loadingHTML('your subject')}</div></div>
    <div id="fc-zone" class="mt"></div>
    <div class="grid2 mt">
      <div class="card"><h2>Create from notes</h2>
        <form id="deck-form">
          <label for="d-title">Deck title</label>
          <input id="d-title" required placeholder="e.g. Biology — Photosynthesis">
          <label for="d-notes">Your notes</label>
          <textarea id="d-notes" required placeholder="One fact per line works best, e.g.&#10;Mitochondria: releases energy in respiration&#10;Chlorophyll: green pigment that absorbs light"></textarea>
          <p class="mt"><button class="btn btn-grad" type="submit">Generate deck</button></p>
          <p class="small">AI generation when the tutor API key is switched on; otherwise local rules from your notes.</p>
        </form></div>
      <div class="card"><h2>Import a deck</h2>
        <p>CSV format: one card per line, <strong style="color:var(--heading)">question,answer</strong>.
        Anki / Quizlet exports saved as CSV work too.</p>
        <label for="csv-title">Deck title</label>
        <input id="csv-title" placeholder="Imported deck">
        <label for="csv-file">CSV file</label>
        <input id="csv-file" type="file" accept=".csv,text/csv,text/plain">
        <p class="mt"><button class="btn btn-green" id="csv-btn" type="button">Import CSV</button></p>
        <p class="small">YouTube → flashcards and Excel import arrive with the AI backend.</p></div>
    </div>
    <div class="card mt"><h2>Your decks</h2><div id="deck-list"></div></div>`;

  function drawDecks() {
    const listEl = $('#deck-list');
    if (!listEl) return;
    listEl.innerHTML = d.decks.length ? d.decks.map((x, i) => {
      const known = x.cards.filter(c => c.known === true).length;
      return `<div class="swipe-wrap deck-wrap" data-index="${i}">
        <div class="swipe-actions">
          <button type="button" class="swipe-act act-done" data-study="${i}">Study</button>
          <button type="button" class="swipe-act act-rename" data-rename-deck="${i}">Rename</button>
          <button type="button" class="swipe-act act-del" data-del-deck="${i}">Delete</button>
        </div>
        <div class="row swipe-front"><span><strong style="color:var(--heading)">${esc(x.title)}</strong><br>
          <span class="small">${x.cards.length} cards · ${known} known</span></span>
          <span class="row-tools"><button class="btn btn-green btn-sm" data-study="${i}">Study</button>
          <button class="btn btn-ghost btn-sm" data-rename-deck="${i}">Rename</button>
          <button class="btn btn-ghost btn-sm" data-del-deck="${i}">Delete</button>
          <button type="button" class="mini-btn" data-move-deck="${i}:-1" aria-label="Move deck up" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="mini-btn" data-move-deck="${i}:1" aria-label="Move deck down" ${i === d.decks.length - 1 ? 'disabled' : ''}>↓</button>
          <button type="button" class="mini-btn drag-handle" aria-label="Drag to reorder deck" title="Drag to reorder">⠿</button></span></div>
      </div>`;
    }).join('') : '<p>No decks yet — create one from your notes.</p>';
    attachSwipes(listEl);
    main.querySelectorAll('[data-study]').forEach(b => b.onclick = () => {
      study = { deck: d.decks[Number(b.dataset.study)], idx: 0, flipped: false };
      if (!study.deck) return;
      trackActivity(d, 'deck', 'Flashcards — ' + study.deck.title, '/app/flashcards', {});
      setPref(d, 'lastDeck', study.deck.title);
      drawStudy(); $('#fc-zone').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
    });
    main.querySelectorAll('[data-rename-deck]').forEach(b => b.onclick = () => {
      const deck = d.decks[Number(b.dataset.renameDeck)];
      if (!deck) return;
      const name = prompt('Rename deck', deck.title);
      if (name && name.trim()) { deck.title = name.trim(); saveData(d); drawDecks(); toast('Deck renamed ✓', 'success'); }
    });
    /* item 14: collapse away + undo */
    main.querySelectorAll('[data-del-deck]').forEach(b => b.onclick = () => {
      const i = Number(b.dataset.delDeck);
      collapseThen(b.closest('.deck-wrap'), () => {
        const removed = d.decks.splice(i, 1)[0];
        if (study && study.deck === removed) { study = null; drawStudy(); }
        saveData(d); drawDecks();
        toast('Deck deleted.', null, { actionLabel: 'Undo', duration: 6000, onAction: () => {
          d.decks.splice(i, 0, removed); saveData(d); drawDecks();
        } });
      });
    });
    /* item 24: drag-lift + up/down reorder, persisted in the state blob */
    main.querySelectorAll('[data-move-deck]').forEach(b => b.onclick = () => {
      const [i, dir] = b.dataset.moveDeck.split(':').map(Number);
      if (!d.decks[i + dir]) return;
      [d.decks[i], d.decks[i + dir]] = [d.decks[i + dir], d.decks[i]];
      saveData(d); drawDecks();
    });
    attachDragReorder(listEl, '.deck-wrap', '.drag-handle', order => {
      if (order.length !== d.decks.length) { drawDecks(); return; }
      d.decks = order.map(i => d.decks[i]);
      saveData(d); drawDecks();
    });
  }
  function drawStudy() {
    const zone = $('#fc-zone');
    if (!study) { zone.innerHTML = ''; return; }
    const cards = study.deck.cards;
    if (study.idx >= cards.length) {
      const known = cards.filter(c => c.known === true).length;
      zone.innerHTML = `<div class="card center"><h2>Deck finished</h2>
        <p>You knew ${known} of ${cards.length}. Weak cards stay marked for next time.</p>
        <p class="btn-row" style="justify-content:center">
          <button class="btn btn-green" id="again">Study again</button>
          <button class="btn btn-ghost" id="close-study">Close</button></p></div>`;
      rbClickSpark(zone.querySelector('.card'));
      $('#again').onclick = () => { study.idx = 0; study.flipped = false; drawStudy(); };
      $('#close-study').onclick = () => { study = null; drawStudy(); drawDecks(); };
      return;
    }
    const c = cards[study.idx];
    const nextC = cards[study.idx + 1];
    zone.innerHTML = `
      <p class="small"><strong style="color:var(--heading)">${esc(study.deck.title)}</strong> · card <span data-rb-num="${study.idx + 1}">${study.idx + 1}</span> of ${cards.length}</p>
      <div class="bar" style="margin-bottom:14px"><i style="width:${(study.idx / cards.length) * 100}%"></i></div>
      <div class="rb-flash-stack">
        ${nextC ? `<div class="card flash rb-flash-behind" aria-hidden="true"><div class="q">${esc(nextC.q)}</div></div>` : ''}
        <div class="rb-flip ${study.flipped ? 'rb-flipped' : ''}" id="flash-card" role="button" tabindex="0"
             aria-label="Flashcard, tap to flip, swipe right if you know it, left if still learning" data-effect="FlipCard Stack">
          <div class="rb-flip-inner">
            <div class="card flash rb-face rb-face-front"><div class="q">${esc(c.q)}</div><div class="hint">Tap to flip · swipe to grade</div></div>
            <div class="card flash rb-face rb-face-back"><div class="q">${esc(c.a)}</div><div class="hint">Answer</div></div>
          </div>
        </div>
      </div>
      <div class="btn-row sticky-actions" style="justify-content:center">
        <button class="btn btn-ghost rb-grade" id="dont-know">Still learning</button>
        <button class="btn btn-green rb-grade" id="know">Know it (+5 XP)</button>
      </div>`;
    const cardEl = $('#flash-card');
    let graded = false;
    const grade = known => {
      if (graded) return; graded = true;
      cardEl.classList.add(known ? 'rb-throw-r' : 'rb-throw-l');
      const btn = known ? $('#know') : $('#dont-know');
      if (btn) btn.classList.add('rb-grade-hit');
      const advance = () => {
        if (known) {
          if (c.known !== true) addXP(d, 5);
          if (study.course) recordOutcome(d, study.course, 'flashcard', c.q, c.topic, true);
          c.known = true;
        } else {
          if (study.course) recordOutcome(d, study.course, 'flashcard', c.q, c.topic, false);
          touchStreak(d); c.known = false;
        }
        study.idx++; study.flipped = false; saveData(d); drawStudy(); drawDecks();
      };
      if (reducedMotion()) advance(); else setTimeout(advance, 230);
    };
    const flip = () => {
      study.flipped = !study.flipped;
      cardEl.classList.toggle('rb-flipped', study.flipped);
    };
    cardEl.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } };
    /* finger-following drag: tap = flip, swipe = grade */
    let sx = 0, sy = 0, dx = 0, dragging = false, lastX = 0, lastT = 0, vel = 0;
    cardEl.addEventListener('pointerdown', e => {
      sx = lastX = e.clientX; sy = e.clientY; dx = 0; dragging = false; vel = 0; lastT = performance.now();
      try { cardEl.setPointerCapture(e.pointerId); } catch (err) {}
    });
    cardEl.addEventListener('pointermove', e => {
      const mx = e.clientX - sx, my = e.clientY - sy;
      if (!dragging && Math.abs(mx) > 10 && Math.abs(mx) > Math.abs(my)) {
        dragging = true; cardEl.classList.add('rb-dragging');
      }
      if (!dragging) return;
      dx = mx;
      const now = performance.now();
      if (now > lastT) vel = (e.clientX - lastX) / (now - lastT);
      lastX = e.clientX; lastT = now;
      cardEl.style.transform = 'translateX(' + dx + 'px) rotate(' + Math.max(-8, Math.min(8, dx / 18)) + 'deg)';
      cardEl.classList.toggle('rb-swipe-know', dx > 40);
      cardEl.classList.toggle('rb-swipe-learn', dx < -40);
    });
    const release = () => {
      cardEl.classList.remove('rb-dragging', 'rb-swipe-know', 'rb-swipe-learn');
      if (!dragging) { flip(); return; }
      dragging = false;
      if (dx > 90 || vel > 0.55) { cardEl.style.transform = ''; grade(true); }
      else if (dx < -90 || vel < -0.55) { cardEl.style.transform = ''; grade(false); }
      else cardEl.style.transform = ''; // spring back via CSS transition
    };
    cardEl.addEventListener('pointerup', release);
    cardEl.addEventListener('pointercancel', () => {
      dragging = false; cardEl.classList.remove('rb-dragging'); cardEl.style.transform = '';
    });
    $('#know').onclick = () => grade(true);
    $('#dont-know').onclick = () => grade(false);
  }
  let fcCourse = null;
  mountCoursePicker($('#fc-picker'), d, course => {
    fcCourse = course;
    $('#fc-subject').innerHTML = loadingHTML(course.subject + ' flashcards');
    loadCourseData(course).then(({ core }) => {
      const topics = [...new Set(core.flashcards.map(c => c.topic).filter(Boolean))];
      ensureData(d);
      let fcTopic = topics.includes(d.prefs.fcTopic) ? d.prefs.fcTopic : '';
      $('#fc-subject').innerHTML = `
        <p>${core.flashcards.length} flashcards for <strong style="color:var(--heading)">${esc(courseLabel(course))}</strong>.</p>
        <label>Topic</label>
        <div class="chips pill-glide" id="fc-topics">
          <button type="button" class="chip ${!fcTopic ? 'active' : ''}" data-topic="">All topics</button>
          ${topics.map(t => `<button type="button" class="chip ${t === fcTopic ? 'active' : ''}" data-topic="${esc(t)}">${esc(t)}</button>`).join('')}
        </div>
        <p class="mt"><button class="btn btn-grad" id="fc-start">Start subject deck (30 cards)</button></p>
        ${(() => { const ms = memoryStrength(d, course); const due = dueItems(d, course, 'flashcard');
          return `<p class="small mt">${ms ? 'Memory Strength: <strong style="color:var(--heading)">' + ms.pct + '%</strong> across ' + ms.seen + ' cards seen. ' : ''}
            ${due.length ? due.length + ' wrong answers due to resurface. <button class="btn btn-green btn-sm" id="fc-wrong">Study wrong answers</button>'
              : 'Missed cards resurface here next session, then after 1, 3 and 7 days.'}</p>`; })()}`;
      const wrongBtn = $('#fc-wrong');
      if (wrongBtn) wrongBtn.onclick = () => {
        const due = dueItems(d, course, 'flashcard');
        const byFront = new Map(core.flashcards.map(c => [c.front, c]));
        const cards = due.map(o => byFront.get(o.text)).filter(Boolean)
          .map(c => ({ q: c.front, a: c.back, topic: c.topic, known: null }));
        if (!cards.length) return toast('Those cards are from another subject — switch subject above.', 'error');
        study = { deck: { title: 'Wrong answers — ' + courseLabel(course), cards },
                  idx: 0, flipped: false, course };
        drawStudy(); $('#fc-zone').scrollIntoView({ behavior: 'smooth' });
      };
      $('#fc-topics').querySelectorAll('.chip').forEach(ch => ch.onclick = () => {
        fcTopic = ch.dataset.topic;
        $('#fc-topics').querySelectorAll('.chip').forEach(x => x.classList.toggle('active', x === ch));
        setPref(d, 'fcTopic', fcTopic);
      });
      mountUnderline($('#fc-topics'));
      $('#fc-start').onclick = () => {
        const topic = fcTopic;
        const pool = topic ? core.flashcards.filter(c => c.topic === topic) : core.flashcards;
        if (!pool.length) return toast('No flashcards for that topic yet.', 'error');
        study = {
          deck: { title: courseLabel(course) + (topic ? ' — ' + topic : ''),
                  cards: shuffle(pool).slice(0, 30).map(c => ({ q: c.front, a: c.back, topic: c.topic, known: null })) },
          idx: 0, flipped: false, course
        };
        trackActivity(d, 'deck', 'Flashcards — ' + study.deck.title, '/app/flashcards', { course: courseKey(course), topic });
        drawStudy(); $('#fc-zone').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
      };
    }).catch(() => { $('#fc-subject').innerHTML = errorHTML('flashcards'); });
  });
  drawDecks();
  $('#deck-form').onsubmit = async e => {
    e.preventDefault();
    const notes = $('#d-notes').value;
    const title = $('#d-title').value.trim();
    const btn = e.target.querySelector('button[type="submit"]');
    btnBusy(btn, 'Generating…');
    let cards = null, aiUsed = false;
    try {
      const r = await fetch('/api/tutor', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'flashcards', message: notes.slice(0, 20000),
          context: { course: fcCourse ? courseLabel(fcCourse) : '' } })
      });
      const j = await r.json().catch(() => null);
      if (r.ok && j && Array.isArray(j.cards) && j.cards.length) {
        cards = j.cards.map(c => ({ q: String(c.q), a: String(c.a), known: null }));
        aiUsed = true;
      }
    } catch (err) { /* fall through to local rules */ }
    if (!cards) cards = cardsFromNotes(notes);
    if (!cards.length) { btnReset(btn); return toast('Add a few lines of notes first — one fact per line works best.', 'error'); }
    d.decks.unshift({ id: 'd' + Date.now(), title, cards });
    saveData(d); drawDecks(); btnDone(btn, 'Deck saved');
    toast('Deck created with ' + cards.length + ' cards' + (aiUsed ? ' by AI' : '') + '.', 'success');
    e.target.reset();
  };
  $('#csv-btn').onclick = () => {
    const file = $('#csv-file').files[0];
    if (!file) return toast('Choose a CSV file first.', 'error');
    file.text().then(text => {
      const cards = text.split(/\r?\n/).map(line => {
        const i = line.indexOf(',');
        if (i < 1) return null;
        const q = line.slice(0, i).replace(/^"|"$/g, '').trim();
        const a = line.slice(i + 1).replace(/^"|"$/g, '').trim();
        return q && a ? { q, a, known: null } : null;
      }).filter(Boolean);
      if (!cards.length) return toast('No question,answer rows found in that file.', 'error');
      d.decks.unshift({ id: 'd' + Date.now(), title: $('#csv-title').value.trim() || file.name.replace(/\.csv$/i, ''), cards });
      saveData(d); drawDecks();
      toast('Imported ' + cards.length + ' cards.', 'success');
    }).catch(() => toast('Could not read that file.', 'error'));
  };
}

/* ---------------- Learn (real subject browser) ---------------- */
function viewLearn(main, d) {
  d.subtopicsDone = d.subtopicsDone || [];
  main.innerHTML = `
    ${head('Learn', 'Real lessons for your subject and exam board. Finish a topic for +15 XP.')}
    <div id="learn-picker"></div>
    <div id="learn-zone" class="mt">${loadingHTML('lessons')}</div>`;
  mountCoursePicker($('#learn-picker'), d, course => {
    const zone = $('#learn-zone');
    zone.innerHTML = loadingHTML(course.subject + ' lessons');
    loadCourseData(course).then(({ core, overlay }) => {
      const doneKey = st => course.level + ':' + course.slug + ':' + st.title;
      function drawList() {
        const total = core.topics.reduce((n, t) => n + t.subtopics.length, 0);
        const done = core.topics.reduce((n, t) =>
          n + t.subtopics.filter(st => d.subtopicsDone.includes(doneKey(st))).length, 0);
        zone.innerHTML = overlayHTML(course, overlay) + `
          <div class="card mt"><h2>${esc(core.subject)}</h2>
            ${core.overview ? `<p>${esc(core.overview)}</p>` : ''}
            <p class="small">${done} of ${total} topics completed</p>
            <div class="bar"><i style="width:${total ? (done / total) * 100 : 0}%"></i></div></div>
          ${core.topics.map((t, ti) => `<div class="card mt"><h2>${esc(t.title)}</h2>
            ${t.subtopics.map((st, si) => `<div class="row"><span>
              <strong style="color:var(--heading)">${esc(st.title)}</strong></span>
              <span>${d.subtopicsDone.includes(doneKey(st)) ? '<span class="badge">✓ Done</span> ' : ''}
              <button class="btn btn-green btn-sm" data-open="${ti}:${si}">Read</button></span></div>`).join('')}
            <p class="btn-row"><button class="btn btn-ghost btn-sm" data-practise="${esc(t.title)}">Practise this topic →</button></p>
            </div>`).join('')}
          ${core.glossary.length ? `<div class="card mt"><h2>Glossary</h2>
            ${core.glossary.map(g => `<div class="row"><span><strong style="color:var(--heading)">${esc(g.term)}</strong>
              <br><span class="small">${esc(g.definition)}${g.example ? ' — ' + esc(g.example) : ''}</span></span></div>`).join('')}</div>` : ''}
          ${core.formulas.length ? `<div class="card mt"><h2>Formulas &amp; procedures</h2>
            ${core.formulas.map(f => `<div class="row"><span><strong style="color:var(--heading)">${esc(f.name)}</strong>
              <br><span class="small">${esc(f.formula)}${f.when ? '<br>Use: ' + esc(f.when) : ''}${f.example ? '<br>Example: ' + esc(f.example) : ''}</span></span></div>`).join('')}</div>` : ''}
          ${core.practicals.length ? `<div class="card mt"><h2>Required practicals</h2>
            ${core.practicals.map(pr => `<div class="row"><span><strong style="color:var(--heading)">${esc(pr.name)}</strong>
              ${pr.detail ? `<br><span class="small">${esc(pr.detail)}</span>` : ''}</span></div>`).join('')}</div>` : ''}`;
        zone.querySelectorAll('[data-practise]').forEach(b => b.onclick = () => {
          try { localStorage.setItem('reviseai_practise', JSON.stringify(
            { course: courseKey(course), topic: b.dataset.practise })); } catch (e) {}
          go('/app/quizzes');
        });
        zone.querySelectorAll('[data-open]').forEach(b => b.onclick = () => {
          const [ti, si] = b.dataset.open.split(':').map(Number);
          trackActivity(d, 'lesson', 'Lesson — ' + core.topics[ti].subtopics[si].title +
            ' (' + courseLabel(course) + ')', '/app/learn', { course: courseKey(course), topic: core.topics[ti].title });
          setPref(d, 'learnTopic', core.topics[ti].title);
          drawReader(core.topics[ti], core.topics[ti].subtopics[si]);
          zone.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
        });
      }
      function section(title, items) {
        if (!items || !items.length) return '';
        return `<h3 class="mt">${title}</h3><ul>${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
      }
      function drawReader(topic, st) {
        const done = d.subtopicsDone.includes(doneKey(st));
        zone.innerHTML = `<div class="card">
          <p class="btn-row"><button class="btn btn-ghost btn-sm" id="learn-back">← All topics</button></p>
          <span class="badge">${esc(topic.title)}</span>
          <h2 style="margin-top:12px">${esc(st.title)}</h2>
          ${st.notes.split(/\n+/).filter(Boolean).map(par => `<p>${esc(par)}</p>`).join('')}
          ${section('Key points', st.keyPoints)}
          ${section('Examples', st.examples)}
          ${section('Exam tips', st.examTips)}
          ${section('Watch out for', st.misconceptions)}
          <p class="btn-row mt"><button class="btn ${done ? 'btn-ghost' : 'btn-green'}" id="learn-done" ${done ? 'disabled' : ''}>
            ${done ? '✓ Completed' : 'Mark complete (+15 XP)'}</button></p></div>`;
        $('#learn-back').onclick = drawList;
        const btn = $('#learn-done');
        if (btn && !done) btn.onclick = () => {
          d.subtopicsDone.push(doneKey(st)); addXP(d, 15); saveData(d);
          toast('+15 XP — topic complete!', 'success'); drawReader(topic, st);
        };
      }
      drawList();
    }).catch(() => { zone.innerHTML = errorHTML('lessons'); });
  });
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
  return 'Good question. In the full version the AI tutor answers this properly — this demo build has a small local brain. Try asking about quadratics, cells, essays, break-even, memory, or your revision plan.';
}
function markingFeedback(text) {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const paras = text.trim().split(/\n\s*\n/).filter(Boolean).length;
  const hasEvidence = /["“”']/.test(text) || /\bfor example\b/i.test(text);
  const hasLink = /\b(therefore|this shows|overall|in conclusion|because)\b/i.test(text);
  const score = Math.min(10, 3 + (words > 80 ? 2 : words > 40 ? 1 : 0) + (paras > 1 ? 2 : 0) + (hasEvidence ? 2 : 0) + (hasLink ? 1 : 0));
  return `Demo marking: ${score}/10 · ${words} words · ${paras} paragraph(s).\n` +
    (hasEvidence ? '✓ You used evidence/examples. ' : '✗ Add a short quotation or example as evidence. ') +
    (hasLink ? '✓ You linked points with connectives. ' : '✗ Link back with "this shows…" or "therefore…". ') +
    (words < 60 ? 'Develop each point further — aim for 100+ words.' : 'Good length. Now tighten your opening point.') +
    '\nFull AI marking switches on with the tutor API key.';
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
  main.innerHTML = `
    ${head('AI Tutor', 'Ask, get marked, improve. AI answers are grounded in your subject notes when the AI key is switched on.')}
    <div id="tutor-picker"></div>
    <div class="card mt">
      <div class="chat" id="chat">
        <div class="msg bot"><strong>ReviseAI Tutor:</strong> Hey! Pick your subject above, ask me a question from it, or switch to marking and paste an answer.</div>
      </div>
      <div class="chips pill-glide mt">
        <button class="chip active" id="mode-ask">Ask a question</button>
        <button class="chip" id="mode-mark">Get marked</button>
      </div>
      <form id="tutor-form">
        <label for="t-input" id="t-label">Your question</label>
        <textarea id="t-input" required placeholder="e.g. Explain quadratic equations simply"></textarea>
        <p class="mt"><button class="btn btn-grad" type="submit">Send</button></p>
      </form>
    </div>`;
  ensureData(d);
  let mode = d.prefs.tutorMode === 'mark' ? 'mark' : 'ask', course = null;
  mountCoursePicker($('#tutor-picker'), d, c => { course = c; });
  const setMode = m => {
    mode = m;
    $('#mode-ask').classList.toggle('active', m === 'ask');
    $('#mode-mark').classList.toggle('active', m === 'mark');
    $('#t-label').textContent = m === 'ask' ? 'Your question' : 'Paste your answer to be marked';
    $('#t-input').placeholder = m === 'ask' ? 'e.g. Explain quadratic equations simply' : 'Paste your paragraph or essay answer here…';
  };
  mountUnderline($('#mode-ask').closest('.chips'));
  $('#mode-ask').onclick = () => { setMode('ask'); setPref(d, 'tutorMode', 'ask'); };
  $('#mode-mark').onclick = () => { setMode('mark'); setPref(d, 'tutorMode', 'mark'); };
  setMode(mode);
  function rbChatAtBottom(chat) {
    return chat.scrollHeight - chat.scrollTop - chat.clientHeight < 90;
  }
  function bubble(text, me) {
    const chat = $('#chat');
    const stick = rbChatAtBottom(chat);
    const div = document.createElement('div');
    div.className = 'msg rb-msg-in ' + (me ? 'me' : 'bot');
    div.textContent = text;
    chat.appendChild(div);
    if (stick || me) chat.scrollTop = chat.scrollHeight;
    return div;
  }
  /* Stream the reply in word chunks with a fade, throttled ~50ms */
  function rbStreamReply(el, text) {
    const chat = $('#chat');
    if (reducedMotion()) { el.textContent = text; return; }
    const words = String(text).split(/(\s+)/);
    el.textContent = '';
    let i = 0;
    const step = () => {
      if (!el.isConnected) return;
      const stick = chat && rbChatAtBottom(chat);
      const frag = document.createDocumentFragment();
      for (let n = 0; n < 6 && i < words.length; n++, i++) {
        const s = document.createElement('span');
        s.className = 'rb-word'; s.textContent = words[i];
        frag.appendChild(s);
      }
      el.appendChild(frag);
      if (stick) chat.scrollTop = chat.scrollHeight;
      if (i < words.length) setTimeout(step, 50);
    };
    step();
  }
  $('#tutor-form').onsubmit = async e => {
    e.preventDefault();
    const text = $('#t-input').value.trim();
    if (!text) return;
    bubble(text, true);
    $('#t-input').value = '';
    const thinking = bubble('', false);
    thinking.innerHTML = '<span class="rb-typing" data-effect="TextType" aria-label="Thinking"><i></i><i></i><i></i></span>';
    let reply = null;
    let core = null;
    if (course) { try { core = (await loadCourseData(course)).core; } catch (err) {} }
    const snippets = core
      ? tutorHits(core, text).slice(0, 3).map(h => h.where + ': ' + h.text.slice(0, 1000))
      : [];
    try {
      const r = await fetch('/api/tutor', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode, message: text,
          context: { course: course ? courseLabel(course) : '', snippets } })
      });
      const j = await r.json().catch(() => null);
      if (r.ok && j && j.reply) reply = j.reply;
    } catch (err) { /* local demo / API not configured: fall through */ }
    if (!reply && mode === 'mark') reply = markingFeedback(text);
    if (!reply && course && core) {
      try {
        reply = backendTutorReply(core, course, text) ||
          'I could not find that in your ' + courseLabel(course) + ' notes. Try a keyword from one of these topics: ' +
          core.topics.slice(0, 6).map(t => t.title).join(', ') + '. Full AI answers switch on with the tutor API key.';
      } catch (err) { reply = demoTutorReply(text); }
    }
    if (!reply) reply = demoTutorReply(text);
    rbStreamReply(thinking, reply);
    addXP(d, 2); saveData(d);
  };
}

/* ---------------- quizzes (real subject questions, self-marked) ---------------- */
function viewQuizzes(main, d) {
  let state = null, course = null;
  main.innerHTML = `
    ${head('Quizzes', '10 questions from your subject. Write your answer, reveal the marking points, mark yourself honestly.')}
    <div id="quiz-picker"></div>
    <div id="quiz-zone" class="mt"></div>
    <div class="card mt"><h2>Past scores</h2><div id="score-list"></div></div>`;
  mountCoursePicker($('#quiz-picker'), d, c => { course = c; state = null; draw(); });
  function drawScores() {
    $('#score-list').innerHTML = d.quizScores.length
      ? d.quizScores.slice().reverse().map(s =>
        `<div class="row"><span>${esc(s.date)}${s.subject ? ' · ' + esc(s.subject) : ''}</span>
         <span class="badge ${s.pct >= 70 ? '' : 'amber'}">${s.score}/${s.total} · ${s.pct}%</span></div>`).join('')
      : '<p>No quizzes yet — your scores will show here.</p>';
  }
  function draw() {
    const zone = $('#quiz-zone');
    if (!course) { zone.innerHTML = loadingHTML('subjects'); return; }
    if (!state) {
      const dueQ = dueItems(d, course, 'question');
      zone.innerHTML = `<div class="card center"><h2>${esc(courseLabel(course))} quiz</h2>
        <p>10 questions sampled from ${course.counts.questions} in your subject backend.</p>
        <div id="quiz-topics">${loadingHTML('topics')}</div>
        <p class="mt"><button class="btn btn-grad" id="start-quiz">Start quiz</button>
        ${dueQ.length ? '<button class="btn btn-green" id="start-wrong">Wrong answers (' + dueQ.length + ' due)</button>' : ''}</p>
        <p class="small">Missed questions resurface next session, then after 1, 3 and 7 days. Everything free.</p></div>`;
      let practiseTopic = '';
      try {
        const saved = JSON.parse(localStorage.getItem('reviseai_practise') || 'null');
        if (saved && saved.course === courseKey(course)) practiseTopic = saved.topic || '';
        localStorage.removeItem('reviseai_practise');
      } catch (e) {}
      loadCourseData(course).then(({ core }) => {
        const el = $('#quiz-topics'); if (!el) return;
        ensureData(d);
        const topics = [...new Set(core.questions.map(q => q.topic).filter(Boolean))];
        let chosen = topics.includes(practiseTopic) ? practiseTopic
          : (topics.includes(d.prefs.quizTopic) ? d.prefs.quizTopic : '');
        el.dataset.topic = chosen;
        el.innerHTML = `<label>Topic (questions by topic)</label>
          <div class="chips pill-glide" style="justify-content:center">
            <button type="button" class="chip ${!chosen ? 'active' : ''}" data-qtopic="">All topics</button>
            ${topics.map(t => `<button type="button" class="chip ${t === chosen ? 'active' : ''}" data-qtopic="${esc(t)}">${esc(t)}</button>`).join('')}
          </div>
          ${practiseTopic && !topics.includes(practiseTopic)
            ? '<p class="small mt">Practising: <strong style="color:var(--heading)">' + esc(practiseTopic) + '</strong></p>' : ''}`;
        if (practiseTopic && !topics.includes(practiseTopic)) el.dataset.keyword = practiseTopic;
        el.querySelectorAll('[data-qtopic]').forEach(ch => ch.onclick = () => {
          el.dataset.topic = ch.dataset.qtopic;
          el.querySelectorAll('[data-qtopic]').forEach(x => x.classList.toggle('active', x === ch));
          setPref(d, 'quizTopic', ch.dataset.qtopic);
        });
        mountUnderline(el.querySelector('.chips'));
      }).catch(() => {});
      const startWith = wrongOnly => {
        zone.innerHTML = loadingHTML('questions');
        loadCourseData(course).then(({ core }) => {
          let pool = core.questions;
          if (wrongOnly) {
            const stems = new Set(dueItems(d, course, 'question').map(o => o.text));
            pool = pool.filter(q => stems.has(q.stem.slice(0, 300)));
          } else {
            const topic = ($('#quiz-topics') || {}).dataset ? ($('#quiz-topics').dataset.topic || '') : '';
            const keyword = ($('#quiz-topics') || {}).dataset ? $('#quiz-topics').dataset.keyword : '';
            if (topic) pool = pool.filter(q => q.topic === topic);
            else if (keyword) {
              const words = keyword.toLowerCase().split(/\W+/).filter(w => w.length > 3);
              const matched = pool.filter(q => words.some(w =>
                (q.topic + ' ' + q.stem).toLowerCase().includes(w)));
              if (matched.length >= 3) pool = matched;
            }
          }
          if (!pool.length) { state = null; draw(); return toast('No questions for that topic yet.', 'error'); }
          const rank = q => /recall|short|define|state|name|multiple|mcq/i.test(q.type || '') ? 0 : 1;
          pool = shuffle(pool).sort((a, b) => rank(a) - rank(b));
          state = { questions: pool.slice(0, 10), idx: 0, score: 0, revealed: false, marked: false, feedback: null };
          trackActivity(d, 'quiz', 'Quiz — ' + courseLabel(course) +
            (pool[0] && pool[0].topic ? ' · ' + pool[0].topic : ''), '/app/quizzes', { course: courseKey(course) });
          draw();
        }).catch(() => { zone.innerHTML = errorHTML('questions'); });
      };
      $('#start-quiz').onclick = () => startWith(false);
      const wb = $('#start-wrong');
      if (wb) wb.onclick = () => startWith(true);
      return;
    }
    if (state.idx >= state.questions.length) {
      const pct = Math.round((state.score / state.questions.length) * 100);
      zone.innerHTML = `<div class="card center"><h2>${pct >= 70 ? 'Strong work!' : 'Good effort — keep going'}</h2>
        <div class="rb-demo-score" style="justify-content:center">${rbRingHTML(pct,'Quiz score')}</div>
        <p style="font-size:20px">You scored <strong style="color:var(--heading)"><span data-rb-num="${state.score}">0</span>/${state.questions.length} (<span data-rb-num="${pct}" data-rb-suffix="%">0%</span>)</strong>
        and earned ${state.score * 10} XP.</p>
        <p class="btn-row" style="justify-content:center">
          <button class="btn btn-green" id="retry">New quiz</button>
          <a class="btn btn-ghost" href="/app/learn" data-link>Review lessons</a></p></div>`;
      rbEnhance(zone); zone.querySelectorAll('[data-rb-ring]').forEach(r=>rbSetRing(r,Number(r.dataset.rbRing)||0));
      if (pct >= 70) rbClickSpark(zone.querySelector('.card'));
      $('#retry').onclick = () => { state = null; draw(); };
      return;
    }
    const q = state.questions[state.idx];
    zone.innerHTML = `<div class="card rb-quiz-card ${state.feedback === 'correct' ? 'rb-correct' : state.feedback === 'wrong' ? 'rb-wrong' : ''}">
      <p class="small">Question ${state.idx + 1} of ${state.questions.length}
        ${q.topic ? '· <span class="badge">' + esc(q.topic) + '</span>' : ''}
        ${q.marks ? '· ' + q.marks + ' marks' : ''} · Score ${state.score}</p>
      <div class="bar"><i style="width:${(state.idx / state.questions.length) * 100}%"></i></div>
      <h2 style="margin-top:18px">${esc(q.stem)}</h2>
      ${state.revealed ? `
        <div class="rb-reveal">
        ${state.marked ? (state.feedback === 'correct'
          ? '<p class="rb-feedback rb-feedback-ok"><svg class="rb-check-draw" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5"/></svg> Correct — nice work.</p>'
          : '<p class="rb-feedback rb-feedback-no">Not quite — the marking points below are the ones to lock in.</p>') : ''}
        ${q.markingPoints.length ? `<h3 class="mt">Marking points</h3><ul>${q.markingPoints.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
        ${q.modelAnswer ? `<h3 class="mt">Model answer</h3><p>${esc(q.modelAnswer)}</p>` : ''}</div>
        ${state.marked ? `<p class="btn-row mt sticky-actions"><button class="btn btn-grad" id="next-q">
            ${state.idx === state.questions.length - 1 ? 'See result' : 'Next question'}</button></p>`
          : `<p class="btn-row mt sticky-actions"><button class="btn btn-ghost rb-grade" id="missed">Missed it</button>
            <button class="btn btn-green rb-grade" id="got-it">Got it (+10 XP)</button></p>`}`
      : `<p class="small">Say or write your answer first — then check it against the marking points.</p>
         <p class="btn-row mt sticky-actions"><button class="btn btn-grad" id="reveal">Reveal marking points</button></p>`}
    </div>`;
    const reveal = $('#reveal');
    if (reveal) reveal.onclick = () => { state.revealed = true; draw(); };
    const got = $('#got-it'), missed = $('#missed');
    if (got) got.onclick = () => { state.score++; addXP(d, 10);
      recordOutcome(d, course, 'question', q.stem, q.topic, true); saveData(d); state.marked = true; state.feedback = 'correct'; draw(); };
    if (missed) missed.onclick = () => {
      recordOutcome(d, course, 'question', q.stem, q.topic, false);
      touchStreak(d); saveData(d); state.marked = true; state.feedback = 'wrong'; draw(); };
    const next = $('#next-q');
    if (next) next.onclick = () => {
      state.idx++; state.revealed = false; state.marked = false; state.feedback = null;
      if (state.idx >= state.questions.length) {
        d.quizScores.push({ date: new Date().toISOString().slice(0, 10), score: state.score,
          total: state.questions.length, pct: Math.round((state.score / state.questions.length) * 100),
          subject: courseLabel(course) });
        saveData(d); drawScores();
      }
      draw();
    };
  }
  draw(); drawScores();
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
  return d;
}
const itemId = s => { let h = 5381; s = String(s); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); };
/* Spaced schedule: miss -> resurface next session; then correct answers
   push it out 1 day, 3 days, 7 days, 14 days. */
const SPACED_DAYS = [0, 1, 3, 7, 14];
function recordOutcome(d, course, kind, text, topic, correct) {
  ensureData(d);
  if (!course || !text) return;
  const key = courseKey(course) + '|' + kind + '|' + itemId(text);
  const o = d.outcomes[key] || { course: courseKey(course), courseLabel: courseLabel(course),
    kind, text: String(text).slice(0, 300), topic: topic || '', right: 0, wrong: 0, stage: 0, due: todayStr() };
  if (correct) {
    o.right++;
    o.stage = Math.min(o.stage + 1, SPACED_DAYS.length - 1);
    o.due = todayStr(SPACED_DAYS[o.stage]);
  } else {
    o.wrong++;
    o.stage = 0;
    o.due = todayStr(); // next session
  }
  o.last = todayStr();
  if (topic) o.topic = topic;
  d.outcomes[key] = o;
}
function dueItems(d, course, kind) {
  ensureData(d);
  return Object.values(d.outcomes).filter(o =>
    o.wrong > 0 && o.due <= todayStr() &&
    (!course || o.course === courseKey(course)) &&
    (!kind || o.kind === kind));
}
function memoryStrength(d, course) {
  ensureData(d);
  const items = Object.values(d.outcomes).filter(o => !course || o.course === courseKey(course));
  if (!items.length) return null;
  const score = items.reduce((n, o) => n + (o.stage / (SPACED_DAYS.length - 1)), 0) / items.length;
  return { pct: Math.round(score * 100), seen: items.length,
           due: items.filter(o => o.wrong > 0 && o.due <= todayStr()).length };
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
function viewCoursework(main, d) {
  ensureData(d);
  main.innerHTML = `
    ${head('Coursework Coach', 'Your BTEC assignment criteria, unit by unit — what Pass, Merit and Distinction actually need, and a draft check against them. Free, like everything here.')}
    <div id="cw-picker"></div>
    <div id="cw-zone" class="mt">${loadingHTML('coursework units')}</div>`;
  mountCoursePicker($('#cw-picker'), d, course => {
    const zone = $('#cw-zone');
    if (course.level !== 'BTEC') {
      zone.innerHTML = `<div class="card empty">The Coursework Coach is for BTEC assignments.
        Pick a BTEC subject above — GCSE and A-level coursework guidance lives in Learn.</div>`;
      return;
    }
    zone.innerHTML = loadingHTML(course.subject + ' units');
    Promise.all([
      loadCourseData(course),
      course.criteriaPath ? fetchJSON(course.criteriaPath).catch(() => null)
        : fetchJSON('data/criteria/' + course.slug + '.json').catch(() => null)
    ]).then(([{ core }, criteriaDoc]) => {
      const criteriaUnits = normaliseCriteria(criteriaDoc);
      const internal = (core.units || []).filter(u => /internal/i.test(u.assessment || ''));
      const units = internal.length ? internal : (core.units || []);
      if (!units.length) { zone.innerHTML = errorHTML('units for this subject'); return; }
      let selected = units[0];
      let openAim = 0, trackedUnit = null;
      function critUnit(u) {
        if (!criteriaUnits) return null;
        return criteriaUnits.find(cu => String(cu.number) === String(u.number)) ||
               criteriaUnits.find(cu => cu.title && u.title && cu.title.toLowerCase().includes(u.title.toLowerCase().slice(0, 12))) || null;
      }
      function tickKey(u, code) { return courseKey(course) + '|U' + u.number + '|' + code; }
      function draw() {
        const cu = critUnit(selected);
        const gd = (core.gradeDescriptors || {}).internal_assignment || {};
        zone.innerHTML = `
          <div class="card"><h2>${esc(courseLabel(course))}</h2>${suiteNote(course)}
            <label for="cw-unit">Internal (coursework) unit</label>
            <select id="cw-unit">${units.map(u =>
              `<option value="${esc(u.number)}" ${String(u.number) === String(selected.number) ? 'selected' : ''}>
                Unit ${esc(u.number)}: ${esc(u.title)}</option>`).join('')}</select>
            ${selected.learningAims.length ? `<h3 class="mt">Learning aims</h3>
              <ul>${selected.learningAims.map(a => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
          </div>
          <div class="card mt"><h2>Criteria checklist</h2>
          ${cu ? cu.aims.map((a, ai) => `<div class="accordion ${ai === openAim ? 'open' : ''}">
            <button type="button" class="accordion-head" data-aim="${ai}" aria-expanded="${ai === openAim}">${esc(a.title)}
              <span class="accordion-chev" aria-hidden="true">▾</span></button>
            <div class="accordion-body"><div class="accordion-inner">` + a.criteria.map(c => {
              const ticked = !!d.criteriaTicks[tickKey(selected, c.code)];
              return `<div class="row"><span>
                <input type="checkbox" data-tick="${esc(c.code)}" ${ticked ? 'checked' : ''} style="width:auto;margin-right:9px">
                <span class="badge ${c.grade === 'D' ? '' : c.grade === 'M' ? 'amber' : ''}">${esc(c.code)}</span>
                <strong style="color:var(--heading)">${esc(c.text)}</strong>
                ${c.evidence ? `<br><span class="small">Evidence: ${esc(Array.isArray(c.evidence) ? c.evidence.join('; ') : c.evidence)}</span>` : ''}
                ${c.examiner ? `<br><span class="small">Examiner notes: ${esc(c.examiner)}</span>` : ''}
                ${c.failures ? `<br><span class="small">Common failures: ${esc(Array.isArray(c.failures) ? c.failures.join('; ') : c.failures)}</span>` : ''}
                </span></div>`;
            }).join('') + '</div></div></div>').join('') +
            `<p class="small mt">${flatCriteria(cu).filter(c => d.criteriaTicks[tickKey(selected, c.code)]).length}
              of ${flatCriteria(cu).length} criteria ticked for this unit.</p>`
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
            <textarea id="cw-draft" placeholder="Paste your assignment draft for Unit ${esc(selected.number)} here…"></textarea>
            <p class="mt sticky-actions"><button class="btn btn-grad" id="cw-check">Check my draft</button></p>
            <div id="cw-result" class="mt"></div>
          </div>`;
        zone.querySelectorAll('.accordion-head').forEach(h => h.onclick = () => {
          const acc = h.closest('.accordion');
          const willOpen = !acc.classList.contains('open');
          zone.querySelectorAll('.accordion.open').forEach(x => {
            x.classList.remove('open');
            x.querySelector('.accordion-head').setAttribute('aria-expanded', 'false');
          });
          openAim = willOpen ? Number(h.dataset.aim) : -1;
          if (willOpen) { acc.classList.add('open'); h.setAttribute('aria-expanded', 'true'); }
        });
        if (trackedUnit !== String(selected.number)) {
          trackedUnit = String(selected.number);
          trackActivity(d, 'coursework', 'Coursework — Unit ' + selected.number + ': ' + selected.title +
            ' (' + courseLabel(course) + ')', '/app/coursework', { course: courseKey(course), unit: selected.number });
        }
        $('#cw-unit').onchange = e => {
          selected = units.find(u => String(u.number) === e.target.value) || units[0];
          openAim = 0;
          draw();
        };
        zone.querySelectorAll('[data-tick]').forEach(cb => cb.onchange = () => {
          d.criteriaTicks[tickKey(selected, cb.dataset.tick)] = cb.checked || undefined;
          if (!cb.checked) delete d.criteriaTicks[tickKey(selected, cb.dataset.tick)];
          touchStreak(d); saveData(d); draw();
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
            'For EACH criterion below reply: code, MET or NOT YET, a short quote from the draft as evidence (or "no evidence found"), and one next fix. ' +
            'Finish with the grade the draft currently sits at and the single highest-value fix.\n\n' +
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
            /* Local fallback: keyword coverage per criterion. Honest label. */
            const low = draft.toLowerCase();
            const lines = cu ? flatCriteria(cu).map(c => {
              const words = [...new Set(c.text.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/)
                .filter(w => w.length > 4 && !STOPWORDS.has(w)))];
              const hit = words.filter(w => low.includes(w));
              const covered = words.length && hit.length / words.length >= 0.35;
              return (covered ? '◐ Likely covered: ' : '○ No clear evidence yet: ') + c.code + ' — ' + c.text +
                (hit.length ? ' (found: ' + hit.slice(0, 5).join(', ') + ')' : '');
            }) : ['Detailed criteria for this subject are still being checked — use the grade descriptors above and tick criteria off yourself.'];
            reply = 'Local draft check (AI examiner switches on with the tutor API key — this is keyword coverage, not real marking):\n\n' +
              lines.join('\n') + '\n\nTick each criterion above only when you can point to the evidence in your draft.';
          }
          result.innerHTML = `<div class="card fade-in"><h3>Feedback</h3><p style="white-space:pre-wrap">${esc(reply)}</p></div>`;
          btnDone(checkBtn, 'Checked');
          addXP(d, 5); saveData(d);
        };
      }
      draw();
    }).catch(() => { zone.innerHTML = errorHTML('coursework units'); });
  });
}

/* ---------------- Set-Task Simulator ---------------- */
function viewSetTasks(main, d) {
  ensureData(d);
  main.innerHTML = `
    ${head('⏱️ Set-Task Simulator', 'Practise external set tasks the real way: Part A research and planning, then Part B write-up under the timer.')}
    <div id="st-picker"></div>
    <div id="st-zone" class="mt">${loadingHTML('set tasks')}</div>`;
  let timer = null;
  const stopTimer = () => { if (timer) { clearInterval(timer); timer = null; } };
  mountCoursePicker($('#st-picker'), d, course => {
    stopTimer();
    const zone = $('#st-zone');
    if (course.level !== 'BTEC') {
      zone.innerHTML = `<div class="card empty">Set tasks are a BTEC external assessment.
        Pick a BTEC subject above — for GCSE and A-level, timed practice lives in Quizzes.</div>`;
      return;
    }
    zone.innerHTML = loadingHTML(course.subject + ' set tasks');
    loadCourseData(course).then(({ core }) => {
      const external = (core.units || []).filter(u => /external/i.test(u.assessment || ''));
      const units = external.length ? external : (core.units || []);
      if (!units.length) { zone.innerHTML = errorHTML('units for this subject'); return; }
      /* Featured templates first where they exist. */
      const featured = { business: [2, 6], 'applied-science': [3] }[course.slug] || [];
      units.sort((a, b) => (featured.includes(Number(b.number)) ? 1 : 0) - (featured.includes(Number(a.number)) ? 1 : 0));
      let selected = units[0];
      let phase = 'setup', notes = '', answer = '', secondsLeft = 0;
      function scenarioFor(u) {
        const pool = (core.scenarios || []).filter(s => String(s.unit) === String(u.number));
        return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
      }
      let scenario = scenarioFor(selected);
      function fmt(s) { return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
      function startTimer(mins, onDone) {
        stopTimer();
        secondsLeft = mins * 60;
        const tick = () => {
          const el = $('#st-clock');
          if (el) el.textContent = '⏱️ ' + fmt(Math.max(0, secondsLeft));
          if (secondsLeft <= 0) { stopTimer(); onDone(); return; }
          secondsLeft--;
        };
        tick();
        timer = setInterval(tick, 1000);
      }
      function draw() {
        if (phase === 'setup') {
          zone.innerHTML = `<div class="card"><h2>${esc(courseLabel(course))}</h2>${suiteNote(course)}
            <label for="st-unit">External unit</label>
            <select id="st-unit">${units.map(u =>
              `<option value="${esc(u.number)}" ${String(u.number) === String(selected.number) ? 'selected' : ''}>
                Unit ${esc(u.number)}: ${esc(u.title)}${featured.includes(Number(u.number)) ? ' ★' : ''}</option>`).join('')}</select>
            ${selected.examTechnique ? `<p class="small mt">${esc(selected.examTechnique.split('\n').slice(0, 3).join(' '))}</p>` : ''}
            <p class="small mt">Practice timings (shorter than the real supervised session — build up):
              Part A planning, then Part B write-up with your Part A notes visible, like the real task.</p>
            <label for="st-mins">Part A / Part B minutes</label>
            <select id="st-mins"><option value="10,20">10 / 20 (quick)</option>
              <option value="20,40" selected>20 / 40 (standard practice)</option>
              <option value="30,60">30 / 60 (stretch)</option></select>
            <p class="mt"><button class="btn btn-grad" id="st-start">Start Part A</button></p></div>`;
          $('#st-unit').onchange = e => {
            selected = units.find(u => String(u.number) === e.target.value) || units[0];
            scenario = scenarioFor(selected); draw();
          };
          $('#st-start').onclick = () => {
            const [a, b] = $('#st-mins').value.split(',').map(Number);
            phase = 'partA'; notes = ''; answer = '';
            draw();
            startTimer(a, () => { phase = 'partB'; draw(); startTimer(b, () => { phase = 'mark'; draw(); }); });
            zone.dataset.partB = b;
          };
          return;
        }
        if (phase === 'partA') {
          zone.innerHTML = `<div class="card"><h2>Part A — research &amp; planning</h2>
            <p class="small">Unit ${esc(selected.number)}: ${esc(selected.title)} · <strong id="st-clock" style="color:var(--heading)"></strong></p>
            ${scenario ? `<h3 class="mt">${esc(scenario.title)}</h3><p>${esc(scenario.scenario)}</p>`
              : `<p>Plan for a set task on: ${selected.learningAims.map(esc).join('; ')}</p>`}
            <label for="st-notes">Your research notes &amp; plan (visible in Part B)</label>
            <textarea id="st-notes" style="min-height:180px" placeholder="Key findings, structure, figures, decisions…">${esc(notes)}</textarea>
            <p class="btn-row mt"><button class="btn btn-grad" id="st-to-b">Finish Part A → start Part B</button></p></div>`;
          $('#st-notes').oninput = e => { notes = e.target.value; };
          $('#st-to-b').onclick = () => {
            phase = 'partB'; draw();
            startTimer(Number(zone.dataset.partB || 40), () => { phase = 'mark'; draw(); });
          };
          return;
        }
        if (phase === 'partB') {
          zone.innerHTML = `<div class="card"><h2>Part B — write-up</h2>
            <p class="small">Unit ${esc(selected.number)}: ${esc(selected.title)} · <strong id="st-clock" style="color:var(--heading)"></strong></p>
            ${scenario ? `<p><strong style="color:var(--heading)">${esc(scenario.title)}:</strong> ${esc(scenario.scenario)}</p>` : ''}
            <details><summary><strong style="color:var(--heading)">Your Part A notes</strong></summary>
              <p style="white-space:pre-wrap">${esc(notes || '(no notes)')}</p></details>
            <label for="st-answer">Your write-up</label>
            <textarea id="st-answer" style="min-height:260px" placeholder="Write your rationale / report / plan here, using your Part A research…">${esc(answer)}</textarea>
            <p class="btn-row mt"><button class="btn btn-grad" id="st-finish">Finish &amp; self-mark</button></p></div>`;
          $('#st-answer').oninput = e => { answer = e.target.value; };
          $('#st-finish').onclick = () => { stopTimer(); phase = 'mark'; draw(); };
          return;
        }
        /* self-mark */
        const gd = core.gradeDescriptors || {};
        const setTask = gd.external_set_task || gd.set_task || gd.externally_set_task || {};
        const qs = (core.questions || []).filter(q =>
          q.topic && String(q.topic).toLowerCase().includes('unit ' + selected.number)).slice(0, 6);
        zone.innerHTML = `<div class="card"><h2>Self-mark — Unit ${esc(selected.number)}</h2>
          <p class="small">Your write-up: ${answer.trim().split(/\s+/).filter(Boolean).length} words.
            Mark honestly against the grade descriptors:</p>
          ${Object.entries(setTask).map(([g, t]) => `<div class="row"><span>
            <span class="badge ${g === 'Distinction' ? '' : g === 'Merit' ? 'amber' : ''}">${esc(g)}</span>
            <span class="small">${esc(typeof t === 'string' ? t : JSON.stringify(t))}</span></span></div>`).join('')}
          ${qs.length ? `<h3 class="mt">Marking points to check against</h3>` + qs.map(q =>
            `<p><strong style="color:var(--heading)">${esc(q.stem)}</strong></p>
             <ul>${q.markingPoints.map(m => `<li>${esc(m)}</li>`).join('')}</ul>`).join('') : ''}
          <details><summary><strong style="color:var(--heading)">Your write-up</strong></summary>
            <p style="white-space:pre-wrap">${esc(answer)}</p></details>
          <p class="btn-row mt">
            <button class="btn btn-ghost" id="st-weak">Below Pass — practise more</button>
            <button class="btn btn-green" id="st-pass">Pass or above (+20 XP)</button>
            <button class="btn btn-ghost" id="st-again">Run it again</button></p></div>`;
        const finish = ok => {
          recordOutcome(d, course, 'set-task', 'Unit ' + selected.number + ' set task: ' + selected.title,
            'Unit ' + selected.number + ': ' + selected.title, ok);
          if (ok) addXP(d, 20); else touchStreak(d);
          saveData(d);
          toast(ok ? '+20 XP — set task complete. ⏱️' : 'Logged — it will resurface in Wrong Answers.', 'success');
          phase = 'setup'; draw();
        };
        $('#st-pass').onclick = () => finish(true);
        $('#st-weak').onclick = () => finish(false);
        $('#st-again').onclick = () => { phase = 'setup'; draw(); };
      }
      draw();
    }).catch(() => { zone.innerHTML = errorHTML('set tasks'); });
  });
}

/* ---------------- readiness by unit (dashboard) ---------------- */
function readinessRows(d, course, core) {
  ensureData(d);
  const outcomes = Object.values(d.outcomes).filter(o => o.course === courseKey(course));
  return core.topics.map(t => {
    const subTotal = t.subtopics.length;
    const subDone = t.subtopics.filter(st =>
      d.subtopicsDone.includes(course.level + ':' + course.slug + ':' + st.title)).length;
    const rel = outcomes.filter(o => o.topic && (
      o.topic.toLowerCase().includes(t.title.toLowerCase().slice(0, 14)) ||
      t.title.toLowerCase().includes(String(o.topic).toLowerCase().slice(0, 14))));
    const attempts = rel.reduce((n, o) => n + o.right + o.wrong, 0);
    const accuracy = attempts ? rel.reduce((n, o) => n + o.right, 0) / attempts : null;
    const ticked = Object.keys(d.criteriaTicks).filter(k =>
      k.startsWith(courseKey(course) + '|') &&
      t.title.toLowerCase().includes('unit ' + (k.split('|')[1] || '').replace('U', ''))).length;
    let pct = null;
    const parts = [];
    if (accuracy !== null) parts.push(accuracy);
    if (subTotal) parts.push(subDone / subTotal);
    if (ticked) parts.push(Math.min(1, ticked / 8));
    if (parts.length && (attempts || subDone || ticked)) {
      pct = Math.round(parts.reduce((a, b) => a + b, 0) / parts.length * 100);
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
    ['Exam board', o.boardLabel || o.board], ['Target grade', o.targetGrade],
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
    examWindow: prev.examWindow || '', hearAbout: prev.hearAbout || ''
  };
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
    s.push('subjects', 'target', 'daily', 'exam', 'hear');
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
    if (key === 'target') return !!ans.targetGrade;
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
    target: ['What grade are you aiming for?', 'Aim high — we\'ll build your revision around it.'],
    daily: ['How much revision per day?', 'Little and often beats one big cram.'],
    exam: ['When are your exams?', 'So your plan counts down to the real thing.'],
    hear: ['How did you hear about us?', 'Last one — this helps us reach more students.']
  };
  function selectedValue(key) {
    if (key === 'daily') return ans.dailyGoalMins ? ans.dailyGoalMins + ' minutes' : '';
    return ans[{ purpose: 'purpose', year: 'year', target: 'targetGrade',
      exam: 'examWindow', hear: 'hearAbout' }[key]] || '';
  }
  function setValue(key, val) {
    if (key === 'purpose' && val !== ans.purpose) {
      ans.purpose = val; ans.year = ''; ans.board = ''; ans.boardLabel = '';
      ans.subjects = []; ans.subjectLabels = []; ans.targetGrade = '';
      if (val === 'BTEC') { ans.board = 'pearson-btec'; ans.boardLabel = 'Pearson BTEC'; }
    }
    else if (key === 'year') ans.year = val;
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
      targetGrade: ans.targetGrade, dailyGoalMins: ans.dailyGoalMins,
      examWindow: ans.examWindow || null, hearAbout: ans.hearAbout || null,
      completedAt: new Date().toISOString()
    };
    d.courses = ans.subjects.map(k => {
      const p = k.split('|'); return { level: p[0], board: p[1], slug: p[2] };
    });
    if (parts) d.course = { level: parts[0], board: parts[1], slug: parts[2] };
    saveData(d);
    toast('You\'re all set' + (u ? ', ' + u.name.split(' ')[0] : '') +
      '! Your subjects are ready — everything is free.', 'success');
    go('/app');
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
