// Terapkan tema sebelum render agar tidak berkedip
(function () {
  try {
    var t = localStorage.getItem('ta_theme');
    if (t === 'dark' || t === 'light') document.documentElement.setAttribute('data-theme', t);
  } catch (e) { /* abaikan */ }
})();
