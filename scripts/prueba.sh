#!/bin/bash
# Lleva lo que hay en esta carpeta, guardado en git o no, a la app de prueba. La app publicada no se toca.
set -euo pipefail
cd "$(dirname "$0")/.."
# .env.prueba, que git ignora: PRUEBA_DIR es la carpeta que sirve tu alojamiento y PRUEBA_URL, su dirección
[ -f .env.prueba ] && . ./.env.prueba
[ -n "${PRUEBA_DIR:-}" ] && [ -n "${PRUEBA_URL:-}" ] || { echo "Faltan PRUEBA_DIR y PRUEBA_URL en .env.prueba. Mira «Entornos» en el README"; exit 1; }
# La carpeta se reemplaza entera: solo vale una vacía o una que ya tenga la app de prueba
if [ -n "$(ls -A "$PRUEBA_DIR")" ] && ! grep -qs '<title>Podcasts prueba</title>' "$PRUEBA_DIR/index.html"; then echo "En $PRUEBA_DIR hay otras cosas: no se cambia nada"; exit 1; fi
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT

echo "Pasando las pruebas…"
npm run -s test:worker > "$tmp/worker.log" 2>&1 & w=$!
app=0; npm test -- --reporter=dot || app=$?
wait "$w" || { cat "$tmp/worker.log"; echo "Fallan las pruebas del servidor: no se cambia nada"; exit 1; }
[ "$app" = 0 ] || { echo "Fallan las pruebas de la app: no se cambia nada"; exit 1; }

# Solo lo que necesita la app. Si se añade un archivo de otro tipo, hay que ponerlo aquí
mkdir "$tmp/sitio"
cp ./*.html sw.js ./*.webmanifest directo.json novedades.json spotify.json ./*.png "$tmp/sitio/"
python3 - "$tmp/sitio" <<'PY'
import sys, pathlib
def sub(name, pairs):
    f = pathlib.Path(sys.argv[1], name); s = f.read_text(encoding='utf8')
    for a, b in pairs:
        if s.count(a) != 1: sys.exit(f'No se encuentra el nombre de la app en {name}: {a}')
        s = s.replace(a, b)
    f.write_text(s, encoding='utf8')
sub('index.html', [('<title>Podcasts de Tito</title>', '<title>Podcasts prueba</title>'), ('name="apple-mobile-web-app-title" content="Podcasts"', 'name="apple-mobile-web-app-title" content="Podcasts prueba"')])
sub('manifest.webmanifest', [('"name": "Podcasts"', '"name": "Podcasts prueba"'), ('"short_name": "Podcasts"', '"short_name": "Podcasts prueba"')])
PY
rsync -a --delete "$tmp/sitio/" "$PRUEBA_DIR/"

from="$(git branch --show-current) $(git rev-parse --short HEAD)"; [ -z "$(git status --porcelain)" ] || from="$from, con cambios sin guardar"
url=${PRUEBA_URL%/}
for f in index.html sw.js novedades.json; do
  curl -fsS --max-time 20 "$url/$f" | cmp -s - "$PRUEBA_DIR/$f" || { echo "Los archivos están puestos, pero $url/$f no responde bien"; exit 1; }
done
echo "Listo para probar: $url/ ($from)"
