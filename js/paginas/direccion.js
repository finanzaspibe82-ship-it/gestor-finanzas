// PAGINA: ACTIVIDAD DE FINANZAS (pag/direccion.html) - solo Direccion
//
// Muestra todo lo que hace el area de Finanzas, a partir del historial de cada solicitud:
//   pagos autorizados y rechazados, comprobaciones aprobadas y devueltas, reaperturas y cargas de combustible.
// Tambien los gastos solicitados por concepto y por area, y una bitacora con cada movimiento.

const MOVIMIENTOS_FINANZAS = {
    PAGO_AUTORIZADO:        { texto: 'Pago autorizado',               clase: 'mov-pago' },
    PAGO_RECHAZADO:         { texto: 'Pago rechazado',                clase: 'mov-rechazo' },
    REGRESADA_A_PENDIENTE:  { texto: 'Pago regresado a pendiente',    clase: 'mov-gris' },
    COMPROBACION_APROBADA:  { texto: 'Comprobación aprobada',         clase: 'mov-aprobada' },
    COMPROBACION_DEVUELTA:  { texto: 'Comprobación devuelta',         clase: 'mov-devuelta' },
    COMPROBACION_REABIERTA: { texto: 'Comprobación reabierta',        clase: 'mov-gris' },
    CARGADA_COMBUSTIBLE:    { texto: 'Combustible cargado en solicitud', clase: 'mov-gris' }
};

// Colores de las series (paleta validada para daltonismo, en este orden fijo)
const SERIE = { pago: '#257de0', comprobado: '#f47230', rechazo: '#00b894', devuelta: '#f2a600' };

let SOLICITUDES_D = [];     // todas las solicitudes
let MOVS = [];              // todos los movimientos de Finanzas
let NOMBRES = {};           // usuario -> nombre
let VISIBLES_BITACORA = 150;
let FILTRADOS_MOVS = [];

function escD(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function monto(r) { return Number(String(r.total || '0').replace(/[^0-9.-]/g, '')) || 0; }
function compacto(v) {
    const a = Math.abs(v);
    if (a >= 1e6) return '$' + (v / 1e6).toLocaleString('es-MX', { maximumFractionDigits: 1 }) + ' M';
    if (a >= 1e3) return '$' + (v / 1e3).toLocaleString('es-MX', { maximumFractionDigits: 1 }) + ' k';
    return '$' + Math.round(v).toLocaleString('es-MX');
}
function promedio(lista) { return lista.length ? lista.reduce((a, b) => a + b, 0) / lista.length : null; }
function textoDias(v) { return v == null ? '—' : v.toLocaleString('es-MX', { maximumFractionDigits: 1 }) + ' d'; }
function plural(n, uno, varios) { return `${n} ${n === 1 ? uno : varios}`; }

// ---------------------------------------------------------------- Carga
async function cargarDireccion() {
    const estado = document.getElementById('estado-datos');
    const aviso = document.getElementById('aviso-direccion');
    estado.className = 'estado-datos';
    estado.innerText = 'Cargando...';
    aviso.classList.add('oculto');
    const db = obtenerBaseDatos();
    if (!db) {
        aviso.innerHTML = '<b>Se necesita conexión con Firebase</b> para ver la actividad de Finanzas.';
        aviso.classList.remove('oculto');
        estado.innerText = 'Sin conexión';
        return;
    }
    try {
        const [foto, res] = await Promise.all([
            conTiempoLimite(db.ref('solicitudes').once('value')),
            cargarUsuarios()
        ]);
        NOMBRES = {};
        res.usuarios.forEach(u => NOMBRES[u.usuario] = u.nombre);
        SOLICITUDES_D = Object.values(foto.val() || {}).filter(r => r && r.noControlDireccion);
    } catch (e) {
        console.error(e);
        aviso.innerHTML = '<b>No se pudo leer Firebase:</b> ' + escD(e.message);
        aviso.classList.remove('oculto');
        estado.innerText = 'Error';
        return;
    }
    construirMovimientos();
    llenarFiltrosDireccion();
    estado.className = 'estado-datos ok';
    estado.innerText = `Datos de Firebase · ${MOVS.length} movimientos · ${new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}`;
    dibujarDireccion();
}

function construirMovimientos() {
    MOVS = [];
    SOLICITUDES_D.forEach(r => {
        const historial = Object.values(r.historial || {}).filter(Boolean).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
        let ultimoEnvio = null;
        historial.forEach(e => {
            const fecha = new Date(e.fecha);
            if (e.accion === 'COMPROBACION_ENVIADA') { ultimoEnvio = fecha; return; }
            if (!MOVIMIENTOS_FINANZAS[e.accion] || isNaN(fecha)) return;
            const m = { fecha, accion: e.accion, usuario: e.usuario || '', nombre: e.nombre || NOMBRES[e.usuario] || e.usuario || 'SIN NOMBRE',
                texto: e.texto || '', r, monto: monto(r), forma: r.formaPago || 'SIN FORMA DE PAGO', area: r.area || '' };
            // Dias de la solicitud al pago
            if (e.accion === 'PAGO_AUTORIZADO') {
                const creada = new Date(r.fechaRegistro || '') ;
                const base = isNaN(creada) ? convertirFechaMX(r.fechaSolicitud) : creada;
                if (base) m.diasPago = Math.max(0, (fecha - base) / 86400000);
            }
            // Dias del envio de facturas a la respuesta de Finanzas
            if ((e.accion === 'COMPROBACION_APROBADA' || e.accion === 'COMPROBACION_DEVUELTA') && ultimoEnvio) {
                m.diasRevision = Math.max(0, (fecha - ultimoEnvio) / 86400000);
                if (e.accion === 'COMPROBACION_DEVUELTA') ultimoEnvio = null;
            }
            MOVS.push(m);
        });
    });
    MOVS.sort((a, b) => b.fecha - a.fecha);
}

function llenarFiltrosDireccion() {
    const llenar = (id, valores) => {
        const sel = document.getElementById(id);
        const antes = sel.value;
        sel.innerHTML = '<option value="">Todas</option>' + valores.map(([v, t]) => `<option value="${escD(v)}">${escD(t)}</option>`).join('');
        if ([...sel.options].some(o => o.value === antes)) sel.value = antes;
    };
    const personas = {};
    MOVS.forEach(m => personas[m.usuario] = m.nombre);
    llenar('d-persona', Object.entries(personas).sort((a, b) => a[1].localeCompare(b[1])));
    const formas = [...new Set(SOLICITUDES_D.map(r => r.formaPago).filter(Boolean))].sort();
    llenar('d-forma', formas.map(f => [f, f]));
    const areas = [...new Set(SOLICITUDES_D.map(r => r.area).filter(Boolean))].sort();
    llenar('d-area', areas.map(a => [a, a]));
}

// ---------------------------------------------------------------- Periodo y filtros
function rangoDireccion() {
    const p = document.getElementById('d-periodo').value;
    const hoy = inicioDelDia(new Date());
    const fin = new Date(hoy); fin.setDate(fin.getDate() + 1);
    let desde = null, hasta = fin, texto = '';
    if (p === 'semana') { desde = new Date(hoy); desde.setDate(desde.getDate() - 6); texto = 'Últimos 7 días'; }
    else if (p === 'mes') { desde = new Date(hoy.getFullYear(), hoy.getMonth(), 1); texto = 'Este mes'; }
    else if (p === 'mes-anterior') { desde = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1); hasta = new Date(hoy.getFullYear(), hoy.getMonth(), 1); texto = 'Mes anterior'; }
    else if (p === '90') { desde = new Date(hoy); desde.setDate(desde.getDate() - 89); texto = 'Últimos 90 días'; }
    else if (p === 'anio') { desde = new Date(hoy.getFullYear(), 0, 1); texto = 'Este año'; }
    else if (p === 'personalizado') {
        const d = document.getElementById('d-desde').value, h = document.getElementById('d-hasta').value;
        desde = d ? convertirFechaMX(d) : null;
        if (h) { hasta = convertirFechaMX(h); hasta.setDate(hasta.getDate() + 1); }
        texto = 'Personalizado';
    } else texto = 'Todo';
    return { desde, hasta, texto };
}

function enRango(fecha, rango) {
    if (!fecha) return false;
    return (!rango.desde || fecha >= rango.desde) && (!rango.hasta || fecha < rango.hasta);
}

function alCambiarPeriodoDireccion() {
    document.getElementById('d-caja-fechas').classList.toggle('oculto', document.getElementById('d-periodo').value !== 'personalizado');
    dibujarDireccion();
}

function limpiarFiltrosDireccion() {
    document.getElementById('d-periodo').value = 'mes';
    ['d-persona', 'd-forma', 'd-area', 'd-buscar'].forEach(id => document.getElementById(id).value = '');
    alCambiarPeriodoDireccion();
}

function pasaFiltros(r) {
    const forma = document.getElementById('d-forma').value, area = document.getElementById('d-area').value;
    return (!forma || r.formaPago === forma) && (!area || r.area === area);
}

// ---------------------------------------------------------------- Dibujo general
function dibujarDireccion() {
    const rango = rangoDireccion();
    const persona = document.getElementById('d-persona').value;
    const movs = MOVS.filter(m => enRango(m.fecha, rango) && pasaFiltros(m.r) && (!persona || m.usuario === persona));
    FILTRADOS_MOVS = movs;
    const gastos = SOLICITUDES_D.filter(r => estadoPagoDe(r) !== 'CANCELADA' && pasaFiltros(r) && enRango(convertirFechaMX(r.fechaSolicitud), rango));
    const desc = rango.desde
        ? `${rango.texto}: ${formatoFechaCorta(rango.desde)} al ${formatoFechaCorta(new Date(rango.hasta - 86400000))}`
        : 'Todas las fechas';
    document.getElementById('d-texto-periodo').innerText = `${desc}. Los movimientos cuentan por la fecha en que Finanzas los hizo; los gastos, por la fecha de la solicitud.`;

    const de = a => movs.filter(m => m.accion === a);
    const pagos = de('PAGO_AUTORIZADO'), rech = de('PAGO_RECHAZADO'), apr = de('COMPROBACION_APROBADA'), dev = de('COMPROBACION_DEVUELTA');
    const suma = l => l.reduce((t, m) => t + m.monto, 0);
    document.getElementById('k-pag').innerText = formatoMoneda(suma(pagos));
    document.getElementById('k-pag-det').innerText = plural(pagos.length, 'pago', 'pagos');
    document.getElementById('k-rech').innerText = rech.length;
    document.getElementById('k-rech-det').innerText = formatoMoneda(suma(rech));
    document.getElementById('k-apr').innerText = apr.length;
    document.getElementById('k-apr-det').innerText = formatoMoneda(suma(apr));
    document.getElementById('k-dev').innerText = dev.length;
    const revisadas = apr.length + dev.length;
    document.getElementById('k-dev-det').innerText = revisadas ? `${Math.round(100 * dev.length / revisadas)}% de las revisadas` : '—';
    document.getElementById('k-dpago').innerText = textoDias(promedio(pagos.map(m => m.diasPago).filter(v => v != null)));
    document.getElementById('k-drev').innerText = textoDias(promedio([...apr, ...dev].map(m => m.diasRevision).filter(v => v != null)));

    // Pendientes en este momento (todas las fechas)
    const ahora = SOLICITUDES_D.filter(pasaFiltros).map(r => ({ r, est: estadoSolicitud(r) }));
    const porPagar = ahora.filter(x => x.est.estado === 'PAGO_PENDIENTE');
    const porRevisar = ahora.filter(x => x.est.estado === 'REVISION');
    const atrasadas = ahora.filter(x => x.est.vencida);
    document.getElementById('d-pendientes').innerHTML =
        `<b>En este momento:</b> <span>${porPagar.length} por pagar (${formatoMoneda(porPagar.reduce((t, x) => t + monto(x.r), 0))})</span>
         <span>${porRevisar.length} comprobaciones esperando revisión</span>
         <span>${atrasadas.length} atrasadas de pago (${formatoMoneda(atrasadas.reduce((t, x) => t + monto(x.r), 0))})</span>`;

    dibujarTiempo(pagos, apr, rango);
    dibujarFormas(pagos);
    dibujarPersonasFinanzas(movs);
    dibujarGastos(gastos);
    VISIBLES_BITACORA = 150;
    dibujarBitacora();
}

// ---------------------------------------------------------------- Tooltip
const tip = () => document.getElementById('tooltip-grafica');
function mostrarTip(html, x, y) {
    const t = tip();
    t.innerHTML = html;
    t.style.display = 'block';
    const w = t.offsetWidth, h = t.offsetHeight;
    t.style.left = Math.min(window.innerWidth - w - 8, x + 14) + 'px';
    t.style.top = Math.max(8, y - h - 10) + 'px';
}
function ocultarTip() { tip().style.display = 'none'; }

// Barra horizontal con el extremo de datos redondeado (4px) y el inicio recto en la linea base
function barraH(x, y, w, h, color) {
    if (w <= 0) return '';
    const r = Math.min(4, w, h / 2);
    return `<path d="M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z" fill="${color}"/>`;
}
function barraV(x, y, w, h, color) {
    if (h <= 0) return '';
    const r = Math.min(4, h, w / 2);
    return `<path d="M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z" fill="${color}"/>`;
}

function leyendaHTML(series) {
    return series.map(s => `<span class="leyenda-item"><i style="background:${s.color}"></i>${escD(s.nombre)}</span>`).join('');
}

// ---------------------------------------------------------------- 1. En el tiempo (lineas)
function dibujarTiempo(pagos, apr, rango) {
    const caja = document.getElementById('g-tiempo');
    const todas = [...pagos, ...apr];
    if (!todas.length) {
        caja.innerHTML = '<div class="sin-datos">Sin pagos ni comprobaciones en este periodo.</div>';
        document.getElementById('leyenda-tiempo').innerHTML = '';
        document.getElementById('nota-tiempo').innerText = '';
        return;
    }
    // Grupos por dia, semana o mes segun lo largo del periodo
    const inicio = rango.desde || new Date(Math.min(...todas.map(m => +inicioDelDia(m.fecha))));
    const fin = new Date(Math.min(+(rango.hasta || new Date()), +sumarDias(new Date(), 1)));
    const dias = Math.max(1, Math.round((fin - inicio) / 86400000));
    const unidad = dias <= 45 ? 'dia' : dias <= 200 ? 'semana' : 'mes';
    const claveDe = f => {
        const d = inicioDelDia(f);
        if (unidad === 'semana') { d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); }
        if (unidad === 'mes') { d.setDate(1); }
        return +d;
    };
    const grupos = [];
    const indice = {};
    for (let d = new Date(claveDe(inicio)); d < fin;) {
        const k = +d;
        indice[k] = grupos.length;
        grupos.push({ fecha: new Date(d), pago: 0, comp: 0, nPago: 0, nComp: 0 });
        if (unidad === 'dia') d.setDate(d.getDate() + 1);
        else if (unidad === 'semana') d.setDate(d.getDate() + 7);
        else d.setMonth(d.getMonth() + 1);
    }
    pagos.forEach(m => { const g = grupos[indice[claveDe(m.fecha)]]; if (g) { g.pago += m.monto; g.nPago++; } });
    apr.forEach(m => { const g = grupos[indice[claveDe(m.fecha)]]; if (g) { g.comp += m.monto; g.nComp++; } });
    document.getElementById('nota-tiempo').innerText = `monto por ${unidad === 'dia' ? 'día' : unidad}`;
    const series = [{ k: 'pago', nombre: 'Pagos autorizados', color: SERIE.pago }, { k: 'comp', nombre: 'Comprobaciones aprobadas', color: SERIE.comprobado }];
    document.getElementById('leyenda-tiempo').innerHTML = leyendaHTML(series);

    const W = caja.clientWidth || 900, H = 260, m = { i: 64, d: 16, a: 14, b: 30 };
    const anchoP = W - m.i - m.d, altoP = H - m.a - m.b;
    const max = Math.max(1, ...grupos.map(g => Math.max(g.pago, g.comp)));
    const paso = Math.pow(10, Math.floor(Math.log10(max)));
    const tope = Math.ceil(max / paso) * paso;
    const x = i => m.i + (grupos.length === 1 ? anchoP / 2 : i * anchoP / (grupos.length - 1));
    const y = v => m.a + altoP - (v / tope) * altoP;
    const etiquetaX = g => unidad === 'mes'
        ? g.fecha.toLocaleDateString('es-MX', { month: 'short', year: '2-digit' })
        : g.fecha.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' });
    const cadaX = Math.max(1, Math.ceil(grupos.length / Math.floor(anchoP / 70)));
    let svg = `<svg width="${W}" height="${H}" role="img" aria-label="Montos autorizados y comprobados en el tiempo">`;
    for (let i = 0; i <= 4; i++) {
        const v = tope * i / 4, yy = y(v);
        svg += `<line x1="${m.i}" x2="${W - m.d}" y1="${yy}" y2="${yy}" class="g-rejilla"/><text x="${m.i - 8}" y="${yy + 4}" class="g-eje" text-anchor="end">${compacto(v)}</text>`;
    }
    grupos.forEach((g, i) => { if (i % cadaX === 0) svg += `<text x="${x(i)}" y="${H - 8}" class="g-eje" text-anchor="middle">${escD(etiquetaX(g))}</text>`; });
    series.forEach(s => {
        const pts = grupos.map((g, i) => `${x(i)},${y(g[s.k])}`).join(' ');
        svg += `<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
        if (grupos.length === 1) svg += `<circle cx="${x(0)}" cy="${y(grupos[0][s.k])}" r="4" fill="${s.color}" stroke="#fff" stroke-width="2"/>`;
    });
    svg += `<line class="g-cruz" x1="0" x2="0" y1="${m.a}" y2="${m.a + altoP}" style="display:none"/>`;
    series.forEach(s => svg += `<circle class="g-punto" data-k="${s.k}" r="4.5" fill="${s.color}" stroke="#fff" stroke-width="2" style="display:none"/>`);
    svg += `<rect class="g-captura" x="${m.i}" y="${m.a}" width="${anchoP}" height="${altoP}" fill="transparent"/></svg>`;
    caja.innerHTML = svg;

    const cruz = caja.querySelector('.g-cruz'), puntos = caja.querySelectorAll('.g-punto'), captura = caja.querySelector('.g-captura');
    captura.addEventListener('mousemove', e => {
        const r = captura.getBoundingClientRect();
        const rel = (e.clientX - r.left) / r.width;
        const i = Math.max(0, Math.min(grupos.length - 1, Math.round(rel * (grupos.length - 1))));
        const g = grupos[i], xx = x(i);
        cruz.setAttribute('x1', xx); cruz.setAttribute('x2', xx); cruz.style.display = '';
        puntos.forEach(p => { p.setAttribute('cx', xx); p.setAttribute('cy', y(g[p.dataset.k])); p.style.display = ''; });
        const titulo = unidad === 'dia' ? g.fecha.toLocaleDateString('es-MX', { weekday: 'short', day: '2-digit', month: 'short' })
            : unidad === 'semana' ? 'Semana del ' + g.fecha.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' })
            : g.fecha.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' });
        mostrarTip(`<b>${escD(titulo)}</b>
            <div><i style="background:${SERIE.pago}"></i>Pagos autorizados: <b>${formatoMoneda(g.pago)}</b> (${g.nPago})</div>
            <div><i style="background:${SERIE.comprobado}"></i>Comprobaciones aprobadas: <b>${formatoMoneda(g.comp)}</b> (${g.nComp})</div>`, e.clientX, e.clientY);
    });
    captura.addEventListener('mouseleave', () => { cruz.style.display = 'none'; puntos.forEach(p => p.style.display = 'none'); ocultarTip(); });
}

// ---------------------------------------------------------------- Barras horizontales (una serie)
function barrasHorizontales(idCaja, filas, color, vacio) {
    const caja = document.getElementById(idCaja);
    if (!filas.length) { caja.innerHTML = `<div class="sin-datos">${vacio}</div>`; return; }
    const W = caja.clientWidth || 500;
    const anchoEtq = Math.min(220, Math.round(W * 0.36)), anchoValor = 110, filaH = 30, barH = 14;
    const H = filas.length * filaH + 6;
    const anchoP = Math.max(40, W - anchoEtq - anchoValor - 12);
    const max = Math.max(1, ...filas.map(f => f.valor));
    let svg = `<svg width="${W}" height="${H}" role="img">`;
    svg += `<line x1="${anchoEtq}" x2="${anchoEtq}" y1="0" y2="${H}" class="g-base"/>`;
    filas.forEach((f, i) => {
        const yy = i * filaH + 3, w = Math.max(f.valor > 0 ? 2 : 0, f.valor / max * anchoP);
        const etq = f.etiqueta.length > 30 ? f.etiqueta.slice(0, 29) + '…' : f.etiqueta;
        svg += `<text x="${anchoEtq - 8}" y="${yy + filaH / 2 + 1}" class="g-etq" text-anchor="end" dominant-baseline="middle"><title>${escD(f.etiqueta)}</title>${escD(etq)}</text>`;
        svg += barraH(anchoEtq, yy + (filaH - barH) / 2 - 1, w, barH, color);
        svg += `<text x="${anchoEtq + w + 6}" y="${yy + filaH / 2 + 1}" class="g-valor" dominant-baseline="middle">${escD(f.texto)}</text>`;
        svg += `<rect class="g-fila" data-i="${i}" x="0" y="${yy}" width="${W}" height="${filaH}" fill="transparent"/>`;
    });
    svg += '</svg>';
    caja.innerHTML = svg;
    caja.querySelectorAll('.g-fila').forEach(r => {
        r.addEventListener('mousemove', e => mostrarTip(filas[+r.dataset.i].tip, e.clientX, e.clientY));
        r.addEventListener('mouseleave', ocultarTip);
    });
}

// Agrupa en "Otros" lo que pase del maximo de filas
function topConOtros(filas, maximo) {
    if (filas.length <= maximo) return filas;
    const resto = filas.slice(maximo - 1);
    const otros = resto.reduce((a, f) => ({ valor: a.valor + f.valor, n: a.n + f.n }), { valor: 0, n: 0 });
    return [...filas.slice(0, maximo - 1), { etiqueta: `Otros (${resto.length})`, valor: otros.valor, n: otros.n, otros: true }];
}

// ---------------------------------------------------------------- 2. Por forma de pago
function dibujarFormas(pagos) {
    const g = {};
    pagos.forEach(m => { const f = g[m.forma] = g[m.forma] || { etiqueta: m.forma, valor: 0, n: 0 }; f.valor += m.monto; f.n++; });
    const total = pagos.reduce((t, m) => t + m.monto, 0);
    const filas = topConOtros(Object.values(g).sort((a, b) => b.valor - a.valor), 8).map(f => ({
        ...f, texto: `${compacto(f.valor)} · ${f.n}`,
        tip: `<b>${escD(f.etiqueta)}</b><div>Autorizado: <b>${formatoMoneda(f.valor)}</b></div><div>${plural(f.n, 'pago', 'pagos')} · promedio ${formatoMoneda(f.valor / f.n)}</div><div>${total ? Math.round(100 * f.valor / total) : 0}% del total autorizado</div>`
    }));
    document.getElementById('nota-forma').innerText = `${formatoMoneda(total)} · ${plural(pagos.length, 'pago', 'pagos')}`;
    barrasHorizontales('g-forma', filas, SERIE.pago, 'Sin pagos autorizados en este periodo.');
}

// ---------------------------------------------------------------- 3. Por persona de Finanzas
function dibujarPersonasFinanzas(movs) {
    const p = {};
    movs.forEach(m => {
        const f = p[m.usuario] = p[m.usuario] || { usuario: m.usuario, nombre: m.nombre, pago: 0, mPago: 0, rechazo: 0, comprobado: 0, mComp: 0, devuelta: 0, dPago: [], dRev: [], ultimo: null };
        if (m.accion === 'PAGO_AUTORIZADO') { f.pago++; f.mPago += m.monto; if (m.diasPago != null) f.dPago.push(m.diasPago); }
        if (m.accion === 'PAGO_RECHAZADO') f.rechazo++;
        if (m.accion === 'COMPROBACION_APROBADA') { f.comprobado++; f.mComp += m.monto; }
        if (m.accion === 'COMPROBACION_DEVUELTA') f.devuelta++;
        if ((m.accion === 'COMPROBACION_APROBADA' || m.accion === 'COMPROBACION_DEVUELTA') && m.diasRevision != null) f.dRev.push(m.diasRevision);
        if (!f.ultimo || m.fecha > f.ultimo.fecha) f.ultimo = m;
    });
    const lista = Object.values(p).sort((a, b) => (b.pago + b.rechazo + b.comprobado + b.devuelta) - (a.pago + a.rechazo + a.comprobado + a.devuelta));
    // Orden fijo de colores validado para daltonismo (azul, naranja, aqua, amarillo)
    const series = [
        { k: 'pago', nombre: 'Pagos autorizados', color: SERIE.pago },
        { k: 'comprobado', nombre: 'Comprob. aprobadas', color: SERIE.comprobado },
        { k: 'rechazo', nombre: 'Rechazos', color: SERIE.rechazo },
        { k: 'devuelta', nombre: 'Devueltas', color: SERIE.devuelta }
    ];
    document.getElementById('leyenda-personas').innerHTML = lista.length ? leyendaHTML(series) : '';

    // Grafica: barras agrupadas por persona (una barra por tipo de movimiento)
    const caja = document.getElementById('g-personas');
    if (!lista.length) caja.innerHTML = '<div class="sin-datos">Finanzas no tiene movimientos en este periodo.</div>';
    else {
        const W = caja.clientWidth || 500;
        const anchoEtq = Math.min(170, Math.round(W * 0.32)), barH = 10, sep = 2, bloque = series.length * (barH + sep) + 14;
        const H = lista.length * bloque + 4, anchoP = Math.max(40, W - anchoEtq - 46);
        const max = Math.max(1, ...lista.map(f => Math.max(...series.map(s => f[s.k]))));
        let svg = `<svg width="${W}" height="${H}" role="img"><line x1="${anchoEtq}" x2="${anchoEtq}" y1="0" y2="${H}" class="g-base"/>`;
        lista.forEach((f, i) => {
            const y0 = i * bloque + 6;
            const corto = f.nombre.split(' ').slice(0, 2).join(' ');
            svg += `<text x="${anchoEtq - 8}" y="${y0 + (series.length * (barH + sep)) / 2}" class="g-etq" text-anchor="end" dominant-baseline="middle"><title>${escD(f.nombre)}</title>${escD(corto)}</text>`;
            series.forEach((s, j) => {
                const yy = y0 + j * (barH + sep), w = f[s.k] ? Math.max(2, f[s.k] / max * anchoP) : 0;
                svg += barraH(anchoEtq, yy, w, barH, s.color);
                if (f[s.k]) svg += `<text x="${anchoEtq + w + 5}" y="${yy + barH / 2 + 1}" class="g-valor g-valor-chico" dominant-baseline="middle">${f[s.k]}</text>`;
                svg += `<rect class="g-fila" data-i="${i}" data-s="${j}" x="0" y="${yy - 1}" width="${W}" height="${barH + sep}" fill="transparent"/>`;
            });
        });
        svg += '</svg>';
        caja.innerHTML = svg;
        caja.querySelectorAll('.g-fila').forEach(r => {
            r.addEventListener('mousemove', e => {
                const f = lista[+r.dataset.i], s = series[+r.dataset.s];
                mostrarTip(`<b>${escD(f.nombre)}</b><div><i style="background:${s.color}"></i>${escD(s.nombre)}: <b>${f[s.k]}</b></div>
                    ${s.k === 'pago' ? `<div>Monto autorizado: ${formatoMoneda(f.mPago)}</div>` : ''}${s.k === 'comprobado' ? `<div>Monto comprobado: ${formatoMoneda(f.mComp)}</div>` : ''}`, e.clientX, e.clientY);
            });
            r.addEventListener('mouseleave', ocultarTip);
        });
    }

    // Tabla (los mismos datos, con montos y tiempos)
    document.getElementById('t-personas').innerHTML = lista.map(f => `
        <tr>
            <td><b>${escD(f.nombre)}</b><br><span class="texto-chico">${escD(f.usuario)}</span></td>
            <td class="der">${f.pago || '—'}</td>
            <td class="der">${f.mPago ? formatoMoneda(f.mPago) : '—'}</td>
            <td class="der">${f.rechazo || '—'}</td>
            <td class="der">${f.comprobado || '—'}</td>
            <td class="der">${f.mComp ? formatoMoneda(f.mComp) : '—'}</td>
            <td class="der">${f.devuelta || '—'}</td>
            <td class="der">${textoDias(promedio(f.dPago))}</td>
            <td class="der">${textoDias(promedio(f.dRev))}</td>
            <td>${f.ultimo ? `${escD(MOVIMIENTOS_FINANZAS[f.ultimo.accion].texto)}<br><span class="texto-chico">${f.ultimo.fecha.toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}</span>` : ''}</td>
        </tr>`).join('') || '<tr><td colspan="10" class="vacio">Sin movimientos de Finanzas en este periodo.</td></tr>';
}

// ---------------------------------------------------------------- 4. Gastos por concepto y por area
function dibujarGastos(gastos) {
    const total = gastos.reduce((t, r) => t + monto(r), 0);
    const agrupar = campo => {
        const g = {};
        gastos.forEach(r => { const k = r[campo] || 'SIN DATO'; const f = g[k] = g[k] || { etiqueta: k, valor: 0, n: 0 }; f.valor += monto(r); f.n++; });
        return Object.values(g).sort((a, b) => b.valor - a.valor);
    };
    const preparar = filas => filas.map(f => ({
        ...f, texto: `${compacto(f.valor)} · ${f.n}`,
        tip: `<b>${escD(f.etiqueta)}</b><div>Solicitado: <b>${formatoMoneda(f.valor)}</b></div><div>${plural(f.n, 'solicitud', 'solicitudes')}</div><div>${total ? Math.round(100 * f.valor / total) : 0}% de los gastos</div>`
    }));
    const nota = `${formatoMoneda(total)} · ${plural(gastos.length, 'solicitud', 'solicitudes')}`;
    document.getElementById('nota-concepto').innerText = nota;
    document.getElementById('nota-area').innerText = nota;
    barrasHorizontales('g-concepto', preparar(topConOtros(agrupar('conceptoPago'), 10)), SERIE.pago, 'Sin gastos en este periodo.');
    barrasHorizontales('g-area', preparar(topConOtros(agrupar('area'), 10)), SERIE.pago, 'Sin gastos en este periodo.');
}

// ---------------------------------------------------------------- 5. Bitacora
function dibujarBitacora() {
    const q = eliminarTildesYMayusculas(document.getElementById('d-buscar').value.trim());
    const lista = FILTRADOS_MOVS.filter(m => !q || eliminarTildesYMayusculas([m.r.noControlDireccion, m.nombre, m.usuario, m.r.solicitante, m.texto,
        MOVIMIENTOS_FINANZAS[m.accion].texto, m.forma, m.area].join(' ')).includes(q));
    document.getElementById('nota-bitacora').innerText = `· ${lista.length}`;
    document.getElementById('t-bitacora').innerHTML = lista.slice(0, VISIBLES_BITACORA).map(m => `
        <tr>
            <td style="white-space:nowrap;">${m.fecha.toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}</td>
            <td>${escD(m.nombre)}</td>
            <td><span class="mov ${MOVIMIENTOS_FINANZAS[m.accion].clase}">${escD(MOVIMIENTOS_FINANZAS[m.accion].texto)}</span></td>
            <td class="folio">${escD(m.r.noControlDireccion)}</td>
            <td>${escD(m.r.solicitante)}</td>
            <td>${escD(m.area)}</td>
            <td>${escD(m.forma)}</td>
            <td class="der">${formatoMoneda(m.monto)}</td>
            <td style="max-width:280px;">${escD(m.texto)}</td>
            <td><button class="mini-boton" data-folio="${escD(m.r.noControlDireccion)}" onclick="verSolicitudDireccion(this.dataset.folio)">Ver</button></td>
        </tr>`).join('') || '<tr><td colspan="10" class="vacio">Sin movimientos con estos filtros.</td></tr>';
    document.getElementById('d-mas').innerHTML = lista.length > VISIBLES_BITACORA
        ? `<button class="boton boton-sec boton-chico" onclick="VISIBLES_BITACORA += 150; dibujarBitacora()">Ver más (${lista.length - VISIBLES_BITACORA} restantes)</button>` : '';
}

function verSolicitudDireccion(folio) {
    const r = SOLICITUDES_D.find(x => x.noControlDireccion === folio);
    if (r) verDetalleSolicitud(folio, r);
}

function exportarBitacoraCSV() {
    const celda = v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    const filas = [['FECHA', 'HORA', 'PERSONA DE FINANZAS', 'USUARIO', 'MOVIMIENTO', 'FOLIO', 'SOLICITANTE', 'AREA', 'FORMA DE PAGO', 'CONCEPTO', 'MONTO', 'COMENTARIO', 'DIAS PARA PAGAR', 'DIAS PARA REVISAR'].join(',')];
    FILTRADOS_MOVS.forEach(m => filas.push([
        m.fecha.toLocaleDateString('es-MX'), m.fecha.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }), m.nombre, m.usuario,
        MOVIMIENTOS_FINANZAS[m.accion].texto, m.r.noControlDireccion, m.r.solicitante, m.area, m.forma, m.r.conceptoPago, m.monto.toFixed(2), m.texto,
        m.diasPago != null ? m.diasPago.toFixed(1) : '', m.diasRevision != null ? m.diasRevision.toFixed(1) : ''
    ].map(celda).join(',')));
    const blob = new Blob(['﻿' + filas.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `actividad_finanzas_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------------------------------------------------------------- Arranque
(function iniciarDireccion() {
    if (!requerirSesion('direccion')) return;
    cargarDireccion();
    let espera;
    window.addEventListener('resize', () => { clearTimeout(espera); espera = setTimeout(() => { if (SOLICITUDES_D.length) dibujarDireccion(); }, 200); });
})();
