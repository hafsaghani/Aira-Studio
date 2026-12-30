(function () {
  var TAPS_NEEDED = 5;
  var RESET_MS = 700;
  var count = 0;
  var timer = null;
  var activeLink = null;

  function resetVisual() {
    if (activeLink) {
      activeLink.removeAttribute('data-tap-charge');
      var dots = activeLink.querySelector('.aira-tap-dots');
      if (dots) dots.remove();
    }
    activeLink = null;
    count = 0;
  }

  function pulse(link) {
    link.classList.remove('tap-pulse');
    void link.offsetWidth;
    link.classList.add('tap-pulse');

    var ripple = document.createElement('span');
    ripple.className = 'aira-tap-ripple';
    link.appendChild(ripple);
    setTimeout(function () { ripple.remove(); }, 700);

    link.setAttribute('data-tap-charge', String(count));

    var dots = link.querySelector('.aira-tap-dots');
    if (!dots) {
      dots = document.createElement('span');
      dots.className = 'aira-tap-dots';
      for (var i = 0; i < TAPS_NEEDED; i++) dots.appendChild(document.createElement('i'));
      link.appendChild(dots);
    }
    var marks = dots.querySelectorAll('i');
    for (var j = 0; j < marks.length; j++) {
      marks[j].classList.toggle('lit', j < count);
    }
  }

  function unlock() {
    var overlay = document.createElement('div');
    overlay.className = 'aira-unlock-flash';
    overlay.innerHTML = '<span>AIRA STUDIO</span>';
    document.body.appendChild(overlay);
    setTimeout(function () { window.location.href = '/admin.html'; }, 620);
  }

  document.addEventListener('click', function (e) {
    var link = e.target.closest('.logo-link');
    if (!link || document.querySelector('.aira-unlock-flash')) return;

    e.preventDefault();
    if (activeLink && activeLink !== link) resetVisual();
    activeLink = link;

    count += 1;
    clearTimeout(timer);
    pulse(link);

    if (count >= TAPS_NEEDED) {
      resetVisual();
      unlock();
      return;
    }

    timer = setTimeout(function () {
      var href = link.getAttribute('href') || '/';
      resetVisual();
      window.location.href = href;
    }, RESET_MS);
  }, true);
})();
