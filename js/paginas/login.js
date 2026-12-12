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

    localStorage.setItem('pibe_sesion_activa', JSON.stringify(usuarioParaSesion(usuarioObj)));
    window.location.href = 'pag/' + paginaInicialDe(usuarioObj) + '.html';
}

function paginaInicialDe(u) {
    const orden = ['generador', 'cuentas', 'control', 'panel', 'usuarios'];
    return orden.find(p => u.accesos.includes(p)) || 'generador';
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
