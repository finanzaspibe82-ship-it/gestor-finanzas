// PAGINA DE ACCESO (index.html)
// El usuario escribe su usuario y contrasena. La lista de usuarios viene de Firebase
// (o del respaldo local si Firebase no esta configurado o no hay internet).

let USUARIOS_ACCESO = [];
let usuariosListos = null; // promesa de carga

function mostrarErrorAcceso(texto) {
    document.getElementById('login-mensaje-texto').innerText = texto;
    document.getElementById('login-mensaje').classList.add('visible');
    const tarjeta = document.getElementById('tarjeta-acceso');
    tarjeta.classList.remove('sacudir');
    void tarjeta.offsetWidth; // reinicia la animacion
    tarjeta.classList.add('sacudir');
}

function ocultarErrorAcceso() {
    document.getElementById('login-mensaje').classList.remove('visible');
}

function alternarVerContrasena() {
    const campo = document.getElementById('login-password');
    campo.type = campo.type === 'password' ? 'text' : 'password';
    campo.focus();
}

function mostrarEstadoConexion(resultado) {
    const caja = document.getElementById('estado-conexion');
    if (resultado.origen === 'firebase') {
        caja.innerHTML = '<span class="punto ok"></span>Conectado';
    } else if (resultado.origen === 'cache') {
        caja.innerHTML = '<span class="punto aviso"></span>Sin conexión: usando la última lista descargada';
    } else if (firebaseConfigurado()) {
        caja.innerHTML = '<span class="punto aviso"></span>' + (resultado.vacio ? 'Firebase sin usuarios: usando lista base' : 'Sin conexión a Firebase: usando lista base');
    } else {
        caja.innerHTML = '<span class="punto"></span>Modo local';
    }
}

async function iniciarSesion() {
    const idUsuario = normalizarIdUsuario(document.getElementById('login-usuario').value);
    const passwordIngresada = document.getElementById('login-password').value.trim();

    if (!idUsuario) {
        mostrarErrorAcceso("Escribe tu usuario.");
        document.getElementById('login-usuario').focus();
        return;
    }
    if (!passwordIngresada) {
        mostrarErrorAcceso("Escribe tu contraseña.");
        document.getElementById('login-password').focus();
        return;
    }

    const boton = document.getElementById('boton-ingresar');
    boton.disabled = true;
    await usuariosListos;
    boton.disabled = false;

    const usuarioObj = USUARIOS_ACCESO.find(u => u.usuario === idUsuario);

    if (!usuarioObj || usuarioObj.password !== passwordIngresada) {
        mostrarErrorAcceso("Usuario o contraseña incorrectos.");
        document.getElementById('login-password').select();
        return;
    }
    if (!usuarioObj.activo) {
        mostrarErrorAcceso("Este usuario está desactivado. Contacta a Sistemas.");
        return;
    }
    if (!usuarioObj.accesos.length) {
        mostrarErrorAcceso("Este usuario no tiene accesos asignados. Contacta a Sistemas.");
        return;
    }

    // Misma persona con mas de un area (mismo nombre y misma contrasena): elegir con cual entrar
    const cuentas = cuentasDeLaPersona(usuarioObj, USUARIOS_ACCESO);
    if (cuentas.length > 1) {
        mostrarSelectorArea(usuarioObj, cuentas);
        return;
    }
    entrarCon(usuarioObj, []);
}

function entrarCon(usuarioObj, cuentas) {
    const sesion = usuarioParaSesion(usuarioObj);
    if (cuentas.length > 1) sesion.cuentasVinculadas = cuentas.map(c => ({ usuario: c.usuario, area: c.area }));
    localStorage.setItem('pibe_sesion_activa', JSON.stringify(sesion));
    window.location.href = 'pag/' + paginaInicialDe(usuarioObj) + '.html';
}

function mostrarSelectorArea(usuarioObj, cuentas) {
    ocultarErrorAcceso();
    document.getElementById('paso-credenciales').classList.add('oculto-acceso');
    document.getElementById('paso-area').classList.remove('oculto-acceso');
    document.getElementById('area-nombre').innerText = usuarioObj.nombre.split(' ').slice(0, 2).join(' ');
    const lista = document.getElementById('lista-areas');
    lista.innerHTML = '';
    // Primero el area del usuario que escribio
    cuentas.slice().sort((a, b) => (b.usuario === usuarioObj.usuario) - (a.usuario === usuarioObj.usuario)).forEach(c => {
        const boton = document.createElement('button');
        boton.type = 'button';
        boton.className = 'opcion-area';
        boton.innerHTML = `<span class="opcion-area-icono"></span>
            <span class="opcion-area-texto"><b></b><span></span></span>
            <span class="opcion-area-flecha">→</span>`;
        boton.querySelector('.opcion-area-icono').innerText = c.area.slice(0, 2);
        boton.querySelector('b').innerText = c.area;
        boton.querySelector('.opcion-area-texto span').innerText = `Usuario ${c.usuario}` + (c.prefijoControl ? ` · folios ${c.prefijoControl}` : '');
        boton.onclick = () => entrarCon(c, cuentas);
        lista.appendChild(boton);
    });
    // Sin mover el foco a un boton: el Enter con el que se escribio la contrasena lo elegiria solo
}

function volverACredenciales() {
    document.getElementById('paso-area').classList.add('oculto-acceso');
    document.getElementById('paso-credenciales').classList.remove('oculto-acceso');
    document.getElementById('login-password').value = '';
    document.getElementById('login-password').focus();
}

function paginaInicialDe(u) {
    const orden = ['generador', 'cuentas', 'control', 'panel', 'direccion', 'usuarios'];
    return orden.find(p => u.accesos.includes(p)) || (u.accesos.includes('editor_usuarios') ? 'usuarios' : 'generador');
}

// Si ya hay sesion abierta (con el formato nuevo), entra directo
const sesionPrevia = obtenerSesion();
if (sesionPrevia && sesionPrevia.usuario && Array.isArray(sesionPrevia.accesos)) {
    window.location.href = 'pag/' + paginaInicialDe(sesionPrevia) + '.html';
} else {
    localStorage.removeItem('pibe_sesion_activa');

    const fecha = new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    document.getElementById('fecha-acceso').innerText = fecha.charAt(0).toUpperCase() + fecha.slice(1);

    usuariosListos = cargarUsuarios().then(resultado => {
        USUARIOS_ACCESO = resultado.usuarios;
        mostrarEstadoConexion(resultado);
    });

    document.getElementById('boton-ojo').addEventListener('click', alternarVerContrasena);
    ['login-usuario', 'login-password'].forEach(id => {
        const campo = document.getElementById(id);
        campo.addEventListener('input', ocultarErrorAcceso);
        campo.addEventListener('keydown', e => {
            if (e.key === 'Enter') {
                if (id === 'login-usuario') document.getElementById('login-password').focus();
                else iniciarSesion();
            }
        });
    });
    document.getElementById('login-usuario').focus();
}
