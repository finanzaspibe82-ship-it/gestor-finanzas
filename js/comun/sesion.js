// CONTROL DE SESION Y BARRA DE NAVEGACION COMPARTIDA
// Las paginas internas viven en la carpeta pag/. Cada una llama a requerirSesion('nombre-de-pagina') al cargar.

const PAGINAS_SISTEMA = [
    { id: 'generador', archivo: 'generador.html', titulo: 'GENERADOR SOLICITUDES' },
    { id: 'cuentas',   archivo: 'cuentas.html',   titulo: 'CUENTAS' },
    { id: 'control',   archivo: 'control.html',   titulo: 'CONTROL DE SOLICITUDES' },
    { id: 'panel',     archivo: 'panel.html',     titulo: 'PANEL ADMIN' },
    { id: 'direccion', archivo: 'direccion.html', titulo: 'ACTIVIDAD FINANZAS' },
    { id: 'usuarios',  archivo: 'usuarios.html',  titulo: 'USUARIOS' }
];

let PAGINA_ACTUAL = null;

// Acceso a una pagina. Quien tiene USUARIOS (Sistemas) tambien ve el PANEL ADMIN y ACTIVIDAD FINANZAS.
// El EDITOR DE USUARIOS entra a la pagina de usuarios, pero no es Sistemas (no ve el panel).
function tieneAcceso(u, pagina) {
    const accesos = (u && u.accesos) || [];
    return accesos.includes(pagina) ||
        ((pagina === 'panel' || pagina === 'direccion') && accesos.includes('usuarios')) ||
        (pagina === 'usuarios' && accesos.includes('editor_usuarios'));
}

function requerirSesion(paginaActiva) {
    PAGINA_ACTUAL = paginaActiva;
    const usuario = obtenerSesion();
    // Sin sesion, o sesion de la version anterior (sin usuario/accesos): volver al acceso
    if (!usuario || !usuario.usuario || !Array.isArray(usuario.accesos)) {
        localStorage.removeItem('pibe_sesion_activa');
        window.location.href = '../index.html';
        return null;
    }
    // Pagina no permitida para este usuario: mandarlo a la primera que si tenga
    if (!tieneAcceso(usuario, paginaActiva)) {
        const permitida = PAGINAS_SISTEMA.find(p => tieneAcceso(usuario, p.id));
        window.location.href = permitida ? permitida.archivo : '../index.html';
        return null;
    }
    dibujarBarraNavegacion(paginaActiva, usuario);
    return usuario;
}

function dibujarBarraNavegacion(paginaActiva, u) {
    const contenedor = document.getElementById('barra-navegacion');
    if (!contenedor) return;

    const pestanas = PAGINAS_SISTEMA.filter(p => tieneAcceso(u, p.id)).map(p =>
        `<a href="${p.archivo}" class="excel-tab ${p.id === paginaActiva ? 'active' : ''}">${p.titulo}</a>`
    ).join('');

    contenedor.innerHTML = `
        <div class="max-w-6xl mx-auto mb-3 flex justify-between items-end no-print">
            <div class="excel-tabs-bar shadow-md">${pestanas}</div>
            <div class="flex items-center gap-2">
                <span id="campana-notif"></span>
                <span id="estado-sync"></span>
                <span class="bg-blue-100 text-blue-900 text-xs font-bold px-3 py-1 rounded border border-blue-400">Usuario: ${u.nombre} (${u.area})</span>
                ${selectorAreaHTML(u)}
                <button onclick="cerrarSesion()" class="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold rounded shadow">Cambiar</button>
                <span class="bg-green-100 text-green-800 text-xs font-semibold px-2.5 py-1 rounded border border-green-400">Sociedad: PIBE LOGISTIC</span>
            </div>
        </div>`;
    if (typeof pintarCampana === 'function') pintarCampana();
}

function cerrarSesion() {
    localStorage.removeItem('pibe_sesion_activa');
    window.location.href = '../index.html';
}

// ---------------------------------------------------------------- Cambio de area
// Quien tiene una cuenta por area (mismo nombre y contrasena) elige el area al entrar
// y puede cambiarla aqui sin volver a escribir su contrasena.
function selectorAreaHTML(u) {
    const cuentas = u.cuentasVinculadas || [];
    if (cuentas.length < 2) return '';
    return `<label class="text-xs font-bold text-gray-700 flex items-center gap-1" title="Cambiar el área con la que trabajas">Área:
        <select onchange="cambiarArea(this.value)" class="text-xs font-bold border border-gray-400 rounded px-1 py-0.5 bg-white text-gray-900">
            ${cuentas.map(c => `<option value="${c.usuario}" ${c.usuario === u.usuario ? 'selected' : ''}>${c.area}</option>`).join('')}
        </select></label>`;
}

async function cambiarArea(idUsuario) {
    const actual = obtenerSesion();
    if (!actual || idUsuario === actual.usuario) return;
    const vinculadas = actual.cuentasVinculadas || [];
    if (!vinculadas.some(c => c.usuario === idUsuario) || typeof cargarUsuarios !== 'function') return;
    const { usuarios } = await cargarUsuarios();
    const destino = usuarios.find(x => x.usuario === idUsuario);
    if (!destino || !destino.activo || destino.nombre !== actual.nombre) {
        alert('No se pudo cambiar de área: esa cuenta no está activa. Contacta a Sistemas.');
        dibujarBarraNavegacion(PAGINA_ACTUAL, actual);
        return;
    }
    const nueva = usuarioParaSesion(destino);
    nueva.cuentasVinculadas = vinculadas;
    localStorage.setItem('pibe_sesion_activa', JSON.stringify(nueva));
    const pagina = tieneAcceso(nueva, PAGINA_ACTUAL) ? PAGINAS_SISTEMA.find(p => p.id === PAGINA_ACTUAL) : PAGINAS_SISTEMA.find(p => tieneAcceso(nueva, p.id));
    window.location.href = pagina ? pagina.archivo : '../index.html';
}
