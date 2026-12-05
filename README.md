# Calefacción — guía de instalación

App para el iPhone que calcula cuánto vas a pagar de gas a partir de las horas que tu termostato Netatmo enciende la caldera, y guarda un registro de cuándo se ha encendido.

**Es una app de solo consulta:** no puede encender ni apagar la calefacción, ni cambiar la temperatura (más abajo se explica por qué).

---

## Antes de empezar

**Lo que necesitas:**
- Un ordenador. El montaje es más cómodo en el ordenador que en el móvil.
- Tu usuario y contraseña de Netatmo, los mismos de la app del termostato.
- Tu iPhone con Safari.
- Unos 45 minutos.

**Cómo funciona por dentro:**

```
Tu Netatmo ──(cada 2 horas)──▶ GitHub (un programa en Python lee los datos)
                                   │  los guarda cifrados con tu contraseña
                                   ▼
                              página web en GitHub ──▶ app en tu iPhone
```

GitHub es una web gratuita donde se guarda el proyecto. Hace dos trabajos: cada 2 horas ejecuta el programa que lee tu Netatmo y publica la app para que la abras en el iPhone. Como la publicación gratuita exige que el proyecto sea público, tus datos se guardan **cifrados con una contraseña que te inventas tú**: quien lo mire verá el código, pero no tu historial ni tus facturas.

**Ten a mano una nota** (en el ordenador o en papel) para apuntar 5 cosas a medida que las consigues. Al terminar puedes borrarla.

| # | Qué | Dónde lo consigues |
|---|---|---|
| 1 | Client ID de Netatmo | Paso 5 |
| 2 | Client secret de Netatmo | Paso 5 |
| 3 | Refresh token de Netatmo | Paso 6 |
| 4 | Token de GitHub | Paso 7 |
| 5 | Contraseña de la app | Paso 8 (te la inventas) |

---

## Paso 1 · Descomprimir el zip

1. Descarga `calefaccion-gas.zip` y descomprímelo.
   - **Windows:** clic derecho sobre el zip → *Extraer todo* → *Extraer*.
   - **Mac:** doble clic sobre el zip.
2. Se crea una carpeta `calefaccion-gas`. Dentro hay una carpeta llamada **`.github`** que tu ordenador puede ocultar porque empieza por punto. Haz que se vea:
   - **Windows 11:** en el explorador, *Ver → Mostrar → Elementos ocultos*. En Windows 10: pestaña *Vista* → marca *Elementos ocultos*.
   - **Mac:** dentro de la carpeta pulsa **Cmd + Mayúsculas + .** (punto).
3. Dentro de `calefaccion-gas` deberías ver: `.github`, `docs`, `cifrado.py`, `config.json`, `netatmo_sync.py`, `README.md` y `requirements.txt`.

## Paso 2 · Crear tu cuenta de GitHub

1. Entra en **https://github.com** → *Sign up*.
2. Pon tu email, una contraseña y un nombre de usuario. **Apúntate el nombre de usuario**, porque formará parte de la dirección de tu app.
3. Confirma el email con el código que te llega.

## Paso 3 · Crear el repositorio (la "carpeta" del proyecto en GitHub)

1. Arriba a la derecha, pulsa **+** → **New repository**.
2. Rellénalo así:
   - *Repository name:* `calefaccion-gas`
   - Marca **Public**.
   - **No** marques *Add a README file*.
3. Pulsa **Create repository**.

## Paso 4 · Subir los archivos

1. En la página del repositorio recién creado, pulsa el enlace **uploading an existing file**.
2. Abre la carpeta `calefaccion-gas` en tu ordenador, **selecciona todo lo que hay dentro** (Ctrl+A en Windows, Cmd+A en Mac), incluida `.github`, y arrástralo a la ventana del navegador. Arrastra el contenido de la carpeta, no la carpeta en sí.
3. Espera a que termine de subir y pulsa **Commit changes**.
4. **Compruébalo:** en la página del repositorio deben aparecer `.github`, `docs` y el resto de archivos. Entra en `.github` → `workflows`: tiene que estar `sync.yml`.

> **Si `.github` no aparece** (algunos navegadores no suben carpetas ocultas): pulsa **Add file → Create new file**, escribe como nombre exactamente `.github/workflows/sync.yml`, abre ese archivo en tu ordenador con el Bloc de notas (o TextEdit en Mac), copia todo su contenido, pégalo y pulsa **Commit changes**.

## Paso 5 · Crear tu "app de desarrollador" en Netatmo

Así es como el programa entra en **tu** cuenta de Netatmo sin guardar tu contraseña: Netatmo te da unas claves personales que solo sirven para leer.

1. Entra en **https://dev.netatmo.com** y pulsa *Log in* con tu usuario y contraseña de Netatmo.
2. Arriba a la derecha, abre el menú de tu usuario → **My apps** → **Create**.
3. Rellena el formulario:
   - *App name:* `calefaccion-gas`
   - *Description:* `Uso personal: consulta del historial de mi caldera`
   - Si pide *Data Protection Officer name/email*, pon tu nombre y tu email.
   - Si pide una web o un *redirect URI*, déjalos vacíos.
4. Acepta las condiciones y guarda.
5. En la ficha de la app verás **client ID** y **client secret**. Apúntalos en tu nota como **#1** y **#2**.

## Paso 6 · Dar permiso de solo lectura (refresh token)

1. En esa misma ficha de la app, baja hasta **Token generator**.
2. En los permisos (*scopes*), marca **solo `read_thermostat`**. No marques nada que empiece por `write`.
3. Pulsa **Generate Token**. Netatmo te preguntará si das acceso a tu cuenta: pulsa **Yes, I accept**.
4. Aparecen dos códigos. Copia el **Refresh Token**, no el Access Token, y apúntalo como **#3**.

## Paso 7 · Crear el token de GitHub

Netatmo cambia de vez en cuando el refresh token. Este token de GitHub sirve para que el programa guarde el nuevo y no deje de funcionar.

1. En GitHub, pulsa tu foto (arriba a la derecha) → **Settings**.
2. En el menú de la izquierda, abajo del todo: **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
3. Rellénalo así:
   - *Token name:* `calefaccion-netatmo`
   - *Expiration:* la más larga que te deje (por ejemplo 1 año). Ponte un recordatorio en el calendario para renovarlo.
   - *Repository access:* **Only select repositories** → elige `calefaccion-gas`.
   - *Permissions* → *Repository permissions* → busca **Secrets** → **Read and write**.
4. Pulsa **Generate token** y copia el código, que empieza por `github_pat_`. **Solo se ve una vez.** Apúntalo como **#4**.

## Paso 8 · Inventarte la contraseña de la app

Es la contraseña que protege tus datos y la que escribirás en el iPhone la primera vez.
- Mínimo 10 caracteres. Mejor una frase fácil de recordar, por ejemplo `caldera-villamayor-invierno-27`.
- No uses una contraseña que ya utilices en otro sitio.
- Apúntala como **#5**. Si la pierdes, habría que empezar los datos desde cero (ver "Si algo falla").

## Paso 9 · Guardar las claves en GitHub (secretos)

GitHub guarda los secretos cifrados: nadie puede verlos, ni siquiera tú después de guardarlos. El programa los usa sin mostrarlos.

1. Ve a tu repositorio `calefaccion-gas` → pestaña **Settings** (arriba, la del engranaje).
2. Menú de la izquierda: **Secrets and variables** → **Actions**.
3. Pulsa **New repository secret** y crea estos cinco, uno a uno. *Name* va exactamente así, en mayúsculas; en *Secret* pegas el valor sin espacios antes ni después; y pulsas *Add secret*:

| Name | Secret (valor) |
|---|---|
| `NETATMO_CLIENT_ID` | tu **#1** |
| `NETATMO_CLIENT_SECRET` | tu **#2** |
| `NETATMO_REFRESH_TOKEN` | tu **#3** |
| `GH_PAT` | tu **#4** |
| `APP_CLAVE` | tu **#5** |

4. Al terminar deben verse los cinco nombres en la lista.

## Paso 10 · Permitir que el programa guarde datos

1. Sigue en **Settings** del repositorio → menú izquierdo **Actions** → **General**.
2. Baja hasta **Workflow permissions** → marca **Read and write permissions** → **Save**.

## Paso 11 · Primera lectura de tu Netatmo

1. Ve a la pestaña **Actions** del repositorio. Si aparece un botón verde para activar los *workflows*, púlsalo.
2. A la izquierda, pulsa **Sincronizar caldera Netatmo**.
3. A la derecha, **Run workflow** → **Run workflow** (el botón verde).
4. Tras unos segundos aparece una ejecución. Pulsa sobre ella: tarda en torno a un minuto.
   - **Círculo verde ✓:** ha funcionado. Si pulsas en *sync* → *Descargar datos de Netatmo*, verás algo así:
     ```
     Creada la configuración inicial de la app (docs/config.enc).
     Termostato encontrado: Salón (70:ee:50:xx:xx:xx) en Mi casa
     Primera ejecución: descargando historial desde 2026-07-01
     7513 franjas leídas; 7513 en total; 215.3 h encendida en lo descargado.
     ```
   - **Cruz roja ✗:** pulsa en el paso que falló, lee el mensaje y busca en la tabla "Si algo falla", al final de esta guía.
5. En la carpeta `docs` del repositorio aparecerán tres archivos nuevos: `datos.enc`, `config.enc` y `crypto.json`. Son tus datos, cifrados.

A partir de ahora esto se repite solo cada 2 horas. No tienes que volver a pulsar nada.

## Paso 12 · Publicar la app

1. **Settings** del repositorio → menú izquierdo **Pages**.
2. En *Build and deployment*:
   - *Source:* **Deploy from a branch**
   - *Branch:* **main** y, al lado, la carpeta **/docs** → **Save**.
3. Espera uno o dos minutos y recarga la página. Arriba aparecerá *Your site is live at…* con la dirección de tu app:

   **`https://TU-USUARIO.github.io/calefaccion-gas/`**

## Paso 13 · Instalarla en el iPhone

1. En el iPhone, abre **Safari** (tiene que ser Safari, no Chrome) y escribe la dirección del paso anterior.
2. Pulsa el botón **Compartir** (el cuadrado con la flecha hacia arriba) → **Añadir a pantalla de inicio** → **Añadir**.
3. Cierra Safari y abre **Calefacción** desde el icono nuevo de la pantalla de inicio. Se abre a pantalla completa, como una app.
4. Escribe tu contraseña **#5** → **Entrar**. El iPhone la recuerda: no tendrás que volver a ponerla.

**Ya está funcionando.** Ya puedes borrar la nota con las claves: están guardadas en GitHub.

## Paso 14 (opcional) · Guardar facturas en GitHub

Solo hace falta si un día añades facturas o precios desde la app y quieres que no se pierdan si cambias de iPhone. Sin esto, lo que añadas se guarda en el iPhone.

1. Crea otro token como en el paso 7, pero con nombre `calefaccion-iphone` y con el permiso **Contents → Read and write** (no Secrets).
2. En la app: pestaña **Facturas** → ⚙️ (arriba a la derecha) → pega el token en *Token* → **Listo**. El campo *Repositorio* se rellena solo.

---

## Preguntas frecuentes

**¿Tengo que añadir mis facturas?**
No. La app calcula sola el gasto en euros con las horas que la caldera ha estado encendida, la potencia de tu caldera y los precios de la TUR. Añadir facturas es opcional y sirve para afinar: cuando metes una factura de invierno, la app compara las horas de caldera de esas fechas con los kWh reales y ajusta el cálculo a tu casa. Así pasa de una estimación teórica a una calibrada con tu consumo real.

**¿Y los precios?**
Vienen puestos los de la TUR 2 vigentes desde el 1 de octubre de 2026. La TUR cambia cada trimestre (1 de enero, abril, julio y octubre). Si quieres que los euros sigan siendo exactos, en *Facturas → Añadir precios nuevos* cambia el precio del kWh cuando llegue la revisión. Viene relleno con los últimos precios, así que solo cambias lo que haya cambiado.

**¿Seguro que la app no puede tocar la calefacción?**
Sí. Hay tres barreras independientes:
1. **El permiso que das en Netatmo es `read_thermostat`, de solo lectura.** Netatmo rechaza cualquier orden de cambio que llegue con ese permiso. Para cambiar temperaturas haría falta `write_thermostat`, que no se pide.
2. **El programa que lee Netatmo (`netatmo_sync.py`) solo sabe hacer dos consultas:** la lista de aparatos (`homesdata`) y el historial de la caldera (`getmeasure`). Cualquier otra llamada está bloqueada en el código. Además, se niega a funcionar si detecta que el token tiene algún permiso de escritura.
3. **La app del iPhone no se conecta nunca a Netatmo.** Solo lee los archivos cifrados de tu repositorio, y GitHub únicamente cuando guardas una factura con el token opcional.

**¿Qué ve alguien que entre en mi repositorio?**
El código y la configuración inicial (`config.json`, con los datos de tu caldera, los precios y tu factura de verano: 247 kWh y 35,04 €, sin nombre, contrato ni dirección). El historial de la calefacción y lo que añadas desde la app está cifrado con tu contraseña. Las claves de Netatmo y GitHub están en los secretos, que no ve nadie.

## Qué hay en cada pestaña

| Pestaña | Qué ves |
|---|---|
| **Inicio** | Anillo con lo gastado frente a la factura prevista, días hasta la próxima lectura y si hoy vas por encima o por debajo de lo normal. Debajo, el día de hoy en una barra de 24 h, esta semana frente a la anterior y tus facturas. Desliza hacia abajo para actualizar. |
| **Historial** | Gráfico de cada día (horas, euros o kWh), que puedes arrastrar. Al tocar un día ves a qué horas se encendió. También hay un mapa de calor de 4 semanas, tu día típico y la comparación con el año pasado cuando haya datos. |
| **Simulador** | Mueve las horas al día, los grados del termostato o el precio del gas y mira cómo cambiaría la factura. |
| **Facturas** | Precisión del cálculo, facturas (opcional), precios de la tarifa y ⚙️ ajustes. |

En la pantalla de entrada, **"Ver una demostración"** abre la app con datos inventados.

## Cómo se calcula

```
kWh del día = consumo base + horas de caldera encendida × kWh por hora
```

- **Consumo base** (agua caliente y cocina): 3,86 kWh/día, sacado de tu factura de verano (247 kWh en 64 días).
- **kWh por hora de caldera:** 25,8 kW (consumo máximo de la Ferroli Domina F24 E) × 60 % de carga media × 1,109 (conversión a la unidad que usa la factura) = 17,2 kWh/h. Si añades una factura de invierno, se sustituye por tu valor real.
- **Euros:** término fijo, consumo, impuesto de hidrocarburos, alquiler del contador e IVA del 21 %, cada día con el precio vigente ese día, como hace Naturgy. El cálculo reproduce exactamente tu factura de julio a septiembre (35,04 €).
- **Factura prevista:** lo que llevas hasta hoy, más los días que faltan suponiendo la media de horas de los últimos 7 días.

**Límites:** el relé solo sabe si la caldera está encendida o apagada, no a qué potencia trabaja, así que sin calibrar es una estimación. Netatmo da los datos en franjas de 30 minutos, no al segundo. La regla de "un 7 % menos por grado" del simulador es una aproximación habitual. GitHub puede retrasar unos minutos la lectura programada.

## Si algo falla

| Lo que ves | Causa probable | Qué hacer |
|---|---|---|
| `Error al renovar el token de Netatmo (400)` con `invalid_grant` | El refresh token no vale: mal copiado, caducado, o se renovó y no se pudo guardar. | Repite el paso 6 y pega el nuevo en el secreto `NETATMO_REFRESH_TOKEN` (en Secrets, pulsa el lápiz del secreto → *Update*). |
| `invalid_client` | Client ID o client secret mal copiados (un espacio de más es lo típico). | Vuelve a pegarlos en sus secretos. |
| `El token de Netatmo tiene permisos de escritura` | Al generar el token marcaste algún permiso `write`. | Repite el paso 6 marcando **solo** `read_thermostat`. |
| `No se ha encontrado ningún termostato NATherm1` | Falta el permiso `read_thermostat`, o la cuenta no es la del termostato. | Repite el paso 6. |
| `Falta el secreto APP_CLAVE` | No lo has creado o tiene menos de 10 caracteres. | Repite el paso 9 para ese secreto. |
| Falla *Guardar el refresh token renovado* | `GH_PAT` no existe, ha caducado o no tiene *Secrets: Read and write*. | Repite el paso 7 y actualiza el secreto `GH_PAT`. Después repite el paso 6, porque el token renovado de Netatmo se ha perdido. |
| Falla *Publicar datos cifrados* con `403` | Falta el paso 10. | Haz el paso 10 y vuelve a lanzar el paso 11. |
| No aparece *Run workflow* | `sync.yml` no está en `.github/workflows/`. | Revisa el final del paso 4. |
| La app dice "Contraseña incorrecta" | No coincide con `APP_CLAVE`. | Escríbela igual, con mayúsculas y guiones. Si no la recuerdas: borra en `docs` los archivos `datos.enc`, `config.enc` y `crypto.json`, pon una contraseña nueva en `APP_CLAVE` y repite el paso 11 (se vuelve a descargar el historial). |
| La app dice "Todavía no hay datos" | El paso 11 no terminó en verde, o Pages aún no se ha publicado. | Revisa el paso 11, espera un par de minutos y desliza hacia abajo en Inicio. |
| La dirección de la app da error 404 | Pages aún no está activo. | Revisa el paso 12 y espera unos minutos. |
| "No se pudo guardar en GitHub" | El token del paso 14 no vale o no tiene *Contents: Read and write*. | Revisa el paso 14. Mientras tanto, lo añadido queda en el iPhone. |

Si sale cualquier otro mensaje, copia el texto entero y pregúntame.

## Archivos del proyecto

| Archivo | Qué hace |
|---|---|
| `netatmo_sync.py` | Lee de Netatmo (solo lectura) los minutos de caldera encendida y los guarda cifrados en `docs/datos.enc`. |
| `cifrado.py` | Cifrado AES-256 compatible con el iPhone. |
| `config.json` | Configuración inicial; solo se usa la primera vez. |
| `requirements.txt` | Librerías de Python que instala GitHub. |
| `.github/workflows/sync.yml` | Le dice a GitHub que ejecute la lectura cada 2 horas. |
| `docs/` | La app: `index.html`, `app.js`, el icono y lo que permite instalarla y usarla sin conexión. |
