(function () {
  if (document.getElementById('aira-bg-stage')) return;

  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- Build fixed, whisper-soft animated background stage ----
  var stage = document.createElement('div');
  stage.id = 'aira-bg-stage';
  stage.className = 'aira-bg-stage';
  stage.innerHTML =
    '<div class="aira-aurora a1"></div>' +
    '<div class="aira-aurora a2"></div>' +
    '<div class="aira-aurora a3"></div>' +
    '<canvas id="aira-particles" aria-hidden="true"></canvas>';
  document.body.insertBefore(stage, document.body.firstChild);

  var flash = document.createElement('div');
  flash.className = 'aira-scroll-flash';
  document.body.appendChild(flash);

  var canvas = document.getElementById('aira-particles');
  var ctx = canvas.getContext('2d');
  var W = 0, H = 0, dpr = 1;
  var particles = [];
  var hearts = [];
  var scrollY = window.scrollY || 0;
  var lastScrollY = scrollY;
  var scrollVelocity = 0;
  var flashTimer = null;

  var COLORS = [
    'rgba(192,128,129,',
    'rgba(201,162,75,',
    'rgba(239,199,209,',
    'rgba(228,206,156,'
  ];

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function makeParticle() {
    return {
      x: Math.random() * W,
      y: Math.random() * H,
      r: 2 + Math.random() * 5,
      vy: -(0.1 + Math.random() * 0.28),
      vx: (Math.random() - 0.5) * 0.22,
      drift: Math.random() * Math.PI * 2,
      driftSpeed: 0.004 + Math.random() * 0.008,
      alpha: 0.07 + Math.random() * 0.14,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      petal: Math.random() > 0.4
    };
  }

  function makeHeart(startAnywhere) {
    return {
      x: 30 + Math.random() * Math.max(1, W - 60),
      y: startAnywhere ? Math.random() * H : H + 30 + Math.random() * 120,
      size: 10 + Math.random() * 12,
      vy: -(0.14 + Math.random() * 0.24),
      drift: Math.random() * Math.PI * 2,
      driftSpeed: 0.005 + Math.random() * 0.008,
      sway: 0.18 + Math.random() * 0.28,
      rot: (Math.random() - 0.5) * 0.35,
      alpha: 0.055 + Math.random() * 0.085,
      color: Math.random() > 0.35 ? 'rgba(192,128,129,' : 'rgba(201,162,75,'
    };
  }

  function init() {
    resize();
    var count = Math.min(36, Math.max(16, Math.floor(W * H / 40000)));
    particles = [];
    for (var i = 0; i < count; i++) particles.push(makeParticle());

    var heartCount = Math.min(12, Math.max(6, Math.floor(W / 140)));
    hearts = [];
    for (var j = 0; j < heartCount; j++) hearts.push(makeHeart(true));
  }

  function drawPetal(p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.drift);
    ctx.beginPath();
    ctx.ellipse(0, 0, p.r, p.r * 0.46, 0, 0, Math.PI * 2);
    ctx.fillStyle = p.color + p.alpha + ')';
    ctx.fill();
    ctx.restore();
  }

  function drawSpark(p) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * 0.38, 0, Math.PI * 2);
    ctx.fillStyle = p.color + (p.alpha + 0.04) + ')';
    ctx.fill();
  }

  function drawHeart(h) {
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.rotate(h.rot + Math.sin(h.drift) * 0.12);
    ctx.scale(h.size / 20, h.size / 20);
    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.bezierCurveTo(-13, -3, -12, -15, -4, -15);
    ctx.bezierCurveTo(-1, -15, 0, -12, 0, -10);
    ctx.bezierCurveTo(0, -12, 1, -15, 4, -15);
    ctx.bezierCurveTo(12, -15, 13, -3, 0, 7);
    ctx.closePath();
    ctx.fillStyle = h.color + h.alpha + ')';
    ctx.fill();
    ctx.restore();
  }

  function frame() {
    ctx.clearRect(0, 0, W, H);

    var boost = Math.min(2.2, Math.abs(scrollVelocity) / 40);
    scrollVelocity *= 0.85;

    // Barely-there aurora parallax on scroll
    var a1 = stage.querySelector('.a1');
    var a2 = stage.querySelector('.a2');
    var a3 = stage.querySelector('.a3');
    if (a1) a1.style.marginTop = (-(scrollY * 0.025) % 90) + 'px';
    if (a2) a2.style.marginTop = ((scrollY * 0.02) % 90) + 'px';
    if (a3) a3.style.marginTop = (-(scrollY * 0.015) % 70) + 'px';

    // Soft drifting hearts
    for (var hi = 0; hi < hearts.length; hi++) {
      var h = hearts[hi];
      h.drift += h.driftSpeed;
      h.x += Math.sin(h.drift) * h.sway;
      h.y += h.vy * (1 + boost * 0.35);
      if (h.y < -40) hearts[hi] = makeHeart(false);
      else drawHeart(h);
    }

    // Very light petals / sparkles
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      p.drift += p.driftSpeed;
      p.x += p.vx + Math.sin(p.drift) * (0.2 + boost * 0.12);
      p.y += p.vy * (1 + boost * 0.6);

      if (p.y < -30 || p.x < -40 || p.x > W + 40) {
        particles[i] = makeParticle();
        continue;
      }
      if (p.petal) drawPetal(p);
      else drawSpark(p);
    }

    requestAnimationFrame(frame);
  }

  // ---- Subtle scroll reaction ----
  window.addEventListener('scroll', function () {
    var y = window.scrollY || 0;
    scrollVelocity = y - lastScrollY;
    lastScrollY = y;
    scrollY = y;

    if (Math.abs(scrollVelocity) > 55) {
      flash.classList.add('active');
      clearTimeout(flashTimer);
      flashTimer = setTimeout(function () { flash.classList.remove('active'); }, 220);
    }
  }, { passive: true });

  window.addEventListener('resize', resize);
  init();
  if (!reducedMotion) requestAnimationFrame(frame);
  else ctx.clearRect(0, 0, W, H);

  // ---- Gentle scroll reveal (works for dynamically added cards too) ----
  var observer = null;
  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -25px 0px' });
  }

  var REVEAL_SELECTOR = '.hero > .container, .page-hero > .container, .section-head, .stats-strip, .category-chips-row, .product-card, .review-card, .stat-pill, .info-card, .customize-box, .contact-wrap, .faq-item, .product-stage, .filter-panel, .shop-toolbar, .site-footer .footer-grid';

  function revealNow() {
    document.querySelectorAll(REVEAL_SELECTOR).forEach(function (el) {
      if (el.classList.contains('aira-reveal') || el.classList.contains('visible')) return;
      el.classList.add('aira-reveal');
      if (observer) observer.observe(el);
      else el.classList.add('visible');
    });
  }

  revealNow();
  if ('MutationObserver' in window) {
    new MutationObserver(function () { revealNow(); }).observe(document.body, { childList: true, subtree: true });
  }
})();
