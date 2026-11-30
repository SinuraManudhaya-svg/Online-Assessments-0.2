/* runs before the page paints: theme, colour theme, and whether to show the main loading screen */
document.documentElement.classList.add('js');
try {
  var sz = localStorage.getItem('acc_size'); if (sz) document.documentElement.dataset.size = sz;
  if (localStorage.getItem('acc_motion') === 'reduce') document.documentElement.dataset.motion = 'reduce';
  if (!sessionStorage.getItem('acc_seen') || localStorage.getItem('acc_splash') === 'always') document.documentElement.classList.add('show-splash');
  var th = localStorage.getItem('acc_theme'); if (th) document.documentElement.dataset.theme = th;
} catch (e) {}
setTimeout(function () { var s = document.getElementById('splash'); if (s) s.style.display = 'none'; }, 12000);

if ('serviceWorker' in navigator && window.isSecureContext) setTimeout(function () { navigator.serviceWorker.register('/sw.js').catch(function () {}); }, 1500);
