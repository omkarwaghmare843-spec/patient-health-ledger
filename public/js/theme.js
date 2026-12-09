// Applies the saved (or system) theme before first paint to avoid a flash.
(function () {
  var saved = null;
  try { saved = localStorage.getItem('phl-theme'); } catch (e) { /* storage blocked */ }
  var dark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
})();
