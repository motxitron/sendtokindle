/**
 * Lógica principal de la PWA SendToKindle.
 * Gestiona la configuración local, la selección de archivos EPUB, el envío
 * al endpoint de Google Apps Script, el historial reciente, el tema y la
 * instalación como aplicación progresiva.
 */

'use strict';

const CLAVE_CONFIGURACION = 'sendtokindle_configuracion_v1';
const CLAVE_HISTORIAL = 'sendtokindle_historial_v1';
const CLAVE_TEMA = 'sendtokindle_tema_v1';
const TAMANO_MAXIMO_BYTES = 18 * 1024 * 1024; // 18 MB (límite seguro para Base64 + Gmail)
const MAXIMO_ELEMENTOS_HISTORIAL = 10;
const EXPRESION_CORREO_KINDLE = /^[a-zA-Z0-9._%+-]+@(free\.)?kindle\.(com|cn)$/i;

/** Estado en memoria de la sesión actual */
let archivoActual = null;
let eventoInstalacionDiferido = null;
let configuracionMemoria = { urlScript: '', token: '', destinoDefecto: '' };
let historialMemoria = [];
let almacenamientoLocalDisponible = comprobarAlmacenamientoLocal();

/** Referencias a los elementos del DOM */
const elementos = {
  botonTema: document.getElementById('botonTema'),
  iconoTema: document.getElementById('iconoTema'),
  botonAbrirAjustes: document.getElementById('botonAbrirAjustes'),
  botonIrAjustes: document.getElementById('botonIrAjustes'),
  avisoInstalacion: document.getElementById('avisoInstalacion'),
  botonInstalar: document.getElementById('botonInstalar'),
  botonCerrarInstalacion: document.getElementById('botonCerrarInstalacion'),
  avisoConfiguracion: document.getElementById('avisoConfiguracion'),
  etiquetaEstadoConfig: document.getElementById('etiquetaEstadoConfig'),
  formularioEnvio: document.getElementById('formularioEnvio'),
  zonaArchivo: document.getElementById('zonaArchivo'),
  entradaArchivo: document.getElementById('entradaArchivo'),
  contenidoVacioZona: document.getElementById('contenidoVacioZona'),
  contenidoArchivoSeleccionado: document.getElementById('contenidoArchivoSeleccionado'),
  nombreArchivoSeleccionado: document.getElementById('nombreArchivoSeleccionado'),
  tamanoArchivoSeleccionado: document.getElementById('tamanoArchivoSeleccionado'),
  botonQuitarArchivo: document.getElementById('botonQuitarArchivo'),
  entradaDestino: document.getElementById('entradaDestino'),
  entradaAsunto: document.getElementById('entradaAsunto'),
  botonEnviar: document.getElementById('botonEnviar'),
  textoBotonEnviar: document.getElementById('textoBotonEnviar'),
  mensajeEstado: document.getElementById('mensajeEstado'),
  historialVacio: document.getElementById('historialVacio'),
  listaHistorial: document.getElementById('listaHistorial'),
  botonLimpiarHistorial: document.getElementById('botonLimpiarHistorial'),
  ayudaIos: document.getElementById('ayudaIos'),
  modalAjustes: document.getElementById('modalAjustes'),
  formularioAjustes: document.getElementById('formularioAjustes'),
  botonCerrarAjustes: document.getElementById('botonCerrarAjustes'),
  entradaUrlScript: document.getElementById('entradaUrlScript'),
  entradaToken: document.getElementById('entradaToken'),
  botonMostrarToken: document.getElementById('botonMostrarToken'),
  entradaDestinoDefecto: document.getElementById('entradaDestinoDefecto'),
  mensajeAjustes: document.getElementById('mensajeAjustes'),
  botonProbarConexion: document.getElementById('botonProbarConexion'),
  botonGuardarAjustes: document.getElementById('botonGuardarAjustes'),
  botonBorrarAjustes: document.getElementById('botonBorrarAjustes'),
  botonExportarAjustes: document.getElementById('botonExportarAjustes'),
  botonImportarAjustes: document.getElementById('botonImportarAjustes'),
  entradaImportarAjustes: document.getElementById('entradaImportarAjustes')
};

/**
 * Inicializa la aplicación al cargar el DOM.
 */
function iniciarAplicacion() {
  aplicarTemaGuardado();
  cargarConfiguracionEnInterfaz();
  renderizarHistorial();
  configurarEventos();
  comprobarAyudaIos();
  registrarServiceWorker();
}

/**
 * Registra todos los escuchadores de eventos de la interfaz.
 */
function configurarEventos() {
  elementos.botonTema.addEventListener('click', alternarTema);
  elementos.botonAbrirAjustes.addEventListener('click', abrirModalAjustes);
  elementos.botonIrAjustes.addEventListener('click', abrirModalAjustes);
  elementos.botonCerrarAjustes.addEventListener('click', cerrarModalAjustes);

  // Cerrar el diálogo al pulsar fuera del contenido.
  elementos.modalAjustes.addEventListener('click', (evento) => {
    if (evento.target === elementos.modalAjustes) {
      cerrarModalAjustes();
    }
  });

  // Zona de selección y arrastrar/soltar.
  elementos.zonaArchivo.addEventListener('click', (evento) => {
    if (evento.target === elementos.botonQuitarArchivo) {
      return;
    }
    elementos.entradaArchivo.click();
  });

  elementos.zonaArchivo.addEventListener('keydown', (evento) => {
    if (evento.key === 'Enter' || evento.key === ' ') {
      evento.preventDefault();
      elementos.entradaArchivo.click();
    }
  });

  elementos.entradaArchivo.addEventListener('change', () => {
    const archivo = elementos.entradaArchivo.files && elementos.entradaArchivo.files[0];
    if (archivo) {
      seleccionarArchivo(archivo);
    }
  });

  elementos.zonaArchivo.addEventListener('dragover', (evento) => {
    evento.preventDefault();
    elementos.zonaArchivo.classList.add('arrastrando');
  });

  elementos.zonaArchivo.addEventListener('dragleave', () => {
    elementos.zonaArchivo.classList.remove('arrastrando');
  });

  elementos.zonaArchivo.addEventListener('drop', (evento) => {
    evento.preventDefault();
    elementos.zonaArchivo.classList.remove('arrastrando');
    const archivo = evento.dataTransfer && evento.dataTransfer.files && evento.dataTransfer.files[0];
    if (archivo) {
      seleccionarArchivo(archivo);
    }
  });

  elementos.botonQuitarArchivo.addEventListener('click', (evento) => {
    evento.stopPropagation();
    limpiarArchivoSeleccionado();
  });

  // Envío principal y ajustes.
  elementos.formularioEnvio.addEventListener('submit', manejarEnvioFormulario);
  elementos.formularioAjustes.addEventListener('submit', manejarGuardarAjustes);
  elementos.botonProbarConexion.addEventListener('click', manejarProbarConexion);
  elementos.botonBorrarAjustes.addEventListener('click', manejarBorrarAjustes);
  elementos.botonExportarAjustes.addEventListener('click', manejarExportarAjustes);
  elementos.botonImportarAjustes.addEventListener('click', () => {
    elementos.entradaImportarAjustes.click();
  });
  elementos.entradaImportarAjustes.addEventListener('change', manejarImportarAjustes);
  elementos.botonMostrarToken.addEventListener('click', alternarVisibilidadToken);
  elementos.botonLimpiarHistorial.addEventListener('click', manejarLimpiarHistorial);

  // Instalación como PWA.
  window.addEventListener('beforeinstallprompt', (evento) => {
    evento.preventDefault();
    eventoInstalacionDiferido = evento;
    elementos.avisoInstalacion.classList.remove('oculto');
  });

  window.addEventListener('appinstalled', () => {
    eventoInstalacionDiferido = null;
    elementos.avisoInstalacion.classList.add('oculto');
    mostrarMensaje(elementos.mensajeEstado, 'Aplicación instalada correctamente.', 'exito');
  });

  elementos.botonInstalar.addEventListener('click', async () => {
    if (!eventoInstalacionDiferido) {
      return;
    }
    eventoInstalacionDiferido.prompt();
    await eventoInstalacionDiferido.userChoice;
    eventoInstalacionDiferido = null;
    elementos.avisoInstalacion.classList.add('oculto');
  });

  elementos.botonCerrarInstalacion.addEventListener('click', () => {
    elementos.avisoInstalacion.classList.add('oculto');
  });
}

/**
 * Comprueba si localStorage es accesible y permite escritura (Tor Browser u
 * otros navegadores con privacidad estricta pueden restringirlo).
 * @returns {boolean} Verdadero si localStorage funciona.
 */
function comprobarAlmacenamientoLocal() {
  try {
    const clavePrueba = '__sendtokindle_prueba__';
    localStorage.setItem(clavePrueba, '1');
    localStorage.removeItem(clavePrueba);
    return true;
  } catch {
    return false;
  }
}

/**
 * Lee un valor de localStorage de forma segura.
 * @param {string} clave - Nombre de la clave.
 * @returns {string|null} Valor leído o null si no está disponible.
 */
function leerDeAlmacenamiento(clave) {
  if (!almacenamientoLocalDisponible) {
    return null;
  }
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}

/**
 * Escribe un valor en localStorage de forma segura.
 * @param {string} clave - Nombre de la clave.
 * @param {string} valor - Cadena a guardar.
 */
function escribirEnAlmacenamiento(clave, valor) {
  if (!almacenamientoLocalDisponible) {
    return;
  }
  try {
    localStorage.setItem(clave, valor);
  } catch {
    // Mantenemos el respaldo en memoria para no interrumpir la sesión.
  }
}

/**
 * Elimina un valor de localStorage de forma segura.
 * @param {string} clave - Nombre de la clave.
 */
function eliminarDeAlmacenamiento(clave) {
  if (!almacenamientoLocalDisponible) {
    return;
  }
  try {
    localStorage.removeItem(clave);
  } catch {
    // Sin acción si el navegador bloquea el almacenamiento.
  }
}

/**
 * Obtiene la configuración guardada en localStorage o en memoria.
 * @returns {{urlScript: string, token: string, destinoDefecto: string}} Configuración actual.
 */
function leerConfiguracion() {
  try {
    const texto = leerDeAlmacenamiento(CLAVE_CONFIGURACION);
    if (!texto) {
      return { ...configuracionMemoria };
    }
    const datos = JSON.parse(texto);
    const configuracion = {
      urlScript: typeof datos.urlScript === 'string' ? datos.urlScript.trim() : '',
      token: typeof datos.token === 'string' ? datos.token.trim() : '',
      destinoDefecto: typeof datos.destinoDefecto === 'string' ? datos.destinoDefecto.trim() : ''
    };
    configuracionMemoria = { ...configuracion };
    return configuracion;
  } catch {
    return { ...configuracionMemoria };
  }
}

/**
 * Guarda la configuración en localStorage y mantiene copia en memoria.
 * @param {{urlScript: string, token: string, destinoDefecto: string}} configuracion - Datos a persistir.
 */
function guardarConfiguracion(configuracion) {
  configuracionMemoria = { ...configuracion };
  escribirEnAlmacenamiento(CLAVE_CONFIGURACION, JSON.stringify(configuracion));
}

/**
 * Comprueba si la configuración mínima está presente.
 * @param {{urlScript: string, token: string}} configuracion - Configuración a evaluar.
 * @returns {boolean} Verdadero si tiene URL y token.
 */
function configuracionEstaCompleta(configuracion) {
  return Boolean(configuracion.urlScript && configuracion.token);
}

/**
 * Actualiza los indicadores visuales y campos según la configuración almacenada.
 */
function cargarConfiguracionEnInterfaz() {
  const configuracion = leerConfiguracion();
  const completa = configuracionEstaCompleta(configuracion);

  elementos.etiquetaEstadoConfig.textContent = completa ? 'Configurada' : 'Sin configurar';
  elementos.etiquetaEstadoConfig.classList.toggle('insignia-lista', completa);
  elementos.etiquetaEstadoConfig.classList.toggle('insignia-pendiente', !completa);
  elementos.avisoConfiguracion.classList.toggle('oculto', completa);

  if (configuracion.destinoDefecto && !elementos.entradaDestino.value) {
    elementos.entradaDestino.value = configuracion.destinoDefecto;
  }
}

/**
 * Abre el modal de ajustes rellenando los campos con los valores guardados.
 */
function abrirModalAjustes() {
  const configuracion = leerConfiguracion();
  elementos.entradaUrlScript.value = configuracion.urlScript;
  elementos.entradaToken.value = configuracion.token;
  elementos.entradaDestinoDefecto.value = configuracion.destinoDefecto;
  ocultarMensaje(elementos.mensajeAjustes);
  if (typeof elementos.modalAjustes.showModal === 'function') {
    elementos.modalAjustes.showModal();
  } else {
    elementos.modalAjustes.setAttribute('open', 'open');
  }
}

/**
 * Cierra el modal de ajustes.
 */
function cerrarModalAjustes() {
  if (typeof elementos.modalAjustes.close === 'function') {
    elementos.modalAjustes.close();
  } else {
    elementos.modalAjustes.removeAttribute('open');
  }
}

/**
 * Valida y guarda los ajustes introducidos por el usuario.
 * @param {SubmitEvent} evento - Evento de envío del formulario.
 */
function manejarGuardarAjustes(evento) {
  evento.preventDefault();
  ocultarMensaje(elementos.mensajeAjustes);

  const urlScript = elementos.entradaUrlScript.value.trim();
  const token = elementos.entradaToken.value.trim();
  const destinoDefecto = elementos.entradaDestinoDefecto.value.trim().toLowerCase();

  if (!esUrlAppsScriptValida(urlScript)) {
    mostrarMensaje(
      elementos.mensajeAjustes,
      'Introduce una URL válida de Google Apps Script (debe comenzar por https://script.google.com/).',
      'error'
    );
    return;
  }

  if (!token) {
    mostrarMensaje(elementos.mensajeAjustes, 'El token secreto es obligatorio.', 'error');
    return;
  }

  if (destinoDefecto && !EXPRESION_CORREO_KINDLE.test(destinoDefecto)) {
    mostrarMensaje(
      elementos.mensajeAjustes,
      'El correo Kindle por defecto debe terminar en @kindle.com, @free.kindle.com o @kindle.cn.',
      'error'
    );
    return;
  }

  guardarConfiguracion({ urlScript, token, destinoDefecto });
  if (destinoDefecto) {
    elementos.entradaDestino.value = destinoDefecto;
  }
  cargarConfiguracionEnInterfaz();
  mostrarMensaje(elementos.mensajeAjustes, 'Ajustes guardados en este dispositivo.', 'exito');
}

/**
 * Prueba la conectividad y el token con el endpoint de Google Apps Script.
 */
async function manejarProbarConexion() {
  ocultarMensaje(elementos.mensajeAjustes);
  const urlScript = elementos.entradaUrlScript.value.trim();
  const token = elementos.entradaToken.value.trim();

  if (!esUrlAppsScriptValida(urlScript) || !token) {
    mostrarMensaje(elementos.mensajeAjustes, 'Completa primero una URL válida y el token.', 'error');
    return;
  }

  elementos.botonProbarConexion.disabled = true;
  elementos.botonProbarConexion.textContent = 'Probando...';

  try {
    const respuesta = await llamarBackend(urlScript, {
      accion: 'probar',
      token
    });

    if (respuesta.ok) {
      const detalle = respuesta.remitente ? ` (remitente: ${respuesta.remitente})` : '';
      mostrarMensaje(elementos.mensajeAjustes, `${respuesta.mensaje}${detalle}`, 'exito');
    } else {
      mostrarMensaje(elementos.mensajeAjustes, respuesta.error || 'No se pudo validar la conexión.', 'error');
    }
  } catch (error) {
    mostrarMensaje(
      elementos.mensajeAjustes,
      `Error al conectar con el servidor: ${error.message}`,
      'error'
    );
  } finally {
    elementos.botonProbarConexion.disabled = false;
    elementos.botonProbarConexion.textContent = 'Probar conexión';
  }
}

/**
 * Elimina la configuración guardada en el navegador y en memoria.
 */
function manejarBorrarAjustes() {
  configuracionMemoria = { urlScript: '', token: '', destinoDefecto: '' };
  eliminarDeAlmacenamiento(CLAVE_CONFIGURACION);
  elementos.entradaUrlScript.value = '';
  elementos.entradaToken.value = '';
  elementos.entradaDestinoDefecto.value = '';
  cargarConfiguracionEnInterfaz();
  mostrarMensaje(elementos.mensajeAjustes, 'Configuración local eliminada.', 'info');
}

/**
 * Descarga un archivo JSON local con los ajustes actuales para poder
 * restaurarlos fácilmente al abrir una nueva sesión en Tor Browser.
 */
function manejarExportarAjustes() {
  ocultarMensaje(elementos.mensajeAjustes);
  const configuracion = {
    urlScript: elementos.entradaUrlScript.value.trim(),
    token: elementos.entradaToken.value.trim(),
    destinoDefecto: elementos.entradaDestinoDefecto.value.trim().toLowerCase()
  };

  if (!configuracionEstaCompleta(configuracion)) {
    mostrarMensaje(elementos.mensajeAjustes, 'Completa la URL y el token antes de exportar.', 'error');
    return;
  }

  const contenido = JSON.stringify(configuracion, null, 2);
  const bloque = new Blob([contenido], { type: 'application/json' });
  const urlTemporal = URL.createObjectURL(bloque);
  const enlace = document.createElement('a');
  enlace.href = urlTemporal;
  enlace.download = 'sendtokindle-ajustes.json';
  document.body.appendChild(enlace);
  enlace.click();
  document.body.removeChild(enlace);
  URL.revokeObjectURL(urlTemporal);

  mostrarMensaje(
    elementos.mensajeAjustes,
    'Ajustes exportados. Guarda el archivo en lugar seguro (no lo subas a GitHub).',
    'info'
  );
}

/**
 * Carga la configuración desde un archivo JSON exportado previamente.
 * @param {Event} evento - Evento change del selector de archivo.
 */
async function manejarImportarAjustes(evento) {
  ocultarMensaje(elementos.mensajeAjustes);
  const archivo = evento.target.files && evento.target.files[0];
  if (!archivo) {
    return;
  }

  try {
    const texto = await archivo.text();
    const datos = JSON.parse(texto);
    const configuracion = {
      urlScript: typeof datos.urlScript === 'string' ? datos.urlScript.trim() : '',
      token: typeof datos.token === 'string' ? datos.token.trim() : '',
      destinoDefecto: typeof datos.destinoDefecto === 'string' ? datos.destinoDefecto.trim().toLowerCase() : ''
    };

    if (!esUrlAppsScriptValida(configuracion.urlScript) || !configuracion.token) {
      mostrarMensaje(elementos.mensajeAjustes, 'El JSON no contiene una URL válida y un token.', 'error');
      return;
    }

    if (configuracion.destinoDefecto && !EXPRESION_CORREO_KINDLE.test(configuracion.destinoDefecto)) {
      mostrarMensaje(elementos.mensajeAjustes, 'El correo Kindle del JSON no es válido.', 'error');
      return;
    }

    guardarConfiguracion(configuracion);
    elementos.entradaUrlScript.value = configuracion.urlScript;
    elementos.entradaToken.value = configuracion.token;
    elementos.entradaDestinoDefecto.value = configuracion.destinoDefecto;
    if (configuracion.destinoDefecto) {
      elementos.entradaDestino.value = configuracion.destinoDefecto;
    }
    cargarConfiguracionEnInterfaz();
    mostrarMensaje(elementos.mensajeAjustes, 'Ajustes importados correctamente.', 'exito');
  } catch {
    mostrarMensaje(elementos.mensajeAjustes, 'No se pudo leer el archivo JSON de ajustes.', 'error');
  } finally {
    elementos.entradaImportarAjustes.value = '';
  }
}

/**
 * Alterna entre mostrar u ocultar el token en el campo de contraseña.
 */
function alternarVisibilidadToken() {
  const estaOculto = elementos.entradaToken.type === 'password';
  elementos.entradaToken.type = estaOculto ? 'text' : 'password';
  elementos.botonMostrarToken.textContent = estaOculto ? 'Ocultar' : 'Ver';
}

/**
 * Comprueba que la URL pertenezca al dominio oficial de Google Apps Script.
 * @param {string} url - Dirección introducida.
 * @returns {boolean} Verdadero si es una URL HTTPS válida de script.google.com.
 */
function esUrlAppsScriptValida(url) {
  try {
    const objetoUrl = new URL(url);
    return objetoUrl.protocol === 'https:' && objetoUrl.hostname === 'script.google.com';
  } catch {
    return false;
  }
}

/**
 * Valida y muestra el archivo EPUB seleccionado.
 * @param {File} archivo - Fichero elegido por el usuario.
 */
function seleccionarArchivo(archivo) {
  ocultarMensaje(elementos.mensajeEstado);

  if (!archivo.name.toLowerCase().endsWith('.epub')) {
    mostrarMensaje(elementos.mensajeEstado, 'Selecciona un fichero con extensión .epub.', 'error');
    limpiarArchivoSeleccionado();
    return;
  }

  if (archivo.size === 0) {
    mostrarMensaje(elementos.mensajeEstado, 'El fichero seleccionado está vacío.', 'error');
    limpiarArchivoSeleccionado();
    return;
  }

  if (archivo.size > TAMANO_MAXIMO_BYTES) {
    mostrarMensaje(
      elementos.mensajeEstado,
      `El fichero pesa ${formatearTamano(archivo.size)} y supera el límite máximo de 18 MB.`,
      'error'
    );
    limpiarArchivoSeleccionado();
    return;
  }

  archivoActual = archivo;
  elementos.nombreArchivoSeleccionado.textContent = archivo.name;
  elementos.tamanoArchivoSeleccionado.textContent = formatearTamano(archivo.size);
  elementos.contenidoVacioZona.classList.add('oculto');
  elementos.contenidoArchivoSeleccionado.classList.remove('oculto');
}

/**
 * Quita el archivo actualmente seleccionado.
 */
function limpiarArchivoSeleccionado() {
  archivoActual = null;
  elementos.entradaArchivo.value = '';
  elementos.contenidoArchivoSeleccionado.classList.add('oculto');
  elementos.contenidoVacioZona.classList.remove('oculto');
}

/**
 * Gestiona el envío del fichero EPUB a Google Apps Script.
 * @param {SubmitEvent} evento - Evento submit del formulario principal.
 */
async function manejarEnvioFormulario(evento) {
  evento.preventDefault();
  ocultarMensaje(elementos.mensajeEstado);

  const configuracion = leerConfiguracion();
  if (!configuracionEstaCompleta(configuracion)) {
    mostrarMensaje(elementos.mensajeEstado, 'Configura primero la URL y el token en Ajustes.', 'error');
    abrirModalAjustes();
    return;
  }

  if (!archivoActual) {
    mostrarMensaje(elementos.mensajeEstado, 'Selecciona un fichero .epub antes de enviar.', 'error');
    return;
  }

  const destino = elementos.entradaDestino.value.trim().toLowerCase();
  if (!EXPRESION_CORREO_KINDLE.test(destino)) {
    mostrarMensaje(
      elementos.mensajeEstado,
      'Introduce una dirección válida (@kindle.com, @free.kindle.com o @kindle.cn).',
      'error'
    );
    return;
  }

  const asunto = elementos.entradaAsunto.value.trim();

  elementos.botonEnviar.disabled = true;
  elementos.textoBotonEnviar.textContent = 'Preparando fichero...';

  try {
    const contenidoBase64 = await convertirArchivoABase64(archivoActual);
    elementos.textoBotonEnviar.textContent = 'Enviando a Kindle...';

    const respuesta = await llamarBackend(configuracion.urlScript, {
      accion: 'enviar',
      token: configuracion.token,
      destino,
      asunto,
      nombreArchivo: archivoActual.name,
      contenidoBase64
    });

    if (respuesta.ok) {
      registrarEnHistorial({
        archivo: archivoActual.name,
        tamano: archivoActual.size,
        destino,
        fecha: new Date().toISOString(),
        exito: true
      });
      mostrarMensaje(
        elementos.mensajeEstado,
        respuesta.mensaje || `Enviado correctamente a ${destino}.`,
        'exito'
      );
      limpiarArchivoSeleccionado();
      elementos.entradaAsunto.value = '';
    } else {
      registrarEnHistorial({
        archivo: archivoActual.name,
        tamano: archivoActual.size,
        destino,
        fecha: new Date().toISOString(),
        exito: false
      });
      mostrarMensaje(elementos.mensajeEstado, respuesta.error || 'No se pudo enviar el libro.', 'error');
    }
  } catch (error) {
    mostrarMensaje(
      elementos.mensajeEstado,
      `Error durante el envío: ${error.message}`,
      'error'
    );
  } finally {
    elementos.botonEnviar.disabled = false;
    elementos.textoBotonEnviar.textContent = 'Enviar a Kindle';
  }
}

/**
 * Envía una petición POST al endpoint de Google Apps Script evitando preflight CORS.
 * @param {string} urlScript - URL de la Web App desplegada.
 * @param {Object} datos - Carga útil JSON.
 * @returns {Promise<Object>} Respuesta JSON del backend.
 */
async function llamarBackend(urlScript, datos) {
  const respuestaHttp = await fetch(urlScript, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8'
    },
    body: JSON.stringify(datos)
  });

  const textoRespuesta = await respuestaHttp.text();
  if (!respuestaHttp.ok) {
    throw new Error(`El servidor respondió con estado ${respuestaHttp.status}.`);
  }

  try {
    return JSON.parse(textoRespuesta);
  } catch {
    const pareceHtml = /^\s*<(!doctype|html)/i.test(textoRespuesta);
    if (pareceHtml) {
      throw new Error(
        'Google devolvió una página HTML en lugar de JSON. Comprueba que la URL termine en /exec con acceso "Cualquier persona" o renueva el circuito en Tor Browser si Google mostró una verificación.'
      );
    }
    throw new Error('La respuesta del servidor no tiene formato JSON válido.');
  }
}

/**
 * Convierte un objeto File a una cadena Base64 sin el prefijo data:.
 * @param {File} archivo - Fichero a codificar.
 * @returns {Promise<string>} Contenido en Base64.
 */
function convertirArchivoABase64(archivo) {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => {
      const resultado = String(lector.result || '');
      const indiceComa = resultado.indexOf(',');
      if (indiceComa === -1) {
        rechazar(new Error('No se pudo leer el contenido del fichero.'));
        return;
      }
      resolver(resultado.slice(indiceComa + 1));
    };
    lector.onerror = () => rechazar(new Error('Error al leer el fichero en el dispositivo.'));
    lector.readAsDataURL(archivo);
  });
}

/**
 * Lee el historial local de envíos o usa el respaldo en memoria.
 * @returns {Array<Object>} Lista de envíos recientes.
 */
function leerHistorial() {
  try {
    const texto = leerDeAlmacenamiento(CLAVE_HISTORIAL);
    if (!texto) {
      return [...historialMemoria];
    }
    const lista = JSON.parse(texto);
    if (Array.isArray(lista)) {
      historialMemoria = [...lista];
      return lista;
    }
    return [...historialMemoria];
  } catch {
    return [...historialMemoria];
  }
}

/**
 * Añade un registro al historial local y refresca la vista.
 * @param {{archivo: string, tamano: number, destino: string, fecha: string, exito: boolean}} entrada - Registro del envío.
 */
function registrarEnHistorial(entrada) {
  const historial = leerHistorial();
  historial.unshift(entrada);
  const recortado = historial.slice(0, MAXIMO_ELEMENTOS_HISTORIAL);
  historialMemoria = [...recortado];
  escribirEnAlmacenamiento(CLAVE_HISTORIAL, JSON.stringify(recortado));
  renderizarHistorial();
}

/**
 * Dibuja la lista del historial usando nodos DOM seguros (sin innerHTML).
 */
function renderizarHistorial() {
  const historial = leerHistorial();
  elementos.listaHistorial.textContent = '';

  const hayElementos = historial.length > 0;
  elementos.historialVacio.classList.toggle('oculto', hayElementos);
  elementos.botonLimpiarHistorial.classList.toggle('oculto', !hayElementos);

  for (const entrada of historial) {
    const item = document.createElement('li');
    item.className = 'elemento-historial';

    const detalles = document.createElement('div');
    detalles.className = 'historial-detalles';

    const titulo = document.createElement('strong');
    titulo.textContent = entrada.archivo;

    const metadatos = document.createElement('span');
    const fechaFormateada = new Date(entrada.fecha).toLocaleString('es-ES', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
    metadatos.textContent = `${entrada.destino} · ${formatearTamano(entrada.tamano)} · ${fechaFormateada}`;

    detalles.appendChild(titulo);
    detalles.appendChild(metadatos);

    const estado = document.createElement('span');
    estado.className = entrada.exito ? 'insignia insignia-lista' : 'insignia insignia-pendiente';
    estado.textContent = entrada.exito ? 'Enviado' : 'Error';

    item.appendChild(detalles);
    item.appendChild(estado);
    elementos.listaHistorial.appendChild(item);
  }
}

/**
 * Borra el historial local de envíos.
 */
function manejarLimpiarHistorial() {
  historialMemoria = [];
  eliminarDeAlmacenamiento(CLAVE_HISTORIAL);
  renderizarHistorial();
}

/**
 * Muestra un mensaje de estado en un contenedor dado.
 * @param {HTMLElement} contenedor - Elemento donde se muestra el mensaje.
 * @param {string} texto - Mensaje legible para el usuario.
 * @param {'exito'|'error'|'info'} tipo - Estilo visual del mensaje.
 */
function mostrarMensaje(contenedor, texto, tipo) {
  contenedor.textContent = texto;
  contenedor.className = `mensaje mensaje-${tipo}`;
}

/**
 * Oculta un contenedor de mensaje de estado.
 * @param {HTMLElement} contenedor - Elemento a ocultar.
 */
function ocultarMensaje(contenedor) {
  contenedor.textContent = '';
  contenedor.className = 'mensaje oculto';
}

/**
 * Convierte bytes a una cadena legible (B, KB o MB).
 * @param {number} bytes - Cantidad de bytes.
 * @returns {string} Tamaño formateado.
 */
function formatearTamano(bytes) {
  if (!Number.isFinite(bytes) || bytes < 1024) {
    return `${bytes || 0} B`;
  }
  const kilobytes = bytes / 1024;
  if (kilobytes < 1024) {
    return `${kilobytes.toFixed(1)} KB`;
  }
  return `${(kilobytes / 1024).toFixed(2)} MB`;
}

/**
 * Aplica el tema elegido por el usuario o respeta la preferencia del sistema.
 */
function aplicarTemaGuardado() {
  const temaGuardado = leerDeAlmacenamiento(CLAVE_TEMA);
  if (temaGuardado === 'oscuro' || temaGuardado === 'claro') {
    document.documentElement.setAttribute('data-tema', temaGuardado);
  }
  actualizarIconoTema();
}

/**
 * Alterna entre tema claro y oscuro y lo guarda en el navegador.
 */
function alternarTema() {
  const temaActual = obtenerTemaEfectivo();
  const nuevoTema = temaActual === 'oscuro' ? 'claro' : 'oscuro';
  document.documentElement.setAttribute('data-tema', nuevoTema);
  escribirEnAlmacenamiento(CLAVE_TEMA, nuevoTema);
  actualizarIconoTema();
}

/**
 * Calcula si el tema activo es claro u oscuro.
 * @returns {'claro'|'oscuro'} Tema efectivo actual.
 */
function obtenerTemaEfectivo() {
  const atributo = document.documentElement.getAttribute('data-tema');
  if (atributo === 'oscuro' || atributo === 'claro') {
    return atributo;
  }
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro';
}

/**
 * Actualiza el icono del botón de tema según el estado actual.
 */
function actualizarIconoTema() {
  elementos.iconoTema.textContent = obtenerTemaEfectivo() === 'oscuro' ? '☀️' : '🌙';
}

/**
 * Muestra una breve indicación de instalación en iOS Safari si aún no está instalada.
 */
function comprobarAyudaIos() {
  const agente = navigator.userAgent || '';
  const esIos = /iPad|iPhone|iPod/.test(agente);
  const enModoApp = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (esIos && !enModoApp) {
    elementos.ayudaIos.classList.remove('oculto');
  }
}

/**
 * Registra el Service Worker para soporte offline y experiencia instalable.
 */
function registrarServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Si falla en local sin HTTPS o file:// no interrumpimos la interfaz.
      });
    });
  }
}

document.addEventListener('DOMContentLoaded', iniciarAplicacion);
