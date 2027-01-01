<img src="icon-192.png" alt="" width="96" height="96">

# Podcasts de Tito

Reproductor de podcasts en español, con radio y televisión en directo, pensado para el iPhone. Es una app web en un solo archivo (`index.html`): sin cuentas y sin nada que compilar. Solo los avisos con la app cerrada usan un pequeño servidor.

**[Abrir la app](https://fuacopuman.github.io/podcasts/)** · [Versiones](https://github.com/FuacoPuman/podcasts/releases)

## Qué hace

- **Podcasts**: busca en el catálogo de Apple Podcasts de España, con los más escuchados, novedades de tus favoritos y vistas previas.
- **Reproductor**: cola, velocidad, capítulos, temporizador de apagado y AirPlay.
- **Sin conexión**: descarga episodios y escúchalos sin internet.
- **Radio y TV**: canales y emisoras en directo, con guía de programación.
- **Spotify**: programas que solo están allí, dentro de su reproductor oficial.
- **Perfiles**: hasta 6, cada uno con su lista, historial, descargas, progreso y cola.
- **A tu gusto**: tema oscuro, claro o automático, y copia de seguridad en un archivo.

Los favoritos, la cola y lo que llevas escuchado se guardan en el navegador de tu dispositivo.

## Ponerla en el iPhone

1. Abre <https://fuacopuman.github.io/podcasts/> en Safari.
2. Toca Compartir > **Añadir a pantalla de inicio**.
3. Ábrela desde el icono. Se ve a pantalla completa, como una app.

Para actualizarla, ciérrala del todo y vuelve a abrirla con conexión.

## Avisos

En iPhone, los avisos solo funcionan si abres la app desde el icono de la pantalla de inicio. Actívalos en Novedades o en Ajustes. La app busca episodios nuevos al abrirla y cada vez que vuelves a ella. Al tocar un aviso se abre la ficha del episodio en Novedades.

También pueden llegar con la app cerrada, normalmente en una media hora. Hace falta un pequeño servidor (carpeta `worker/`), cuya dirección se pega una vez en Ajustes > Avisos de nuevos episodios. El servidor mira el RSS de tus podcasts y avisa al móvil. Solo recibe el nombre y el RSS de los podcasts sin silenciar del perfil activo, y la dirección a la que enviar los avisos: ni historial ni perfiles. Al desactivarlos en Ajustes, se borra todo. Los podcasts de Spotify solo avisan al abrir la app.

## Descargas y sin conexión

- Toca el icono de descarga de un episodio para guardarlo en el móvil. Lo tienes en Biblioteca > Descargas.
- Sin conexión, la app abre igualmente y los episodios descargados se escuchan con normalidad.
- Algunos podcasts no permiten descargar sus episodios desde una web; la app te avisa cuando pasa.
- Cada episodio ocupa entre 30 y 100 MB.

## Enviar el audio a otro dispositivo

El botón de emisión del reproductor abre el selector de AirPlay del iPhone (altavoces, televisores y dispositivos Bluetooth). Los auriculares y altavoces Bluetooth conectados se usan automáticamente.

## Notas

- Si borras los datos de Safari, se borran también los favoritos y la cola.
- Los podcasts exclusivos de Podimo o Audible no se pueden escuchar aquí. Los de Spotify, sí, con [algunos límites](#podcasts-que-solo-están-en-spotify).
- Cada podcast muestra sus últimos 200 episodios.

## Cola, vista y orden

- En el reproductor, desliza hacia arriba (o toca «Cola y opciones») para ver la cola y las opciones. Desliza hacia abajo para cerrarlo: el panel sigue al dedo.
- En Biblioteca > Mi lista puedes elegir mosaico o lista, y el orden: Mi orden, Nombre A-Z o Más recientes. En lista y con «Mi orden», arrastra ☰ para recolocar. Se guarda en cada perfil.
- La descripción se lee del propio podcast. Si su servidor no lo permite desde la web, se enseña el último episodio.

## Botones con la pantalla bloqueada

iOS duerme las apps web poco después de una pausa. Para que respondan los AirPods, la app se mantiene despierta hasta 30 minutos con un audio en silencio. Se puede apagar en Ajustes > Reproducción.

## Radio y TV

- `directo.json` es la lista de canales y emisoras. Sale de TDTChannels (<https://github.com/LaQuay/TDTChannels>, licencia Apache 2.0), adaptada para esta app, y se renueva sola una vez al día.
- Las búsquedas de radio se completan con radio-browser.info.
- Los canales sin señal abierta (Atresmedia, Mediaset, Telemadrid y otros) se abren en su web oficial.
- La tele se pone a pantalla completa al girar el móvil o con el botón «Pantalla completa».
- La radio sigue sonando con la pantalla bloqueada. La televisión, no necesariamente.

## Guía de televisión

- La programación sale de <https://github.com/raulfdeztdo/epg>, que la publica cada mañana con unos dos días de margen. La app la descarga como mucho cada 6 horas (menos de 1 MB) y la guarda en el móvil.

## Copia de seguridad y capítulos

- Ajustes > Copia de seguridad: «Guardar copia» crea un archivo con listas, historial, cola, progreso, favoritos de radio y TV, ajustes y perfiles. «Restaurar copia» sustituye lo que haya en el dispositivo. El audio descargado no va en la copia.
- Capítulos: si la descripción de un episodio trae tiempos (0:00 Trailer…), salen en la ficha y en el reproductor. Con anuncios insertados pueden desviarse un poco.

## Podcasts que solo están en Spotify

- `spotify.json` lleva El Camino de Mario con sus 24 episodios (hasta el 28-12-2026). Sale al buscarlo y se puede añadir a Mi lista.
- Suena dentro del reproductor oficial de Spotify: hay que tocar ▶ en él. La app guarda por dónde vas, el historial y los capítulos, y el temporizador lo pausa. Puede ir en la cola, mezclado con los demás. No hay descargas ni velocidad.
- «Lo último en Spotify» pone siempre el episodio más reciente, aunque todavía no esté en la lista. La lista y los avisos solo se actualizan al cambiar `spotify.json`.
- Para otro programa: pega en el buscador su enlace (open.spotify.com/show/…). De esos solo se puede poner el último episodio.

## Desarrollo

### Entornos

| Entorno | Para qué | Cómo se actualiza |
| --- | --- | --- |
| Desarrollo | Hacer los cambios, en una rama | Al guardar los archivos |
| Prueba | Comprobarlos en el móvil antes de publicarlos | `npm run prueba` |
| Producción | La app publicada: <https://fuacopuman.github.io/podcasts/> | Al subir a `main` |

Cada cambio pasa por los tres, en ese orden.

Dónde alojar el entorno de prueba lo decide cada uno. Solo hace falta una dirección con https a la que llegue el móvil, distinta de la de producción: así se instala como otra app, «Podcasts prueba», con sus propios datos.

Pon en un archivo `.env.prueba`, que git ignora, la carpeta que sirve tu alojamiento y su dirección:

```sh
PRUEBA_DIR="/ruta/a/la/carpeta"
PRUEBA_URL="https://tu-direccion-de-prueba"
```

- `npm run prueba` pasa todas las pruebas y, si van bien, actualiza la app de prueba.
- `npm run prueba:avisos` publica los cambios de `worker/` en un servidor de avisos de prueba, con su propia base de datos. Se crea como se explica en «Servidor de avisos», con otro nombre, la configuración en `wrangler.prueba.jsonc` y la dirección de la app de prueba en `APP_ORIGIN`.

### Archivos

| Archivo | Para qué sirve |
| --- | --- |
| `index.html` | La app entera: HTML, CSS y JavaScript |
| `sw.js` | Avisos, uso sin conexión y carátulas de lo descargado |
| `directo.json` | Lista de canales y emisoras |
| `spotify.json` | Programas de Spotify con sus episodios |
| `novedades.json` | Versión publicada y cambios que salen en el aviso |
| `manifest.webmanifest` | Nombre y aspecto de la app instalada |
| `icon-*.png`, `apple-touch-icon*.png` | Iconos |
| `worker/` | Servidor de los avisos con la app cerrada (Cloudflare Workers y D1) |
| `scripts/prueba.sh` | Actualiza la app de prueba |
| `tests/`, `playwright.config.js`, `package.json` | Pruebas; la app no las necesita |

### Probarla en el ordenador

```sh
python3 -m http.server 8000
```

Abre <http://localhost:8000>.

### Pruebas

Hace falta [Node](https://nodejs.org). La primera vez:

```sh
npm ci
npx playwright install chromium-headless-shell webkit
```

Después, `npm test`. Comprueban las pestañas, la búsqueda, los perfiles, la cola, las copias de seguridad, los gestos y el teclado, sin depender de internet. También se pasan en GitHub con cada cambio, aunque un fallo no impide que se publique: pásalas antes de subirlo.

Las del servidor de avisos no necesitan instalar nada: `npm run test:worker`.

### Servidor de avisos

Cabe en el plan gratuito de Cloudflare. Para tener el tuyo, desde `worker/`:

1. Copia `wrangler.example.jsonc` como `wrangler.jsonc`, que git ignora, y entra con `npx wrangler login` (por SSH, añade `--device`).
2. `npx wrangler d1 create TU-SERVIDOR`. Pon su `database_id` y la dirección de tu app en `wrangler.jsonc`.
3. `npx wrangler d1 execute TU-SERVIDOR --remote --file schema.sql` y `npx wrangler deploy`.
4. Crea un par de claves P-256 y guarda la privada en formato JWK con `npx wrangler secret put VAPID_JWK`.
5. En la app, ve a Ajustes, toca «Activar» en los avisos y pega la dirección del servidor.

Para publicar cambios basta `npx wrangler deploy`. Ni la clave, ni la dirección del servidor, ni los datos de la cuenta van en el repositorio.

### Publicar una versión

1. Cambia `v` en `novedades.json` y `VERSION` en `index.html`. Tienen que coincidir.
2. Escribe los cambios en `items`, dentro de `novedades.json`. Son los que salen en el aviso de la app.
3. Llévalo a la app de prueba con `npm run prueba` y compruébalo en el iPhone.
4. Súbelo a `main`. GitHub Pages lo publica solo, normalmente en un minuto.
5. Crea la versión en GitHub con la misma etiqueta, por ejemplo `2026-12-31b`.

### Tener tu propia copia

Haz un fork y activa Settings > Pages (rama `main`, carpeta raíz). También sirve cualquier alojamiento con https, como Cloudflare Pages o Netlify.
