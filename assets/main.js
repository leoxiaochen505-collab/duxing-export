// Du Xing Trading export site — nav, year, inquiry form
(function () {
  // active nav link
  var path = location.pathname.replace(/\/index\.html$/, '/');
  document.querySelectorAll('.nav a').forEach(function (a) {
    var href = a.getAttribute('href');
    if (href === path || (href !== '/' && path.indexOf(href.replace('.html', '')) === 0)) {
      a.setAttribute('aria-current', 'page');
    }
  });

  // mobile nav
  var toggle = document.getElementById('navToggle');
  var nav = document.getElementById('nav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  // footer year
  var y = document.getElementById('year');
  if (y) y.textContent = new Date().getFullYear();

  // inquiry form
  var form = document.getElementById('inquiryForm');
  if (!form) return;

  var status = document.getElementById('formStatus');
  var submit = form.querySelector('button[type="submit"]');

  function say(kind, text) {
    if (!status) return;
    status.className = 'status ' + kind;
    status.textContent = text;
  }

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (submit.disabled) return;

    var data = Object.fromEntries(new FormData(form).entries());
    // client-side pre-check; server validates again
    if (!data.name || !data.email || !data.message) {
      say('err', 'Please fill in your name, email and message.');
      return;
    }

    submit.disabled = true;
    var label = submit.textContent;
    submit.textContent = 'Sending…';
    say('', '');

    try {
      var res = await fetch('/api/inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      var out = await res.json().catch(function () { return {}; });
      if (res.ok && out.ok) {
        form.reset();
        say('ok', 'Thank you — your inquiry is in. We reply within two business days.');
      } else {
        say('err', out.error || 'Something went wrong. Please email us directly instead.');
      }
    } catch (err) {
      say('err', 'Network error. Please email us directly instead.');
    } finally {
      submit.disabled = false;
      submit.textContent = label;
    }
  });
})();
