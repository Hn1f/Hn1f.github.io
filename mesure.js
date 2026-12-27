// Mesure d'audience de NRJMind : sans cookie, sans service tiers, sans donnée personnelle conservée.
// Envoie au serveur de NRJMind la page vue, sa provenance, le temps passé et les étapes des formulaires.
// Jamais le contenu des formulaires. Respecte « Ne pas me pister » et le refus donné sur la page Confidentialité.
(() => {
  const ENDPOINT = 'https://depot.energymind.io/mesure';
  const HOSTS = ['energymind.io', 'www.energymind.io'];

  let refused = false;
  try { refused = localStorage.getItem('mesure') === 'non'; } catch (_) {}
  const signal = navigator.globalPrivacyControl || navigator.doNotTrack === '1';

  // Bouton de refus de la page Confidentialité
  const btn = document.getElementById('mesureBtn');
  if (btn) {
    const state = document.getElementById('mesureEtat');
    const paint = () => {
      btn.hidden = !!signal;
      btn.textContent = refused ? 'Accepter à nouveau la mesure' : 'Refuser la mesure';
      state.textContent = signal ? 'Votre navigateur demande à ne pas être suivi : vos visites ne sont pas mesurées.'
        : refused ? 'Vos visites depuis ce navigateur ne sont pas mesurées.' : 'Vos visites sont comptées de façon anonyme.';
    };
    btn.addEventListener('click', () => {
      try {
        if (refused) localStorage.removeItem('mesure'); else localStorage.setItem('mesure', 'non');
        refused = !refused;
        paint();
      } catch (_) { state.textContent = 'Votre navigateur bloque l\'enregistrement de ce choix.'; }
    });
    paint();
  }

  if (signal || refused || !HOSTS.includes(location.hostname) || !navigator.sendBeacon) return;

  const p = location.pathname;
  const send = (t, data) => { if (!refused) navigator.sendBeacon(ENDPOINT, JSON.stringify({ t, p, ...data })); };

  // ─── PAGE VUE ───
  const q = new URLSearchParams(location.search);
  let ref = '';
  try { ref = new URL(document.referrer).hostname; } catch (_) {}
  const u = {};
  if (q.get('utm_source')) u.s = q.get('utm_source').slice(0, 60);
  if (q.get('utm_campaign')) u.c = q.get('utm_campaign').slice(0, 60);
  send('vue', { r: ref, u, w: innerWidth, l: navigator.language });

  // ─── ACTIONS (appelées par les formulaires) ───
  window.mesure = (n) => send('action', { n });
  document.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('a[href^="mailto:"]')) window.mesure('clic_email');
  });

  // ─── SECTIONS LUES : au moins 2 secondes au milieu de l'écran ───
  if ('IntersectionObserver' in window) {
    const timers = new Map();
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      clearTimeout(timers.get(e.target));
      if (e.isIntersecting) timers.set(e.target, setTimeout(() => { send('section', { n: e.target.id }); io.unobserve(e.target); }, 2000));
    }), { rootMargin: '-45% 0px -45% 0px' });
    if (document.getElementById('contactForm')) document.querySelectorAll('main section[id]').forEach((s) => io.observe(s));
  }

  // ─── VITESSE D'AFFICHAGE ───
  const v = {};
  const watch = (type, fn, opts) => { try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...opts }); } catch (_) {} };
  watch('largest-contentful-paint', (e) => { v.lcp = e.startTime; });
  if (window.PerformanceObserver && (PerformanceObserver.supportedEntryTypes || []).includes('layout-shift')) v.cls = 0;
  watch('layout-shift', (e) => { if (!e.hadRecentInput) v.cls += e.value; });
  watch('event', (e) => { if (e.interactionId) v.inp = Math.max(v.inp || 0, e.duration); }, { durationThreshold: 40 });
  const nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
  if (nav && nav.responseStart > 0) v.ttfb = nav.responseStart;

  // ─── TEMPS VISIBLE ET DÉFILEMENT, envoyés quand la page passe à l'arrière-plan ───
  let since = document.visibilityState === 'visible' ? Date.now() : 0;
  let depth = 0, sentDepth = 0, vitalsSent = false;
  const measureDepth = () => {
    const h = document.documentElement.scrollHeight;
    depth = Math.max(depth, Math.min(100, Math.round((scrollY + innerHeight) / h * 100)));
  };
  addEventListener('scroll', measureDepth, { passive: true });
  const leave = () => {
    if (!since) return;
    measureDepth();
    const data = { s: (Date.now() - since) / 1000, d: depth - sentDepth };
    if (!vitalsSent) { data.v = v; vitalsSent = true; }
    since = 0; sentDepth = depth;
    send('fin', data);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') leave(); else since = Date.now();
  });
  addEventListener('pagehide', leave);

  // ─── ERREURS DU SITE : 3 au plus par page ───
  let errors = 0;
  addEventListener('error', (e) => { if (e.message && errors++ < 3) send('erreur', { m: String(e.message).slice(0, 80) }); });
})();
