// LECTURA Y ESCRITURA DE DATOS GUARDADOS EN EL NAVEGADOR (localStorage)
// Funciona como copia local. Las solicitudes y cuentas se sincronizan con Firebase
// desde js/comun/sincronizacion.js (si esa pagina lo carga).
// Se conservan las mismas claves que la version anterior, asi no se pierde nada de lo ya capturado.

function obtenerSesion() {
    const s = localStorage.getItem('pibe_sesion_activa');
    return s ? JSON.parse(s) : null;
}

function obtenerRegistros() {
    return JSON.parse(localStorage.getItem('pibe_control_solicitudes')) || [];
}

function guardarRegistros(registros) {
    localStorage.setItem('pibe_control_solicitudes', JSON.stringify(registros));
}

function claveCuentasLocal(sesion) {
    return `pibe_cuentas_${sesion.nombre}_${sesion.area}`.replace(/\s+/g, '_');
}

function obtenerCuentasUsuarioActual() {
    const sesion = obtenerSesion();
    if (!sesion) return [];
    const claveKey = claveCuentasLocal(sesion);
    let cuentas = JSON.parse(localStorage.getItem(claveKey));

    // Cada usuario empieza sin cuentas: las captura el mismo en la pagina de Cuentas
    if (!cuentas) return [];

    // Limpieza unica: quita las 3 cuentas de ejemplo que versiones anteriores cargaban solas.
    // Las cuentas que el usuario haya capturado se conservan.
    const marcaLimpieza = claveKey + '_sin_ejemplos';
    if (!localStorage.getItem(marcaLimpieza)) {
        const EJEMPLOS = [
            "PLUXEE MEXICO SA DE CV|02118055030006",
            "TOTAL PLAY TELECOMUNICACIONES S.A.P.I. DE C.V.|ND",
            "PASE SERVICIOS ELECTRONICOS|684180069000375724"
        ];
        const filtradas = cuentas.filter(c => !EJEMPLOS.includes(`${c.nombre}|${c.clabe}`));
        if (filtradas.length !== cuentas.length) {
            cuentas = filtradas;
            localStorage.setItem(claveKey, JSON.stringify(cuentas));
        }
        localStorage.setItem(marcaLimpieza, '1');
    }
    return cuentas;
}

// Guarda las cuentas en este navegador y las envia a Firebase
function guardarCuentasUsuarioActual(cuentas) {
    const sesion = obtenerSesion();
    if (!sesion) return;
    const claveKey = claveCuentasLocal(sesion);
    localStorage.setItem(claveKey, JSON.stringify(cuentas));
    localStorage.setItem(claveKey + '_pendiente', '1'); // falta subirlas a Firebase
    if (typeof subirCuentasUsuario === 'function') subirCuentasUsuario();
}
