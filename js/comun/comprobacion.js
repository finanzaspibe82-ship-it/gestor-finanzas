// COMPROBACION Y ATRASO DE SOLICITUDES
//
// Flujo de una solicitud:
//   1) Se crea -> PENDIENTE DE PAGO
//   2) Finanzas paga -> PAGO AUTORIZADO (o la rechaza con motivo)
//   3) El solicitante sube sus facturas (imagenes o PDF, maximo 5) -> EN REVISION
//   4) Finanzas revisa -> COMPROBADA, o DEVUELTA con un comentario de lo que falta
//   Si pasa el plazo desde el pago sin comprobar -> ATRASADA DE PAGO
//
// El plazo se configura en el PANEL ADMIN y se guarda en Firebase (nodo "configuracion").

const NODO_CONFIGURACION = 'configuracion';
const CLAVE_CACHE_CONFIG = 'pibe_config_cache';
const DIAS_PLAZO_PREDETERMINADO = 7;

function obtenerConfiguracion() {
    try { return JSON.parse(localStorage.getItem(CLAVE_CACHE_CONFIG)) || {}; } catch (e) { return {}; }
}

function obtenerPlazoComprobacion() {
    const dias = parseInt(obtenerConfiguracion().diasPlazoComprobacion, 10);
    return dias > 0 ? dias : DIAS_PLAZO_PREDETERMINADO;
}

async function cargarConfiguracionRemota() {
    const db = typeof obtenerBaseDatos === 'function' ? obtenerBaseDatos() : null;
    if (!db) return false;
    try {
        const foto = await conTiempoLimite(db.ref(NODO_CONFIGURACION).once('value'));
        const datos = foto.val() || {};
        localStorage.setItem(CLAVE_CACHE_CONFIG, JSON.stringify(datos));
        return true;
    } catch (e) {
        console.error('No se pudo leer la configuracion:', e);
        return false;
    }
}

async function guardarPlazoComprobacion(dias) {
    const db = obtenerBaseDatos();
    if (!db) throw new Error('Firebase no esta configurado.');
    const datos = { ...obtenerConfiguracion(), diasPlazoComprobacion: dias, actualizado: new Date().toISOString() };
    await conTiempoLimite(db.ref(NODO_CONFIGURACION).set(datos));
    localStorage.setItem(CLAVE_CACHE_CONFIG, JSON.stringify(datos));
}

// "11/12/2026" -> Date (medianoche local). Acepta tambien "2026-12-11".
function convertirFechaMX(texto) {
    const t = String(texto || '').trim();
    let m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
    m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    return null;
}

function inicioDelDia(fecha) {
    const d = new Date(fecha);
    d.setHours(0, 0, 0, 0);
    return d;
}

function diasEntre(desde, hasta) {
    return Math.round((inicioDelDia(hasta) - inicioDelDia(desde)) / 86400000);
}

// ESTADO DE PAGO de una solicitud:
//   PENDIENTE  -> recien creada, Finanzas aun no la paga ("Pendiente de pago")
//   PAGADA     -> Finanzas autorizo el pago ("Pago autorizado"): el solicitante debe comprobar
//   RECHAZADA  -> Finanzas no la paga (con motivo). El solicitante puede corregir y reenviar, o cancelar
//   CANCELADA  -> el solicitante la cancelo despues de un rechazo
function estadoPagoDe(reg) {
    const e = String(reg.estadoPago || '').toUpperCase();
    if (e) return e;
    // Solicitudes de antes del flujo de pago: si ya estaban comprobadas se consideran pagadas
    return String(reg.statusComprobacion || '').toUpperCase() === 'COMPROBADA' ? 'PAGADA' : 'PENDIENTE';
}

// Estado combinado (pago + comprobacion). Devuelve:
//   { estado, pago, diasTranscurridos, diasAtraso, fechaLimite, vencida }
// estado: PAGO_PENDIENTE | RECHAZADA | CANCELADA | PENDIENTE (pagada, por comprobar) |
//         REVISION (archivos enviados) | DEVUELTA (Finanzas pidio algo mas) | ATRASADA | COMPROBADA
// El plazo para comprobar cuenta desde la FECHA DE PAGO.
function estadoSolicitud(reg, plazo) {
    const dias = plazo || obtenerPlazoComprobacion();
    const hoy = new Date();
    const fecha = convertirFechaMX(reg.fechaSolicitud);
    const pago = estadoPagoDe(reg);
    const base = { pago, diasTranscurridos: fecha ? Math.max(0, diasEntre(fecha, hoy)) : 0, diasAtraso: 0, fechaLimite: null, vencida: false };

    if (pago === 'CANCELADA') return { ...base, estado: 'CANCELADA' };
    if (pago === 'RECHAZADA') return { ...base, estado: 'RECHAZADA' };
    if (pago !== 'PAGADA') return { ...base, estado: 'PAGO_PENDIENTE' };

    const fechaPago = convertirFechaMX(reg.fechaPago) || fecha;
    const limite = fechaPago ? new Date(fechaPago.getFullYear(), fechaPago.getMonth(), fechaPago.getDate() + dias) : null;
    const desdePago = fechaPago ? Math.max(0, diasEntre(fechaPago, hoy)) : 0;
    const atraso = Math.max(0, desdePago - dias);
    const comp = String(reg.statusComprobacion || '').toUpperCase();

    if (comp === 'COMPROBADA') {
        return { ...base, estado: 'COMPROBADA', fechaLimite: limite, diasAtraso: parseInt(reg.diasAtrasoComprobacion, 10) || 0 };
    }
    if (comp === 'EN REVISION') return { ...base, estado: 'REVISION', fechaLimite: limite };
    if (comp === 'DEVUELTA') return { ...base, estado: 'DEVUELTA', fechaLimite: limite, diasAtraso: atraso, vencida: atraso > 0 };
    return { ...base, estado: atraso > 0 ? 'ATRASADA' : 'PENDIENTE', fechaLimite: limite, diasAtraso: atraso, vencida: atraso > 0 };
}

const ESTADOS_SOLICITUD = {
    PAGO_PENDIENTE: { texto: 'PENDIENTE DE PAGO', icono: '●', estilo: 'background:#fef3c7;color:#92400e;border:1px solid #fcd34d;' },
    PENDIENTE:      { texto: 'PAGO AUTORIZADO · POR COMPROBAR', icono: '$', estilo: 'background:#dbeafe;color:#1e3a8a;border:1px solid #93c5fd;' },
    REVISION:       { texto: 'COMPROBACIÓN EN REVISIÓN', icono: '…', estilo: 'background:#ede9fe;color:#5b21b6;border:1px solid #c4b5fd;' },
    DEVUELTA:       { texto: 'DEVUELTA: FALTA ALGO', icono: '↩', estilo: 'background:#ffedd5;color:#9a3412;border:1px solid #fdba74;' },
    ATRASADA:       { texto: 'ATRASADA DE PAGO', icono: '!', estilo: 'background:#fee2e2;color:#991b1b;border:1px solid #fca5a5;' },
    COMPROBADA:     { texto: 'COMPROBADA', icono: '✓', estilo: 'background:#dcfce7;color:#166534;border:1px solid #86efac;' },
    RECHAZADA:      { texto: 'PAGO RECHAZADO', icono: '✕', estilo: 'background:#fecaca;color:#7f1d1d;border:1px solid #f87171;' },
    CANCELADA:      { texto: 'CANCELADA', icono: '—', estilo: 'background:#f3f4f6;color:#4b5563;border:1px solid #d1d5db;' }
};

function textoEstado(estado) {
    return (ESTADOS_SOLICITUD[estado] || { texto: estado }).texto;
}

function formatoFechaCorta(fecha) {
    if (!fecha) return '';
    return `${String(fecha.getDate()).padStart(2, '0')}/${String(fecha.getMonth() + 1).padStart(2, '0')}/${fecha.getFullYear()}`;
}

function formatoMoneda(valor) {
    return '$' + (Number(valor) || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Etiqueta de color con texto (el color nunca va solo). Acepta el estado (texto) o el objeto de estadoSolicitud.
function etiquetaEstado(estado, diasAtraso) {
    if (estado && typeof estado === 'object') { diasAtraso = estado.diasAtraso; estado = estado.estado; }
    const e = ESTADOS_SOLICITUD[estado] || { texto: estado || '', icono: '', estilo: '' };
    const extra = (estado === 'ATRASADA' || estado === 'DEVUELTA') && diasAtraso ? ` · ${diasAtraso} d` : '';
    return `<span style="display:inline-block;white-space:nowrap;font-size:9.5px;font-weight:bold;padding:1px 6px;border-radius:999px;${e.estilo}">${e.icono} ${e.texto}${extra}</span>`;
}

// ---------------------------------------------------------------- BLOQUEO DEL GENERADOR
// Si una persona junta 5 solicitudes con PAGO AUTORIZADO que lleva 6 dias o mas sin comprobar,
// ya no puede generar solicitudes nuevas. Desde ese momento tiene 3 dias mas para subir sus
// facturas. Las que ya envio (EN REVISION) no cuentan: ya hizo su parte. Las DEVUELTAS si cuentan.
// En cuanto compruebe y le queden menos de 5, se desbloquea sola.
const REGLA_BLOQUEO = { limite: 5, dias: 6, gracia: 3 };

function sumarDias(fecha, dias) {
    const d = inicioDelDia(fecha);
    d.setDate(d.getDate() + dias);
    return d;
}

// Devuelve { bloqueado, pendientes: [{ r, est, diasDesdePago, fechaCruce }], porVencer, fechaBloqueo, fechaLimite, diasRestantes, graciaVencida }
function revisarBloqueo(registros, hoy) {
    hoy = hoy || new Date();
    const regla = REGLA_BLOQUEO;
    const sinComprobar = (registros || []).map(r => ({ r, est: estadoSolicitud(r) }))
        .filter(x => ['PENDIENTE', 'ATRASADA', 'DEVUELTA'].includes(x.est.estado))
        .map(x => {
            const pago = convertirFechaMX(x.r.fechaPago) || convertirFechaMX(x.r.fechaSolicitud);
            x.diasDesdePago = pago ? Math.max(0, diasEntre(pago, hoy)) : 0;
            x.fechaCruce = pago ? sumarDias(pago, regla.dias) : inicioDelDia(hoy);
            return x;
        });
    const pendientes = sinComprobar.filter(x => x.diasDesdePago >= regla.dias).sort((a, b) => a.fechaCruce - b.fechaCruce);
    // Las que todavia no llegan a 6 dias (para avisar antes del bloqueo)
    const porVencer = sinComprobar.filter(x => x.diasDesdePago < regla.dias).sort((a, b) => a.fechaCruce - b.fechaCruce);
    const resultado = { bloqueado: false, pendientes, porVencer, regla };
    if (pendientes.length < regla.limite) return resultado;
    const fechaBloqueo = pendientes[regla.limite - 1].fechaCruce;
    const fechaLimite = sumarDias(fechaBloqueo, regla.gracia);
    const diasRestantes = diasEntre(hoy, fechaLimite);
    return { ...resultado, bloqueado: true, fechaBloqueo, fechaLimite, diasRestantes, graciaVencida: diasRestantes < 0 };
}

function textoPlazoBloqueo(b) {
    if (!b.bloqueado) return '';
    if (b.graciaVencida) return `El plazo de ${b.regla.gracia} días venció el ${formatoFechaCorta(b.fechaLimite)}.`;
    if (b.diasRestantes === 0) return `Hoy (${formatoFechaCorta(b.fechaLimite)}) es el último día de tu plazo.`;
    return `Te quedan ${b.diasRestantes} día(s): tienes hasta el ${formatoFechaCorta(b.fechaLimite)}.`;
}
