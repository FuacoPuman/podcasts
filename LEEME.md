# Podcasts (versión web)

Es una app web de un solo archivo (`index.html`), sin servidor ni cuentas. Busca en el catálogo de Apple Podcasts de España. Tus favoritos, la cola y lo que llevas escuchado se guardan en el propio navegador del móvil.

## Ponerla en el iPhone

Necesita estar en una dirección https. Cualquiera de estas opciones es gratis:

- **GitHub Pages**: crea un repo, sube los 5 archivos y activa Settings > Pages (rama `main`, carpeta raíz). Te dará una URL del tipo `https://tuusuario.github.io/podcasts/`.
- **Cloudflare Pages** o **Netlify**: arrastra la carpeta en su panel web.

Luego, en el iPhone:

1. Abre la URL en Safari.
2. Toca Compartir > **Añadir a pantalla de inicio**.
3. Ábrela desde el icono. Se ve a pantalla completa, como una app.

## Archivos

- `index.html`: la app entera.
- `sw.js`: permite los avisos de nuevos episodios.
- `manifest.webmanifest`, `icon-180.png`, `icon-192.png`, `icon-512.png`: icono y nombre en la pantalla de inicio.

## Avisos

En iPhone, los avisos solo funcionan si abres la app desde el icono de la pantalla de inicio. Actívalos en Novedades o en Ajustes. La app busca episodios nuevos al abrirla y cada vez que vuelves a ella. Para recibir avisos con la app cerrada haría falta un pequeño servidor.

## Descargas y sin conexión

- Toca el icono de descarga de un episodio para guardarlo en el móvil. Lo tienes en Biblioteca > Descargas.
- Sin conexión, la app abre igualmente y los episodios descargados se escuchan con normalidad.
- Algunos podcasts no permiten descargar sus episodios desde una web; la app te avisa cuando pasa.
- Cada episodio ocupa entre 30 y 100 MB.

## Enviar el audio a otro dispositivo

El botón de emisión del reproductor abre el selector de AirPlay del iPhone (altavoces, televisores y dispositivos Bluetooth). Los auriculares y altavoces Bluetooth conectados se usan automáticamente.

## Notas

- Si borras los datos de Safari, se borran también los favoritos y la cola.
- Los podcasts exclusivos de Spotify, Podimo o Audible no se pueden escuchar aquí.
- Cada podcast muestra sus últimos 200 episodios.

## Cola, vista y orden

- En el reproductor, desliza hacia arriba (o toca «Cola y opciones») para ver la cola y las opciones. Desliza hacia abajo para cerrarlo.
- En Biblioteca > Mi lista puedes elegir mosaico o lista, y el orden: Mi orden, Nombre A-Z o Más recientes. En lista y con «Mi orden», arrastra ☰ para recolocar. Se guarda en cada perfil.
- La descripción se lee del propio podcast. Si su servidor no lo permite desde la web, se enseña el último episodio.

## Botones con la pantalla bloqueada

iOS duerme las apps web poco después de una pausa. Para que respondan los AirPods, la app se mantiene despierta hasta 30 minutos con un audio en silencio. Se puede apagar en Ajustes > Reproducción.

## Radio y TV

- `directo.json` es la lista de canales y emisoras. Sale de TDTChannels (github.com/LaQuay/TDTChannels, licencia Apache 2.0), adaptada para esta app, y se renueva sola una vez al día.
- Las búsquedas de radio se completan con radio-browser.info.
- Los canales sin señal abierta (Atresmedia, Mediaset, Telemadrid y otros) se abren en su web oficial.
- La tele se pone a pantalla completa al girar el móvil o con el botón «Pantalla completa».
- La radio sigue sonando con la pantalla bloqueada. La televisión, no necesariamente.

## Guía de televisión

- La programación sale de github.com/raulfdeztdo/epg, que la publica cada mañana con unos dos días de margen. La app la descarga como mucho cada 6 horas (menos de 1 MB) y la guarda en el móvil.

## Copia de seguridad y capítulos

- Ajustes > Copia de seguridad: «Guardar copia» crea un archivo con listas, historial, cola, progreso, favoritos de radio y TV, ajustes y perfiles. «Restaurar copia» sustituye lo que haya en el dispositivo. El audio descargado no va en la copia.
- Capítulos: si la descripción de un episodio trae tiempos (0:00 Trailer…), salen en la ficha y en el reproductor. Con anuncios insertados pueden desviarse un poco.
- Ajustes > «Copiar registro de audio» copia las últimas pausas, reanudaciones y órdenes de los auriculares, para buscar fallos. Se queda en el móvil.

## Podcasts que solo están en Spotify

- `spotify.json` lleva El Camino de Mario con sus 24 episodios (hasta el 28-12-2026). Sale al buscarlo y se puede añadir a Mi lista.
- Suena dentro del reproductor oficial de Spotify: hay que tocar ▶ en él. La app guarda por dónde vas, el historial y los capítulos, y el temporizador lo pausa. Puede ir en la cola, mezclado con los demás. No hay descargas ni velocidad.
- «Lo último en Spotify» pone siempre el episodio más reciente, aunque todavía no esté en la lista. La lista y los avisos solo se actualizan al cambiar `spotify.json`.
- Para otro programa: pega en el buscador su enlace (open.spotify.com/show/…). De esos solo se puede poner el último episodio.

## Novedades de la app

`novedades.json` lleva la versión y la lista de cambios que salen en el aviso. En cada versión se cambia `v` ahí y `VERSION` en `index.html`; tienen que coincidir.
