// =====================================================================
// Núcleo compartido: cliente Supabase, estado de sesión y utilidades UI.
// =====================================================================
const cfg = window.MED_CONFIG || {};
export const TZ = 'America/Mexico_City';
export const APP_VERSION = cfg.APP_VERSION || '1.0.0';
// Dentro del Portal Pet's Table (theme-init.js lo detecta) la app vive en /servicio-medico/ y comparte
// con el portal la sesión, «Mantener sesión» y el tema; sola, en /, conserva sus llaves de siempre.
export const BASE = window.APP_BASE || '/';
export const EN_PORTAL = !!window.APP_PORTAL;
export const K_REMEMBER = EN_PORTAL ? 'portal.remember' : 'med.remember';
export const K_THEME = EN_PORTAL ? 'portal.theme' : 'med.theme';

// ---------- Almacenamiento de sesión ("Mantener sesión") ----------
function safe(fn, fallback) { try { return fn(); } catch { return fallback; } }
export const prefs = {
  get: (k) => safe(() => localStorage.getItem(k), null),
  set: (k, v) => safe(() => localStorage.setItem(k, v)),
  del: (k) => safe(() => localStorage.removeItem(k)),
};
const memory = new Map();
function activeStore() {
  const remember = prefs.get(K_REMEMBER) !== '0';
  return safe(() => (remember ? window.localStorage : window.sessionStorage), null);
}
const authStorage = {
  getItem: (k) => safe(() => activeStore()?.getItem(k), null) ?? memory.get(k) ?? null,
  setItem: (k, v) => { if (safe(() => (activeStore()?.setItem(k, v), true), false) !== true) memory.set(k, v); },
  removeItem: (k) => { memory.delete(k); safe(() => localStorage.removeItem(k)); safe(() => sessionStorage.removeItem(k)); },
};

if (!window.supabase || !cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) {
  throw new Error('Configuración de Supabase no disponible.');
}
export const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: authStorage, storageKey: EN_PORTAL ? 'portal-auth' : 'med-auth' },
});

export const state = { session: null, profile: null, isAdmin: false, isMedico: false };
// Funciones que un módulo publica para otro sin importarlo (evita dependencias circulares)
export const ganchos = {};

// ---------- Formato y fechas ----------
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function todayISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
export function nowHHMM() {
  return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
}
export function addDays(iso, n) {
  const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
export function isoDow(iso) { const d = new Date(iso + 'T12:00:00Z').getUTCDay(); return d === 0 ? 7 : d; }
export function isWeekday(iso) { const d = isoDow(iso); return d >= 1 && d <= 5; }
export const fmtDate = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
export const fmtTime = (t) => (t ? String(t).slice(0, 5) : '—');
export function fmtDateTime(ts) {
  if (!ts) return '—';
  return new Intl.DateTimeFormat('es-MX', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ts));
}
export function fmtLongDate(iso) {
  return new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso + 'T12:00:00Z'));
}
export function monthShort(iso) {
  return new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', month: 'short' }).format(new Date(iso + 'T12:00:00Z')).replace('.', '');
}
export const fmtNum = (n) => new Intl.NumberFormat('es-MX').format(Number(n || 0));

// ---------- Inventario en doble unidad ----------
// La existencia se guarda en unidad mínima (tableta, ml…); "contenido_empaque" = unidades por caja/frasco.
export function plural(w, n) {
  w = String(w || '');
  if (Math.abs(Number(n)) === 1 || /^(ml|mg|g|l|kg|mcg|ui)$/i.test(w)) return w;
  if (/[aeiouáéíóú]$/i.test(w)) return `${w}s`;
  if (/z$/i.test(w)) return `${w.slice(0, -1)}ces`;
  return `${w}es`;
}
export const cantUnidad = (n, unidad) => `${fmtNum(n)} ${plural(unidad, n)}`;
// "3 cajas" · "2 cajas + 15 tabletas" · "menos de 1 caja"
export function equivEmpaque(n, m) {
  const c = Number(m?.contenido_empaque) || 1;
  n = Math.abs(Number(n) || 0);
  if (c <= 1 || !n) return '';
  const e = Math.floor(n / c), r = n % c;
  if (!e) return `menos de 1 ${m.empaque}`;
  return r ? `${fmtNum(e)} ${plural(m.empaque, e)} + ${cantUnidad(r, m.unidad)}` : `${fmtNum(e)} ${plural(m.empaque, e)}`;
}
// Celda estándar: el inventario se lleva siempre en una sola unidad (tableta, pieza, tubo…)
export function existenciaHTML(n, m, cls = '') {
  return `<b class="${cls}">${esc(cantUnidad(n, m.unidad))}</b>`;
}
export function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
}
// Inicio del día (MX, UTC-6 sin horario de verano desde 2022) en ISO para filtrar timestamps
export const dayStartTs = (iso) => `${iso}T00:00:00-06:00`;
export const dayEndTs = (iso) => `${addDays(iso, 1)}T00:00:00-06:00`;

// ---------- Catálogos de negocio ----------
export const SLOTS = (() => {
  const out = [];
  for (let m = 9 * 60; m <= 17 * 60 + 40; m += 20) out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  return out;
})();
// Bloque de la agenda al que pertenece una hora libre del médico (10:05 → 10:00).
// Fuera de 09:00–17:59 devuelve la misma hora (no corresponde a ningún bloque).
export function slotDe(hhmm) {
  if (!hhmm) return hhmm;
  const [h, m] = String(hhmm).slice(0, 5).split(':').map(Number);
  const t = h * 60 + m;
  if (t < 9 * 60 || t >= 18 * 60) return String(hhmm).slice(0, 5);
  const s = 9 * 60 + Math.floor((t - 9 * 60) / 20) * 20;
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
export const MOTIVOS = {
  consulta_general: 'Consulta general', malestar: 'Malestar', curacion: 'Curación',
  seguimiento: 'Seguimiento', toma_signos: 'Toma de signos vitales', otro: 'Otro',
};
export const ESTADOS = {
  pendiente: { label: 'Pendiente', cls: 'warn', icon: 'clock' },
  confirmada: { label: 'Confirmada', cls: 'info', icon: 'calendar-check' },
  atendida: { label: 'Atendida', cls: 'ok', icon: 'check-circle-2' },
  cancelada: { label: 'Cancelada', cls: 'gray', icon: 'x-circle' },
  no_asistio: { label: 'No asistió', cls: 'bad', icon: 'user-x' },
};
export const pill = (text, cls = 'gray') => `<span class="pill ${cls}">${esc(text)}</span>`;
export const icon = (name, cls = '') => `<i data-lucide="${name}"${cls ? ` class="${cls}"` : ''}></i>`;
// Ilustración a color propia (fuentes/ilustraciones.src → public/emoji), decorativa
// ---------------- Imágenes realistas (estándar Pet's Table, fase 2) ----------------
// Las ilustraciones se pueden sustituir por imágenes realistas en public/iconos3d/<nombre>.webp
// (256 × 256, fondo transparente; ver el README de esa carpeta). Solo se usan los nombres listados en
// ICONOS_3D; los demás conservan su ilustración. Si una imagen no carga, vuelve sola a la ilustración.
export const ICONOS_3D = new Set([ // Paquete de imágenes realistas (v1, 53 imágenes)
  'activo', 'apariencia', 'apto', 'atrasada', 'buscar_vacio', 'caducado', 'calendario', 'camara', 'candado',
  'celular', 'cita_atendida', 'cita_cancelada', 'cita_confirmada', 'cita_no_asistio', 'cita_nueva',
  'cita_pendiente', 'comida_medico', 'corazon', 'correo', 'equipo', 'estetoscopio', 'examen_egreso',
  'examen_ingreso', 'gafete', 'grafica', 'huella', 'inactivo', 'instalar', 'insumo', 'kpi_hoy', 'libro',
  'llave', 'monitor', 'n_alerta', 'n_avisos', 'n_ayuda', 'n_bitacora', 'n_catalogos', 'n_citas',
  'n_colaboradores', 'n_examenes', 'n_inventario', 'n_panel', 'n_perfil', 'n_reportes', 'n_usuarios', 'no_apto',
  'paquete', 'pastilla', 'personas', 'por_caducar', 'reloj', 'sin_servicio', 'stock_bajo', 'tableta', 'tema',
  'urgente',
]);
const ICO3D_VER = '24';
export function con3d(n) { return !!n && ICONOS_3D.has(n); }
document.addEventListener('error', (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !img.classList.contains('ico3d') || !img.dataset.respaldo) return;
  const r = img.dataset.respaldo; delete img.dataset.respaldo; img.classList.remove('ico3d'); img.src = r;
}, true);
export const emoji = (slug, cls = '') => (con3d(slug)
  ? `<img class="emoji ico3d ${cls}" src="iconos3d/${slug}.webp?v=${ICO3D_VER}" data-respaldo="emoji/${slug}.svg" alt="" aria-hidden="true" loading="lazy" decoding="async">`
  : `<img class="emoji ${cls}" src="emoji/${slug}.svg" alt="" aria-hidden="true" loading="lazy" decoding="async">`);
// Ilustración de cada estado de cita (etiquetas de estado y KPI)
export const ILUS_ESTADO = { pendiente: 'cita_pendiente', confirmada: 'cita_confirmada', atendida: 'cita_atendida', cancelada: 'cita_cancelada', no_asistio: 'cita_no_asistio' };
export const estadoPill = (e) => `<span class="pill ${ESTADOS[e]?.cls || 'gray'} con-ilus">${ILUS_ESTADO[e] ? emoji(ILUS_ESTADO[e], 'pill-ilus') : ''}${esc(ESTADOS[e]?.label || e)}</span>`;
export const urgentePill = () => `<span class="pill bad con-ilus">${emoji('urgente', 'pill-ilus')}Urgente</span>`;

// Indicador (Panel). tono: orange, green, red, blue o violet. ilus: ilustración de public/emoji.
// texto: el valor es una palabra. barra: porcentaje 0 a 100. go: ruta al pulsar (data-dash del Panel).
export function kpiHTML({ tono, ico = 'circle', ilus = '', label, valor, desc, go = '', texto = false, barra = null, extra = '' }) {
  const link = go ? ` data-dash="${esc(go)}" role="link" tabindex="0"` : '';
  return `<div class="kx t-${tono}${texto ? ' texto' : ''}${go ? ' go' : ''}${extra ? ` ${extra}` : ''}"${link}>
    <span class="kx-ico${ilus ? ' ilus-box' : ''}" aria-hidden="true">${ilus ? emoji(ilus, 'ilus') : icon(ico)}</span>
    <div class="kx-top"><small>${esc(label)}</small></div>
    <strong${texto ? '' : ' data-cifra'} title="${esc(valor)}">${esc(valor)}</strong><span class="kx-desc">${esc(desc)}</span>
    ${barra !== null ? `<span class="kx-barra" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, barra))}%"></i></span>` : ''}
    ${go ? `<span class="kx-go">Ver detalle ${icon('arrow-right')}</span>` : ''}</div>`;
}
// Las cifras cuentan desde 0 (1,832 · 95.0% · 6.4%), una vez por montaje. Sin animación si el usuario la reduce.
export function animarCifras(raiz) {
  if (!raiz || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // Si la pestaña está oculta, requestAnimationFrame no corre: se usa un temporizador
  const cuadro = (fn) => (document.hidden ? setTimeout(() => fn(performance.now()), 16) : requestAnimationFrame(fn));
  raiz.querySelectorAll('[data-cifra]').forEach((el) => {
    const m = el.textContent.trim().match(/^([\d,]+)(\.\d+)?(%?)$/);
    if (!m) return;
    const fin = Number(`${m[1].replace(/,/g, '')}${m[2] || ''}`), dec = m[2] ? m[2].length - 1 : 0, suf = m[3];
    if (!fin) return;
    const fmt = new Intl.NumberFormat('es-MX', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    const t0 = performance.now(), dur = 900;
    const paso = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - (1 - k) ** 3;
      el.textContent = `${fmt.format(fin * e)}${suf}`;
      if (k < 1 && el.isConnected) cuadro(paso);
    };
    cuadro(paso);
  });
}
export function refreshIcons() { try { window.lucide?.createIcons(); } catch { /* sin íconos */ } }

export function sanitizeSearch(q) { return String(q || '').replace(/[%,()*\\"'`;:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60); }
export function debounce(fn, ms = 300) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

// ---------- Errores ----------
const CONSTRAINT_MSG = {
  citas_med_bloque_uk: 'Ese horario ya está ocupado. Elija otro.',
  citas_med_dia_habil_ck: 'Las citas solo pueden agendarse de lunes a viernes.',
  citas_med_horario_ck: 'El horario debe estar entre 09:00 y 17:40 en bloques de 20 minutos.',
  colaboradores_med_num_uk: 'Ya existe un colaborador con ese número de empleado.',
  medicamentos_med_clave_uk: 'Ya existe un medicamento con esa clave.',
  areas_med_nombre_uk: 'Ya existe un área con ese nombre.',
  usuarios_med_email_uk: 'Ese correo ya está registrado.',
  usuarios_med_email_check: 'El correo debe ser del dominio @petstable.mx.',
  dias_sin_servicio_med_dia_uk: 'Ese día ya está marcado como sin servicio.',
  dias_sin_servicio_med_horas_ck: 'La hora final debe ser posterior a la inicial.',
  config_med_aviso_url_check: 'La dirección del aviso de privacidad debe empezar con https://',
  config_med_dias_cobertura_check: 'La cobertura objetivo debe estar entre 7 y 365 días.',
};
export function errMsg(err) {
  if (!err) return 'Ocurrió un error inesperado.';
  const msg = err.message || String(err);
  for (const [k, v] of Object.entries(CONSTRAINT_MSG)) if (msg.includes(k) || err.details?.includes?.(k)) return v;
  if (err.code === '23505') return 'El registro ya existe (dato duplicado).';
  if (err.code === '23503') return 'No se puede eliminar porque tiene registros relacionados. Puede desactivarlo en su lugar.';
  if (err.code === '23514') return 'Algún dato no cumple las reglas de validación.';
  if (err.code === '42501') return msg.includes('permission denied') || msg.includes('row-level security') ? 'No tiene permiso para realizar esta acción.' : msg;
  if (err.code === 'P0001') return msg;
  if (/row-level security|permission denied|Unauthorized/i.test(msg)) return 'No tiene permiso para realizar esta acción.';
  if (/exceeded the maximum allowed size|Payload too large/i.test(msg)) return 'El archivo es demasiado grande.';
  if (err.code === 'PGRST301' || /JWT expired|invalid JWT/i.test(msg)) return 'Su sesión expiró. Vuelva a iniciar sesión.';
  if (/Failed to fetch|NetworkError|Load failed|network/i.test(msg)) return 'No hay conexión con el servidor. Verifique su red e intente de nuevo.';
  return msg;
}
// Lanza el error de una respuesta de Supabase
export function must(res) { if (res.error) throw res.error; return res; }

// ---------- Toasts ----------
export function toast(message, type = 'info', ms = 4200) {
  const root = document.getElementById('toasts');
  const el = document.createElement('div');
  const ic = { success: 'check-circle-2', error: 'alert-octagon', warning: 'alert-triangle', info: 'info' }[type] || 'info';
  el.className = `toast ${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.innerHTML = `${icon(ic)}<div class="t-body">${esc(message)}</div><button type="button" aria-label="Cerrar">${icon('x')}</button>`;
  el.querySelector('button').addEventListener('click', () => el.remove());
  root.appendChild(el); refreshIcons();
  setTimeout(() => el.remove(), type === 'error' ? Math.max(ms, 7000) : ms);
}

// ---------- Modales ----------
let modalDepth = 0;
export function openModal({ title, subtitle = '', body = '', submitText = 'Guardar', onSubmit = null, size = '', danger = false, onOpen = null, confirmDiscard = true }) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    const wrap = document.createElement('div');
    wrap.className = 'modal';
    wrap.innerHTML = `
      <form class="modal-box ${size}" role="dialog" aria-modal="true" aria-labelledby="mt-${modalDepth}" novalidate>
        <header class="modal-head">
          <div><h3 id="mt-${modalDepth}">${esc(title)}</h3>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>
          <button type="button" class="icon-btn" data-close aria-label="Cerrar">${icon('x')}</button>
        </header>
        <div class="modal-body">${body}</div>
        <footer class="modal-foot">
          ${onSubmit
            ? `<div class="form-error" role="alert"></div>
               <button type="button" class="btn secondary" data-close>Cancelar</button>
               <button type="submit" class="btn ${danger ? 'danger' : 'primary'}" data-submit>${esc(submitText)}</button>`
            : `<button type="button" class="btn secondary" data-close>Cerrar</button>`}
        </footer>
      </form>`;
    modalDepth++;
    root.appendChild(wrap);
    document.body.classList.add('modal-open');
    const form = wrap.querySelector('form');
    const errBox = wrap.querySelector('.form-error');
    let dirty = false, busy = false, result;
    form.addEventListener('input', () => { dirty = true; });

    const finish = () => {
      wrap.remove(); modalDepth--;
      document.removeEventListener('keydown', onKey);
      if (!root.children.length) document.body.classList.remove('modal-open');
      resolve(result);
    };
    const close = async (force = false) => {
      if (busy) return;
      if (!force && dirty && onSubmit && confirmDiscard) {
        const ok = await confirmDialog({ title: '¿Descartar cambios?', message: 'Hay información capturada que no se ha guardado.', confirmText: 'Descartar', danger: true });
        if (!ok) return;
      }
      finish();
    };
    const onKey = (e) => { if (e.key === 'Escape' && root.lastElementChild === wrap) { e.preventDefault(); close(); } };
    document.addEventListener('keydown', onKey);
    wrap.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });

    const ctx = {
      form, wrap,
      setError: (m) => { if (errBox) errBox.textContent = m || ''; },
      close: (value) => { result = value; finish(); },
    };
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!onSubmit || busy) return;
      ctx.setError('');
      const btn = form.querySelector('[data-submit]');
      busy = true; btn.disabled = true;
      const label = btn.innerHTML; btn.innerHTML = `<span class="spinner sm"></span> Guardando…`;
      try {
        const r = await onSubmit(ctx);
        if (r !== false) { result = r === undefined ? true : r; busy = false; finish(); return; }
      } catch (err) {
        console.error(err);
        ctx.setError(errMsg(err));
      }
      busy = false; btn.disabled = false; btn.innerHTML = label; refreshIcons();
    });
    refreshIcons();
    onOpen?.(ctx);
    setTimeout(() => form.querySelector('input:not([type=hidden]):not([disabled]), select, textarea')?.focus({ preventScroll: true }), 30);
  });
}

// Confirmación (opcionalmente con texto obligatorio, p. ej. motivo de cancelación)
export function confirmDialog({ title, message = '', confirmText = 'Confirmar', danger = false, input = null }) {
  const body = `<p style="margin:0 0 6px">${esc(message)}</p>
    ${input ? `<div class="field"><label for="cd-input">${esc(input.label)} ${input.required ? '<span class="req">*</span>' : ''}</label>
      <textarea id="cd-input" name="value" maxlength="${input.maxlength || 300}" ${input.required ? 'required' : ''} placeholder="${esc(input.placeholder || '')}"></textarea></div>` : ''}`;
  return openModal({
    title, body, submitText: confirmText, danger, size: 'sm', confirmDiscard: false,
    onSubmit: ({ form }) => {
      if (input) {
        if (!checkForm(form)) return false;
        return { value: form.elements.value.value.trim() };
      }
      return true;
    },
  }).then((r) => r || false);
}

// ---------- Validación de formularios ----------
function validityMessage(el) {
  const v = el.validity;
  if (v.valueMissing) return 'Campo obligatorio.';
  if (v.typeMismatch) return el.type === 'email' ? 'Correo electrónico inválido.' : 'Formato inválido.';
  if (v.patternMismatch) return el.dataset.patternMsg || 'Formato inválido.';
  if (v.tooShort) return `Mínimo ${el.minLength} caracteres.`;
  if (v.tooLong) return `Máximo ${el.maxLength} caracteres.`;
  if (v.rangeUnderflow) return `El valor mínimo es ${el.min}.`;
  if (v.rangeOverflow) return `El valor máximo es ${el.max}.`;
  if (v.stepMismatch) return 'Use un número entero.';
  if (v.badInput) return 'Valor inválido.';
  return 'Valor inválido.';
}
export function fieldError(el, msg) {
  const field = el.closest('.field') || el.parentElement;
  field.classList.add('invalid');
  const s = document.createElement('small'); s.className = 'field-error'; s.textContent = msg;
  field.appendChild(s);
}
export function clearErrors(form) {
  form.querySelectorAll('.field-error').forEach((e) => e.remove());
  form.querySelectorAll('.invalid').forEach((e) => e.classList.remove('invalid'));
}
export function checkForm(form, custom = {}) {
  clearErrors(form);
  let first = null;
  for (const el of form.elements) {
    if (!el.name || el.disabled || el.type === 'button' || el.type === 'submit') continue;
    let msg = '';
    if (el.required && typeof el.value === 'string' && el.type !== 'radio' && !el.value.trim()) msg = 'Campo obligatorio.';
    else if (el.willValidate && !el.checkValidity()) msg = validityMessage(el);
    if (!msg && custom[el.name]) msg = custom[el.name](el.value, form) || '';
    if (msg && !el.closest('.field')?.classList.contains('invalid')) { fieldError(el, msg); first ??= el; }
  }
  if (first) (first._cs?.btn || first).focus();
  return !first;
}
export function formValues(form) {
  const o = {};
  for (const [k, v] of new FormData(form).entries()) o[k] = typeof v === 'string' ? v.trim() : v;
  return o;
}
export const nullIfEmpty = (v) => (v === '' || v === undefined ? null : v);

// Contadores de caracteres en textareas con data-counter
export function bindCounters(root) {
  root.querySelectorAll('textarea[maxlength][data-counter]').forEach((ta) => {
    const lab = root.querySelector(`label[for="${ta.id}"]`);
    if (!lab) return;
    const c = document.createElement('span'); c.className = 'counter'; lab.appendChild(c);
    const upd = () => { c.textContent = `${ta.value.length}/${ta.maxLength}`; };
    ta.addEventListener('input', upd); upd();
  });
}

// ---------- Estados vacíos ----------
// Ilustración a color de cada estado vacío según el ícono que pide el módulo
const ILUS_VACIO = {
  inbox: 'paquete', 'search-x': 'buscar_vacio', calendar: 'calendario', 'calendar-off': 'sin_servicio', 'calendar-x': 'cita_cancelada',
  history: 'n_bitacora', 'pie-chart': 'grafica', 'bar-chart-3': 'grafica', pill: 'pastilla', 'shield-check': 'apto', stethoscope: 'estetoscopio',
  users: 'n_colaboradores', 'building-2': 'personas', 'clipboard-check': 'n_examenes', layers: 'paquete', 'arrow-left-right': 'n_inventario', 'user-cog': 'n_usuarios',
};
export function emptyState({ ico = 'inbox', title, text = '', action = '' }) {
  const il = ILUS_VACIO[ico];
  return `<div class="empty"><div class="empty-ico${il ? ' ilus' : ''}">${il ? emoji(il) : icon(ico)}</div><b>${esc(title)}</b>${text ? `<p>${esc(text)}</p>` : ''}${action}</div>`;
}
export function errorState(err, retryAction = 'retry') {
  return `<div class="empty error"><div class="empty-ico ilus">${emoji('n_alerta')}</div><b>No se pudo cargar la información</b><p>${esc(errMsg(err))}</p>
    <button class="btn secondary" data-action="${retryAction}">${icon('refresh-cw')} Reintentar</button></div>`;
}

// ---------- Tabla con paginación y orden en servidor ----------
export class DataTable {
  /**
   * @param {HTMLElement} el contenedor
   * @param {{columns: Array, fetch: Function, pageSize?: number, sort?: {key:string, asc:boolean}, empty?: object, rowKey?: string, onRowClick?: Function}} opts
   * columns: [{ key, label, sort?: 'columna', cls?, render(row) }]
   * fetch({ from, to, sort, filters }) => Promise<{ rows, count }>
   */
  constructor(el, opts) {
    this.el = el; this.o = opts;
    this.page = 1; this.size = opts.pageSize || prefsNum('med.pagesize', 10);
    this.sort = opts.sort || null; this.filters = {};
    this.rows = []; this.count = 0; this.token = 0;
    el.addEventListener('click', (e) => this.onClick(e));
    el.addEventListener('change', (e) => {
      if (e.target.matches('[data-pagesize]')) { this.size = Number(e.target.value); prefs.set('med.pagesize', String(this.size)); this.page = 1; this.load(); }
    });
  }
  setFilters(f) { this.filters = { ...this.filters, ...f }; this.page = 1; return this.load(); }
  row(id) { return this.rows.find((r) => String(r[this.o.rowKey || 'id']) === String(id)); }
  onClick(e) {
    const th = e.target.closest('th[data-sort]');
    if (th) {
      const key = th.dataset.sort;
      this.sort = this.sort?.key === key ? { key, asc: !this.sort.asc } : { key, asc: true };
      this.page = 1; this.load(); return;
    }
    const pg = e.target.closest('[data-page]');
    if (pg && !pg.disabled) { this.page = Number(pg.dataset.page); this.load(); return; }
    if (e.target.closest('[data-action="retry"]')) { this.load(); return; }
    // Fila completa clicable (opcional): abre el detalle salvo que se pulse un botón o control
    const tr = this.o.onRowClick && e.target.closest('tbody tr[data-id]');
    if (tr && !e.target.closest('button, a, input, select, textarea, label')) {
      const r = this.row(tr.dataset.id);
      if (r && !String(window.getSelection?.() || '')) this.o.onRowClick(r);
    }
  }
  async load() {
    const t = ++this.token;
    const from = (this.page - 1) * this.size, to = from + this.size - 1;
    if (!this.rendered) this.el.innerHTML = this.skeleton();
    else this.el.querySelector('.table-wrap')?.classList.add('table-loading');
    try {
      const { rows, count } = await this.o.fetch({ from, to, sort: this.sort, filters: this.filters });
      if (t !== this.token) return;
      this.rows = rows || []; this.count = count ?? this.rows.length;
      const pages = Math.max(1, Math.ceil(this.count / this.size));
      if (this.page > pages && this.count > 0) { this.page = pages; return this.load(); }
      this.render();
    } catch (err) {
      if (t !== this.token) return;
      console.error(err);
      this.rendered = false;
      this.el.innerHTML = errorState(err);
      refreshIcons();
    }
  }
  skeleton() {
    return `<div class="table-wrap"><table class="table"><tbody>${Array.from({ length: 5 }, () => `<tr>${this.o.columns.map(() => '<td><div class="skeleton"></div></td>').join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  render() {
    const { columns, empty } = this.o;
    if (!this.rows.length) {
      const filtered = Object.values(this.filters).some((v) => v !== '' && v != null && v !== false);
      this.el.innerHTML = emptyState(filtered
        ? { ico: 'search-x', title: 'Sin resultados', text: 'No hay registros que coincidan con los filtros aplicados.' }
        : (empty || { title: 'Sin registros' }));
      this.rendered = false; refreshIcons(); return;
    }
    const head = columns.map((c) => {
      const sorted = c.sort && this.sort?.key === c.sort;
      const ind = c.sort ? `<span class="sort-ind">${sorted ? (this.sort.asc ? '▲' : '▼') : '↕'}</span>` : '';
      return `<th class="${c.cls || ''} ${c.sort ? 'sortable' : ''} ${sorted ? 'sorted' : ''}" ${c.sort ? `data-sort="${c.sort}" aria-sort="${sorted ? (this.sort.asc ? 'ascending' : 'descending') : 'none'}"` : ''}>${esc(c.label)}${ind}</th>`;
    }).join('');
    const body = this.rows.map((r) => `<tr data-id="${esc(r[this.o.rowKey || 'id'])}"${this.o.onRowClick ? ' class="row-click" title="Ver detalle"' : ''}>${columns.map((c) =>
      `<td class="${c.cls || ''}" data-label="${esc(c.label)}"><div class="td-in">${c.render ? c.render(r) : esc(r[c.key])}</div></td>`).join('')}</tr>`).join('');
    const pages = Math.max(1, Math.ceil(this.count / this.size));
    const from = (this.page - 1) * this.size + 1, to = Math.min(this.count, this.page * this.size);
    this.el.innerHTML = `
      <div class="table-wrap responsive"><table class="table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>
      <div class="pager">
        <span>Mostrando <b>${fmtNum(from)}–${fmtNum(to)}</b> de <b>${fmtNum(this.count)}</b></span>
        <div class="pager-ctrl">
          <label class="sr-only" for="ps-${this.token}">Registros por página</label>
          <select id="ps-${this.token}" data-pagesize>${[10, 25, 50].map((n) => `<option value="${n}" ${n === this.size ? 'selected' : ''}>${n} por página</option>`).join('')}</select>
          <button class="icon-btn" data-page="1" ${this.page <= 1 ? 'disabled' : ''} aria-label="Primera página">${icon('chevrons-left')}</button>
          <button class="icon-btn" data-page="${this.page - 1}" ${this.page <= 1 ? 'disabled' : ''} aria-label="Página anterior">${icon('chevron-left')}</button>
          <span>Pág. ${this.page} / ${pages}</span>
          <button class="icon-btn" data-page="${this.page + 1}" ${this.page >= pages ? 'disabled' : ''} aria-label="Página siguiente">${icon('chevron-right')}</button>
          <button class="icon-btn" data-page="${pages}" ${this.page >= pages ? 'disabled' : ''} aria-label="Última página">${icon('chevrons-right')}</button>
        </div>
      </div>`;
    this.rendered = true;
    refreshIcons();
  }
}
function prefsNum(k, d) { const n = Number(prefs.get(k)); return [10, 25, 50].includes(n) ? n : d; }

// Aplica orden y rango a una consulta de Supabase
export function paged(q, { from, to, sort }, extraOrder = []) {
  if (sort) q = q.order(sort.key, { ascending: sort.asc, nullsFirst: false });
  for (const [k, asc] of extraOrder) q = q.order(k, { ascending: asc });
  return q.range(from, to);
}

// ---------- Gráficas ----------
const charts = new Set();
const chartConfigs = new WeakMap();
export function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
export const PALETTE = ['#C8102E', '#1BC7C7', '#0B2235', '#1BB56F', '#7A5BE6', '#F58020', '#FFB020', '#5B8DEF'];
// Etiquetas de datos (se dibujan en el canvas, así que también aparecen al
// guardar la imagen): en barras, el valor junto al extremo de la barra en color
// de texto; en dona, el valor dentro de los segmentos grandes y el total al centro.
const FUENTE = 'Inter, Segoe UI, system-ui, sans-serif';
const fmtN = (v) => new Intl.NumberFormat('es-MX').format(v);
const etiquetasDatos = {
  id: 'medEtiquetas',
  afterDatasetsDraw(chart) {
    const tipo = chart.config.type;
    if (!['bar', 'doughnut', 'pie'].includes(tipo)) return;
    const { ctx } = chart;
    const zoom = !!chart.canvas.dataset.zoom;
    const horiz = chart.options.indexAxis === 'y';
    const area = chart.chartArea;
    ctx.save();
    ctx.textBaseline = 'middle';
    chart.data.datasets.forEach((ds, di) => {
      const meta = chart.getDatasetMeta(di);
      if (meta.hidden || meta.type === 'line') return;
      meta.data.forEach((el, i) => {
        const v = Number(ds.data[i]);
        if (!v || el.hidden) return;
        const label = fmtN(v);
        ctx.font = `800 ${zoom ? 15 : 11}px ${FUENTE}`;
        ctx.textAlign = 'center';
        let x, y, dentro = true;
        if (tipo === 'bar') {
          // Dentro de la barra (blanco con sombra) si cabe; si no, una píldora junto al extremo
          const p = el.getProps(['x', 'y', 'base'], true);
          const ancho = ctx.measureText(label).width + 10;
          const largo = horiz ? Math.abs(p.x - p.base) : Math.abs(p.base - p.y);
          dentro = largo >= (horiz ? ancho + 4 : 20);
          if (dentro) { x = horiz ? p.x - ancho / 2 - 2 : p.x; y = horiz ? p.y : p.y + 11; }
          else { x = horiz ? Math.min(p.x + ancho / 2 + 8, area.right + 30) : p.x; y = horiz ? p.y : p.y - 13; }
        } else {
          if (el.circumference < 0.35) return;
          ({ x, y } = el.tooltipPosition(true));
        }
        if (dentro) {
          ctx.shadowColor = 'rgba(9, 13, 18, .45)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(label, x, y);
          ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
        } else {
          // Píldora del color de la tarjeta con borde del color de la barra
          const w = ctx.measureText(label).width + 12, h = zoom ? 22 : 18;
          const col = baseDe(ds.medBase, i);
          ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
          ctx.fillStyle = cssVar('--card') || '#FFFFFF'; ctx.fill();
          ctx.lineWidth = 1.5; ctx.strokeStyle = typeof col === 'string' ? col : '#94A3B8'; ctx.stroke();
          ctx.fillStyle = cssVar('--text') || '#172431';
          ctx.fillText(label, x, y + 0.5);
        }
      });
    });
    // Total al centro de la dona
    if (tipo === 'doughnut' && area) {
      const total = (chart.data.datasets[0]?.data || []).reduce((s, n, i) => s + (chart.getDataVisibility(i) ? Number(n) || 0 : 0), 0);
      const cx = (area.left + area.right) / 2, cy = (area.top + area.bottom) / 2;
      ctx.textAlign = 'center';
      ctx.fillStyle = cssVar('--text') || '#172431';
      ctx.font = `800 ${zoom ? 38 : 26}px ${FUENTE}`;
      ctx.fillText(fmtN(total), cx, cy - (zoom ? 8 : 5));
      ctx.fillStyle = cssVar('--muted') || '#687B8C';
      ctx.font = `600 ${zoom ? 14 : 11}px ${FUENTE}`;
      ctx.fillText(chart.options.plugins?.medCentro?.label || 'Total', cx, cy + (zoom ? 20 : 14));
    }
    ctx.restore();
  },
};
// Sombreado de las barras: degradado a lo largo de cada barra (de la base al
// extremo) y una sombra suave debajo. Los colores de `config` se quedan como hex
// para que la vista ampliada pueda copiarlos.
const mezclar = (hex, con, t) => {
  const c = (h, i) => parseInt(h.slice(i, i + 2), 16);
  const canal = (i) => Math.round(c(hex, i) + (c(con, i) - c(hex, i)) * t).toString(16).padStart(2, '0');
  return `#${canal(1)}${canal(3)}${canal(5)}`;
};
const baseDe = (color, i) => (Array.isArray(color) ? color[(i || 0) % color.length] : color);
function degradadoBarra(color, horiz) {
  return (ctx) => {
    const base = baseDe(color, ctx.dataIndex);
    const { chart } = ctx;
    const eje = chart.scales?.[horiz ? 'x' : 'y'];
    if (!chart.chartArea || !eje || ctx.dataIndex === undefined || typeof base !== 'string' || !base.startsWith('#')) return base;
    const p0 = eje.getPixelForValue(0), p1 = eje.getPixelForValue(Number(ctx.dataset.data[ctx.dataIndex]) || 0);
    if (!Number.isFinite(p0) || !Number.isFinite(p1) || p0 === p1) return base;
    const g = horiz ? chart.ctx.createLinearGradient(p0, 0, p1, 0) : chart.ctx.createLinearGradient(0, p0, 0, p1);
    g.addColorStop(0, mezclar(base, '#000000', 0.16));
    g.addColorStop(1, mezclar(base, '#FFFFFF', 0.26));
    return g;
  };
}
const sombraMarcas = {
  id: 'medSombra',
  beforeDatasetDraw(chart) {
    const { ctx } = chart;
    ctx.save();
    ctx.shadowColor = 'rgba(11, 34, 53, .24)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 3;
  },
  afterDatasetDraw(chart) { chart.ctx.restore(); },
};
// Gráficas con muchas categorías: en la tarjeta se ven unas cuantas barras (o meses) y el resto se
// desplaza; al ampliarla (pantalla completa) se ven todas. Pastel y dona no cambian.
function graficaDesplazable(canvas, config) {
  if (canvas.dataset.zoom) return;
  let inner = canvas.parentElement?.classList.contains('chart-inner') ? canvas.parentElement : null;
  const box = inner ? inner.parentElement : canvas.parentElement;
  if (!box) return;
  const tipos = [config.type, ...(config.data?.datasets || []).map((d) => d.type)].filter(Boolean);
  const n = config.data?.labels?.length || 0, horiz = config.options?.indexAxis === 'y';
  const conEjes = !tipos.some((t) => ['pie', 'doughnut', 'polarArea', 'radar', 'bubble', 'scatter'].includes(t));
  const paso = horiz ? 34 : tipos.includes('bar') ? 56 : 44;
  const disponible = horiz ? box.clientHeight : box.clientWidth;
  const necesario = n * paso + (horiz ? 70 : 90);
  const quitar = () => { if (inner) { inner.replaceWith(canvas); inner = null; } box.classList.remove('chart-desliza', 'chart-desliza-h', 'chart-desliza-v'); };
  if (!conEjes || !n || !disponible || necesario <= disponible + 8) { quitar(); return; }
  if (!inner) { inner = document.createElement('div'); inner.className = 'chart-inner'; canvas.replaceWith(inner); inner.append(canvas); }
  inner.style.cssText = horiz ? `position:relative;width:100%;height:${necesario}px` : `position:relative;height:100%;width:${necesario}px`;
  box.classList.add('chart-desliza', horiz ? 'chart-desliza-v' : 'chart-desliza-h');
  if (!box.dataset.desliza) {
    box.dataset.desliza = '1';
    box.addEventListener('scroll', () => { const v = box.classList.contains('chart-desliza-v'); box.classList.toggle('al-final', v ? box.scrollTop + box.clientHeight >= box.scrollHeight - 4 : box.scrollLeft + box.clientWidth >= box.scrollWidth - 4); }, { passive: true });
  }
}
// ---------- Plus de las gráficas (04/12/2026) ----------
// 1) Línea punteada de promedio (o de meta, si la gráfica trae options._meta) en barras y líneas de una serie.
// 2) Comparación con el periodo anterior junto al título cuando las categorías son meses.
// 3) La barra mayor resalta: las demás se suavizan un poco.
// 4) El recuadro de información dice qué porcentaje del total representa cada valor.
// Se desactivan por gráfica con options._sinPromedio, _sinComparar, _sinResaltar o dataset._sinTotal.
// (Chart.js descarta las opciones que empiezan con «_»: los complementos las leen de canvas.__ptCfg.)
const fmtG = (v) => new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 }).format(v);
const numerosG = (ds) => (ds?.data || []).map((v) => (v && typeof v === 'object' ? Number(v.y ?? v.x) : Number(v)));
const apiladaG = (chart) => !!(chart.options.scales?.x?.stacked || chart.options.scales?.y?.stacked);
function unaSerieG(chart) {
  const vis = chart.data.datasets.filter((d, i) => !chart.getDatasetMeta(i).hidden);
  return vis.length === 1 && !vis[0].stack && !apiladaG(chart) ? vis[0] : null;
}
const sinEjesG = (t) => ['pie', 'doughnut', 'polarArea', 'radar'].includes(t);
const lineaPromedio = {
  id: 'ptPromedio',
  afterDatasetsDraw(chart) {
    const o = chart.canvas.__ptCfg?.options || {};
    if (sinEjesG(chart.config.type) || o._sinPromedio) return;
    const ds = unaSerieG(chart); if (!ds) return;
    const vals = numerosG(ds).filter(Number.isFinite);
    const meta = Number(o._meta), hayMeta = o._meta !== undefined && Number.isFinite(meta);
    if (vals.length < 3 && !hayMeta) return;
    const v = hayMeta ? meta : vals.reduce((s, n) => s + n, 0) / vals.length;
    if (!hayMeta && !v) return;
    const horiz = chart.options.indexAxis === 'y', eje = horiz ? chart.scales.x : chart.scales.y;
    if (!eje) return;
    const p = eje.getPixelForValue(v), { left, right, top, bottom } = chart.chartArea;
    if (p < (horiz ? left : top) - 1 || p > (horiz ? right : bottom) + 1) return;
    const { ctx } = chart, z = chart.canvas.dataset.zoom ? 1.3 : 1;
    const col = hayMeta ? '#15A34A' : '#0F9488';
    ctx.save();
    ctx.setLineDash([6, 5]); ctx.lineWidth = 1.6; ctx.strokeStyle = col;
    ctx.beginPath(); if (horiz) { ctx.moveTo(p, top); ctx.lineTo(p, bottom); } else { ctx.moveTo(left, p); ctx.lineTo(right, p); } ctx.stroke();
    ctx.setLineDash([]);
    const txt = `${hayMeta ? 'Meta' : 'Promedio'} ${fmtG(v)}${ds._sufijo || ''}`;
    ctx.font = `700 ${10.5 * z}px Inter, Segoe UI, system-ui, sans-serif`;
    const w = ctx.measureText(txt).width + 14 * z, h = 18 * z;
    let x = horiz ? Math.min(p + 4, right - w) : left + 6, y = horiz ? top - h - 2 : p - h - 4;
    if (y < 0) y = horiz ? top : p + 4;
    ctx.fillStyle = col; ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, h / 2); else ctx.rect(x, y, w, h);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x + w / 2, y + h / 2 + 0.5);
    ctx.restore();
  },
};
const resaltaMayor = {
  id: 'ptMayor',
  afterDatasetsDraw(chart) {
    if (chart.config.type !== 'bar' || chart.canvas.__ptCfg?.options?._sinResaltar) return;
    const ds = unaSerieG(chart); if (!ds) return;
    const vals = numerosG(ds); if (vals.filter((n) => n > 0).length < 3) return;
    const max = Math.max(...vals.filter(Number.isFinite));
    if (vals.filter((n) => n === max).length > 1) return;
    const meta = chart.getDatasetMeta(chart.data.datasets.indexOf(ds));
    const { ctx } = chart, horiz = chart.options.indexAxis === 'y';
    const fondo = getComputedStyle(document.documentElement).getPropertyValue('--card').trim() || '#FFFFFF';
    ctx.save(); ctx.globalAlpha = 0.3; ctx.fillStyle = fondo;
    meta.data.forEach((el, i) => {
      if (vals[i] === max || !vals[i]) return;
      const p = el.getProps(['x', 'y', 'base', 'width', 'height'], true);
      if (horiz) ctx.fillRect(Math.min(p.x, p.base), p.y - p.height / 2, Math.abs(p.x - p.base), p.height);
      else ctx.fillRect(p.x - p.width / 2, Math.min(p.y, p.base), p.width, Math.abs(p.base - p.y));
    });
    ctx.restore();
  },
};
function etiquetaTooltip(c) {
  const ds = c.dataset, t = c.chart.config.type, dona = sinEjesG(t);
  const v = c.parsed && typeof c.parsed === 'object' ? (c.chart.options.indexAxis === 'y' ? c.parsed.x : c.parsed.y) : c.parsed;
  const nombre = dona ? c.label : ds.label || '';
  let s = ` ${nombre ? `${nombre}: ` : ''}${c.formattedValue}${ds._sufijo || ''}`;
  const vals = numerosG(ds).filter(Number.isFinite);
  const tot = vals.reduce((a, n) => a + n, 0);
  const aplica = !ds._sinTotal && !ds._porcentaje && !String(ds._sufijo || '').includes('%') && (dona || (ds.type || t) === 'bar') && vals.every((n) => n >= 0) && vals.length > 1;
  if (aplica && tot > 0 && Number(v) >= 0) s += ` · ${fmtG((Number(v) / tot) * 100)}% del total`;
  return s;
}
const MES_G = /^(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)[a-z]*\.?(\s|$|\d|-)|^\d{4}-\d{2}/i;
function comparativoGrafica(canvas, config) {
  if (canvas.dataset.zoom) return;
  const h = canvas.closest('.card')?.querySelector('.card-head h3, .card-head h2');
  if (!h) return;
  h.querySelector('.pt-delta')?.remove();
  if (config.options?._sinComparar || sinEjesG(config.type)) return;
  const labels = (config.data?.labels || []).map((l) => String(Array.isArray(l) ? l.join(' ') : l).trim());
  if (labels.length < 3 || !labels.slice(-3).every((l) => MES_G.test(l))) return;
  const vis = (config.data.datasets || []).filter((d) => !d.hidden);
  if (vis.length !== 1) return;
  const vals = numerosG(vis[0]), n = vals.length, a = vals[n - 1], b = vals[n - 2];
  if (!Number.isFinite(a) || !Number.isFinite(b)) return;
  const pct = b ? ((a - b) / Math.abs(b)) * 100 : null;
  const sube = a > b, igual = a === b;
  const s = document.createElement('span');
  s.className = `pt-delta ${igual ? 'igual' : sube ? 'sube' : 'baja'}`;
  s.title = `${labels[n - 1]}: ${fmtG(a)} · ${labels[n - 2]}: ${fmtG(b)}`;
  s.textContent = igual ? `= igual que ${labels[n - 2]}` : `${sube ? '▲' : '▼'} ${pct === null ? fmtG(Math.abs(a - b)) : `${fmtG(Math.abs(pct))}%`} vs. ${labels[n - 2]}`;
  h.append(s);
}
export function makeChart(canvas, config) {
  if (!window.Chart || !canvas) return null;
  canvas.__ptCfg = config;
  graficaDesplazable(canvas, config);
  const muted = cssVar('--muted') || '#687B8C', line = cssVar('--line') || '#E3EAEF', text = cssVar('--text') || '#172431', card = cssVar('--card') || '#FFFFFF';
  window.Chart.defaults.font.family = FUENTE;
  window.Chart.defaults.color = muted;
  const dona = config.type === 'doughnut' || config.type === 'pie';
  const horiz = config.options?.indexAxis === 'y';
  const varias = (config.data?.datasets || []).length > 1;
  // Marcas: barras con extremo redondeado (la base queda recta), separación
  // entre barras y segmentos de dona separados por una línea del color de fondo
  (config.data?.datasets || []).forEach((d) => {
    if (config.type === 'bar' && !d.type) Object.assign(d, { borderRadius: d.stack ? 4 : 8, borderSkipped: 'start', categoryPercentage: varias ? 0.72 : 0.78, barPercentage: varias ? 0.86 : 0.9 });
    // Separación entre segmentos del color de la tarjeta (nunca bordes blancos en oscuro)
    if (dona) Object.assign(d, { borderWidth: 3, borderColor: card, hoverOffset: 8, borderRadius: config.type === 'doughnut' ? 6 : 0 });
  });
  // Móvil: menos marcas y letra compacta
  const chico = (canvas.parentElement?.clientWidth || canvas.clientWidth || 600) < 420;
  const fTick = { size: chico ? 10.5 : 11, weight: '500' };
  const ejeValor = { grid: { color: line, drawTicks: false, lineWidth: 1 }, border: { display: false, dash: [3, 5] }, ticks: { color: muted, precision: 0, padding: chico ? 6 : 8, maxTicksLimit: chico ? 5 : 8, font: fTick }, beginAtZero: true, grace: '8%' };
  const ejeCategoria = { grid: { display: false }, border: { display: false }, ticks: { color: horiz ? text : muted, padding: 6, font: horiz ? { size: chico ? 11 : 12, weight: '600' } : fTick } };
  const { legend: legendCfg, ...otrosPlugins } = config.options?.plugins || {};
  const data = config.type !== 'bar' ? config.data : {
    ...config.data,
    datasets: config.data.datasets.map((d) => ({ ...d, medBase: d.backgroundColor, backgroundColor: degradadoBarra(d.backgroundColor, horiz) })),
  };
  const c = new window.Chart(canvas, {
    ...config,
    data,
    plugins: [...(config.plugins || []), sombraMarcas, lineaPromedio, resaltaMayor, etiquetasDatos],
    options: {
      responsive: true, maintainAspectRatio: false,
      animation: { duration: 750, easing: 'easeOutCubic' },
      transitions: { active: { animation: { duration: 160 } } },
      interaction: { mode: dona ? 'point' : 'index', intersect: dona, axis: horiz ? 'y' : 'x' },
      layout: { padding: dona ? 6 : horiz ? { top: 12, right: 34, bottom: 2, left: 4 } : { top: 22, right: 10, bottom: 2, left: 4 } },
      plugins: {
        ...otrosPlugins,
        legend: {
          display: dona || varias,
          position: dona ? 'bottom' : 'top', align: dona ? 'center' : 'end',
          labels: { color: text, boxWidth: 8, boxHeight: 8, usePointStyle: true, pointStyle: 'circle', padding: chico ? 12 : 16, font: { size: chico ? 11 : 12, weight: '600' } },
          ...(legendCfg || {}),
        },
        tooltip: {
          backgroundColor: 'rgba(17, 17, 19, .96)', borderColor: 'rgba(255, 255, 255, .14)', borderWidth: 1,
          titleColor: '#FFFFFF', bodyColor: '#E2E2E5', footerColor: '#A2A2A6',
          padding: { x: 12, y: 10 }, cornerRadius: 10, caretSize: 5, caretPadding: 8, boxPadding: 5, usePointStyle: true, animation: { duration: 140 },
          titleFont: { size: 12, weight: '700' }, bodyFont: { size: 12, weight: '500' }, titleMarginBottom: 6, bodySpacing: 4,
          callbacks: dona ? {
            label: (ctx) => {
              const tot = ctx.dataset.data.reduce((s, n) => s + (Number(n) || 0), 0);
              return ` ${ctx.label}: ${fmtN(ctx.parsed)} (${tot ? Math.round((ctx.parsed / tot) * 100) : 0}%)`;
            },
          } : {
            label: etiquetaTooltip,
            // El cuadro de color del tooltip va liso (el degradado es de la barra)
            labelColor: (ctx) => {
              const b = baseDe(ctx.dataset.medBase, ctx.dataIndex);
              return { backgroundColor: b, borderColor: b };
            },
          },
        },
      },
      scales: dona ? {} : {
        x: { ...(horiz ? ejeValor : ejeCategoria), ...(config.options?.scales?.x || {}) },
        y: { ...(horiz ? ejeCategoria : ejeValor), ...(config.options?.scales?.y || {}) },
      },
      ...(config.options?.indexAxis ? { indexAxis: config.options.indexAxis } : {}),
      ...(dona ? { cutout: '66%' } : {}),
    },
  });
  charts.add(c);
  comparativoGrafica(canvas, config);
  chartConfigs.set(c, config);
  // El recuadro de información se oculta al salir de la gráfica (no se queda fijo)
  const ocultar = () => { try { c.setActiveElements([]); c.tooltip?.setActiveElements([], { x: 0, y: 0 }); c.update('none'); } catch { /* gráfica destruida */ } };
  canvas.addEventListener('mouseleave', ocultar);
  canvas.addEventListener('pointerleave', ocultar);
  canvas.addEventListener('blur', ocultar);
  return c;
}
// Paleta categórica (validada para daltonismo en claro y oscuro): siempre en este orden, nunca cíclica
const PALETA_CAT = { claro: ['#2A78D6', '#EB6834', '#1BAF7A', '#EDA100', '#E87BA4', '#008300', '#6250D6', '#E34948'], oscuro: ['#3987E5', '#D95926', '#199E70', '#C98500', '#D55181', '#008300', '#9085E9', '#E66767'] };
export const temaOscuro = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
export const paletaCat = () => PALETA_CAT[temaOscuro() ? 'oscuro' : 'claro'];
// Cambio de tema inmediato: re-colorea las gráficas sin volver a consultar datos
export function restyleCharts() {
  const muted = cssVar('--muted'), line = cssVar('--line'), text = cssVar('--text'), card = cssVar('--card');
  charts.forEach((c) => {
    try {
      const o = c.options;
      const horiz = o.indexAxis === 'y';
      if (o.plugins?.legend?.labels) o.plugins.legend.labels.color = text;
      for (const [k, s] of Object.entries(o.scales || {})) {
        const categoria = horiz ? k === 'y' : k === 'x';
        if (s.ticks) s.ticks.color = categoria && horiz ? text : muted;
        if (s.grid) s.grid.color = line;
      }
      if (['doughnut', 'pie'].includes(c.config.type)) c.data.datasets.forEach((d) => { d.borderColor = card; });
      c.update('none');
    } catch { /* gráfica ya destruida */ }
  });
}
export function destroyCharts() { charts.forEach((c) => { try { c.destroy(); } catch { /* ya destruida */ } }); charts.clear(); }

// ---------- Gráfica ampliada ----------
// Al tocar o hacer clic en una gráfica se abre sola, en grande, sobre un fondo
// limpio (útil para tomar captura) y con la opción de guardarla como imagen.
let zoomAbierto = null;
export function ampliarGrafica(canvas) {
  const orig = window.Chart?.getChart(canvas);
  const config = orig && chartConfigs.get(orig);
  if (!config || zoomAbierto) return;
  const card = canvas.closest('.card');
  const titulo = card?.querySelector('.card-head h3')?.textContent.trim() || canvas.getAttribute('aria-label') || 'Gráfica';
  const sub = card?.querySelector('.card-head p')?.textContent.trim() || '';
  const total = card?.querySelector('.card-head .total-badge')?.textContent.trim() || '';
  const ov = document.createElement('div');
  ov.className = 'chart-zoom';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', titulo);
  ov.innerHTML = `
    <div class="cz-card">
      <div class="cz-head">
        <div class="cz-tit"><h2>${esc(titulo)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}${total ? `<span class="total-badge">${esc(total)}</span>` : ''}</div>
        <div class="cz-acts">
          <button type="button" class="btn secondary" data-cz="png">${icon('image-down')} <span>Guardar imagen</span></button>
          <button type="button" class="icon-btn" data-cz="cerrar" aria-label="Cerrar" title="Cerrar (Esc)">${icon('x')}</button>
        </div>
      </div>
      <div class="cz-body"><canvas data-zoom="1" role="img" aria-label="${esc(titulo)}"></canvas></div>
      <div class="cz-pie"><span>Servicio Médico · Pet's Table</span><span class="cz-girar">${icon('smartphone')} Gira el teléfono para verla más grande</span></div>
    </div>`;
  document.body.appendChild(ov);
  document.body.classList.add('modal-open');
  refreshIcons();
  const cfg = { ...config, data: JSON.parse(JSON.stringify(config.data)) };
  cfg.data.datasets?.forEach((d) => { if (d.maxBarThickness) d.maxBarThickness = Math.round(d.maxBarThickness * 1.8); });
  const zc = makeChart(ov.querySelector('canvas'), cfg);
  charts.delete(zc);
  // Letras más grandes en la vista ampliada
  try {
    for (const s of Object.values(zc.options.scales || {})) if (s.ticks) s.ticks.font = { size: 14, weight: '600' };
    if (zc.options.plugins?.legend?.labels) zc.options.plugins.legend.labels.font = { size: 14 };
    zc.update('none');
  } catch { /* opciones no disponibles */ }
  const cerrar = () => {
    document.removeEventListener('keydown', onKey);
    try { zc.destroy(); } catch { /* ya destruida */ }
    ov.remove();
    if (!document.querySelector('.modal')) document.body.classList.remove('modal-open');
    zoomAbierto = null;
    canvas.focus?.();
  };
  const onKey = (e) => { if (e.key === 'Escape') cerrar(); };
  document.addEventListener('keydown', onKey);
  ov.addEventListener('click', (e) => {
    if (e.target === ov || e.target.closest('[data-cz="cerrar"]')) cerrar();
    else if (e.target.closest('[data-cz="png"]')) guardarGrafica(zc, titulo, [sub, total].filter(Boolean).join(' · '));
  });
  zoomAbierto = cerrar;
  ov.querySelector('[data-cz="cerrar"]').focus();
}
export function cerrarGraficaAmpliada() { zoomAbierto?.(); }
window.addEventListener('hashchange', () => zoomAbierto?.());

// Imagen PNG con título, subtítulo y la gráfica sobre fondo sólido
async function guardarGrafica(chart, titulo, sub) {
  const src = chart.canvas, esc2 = 2;
  const w = src.width, h = src.height, pad = 24 * esc2, top = (sub ? 78 : 56) * esc2;
  const c = document.createElement('canvas');
  c.width = w + pad * 2; c.height = h + top + pad;
  const ctx = c.getContext('2d');
  ctx.fillStyle = cssVar('--card') || '#FFFFFF';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = cssVar('--text') || '#172431';
  ctx.font = `800 ${22 * esc2}px Inter, Segoe UI, system-ui, sans-serif`;
  ctx.textBaseline = 'top';
  ctx.fillText(titulo, pad, pad);
  if (sub) {
    ctx.fillStyle = cssVar('--muted') || '#687B8C';
    ctx.font = `500 ${14 * esc2}px Inter, Segoe UI, system-ui, sans-serif`;
    ctx.fillText(sub, pad, pad + 32 * esc2);
  }
  ctx.drawImage(src, pad, top);
  const nombre = `${titulo.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'grafica'}.png`;
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  if (!blob) { toast('No se pudo generar la imagen.', 'error'); return; }
  const file = new File([blob], nombre, { type: 'image/png' });
  // En celulares: compartir / guardar en fotos; en computadora: descarga directa
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: titulo }); return; } catch (err) { if (err?.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('Imagen de la gráfica guardada.', 'success');
}
document.addEventListener('click', (e) => {
  const box = e.target.closest('.chart-box');
  const cv = box?.querySelector('canvas');
  if (cv && !e.target.closest('.chart-zoom')) ampliarGrafica(cv);
});
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.chart-box')) { e.preventDefault(); const cv = e.target.querySelector('canvas'); if (cv) ampliarGrafica(cv); }
});

// ---------- Catálogos en caché ligera ----------
let areasCache = null;
export async function getAreas({ force = false, soloActivas = false } = {}) {
  if (!areasCache || force) {
    const { data, error } = await sb.from('areas_med').select('id, nombre, activo').order('nombre');
    if (error) throw error;
    areasCache = data;
  }
  return soloActivas ? areasCache.filter((a) => a.activo) : areasCache;
}
export function invalidateAreas() { areasCache = null; }
// Agrega a un <select> de áreas la opción "+ Registrar nueva área…" (solo administradores
// pueden crear áreas); la nueva área queda seleccionada sin salir del formulario.
// ---------- Puestos ----------
// No hay tabla de puestos: el catálogo son los puestos de los colaboradores
// activos (Auxiliar de producción, Auxiliar de logística, Inspector de calidad…).
let puestosCache = null;
export async function getPuestos() {
  if (!puestosCache) {
    const { data } = must(await sb.from('colaboradores_med').select('puesto').eq('activo', true).not('puesto', 'is', null).limit(5000));
    puestosCache = [...new Set((data || []).map((r) => r.puesto.trim().replace(/\s+/g, ' ')).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  }
  return puestosCache;
}
export function invalidatePuestos() { puestosCache = null; }
export function puestoOptionsHTML(puestos, actual = '') {
  const lista = actual && !puestos.includes(actual) ? [...puestos, actual].sort((a, b) => a.localeCompare(b, 'es')) : puestos;
  return `<option value="">Selecciona…</option>${lista.map((p) => `<option value="${esc(p)}" ${p === actual ? 'selected' : ''}>${esc(p)}</option>`).join('')}`;
}
// Opción "+ Otro puesto…" (escribe uno nuevo) y sugerencia "Auxiliar de <área>"
// al elegir el área cuando aún no hay puesto.
export function permitirNuevoPuesto(select, areaSelect = null) {
  if (!select) return;
  select.insertAdjacentHTML('beforeend', '<option value="__nuevo">+ Otro puesto…</option>');
  let prev = select.value;
  select.addEventListener('change', async () => {
    if (select.value !== '__nuevo') { prev = select.value; return; }
    const nuevo = await openModal({
      title: 'Otro puesto', size: 'sm', submitText: 'Usar este puesto', confirmDiscard: false,
      body: `<div class="field"><label for="np-nombre">Nombre del puesto <span class="req">*</span></label>
        <input id="np-nombre" name="nombre" required minlength="2" maxlength="100" autocomplete="off" placeholder="Ej. Auxiliar de mantenimiento"></div>`,
      onSubmit: async ({ form }) => {
        if (!checkForm(form, { nombre: (v) => (/[<>{}]/.test(v) ? 'El puesto contiene caracteres no permitidos.' : '') })) return false;
        const n = form.elements.nombre.value.trim().replace(/\s+/g, ' ');
        return n.charAt(0).toUpperCase() + n.slice(1);
      },
    });
    if (typeof nuevo === 'string' && nuevo) {
      let o = [...select.options].find((x) => x.value.toLowerCase() === nuevo.toLowerCase());
      if (!o) { o = new Option(nuevo, nuevo); select.insertBefore(o, select.querySelector('option[value="__nuevo"]')); }
      prev = o.value;
    }
    select.value = prev;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  areaSelect?.addEventListener('change', () => {
    if (select.value || !areaSelect.value || areaSelect.value.startsWith('__')) return;
    const area = areaSelect.options[areaSelect.selectedIndex]?.textContent.trim().toLowerCase();
    const o = [...select.options].find((x) => x.value.toLowerCase() === `auxiliar de ${area}`);
    if (o) { select.value = o.value; prev = o.value; }
  });
}

export function permitirNuevaArea(select) {
  if (!state.isAdmin || !select) return;
  select.insertAdjacentHTML('beforeend', '<option value="__nueva">+ Registrar nueva área…</option>');
  let prev = select.value;
  select.addEventListener('change', async () => {
    if (select.value !== '__nueva') { prev = select.value; return; }
    const nueva = await openModal({
      title: 'Nueva área', size: 'sm', submitText: 'Registrar área', confirmDiscard: false,
      body: `<div class="field"><label for="na-nombre">Nombre del área <span class="req">*</span></label>
        <input id="na-nombre" name="nombre" required minlength="2" maxlength="80" autocomplete="off"></div>`,
      onSubmit: async ({ form }) => {
        if (!checkForm(form)) return false;
        const nombre = form.elements.nombre.value.trim().replace(/\s+/g, ' ');
        const { data } = must(await sb.from('areas_med').insert({ nombre }).select('id, nombre').single());
        invalidateAreas();
        toast(`Área "${data.nombre}" registrada.`, 'success');
        return data;
      },
    });
    if (nueva?.id) {
      select.insertBefore(new Option(nueva.nombre, nueva.id), select.querySelector('option[value="__nueva"]'));
      prev = nueva.id;
    }
    select.value = prev;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

// ---------- Días u horarios sin servicio (festivos, ausencias del médico) ----------
// Hora de comida del médico (Usuarios → Configuración); se lee una vez por sesión
let comidaP = null;
export function getComida() {
  comidaP ||= sb.from('config_med').select('comida_inicio, comida_fin').eq('id', 1).maybeSingle()
    .then(({ data }) => (data?.comida_inicio ? { inicio: fmtTime(data.comida_inicio), fin: fmtTime(data.comida_fin) } : null))
    .catch(() => { comidaP = null; return null; });
  return comidaP;
}
export function olvidarComida() { comidaP = null; }
// Incluye la hora de comida de cada día hábil como un bloqueo más (comida: false la omite)
export async function getBloqueos(desde, hasta = desde, { comida = true } = {}) {
  const [{ data, error }, com] = await Promise.all([
    sb.from('dias_sin_servicio_med').select('id, fecha, hora_inicio, hora_fin, tipo, motivo')
      .gte('fecha', desde).lte('fecha', hasta).order('fecha').order('hora_inicio', { nullsFirst: true }),
    comida ? getComida() : null,
  ]);
  if (error) throw error;
  if (!com) return data;
  const out = [...data];
  for (let d = desde; d <= hasta; d = addDays(d, 1)) {
    if (isWeekday(d)) out.push({ id: `comida-${d}`, fecha: d, hora_inicio: com.inicio, hora_fin: com.fin, tipo: 'comida', motivo: 'Hora de comida' });
  }
  return out;
}
// Bloqueo que afecta a un horario (o al día completo si hora es null)
export function bloqueoDe(bloqueos, fecha, hora = null) {
  return bloqueos.find((b) => b.fecha === fecha && (!b.hora_inicio
    || (hora && hora >= fmtTime(b.hora_inicio) && hora < fmtTime(b.hora_fin)))) || null;
}
export const bloqueoTxt = (b) => (b.hora_inicio ? `${fmtTime(b.hora_inicio)} a ${fmtTime(b.hora_fin)} h` : 'Todo el día');

// ---------- Exportación de archivos ----------
// Lee todas las filas de una consulta en páginas de 1,000 (límite del servidor)
export async function fetchAll(build, max = 50000) {
  const out = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await build().range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}
// CSV compatible con Excel (UTF-8 con BOM, separado por comas)
export function toCSV(rows, cols) {
  const cell = (v) => {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') return String(v);
    // Evita que Excel interprete texto como fórmula
    const s = /^[=+\-@\t\r]/.test(String(v)) ? `'${v}` : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [cols.map((c) => cell(c.label)).join(','), ...rows.map((r) => cols.map((c) => cell(c.get(r))).join(','))].join('\r\n');
}
// ---------- Exportar a Excel (.xlsx sin librerías) ----------
// Toda descarga CSV sale como libro .xlsx: encabezado verde fijo, filtro y anchos de columna.
// Se abre en Excel y en Google Sheets (Archivo › Importar o subiéndolo a Drive).
export function descargar(nombre, contenido, tipo = 'text/csv;charset=utf-8') {
  if (typeof contenido === 'string' && /^text\/csv/.test(tipo)) {
    contenido = xlsxDeFilas(csvAFilas(contenido), String(nombre).replace(/\.csv$/i, ''));
    nombre = String(nombre).replace(/\.csv$/i, '') + '.xlsx';
    tipo = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  const url = URL.createObjectURL(contenido instanceof Blob ? contenido : new Blob([contenido], { type: tipo }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
// Lee el CSV que arma toCSV (comillas dobles, BOM, «'» que evita fórmulas)
export function csvAFilas(t) {
  t = String(t).replace(/^﻿/, '');
  const filas = []; let fila = [], c = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { fila.push(c); c = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; fila.push(c); filas.push(fila); fila = []; c = ''; }
    else c += ch;
  }
  if (c !== '' || fila.length) { fila.push(c); filas.push(fila); }
  return filas.map((f) => f.map((v) => (/^'[=+\-@\t\r]/.test(v) ? v.slice(1) : v)));
}
const XLSX_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function xlsxZip(archivos) {
  const enc = new TextEncoder(); const partes = []; const central = []; let pos = 0;
  const u16 = (v) => [v & 255, (v >>> 8) & 255]; const u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  for (const [ruta, texto] of archivos) {
    const nom = enc.encode(ruta); const dat = enc.encode(texto);
    let crc = 0xFFFFFFFF; for (let i = 0; i < dat.length; i++) crc = XLSX_CRC[(crc ^ dat[i]) & 255] ^ (crc >>> 8); crc = (crc ^ 0xFFFFFFFF) >>> 0;
    const comun = [...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(dat.length), ...u32(dat.length), ...u16(nom.length), ...u16(0)];
    const loc = new Uint8Array([...u32(0x04034B50), ...comun]);
    partes.push(loc, nom, dat);
    central.push(new Uint8Array([...u32(0x02014B50), ...u16(20), ...comun, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(pos)]), nom);
    pos += loc.length + nom.length + dat.length;
  }
  const tam = central.reduce((s, p) => s + p.length, 0);
  const fin = new Uint8Array([...u32(0x06054B50), ...u16(0), ...u16(0), ...u16(archivos.length), ...u16(archivos.length), ...u32(tam), ...u32(pos), ...u16(0)]);
  return new Blob([...partes, ...central, fin], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
export function xlsxDeFilas(filas, hoja = 'Datos') {
  const x = (s) => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const col = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const nCols = Math.max(1, ...filas.map((f) => f.length));
  const anchos = Array.from({ length: nCols }, (_, j) => Math.min(60, Math.max(10, ...filas.slice(0, 400).map((f) => String(f[j] ?? '').length + 2))));
  const esNum = (v) => /^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(v);
  const filasXml = filas.map((f, i) => `<row r="${i + 1}">${f.map((v, j) => {
    const ref = `${col(j)}${i + 1}`; const s = i === 0 ? ' s="1"' : '';
    if (v === '' || v == null) return i === 0 ? `<c r="${ref}"${s}/>` : '';
    if (i > 0 && esNum(v)) return `<c r="${ref}"><v>${v}</v></c>`;
    return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const ult = `${col(nCols - 1)}${Math.max(1, filas.length)}`;
  const nombreHoja = x(String(hoja).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Datos');
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${anchos.map((w, j) => `<col min="${j + 1}" max="${j + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${filasXml}</sheetData>${filas.length > 1 ? `<autoFilter ref="A1:${ult}"/>` : ''}</worksheet>`;
  const estilos = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF188038"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>';
  return xlsxZip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${nombreHoja}" sheetId="1" r:id="rId1"/></sheets>${filas.length > 1 ? `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${nombreHoja.replace(/'/g, "''")}'!$A$1:$${col(nCols - 1)}$${filas.length}</definedName></definedNames>` : ''}</workbook>`],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/worksheets/sheet1.xml', sheet],
    ['xl/styles.xml', estilos],
  ]);
}
// Ícono de Google Sheets para los botones de exportar (hoja verde con su cuadrícula blanca)
export const ICONO_SHEETS = '<svg class="ico-sheets" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 2H6.2A2.2 2.2 0 0 0 4 4.2v15.6A2.2 2.2 0 0 0 6.2 22h11.6a2.2 2.2 0 0 0 2.2-2.2V7.5Z" fill="#0F9D58"/><path d="M14.5 2v4.3c0 .7.5 1.2 1.2 1.2H20Z" fill="#87CEAC"/><path d="M7.6 10.6h8.8v7.2H7.6Zm1.3 1.3v1.6h2.4v-1.6Zm3.7 0v1.6h2.5v-1.6Zm-3.7 2.9v1.7h2.4v-1.7Zm3.7 0v1.7h2.5v-1.7Z" fill="#fff"/></svg>';

// ---------- Fotos de usuario ----------
// Avatar con foto (si existe) y respaldo de iniciales cuando la imagen no carga
export function avatarHTML(nombre, fotoUrl, cls = '') {
  const ini = esc(initials(nombre));
  if (fotoUrl && /^https:\/\//.test(fotoUrl)) {
    return `<span class="avatar has-img ${cls}" data-ini="${ini}"><img src="${esc(fotoUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`;
  }
  return `<span class="avatar ${cls}">${ini}</span>`;
}
document.addEventListener('error', (e) => {
  const img = e.target;
  if (img?.tagName === 'IMG' && img.parentElement?.classList.contains('avatar')) {
    const span = img.parentElement; span.classList.remove('has-img'); span.textContent = span.dataset.ini || '?';
  }
}, true);

export const FOTO_MAX_MB = 5;
// Recorta al centro, reduce a 320×320 y convierte a JPEG antes de subir (fotos ligeras)
export async function prepararFoto(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('La foto debe ser JPG, PNG o WEBP.');
  if (file.size > FOTO_MAX_MB * 1024 * 1024) throw new Error(`La foto no debe superar ${FOTO_MAX_MB} MB.`);
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('No se pudo leer la imagen.')); i.src = url; });
    const s = Math.min(img.naturalWidth, img.naturalHeight), size = 320;
    const c = document.createElement('canvas'); c.width = size; c.height = size;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
    return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('No se pudo procesar la imagen.'))), 'image/jpeg', 0.86));
  } finally { URL.revokeObjectURL(url); }
}
export async function subirFoto(blob) {
  const path = `${crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2)}.jpg`;
  const { error } = await sb.storage.from('avatares_med').upload(path, blob, { contentType: 'image/jpeg', upsert: false, cacheControl: '31536000' });
  if (error) throw error;
  return sb.storage.from('avatares_med').getPublicUrl(path).data.publicUrl;
}
// Borra una foto anterior solo si pertenece al bucket propio (nunca toca "avatares")
export async function borrarFotoPropia(url) {
  const m = /\/storage\/v1\/object\/public\/avatares_med\/(.+)$/.exec(url || '');
  if (m) await sb.storage.from('avatares_med').remove([decodeURIComponent(m[1])]).catch(() => {});
}

// ---------- Menús desplegables con el estilo del sistema ----------
// Reemplaza visualmente <select> y <input list> por un menú propio. El control
// original se conserva (oculto) para validación, FormData y eventos "change".
const CHEVRON = '<svg class="cs-chev" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
let csAbierto = null;
function csCerrar(enfocar = false) {
  if (!csAbierto) return;
  const { panel, anchor } = csAbierto;
  panel.remove(); anchor.setAttribute('aria-expanded', 'false');
  csAbierto = null;
  if (enfocar) anchor.focus();
}
function csUbicar(panel, anchor) {
  const r = anchor.getBoundingClientRect();
  const alto = Math.min(panel.scrollHeight, 300);
  const abajo = innerHeight - r.bottom;
  panel.style.width = `${Math.max(r.width, 200)}px`;
  panel.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 8 - Math.max(r.width, 200)))}px`;
  if (abajo < alto + 12 && r.top > abajo) { panel.style.top = ''; panel.style.bottom = `${innerHeight - r.top + 6}px`; }
  else { panel.style.bottom = ''; panel.style.top = `${r.bottom + 6}px`; }
}
const sinAcentos = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Mientras se escribe en el buscador del menú, el teclado del celular cambia el tamaño
// de la ventana y desplaza la página: en ese caso el menú se reacomoda en lugar de cerrarse
// (cerrarlo provocaba un ciclo abrir/cerrar con el teclado).
const csEscribiendo = () => !!csAbierto?.buscador && document.activeElement === csAbierto.buscador;
// items: [{ value, label, disabled, selected }]; onPick(value); buscar: muestra un buscador arriba
function csAbrir(anchor, items, onPick, { buscar = false } = {}) {
  csCerrar();
  if (!items.length) return;
  const panel = document.createElement('div');
  panel.className = `cs-panel${buscar ? ' cs-con-buscador' : ''}`; panel.setAttribute('role', 'listbox');
  panel.innerHTML = (buscar ? `<div class="cs-buscar"><input type="search" placeholder="Buscar…" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" aria-label="Buscar en la lista"></div>` : '')
    + items.map((it, i) => `<div class="cs-opt ${it.selected ? 'sel' : ''} ${it.disabled ? 'dis' : ''} ${it.ph ? 'ph' : ''}" role="option" data-i="${i}" aria-selected="${it.selected ? 'true' : 'false'}" ${it.disabled ? 'aria-disabled="true"' : ''}>
      <span>${esc(it.label)}</span>${it.selected ? CHECK : ''}</div>`).join('')
    + (buscar ? '<div class="cs-vacio hidden">Sin coincidencias.</div>' : '');
  document.body.appendChild(panel);
  csUbicar(panel, anchor);
  anchor.setAttribute('aria-expanded', 'true');
  const opts = [...panel.querySelectorAll('.cs-opt')];
  let visibles = items.map((_, i) => i);
  let hl = Math.max(0, items.findIndex((x) => x.selected));
  const pintar = (desplazar = true) => {
    opts.forEach((o, i) => o.classList.toggle('hl', i === hl));
    if (desplazar) opts[hl]?.scrollIntoView({ block: 'nearest' });
  };
  pintar();
  const elegir = (i) => { const it = items[i]; if (!it || it.disabled) return; csCerrar(true); onPick(it.value); };
  const mover = (d) => {
    const pos = visibles.indexOf(hl);
    let p = pos < 0 ? (d > 0 ? -1 : visibles.length) : pos;
    do { p += d; } while (p >= 0 && p < visibles.length && items[visibles[p]].disabled);
    if (p >= 0 && p < visibles.length) { hl = visibles[p]; pintar(); }
  };
  let buscador = null;
  if (buscar) {
    buscador = panel.querySelector('.cs-buscar input');
    buscador.addEventListener('input', () => {
      const q = sinAcentos(buscador.value.trim());
      const palabras = q.split(/\s+/).filter(Boolean);
      visibles = [];
      items.forEach((it, i) => {
        const ok = !it.ph && palabras.every((w) => sinAcentos(it.label).includes(w));
        const mostrar = !q || ok;
        opts[i].classList.toggle('hidden', !mostrar);
        if (mostrar) visibles.push(i);
      });
      panel.querySelector('.cs-vacio').classList.toggle('hidden', visibles.length > 0);
      if (!visibles.includes(hl)) hl = visibles.find((i) => !items[i].disabled) ?? -1;
      pintar(false);
      panel.scrollTop = 0;
    });
    // Solo en computadora se enfoca el buscador al abrir; en celular/tableta el teclado
    // aparece únicamente si la persona toca el buscador.
    if (matchMedia('(pointer: fine)').matches) buscador.focus({ preventScroll: true });
  }
  // Evita que el botón pierda el foco al tocar una opción (pero sí deja enfocar el buscador)
  panel.addEventListener('mousedown', (e) => { if (e.target !== buscador) e.preventDefault(); });
  panel.addEventListener('click', (e) => { const o = e.target.closest('.cs-opt'); if (o) elegir(Number(o.dataset.i)); });
  csAbierto = {
    panel, anchor, buscador,
    key: (e) => {
      const enBuscador = e.target === buscador;
      if (e.key === 'ArrowDown') { e.preventDefault(); mover(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); mover(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); elegir(hl); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); csCerrar(true); }
      else if (e.key === 'Tab') csCerrar();
      else if (!enBuscador && e.key.length === 1 && /\S/.test(e.key) && anchor.tagName !== 'INPUT') {
        if (buscador) { buscador.focus({ preventScroll: true }); return; }
        const k = e.key.toLowerCase();
        const j = items.findIndex((it, i) => i > hl && !it.disabled && it.label.toLowerCase().startsWith(k));
        const j2 = j >= 0 ? j : items.findIndex((it) => !it.disabled && it.label.toLowerCase().startsWith(k));
        if (j2 >= 0) { hl = j2; pintar(); }
      }
    },
  };
}
document.addEventListener('mousedown', (e) => {
  if (csAbierto && !csAbierto.panel.contains(e.target) && !csAbierto.anchor.contains(e.target)) csCerrar();
}, true);
document.addEventListener('scroll', (e) => {
  if (!csAbierto || csAbierto.panel.contains(e.target)) return;
  if (csEscribiendo()) csUbicar(csAbierto.panel, csAbierto.anchor); else csCerrar();
}, true);
window.addEventListener('resize', () => {
  if (csEscribiendo()) csUbicar(csAbierto.panel, csAbierto.anchor); else csCerrar();
});
document.addEventListener('keydown', (e) => {
  if (csAbierto && (e.target === csAbierto.anchor || (csAbierto.buscador && e.target === csAbierto.buscador))) csAbierto.key(e);
}, true);

const valueDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
const indexDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex');
function mejorarSelect(sel) {
  if (sel._cs || sel.multiple || sel.size > 1 || 'native' in sel.dataset) return;
  const wrap = document.createElement('div');
  wrap.className = 'cs';
  if (sel.style.cssText) { wrap.style.cssText = sel.style.cssText; sel.style.cssText = ''; }
  sel.parentNode.insertBefore(wrap, sel);
  wrap.appendChild(sel);
  sel.classList.add('cs-native'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'cs-btn';
  btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
  const lab = sel.id ? document.querySelector(`label[for="${CSS.escape(sel.id)}"]`) : null;
  btn.setAttribute('aria-label', sel.getAttribute('aria-label') || lab?.textContent.replace('*', '').trim() || 'Seleccionar');
  wrap.appendChild(btn);
  const sync = () => {
    const o = sel.options[sel.selectedIndex];
    btn.innerHTML = `<span class="cs-val ${!sel.value ? 'ph' : ''}">${esc(o ? o.textContent : '—')}</span>${CHEVRON}`;
    btn.disabled = sel.disabled;
  };
  // Reflejar cambios hechos por código (value / selectedIndex / opciones / disabled)
  Object.defineProperty(sel, 'value', { configurable: true, get() { return valueDesc.get.call(this); }, set(v) { valueDesc.set.call(this, v); sync(); } });
  Object.defineProperty(sel, 'selectedIndex', { configurable: true, get() { return indexDesc.get.call(this); }, set(v) { indexDesc.set.call(this, v); sync(); } });
  new MutationObserver(sync).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'selected'] });
  sel.addEventListener('change', sync);
  btn.addEventListener('click', () => {
    if (csAbierto?.anchor === btn) { csCerrar(); return; }
    const items = [...sel.options].filter((o) => !o.hidden).map((o) => ({
      value: o.value, label: o.textContent, disabled: o.disabled, selected: o.index === sel.selectedIndex, ph: o.value === '',
    }));
    csAbrir(btn, items, (v) => {
      valueDesc.set.call(sel, v); sync();
      sel.dispatchEvent(new Event('input', { bubbles: true }));
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }, { buscar: 'buscar' in sel.dataset });
  });
  btn.addEventListener('keydown', (e) => {
    if (!csAbierto && ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); btn.click(); }
  });
  sel._cs = { btn, sync };
  sync();
}
function mejorarDatalist(inp) {
  if (inp._cs) return;
  const dl = document.getElementById(inp.getAttribute('list'));
  if (!dl) return;
  inp.removeAttribute('list');
  inp.setAttribute('autocomplete', 'off');
  inp.setAttribute('aria-autocomplete', 'list'); inp.setAttribute('aria-expanded', 'false');
  inp.parentElement.classList.add('cs-dl');
  const mostrar = () => {
    const q = inp.value.trim().toLowerCase();
    const items = [...dl.options].map((o) => ({ value: o.value, label: o.label && o.label !== o.value ? `${o.value} · ${o.label}` : o.value }))
      .filter((it) => !q || it.label.toLowerCase().includes(q));
    if (!items.length || (items.length === 1 && items[0].value.toLowerCase() === q)) { if (csAbierto?.anchor === inp) csCerrar(); return; }
    csAbrir(inp, items.slice(0, 50), (v) => {
      inp.value = v;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      setTimeout(() => csCerrar(), 0);
    });
  };
  inp.addEventListener('focus', mostrar);
  inp.addEventListener('input', (e) => { if (e.isTrusted) mostrar(); });
  inp.addEventListener('keydown', (e) => { if (!csAbierto && e.key === 'ArrowDown') { e.preventDefault(); mostrar(); } });
  inp._cs = { mostrar };
}
export function mejorarControles(root = document) {
  root.querySelectorAll?.('select').forEach(mejorarSelect);
  root.querySelectorAll?.('input[list]').forEach(mejorarDatalist);
}
new MutationObserver((muts) => {
  for (const m of muts) for (const n of m.addedNodes) {
    if (n.nodeType !== 1) continue;
    if (n.tagName === 'SELECT') mejorarSelect(n);
    else if (n.tagName === 'INPUT' && n.hasAttribute('list')) mejorarDatalist(n);
    else mejorarControles(n);
  }
}).observe(document.documentElement, { childList: true, subtree: true });
// Un clic en la etiqueta de un select mejorado enfoca su botón
document.addEventListener('click', (e) => {
  const lab = e.target.closest('label[for]');
  const c = lab && document.getElementById(lab.htmlFor);
  if (c?._cs?.btn) { e.preventDefault(); c._cs.btn.focus(); }
});

// ---------- Avisos (notificaciones push y correo) ----------
// Se envían en segundo plano; si fallan no afectan la operación de la cita.
export function avisar(evento, citaId) {
  try { sb.functions.invoke('notificar_med', { body: { accion: 'aviso', evento, cita_id: citaId } }).catch(() => {}); } catch { /* sin conexión */ }
}
export function avisarExamen(evento, examenId) {
  try { sb.functions.invoke('notificar_med', { body: { accion: 'examen', evento, examen_id: examenId } }).catch(() => {}); } catch { /* sin conexión */ }
}
function b64uToUint8(s) {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
// Registro del service worker de esta app (alcance / sola, /servicio-medico/ en el portal). getRegistration
// devolvería el del portal si el de la app aún no existe, por eso se compara el alcance.
export async function registroPropio() {
  if (EN_PORTAL) return registroEnPortal; // dentro del portal: puente del portal
  const reg = await navigator.serviceWorker.getRegistration(BASE);
  return reg && reg.scope === location.origin + BASE ? reg : null;
}
export const push = {
  soportado: () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext,
  esIOS: () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  // App instalada: ventana propia o pantalla completa
  instalada: () => window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || window.navigator.standalone === true,
  async suscripcion() {
    if (!push.soportado()) return null;
    const reg = await registroPropio();
    return reg ? reg.pushManager.getSubscription() : null;
  },
  // 'no-soportado' | 'instalar' (iOS sin instalar) | 'bloqueado' | 'activo' | 'inactivo'
  async estado() {
    if (push.esIOS() && !push.instalada()) return 'instalar';
    if (!push.soportado()) return 'no-soportado';
    if (Notification.permission === 'denied') return 'bloqueado';
    await push._sync; // espera la reactivación automática al iniciar sesión
    return (await push.suscripcion()) && Notification.permission === 'granted' ? 'activo' : 'inactivo';
  },
  // Vincula la suscripción del dispositivo a la cuenta con sesión (si era de otra cuenta, pasa a ésta)
  async guardar(sub) {
    const j = sub.toJSON();
    must(await sb.rpc('med_vincular_push', {
      p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_dispositivo: navigator.userAgent.slice(0, 200),
    }));
  },
  async activar() {
    if (!push.soportado()) throw new Error('Este navegador no admite notificaciones.');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('No se concedió el permiso de notificaciones.');
    prefs.del('med.push.off');
    await push.suscribir();
  },
  // Suscribe el dispositivo (sin volver a pedir permiso si ya se concedió)
  async suscribir() {
    const reg = EN_PORTAL ? registroEnPortal : await navigator.serviceWorker.register('sw.js', { scope: './' });
    if (!EN_PORTAL) await navigator.serviceWorker.ready;
    let { data: pub } = await sb.rpc('med_vapid_publica');
    if (!pub) {
      const r = await sb.functions.invoke('notificar_med', { body: { accion: 'init' } });
      pub = r.data?.publica;
    }
    if (!pub) throw new Error('No se pudo obtener la clave de notificaciones. Intenta más tarde.');
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToUint8(pub) });
    await push.guardar(sub);
  },
  // Solo desde "Desactivar en este dispositivo" (Mi perfil); cerrar sesión ya no desactiva
  async desactivar() {
    prefs.set('med.push.off', '1');
    const sub = await push.suscripcion();
    if (sub) {
      await sb.from('push_subs_med').delete().eq('endpoint', sub.endpoint);
      await sub.unsubscribe().catch(() => {});
    }
  },
  // Al iniciar sesión: las notificaciones son del dispositivo, no de la cuenta. Si ya
  // se concedió el permiso, la suscripción se vincula (o se recrea) para quien entra,
  // sin volver a preguntar. No aplica si se desactivaron a propósito en este dispositivo.
  sincronizar() {
    push._sync = (async () => {
      try {
        if (!push.soportado() || Notification.permission !== 'granted' || prefs.get('med.push.off') === '1') return;
        if (push.esIOS() && !push.instalada()) return;
        const sub = await push.suscripcion();
        if (sub) await push.guardar(sub); else await push.suscribir();
      } catch { /* silencioso */ }
    })();
    return push._sync;
  },
};

export function navigate(hash) { if (location.hash !== hash) location.hash = hash; else window.dispatchEvent(new HashChangeEvent('hashchange')); }

// ---------- Notificaciones dentro del Portal Pet's Table ----------
// Dentro del portal el dispositivo tiene UNA sola suscripción push: la del service worker del portal
// (/sw.js, alcance /), que funciona aunque solo esté instalado el portal (también en iPhone). Esta app
// pide al portal un «puente» (función notificar_portal) y lo guarda en su propia tabla como si fuera
// una suscripción normal: su función de envío no cambia y el portal reenvía el aviso a /<app>/#/….
// registroPropio() devuelve registroEnPortal, que ofrece las mismas operaciones de pushManager.
const PORTAL_APP = BASE.replace(/\//g, '');
const K_PUENTE = `portal.push.${PORTAL_APP}`;
const ptB64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b instanceof ArrayBuffer ? b : b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ptBytes = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4); return Uint8Array.from(atob((s + p).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)); };
async function registroDelPortal() {
  let reg = await navigator.serviceWorker.getRegistration('/');
  if (!reg || reg.scope !== `${location.origin}/`) reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  if (!reg.active) {
    await new Promise((ok) => {
      const w = reg.installing || reg.waiting;
      if (!w) { ok(); return; }
      w.addEventListener('statechange', () => { if (w.state === 'activated') ok(); });
      setTimeout(ok, 8000);
    });
  }
  return reg;
}
function suscripcionPuente(p) {
  return {
    endpoint: p.endpoint,
    options: { applicationServerKey: ptBytes(p.clave).buffer },
    toJSON: () => ({ endpoint: p.endpoint, keys: { p256dh: p.p256dh, auth: p.auth } }),
    unsubscribe: async () => { prefs.del(K_PUENTE); return true; },
  };
}
async function puenteActual() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return null;
  let p = null;
  try { p = JSON.parse(prefs.get(K_PUENTE) || 'null'); } catch { p = null; }
  if (!p?.endpoint) return null;
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = reg && reg.scope === `${location.origin}/` ? await reg.pushManager.getSubscription() : null;
  return sub && sub.endpoint === p.raiz ? suscripcionPuente(p) : null;
}
async function crearPuente(applicationServerKey) {
  const claveApp = ptB64(applicationServerKey);
  const reg = await registroDelPortal();
  let clave = (await sb.rpc('portal_push_clave')).data;
  if (!clave) {
    const r = await sb.functions.invoke('notificar_portal', { body: { accion: 'init' } });
    if (r.error) throw r.error;
    clave = r.data?.publica;
  }
  if (!clave) throw new Error('No se pudo obtener la clave de notificaciones del portal. Intenta más tarde.');
  let sub = await reg.pushManager.getSubscription();
  if (sub && sub.options?.applicationServerKey && ptB64(sub.options.applicationServerKey) !== clave) { await sub.unsubscribe(); sub = null; }
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: ptBytes(clave) });
  const j = sub.toJSON();
  const ua = navigator.userAgent;
  const plataforma = `${/iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'iOS' : /android/i.test(ua) ? 'Android' : 'Escritorio'} · portal`;
  const g = await sb.rpc('portal_push_guardar', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_plataforma: plataforma });
  if (g.error) throw g.error;
  const r = await sb.functions.invoke('notificar_portal', { body: { accion: 'puente', app: PORTAL_APP, endpoint: j.endpoint, clave_app: claveApp } });
  if (r.error || !r.data?.endpoint) throw new Error('No se pudieron activar las notificaciones en el portal. Intenta más tarde.');
  const p = { endpoint: r.data.endpoint, p256dh: r.data.p256dh, auth: r.data.auth, clave: claveApp, raiz: j.endpoint };
  prefs.set(K_PUENTE, JSON.stringify(p));
  return suscripcionPuente(p);
}
export const registroEnPortal = {
  scope: `${location.origin}${BASE}`,
  pushManager: { getSubscription: puenteActual, subscribe: (o) => crearPuente(o.applicationServerKey) },
};
// Aviso de prueba del portal en este dispositivo (sirve para todas las apps)
export async function probarEnPortal() {
  const { data, error } = await sb.functions.invoke('notificar_portal', { body: { accion: 'prueba' } });
  if (error) throw error;
  return data;
}
// Sola, la app registra su service worker; dentro del portal solo trabaja el del portal (el de la app
// que registraron versiones anteriores en /<app>/ se retira para que no intercepte los avisos).
export function registrarServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  if (!EN_PORTAL) { navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {}); return; }
  navigator.serviceWorker.getRegistration(BASE).then((r) => { if (r && r.scope === `${location.origin}${BASE}`) r.unregister(); }).catch(() => {});
  navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
}

// ---------- Invitación a activar las notificaciones (Pet's Table 2.14.0) ----------
// Fuera del portal (que tiene su propia invitación), cada vez que la persona entra y este dispositivo no
// tiene activas las notificaciones de la app, aparece este aviso con el botón para activarlas. «Ahora no»
// solo lo cierra por esta visita. Si hay otro aviso abierto (por ejemplo, un festejo), espera a que se cierre.
// Estilos .pt-invita* en la sección 22 de la marca.
const INVITA_APP = 'Servicio médico';
const INVITA_QUE = 'las citas nuevas y cuando se confirmen o cancelen las tuyas';
let avisosInvitados = false;
const avisosEstado = () => push.estado();
const avisosActivar = () => push.activar();
const invitaPasos = (ios, android, inst) => (ios
  ? `Abre <b>Configuración › Notificaciones › ${INVITA_APP}</b> y activa <b>Permitir notificaciones</b>.`
  : android
    ? (inst
      ? `Mantén presionado el ícono de <b>${INVITA_APP}</b> › <b>Información de la app</b> › <b>Notificaciones</b> y actívalas.`
      : 'Toca el ícono junto a la dirección (arriba) › <b>Permisos</b> › <b>Notificaciones</b> › <b>Permitir</b>, y vuelve a entrar.')
    : 'Haz clic en el ícono junto a la dirección (arriba, a la izquierda) › <b>Notificaciones</b> › <b>Permitir</b>, y vuelve a cargar la página.');
export async function invitarAvisos() {
  if (EN_PORTAL || avisosInvitados) return;
  avisosInvitados = true;
  const est = await avisosEstado().catch(() => 'no-soportado');
  if (est === 'activo' || est === 'no-soportado') return;
  const root = document.getElementById('modal-root');
  for (let i = 0; i < 180 && root?.children.length; i++) await new Promise((ok) => setTimeout(ok, 1000));
  if (!root || root.children.length || (await avisosEstado().catch(() => 'activo')) === 'activo') return;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /android/i.test(navigator.userAgent);
  const inst = window.matchMedia?.('(display-mode: standalone)').matches || window.matchMedia?.('(display-mode: fullscreen)').matches || navigator.standalone === true;
  const instalar = est === 'instalar', bloqueadas = est === 'bloqueado', puede = !instalar && !bloqueadas;
  const body = `<div class="pt-invita"><div class="pt-invita-petrus" aria-hidden="true"></div>
    <p class="pt-invita-lead">Recibe al momento en este dispositivo ${INVITA_QUE}, aunque la app esté cerrada.</p>
    ${instalar ? `<p class="pt-invita-pasos">En iPhone y iPad los avisos solo llegan a la app instalada: toca <b>Compartir › Agregar a inicio</b>, abre ${INVITA_APP} desde el ícono y actívalas ahí.</p>`
      : bloqueadas ? `<p class="pt-invita-pasos">Este dispositivo tiene bloqueadas las notificaciones de ${INVITA_APP}. ${invitaPasos(ios, android, inst)}</p>`
      : '<p class="pt-invita-nota">Puedes desactivarlas cuando quieras en <b>Mi perfil</b>.</p>'}</div>`;
  await openModal({
    title: instalar ? `Instala ${INVITA_APP} para recibir avisos` : bloqueadas ? 'Tus notificaciones están bloqueadas' : 'Activa tus notificaciones',
    body, size: 'sm', confirmDiscard: false, submitText: 'Activar notificaciones',
    onOpen: (ctx) => {
      const no = ctx.form?.querySelector('.modal-foot [data-close]');
      if (no && puede) no.textContent = 'Ahora no';
      ctx.form?.addEventListener('submit', () => { const b = ctx.form.querySelector('[data-submit]'); if (b) b.innerHTML = b.innerHTML.replace('Guardando…', 'Activando…'); });
    },
    onSubmit: puede ? async () => { await avisosActivar(); toast('Notificaciones activadas en este dispositivo.', 'success'); return true; } : null,
  });
}

// ---------- Botón «Regresar» (Pet's Table 09/12/2026, diseño en la sección 31 de marca.css) ----------
// Botón flotante en la misma columna .fabs, justo arriba de la casita: vuelve a la vista anterior de la app con
// history.back(); si la vista se abrió directo (enlace, aviso o recarga sin historia), lleva al Panel. Cada entrada del
// historial guarda su profundidad (ptN) en history.state, y replaceState la conserva, así que el conteo sigue bien
// aunque la app reescriba la dirección.
(function regresarFlotante() {
  if (window.__ptRegresar) return; window.__ptRegresar = true;
  const reemplazar = history.replaceState.bind(history);
  const prof = () => (history.state && typeof history.state.ptN === 'number' ? history.state.ptN : null);
  let actual = prof() ?? 0;
  history.replaceState = function (s, t, u) {
    const base = (s && typeof s === 'object') ? s : {};
    return reemplazar({ ...base, ptN: typeof base.ptN === 'number' ? base.ptN : actual }, t, u);
  };
  if (prof() === null) reemplazar({ ...(history.state || {}), ptN: actual }, '');
  const enInicio = () => { const r = location.hash.replace(/^#\/?/, '').split('?')[0]; return !r || r === 'panel'; };
  let btn = null;
  const pintar = () => {
    if (!btn) return;
    btn.hidden = !(actual > 0 || !enInicio());
    btn.setAttribute('aria-label', actual > 0 ? 'Regresar a la vista anterior' : 'Regresar al Panel');
  };
  window.addEventListener('hashchange', () => {
    const p = prof();
    if (p === null) { actual += 1; reemplazar({ ...(history.state || {}), ptN: actual }, ''); } else actual = p;
    pintar();
  });
  window.addEventListener('popstate', () => { const p = prof(); if (p !== null) { actual = p; pintar(); } });
  const montar = () => {
    const fabs = document.querySelector('.fabs');
    if (!fabs || btn) return;
    btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'fab fab-regresar'; btn.hidden = true;
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg><span class="fab-tip">Regresar</span>';
    btn.addEventListener('click', () => { if (actual > 0) history.back(); else navigate('#/panel'); });
    const casa = fabs.querySelector(':scope > .fab-home');
    if (casa) casa.before(btn); else fabs.appendChild(btn);
    pintar();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
})();

// ---------- Menú de accesos del botón «+» (Pet's Table 09/12/2026, como el de Trazabilidad) ----------
// montarAccesos(lista) convierte el botón .fab-cita en un menú de accesos directos. Cada acceso es
// { l: texto, ico: ícono lucide, go: '#/ruta' } o { l, ico, accion: 'data-action de la app' } (lo atiende el manejador
// de clics de la app, p. ej. abrir el formulario de nuevo registro). Con un solo acceso, el botón lo abre directo; sin
// accesos, el botón no se muestra. Trazabilidad y Descongelación tienen su propio menú con el mismo marcado.
const PT_DIAL_COLORES = ['#2563EB', '#7C3AED', '#0D9488', '#D97706', '#DB2777', '#475569'];
let ptAccesos = [];
function ptAbrirDial(abrir) {
  document.body.classList.toggle('dial-open', abrir);
  document.querySelector('.pt-dial .fab-cita')?.setAttribute('aria-expanded', String(abrir));
  document.querySelectorAll('.pt-dial .fab-dial-item').forEach((b) => { b.tabIndex = abrir ? 0 : -1; });
}
export function montarAccesos(lista) {
  const fabs = document.querySelector('.fabs');
  if (!fabs) return;
  ptAccesos = (lista || []).filter(Boolean);
  let dial = fabs.querySelector('.pt-dial');
  if (!dial) {
    const cita = fabs.querySelector(':scope > .fab-cita');
    if (!cita) return;
    dial = document.createElement('div');
    dial.className = 'fab-dial pt-dial';
    dial.innerHTML = '<div class="fab-dial-menu" id="pt-dial-menu" role="menu" aria-label="Acceso rápido"></div>';
    cita.replaceWith(dial);
    dial.appendChild(cita);
    cita.dataset.action = 'pt-dial';
    cita.setAttribute('aria-controls', 'pt-dial-menu');
    cita.setAttribute('aria-haspopup', 'menu');
    cita.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14"/><path d="M5 12h14"/></svg><span class="fab-tip"></span>';
    if (!document.querySelector('.fab-velo')) {
      const velo = document.createElement('div');
      velo.className = 'fab-velo'; velo.dataset.action = 'pt-dial-cerrar'; velo.setAttribute('aria-hidden', 'true');
      fabs.before(velo);
    }
    document.addEventListener('click', (e) => {
      const a = e.target.closest('[data-action="pt-dial"], [data-action="pt-dial-cerrar"], .pt-dial .fab-dial-item');
      if (!a) return;
      if (a.dataset.action === 'pt-dial') {
        if (ptAccesos.length === 1 && ptAccesos[0].go) { navigate(ptAccesos[0].go); return; }
        ptAbrirDial(!document.body.classList.contains('dial-open')); return;
      }
      ptAbrirDial(false);
      if (a.dataset.ptGo) navigate(a.dataset.ptGo);
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('dial-open')) ptAbrirDial(false); });
    window.addEventListener('hashchange', () => ptAbrirDial(false));
  }
  const cita = dial.querySelector('.fab-cita');
  cita.classList.remove('hidden');
  dial.classList.toggle('hidden', !ptAccesos.length);
  const uno = ptAccesos.length === 1 ? ptAccesos[0] : null;
  // Con un solo acceso que es una acción de la app, el botón la dispara directo
  cita.dataset.action = uno?.accion || 'pt-dial';
  const tip = uno ? uno.l : 'Acceso rápido';
  cita.setAttribute('aria-label', tip); cita.querySelector('.fab-tip').textContent = tip;
  let v = 0;
  dial.querySelector('.fab-dial-menu').innerHTML = ptAccesos.length > 1 ? ptAccesos.map((x, i) => {
    const c = x.c || (x.accion ? '#F58020' : PT_DIAL_COLORES[v++ % PT_DIAL_COLORES.length]);
    const act = x.accion ? ` data-action="${esc(x.accion)}"` : ` data-pt-go="${esc(x.go)}"`;
    return `<button type="button" class="fab-dial-item" role="menuitem"${act} style="--dc:${c};--i:${ptAccesos.length - 1 - i}" tabindex="-1"><span class="fdi-l">${esc(x.l)}</span><span class="fdi-ico">${icon(x.ico || 'arrow-right')}</span></button>`;
  }).join('') : '';
  refreshIcons();
}
