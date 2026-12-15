// PAGINA: PANEL DE ADMINISTRACION (pag/panel.html)
// Muestra las solicitudes de TODAS las personas (desde Firebase). Pestanas:
//   Resumen            -> indicadores, grafica, totales por area y persona, atrasadas, movimientos
//   Area de pago       -> autorizar o rechazar pagos
//   Area de comprobacion -> revisar las facturas que suben los solicitantes (aprobar o regresar con comentario)
//   Combustible y TAG  -> gastos de combustible y de TAG por separado, y el combustible de Operaciones

let REGISTROS = [];          // todas las solicitudes, con datos calculados
let MAPA_FOLIOS = {};        // folio -> solicitud original (para "Ver")
let PERSONAS = {};           // clave -> { clave, nombre, area, usuario }
let ORIGEN_DATOS = 'local';
let FILTRADOS = [];          // resultado de los filtros (movimientos)
let LIMITE_MOVIMIENTOS = 200;
let RANGO_ACTUAL = { desde: null, hasta: null };

function escPanel(texto) {
    return String(texto == null ? '' : texto).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function claveFolioPanel(folio) {
    return String(folio || '').replace(/[.#$\[\]\/]/g, '_');
}

function claveNombreArea(nombre, area) {
    return eliminarTildesYMayusculas(nombre) + '|' + eliminarTildesYMayusculas(area);
}

// ---------------------------------------------------------------- Carga de datos
async function cargarPanel() {
    const estado = document.getElementById('estado-datos');
    const aviso = document.getElementById('aviso-panel');
    estado.className = 'estado-datos';
    estado.innerText = 'Cargando...';
    aviso.classList.add('oculto');

    let lista = [];
    const db = obtenerBaseDatos();
    if (db) {
        try {
            await cargarConfiguracionRemota();
            const foto = await conTiempoLimite(db.ref('solicitudes').once('value'));
            lista = Object.values(foto.val() || {});
            ORIGEN_DATOS = 'firebase';
        } catch (e) {
            console.error(e);
            lista = obtenerRegistros();
            ORIGEN_DATOS = 'local';
            aviso.innerHTML = '<b>No se pudo conectar con Firebase.</b> Se muestran solo las solicitudes guardadas en esta computadora (' + escPanel(e.message) + ').';
            aviso.classList.remove('oculto');
        }
    } else {
        lista = obtenerRegistros();
        ORIGEN_DATOS = 'local';
        aviso.innerHTML = '<b>Firebase no está configurado.</b> Se muestran solo las solicitudes guardadas en esta computadora.';
        aviso.classList.remove('oculto');
    }

    // Personas: todos los usuarios + quien aparezca en las solicitudes
    const resultadoUsuarios = await cargarUsuarios();
    USUARIOS_PANEL = resultadoUsuarios.usuarios;
    const yo = USUARIOS_PANEL.find(u => u.usuario === (obtenerSesion() || {}).usuario);
    aplicarSeccionesPermitidas(seccionesPanelDe(yo || obtenerSesion()));
    PERSONAS = {};
    const porNombreArea = {};
    resultadoUsuarios.usuarios.forEach(u => {
        PERSONAS[u.usuario] = { clave: u.usuario, nombre: u.nombre, area: u.area, usuario: u.usuario, activo: u.activo, solicita: u.accesos.includes('generador') };
        porNombreArea[claveNombreArea(u.nombre, u.area)] = u.usuario;
    });

    const plazo = obtenerPlazoComprobacion();
    MAPA_FOLIOS = {};
    REGISTROS = lista.filter(r => r && r.noControlDireccion).map(r => {
        let clave = r.usuario || porNombreArea[claveNombreArea(r.solicitante, r.area)];
        if (!clave) {
            clave = claveNombreArea(r.solicitante, r.area);
            if (!PERSONAS[clave]) PERSONAS[clave] = { clave, nombre: r.solicitante || 'SIN NOMBRE', area: r.area || '', usuario: '', activo: true, solicita: true };
        }
        MAPA_FOLIOS[r.noControlDireccion] = r;
        return {
            r,
            folio: r.noControlDireccion,
            fecha: convertirFechaMX(r.fechaSolicitud),
            monto: Number(String(r.total || '0').replace(/[^0-9.-]/g, '')) || 0,
            persona: clave,
            est: estadoSolicitud(r, plazo),
            textoBusqueda: eliminarTildesYMayusculas([r.noControlDireccion, r.destinatario, r.conceptoPago, r.solicitante,
                r.area, r.formaPago, r.ubicacion, r.proyecto, r.observaciones].join(' '))
        };
    });

    llenarFiltrosPersonas();
    document.getElementById('dias-plazo').value = plazo;
    estado.className = 'estado-datos ' + (ORIGEN_DATOS === 'firebase' ? 'ok' : 'aviso');
    const hora = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
    estado.innerText = (ORIGEN_DATOS === 'firebase' ? 'Datos de Firebase' : 'Solo este equipo') + ` · ${REGISTROS.length} solicitudes · ${hora}`;
    aplicarFiltros();
}

function llenarFiltrosPersonas() {
    const selPersona = document.getElementById('f-persona');
    const selArea = document.getElementById('f-area');
    const antesP = selPersona.value, antesA = selArea.value;
    const personas = Object.values(PERSONAS).filter(p => p.solicita || REGISTROS.some(x => x.persona === p.clave))
        .sort((a, b) => a.nombre.localeCompare(b.nombre));
    selPersona.innerHTML = '<option value="">Todas</option>' + personas.map(p =>
        `<option value="${escPanel(p.clave)}">${escPanel(p.nombre)} (${escPanel(p.area)})</option>`).join('');
    const areas = [...new Set(personas.map(p => p.area).filter(Boolean))].sort();
    selArea.innerHTML = '<option value="">Todas</option>' + areas.map(a => `<option value="${escPanel(a)}">${escPanel(a)}</option>`).join('');
    selPersona.value = antesP;
    selArea.value = antesA;
}

// ---------------------------------------------------------------- Filtros
function rangoDelPeriodo() {
    const periodo = document.getElementById('f-periodo').value;
    const hoy = inicioDelDia(new Date());
    const fecha = (a, m, d) => new Date(a, m, d);
    switch (periodo) {
        case 'hoy': return { desde: hoy, hasta: hoy, texto: 'Hoy' };
        case 'semana': {
            const lunes = new Date(hoy); lunes.setDate(hoy.getDate() - ((hoy.getDay() + 6) % 7));
            return { desde: lunes, hasta: hoy, texto: 'Esta semana' };
        }
        case 'mes': return { desde: fecha(hoy.getFullYear(), hoy.getMonth(), 1), hasta: hoy, texto: 'Este mes' };
        case 'mes-anterior': return {
            desde: fecha(hoy.getFullYear(), hoy.getMonth() - 1, 1),
            hasta: fecha(hoy.getFullYear(), hoy.getMonth(), 0), texto: 'Mes anterior'
        };
        case 'anio': return { desde: fecha(hoy.getFullYear(), 0, 1), hasta: hoy, texto: 'Este año' };
        case 'personalizado': {
            const d = document.getElementById('f-desde').value, h = document.getElementById('f-hasta').value;
            return { desde: d ? convertirFechaMX(d) : null, hasta: h ? convertirFechaMX(h) : null, texto: 'Periodo personalizado' };
        }
        default: return { desde: null, hasta: null, texto: 'Todas las fechas' };
    }
}

function alCambiarPeriodo() {
    const personalizado = document.getElementById('f-periodo').value === 'personalizado';
    document.getElementById('caja-fechas').classList.toggle('oculto', !personalizado);
    if (personalizado && !document.getElementById('f-desde').value) {
        const hoy = new Date();
        const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        document.getElementById('f-desde').value = iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
        document.getElementById('f-hasta').value = iso(hoy);
    }
    aplicarFiltros();
}

function limpiarFiltros() {
    document.getElementById('f-periodo').value = 'mes';
    ['f-persona', 'f-area', 'f-estado', 'f-buscar'].forEach(id => document.getElementById(id).value = '');
    alCambiarPeriodo();
}

function dentroDeRango(fecha, rango) {
    if (!fecha) return !rango.desde && !rango.hasta;
    if (rango.desde && fecha < rango.desde) return false;
    if (rango.hasta && fecha > rango.hasta) return false;
    return true;
}

// Filtros que NO dependen de la fecha ni del estado (persona, area, busqueda)
function pasaFiltrosBase(x) {
    const persona = document.getElementById('f-persona').value;
    const area = document.getElementById('f-area').value;
    const buscar = eliminarTildesYMayusculas(document.getElementById('f-buscar').value.trim());
    if (persona && x.persona !== persona) return false;
    if (area && (PERSONAS[x.persona] ? PERSONAS[x.persona].area : x.r.area) !== area) return false;
    if (buscar && !x.textoBusqueda.includes(buscar)) return false;
    return true;
}

function aplicarFiltros() {
    const rango = rangoDelPeriodo();
    RANGO_ACTUAL = rango;
    const estado = document.getElementById('f-estado').value;
    const base = REGISTROS.filter(pasaFiltrosBase);
    FILTRADOS = base.filter(x => dentroDeRango(x.fecha, rango) && coincideEstado(x, estado))
        .sort((a, b) => (b.fecha || 0) - (a.fecha || 0) || String(b.folio).localeCompare(String(a.folio)));
    LIMITE_MOVIMIENTOS = 200;

    const desc = rango.desde || rango.hasta
        ? `${rango.texto}: ${formatoFechaCorta(rango.desde) || 'inicio'} al ${formatoFechaCorta(rango.hasta) || 'hoy'}`
        : rango.texto;
    document.getElementById('texto-periodo').innerText =
        `${desc}. "Pendientes de pago", "Por comprobar" y "Atrasadas de pago" cuentan todas las fechas. Plazo para comprobar: ${obtenerPlazoComprobacion()} días naturales desde el pago.`;

    dibujarIndicadores(base);
    dibujarGrafica(base, rango);
    dibujarGastosDelDia(base);
    dibujarAreas();
    calcularBloqueados(REGISTROS); // con todas las solicitudes, sin filtros
    dibujarPersonas(base);
    dibujarAtrasadas(base);
    dibujarMovimientos();
    dibujarAreaPago(base);
    dibujarAreaComprobacion(base);
    dibujarCombustibleTag();
}

// Estados que cuentan como "por comprobar" (pagadas, dentro del plazo)
function porComprobar(x) { return ['PENDIENTE', 'REVISION', 'DEVUELTA'].includes(x.est.estado) && !x.est.vencida; }
function atrasada(x) { return !!x.est.vencida; }
function activa(x) { return x.est.estado !== 'CANCELADA'; }
function coincideEstado(x, estado) {
    if (!estado) return true;
    if (estado === 'ATRASADA') return atrasada(x);
    return x.est.estado === estado;
}

// ---------------------------------------------------------------- Indicadores
// Las solicitudes canceladas no suman en ningun total
function sumar(lista) { return lista.reduce((t, x) => t + (activa(x) ? x.monto : 0), 0); }
function esHoy(x) { return x.fecha && diasEntre(x.fecha, new Date()) === 0; }
function plural(n, palabra) { return `${n} ${palabra}${n === 1 ? '' : 's'}`; }

function dibujarIndicadores(base) {
    const hoy = base.filter(x => esHoy(x) && activa(x));
    const porPagar = base.filter(x => x.est.estado === 'PAGO_PENDIENTE');
    const pend = base.filter(porComprobar);
    const atr = base.filter(atrasada);
    const vigentes = FILTRADOS.filter(activa);
    document.getElementById('kpi-total').innerText = formatoMoneda(sumar(vigentes));
    document.getElementById('kpi-total-det').innerText = plural(vigentes.length, 'solicitud').replace('solicituds', 'solicitudes') +
        (vigentes.length ? ` · promedio ${formatoMoneda(sumar(vigentes) / vigentes.length)}` : '');
    document.getElementById('kpi-pago').innerText = porPagar.length;
    document.getElementById('kpi-pago-det').innerText = formatoMoneda(sumar(porPagar)) + ' por pagar';
    document.getElementById('kpi-hoy').innerText = formatoMoneda(sumar(hoy));
    document.getElementById('kpi-hoy-det').innerText = 'Hoy · ' + plural(hoy.length, 'solicitud').replace('solicituds', 'solicitudes');
    document.getElementById('kpi-pend').innerText = pend.length;
    document.getElementById('kpi-pend-det').innerText = formatoMoneda(sumar(pend)) + ' por comprobar';
    document.getElementById('kpi-atr').innerText = atr.length;
    document.getElementById('kpi-atr-det').innerText = atr.length ? formatoMoneda(sumar(atr)) + ' pagadas sin comprobar a tiempo' : 'Todo al corriente';
}

// ---------------------------------------------------------------- Grafica de gastos por dia
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function numeroRedondo(max) {
    if (max <= 0) return 1000;
    const p = Math.pow(10, Math.floor(Math.log10(max)));
    for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= max) return m * p;
    return 10 * p;
}

function montoCorto(v) {
    if (v >= 1e6) return '$' + (v / 1e6).toLocaleString('es-MX', { maximumFractionDigits: 1 }) + ' M';
    if (v >= 1e3) return '$' + (v / 1e3).toLocaleString('es-MX', { maximumFractionDigits: 1 }) + ' mil';
    return '$' + v.toLocaleString('es-MX', { maximumFractionDigits: 0 });
}

function dibujarGrafica(base, rango) {
    const cont = document.getElementById('grafica');
    const conFecha = base.filter(x => x.fecha && activa(x) && coincideEstado(x, document.getElementById('f-estado').value));
    const hoy = inicioDelDia(new Date());
    let hasta = rango.hasta || (conFecha.length ? new Date(Math.max(...conFecha.map(x => x.fecha))) : hoy);
    let desde = rango.desde || (conFecha.length ? new Date(Math.min(...conFecha.map(x => x.fecha))) : hoy);
    if (hasta > hoy && rango.hasta && rango.hasta >= hoy) hasta = hoy;
    // Para periodos muy cortos se muestran los ultimos 14 dias como referencia
    if (diasEntre(desde, hasta) < 13) desde = new Date(hasta.getFullYear(), hasta.getMonth(), hasta.getDate() - 13);
    const porMes = diasEntre(desde, hasta) > 62;

    // Agrupar
    const grupos = [];
    const indice = {};
    if (porMes) {
        let d = new Date(desde.getFullYear(), desde.getMonth(), 1);
        while (d <= hasta) {
            const k = `${d.getFullYear()}-${d.getMonth()}`;
            indice[k] = grupos.length;
            grupos.push({ etiqueta: `${MESES[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`, titulo: `${MESES[d.getMonth()]} ${d.getFullYear()}`, monto: 0, n: 0 });
            d = new Date(d.getFullYear(), d.getMonth() + 1, 1);
        }
    } else {
        let d = new Date(desde);
        while (d <= hasta) {
            const k = d.toDateString();
            indice[k] = grupos.length;
            grupos.push({ etiqueta: `${d.getDate()} ${MESES[d.getMonth()]}`, titulo: formatoFechaCorta(d), monto: 0, n: 0, esHoy: diasEntre(d, hoy) === 0 });
            d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
        }
    }
    conFecha.forEach(x => {
        const k = porMes ? `${x.fecha.getFullYear()}-${x.fecha.getMonth()}` : x.fecha.toDateString();
        if (indice[k] === undefined) return;
        grupos[indice[k]].monto += x.monto; // (las canceladas ya se quitaron arriba)
        grupos[indice[k]].n += 1;
    });
    document.getElementById('titulo-grafica').innerText = porMes ? 'Gastos por mes' : 'Gastos por día';

    const ancho = Math.max(cont.clientWidth - 20, 300), alto = 240;
    const m = { izq: 62, der: 8, arr: 12, aba: 26 };
    const w = ancho - m.izq - m.der, h = alto - m.arr - m.aba;
    const maxV = numeroRedondo(Math.max(...grupos.map(g => g.monto), 0));
    const y = v => m.arr + h - (v / maxV) * h;
    const banda = w / grupos.length;
    const anchoBarra = Math.max(2, Math.min(28, banda - 2)); // 2px de separacion minima
    const cadaCuanto = Math.ceil(grupos.length / Math.max(1, Math.floor(w / 58)));

    let svg = `<svg viewBox="0 0 ${ancho} ${alto}" role="img" aria-label="${porMes ? 'Gastos por mes' : 'Gastos por día'}">`;
    svg += '<g class="rejilla eje">';
    for (let i = 0; i <= 4; i++) {
        const v = maxV * i / 4, yy = y(v);
        if (i > 0) svg += `<line x1="${m.izq}" x2="${m.izq + w}" y1="${yy}" y2="${yy}"></line>`;
        svg += `<text x="${m.izq - 6}" y="${yy + 3}" text-anchor="end">${montoCorto(v)}</text>`;
    }
    svg += '</g>';
    grupos.forEach((g, i) => {
        const cx = m.izq + banda * i + banda / 2;
        const x0 = cx - anchoBarra / 2;
        const altoBarra = g.monto > 0 ? Math.max(2, m.arr + h - y(g.monto)) : 0;
        const top = m.arr + h - altoBarra;
        const r = Math.min(4, anchoBarra / 2, altoBarra);
        svg += `<g class="columna" data-i="${i}">`;
        svg += `<rect class="zona" x="${m.izq + banda * i}" y="${m.arr}" width="${banda}" height="${h}"></rect>`;
        if (altoBarra > 0) {
            // Barra con las esquinas superiores redondeadas (4px), pegada a la base
            svg += `<path class="barra" d="M${x0},${m.arr + h} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + anchoBarra - r} Q${x0 + anchoBarra},${top} ${x0 + anchoBarra},${top + r} V${m.arr + h} Z"></path>`;
        }
        svg += '</g>';
        if (i % cadaCuanto === 0 || g.esHoy) {
            svg += `<text class="eje" x="${cx}" y="${alto - 8}" text-anchor="middle" style="font-size:10px;fill:${g.esHoy ? '#111827' : '#6b7280'};font-weight:${g.esHoy ? 'bold' : 'normal'}">${g.esHoy ? 'Hoy' : g.etiqueta}</text>`;
        }
    });
    svg += `<line class="base" x1="${m.izq}" x2="${m.izq + w}" y1="${m.arr + h}" y2="${m.arr + h}"></line>`;
    if (!conFecha.length) svg += `<text class="sin-datos" x="${m.izq + w / 2}" y="${m.arr + h / 2}" text-anchor="middle">Sin solicitudes en este periodo</text>`;
    svg += '</svg>';
    cont.innerHTML = svg;

    // Tooltip al pasar el mouse sobre cada columna
    const tip = document.getElementById('tooltip-grafica');
    cont.querySelectorAll('.columna').forEach(col => {
        const g = grupos[+col.dataset.i];
        col.addEventListener('mouseenter', () => {
            col.classList.add('activa');
            tip.innerHTML = `${g.esHoy ? 'Hoy · ' : ''}${g.titulo}<br><b>${formatoMoneda(g.monto)}</b><br>${g.n} solicitud${g.n === 1 ? '' : 'es'}`;
            tip.classList.remove('oculto');
        });
        col.addEventListener('mousemove', e => {
            tip.style.left = Math.min(e.clientX + 14, window.innerWidth - tip.offsetWidth - 8) + 'px';
            tip.style.top = (e.clientY - tip.offsetHeight - 10) + 'px';
        });
        col.addEventListener('mouseleave', () => { col.classList.remove('activa'); tip.classList.add('oculto'); });
    });
}

// ---------------------------------------------------------------- Gastos del dia
function nombrePersona(x) {
    return PERSONAS[x.persona] ? PERSONAS[x.persona].nombre : (x.r.solicitante || '');
}

function botonVer(folio) {
    return `<button class="mini-boton" data-folio="${escPanel(folio)}" onclick="verDetallePanel(this.dataset.folio)">Ver</button>`;
}

function dibujarGastosDelDia(base) {
    const hoy = base.filter(x => esHoy(x) && activa(x)).sort((a, b) => String(b.r.fechaRegistro || b.folio).localeCompare(String(a.r.fechaRegistro || a.folio)));
    document.getElementById('fecha-hoy').innerText = formatoFechaCorta(new Date());
    document.getElementById('total-hoy-nota').innerText = `${hoy.length} · ${formatoMoneda(sumar(hoy))}`;
    document.getElementById('tabla-hoy').innerHTML = hoy.map(x => `
        <tr>
            <td class="folio">${escPanel(x.folio)}</td>
            <td>${escPanel(nombrePersona(x))}</td>
            <td>${escPanel(x.r.conceptoPago)}</td>
            <td class="der">${formatoMoneda(x.monto)}</td>
            <td>${botonVer(x.folio)}</td>
        </tr>`).join('') || '<tr><td colspan="5" class="vacio">Hoy no se han registrado flujos.</td></tr>';
}

// ---------------------------------------------------------------- Totales por persona
function areaDe(x) {
    return (PERSONAS[x.persona] ? PERSONAS[x.persona].area : x.r.area) || 'SIN ÁREA';
}

function celdaAtrasadas(n, monto) {
    return n ? `<span class="atr-num">! ${n}</span> <span style="color:#6b7280;">(${formatoMoneda(monto)})</span>` : '—';
}

function celdaMontoBarra(monto, max, ancho) {
    return `<div class="monto-barra">
        <span class="barra" style="width:${max ? Math.round(ancho * monto / max) : 0}px;${monto ? '' : 'display:none;'}"></span>
        <span class="valor">${formatoMoneda(monto)}</span>
    </div>`;
}

// ---------------------------------------------------------------- Totales por area
// Compara todas las areas entre si: respeta periodo, estado y busqueda, pero no el filtro de area/persona
function dibujarAreas() {
    const buscar = eliminarTildesYMayusculas(document.getElementById('f-buscar').value.trim());
    const estado = document.getElementById('f-estado').value;
    const areaSel = document.getElementById('f-area').value;
    const todas = REGISTROS.filter(x => !buscar || x.textoBusqueda.includes(buscar));
    const enPeriodo = todas.filter(x => dentroDeRango(x.fecha, RANGO_ACTUAL) && (!estado || x.est.estado === estado));

    const areas = {};
    const fila = nombre => areas[nombre] = areas[nombre] || { area: nombre, personas: new Set(), n: 0, monto: 0, hoy: 0, pago: 0, pend: 0, atrN: 0, atrMonto: 0 };
    Object.values(PERSONAS).forEach(p => { if (p.solicita) fila(p.area || 'SIN ÁREA').personas.add(p.clave); });
    enPeriodo.filter(activa).forEach(x => { const f = fila(areaDe(x)); f.n++; f.monto += x.monto; f.personas.add(x.persona); });
    todas.forEach(x => {
        const f = fila(areaDe(x));
        if (esHoy(x) && activa(x)) f.hoy += x.monto;
        if (x.est.estado === 'PAGO_PENDIENTE') f.pago++;
        if (porComprobar(x)) f.pend++;
        if (atrasada(x)) { f.atrN++; f.atrMonto += x.monto; }
    });
    const lista = Object.values(areas).sort((a, b) => b.monto - a.monto || b.atrN - a.atrN || a.area.localeCompare(b.area));
    const total = lista.reduce((t, f) => t + f.monto, 0);
    const max = Math.max(...lista.map(f => f.monto), 0);

    document.getElementById('tabla-areas').innerHTML = lista.map(f => `
        <tr class="fila-persona ${f.area === areaSel ? 'activa' : ''}" data-area="${escPanel(f.area)}" onclick="filtrarPorArea(this.dataset.area)" title="Ver solo el área ${escPanel(f.area)}">
            <td><b>${escPanel(f.area)}</b></td>
            <td class="der">${f.personas.size}</td>
            <td class="der">${f.n}</td>
            <td class="der">${celdaMontoBarra(f.monto, max, 140)}</td>
            <td class="der">${total ? (100 * f.monto / total).toLocaleString('es-MX', { maximumFractionDigits: 1 }) + '%' : '—'}</td>
            <td class="der">${f.hoy ? formatoMoneda(f.hoy) : '—'}</td>
            <td class="der">${f.pago || '—'}</td>
            <td class="der">${f.pend || '—'}</td>
            <td class="der">${celdaAtrasadas(f.atrN, f.atrMonto)}</td>
        </tr>`).join('') || '<tr><td colspan="9" class="vacio">Sin datos.</td></tr>';

    const t = lista.reduce((a, f) => ({ n: a.n + f.n, hoy: a.hoy + f.hoy, pago: a.pago + f.pago, pend: a.pend + f.pend, atrN: a.atrN + f.atrN, atrMonto: a.atrMonto + f.atrMonto }), { n: 0, hoy: 0, pago: 0, pend: 0, atrN: 0, atrMonto: 0 });
    document.getElementById('pie-areas').innerHTML = `<tr>
        <td>TOTAL (${lista.length} áreas)</td><td></td>
        <td class="der">${t.n}</td><td class="der">${formatoMoneda(total)}</td><td class="der">${total ? '100%' : ''}</td>
        <td class="der">${formatoMoneda(t.hoy)}</td><td class="der">${t.pago}</td><td class="der">${t.pend}</td><td class="der">${t.atrN ? '! ' + t.atrN + ' (' + formatoMoneda(t.atrMonto) + ')' : '0'}</td></tr>`;
}

function filtrarPorArea(area) {
    const sel = document.getElementById('f-area');
    sel.value = sel.value === area ? '' : area;
    document.getElementById('f-persona').value = '';
    aplicarFiltros();
}

// ---------------------------------------------------------------- Totales por persona (agrupados por area)
function dibujarPersonas(base) {
    const area = document.getElementById('f-area').value;
    const personaSel = document.getElementById('f-persona').value;
    const buscar = document.getElementById('f-buscar').value.trim();
    const filas = {};
    Object.values(PERSONAS).forEach(p => {
        if (!p.solicita && !REGISTROS.some(x => x.persona === p.clave)) return;
        if (area && p.area !== area) return;
        filas[p.clave] = { p, n: 0, monto: 0, hoy: 0, pago: 0, pend: 0, atrN: 0, atrMonto: 0, ultima: null };
    });
    FILTRADOS.filter(activa).forEach(x => { const f = filas[x.persona]; if (f) { f.n++; f.monto += x.monto; } });
    base.forEach(x => {
        const f = filas[x.persona]; if (!f) return;
        if (esHoy(x) && activa(x)) f.hoy += x.monto;
        if (x.est.estado === 'PAGO_PENDIENTE') f.pago++;
        if (porComprobar(x)) f.pend++;
        if (atrasada(x)) { f.atrN++; f.atrMonto += x.monto; }
        if (x.fecha && (!f.ultima || x.fecha > f.ultima)) f.ultima = x.fecha;
    });
    let lista = Object.values(filas);
    if (buscar) lista = lista.filter(f => f.n || f.pago || f.pend || f.atrN);
    const maxMonto = Math.max(...lista.map(f => f.monto), 0);

    // Agrupar por area; areas ordenadas por monto y personas por monto dentro de cada area
    const grupos = {};
    lista.forEach(f => {
        const g = grupos[f.p.area || 'SIN ÁREA'] = grupos[f.p.area || 'SIN ÁREA'] || { area: f.p.area || 'SIN ÁREA', filas: [], n: 0, monto: 0, hoy: 0, pago: 0, pend: 0, atrN: 0, atrMonto: 0 };
        g.filas.push(f); g.n += f.n; g.monto += f.monto; g.hoy += f.hoy; g.pago += f.pago; g.pend += f.pend; g.atrN += f.atrN; g.atrMonto += f.atrMonto;
    });
    const ordenGrupos = Object.values(grupos).sort((a, b) => b.monto - a.monto || b.atrN - a.atrN || a.area.localeCompare(b.area));

    document.getElementById('tabla-personas').innerHTML = ordenGrupos.map(g => {
        g.filas.sort((a, b) => b.monto - a.monto || b.atrN - a.atrN || a.p.nombre.localeCompare(b.p.nombre));
        return `
        <tr class="fila-area" data-area="${escPanel(g.area)}" onclick="filtrarPorArea(this.dataset.area)" title="Ver solo el área ${escPanel(g.area)}">
            <td>▸ ${escPanel(g.area)} <span class="fila-area-nota">(${g.filas.length} ${g.filas.length === 1 ? 'persona' : 'personas'})</span></td>
            <td class="der">${g.n}</td>
            <td class="der">${formatoMoneda(g.monto)}</td>
            <td class="der">${g.hoy ? formatoMoneda(g.hoy) : '—'}</td>
            <td class="der">${g.pago || '—'}</td>
            <td class="der">${g.pend || '—'}</td>
            <td class="der">${g.atrN ? '! ' + g.atrN + ' (' + formatoMoneda(g.atrMonto) + ')' : '—'}</td>
            <td></td>
        </tr>` + g.filas.map(f => `
        <tr class="fila-persona ${f.p.clave === personaSel ? 'activa' : ''}" data-clave="${escPanel(f.p.clave)}" onclick="filtrarPorPersona(this.dataset.clave)" title="Ver solo a ${escPanel(f.p.nombre)}">
            <td class="sangria"><b>${escPanel(f.p.nombre)}</b>${f.p.activo === false ? ' <span style="color:#9ca3af;">(inactivo)</span>' : ''}${BLOQUEADOS[f.p.clave] ? ' <span class="etiqueta-bloqueo" title="Generador bloqueado por no comprobar">🔒 BLOQUEADO</span>' : ''}</td>
            <td class="der">${f.n}</td>
            <td class="der">${celdaMontoBarra(f.monto, maxMonto, 110)}</td>
            <td class="der">${f.hoy ? formatoMoneda(f.hoy) : '—'}</td>
            <td class="der">${f.pago || '—'}</td>
            <td class="der">${f.pend || '—'}</td>
            <td class="der">${celdaAtrasadas(f.atrN, f.atrMonto)}</td>
            <td>${f.ultima ? formatoFechaCorta(f.ultima) : '<span style="color:#9ca3af;">Sin solicitudes</span>'}</td>
        </tr>`).join('');
    }).join('') || '<tr><td colspan="8" class="vacio">No hay personas con estos filtros.</td></tr>';

    const tot = lista.reduce((t, f) => ({ n: t.n + f.n, monto: t.monto + f.monto, hoy: t.hoy + f.hoy, pago: t.pago + f.pago, pend: t.pend + f.pend, atrN: t.atrN + f.atrN }), { n: 0, monto: 0, hoy: 0, pago: 0, pend: 0, atrN: 0 });
    document.getElementById('pie-personas').innerHTML = `<tr>
        <td>TOTAL (${lista.length} personas en ${ordenGrupos.length} áreas)</td>
        <td class="der">${tot.n}</td><td class="der">${formatoMoneda(tot.monto)}</td>
        <td class="der">${formatoMoneda(tot.hoy)}</td><td class="der">${tot.pago}</td><td class="der">${tot.pend}</td><td class="der">${tot.atrN}</td><td></td></tr>`;
}

function filtrarPorPersona(clave) {
    const sel = document.getElementById('f-persona');
    sel.value = sel.value === clave ? '' : clave;
    aplicarFiltros();
}

// ---------------------------------------------------------------- Atrasadas de pago
// Boton de la accion que toca segun el estado de la solicitud
function botonAccion(x) {
    const f = escPanel(x.folio);
    switch (x.est.estado) {
        case 'PAGO_PENDIENTE': if (!puedeVer('pago')) return '';
            return `<button class="mini-boton pagar" data-folio="${f}" onclick="pagarSolicitud(this.dataset.folio)">$ Pagar</button>`;
        case 'PENDIENTE': case 'ATRASADA': case 'DEVUELTA': case 'REVISION':
            if (!puedeVer('comprobacion')) return '';
            return `<button class="mini-boton revisar" data-folio="${f}" onclick="revisarComprobacion(this.dataset.folio)">${x.est.estado === 'REVISION' ? 'Revisar' : 'Comprobación'}</button>`;
        case 'COMPROBADA': if (!puedeVer('comprobacion')) return '';
            return `<button class="mini-boton deshacer" data-folio="${f}" onclick="revisarComprobacion(this.dataset.folio)">Archivos</button>`;
        case 'RECHAZADA': if (!puedeVer('pago')) return '';
            return `<button class="mini-boton deshacer" data-folio="${f}" onclick="regresarAPendiente(this.dataset.folio)" title="Volver a ponerla pendiente de pago">Reconsiderar</button>`;
        default: return '';
    }
}

function dibujarAtrasadas(base) {
    const atr = base.filter(atrasada).sort((a, b) => b.est.diasAtraso - a.est.diasAtraso);
    document.getElementById('nota-atrasadas').innerText = `· ${atr.length} · ${formatoMoneda(sumar(atr))}`;
    document.getElementById('tabla-atrasadas').innerHTML = atr.map(x => `
        <tr>
            <td class="folio">${escPanel(x.folio)}</td>
            <td>${escPanel(x.r.fechaPago || x.r.fechaSolicitud)}</td>
            <td>${formatoFechaCorta(x.est.fechaLimite)}</td>
            <td class="der"><span class="atr-num">${x.est.diasAtraso}</span></td>
            <td>${escPanel(nombrePersona(x))}</td>
            <td>${escPanel(x.r.area)}</td>
            <td>${escPanel(x.r.conceptoPago)}</td>
            <td class="der">${formatoMoneda(x.monto)}</td>
            <td style="white-space:nowrap;">${botonVer(x.folio)}${botonAccion(x)}</td>
        </tr>`).join('') || '<tr><td colspan="9" class="vacio">✓ No hay solicitudes atrasadas de pago.</td></tr>';
}

// ---------------------------------------------------------------- Movimientos
function dibujarMovimientos() {
    const visibles = FILTRADOS.slice(0, LIMITE_MOVIMIENTOS);
    document.getElementById('nota-movimientos').innerText = `· ${FILTRADOS.length} · ${formatoMoneda(sumar(FILTRADOS))}`;
    document.getElementById('tabla-movimientos').innerHTML = visibles.map(x => `
        <tr class="${activa(x) ? '' : 'fila-cancelada'}">
            <td style="white-space:nowrap;">${escPanel(x.r.fechaSolicitud)}</td>
            <td class="folio">${escPanel(x.folio)}</td>
            <td>${escPanel(nombrePersona(x))}</td>
            <td>${escPanel(x.r.area)}</td>
            <td>${escPanel(x.r.conceptoPago)}</td>
            <td>${escPanel(x.r.tipoGasto)}</td>
            <td>${escPanel(x.r.formaPago)}</td>
            <td>${escPanel(x.r.destinatario)}</td>
            <td>${escPanel(x.r.ubicacion)}</td>
            <td class="der"><b>${formatoMoneda(x.monto)}</b></td>
            <td>${etiquetaEstado(x.est)}</td>
            <td style="white-space:nowrap;">${botonVer(x.folio)}${botonAccion(x)}</td>
        </tr>`).join('') || '<tr><td colspan="12" class="vacio">No hay movimientos con estos filtros.</td></tr>';
    document.getElementById('caja-mas').innerHTML = FILTRADOS.length > LIMITE_MOVIMIENTOS
        ? `<button class="boton boton-sec" onclick="LIMITE_MOVIMIENTOS += 200; dibujarMovimientos();">Ver más (${FILTRADOS.length - LIMITE_MOVIMIENTOS} restantes)</button>` : '';
}

function verDetallePanel(folio) {
    verDetalleSolicitud(folio, MAPA_FOLIOS[folio]);
}

// ---------------------------------------------------------------- Plazo
async function guardarPlazo() {
    const dias = parseInt(document.getElementById('dias-plazo').value, 10);
    if (!(dias >= 1 && dias <= 365)) { alert('Escribe un plazo entre 1 y 365 días.'); return; }
    try {
        await guardarPlazoComprobacion(dias);
        REGISTROS.forEach(x => x.est = estadoSolicitud(x.r, dias));
        aplicarFiltros();
        alert(`Plazo guardado: ${dias} días. Aplica para todos los usuarios.`);
    } catch (e) {
        console.error(e);
        alert('No se pudo guardar el plazo: ' + e.message);
    }
}

// ---------------------------------------------------------------- Exportar
function exportarMovimientosCSV() {
    const enc = ['FECHA', 'FOLIO', 'PERSONA', 'AREA', 'CONCEPTO', 'CLAVE', 'TIPO DE GASTO', 'FORMA DE PAGO', 'DESTINATARIO',
        'UBICACION', 'PROYECTO', 'MONTO', 'ESTADO', 'FECHA DE PAGO', 'REFERENCIA DE PAGO', 'MOTIVO DE RECHAZO', 'ARCHIVOS',
        'DIAS DE ATRASO', 'FECHA COMPROBACION', 'COMENTARIO FINANZAS'];
    const celda = v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    const filas = FILTRADOS.map(x => [x.r.fechaSolicitud, x.folio, nombrePersona(x), x.r.area, x.r.conceptoPago, x.r.claveCatalogo,
        x.r.tipoGasto, x.r.formaPago, x.r.destinatario, x.r.ubicacion, x.r.proyecto, x.monto.toFixed(2), textoEstado(x.est.estado),
        x.r.fechaPago || '', x.r.referenciaPago || '', x.r.motivoRechazo || '', listaArchivos(x.r).length || '',
        x.est.diasAtraso || '', x.r.fechaComprobacion || '', x.r.comentarioFinanzas || ''].map(celda).join(','));
    const csv = '﻿' + [enc.map(celda).join(','), ...filas].join('\r\n');
    const enlace = document.createElement('a');
    enlace.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    enlace.download = `Movimientos_${fechaHoyMX().replace(/\//g, '-')}.csv`;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
}

// ---------------------------------------------------------------- Pestanas
const PESTANAS_PANEL = ['resumen', 'pago', 'comprobacion', 'combustible'];
let PESTANA_ACTUAL = 'resumen';
let SECCIONES_PERMITIDAS = PESTANAS_PANEL.slice(); // las que puede ver el usuario actual
let USUARIOS_PANEL = [];                            // usuarios completos (para el editor de accesos)

function puedeVer(seccion) { return SECCIONES_PERMITIDAS.includes(seccion); }
function esSistemas() { return ((obtenerSesion() || {}).accesos || []).includes('usuarios'); }

// Oculta las pestanas que no le tocan y, si estaba en una de ellas, lo manda a la primera permitida
function aplicarSeccionesPermitidas(secciones) {
    SECCIONES_PERMITIDAS = secciones.length ? secciones : [];
    document.querySelectorAll('.pestanas-panel button').forEach(b => b.classList.toggle('oculto', !puedeVer(b.dataset.pestana)));
    document.querySelectorAll('[data-ir]').forEach(c => c.classList.toggle('indicador-clic', puedeVer(c.dataset.ir)));
    document.getElementById('boton-accesos-panel').classList.toggle('oculto', !esSistemas());
    const sin = document.getElementById('sin-secciones');
    sin.classList.toggle('oculto', SECCIONES_PERMITIDAS.length > 0);
    if (!SECCIONES_PERMITIDAS.length) {
        document.querySelectorAll('[data-vista]').forEach(v => v.classList.add('oculto'));
        return;
    }
    if (!puedeVer(PESTANA_ACTUAL)) mostrarPestana(SECCIONES_PERMITIDAS[0], false);
}

function clavePestana() { return 'pibe_panel_pestana_' + ((obtenerSesion() || {}).usuario || ''); }

function mostrarPestana(nombre, guardar) {
    if (!PESTANAS_PANEL.includes(nombre)) nombre = 'resumen';
    if (!puedeVer(nombre)) nombre = SECCIONES_PERMITIDAS[0];
    if (!nombre) return;
    PESTANA_ACTUAL = nombre;
    document.querySelectorAll('[data-vista]').forEach(v => v.classList.toggle('oculto', v.dataset.vista !== nombre));
    document.querySelectorAll('.pestanas-panel button').forEach(b => {
        const activa = b.dataset.pestana === nombre;
        b.classList.toggle('activa', activa);
        b.setAttribute('aria-selected', activa ? 'true' : 'false');
    });
    if (guardar !== false) {
        try { localStorage.setItem(clavePestana(), nombre); } catch (e) { /* sin almacenamiento */ }
        history.replaceState(null, '', '#' + nombre);
    }
    if (nombre === 'resumen' && REGISTROS.length) dibujarGrafica(REGISTROS.filter(pasaFiltrosBase), RANGO_ACTUAL);
}

function iniciarPestanas() {
    document.querySelectorAll('.pestanas-panel button').forEach(b => b.onclick = () => mostrarPestana(b.dataset.pestana));
    document.querySelectorAll('[data-ir]').forEach(c => c.onclick = () => { if (puedeVer(c.dataset.ir)) mostrarPestana(c.dataset.ir); });
    aplicarSeccionesPermitidas(seccionesPanelDe(obtenerSesion()));
    let inicial = location.hash.replace('#', '');
    if (!PESTANAS_PANEL.includes(inicial)) {
        try { inicial = localStorage.getItem(clavePestana()) || 'resumen'; } catch (e) { inicial = 'resumen'; }
    }
    mostrarPestana(inicial, false);
    window.addEventListener('hashchange', () => {
        const h = location.hash.replace('#', '');
        if (PESTANAS_PANEL.includes(h) && h !== PESTANA_ACTUAL && puedeVer(h)) mostrarPestana(h);
    });
}

function filaVacia(columnas, texto) { return `<tr><td colspan="${columnas}" class="vacio">${texto}</td></tr>`; }
function nota(id, lista) { document.getElementById(id).innerText = `· ${lista.filter(activa).length} · ${formatoMoneda(sumar(lista))}`; }
function fechaDe(texto) { return convertirFechaMX(texto) || new Date(0); }

// ---------------------------------------------------------------- Area de pago
function cuentaDestino(r) {
    const partes = [];
    if (r.bancoReceptor) partes.push(r.bancoReceptor);
    if (r.clabe) partes.push('CLABE ' + r.clabe);
    else if (r.cuenta) partes.push('Cta. ' + r.cuenta);
    if (r.numTarjeta) partes.push('Tarjeta ' + r.numTarjeta);
    if (r.valorDinamico && !partes.length) partes.push(r.valorDinamico);
    return partes.join(' · ');
}

function dibujarAreaPago(base) {
    // Pendientes: todas las fechas; las mas antiguas primero
    const porPagar = base.filter(x => x.est.estado === 'PAGO_PENDIENTE').sort((a, b) => (a.fecha || 0) - (b.fecha || 0) || String(a.folio).localeCompare(String(b.folio)));
    document.getElementById('cuenta-pago').innerText = porPagar.length || '';
    document.getElementById('kpi-p-pend').innerText = porPagar.length;
    document.getElementById('kpi-p-pend-det').innerText = formatoMoneda(sumar(porPagar)) + ' por pagar';
    nota('nota-por-pagar', porPagar);
    document.getElementById('tabla-por-pagar').innerHTML = porPagar.map(x => {
        const espera = x.est.diasTranscurridos;
        return `<tr>
            <td style="white-space:nowrap;">${escPanel(x.r.fechaSolicitud)}</td>
            <td class="folio">${escPanel(x.folio)}${x.r.fechaReenvio ? '<br><span class="texto-chico">reenviada ' + escPanel(x.r.fechaReenvio) + '</span>' : ''}</td>
            <td>${escPanel(nombrePersona(x))}</td>
            <td>${escPanel(x.r.area)}</td>
            <td>${escPanel(x.r.conceptoPago)}</td>
            <td>${escPanel(x.r.formaPago)}</td>
            <td><b>${escPanel(x.r.destinatario)}</b><br><span class="texto-chico">${escPanel(cuentaDestino(x.r))}</span></td>
            <td class="der ${espera > 3 ? 'espera-larga' : ''}">${espera === 0 ? 'Hoy' : espera + ' d'}</td>
            <td class="der"><b>${formatoMoneda(x.monto)}</b></td>
            <td style="white-space:nowrap;">${botonVer(x.folio)}
                <button class="mini-boton pagar" data-folio="${escPanel(x.folio)}" onclick="pagarSolicitud(this.dataset.folio)">$ Pagar</button>
                <button class="mini-boton rechazar" data-folio="${escPanel(x.folio)}" onclick="rechazarSolicitud(this.dataset.folio)">✕ Rechazar</button>
            </td>
        </tr>`;
    }).join('') || filaVacia(10, '✓ No hay solicitudes pendientes de pago.');

    // Pagadas y rechazadas: por fecha de pago / rechazo dentro del periodo
    const fechaMov = x => x.est.pago === 'PAGADA' ? x.r.fechaPago : (x.r.fechaRechazo || x.r.fechaCancelacion);
    const movidas = base.filter(x => ['PAGADA', 'RECHAZADA', 'CANCELADA'].includes(x.est.pago) && dentroDeRango(convertirFechaMX(fechaMov(x)) || x.fecha, RANGO_ACTUAL))
        .sort((a, b) => fechaDe(fechaMov(b)) - fechaDe(fechaMov(a)) || String(b.folio).localeCompare(String(a.folio)));
    const pagadas = movidas.filter(x => x.est.pago === 'PAGADA');
    const rechazadas = movidas.filter(x => x.est.pago !== 'PAGADA');
    document.getElementById('kpi-p-pag').innerText = formatoMoneda(sumar(pagadas));
    document.getElementById('kpi-p-pag-det').innerText = plural(pagadas.length, 'solicitud').replace('solicituds', 'solicitudes');
    document.getElementById('kpi-p-rech').innerText = rechazadas.length;
    document.getElementById('kpi-p-rech-det').innerText = formatoMoneda(rechazadas.reduce((t, x) => t + x.monto, 0));
    document.getElementById('nota-pagadas').innerText = `· ${pagadas.length} pagadas (${formatoMoneda(sumar(pagadas))}) · ${rechazadas.length} rechazadas`;
    document.getElementById('tabla-pagadas').innerHTML = movidas.map(x => {
        const pagada = x.est.pago === 'PAGADA';
        const detalle = pagada ? (x.r.referenciaPago || '') : (x.r.motivoRechazo || '');
        const puedeDeshacer = (pagada && !x.r.statusComprobacion) || x.est.pago === 'RECHAZADA';
        return `<tr class="${activa(x) ? '' : 'fila-cancelada'}">
            <td style="white-space:nowrap;">${escPanel(fechaMov(x) || '')}</td>
            <td class="folio">${escPanel(x.folio)}</td>
            <td>${escPanel(nombrePersona(x))}</td>
            <td>${escPanel(x.r.area)}</td>
            <td>${escPanel(x.r.conceptoPago)}</td>
            <td class="der">${formatoMoneda(x.monto)}</td>
            <td>${etiquetaEstado(x.est)}</td>
            <td class="${pagada ? '' : 'comentario-celda'}">${escPanel(detalle)}</td>
            <td>${escPanel(pagada ? x.r.pagadoPor : x.r.rechazadoPor)}</td>
            <td style="white-space:nowrap;">${botonVer(x.folio)}${puedeDeshacer
                ? `<button class="mini-boton deshacer" data-folio="${escPanel(x.folio)}" onclick="regresarAPendiente(this.dataset.folio)" title="Regresarla a pendiente de pago">↶ Deshacer</button>` : ''}</td>
        </tr>`;
    }).join('') || filaVacia(10, 'Sin pagos ni rechazos en este periodo.');
}

// ---------------------------------------------------------------- Area de comprobacion
function comentarioSolicitante(r) {
    const envio = ultimoComentario(r, ['COMPROBACION_ENVIADA']);
    return envio ? envio.texto : '';
}

// Personas con el generador bloqueado (todas las fechas)
let BLOQUEADOS = {};
function calcularBloqueados(base) {
    const porPersona = {};
    base.forEach(x => (porPersona[x.persona] = porPersona[x.persona] || []).push(x.r));
    BLOQUEADOS = {};
    Object.entries(porPersona).forEach(([clave, regs]) => {
        const b = revisarBloqueo(regs);
        if (b.bloqueado) BLOQUEADOS[clave] = b;
    });
}

function dibujarAreaComprobacion(base) {
    // Se calcula con todas las solicitudes; aqui solo se respeta el filtro de area y persona
    const fArea = document.getElementById('f-area').value, fPersona = document.getElementById('f-persona').value;
    const bloqueados = Object.entries(BLOQUEADOS).map(([clave, b]) => ({ clave, b, p: PERSONAS[clave] || { nombre: clave, area: '' } }))
        .filter(x => (!fArea || x.p.area === fArea) && (!fPersona || x.clave === fPersona))
        .sort((a, b) => a.b.fechaLimite - b.b.fechaLimite);
    document.getElementById('nota-bloqueados').innerText = `· ${bloqueados.length}`;
    document.getElementById('tabla-bloqueados').innerHTML = bloqueados.map(({ clave, b, p }) => `
        <tr class="fila-persona" data-clave="${escPanel(clave)}" onclick="filtrarPorPersona(this.dataset.clave)" title="Ver solo a ${escPanel(p.nombre)}">
            <td><b>${escPanel(p.nombre)}</b></td>
            <td>${escPanel(p.area)}</td>
            <td class="der"><span class="atr-num">${b.pendientes.length}</span></td>
            <td class="der">${formatoMoneda(b.pendientes.reduce((t, x) => t + montoDe(x.r), 0))}</td>
            <td>${formatoFechaCorta(b.fechaBloqueo)}</td>
            <td><b>${formatoFechaCorta(b.fechaLimite)}</b></td>
            <td>${b.graciaVencida ? '<span class="etiqueta-bloqueo">PLAZO VENCIDO</span>' : `${b.diasRestantes} día(s)`}</td>
            <td style="font-size:10.5px;">${b.pendientes.map(x => escPanel(x.r.noControlDireccion)).join(', ')}</td>
        </tr>`).join('') || filaVacia(8, `✓ Nadie tiene el generador bloqueado (se bloquea con ${REGLA_BLOQUEO.limite} solicitudes pagadas con ${REGLA_BLOQUEO.dias}+ días sin comprobar).`);

    const revisar = base.filter(x => x.est.estado === 'REVISION')
        .sort((a, b) => fechaDe(a.r.fechaEnvioComprobacion) - fechaDe(b.r.fechaEnvioComprobacion));
    const devueltas = base.filter(x => x.est.estado === 'DEVUELTA').sort((a, b) => b.est.diasAtraso - a.est.diasAtraso);
    const sin = base.filter(x => x.est.estado === 'PENDIENTE' || x.est.estado === 'ATRASADA')
        .sort((a, b) => b.est.diasAtraso - a.est.diasAtraso || (a.est.fechaLimite || 0) - (b.est.fechaLimite || 0));
    const atr = base.filter(atrasada);
    const comprobadas = base.filter(x => x.est.estado === 'COMPROBADA' && dentroDeRango(convertirFechaMX(x.r.fechaComprobacion) || x.fecha, RANGO_ACTUAL))
        .sort((a, b) => fechaDe(b.r.fechaComprobacion) - fechaDe(a.r.fechaComprobacion));

    document.getElementById('cuenta-comprobacion').innerText = revisar.length || '';
    [['kpi-c-rev', revisar], ['kpi-c-dev', devueltas], ['kpi-c-sin', sin], ['kpi-c-atr', atr]].forEach(([id, l]) => {
        document.getElementById(id).innerText = l.length;
        document.getElementById(id + '-det').innerText = formatoMoneda(sumar(l));
    });
    nota('nota-revisar', revisar);
    nota('nota-devueltas', devueltas);
    nota('nota-sin-comprobar', sin);
    nota('nota-comprobadas', comprobadas);

    const botonRevisar = (x, texto) => `<button class="mini-boton revisar" data-folio="${escPanel(x.folio)}" onclick="revisarComprobacion(this.dataset.folio)">${texto}</button>`;
    document.getElementById('tabla-revisar').innerHTML = revisar.map(x => `
        <tr>
            <td style="white-space:nowrap;">${escPanel(x.r.fechaEnvioComprobacion || '')}</td>
            <td class="folio">${escPanel(x.folio)}</td>
            <td>${escPanel(nombrePersona(x))}</td>
            <td>${escPanel(x.r.area)}</td>
            <td>${escPanel(x.r.conceptoPago)}</td>
            <td class="der">${formatoMoneda(x.monto)}</td>
            <td class="der">${listaArchivos(x.r).length}</td>
            <td style="max-width:260px;">${escPanel(comentarioSolicitante(x.r))}</td>
            <td style="white-space:nowrap;">${botonRevisar(x, '🔍 Revisar')}</td>
        </tr>`).join('') || filaVacia(9, '✓ No hay comprobaciones por revisar.');

    document.getElementById('tabla-devueltas').innerHTML = devueltas.map(x => `
        <tr>
            <td style="white-space:nowrap;">${escPanel(x.r.fechaDevolucion || '')}</td>
            <td class="folio">${escPanel(x.folio)}</td>
            <td>${escPanel(nombrePersona(x))}</td>
            <td>${escPanel(x.r.area)}</td>
            <td class="der">${formatoMoneda(x.monto)}</td>
            <td class="comentario-celda">${escPanel(x.r.comentarioFinanzas || '')}</td>
            <td class="der">${x.est.diasAtraso ? `<span class="atr-num">${x.est.diasAtraso} d</span>` : '—'}</td>
            <td style="white-space:nowrap;">${botonVer(x.folio)}${botonRevisar(x, 'Archivos')}</td>
        </tr>`).join('') || filaVacia(8, 'No hay comprobaciones devueltas.');

    document.getElementById('tabla-sin-comprobar').innerHTML = sin.map(x => `
        <tr>
            <td style="white-space:nowrap;">${escPanel(x.r.fechaPago || '')}</td>
            <td style="white-space:nowrap;">${formatoFechaCorta(x.est.fechaLimite)}</td>
            <td class="folio">${escPanel(x.folio)}</td>
            <td>${escPanel(nombrePersona(x))}</td>
            <td>${escPanel(x.r.area)}</td>
            <td>${escPanel(x.r.conceptoPago)}</td>
            <td class="der">${formatoMoneda(x.monto)}</td>
            <td>${etiquetaEstado(x.est)}</td>
            <td style="white-space:nowrap;">${botonVer(x.folio)}${botonRevisar(x, 'Comprobación')}</td>
        </tr>`).join('') || filaVacia(9, '✓ Todas las solicitudes pagadas tienen comprobación.');

    document.getElementById('tabla-comprobadas').innerHTML = comprobadas.map(x => `
        <tr>
            <td style="white-space:nowrap;">${escPanel(x.r.fechaComprobacion || '')}</td>
            <td class="folio">${escPanel(x.folio)}</td>
            <td>${escPanel(nombrePersona(x))}</td>
            <td>${escPanel(x.r.area)}</td>
            <td>${escPanel(x.r.conceptoPago)}</td>
            <td class="der">${formatoMoneda(x.monto)}</td>
            <td class="der">${listaArchivos(x.r).length || '—'}</td>
            <td class="der">${x.est.diasAtraso || '—'}</td>
            <td style="white-space:nowrap;">${botonVer(x.folio)}${botonRevisar(x, 'Archivos')}</td>
        </tr>`).join('') || filaVacia(9, 'Sin comprobaciones aprobadas en este periodo.');
}

// ---------------------------------------------------------------- Combustible y TAG
// Combustible: concepto COMBUSTIBLE o forma de pago "CARGA DE TARJETA DE COMBUSTIBLE"
// TAG: concepto CASETAS, PEAJES Y TAGS o forma de pago "CARGA DE TAG"
function tipoFlujo(r) {
    const c = eliminarTildesYMayusculas(r.conceptoPago), f = eliminarTildesYMayusculas(r.formaPago);
    if (c.includes('COMBUSTIBLE')) return 'COMBUSTIBLE';
    if (c.includes('TAG') || c.includes('CASETA') || c.includes('PEAJE')) return 'TAG';
    if (f.includes('COMBUSTIBLE')) return 'COMBUSTIBLE';
    if (f.includes('TAG')) return 'TAG';
    return '';
}

function filaFlujo(x, conArea) {
    const dato = tipoFlujo(x.r) === 'TAG'
        ? [x.r.valorDinamico, x.r.proveedorTag].filter(Boolean).join(' · ')
        : (x.r.valorDinamico || x.r.numTarjeta || '');
    return `<tr class="${activa(x) ? '' : 'fila-cancelada'}">
        <td style="white-space:nowrap;">${escPanel(x.r.fechaSolicitud)}</td>
        <td class="folio">${escPanel(x.folio)}${x.r.consolidadaEn ? `<br><span class="texto-chico">⛽ cargada en ${escPanel(x.r.consolidadaEn)}</span>` : ''}</td>
        <td>${escPanel(nombrePersona(x))}</td>
        ${conArea ? `<td>${escPanel(areaDe(x))}</td>` : ''}
        <td>${escPanel(x.r.ubicacion)}</td>
        <td>${escPanel(x.r.formaPago)}</td>
        <td>${escPanel(dato)}</td>
        ${conArea ? '' : `<td>${escPanel(x.r.destinatario)}</td>`}
        <td class="der"><b>${formatoMoneda(x.monto)}</b></td>
        <td>${etiquetaEstado(x.est)}</td>
        <td style="white-space:nowrap;">${botonVer(x.folio)}${botonAccion(x)}</td>
    </tr>`;
}

function dibujarCombustibleTag() {
    const comb = FILTRADOS.filter(x => tipoFlujo(x.r) === 'COMBUSTIBLE');
    const tag = FILTRADOS.filter(x => tipoFlujo(x.r) === 'TAG');
    const combOp = comb.filter(x => eliminarTildesYMayusculas(areaDe(x)) === 'OPERACIONES');
    const cuenta = l => plural(l.filter(activa).length, 'solicitud').replace('solicituds', 'solicitudes');
    const total = sumar(FILTRADOS);
    const pct = v => total ? ` · ${(100 * v / total).toLocaleString('es-MX', { maximumFractionDigits: 1 })}% del total` : '';
    document.getElementById('kpi-comb').innerText = formatoMoneda(sumar(comb));
    document.getElementById('kpi-comb-det').innerText = cuenta(comb) + pct(sumar(comb));
    document.getElementById('kpi-tag').innerText = formatoMoneda(sumar(tag));
    document.getElementById('kpi-tag-det').innerText = cuenta(tag) + pct(sumar(tag));
    document.getElementById('kpi-comb-op').innerText = formatoMoneda(sumar(combOp));
    document.getElementById('kpi-comb-op-det').innerText = cuenta(combOp) + (sumar(comb) ? ` · ${(100 * sumar(combOp) / sumar(comb)).toLocaleString('es-MX', { maximumFractionDigits: 1 })}% del combustible` : '');

    // Por area
    const areas = {};
    const fila = a => areas[a] = areas[a] || { area: a, nC: 0, mC: 0, nT: 0, mT: 0 };
    comb.filter(activa).forEach(x => { const f = fila(areaDe(x)); f.nC++; f.mC += x.monto; });
    tag.filter(activa).forEach(x => { const f = fila(areaDe(x)); f.nT++; f.mT += x.monto; });
    const lista = Object.values(areas).sort((a, b) => (b.mC + b.mT) - (a.mC + a.mT));
    const maxC = Math.max(0, ...lista.map(f => f.mC)), maxT = Math.max(0, ...lista.map(f => f.mT));
    document.getElementById('tabla-ct-areas').innerHTML = lista.map(f => `
        <tr class="fila-persona" data-area="${escPanel(f.area)}" onclick="filtrarPorArea(this.dataset.area)" title="Ver solo el área ${escPanel(f.area)}">
            <td><b>${escPanel(f.area)}</b></td>
            <td class="der">${f.nC || '—'}</td>
            <td class="der">${celdaMontoBarra(f.mC, maxC, 120)}</td>
            <td class="der">${f.nT || '—'}</td>
            <td class="der">${celdaMontoBarra(f.mT, maxT, 120)}</td>
            <td class="der"><b>${formatoMoneda(f.mC + f.mT)}</b></td>
        </tr>`).join('') || filaVacia(6, 'Sin solicitudes de combustible ni de TAG en este periodo.');
    const t = lista.reduce((a, f) => ({ nC: a.nC + f.nC, mC: a.mC + f.mC, nT: a.nT + f.nT, mT: a.mT + f.mT }), { nC: 0, mC: 0, nT: 0, mT: 0 });
    document.getElementById('pie-ct-areas').innerHTML = `<tr><td>TOTAL</td><td class="der">${t.nC}</td><td class="der">${formatoMoneda(t.mC)}</td>
        <td class="der">${t.nT}</td><td class="der">${formatoMoneda(t.mT)}</td><td class="der">${formatoMoneda(t.mC + t.mT)}</td></tr>`;

    // Combustible de Operaciones, con subtotales por ubicacion
    nota('nota-comb-op', combOp);
    const plazas = {};
    combOp.filter(activa).forEach(x => { const k = x.r.ubicacion || 'SIN UBICACIÓN'; plazas[k] = plazas[k] || { n: 0, m: 0 }; plazas[k].n++; plazas[k].m += x.monto; });
    document.getElementById('plazas-comb-op').innerHTML = Object.entries(plazas).sort((a, b) => b[1].m - a[1].m)
        .map(([k, v]) => `<span class="plaza">${escPanel(k)}: <b>${formatoMoneda(v.m)}</b> (${v.n})</span>`).join('');
    document.getElementById('tabla-comb-op').innerHTML = combOp.map(x => filaFlujo(x, false)).join('') ||
        filaVacia(10, 'Operaciones no tiene solicitudes de combustible en este periodo.');

    nota('nota-comb', comb);
    document.getElementById('tabla-comb').innerHTML = comb.map(x => filaFlujo(x, true)).join('') || filaVacia(10, 'Sin solicitudes de combustible en este periodo.');
    nota('nota-tag', tag);
    document.getElementById('tabla-tag').innerHTML = tag.map(x => filaFlujo(x, true)).join('') || filaVacia(10, 'Sin solicitudes de TAG en este periodo.');
}

// ---------------------------------------------------------------- Acciones de Finanzas
function registroDe(folio) { return REGISTROS.find(x => x.folio === folio); }

function requiereFirebase() {
    if (obtenerBaseDatos() && ORIGEN_DATOS === 'firebase') return true;
    alert('Para pagar, rechazar o revisar comprobaciones se necesita conexión con Firebase.');
    return false;
}

// Pone la version nueva de la solicitud en el panel y vuelve a dibujar todo
function aplicarRegistroNuevo(reg) {
    const x = registroDe(reg.noControlDireccion);
    if (!x) return;
    x.r = reg;
    x.est = estadoSolicitud(reg, obtenerPlazoComprobacion());
    MAPA_FOLIOS[x.folio] = reg;
    aplicarFiltros();
}

function resumenSolicitud(x) {
    return `<b>${escPanel(x.folio)}</b> · ${escPanel(nombrePersona(x))} (${escPanel(x.r.area)})<br>
        ${escPanel(x.r.conceptoPago)} · ${escPanel(x.r.destinatario)}<br>
        <span style="font-size:18px;font-weight:bold;">${formatoMoneda(x.monto)}</span> · ${escPanel(x.r.formaPago)}
        ${cuentaDestino(x.r) ? '<br><span style="color:#4b5563;">' + escPanel(cuentaDestino(x.r)) + '</span>' : ''}`;
}

function fechaISOHoy() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function pagarSolicitud(folio) {
    if (!puedeVer('pago')) return;
    const x = registroDe(folio);
    if (!x || !requiereFirebase()) return;
    const reg = await pedirDatos({
        titulo: 'Autorizar pago',
        tono: 'verde',
        mensaje: resumenSolicitud(x) + '<br><br>El solicitante verá <b>PAGO AUTORIZADO</b> y podrá subir sus facturas.',
        campos: [
            { id: 'fecha', etiqueta: 'Fecha de pago', tipo: 'fecha', valor: fechaISOHoy(), requerido: true },
            { id: 'referencia', etiqueta: 'Referencia o nota del pago (opcional)', tipo: 'texto', ayuda: 'Ej. SPEI 0123456, cheque 845' }
        ],
        boton: '✓ Autorizar pago',
        accion: v => {
            const [a, m, d] = v.fecha.split('-');
            return seguimiento.autorizarPago(folio, `${d}/${m}/${a}`, v.referencia);
        }
    });
    if (reg) aplicarRegistroNuevo(reg);
}

async function rechazarSolicitud(folio) {
    if (!puedeVer('pago')) return;
    const x = registroDe(folio);
    if (!x || !requiereFirebase()) return;
    const reg = await pedirDatos({
        titulo: 'Rechazar pago',
        tono: 'rojo',
        mensaje: resumenSolicitud(x) + '<br><br>El solicitante verá <b>PAGO RECHAZADO</b> con tu motivo. Podrá corregir y reenviarla a pago, o cancelarla.',
        campos: [{
            id: 'motivo', etiqueta: 'Motivo del rechazo', tipo: 'area', requerido: true, ayuda: 'Explica qué está mal para que lo pueda corregir',
            rapidos: ['La cuenta o CLABE es incorrecta', 'El monto no corresponde', 'Falta autorización del jefe directo', 'Concepto no autorizado', 'Solicitud duplicada']
        }],
        boton: '✕ Rechazar pago',
        accion: v => seguimiento.rechazarPago(folio, v.motivo)
    });
    if (reg) aplicarRegistroNuevo(reg);
}

async function regresarAPendiente(folio) {
    if (!puedeVer('pago')) return;
    const x = registroDe(folio);
    if (!x || !requiereFirebase()) return;
    const reg = await pedirDatos({
        titulo: 'Regresar a pendiente de pago',
        tono: 'naranja',
        mensaje: resumenSolicitud(x) + `<br><br>Estado actual: ${etiquetaEstado(x.est)}<br>La solicitud volverá a <b>PENDIENTE DE PAGO</b>. Úsalo si se marcó por error.`,
        campos: [{ id: 'nota', etiqueta: 'Motivo (opcional)', tipo: 'texto', ayuda: 'Ej. se marcó pagada por error' }],
        boton: 'Regresar a pendiente',
        accion: v => seguimiento.regresarAPendiente(folio, v.nota)
    });
    if (reg) aplicarRegistroNuevo(reg);
}

function revisarComprobacion(folio) {
    if (!puedeVer('comprobacion')) return;
    const x = registroDe(folio);
    if (!x || !requiereFirebase()) return;
    abrirVisorComprobantes(x.r, { modo: 'finanzas', nombrePersona: nombrePersona(x), alTerminar: reg => aplicarRegistroNuevo(reg) });
}

// ---------------------------------------------------------------- Accesos por seccion (solo Sistemas)
// Tabla de personas x secciones del panel. Se guarda en cada usuario (usuarios/<id>/seccionesPanel).
async function abrirAccesosPanel() {
    if (!esSistemas()) return;
    if (!obtenerBaseDatos()) { alert('Para cambiar accesos se necesita conexión con Firebase.'); return; }
    const res = await cargarUsuarios();
    USUARIOS_PANEL = res.usuarios;
    const enPanel = new Set(USUARIOS_PANEL.filter(u => u.accesos.includes('panel') || u.accesos.includes('usuarios')).map(u => u.usuario));
    // Cambios en memoria: usuario -> { secciones: Set, panel: bool }
    const cambios = {};
    USUARIOS_PANEL.forEach(u => cambios[u.usuario] = { secciones: new Set(seccionesPanelDe({ ...u, accesos: [...u.accesos, 'panel'] })), panel: enPanel.has(u.usuario) });

    const capa = abrirCapa(`
        <div class="sg-cab"><b>⚙ Accesos al Panel admin por sección</b><button class="sg-x" data-cerrar title="Cerrar">✕</button></div>
        <div class="sg-cuerpo">
            <div class="sg-mensaje sg-mensaje-azul">
                Marca qué secciones ve cada persona. Quien no tenga <b>Área de pago</b> no puede pagar ni rechazar; quien no tenga
                <b>Área de comprobación</b> no puede aprobar ni regresar comprobaciones. Sistemas (acceso a Usuarios) siempre ve todo.
                Los cambios aplican cuando la persona abre o recarga el panel.
            </div>
            <div class="ap-agregar">
                <select data-agregar><option value="">+ Dar acceso al panel a otra persona...</option></select>
            </div>
            <div class="ap-tabla" data-tabla></div>
            <div class="sg-error oculto-sg"></div>
            <div class="sg-trabajando oculto-sg"></div>
        </div>
        <div class="sg-pie">
            <button class="sg-boton sg-boton-sec" data-cerrar>Cancelar</button>
            <button class="sg-boton sg-boton-verde" data-guardar>Guardar accesos</button>
        </div>`, 'sg-caja ap-caja');
    capa.querySelectorAll('[data-cerrar]').forEach(b => b.onclick = cerrarCapa);
    const error = capa.querySelector('.sg-error');
    const selAgregar = capa.querySelector('[data-agregar]');

    function dibujar() {
        const filas = USUARIOS_PANEL.filter(u => cambios[u.usuario].panel)
            .sort((a, b) => (b.accesos.includes('usuarios') - a.accesos.includes('usuarios')) || a.area.localeCompare(b.area) || a.nombre.localeCompare(b.nombre));
        capa.querySelector('[data-tabla]').innerHTML = `<table class="ap-t">
            <thead><tr><th>Persona</th>${SECCIONES_PANEL.map(sp => `<th title="${escPanel(sp.detalle)}">${escPanel(sp.titulo)}</th>`).join('')}<th></th></tr></thead>
            <tbody>${filas.map(u => {
                const sistemas = u.accesos.includes('usuarios');
                const c = cambios[u.usuario];
                return `<tr class="${u.activo ? '' : 'ap-inactivo'}">
                    <td><b>${escPanel(u.nombre)}</b><br><span class="texto-chico">${escPanel(u.usuario)} · ${escPanel(u.area)}${sistemas ? ' · SISTEMAS' : ''}${u.activo ? '' : ' · INACTIVO'}</span></td>
                    ${SECCIONES_PANEL.map(sp => `<td class="ap-c"><input type="checkbox" data-u="${escPanel(u.usuario)}" data-s="${sp.id}"
                        ${sistemas || c.secciones.has(sp.id) ? 'checked' : ''} ${sistemas ? 'disabled title="Sistemas siempre ve todo"' : ''}></td>`).join('')}
                    <td>${sistemas ? '' : `<button class="mini-boton deshacer" data-quitar="${escPanel(u.usuario)}" title="Quitarle el acceso al panel">Quitar</button>`}</td>
                </tr>`;
            }).join('')}</tbody></table>`;
        capa.querySelectorAll('[data-s]').forEach(ch => ch.onchange = () => {
            error.classList.add('oculto-sg');
            const set = cambios[ch.dataset.u].secciones;
            if (ch.checked) set.add(ch.dataset.s); else set.delete(ch.dataset.s);
        });
        capa.querySelectorAll('[data-quitar]').forEach(b => b.onclick = () => { cambios[b.dataset.quitar].panel = false; dibujar(); });
        selAgregar.innerHTML = '<option value="">+ Dar acceso al panel a otra persona...</option>' +
            USUARIOS_PANEL.filter(u => u.activo && !cambios[u.usuario].panel).sort((a, b) => a.nombre.localeCompare(b.nombre))
                .map(u => `<option value="${escPanel(u.usuario)}">${escPanel(u.nombre)} (${escPanel(u.usuario)} · ${escPanel(u.area)})</option>`).join('');
    }
    selAgregar.onchange = () => {
        const id = selAgregar.value;
        if (!id) return;
        cambios[id].panel = true;
        if (!cambios[id].secciones.size) SECCIONES_PANEL.forEach(sp => cambios[id].secciones.add(sp.id));
        dibujar();
    };

    capa.querySelector('[data-guardar]').onclick = async () => {
        error.classList.add('oculto-sg');
        // Que pasaria con cada usuario
        const porGuardar = [];
        const problemas = [];
        USUARIOS_PANEL.forEach(u => {
            if (u.accesos.includes('usuarios')) return;
            const c = cambios[u.usuario];
            const teniaPanel = u.accesos.includes('panel');
            const secciones = SECCIONES_PANEL.map(sp => sp.id).filter(id => c.secciones.has(id));
            if (c.panel && !secciones.length) { problemas.push(`${u.nombre}: marca al menos una sección o usa "Quitar".`); return; }
            if (!c.panel && teniaPanel && u.accesos.length === 1) { problemas.push(`${u.nombre}: solo tiene acceso al panel; si se lo quitas no podrá entrar. Desactívalo en Usuarios.`); return; }
            const antes = seccionesPanelDe(u).join(',');
            if (c.panel !== teniaPanel || (c.panel && secciones.join(',') !== antes)) porGuardar.push({ u, panel: c.panel, secciones });
        });
        if (problemas.length) { error.innerHTML = problemas.map(escPanel).join('<br>'); error.classList.remove('oculto-sg'); return; }
        if (!porGuardar.length) { cerrarCapa(); return; }
        ocupado(capa, true, `Guardando ${porGuardar.length} usuario(s)...`);
        try {
            // Leer de nuevo para no pisar cambios hechos mientras tanto en la pestaña Usuarios
            const frescos = (await cargarUsuarios()).usuarios;
            for (const { u, panel, secciones } of porGuardar) {
                const actual = frescos.find(x => x.usuario === u.usuario) || u;
                const accesos = actual.accesos.filter(a => a !== 'panel');
                if (panel) accesos.splice(Math.min(3, accesos.length), 0, 'panel');
                await guardarUsuarioRemoto({ ...actual, accesos, seccionesPanel: panel ? secciones : actual.seccionesPanel });
            }
            cerrarCapa();
            mostrarAvisoGuardado(`Accesos guardados para ${porGuardar.length} persona(s).`);
            cargarPanel();
        } catch (e) {
            console.error(e);
            ocupado(capa, false);
            error.textContent = 'No se pudo guardar: ' + e.message;
            error.classList.remove('oculto-sg');
        }
    };
    dibujar();
}

function mostrarAvisoGuardado(texto) {
    const aviso = document.getElementById('aviso-panel');
    aviso.innerHTML = '✓ ' + escPanel(texto);
    aviso.classList.remove('oculto');
    aviso.classList.add('aviso-ok');
    setTimeout(() => { aviso.classList.add('oculto'); aviso.classList.remove('aviso-ok'); }, 4000);
}

// ---------------------------------------------------------------- Arranque
(function iniciarPanel() {
    if (!requerirSesion('panel')) return;
    iniciarPestanas();
    cargarPanel();
    let espera;
    window.addEventListener('resize', () => {
        clearTimeout(espera);
        espera = setTimeout(() => dibujarGrafica(REGISTROS.filter(pasaFiltrosBase), RANGO_ACTUAL), 150);
    });
})();
