// REPORTE EN PRESENTACION (PowerPoint) - pagina ACTIVIDAD DE FINANZAS
//
// La directora elige que secciones quiere y se genera un archivo .pptx con los filtros que tenga
// puestos en la pagina (periodo, persona de Finanzas, forma de pago y area). Las graficas son
// graficas nativas de PowerPoint: se pueden editar despues.
// Usa la libreria PptxGenJS incluida en js/vendor (no necesita internet).

const SECCIONES_REPORTE = [
    { id: 'resumen',   titulo: 'Resumen e indicadores',                 detalle: 'Pagos, rechazos, comprobaciones, días promedio y lo pendiente en este momento' },
    { id: 'tiempo',    titulo: 'Montos en el tiempo',                   detalle: 'Pagos autorizados y comprobaciones aprobadas por día, semana o mes' },
    { id: 'forma',     titulo: 'Pagos por forma de pago',               detalle: 'Gráfica y tabla con monto, número de pagos y porcentaje' },
    { id: 'personas',  titulo: 'Actividad de cada persona de Finanzas', detalle: 'Gráfica de movimientos y tabla con montos y tiempos' },
    { id: 'concepto',  titulo: 'Gastos por concepto',                   detalle: 'Los 10 conceptos con más gasto solicitado' },
    { id: 'area',      titulo: 'Gastos por área',                       detalle: 'Gasto solicitado por cada área' },
    { id: 'pendiente', titulo: 'Pendientes en este momento',            detalle: 'Por pagar, comprobaciones por revisar y atrasadas de pago' },
    { id: 'bitacora',  titulo: 'Bitácora de movimientos',               detalle: 'Detalle de cada movimiento de Finanzas' }
];

// Colores de marca y de las series (mismo orden validado que las graficas de la pagina)
const C = { verde: '1E5631', verdeOsc: '0C2F1B', claro: '7CC242', fondo: 'FBFBF8', gris: '4B5563', linea: 'D5E2D6',
    pago: '257DE0', comprobado: 'F47230', rechazo: '00B894', devuelta: 'F2A600', alerta: 'B91C1C' };
const FUENTE = 'Arial';

function hoyTexto() { return new Date().toLocaleDateString('es-MX', { day: '2-digit', month: 'long', year: 'numeric' }); }
function dinero(v) { return '$' + (v || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

// ---------------------------------------------------------------- Datos (mismos filtros que la pagina)
function datosReporte() {
    const rango = rangoDireccion();
    const persona = document.getElementById('d-persona').value;
    const movs = MOVS.filter(m => enRango(m.fecha, rango) && pasaFiltros(m.r) && (!persona || m.usuario === persona));
    const de = a => movs.filter(m => m.accion === a);
    const suma = l => l.reduce((t, m) => t + m.monto, 0);
    const pagos = de('PAGO_AUTORIZADO'), rech = de('PAGO_RECHAZADO'), apr = de('COMPROBACION_APROBADA'), dev = de('COMPROBACION_DEVUELTA');
    const gastos = SOLICITUDES_D.filter(r => estadoPagoDe(r) !== 'CANCELADA' && pasaFiltros(r) && enRango(convertirFechaMX(r.fechaSolicitud), rango));

    // Filtros en texto (para la portada y el pie de cada lamina)
    const sel = id => { const s = document.getElementById(id); return s.value ? s.options[s.selectedIndex].text : ''; };
    const periodo = rango.desde
        ? `${rango.texto}: ${formatoFechaCorta(rango.desde)} al ${formatoFechaCorta(new Date(rango.hasta - 86400000))}`
        : 'Todas las fechas';
    const filtros = [sel('d-persona') && `Persona: ${sel('d-persona')}`, sel('d-forma') && `Forma de pago: ${sel('d-forma')}`,
        sel('d-area') && `Área: ${sel('d-area')}`].filter(Boolean);

    // Por forma de pago
    const formas = {};
    pagos.forEach(m => { const f = formas[m.forma] = formas[m.forma] || { nombre: m.forma, monto: 0, n: 0 }; f.monto += m.monto; f.n++; });
    // Por persona
    const personas = {};
    movs.forEach(m => {
        const f = personas[m.usuario] = personas[m.usuario] || { nombre: m.nombre, usuario: m.usuario, pago: 0, mPago: 0, rechazo: 0, comprobado: 0, mComp: 0, devuelta: 0, dPago: [], dRev: [] };
        if (m.accion === 'PAGO_AUTORIZADO') { f.pago++; f.mPago += m.monto; if (m.diasPago != null) f.dPago.push(m.diasPago); }
        if (m.accion === 'PAGO_RECHAZADO') f.rechazo++;
        if (m.accion === 'COMPROBACION_APROBADA') { f.comprobado++; f.mComp += m.monto; }
        if (m.accion === 'COMPROBACION_DEVUELTA') f.devuelta++;
        if ((m.accion === 'COMPROBACION_APROBADA' || m.accion === 'COMPROBACION_DEVUELTA') && m.diasRevision != null) f.dRev.push(m.diasRevision);
    });
    // Gastos agrupados
    const agrupar = campo => {
        const g = {};
        gastos.forEach(r => { const k = r[campo] || 'SIN DATO'; const f = g[k] = g[k] || { nombre: k, monto: 0, n: 0 }; f.monto += monto(r); f.n++; });
        return Object.values(g).sort((a, b) => b.monto - a.monto);
    };
    // Pendientes en este momento (todas las fechas)
    const ahora = SOLICITUDES_D.filter(pasaFiltros).map(r => ({ r, est: estadoSolicitud(r) }));

    return {
        rango, periodo, filtros, movs, pagos, rech, apr, dev, gastos,
        totPagos: suma(pagos), totRech: suma(rech), totApr: suma(apr), totGastos: gastos.reduce((t, r) => t + monto(r), 0),
        dPago: promedio(pagos.map(m => m.diasPago).filter(v => v != null)),
        dRev: promedio([...apr, ...dev].map(m => m.diasRevision).filter(v => v != null)),
        formas: Object.values(formas).sort((a, b) => b.monto - a.monto),
        personas: Object.values(personas).sort((a, b) => (b.pago + b.rechazo + b.comprobado + b.devuelta) - (a.pago + a.rechazo + a.comprobado + a.devuelta)),
        conceptos: agrupar('conceptoPago'), areas: agrupar('area'),
        porPagar: ahora.filter(x => x.est.estado === 'PAGO_PENDIENTE'),
        porRevisar: ahora.filter(x => x.est.estado === 'REVISION'),
        atrasadas: ahora.filter(x => x.est.vencida)
    };
}

// Grupos por dia, semana o mes (igual que la grafica de la pagina)
function gruposTiempo(d) {
    const todas = [...d.pagos, ...d.apr];
    if (!todas.length) return null;
    const inicio = d.rango.desde || new Date(Math.min(...todas.map(m => +inicioDelDia(m.fecha))));
    const fin = new Date(Math.min(+(d.rango.hasta || new Date()), +sumarDias(new Date(), 1)));
    const dias = Math.max(1, Math.round((fin - inicio) / 86400000));
    const unidad = dias <= 45 ? 'día' : dias <= 200 ? 'semana' : 'mes';
    const clave = f => { const x = inicioDelDia(f); if (unidad === 'semana') x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); if (unidad === 'mes') x.setDate(1); return +x; };
    const grupos = [], indice = {};
    for (let x = new Date(clave(inicio)); x < fin;) {
        indice[+x] = grupos.length;
        grupos.push({ fecha: new Date(x), pago: 0, comp: 0 });
        if (unidad === 'día') x.setDate(x.getDate() + 1); else if (unidad === 'semana') x.setDate(x.getDate() + 7); else x.setMonth(x.getMonth() + 1);
    }
    d.pagos.forEach(m => { const g = grupos[indice[clave(m.fecha)]]; if (g) g.pago += m.monto; });
    d.apr.forEach(m => { const g = grupos[indice[clave(m.fecha)]]; if (g) g.comp += m.monto; });
    const etiqueta = g => unidad === 'mes' ? g.fecha.toLocaleDateString('es-MX', { month: 'short', year: '2-digit' })
        : g.fecha.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' });
    return { unidad, etiquetas: grupos.map(etiqueta), pago: grupos.map(g => Math.round(g.pago * 100) / 100), comp: grupos.map(g => Math.round(g.comp * 100) / 100) };
}

// Logo como imagen incrustada (si no se puede leer, la portada va sin logo)
async function logoDataURL() {
    try {
        const img = document.querySelector('.panel-titulo img');
        if (!img || !img.complete || !img.naturalWidth) return null;
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        c.getContext('2d').drawImage(img, 0, 0);
        return { data: c.toDataURL('image/jpeg', 0.9), w: img.naturalWidth, h: img.naturalHeight };
    } catch (e) { return null; }
}

// ---------------------------------------------------------------- Construccion de la presentacion
async function construirPresentacion(opciones) {
    const d = datosReporte();
    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_WIDE';                    // 13.33 x 7.5 pulgadas (16:9)
    pptx.author = (obtenerSesion() || {}).nombre || 'Finanzas PIBE';
    pptx.company = 'PIBE LOGISTIC';
    pptx.title = opciones.titulo;
    const W = 13.33;
    const logo = await logoDataURL();
    const pie = `${d.periodo}${d.filtros.length ? ' · ' + d.filtros.join(' · ') : ''}`;
    let numero = 1;

    pptx.defineSlideMaster({
        title: 'CONTENIDO',
        background: { color: C.fondo },
        objects: [
            { rect: { x: 0, y: 0, w: W, h: 0.12, fill: { color: C.verde } } },
            { text: { text: 'PIBE LOGISTIC · ' + opciones.titulo, options: { x: 0.5, y: 7.0, w: 8, h: 0.3, fontFace: FUENTE, fontSize: 9, color: '8A968F' } } }
        ],
        slideNumber: { x: 12.3, y: 7.0, w: 0.6, h: 0.3, fontFace: FUENTE, fontSize: 9, color: '8A968F' }
    });

    const lamina = (titulo, subtitulo) => {
        const s = pptx.addSlide({ masterName: 'CONTENIDO' });
        s.addText(titulo, { x: 0.5, y: 0.3, w: W - 1, h: 0.6, fontFace: FUENTE, fontSize: 26, bold: true, color: C.verdeOsc });
        s.addText(subtitulo || pie, { x: 0.5, y: 0.88, w: W - 1, h: 0.35, fontFace: FUENTE, fontSize: 11, color: C.gris });
        numero++;
        return s;
    };
    const sinDatos = (s, texto) => s.addText(texto, { x: 0.5, y: 3.2, w: W - 1, h: 0.8, fontFace: FUENTE, fontSize: 18, color: C.gris, align: 'center' });
    const tablaOpc = { x: 0.5, fontFace: FUENTE, fontSize: 10.5, color: '1F2937', border: { type: 'solid', pt: 0.5, color: C.linea }, rowH: 0.3, autoPage: false };
    const enc = textos => textos.map(t => ({ text: t, options: { bold: true, color: 'FFFFFF', fill: { color: C.verde }, fontSize: 10.5 } }));
    const der = v => ({ text: String(v), options: { align: 'right' } });

    // ---- Portada
    const portada = pptx.addSlide();
    portada.background = { color: C.verdeOsc };
    portada.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.25, h: 7.5, fill: { color: C.claro } });
    if (logo) {
        const h = 1.3, w = Math.min(3.2, h * logo.w / logo.h);
        portada.addShape(pptx.ShapeType.roundRect, { x: 0.9, y: 0.8, w: w + 0.4, h: h + 0.4, fill: { color: 'FFFFFF' }, rectRadius: 0.12 });
        portada.addImage({ data: logo.data, x: 1.1, y: 1.0, w, h });
    }
    portada.addText(opciones.titulo.toUpperCase(), { x: 0.9, y: 2.9, w: 11.5, h: 1.2, fontFace: FUENTE, fontSize: 40, bold: true, color: 'FFFFFF' });
    portada.addShape(pptx.ShapeType.rect, { x: 0.9, y: 4.15, w: 2.2, h: 0.06, fill: { color: C.claro } });
    portada.addText([
        { text: d.periodo, options: { fontSize: 20, color: 'D9EBDD', breakLine: true } },
        { text: d.filtros.length ? d.filtros.join('   ·   ') : 'Todas las personas, formas de pago y áreas', options: { fontSize: 14, color: 'A9CDB3', breakLine: true } },
        { text: `Generado el ${hoyTexto()} por ${pptx.author}`, options: { fontSize: 12, color: '8FB59B' } }
    ], { x: 0.9, y: 4.4, w: 11.5, h: 1.6, fontFace: FUENTE, valign: 'top', paraSpaceAfter: 6 });
    portada.addText('Pequeñas acciones, generan grandes cambios.', { x: 0.9, y: 6.6, w: 11.5, h: 0.4, fontFace: FUENTE, fontSize: 12, italic: true, color: C.claro });

    const quiere = id => opciones.secciones.includes(id);

    // ---- Resumen
    if (quiere('resumen')) {
        const s = lamina('Resumen del periodo');
        const tiles = [
            ['Pagos autorizados', dinero(d.totPagos), `${d.pagos.length} pagos`, C.pago],
            ['Pagos rechazados', String(d.rech.length), dinero(d.totRech), C.alerta],
            ['Comprobaciones aprobadas', String(d.apr.length), dinero(d.totApr), C.verde],
            ['Comprobaciones devueltas', String(d.dev.length), (d.apr.length + d.dev.length) ? `${Math.round(100 * d.dev.length / (d.apr.length + d.dev.length))}% de las revisadas` : '—', C.devuelta],
            ['Días para pagar', textoDias(d.dPago), 'promedio, de la solicitud al pago', C.gris],
            ['Días para revisar', textoDias(d.dRev), 'promedio, del envío a la respuesta', C.gris]
        ];
        tiles.forEach((t, i) => {
            const x = 0.5 + (i % 3) * 4.15, y = 1.5 + Math.floor(i / 3) * 2.0;
            s.addShape(pptx.ShapeType.rect, { x, y, w: 3.95, h: 1.8, fill: { color: 'FFFFFF' }, line: { color: C.linea, width: 1 } });
            s.addShape(pptx.ShapeType.rect, { x, y, w: 3.95, h: 0.08, fill: { color: t[3] } });
            s.addText(t[0].toUpperCase(), { x: x + 0.2, y: y + 0.2, w: 3.6, h: 0.35, fontFace: FUENTE, fontSize: 11, bold: true, color: C.gris });
            s.addText(t[1], { x: x + 0.2, y: y + 0.55, w: 3.6, h: 0.7, fontFace: FUENTE, fontSize: 28, bold: true, color: C.verdeOsc });
            s.addText(t[2], { x: x + 0.2, y: y + 1.25, w: 3.6, h: 0.4, fontFace: FUENTE, fontSize: 11, color: C.gris });
        });
        s.addText([
            { text: 'En este momento: ', options: { bold: true, color: C.verdeOsc } },
            { text: `${d.porPagar.length} solicitudes por pagar (${dinero(d.porPagar.reduce((t, x) => t + monto(x.r), 0))})   ·   ` },
            { text: `${d.porRevisar.length} comprobaciones esperando revisión   ·   ` },
            { text: `${d.atrasadas.length} atrasadas de pago (${dinero(d.atrasadas.reduce((t, x) => t + monto(x.r), 0))})` }
        ], { x: 0.5, y: 5.65, w: W - 1, h: 0.5, fontFace: FUENTE, fontSize: 13, color: C.gris, fill: { color: 'F3F4F1' } });
        s.addText(`Gasto total solicitado en el periodo: ${dinero(d.totGastos)} en ${d.gastos.length} solicitudes.`,
            { x: 0.5, y: 6.25, w: W - 1, h: 0.4, fontFace: FUENTE, fontSize: 13, color: C.gris });
    }

    // ---- En el tiempo
    if (quiere('tiempo')) {
        const g = gruposTiempo(d);
        const s = lamina('Montos autorizados y comprobados en el tiempo');
        if (!g) sinDatos(s, 'Sin pagos ni comprobaciones en este periodo.');
        else {
            s.addChart(pptx.ChartType.line, [
                { name: 'Pagos autorizados', labels: g.etiquetas, values: g.pago },
                { name: 'Comprobaciones aprobadas', labels: g.etiquetas, values: g.comp }
            ], {
                x: 0.5, y: 1.4, w: W - 1, h: 5.4, chartColors: [C.pago, C.comprobado], lineSize: 2, lineDataSymbol: 'circle', lineDataSymbolSize: 6,
                showLegend: true, legendPos: 't', legendFontFace: FUENTE, legendFontSize: 12,
                catAxisLabelFontFace: FUENTE, catAxisLabelFontSize: 10, catAxisLabelColor: C.gris, catAxisLineShow: true,
                valAxisLabelFontFace: FUENTE, valAxisLabelFontSize: 10, valAxisLabelColor: C.gris, valAxisLabelFormatCode: '$#,##0',
                valGridLine: { color: 'E5E7EB', size: 0.5 }, showTitle: true, title: `Monto por ${g.unidad}`, titleFontFace: FUENTE, titleFontSize: 12, titleColor: C.gris
            });
        }
    }

    // ---- Forma de pago
    if (quiere('forma')) {
        const s = lamina('Pagos autorizados por forma de pago');
        if (!d.formas.length) sinDatos(s, 'Sin pagos autorizados en este periodo.');
        else {
            const top = d.formas.slice(0, 8).reverse();
            s.addChart(pptx.ChartType.bar, [{ name: 'Monto autorizado', labels: top.map(f => f.nombre), values: top.map(f => Math.round(f.monto * 100) / 100) }], {
                x: 0.5, y: 1.4, w: 7.4, h: 5.4, barDir: 'bar', chartColors: [C.pago], barGapWidthPct: 60,
                catAxisLabelFontFace: FUENTE, catAxisLabelFontSize: 10, catAxisLabelColor: '1F2937',
                valAxisLabelFontFace: FUENTE, valAxisLabelFontSize: 9, valAxisLabelColor: C.gris, valAxisLabelFormatCode: '$#,##0',
                valGridLine: { color: 'E5E7EB', size: 0.5 }, showValue: true, dataLabelFormatCode: '$#,##0', dataLabelFontSize: 9, dataLabelColor: C.gris, showLegend: false
            });
            const filas = [enc(['Forma de pago', 'Pagos', 'Monto', '%'])];
            d.formas.forEach(f => filas.push([f.nombre, der(f.n), der(dinero(f.monto)), der((d.totPagos ? Math.round(100 * f.monto / d.totPagos) : 0) + '%')]));
            filas.push([{ text: 'TOTAL', options: { bold: true } }, der(d.pagos.length), { text: dinero(d.totPagos), options: { bold: true, align: 'right' } }, der('100%')]);
            s.addTable(filas, { ...tablaOpc, x: 8.2, y: 1.45, w: 4.63, colW: [1.8, 0.8, 1.45, 0.58], fontSize: 9.5 });
        }
    }

    // ---- Personas
    if (quiere('personas')) {
        const s = lamina('Actividad de cada persona de Finanzas', 'Número de movimientos · ' + pie);
        if (!d.personas.length) sinDatos(s, 'Finanzas no tiene movimientos en este periodo.');
        else {
            const etiquetas = d.personas.map(p => p.nombre.split(' ').slice(0, 2).join(' '));
            s.addChart(pptx.ChartType.bar, [
                { name: 'Pagos autorizados', labels: etiquetas, values: d.personas.map(p => p.pago) },
                { name: 'Comprobaciones aprobadas', labels: etiquetas, values: d.personas.map(p => p.comprobado) },
                { name: 'Rechazos', labels: etiquetas, values: d.personas.map(p => p.rechazo) },
                { name: 'Devueltas', labels: etiquetas, values: d.personas.map(p => p.devuelta) }
            ], {
                x: 0.5, y: 1.4, w: W - 1, h: 5.4, barDir: 'col', barGrouping: 'clustered', barGapWidthPct: 80,
                chartColors: [C.pago, C.comprobado, C.rechazo, C.devuelta], showLegend: true, legendPos: 't', legendFontFace: FUENTE, legendFontSize: 12,
                catAxisLabelFontFace: FUENTE, catAxisLabelFontSize: 11, catAxisLabelColor: '1F2937',
                valAxisLabelFontFace: FUENTE, valAxisLabelFontSize: 10, valAxisLabelColor: C.gris, valGridLine: { color: 'E5E7EB', size: 0.5 },
                showValue: true, dataLabelFontSize: 9, dataLabelColor: C.gris
            });
            const t = lamina('Detalle por persona de Finanzas');
            const filas = [enc(['Persona', 'Pagos', 'Monto autorizado', 'Rechazos', 'Comprob. aprobadas', 'Monto comprobado', 'Devueltas', 'Días pagar', 'Días revisar'])];
            d.personas.forEach(p => filas.push([p.nombre, der(p.pago), der(dinero(p.mPago)), der(p.rechazo), der(p.comprobado), der(dinero(p.mComp)), der(p.devuelta),
                der(textoDias(promedio(p.dPago))), der(textoDias(promedio(p.dRev)))]));
            t.addTable(filas, { ...tablaOpc, y: 1.45, w: W - 1, colW: [3.3, 0.8, 1.6, 0.95, 1.35, 1.6, 0.95, 0.89, 0.89] });
        }
    }

    // ---- Gastos por concepto y por area
    const graficaGastos = (titulo, lista, vacio) => {
        const s = lamina(titulo, `${dinero(d.totGastos)} en ${d.gastos.length} solicitudes · ${pie}`);
        if (!lista.length) return sinDatos(s, vacio);
        let filas = lista;
        if (filas.length > 10) {
            const resto = filas.slice(9);
            filas = [...filas.slice(0, 9), { nombre: `Otros (${resto.length})`, monto: resto.reduce((t, f) => t + f.monto, 0), n: resto.reduce((t, f) => t + f.n, 0) }];
        }
        const orden = filas.slice().reverse();
        s.addChart(pptx.ChartType.bar, [{ name: 'Gasto solicitado', labels: orden.map(f => `${f.nombre} (${f.n})`), values: orden.map(f => Math.round(f.monto * 100) / 100) }], {
            x: 0.5, y: 1.4, w: W - 1, h: 5.4, barDir: 'bar', chartColors: [C.pago], barGapWidthPct: 55,
            catAxisLabelFontFace: FUENTE, catAxisLabelFontSize: 11, catAxisLabelColor: '1F2937',
            valAxisLabelFontFace: FUENTE, valAxisLabelFontSize: 9, valAxisLabelColor: C.gris, valAxisLabelFormatCode: '$#,##0',
            valGridLine: { color: 'E5E7EB', size: 0.5 }, showValue: true, dataLabelFormatCode: '$#,##0', dataLabelFontSize: 10, dataLabelColor: C.gris, showLegend: false
        });
    };
    if (quiere('concepto')) graficaGastos('Gastos solicitados por concepto', d.conceptos, 'Sin gastos en este periodo.');
    if (quiere('area')) graficaGastos('Gastos solicitados por área', d.areas, 'Sin gastos en este periodo.');

    // ---- Pendientes ahora
    if (quiere('pendiente')) {
        const s = lamina('Pendientes en este momento', `Al ${hoyTexto()} · todas las fechas${d.filtros.length ? ' · ' + d.filtros.join(' · ') : ''}`);
        const bloque = (x, titulo, lista, color, texto) => {
            s.addShape(pptx.ShapeType.rect, { x, y: 1.45, w: 4.0, h: 0.08, fill: { color } });
            s.addText(`${titulo}: ${lista.length}`, { x, y: 1.55, w: 4.0, h: 0.4, fontFace: FUENTE, fontSize: 14, bold: true, color: C.verdeOsc });
            s.addText(dinero(lista.reduce((t, i) => t + monto(i.r), 0)), { x, y: 1.95, w: 4.0, h: 0.35, fontFace: FUENTE, fontSize: 12, color: C.gris });
            const filas = [enc(['Folio', 'Persona', 'Monto'])];
            lista.slice(0, 12).forEach(i => filas.push([i.r.noControlDireccion, (i.r.solicitante || '').split(' ').slice(0, 2).join(' ') + (texto ? texto(i) : ''), der(dinero(monto(i.r)))]));
            if (lista.length > 12) filas.push([{ text: `… y ${lista.length - 12} más`, options: { italic: true, color: C.gris } }, '', '']);
            if (lista.length) s.addTable(filas, { ...tablaOpc, x, y: 2.4, w: 4.0, colW: [1.55, 1.45, 1.0], fontSize: 9, rowH: 0.27 });
            else s.addText('✓ Ninguna', { x, y: 2.4, w: 4.0, h: 0.4, fontFace: FUENTE, fontSize: 12, color: C.gris });
        };
        bloque(0.5, 'Por pagar', d.porPagar, C.devuelta);
        bloque(4.66, 'Comprobaciones por revisar', d.porRevisar, C.pago);
        bloque(8.82, 'Atrasadas de pago', d.atrasadas.sort((a, b) => b.est.diasAtraso - a.est.diasAtraso), C.alerta, i => ` · ${i.est.diasAtraso} d`);
    }

    // ---- Bitacora (paginada)
    if (quiere('bitacora')) {
        const lista = d.movs.slice(0, opciones.filasBitacora);
        const porLamina = 14;
        const paginas = Math.max(1, Math.ceil(lista.length / porLamina));
        for (let p = 0; p < paginas; p++) {
            const parte = lista.slice(p * porLamina, (p + 1) * porLamina);
            const s = lamina(`Bitácora de movimientos${paginas > 1 ? ` (${p + 1} de ${paginas})` : ''}`,
                `${d.movs.length} movimientos en total${d.movs.length > lista.length ? `, se muestran los ${lista.length} más recientes` : ''} · ${pie}`);
            if (!parte.length) { sinDatos(s, 'Sin movimientos de Finanzas en este periodo.'); break; }
            const filas = [enc(['Fecha', 'Persona de Finanzas', 'Movimiento', 'Folio', 'Solicitante', 'Forma de pago', 'Monto', 'Comentario'])];
            parte.forEach(m => filas.push([
                m.fecha.toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }), m.nombre.split(' ').slice(0, 3).join(' '),
                MOVIMIENTOS_FINANZAS[m.accion].texto, m.r.noControlDireccion, (m.r.solicitante || '').split(' ').slice(0, 3).join(' '),
                m.forma, der(dinero(m.monto)), (m.texto || '').slice(0, 60)
            ]));
            s.addTable(filas, { ...tablaOpc, y: 1.4, w: W - 1, colW: [1.25, 1.85, 1.6, 1.55, 1.8, 1.55, 1.0, 1.73], fontSize: 8.5, rowH: 0.34 });
        }
    }
    return pptx;
}

// ---------------------------------------------------------------- Ventana para elegir
function abrirReportePresentacion() {
    if (typeof PptxGenJS === 'undefined') { alert('No se pudo cargar la herramienta de presentaciones. Recarga la página.'); return; }
    if (!SOLICITUDES_D.length && !MOVS.length) { alert('Todavía no hay datos cargados. Espera a que termine de cargar o presiona ACTUALIZAR.'); return; }
    const d = datosReporte();
    const capa = abrirCapa(`
        <div class="sg-cab"><b>📊 Generar presentación (PowerPoint)</b><button class="sg-x" data-cerrar title="Cerrar">✕</button></div>
        <div class="sg-cuerpo">
            <div class="sg-mensaje sg-mensaje-azul">
                Se usan los filtros que tienes puestos en la página:<br>
                <b>${escD(d.periodo)}</b>${d.filtros.length ? '<br>' + d.filtros.map(escD).join(' · ') : ' · todas las personas, formas de pago y áreas'}<br>
                <small>${d.movs.length} movimientos de Finanzas · ${d.gastos.length} solicitudes. Para cambiarlos, cierra esta ventana y ajusta los filtros.</small>
            </div>
            <label class="sg-campo"><span>Título de la presentación</span>
                <input type="text" data-titulo value="Reporte de actividad de Finanzas" maxlength="80"></label>
            <div class="sg-campo"><span>¿Qué quieres incluir?</span>
                <div class="rep-opciones">
                    ${SECCIONES_REPORTE.map(sp => `<label class="rep-opcion"><input type="checkbox" value="${sp.id}" checked>
                        <span><b>${escD(sp.titulo)}</b><i>${escD(sp.detalle)}</i></span></label>`).join('')}
                </div>
                <div class="rep-botones"><button type="button" class="sg-chip" data-todas>Marcar todas</button><button type="button" class="sg-chip" data-ninguna>Quitar todas</button></div>
            </div>
            <label class="sg-campo" data-caja-bitacora><span>Filas de la bitácora</span>
                <select data-filas><option value="28">Las 28 más recientes (2 láminas)</option><option value="70" selected>Las 70 más recientes (5 láminas)</option><option value="140">Las 140 más recientes (10 láminas)</option><option value="100000">Todas</option></select></label>
            <div class="sg-error oculto-sg"></div>
            <div class="sg-trabajando oculto-sg"></div>
        </div>
        <div class="sg-pie">
            <button class="sg-boton sg-boton-sec" data-cerrar>Cancelar</button>
            <button class="sg-boton sg-boton-verde" data-generar>⬇ Descargar presentación</button>
        </div>`, 'sg-caja rep-caja');
    capa.querySelectorAll('[data-cerrar]').forEach(b => b.onclick = cerrarCapa);
    const casillas = () => [...capa.querySelectorAll('.rep-opcion input')];
    const ajustar = () => { capa.querySelector('[data-caja-bitacora]').style.display = capa.querySelector('.rep-opcion input[value="bitacora"]').checked ? '' : 'none'; };
    casillas().forEach(c => c.onchange = ajustar);
    capa.querySelector('[data-todas]').onclick = () => { casillas().forEach(c => c.checked = true); ajustar(); };
    capa.querySelector('[data-ninguna]').onclick = () => { casillas().forEach(c => c.checked = false); ajustar(); };
    capa.querySelector('[data-generar]').onclick = async () => {
        const error = capa.querySelector('.sg-error');
        const secciones = casillas().filter(c => c.checked).map(c => c.value);
        const titulo = capa.querySelector('[data-titulo]').value.trim() || 'Reporte de actividad de Finanzas';
        if (!secciones.length) { error.textContent = 'Marca al menos una sección.'; error.classList.remove('oculto-sg'); return; }
        error.classList.add('oculto-sg');
        ocupado(capa, true, 'Armando la presentación...');
        try {
            const pptx = await construirPresentacion({ titulo, secciones, filasBitacora: +capa.querySelector('[data-filas]').value });
            const periodo = (document.getElementById('d-periodo').selectedOptions[0].text || 'periodo').replace(/[^A-Za-z0-9áéíóúñÁÉÍÓÚÑ ]/g, '').trim().replace(/\s+/g, '_');
            await pptx.writeFile({ fileName: `Reporte_Finanzas_${periodo}_${new Date().toISOString().slice(0, 10)}.pptx` });
            cerrarCapa();
        } catch (e) {
            console.error(e);
            ocupado(capa, false);
            error.textContent = 'No se pudo generar: ' + e.message;
            error.classList.remove('oculto-sg');
        }
    };
}
