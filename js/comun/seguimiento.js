// SEGUIMIENTO DE SOLICITUDES: PAGO, COMPROBACION Y ARCHIVOS
//
// Lo usan el CONTROL DE SOLICITUDES (el solicitante) y el PANEL ADMIN (Finanzas).
//
// En Firebase:
//   solicitudes/<folio>/estadoPago            PENDIENTE | PAGADA | RECHAZADA | CANCELADA
//   solicitudes/<folio>/statusComprobacion    "" | EN REVISION | DEVUELTA | COMPROBADA
//   solicitudes/<folio>/archivos/<id>         datos de cada archivo (sin el contenido)
//   solicitudes/<folio>/historial/<id>        cada paso: quien, cuando y comentario
//   comprobantes/<folio>/<id>                 el contenido del archivo (imagen o PDF)
//
// Los archivos van en un nodo aparte para que las listas no descarguen las imagenes.

const NODO_COMPROBANTES = 'comprobantes';
const MAX_ARCHIVOS_COMPROBACION = 5;
const MAX_BYTES_PDF = 3 * 1024 * 1024;      // 3 MB por PDF
const LADO_MAXIMO_IMAGEN = 2000;            // px: suficiente para leer un ticket o factura
const LADO_MINIMO_LEGIBLE = 900;            // px: menos que esto suele no leerse bien
const TIEMPO_ESPERA_ARCHIVOS = 90000;       // subir archivos tarda mas que guardar datos

const COMENTARIOS_RAPIDOS = [
    'La imagen no se ve claramente, vuelve a tomar la foto',
    'Falta la factura',
    'Falta el ticket o comprobante de pago',
    'El monto no coincide con lo solicitado',
    'La factura no está a nombre de la empresa'
];

function escS(texto) {
    return String(texto == null ? '' : texto).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function claveNodoFolio(folio) {
    return String(folio || '').replace(/[.#$\[\]\/]/g, '_');
}

function idUnico() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function tamanoLegible(bytes) {
    if (!bytes) return '';
    if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
    return (bytes / 1024 / 1024).toLocaleString('es-MX', { maximumFractionDigits: 1 }) + ' MB';
}

function fechaHoraCorta(iso) {
    const d = iso ? new Date(iso) : null;
    if (!d || isNaN(d)) return '';
    return d.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' +
        d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
}

function montoDe(reg) {
    return Number(String(reg.total || '0').replace(/[^0-9.-]/g, '')) || 0;
}

function listaArchivos(reg) {
    return Object.entries(reg.archivos || {}).filter(([, a]) => a)
        .map(([id, a]) => ({ id, ...a })).sort((a, b) => String(a.subido).localeCompare(String(b.subido)));
}

function historialOrdenado(reg) {
    return Object.values(reg.historial || {}).filter(Boolean).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
}

// Ultimo comentario de Finanzas al devolver o rechazar
function ultimoComentario(reg, acciones) {
    const lista = historialOrdenado(reg).filter(e => acciones.includes(e.accion));
    return lista.length ? lista[lista.length - 1] : null;
}

// ---------------------------------------------------------------- Escritura en Firebase
function eventoHistorial(accion, texto) {
    const s = (typeof obtenerSesion === 'function' && obtenerSesion()) || {};
    return { fecha: new Date().toISOString(), usuario: s.usuario || '', nombre: s.nombre || '', area: s.area || '', accion, texto: texto || '' };
}

function aplicarCambiosLocales(reg, cambios) {
    Object.keys(cambios).forEach(ruta => {
        const partes = ruta.split('/');
        let o = reg;
        partes.slice(0, -1).forEach(p => o = o[p] = (o[p] && typeof o[p] === 'object') ? o[p] : {});
        if (cambios[ruta] === null) delete o[partes[partes.length - 1]];
        else o[partes[partes.length - 1]] = cambios[ruta];
    });
    return reg;
}

// Guarda la version nueva en la copia local de esta computadora (Control de Solicitudes)
function actualizarCacheLocal(reg) {
    if (typeof obtenerRegistros !== 'function') return;
    const lista = obtenerRegistros();
    const i = lista.findIndex(r => r.noControlDireccion === reg.noControlDireccion);
    if (i < 0) return;
    lista[i] = reg;
    guardarRegistros(lista);
}

// Lee la solicitud de Firebase, revisa que el cambio siga siendo valido (por si otra persona
// ya la movio) y guarda los cambios junto con un paso en el historial.
// validar(reg) devuelve un texto de error o nada.
async function cambiarSeguimiento(folio, { validar, cambios, accion, texto, extraRaiz }) {
    const db = obtenerBaseDatos();
    if (!db) throw new Error('Se necesita conexión con Firebase para hacer este cambio.');
    const clave = claveNodoFolio(folio);
    const foto = await conTiempoLimite(db.ref('solicitudes').child(clave).once('value'));
    const reg = foto.val();
    if (!reg) throw new Error('La solicitud ' + folio + ' no existe en la nube.');
    const error = validar ? validar(reg) : '';
    if (error) throw new Error(error);

    const cambiosFinales = typeof cambios === 'function' ? cambios(reg) : { ...(cambios || {}) };
    const evento = eventoHistorial(accion, texto);
    const idEvento = idUnico();
    const raiz = {};
    Object.keys(cambiosFinales).forEach(k => raiz[`solicitudes/${clave}/${k}`] = cambiosFinales[k]);
    raiz[`solicitudes/${clave}/historial/${idEvento}`] = evento;
    Object.assign(raiz, extraRaiz || {});
    const pesado = Object.keys(extraRaiz || {}).some(k => k.startsWith(NODO_COMPROBANTES));
    await Promise.race([
        db.ref('/').update(raiz),
        new Promise((_, no) => setTimeout(() => no(new Error('Firebase no respondió a tiempo')), pesado ? TIEMPO_ESPERA_ARCHIVOS : TIEMPO_ESPERA_FIREBASE))
    ]);

    aplicarCambiosLocales(reg, cambiosFinales);
    reg.historial = reg.historial || {};
    reg.historial[idEvento] = evento;
    actualizarCacheLocal(reg);
    return reg;
}

// ---------------------------------------------------------------- Acciones de Finanzas
const seguimiento = {
    autorizarPago(folio, fechaPago, referencia) {
        return cambiarSeguimiento(folio, {
            validar: r => estadoPagoDe(r) !== 'PENDIENTE' ? 'Esta solicitud ya no está pendiente de pago (otra persona ya la atendió). Actualiza el panel.' : '',
            cambios: () => {
                const s = obtenerSesion() || {};
                return { estadoPago: 'PAGADA', fechaPago, referenciaPago: referencia || '', pagadoPor: s.usuario || '', fechaMarcaPago: new Date().toISOString() };
            },
            accion: 'PAGO_AUTORIZADO',
            texto: `Pago autorizado con fecha ${fechaPago}` + (referencia ? `. Referencia: ${referencia}` : '')
        });
    },
    rechazarPago(folio, motivo) {
        return cambiarSeguimiento(folio, {
            validar: r => estadoPagoDe(r) !== 'PENDIENTE' ? 'Esta solicitud ya no está pendiente de pago. Actualiza el panel.' : '',
            cambios: () => ({ estadoPago: 'RECHAZADA', motivoRechazo: motivo, fechaRechazo: fechaHoyMX(), rechazadoPor: (obtenerSesion() || {}).usuario || '' }),
            accion: 'PAGO_RECHAZADO',
            texto: motivo
        });
    },
    // Deshacer un pago o un rechazo marcado por error
    regresarAPendiente(folio, nota) {
        return cambiarSeguimiento(folio, {
            validar: r => {
                const p = estadoPagoDe(r);
                if (p === 'PENDIENTE') return 'La solicitud ya está pendiente de pago.';
                if (p === 'CANCELADA') return 'La solicitud fue cancelada por el solicitante.';
                if (p === 'PAGADA' && r.statusComprobacion) return 'El solicitante ya envió su comprobación; no se puede regresar a pendiente de pago.';
                return '';
            },
            cambios: { estadoPago: 'PENDIENTE', fechaPago: '', referenciaPago: '', pagadoPor: '' },
            accion: 'REGRESADA_A_PENDIENTE',
            texto: nota || 'Regresada a pendiente de pago'
        });
    },
    aprobarComprobacion(folio, comentario) {
        return cambiarSeguimiento(folio, {
            validar: r => {
                if (estadoPagoDe(r) !== 'PAGADA') return 'Solo se pueden comprobar solicitudes pagadas.';
                if (String(r.statusComprobacion).toUpperCase() === 'COMPROBADA') return 'Esta solicitud ya está comprobada.';
                return '';
            },
            cambios: r => ({
                statusComprobacion: 'COMPROBADA',
                fechaComprobacion: fechaHoyMX(),
                diasAtrasoComprobacion: String(r.diasAtrasoEnvio || estadoSolicitud(r).diasAtraso || 0),
                comprobadoPor: (obtenerSesion() || {}).usuario || '',
                fechaMarcaComprobacion: new Date().toISOString()
            }),
            accion: 'COMPROBACION_APROBADA',
            texto: comentario || 'Comprobación aprobada'
        });
    },
    devolverComprobacion(folio, comentario) {
        return cambiarSeguimiento(folio, {
            validar: r => estadoPagoDe(r) !== 'PAGADA' ? 'Solo se pueden devolver solicitudes pagadas.' : '',
            cambios: { statusComprobacion: 'DEVUELTA', comentarioFinanzas: comentario, fechaDevolucion: fechaHoyMX() },
            accion: 'COMPROBACION_DEVUELTA',
            texto: comentario
        });
    },
    reabrirComprobacion(folio, nota) {
        return cambiarSeguimiento(folio, {
            validar: r => String(r.statusComprobacion).toUpperCase() !== 'COMPROBADA' ? 'La solicitud no está comprobada.' : '',
            cambios: r => ({
                statusComprobacion: listaArchivos(r).length ? 'EN REVISION' : '',
                fechaComprobacion: '', diasAtrasoComprobacion: '', comprobadoPor: '', fechaMarcaComprobacion: ''
            }),
            accion: 'COMPROBACION_REABIERTA',
            texto: nota || 'Comprobación reabierta'
        });
    },

    // ------------------------------------------------ Acciones del solicitante
    // nuevos: [{ nombre, tipo, tamano, datos }]  eliminar: [id]
    enviarComprobacion(folio, nuevos, eliminar, comentario) {
        const clave = claveNodoFolio(folio);
        const ahora = new Date().toISOString();
        const s = obtenerSesion() || {};
        const extra = {};
        const cambiosArchivos = {};
        (eliminar || []).forEach(id => {
            extra[`${NODO_COMPROBANTES}/${clave}/${id}`] = null;
            cambiosArchivos[`archivos/${id}`] = null;
        });
        (nuevos || []).forEach(a => {
            const id = idUnico();
            extra[`${NODO_COMPROBANTES}/${clave}/${id}`] = { nombre: a.nombre, tipo: a.tipo, tamano: a.tamano, datos: a.datos, subido: ahora, usuario: s.usuario || '' };
            cambiosArchivos[`archivos/${id}`] = { nombre: a.nombre, tipo: a.tipo, tamano: a.tamano, subido: ahora };
        });
        return cambiarSeguimiento(folio, {
            validar: r => {
                if (estadoPagoDe(r) !== 'PAGADA') return 'Solo puedes comprobar cuando Finanzas ya autorizó el pago.';
                const st = String(r.statusComprobacion || '').toUpperCase();
                if (st === 'COMPROBADA') return 'Esta solicitud ya fue comprobada.';
                if (st === 'EN REVISION') return 'Tu comprobación ya está en revisión con Finanzas.';
                const quedan = listaArchivos(r).filter(a => !(eliminar || []).includes(a.id)).length + (nuevos || []).length;
                if (quedan > MAX_ARCHIVOS_COMPROBACION) return `Solo se permiten ${MAX_ARCHIVOS_COMPROBACION} archivos por solicitud.`;
                if (quedan < 1) return 'Agrega al menos un archivo.';
                return '';
            },
            cambios: r => ({
                ...cambiosArchivos,
                statusComprobacion: 'EN REVISION',
                fechaEnvioComprobacion: fechaHoyMX(),
                diasAtrasoEnvio: String(r.diasAtrasoEnvio || estadoSolicitud(r).diasAtraso || 0)
            }),
            accion: 'COMPROBACION_ENVIADA',
            texto: (comentario ? comentario + ' · ' : '') + `${(nuevos || []).length} archivo(s) nuevo(s)` + ((eliminar || []).length ? `, ${(eliminar || []).length} quitado(s)` : ''),
            extraRaiz: extra
        });
    },
    reenviarAPago(folio, nota) {
        return cambiarSeguimiento(folio, {
            validar: r => estadoPagoDe(r) !== 'RECHAZADA' ? 'La solicitud ya no está rechazada.' : '',
            cambios: { estadoPago: 'PENDIENTE', fechaReenvio: fechaHoyMX() },
            accion: 'REENVIADA_A_PAGO',
            texto: nota
        });
    },
    cancelarSolicitud(folio, nota) {
        return cambiarSeguimiento(folio, {
            validar: r => estadoPagoDe(r) !== 'RECHAZADA' ? 'Solo se pueden cancelar solicitudes rechazadas.' : '',
            cambios: { estadoPago: 'CANCELADA', fechaCancelacion: fechaHoyMX() },
            accion: 'CANCELADA',
            texto: nota || 'Cancelada por el solicitante'
        });
    }
};

async function leerComprobantes(folio) {
    const db = obtenerBaseDatos();
    if (!db) throw new Error('Se necesita conexión con Firebase para ver los archivos.');
    const foto = await Promise.race([
        db.ref(NODO_COMPROBANTES).child(claveNodoFolio(folio)).once('value'),
        new Promise((_, no) => setTimeout(() => no(new Error('Firebase no respondió a tiempo')), TIEMPO_ESPERA_ARCHIVOS))
    ]);
    return foto.val() || {};
}

// ---------------------------------------------------------------- Preparar archivos
// Imagenes: se reducen a un maximo de 2000 px y se guardan como JPG (se siguen leyendo bien).
// PDF: se guardan tal cual, hasta 3 MB.
function leerComoDataURL(archivo) {
    return new Promise((ok, no) => {
        const lector = new FileReader();
        lector.onload = () => ok(lector.result);
        lector.onerror = () => no(new Error('No se pudo leer el archivo ' + archivo.name));
        lector.readAsDataURL(archivo);
    });
}

function bytesDeDataURL(dataURL) {
    const coma = dataURL.indexOf(',');
    return Math.floor((dataURL.length - coma - 1) * 3 / 4);
}

async function prepararArchivo(archivo) {
    const nombre = archivo.name || 'archivo';
    const esPDF = archivo.type === 'application/pdf' || /\.pdf$/i.test(nombre);
    if (esPDF) {
        if (archivo.size > MAX_BYTES_PDF) throw new Error(`"${nombre}" pesa ${tamanoLegible(archivo.size)}. El máximo para PDF es ${tamanoLegible(MAX_BYTES_PDF)}.`);
        let datos = await leerComoDataURL(archivo);
        datos = 'data:application/pdf;base64,' + datos.slice(datos.indexOf(',') + 1);
        return { nombre, tipo: 'application/pdf', tamano: archivo.size, datos, aviso: '' };
    }
    if (!/^image\/(jpeg|png|webp|gif|bmp)$/i.test(archivo.type) && !/\.(jpe?g|png|webp|gif|bmp)$/i.test(nombre)) {
        if (/\.(heic|heif)$/i.test(nombre) || /heic|heif/i.test(archivo.type)) {
            throw new Error(`"${nombre}" es una foto HEIC de iPhone. Cámbiala a JPG (o toma una captura de pantalla) y súbela de nuevo.`);
        }
        throw new Error(`"${nombre}" no es una imagen ni un PDF. Solo se aceptan imágenes (JPG, PNG) o PDF.`);
    }
    const url = URL.createObjectURL(archivo);
    try {
        const img = await new Promise((ok, no) => {
            const i = new Image();
            i.onload = () => ok(i);
            i.onerror = () => no(new Error(`No se pudo abrir la imagen "${nombre}".`));
            i.src = url;
        });
        const lado = Math.max(img.naturalWidth, img.naturalHeight);
        const escala = Math.min(1, LADO_MAXIMO_IMAGEN / lado);
        const lienzo = document.createElement('canvas');
        lienzo.width = Math.round(img.naturalWidth * escala);
        lienzo.height = Math.round(img.naturalHeight * escala);
        const ctx = lienzo.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, lienzo.width, lienzo.height);
        ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height);
        let datos = lienzo.toDataURL('image/jpeg', 0.85);
        if (bytesDeDataURL(datos) > 1.5 * 1024 * 1024) datos = lienzo.toDataURL('image/jpeg', 0.72);
        const aviso = lado < LADO_MINIMO_LEGIBLE
            ? `Imagen pequeña (${img.naturalWidth}×${img.naturalHeight} px): revisa que se lea bien o Finanzas te la regresará.` : '';
        return { nombre: nombre.replace(/\.[^.]+$/, '') + '.jpg', tipo: 'image/jpeg', tamano: bytesDeDataURL(datos), datos, aviso, ancho: lienzo.width, alto: lienzo.height };
    } finally {
        URL.revokeObjectURL(url);
    }
}

function urlParaVer(archivo) {
    if (archivo.tipo !== 'application/pdf') return archivo.datos;
    if (archivo._url) return archivo._url;
    const b = atob(archivo.datos.slice(archivo.datos.indexOf(',') + 1));
    const bytes = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) bytes[i] = b.charCodeAt(i);
    archivo._url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    return archivo._url;
}

function miniaturaHTML(archivo, clase) {
    if (archivo.tipo === 'application/pdf' || !archivo.datos) {
        return `<div class="${clase} sg-mini-pdf"><span>${archivo.tipo === 'application/pdf' ? 'PDF' : '…'}</span></div>`;
    }
    return `<img class="${clase}" src="${archivo.datos}" alt="${escS(archivo.nombre)}">`;
}

// ---------------------------------------------------------------- Ventanas (modales)
let _capaAbierta = null;

function abrirCapa(html, clase) {
    cerrarCapa();
    const capa = document.createElement('div');
    capa.className = 'sg-fondo';
    capa.innerHTML = `<div class="${clase || 'sg-caja'}" role="dialog" aria-modal="true">${html}</div>`;
    document.body.appendChild(capa);
    document.body.classList.add('sg-sin-scroll');
    _capaAbierta = capa;
    capa.addEventListener('keydown', e => { if (e.key === 'Escape' && !capa.dataset.ocupado) cerrarCapa(); });
    return capa;
}

function cerrarCapa() {
    if (_capaAbierta) {
        (_capaAbierta._urls || []).forEach(u => URL.revokeObjectURL(u));
        _capaAbierta.remove();
    }
    _capaAbierta = null;
    document.body.classList.remove('sg-sin-scroll');
}

function ocupado(capa, si, texto) {
    capa.dataset.ocupado = si ? '1' : '';
    if (!si) delete capa.dataset.ocupado;
    capa.querySelectorAll('button').forEach(b => b.disabled = !!si);
    const aviso = capa.querySelector('.sg-trabajando');
    if (aviso) { aviso.textContent = si ? (texto || 'Guardando...') : ''; aviso.classList.toggle('oculto-sg', !si); }
}

// Ventana con campos. Devuelve una promesa con { campo: valor } o null si se cancela.
// campos: [{ id, etiqueta, tipo: 'texto' | 'area' | 'fecha', valor, requerido, ayuda, rapidos: [] }]
function pedirDatos({ titulo, mensaje, campos, boton, tono, accion }) {
    return new Promise(resolver => {
        const capa = abrirCapa(`
            <div class="sg-cab sg-cab-${tono || 'verde'}"><b>${escS(titulo)}</b><button class="sg-x" data-cerrar title="Cerrar">✕</button></div>
            <div class="sg-cuerpo">
                ${mensaje ? `<div class="sg-mensaje">${mensaje}</div>` : ''}
                ${(campos || []).map(c => `
                    <label class="sg-campo">
                        <span>${escS(c.etiqueta)}${c.requerido ? ' <i>*</i>' : ''}</span>
                        ${c.tipo === 'area'
                            ? `<textarea data-campo="${c.id}" rows="4" placeholder="${escS(c.ayuda || '')}">${escS(c.valor || '')}</textarea>`
                            : `<input data-campo="${c.id}" type="${c.tipo === 'fecha' ? 'date' : 'text'}" value="${escS(c.valor || '')}" placeholder="${escS(c.ayuda || '')}">`}
                        ${c.rapidos ? `<div class="sg-rapidos">${c.rapidos.map(r => `<button type="button" class="sg-chip" data-para="${c.id}" data-texto="${escS(r)}">+ ${escS(r)}</button>`).join('')}</div>` : ''}
                    </label>`).join('')}
                <div class="sg-error oculto-sg"></div>
                <div class="sg-trabajando oculto-sg"></div>
            </div>
            <div class="sg-pie">
                <button class="sg-boton sg-boton-sec" data-cerrar>Cancelar</button>
                <button class="sg-boton sg-boton-${tono || 'verde'}" data-ok>${escS(boton || 'Aceptar')}</button>
            </div>`);
        const error = capa.querySelector('.sg-error');
        const terminar = valor => { cerrarCapa(); resolver(valor); };
        capa.querySelectorAll('[data-cerrar]').forEach(b => b.onclick = () => terminar(null));
        capa.querySelectorAll('.sg-chip').forEach(b => b.onclick = () => {
            const campo = capa.querySelector(`[data-campo="${b.dataset.para}"]`);
            campo.value = (campo.value.trim() ? campo.value.trim() + '. ' : '') + b.dataset.texto;
            campo.focus();
        });
        capa.querySelector('[data-ok]').onclick = async () => {
            const valores = {};
            for (const c of campos || []) {
                const v = capa.querySelector(`[data-campo="${c.id}"]`).value.trim();
                if (c.requerido && !v) {
                    error.textContent = `Escribe: ${c.etiqueta.toLowerCase()}.`;
                    error.classList.remove('oculto-sg');
                    capa.querySelector(`[data-campo="${c.id}"]`).focus();
                    return;
                }
                valores[c.id] = v;
            }
            if (!accion) return terminar(valores);
            // La ventana se queda abierta mientras se guarda, y muestra el error si falla
            error.classList.add('oculto-sg');
            ocupado(capa, true);
            try {
                const resultado = await accion(valores);
                terminar(resultado === undefined ? valores : resultado);
            } catch (e) {
                console.error(e);
                ocupado(capa, false);
                error.textContent = e.message;
                error.classList.remove('oculto-sg');
            }
        };
        const primero = capa.querySelector('[data-campo]');
        (primero || capa.querySelector('[data-ok]')).focus();
    });
}

function historialHTML(reg) {
    const nombres = {
        PAGO_AUTORIZADO: 'Pago autorizado', PAGO_RECHAZADO: 'Pago rechazado', REGRESADA_A_PENDIENTE: 'Regresada a pendiente de pago',
        COMPROBACION_ENVIADA: 'Comprobación enviada', COMPROBACION_DEVUELTA: 'Devuelta por Finanzas', COMPROBACION_APROBADA: 'Comprobación aprobada',
        COMPROBACION_REABIERTA: 'Comprobación reabierta', REENVIADA_A_PAGO: 'Reenviada a pago', CANCELADA: 'Cancelada', CARGADA_COMBUSTIBLE: 'Cargada por Finanzas'
    };
    const pasos = [{ fecha: reg.fechaRegistro, nombre: reg.solicitante, accion: 'CREADA', texto: 'Solicitud creada · pendiente de pago' }, ...historialOrdenado(reg)];
    return `<ol class="sg-historial">${pasos.map(p => `
        <li class="sg-paso sg-paso-${escS(p.accion)}">
            <div class="sg-paso-cab"><b>${escS(nombres[p.accion] || (p.accion === 'CREADA' ? 'Creada' : p.accion))}</b><span>${escS(fechaHoraCorta(p.fecha))}</span></div>
            ${p.texto ? `<div class="sg-paso-texto">${escS(p.texto)}</div>` : ''}
            ${p.nombre ? `<div class="sg-paso-quien">${escS(p.nombre)}</div>` : ''}
        </li>`).join('')}</ol>`;
}

// Aviso del estado (sin imprimir) que se muestra arriba de la vista de una solicitud
function avisoSeguimientoHTML(reg) {
    const est = estadoSolicitud(reg);
    const textos = {
        PAGO_PENDIENTE: 'Tu solicitud está <b>PENDIENTE DE PAGO</b>. Cuando Finanzas realice el pago verás aquí <b>PAGO AUTORIZADO</b> y podrás subir tus facturas.',
        PENDIENTE: `<b>PAGO AUTORIZADO</b> el ${escS(reg.fechaPago || '')}. Sube tus facturas o tickets (imágenes o PDF, máximo ${MAX_ARCHIVOS_COMPROBACION}) antes del ${formatoFechaCorta(est.fechaLimite)}.`,
        ATRASADA: `<b>PAGO AUTORIZADO</b> el ${escS(reg.fechaPago || '')}. El plazo para comprobar venció hace ${est.diasAtraso} día(s): sube tus facturas lo antes posible.`,
        REVISION: '<b>COMPROBACIÓN EN REVISIÓN</b>: Finanzas está revisando tus archivos.',
        DEVUELTA: `<b>FINANZAS TE REGRESÓ LA COMPROBACIÓN</b>: ${escS(reg.comentarioFinanzas || '')}`,
        COMPROBADA: `<b>COMPROBADA</b> el ${escS(reg.fechaComprobacion || '')}.`,
        RECHAZADA: `<b>PAGO RECHAZADO</b>: ${escS(reg.motivoRechazo || '')}`,
        CANCELADA: '<b>CANCELADA</b>.'
    };
    return `<div class="no-print sg-aviso-estado sg-aviso-${est.estado}">${etiquetaEstado(est)}<span>${textos[est.estado] || ''}</span></div>`;
}

// ---------------------------------------------------------------- Visor de comprobantes (grande)
// modo 'finanzas': puede aprobar o regresar con comentario. 'lectura': solo ver.
async function abrirVisorComprobantes(reg, { modo, nombrePersona, alTerminar } = {}) {
    const folio = reg.noControlDireccion;
    const est = estadoSolicitud(reg);
    const capa = abrirCapa(`
        <div class="sg-visor-cab">
            <div class="sg-visor-titulo">
                <b>Comprobación · ${escS(folio)}</b>
                <span>${escS(nombrePersona || reg.solicitante)} · ${escS(reg.area)} · ${escS(reg.conceptoPago)}</span>
            </div>
            <div class="sg-visor-monto">${formatoMoneda(montoDe(reg))} ${etiquetaEstado(est)}</div>
            <button class="sg-x" data-cerrar title="Cerrar (Esc)">✕</button>
        </div>
        <div class="sg-visor-cuerpo">
            <aside class="sg-miniaturas" data-lista><div class="sg-cargando">Cargando archivos...</div></aside>
            <main class="sg-escenario">
                <div class="sg-herramientas">
                    <span data-nombre></span>
                    <span class="sg-herr-botones">
                        <button data-zoom="ajustar" title="Ver la imagen completa">Ajustar</button>
                        <button data-zoom="-" title="Alejar">−</button>
                        <span data-porcentaje>100%</span>
                        <button data-zoom="+" title="Acercar">+</button>
                        <button data-girar title="Girar 90°">⟳ Girar</button>
                        <button data-abrir title="Abrir en otra pestaña">Abrir aparte</button>
                    </span>
                </div>
                <div class="sg-lienzo" data-lienzo></div>
            </main>
            <aside class="sg-lateral">
                <div class="sg-datos">
                    <div><span>Destinatario</span><b>${escS(reg.destinatario)}</b></div>
                    <div><span>Forma de pago</span><b>${escS(reg.formaPago)}</b></div>
                    <div><span>Monto</span><b>${formatoMoneda(montoDe(reg))}</b></div>
                    <div><span>Fecha de pago</span><b>${escS(reg.fechaPago || '—')}</b></div>
                    <div><span>Límite para comprobar</span><b>${formatoFechaCorta(est.fechaLimite) || '—'}</b></div>
                </div>
                <div class="sg-lateral-titulo">Seguimiento</div>
                ${historialHTML(reg)}
                ${modo === 'finanzas' ? `
                <div class="sg-acciones">
                    ${est.estado === 'COMPROBADA' ? `
                        <button class="sg-boton sg-boton-sec" data-reabrir>Reabrir comprobación</button>` : `
                        <label class="sg-campo">
                            <span>Comentario para el solicitante</span>
                            <textarea data-comentario rows="3" placeholder="Qué falta o qué no se ve bien"></textarea>
                            <div class="sg-rapidos">${COMENTARIOS_RAPIDOS.map(r => `<button type="button" class="sg-chip" data-texto="${escS(r)}">+ ${escS(r)}</button>`).join('')}</div>
                        </label>
                        <div class="sg-error oculto-sg"></div>
                        <div class="sg-trabajando oculto-sg"></div>
                        <button class="sg-boton sg-boton-verde" data-aprobar>✓ Aprobar comprobación</button>
                        <button class="sg-boton sg-boton-naranja" data-devolver>↩ Regresar con comentario</button>`}
                </div>` : ''}
            </aside>
        </div>`, 'sg-visor');
    capa._urls = [];
    capa.querySelector('[data-cerrar]').onclick = cerrarCapa;

    // Acciones de Finanzas
    const comentario = capa.querySelector('[data-comentario]');
    const error = capa.querySelector('.sg-error');
    const ejecutar = async (fn, exito) => {
        if (error) error.classList.add('oculto-sg');
        ocupado(capa, true);
        try {
            const nuevo = await fn();
            cerrarCapa();
            if (alTerminar) alTerminar(nuevo, exito);
        } catch (e) {
            console.error(e);
            ocupado(capa, false);
            if (error) { error.textContent = e.message; error.classList.remove('oculto-sg'); } else alert(e.message);
        }
    };
    capa.querySelectorAll('.sg-acciones .sg-chip').forEach(b => b.onclick = () => {
        comentario.value = (comentario.value.trim() ? comentario.value.trim() + '. ' : '') + b.dataset.texto;
        comentario.focus();
    });
    const bAprobar = capa.querySelector('[data-aprobar]');
    if (bAprobar) bAprobar.onclick = () => {
        if (!listaArchivos(reg).length && !confirm('Esta solicitud no tiene archivos. ¿Aprobar la comprobación de todos modos?')) return;
        ejecutar(() => seguimiento.aprobarComprobacion(folio, comentario.value.trim()), 'aprobada');
    };
    const bDevolver = capa.querySelector('[data-devolver]');
    if (bDevolver) bDevolver.onclick = () => {
        if (!comentario.value.trim()) {
            error.textContent = 'Escribe qué le falta o qué no se ve, para que el solicitante lo pueda corregir.';
            error.classList.remove('oculto-sg');
            comentario.focus();
            return;
        }
        ejecutar(() => seguimiento.devolverComprobacion(folio, comentario.value.trim()), 'devuelta');
    };
    const bReabrir = capa.querySelector('[data-reabrir]');
    if (bReabrir) bReabrir.onclick = () => {
        if (confirm(`¿Quitar la marca de comprobada a la solicitud ${folio}?`)) ejecutar(() => seguimiento.reabrirComprobacion(folio), 'reabierta');
    };

    // Archivos
    const lista = capa.querySelector('[data-lista]');
    const lienzo = capa.querySelector('[data-lienzo]');
    let archivos = [];
    let actual = 0, zoom = null, giro = 0;
    try {
        const datos = await leerComprobantes(folio);
        if (_capaAbierta !== capa) return;
        archivos = listaArchivos(reg).map(a => ({ ...a, ...(datos[a.id] || {}) })).filter(a => a.datos);
        // Archivos en la nube que no esten en la lista (por si acaso)
        Object.entries(datos).forEach(([id, a]) => { if (a && a.datos && !archivos.some(x => x.id === id)) archivos.push({ id, ...a }); });
    } catch (e) {
        lista.innerHTML = `<div class="sg-error">${escS(e.message)}</div>`;
        lienzo.innerHTML = '';
        return;
    }
    if (!archivos.length) {
        lista.innerHTML = '<div class="sg-vacio">Sin archivos</div>';
        lienzo.innerHTML = '<div class="sg-vacio sg-vacio-grande">El solicitante todavía no ha subido archivos.</div>';
        capa.querySelectorAll('.sg-herr-botones button').forEach(b => b.disabled = true);
        return;
    }
    lista.innerHTML = archivos.map((a, i) => `
        <button class="sg-mini" data-i="${i}" title="${escS(a.nombre)}">
            ${miniaturaHTML(a, 'sg-mini-img')}
            <span class="sg-mini-num">${i + 1}</span>
        </button>`).join('');

    const porcentaje = capa.querySelector('[data-porcentaje]');
    function dibujar() {
        const a = archivos[actual];
        capa.querySelector('[data-nombre]').textContent = `Archivo ${actual + 1} de ${archivos.length} · ${a.nombre} · ${tamanoLegible(a.tamano)}`;
        lista.querySelectorAll('.sg-mini').forEach(b => b.classList.toggle('activa', +b.dataset.i === actual));
        const esPDF = a.tipo === 'application/pdf';
        capa.querySelectorAll('[data-zoom],[data-girar]').forEach(b => b.disabled = esPDF);
        if (esPDF) {
            const url = urlParaVer(a);
            capa._urls.push(url);
            lienzo.className = 'sg-lienzo sg-lienzo-pdf';
            lienzo.innerHTML = `<iframe src="${url}" title="${escS(a.nombre)}"></iframe>`;
            porcentaje.textContent = 'PDF';
            return;
        }
        lienzo.className = 'sg-lienzo' + (zoom ? ' sg-con-zoom' : '');
        lienzo.innerHTML = `<img src="${a.datos}" alt="${escS(a.nombre)}" draggable="false">`;
        const img = lienzo.querySelector('img');
        const aplicar = () => {
            const girada = giro % 180 !== 0;
            if (!zoom) {
                // Ajustar: la imagen ocupa todo el espacio disponible (tambien la agranda si es chica)
                const W = lienzo.clientWidth - 16, H = lienzo.clientHeight - 16;
                const w = girada ? img.naturalHeight : img.naturalWidth, h = girada ? img.naturalWidth : img.naturalHeight;
                const f = Math.min(W / w, H / h);
                img.style.width = Math.round(img.naturalWidth * f) + 'px';
                porcentaje.textContent = Math.round(f * 100) + '%';
            } else {
                img.style.width = Math.round(img.naturalWidth * zoom) + 'px';
                porcentaje.textContent = Math.round(zoom * 100) + '%';
            }
            img.style.transform = `rotate(${giro}deg)`;
            img.style.margin = girada ? `${Math.abs(img.offsetWidth - img.offsetHeight) / 2}px auto` : 'auto';
        };
        if (img.complete) aplicar(); else img.onload = aplicar;
        img.onclick = () => { zoom = zoom ? null : 1; dibujar(); };
    }
    lista.querySelectorAll('.sg-mini').forEach(b => b.onclick = () => { actual = +b.dataset.i; zoom = null; giro = 0; dibujar(); });
    capa.querySelectorAll('[data-zoom]').forEach(b => b.onclick = () => {
        const img = lienzo.querySelector('img');
        const base = zoom || (img ? img.offsetWidth / img.naturalWidth : 1);
        if (b.dataset.zoom === 'ajustar') zoom = null;
        else zoom = Math.max(0.2, Math.min(5, base * (b.dataset.zoom === '+' ? 1.25 : 0.8)));
        dibujar();
    });
    capa.querySelector('[data-girar]').onclick = () => { giro = (giro + 90) % 360; dibujar(); };
    capa.querySelector('[data-abrir]').onclick = () => {
        const a = archivos[actual];
        const url = a.tipo === 'application/pdf' ? urlParaVer(a) : URL.createObjectURL(dataURLaBlob(a.datos));
        capa._urls.push(url);
        window.open(url, '_blank');
    };
    capa.addEventListener('keydown', e => {
        if (e.target.tagName === 'TEXTAREA') return;
        if (e.key === 'ArrowRight' && actual < archivos.length - 1) { actual++; zoom = null; giro = 0; dibujar(); }
        if (e.key === 'ArrowLeft' && actual > 0) { actual--; zoom = null; giro = 0; dibujar(); }
    });
    capa.tabIndex = -1;
    capa.focus();
    let espera;
    window.addEventListener('resize', function alCambiar() {
        if (_capaAbierta !== capa) return window.removeEventListener('resize', alCambiar);
        clearTimeout(espera); espera = setTimeout(() => { if (!zoom) dibujar(); }, 120);
    });
    dibujar();
}

function dataURLaBlob(dataURL) {
    const tipo = dataURL.slice(5, dataURL.indexOf(';'));
    const b = atob(dataURL.slice(dataURL.indexOf(',') + 1));
    const bytes = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) bytes[i] = b.charCodeAt(i);
    return new Blob([bytes], { type: tipo });
}

// ---------------------------------------------------------------- Subir comprobacion (solicitante)
async function abrirSubidaComprobantes(reg, alTerminar) {
    const folio = reg.noControlDireccion;
    const est = estadoSolicitud(reg);
    const devuelta = est.estado === 'DEVUELTA';
    const ultimo = ultimoComentario(reg, ['COMPROBACION_DEVUELTA']);
    const capa = abrirCapa(`
        <div class="sg-cab sg-cab-azul"><b>Comprobar solicitud ${escS(folio)}</b><button class="sg-x" data-cerrar title="Cerrar">✕</button></div>
        <div class="sg-cuerpo">
            <div class="sg-resumen">
                <div><span>Concepto</span><b>${escS(reg.conceptoPago)}</b></div>
                <div><span>Destinatario</span><b>${escS(reg.destinatario)}</b></div>
                <div><span>Monto</span><b>${formatoMoneda(montoDe(reg))}</b></div>
                <div><span>Pagada el</span><b>${escS(reg.fechaPago || '—')}</b></div>
                <div><span>Comprobar antes del</span><b class="${est.vencida ? 'sg-rojo' : ''}">${formatoFechaCorta(est.fechaLimite)}${est.vencida ? ` (vencida hace ${est.diasAtraso} d)` : ''}</b></div>
            </div>
            ${devuelta ? `<div class="sg-mensaje sg-mensaje-naranja">
                <b>↩ Finanzas te regresó esta comprobación${ultimo ? ' el ' + escS(fechaHoraCorta(ultimo.fecha)) : ''}:</b><br>
                “${escS(reg.comentarioFinanzas || (ultimo && ultimo.texto) || '')}”<br>
                <small>Quita el archivo que no se ve o está mal, agrega lo que falta y vuelve a enviar.</small></div>` : ''}
            <div class="sg-mensaje sg-mensaje-azul">
                Sube tus <b>facturas, tickets o comprobantes</b>: solo <b>imágenes (JPG, PNG) o PDF</b>, máximo <b>${MAX_ARCHIVOS_COMPROBACION} archivos</b>.
                Toma la foto de frente, con buena luz y que se lean el <b>monto, la fecha y el RFC</b>. Si no se ve claramente, Finanzas te la regresará.
            </div>
            <div class="sg-archivos" data-archivos><div class="sg-cargando">Cargando archivos...</div></div>
            <label class="sg-soltar" data-soltar>
                <input type="file" accept="image/*,application/pdf,.pdf" multiple data-input>
                <b>＋ Agregar archivos</b>
                <span>Haz clic o arrastra aquí tus imágenes o PDF</span>
            </label>
            <div class="sg-contador" data-contador></div>
            <label class="sg-campo">
                <span>Comentario para Finanzas (opcional)</span>
                <textarea data-comentario rows="2" placeholder="Ej. Anexo la factura que faltaba"></textarea>
            </label>
            <div class="sg-error oculto-sg"></div>
            <div class="sg-trabajando oculto-sg"></div>
        </div>
        <div class="sg-pie">
            <button class="sg-boton sg-boton-sec" data-cerrar>Cancelar</button>
            <button class="sg-boton sg-boton-azul" data-enviar>Enviar a Finanzas</button>
        </div>`, 'sg-caja sg-caja-ancha');
    capa.querySelectorAll('[data-cerrar]').forEach(b => b.onclick = cerrarCapa);
    const cont = capa.querySelector('[data-archivos]');
    const error = capa.querySelector('.sg-error');
    const input = capa.querySelector('[data-input]');
    const zona = capa.querySelector('[data-soltar]');
    const mostrarError = t => { error.innerHTML = t; error.classList.toggle('oculto-sg', !t); };

    let existentes = listaArchivos(reg);
    const quitar = new Set();
    const nuevos = [];
    try {
        const datos = existentes.length ? await leerComprobantes(folio) : {};
        existentes = existentes.map(a => ({ ...a, datos: (datos[a.id] || {}).datos }));
    } catch (e) {
        mostrarError('No se pudieron cargar los archivos anteriores: ' + escS(e.message));
    }

    const total = () => existentes.filter(a => !quitar.has(a.id)).length + nuevos.length;
    function dibujar() {
        const tarjetas = [
            ...existentes.filter(a => !quitar.has(a.id)).map(a => ({ a, nuevo: false })),
            ...nuevos.map(a => ({ a, nuevo: true }))
        ];
        cont.innerHTML = tarjetas.map(({ a, nuevo }, i) => `
            <div class="sg-archivo ${a.aviso ? 'sg-archivo-aviso' : ''}">
                ${miniaturaHTML(a, 'sg-archivo-img')}
                <div class="sg-archivo-info">
                    <b title="${escS(a.nombre)}">${i + 1}. ${escS(a.nombre)}</b>
                    <span>${tamanoLegible(a.tamano)}${nuevo ? ' · <em class="sg-nuevo">NUEVO</em>' : ' · ya enviado'}</span>
                    ${a.aviso ? `<span class="sg-archivo-alerta">⚠ ${escS(a.aviso)}</span>` : ''}
                </div>
                <button class="sg-quitar" data-quitar="${nuevo ? 'n' : 'e'}" data-ref="${nuevo ? nuevos.indexOf(a) : escS(a.id)}" title="Quitar este archivo">✕</button>
            </div>`).join('') || '<div class="sg-vacio">Todavía no hay archivos.</div>';
        cont.querySelectorAll('[data-quitar]').forEach(b => b.onclick = () => {
            if (b.dataset.quitar === 'n') nuevos.splice(+b.dataset.ref, 1); else quitar.add(b.dataset.ref);
            mostrarError('');
            dibujar();
        });
        const n = total();
        capa.querySelector('[data-contador]').innerHTML = `<b>${n} de ${MAX_ARCHIVOS_COMPROBACION}</b> archivos` + (n >= MAX_ARCHIVOS_COMPROBACION ? ' · llegaste al máximo' : '');
        zona.classList.toggle('sg-soltar-lleno', n >= MAX_ARCHIVOS_COMPROBACION);
        input.disabled = n >= MAX_ARCHIVOS_COMPROBACION;
        capa.querySelector('[data-enviar]').textContent = `Enviar a Finanzas${n ? ` (${n} archivo${n === 1 ? '' : 's'})` : ''}`;
        capa.querySelector('[data-enviar]').disabled = !n;
    }

    async function agregar(listaArchivosElegidos) {
        mostrarError('');
        const errores = [];
        for (const f of Array.from(listaArchivosElegidos)) {
            if (total() >= MAX_ARCHIVOS_COMPROBACION) {
                errores.push(`Solo se permiten ${MAX_ARCHIVOS_COMPROBACION} archivos. "${escS(f.name)}" no se agregó.`);
                continue;
            }
            try {
                ocupado(capa, true, 'Preparando ' + f.name + '...');
                nuevos.push(await prepararArchivo(f));
            } catch (e) {
                errores.push(escS(e.message));
            } finally {
                ocupado(capa, false);
            }
            dibujar();
        }
        if (errores.length) mostrarError(errores.join('<br>'));
        input.value = '';
    }
    input.onchange = () => agregar(input.files);
    zona.addEventListener('dragover', e => { e.preventDefault(); zona.classList.add('sg-soltar-encima'); });
    zona.addEventListener('dragleave', () => zona.classList.remove('sg-soltar-encima'));
    zona.addEventListener('drop', e => { e.preventDefault(); zona.classList.remove('sg-soltar-encima'); if (!input.disabled) agregar(e.dataTransfer.files); });

    capa.querySelector('[data-enviar]').onclick = async () => {
        if (!total()) return mostrarError('Agrega al menos un archivo.');
        if (devuelta && !nuevos.length && !quitar.size && !confirm('No agregaste ni quitaste archivos. ¿Enviar de nuevo los mismos archivos a Finanzas?')) return;
        mostrarError('');
        ocupado(capa, true, `Subiendo ${nuevos.length} archivo(s)... no cierres esta ventana.`);
        try {
            const nuevo = await seguimiento.enviarComprobacion(folio, nuevos, [...quitar], capa.querySelector('[data-comentario]').value.trim());
            cerrarCapa();
            if (alTerminar) alTerminar(nuevo);
        } catch (e) {
            console.error(e);
            ocupado(capa, false);
            dibujar();
            mostrarError('No se pudo enviar: ' + escS(e.message));
        }
    };
    dibujar();
}

// ---------------------------------------------------------------- Pago rechazado (solicitante)
function abrirPagoRechazado(reg, alTerminar) {
    const folio = reg.noControlDireccion;
    const ultimo = ultimoComentario(reg, ['PAGO_RECHAZADO']);
    const capa = abrirCapa(`
        <div class="sg-cab sg-cab-rojo"><b>Pago rechazado · ${escS(folio)}</b><button class="sg-x" data-cerrar title="Cerrar">✕</button></div>
        <div class="sg-cuerpo">
            <div class="sg-mensaje sg-mensaje-rojo">
                <b>Finanzas no realizó el pago${ultimo ? ' (' + escS(fechaHoraCorta(ultimo.fecha)) + (ultimo.nombre ? ', ' + escS(ultimo.nombre) : '') + ')' : ''}.</b><br>
                Motivo: “${escS(reg.motivoRechazo || (ultimo && ultimo.texto) || 'Sin motivo')}”
            </div>
            <p class="sg-texto">¿Qué puedes hacer?</p>
            <div class="sg-opciones">
                <div class="sg-opcion">
                    <b>1. Corregir y reenviar a pago</b>
                    <span>Si ya resolviste lo que pidió Finanzas (por ejemplo, la cuenta o el monto correcto), explica qué corregiste y la solicitud vuelve a <b>PENDIENTE DE PAGO</b>.</span>
                    <textarea data-nota rows="2" placeholder="Qué corregiste"></textarea>
                    <button class="sg-boton sg-boton-azul" data-reenviar>Reenviar a pago</button>
                </div>
                <div class="sg-opcion">
                    <b>2. Hacer una solicitud nueva</b>
                    <span>Si hay que cambiar datos de la solicitud (destinatario, cuenta, partidas), crea una nueva en el <b>Generador</b> y cancela esta.</span>
                </div>
                <div class="sg-opcion">
                    <b>3. Cancelar esta solicitud</b>
                    <span>Ya no se necesita el pago. Queda como <b>CANCELADA</b> y no cuenta en los totales.</span>
                    <button class="sg-boton sg-boton-sec" data-cancelar>Cancelar solicitud</button>
                </div>
            </div>
            <div class="sg-lateral-titulo">Seguimiento</div>
            ${historialHTML(reg)}
            <div class="sg-error oculto-sg"></div>
            <div class="sg-trabajando oculto-sg"></div>
        </div>
        <div class="sg-pie"><button class="sg-boton sg-boton-sec" data-cerrar>Cerrar</button></div>`, 'sg-caja sg-caja-ancha');
    capa.querySelectorAll('[data-cerrar]').forEach(b => b.onclick = cerrarCapa);
    const error = capa.querySelector('.sg-error');
    const ejecutar = async fn => {
        error.classList.add('oculto-sg');
        ocupado(capa, true);
        try {
            const nuevo = await fn();
            cerrarCapa();
            if (alTerminar) alTerminar(nuevo);
        } catch (e) {
            ocupado(capa, false);
            error.textContent = e.message;
            error.classList.remove('oculto-sg');
        }
    };
    capa.querySelector('[data-reenviar]').onclick = () => {
        const nota = capa.querySelector('[data-nota]').value.trim();
        if (!nota) { error.textContent = 'Escribe qué corregiste para que Finanzas lo sepa.'; error.classList.remove('oculto-sg'); capa.querySelector('[data-nota]').focus(); return; }
        ejecutar(() => seguimiento.reenviarAPago(folio, nota));
    };
    capa.querySelector('[data-cancelar]').onclick = () => {
        if (confirm(`¿Cancelar la solicitud ${folio}? Ya no se podrá reenviar a pago.`)) ejecutar(() => seguimiento.cancelarSolicitud(folio));
    };
}
