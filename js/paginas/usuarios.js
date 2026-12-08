// PAGINA: ADMINISTRACION DE USUARIOS (pag/usuarios.html)
// Solo la ven los usuarios con el acceso "usuarios" (por ejemplo, el area de SISTEMAS).
// Los cambios se guardan en Firebase Realtime Database (nodo "usuarios").

let LISTA_USUARIOS = [];
let ORIGEN_LISTA = 'base';
let usuarioEditando = null; // id original del usuario que se edita (null = nuevo)

function esc(texto) {
    return String(texto == null ? '' : texto).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------------------------------------------------------------- Estado de Firebase
function mostrarEstadoFirebase(resultado) {
    const etiqueta = document.getElementById('estado-firebase');
    const aviso = document.getElementById('aviso-firebase');
    const btnBase = document.getElementById('btn-cargar-base');
    aviso.classList.add('hidden');
    btnBase.classList.add('hidden');

    if (!firebaseConfigurado()) {
        etiqueta.className = 'estado-firebase aviso';
        etiqueta.innerText = 'FIREBASE SIN CONFIGURAR';
        aviso.innerHTML = '<b>Firebase todavía no está configurado.</b> Puedes revisar los usuarios, pero para guardar cambios ' +
            'llena los datos de tu proyecto en <code>js/firebase-config.js</code>. Mientras tanto se muestra la lista base del archivo CUENTAS.xlsx.';
        aviso.classList.remove('hidden');
    } else if (resultado.origen === 'firebase') {
        etiqueta.className = 'estado-firebase ok';
        etiqueta.innerText = 'CONECTADO A FIREBASE';
    } else if (resultado.vacio) {
        etiqueta.className = 'estado-firebase aviso';
        etiqueta.innerText = 'FIREBASE SIN USUARIOS';
        aviso.innerHTML = '<b>Firebase está conectado pero aún no tiene usuarios.</b> Presiona <b>CARGAR USUARIOS INICIALES A FIREBASE</b> ' +
            'para subir los 20 usuarios del archivo CUENTAS.xlsx. Después podrás modificarlos aquí.';
        aviso.classList.remove('hidden');
        btnBase.classList.remove('hidden');
    } else {
        etiqueta.className = 'estado-firebase error';
        etiqueta.innerText = 'SIN CONEXIÓN A FIREBASE';
        aviso.innerHTML = '<b>No se pudo conectar con Firebase</b> (' + esc(resultado.error || 'sin internet') + '). ' +
            'Se muestra la última lista disponible; los cambios no se pueden guardar hasta recuperar la conexión.';
        aviso.classList.remove('hidden');
    }
}

function puedeGuardar() {
    return firebaseDisponible() && (ORIGEN_LISTA === 'firebase' || ORIGEN_LISTA === 'base');
}

// ---------------------------------------------------------------- Lista
async function recargarUsuarios() {
    const resultado = await cargarUsuarios();
    LISTA_USUARIOS = resultado.usuarios.sort((a, b) => a.nombre.localeCompare(b.nombre) || a.area.localeCompare(b.area));
    ORIGEN_LISTA = resultado.origen;
    mostrarEstadoFirebase(resultado);
    llenarListasDeApoyo();
    dibujarListaUsuarios();
}

function dibujarListaUsuarios() {
    const filtro = eliminarTildesYMayusculas(document.getElementById('buscar-usuario').value);
    const cuerpo = document.getElementById('lista-usuarios');
    const visibles = LISTA_USUARIOS.filter(u =>
        !filtro || eliminarTildesYMayusculas(`${u.usuario} ${u.nombre} ${u.area} ${textoUbicaciones(u)}`).includes(filtro));

    cuerpo.innerHTML = visibles.map(u => `
        <tr class="${u.usuario === usuarioEditando ? 'seleccionado' : ''} ${u.activo ? '' : 'inactivo'}" onclick="editarUsuario('${esc(u.usuario)}')">
            <td><b>${esc(u.usuario)}</b>${u.accesos.includes('usuarios') ? '<span class="etiqueta-admin">ADMIN</span>' : ''}</td>
            <td>${esc(u.nombre)}</td>
            <td>${esc(u.area)}</td>
            <td>${esc(textoUbicaciones(u))}</td>
            <td><span class="etiqueta-estado ${u.activo ? 'activo' : 'inactivo'}">${u.activo ? 'ACTIVO' : 'INACTIVO'}</span></td>
        </tr>`).join('') || '<tr><td colspan="5" style="text-align:center;padding:20px;color:#6b7280;">No hay usuarios que coincidan.</td></tr>';

    document.getElementById('contador-usuarios').innerText =
        `${visibles.length} de ${LISTA_USUARIOS.length} usuarios · ${LISTA_USUARIOS.filter(u => u.activo).length} activos`;
}

// Listas de sugerencias (areas, jefes) y "copiar permisos de"
function llenarListasDeApoyo() {
    const unicos = campo => [...new Set(LISTA_USUARIOS.map(u => u[campo]).filter(Boolean))].sort();
    document.getElementById('lista-areas').innerHTML = unicos('area').map(a => `<option value="${esc(a)}">`).join('');
    document.getElementById('lista-jefes').innerHTML = unicos('jefe').map(j => `<option value="${esc(j)}">`).join('');
    document.getElementById('copiar-de').innerHTML = '<option value="">-- ELEGIR --</option>' +
        LISTA_USUARIOS.map(u => `<option value="${esc(u.usuario)}">${esc(u.nombre)} (${esc(u.area)})</option>`).join('');
}

// ---------------------------------------------------------------- Formulario: construccion
function construirFormulario() {
    // Tipos de gasto
    document.getElementById('u-tipos-gasto').innerHTML = TIPOS_GASTO.map(t =>
        `<label class="opcion"><input type="checkbox" value="${t}"> ${t}</label>`).join('');

    // Ubicaciones agrupadas por FF
    document.getElementById('u-ubicaciones').innerHTML = Object.keys(CATALOGO_UBICACIONES).map(ff => `
        <div class="grupo-ff" data-ff="${esc(ff)}">
            <label class="grupo-ff-titulo">
                <input type="checkbox" class="chk-ff" value="${esc(ff)}" onchange="alCambiarUbicaciones()"> FF ${esc(ff)} (todas)
            </label>
            <div class="grupo-ff-plazas">
                ${CATALOGO_UBICACIONES[ff].map(p => `
                    <label><input type="checkbox" class="chk-plaza" value="${esc(p)}" data-ff="${esc(ff)}" onchange="alCambiarUbicaciones()"> ${esc(p)}</label>`).join('')}
            </div>
        </div>`).join('');

    // Conceptos con su clave
    document.getElementById('u-conceptos').innerHTML = CATALOGO_CONCEPTOS.map(c => `
        <label data-texto="${esc(eliminarTildesYMayusculas(c.aux + ' ' + c.clave))}">
            <input type="checkbox" value="${esc(c.aux)}" onchange="actualizarContadorConceptos()">
            <span>${esc(c.aux)}</span>
            <span class="clave">${esc(c.clave || 'SIN CLAVE')}</span>
        </label>`).join('');
}

// ---------------------------------------------------------------- Formulario: ubicaciones y conceptos
function alCambiarUbicaciones() {
    const todas = document.getElementById('u-ubi-todas').checked;
    document.getElementById('u-ubicaciones').classList.toggle('deshabilitado', todas);
    document.querySelectorAll('#u-ubicaciones .grupo-ff').forEach(grupo => {
        const ffMarcado = grupo.querySelector('.chk-ff').checked;
        grupo.querySelectorAll('.chk-plaza').forEach(chk => {
            if (ffMarcado) chk.checked = true;
            chk.disabled = ffMarcado;
        });
    });
}

function leerUbicaciones() {
    if (document.getElementById('u-ubi-todas').checked) return ['TODAS'];
    const lista = [];
    document.querySelectorAll('#u-ubicaciones .grupo-ff').forEach(grupo => {
        const ff = grupo.querySelector('.chk-ff');
        if (ff.checked) {
            lista.push(ff.value);
        } else {
            grupo.querySelectorAll('.chk-plaza:checked').forEach(p => {
                // Plaza con el mismo nombre que un FF (ej. CORPORATIVO > MEXICO): se guarda su FF
                const valor = (CATALOGO_UBICACIONES[p.value] && p.dataset.ff !== p.value) ? p.dataset.ff : p.value;
                if (!lista.includes(valor)) lista.push(valor);
            });
        }
    });
    return lista;
}

function ponerUbicaciones(ubicaciones) {
    const lista = ubicaciones || [];
    document.getElementById('u-ubi-todas').checked = lista.includes('TODAS');
    document.querySelectorAll('#u-ubicaciones .chk-ff').forEach(chk => chk.checked = lista.includes(chk.value));
    document.querySelectorAll('#u-ubicaciones .chk-plaza').forEach(chk => {
        chk.disabled = false;
        // Una plaza cuenta si se nombra directamente (y no es un FF con el mismo nombre)
        chk.checked = lista.includes(chk.value) && !(CATALOGO_UBICACIONES[chk.value] && chk.dataset.ff !== chk.value);
    });
    alCambiarUbicaciones();
}

function filtrarConceptos() {
    const filtro = eliminarTildesYMayusculas(document.getElementById('buscar-concepto').value);
    document.querySelectorAll('#u-conceptos label').forEach(l => {
        l.style.display = !filtro || l.dataset.texto.includes(filtro) ? '' : 'none';
    });
}

function marcarConceptos(valor) {
    // Solo afecta a los conceptos visibles con el filtro actual
    document.querySelectorAll('#u-conceptos label').forEach(l => {
        if (l.style.display !== 'none') l.querySelector('input').checked = valor;
    });
    actualizarContadorConceptos();
}

function actualizarContadorConceptos() {
    const marcados = document.querySelectorAll('#u-conceptos input:checked').length;
    document.getElementById('contador-conceptos').innerText = `${marcados} de ${CATALOGO_CONCEPTOS.length} seleccionados`;
}

function marcarCasillas(selector, valores) {
    document.querySelectorAll(selector).forEach(chk => chk.checked = (valores || []).includes(chk.value));
}

function leerCasillas(selector) {
    return [...document.querySelectorAll(selector + ':checked')].map(chk => chk.value);
}

// ---------------------------------------------------------------- Abrir / llenar editor
function mostrarEditor(titulo) {
    document.getElementById('editor-vacio').classList.add('hidden');
    document.getElementById('editor-usuario').classList.remove('hidden');
    document.getElementById('titulo-editor').innerText = titulo;
    document.getElementById('buscar-concepto').value = '';
    document.getElementById('copiar-de').value = '';
    filtrarConceptos();
    document.querySelectorAll('#editor-usuario .campo.error').forEach(c => c.classList.remove('error'));
    dibujarListaUsuarios();
}

function llenarPermisos(u) {
    marcarCasillas('#u-accesos input', u.accesos);
    marcarCasillas('#u-tipos-gasto input', u.tiposGasto);
    ponerUbicaciones(u.ubicaciones);
    marcarCasillas('#u-conceptos input', u.conceptos);
    actualizarContadorConceptos();
}

function nuevoUsuario() {
    usuarioEditando = null;
    ['u-nombre', 'u-area', 'u-jefe', 'u-usuario', 'u-password', 'u-prefijo'].forEach(id => document.getElementById(id).value = '');
    document.getElementById('u-empresa').value = 'PIBE';
    document.getElementById('u-activo').checked = true;
    llenarPermisos({ accesos: ['generador', 'cuentas', 'control'], tiposGasto: [], ubicaciones: [], conceptos: [] });
    document.getElementById('btn-eliminar').classList.add('hidden');
    mostrarEditor('NUEVO USUARIO');
    document.getElementById('u-nombre').focus();
}

function editarUsuario(id) {
    const u = LISTA_USUARIOS.find(x => x.usuario === id);
    if (!u) return;
    usuarioEditando = u.usuario;
    document.getElementById('u-nombre').value = u.nombre;
    document.getElementById('u-area').value = u.area;
    document.getElementById('u-empresa').value = u.empresa || 'PIBE';
    document.getElementById('u-jefe').value = u.jefe;
    document.getElementById('u-usuario').value = u.usuario;
    document.getElementById('u-password').value = u.password;
    document.getElementById('u-password').type = 'password';
    document.getElementById('u-prefijo').value = u.prefijoControl;
    document.getElementById('u-activo').checked = u.activo;
    llenarPermisos(u);
    document.getElementById('btn-eliminar').classList.remove('hidden');
    mostrarEditor('MODIFICAR USUARIO: ' + u.nombre + ' (' + u.area + ')');
}

function copiarPermisosDe(id) {
    const origen = LISTA_USUARIOS.find(x => x.usuario === id);
    if (!origen) return;
    llenarPermisos(origen);
    if (!document.getElementById('u-jefe').value) document.getElementById('u-jefe').value = origen.jefe;
    if (!document.getElementById('u-area').value) document.getElementById('u-area').value = origen.area;
}

function cancelarEdicion() {
    usuarioEditando = null;
    document.getElementById('editor-usuario').classList.add('hidden');
    document.getElementById('editor-vacio').classList.remove('hidden');
    dibujarListaUsuarios();
}

function alternarPassword() {
    const campo = document.getElementById('u-password');
    campo.type = campo.type === 'password' ? 'text' : 'password';
}

// ---------------------------------------------------------------- Guardar / eliminar
function leerFormulario() {
    const val = id => document.getElementById(id).value.trim();
    return {
        nombre: val('u-nombre').toUpperCase().replace(/\s+/g, ' '),
        area: val('u-area').toUpperCase(),
        empresa: val('u-empresa').toUpperCase() || 'PIBE',
        jefe: val('u-jefe').toUpperCase().replace(/\s+/g, ' '),
        usuario: normalizarIdUsuario(val('u-usuario')),
        password: val('u-password'),
        prefijoControl: val('u-prefijo').toUpperCase(),
        activo: document.getElementById('u-activo').checked,
        accesos: leerCasillas('#u-accesos input'),
        tiposGasto: leerCasillas('#u-tipos-gasto input'),
        ubicaciones: leerUbicaciones(),
        conceptos: leerCasillas('#u-conceptos input')
    };
}

function validarUsuario(u) {
    const errores = [];
    const marcar = id => document.getElementById(id).classList.add('error');
    document.querySelectorAll('#editor-usuario .campo.error').forEach(c => c.classList.remove('error'));

    if (!u.nombre) { errores.push('Falta el nombre.'); marcar('u-nombre'); }
    if (!u.area) { errores.push('Falta el área.'); marcar('u-area'); }
    if (!u.jefe) { errores.push('Falta el jefe directo.'); marcar('u-jefe'); }
    if (!u.usuario) { errores.push('Falta el usuario.'); marcar('u-usuario'); }
    else if (/\s/.test(u.usuario)) { errores.push('El usuario no puede llevar espacios.'); marcar('u-usuario'); }
    else if (LISTA_USUARIOS.some(x => x.usuario === u.usuario && x.usuario !== usuarioEditando)) {
        errores.push(`El usuario "${u.usuario}" ya existe.`); marcar('u-usuario');
    }
    if (!u.password) { errores.push('Falta la contraseña.'); marcar('u-password'); }
    else if (u.password.length < 4) { errores.push('La contraseña debe tener al menos 4 caracteres.'); marcar('u-password'); }
    if (!/^[A-Z0-9]{4}$/.test(u.prefijoControl)) { errores.push('El prefijo debe tener exactamente 4 letras o números.'); marcar('u-prefijo'); }
    else {
        const repetido = LISTA_USUARIOS.find(x => x.prefijoControl === u.prefijoControl && x.usuario !== usuarioEditando);
        if (repetido) { errores.push(`El prefijo ${u.prefijoControl} ya lo usa ${repetido.nombre} (${repetido.area}).`); marcar('u-prefijo'); }
    }
    if (!u.accesos.length) errores.push('Marca al menos un acceso al gestor.');
    if (u.accesos.includes('generador')) {
        if (!u.tiposGasto.length) errores.push('Marca al menos un tipo de gasto.');
        if (!u.ubicaciones.length) errores.push('Marca al menos una ubicación (o TODAS).');
        if (!u.conceptos.length) errores.push('Marca al menos un concepto de pago.');
    }

    // Evitar que Sistemas se quite a si mismo el acceso de administracion
    const sesion = obtenerSesion();
    if (usuarioEditando && sesion && usuarioEditando === sesion.usuario) {
        if (!u.accesos.includes('usuarios')) errores.push('No puedes quitarte a ti mismo el acceso a USUARIOS.');
        if (!u.activo) errores.push('No puedes desactivar tu propio usuario.');
    }
    return errores;
}

async function guardarUsuarioActual() {
    if (!puedeGuardar()) {
        alert(firebaseConfigurado()
            ? 'No hay conexión con Firebase. Revisa tu internet e intenta de nuevo.'
            : 'Para guardar cambios primero configura Firebase en el archivo js/firebase-config.js.');
        return;
    }
    const u = leerFormulario();
    const errores = validarUsuario(u);
    if (errores.length) {
        alert('Revisa lo siguiente:\n\n• ' + errores.join('\n• '));
        return;
    }

    const boton = document.getElementById('btn-guardar');
    boton.disabled = true;
    boton.innerText = 'GUARDANDO...';
    try {
        // Si Firebase aun no tiene usuarios, primero se suben los de la lista base
        if (ORIGEN_LISTA === 'base') await subirUsuariosBase();

        await guardarUsuarioRemoto(u);
        // Si se cambio el nombre de usuario, borrar el registro anterior
        if (usuarioEditando && usuarioEditando !== u.usuario) await eliminarUsuarioRemoto(usuarioEditando);

        // Si el usuario modificado es el que tiene la sesion abierta, actualizar su sesion
        const sesion = obtenerSesion();
        if (sesion && (sesion.usuario === usuarioEditando || sesion.usuario === u.usuario)) {
            localStorage.setItem('pibe_sesion_activa', JSON.stringify(usuarioParaSesion(u)));
            dibujarBarraNavegacion('usuarios', usuarioParaSesion(u));
        }

        const eraNuevo = !usuarioEditando;
        usuarioEditando = u.usuario;
        await recargarUsuarios();
        editarUsuario(u.usuario);
        alert(eraNuevo ? `Usuario "${u.usuario}" creado correctamente.` : 'Cambios guardados correctamente.');
    } catch (e) {
        console.error(e);
        alert('No se pudo guardar: ' + e.message);
    } finally {
        boton.disabled = false;
        boton.innerText = 'GUARDAR CAMBIOS';
    }
}

async function eliminarUsuarioActual() {
    if (!usuarioEditando) return;
    const sesion = obtenerSesion();
    if (sesion && sesion.usuario === usuarioEditando) {
        alert('No puedes eliminar tu propio usuario.');
        return;
    }
    if (!puedeGuardar()) {
        alert('Para eliminar usuarios se necesita conexión con Firebase.');
        return;
    }
    const u = LISTA_USUARIOS.find(x => x.usuario === usuarioEditando);
    if (!confirm(`¿Eliminar definitivamente al usuario "${u.usuario}" (${u.nombre})?\n\nSi solo quieres que ya no entre, mejor desmarca "Usuario activo".`)) return;
    try {
        if (ORIGEN_LISTA === 'base') await subirUsuariosBase();
        await eliminarUsuarioRemoto(usuarioEditando);
        cancelarEdicion();
        await recargarUsuarios();
        alert('Usuario eliminado.');
    } catch (e) {
        console.error(e);
        alert('No se pudo eliminar: ' + e.message);
    }
}

async function cargarUsuariosIniciales() {
    if (!confirm('Se subirán a Firebase los usuarios del archivo CUENTAS.xlsx. ¿Continuar?')) return;
    try {
        const nuevos = await subirUsuariosBase();
        await recargarUsuarios();
        alert(`Se cargaron ${nuevos} usuarios a Firebase.`);
    } catch (e) {
        console.error(e);
        alert('No se pudieron cargar los usuarios: ' + e.message);
    }
}

// ---------------------------------------------------------------- Arranque
(function iniciarUsuarios() {
    if (!requerirSesion('usuarios')) return;
    construirFormulario();
    recargarUsuarios();
})();
