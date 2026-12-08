// PAGINA: CUENTAS DE BENEFICIARIOS (cuentas.html)

function poblarSelectBancos() {
    const selBanco = document.getElementById('cta-banco');
    selBanco.innerHTML = '<option value="">-- SELECCIONE BANCO --</option>';
    CATALOGO_BANCOS.forEach(banco => {
        let opt = document.createElement('option');
        opt.value = banco;
        opt.text = banco;
        selBanco.appendChild(opt);
    });
}

function poblarListasDesplegables() {
    const buscadorCuentas = document.getElementById('buscador-beneficiario-lista');
    buscadorCuentas.innerHTML = '<option value="">-- SELECCIONE O BUSQUE BENEFICIARIO --</option>';
    obtenerCuentasUsuarioActual().forEach(c => {
        let opt = document.createElement('option');
        opt.value = c.nombre;
        opt.text = c.nombre;
        buscadorCuentas.appendChild(opt);
    });
}

// Marca en rojo los campos obligatorios cuando el banco es AZTECA
function actualizarObligatoriosPorBanco() {
    const esAzteca = document.getElementById('cta-banco').value === "AZTECA";
    document.querySelectorAll('.marca-obligatorio').forEach(m => m.style.display = esAzteca ? "inline" : "none");
    document.getElementById('aviso-azteca').style.display = esAzteca ? "block" : "none";
    ['cta-clabe', 'cta-cuenta'].forEach(id => {
        const campo = document.getElementById(id);
        campo.required = esAzteca;
        campo.style.borderColor = esAzteca ? "#dc2626" : "";
        campo.style.backgroundColor = esAzteca ? "#fef2f2" : "";
    });
}

function seleccionarBeneficiarioExistente(nombre) {
    if(!nombre) return;
    let cuentasUsuario = obtenerCuentasUsuarioActual();
    let c = cuentasUsuario.find(x => x.nombre === nombre);
    if(c) {
        let partes = c.nombre.split(' ');
        document.getElementById('cta-nombres').value = partes[0] || '';
        document.getElementById('cta-appat').value = partes[1] || '';
        document.getElementById('cta-apmat').value = partes.slice(2).join(' ') || '';
        document.getElementById('cta-banco').value = c.banco || '';
        document.getElementById('cta-clabe').value = c.clabe !== 'ND' ? c.clabe : '';
        document.getElementById('cta-tarjeta').value = c.tarjeta || '';
        document.getElementById('cta-cuenta').value = c.cuenta || '';
        actualizarObligatoriosPorBanco();
    }
}

function guardarCuenta() {
    const nombres = document.getElementById('cta-nombres').value.trim();
    const appat = document.getElementById('cta-appat').value.trim();
    const apmat = document.getElementById('cta-apmat').value.trim();

    const nombreCompleto = [nombres, appat, apmat].filter(Boolean).join(' ').toUpperCase();

    const banco = document.getElementById('cta-banco').value;
    const clabe = document.getElementById('cta-clabe').value.trim();
    const tarjeta = document.getElementById('cta-tarjeta').value.trim();
    const cuenta = document.getElementById('cta-cuenta').value.trim();

    if(!nombreCompleto) { alert("Captura al menos el Nombre del beneficiario."); return; }
    if(!banco) { alert("Selecciona un Banco Receptor del catálogo."); return; }

    // AZTECA: CLABE y No. de Cuenta son obligatorios (la tarjeta es opcional)
    if (banco === "AZTECA") {
        if (!clabe || clabe.length !== 18) {
            alert("Error: Para el banco AZTECA es obligatorio capturar la CLABE Interbancaria de 18 dígitos.");
            document.getElementById('cta-clabe').focus();
            return;
        }
        if (!cuenta || cuenta.length <= 2) {
            alert("Error: Para el banco AZTECA es obligatorio capturar el No. de Cuenta Bancaria (más de 2 dígitos).");
            document.getElementById('cta-cuenta').focus();
            return;
        }
    }

    if(clabe !== "") {
        if(clabe.length !== 18) {
            alert("Error: La CLABE Interbancaria debe contener exactamente 18 dígitos.");
            return;
        }
    }

    if(tarjeta !== "") {
        if(tarjeta.length !== 16) {
            alert("Error: El No. de Tarjeta debe contener exactamente 16 dígitos.");
            return;
        }
    }

    if(cuenta !== "") {
        if(cuenta.length <= 2) {
            alert("Error: El No. de Cuenta Bancaria debe contener más de 2 dígitos.");
            return;
        }
    }

    if(!clabe && !tarjeta && !cuenta) {
        alert("Error: Debes ingresar al menos un dato bancario (CLABE, Tarjeta o Cuenta).");
        return;
    }

    let cuentasUsuario = obtenerCuentasUsuarioActual();
    cuentasUsuario.push({ nombre: nombreCompleto, banco, clabe: clabe || 'ND', tarjeta, cuenta, rfc: '' });
    guardarCuentasUsuarioActual(cuentasUsuario);

    alert("Cuenta guardada correctamente.");

    document.getElementById('cta-nombres').value = "";
    document.getElementById('cta-appat').value = "";
    document.getElementById('cta-apmat').value = "";
    document.getElementById('cta-banco').value = "";
    document.getElementById('cta-clabe').value = "";
    document.getElementById('cta-tarjeta').value = "";
    document.getElementById('cta-cuenta').value = "";
    document.getElementById('buscador-beneficiario-lista').value = "";
    actualizarObligatoriosPorBanco();

    poblarListasDesplegables();
    cargarTablasCuentas();
}

function eliminarCuenta(index) {
    if(confirm("¿Estás seguro de eliminar esta cuenta?")) {
        let cuentasUsuario = obtenerCuentasUsuarioActual();
        cuentasUsuario.splice(index, 1);
        guardarCuentasUsuarioActual(cuentasUsuario);
        poblarListasDesplegables();
        cargarTablasCuentas();
    }
}

function eliminarTodasLasCuentas() {
    if(confirm("¿Estás completamente seguro de ELIMINAR TODAS TUS CUENTAS?")) {
        guardarCuentasUsuarioActual([]);
        poblarListasDesplegables();
        cargarTablasCuentas();
        alert("Se han borrado tus cuentas.");
    }
}

function importarCSV() {
    const fileInput = document.getElementById('csv-file-input');
    if(fileInput.files.length === 0) {
        alert("Selecciona un archivo CSV primero.");
        return;
    }
    const file = fileInput.files[0];
    const reader = new FileReader();
    reader.onload = function(e) {
        const text = e.target.result;
        const lines = text.split(/\r\n|\n/);
        let count = 0;
        const primeraLinea = lines[0] || "";
        const separador = primeraLinea.includes(';') ? ';' : ',';

        let cuentasUsuario = obtenerCuentasUsuarioActual();

        lines.forEach((line, idx) => {
            if(idx === 0 || !line.trim()) return;
            let cols = [];
            let entry = '';
            let inQuotes = false;
            for(let i = 0; i < line.length; i++) {
                let char = line[i];
                if(char === '"') {
                    inQuotes = !inQuotes;
                } else if(char === separador && !inQuotes) {
                    cols.push(entry.trim());
                    entry = '';
                } else {
                    entry += char;
                }
            }
            cols.push(entry.trim());

            if(cols.length >= 1) {
                const nombre = cols[0] ? cols[0].replace(/"/g, '').trim().toUpperCase() : "";
                const banco = cols[1] ? cols[1].replace(/"/g, '').trim().toUpperCase() : "";
                const clabe = cols[2] ? cols[2].replace(/"/g, '').trim() : "ND";
                const tarjeta = cols[3] ? cols[3].replace(/"/g, '').trim() : "";
                const cuenta = cols[4] ? cols[4].replace(/"/g, '').trim() : "";
                const rfc = cols[5] ? cols[5].replace(/"/g, '').trim().toUpperCase() : "";

                if(nombre && nombre !== "NOMBRE") {
                    cuentasUsuario.push({ nombre, banco, clabe, tarjeta, cuenta, rfc });
                    count++;
                }
            }
        });

        guardarCuentasUsuarioActual(cuentasUsuario);
        alert(`¡Se importaron ${count} cuentas exitosamente a tu usuario!`);
        poblarListasDesplegables();
        cargarTablasCuentas();
    };
    reader.readAsText(file, 'ISO-8859-1');
}

function cargarTablasCuentas() {
    const tbodyCuentas = document.getElementById('tabla-cuentas-body');
    tbodyCuentas.innerHTML = "";

    let cuentasUsuario = obtenerCuentasUsuarioActual();

    if(cuentasUsuario.length === 0) {
        tbodyCuentas.innerHTML = `<tr><td colspan="6" class="text-center py-4 text-gray-500">No tienes cuentas registradas.</td></tr>`;
    } else {
        cuentasUsuario.forEach((c, index) => {
            tbodyCuentas.innerHTML += `<tr>
                <td class="px-3 py-2 border font-bold">${c.nombre}</td>
                <td class="px-3 py-2 border">${c.banco || ''}</td>
                <td class="px-3 py-2 border">${c.clabe || ''}</td>
                <td class="px-3 py-2 border">${c.tarjeta || ''}</td>
                <td class="px-3 py-2 border">${c.cuenta || ''}</td>
                <td class="px-3 py-2 border text-center">
                    <button onclick="eliminarCuenta(${index})" class="px-2 py-1 bg-red-600 text-white text-[10px] font-bold rounded hover:bg-red-700">Eliminar</button>
                </td>
            </tr>`;
        });
    }
}

// ---------- Arranque de la pagina ----------
(function iniciarCuentas() {
    if (!requerirSesion('cuentas')) return;
    poblarSelectBancos();
    poblarListasDesplegables();
    cargarTablasCuentas();
    if (typeof sincronizarDatos === 'function') {
        sincronizarDatos(() => { poblarListasDesplegables(); cargarTablasCuentas(); });
    }
})();
