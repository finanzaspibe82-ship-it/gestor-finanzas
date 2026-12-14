// CARGA DE COMBUSTIBLE DE OPERACIONES EN EL GENERADOR
//
// Solo para usuarios con el acceso "combustible" (Finanzas: i.leijaf y, cuando ella no esta, s.bustos).
// Permite elegir las solicitudes de COMBUSTIBLE de Operaciones que ya tienen PAGO AUTORIZADO y
// pasarlas de inmediato a las partidas del generador:
//   - una partida por solicitud: NO. DE TARJETA, destinatario y monto
//   - si en la descripcion de la solicitud vienen varias tarjetas (una por partida), se toma una
//     partida por tarjeta con su importe; si no, se usa el NO. DE TARJETA de la solicitud.
// Al generar la solicitud, las de Operaciones quedan marcadas "cargadas en el folio ..." para que
// nadie las vuelva a tomar.

let CARGA_COMBUSTIBLE = null; // { folios: [...], lineas: [...] } mientras haya una carga en el formulario

function puedeCargarCombustible(u) {
    return !!(u && Array.isArray(u.accesos) && u.accesos.includes('combustible'));
}

function esSolicitudCombustible(r) {
    const c = eliminarTildesYMayusculas(r.conceptoPago), f = eliminarTildesYMayusculas(r.formaPago);
    if (c.includes('COMBUSTIBLE')) return true;
    if (c.includes('TAG') || c.includes('CASETA') || c.includes('PEAJE')) return false;
    return f.includes('COMBUSTIBLE');
}

// Numero de tarjeta escrito en un texto: 8 a 19 digitos (con o sin espacios o guiones),
// o la palabra TARJETA seguida de al menos 4 digitos (ej. "TARJETA 4521").
function tarjetaEnTexto(texto) {
    const t = String(texto || '');
    let m = t.match(/(?:\d[ -]?){7,18}\d/);
    if (m) return m[0].replace(/[ -]/g, '');
    m = t.match(/TARJETA\s*(?:NO\.?|NUM(?:ERO)?\.?|#)?\s*:?\s*(\d{4,})/i);
    return m ? m[1] : '';
}

// Lineas que aporta una solicitud de Operaciones
function lineasDeSolicitud(r) {
    const partidas = (r.partidas || []).filter(p => (parseFloat(p.cant) || 0) > 0 || String(p.desc || '').trim());
    const conTarjeta = partidas.map(p => ({ p, tarjeta: tarjetaEnTexto(p.desc) })).filter(x => x.tarjeta);
    const distintas = new Set(conTarjeta.map(x => x.tarjeta));
    if (conTarjeta.length >= 2 && distintas.size >= 2) {
        return conTarjeta.map(({ p, tarjeta }) => ({
            tarjeta,
            destinatario: r.destinatario || '',
            monto: (parseFloat(p.cant) || 1) * (parseFloat(p.unit) || 0),
            folio: r.noControlDireccion,
            desdeDescripcion: true
        }));
    }
    return [{
        tarjeta: String(r.valorDinamico || '').trim(),
        destinatario: r.destinatario || '',
        monto: montoDe(r),
        folio: r.noControlDireccion,
        desdeDescripcion: false
    }];
}

function textoPartidaCombustible(l) {
    return `TARJETA ${l.tarjeta || 'SIN NUMERO'} - ${l.destinatario} (${l.folio})`.toUpperCase();
}

// ---------------------------------------------------------------- Ventana para elegir
async function abrirCargaCombustible() {
    const sesion = obtenerSesion();
    if (!puedeCargarCombustible(sesion)) return;
    const db = obtenerBaseDatos();
    if (!db) { alert('Para cargar el combustible de Operaciones se necesita conexión con la nube (Firebase).'); return; }

    const capa = abrirCapa(`
        <div class="sg-cab" style="background:#115e59;"><b>⛽ Cargar combustible de Operaciones</b><button class="sg-x" data-cerrar title="Cerrar">✕</button></div>
        <div class="sg-cuerpo">
            <div class="sg-mensaje sg-mensaje-azul">
                Elige las solicitudes de <b>combustible de Operaciones</b> y se pasan al generador con su
                <b>no. de tarjeta, destinatario y monto</b>. Si en la descripción pusieron varias tarjetas, se agrega una partida por cada tarjeta.
            </div>
            <div class="cc-filtros">
                <label><input type="checkbox" data-pendientes> Mostrar también las pendientes de pago</label>
                <input type="text" data-buscar placeholder="Buscar folio, persona, plaza, tarjeta...">
            </div>
            <div class="cc-tabla"><div class="sg-cargando">Cargando solicitudes de Firebase...</div></div>
            <div class="sg-error oculto-sg"></div>
        </div>
        <div class="sg-pie" style="justify-content:space-between;align-items:center;">
            <span class="cc-resumen" data-resumen>Nada seleccionado</span>
            <span style="display:flex;gap:8px;">
                <button class="sg-boton sg-boton-sec" data-cerrar>Cancelar</button>
                <button class="sg-boton" style="background:#115e59;" data-cargar disabled>Cargar al generador</button>
            </span>
        </div>`, 'sg-caja cc-caja');
    capa.querySelectorAll('[data-cerrar]').forEach(b => b.onclick = cerrarCapa);
    const cont = capa.querySelector('.cc-tabla');
    const error = capa.querySelector('.sg-error');

    let todas = [];
    try {
        const foto = await conTiempoLimite(db.ref('solicitudes').once('value'));
        todas = Object.values(foto.val() || {}).filter(r => r && r.noControlDireccion &&
            eliminarTildesYMayusculas(r.area) === 'OPERACIONES' && esSolicitudCombustible(r) &&
            !r.consolidadaEn && ['PAGADA', 'PENDIENTE'].includes(estadoPagoDe(r)))
            .sort((a, b) => (convertirFechaMX(a.fechaSolicitud) || 0) - (convertirFechaMX(b.fechaSolicitud) || 0));
    } catch (e) {
        cont.innerHTML = `<div class="sg-error">No se pudieron leer las solicitudes: ${escS(e.message)}</div>`;
        return;
    }
    const yaEnFormulario = new Set((CARGA_COMBUSTIBLE && CARGA_COMBUSTIBLE.folios) || []);
    const elegidas = new Set();

    function visibles() {
        const conPendientes = capa.querySelector('[data-pendientes]').checked;
        const q = eliminarTildesYMayusculas(capa.querySelector('[data-buscar]').value.trim());
        return todas.filter(r => (conPendientes || estadoPagoDe(r) === 'PAGADA') && !yaEnFormulario.has(r.noControlDireccion))
            .filter(r => !q || eliminarTildesYMayusculas([r.noControlDireccion, r.solicitante, r.ubicacion, r.destinatario, r.valorDinamico,
                ...(r.partidas || []).map(p => p.desc)].join(' ')).includes(q));
    }

    function resumen() {
        const lineas = todas.filter(r => elegidas.has(r.noControlDireccion)).flatMap(lineasDeSolicitud);
        const total = lineas.reduce((t, l) => t + l.monto, 0);
        capa.querySelector('[data-resumen]').innerHTML = elegidas.size
            ? `<b>${elegidas.size}</b> solicitud(es) · <b>${lineas.length}</b> tarjeta(s) · <b>${formatoMoneda(total)}</b>` : 'Nada seleccionado';
        capa.querySelector('[data-cargar]').disabled = !elegidas.size;
    }

    function dibujar() {
        const lista = visibles();
        if (!lista.length) {
            cont.innerHTML = `<div class="sg-vacio">${todas.length ? 'No hay solicitudes con este filtro.' : 'No hay solicitudes de combustible de Operaciones con pago autorizado por cargar.'}</div>`;
            resumen();
            return;
        }
        cont.innerHTML = `<table class="cc-t">
            <thead><tr>
                <th><input type="checkbox" data-todas title="Marcar todas"></th>
                <th>Fecha</th><th>Folio</th><th>Persona</th><th>Plaza</th><th>Tarjeta(s)</th><th>Destinatario</th><th class="cc-der">Monto</th><th>Estado</th>
            </tr></thead>
            <tbody>${lista.map(r => {
                const lineas = lineasDeSolicitud(r);
                const tarjetas = lineas.map(l => `<div>${escS(l.tarjeta || '— sin número —')}${lineas.length > 1 ? ` <span class="cc-chico">${formatoMoneda(l.monto)}</span>` : ''}</div>`).join('');
                return `<tr class="${elegidas.has(r.noControlDireccion) ? 'cc-sel' : ''}">
                    <td><input type="checkbox" data-folio="${escS(r.noControlDireccion)}" ${elegidas.has(r.noControlDireccion) ? 'checked' : ''}></td>
                    <td>${escS(r.fechaSolicitud)}</td>
                    <td><b>${escS(r.noControlDireccion)}</b></td>
                    <td>${escS(r.solicitante)}</td>
                    <td>${escS(r.ubicacion)}</td>
                    <td>${tarjetas}${lineas.length > 1 ? `<span class="cc-chico">${lineas.length} tarjetas en la descripción</span>` : ''}</td>
                    <td>${escS(r.destinatario)}</td>
                    <td class="cc-der"><b>${formatoMoneda(montoDe(r))}</b></td>
                    <td>${etiquetaEstado(estadoSolicitud(r))}</td>
                </tr>`;
            }).join('')}</tbody></table>`;
        cont.querySelectorAll('[data-folio]').forEach(c => c.onchange = () => {
            if (c.checked) elegidas.add(c.dataset.folio); else elegidas.delete(c.dataset.folio);
            c.closest('tr').classList.toggle('cc-sel', c.checked);
            resumen();
        });
        cont.querySelectorAll('tbody tr').forEach(tr => tr.onclick = e => {
            if (e.target.tagName === 'INPUT') return;
            const c = tr.querySelector('[data-folio]'); c.checked = !c.checked; c.onchange();
        });
        const todasChk = cont.querySelector('[data-todas]');
        todasChk.checked = lista.every(r => elegidas.has(r.noControlDireccion));
        todasChk.onchange = () => {
            lista.forEach(r => { if (todasChk.checked) elegidas.add(r.noControlDireccion); else elegidas.delete(r.noControlDireccion); });
            dibujar();
        };
        resumen();
    }
    capa.querySelector('[data-pendientes]').onchange = dibujar;
    capa.querySelector('[data-buscar]').oninput = dibujar;
    capa.querySelector('[data-cargar]').onclick = () => {
        const seleccion = todas.filter(r => elegidas.has(r.noControlDireccion));
        const sinTarjeta = seleccion.flatMap(lineasDeSolicitud).filter(l => !l.tarjeta);
        if (sinTarjeta.length && !confirm(`${sinTarjeta.length} solicitud(es) no tienen número de tarjeta (${[...new Set(sinTarjeta.map(l => l.folio))].join(', ')}). ¿Cargarlas de todos modos?`)) return;
        cerrarCapa();
        ponerCombustibleEnGenerador(seleccion);
    };
    dibujar();
}

// ---------------------------------------------------------------- Pasar al formulario
function filasPartidasLibres() {
    return [...document.querySelectorAll('#tabla-partidas tr')].filter(f =>
        !f.querySelector('.partida-desc').value.trim() && !(parseFloat(f.querySelector('.partida-unit').value) > 0));
}

function agregarFilaPartida() {
    const tbody = document.getElementById('tabla-partidas');
    const nueva = tbody.lastElementChild.cloneNode(true);
    const n = tbody.children.length;
    nueva.querySelector('.partida-desc').id = 'partida-desc-' + n;
    nueva.querySelector('.partida-cant').value = '0';
    nueva.querySelector('.partida-desc').value = '';
    nueva.querySelector('.partida-unit').value = '0.00';
    nueva.querySelector('.partida-imp-fila').value = '$ -';
    tbody.appendChild(nueva);
    return nueva;
}

function elegirOpcion(idSelect, valor) {
    const sel = document.getElementById(idSelect);
    if (sel && [...sel.options].some(o => o.value === valor)) { sel.value = valor; return true; }
    return false;
}

function ponerCombustibleEnGenerador(solicitudes) {
    const lineas = solicitudes.flatMap(lineasDeSolicitud);
    if (!lineas.length) return;

    // Partidas: una por tarjeta, en las filas vacias (se agregan filas si no alcanzan)
    const libres = filasPartidasLibres();
    while (libres.length < lineas.length) libres.push(agregarFilaPartida());
    lineas.forEach((l, i) => {
        const fila = libres[i];
        fila.querySelector('.partida-cant').value = '1';
        fila.querySelector('.partida-desc').value = textoPartidaCombustible(l);
        fila.querySelector('.partida-unit').value = l.monto.toFixed(2);
    });

    // Encabezado: forma de pago, no. de tarjeta(s) y concepto
    if (elegirOpcion('select-forma-pago', 'CARGA DE TARJETA DE COMBUSTIBLE')) actualizarFormaPagoDinamica();
    const anteriores = (CARGA_COMBUSTIBLE && CARGA_COMBUSTIBLE.lineas) || [];
    const todasLineas = [...anteriores, ...lineas];
    const tarjetas = [...new Set(todasLineas.map(l => l.tarjeta).filter(Boolean))];
    document.getElementById('val-fila-dinamica').value = tarjetas.join(', ');
    if (elegirOpcion('select-motivo', 'COMBUSTIBLE') && typeof actualizarCatalogoConcepto === 'function') actualizarCatalogoConcepto();
    const folios = [...new Set([...((CARGA_COMBUSTIBLE && CARGA_COMBUSTIBLE.folios) || []), ...solicitudes.map(r => r.noControlDireccion)])];
    const obs = document.getElementById('observaciones');
    obs.value = `COMBUSTIBLE OPERACIONES: ${folios.join(', ')}`;
    CARGA_COMBUSTIBLE = { folios, lineas: todasLineas };
    calcularTotal();
    mostrarAvisoCarga();
    document.getElementById('tabla-partidas').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function mostrarAvisoCarga() {
    const caja = document.getElementById('aviso-carga-combustible');
    if (!caja) return;
    if (!CARGA_COMBUSTIBLE || !CARGA_COMBUSTIBLE.folios.length) { caja.classList.add('hidden'); caja.innerHTML = ''; return; }
    const total = CARGA_COMBUSTIBLE.lineas.reduce((t, l) => t + l.monto, 0);
    caja.classList.remove('hidden');
    caja.innerHTML = `⛽ Cargadas <b>${CARGA_COMBUSTIBLE.folios.length}</b> solicitud(es) de Operaciones · <b>${CARGA_COMBUSTIBLE.lineas.length}</b> tarjeta(s) · <b>${formatoMoneda(total)}</b>.
        Al generar la solicitud quedarán marcadas como cargadas en este folio.
        <button type="button" onclick="quitarCargaCombustible()">Quitar carga</button>`;
}

function quitarCargaCombustible() {
    if (!CARGA_COMBUSTIBLE) return;
    const textos = new Set(CARGA_COMBUSTIBLE.lineas.map(textoPartidaCombustible));
    document.querySelectorAll('#tabla-partidas tr').forEach(f => {
        if (textos.has(f.querySelector('.partida-desc').value)) {
            f.querySelector('.partida-cant').value = '0';
            f.querySelector('.partida-desc').value = '';
            f.querySelector('.partida-unit').value = '0.00';
        }
    });
    document.getElementById('val-fila-dinamica').value = '';
    const obs = document.getElementById('observaciones');
    if (obs.value.startsWith('COMBUSTIBLE OPERACIONES:')) obs.value = '';
    CARGA_COMBUSTIBLE = null;
    calcularTotal();
    mostrarAvisoCarga();
}

// Antes de generar: revisa que ninguna solicitud la haya cargado otra persona mientras tanto
async function validarCargaCombustible() {
    if (!CARGA_COMBUSTIBLE || !CARGA_COMBUSTIBLE.folios.length) return true;
    const db = obtenerBaseDatos();
    if (!db) { alert('Para generar una solicitud con combustible de Operaciones se necesita conexión con la nube.'); return false; }
    const ocupadas = [];
    for (const folio of CARGA_COMBUSTIBLE.folios) {
        const foto = await conTiempoLimite(db.ref('solicitudes').child(claveNodoFolio(folio)).child('consolidadaEn').once('value'));
        if (foto.val()) ocupadas.push(`${folio} (ya está en ${foto.val()})`);
    }
    if (ocupadas.length) {
        alert('Estas solicitudes ya las cargó otra persona y no se pueden volver a cargar:\n\n' + ocupadas.join('\n') + '\n\nUsa "Quitar carga" y vuelve a elegir.');
        return false;
    }
    return true;
}

// Despues de generar: marca las solicitudes de Operaciones como cargadas en el folio nuevo
async function marcarCombustibleCargado(folioNuevo) {
    if (!CARGA_COMBUSTIBLE || !CARGA_COMBUSTIBLE.folios.length) return;
    const db = obtenerBaseDatos();
    const s = obtenerSesion() || {};
    const ahora = new Date().toISOString();
    const cambios = {};
    CARGA_COMBUSTIBLE.folios.forEach(folio => {
        const k = claveNodoFolio(folio);
        cambios[`solicitudes/${k}/consolidadaEn`] = folioNuevo;
        cambios[`solicitudes/${k}/fechaConsolidacion`] = fechaHoyMX();
        cambios[`solicitudes/${k}/historial/${idUnico()}`] = {
            fecha: ahora, usuario: s.usuario || '', nombre: s.nombre || '', area: s.area || '',
            accion: 'CARGADA_COMBUSTIBLE', texto: `Cargada en la solicitud ${folioNuevo}`
        };
    });
    try {
        await conTiempoLimite(db.ref('/').update(cambios));
    } catch (e) {
        console.error(e);
        alert('La solicitud se generó, pero no se pudieron marcar las de Operaciones como cargadas: ' + e.message);
    }
    CARGA_COMBUSTIBLE = null;
    mostrarAvisoCarga();
}

function iniciarCargaCombustible() {
    const caja = document.getElementById('barra-carga-combustible');
    if (!caja) return;
    caja.classList.toggle('hidden', !puedeCargarCombustible(obtenerSesion()));
}
