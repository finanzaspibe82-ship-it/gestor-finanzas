// CATALOGO DE CONCEPTOS EDITABLE (guardado en Firebase, nodo "conceptos")
//
// La lista de js/datos/catalogos.js es la base. Cuando Sistemas agrega o modifica
// conceptos desde la pestana USUARIOS, la lista nueva se guarda en Firebase y todas
// las computadoras la usan. Cada navegador guarda una copia para funcionar sin internet.

const NODO_CONCEPTOS = 'conceptos';
const CLAVE_CACHE_CONCEPTOS = 'pibe_conceptos_cache';
const CONCEPTOS_BASE = CATALOGO_CONCEPTOS.map(c => ({ ...c }));

function normalizarConcepto(texto) {
    return String(texto || '').toUpperCase().replace(/\s+/g, ' ').trim();
}

// Reemplaza el contenido de CATALOGO_CONCEPTOS (misma lista que usan todas las paginas)
function aplicarCatalogoConceptos(lista) {
    const limpia = (lista || [])
        .filter(c => c && c.aux)
        .map(c => ({ aux: normalizarConcepto(c.aux), clave: String(c.clave || '').trim() }))
        .sort((a, b) => a.aux.localeCompare(b.aux));
    if (!limpia.length) return;
    CATALOGO_CONCEPTOS.length = 0;
    limpia.forEach(c => CATALOGO_CONCEPTOS.push(c));
}

// Al cargar la pagina: usar la ultima lista descargada de Firebase, si existe
(function aplicarCacheConceptos() {
    try {
        const cache = JSON.parse(localStorage.getItem(CLAVE_CACHE_CONCEPTOS));
        if (Array.isArray(cache) && cache.length) aplicarCatalogoConceptos(cache);
    } catch (e) { /* sin cache */ }
})();

// Devuelve 'firebase' si se descargo de Firebase, 'base' si Firebase aun no tiene catalogo,
// o 'local' si no hubo conexion
async function cargarConceptosRemotos() {
    const db = obtenerBaseDatos();
    if (!db) return 'local';
    try {
        const foto = await conTiempoLimite(db.ref(NODO_CONCEPTOS).once('value'));
        const datos = foto.val();
        const lista = datos && (Array.isArray(datos.lista) ? datos.lista : Object.values(datos.lista || {}));
        if (lista && lista.length) {
            aplicarCatalogoConceptos(lista);
            localStorage.setItem(CLAVE_CACHE_CONCEPTOS, JSON.stringify(CATALOGO_CONCEPTOS));
            return 'firebase';
        }
        return 'base';
    } catch (e) {
        console.error('No se pudo leer el catalogo de conceptos:', e);
        return 'local';
    }
}

async function guardarCatalogoConceptos(lista) {
    const db = obtenerBaseDatos();
    if (!db) throw new Error('Firebase no esta configurado.');
    aplicarCatalogoConceptos(lista);
    await conTiempoLimite(db.ref(NODO_CONCEPTOS).set({ lista: CATALOGO_CONCEPTOS, actualizado: new Date().toISOString() }));
    localStorage.setItem(CLAVE_CACHE_CONCEPTOS, JSON.stringify(CATALOGO_CONCEPTOS));
}

// Cambia (o quita, si nuevoNombre es null) un concepto en todos los usuarios que lo tienen permitido.
// Devuelve cuantos usuarios se actualizaron.
async function renombrarConceptoEnUsuarios(nombreAnterior, nuevoNombre) {
    const db = obtenerBaseDatos();
    if (!db) throw new Error('Firebase no esta configurado.');
    const foto = await conTiempoLimite(db.ref(COLECCION_USUARIOS).once('value'));
    const usuarios = foto.val() || {};
    const cambios = {};
    Object.keys(usuarios).forEach(clave => {
        const lista = Array.isArray(usuarios[clave].conceptos) ? usuarios[clave].conceptos : Object.values(usuarios[clave].conceptos || {});
        if (!lista.includes(nombreAnterior)) return;
        let nueva = lista.filter(c => c !== nombreAnterior);
        if (nuevoNombre && !nueva.includes(nuevoNombre)) nueva.push(nuevoNombre);
        cambios[`${clave}/conceptos`] = nueva;
    });
    if (Object.keys(cambios).length) await conTiempoLimite(db.ref(COLECCION_USUARIOS).update(cambios));
    return Object.keys(cambios).length;
}
