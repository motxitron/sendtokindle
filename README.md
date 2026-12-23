# SendToKindle

Aplicación web progresiva (**PWA**) sencilla y ligera para enviar ficheros `.epub` adjuntos a una cuenta `@kindle.com`, instalable en el móvil o accesible desde GitHub Pages.

El envío del correo se realiza a través de **Google Apps Script** usando tu propia cuenta de Gmail (`motxitron@gmail.com`), sin necesidad de servidores ni de guardar contraseñas SMTP en el repositorio.

## Arquitectura

```mermaid
flowchart LR
    U["Usuario (Móvil / Web)"] --> PWA["PWA en GitHub Pages"]
    PWA -->|"POST JSON (text/plain) + token"| GAS["Google Apps Script (Web App)"]
    GAS -->|"GmailApp.sendEmail + adjunto .epub"| K["Cuenta @kindle.com"]
```

- **Frontend (GitHub Pages):** HTML, CSS y JavaScript puro, instalable en Android, iOS y escritorio. Guarda la URL del endpoint, el token personal y el historial reciente únicamente en el `localStorage` del navegador.
- **Backend serverless (Google Apps Script):** Valida el token secreto, comprueba extensión `.epub`, cabecera ZIP y tamaño máximo (**18 MB** para respetar el límite de Gmail con Base64) y envía el adjunto desde tu Gmail.
- **Seguridad:** Ninguna contraseña ni token se sube a GitHub.

## Estructura del proyecto

- [index.html](index.html) — Interfaz principal y diálogo de ajustes.
- [estilos.css](estilos.css) — Estilos adaptables a móvil con tema claro y oscuro.
- [app.js](app.js) — Validación de `.epub`, codificación Base64, envío, historial y PWA.
- [sw.js](sw.js) — Service Worker para caché estática y modo instalable.
- [manifest.webmanifest](manifest.webmanifest) — Metadatos de instalación PWA.
- [iconos/](iconos/) — Iconos SVG y PNG (`192`, `512`, `maskable` y `apple-touch-icon`).
- [apps-script/Codigo.gs](apps-script/Codigo.gs) — Backend serverless para pegar en Google Apps Script.
- [.github/workflows/pages.yml](.github/workflows/pages.yml) — Despliegue automático a GitHub Pages.

## Hitos del proyecto

Cada hito completado se va marcando aquí conforme avanzamos en el flujo de trabajo:

- [x] Definir arquitectura sin credenciales en GitHub (PWA estática + Google Apps Script + `README.md`).
- [x] Generar iconos SVG/PNG (`192`, `512`, `maskable`, `apple-touch-icon`) y manifiesto PWA.
- [x] Implementar backend serverless en [apps-script/Codigo.gs](apps-script/Codigo.gs) con validación de token, extensión `.epub`, firma ZIP y tamaño máximo.
- [x] Implementar interfaz PWA en HTML/CSS/JS puro con arrastrar/soltar, tema claro/oscuro, modal de ajustes, prueba de conexión e historial local.
- [x] Implementar Service Worker ([sw.js](sw.js)) y soporte de instalación (`beforeinstallprompt` + guía iOS).
- [x] Adaptar la PWA para su uso desde Tor Browser (respaldo en memoria si `localStorage` se restringe, exportar/importar ajustes en JSON, `<noscript>` y detección de respuestas HTML de Google).
- [x] Crear flujo de despliegue automático en GitHub Pages ([.github/workflows/pages.yml](.github/workflows/pages.yml)).
- [ ] Subir cambios a `main` en GitHub y activar GitHub Pages (*Settings → Pages → Source: GitHub Actions*).
- [ ] Crear y desplegar la Web App de Google Apps Script con `motxitron@gmail.com` y configurar `TOKEN_SECRETO`.
- [ ] Añadir `motxitron@gmail.com` como correo aprobado en Amazon Kindle.
- [ ] Realizar prueba real de extremo a extremo desde web, móvil y Tor Browser (y verificar recepción en Kindle).
- [ ] *(Opcional / futuro)* Integrar Web Share Target en Android para compartir un `.epub` directamente a SendToKindle desde el explorador de archivos.

## Guía de puesta en marcha

### 1. Desplegar el backend en Google Apps Script

1. Entra en [script.google.com](https://script.google.com/) con tu cuenta `motxitron@gmail.com`.
2. Crea un **Nuevo proyecto** llamado `SendToKindle`.
3. Borra el contenido de `Código.gs` y pega el código de [apps-script/Codigo.gs](apps-script/Codigo.gs).
4. Genera tu token secreto (elige una de las dos formas):
   - **Automática:** selecciona la función `generarTokenSecreto` arriba y pulsa **Ejecutar**. Autoriza los permisos de Gmail/Script y copia el token que aparece en el registro de ejecución.
   - **Manual:** ve a **Configuración del proyecto → Propiedades del script → Añadir propiedad**, crea `TOKEN_SECRETO` con una clave larga y aleatoria.
   - *(Opcional)* Puedes crear también `CORREOS_KINDLE_PERMITIDOS` con tus direcciones `@kindle.com` separadas por comas para restringir aún más los envíos.
5. Pulsa **Implementar → Nueva implementación**:
   - Tipo: **Aplicación web**.
   - Ejecutar como: **Yo (`motxitron@gmail.com`)**.
   - Quién tiene acceso: **Cualquier persona**. *(La seguridad la garantiza el `TOKEN_SECRETO` que valida el servidor en cada `POST`.)*
6. Copia la **URL de la aplicación web** (termina en `/exec`).

> **Nota al actualizar `Codigo.gs`:** si modificas el código en el futuro, recuerda crear una nueva versión desde **Implementar → Gestionar implementaciones**.

### 2. Autorizar el correo remitente en Amazon Kindle

1. Ve a Amazon → **Gestionar contenido y dispositivos → Preferencias**.
2. Abre **Configuración de documentos personales**.
3. En **Lista de direcciones de correo electrónico aprobadas para el envío de documentos personales**, añade `motxitron@gmail.com`.
4. En esa misma sección verás tu dirección `@kindle.com` de destino.

### 3. Activar GitHub Pages

1. Haz *commit* y *push* de estos archivos a la rama `main` de `motxitron/sendtokindle`.
2. En GitHub, abre **Settings → Pages**.
3. En **Build and deployment → Source**, selecciona **GitHub Actions**.
4. Tras ejecutarse el flujo **Desplegar en GitHub Pages**, la app quedará publicada en:
   `https://motxitron.github.io/sendtokindle/`

### 4. Configurar e instalar la app

1. Abre la URL de GitHub Pages desde el ordenador o el móvil.
2. Pulsa el botón de **Ajustes** (⚙️) e introduce:
   - La **URL de la Web App** de Google Apps Script.
   - Tu **Token secreto personal** (`TOKEN_SECRETO`).
   - Tu **Correo Kindle por defecto** (`...@kindle.com`).
3. Pulsa **Probar conexión** y después **Guardar**.
4. Para instalarla como aplicación:
   - **Android (Chrome/Edge):** pulsa el aviso **Instalar** o el menú del navegador → *Instalar aplicación*.
   - **iPhone / iPad (Safari):** pulsa **Compartir → Añadir a pantalla de inicio**.
   - **Escritorio (Chrome/Edge):** pulsa el icono de instalación en la barra de direcciones.

## Uso desde Tor Browser

La aplicación está pensada para poder abrirse directamente en **Tor Browser** (escritorio o Android) sin funcionalidades extra que añadan complejidad:

1. **Nivel de seguridad:** utiliza **Estándar** o **Más seguro** (el nivel *El más seguro* desactiva JavaScript y la app no puede leer ni enviar el `.epub`).
2. **Persistencia de ajustes:** Tor Browser suele limpiar `localStorage` al cerrar la ventana o usar *Nueva identidad*. Desde **Ajustes** puedes usar **Exportar JSON** una sola vez y **Importar JSON** en nuevas sesiones *(guarda ese archivo en un lugar privado y nunca lo subas a GitHub, ya que contiene tu token)*.
3. **Verificación de Google:** ocasionalmente Google puede bloquear o mostrar una página HTML de verificación a un nodo de salida Tor. Si aparece el aviso de respuesta HTML, pulsa **Nuevo circuito para este sitio** en Tor Browser y vuelve a intentar el envío.

## Solución rápida de problemas

- **Error `Token no válido`:** comprueba que el token en Ajustes coincide exactamente con `TOKEN_SECRETO` en las propiedades del script.
- **No llega el libro al Kindle:** revisa que `motxitron@gmail.com` esté añadido como correo aprobado en Amazon y comprueba la carpeta *Enviados* de Gmail.
- **Error de tamaño:** el límite de la app es de **18 MB** por fichero `.epub` para dejar margen al codificar en Base64 dentro del límite de 25 MB de Gmail.
- **Actualización del código de Apps Script no se refleja:** al editar `Codigo.gs` hay que implementar una nueva versión en **Gestionar implementaciones**.
