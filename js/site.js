/* ==========================================================================
   jen-chung.com — site behaviour: theme toggle, mobile menu, konbini hero bridge
   ========================================================================== */
(() => {
  'use strict';

  // iOS Safari only shows :active (the pressed state on text buttons) when the page listens for touches
  document.addEventListener('touchstart', () => {}, { passive: true });

  /* ✏️ Settings ------------------------------------------------------------------- */
  // How the hero fits the screen:
  // 'crop'  = full width; on shorter screens the konbini gets shorter (crops sky/pavement)
  //           so the intro, konbini and helper line all fit above the fold.
  // 'width' = full width at full height (the helper line may sit below the fold).
  // 'scale' = everything shrinks to fit (narrower than the rest of the page).
  const HERO_FIT = 'crop';
  const HERO_FLOOR = 770;        // ✏️ laptop/desktop windows shorter than this keep the konbini laid out as at this height; the bottom just runs below the fold
  const SHORT_SCREEN = 500;      // windows shorter than this (phones held sideways): hero isn't fit to the screen
  const REVEAL_FIRST_MS = 150;   // first card's delay once its row scrolls into view
  const REVEAL_STEP_MS = 500;    // then each next card, in reading order
  const ARCHIVE_IMAGE_MS = 6000;  // ✏️ archive: how long an image item (Venmo) shows before the next item
  // (how long each card's own animation takes is --reveal-dur in css/site.css)
  const root = document.documentElement;
  const hero = document.getElementById('hero');
  const theme = () => (root.dataset.theme === 'light' ? 'light' : 'dark');
  // ✏️ Resume: the nav's Resume link opens the PDF that matches the theme the visitor is in.
  //    Paste each Google Drive share link here (Share → Anyone with the link → Copy link).
  const RESUME = {
    light: 'https://drive.google.com/file/d/16e9hlULQv1EsJTbdrSwxLfKvE3G4rNsr/view?usp=sharing',
    dark:  'https://drive.google.com/file/d/1K565U7Kp2kzUlFjtP8cKXy8YQYcjrSGX/view?usp=sharing',
  };

  /* ---- Light / dark ---------------------------------------------------------- */
  const toggle = document.getElementById('theme-toggle');
  const themeColor = document.querySelector('meta[name="theme-color"]');
  function renderTheme() {
    const dark = theme() === 'dark';
    toggle.setAttribute('aria-pressed', String(dark));
    themeColor.setAttribute('content', dark ? '#121212' : '#fcf9ef');
    document.querySelectorAll('a[data-resume]').forEach((a) => { a.href = RESUME[theme()]; });
    // Favicon: the cream one in light mode, the dark one in dark mode (browsers that support SVG favicons)
    const icon = document.querySelector('link[data-favicon]');
    if (icon) icon.href = icon.getAttribute('href').replace(/favicon-(light|dark)\.svg/, `favicon-${theme()}.svg`);
  }
  toggle.addEventListener('click', () => {
    root.dataset.theme = theme() === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('jc-theme', theme()); } catch (e) {}   // remembered on this device
    renderTheme();
    tellHero({ type: 'konbini:theme', theme: theme() });
  });
  renderTheme();

  /* ---- Mobile menu ------------------------------------------------------------ */
  const nav = document.querySelector('.nav');
  const menuBtn = document.getElementById('menu-btn');
  const phone = matchMedia('(max-width: 759px)');
  // Everything outside the nav: made inert while the full-page phone menu is open, so Tab stays in the menu
  const behindMenu = [...document.body.children].filter((el) => el !== nav && !['SCRIPT', 'TEMPLATE'].includes(el.tagName));
  const setMenu = (open) => {
    nav.classList.toggle('is-open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    root.classList.toggle('menu-locked', open && phone.matches);   // full-page menu: the page doesn't scroll behind it
    behindMenu.forEach((el) => { el.inert = open && phone.matches; });
    if (!open) setWork(false);
  };
  menuBtn.addEventListener('click', () => {
    const open = !nav.classList.contains('is-open');
    setMenu(open);
    // the menu's links come before the ☰ button, so move focus into the menu (they'd be skipped otherwise)
    if (open) document.querySelector('#nav-menu a, #nav-menu button')?.focus({ preventScroll: true });
  });
  phone.addEventListener('change', () => setMenu(false));

  /* ---- Work menu: a dropdown on desktop (hover or click), expands in place on phones ---- */
  const WORK_CLOSE_MS = 200;   // ✏️ grace time to move the pointer from Work down into the menu
  const work = nav.querySelector('.nav-work');
  const workBtn = work.querySelector('.nav-work-btn');
  const hoverable = matchMedia('(min-width: 760px) and (hover: hover)');
  let workPinned = false, workTimer = 0;   // pinned = opened with a click, so it stays open after the pointer leaves
  function setWork(open) {
    clearTimeout(workTimer);
    if (!open) workPinned = false;
    work.classList.toggle('is-open', open);
    workBtn.setAttribute('aria-expanded', String(open));
  }
  const workOpen = () => work.classList.contains('is-open');
  workBtn.addEventListener('click', () => {
    if (!workOpen()) { setWork(true); workPinned = true; }
    else if (workPinned || !hoverable.matches) setWork(false);
    else workPinned = true;   // already open from hovering: a click keeps it open
  });
  work.addEventListener('mouseenter', () => { if (hoverable.matches) setWork(true); });
  work.addEventListener('mouseleave', () => {
    if (hoverable.matches && !workPinned) workTimer = setTimeout(() => setWork(false), WORK_CLOSE_MS);
  });
  work.addEventListener('focusout', (e) => { if (!phone.matches && !work.contains(e.relatedTarget)) setWork(false); });

  document.getElementById('nav-menu').addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (nav.classList.contains('is-open')) { setMenu(false); menuBtn.focus(); }
    else if (workOpen()) { setWork(false); workBtn.focus(); }
  });
  document.addEventListener('click', (e) => {
    if (nav.classList.contains('is-open') && !nav.contains(e.target)) setMenu(false);
    if (workOpen() && !phone.matches && !work.contains(e.target)) setWork(false);   // phones: Work stays expanded until the menu closes
  });

  /* ---- Card entrance ------------------------------------------------------------ */
  // Each card reveals once, when a fifth of it is on screen — whether visitors scroll,
  // click Work in the nav, or click the ↓ in the konbini. Cards always come in reading
  // order (row 1 left, row 1 right, row 2 left…), one step apart, even if several
  // scroll into view at once.
  if (root.classList.contains('reveal-ready')) {
    const nextStart = new Map();   // per grid: when the next card may start
    const io = new IntersectionObserver((entries) => {
      entries.filter((e) => e.isIntersecting)
        .sort((a, b) => (a.target.compareDocumentPosition(b.target) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
        .forEach((e) => {
          const card = e.target, grid = card.parentElement, now = performance.now();
          const start = Math.max(now + REVEAL_FIRST_MS, nextStart.get(grid) || 0);
          nextStart.set(grid, start + REVEAL_STEP_MS);
          // anything before this card that scrolled past too fast to be seen is simply shown
          for (let c = card.previousElementSibling; c; c = c.previousElementSibling) {
            if (c.classList.contains('reveal') && !c.classList.contains('is-in')) { c.classList.add('is-in'); io.unobserve(c); }
          }
          card.style.setProperty('--reveal-delay', `${Math.round(start - now)}ms`);
          card.classList.add('is-in');
          io.unobserve(card);
        });
    }, { threshold: 0.2 });
    document.querySelectorAll('.reveal').forEach((el) => io.observe(el));
  }

  /* ---- Archive: receipt + player ------------------------------------------------- */
  // The selected receipt item plays beside the receipt. Each video plays once, then the next item is
  // picked (an image item, like Venmo, shows for ARCHIVE_IMAGE_MS), round and round. Clicking an item
  // jumps to it and plays it from the start. It only plays while the player is on screen, and the
  // button on the video pauses / resumes it. Clicking the video, or the expand button, plays it full
  // screen, looping until full screen is left (an image item, like Venmo, opens its case study instead). Videos load only once
  // they're about to play. With reduced motion nothing plays by itself: the still shows and the
  // button plays it, once.
  // Narrow screens: the receipt stands alone, each row with its (year) and "View -->". Tapping one slides up
  // a sheet (a dialog) with the player, its title, and previous / next arrows like the case-study pager.
  // There each video plays once and stops on its last frame (no moving on by itself, no full screen); a bar
  // under it plays / pauses / replays and scrubs, tapping the video does the same as its button, and a swipe
  // left / right goes to the next / previous item.
  // Close it with ✕, the backdrop, Escape or a swipe down.
  const archive = document.getElementById('archive');
  if (archive && archive.querySelector('.archive-player')) {
    const items = [...archive.querySelectorAll('.rc-item')];
    const player = archive.querySelector('.archive-player');
    const home = player.parentElement;                      // its place beside the receipt
    const screen = player.querySelector('.archive-screen');
    const video = screen.querySelector('.archive-video');
    const shot = screen.querySelector('.archive-shot');
    const toggle = screen.querySelector('.archive-toggle');
    const expand = screen.querySelector('.archive-expand');
    const desc = player.querySelector('.archive-desc');
    const link = player.querySelector('.archive-link');
    const bar = document.createElement('div');              // phones only (css): play / pause, scrub, time
    bar.className = 'archive-controls';
    bar.innerHTML = `<button class="ac-play" type="button" aria-label="Pause video">${toggle.innerHTML}<svg class="i-replay" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 8.9M4.5 4.5v4.4h4.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <div class="ac-scrub" role="slider" tabindex="0" aria-label="Video position" aria-valuemin="0"></div>
      <span class="ac-time" aria-hidden="true">0:00 / 0:00</span>`;
    screen.after(bar);
    const barPlay = bar.querySelector('.ac-play'), scrub = bar.querySelector('.ac-scrub'), time = bar.querySelector('.ac-time');
    const narrow = matchMedia('(max-width: 899px)');
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let current = -1, seen = false, near = false, paused = still.matches, timer = 0, open = false, iosFull = false;
    const autoNext = () => !still.matches && !narrow.matches;   // phones: no moving on by itself
    const onScreen = () => (narrow.matches ? open : seen);
    const title = (it) => it.dataset.title;
    // the pager's short name: data-short if the item has one, else the title without its "Cube: " / "Venmo: "
    const short = (it) => it.dataset.short || title(it).replace(/^[^:]+: /, '');
    const num = (it) => it.querySelector('.rc-num').textContent;
    const arrow = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const LEFT = 'M6.75 15.75 3 12m0 0 3.75-3.75M3 12h18', RIGHT = 'M17.25 8.25 21 12m0 0-3.75 3.75M21 12H3';

    // Phone rows (Figma 12846:7088): "01 Cube: Bkgrd tasks (2026)   View -->". The short name (data-short),
    // the (year) and "View -->" are added here and only show on phones; desktop keeps the year column.
    const span = (cls, text) => Object.assign(document.createElement('span'), { className: cls, textContent: text });
    items.forEach((it) => {
      const t = it.querySelector('.rc-title');
      it.dataset.title = t.textContent;
      if (it.dataset.short) {
        const full = t.textContent.replace(/^[^:]+: /, '');
        const shortName = span('rc-short', it.dataset.short);
        shortName.setAttribute('aria-hidden', 'true');
        t.replaceChildren(t.textContent.slice(0, -full.length), span('rc-full', full), shortName);
      }
      const line = span('rc-line', '');
      t.replaceWith(line);
      line.append(t, ' ', span('rc-yr', `(${it.querySelector('.rc-year').textContent})`));
      const view = span('rc-view', 'View -->');
      view.setAttribute('aria-hidden', 'true');
      it.querySelector('.rc-year').after(view);
    });

    // the sheet (narrow screens)
    const backdrop = Object.assign(document.createElement('div'), { className: 'archive-sheet-backdrop' });
    const sheet = Object.assign(document.createElement('div'), { className: 'archive-sheet' });
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-labelledby', 'archive-sheet-title');
    sheet.innerHTML = `<div class="sheet-grip"></div>
      <div class="sheet-head"><h3 class="sheet-title" id="archive-sheet-title"></h3>
        <button class="sheet-close" type="button" aria-label="Close">${arrow('M6 18 18 6M6 6l12 12')}</button></div>
      <div class="sheet-body"></div>
      <nav class="sheet-pager" aria-label="More from the Archive">
        <button class="sheet-prev" type="button"><span class="cs-pager-label"></span><span class="cs-pager-title"></span></button>
        <button class="sheet-next" type="button"><span class="cs-pager-label"></span><span class="cs-pager-title"></span></button>
      </nav>`;
    document.body.append(backdrop, sheet);
    const sheetTitle = sheet.querySelector('.sheet-title');
    const sheetBody = sheet.querySelector('.sheet-body');
    const prevBtn = sheet.querySelector('.sheet-prev'), nextBtn = sheet.querySelector('.sheet-next');
    const closeBtn = sheet.querySelector('.sheet-close');
    function mark() {                                        // the item showing; none on phones while the sheet is shut
      items.forEach((b, i) => b.setAttribute('aria-pressed', String(i === current && (open || !narrow.matches))));
    }
    function setSheet(o) {
      if (open === o) return;
      open = o;
      mark();
      [...document.body.children].forEach((el) => { if (el !== sheet && el !== backdrop) el.inert = o; });
      root.classList.toggle('sheet-is-open', o);
      run();
      if (o) closeBtn.focus({ preventScroll: true });
      else if (current >= 0) items[current].focus({ preventScroll: true });
    }
    const close = () => setSheet(false);
    backdrop.addEventListener('click', close);
    closeBtn.addEventListener('click', close);
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) close(); });
    const step = (d) => {
      if (!still.matches) setPaused(false);
      select(current + d);
      if (still.matches) return;                             // the new item slides in from the side it came from
      sheet.classList.remove('is-from-next', 'is-from-prev');
      void sheet.offsetWidth;
      sheet.classList.add(d > 0 ? 'is-from-next' : 'is-from-prev');
    };
    sheet.addEventListener('animationend', () => sheet.classList.remove('is-from-next', 'is-from-prev'));
    prevBtn.addEventListener('click', () => step(-1));
    nextBtn.addEventListener('click', () => step(1));
    // swipe left / right: next / previous item; swipe down (from the top of the sheet): close
    let x0 = null, y0 = null, axis = '', top = false;
    sheet.addEventListener('touchstart', (e) => {
      if (e.touches.length > 1 || e.target.closest('.ac-scrub')) { x0 = null; return; }   // the scrubber drags on its own
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; axis = ''; top = sheet.scrollTop <= 0;
    }, { passive: true });
    sheet.addEventListener('touchmove', (e) => {
      if (x0 == null) return;
      const dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0;
      if (!axis && Math.max(Math.abs(dx), Math.abs(dy)) > 10) axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (axis === 'y' && top && dy > 70) { x0 = null; close(); }
    }, { passive: true });
    sheet.addEventListener('touchend', (e) => {
      if (x0 == null || axis !== 'x') return;
      const dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
    });

    // "← Sidebar navigation": the arrow stays with its nearest word, as in the case-study pager
    function pagerTitle(btn, text, d, before) {
      const el = btn.querySelector('.cs-pager-title');
      const words = text.split(' ');
      const keep = before ? words.shift() : words.pop();
      const nowrap = Object.assign(document.createElement('span'), { className: 'nowrap' });
      nowrap.innerHTML = arrow(d);
      if (before) nowrap.append(keep); else nowrap.prepend(keep);
      el.replaceChildren();
      if (before) el.append(nowrap, words.length ? ` ${words.join(' ')}` : '');
      else el.append(words.length ? `${words.join(' ')} ` : '', nowrap);
    }
    function setPaused(p) {
      paused = p;
      screen.classList.toggle('is-paused', p);
      bar.classList.toggle('is-paused', p);
      toggle.setAttribute('aria-label', p ? 'Play video' : 'Pause video');
      barPlay.setAttribute('aria-label', p ? (video.ended ? 'Replay video' : 'Play video') : 'Pause video');
    }
    function load(it) {
      if (it.dataset.video && video.getAttribute('src') !== it.dataset.video) video.src = it.dataset.video;
    }
    function run() {                                         // play, pause or wait, to match the state
      clearTimeout(timer);
      if (full()) return;                                    // full screen: the visitor is in charge
      const it = items[current];
      const go = onScreen() && !paused;
      if (it.dataset.image) { if (go && autoNext()) timer = setTimeout(() => select(current + 1), ARCHIVE_IMAGE_MS); return; }
      if (!go) { video.pause(); return; }
      load(it);
      video.play().catch(() => {});
    }
    function select(i) {
      current = (i + items.length) % items.length;
      const it = items[current];
      mark();
      desc.textContent = it.querySelector('.rc-desc').textContent;
      link.hidden = !it.dataset.link;
      if (it.dataset.link) link.href = it.dataset.link;
      const image = !!it.dataset.image;
      screen.classList.toggle('is-image', image);
      shot.hidden = !image; video.hidden = image;
      if (image) {
        video.pause();
        shot.src = it.dataset.image; shot.alt = it.dataset.label;
      } else {
        video.poster = it.dataset.poster;
        video.setAttribute('aria-label', it.dataset.label);
        if (near) load(it);
      }
      showTime();
      // the sheet's title + pager
      // Figma (Portfolio designs 2026, 12673:19745): "01 Cube: Build with AI (2026)" / "#Tag #Tag"
      const el = (tag, cls, ...kids) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
      const spaced = (els) => els.flatMap((e, i) => (i ? [' ', e] : [e]));   // spaces for screen readers; flex gaps do the visual spacing
      const tags = [...it.querySelectorAll('.rc-tags span')].map((s) => el('span', '', s.textContent));
      sheetTitle.replaceChildren(
        el('span', 'sheet-line', ...spaced([
          el('span', 'sheet-name', ...spaced([el('span', 'sheet-num', num(it)), el('span', '', title(it))])),
          el('span', 'sheet-year', `(${it.querySelector('.rc-year').textContent})`),
        ])),
        ' ',
        el('small', 'sheet-meta', ...spaced(tags)),
      );
      const p = items[(current - 1 + items.length) % items.length], n = items[(current + 1) % items.length];
      pagerTitle(prevBtn, short(p), LEFT, true);
      pagerTitle(nextBtn, short(n), RIGHT, false);
      prevBtn.querySelector('.cs-pager-label').textContent = num(p);   // the item's number where the pager says PREVIOUS / NEXT
      nextBtn.querySelector('.cs-pager-label').textContent = num(n);
      prevBtn.setAttribute('aria-label', `Previous: ${title(p)}`);
      nextBtn.setAttribute('aria-label', `Next: ${title(n)}`);
      run();
    }

    items.forEach((b, i) => b.addEventListener('click', () => {
      if (!still.matches) setPaused(false);                  // picking one means: show me this
      if (i === current && !video.hidden) video.currentTime = 0;
      select(i);
      if (narrow.matches) setSheet(true);
    }));
    toggle.addEventListener('click', () => {
      setPaused(!paused);
      if (!paused && video.ended) video.currentTime = 0;
      run();
    });
    video.addEventListener('ended', () => {
      if (full()) { video.currentTime = 0; video.play().catch(() => {}); return; }   // full screen loops this one
      if (autoNext()) select(current + 1); else { setPaused(true); run(); }
    });

    // full screen: the standard API, or the iPhone's own player (which only takes a <video>)
    const full = () => iosFull || (document.fullscreenElement || document.webkitFullscreenElement) === video;
    const canFull = !!(video.requestFullscreen || video.webkitRequestFullscreen || video.webkitEnterFullscreen);
    expand.hidden = !canFull;
    function goFull() {
      if (!canFull || full() || video.hidden) return;
      clearTimeout(timer);
      load(items[current]);
      setPaused(false);
      video.play().catch(() => {});
      if (video.requestFullscreen || video.webkitRequestFullscreen) {
        Promise.resolve((video.requestFullscreen || video.webkitRequestFullscreen).call(video)).then(
          () => window.screen.orientation?.lock?.('landscape').catch(() => {}),   // Android turns it sideways
          () => run(),                                       // refused (an embed that blocks it): carry on as before
        );
      } else {
        try { video.webkitEnterFullscreen(); } catch { run(); }   // the iPhone player brings its own controls
      }
    }
    function fullChange() {                                  // in: controls to scrub, pause and exit; out: carry on
      video.controls = full();
      if (full()) return;
      setPaused(video.paused && !video.ended);
      if (video.ended) video.currentTime = 0;
      run();
    }
    video.addEventListener('click', () => (narrow.matches ? toggle.click() : goFull()));   // phones: no full screen
    expand.addEventListener('click', goFull);
    document.addEventListener('fullscreenchange', fullChange);
    document.addEventListener('webkitfullscreenchange', fullChange);
    video.addEventListener('webkitbeginfullscreen', () => { iosFull = true; });
    video.addEventListener('webkitendfullscreen', () => { iosFull = false; fullChange(); });
    shot.addEventListener('click', () => { if (!link.hidden) link.click(); });   // Venmo's image opens the case study

    // Phones: the bar under the video (play / pause, scrub, time), so nothing sits on the clip
    barPlay.addEventListener('click', () => toggle.click());
    const ended = (e) => {                                   // at the end: the button replays it from 0:00
      bar.classList.toggle('is-ended', e);
      if (e) barPlay.setAttribute('aria-label', 'Replay video');
    };
    video.addEventListener('ended', () => ended(true));
    ['play', 'seeking', 'emptied'].forEach((ev) => video.addEventListener(ev, () => ended(false)));
    const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    let scrubbing = false, resume = false, tick = 0;
    function showTime() {
      const d = video.duration || 0, t = video.hidden || !d ? 0 : video.currentTime;
      scrub.style.setProperty('--p', d ? t / d : 0);
      scrub.setAttribute('aria-valuenow', Math.round(t));
      scrub.setAttribute('aria-valuemax', Math.round(d));
      scrub.setAttribute('aria-valuetext', `${fmt(t)} of ${fmt(d)}`);
      time.textContent = `${fmt(t)} / ${fmt(d)}`;
    }
    const loop = () => { showTime(); if (!video.paused) tick = requestAnimationFrame(loop); };   // smooth while playing
    video.addEventListener('play', () => { cancelAnimationFrame(tick); tick = requestAnimationFrame(loop); });
    ['pause', 'seeked', 'loadedmetadata', 'emptied'].forEach((ev) => video.addEventListener(ev, showTime));
    function seekTo(x) {
      const r = scrub.getBoundingClientRect();
      if (!video.duration) return;
      video.currentTime = Math.min(Math.max((x - r.left - 6) / (r.width - 12), 0), 1) * video.duration;
      showTime();
    }
    scrub.addEventListener('pointerdown', (e) => {
      if (!video.duration) return;
      scrubbing = true; resume = !video.paused;
      video.pause();
      scrub.setPointerCapture(e.pointerId);
      seekTo(e.clientX);
    });
    scrub.addEventListener('pointermove', (e) => { if (scrubbing) seekTo(e.clientX); });
    const endScrub = () => {
      if (!scrubbing) return;
      scrubbing = false;
      if (resume) video.play().catch(() => {});
    };
    scrub.addEventListener('pointerup', endScrub);
    scrub.addEventListener('pointercancel', endScrub);
    scrub.addEventListener('keydown', (e) => {               // arrows: 5 seconds back / on; Home / End
      const jump = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5 }[e.key];
      if (!video.duration || (jump == null && e.key !== 'Home' && e.key !== 'End')) return;
      e.preventDefault();
      video.currentTime = e.key === 'Home' ? 0 : e.key === 'End' ? video.duration - 0.1 : Math.min(Math.max(video.currentTime + jump, 0), video.duration);
      showTime();
    });

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([e]) => { near = e.isIntersecting; if (near) load(items[current]); }, { rootMargin: '400px 0px' }).observe(archive);
      new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }, { threshold: 0.5 }).observe(screen);
    } else { near = seen = true; }
    const fit = () => {                                      // the player goes in the sheet or beside the receipt
      if (narrow.matches) sheetBody.append(player);
      else { setSheet(false); home.append(player); }
      select(current);
    };
    narrow.addEventListener('change', fit);
    still.addEventListener('change', () => { setPaused(still.matches); run(); });
    setPaused(paused);
    current = 0; fit();
  }

  /* ---- Case study password gate --------------------------------------------------- */
  // On a case study with data-gate, everything after the summary is ENCRYPTED in the page (#cs-sealed and
  // assets/<study>/sealed/*.bin, made by _dev/seal.py from the readable copy in _private/, outside the repo).
  // While locked, a stand-in with scrambled text shows blurred under the password form, cut off. The right
  // password decrypts it as soon as it's typed (or on Enter); the key is then kept on this device, so next
  // time it opens straight away. A wrong password simply fails to decrypt.
  // Crypto (WebCrypto, same as _dev/seal.py): PBKDF2-SHA256 (data-gate-iter rounds) turns the password into a
  // key that unwraps the content key (data-gate-key); content is AES-256-CTR with an HMAC-SHA256 check.
  const gated = document.querySelector('main[data-gate]');
  const gate = document.getElementById('gate');
  if (gated && gate) {
    const KEY = `jc-key-${gated.dataset.gate}`;
    try { localStorage.removeItem(`jc-unlocked-${gated.dataset.gate}`); } catch (err) {}   // the old, unencrypted gate's flag
    const hidden = document.getElementById('cs-gated');
    const form = document.getElementById('gate-form');
    const input = document.getElementById('gate-input');
    const error = document.getElementById('gate-error');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const locked = () => root.classList.contains('cs-is-locked');
    const redacted = document.querySelectorAll('.cs-redact');   // blurred numbers above the form: not read out while locked
    const shut = () => { hidden.inert = true; redacted.forEach((el) => el.setAttribute('aria-hidden', 'true')); };
    if (locked()) shut();                                        // the stand-in can't be clicked, tabbed into or read out

    const subtle = crypto.subtle;
    const fromB64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
    const toB64 = (buf) => btoa(String.fromCharCode(...buf));
    async function openSealed(k, blob) {                         // k: AES key (32) + HMAC key (32); blob: iv(8) | data | mac(32)
      const body = blob.subarray(0, blob.length - 32);
      const mac = await subtle.importKey('raw', k.subarray(32), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
      if (!(await subtle.verify('HMAC', mac, blob.subarray(blob.length - 32), body))) throw new Error('wrong key');
      const aes = await subtle.importKey('raw', k.subarray(0, 32), 'AES-CTR', false, ['decrypt']);
      const counter = new Uint8Array(16); counter.set(blob.subarray(0, 8));
      return new Uint8Array(await subtle.decrypt({ name: 'AES-CTR', counter, length: 64 }, aes, body.subarray(8)));
    }
    async function keyFrom(password) {                           // throws if the password is wrong
      const w = fromB64(gated.dataset.gateKey);                  // salt(16) | sealed content key
      const base = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
      const kek = new Uint8Array(await subtle.deriveBits({ name: 'PBKDF2', salt: w.subarray(0, 16), iterations: Number(gated.dataset.gateIter), hash: 'SHA-256' }, base, 512));
      return openSealed(kek, w.subarray(16));
    }
    // Decrypt the locked part, put it in place, then fill in its images and video as they decrypt.
    async function reveal(k) {
      const data = JSON.parse(new TextDecoder().decode(await openSealed(k, fromB64(document.getElementById('cs-sealed').textContent.trim()))));
      hidden.innerHTML = data.html;
      redacted.forEach((el, i) => { if (data.redact[i] != null) el.textContent = data.redact[i]; });
      const urls = {};
      const load = (id) => (urls[id] ||= fetch(`assets/${gated.dataset.gate}/sealed/${id}.bin`)
        .then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then((buf) => openSealed(k, new Uint8Array(buf)))
        .then((bytes) => URL.createObjectURL(new Blob([bytes], { type: data.media[id] }))));
      hidden.querySelectorAll('[data-sealed-src], [data-sealed-poster]').forEach((el) => {
        if (el.dataset.sealedPoster) load(el.dataset.sealedPoster).then((u) => { el.poster = u; }).catch(() => {});
        if (el.dataset.sealedSrc) load(el.dataset.sealedSrc).then((u) => { el.src = u; }).catch(() => {});
      });
      document.dispatchEvent(new CustomEvent('cs:content', { detail: hidden }));   // case study effects for the new part (below)
    }

    // Opened here before: decrypt with the kept key. If it no longer fits (the password changed), lock.
    if (root.classList.contains('cs-is-unsealing')) {
      let saved = null;
      try { saved = localStorage.getItem(KEY); } catch (err) {}
      Promise.resolve().then(() => reveal(fromB64(saved)))
        .then(() => root.classList.remove('cs-is-unsealing'))
        .catch(() => {
          try { localStorage.removeItem(KEY); } catch (err) {}
          root.classList.replace('cs-is-unsealing', 'cs-is-locked');
          shut();
        });
    }

    let busy = false;
    async function unlock(k) {
      if (!locked() || busy) return;
      busy = true;
      try { await reveal(k); } catch (err) { busy = false; return; }
      try { localStorage.setItem(KEY, toB64(k)); } catch (err) {}
      try { window.umami?.track('Case study unlocked', { study: gated.dataset.gate }); } catch (err) {}   // analytics (Umami)
      input.blur();
      gate.classList.add('is-opening');                          // fade the veil away, then reveal
      setTimeout(() => {
        root.classList.remove('cs-is-locked');
        hidden.inert = false;
        redacted.forEach((el) => el.removeAttribute('aria-hidden'));
        gate.classList.remove('is-opening', 'is-wrong');
        hidden.scrollIntoView({ behavior: reduce.matches ? 'auto' : 'smooth' });
        busy = false;
      }, reduce.matches ? 0 : 400);
    }
    // Each try takes a moment (that's what makes guessing slow), so only the latest one counts.
    let attempt = 0, typingTimer = 0;
    async function tryPassword() {
      const n = ++attempt, pw = input.value.trim();
      if (!pw) return null;
      try { const k = await keyFrom(pw); return n === attempt ? k : null; } catch (err) { return null; }
    }
    input.addEventListener('input', () => {
      if (error.textContent) { error.textContent = ''; gate.classList.remove('is-wrong'); }
      clearTimeout(typingTimer);
      typingTimer = setTimeout(async () => { const k = await tryPassword(); if (k) unlock(k); }, 250);   // no need to press Enter
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearTimeout(typingTimer);
      const k = await tryPassword();
      if (k) { unlock(k); return; }
      gate.classList.remove('is-wrong'); void gate.offsetWidth; gate.classList.add('is-wrong');
      error.textContent = 'Incorrect password. Try again.';
      input.select();
    });
  }

  /* ---- Enlarged visuals (case studies) ----------------------------------------- */
  // Every image in a case study opens full screen, together with the rest of its set: a pair
  // (.cs-pair) or a row of screens ([data-gallery]). A set's data-zoom="wide,medium" says how many
  // open side by side on wide screens (1200px+) and on medium ones (760–1199px); more than that
  // and they open a page at a time in a sideways strip (scroll, swipe, ← → or arrow keys). Phones
  // (under 760px) always get one at a time. Pairs default to "2,2"; a set without data-zoom opens
  // one at a time everywhere (Boards V1–V4). The enlarged copy keeps each image's crop. ✕, a click
  // on the veil, or Esc closes it.
  const cs = document.querySelector('main.cs');
  if (cs) {
    const X_ICON = '<svg viewBox="0 0 24 24" width="32" height="32" aria-hidden="true"><path d="M6 18 18 6M6 6l12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const ARROW = (d) => `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const lb = document.createElement('div');
    lb.className = 'lb'; lb.hidden = true;
    lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-modal', 'true'); lb.setAttribute('aria-label', 'Enlarged image');
    lb.innerHTML = `<div class="lb-wrap"><div class="lb-stage"></div>
      <div class="lb-nav"><button type="button" class="lb-prev" aria-label="Previous image">${ARROW('M15.75 19.5 8.25 12l7.5-7.5')}</button><span class="lb-count" aria-live="polite"></span><button type="button" class="lb-next" aria-label="Next image">${ARROW('m8.25 4.5 7.5 7.5-7.5 7.5')}</button></div></div>
      <button type="button" class="lb-x" aria-label="Close">${X_ICON}</button>`;
    document.body.append(lb);
    const stage = lb.querySelector('.lb-stage');
    const count = lb.querySelector('.lb-count');
    let items = [], pages = [], index = 0, itemAt = 0, zoom = [1, 1], lastFocus = null;

    // what each clickable visual is: the image (or its crop frame), plus its caption
    const visualOf = (el) => (el.closest('.crop') || el);
    const captionOf = (el) => {
      const fig = el.closest('figure');
      const cap = fig && [...fig.children].find((c) => c.tagName === 'FIGCAPTION');
      return cap ? cap.textContent.trim() : '';
    };
    const markVisuals = (scope) => [...new Set([...scope.querySelectorAll('img')].filter((img) => !img.closest('.gate, .theme-toggle, .cs-decoy')).map(visualOf))].forEach((v) => {
      const img = v.matches('img') ? v : v.querySelector('img');
      v.classList.add('cs-zoom');
      v.tabIndex = 0;
      v.setAttribute('role', 'button');
      v.setAttribute('aria-label', `Enlarge image: ${img.alt}`);
    });
    markVisuals(cs);
    const groupFor = (v) => {
      const set = v.closest('.cs-pair, [data-gallery]');
      const members = set ? [...set.children].filter((c) => c.querySelector('img') || c.matches('img')).map((c) => visualOf(c.matches('img') ? c : c.querySelector('img'))) : [v];
      const z = set ? (set.dataset.zoom || (set.matches('.cs-pair') ? '2,2' : '1,1')) : '1,1';
      return { list: members.map((el) => ({ el, caption: captionOf(el) })), at: Math.max(0, members.indexOf(v)), zoom: z.split(',').map(Number) };
    };

    // How many open side by side right now; the set is cut into pages of that many. More than one
    // page makes a "gallery": a sideways strip of pages (scroll, swipe, ← → buttons or arrow keys).
    const single = () => innerWidth < 760;
    const perPage = () => (single() ? 1 : innerWidth >= 1200 ? zoom[0] : zoom[1]);
    const gallery = () => pages.length > 1;
    const stepBtns = { prev: lb.querySelector('.lb-prev'), next: lb.querySelector('.lb-next') };
    function syncCount() {
      count.textContent = `${index + 1} / ${pages.length}`;
      if (gallery()) { stepBtns.prev.disabled = index === 0; stepBtns.next.disabled = index === pages.length - 1; }
    }
    const zoomCopy = (it, w, h) => {
      const copy = it.el.cloneNode(true);
      copy.classList.remove('cs-zoom'); copy.removeAttribute('tabindex'); copy.removeAttribute('role'); copy.removeAttribute('aria-label');
      (copy.matches('img') ? [copy] : [...copy.querySelectorAll('img')]).forEach((img) => { img.loading = 'eager'; });
      Object.assign(copy.style, { width: `${w}px`, height: `${h}px`, aspectRatio: 'auto', flex: 'none' });
      return copy;
    };
    function render() {
      const per = Math.max(1, perPage());
      pages = [];
      for (let i = 0; i < items.length; i += per) pages.push(items.slice(i, i + per));
      index = Math.min(pages.length - 1, Math.floor(itemAt / per));
      const g = gallery();
      lb.classList.toggle('is-gallery', g);
      lb.classList.toggle('has-many', g);
      const gap = 24;
      const padX = single() ? 16 : 72, padY = single() ? 72 : 64;
      const W = innerWidth - padX * 2;
      const navH = g ? 60 : 0;
      const capLines = (text, width) => (text ? Math.ceil((text.length * 8.4) / Math.max(120, width)) : 0);   // ~8.4px a character at 16px
      stage.replaceChildren(...pages.map((page) => {
        const ratios = page.map((it) => {
          if (it.el.matches('.cs-hero-phone-43 img') && it.el.naturalWidth) return it.el.naturalWidth / it.el.naturalHeight;   // cropped on phones: enlarge the whole image
          const r = it.el.getBoundingClientRect(); return r.width / r.height || 1.4;
        });
        const sum = ratios.reduce((a, b) => a + b, 0);
        const gaps = gap * (page.length - 1);
        // screens from one figure share its caption: it's shown once, under the whole row
        const shared = page.length > 1 && page[0].caption && page.every((it) => it.caption === page[0].caption) ? page[0].caption : '';
        const capW = (rowW) => (single() ? W : shared ? Math.min(W, Math.max(rowW, 640)) : rowW / page.length);   // phones: caption runs the full width (page padding), so it takes fewer lines and the image gets the room
        const capH = (rowW) => Math.max(...page.map((it) => capLines(shared || it.caption, capW(rowW)))) * 22 + (page.some((it) => it.caption) ? 8 : 0);
        // one shared height for the row: as tall as fits the screen, caption and ← → included
        let h = Math.min(innerHeight - padY * 2 - navH - capH(W), (W - gaps) / sum);
        h = Math.min(h, innerHeight - padY * 2 - navH - capH(h * sum + gaps));
        const rowW = Math.round(h * sum + gaps);
        const pg = document.createElement('div');
        pg.className = 'lb-page';
        const row = document.createElement('div');
        row.className = 'lb-row';
        row.append(...page.map((it, i) => {
          const fig = document.createElement('figure');
          fig.className = 'lb-item';
          const w = Math.round(h * ratios[i]);
          fig.append(zoomCopy(it, w, Math.round(h)));
          if (single()) fig.style.alignItems = 'center';
          if (it.caption && !shared) fig.append(Object.assign(document.createElement('figcaption'), { textContent: it.caption, style: `width: ${single() ? W : w}px` }));
          return fig;
        }));
        pg.append(row);
        if (shared) pg.append(Object.assign(document.createElement('figcaption'), { textContent: shared, style: `width: ${Math.round(capW(rowW))}px` }));
        return pg;
      }));
      if (g) stage.scrollLeft = index * stage.clientWidth;
      syncCount();
    }
    function open(v) {
      const g = groupFor(v);
      items = g.list; itemAt = g.at; zoom = g.zoom;
      lastFocus = document.activeElement;
      lb.hidden = false;
      root.classList.add('lb-open');
      render();
      lb.querySelector('.lb-x').focus();
    }
    function close() {
      lb.hidden = true;
      root.classList.remove('lb-open');
      stage.replaceChildren();
      if (lastFocus) lastFocus.focus({ preventScroll: true });
    }
    const smooth = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
    const step = (d) => {
      if (!gallery()) return;
      const to = Math.min(pages.length - 1, Math.max(0, index + d));
      if (to !== index) stage.scrollTo({ left: to * stage.clientWidth, behavior: smooth() });
    };
    stage.addEventListener('scroll', () => {
      if (!gallery()) return;
      const i = Math.round(stage.scrollLeft / Math.max(1, stage.clientWidth));
      if (i !== index) { index = i; itemAt = i * Math.max(1, perPage()); syncCount(); }
    }, { passive: true });
    // a mouse wheel (up/down) also steps through the gallery; sideways trackpad scrolling just scrolls
    let wheelLock = 0;
    lb.addEventListener('wheel', (e) => {
      if (!gallery() || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      e.preventDefault();
      if (performance.now() < wheelLock || Math.abs(e.deltaY) < 8) return;
      wheelLock = performance.now() + 600;
      step(e.deltaY > 0 ? 1 : -1);
    }, { passive: false });

    // Effects on the case study's content. They run on the page now, and again on the locked part when
    // the password decrypts it ("cs:content", from the gate above).
    function enhance(scope) {
      // Soft rise (the hidden starting state is in css/site.css, switched on by the page's head script)
      if (root.classList.contains('cs-rise-ready')) {
        const RISE_STEP_MS = 80;                                   // ✏️ gap between blocks that arrive together
        const MAX_WAIT_MS = 240;                                   // ✏️ longest any block waits (so a fast scroll never leaves it blank)
        const blocks = [...scope.querySelectorAll('.cs-label, .cs-title, .cs-h2, .cs-meta > div, .cs-meta-title, .cs-text > *, .cs-main > :not(.cs-text, .ds-colors, .ds-scale-wrap), '
          + '.ds-intro, .ds .cs-main > .cs-text, .ds-colors > *, .ds-specimen, .ds-step')];   // (same list as css/site.css)
        let nextAt = 0;
        const riseIO = new IntersectionObserver((entries) => {
          entries.filter((e) => e.isIntersecting)
            .sort((a, b) => (a.target.compareDocumentPosition(b.target) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
            .forEach((e) => {
              const now = performance.now();
              const at = Math.min(Math.max(now, nextAt), now + MAX_WAIT_MS);
              nextAt = at + RISE_STEP_MS;
              e.target.style.setProperty('--rise-delay', `${Math.round(at - now)}ms`);
              e.target.classList.add('is-in');
              riseIO.unobserve(e.target);
              // anything above it that flew past unseen is simply shown
              for (let i = blocks.indexOf(e.target) - 1; i >= 0 && !blocks[i].classList.contains('is-in'); i--) {
                blocks[i].classList.add('is-in'); riseIO.unobserve(blocks[i]);
              }
            });
        }, { threshold: 0.15 });
        blocks.forEach((el) => riseIO.observe(el));
      }

      // Load the rest of the page's images in the background once the page is up, so a visitor who
      // scrolls straight to the end doesn't wait on them.
      {
        const warm = () => scope.querySelectorAll('img[loading="lazy"]').forEach((img) => { img.loading = 'eager'; });
        const later = () => ('requestIdleCallback' in window ? requestIdleCallback(warm, { timeout: 1500 }) : setTimeout(warm, 300));
        if (document.readyState === 'complete') later(); else addEventListener('load', later, { once: true });
      }

      // Videos: play (muted) while at least 40% is on screen, pause when scrolled away. If the visitor
      // pauses one themselves, it stays paused. Start loading a screen ahead. A video marked
      // data-autoplay="after" waits for the one before it to finish, then plays (now, if it's on
      // screen, or as soon as it's scrolled to). One without `loop` plays once and then waits for the play button.
      const vids = [...scope.querySelectorAll('video.cs-video')];
      vids.forEach((v, i) => {
        if (!('IntersectionObserver' in window)) return;
        const autoplay = !matchMedia('(prefers-reduced-motion: reduce)').matches;
        let byUs = false, userPaused = false, inView = false, armed = v.dataset.autoplay !== 'after';
        v.addEventListener('pause', () => { if (!byUs && !v.ended) userPaused = true; byUs = false; });
        v.addEventListener('play', () => { userPaused = false; armed = true; });
        v.addEventListener('ended', () => { userPaused = true; });   // videos without `loop` play once: scrolling back doesn't restart them (the visitor can press play)
        if (!armed && vids[i - 1]) vids[i - 1].addEventListener('ended', () => {
          armed = true; v.preload = 'auto';
          if (inView && autoplay && !userPaused) v.play().catch(() => {});
        });
        new IntersectionObserver(([e]) => { if (e.isIntersecting) v.preload = 'auto'; }, { rootMargin: '100% 0px' }).observe(v);
        new IntersectionObserver(([e]) => {
          inView = e.isIntersecting;
          if (inView && autoplay && armed && !userPaused) v.play().catch(() => {});
          else if (!inView && !v.paused) { byUs = true; v.pause(); }
        }, { threshold: 0.4 }).observe(v);
      });

      // Main images: rise in once both have loaded
      const heroImgs = [...scope.querySelectorAll('.cs-hero img')];
      if (heroImgs.length && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        cs.querySelector('.cs-hero').classList.add('will-rise');
        heroImgs[0].getBoundingClientRect();                       // start from the hidden state, even if they're already loaded
        const loaded = heroImgs.map((img) => (img.complete ? Promise.resolve() : new Promise((res) => { img.addEventListener('load', res, { once: true }); img.addEventListener('error', res, { once: true }); })));
        const go = () => requestAnimationFrame(() => requestAnimationFrame(() => heroImgs.forEach((img) => img.classList.add('is-in'))));
        Promise.all(loaded).then(go);
        setTimeout(go, 2500);                                      // don't wait forever on a slow connection
      }

      // % numbers: digits flip through random numbers, then settle left to right (once, in view)
      const nums = [...scope.querySelectorAll('.cs-stat-num')];
      if (nums.length && 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const FLIP_MS = 50, SETTLE_MS = 1000, EACH_MS = 350;       // ✏️ flip speed, when the first digit settles, then each next
        nums.forEach((el) => {
          const final = el.textContent.trim();
          el.textContent = '';
          el.append(Object.assign(document.createElement('span'), { className: 'sr-only', textContent: final }),
            Object.assign(document.createElement('span'), { className: 'scramble', textContent: final }));
          el.lastChild.setAttribute('aria-hidden', 'true');
        });
        const scramble = (el) => {
          const out = el.querySelector('.scramble');
          const final = out.textContent;
          const digits = [...final].map((ch, i) => (/\d/.test(ch) ? i : -1)).filter((i) => i >= 0);
          const t0 = performance.now();
          const tick = () => {
            const t = performance.now() - t0;
            let done = true;
            out.textContent = [...final].map((ch, i) => {
              const k = digits.indexOf(i);
              if (k < 0 || t >= SETTLE_MS + k * EACH_MS) return ch;
              done = false;
              return String(Math.floor(Math.random() * 10));
            }).join('');
            if (!done) setTimeout(tick, FLIP_MS);
          };
          tick();
        };
        const io = new IntersectionObserver((entries) => entries.forEach((e) => {
          if (e.isIntersecting) { io.unobserve(e.target); scramble(e.target); }
        }), { threshold: 0.6 });
        nums.forEach((el) => io.observe(el));
      }

      // Speech bubbles (.cs-bubbles): each quote pops in as "…" typing dots, then types in, one bubble after
      // the other (each waits until it's on screen). Screen readers get the quote straight away.
      const bubbleSets = [...scope.querySelectorAll('.cs-bubbles')];
      if (bubbleSets.length && 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const DOTS_MS = 1100, TYPE_MS = 1500, MAX_CHAR_MS = 35, GAP_MS = 300;   // ✏️ dots time, typing time per bubble, slowest letter, pause between bubbles
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const onScreen = (el) => new Promise((res) => {
          const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); res(); } }, { threshold: 0.6 });
          io.observe(el);
        });
        const type = (live, text) => new Promise((res) => {
          const each = Math.min(MAX_CHAR_MS, TYPE_MS / text.length), t0 = performance.now();
          const frame = (now) => {
            const n = Math.min(text.length, Math.floor((now - t0) / each) + 1);
            live.textContent = text.slice(0, n);
            if (n < text.length) requestAnimationFrame(frame); else res();
          };
          requestAnimationFrame(frame);
        });
        bubbleSets.forEach(async (set) => {
          const bubbles = [...set.querySelectorAll('blockquote')].map((q) => {
            const text = q.textContent.trim();
            const live = Object.assign(document.createElement('div'), { className: 'bubble-live' });
            live.setAttribute('aria-hidden', 'true');
            q.textContent = '';
            q.append(Object.assign(document.createElement('span'), { className: 'sr-only', textContent: text }),
              Object.assign(document.createElement('span'), { className: 'bubble-ghost', textContent: text }), live);
            q.querySelector('.bubble-ghost').setAttribute('aria-hidden', 'true');
            return { q, text, live };
          });
          set.classList.add('is-typing');
          for (const b of bubbles) {
            await onScreen(b.q);
            b.live.innerHTML = '<span class="bubble-dots"><span></span><span></span><span></span></span>';
            b.live.getBoundingClientRect();                        // start from the popped-out state
            b.live.classList.add('is-on');
            await wait(DOTS_MS);
            await type(b.live, b.text);
            await wait(GAP_MS);
          }
        });
      }

      // Card titles ([data-scramble]): letters flip through random ones, then settle left to right
      // (once, in view). Spaces and punctuation stay put; screen readers get the real title.
      const titles = [...scope.querySelectorAll('[data-scramble]')];
      if (titles.length && 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const FLIP_MS = 40, SETTLE_MS = 150, EACH_MS = 25;        // ✏️ flip speed, when the first letter settles, then each next
        const LOWER = 'abcdefghijklmnopqrstuvwxyz', UPPER = LOWER.toUpperCase();
        const jumble = (ch) => (/[a-z]/.test(ch) ? LOWER : /[A-Z]/.test(ch) ? UPPER : /\d/.test(ch) ? '0123456789' : '');
        const randomize = (final, keep) => [...final].map((ch, i) => { const set = jumble(ch); return i < keep || !set ? ch : set[Math.floor(Math.random() * set.length)]; }).join('');
        titles.forEach((el) => {
          const final = el.textContent;
          el.textContent = '';
          el.append(Object.assign(document.createElement('span'), { className: 'sr-only', textContent: final }),
            Object.assign(document.createElement('span'), { className: 'scramble', textContent: randomize(final, 0) }));
          el.lastChild.setAttribute('aria-hidden', 'true');
          el.dataset.final = final;
        });
        const run = (el) => {
          const out = el.querySelector('.scramble'), final = el.dataset.final, letters = [...final];
          const t0 = performance.now();
          const tick = () => {
            const t = performance.now() - t0;
            const keep = t < SETTLE_MS ? 0 : Math.floor((t - SETTLE_MS) / EACH_MS) + 1;
            out.textContent = randomize(final, keep);
            if (keep < letters.length) setTimeout(tick, FLIP_MS);
          };
          tick();
        };
        const io = new IntersectionObserver((entries) => entries.forEach((e) => {
          if (e.isIntersecting) { io.unobserve(e.target); run(e.target); }
        }), { threshold: 0.6 });
        titles.forEach((el) => io.observe(el));
      }
    }
    enhance(cs);
    document.addEventListener('cs:content', (e) => { markVisuals(e.detail); enhance(e.detail); });

    cs.addEventListener('click', (e) => { const v = e.target.closest('.cs-zoom'); if (v) open(v); });
    cs.addEventListener('keydown', (e) => {
      const v = e.target.closest && e.target.closest('.cs-zoom');
      if (v && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(v); }
    });
    lb.addEventListener('click', (e) => {
      if (e.target.closest('.lb-prev')) step(-1);
      else if (e.target.closest('.lb-next')) step(1);
      else if (e.target.closest('.lb-x') || !e.target.closest('.lb-item > .crop, .lb-item > img, .lb-page figcaption, .lb-nav')) close();   // ✕ or the veil
    });
    // keys work as soon as it's open, wherever focus is
    document.addEventListener('keydown', (e) => {
      if (lb.hidden) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); step(e.key === 'ArrowLeft' ? -1 : 1); }
      else if (e.key === 'Tab') {                                // keep focus inside
        const btns = [...lb.querySelectorAll('button')].filter((b) => b.offsetParent && !b.disabled);
        const first = btns[0], last = btns[btns.length - 1];
        if (!lb.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
        else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    addEventListener('resize', () => { if (!lb.hidden) render(); });
  }

  /* ---- Design system page: color swatches ---------------------------------------- */
  // Each .ds-color row gets a light and a dark swatch drawn with the token itself, the value read
  // back from css/site.css, and for text colors the contrast ratio (WCAG AA is 4.5:1).
  const dsColors = document.getElementById('ds-colors');
  if (dsColors) {
    const rgbOf = (str) => str.match(/[\d.]+/g).slice(0, 3).map(Number);
    const lum = (rgb) => rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((m, n) => n - m); return (hi + 0.05) / (lo + 0.05); };
    const pretty = (raw) => {
      raw = raw.trim();
      const veil = raw.match(/rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/);
      if (veil) return '#' + veil.slice(1, 4).map((n) => (+n).toString(16).padStart(2, '0')).join('').toUpperCase() + ` at ${Math.round(veil[4] * 100)}%`;
      const hexes = (raw.match(/#[0-9a-f]{6}/gi) || []).map((h) => h.toUpperCase());
      return hexes.length ? hexes.filter((h, i) => h !== hexes[i - 1]).join(' → ') : raw;   // a gradient lists its stops
    };
    dsColors.querySelectorAll('.ds-color').forEach((row) => {
      const token = row.dataset.token, isText = 'text' in row.dataset, on = row.dataset.on || 'bg-page';
      const chip = isText ? `color:var(--${token});background:var(--${on})` : `background:var(--${token})`;
      row.innerHTML = `<p class="ds-token"><b>${token.replace('-', '/')}</b><span>${row.dataset.use}</span></p>` + ['light', 'dark'].map((mode) =>
        `<div class="ds-swatch" data-theme="${mode}"><span class="ds-chip-color" style="${chip}">${isText ? 'Aa' : ''}</span><span class="ds-hex"></span></div>`).join('');
      row.querySelectorAll('.ds-swatch').forEach((sw) => {
        let html = pretty(getComputedStyle(sw).getPropertyValue(`--${token}`));
        if (isText) {
          const st = getComputedStyle(sw.firstElementChild), r = ratio(rgbOf(st.color), rgbOf(st.backgroundColor));
          html += `<span class="ds-ratio">${r.toFixed(1)}:1${r >= 4.5 ? ' · AA' : ''}</span>`;
        }
        sw.lastElementChild.innerHTML = html;
      });
    });
  }

  /* ---- Design system page: type scale, in use only or in full ------------------------- */
  // The "Show full type scale" switch adds every weight of each typeface (css/site.css shows it with .is-full).
  const scaleToggle = document.getElementById('ds-scale-toggle');
  if (scaleToggle) {
    const scale = document.getElementById(scaleToggle.getAttribute('aria-controls'));
    scaleToggle.addEventListener('click', () => {
      const full = scaleToggle.getAttribute('aria-checked') !== 'true';
      scaleToggle.setAttribute('aria-checked', String(full));
      scale.classList.toggle('is-full', full);
    });
  }

  /* ---- Back to top (case studies) ------------------------------------------------- */
  // Hidden until the visitor reaches the last section (its heading, e.g. "Reflection", is fully on
  // screen or already scrolled past); it pops in TO_TOP_DELAY_MS later with a slight bounce
  // (css/site.css). Clicking scrolls to the top (smoothly unless reduced motion is on) and moves
  // keyboard focus to the title.
  const TO_TOP_DELAY_MS = 1000;                                  // ✏️ wait after reaching the last section
  const toTop = document.querySelector('.to-top-wrap .to-top');
  if (toTop) {
    root.classList.add('to-top-ready');
    let toTopTimer = 0;
    const reached = (lastHeading = [...document.querySelectorAll('.cs-section > .cs-h2')].pop()) => (lastHeading   // (looked up each time: a locked part arrives later)
      ? lastHeading.getBoundingClientRect().bottom <= innerHeight
      : innerHeight + scrollY >= document.documentElement.scrollHeight - 4);   // (no headings: the page's bottom)
    const checkReached = () => {
      if (toTopTimer || root.classList.contains('cs-is-locked') || !reached()) return;   // (a locked page doesn't count)
      toTopTimer = setTimeout(() => toTop.classList.add('is-in'), TO_TOP_DELAY_MS);
      removeEventListener('scroll', checkReached);
    };
    addEventListener('scroll', checkReached, { passive: true });
    checkReached();
    toTop.addEventListener('focus', () => toTop.classList.add('is-in'));   // keyboard users never tab to an invisible button
    toTop.addEventListener('click', (e) => {
      e.preventDefault();
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      const title = document.querySelector('h1');
      if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
    });
  }

  /* ---- Konbini hero ------------------------------------------------------------- */
  // The hero is its own page (konbini/konbini-hero.html) shown in a frame. It talks to this
  // page with messages: theme, page width, frame height, case-study links and the ↓ scroll.
  // (Only the home page has it; everything below is skipped on case studies.)
  function tellHero(msg) { if (hero && hero.contentWindow) hero.contentWindow.postMessage(msg, '*'); }
  if (!hero) return;
  // Short laptop windows (SHORT_SCREEN up to HERO_FLOOR, not phones): the konbini keeps the layout
  // it has at HERO_FLOOR instead of shrinking further; the bottom sits below the fold.
  const heroFloor = () => HERO_FIT === 'crop' && !phone.matches && innerHeight >= SHORT_SCREEN && innerHeight < HERO_FLOOR;
  const hello = () => tellHero({ type: 'konbini:hello', width: innerWidth, height: innerHeight, fixed: heroFloor(), theme: theme() });

  // Inside the konbini (the fridge) is its own page at #konbini: the rest of the home page
  // hides, and the browser's Back button walks back out through the doors.
  const KONBINI_HASH = '#konbini';
  const atKonbini = () => location.hash === KONBINI_HASH;
  let pushedKonbini = false;
  function setInside(inside) {
    document.body.classList.toggle('in-konbini', inside);
    if (inside) scrollTo(0, 0);
  }
  addEventListener('hashchange', () => {
    if (atKonbini()) { if (heroView !== 'fridge') tellHero({ type: 'konbini:enter', quick: true }); return; }
    pushedKonbini = false;
    if (heroView === 'fridge') {
      tellHero({ type: 'konbini:exit' });
      const target = location.hash && document.getElementById(location.hash.slice(1));   // e.g. Work in the nav
      if (target) { setInside(false); target.scrollIntoView(); }
    }
  });

  hero.src = `konbini/konbini-hero.html?theme=${theme()}&fit=${HERO_FIT}${atKonbini() ? '&view=fridge' : ''}`;
  if (atKonbini()) setInside(true);
  hero.addEventListener('load', hello);

  let heroNatural = 0, heroView = 'store';
  function sizeHero() {
    const gap = parseFloat(getComputedStyle(hero.parentElement).paddingTop) || 0;
    const room = Math.max(420, innerHeight - nav.offsetHeight - gap);
    // Storefront: no taller than it needs (no gap above Work). Inside the fridge: the full
    // screen height, since it's a page of its own.
    const fitToContent = heroNatural && heroView !== 'fridge';
    const natural = heroNatural + 2;
    const fold = (heroFloor() ? Math.max(420, HERO_FLOOR - nav.offsetHeight - gap) : room) - 24;   // keep a little space between the helper line and the fold
    const short = innerHeight < SHORT_SCREEN;
    hero.style.height = `${!fitToContent ? room : (HERO_FIT === 'width' || short) ? natural : Math.min(fold, natural)}px`;
  }
  addEventListener('resize', () => { sizeHero(); hello(); });
  addEventListener('message', (e) => {
    if (e.source !== hero.contentWindow) return;
    const msg = e.data || {};
    if (msg.type === 'konbini:ready' || msg.type === 'konbini:measure') hello();
    if (msg.type === 'konbini:loaded') endFirstLoad();
    if (msg.type === 'konbini:size' && msg.height > 0) { heroNatural = msg.height; sizeHero(); }
    if (msg.type === 'konbini:view') {
      heroView = msg.view;
      const inside = heroView === 'fridge';
      setInside(inside);
      try {
        if (inside && !atKonbini()) { history.pushState(null, '', KONBINI_HASH); pushedKonbini = true; }
        else if (!inside && atKonbini()) {
          if (pushedKonbini) history.back();      // Exit = Back, so Back from the home page leaves as usual
          else history.replaceState(null, '', location.pathname + location.search);
          pushedKonbini = false;
        }
      } catch (err) {}
      sizeHero();
    }
    if (msg.type === 'konbini:track' && typeof msg.name === 'string') {   // analytics: "Konbini entered", "Konbini bento" (+ study)
      try { window.umami?.track(msg.name, msg.data || undefined); } catch (err) {}
    }
    if (msg.type === 'konbini:navigate' && msg.url) location.href = msg.url;
    if (msg.type === 'konbini:scroll') document.getElementById('work').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  sizeHero();

  // First visit (see the <head> of index.html): fade the page cover out together with the loader.
  function endFirstLoad() {
    if (!root.classList.contains('kb-first-load')) return;
    root.classList.replace('kb-first-load', 'kb-first-fade');
    setTimeout(() => root.classList.remove('kb-first-fade'), 450);
  }
  if (root.classList.contains('kb-first-load')) setTimeout(endFirstLoad, 10000);   // never trap anyone if the hero fails

  // Arriving at index.html#work (View all in the nav on another page): the konbini above
  // settles its height after the browser has jumped to Work, so keep Work in place until it
  // has — unless the visitor starts scrolling first.
  const arrival = !atKonbini() && location.hash && document.getElementById(location.hash.slice(1));
  if (arrival) {
    const keep = new ResizeObserver(() => arrival.scrollIntoView({ behavior: 'instant' }));
    const stop = () => { keep.disconnect(); ['wheel', 'touchstart', 'keydown'].forEach((t) => removeEventListener(t, stop)); };
    keep.observe(hero);
    ['wheel', 'touchstart', 'keydown'].forEach((t) => addEventListener(t, stop, { passive: true }));
    setTimeout(stop, 4000);
  }
})();
