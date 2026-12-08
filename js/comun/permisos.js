// PERMISOS DE CADA USUARIO: ubicaciones (FF y plazas), tipos de gasto y conceptos

const TIPOS_GASTO = ['OPERATIVO', 'ADMINISTRATIVO', 'DIRECCION'];

// FF al que pertenece una plaza (ej. HERMOSILLO -> MEXICO, LEON -> GUADALAJARA)
function ffDePlaza(nombre) {
    if (CATALOGO_UBICACIONES[nombre]) return nombre;
    return Object.keys(CATALOGO_UBICACIONES).find(ff => CATALOGO_UBICACIONES[ff].includes(nombre)) || null;
}

// Devuelve { FF: [plazas permitidas] } segun las ubicaciones del usuario
//  - "TODAS"          -> todos los FF con todas sus plazas
//  - un FF  (MERIDA)  -> ese FF con todas sus plazas
//  - una plaza (LEON) -> su FF (GUADALAJARA) solo con esa plaza
function ubicacionesPermitidas(u) {
    const lista = (u && u.ubicaciones) || ['TODAS'];
    if (lista.includes('TODAS')) {
        return JSON.parse(JSON.stringify(CATALOGO_UBICACIONES));
    }
    const resultado = {};
    lista.forEach(nombre => {
        if (CATALOGO_UBICACIONES[nombre]) {
            resultado[nombre] = [...CATALOGO_UBICACIONES[nombre]];
        } else {
            const ff = ffDePlaza(nombre);
            if (!ff) return;
            resultado[ff] = resultado[ff] || [];
            if (!resultado[ff].includes(nombre)) resultado[ff].push(nombre);
        }
    });
    // Respetar el orden del catalogo
    const ordenado = {};
    Object.keys(CATALOGO_UBICACIONES).forEach(ff => {
        if (resultado[ff]) ordenado[ff] = CATALOGO_UBICACIONES[ff].filter(p => resultado[ff].includes(p));
    });
    return ordenado;
}

function tiposGastoPermitidos(u) {
    const lista = (u && u.tiposGasto) || [];
    const filtrados = TIPOS_GASTO.filter(t => lista.includes(t));
    return filtrados.length ? filtrados : [...TIPOS_GASTO];
}

function conceptosPermitidos(u) {
    const lista = (u && u.conceptos) || [];
    return CATALOGO_CONCEPTOS.filter(c => lista.includes(c.aux));
}

// Texto corto para mostrar las ubicaciones (ej. "TODAS", "MERIDA, LEON")
function textoUbicaciones(u) {
    const lista = (u && u.ubicaciones) || ['TODAS'];
    return lista.includes('TODAS') ? 'TODAS' : lista.join(', ');
}
