// PAGINA: ADMINISTRACION DE USUARIOS (pag/usuarios.html)
// Solo la ven los usuarios con el acceso "usuarios" (por ejemplo, el area de SISTEMAS).
// Los cambios se guardan en Firebase Realtime Database (nodo "usuarios").

let LISTA_USUARIOS = [];
let ORIGEN_LISTA = 'base';
let usuarioEditando = null; // id original del usuario que se edita (null = nuevo)

// Accesos de administrador: solo Sistemas (acceso "usuarios") los puede dar o quitar.
// El "editor de usuarios" crea y modifica usuarios, pero no toca estos accesos, no modifica
// a usuarios de Sistemas, no elimina usuarios ni cambia el catalogo de conceptos.
const ACCESOS_ADMIN = ['panel', 'direccion', 'usuarios', 'editor_usuarios'];
function soySistemas() { return ((obtenerSesion() || {}).accesos || []).includes('usuarios'); }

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
    if (!soySistemas()) btnBase.style.display = 'none'; // cargar la lista base es solo para Sistemas

    if (!firebaseConfigurado()) {
        etiqueta.className = 'estado-firebase aviso';
        etiqueta.innerText = 'FIREBASE SIN CONFIGURAR';
        aviso.innerHTML = '<b>Firebase todavía no está configurado.</b> Puedes revisar los usuarios, pero para guardar cambios ' +
            'llena los datos de tu proyecto en <code>js/firebase-config.js</code>. Mientras tanto se muestra la lista base del archivo CUENTAS.xlsx.';
        aviso.classList.remove('hidden');
    } else if (resultado.origen === 'firebase') {
        etiqueta.className = 'estado-firebase ok';
        etiqueta.innerText = 'CONECTADO A FIREBASE';
        // Usuarios de la lista base que aun no estan en Firebase (por ejemplo, uno agregado despues)
        const ids = new Set(resultado.usuarios.map(u => u.usuario));
        const faltantes = USUARIOS_BASE.map(completarUsuario).filter(u => !ids.has(u.usuario));
        if (faltantes.length) {
            btnBase.innerText = `AGREGAR ${faltantes.length} USUARIO(S) DE LA LISTA BASE`;
            btnBase.classList.remove('hidden');
            aviso.innerHTML = `<b>Hay ${faltantes.length} usuario(s) en la lista base que aún no están en Firebase:</b> ` +
                faltantes.map(u => esc(u.nombre) + ' (' + esc(u.usuario) + ')').join(', ') +
                '. Presiona el botón azul de arriba para agregarlos.';
            aviso.classList.remove('hidden');
        }
    } else if (resultado.vacio) {
        btnBase.innerText = 'CARGAR USUARIOS INICIALES A FIREBASE';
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
            <td><b>${esc(u.usuario)}</b>${u.accesos.includes('usuarios') ? '<span class="etiqueta-admin">SISTEMAS</span>' : ''}${u.accesos.includes('editor_usuarios') ? '<span class="etiqueta-editor">EDITOR</span>' : ''}</td>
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

    construirListaConceptos();
}

// Lista de casillas de conceptos. "renombres" = { nombreAnterior: nombreNuevo|null } para conservar lo marcado
function construirListaConceptos(renombres) {
    const marcados = new Set(leerCasillas('#u-conceptos input').map(c =>
        renombres && Object.prototype.hasOwnProperty.call(renombres, c) ? renombres[c] : c).filter(Boolean));
    document.getElementById('u-conceptos').innerHTML = CATALOGO_CONCEPTOS.map(c => `
        <label data-texto="${esc(eliminarTildesYMayusculas(c.aux + ' ' + c.clave))}">
            <input type="checkbox" value="${esc(c.aux)}" onchange="actualizarContadorConceptos()">
            <span>${esc(c.aux)}</span>
            <span class="clave">${esc(c.clave || 'SIN CLAVE')}</span>
        </label>`).join('');
    marcarCasillas('#u-conceptos input', [...marcados]);
    filtrarConceptos();
    actualizarContadorConceptos();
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
    actualizarPrefijoAutomatico();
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
    marcarCasillas('#u-secciones-panel input', Array.isArray(u.seccionesPanel) && u.seccionesPanel.length ? u.seccionesPanel : SECCIONES_PANEL.map(sp => sp.id));
    marcarCasillas('#u-tipos-gasto input', u.tiposGasto);
    ponerUbicaciones(u.ubicaciones);
    marcarCasillas('#u-conceptos input', u.conceptos);
    actualizarContadorConceptos();
    actualizarSeccionesPorAcceso();
}

// Si el usuario no genera solicitudes (ej. solo PANEL ADMIN), las secciones 3, 4 y 5 no aplican
function actualizarSeccionesPorAcceso() {
    const genera = !!document.querySelector('#u-accesos input[value="generador"]:checked');
    ['sec-tipos', 'sec-ubicaciones', 'sec-conceptos'].forEach(id => document.getElementById(id).classList.toggle('no-aplica', !genera));
    document.getElementById('nota-sin-generador').classList.toggle('hidden', genera);
    // Secciones del panel: solo si tiene Panel admin; Sistemas siempre ve todas
    const panel = !!document.querySelector('#u-accesos input[value="panel"]:checked');
    const sistemas = !!document.querySelector('#u-accesos input[value="usuarios"]:checked');
    document.getElementById('u-secciones-panel-caja').classList.toggle('hidden', !(panel || sistemas));
    document.querySelectorAll('#u-secciones-panel input').forEach(chk => {
        chk.disabled = sistemas || !soySistemas();
        if (sistemas) chk.checked = true;
    });
    // El editor de usuarios no puede dar ni quitar accesos de administrador
    document.querySelectorAll('#u-accesos input').forEach(chk => {
        if (ACCESOS_ADMIN.includes(chk.value)) chk.disabled = !soySistemas() || EDITOR_BLOQUEADO;
    });
    document.getElementById('nota-secciones-panel').innerText = sistemas
        ? 'Con acceso a Usuarios (Sistemas) ve todas las secciones.'
        : 'Sin Área de pago no puede pagar ni rechazar; sin Área de comprobación no puede aprobar ni regresar comprobaciones.';
}

function dibujarCasillasSeccionesPanel() {
    document.getElementById('u-secciones-panel').innerHTML = SECCIONES_PANEL.map(sp =>
        `<label class="opcion" title="${esc(sp.detalle)}"><input type="checkbox" value="${sp.id}"> ${esc(sp.titulo)}</label>`).join('');
}

// Bloquea todo el formulario (editor de usuarios viendo a un usuario de Sistemas)
let EDITOR_BLOQUEADO = false;
function bloquearFormulario(si) {
    EDITOR_BLOQUEADO = si;
    document.getElementById('nota-solo-sistemas').classList.toggle('hidden', !si);
    document.querySelectorAll('#editor-usuario input, #editor-usuario select, #editor-usuario textarea').forEach(c => { if (si) c.disabled = true; else if (!ACCESOS_ADMIN.includes(c.value) || c.type !== 'checkbox') c.disabled = false; });
    document.querySelectorAll('#editor-usuario button').forEach(b => { if (!/cancelarEdicion/.test(b.getAttribute('onclick') || '')) b.disabled = si; });
    document.getElementById('btn-guardar').classList.toggle('hidden', si);
    document.getElementById('btn-eliminar').classList.toggle('hidden', si || !soySistemas() || !usuarioEditando);
}

function nuevoUsuario() {
    usuarioEditando = null;
    bloquearFormulario(false);
    ['u-nombre', 'u-area', 'u-jefe', 'u-usuario', 'u-password', 'u-prefijo'].forEach(id => document.getElementById(id).value = '');
    document.getElementById('u-empresa').value = 'PIBE';
    document.getElementById('u-activo').checked = true;
    usuarioManual = false;
    prefijoManual = false;
    llenarPermisos({ accesos: ['generador', 'cuentas', 'control'], tiposGasto: [], ubicaciones: [], conceptos: [] });
    document.getElementById('u-password').value = generarPasswordUnico();
    document.getElementById('u-password').type = 'text';
    marcarAutomaticos(true);
    document.getElementById('btn-eliminar').classList.add('hidden');
    actualizarSeccionesPorAcceso();
    mostrarEditor('NUEVO USUARIO');
    document.getElementById('u-nombre').focus();
}

function editarUsuario(id) {
    const u = LISTA_USUARIOS.find(x => x.usuario === id);
    if (!u) return;
    usuarioEditando = u.usuario;
    bloquearFormulario(false);
    document.getElementById('u-nombre').value = u.nombre;
    document.getElementById('u-area').value = u.area;
    document.getElementById('u-empresa').value = u.empresa || 'PIBE';
    document.getElementById('u-jefe').value = u.jefe;
    document.getElementById('u-usuario').value = u.usuario;
    document.getElementById('u-password').value = u.password;
    document.getElementById('u-password').type = 'password';
    document.getElementById('u-prefijo').value = u.prefijoControl;
    document.getElementById('u-activo').checked = u.activo;
    usuarioManual = true;  // en usuarios existentes no se cambia nada solo
    prefijoManual = true;
    llenarPermisos(u);
    marcarAutomaticos(false);
    document.getElementById('btn-eliminar').classList.toggle('hidden', !soySistemas());
    mostrarEditor('MODIFICAR USUARIO: ' + u.nombre + ' (' + u.area + ')');
    // Un editor de usuarios solo puede consultar a los de Sistemas
    if (!soySistemas() && u.accesos.includes('usuarios')) bloquearFormulario(true);
    actualizarSeccionesPorAcceso();
}

function copiarPermisosDe(id) {
    const origen = LISTA_USUARIOS.find(x => x.usuario === id);
    if (!origen) return;
    llenarPermisos(origen);
    if (!document.getElementById('u-jefe').value) document.getElementById('u-jefe').value = origen.jefe;
    if (!document.getElementById('u-area').value) document.getElementById('u-area').value = origen.area;
    actualizarPrefijoAutomatico();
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
        seccionesPanel: leerCasillas('#u-secciones-panel input'),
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
    const genera = u.accesos.includes('generador'); // solo quien genera solicitudes necesita jefe, prefijo y permisos
    if (genera && !u.jefe) { errores.push('Falta el jefe directo.'); marcar('u-jefe'); }
    if (!u.usuario) { errores.push('Falta el usuario.'); marcar('u-usuario'); }
    else if (/\s/.test(u.usuario)) { errores.push('El usuario no puede llevar espacios.'); marcar('u-usuario'); }
    else if (LISTA_USUARIOS.some(x => x.usuario === u.usuario && x.usuario !== usuarioEditando)) {
        errores.push(`El usuario "${u.usuario}" ya existe.`); marcar('u-usuario');
    }
    if (!u.password) { errores.push('Falta la contraseña.'); marcar('u-password'); }
    else if (u.password.length < 4) { errores.push('La contraseña debe tener al menos 4 caracteres.'); marcar('u-password'); }
    else if (usuarioEditando === null && !/^\d{4}$/.test(u.password)) { errores.push('La contraseña de un usuario nuevo debe ser de 4 dígitos.'); marcar('u-password'); }
    if (!genera && !u.prefijoControl) { /* sin generador no necesita prefijo */ }
    else if (!/^[A-Z0-9]{4}$/.test(u.prefijoControl)) { errores.push('El prefijo debe tener exactamente 4 letras o números.'); marcar('u-prefijo'); }
    else {
        // El prefijo se puede compartir dentro de la misma area (el folio no se repite gracias a Firebase),
        // pero no entre areas distintas
        const repetido = LISTA_USUARIOS.find(x => x.prefijoControl === u.prefijoControl && x.usuario !== usuarioEditando && x.area !== u.area);
        if (repetido) { errores.push(`El prefijo ${u.prefijoControl} ya pertenece al área ${repetido.area} (${repetido.nombre}).`); marcar('u-prefijo'); }
    }
    if (!u.accesos.length) errores.push('Marca al menos un acceso al gestor.');
    if (u.accesos.includes('panel') && !u.accesos.includes('usuarios') && !u.seccionesPanel.length) {
        errores.push('Marca al menos una sección del Panel admin.');
    }
    if (genera) {
        if (!u.tiposGasto.length) errores.push('Marca al menos un tipo de gasto.');
        if (!u.ubicaciones.length) errores.push('Marca al menos una ubicación (o TODAS).');
        if (!u.conceptos.length) errores.push('Marca al menos un concepto de pago.');
    }

    // Evitar que Sistemas se quite a si mismo el acceso de administracion
    const sesion = obtenerSesion();
    if (usuarioEditando && sesion && usuarioEditando === sesion.usuario) {
        if (!u.accesos.includes('usuarios') && !u.accesos.includes('editor_usuarios')) errores.push('No puedes quitarte a ti mismo el acceso a USUARIOS.');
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
    if (!soySistemas()) {
        // El editor conserva los accesos de administrador tal como estaban (no los puede cambiar)
        const original = usuarioEditando ? LISTA_USUARIOS.find(x => x.usuario === usuarioEditando) : null;
        if (original && original.accesos.includes('usuarios')) { alert('Solo Sistemas puede modificar a este usuario.'); return; }
        const adminOriginal = ((original && original.accesos) || []).filter(a => ACCESOS_ADMIN.includes(a));
        u.accesos = u.accesos.filter(a => !ACCESOS_ADMIN.includes(a)).concat(adminOriginal);
        u.seccionesPanel = original ? original.seccionesPanel : SECCIONES_PANEL.map(sp => sp.id);
    }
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
            const nueva = usuarioParaSesion(u);
            if (sesion.cuentasVinculadas) nueva.cuentasVinculadas = sesion.cuentasVinculadas;
            localStorage.setItem('pibe_sesion_activa', JSON.stringify(nueva));
            dibujarBarraNavegacion('usuarios', nueva);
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
    if (!soySistemas()) { alert('Solo Sistemas puede eliminar usuarios. Si ya no debe entrar, desmarca "Usuario activo".'); return; }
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
    if (!confirm('Se subirán a Firebase los usuarios de la lista base que todavía no estén ahí. Los que ya existen no se modifican. ¿Continuar?')) return;
    try {
        const nuevos = await subirUsuariosBase();
        await recargarUsuarios();
        alert(`Se cargaron ${nuevos} usuarios a Firebase.`);
    } catch (e) {
        console.error(e);
        alert('No se pudieron cargar los usuarios: ' + e.message);
    }
}

// ---------------------------------------------------------------- Autollenado (usuarios nuevos)
let usuarioManual = false;  // true cuando Sistemas escribe el usuario a mano
let prefijoManual = false;  // true cuando Sistemas escribe el prefijo a mano

function quitarAcentos(texto) {
    // Quita acentos pero conserva la Ñ (o.peña)
    return String(texto || '').toUpperCase()
        .replace(/Ñ/g, '\u0001').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0001/g, 'Ñ');
}

// Usuario sugerido: inicial del nombre + "." + apellido paterno (ej. JUAN PEREZ LOPEZ -> j.perez)
// Si el primer nombre es MARIA o JOSE y hay un segundo nombre, se usa el segundo (MARIA ISABEL -> i.)
function sugerirUsuario(nombreCompleto, area) {
    const palabras = quitarAcentos(nombreCompleto).replace(/[^A-ZÑ ]/g, ' ').split(/\s+/).filter(Boolean);
    if (palabras.length < 2) return '';
    // Unir particulas al apellido que sigue (DE LA CRUZ, DEL RIO, DE DIOS)
    const PARTICULAS = ['DE', 'DEL', 'LA', 'LAS', 'LOS', 'Y', 'SAN'];
    const unidades = [];
    let pendiente = [];
    palabras.forEach(p => {
        if (PARTICULAS.includes(p)) { pendiente.push(p); return; }
        unidades.push([...pendiente, p].join(''));
        pendiente = [];
    });
    if (unidades.length < 2) return '';
    const nombres = unidades.length >= 3 ? unidades.slice(0, unidades.length - 2) : [unidades[0]];
    const paterno = unidades.length >= 3 ? unidades[unidades.length - 2] : unidades[1];
    const COMUNES = ['MARIA', 'MA', 'JOSE', 'J'];
    const nombreBase = (COMUNES.includes(nombres[0]) && nombres[1]) ? nombres[1] : nombres[0];
    const base = (nombreBase[0] + '.' + paterno).toLowerCase();

    const ocupado = id => LISTA_USUARIOS.some(u => u.usuario === id && u.usuario !== usuarioEditando);
    if (!ocupado(base)) return base;
    const letraArea = quitarAcentos(area).replace(/[^A-Z]/g, '').charAt(0).toLowerCase();
    if (letraArea && !ocupado(base + letraArea)) return base + letraArea;
    for (let n = 2; n < 100; n++) if (!ocupado(base + n)) return base + n;
    return base;
}

// Prefijo sugerido segun el area (y en OPERACIONES segun la ubicacion)
function sugerirPrefijo(area, ubicaciones) {
    const a = quitarAcentos(area).trim();
    if (!a) return { prefijo: '', nota: '' };
    const usadosEnOtrasAreas = new Set(LISTA_USUARIOS.filter(u => u.area !== a).map(u => u.prefijoControl));

    if (a === 'OPERACIONES') {
        const lista = (ubicaciones || []).filter(x => x !== 'TODAS');
        if (lista.length === 1) {
            const ubic = lista[0];
            const pref = PREFIJOS_OPERACIONES_POR_UBICACION[ubic] || PREFIJOS_OPERACIONES_POR_UBICACION[ffDePlaza(ubic)];
            if (pref) return { prefijo: pref, nota: `Prefijo de OPERACIONES ${ubic}` };
        }
        return { prefijo: PREFIJOS_POR_AREA.OPERACIONES, nota: 'Prefijo general de OPERACIONES (elige una sola ubicación para usar el de la plaza)' };
    }
    if (PREFIJOS_POR_AREA[a]) return { prefijo: PREFIJOS_POR_AREA[a], nota: `Prefijo del área ${a}` };

    // Area que ya existe en la lista de usuarios: usar su prefijo mas comun
    const conteo = {};
    LISTA_USUARIOS.filter(u => u.area === a).forEach(u => conteo[u.prefijoControl] = (conteo[u.prefijoControl] || 0) + 1);
    const masComun = Object.keys(conteo).sort((x, y) => conteo[y] - conteo[x])[0];
    if (masComun) return { prefijo: masComun, nota: `Prefijo que ya usa el área ${a}` };

    // Area nueva: PL + 2 letras, sin chocar con otras areas
    const letras = a.replace(/[^A-Z ]/g, '');
    const palabras = letras.split(/\s+/).filter(Boolean);
    const compacto = palabras.join('');
    const candidatos = [];
    if (palabras.length >= 2) candidatos.push(palabras[0][0] + palabras[1][0]);
    for (let i = 1; i < compacto.length; i++) candidatos.push(compacto[0] + compacto[i]);
    for (const c of candidatos) {
        const pref = 'PL' + c;
        if (!usadosEnOtrasAreas.has(pref)) return { prefijo: pref, nota: `Prefijo nuevo para el área ${a}` };
    }
    return { prefijo: '', nota: 'Escribe un prefijo de 4 caracteres' };
}

function generarPasswordUnico() {
    const usadas = new Set(LISTA_USUARIOS.map(u => u.password));
    for (let i = 0; i < 200; i++) {
        const p = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
        if (!usadas.has(p) && !/^(\d)\1{3}$/.test(p) && !['1234', '0123', '4321'].includes(p)) return p;
    }
    return String(Math.floor(1000 + Math.random() * 9000));
}

function generarPasswordNuevo() {
    const campo = document.getElementById('u-password');
    campo.value = generarPasswordUnico();
    campo.type = 'text';
}

function actualizarUsuarioAutomatico() {
    if (usuarioManual) return;
    document.getElementById('u-usuario').value = sugerirUsuario(document.getElementById('u-nombre').value, document.getElementById('u-area').value);
}

function actualizarPrefijoAutomatico() {
    const nota = document.getElementById('nota-prefijo');
    if (prefijoManual) { if (nota) nota.innerText = ''; return; }
    const sugerencia = sugerirPrefijo(document.getElementById('u-area').value, leerUbicaciones());
    document.getElementById('u-prefijo').value = sugerencia.prefijo;
    if (nota) nota.innerText = sugerencia.nota;
}

// Muestra la etiqueta AUTOMATICO / MANUAL junto a los campos
function marcarAutomaticos(esNuevo) {
    const poner = (id, manual) => {
        const e = document.getElementById(id);
        e.style.display = esNuevo ? '' : 'none';
        e.classList.toggle('manual', manual);
        e.innerText = manual ? 'MANUAL' : 'AUTOMÁTICO';
    };
    poner('auto-usuario', usuarioManual);
    poner('auto-prefijo', prefijoManual);
    if (!esNuevo) document.getElementById('nota-prefijo').innerText = '';
}

function activarAutollenado() {
    dibujarCasillasSeccionesPanel();
    document.querySelectorAll('#u-accesos input').forEach(chk => chk.addEventListener('change', actualizarSeccionesPorAcceso));
    document.getElementById('u-nombre').addEventListener('input', actualizarUsuarioAutomatico);
    ['input', 'change'].forEach(ev => document.getElementById('u-area').addEventListener(ev, () => {
        actualizarPrefijoAutomatico();
        actualizarUsuarioAutomatico();
    }));
    // Si Sistemas escribe a mano, se respeta; si lo borra, vuelve a ser automatico
    document.getElementById('u-usuario').addEventListener('input', e => {
        usuarioManual = e.target.value.trim() !== '';
        if (!usuarioManual) actualizarUsuarioAutomatico();
        if (usuarioEditando === null) marcarAutomaticos(true);
    });
    document.getElementById('u-prefijo').addEventListener('input', e => {
        prefijoManual = e.target.value.trim() !== '';
        if (!prefijoManual) actualizarPrefijoAutomatico();
        if (usuarioEditando === null) marcarAutomaticos(true);
    });
}

// ---------------------------------------------------------------- Catalogo de conceptos
let conceptoEditando = null; // nombre del concepto que se esta modificando en la tabla

function contarUsuariosConConcepto(nombre) {
    return LISTA_USUARIOS.filter(u => u.conceptos.includes(nombre)).length;
}

function abrirCatalogoConceptos() {
    if (!soySistemas()) { alert('Solo Sistemas puede agregar o modificar conceptos del catálogo.'); return; }
    conceptoEditando = null;
    document.getElementById('buscar-catalogo').value = '';
    document.getElementById('nuevo-concepto-nombre').value = '';
    document.getElementById('nuevo-concepto-clave').value = '';
    document.getElementById('modal-conceptos').classList.remove('hidden');
    dibujarTablaConceptos();
    document.getElementById('nuevo-concepto-nombre').focus();
}

function cerrarCatalogoConceptos() {
    document.getElementById('modal-conceptos').classList.add('hidden');
}

function dibujarTablaConceptos() {
    const filtro = eliminarTildesYMayusculas(document.getElementById('buscar-catalogo').value);
    const visibles = CATALOGO_CONCEPTOS.filter(c => !filtro || eliminarTildesYMayusculas(c.aux + ' ' + c.clave).includes(filtro));
    document.getElementById('tabla-catalogo').innerHTML = visibles.map(c => {
        const n = contarUsuariosConConcepto(c.aux);
        if (conceptoEditando === c.aux) {
            return `<tr class="fila-editando">
                <td><input type="text" id="editar-concepto-nombre" class="campo uppercase" value="${esc(c.aux)}"></td>
                <td><input type="text" id="editar-concepto-clave" class="campo" value="${esc(c.clave)}"></td>
                <td style="text-align:center;">${n}</td>
                <td style="text-align:center;white-space:nowrap;">
                    <button class="btn-fila guardar" onclick="guardarConceptoEditado()">GUARDAR</button>
                    <button class="btn-fila cancelar" onclick="conceptoEditando=null;dibujarTablaConceptos()">CANCELAR</button>
                </td></tr>`;
        }
        return `<tr>
            <td>${esc(c.aux)}</td>
            <td>${c.clave ? esc(c.clave) : '<span style="color:#dc2626;">SIN CLAVE</span>'}</td>
            <td style="text-align:center;">${n}</td>
            <td style="text-align:center;white-space:nowrap;">
                <button class="btn-fila editar" data-c="${esc(c.aux)}" onclick="editarConceptoFila(this.dataset.c)">MODIFICAR</button>
                <button class="btn-fila eliminar" data-c="${esc(c.aux)}" onclick="eliminarConcepto(this.dataset.c)">ELIMINAR</button>
            </td></tr>`;
    }).join('') || '<tr><td colspan="4" style="text-align:center;padding:16px;color:#6b7280;">Sin resultados</td></tr>';
    document.getElementById('contador-catalogo').innerText = `${visibles.length} de ${CATALOGO_CONCEPTOS.length} conceptos`;
    const campo = document.getElementById('editar-concepto-nombre');
    if (campo) campo.focus();
}

function editarConceptoFila(nombre) {
    conceptoEditando = nombre;
    dibujarTablaConceptos();
}

// Revisa nombre y clave; devuelve el texto del error o '' si todo esta bien
function validarConcepto(nombre, clave, nombreAnterior) {
    if (!nombre) return 'Escribe el nombre del concepto.';
    if (CATALOGO_CONCEPTOS.some(c => c.aux === nombre && c.aux !== nombreAnterior)) return `El concepto "${nombre}" ya existe.`;
    if (clave && !/^\d{4}-\d{3}-\d{3}$/.test(clave) &&
        !confirm(`La clave "${clave}" no tiene el formato 0000-000-000. ¿Guardarla así?`)) return 'cancelado';
    const mismaClave = clave && CATALOGO_CONCEPTOS.find(c => c.clave === clave && c.aux !== nombreAnterior);
    if (mismaClave && !confirm(`La clave ${clave} ya la usa "${mismaClave.aux}". ¿Usarla también para "${nombre}"?`)) return 'cancelado';
    return '';
}

async function prepararGuardadoCatalogo() {
    if (!puedeGuardar()) {
        alert('Para modificar el catálogo se necesita conexión con Firebase.');
        return false;
    }
    if (ORIGEN_LISTA === 'base') await subirUsuariosBase(); // asi los cambios llegan a todos los usuarios
    return true;
}

async function agregarConcepto() {
    const nombre = normalizarConcepto(document.getElementById('nuevo-concepto-nombre').value);
    const clave = document.getElementById('nuevo-concepto-clave').value.trim();
    const error = validarConcepto(nombre, clave, null);
    if (error) { if (error !== 'cancelado') alert(error); return; }
    try {
        if (!(await prepararGuardadoCatalogo())) return;
        await guardarCatalogoConceptos([...CATALOGO_CONCEPTOS, { aux: nombre, clave }]);
        document.getElementById('nuevo-concepto-nombre').value = '';
        document.getElementById('nuevo-concepto-clave').value = '';
        construirListaConceptos();
        document.getElementById('buscar-catalogo').value = nombre;
        dibujarTablaConceptos();
        alert(`Concepto "${nombre}" agregado. Ahora márcalo en los usuarios que lo pueden usar.`);
    } catch (e) {
        console.error(e);
        alert('No se pudo agregar el concepto: ' + e.message);
    }
}

async function guardarConceptoEditado() {
    const anterior = conceptoEditando;
    const actual = CATALOGO_CONCEPTOS.find(c => c.aux === anterior);
    const nombre = normalizarConcepto(document.getElementById('editar-concepto-nombre').value);
    const clave = document.getElementById('editar-concepto-clave').value.trim();
    if (!actual) return;
    if (nombre === actual.aux && clave === actual.clave) { conceptoEditando = null; dibujarTablaConceptos(); return; }
    const error = validarConcepto(nombre, clave, anterior);
    if (error) { if (error !== 'cancelado') alert(error); return; }
    try {
        if (!(await prepararGuardadoCatalogo())) return;
        const lista = CATALOGO_CONCEPTOS.map(c => c.aux === anterior ? { aux: nombre, clave } : c);
        await guardarCatalogoConceptos(lista);
        let afectados = 0;
        if (nombre !== anterior) afectados = await renombrarConceptoEnUsuarios(anterior, nombre);
        conceptoEditando = null;
        await recargarUsuarios();
        construirListaConceptos(nombre !== anterior ? { [anterior]: nombre } : null);
        dibujarTablaConceptos();
        alert(nombre !== anterior
            ? `Concepto actualizado. Se cambió el nombre en ${afectados} usuario(s) que lo tenían permitido.`
            : 'Clave actualizada.');
    } catch (e) {
        console.error(e);
        alert('No se pudo modificar el concepto: ' + e.message);
    }
}

async function eliminarConcepto(nombre) {
    const n = contarUsuariosConConcepto(nombre);
    if (!confirm(`¿Eliminar el concepto "${nombre}" del catálogo?` +
        (n ? `\n\nLo tienen permitido ${n} usuario(s); se les quitará.` : '') +
        '\n\nLas solicitudes ya hechas con este concepto no se modifican.')) return;
    try {
        if (!(await prepararGuardadoCatalogo())) return;
        await guardarCatalogoConceptos(CATALOGO_CONCEPTOS.filter(c => c.aux !== nombre));
        if (n) await renombrarConceptoEnUsuarios(nombre, null);
        await recargarUsuarios();
        construirListaConceptos({ [nombre]: null });
        dibujarTablaConceptos();
    } catch (e) {
        console.error(e);
        alert('No se pudo eliminar el concepto: ' + e.message);
    }
}

// ---------------------------------------------------------------- Arranque
(function iniciarUsuarios() {
    if (!requerirSesion('usuarios')) return;
    if (!soySistemas()) {
        // Editor de usuarios: sin catalogo ni lista base, y un aviso de lo que puede hacer
        document.getElementById('btn-catalogo').style.display = 'none';
        const aviso = document.createElement('div');
        aviso.className = 'aviso-editor';
        aviso.innerHTML = '✎ Entraste como <b>editor de usuarios</b>: puedes crear y modificar usuarios, sus accesos al generador, cuentas y control, tipos de gasto, ubicaciones y conceptos. Los accesos de administrador, los usuarios de Sistemas, eliminar usuarios y el catálogo de conceptos son solo para Sistemas.';
        const editor = document.getElementById('editor-usuario');
        editor.parentNode.insertBefore(aviso, editor.parentNode.firstChild);
    }
    construirFormulario();
    activarAutollenado();
    recargarUsuarios().then(async () => {
        // Catalogo de conceptos actualizado desde Firebase
        await cargarConceptosRemotos();
        construirListaConceptos();
    });
})();
