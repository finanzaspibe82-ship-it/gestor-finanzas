// ENVIO DE CADA SOLICITUD AL GOOGLE FORM (respaldo en la hoja de respuestas)

function enviarAGoogleFormsWeb(reg, fechaVal) {
    const url = "https://docs.google.com/forms/d/e/1FAIpQLSdQWWiP5Ssp3J0mje1zFa22rgWznaG_BeGt7MrOemfHAtulZA/formResponse";
    const partes = fechaVal.split('-');

    const params = new URLSearchParams();
    params.append("entry.937308387_year", partes[0] || "");
    params.append("entry.937308387_month", partes[1] || "");
    params.append("entry.937308387_day", partes[2] || "");
    params.append("entry.1272082999", reg.noControlDireccion);
    params.append("entry.985024308", reg.solicitante);
    params.append("entry.59526422", reg.area);
    params.append("entry.1841872582", reg.destinatario);
    params.append("entry.721185473", reg.total);
    params.append("entry.963349711", reg.formaPago);
    params.append("entry.628712510", reg.tipoGasto);
    params.append("entry.193868383", reg.conceptoPago);
    params.append("entry.624716139", reg.ubicacion);

    fetch(url, {
        method: "POST",
        mode: "no-cors",
        body: params
    }).catch(err => {
        console.error("Error al enviar a Google Forms:", err);
    });
}
