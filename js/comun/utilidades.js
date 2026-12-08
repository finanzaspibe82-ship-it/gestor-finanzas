// FUNCIONES DE APOYO COMPARTIDAS POR TODAS LAS PAGINAS

		function formatearFechaLegible(fechaStr) {
    if(!fechaStr) return "";
    // Si viene en formato YYYY-MM-DD
    if(fechaStr.includes('-')) {
        let partes = fechaStr.split('-');
        if(partes.length === 3) {
            return `${partes[2]}/${partes[1]}/${partes[0]}`;
        }
    }
    return fechaStr;
}

function soloDigitos(input) {
    input.value = input.value.replace(/[^0-9]/g, '');
}

function eliminarTildesYMayusculas(texto) {
    if(!texto) return "";
    return texto.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, "");
}

function fechaHoyMX() {
    const hoy = new Date();
    const dia = String(hoy.getDate()).padStart(2, '0');
    const mes = String(hoy.getMonth() + 1).padStart(2, '0');
    return `${dia}/${mes}/${hoy.getFullYear()}`;
}

// --- CONVERTIDOR DE NUMEROS A LETRAS EN ESPAÑOL ---
function Unidades(num) {
    switch(num) {
        case 1: return "UN";
        case 2: return "DOS";
        case 3: return "TRES";
        case 4: return "CUATRO";
        case 5: return "CINCO";
        case 6: return "SEIS";
        case 7: return "SIETE";
        case 8: return "OCHO";
        case 9: return "NUEVE";
    }
    return "";
}

function Decenas(num) {
    let decena = Math.floor(num / 10);
    let unidad = num - (decena * 10);
    switch(decena) {
        case 1:
            switch(unidad) {
                case 0: return "DIEZ";
                case 1: return "ONCE";
                case 2: return "DOCE";
                case 3: return "TRECE";
                case 4: return "CATORCE";
                case 5: return "QUINCE";
                default: return "DIECI" + Unidades(unidad);
            }
        case 2:
            switch(unidad) {
                case 0: return "VEINTE";
                default: return "VEINTI" + Unidades(unidad);
            }
        case 3: return DecenasY("TREINTA", unidad);
        case 4: return DecenasY("CUARENTA", unidad);
        case 5: return DecenasY("CINCUENTA", unidad);
        case 6: return DecenasY("SESENTA", unidad);
        case 7: return DecenasY("SETENTA", unidad);
        case 8: return DecenasY("OCHENTA", unidad);
        case 9: return DecenasY("NOVENTA", unidad);
        case 0: return Unidades(unidad);
    }
}

function DecenasY(strSin, numUnidad) {
    if (numUnidad > 0) return strSin + " Y " + Unidades(numUnidad);
    return strSin;
}

function Centenas(num) {
    let centenas = Math.floor(num / 100);
    let decenas = num - (centenas * 100);
    switch(centenas) {
        case 1:
            if (decenas > 0) return "CIENTO " + Decenas(decenas);
            return "CIEN";
        case 2: return "DOSCIENTOS " + Decenas(decenas);
        case 3: return "TRESCIENTOS " + Decenas(decenas);
        case 4: return "CUATROCIENTOS " + Decenas(decenas);
        case 5: return "QUINIENTOS " + Decenas(decenas);
        case 6: return "SEISCIENTOS " + Decenas(decenas);
        case 7: return "SETECIENTOS " + Decenas(decenas);
        case 8: return "OCHOCIENTOS " + Decenas(decenas);
        case 9: return "NOVECIENTOS " + Decenas(decenas);
    }
    return Decenas(decenas);
}

function Secciones(num, divisor, strSingular, strPlural) {
    let cientos = Math.floor(num / divisor);
    let resto = num - (cientos * divisor);
    let letras = "";
    if (cientos > 0) {
        if (cientos > 1) {
            letras = Centenas(cientos) + " " + strPlural;
        } else {
            letras = strSingular;
        }
    }
    if (resto > 0) {
        letras += " ";
    }
    return letras;
}

function Miles(num) {
    let divisor = 1000;
    let cientos = Math.floor(num / divisor);
    let resto = num - (cientos * divisor);
    let strMiles = Secciones(num, divisor, "UN MIL", "MIL");
    let strCentenas = Centenas(resto);
    if(strMiles == "") return strCentenas;
    return strMiles + " " + strCentenas;
}

function Millones(num) {
    let divisor = 1000000;
    let cientos = Math.floor(num / divisor);
    let resto = num - (cientos * divisor);
    let strMillones = Secciones(num, divisor, "UN MILLON DE", "MILLONES DE");
    let strMiles = Miles(resto);
    if(strMillones == "") return strMiles;
    return strMillones + " " + strMiles;
}

function numeroALetras(num) {
    if(num === 0) return "Cero pesos 00/100 M.N.";

    let enteros = Math.floor(num);
    let centavos = Math.round((num - enteros) * 100);
    let centavosStr = String(centavos).padStart(2, '0') + "/100 M.N.";

    let textoEnteros = Millones(enteros).trim();
    textoEnteros = textoEnteros.charAt(0).toUpperCase() + textoEnteros.slice(1).toLowerCase();

    return textoEnteros + " pesos " + centavosStr;
}
