// SERVICIO DE USUARIOS: lee y guarda usuarios en Firebase (Realtime Database)
//
// Orden para obtener la lista de usuarios:
//   1) Firebase (nodo "usuarios"), si esta configurado y hay internet.
//   2) La ultima lista descargada de Firebase en este navegador.
//   3) La lista base de js/datos/usuarios.js.

const COLECCION_USUARIOS = 'usuarios';
const CLAVE_CACHE_USUARIOS = 'pibe_usuarios_cache';
const TIEMPO_ESPERA_FIREBASE = 8000; // milisegundos

let _baseDatos = null;

function firebaseConfigurado() {
    return typeof FIREBASE_CONFIG !== 'undefined' && !!FIREBASE_CONFIG.apiKey && !!FIREBASE_CONFIG.databaseURL;
}

function firebaseDisponible() {
    return firebaseConfigurado() && typeof firebase !== 'undefined' && !!firebase.database;
}

function obtenerBaseDatos() {
    if (!firebaseDisponible()) return null;
    if (!_baseDatos) {
        if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
        _baseDatos = firebase.database();
    }
    return _baseDatos;
}

function conTiempoLimite(promesa) {
    return Promise.race([
        promesa,
        new Promise((_, rechazar) => setTimeout(() => rechazar(new Error('Firebase no respondio a tiempo')), TIEMPO_ESPERA_FIREBASE))
    ]);
}

function normalizarIdUsuario(usuario) {
    return String(usuario || '').trim().toLowerCase();
}

// Realtime Database no permite "." en las claves: i.leijaa se guarda como i,leijaa
function claveFirebase(idUsuario) {
    return normalizarIdUsuario(idUsuario).replace(/\./g, ',').replace(/[#$\[\]\/]/g, '_');
}

function refUsuarios(db) {
    return db.ref(COLECCION_USUARIOS);
}

// Completa campos faltantes para que todo usuario tenga la misma forma
function completarUsuario(u) {
    return {
        usuario: normalizarIdUsuario(u.usuario),
        password: String(u.password || ''),
        nombre: String(u.nombre || '').toUpperCase(),
        empresa: u.empresa || 'PIBE',
        area: String(u.area || '').toUpperCase(),
        jefe: String(u.jefe || '').toUpperCase(),
        prefijoControl: String(u.prefijoControl || '').toUpperCase(),
        ubicaciones: Array.isArray(u.ubicaciones) && u.ubicaciones.length ? u.ubicaciones : ['TODAS'],
        tiposGasto: Array.isArray(u.tiposGasto) ? u.tiposGasto : [],
        accesos: Array.isArray(u.accesos) ? u.accesos : ['generador', 'cuentas', 'control'],
        conceptos: Array.isArray(u.conceptos) ? u.conceptos : [],
        // Secciones del PANEL ADMIN que puede ver (si no tiene la lista, ve todas)
        seccionesPanel: Array.isArray(u.seccionesPanel) && u.seccionesPanel.length
            ? u.seccionesPanel.filter(id => SECCIONES_PANEL.some(sp => sp.id === id))
            : SECCIONES_PANEL.map(sp => sp.id),
        activo: u.activo !== false
    };
}

// Secciones del PANEL ADMIN. Cada usuario con acceso al panel puede tener solo algunas.
// Quien tiene acceso a USUARIOS (Sistemas) siempre ve todas.
const SECCIONES_PANEL = [
    { id: 'resumen',      titulo: 'Resumen',              detalle: 'Indicadores, gráfica, totales por área y persona, movimientos' },
    { id: 'pago',         titulo: 'Área de pago',         detalle: 'Autorizar o rechazar pagos' },
    { id: 'comprobacion', titulo: 'Área de comprobación', detalle: 'Revisar facturas: aprobar o regresar con comentario' },
    { id: 'combustible',  titulo: 'Combustible y TAG',    detalle: 'Gastos de combustible y TAG, combustible de Operaciones' }
];

function seccionesPanelDe(u) {
    if (!u) return [];
    const accesos = u.accesos || [];
    if (accesos.includes('usuarios')) return SECCIONES_PANEL.map(sp => sp.id);
    if (!accesos.includes('panel')) return [];
    const lista = Array.isArray(u.seccionesPanel) && u.seccionesPanel.length ? u.seccionesPanel : SECCIONES_PANEL.map(sp => sp.id);
    return SECCIONES_PANEL.map(sp => sp.id).filter(id => lista.includes(id));
}

function leerCacheUsuarios() {
    try { return JSON.parse(localStorage.getItem(CLAVE_CACHE_USUARIOS)) || null; } catch (e) { return null; }
}

// Devuelve { usuarios: [...], origen: 'firebase' | 'cache' | 'base', error?: string }
async function cargarUsuarios() {
    const db = obtenerBaseDatos();
    if (db) {
        try {
            const foto = await conTiempoLimite(refUsuarios(db).once('value'));
            const datos = foto.val() || {};
            const usuarios = Object.keys(datos).map(k => completarUsuario(datos[k]));
            if (usuarios.length > 0) {
                localStorage.setItem(CLAVE_CACHE_USUARIOS, JSON.stringify(usuarios));
                return { usuarios, origen: 'firebase' };
            }
            // Firebase conectado pero sin usuarios todavia: usar la lista base
            return { usuarios: USUARIOS_BASE.map(completarUsuario), origen: 'base', vacio: true };
        } catch (e) {
            console.error('Error al leer usuarios de Firebase:', e);
            const cache = leerCacheUsuarios();
            if (cache) return { usuarios: cache.map(completarUsuario), origen: 'cache', error: e.message };
            return { usuarios: USUARIOS_BASE.map(completarUsuario), origen: 'base', error: e.message };
        }
    }
    const cache = firebaseConfigurado() ? leerCacheUsuarios() : null;
    if (cache) return { usuarios: cache.map(completarUsuario), origen: 'cache' };
    return { usuarios: USUARIOS_BASE.map(completarUsuario), origen: 'base' };
}

async function guardarUsuarioRemoto(u) {
    const db = obtenerBaseDatos();
    if (!db) throw new Error('Firebase no esta configurado. Llena el archivo js/firebase-config.js.');
    const datos = completarUsuario(u);
    datos.actualizado = new Date().toISOString();
    await conTiempoLimite(refUsuarios(db).child(claveFirebase(datos.usuario)).set(datos));
    return datos;
}

async function eliminarUsuarioRemoto(idUsuario) {
    const db = obtenerBaseDatos();
    if (!db) throw new Error('Firebase no esta configurado.');
    await conTiempoLimite(refUsuarios(db).child(claveFirebase(idUsuario)).remove());
}

// Sube a Firebase la lista base de js/datos/usuarios.js (solo los que no existan)
async function subirUsuariosBase() {
    const db = obtenerBaseDatos();
    if (!db) throw new Error('Firebase no esta configurado.');
    const foto = await conTiempoLimite(refUsuarios(db).once('value'));
    const existentes = foto.val() || {};
    const cambios = {};
    let nuevos = 0;
    USUARIOS_BASE.map(completarUsuario).forEach(u => {
        const clave = claveFirebase(u.usuario);
        if (!existentes[clave]) {
            cambios[clave] = { ...u, actualizado: new Date().toISOString() };
            nuevos++;
        }
    });
    if (nuevos > 0) await conTiempoLimite(refUsuarios(db).update(cambios));
    return nuevos;
}

// Datos del usuario que se guardan en la sesion (sin contrasena)
function usuarioParaSesion(u) {
    const copia = { ...completarUsuario(u) };
    delete copia.password;
    return copia;
}

// Cuentas activas de la misma persona (mismo nombre y misma contrasena), una por area.
// Ej. MARIA ISABEL LEIJA GUERRERO: i.leijaa (ADQUISICIONES) e i.leijaf (FINANZAS).
function cuentasDeLaPersona(u, todos) {
    return (todos || []).filter(o => o.activo && o.accesos && o.accesos.length &&
        o.nombre === u.nombre && o.password && o.password === u.password);
}
