// Suivi de la fréquentation de NRJMind : outil maison, sans service tiers. Deux niveaux :
// - par défaut : totaux anonymes, sans cookie ;
// - si le visiteur accepte le cookie : visite détaillée, reconnue au retour.
// Jamais ce qui est écrit dans les formulaires. « Ne pas me pister » coupe tout.
(() => {
  const ENDPOINT = 'https://depot.energymind.io/mesure';
  const HOSTS = ['energymind.io', 'www.energymind.io'];
  const COOKIE = 'nrj_visiteur';
  const COOKIE_DAYS = 395;          // 13 mois
  const CHOICE_MS = 182 * 864e5;    // on ne repose pas la question avant 6 mois

  // ─── CHOIX DU VISITEUR : 'oui' (cookie), 'refus' (totaux anonymes), 'non' (aucune mesure), '' (pas encore choisi) ───
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch (_) { return false; } }
  };
  const signal = !!(navigator.globalPrivacyControl || navigator.doNotTrack === '1');
  const readChoice = () => {
    const [value, at] = (store.get('mesure') || '').split(':');
    if (value === 'non') return 'non';
    return (value === 'oui' || value === 'refus') && Date.now() - Number(at) < CHOICE_MS ? value : '';
  };
  let choice = readChoice();

  const secure = location.protocol === 'https:' ? '; Secure' : '';
  const readId = () => (document.cookie.match(new RegExp(`(?:^|; )${COOKIE}=([a-f0-9]{32})`)) || [])[1] || '';
  const dropId = () => { document.cookie = `${COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`; };
  const makeId = () => {
    const id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    document.cookie = `${COOKIE}=${id}; Path=/; Max-Age=${COOKIE_DAYS * 86400}; SameSite=Lax${secure}`;
    return readId();                // vide si le navigateur bloque les cookies
  };
  if (signal || choice !== 'oui') dropId();
  let id = !signal && choice === 'oui' ? readId() || makeId() : '';

  const active = () => !signal && choice !== 'non' && HOSTS.includes(location.hostname) && !!navigator.sendBeacon;
  const p = location.pathname;
  const send = (t, data) => { if (active()) navigator.sendBeacon(ENDPOINT, JSON.stringify({ t, p, ...(id ? { id } : {}), ...data })); };

  // ─── ORIGINE DE LA VISITE ───
  const q = new URLSearchParams(location.search);
  const tag = (k) => (q.get(k) || '').slice(0, 60) || undefined;
  let ref = '';
  try { const r = new URL(document.referrer); ref = r.origin + r.pathname; } catch (_) {}   // sans les paramètres de l'adresse
  const context = () => ({
    r: ref, w: innerWidth, l: navigator.language, e: `${screen.width}x${screen.height}`,
    u: { s: tag('utm_source'), m: tag('utm_medium'), c: tag('utm_campaign'), n: tag('utm_content'), k: tag('utm_term') },
    ad: ['gclid', 'gbraid', 'wbraid', 'msclkid', 'li_fat_id'].some((k) => q.has(k)) || undefined
  });

  function choose(value) {
    if (value === 'oui') {
      choice = 'oui'; store.set('mesure', `oui:${Date.now()}`);
      id = readId() || makeId();
      send('accord', context());
    } else {
      const first = choice !== value;
      if (value === 'refus' && first) { id = ''; send('refus'); }
      choice = value; id = '';
      store.set('mesure', value === 'non' ? 'non' : `refus:${Date.now()}`);
      dropId();
    }
    closeBanner();
    paint();
  }

  // ─── BANDEAU ───
  let banner = null;
  function closeBanner() { if (banner) { banner.remove(); banner = null; } }
  function openBanner() {
    banner = document.createElement('div');
    banner.className = 'cookie-bar';
    banner.setAttribute('role', 'region');
    banner.setAttribute('aria-label', 'Choix du cookie de mesure');
    banner.innerHTML = `<p><strong>Un cookie pour nous aider ?</strong> Il nous permet de voir comment vous parcourez le site et de vous reconnaître à votre retour. Rien n'est partagé avec un tiers. Sans votre accord, nous comptons seulement des totaux anonymes. <a href="confidentialite.html#mesure">En savoir plus</a></p>
      <div class="cookie-actions"><button type="button" class="btn-ghost" data-choix="refus">Refuser</button><button type="button" class="btn-ghost" data-choix="oui">Accepter</button></div>`;
    banner.addEventListener('click', (e) => { const b = e.target.closest('[data-choix]'); if (b) choose(b.dataset.choix); });
    document.body.appendChild(banner);
  }

  // ─── RÉGLAGES SUR LA PAGE CONFIDENTIALITÉ ───
  const panel = document.getElementById('mesureReglages');
  function paint(message) {
    if (!panel) return;
    panel.hidden = false;
    document.getElementById('mesureEtat').textContent = message || (signal ? 'Votre navigateur demande à ne pas être suivi : rien n\'est mesuré.'
      : { oui: 'Vous avez accepté le cookie : vos visites sont détaillées.', refus: 'Vous avez refusé le cookie : vous êtes compté dans des totaux anonymes.', non: 'Aucune mesure n\'est faite depuis ce navigateur.' }[choice]
        || 'Vous n\'avez pas encore choisi : vous êtes compté dans des totaux anonymes.');
    panel.querySelectorAll('[data-choix]').forEach((b) => { b.hidden = signal; b.setAttribute('aria-pressed', String(b.dataset.choix === choice)); });
    panel.querySelector('[data-effacer]').hidden = signal || !id;
  }
  if (panel) panel.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.choix) choose(b.dataset.choix);
    else { send('oubli'); choose('refus'); paint('Vos visites détaillées ont été effacées et le cookie supprimé.'); }
  });
  paint();

  if (!HOSTS.includes(location.hostname) || signal || choice === 'non') return;
  if (!choice) openBanner();

  // ─── PAGE VUE ET ACTIONS ───
  send('vue', context());
  window.mesure = (n) => send('action', { n });

  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('a, button');
    if (!el || el.closest('.cookie-bar, #mesureReglages, #fileList, #stepper')) return;
    if (el.matches('a[href^="mailto:"]')) window.mesure('clic_email');
    const name = (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim();
    if (name && !name.includes('@')) send('clic', { n: name.slice(0, 60) });
  });

  // Nom des champs de formulaire remplis (jamais leur contenu) : montre où les visiteurs abandonnent
  const seen = new Set();
  document.addEventListener('change', (e) => {
    const f = e.target.closest && e.target.closest('form'), n = e.target.name || e.target.id;
    if (!f || !n || seen.has(n)) return;
    seen.add(n);
    send('champ', { n });
  });
  const contact = document.getElementById('contactForm');
  if (contact) contact.addEventListener('input', () => window.mesure('contact_debut'), { once: true });

  // ─── TEMPS PASSÉ SUR CHAQUE SECTION : celle qui est au milieu de l'écran ───
  const read = {};
  let section = '', sectionSince = 0;
  const switchTo = (name) => {
    if (section && sectionSince) read[section] = (read[section] || 0) + (Date.now() - sectionSince) / 1000;
    section = name;
    sectionSince = document.visibilityState === 'visible' ? Date.now() : 0;
  };
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) switchTo(e.target.id); else if (section === e.target.id) switchTo('');
    }), { rootMargin: '-50% 0px -49% 0px' });
    document.querySelectorAll('main section[id]').forEach((s) => io.observe(s));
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
    depth = Math.max(depth, Math.min(100, Math.round((scrollY + innerHeight) / document.documentElement.scrollHeight * 100)));
  };
  addEventListener('scroll', measureDepth, { passive: true });
  const leave = () => {
    if (!since) return;
    measureDepth();
    const here = section;
    switchTo(here);
    const data = { s: (Date.now() - since) / 1000, d: depth - sentDepth, z: { ...read } };
    if (!vitalsSent) { data.v = v; vitalsSent = true; }
    Object.keys(read).forEach((k) => delete read[k]);
    since = 0; sectionSince = 0; sentDepth = depth;
    send('fin', data);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') leave(); else { since = Date.now(); if (section) sectionSince = since; }
  });
  addEventListener('pagehide', leave);
  addEventListener('pageshow', (e) => { if (e.persisted) { since = Date.now(); if (section) sectionSince = since; send('vue', context()); } });

  // ─── ERREURS DU SITE : 3 au plus par page ───
  let errors = 0;
  addEventListener('error', (e) => { if (e.message && errors++ < 3) send('erreur', { m: String(e.message).slice(0, 80) }); });
})();
