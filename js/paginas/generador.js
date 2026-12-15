// PAGINA: GENERADOR DE SOLICITUDES (generador.html)

// ---------- Listas desplegables ----------
function actualizarUbicacionesPorFF() {
    const ffSeleccionado = document.getElementById('select-ff').value;
    const selPlaza = document.getElementById('select-plaza');
    selPlaza.innerHTML = "";

    // Solo las plazas permitidas para el usuario en ese FF
    const ciudades = ubicacionesPermitidas(obtenerSesion())[ffSeleccionado] || [];
    ciudades.forEach(ciudad => {
        let opt = document.createElement('option');
        opt.value = ciudad;
        opt.text = ciudad;
        selPlaza.appendChild(opt);
    });
}

function actualizarProyectoDinamico() {
    const proyecto = document.getElementById('select-proyecto').value;
    const filaFF = document.getElementById('fila-ff');
    const filaUbicacion = document.getElementById('fila-ubicacion');

    if (proyecto === "MERCADO_LIBRE" || proyecto === "TELCELC") {
        filaFF.style.display = "none";
        filaUbicacion.style.display = "none";
    } else {
        filaFF.style.display = "";
        filaUbicacion.style.display = "";
    }
}

// Gasto ADMINISTRATIVO -> proyecto ADMINISTRATIVO automatico (excepto el area de SISTEMAS)
let proyectoAnterior = null;

function aplicarProyectoPorTipoGasto() {
    const tipo = document.getElementById('select-tipo-gasto').value;
    const selProyecto = document.getElementById('select-proyecto');
    const sesion = obtenerSesion() || {};
    const esSistemas = eliminarTildesYMayusculas(sesion.area || '') === 'SISTEMAS';

    if (tipo === 'ADMINISTRATIVO' && !esSistemas) {
        if (!selProyecto.disabled) proyectoAnterior = selProyecto.value;
        selProyecto.value = 'ADMINISTRATIVO';
        selProyecto.disabled = true;
        selProyecto.title = 'Asignado automáticamente por ser gasto ADMINISTRATIVO';
        selProyecto.style.backgroundColor = '#f3f4f6';
        selProyecto.style.cursor = 'not-allowed';
    } else if (selProyecto.disabled) {
        selProyecto.disabled = false;
        selProyecto.title = '';
        selProyecto.style.backgroundColor = '';
        selProyecto.style.cursor = '';
        selProyecto.value = (proyectoAnterior && proyectoAnterior !== 'ADMINISTRATIVO') ? proyectoAnterior : 'ATT';
    }
    actualizarProyectoDinamico();
}

// Llena un <select> con una lista de valores
function llenarSelect(idSelect, valores) {
    const sel = document.getElementById(idSelect);
    sel.innerHTML = "";
    valores.forEach(v => {
        let opt = document.createElement('option');
        opt.value = v;
        opt.text = v;
        sel.appendChild(opt);
    });
}

// Tipos de gasto y FF segun los permisos del usuario
function aplicarPermisosUsuario(u) {
    llenarSelect('select-tipo-gasto', tiposGastoPermitidos(u));
    llenarSelect('select-ff', Object.keys(ubicacionesPermitidas(u)));
    actualizarUbicacionesPorFF();
    aplicarProyectoPorTipoGasto();
}

function poblarListasDesplegables() {
    const sesion = obtenerSesion();
    const selConcepto = document.getElementById('select-motivo');
    const conceptos = conceptosPermitidos(sesion);
    selConcepto.innerHTML = conceptos.length
        ? '<option value="">-- SELECCIONE CONCEPTO --</option>'
        : '<option value="">-- SIN CONCEPTOS ASIGNADOS (CONTACTA A SISTEMAS) --</option>';
    conceptos.forEach(item => {
        let opt = document.createElement('option');
        opt.value = item.aux;
        opt.text = item.aux;
        selConcepto.appendChild(opt);
    });

    const selBenef = document.getElementById('select-beneficiario');
    selBenef.innerHTML = '<option value="">-- SELECCIONE DESTINATARIO --</option>';
    obtenerCuentasUsuarioActual().forEach(c => {
        let opt = document.createElement('option');
        opt.value = c.nombre;
        opt.text = c.nombre;
        selBenef.appendChild(opt);
    });
}

function cargarDatosBancariosBeneficiario() {
    const nombreSel = document.getElementById('select-beneficiario').value;
    let cuentasUsuario = obtenerCuentasUsuarioActual();
    let datos = cuentasUsuario.find(c => c.nombre === nombreSel);
    if(datos) {
        document.getElementById('banco').value = datos.banco || "";
        document.getElementById('clabe').value = datos.clabe || "ND";
        document.getElementById('cuenta').value = datos.cuenta || "";
        document.getElementById('num-tarjeta').value = datos.tarjeta || "";
    } else {
        document.getElementById('banco').value = "";
        document.getElementById('clabe').value = "ND";
        document.getElementById('cuenta').value = "";
        document.getElementById('num-tarjeta').value = "";
    }
}

function actualizarFormaPagoDinamica() {
    const formaPago = document.getElementById('select-forma-pago').value;
    const lblDinamico = document.getElementById('lbl-fila-dinamica');
    const filaDinamicaContainer = lblDinamico.closest('tr');

    const filaBanco = document.getElementById('fila-banco');
    const filaClabe = document.getElementById('fila-clabe');
    const filaCuenta = document.getElementById('fila-cuenta');
    const filaNumTarjeta = document.getElementById('fila-num-tarjeta');
    const filaTagProveedor = document.getElementById('fila-tag-proveedor');

    if (formaPago === "TRANSFERENCIA ELECTRONICA DE FONDOS") {
        filaBanco.style.display = "";
        filaClabe.style.display = "";
        filaCuenta.style.display = "";
        filaNumTarjeta.style.display = "";
    } else {
        filaBanco.style.display = "none";
        filaClabe.style.display = "none";
        filaCuenta.style.display = "none";
        filaNumTarjeta.style.display = "none";
    }

    if (formaPago.includes("TAG")) {
        filaTagProveedor.style.display = "";
    } else {
        filaTagProveedor.style.display = "none";
    }

    if (formaPago.includes("TARJETA")) {
        lblDinamico.innerText = "NO. DE TARJETA";
        filaDinamicaContainer.style.display = "";
    } else if (formaPago.includes("REFERENCIADO")) {
        lblDinamico.innerText = "NO. DE REFERENCIA";
        filaDinamicaContainer.style.display = "";
    } else if (formaPago.includes("TAG")) {
        lblDinamico.innerText = "NO. DE TAG";
        filaDinamicaContainer.style.display = "";
    } else if (formaPago.includes("CHEQUE")) {
        lblDinamico.innerText = "NO. DE CHEQUE";
        filaDinamicaContainer.style.display = "";
    } else {
        lblDinamico.innerText = "INFORMACIÓN";
        filaDinamicaContainer.style.display = "none";
    }
}

function actualizarCatalogoConcepto() {
    const conceptoSeleccionado = document.getElementById('select-motivo').value;
    let item = CATALOGO_CONCEPTOS.find(c => c.aux === conceptoSeleccionado);
    if(item) {
        document.getElementById('clave-catalogo').value = item.clave;
    } else {
        document.getElementById('clave-catalogo').value = "";
    }
}

// ---------- Usuario, folio y totales ----------
function aplicarUsuarioActivo(u) {
    document.getElementById('nombre-solic').value = u.nombre;
    document.getElementById('area-solic').value = u.area;
    document.getElementById('firma-comprueba-txt').innerText = u.nombre;
    document.getElementById('firma-aut-jefe').value = u.jefe;
    aplicarPermisosUsuario(u);
    generarFolioAutomatico();
    poblarListasDesplegables();
}

        function generarFolioAutomatico() {
    const fechaVal = document.getElementById('fecha-sol').value;
    if(!fechaVal) return;

    let ddmmyyyy = "";
    if (fechaVal.includes('/')) {
        const partes = fechaVal.split('/'); // DD/MM/AAAA
        ddmmyyyy = partes[2] + partes[1] + partes[0]; // AAAAMMDD
    } else if (fechaVal.includes('-')) {
        const partes = fechaVal.split('-'); // AAAA-MM-DD
        ddmmyyyy = partes[0] + partes[1] + partes[2]; // AAAAMMDD
    }

    const sesionGuardada = localStorage.getItem('pibe_sesion_activa');
    let prefijoUser = "PL";
    let areaUser = "GRAL";
    if(sesionGuardada) {
        let uObj = JSON.parse(sesionGuardada);
        prefijoUser = uObj.prefijoControl || "PL";
        areaUser = uObj.area || "GRAL";
    }

    const prefijoBase = `${prefijoUser}${ddmmyyyy}`;

    let registros = obtenerRegistros();
    let maxSec = 0;
    registros.forEach(r => {
        if(r.noControlDireccion && r.noControlDireccion.startsWith(prefijoBase) && r.area === areaUser) {
            let partesFolio = r.noControlDireccion.split('-');
            let seq = parseInt(partesFolio[partesFolio.length - 1]);
            if(!isNaN(seq) && seq > maxSec) maxSec = seq;
        }
    });
    document.getElementById('no-control').value = `${prefijoBase}-${String(maxSec + 1).padStart(3, '0')}`;
}

function calcularTotal() {
    let total = 0;
    const filas = document.querySelectorAll('#tabla-partidas tr');

    filas.forEach(fila => {
        const cantInp = fila.querySelector('.partida-cant');
        const unitInp = fila.querySelector('.partida-unit');
        const impInp = fila.querySelector('.partida-imp-fila');

        if(cantInp && unitInp && impInp) {
            let cant = parseFloat(cantInp.value) || 0;
            let unit = parseFloat(unitInp.value) || 0;
            let subtotal = cant * unit;
            total += subtotal;

            impInp.value = subtotal > 0 ? "$ " + subtotal.toLocaleString('es-MX', {minimumFractionDigits: 2, maximumFractionDigits: 2}) : "$ -";
        }
    });

    document.getElementById('lbl-total').innerText = "$ " + total.toLocaleString('es-MX', {minimumFractionDigits: 2, maximumFractionDigits: 2});
    document.getElementById('lbl-monto-letras').innerText = numeroALetras(total);
}

// ---------- Acciones de los botones ----------
function limpiarFormulario() {
    if(confirm("¿Estás por borrar los datos capturados?")) {
        const sesion = JSON.parse(localStorage.getItem('pibe_sesion_activa')) || {};
        document.getElementById('nombre-solic').value = sesion.nombre || "";
        document.getElementById('area-solic').value = sesion.area || "";
        document.getElementById('select-motivo').value = "";
        document.getElementById('clave-catalogo').value = "";
        document.getElementById('select-beneficiario').value = "";
        document.getElementById('banco').value = "";
        document.getElementById('cuenta').value = "";
        document.getElementById('clabe').value = "ND";
        document.getElementById('num-tarjeta').value = "";
        document.getElementById('select-forma-pago').value = "TRANSFERENCIA ELECTRONICA DE FONDOS";
        document.getElementById('select-tipo-gasto').selectedIndex = 0;
        document.getElementById('select-ff').selectedIndex = 0;
        document.getElementById('select-proyecto').value = "ATT";
        proyectoAnterior = null;
        aplicarProyectoPorTipoGasto();
        actualizarUbicacionesPorFF();
        actualizarFormaPagoDinamica();
        document.getElementById('val-fila-dinamica').value = "";
        if (typeof CARGA_COMBUSTIBLE !== 'undefined') { CARGA_COMBUSTIBLE = null; mostrarAvisoCarga(); }
        document.querySelectorAll('.partida-cant').forEach(i => i.value = "0");
        document.querySelectorAll('.partida-desc').forEach(i => i.value = "");
        document.querySelectorAll('.partida-unit').forEach(i => i.value = "0.00");
        document.getElementById('observaciones').value = "";
        calcularTotal();
        generarFolioAutomatico();
    }
}

async function SubImprimirSolicitudYGenerarControl() {
    try {
        // Bloqueado por solicitudes pagadas sin comprobar: no se genera nada
        if (revisarBloqueoGenerador().bloqueado) return;
        const solicitante = document.getElementById('nombre-solic').value;
        const area = document.getElementById('area-solic').value;
        const concepto = document.getElementById('select-motivo').value;
        const beneficiario = document.getElementById('select-beneficiario') ? document.getElementById('select-beneficiario').value : "";
        const formaPago = document.getElementById('select-forma-pago').value;
        const tipoGasto = document.getElementById('select-tipo-gasto').value;
        const valorDinamico = document.getElementById('val-fila-dinamica') ? document.getElementById('val-fila-dinamica').value : "";
        const observaciones = document.getElementById('observaciones').value;

        let partidasDetalle = [];
        document.querySelectorAll('#tabla-partidas tr').forEach(fila => {
            let cantInput = fila.querySelector('.partida-cant');
            let descInput = fila.querySelector('.partida-desc');
            let unitInput = fila.querySelector('.partida-unit');

            if(cantInput && descInput && unitInput) {
                let cant = cantInput.value;
                let desc = descInput.value;
                let unit = unitInput.value;
                if(parseFloat(cant) > 0 || desc.trim() !== "") {
                    partidasDetalle.push({ cant, desc, unit });
                }
            }
        });

        let total = 0;
        document.querySelectorAll('.partida-imp-fila').forEach(i => {
            let val = parseFloat(i.value.replace(/[^0-9.-]+/g,"")) || 0;
            total += val;
        });

        if(!solicitante) { alert("Debes iniciar sesión con un usuario válido"); return; }
        if(!concepto) { alert("Debes especificar un CONCEPTO DEL PAGO"); return; }
        if(total < 1) { alert("El importe total no puede ser menor a 1"); return; }

        // Si trae combustible de Operaciones, revisar que nadie lo haya cargado ya
        if (typeof validarCargaCombustible === 'function' && !(await validarCargaCombustible())) return;

        generarFolioAutomatico();
        // Confirmar en Firebase que el folio no lo haya usado otra computadora
        if (typeof asignarFolioLibre === 'function') {
            document.getElementById('no-control').value = await asignarFolioLibre(document.getElementById('no-control').value);
        }
        const nroControl = document.getElementById('no-control').value;
        const fechaVal = document.getElementById('fecha-sol').value;

        const proyectoSel = document.getElementById('select-proyecto') ? document.getElementById('select-proyecto').value : "";
        const ubicacionFinal = (proyectoSel === "MERCADO_LIBRE" || proyectoSel === "TELCELC") ? "N/A" : (document.getElementById('select-plaza') ? document.getElementById('select-plaza').value : "");

        const nuevoRegistro = {
            fechaSolicitud: fechaVal,
            noControlDireccion: nroControl,
            estadoPago: "PENDIENTE",        // Pendiente de pago hasta que Finanzas lo autorice
            statusComprobacion: "",
            fechaComprobacion: "",
            diasAtrasoComprobacion: "",
            solicitante: solicitante,
            area: area,
            destinatario: beneficiario || (document.getElementById('banco') ? document.getElementById('banco').value : ""),
            total: total.toFixed(2),
            formaPago: formaPago,
            tipoGasto: tipoGasto,
            conceptoPago: concepto,
            ubicacion: ubicacionFinal,
            valorDinamico: valorDinamico,
            partidas: partidasDetalle,
            observaciones: observaciones,
            proyecto: proyectoSel,
            ff: document.getElementById('select-ff') ? document.getElementById('select-ff').value : "",
            bancoReceptor: document.getElementById('banco') ? document.getElementById('banco').value : "",
            clabe: document.getElementById('clabe') ? document.getElementById('clabe').value : "",
            cuenta: document.getElementById('cuenta') ? document.getElementById('cuenta').value : "",
            numTarjeta: document.getElementById('num-tarjeta') ? document.getElementById('num-tarjeta').value : "",
            claveCatalogo: document.getElementById('clave-catalogo') ? document.getElementById('clave-catalogo').value : "",
            jefe: document.getElementById('firma-aut-jefe') ? document.getElementById('firma-aut-jefe').value : "",
            usuario: (obtenerSesion() || {}).usuario || "",
            fechaRegistro: new Date().toISOString()
        };
        if (typeof CARGA_COMBUSTIBLE !== 'undefined' && CARGA_COMBUSTIBLE && CARGA_COMBUSTIBLE.folios.length) {
            nuevoRegistro.foliosCombustible = CARGA_COMBUSTIBLE.folios.slice();
        }

        let registros = obtenerRegistros();
        registros.push(nuevoRegistro);
        guardarRegistros(registros);

        // Guardar en la nube (Firebase). Si no hay internet, se sube en la siguiente sincronizacion.
        if (typeof subirSolicitud === 'function') subirSolicitud(nuevoRegistro);
        if (nuevoRegistro.foliosCombustible) marcarCombustibleCargado(nroControl);

        if (typeof enviarAGoogleFormsWeb === "function") {
            enviarAGoogleFormsWeb(nuevoRegistro, fechaVal);
        }

        // Llama a la vista previa con las 11 filas y ejecuta la impresión limpia
        verDetalleSolicitud(nroControl);
        setTimeout(() => {
            window.print();
        }, 400);

    } catch (error) {
        console.error("Error al generar solicitud:", error);
        alert("Ocurrió un detalle al procesar la solicitud.");
    }
}

// FUNCIÓN PARA CARGAR Y RE-IMPRIMIR UN REGISTRO GUARDADO DESDE EL CONTROL DE SOLICITUDES
function reimprimirSolicitud(noControl) {
    let registros = obtenerRegistros();
    let reg = registros.find(r => r.noControlDireccion === noControl);
    if(!reg) {
        alert("No se encontró el registro.");
        return;
    }

    // Volcar los datos guardados al formulario del generador
    document.getElementById('fecha-sol').value = reg.fechaSolicitud || "";
    document.getElementById('no-control').value = reg.noControlDireccion || "";
    document.getElementById('nombre-solic').value = reg.solicitante || "";
    document.getElementById('area-solic').value = reg.area || "";
    document.getElementById('select-forma-pago').value = reg.formaPago || "TRANSFERENCIA ELECTRONICA DE FONDOS";

    actualizarFormaPagoDinamica();

    if(reg.valorDinamico && document.getElementById('val-fila-dinamica')) {
        document.getElementById('val-fila-dinamica').value = reg.valorDinamico;
    }
    if(reg.proveedorTag && document.getElementById('select-tag-proveedor')) {
        document.getElementById('select-tag-proveedor').value = reg.proveedorTag;
    }

    document.getElementById('select-beneficiario').value = reg.destinatario || "";
    document.getElementById('banco').value = reg.bancoReceptor || "";
    document.getElementById('clabe').value = reg.clabe || "ND";
    document.getElementById('cuenta').value = reg.cuenta || "";
    document.getElementById('num-tarjeta').value = reg.numTarjeta || "";

    document.getElementById('select-tipo-gasto').value = reg.tipoGasto || "OPERATIVO";
    document.getElementById('select-motivo').value = reg.conceptoPago || "";
    document.getElementById('clave-catalogo').value = reg.claveCatalogo || "";
    document.getElementById('select-ff').value = reg.ff || "MEXICO";
    actualizarUbicacionesPorFF();
    document.getElementById('select-plaza').value = reg.ubicacion || "";
    document.getElementById('select-proyecto').value = reg.proyecto || "ATT";
    actualizarProyectoDinamico();

    // Rellenar partidas
    const filasPartidas = document.querySelectorAll('#tabla-partidas tr');
    filasPartidas.forEach((fila, idx) => {
        let cantInp = fila.querySelector('.partida-cant');
        let descInp = fila.querySelector('.partida-desc');
        let unitInp = fila.querySelector('.partida-unit');

        if(reg.partidas && reg.partidas[idx]) {
            cantInp.value = reg.partidas[idx].cant;
            descInp.value = reg.partidas[idx].desc;
            unitInp.value = reg.partidas[idx].unit;
        } else {
            cantInp.value = "0";
            descInp.value = "";
            unitInp.value = "0.00";
        }
    });

    document.getElementById('observaciones').value = reg.observaciones || "";
    calcularTotal();
    document.getElementById('firma-comprueba-txt').innerText = reg.solicitante;

    // Imprimir
    setTimeout(() => {
        window.print();
    }, 300);
}

// ---------- Bloqueo por solicitudes pagadas sin comprobar ----------
let BLOQUEO_ACTUAL = { bloqueado: false };

function revisarBloqueoGenerador() {
    const sesion = obtenerSesion();
    if (!sesion || typeof revisarBloqueo !== 'function') return { bloqueado: false };
    const mios = obtenerRegistros().filter(r => solicitudEsDelUsuario(r, sesion));
    BLOQUEO_ACTUAL = revisarBloqueo(mios);
    dibujarBloqueoGenerador(BLOQUEO_ACTUAL);
    return BLOQUEO_ACTUAL;
}

function dibujarBloqueoGenerador(b) {
    let capa = document.getElementById('bloqueo-generador');
    if (!b.bloqueado) { if (capa) capa.remove(); document.body.classList.remove('sg-sin-scroll'); return; }
    if (!capa) {
        capa = document.createElement('div');
        capa.id = 'bloqueo-generador';
        capa.className = 'bloqueo-fondo no-print';
        document.body.appendChild(capa);
    }
    document.body.classList.add('sg-sin-scroll');
    const total = b.pendientes.reduce((t, x) => t + montoDe(x.r), 0);
    capa.innerHTML = `
        <div class="bloqueo-caja" role="alertdialog" aria-labelledby="bloqueo-titulo">
            <div class="bloqueo-cab"><span class="bloqueo-candado">🔒</span><b id="bloqueo-titulo">Generador de solicitudes bloqueado</b></div>
            <div class="bloqueo-cuerpo">
                <p class="bloqueo-texto">Finanzas ya autorizó el pago de <b>${b.pendientes.length} solicitudes</b> que llevan <b>${b.regla.dias} días o más sin comprobar</b> (${formatoMoneda(total)}).
                <b>Si no compruebas las solicitudes que ya autorizó Finanzas, no podrás generar solicitudes nuevas.</b></p>
                <div class="bloqueo-plazo ${b.graciaVencida ? 'vencido' : ''}">
                    ${b.graciaVencida
                        ? `⚠ ${textoPlazoBloqueo(b)} Sube tu información cuanto antes; Finanzas ya ve estas solicitudes como atrasadas.`
                        : `⏳ Solo tienes <b>${b.regla.gracia} días más</b> de plazo para subir tu información y comprobarlas. ${textoPlazoBloqueo(b)}`}
                </div>
                <table class="bloqueo-tabla">
                    <thead><tr><th>Folio</th><th>Concepto</th><th>Pagada</th><th class="der">Días sin comprobar</th><th class="der">Monto</th><th>Estado</th></tr></thead>
                    <tbody>${b.pendientes.map(x => `<tr>
                        <td><b>${escS(x.r.noControlDireccion)}</b></td>
                        <td>${escS(x.r.conceptoPago)}</td>
                        <td>${escS(x.r.fechaPago || '')}</td>
                        <td class="der">${x.diasDesdePago}</td>
                        <td class="der">${formatoMoneda(montoDe(x.r))}</td>
                        <td>${etiquetaEstado(x.est)}</td>
                    </tr>`).join('')}</tbody>
                </table>
                <p class="bloqueo-nota">En cuanto envíes tus comprobaciones y te queden menos de ${b.regla.limite} pendientes, el generador se desbloquea solo.</p>
            </div>
            <div class="bloqueo-pie">
                <button type="button" class="sg-boton sg-boton-sec" onclick="actualizarBloqueoGenerador(this)">⟳ Ya comprobé, revisar de nuevo</button>
                <a class="sg-boton sg-boton-rojo" href="control.html">📎 Ir a comprobar mis solicitudes</a>
            </div>
        </div>`;
}

function actualizarBloqueoGenerador(boton) {
    if (boton) { boton.disabled = true; boton.innerText = 'Revisando...'; }
    if (typeof sincronizarDatos === 'function') sincronizarDatos(() => revisarBloqueoGenerador());
    else revisarBloqueoGenerador();
}

// ---------- Arranque de la pagina ----------
(function iniciarGenerador() {
    const usuario = requerirSesion('generador');
    if (!usuario) return;

    document.getElementById('fecha-sol').value = fechaHoyMX();
    aplicarUsuarioActivo(usuario);
    revisarBloqueoGenerador();
    if (typeof iniciarCargaCombustible === 'function') iniciarCargaCombustible();
    actualizarUbicacionesPorFF();
    actualizarFormaPagoDinamica();
    actualizarProyectoDinamico();
    calcularTotal();

    // Traer de Firebase las cuentas y solicitudes del usuario y actualizar listas y folio
    if (typeof sincronizarDatos === 'function') {
        sincronizarDatos(() => {
            // Conservar lo que el usuario ya haya elegido mientras se sincronizaba
            const ids = ['select-tipo-gasto', 'select-ff', 'select-plaza', 'select-beneficiario', 'select-motivo'];
            const antes = ids.map(id => document.getElementById(id).value);
            const restaurar = (i) => {
                const sel = document.getElementById(ids[i]);
                if ([...sel.options].some(o => o.value === antes[i])) sel.value = antes[i];
            };
            revisarBloqueoGenerador();
            const u = obtenerSesion();
            llenarSelect('select-tipo-gasto', tiposGastoPermitidos(u));
            llenarSelect('select-ff', Object.keys(ubicacionesPermitidas(u)));
            restaurar(0); restaurar(1);
            aplicarProyectoPorTipoGasto();
            actualizarUbicacionesPorFF();
            restaurar(2);
            poblarListasDesplegables();
            restaurar(3); restaurar(4);
            actualizarCatalogoConcepto();
            generarFolioAutomatico();
        });
    }

    // Permite abrir generador.html?reimprimir=FOLIO para recargar e imprimir una solicitud guardada
    const folio = new URLSearchParams(window.location.search).get('reimprimir');
    if (folio) reimprimirSolicitud(folio);
})();
