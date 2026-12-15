// PAGINA: CONTROL DE SOLICITUDES (control.html)

function misRegistrosControl() {
    const sesion = obtenerSesion();
    if (!sesion) return null;
    const nombre = eliminarTildesYMayusculas(sesion.nombre);
    const area = eliminarTildesYMayusculas(sesion.area);
    return obtenerRegistros().filter(r => r.usuario
        ? r.usuario === sesion.usuario
        : eliminarTildesYMayusculas(r.solicitante) === nombre && eliminarTildesYMayusculas(r.area) === area);
}

// Boton de la accion que le toca al solicitante segun el estado
function botonAccionControl(r, est) {
    const f = escS(r.noControlDireccion);
    const b = (accion, texto, color, titulo) =>
        `<button data-accion="${accion}" data-folio="${f}" title="${titulo || ''}" class="px-2.5 py-1 ${color} text-white font-bold text-[10px] rounded shadow whitespace-nowrap">${texto}</button>`;
    switch (est.estado) {
        case 'PENDIENTE': return b('comprobar', '📎 Comprobar', 'bg-blue-700 hover:bg-blue-800', 'Subir facturas o tickets');
        case 'ATRASADA':  return b('comprobar', '📎 Comprobar', 'bg-red-700 hover:bg-red-800', 'El plazo ya venció: sube tus facturas');
        case 'DEVUELTA':  return b('comprobar', '📎 Corregir', 'bg-orange-600 hover:bg-orange-700', 'Finanzas te pidió algo más');
        case 'REVISION':
        case 'COMPROBADA': return listaArchivos(r).length ? b('archivos', 'Archivos', 'bg-gray-600 hover:bg-gray-700', 'Ver los archivos enviados') : '';
        case 'RECHAZADA': return b('rechazo', 'Ver motivo', 'bg-red-800 hover:bg-red-900', 'Ver por qué se rechazó y qué hacer');
        default: return '';
    }
}

function avisosControl(lista) {
    const caja = document.getElementById('avisos-control');
    if (!caja) return;
    const grupos = { RECHAZADA: [], DEVUELTA: [], ATRASADA: [], PENDIENTE: [], PAGO_PENDIENTE: [], REVISION: [] };
    lista.forEach(({ r, est }) => { if (grupos[est.estado]) grupos[est.estado].push({ r, est }); });
    const filas = [];
    // Bloqueo del generador (o aviso antes de que llegue)
    const b = revisarBloqueo(lista.map(x => x.r));
    if (b.bloqueado) {
        filas.push(`<div class="aviso-fila aviso-bloqueo"><b>🔒 Tu Generador de solicitudes está bloqueado.</b> Finanzas ya autorizó el pago de ${b.pendientes.length} solicitudes que llevan ${b.regla.dias} días o más sin comprobar.
            Si no las compruebas no podrás generar solicitudes nuevas. <b>${textoPlazoBloqueo(b)}</b>
            Folios: ${b.pendientes.map(x => escS(x.r.noControlDireccion)).join(', ')}.</div>`);
    } else if (b.pendientes.length + b.porVencer.length >= b.regla.limite - 2 && (b.pendientes.length || b.porVencer.length)) {
        const proxima = b.porVencer[0];
        filas.push(`<div class="aviso-fila aviso-naranja"><b>⚠ Cuidado:</b> tienes ${b.pendientes.length} de ${b.regla.limite} solicitudes pagadas con ${b.regla.dias} días o más sin comprobar
            (y ${b.porVencer.length} más por llegar${proxima ? `; la próxima cumple ${b.regla.dias} días el ${formatoFechaCorta(proxima.fechaCruce)}` : ''}).
            Al llegar a ${b.regla.limite} se bloquea tu Generador.</div>`);
    }
    grupos.RECHAZADA.forEach(({ r }) => filas.push(`<div class="aviso-fila aviso-rojo"><b>✕ ${escS(r.noControlDireccion)}: pago rechazado.</b> ${escS(r.motivoRechazo || '')} <button data-accion="rechazo" data-folio="${escS(r.noControlDireccion)}">Ver opciones</button></div>`));
    grupos.DEVUELTA.forEach(({ r }) => filas.push(`<div class="aviso-fila aviso-naranja"><b>↩ ${escS(r.noControlDireccion)}: Finanzas te pide:</b> “${escS(r.comentarioFinanzas || '')}” <button data-accion="comprobar" data-folio="${escS(r.noControlDireccion)}">Corregir</button></div>`));
    if (grupos.ATRASADA.length) filas.push(`<div class="aviso-fila aviso-rojo"><b>! ${grupos.ATRASADA.length} solicitud(es) pagada(s) con el plazo vencido.</b> Sube tus facturas lo antes posible.</div>`);
    if (grupos.PENDIENTE.length) filas.push(`<div class="aviso-fila aviso-azul"><b>$ ${grupos.PENDIENTE.length} solicitud(es) con PAGO AUTORIZADO.</b> Ya puedes subir tus facturas con el botón 📎 Comprobar.</div>`);
    const resumen = [
        ['PAGO_PENDIENTE', 'pendientes de pago'], ['REVISION', 'en revisión']
    ].filter(([k]) => grupos[k].length).map(([k, t]) => `${grupos[k].length} ${t}`).join(' · ');
    if (resumen) filas.push(`<div class="aviso-fila aviso-gris">${resumen}</div>`);
    caja.innerHTML = filas.join('');
    caja.classList.toggle('hidden', !filas.length);
}

function cargarTablaControl() {
    const tbody = document.getElementById('tabla-control-body');
    const mios = misRegistrosControl();
    if (!mios) {
        tbody.innerHTML = `<tr><td colspan="14" class="text-center py-4 text-gray-500">Inicia sesión para ver tus solicitudes.</td></tr>`;
        return;
    }
    if (mios.length === 0) {
        tbody.innerHTML = `<tr><td colspan="14" class="text-center py-4 text-gray-500">No tienes solicitudes registradas en este usuario.</td></tr>`;
        avisosControl([]);
        return;
    }
    const lista = mios.slice().reverse().map(r => ({ r, est: estadoSolicitud(r) }));
    avisosControl(lista);
    tbody.innerHTML = lista.map(({ r, est }) => {
        let fechaTxt = '';
        if (est.estado === 'COMPROBADA') fechaTxt = 'Comprobada: ' + (r.fechaComprobacion || '');
        else if (est.estado === 'PAGO_PENDIENTE') fechaTxt = '<span class="text-gray-400">Esperando pago</span>';
        else if (est.estado === 'RECHAZADA') fechaTxt = 'Rechazada: ' + escS(r.fechaRechazo || '');
        else if (est.fechaLimite) fechaTxt = 'Pagada: ' + escS(r.fechaPago || '') + '<br>Límite: <b>' + formatoFechaCorta(est.fechaLimite) + '</b>';
        return `<tr class="${est.estado === 'CANCELADA' ? 'opacity-50' : ''}">
            <td class="px-3 py-2 border">${formatearFechaLegible(r.fechaSolicitud)}</td>
            <td class="px-3 py-2 border font-bold bg-gray-50">${escS(r.noControlDireccion)}</td>
            <td class="px-3 py-2 border">${etiquetaEstado(est)}</td>
            <td class="px-3 py-2 border whitespace-nowrap">${fechaTxt}</td>
            <td class="px-3 py-2 border text-center">${est.diasAtraso || ''}</td>
            <td class="px-3 py-2 border">${escS(r.solicitante)}</td>
            <td class="px-3 py-2 border">${escS(r.area)}</td>
            <td class="px-3 py-2 border font-bold">${escS(r.destinatario)}</td>
            <td class="px-3 py-2 border text-right font-bold">$${Number(r.total).toLocaleString('es-MX', {minimumFractionDigits:2})}</td>
            <td class="px-3 py-2 border">${escS(r.formaPago)}</td>
            <td class="px-3 py-2 border">${escS(r.tipoGasto)}</td>
            <td class="px-3 py-2 border">${escS(r.conceptoPago)}</td>
            <td class="px-3 py-2 border">${escS(r.ubicacion)}</td>
            <td class="px-3 py-2 border text-center">
                <div class="flex gap-1 justify-center">
                    <button data-accion="ver" data-folio="${escS(r.noControlDireccion)}" class="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white font-bold text-[10px] rounded shadow">Ver</button>
                    ${botonAccionControl(r, est)}
                </div>
            </td>
        </tr>`;
    }).join('');
}

// Un solo manejador para todos los botones de la tabla y de los avisos
document.addEventListener('click', e => {
    const b = e.target.closest('[data-accion][data-folio]');
    if (!b || !b.closest('#vista-control')) return;
    const r = obtenerRegistros().find(x => x.noControlDireccion === b.dataset.folio);
    if (!r) return;
    const listo = () => cargarTablaControl();
    if (!obtenerBaseDatos() && b.dataset.accion !== 'ver') {
        alert('Para comprobar o ver archivos se necesita conexión con la nube (Firebase).');
        return;
    }
    switch (b.dataset.accion) {
        case 'ver': verDetalleSolicitud(r.noControlDireccion); break;
        case 'comprobar': abrirSubidaComprobantes(r, listo); break;
        case 'archivos': abrirVisorComprobantes(r, { modo: 'lectura' }); break;
        case 'rechazo': abrirPagoRechazado(r, listo); break;
    }
});

function actualizarControl() {
    if (typeof sincronizarDatos === 'function') sincronizarDatos(cargarTablaControl);
}

function exportarExcelSimulado() {
    let registros = obtenerRegistros();
    const sesionGuardada = localStorage.getItem('pibe_sesion_activa');
    if(!sesionGuardada) { alert("Inicia sesión para exportar."); return; }

    let usuarioActivoObj = JSON.parse(sesionGuardada);
    let nombreUsuarioActivo = eliminarTildesYMayusculas(usuarioActivoObj.nombre);
    let areaUsuarioActivo = eliminarTildesYMayusculas(usuarioActivoObj.area);

    let misRegistros = registros.filter(r => eliminarTildesYMayusculas(r.solicitante) === nombreUsuarioActivo && eliminarTildesYMayusculas(r.area) === areaUsuarioActivo);

    if(misRegistros.length === 0) { alert("No hay datos tuyos para exportar."); return; }
    let csvContent = "data:text/csv;charset=utf-8,FECHA DE SOLICITUD,NO. DE CONTROL DIRECCION,ESTADO,FECHA DE COMPROBACIÓN,DIAS ATRASO COMPROBACIÓN,SOLICITANTE,ÁREA,DESTINATARIO,TOTAL,FORMA DE PAGO,TIPO DE GASTO,CONCEPTO DEL PAGO,UBICACIÓN\n";
    misRegistros.forEach(r => {
        csvContent += `"${r.fechaSolicitud}","${r.noControlDireccion}","${textoEstado(estadoSolicitud(r).estado)}","${r.fechaComprobacion}","${r.djsAtrasoComprobacion || r.diasAtrasoComprobacion}","${r.solicitante}","${r.area}","${r.destinatario}","${r.total}","${r.formaPago}","${r.tipoGasto}","${r.conceptoPago}","${r.ubicacion}"\n`;
    });
    const link = document.createElement("a");
    link.setAttribute("href", encodeURI(csvContent));
    link.setAttribute("download", "MIS_SOLICITUDES_" + usuarioActivoObj.prefijoControl + ".csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// ---------- Arranque de la pagina ----------
(function iniciarControl() {
    if (!requerirSesion('control')) return;
    cargarTablaControl();
    if (typeof sincronizarDatos === 'function') sincronizarDatos(cargarTablaControl);
})();
