// VISTA / IMPRESION DE UNA SOLICITUD GUARDADA (ventana modal)
// Se usa desde el Generador (al imprimir) y desde Control de Solicitudes (boton Ver).

(function insertarModalDetalle() {
    document.body.insertAdjacentHTML('beforeend', `
<!-- VENTANA MODAL PARA VER DETALLE DE SOLICITUD -->
<div id="modal-detalle-solicitud" class="fixed inset-0 bg-black bg-opacity-70 z-50 flex items-center justify-center hidden no-print">
    <div class="bg-white rounded-lg shadow-2xl max-w-4xl w-full max-h-[95vh] flex flex-col border-2 border-emerald-800">
        <!-- BARRA SUPERIOR FIJA CON TÍTULO Y BOTONES -->
        <div class="flex justify-between items-center px-6 py-3 bg-gray-100 border-b border-gray-300 rounded-t-lg">
            <h3 class="text-sm font-bold text-gray-800 uppercase">VISTA DE SOLICITUD</h3>
            <div class="flex gap-2">
                <button onclick="imprimirDesdeModal()" class="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs rounded shadow">Imprimir</button>
                <button onclick="cerrarModalDetalle()" class="px-4 py-2 bg-gray-600 hover:bg-gray-700 text-white font-bold text-xs rounded shadow">Volver</button>
            </div>
        </div>

        <!-- CONTENIDO CON SCROLL -->
        <div id="contenido-detalle-modal" class="p-6 overflow-y-auto flex-1 bg-gray-50">
            <!-- Aquí se inyecta el formato completo -->
        </div>
    </div>
</div>
`);
})();

		let controlActualTemp = null;

// registroDirecto: opcional, para mostrar una solicitud que no esta en este equipo (PANEL ADMIN)
function verDetalleSolicitud(noControl, registroDirecto) {
    let registros = obtenerRegistros();
    let reg = registroDirecto || registros.find(r => r.noControlDireccion === noControl);
    if(!reg) {
        alert("No se encontró el registro.");
        return;
    }

    let contenedor = document.getElementById('contenido-detalle-modal');

    let htmlPartidasFilas = '';
    let totalCalculado = 0;
    let partidasValidas = [];

    if (reg.partidas && reg.partidas.length > 0) {
        partidasValidas = reg.partidas.filter(p => (parseFloat(p.cant) > 0 || (p.desc && p.desc.trim() !== "")));
    }

    // Dibujar las partidas reales que existan
    if (partidasValidas.length > 0) {
        partidasValidas.forEach(p => {
            let cant = parseFloat(p.cant) || 0;
            let unit = parseFloat(p.unit) || 0;
            let subtotal = cant * unit;
            totalCalculado += subtotal;
            let impStr = subtotal > 0 ? "$ " + subtotal.toLocaleString('es-MX', {minimumFractionDigits: 2, maximumFractionDigits: 2}) : "$ -";

            htmlPartidasFilas += `
                <tr>
                    <td class="border border-gray-400 text-center p-1 font-normal w-[10%]">${cant}</td>
                    <td class="border border-gray-400 uppercase p-1 font-normal desc-col w-[58%] text-left">${p.desc || ''}</td>
                    <td class="border border-gray-400 text-right p-1 font-normal w-[16%]">${unit > 0 ? unit.toLocaleString('es-MX', {minimumFractionDigits: 2}) : '0.00'}</td>
                    <td class="border border-gray-400 text-right p-1 font-normal w-[16%]">${impStr}</td>
                </tr>`;
        });
    }

    // Rellenar con filas vacías estéticas hasta completar las 11 filas exactas
    let filasTotalesTabla = 11;
    let filasActuales = partidasValidas.length > 0 ? partidasValidas.length : 0;

    if (filasActuales === 0) {
        htmlPartidasFilas += `
            <tr>
                <td class="border border-gray-400 text-center p-1 font-normal w-[10%]">1</td>
                <td class="border border-gray-400 uppercase p-1 font-normal desc-col w-[58%] text-left text-gray-400">DETALLE DEL SERVICIO...</td>
                <td class="border border-gray-400 text-right p-1 font-normal w-[16%]">0.00</td>
                <td class="border border-gray-400 text-right p-1 font-normal w-[16%]">$ -</td>
            </tr>`;
        filasActuales = 1;
    }

    let filasFaltantes = filasTotalesTabla - filasActuales;
    for (let i = 0; i < filasFaltantes; i++) {
        htmlPartidasFilas += `
            <tr>
                <td class="border border-gray-400 text-center p-1 font-normal w-[10%]">0</td>
                <td class="border border-gray-400 uppercase p-1 font-normal desc-col w-[58%]">&nbsp;</td>
                <td class="border border-gray-400 text-right p-1 font-normal w-[16%]">0.00</td>
                <td class="border border-gray-400 text-right p-1 font-normal w-[16%]">$ -</td>
            </tr>`;
    }

    let montoLetrasTxt = typeof numeroALetras === "function" ? numeroALetras(parseFloat(reg.total) || totalCalculado) : "";

    let fechaLegible = reg.fechaSolicitud || "";
    if(fechaLegible && fechaLegible.includes('-')) {
        let pFe = fechaLegible.split('-');
        if(pFe.length === 3) fechaLegible = `${pFe[2]}/${pFe[1]}/${pFe[0]}`;
    }

    // Encabezados de cada seccion en gris, tambien al imprimir (el navegador quita los fondos si no se le indica)
    const GRIS = 'background-color:#d9d9d9 !important;color:#000 !important;font-weight:bold;-webkit-print-color-adjust:exact;print-color-adjust:exact;';
    const fp = String(reg.formaPago || '').toUpperCase();
    const etiquetaNumero = fp.includes('TARJETA') ? 'NO. DE TARJETA' : fp.includes('REFERENCIADO') ? 'NO. DE REFERENCIA'
        : fp.includes('TAG') ? 'NO. DE TAG' : fp.includes('CHEQUE') ? 'NO. DE CHEQUE' : 'INFORMACIÓN';

    contenedor.innerHTML = (typeof avisoSeguimientoHTML === 'function' ? avisoSeguimientoHTML(reg) : '') + `
        <div class="bg-white p-4 border border-gray-600 font-mono text-[10px] shadow-sm max-w-3xl mx-auto">
            <!-- ENCABEZADO OFICIAL -->
            <div class="grid grid-cols-12 border border-gray-600 mb-2 items-center">
                <div class="col-span-3 p-2 border-r border-gray-600 flex flex-col items-center justify-center bg-white">
                    <img src="../image/LOGO.jpg" alt="Logo PIBE LOGISTIC" class="w-16 h-14 object-contain">
                </div>
                <div class="col-span-9 text-center p-2">
                    <div class="text-base font-black italic tracking-wide text-black uppercase">
                        PIBE LOGISTIC S DE RL DE CV
                    </div>
                    <div class="text-[11px] font-bold italic mt-0.5 text-black">
                        "SOLICITUD DE AUTORIZACION A PAGO"
                    </div>
                    <div class="text-[10px] font-bold italic text-black">
                        DIRECCIÓN DE ADMINISTRACION Y FINANZAS
                    </div>
                </div>
            </div>

            <!-- DATOS SUPERIORES -->
            <div class="grid grid-cols-2 gap-2 mb-2">
                <table class="excel-table h-full border border-gray-400 w-full">
                    <tr>
                        <td class="w-2/5 border border-gray-400 p-1" style="${GRIS}">FECHA DE SOLICITUD</td>
                        <td class="w-3/5 text-center bg-white border border-gray-400 p-1 font-normal">${fechaLegible}</td>
                    </tr>
                    <tr>
                        <td class="border border-gray-400 p-1" style="${GRIS}">SOLICITANTE</td>
                        <td class="uppercase bg-white border border-gray-400 p-1 font-normal">${reg.solicitante || ''}</td>
                    </tr>
                    <tr>
                        <td class="border border-gray-400 p-1" style="${GRIS}">ÁREA</td>
                        <td class="uppercase bg-white border border-gray-400 p-1 font-normal">${reg.area || ''}</td>
                    </tr>
                </table>

                <table class="excel-table h-full border border-gray-400 w-full">
                    <tr>
                        <td class="w-2/5 border border-gray-400 p-1" style="${GRIS}">NO. DE CONTROL DIRECCION</td>
                        <td class="w-3/5 text-center border border-gray-400 p-1 bg-white font-normal">${reg.noControlDireccion || ''}</td>
                    </tr>
                    <tr>
                        <td class="border border-gray-400 p-1" style="${GRIS}">FORMA DE PAGO</td>
                        <td class="uppercase text-blue-900 border border-gray-400 p-1 bg-white font-normal">${reg.formaPago || ''}</td>
                    </tr>
                    <tr>
                        <td class="border border-gray-400 p-1" style="${GRIS}">${etiquetaNumero}</td>
                        <td class="border border-gray-400 p-1 bg-white font-normal">${reg.valorDinamico || 'N/A'}</td>
                    </tr>
                </table>
            </div>

            <!-- BLOQUE CENTRAL: BENEFICIARIO Y CLASIFICACION -->
            <div class="grid grid-cols-2 gap-2 mb-2">
                <table class="excel-table h-full border border-gray-400 w-full">
                    <tr>
                        <td colspan="2" class="border border-gray-400 text-center p-1" style="${GRIS}">DATOS DE BENEFICIARIO</td>
                    </tr>
                    <tr>
                        <td class="w-2/5 font-bold border border-gray-400 p-1 bg-gray-200">DESTINATARIO</td>
                        <td class="w-3/5 uppercase text-blue-900 border border-gray-400 p-1 bg-white font-normal">${reg.destinatario || ''}</td>
                    </tr>
                    <tr>
                        <td class="font-bold border border-gray-400 p-1 bg-gray-200">BANCO RECEPTOR</td>
                        <td class="uppercase border border-gray-400 p-1 bg-white font-normal">${reg.bancoReceptor || ''}</td>
                    </tr>
                    <tr>
                        <td class="font-bold border border-gray-400 p-1 bg-gray-200">CLABE INTERBANCARIA</td>
                        <td class="border border-gray-400 p-1 bg-white font-normal">${reg.clabe || 'ND'}</td>
                    </tr>
                    <tr>
                        <td class="font-bold border border-gray-400 p-1 bg-gray-200">CUENTA BANCARIA</td>
                        <td class="border border-gray-400 p-1 bg-white font-normal">${reg.cuenta || ''}</td>
                    </tr>
                    <tr>
                        <td class="font-bold border border-gray-400 p-1 bg-gray-200">NUMERO DE TARJETA</td>
                        <td class="border border-gray-400 p-1 bg-white font-normal">${reg.numTarjeta || ''}</td>
                    </tr>
                </table>

                <table class="excel-table h-full border border-gray-400 w-full">
                    <tr>
                        <td colspan="2" class="border border-gray-400 text-center p-1" style="${GRIS}">CLASIFICACION</td>
                    </tr>
                    <tr>
                        <td class="w-2/5 font-bold border border-gray-400 p-1 bg-gray-200">TIPO DE GASTO</td>
                        <td class="w-3/5 uppercase text-blue-900 border border-gray-400 p-1 bg-white font-normal">${reg.tipoGasto || ''}</td>
                    </tr>
                    <tr>
                        <td class="font-bold border border-gray-400 p-1 bg-gray-200">CONCEPTO DEL PAGO</td>
                        <td class="uppercase border border-gray-400 p-1 bg-white font-normal">${reg.conceptoPago || ''}</td>
                    </tr>
                    <tr>
                        <td class="font-bold border border-gray-400 p-1 bg-gray-200">CLAVE CATALOGO</td>
                        <td class="border border-gray-400 p-1 bg-white font-normal">${reg.claveCatalogo || ''}</td>
                    </tr>
                    <tr>
                        <td class="font-bold border border-gray-400 p-1 bg-gray-200">FF</td>
                        <td class="uppercase text-blue-900 border border-gray-400 p-1 bg-white font-normal">${reg.ff || ''}</td>
                    </tr>
                    <tr>
                        <td class="font-bold border border-gray-400 p-1 bg-gray-200">UBICACIÓN</td>
                        <td class="uppercase border border-gray-400 p-1 bg-white font-normal">${reg.ubicacion || ''}</td>
                    </tr>
                    <tr>
                        <td class="font-bold border border-gray-400 p-1 bg-gray-200">PROYECTO ASIGNADO</td>
                        <td class="uppercase border border-gray-400 p-1 bg-white font-normal">${reg.proyecto || ''}</td>
                    </tr>
                </table>
            </div>

            <!-- TABLA DE PARTIDAS -->
            <table class="excel-table mb-2 border border-gray-400 w-full">
                <thead>
                    <tr>
                        <th class="border border-gray-400 p-1 w-[10%] text-center" style="${GRIS}">CANTIDAD</th>
                        <th class="border border-gray-400 p-1 w-[58%] text-left" style="${GRIS}">DESCRIPCION DEL SERVICIO Y/O PRODUCTO</th>
                        <th class="border border-gray-400 p-1 w-[16%] text-right" style="${GRIS}">UNITARIO</th>
                        <th class="border border-gray-400 p-1 w-[16%] text-right" style="${GRIS}">IMPORTE</th>
                    </tr>
                </thead>
                <tbody>
                    ${htmlPartidasFilas}
                </tbody>
                <tfoot>
                    <tr>
                        <td colspan="3" class="border border-gray-400 text-right pr-4 text-xs p-1" style="${GRIS}">TOTAL</td>
                        <td class="text-right text-xs bg-white border border-gray-400 p-1" style="font-weight:bold;">$ ${Number(reg.total || 0).toLocaleString('es-MX', {minimumFractionDigits: 2})}</td>
                    </tr>
                </tfoot>
            </table>

            <!-- MONTO EN LETRAS -->
            <div class="mb-2 text-[10px]">
                <span class="font-bold block mb-0.5">MONTO EN LETRAS:</span>
                <div class="italic text-gray-900 border-b border-gray-400 py-0.5 bg-white font-normal">${montoLetrasTxt}</div>
            </div>

            <!-- OBSERVACIONES -->
            <div class="mb-3 text-[10px]">
                <div class="text-left px-2 py-0.5 mb-1 inline-block border border-gray-400" style="font-size: 9px;${GRIS}">INFORMACION ADICIONAL</div>
                <div class="border-b border-gray-400 w-full py-1 uppercase text-gray-900 bg-white font-normal">
                    ${reg.observaciones || 'NINGUNA'}
                </div>
            </div>

            <!-- FIRMAS -->
            <div class="grid grid-cols-3 gap-4 text-center text-[9px]" style="padding-top: 6mm;">
                <div class="flex flex-col items-center">
                    <div class="border border-gray-400 w-full py-0.5 font-bold bg-gray-200" style="margin-bottom: 20mm;">COMPRUEBA</div>
                    <div class="border-b border-gray-600 pb-0.5 uppercase font-normal" style="width: 90%;">${reg.solicitante || ''}</div>
                    <span class="text-[8.5px] mt-0.5 font-bold">NOMBRE Y FIRMA</span>
                </div>
                <div class="flex flex-col items-center">
                    <div class="border border-gray-400 w-full py-0.5 font-bold bg-gray-200" style="margin-bottom: 20mm;">AUTORIZACION JEFE DIRECTO</div>
                    <div class="border-b border-gray-600 pb-0.5 uppercase font-normal" style="width: 90%;">${reg.jefe || 'TANIA ELIZABETH PINELO FLORES'}</div>
                    <span class="text-[8.5px] mt-0.5 font-bold">NOMBRE Y FIRMA</span>
                </div>
                <div class="flex flex-col items-center">
                    <div class="border border-gray-400 w-full py-0.5 font-bold bg-gray-200" style="margin-bottom: 20mm;">AUTORIZACION A PAGO (SOLO FINANZAS)</div>
                    <div class="border-b border-gray-600 pb-0.5 uppercase font-normal" style="width: 90%;">TANIA ELIZABETH PINELO FLORES</div>
                    <span class="text-[8.5px] mt-0.5 font-bold">NOMBRE Y FIRMA</span>
                </div>
            </div>

            <!-- CONTROL DEL FORMATO (va en la hoja impresa) -->
            <div class="flex justify-between items-center border-t border-gray-400" style="font-size: 8.5px; color: #374151; margin-top: 6mm; padding-top: 1.5mm;">
                <span>Rev. 1.0</span>
                <span>Fecha Revisión: 13-Jul-2022</span>
                <span style="font-weight: bold;">FO-FIN-01/PR03</span>
            </div>
        </div>
    `;

    document.getElementById('modal-detalle-solicitud').classList.remove('hidden');
}

function cerrarModalDetalle() {
    document.getElementById('modal-detalle-solicitud').classList.add('hidden');
}

function imprimirDesdeModal() {
    window.print();
}
