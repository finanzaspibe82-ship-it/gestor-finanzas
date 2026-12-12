// PAGINA: PANEL DE ADMINISTRACION (pag/panel.html)
// Muestra las solicitudes de TODAS las personas (desde Firebase): montos, totales por persona,
// gastos del dia y solicitudes atrasadas. Permite marcar solicitudes como comprobadas.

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
    FILTRADOS = base.filter(x => dentroDeRango(x.fecha, rango) && (!estado || x.est.estado === estado))
        .sort((a, b) => (b.fecha || 0) - (a.fecha || 0) || String(b.folio).localeCompare(String(a.folio)));
    LIMITE_MOVIMIENTOS = 200;

    const desc = rango.desde || rango.hasta
        ? `${rango.texto}: ${formatoFechaCorta(rango.desde) || 'inicio'} al ${formatoFechaCorta(rango.hasta) || 'hoy'}`
        : rango.texto;
    document.getElementById('texto-periodo').innerText =
        `${desc}. "Pendientes" y "Atrasadas" cuentan todas las fechas. Plazo para comprobar: ${obtenerPlazoComprobacion()} días naturales.`;

    dibujarIndicadores(base);
    dibujarGrafica(base, rango);
    dibujarGastosDelDia(base);
    dibujarAreas();
    dibujarPersonas(base);
    dibujarAtrasadas(base);
    dibujarMovimientos();
}

// ---------------------------------------------------------------- Indicadores
function sumar(lista) { return lista.reduce((t, x) => t + x.monto, 0); }
function esHoy(x) { return x.fecha && diasEntre(x.fecha, new Date()) === 0; }
function plural(n, palabra) { return `${n} ${palabra}${n === 1 ? '' : 's'}`; }

function dibujarIndicadores(base) {
    const hoy = base.filter(esHoy);
    const pend = base.filter(x => x.est.estado === 'PENDIENTE');
    const atr = base.filter(x => x.est.estado === 'ATRASADA');
    document.getElementById('kpi-total').innerText = formatoMoneda(sumar(FILTRADOS));
    document.getElementById('kpi-total-det').innerText = plural(FILTRADOS.length, 'solicitud').replace('solicituds', 'solicitudes') +
        (FILTRADOS.length ? ` · promedio ${formatoMoneda(sumar(FILTRADOS) / FILTRADOS.length)}` : '');
    document.getElementById('kpi-hoy').innerText = formatoMoneda(sumar(hoy));
    document.getElementById('kpi-hoy-det').innerText = plural(hoy.length, 'solicitud').replace('solicituds', 'solicitudes');
    document.getElementById('kpi-pend').innerText = pend.length;
    document.getElementById('kpi-pend-det').innerText = formatoMoneda(sumar(pend)) + ' por comprobar';
    document.getElementById('kpi-atr').innerText = atr.length;
    document.getElementById('kpi-atr-det').innerText = atr.length ? formatoMoneda(sumar(atr)) + ' sin comprobar a tiempo' : 'Todo al corriente';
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
    const conFecha = base.filter(x => x.fecha && (!document.getElementById('f-estado').value || x.est.estado === document.getElementById('f-estado').value));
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
        grupos[indice[k]].monto += x.monto;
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
    const hoy = base.filter(esHoy).sort((a, b) => String(b.r.fechaRegistro || b.folio).localeCompare(String(a.r.fechaRegistro || a.folio)));
    document.getElementById('fecha-hoy').innerText = formatoFechaCorta(new Date());
    document.getElementById('total-hoy-nota').innerText = `${hoy.length} · ${formatoMoneda(sumar(hoy))}`;
    document.getElementById('tabla-hoy').innerHTML = hoy.map(x => `
        <tr>
            <td class="folio">${escPanel(x.folio)}</td>
            <td>${escPanel(nombrePersona(x))}</td>
            <td>${escPanel(x.r.conceptoPago)}</td>
            <td class="der">${formatoMoneda(x.monto)}</td>
            <td>${botonVer(x.folio)}</td>
        </tr>`).join('') || '<tr><td colspan="5" class="vacio">Hoy no se han registrado solicitudes.</td></tr>';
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
    const fila = nombre => areas[nombre] = areas[nombre] || { area: nombre, personas: new Set(), n: 0, monto: 0, hoy: 0, pend: 0, atrN: 0, atrMonto: 0 };
    Object.values(PERSONAS).forEach(p => { if (p.solicita) fila(p.area || 'SIN ÁREA').personas.add(p.clave); });
    enPeriodo.forEach(x => { const f = fila(areaDe(x)); f.n++; f.monto += x.monto; f.personas.add(x.persona); });
    todas.forEach(x => {
        const f = fila(areaDe(x));
        if (esHoy(x)) f.hoy += x.monto;
        if (x.est.estado === 'PENDIENTE') f.pend++;
        if (x.est.estado === 'ATRASADA') { f.atrN++; f.atrMonto += x.monto; }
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
            <td class="der">${f.pend || '—'}</td>
            <td class="der">${celdaAtrasadas(f.atrN, f.atrMonto)}</td>
        </tr>`).join('') || '<tr><td colspan="8" class="vacio">Sin datos.</td></tr>';

    const t = lista.reduce((a, f) => ({ n: a.n + f.n, hoy: a.hoy + f.hoy, pend: a.pend + f.pend, atrN: a.atrN + f.atrN, atrMonto: a.atrMonto + f.atrMonto }), { n: 0, hoy: 0, pend: 0, atrN: 0, atrMonto: 0 });
    document.getElementById('pie-areas').innerHTML = `<tr>
        <td>TOTAL (${lista.length} áreas)</td><td></td>
        <td class="der">${t.n}</td><td class="der">${formatoMoneda(total)}</td><td class="der">${total ? '100%' : ''}</td>
        <td class="der">${formatoMoneda(t.hoy)}</td><td class="der">${t.pend}</td><td class="der">${t.atrN ? '! ' + t.atrN + ' (' + formatoMoneda(t.atrMonto) + ')' : '0'}</td></tr>`;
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
        filas[p.clave] = { p, n: 0, monto: 0, hoy: 0, pend: 0, atrN: 0, atrMonto: 0, ultima: null };
    });
    FILTRADOS.forEach(x => { const f = filas[x.persona]; if (f) { f.n++; f.monto += x.monto; } });
    base.forEach(x => {
        const f = filas[x.persona]; if (!f) return;
        if (esHoy(x)) f.hoy += x.monto;
        if (x.est.estado === 'PENDIENTE') f.pend++;
        if (x.est.estado === 'ATRASADA') { f.atrN++; f.atrMonto += x.monto; }
        if (x.fecha && (!f.ultima || x.fecha > f.ultima)) f.ultima = x.fecha;
    });
    let lista = Object.values(filas);
    if (buscar) lista = lista.filter(f => f.n || f.pend || f.atrN);
    const maxMonto = Math.max(...lista.map(f => f.monto), 0);

    // Agrupar por area; areas ordenadas por monto y personas por monto dentro de cada area
    const grupos = {};
    lista.forEach(f => {
        const g = grupos[f.p.area || 'SIN ÁREA'] = grupos[f.p.area || 'SIN ÁREA'] || { area: f.p.area || 'SIN ÁREA', filas: [], n: 0, monto: 0, hoy: 0, pend: 0, atrN: 0, atrMonto: 0 };
        g.filas.push(f); g.n += f.n; g.monto += f.monto; g.hoy += f.hoy; g.pend += f.pend; g.atrN += f.atrN; g.atrMonto += f.atrMonto;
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
            <td class="der">${g.pend || '—'}</td>
            <td class="der">${g.atrN ? '! ' + g.atrN + ' (' + formatoMoneda(g.atrMonto) + ')' : '—'}</td>
            <td></td>
        </tr>` + g.filas.map(f => `
        <tr class="fila-persona ${f.p.clave === personaSel ? 'activa' : ''}" data-clave="${escPanel(f.p.clave)}" onclick="filtrarPorPersona(this.dataset.clave)" title="Ver solo a ${escPanel(f.p.nombre)}">
            <td class="sangria"><b>${escPanel(f.p.nombre)}</b>${f.p.activo === false ? ' <span style="color:#9ca3af;">(inactivo)</span>' : ''}</td>
            <td class="der">${f.n}</td>
            <td class="der">${celdaMontoBarra(f.monto, maxMonto, 110)}</td>
            <td class="der">${f.hoy ? formatoMoneda(f.hoy) : '—'}</td>
            <td class="der">${f.pend || '—'}</td>
            <td class="der">${celdaAtrasadas(f.atrN, f.atrMonto)}</td>
            <td>${f.ultima ? formatoFechaCorta(f.ultima) : '<span style="color:#9ca3af;">Sin solicitudes</span>'}</td>
        </tr>`).join('');
    }).join('') || '<tr><td colspan="7" class="vacio">No hay personas con estos filtros.</td></tr>';

    const tot = lista.reduce((t, f) => ({ n: t.n + f.n, monto: t.monto + f.monto, hoy: t.hoy + f.hoy, pend: t.pend + f.pend, atrN: t.atrN + f.atrN }), { n: 0, monto: 0, hoy: 0, pend: 0, atrN: 0 });
    document.getElementById('pie-personas').innerHTML = `<tr>
        <td>TOTAL (${lista.length} personas en ${ordenGrupos.length} áreas)</td>
        <td class="der">${tot.n}</td><td class="der">${formatoMoneda(tot.monto)}</td>
        <td class="der">${formatoMoneda(tot.hoy)}</td><td class="der">${tot.pend}</td><td class="der">${tot.atrN}</td><td></td></tr>`;
}

function filtrarPorPersona(clave) {
    const sel = document.getElementById('f-persona');
    sel.value = sel.value === clave ? '' : clave;
    aplicarFiltros();
}

// ---------------------------------------------------------------- Atrasadas
function botonesComprobacion(x) {
    return x.est.estado === 'COMPROBADA'
        ? `<button class="mini-boton reabrir" data-folio="${escPanel(x.folio)}" onclick="cambiarComprobacion(this.dataset.folio, false)" title="Quitar la marca de comprobada">Reabrir</button>`
        : `<button class="mini-boton comprobar" data-folio="${escPanel(x.folio)}" onclick="cambiarComprobacion(this.dataset.folio, true)">✓ Comprobada</button>`;
}

function dibujarAtrasadas(base) {
    const atr = base.filter(x => x.est.estado === 'ATRASADA').sort((a, b) => b.est.diasAtraso - a.est.diasAtraso);
    document.getElementById('nota-atrasadas').innerText = `· ${atr.length} · ${formatoMoneda(sumar(atr))}`;
    document.getElementById('tabla-atrasadas').innerHTML = atr.map(x => `
        <tr>
            <td class="folio">${escPanel(x.folio)}</td>
            <td>${escPanel(x.r.fechaSolicitud)}</td>
            <td>${formatoFechaCorta(x.est.fechaLimite)}</td>
            <td class="der"><span class="atr-num">${x.est.diasAtraso}</span></td>
            <td>${escPanel(nombrePersona(x))}</td>
            <td>${escPanel(x.r.area)}</td>
            <td>${escPanel(x.r.conceptoPago)}</td>
            <td class="der">${formatoMoneda(x.monto)}</td>
            <td style="white-space:nowrap;">${botonVer(x.folio)}${botonesComprobacion(x)}</td>
        </tr>`).join('') || '<tr><td colspan="9" class="vacio">✓ No hay solicitudes atrasadas.</td></tr>';
}

// ---------------------------------------------------------------- Movimientos
function dibujarMovimientos() {
    const visibles = FILTRADOS.slice(0, LIMITE_MOVIMIENTOS);
    document.getElementById('nota-movimientos').innerText = `· ${FILTRADOS.length} · ${formatoMoneda(sumar(FILTRADOS))}`;
    document.getElementById('tabla-movimientos').innerHTML = visibles.map(x => `
        <tr>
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
            <td>${etiquetaEstado(x.est.estado, x.est.diasAtraso)}</td>
            <td style="white-space:nowrap;">${botonVer(x.folio)}${botonesComprobacion(x)}</td>
        </tr>`).join('') || '<tr><td colspan="12" class="vacio">No hay movimientos con estos filtros.</td></tr>';
    document.getElementById('caja-mas').innerHTML = FILTRADOS.length > LIMITE_MOVIMIENTOS
        ? `<button class="boton boton-sec" onclick="LIMITE_MOVIMIENTOS += 200; dibujarMovimientos();">Ver más (${FILTRADOS.length - LIMITE_MOVIMIENTOS} restantes)</button>` : '';
}

function verDetallePanel(folio) {
    verDetalleSolicitud(folio, MAPA_FOLIOS[folio]);
}

// ---------------------------------------------------------------- Comprobacion
async function cambiarComprobacion(folio, comprobada) {
    const db = obtenerBaseDatos();
    if (!db || ORIGEN_DATOS !== 'firebase') {
        alert('Para marcar solicitudes se necesita conexión con Firebase.');
        return;
    }
    const x = REGISTROS.find(r => r.folio === folio);
    if (!x) return;
    const pregunta = comprobada
        ? `¿Marcar la solicitud ${folio} (${nombrePersona(x)}, ${formatoMoneda(x.monto)}) como COMPROBADA?`
        : `¿Quitar la marca de comprobada a la solicitud ${folio}?`;
    if (!confirm(pregunta)) return;

    const sesion = obtenerSesion() || {};
    const cambios = comprobada
        ? {
            statusComprobacion: 'COMPROBADA',
            fechaComprobacion: fechaHoyMX(),
            diasAtrasoComprobacion: String(x.est.diasAtraso || 0),
            comprobadoPor: sesion.usuario || '',
            fechaMarcaComprobacion: new Date().toISOString()
        }
        : { statusComprobacion: '', fechaComprobacion: '', diasAtrasoComprobacion: '', comprobadoPor: '', fechaMarcaComprobacion: '' };
    try {
        await conTiempoLimite(db.ref('solicitudes').child(claveFolioPanel(folio)).update(cambios));
        Object.assign(x.r, cambios);
        x.est = estadoSolicitud(x.r, obtenerPlazoComprobacion());
        aplicarFiltros();
    } catch (e) {
        console.error(e);
        alert('No se pudo guardar: ' + e.message);
    }
}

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
        'UBICACION', 'PROYECTO', 'MONTO', 'ESTADO', 'DIAS DE ATRASO', 'FECHA COMPROBACION'];
    const celda = v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    const filas = FILTRADOS.map(x => [x.r.fechaSolicitud, x.folio, nombrePersona(x), x.r.area, x.r.conceptoPago, x.r.claveCatalogo,
        x.r.tipoGasto, x.r.formaPago, x.r.destinatario, x.r.ubicacion, x.r.proyecto, x.monto.toFixed(2), x.est.estado,
        x.est.diasAtraso || '', x.r.fechaComprobacion || ''].map(celda).join(','));
    const csv = '﻿' + [enc.map(celda).join(','), ...filas].join('\r\n');
    const enlace = document.createElement('a');
    enlace.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    enlace.download = `Movimientos_${fechaHoyMX().replace(/\//g, '-')}.csv`;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
}

// ---------------------------------------------------------------- Arranque
(function iniciarPanel() {
    if (!requerirSesion('panel')) return;
    cargarPanel();
    let espera;
    window.addEventListener('resize', () => {
        clearTimeout(espera);
        espera = setTimeout(() => dibujarGrafica(REGISTROS.filter(pasaFiltrosBase), RANGO_ACTUAL), 150);
    });
})();
