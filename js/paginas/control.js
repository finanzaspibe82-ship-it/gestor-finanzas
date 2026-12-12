// PAGINA: CONTROL DE SOLICITUDES (control.html)

function cargarTablaControl() {
    let registros = obtenerRegistros();
    const tbody = document.getElementById('tabla-control-body');
    tbody.innerHTML = "";

    const sesionGuardada = localStorage.getItem('pibe_sesion_activa');
    if(!sesionGuardada) {
        tbody.innerHTML = `<tr><td colspan="14" class="text-center py-4 text-gray-500">Inicia sesión para ver tus solicitudes.</td></tr>`;
        return;
    }

    let usuarioActivoObj = JSON.parse(sesionGuardada);
    let nombreUsuarioActivo = eliminarTildesYMayusculas(usuarioActivoObj.nombre);
    let areaUsuarioActivo = eliminarTildesYMayusculas(usuarioActivoObj.area);

    let misRegistros = registros.filter(r => eliminarTildesYMayusculas(r.solicitante) === nombreUsuarioActivo && eliminarTildesYMayusculas(r.area) === areaUsuarioActivo);

    if(misRegistros.length === 0) {
        tbody.innerHTML = `<tr><td colspan="14" class="text-center py-4 text-gray-500">No tienes solicitudes registradas en este usuario.</td></tr>`;
        return;
    }

    misRegistros.reverse().forEach(r => {
        const est = estadoSolicitud(r);
        tbody.innerHTML += `<tr>
            <td class="px-3 py-2 border">${formatearFechaLegible(r.fechaSolicitud)}</td>
            <td class="px-3 py-2 border font-bold bg-gray-50">${r.noControlDireccion}</td>
            <td class="px-3 py-2 border">${etiquetaEstado(est.estado, est.diasAtraso)}</td>
            <td class="px-3 py-2 border">${r.fechaComprobacion || (est.estado !== 'COMPROBADA' ? 'Límite: ' + formatoFechaCorta(est.fechaLimite) : '')}</td>
            <td class="px-3 py-2 border text-center">${est.diasAtraso || ''}</td>
            <td class="px-3 py-2 border">${r.solicitante}</td>
            <td class="px-3 py-2 border">${r.area}</td>
            <td class="px-3 py-2 border font-bold">${r.destinatario}</td>
            <td class="px-3 py-2 border text-right font-bold">$${Number(r.total).toLocaleString('es-MX', {minimumFractionDigits:2})}</td>
            <td class="px-3 py-2 border">${r.formaPago}</td>
            <td class="px-3 py-2 border">${r.tipoGasto}</td>
            <td class="px-3 py-2 border">${r.conceptoPago}</td>
            <td class="px-3 py-2 border">${r.ubicacion}</td>
            <td class="px-3 py-2 border text-center">
                <button onclick="verDetalleSolicitud('${r.noControlDireccion}')" class="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white font-bold text-[10px] rounded shadow">Ver</button>
            </td>
        </tr>`;
    });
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
    let csvContent = "data:text/csv;charset=utf-8,FECHA DE SOLICITUD,NO. DE CONTROL DIRECCION,STATUS COMPROBACIÓN,FECHA DE COMPROBACIÓN,DIAS ATRASO COMPROBACIÓN,SOLICITANTE,ÁREA,DESTINATARIO,TOTAL,FORMA DE PAGO,TIPO DE GASTO,CONCEPTO DEL PAGO,UBICACIÓN\n";
    misRegistros.forEach(r => {
        csvContent += `"${r.fechaSolicitud}","${r.noControlDireccion}","${r.statusComprobacion}","${r.fechaComprobacion}","${r.djsAtrasoComprobacion || r.diasAtrasoComprobacion}","${r.solicitante}","${r.area}","${r.destinatario}","${r.total}","${r.formaPago}","${r.tipoGasto}","${r.conceptoPago}","${r.ubicacion}"\n`;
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
