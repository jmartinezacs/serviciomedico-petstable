// Aplica el tema guardado antes de pintar la página (evita parpadeo) y detecta si la app
// corre dentro del Portal Pet's Table (en /servicio-medico/ en vez de /). Dentro del portal usa su
// tema (portal.theme) y su manifiesto, para que se instale el portal y no una app suelta.
(function () {
  var base = location.pathname.replace(/[^/]*$/, '') || '/';
  var portal = base !== '/';
  window.APP_BASE = base;
  window.APP_PORTAL = portal;
  if (portal) {
    document.documentElement.classList.add('en-portal');
    var m = document.querySelector('link[rel="manifest"]');
    if (m) m.setAttribute('href', '/manifest.webmanifest');
  }
  try {
    var t = localStorage.getItem(portal ? 'portal.theme' : 'med.theme');
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
  } catch (e) { /* almacenamiento no disponible: se usa el tema del sistema */ }
})();

// Petrus de diciembre (Pet's Table): del 1 de diciembre a las 00:00 al 31 a las 23:59, hora de la Ciudad
// de México, html.pt-navidad cambia a Petrus por su versión navideña en todas las apps (sección 23 de la
// marca). Se revisa cada minuto por si la app sigue abierta cuando empieza o termina diciembre.
(function () {
  function revisarNavidad() {
    var mes;
    try { mes = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Mexico_City', month: 'numeric' }).format(new Date()); } catch (e) { mes = String(new Date().getMonth() + 1); }
    document.documentElement.classList.toggle('pt-navidad', mes === '12');
  }
  revisarNavidad();
  setInterval(revisarNavidad, 60000);
})();
