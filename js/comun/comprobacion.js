// COMPROBACION Y ATRASO DE SOLICITUDES
//
// Una solicitud esta:
//   COMPROBADA -> un administrador la marco como comprobada en el PANEL ADMIN
//   PENDIENTE  -> aun no se comprueba y esta dentro del plazo
//   ATRASADA   -> aun no se comprueba y ya paso el plazo (dias naturales desde la fecha de solicitud)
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

// Devuelve { estado, diasTranscurridos, diasAtraso, fechaLimite }
function estadoSolicitud(reg, plazo) {
    const dias = plazo || obtenerPlazoComprobacion();
    const fecha = convertirFechaMX(reg.fechaSolicitud);
    const hoy = new Date();
    const transcurridos = fecha ? Math.max(0, diasEntre(fecha, hoy)) : 0;
    const limite = fecha ? new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() + dias) : null;

    if (String(reg.statusComprobacion || '').toUpperCase() === 'COMPROBADA') {
        return {
            estado: 'COMPROBADA',
            diasTranscurridos: transcurridos,
            diasAtraso: parseInt(reg.diasAtrasoComprobacion, 10) || 0,
            fechaLimite: limite
        };
    }
    const atraso = Math.max(0, transcurridos - dias);
    return {
        estado: atraso > 0 ? 'ATRASADA' : 'PENDIENTE',
        diasTranscurridos: transcurridos,
        diasAtraso: atraso,
        fechaLimite: limite
    };
}

function formatoFechaCorta(fecha) {
    if (!fecha) return '';
    return `${String(fecha.getDate()).padStart(2, '0')}/${String(fecha.getMonth() + 1).padStart(2, '0')}/${fecha.getFullYear()}`;
}

function formatoMoneda(valor) {
    return '$' + (Number(valor) || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Etiqueta de color con texto (el color nunca va solo)
function etiquetaEstado(estado, diasAtraso) {
    const estilos = {
        COMPROBADA: 'background:#dcfce7;color:#166534;border:1px solid #86efac;',
        PENDIENTE:  'background:#fef9c3;color:#854d0e;border:1px solid #fde047;',
        ATRASADA:   'background:#fee2e2;color:#991b1b;border:1px solid #fca5a5;'
    };
    const iconos = { COMPROBADA: '✓', PENDIENTE: '●', ATRASADA: '!' };
    const extra = estado === 'ATRASADA' ? ` ${diasAtraso} d` : '';
    return `<span style="display:inline-block;white-space:nowrap;font-size:9.5px;font-weight:bold;padding:1px 6px;border-radius:999px;${estilos[estado] || ''}">${iconos[estado] || ''} ${estado}${extra}</span>`;
}
