// NOTIFICACIONES PARA QUIEN TIENE EL PANEL ADMIN
//
// A cada persona le llegan solo los avisos de las secciones del panel que tiene:
//   Area de pago (o Resumen)   -> cada solicitud nueva, y las que se reenvian a pago despues de un rechazo
//   Combustible y TAG          -> solicitudes nuevas de combustible o TAG (si no tiene Area de pago ni Resumen)
//   Area de comprobacion       -> cada vez que un solicitante envia sus facturas para revisar
//
// Se ven en la campana de la barra de arriba (en todas las paginas) y, si la persona lo activa,
// como aviso del escritorio de Windows mientras tenga el gestor abierto en el navegador.

const NOTIF_DIAS = 7;          // se muestran los avisos de los ultimos 7 dias
const NOTIF_MAX = 60;
const NOTIF = { eventos: new Map(), leidos: new Set(), desde: 0, listo: false, inicio: Date.now(), abierta: false, secciones: [], yo: '' };

function claveNotif() { return 'pibe_notif_' + NOTIF.yo; }

function leerEstadoNotif() {
    try {
        const d = JSON.parse(localStorage.getItem(claveNotif())) || {};
        NOTIF.leidos = new Set(d.leidos || []);
        NOTIF.desde = d.desde || (Date.now() - 24 * 3600 * 1000); // la primera vez: solo lo del ultimo dia cuenta como nuevo
    } catch (e) {
        NOTIF.leidos = new Set();
        NOTIF.desde = Date.now() - 24 * 3600 * 1000;
    }
}

function guardarEstadoNotif() {
    try {
        localStorage.setItem(claveNotif(), JSON.stringify({ leidos: [...NOTIF.leidos].slice(-500), desde: NOTIF.desde }));
    } catch (e) { /* sin almacenamiento */ }
}

function escN(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function montoN(r) {
    const n = Number(String(r.total || '0').replace(/[^0-9.-]/g, '')) || 0;
    return '$' + n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function tipoFlujoN(r) {
    const t = String((r.conceptoPago || '') + ' ' + (r.formaPago || '')).toUpperCase();
    if (t.includes('COMBUSTIBLE')) return 'COMBUSTIBLE';
    if (t.includes('TAG') || t.includes('CASETA') || t.includes('PEAJE')) return 'TAG';
    return '';
}

// Avisos que genera una solicitud para la persona actual
function eventosDeSolicitud(r) {
    if (!r || !r.noControlDireccion) return [];
    const sec = NOTIF.secciones;
    const folio = r.noControlDireccion;
    const limite = Date.now() - NOTIF_DIAS * 24 * 3600 * 1000;
    const salida = [];
    const flujo = tipoFlujoN(r);

    // Solicitud nueva
    const fechaNueva = Date.parse(r.fechaRegistro || '');
    if (fechaNueva && fechaNueva >= limite && r.usuario !== NOTIF.yo) {
        const destino = sec.includes('pago') ? 'pago' : sec.includes('resumen') ? 'resumen' : (flujo && sec.includes('combustible')) ? 'combustible' : '';
        if (destino) salida.push({
            id: 'n:' + folio, tipo: 'nueva', fecha: fechaNueva, folio, destino,
            titulo: flujo ? `Nueva solicitud de ${flujo === 'TAG' ? 'TAG' : 'combustible'}` : 'Nueva solicitud',
            texto: `${folio} · ${r.solicitante || ''} (${r.area || ''}) · ${r.conceptoPago || ''} · ${montoN(r)}`
        });
    }
    // Pasos del historial
    Object.entries(r.historial || {}).forEach(([id, e]) => {
        if (!e) return;
        const fecha = Date.parse(e.fecha || '');
        if (!fecha || fecha < limite || e.usuario === NOTIF.yo) return;
        if (e.accion === 'COMPROBACION_ENVIADA' && sec.includes('comprobacion')) {
            salida.push({
                id: 'c:' + folio + ':' + id, tipo: 'comprobar', fecha, folio, destino: 'comprobacion',
                titulo: 'Comprobación por revisar',
                texto: `${folio} · ${e.nombre || r.solicitante || ''} envió sus facturas · ${montoN(r)}`
            });
        }
        if (e.accion === 'REENVIADA_A_PAGO' && sec.includes('pago')) {
            salida.push({
                id: 'r:' + folio + ':' + id, tipo: 'nueva', fecha, folio, destino: 'pago',
                titulo: 'Solicitud reenviada a pago',
                texto: `${folio} · ${e.nombre || r.solicitante || ''}: ${e.texto || ''} · ${montoN(r)}`
            });
        }
    });
    return salida;
}

function noLeido(ev) { return !NOTIF.leidos.has(ev.id) && ev.fecha >= NOTIF.desde; }

function procesarSolicitud(r) {
    eventosDeSolicitud(r).forEach(ev => {
        if (NOTIF.eventos.has(ev.id)) return;
        NOTIF.eventos.set(ev.id, ev);
        // Solo se avisa en el momento lo que llega despues de abrir la pagina
        if (NOTIF.listo && noLeido(ev) && ev.fecha >= NOTIF.inicio - 60000) avisarEvento(ev);
    });
    pintarCampana();
}

function listaEventos() {
    return [...NOTIF.eventos.values()].sort((a, b) => b.fecha - a.fecha).slice(0, NOTIF_MAX);
}

function haceCuanto(ms) {
    const min = Math.round((Date.now() - ms) / 60000);
    if (min < 1) return 'ahora';
    if (min < 60) return `hace ${min} min`;
    const h = Math.round(min / 60);
    if (h < 24) return `hace ${h} h`;
    const d = Math.round(h / 24);
    return d === 1 ? 'ayer' : `hace ${d} días`;
}

// ---------------------------------------------------------------- Ir al aviso
function irAEvento(ev) {
    NOTIF.leidos.add(ev.id);
    guardarEstadoNotif();
    cerrarListaNotif();
    pintarCampana();
    if (typeof PAGINA_ACTUAL !== 'undefined' && PAGINA_ACTUAL === 'panel' && typeof mostrarPestana === 'function') {
        mostrarPestana(ev.destino);
        if (typeof cargarPanel === 'function') cargarPanel();
    } else {
        window.location.href = 'panel.html#' + ev.destino;
    }
}

// ---------------------------------------------------------------- Avisos en el momento
function avisarEvento(ev) {
    mostrarToastNotif(ev);
    try {
        if ('Notification' in window && Notification.permission === 'granted') {
            const n = new Notification(ev.titulo + ' · Gestor PIBE', { body: ev.texto, tag: ev.id, icon: '../image/LOGO.jpg' });
            n.onclick = () => { window.focus(); irAEvento(ev); n.close(); };
        }
    } catch (e) { /* el navegador no permite avisos */ }
}

function mostrarToastNotif(ev) {
    let pila = document.getElementById('notif-toasts');
    if (!pila) {
        pila = document.createElement('div');
        pila.id = 'notif-toasts';
        pila.className = 'notif-toasts no-print';
        document.body.appendChild(pila);
    }
    const t = document.createElement('button');
    t.type = 'button';
    t.className = 'notif-toast notif-' + ev.tipo;
    t.innerHTML = `<span class="notif-icono">${ev.tipo === 'comprobar' ? '📎' : '💰'}</span>
        <span class="notif-cuerpo"><b>${escN(ev.titulo)}</b><span>${escN(ev.texto)}</span></span>`;
    t.onclick = () => { t.remove(); irAEvento(ev); };
    pila.appendChild(t);
    setTimeout(() => t.remove(), 10000);
}

// ---------------------------------------------------------------- Campana
function pintarCampana() {
    const lugar = document.getElementById('campana-notif');
    if (!lugar) return;
    if (!NOTIF.secciones.length) { lugar.innerHTML = ''; return; }
    const nuevos = listaEventos().filter(noLeido).length;
    lugar.innerHTML = `<button type="button" class="notif-boton" onclick="alternarListaNotif(event)" title="Notificaciones del panel">
        🔔${nuevos ? `<span class="notif-cuenta">${nuevos > 99 ? '99+' : nuevos}</span>` : ''}</button>`;
    if (NOTIF.abierta) dibujarListaNotif();
}

function alternarListaNotif(e) {
    if (e) e.stopPropagation();
    if (NOTIF.abierta) cerrarListaNotif(); else { NOTIF.abierta = true; dibujarListaNotif(); }
}

function cerrarListaNotif() {
    NOTIF.abierta = false;
    const caja = document.getElementById('notif-lista');
    if (caja) caja.remove();
}

function dibujarListaNotif() {
    let caja = document.getElementById('notif-lista');
    if (!caja) {
        caja = document.createElement('div');
        caja.id = 'notif-lista';
        caja.className = 'notif-lista no-print';
        caja.onclick = e => e.stopPropagation();
        document.body.appendChild(caja);
    }
    const boton = document.querySelector('#campana-notif .notif-boton');
    if (boton) {
        const r = boton.getBoundingClientRect();
        // Pegada a la campana, sin salirse de la pantalla por ningun lado
        const ancho = Math.min(380, window.innerWidth - 16);
        caja.style.top = (r.bottom + 6) + 'px';
        caja.style.left = Math.min(Math.max(8, r.right - ancho), window.innerWidth - ancho - 8) + 'px';
    }
    const eventos = listaEventos();
    const permiso = 'Notification' in window ? Notification.permission : 'sin';
    caja.innerHTML = `
        <div class="notif-cab"><b>Notificaciones</b>
            ${eventos.some(noLeido) ? '<button type="button" onclick="marcarTodoLeido()">Marcar todo como leído</button>' : ''}</div>
        ${permiso === 'default' ? `<button type="button" class="notif-permiso" onclick="pedirPermisoNotif()">🖥 Activar avisos en el escritorio</button>` : ''}
        ${permiso === 'denied' ? '<div class="notif-nota">Los avisos del escritorio están bloqueados en este navegador. Actívalos en el candado de la barra de direcciones.</div>' : ''}
        <div class="notif-secciones">Recibes avisos de: ${NOTIF.secciones.map(s => ({ resumen: 'Resumen', pago: 'Área de pago', comprobacion: 'Área de comprobación', combustible: 'Combustible y TAG' })[s]).join(', ')}</div>
        <div class="notif-items">
            ${eventos.map(ev => `<button type="button" class="notif-item ${noLeido(ev) ? 'nuevo' : ''}" data-id="${escN(ev.id)}">
                <span class="notif-icono">${ev.tipo === 'comprobar' ? '📎' : '💰'}</span>
                <span class="notif-cuerpo"><b>${escN(ev.titulo)}</b><span>${escN(ev.texto)}</span><i>${haceCuanto(ev.fecha)}</i></span>
            </button>`).join('') || `<div class="notif-vacio">${NOTIF.listo ? `Sin avisos en los últimos ${NOTIF_DIAS} días.` : 'Cargando...'}</div>`}
        </div>`;
    caja.querySelectorAll('.notif-item').forEach(b => b.onclick = () => { const ev = NOTIF.eventos.get(b.dataset.id); if (ev) irAEvento(ev); });
}

function marcarTodoLeido() {
    listaEventos().forEach(ev => NOTIF.leidos.add(ev.id));
    NOTIF.desde = Date.now();
    guardarEstadoNotif();
    pintarCampana();
}

function pedirPermisoNotif() {
    if (!('Notification' in window)) return;
    Notification.requestPermission().then(() => dibujarListaNotif());
}

// ---------------------------------------------------------------- Arranque
function iniciarNotificaciones() {
    const sesion = typeof obtenerSesion === 'function' ? obtenerSesion() : null;
    if (!sesion || typeof seccionesPanelDe !== 'function') return;
    NOTIF.yo = sesion.usuario;
    NOTIF.secciones = seccionesPanelDe(sesion);
    if (!NOTIF.secciones.length) return;    // sin panel, sin avisos
    leerEstadoNotif();
    pintarCampana();
    document.addEventListener('click', cerrarListaNotif);
    const db = typeof obtenerBaseDatos === 'function' ? obtenerBaseDatos() : null;
    if (!db) return;
    try {
        const ref = db.ref('solicitudes');
        const alRecibir = s => { try { procesarSolicitud(s.val()); } catch (e) { console.error(e); } };
        ref.on('child_added', alRecibir);
        ref.on('child_changed', alRecibir);
        const listo = () => { if (!NOTIF.listo) { NOTIF.listo = true; pintarCampana(); } };
        ref.once('value').then(listo, listo);
        setTimeout(listo, 4000);
    } catch (e) {
        console.error('Notificaciones:', e);
    }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciarNotificaciones);
else setTimeout(iniciarNotificaciones, 0);

// Estilos de la campana (van aqui para no tener que agregarlos en cada pagina)
(function estilosNotif() {
    if (document.getElementById('estilos-notif')) return;
    const st = document.createElement('style');
    st.id = 'estilos-notif';
    st.textContent = `
    .notif-boton { position: relative; font-size: 16px; line-height: 1; padding: 4px 8px; border-radius: 6px; border: 1px solid #9ca3af; background: #fff; cursor: pointer; }
    .notif-boton:hover { background: #f3f4f6; }
    .notif-cuenta { position: absolute; top: -7px; right: -8px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; background: #dc2626; color: #fff;
        font: bold 10.5px/18px Arial, sans-serif; text-align: center; box-shadow: 0 0 0 2px #fff; }
    .notif-lista { position: fixed; z-index: 1100; width: 380px; max-width: calc(100vw - 16px); max-height: 70vh; display: flex; flex-direction: column; background: #fff;
        border: 1px solid #d1d5db; border-radius: 10px; box-shadow: 0 16px 40px rgba(0,0,0,.25); font-family: Arial, Helvetica, sans-serif; color: #111827; overflow: hidden; }
    .notif-cab { display: flex; justify-content: space-between; align-items: center; padding: 10px 12px; background: #1e5631; color: #fff; font-size: 13px; }
    .notif-cab button { background: none; border: none; color: #d1fae5; font-size: 11px; font-weight: bold; cursor: pointer; text-decoration: underline; }
    .notif-permiso { margin: 8px 10px 0; padding: 7px; border-radius: 6px; border: 1px dashed #2563eb; background: #eff6ff; color: #1d4ed8; font-size: 12px; font-weight: bold; cursor: pointer; }
    .notif-nota, .notif-secciones { padding: 6px 12px 0; font-size: 10.5px; color: #6b7280; }
    .notif-items { overflow-y: auto; padding: 6px 0; }
    .notif-item { display: flex; gap: 10px; width: 100%; text-align: left; padding: 9px 12px; border: none; border-bottom: 1px solid #f3f4f6; background: #fff; cursor: pointer; font-family: inherit; color: inherit; }
    .notif-item:hover { background: #f9fafb; }
    .notif-item.nuevo { background: #f0fdf4; }
    .notif-item.nuevo b::after { content: ''; display: inline-block; width: 7px; height: 7px; margin-left: 6px; border-radius: 50%; background: #16a34a; vertical-align: middle; }
    .notif-icono { font-size: 18px; line-height: 1.2; }
    .notif-cuerpo { display: flex; flex-direction: column; gap: 2px; min-width: 0; font-size: 12px; }
    .notif-cuerpo b { font-size: 12.5px; }
    .notif-cuerpo span { color: #374151; overflow-wrap: anywhere; }
    .notif-cuerpo i { color: #6b7280; font-size: 10.5px; font-style: normal; }
    .notif-vacio { padding: 18px 12px; text-align: center; color: #6b7280; font-size: 12px; }
    .notif-toasts { position: fixed; right: 16px; bottom: 16px; z-index: 1200; display: flex; flex-direction: column; gap: 8px; width: 360px; max-width: calc(100vw - 32px); }
    .notif-toast { display: flex; gap: 10px; text-align: left; padding: 12px 14px; border-radius: 10px; border: 1px solid #86efac; background: #fff; cursor: pointer;
        box-shadow: 0 10px 30px rgba(0,0,0,.2); font-family: Arial, Helvetica, sans-serif; color: #111827; border-left: 5px solid #16a34a; animation: notifEntra .25s ease-out; }
    .notif-toast.notif-comprobar { border-color: #c4b5fd; border-left-color: #7c3aed; }
    @keyframes notifEntra { from { transform: translateY(12px); opacity: 0; } to { transform: none; opacity: 1; } }
    @media print { .notif-toasts, .notif-lista, #campana-notif { display: none !important; } }`;
    document.head.appendChild(st);
})();
