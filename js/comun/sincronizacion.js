// SINCRONIZACION DE SOLICITUDES Y CUENTAS CON FIREBASE (Realtime Database)
//
// Cada computadora guarda una copia local (localStorage) para que el sistema funcione
// aunque falle internet. Al abrir cada pagina:
//   1) Se descargan de Firebase las solicitudes y cuentas del usuario.
//   2) Lo que exista solo en esta computadora (por ejemplo, lo capturado antes de usar
//      Firebase o sin internet) se sube automaticamente.
//
// Estructura en Firebase:
//   solicitudes/<folio>        -> una solicitud (con el campo "usuario" de quien la hizo)
//   cuentas/<usuario>          -> { lista: [cuentas...], actualizado: fecha }

const NODO_SOLICITUDES = 'solicitudes';
const NODO_CUENTAS = 'cuentas';

// ---------------------------------------------------------------- Indicador en la barra
function mostrarEstadoSync(tipo, texto) {
    const caja = document.getElementById('estado-sync');
    if (!caja) return;
    const colores = {
        ok:      'background:#dcfce7;color:#14532d;border-color:#22c55e;',
        trabajo: 'background:#e0f2fe;color:#075985;border-color:#38bdf8;',
        aviso:   'background:#fef3c7;color:#78350f;border-color:#f59e0b;',
        local:   'background:#f3f4f6;color:#374151;border-color:#d1d5db;'
    };
    caja.setAttribute('style', 'font-size:11px;font-weight:bold;padding:3px 9px;border-radius:4px;border:1px solid;' + (colores[tipo] || colores.local));
    caja.innerText = texto;
}

function claveFolio(folio) {
    return String(folio || '').replace(/[.#$\[\]\/]/g, '_');
}

// Una solicitud pertenece al usuario si tiene su "usuario", o (registros anteriores) su nombre y area
function solicitudEsDelUsuario(reg, sesion) {
    if (reg.usuario) return reg.usuario === sesion.usuario;
    return eliminarTildesYMayusculas(reg.solicitante) === eliminarTildesYMayusculas(sesion.nombre) &&
           eliminarTildesYMayusculas(reg.area) === eliminarTildesYMayusculas(sesion.area);
}

// ---------------------------------------------------------------- Solicitudes
async function sincronizarSolicitudes(db, sesion) {
    const consulta = refSolicitudesDe(db, sesion.usuario);
    const foto = await conTiempoLimite(consulta.once('value'));
    const remotas = foto.val() || {};

    let locales = obtenerRegistros();
    const foliosRemotos = new Set(Object.values(remotas).map(r => r.noControlDireccion));

    // Subir las solicitudes de este usuario que solo existen en esta computadora
    const porSubir = {};
    locales.forEach(r => {
        if (r.noControlDireccion && solicitudEsDelUsuario(r, sesion) && !foliosRemotos.has(r.noControlDireccion)) {
            r.usuario = sesion.usuario;
            porSubir[claveFolio(r.noControlDireccion)] = r;
        }
    });
    if (Object.keys(porSubir).length) {
        await conTiempoLimite(db.ref(NODO_SOLICITUDES).update(porSubir));
    }

    // Traer a esta computadora las que estan en Firebase (hechas en otro equipo, o actualizadas)
    const indice = new Map(locales.map((r, i) => [r.noControlDireccion, i]));
    Object.values(remotas).forEach(r => {
        if (indice.has(r.noControlDireccion)) locales[indice.get(r.noControlDireccion)] = r;
        else locales.push(r);
    });
    guardarRegistros(locales);
    return Object.keys(porSubir).length;
}

function refSolicitudesDe(db, usuario) {
    return db.ref(NODO_SOLICITUDES).orderByChild('usuario').equalTo(usuario);
}

// Sube una solicitud nueva. Si falla (sin internet), se subira en la siguiente sincronizacion.
async function subirSolicitud(reg) {
    const db = obtenerBaseDatos();
    if (!db) return false;
    try {
        mostrarEstadoSync('trabajo', '⟳ Guardando en la nube...');
        await conTiempoLimite(db.ref(NODO_SOLICITUDES).child(claveFolio(reg.noControlDireccion)).set(reg));
        mostrarEstadoSync('ok', '☁ Guardado en la nube');
        return true;
    } catch (e) {
        console.error('No se pudo subir la solicitud:', e);
        mostrarEstadoSync('aviso', '⚠ Sin conexión: guardado en este equipo');
        return false;
    }
}

// Revisa en Firebase que el folio no lo haya usado ya otra computadora; si esta ocupado usa el siguiente
async function asignarFolioLibre(folio) {
    const db = obtenerBaseDatos();
    if (!db || !folio) return folio;
    try {
        const partes = folio.split('-');
        const base = partes.slice(0, -1).join('-');
        let numero = parseInt(partes[partes.length - 1], 10) || 1;
        for (let intento = 0; intento < 50; intento++) {
            const candidato = `${base}-${String(numero).padStart(3, '0')}`;
            const foto = await conTiempoLimite(db.ref(NODO_SOLICITUDES).child(claveFolio(candidato)).once('value'));
            if (!foto.exists()) return candidato;
            numero++;
        }
    } catch (e) {
        console.error('No se pudo verificar el folio en Firebase:', e);
    }
    return folio;
}

// ---------------------------------------------------------------- Cuentas
async function sincronizarCuentas(db, sesion) {
    const claveLocal = claveCuentasLocal(sesion);
    const ref = db.ref(NODO_CUENTAS).child(claveFirebase(sesion.usuario));
    const foto = await conTiempoLimite(ref.once('value'));
    const remoto = foto.val();
    const pendiente = localStorage.getItem(claveLocal + '_pendiente') === '1';
    const locales = obtenerCuentasUsuarioActual();

    if (!remoto || pendiente) {
        // Primera vez en Firebase, o hay cambios hechos sin internet: subir lo de esta computadora
        if (!remoto && !locales.length && !pendiente) return;
        await conTiempoLimite(ref.set({ lista: locales, actualizado: new Date().toISOString() }));
        localStorage.removeItem(claveLocal + '_pendiente');
    } else {
        // Firebase manda: traer la lista guardada
        const lista = Array.isArray(remoto.lista) ? remoto.lista : Object.values(remoto.lista || {});
        localStorage.setItem(claveLocal, JSON.stringify(lista));
        localStorage.setItem(claveLocal + '_sin_ejemplos', '1');
    }
}

async function subirCuentasUsuario() {
    const db = obtenerBaseDatos();
    const sesion = obtenerSesion();
    if (!db || !sesion) return false;
    const claveLocal = claveCuentasLocal(sesion);
    try {
        mostrarEstadoSync('trabajo', '⟳ Guardando en la nube...');
        await conTiempoLimite(db.ref(NODO_CUENTAS).child(claveFirebase(sesion.usuario))
            .set({ lista: obtenerCuentasUsuarioActual(), actualizado: new Date().toISOString() }));
        localStorage.removeItem(claveLocal + '_pendiente');
        mostrarEstadoSync('ok', '☁ Guardado en la nube');
        return true;
    } catch (e) {
        console.error('No se pudieron subir las cuentas:', e);
        mostrarEstadoSync('aviso', '⚠ Sin conexión: guardado en este equipo');
        return false;
    }
}

// ---------------------------------------------------------------- Permisos del usuario
// Trae de Firebase los datos actuales del usuario (por si Sistemas cambio sus permisos)
async function refrescarSesion(db, sesion) {
    const foto = await conTiempoLimite(db.ref(COLECCION_USUARIOS).child(claveFirebase(sesion.usuario)).once('value'));
    const datos = foto.val();
    if (!datos) return true; // Firebase aun sin usuarios: se conserva la sesion
    const actual = usuarioParaSesion(datos);
    if (!actual.activo) {
        alert('Tu usuario fue desactivado. Contacta a Sistemas.');
        cerrarSesion();
        return false;
    }
    if (sesion.cuentasVinculadas) actual.cuentasVinculadas = sesion.cuentasVinculadas;
    localStorage.setItem('pibe_sesion_activa', JSON.stringify(actual));
    if (PAGINA_ACTUAL && !tieneAcceso(actual, PAGINA_ACTUAL)) {
        const permitida = PAGINAS_SISTEMA.find(p => tieneAcceso(actual, p.id));
        window.location.href = permitida ? permitida.archivo : '../index.html';
        return false;
    }
    if (PAGINA_ACTUAL) dibujarBarraNavegacion(PAGINA_ACTUAL, actual);
    return true;
}

// ---------------------------------------------------------------- Sincronizacion general
// alTerminar: funcion de la pagina para volver a dibujar sus datos
async function sincronizarDatos(alTerminar) {
    const sesion = obtenerSesion();
    const db = obtenerBaseDatos();
    if (!sesion || !db) {
        mostrarEstadoSync('local', firebaseConfigurado() ? '⚠ Sin conexión a la nube' : 'Modo local');
        return;
    }
    mostrarEstadoSync('trabajo', '⟳ Sincronizando...');
    try {
        if (!(await refrescarSesion(db, sesion))) return;
        if (typeof cargarConceptosRemotos === 'function') await cargarConceptosRemotos();
        if (typeof cargarConfiguracionRemota === 'function') await cargarConfiguracionRemota();
        await sincronizarSolicitudes(db, sesion);
        await sincronizarCuentas(db, sesion);
        mostrarEstadoSync('ok', '☁ Sincronizado');
    } catch (e) {
        console.error('Error al sincronizar con Firebase:', e);
        mostrarEstadoSync('aviso', '⚠ Sin conexión: usando datos de este equipo');
    }
    if (typeof alTerminar === 'function') alTerminar();
}
