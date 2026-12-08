// CONFIGURACION DE FIREBASE (Realtime Database)
//
// 1. En la consola de Firebase entra a: Configuracion (engrane) > General > "Tus apps".
// 2. Si no hay ninguna app, presiona el icono Web </> y registra una (ej. "gestor-web").
// 3. Firebase te muestra un bloque "const firebaseConfig = { ... }".
//    Copia cada valor aqui abajo, entre las comillas.
// 4. databaseURL es la direccion que aparece arriba de tus datos en Realtime Database
//    (termina en  -default-rtdb.firebaseio.com ). Debe empezar con https://
//
// Mientras estos datos esten vacios, el sistema funciona con la lista de js/datos/usuarios.js.

const FIREBASE_CONFIG = {
    apiKey: "AIzaSyDEeyWaG_Nus-acAltSD2ig07tXSYqSaVk",
    authDomain: "gestor-finanzas-4efed.firebaseapp.com",
    databaseURL: "https://gestor-finanzas-4efed-default-rtdb.firebaseio.com",
    projectId: "gestor-finanzas-4efed",
    storageBucket: "gestor-finanzas-4efed.firebasestorage.app",
    messagingSenderId: "227436158301",
    appId: "1:227436158301:web:afa30a8102f53daec0dcb4"
};
