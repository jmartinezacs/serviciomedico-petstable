// =====================================================================
// Arranque, autenticación, estructura (header/menú) y enrutamiento.
// =====================================================================
import {
  sb, state, prefs, esc, icon, refreshIcons, toast, errMsg, openModal, checkForm,
  destroyCharts, APP_VERSION, TZ, navigate, avatarHTML, restyleCharts, push, emoji,
  BASE, EN_PORTAL, K_REMEMBER, K_THEME,
} from './core.js';
import { invitarAvisos } from './core.js';
import { montarAccesos } from './core.js';
import dashboard from './modules/dashboard.js';
import citas from './modules/citas.js';
import { openCitaForm } from './modules/citas.js';
import colaboradores from './modules/colaboradores.js';
import inventario from './modules/inventario.js';
import usuarios from './modules/usuarios.js';
import bitacora from './modules/bitacora.js';
import perfil from './modules/perfil.js';
import reportes from './modules/reportes.js';
import examenes from './modules/examenes.js';

// ilus: ilustración a color (public/emoji) del menú, el dock y el encabezado de la vista; icon: respaldo lucide.
// mobile: va en el dock del celular (administrador: Panel, Citas, Inventario, Perfil; usuario: Panel, Mis citas, Perfil).
const ROUTES = {
  panel:          { mod: dashboard,     icon: 'layout-dashboard', ilus: 'n_panel',         label: 'Panel',          roles: ['admin', 'usuario'], mobile: true },
  citas:          { mod: citas,         icon: 'calendar-days',    ilus: 'n_citas',         label: 'Citas',          labelUser: 'Mis citas', roles: ['admin', 'usuario'], mobile: true },
  colaboradores:  { mod: colaboradores, icon: 'users',            ilus: 'n_colaboradores', label: 'Colaboradores',  corto: 'Personal', roles: ['admin', 'usuario'] },
  inventario:     { mod: inventario,    icon: 'pill',             ilus: 'n_inventario',    label: 'Inventario',     roles: ['admin'], mobile: true },
  examenes:       { mod: examenes,      icon: 'clipboard-check',  ilus: 'n_examenes',      label: 'Exámenes médicos', corto: 'Exámenes', roles: ['admin', 'usuario'], puede: () => state.puedeExamenes },
  reportes:       { mod: reportes,      icon: 'file-spreadsheet', ilus: 'n_reportes',      label: 'Reportes',       roles: ['admin'] },
  usuarios:       { mod: usuarios,      icon: 'user-cog',         ilus: 'n_usuarios',      label: 'Usuarios',       roles: ['admin', 'usuario'] },
  bitacora:       { mod: bitacora,      icon: 'history',          ilus: 'n_bitacora',      label: 'Bitácora',       roles: ['admin'] },
  perfil:         { mod: perfil,        icon: 'circle-user',      ilus: 'n_perfil',        label: 'Mi perfil',      corto: 'Perfil', roles: ['admin', 'usuario'], mobile: true },
};

const $ = (s) => document.querySelector(s);
let current = null;
let booted = false;
let routing = false;

// ---------------- Inicio ----------------
document.getElementById('year').textContent = new Date().getFullYear();
$('#app-version').textContent = `Versión ${APP_VERSION}`;
refreshIcons();
bindGlobalEvents();

sb.auth.onAuthStateChange((event, session) => {
  // Diferir para no ejecutar consultas dentro del callback de Auth
  setTimeout(() => handleAuth(event, session), 0);
});

async function handleAuth(event, session) {
  if (event === 'PASSWORD_RECOVERY') { await recoveryFlow(); return; }
  if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') { state.session = session; return; }
  if (!session) {
    state.session = null; state.profile = null;
    showLogin(event === 'SIGNED_OUT' ? null : undefined);
    return;
  }
  if (state.session?.user?.id === session.user.id && state.profile) { state.session = session; return; }
  state.session = session;
  await loadProfileAndStart();
}

async function loadProfileAndStart() {
  try {
    const { data, error } = await sb.rpc('med_mi_perfil');
    if (error) throw error;
    const p = data?.[0];
    if (!p) {
      // Dentro del portal la sesión es la del portal: no se cierra, se vuelve al tablero con aviso
      if (EN_PORTAL) { location.replace('/#/inicio?sin=servicio-medico'); return; }
      await sb.auth.signOut({ scope: 'local' });
      showLogin('Tu cuenta no tiene acceso a Servicio Médico o está inactiva. Solicítalo a un administrador.');
      return;
    }
    state.profile = p;
    state.isAdmin = p.rol === 'admin';
    state.isMedico = state.isAdmin && !!p.es_medico;
    // Exámenes de ingreso/egreso: médico, Servicio Médico, Procesos y Mejora continua y Recursos Humanos
    state.puedeExamenes = (await sb.rpc('med_puede_examenes')).data === true;
    startApp();
  } catch (err) {
    console.error(err);
    showLogin(errMsg(err));
  }
}

function hideSplash() { $('#splash')?.classList.add('hidden'); }

function showLogin(message) {
  // El aviso de acceso denegado se conserva aunque enseguida llegue el evento de cierre de sesión
  if (!message) message = tomarErrorGoogle() || (Date.now() - (window.__avisoLogin?.t || 0) < 3000 ? window.__avisoLogin.m : message);
  if (message) window.__avisoLogin = { t: Date.now(), m: message };
  revisarGoogle();
  hideSplash();
  current?.mod?.destroy?.(); current = null; destroyCharts();
  $('#app').classList.add('hidden');
  $('#login').classList.remove('hidden');
  document.body.classList.remove('menu-open');
  const msg = $('#login-msg');
  if (message) { msg.textContent = message; msg.className = 'login-msg error'; } else { msg.className = 'login-msg hidden'; }
  const btn = $('#login-submit'); btn.disabled = false;
  btn.innerHTML = `${icon('log-in')} Entrar`;
  $('#login-remember').checked = prefs.get(K_REMEMBER) !== '0';
  refreshIcons();
  cargarAvisoPrivacidad();
}

// Enlace al aviso de privacidad (lo configura un administrador; visible sin sesión)
async function cargarAvisoPrivacidad() {
  const a = $('#login-privacy');
  try {
    const { data } = await sb.rpc('med_aviso_privacidad');
    const ok = typeof data === 'string' && /^https:\/\/\S+$/.test(data);
    if (ok) a.href = data;
    a.classList.toggle('hidden', !ok);
  } catch { a.classList.add('hidden'); }
}

// ---------------- Nueva versión publicada ----------------
// version.json se genera junto con index.html; si cambia, se ofrece recargar
let nuevaVersion = false;
async function revisarVersion() {
  if (nuevaVersion || !navigator.onLine || document.hidden) return;
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return;
    const { version } = await r.json();
    if (version && version !== APP_VERSION) {
      nuevaVersion = true;
      $('#update-ver').textContent = version;
      $('#update-bar').classList.remove('hidden');
      refreshIcons();
      // Actualización obligatoria (como en el portal): se aplica sola; si la persona está
      // escribiendo, espera a que deje el campo o la pantalla para no perder lo capturado.
      $('#update-bar [data-action="update-later"]')?.remove();
      const aplicar = () => { $('#update-bar span').textContent = `Actualizando a la versión ${version}…`; setTimeout(() => location.reload(), 1200); };
      const escribiendo = () => document.activeElement?.matches?.('input, textarea, select, [contenteditable]') || !!document.querySelector('#modal-root .modal-box');
      if (!escribiendo()) aplicar();
      else {
        const esperar = () => { if (escribiendo() && !document.hidden) return; document.removeEventListener('focusout', tarde); document.removeEventListener('visibilitychange', esperar); aplicar(); };
        const tarde = () => setTimeout(esperar, 400);
        document.addEventListener('focusout', tarde);
        document.addEventListener('visibilitychange', esperar);
      }
    }
  } catch { /* sin conexión o archivo no disponible */ }
}

// ---------------- Pantalla completa (app instalada en computadora) ----------------
// En Android el manifiesto ya abre en pantalla completa. En computadora Chrome/Edge no la
// admiten desde el manifiesto: se pide con la API Fullscreen al primer clic o tecla
// (el navegador exige una acción del usuario). Esc la quita; el botón la alterna.
const PC_INSTALADA = matchMedia('(display-mode: standalone)').matches && matchMedia('(pointer: fine)').matches
  && !!document.documentElement.requestFullscreen;
let fsMontada = false;

function entrarPantallaCompleta() {
  if (document.fullscreenElement) return;
  document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
}

function alternarPantallaCompleta() {
  if (document.fullscreenElement) { prefs.set('med.pantalla', 'no'); document.exitFullscreen().catch(() => {}); }
  else { prefs.set('med.pantalla', 'si'); entrarPantallaCompleta(); }
}

function montarPantallaCompleta() {
  if (!PC_INSTALADA || fsMontada) return;
  fsMontada = true;
  const btn = $('.fs-btn');
  btn.classList.remove('hidden');
  const pintar = () => {
    const en = !!document.fullscreenElement;
    btn.innerHTML = icon(en ? 'minimize' : 'maximize');
    btn.title = en ? 'Salir de pantalla completa' : 'Pantalla completa';
    btn.setAttribute('aria-label', btn.title);
    refreshIcons();
  };
  document.addEventListener('fullscreenchange', pintar);
  pintar();
  const auto = (e) => {
    document.removeEventListener('pointerdown', auto, true);
    document.removeEventListener('keydown', auto, true);
    if (prefs.get('med.pantalla') === 'no' || e.target.closest?.('.fs-btn')) return;
    entrarPantallaCompleta();
  };
  document.addEventListener('pointerdown', auto, true);
  document.addEventListener('keydown', auto, true);
}

// Menú de accesos del botón «+» (marca.css §31, montarAccesos de core.js): primero el registro nuevo, luego las vistas principales
function accesosApp() {
  const crear = [{ l: 'Nueva cita', ico: 'calendar-plus', accion: 'fab-cita' }];
  const fuera = ['panel', 'perfil', 'ayuda', 'usuarios', 'bitacora', 'importar'];
  const vistas = Object.entries(ROUTES).filter(([k, r]) => allowed(k) && !r.oculto && !fuera.includes(k))
    .map(([k, r]) => ({ l: r.label, ico: r.icon, go: `#/${k}` }));
  return [...crear.filter(Boolean), ...vistas].slice(0, 6);
}

function startApp() {
  // Invitación a activar las notificaciones (solo fuera del portal)
  setTimeout(() => invitarAvisos().catch(() => {}), 2500);
  hideSplash();
  $('#login').classList.add('hidden');
  $('#app').classList.remove('hidden');
  const p = state.profile;
  $('#top-avatar').outerHTML = avatarHTML(p.nombre, p.foto_url).replace('class="avatar ', 'id="top-avatar" class="avatar ');
  $('#top-name').textContent = p.nombre;
  $('#top-role').textContent = state.isAdmin ? 'Administrador' : 'Usuario';
  buildNav();
  montarAccesos(accesosApp());
  updateThemeButton();
  if (!booted) {
    booted = true;
    startClock();
    window.addEventListener('hashchange', route);
    revisarVersion();
    setInterval(revisarVersion, 10 * 60 * 1000);
    document.addEventListener('visibilitychange', revisarVersion);
  }
  closeMenu();
  montarPantallaCompleta();
  push.sincronizar();
  route();
}

// ---------------- Navegación ----------------
function allowed(name) { const r = ROUTES[name]; return !!r && r.roles.includes(state.isAdmin ? 'admin' : 'usuario') && (!r.puede || r.puede()); }
function label(r) { return !state.isAdmin && r.labelUser ? r.labelUser : r.label; }

function buildNav() {
  const items = Object.entries(ROUTES).filter(([k]) => allowed(k));
  const ico = (r) => (r.ilus ? emoji(r.ilus, 'nav-ilus') : icon(r.icon));
  $('#nav').innerHTML = items.map(([k, r]) => `<a href="#/${k}" data-route="${k}">${ico(r)}<span>${esc(label(r))}</span></a>`).join('');
  // Dock del celular: máximo 5 accesos, con la etiqueta corta cuando el nombre es largo
  const corto = (r) => (!state.isAdmin && r.labelUser ? r.labelUser : r.corto || r.label);
  $('#mobile-nav').innerHTML = items.filter(([, r]) => r.mobile).slice(0, 5)
    .map(([k, r]) => `<a href="#/${k}" data-route="${k}" title="${esc(label(r))}">${ico(r)}<span>${esc(corto(r))}</span></a>`).join('');
  refreshIcons();
}

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  return { name: path || 'panel', params: Object.fromEntries(new URLSearchParams(qs || '')) };
}

let pendingRoute = false;
async function route() {
  if (!state.profile) return;
  if (routing) { pendingRoute = true; return; }
  routing = true;
  try {
    let { name, params } = parseHash();
    if (!allowed(name)) {
      if (ROUTES[name]) toast('No tiene permiso para acceder a esa sección.', 'warning');
      name = 'panel'; params = {};
      history.replaceState(null, '', '#/panel');
    }
    current?.mod?.destroy?.();
    destroyCharts();
    const r = ROUTES[name];
    current = r;
    document.querySelectorAll('[data-route]').forEach((a) => {
      const on = a.dataset.route === name;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.title = 'Servicio Médico';
    closeMenu();
    // Contenedor nuevo en cada vista (los eventos de la vista anterior no se acumulan)
    // con la clase "entra" para su aparición suave; barra de carga mientras se arma.
    const viejo = $('#view');
    const view = viejo.cloneNode(false);
    view.classList.remove('entra');
    void view.offsetWidth;
    view.classList.add('entra');
    viejo.replaceWith(view);
    document.body.classList.add('cargando');
    window.scrollTo(0, 0);
    await r.mod.render(view, params);
    refreshIcons();
  } catch (err) {
    console.error(err);
    $('#view').innerHTML = `<div class="card">${esc(errMsg(err))}</div>`;
  } finally {
    document.body.classList.remove('cargando');
    routing = false;
    if (pendingRoute) { pendingRoute = false; route(); }
  }
}

// ---------------- Eventos globales ----------------
function bindGlobalEvents() {
  document.addEventListener('click', async (e) => {
    // Al elegir una vista del menú (aunque sea la actual) el menú se oculta
    if (e.target.closest('#nav a, #mobile-nav a')) closeMenu();
    const a = e.target.closest('[data-action]');
    if (!a) return;
    switch (a.dataset.action) {
      case 'toggle-menu': toggleMenu(); break;
      case 'close-menu': closeMenu(); break;
      case 'toggle-theme': cycleTheme(); break;
      case 'set-theme': setTheme(a.dataset.tema); break;
      case 'go-profile': navigate('#/perfil'); break;
      case 'go-home': navigate('#/panel'); break;
      case 'fab-cita': {
        // Tras registrar una cita, refrescar la vista si muestra citas
        if (await openCitaForm() && ['panel', 'citas'].includes(parseHash().name)) route();
        break;
      }
      case 'toggle-fs': alternarPantallaCompleta(); break;
      case 'logout': await logout(); break;
      case 'reload-app': location.reload(); break;
      case 'update-later': $('#update-bar').classList.add('hidden'); break;
      case 'toggle-pw': togglePw(a); break;
      case 'forgot': await forgotPassword(); break;
      case 'login-google': await loginGoogle(a); break;
      default: break;
    }
  });
  $('#login-form').addEventListener('submit', login);
  window.addEventListener('online', updateNet);
  window.addEventListener('offline', updateNet);
  updateNet();
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('menu-open') && !document.querySelector('.modal')) closeMenu();
  });
}

// Menú lateral: siempre oculto; se despliega con el botón y se cierra al elegir una vista
function setMenu(open) {
  document.body.classList.toggle('menu-open', open);
  document.querySelector('.top .menu-btn')?.setAttribute('aria-expanded', String(open));
}
function toggleMenu() { setMenu(!document.body.classList.contains('menu-open')); }
function closeMenu() { setMenu(false); }

function togglePw(btn) {
  const inp = btn.parentElement.querySelector('input');
  const show = inp.type === 'password';
  inp.type = show ? 'text' : 'password';
  btn.setAttribute('aria-label', show ? 'Ocultar contraseña' : 'Mostrar contraseña');
  btn.innerHTML = icon(show ? 'eye-off' : 'eye');
  refreshIcons();
}

function updateNet() {
  const el = $('#net-status');
  if (!el) return;
  const on = navigator.onLine;
  el.textContent = on ? 'En vivo' : 'Sin conexión';
  el.classList.toggle('off', !on);
  if (booted && !on) toast('Sin conexión. Los cambios no se guardarán hasta recuperar la red.', 'warning');
}

// Fecha completa (lunes 12 de octubre de 2026) y hora con segundos, hora de Ciudad de México
function startClock() {
  const dEl = $('#clock-date'), tEl = $('#clock-time');
  const parts = new Intl.DateTimeFormat('es-MX', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const time = new Intl.DateTimeFormat('es-MX', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const tick = () => {
    const now = new Date();
    const p = Object.fromEntries(parts.formatToParts(now).map((x) => [x.type, x.value]));
    const wd = p.weekday.charAt(0).toUpperCase() + p.weekday.slice(1);
    dEl.textContent = `${wd} ${p.day} de ${p.month} del ${p.year}`;
    tEl.textContent = time.format(now);
  };
  tick(); setInterval(tick, 1000);
}

// ---------------- Tema ----------------
function currentTheme() { return prefs.get(K_THEME) || 'system'; }
// Cambio de tema: fundido de toda la pantalla con View Transitions (lo hace el compositor, sin
// recalcular cada elemento ni dejar textos a medio color). Sin soporte o con movimiento reducido, al instante.
export function setTheme(t) {
  const ya = () => aplicarTema(t);
  if (document.startViewTransition && document.visibilityState === 'visible' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    // Un cambio rápido cancela el fundido anterior: no es un error
    const vt = document.startViewTransition(ya);
    [vt.ready, vt.finished, vt.updateCallbackDone].forEach((p) => p.catch(() => {}));
  }
  else ya();
}
function aplicarTema(t) {
  if (t === 'light' || t === 'dark') { document.documentElement.setAttribute('data-theme', t); prefs.set(K_THEME, t); }
  else { document.documentElement.removeAttribute('data-theme'); prefs.del(K_THEME); }
  updateThemeButton();
  // Solo re-colorea las gráficas (sin volver a cargar la vista): cambio inmediato
  requestAnimationFrame(restyleCharts);
}
window.__medSetTheme = setTheme;
// Si el tema sigue al sistema y éste cambia, actualizar selector y gráficas
window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
  if (currentTheme() !== 'system') return;
  updateThemeButton();
  requestAnimationFrame(restyleCharts);
});
function effectiveDark() {
  const t = currentTheme();
  return t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
}
function cycleTheme() { setTheme(effectiveDark() ? 'light' : 'dark'); }
// El selector muestra sol y luna; se resalta el modo activo
function updateThemeButton() {
  const dark = effectiveDark();
  const btn = document.querySelector('.theme-toggle');
  btn.classList.toggle('is-dark', dark);
  btn.setAttribute('aria-label', dark ? 'Modo oscuro activo. Cambiar a modo claro' : 'Modo claro activo. Cambiar a modo oscuro');
  // Selector del menú lateral (celular)
  document.querySelectorAll('.side-tema [data-tema]').forEach((b) => {
    const on = (b.dataset.tema === 'dark') === dark;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  });
}

// ---------------- Inicio de sesión con Google (Supabase Auth) ----------------
// Google solo identifica a la persona. La cuenta debe existir (el servidor impide altas nuevas:
// disparador portal_bloquear_alta_oauth) y, igual que con contraseña, después se revisa que esté
// activa y con acceso en la tabla de usuarios de esta app; si no, se cierra la sesión con un aviso.
async function loginGoogle(btn) {
  const msg = $('#login-msg');
  msg.className = 'login-msg hidden';
  prefs.set(K_REMEMBER, $('#login-remember').checked ? '1' : '0');
  btn.disabled = true;
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${location.origin}${location.pathname}`, queryParams: { prompt: 'select_account', hd: 'petstable.mx' } },
  });
  if (error) { btn.disabled = false; msg.textContent = 'No se pudo abrir Google. Intenta de nuevo.'; msg.className = 'login-msg error'; }
}
// El botón aparece solo cuando el proveedor Google está activo en Supabase (configuración pública
// de Auth); mientras no lo esté, el inicio de sesión se ve como siempre.
var googleRevisado = null;
function revisarGoogle() {
  googleRevisado ||= fetch(`${sb.supabaseUrl}/auth/v1/settings`, { headers: { apikey: sb.supabaseKey } })
    .then((r) => (r.ok ? r.json() : null)).then((s) => !!s?.external?.google).catch(() => false);
  googleRevisado.then((ok) => document.querySelectorAll('.login-o, .btn-google').forEach((el) => el.classList.toggle('hidden', !ok)));
}


// Error que Google o Supabase devuelven en la dirección (#error=… o ?error=…): se muestra una vez
// en el inicio de sesión y se limpia la dirección.
function tomarErrorGoogle() {
  const p = new URLSearchParams(location.hash.slice(1)), q = new URLSearchParams(location.search);
  const desc = p.get('error_description') || q.get('error_description') || '';
  const code = p.get('error') || q.get('error') || '';
  if (!desc && !code) return '';
  history.replaceState(history.state, '', location.pathname);
  if (/saving new user|portal_sin_registro|not allowed|signup/i.test(desc)) return 'Tu cuenta de Google no está registrada en Pet\'s Table. Pide tu acceso a un administrador.';
  if (code === 'access_denied') return 'Se canceló el inicio de sesión con Google.';
  return `No se pudo entrar con Google${desc ? `: ${desc}` : '.'}`;
}


// ---------------- Autenticación ----------------
async function login(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const msg = $('#login-msg');
  msg.className = 'login-msg hidden';
  if (!checkForm(form, {
    email: (v) => (/@petstable\.mx$/i.test(v) ? '' : 'Usa tu correo corporativo @petstable.mx.'),
  })) return;
  const btn = $('#login-submit');
  if (btn.disabled) return;
  btn.disabled = true; btn.innerHTML = '<span class="spinner sm"></span> Verificando…';
  prefs.set(K_REMEMBER, $('#login-remember').checked ? '1' : '0');
  const { error } = await sb.auth.signInWithPassword({
    email: form.email.value.trim().toLowerCase(),
    password: form.password.value,
  });
  if (error) {
    btn.disabled = false; btn.innerHTML = `${icon('log-in')} Entrar`; refreshIcons();
    msg.className = 'login-msg error';
    msg.textContent = /invalid login credentials/i.test(error.message)
      ? 'Correo o contraseña incorrectos.'
      : /email not confirmed/i.test(error.message) ? 'Tu correo aún no está confirmado. Revisa tu bandeja de entrada.'
      : /rate limit|too many/i.test(error.message) ? 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.'
      : errMsg(error);
    return;
  }
  form.password.value = '';
}

async function logout() {
  // Las notificaciones siguen activas en el dispositivo: la próxima cuenta que entre las recibe
  // scope "local": cierra solo esta sesión (otras apps de Pet's Table comparten la cuenta)
  await sb.auth.signOut({ scope: 'local' });
  // Dentro del portal se cierra la sesión del portal: se vuelve a su inicio de sesión
  if (EN_PORTAL) { location.replace('/'); return; }
  state.profile = null; state.session = null;
  history.replaceState(null, '', location.pathname);
  showLogin();
  toast('Sesión cerrada.', 'success');
}

async function forgotPassword() {
  const email = $('#login-email').value.trim();
  await openModal({
    title: 'Restablecer contraseña',
    subtitle: 'Te enviaremos un enlace a tu correo corporativo.',
    size: 'sm', submitText: 'Enviar enlace', confirmDiscard: false,
    body: `<div class="field"><label for="fp-email">Correo corporativo <span class="req">*</span></label>
      <input id="fp-email" name="email" type="email" required maxlength="120" value="${esc(email)}" placeholder="nombre@petstable.mx"></div>
      <p class="hint">Esta contraseña es la misma de tu cuenta Pet's Table en las demás aplicaciones.</p>`,
    onSubmit: async ({ form }) => {
      if (!checkForm(form, { email: (v) => (/@petstable\.mx$/i.test(v) ? '' : 'Usa tu correo @petstable.mx.') })) return false;
      const { error } = await sb.auth.resetPasswordForEmail(form.email.value.trim().toLowerCase(), { redirectTo: `${location.origin}${BASE}` });
      if (error) throw error;
      toast('Si el correo está registrado, recibirás un enlace para restablecer tu contraseña.', 'success', 7000);
    },
  });
}

async function recoveryFlow() {
  hideSplash();
  $('#login').classList.remove('hidden');
  await openModal({
    title: 'Define tu nueva contraseña', size: 'sm', submitText: 'Guardar contraseña', confirmDiscard: false,
    body: `<div class="field"><label for="np1">Nueva contraseña <span class="req">*</span></label>
        <input id="np1" name="p1" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></div>
      <div class="field"><label for="np2">Confirmar contraseña <span class="req">*</span></label>
        <input id="np2" name="p2" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></div>
      <p class="hint">Mínimo 8 caracteres. Combina letras, números y símbolos.</p>`,
    onSubmit: async ({ form }) => {
      if (!checkForm(form, { p2: (v, f) => (v !== f.p1.value ? 'Las contraseñas no coinciden.' : '') })) return false;
      const { error } = await sb.auth.updateUser({ password: form.p1.value });
      if (error) throw error;
      toast('Contraseña actualizada.', 'success');
    },
  });
  history.replaceState(null, '', location.pathname);
  const { data } = await sb.auth.getSession();
  if (data.session) { state.session = data.session; await loadProfileAndStart(); } else showLogin();
}

// Si la sesión inicial no dispara eventos (p. ej. sin sesión guardada), mostrar login
setTimeout(async () => {
  if (!$('#splash').classList.contains('hidden')) {
    const { data } = await sb.auth.getSession();
    if (!data.session) showLogin();
  }
}, 2500);

