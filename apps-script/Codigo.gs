/**
 * Backend serverless en Google Apps Script para SendToKindle.
 * Recibe peticiones POST desde la PWA alojada en GitHub Pages y envía
 * ficheros EPUB adjuntos usando la cuenta de Gmail propietaria del script.
 *
 * Configuración requerida en Apps Script:
 *   Configuración del proyecto -> Propiedades del script:
 *     - TOKEN_SECRETO (obligatoria): clave privada que valida la PWA.
 *     - CORREOS_KINDLE_PERMITIDOS (opcional): lista separada por comas de
 *       direcciones @kindle.com autorizadas.
 */

const TAMANO_MAXIMO_BYTES = 18 * 1024 * 1024; // 18 MB (margen seguro para Base64 + Gmail 25 MB)
const EXPRESION_CORREO_KINDLE = /^[a-zA-Z0-9._%+-]+@(free\.)?kindle\.(com|cn)$/i;

/**
 * Responde a peticiones GET sencillas para comprobar que la Web App está desplegada.
 * @returns {GoogleAppsScript.Content.TextOutput} Respuesta JSON de estado.
 */
function doGet() {
  return responderJson({
    ok: true,
    servicio: 'SendToKindle',
    mensaje: 'El endpoint está activo. Usa POST desde la aplicación web.'
  });
}

/**
 * Procesa las peticiones POST enviadas desde la PWA.
 * Se envía como text/plain desde el cliente para evitar preflight CORS en Apps Script.
 * @param {GoogleAppsScript.Events.DoPost} evento - Evento HTTP recibido.
 * @returns {GoogleAppsScript.Content.TextOutput} Respuesta JSON.
 */
function doPost(evento) {
  try {
    if (!evento || !evento.postData || !evento.postData.contents) {
      return responderJson({ ok: false, error: 'Petición vacía o inválida.' });
    }

    const carga = JSON.parse(evento.postData.contents);
    const propiedades = PropertiesService.getScriptProperties();
    const tokenGuardado = (propiedades.getProperty('TOKEN_SECRETO') || '').trim();

    if (!tokenGuardado) {
      return responderJson({
        ok: false,
        error: 'Falta configurar la propiedad TOKEN_SECRETO en Apps Script.'
      });
    }

    const tokenRecibido = String(carga.token || '').trim();
    if (!compararTextosSeguro(tokenRecibido, tokenGuardado)) {
      return responderJson({ ok: false, error: 'Token no válido.' });
    }

    const accion = String(carga.accion || 'enviar').toLowerCase();

    if (accion === 'probar') {
      return responderJson({
        ok: true,
        mensaje: 'Conexión correcta con Google Apps Script.',
        remitente: Session.getEffectiveUser().getEmail()
      });
    }

    if (accion !== 'enviar') {
      return responderJson({ ok: false, error: 'Acción no soportada.' });
    }

    return procesarEnvioEpub(carga, propiedades);
  } catch (error) {
    return responderJson({
      ok: false,
      error: 'Error en el servidor: ' + (error && error.message ? error.message : String(error))
    });
  }
}

/**
 * Valida los datos del libro y envía el correo con el adjunto EPUB a Kindle.
 * @param {Object} carga - Datos JSON enviados por el cliente.
 * @param {GoogleAppsScript.Properties.Properties} propiedades - Propiedades del script.
 * @returns {GoogleAppsScript.Content.TextOutput} Resultado del envío en JSON.
 */
function procesarEnvioEpub(carga, propiedades) {
  const correoDestino = String(carga.destino || '').trim().toLowerCase();
  if (!EXPRESION_CORREO_KINDLE.test(correoDestino)) {
    return responderJson({
      ok: false,
      error: 'La dirección destino debe terminar en @kindle.com, @free.kindle.com o @kindle.cn.'
    });
  }

  const listaPermitidos = (propiedades.getProperty('CORREOS_KINDLE_PERMITIDOS') || '').trim();
  if (listaPermitidos) {
    const permitidos = listaPermitidos
      .split(',')
      .map(function (correo) { return correo.trim().toLowerCase(); })
      .filter(Boolean);

    if (permitidos.length > 0 && permitidos.indexOf(correoDestino) === -1) {
      return responderJson({
        ok: false,
        error: 'La dirección destino no está en la lista de correos permitidos.'
      });
    }
  }

  const nombreOriginal = String(carga.nombreArchivo || '').trim();
  const nombreLimpio = sanearNombreArchivo(nombreOriginal);
  if (!nombreLimpio.toLowerCase().endsWith('.epub')) {
    return responderJson({
      ok: false,
      error: 'Solo se permiten ficheros con extensión .epub.'
    });
  }

  const contenidoBase64 = String(carga.contenidoBase64 || '').trim();
  if (!contenidoBase64) {
    return responderJson({
      ok: false,
      error: 'No se recibió el contenido del fichero EPUB.'
    });
  }

  const bytesDecodificados = Utilities.base64Decode(contenidoBase64);
  if (bytesDecodificados.length === 0) {
    return responderJson({
      ok: false,
      error: 'El fichero EPUB está vacío.'
    });
  }

  if (bytesDecodificados.length > TAMANO_MAXIMO_BYTES) {
    return responderJson({
      ok: false,
      error: 'El fichero supera el límite máximo permitido de 18 MB.'
    });
  }

  // Comprobación ligera de cabecera ZIP ("PK"), ya que todo EPUB es un archivo ZIP.
  const firmaValida =
    bytesDecodificados.length >= 2 &&
    (bytesDecodificados[0] & 0xff) === 0x50 &&
    (bytesDecodificados[1] & 0xff) === 0x4b;

  if (!firmaValida) {
    return responderJson({
      ok: false,
      error: 'El fichero no parece ser un archivo EPUB válido.'
    });
  }

  const adjunto = Utilities.newBlob(bytesDecodificados, 'application/epub+zip', nombreLimpio);
  const asuntoBase = String(carga.asunto || '').trim();
  const asunto = asuntoBase || nombreLimpio.replace(/\.epub$/i, '');
  const cuerpo = 'Enviado desde SendToKindle.';

  GmailApp.sendEmail(correoDestino, asunto, cuerpo, {
    attachments: [adjunto]
  });

  return responderJson({
    ok: true,
    mensaje: 'Libro enviado correctamente a ' + correoDestino + '.',
    archivo: nombreLimpio,
    tamanoBytes: bytesDecodificados.length,
    destino: correoDestino
  });
}

/**
 * Limpia caracteres problemáticos del nombre de archivo para usarlo como adjunto.
 * @param {string} nombreOriginal - Nombre enviado por el navegador.
 * @returns {string} Nombre de archivo seguro.
 */
function sanearNombreArchivo(nombreOriginal) {
  const soloNombre = nombreOriginal.replace(/^.*[\\/]/, '');
  const sinCaracteresRaros = soloNombre.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
  return sinCaracteresRaros || 'libro.epub';
}

/**
 * Compara dos cadenas en tiempo aproximadamente constante para validar el token.
 * @param {string} textoA - Primera cadena.
 * @param {string} textoB - Segunda cadena.
 * @returns {boolean} Verdadero si ambas cadenas coinciden.
 */
function compararTextosSeguro(textoA, textoB) {
  if (textoA.length !== textoB.length) {
    return false;
  }
  let diferencia = 0;
  for (let indice = 0; indice < textoA.length; indice++) {
    diferencia |= textoA.charCodeAt(indice) ^ textoB.charCodeAt(indice);
  }
  return diferencia === 0;
}

/**
 * Construye una respuesta HTTP con contenido JSON.
 * @param {Object} datos - Objeto serializable a JSON.
 * @returns {GoogleAppsScript.Content.TextOutput} Salida HTTP JSON.
 */
function responderJson(datos) {
  return ContentService
    .createTextOutput(JSON.stringify(datos))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Función opcional de ayuda: ejecútala una vez desde el editor de Apps Script
 * para generar un TOKEN_SECRETO aleatorio y verlo en el registro de ejecución.
 * No subas nunca el token generado al repositorio.
 */
function generarTokenSecreto() {
  const propiedades = PropertiesService.getScriptProperties();
  const nuevoToken = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  propiedades.setProperty('TOKEN_SECRETO', nuevoToken);
  Logger.log('TOKEN_SECRETO guardado. Cópialo en los Ajustes de la PWA: ' + nuevoToken);
}
