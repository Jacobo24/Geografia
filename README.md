# Brújula — aprende geografía con mapas

Aplicación web progresiva (PWA) para aprender geografía física y política desde el móvil:
mapas interactivos, juegos variados, fichas de estudio y un sistema de repetición espaciada
que decide qué repasar en cada momento. Funciona sin conexión, guarda el progreso en el
propio dispositivo y no depende de ningún servicio de pago.

- **Seis bloques de contenido** (países, ríos, montes, miscelánea, España y Galicia) con
  51 temas y unos 2000 elementos geográficos, más el **desafío general** y **Mi progreso**.
- **Doce modalidades de juego** y tres de estudio (ver [Modalidades](#modalidades)).
- **Aprendizaje adaptativo**: repetición espaciada por elemento y habilidad, detección de
  puntos débiles, recomendaciones y cinco niveles de dominio.
- **Datos con fuente y año**: cada cifra que cambia con el tiempo indica su año y su
  fuente en la ficha (ver [Fuentes y criterios](#fuentes-de-datos-y-criterios)).

La arquitectura, la navegación, el modelo de datos, las tecnologías y las fases se
describen en [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md).

---

## Índice

1. [Requisitos](#requisitos)
2. [Instalar las dependencias](#instalar-las-dependencias)
3. [Ejecutar en local](#ejecutar-en-local)
4. [Pruebas y comprobaciones](#pruebas-y-comprobaciones)
5. [Versión de producción](#versión-de-producción)
6. [Desplegar gratis](#desplegar-gratis)
7. [Instalar en el teléfono](#instalar-en-el-teléfono)
8. [Exportar e importar el progreso](#exportar-e-importar-el-progreso)
9. [Cómo funciona el aprendizaje](#cómo-funciona-el-aprendizaje)
10. [Contenido incluido](#contenido-incluido)
11. [Añadir nuevos contenidos](#añadir-nuevos-contenidos)
12. [Actualizar los datos geográficos](#actualizar-los-datos-geográficos)
13. [Fuentes de datos y criterios](#fuentes-de-datos-y-criterios)
14. [Estructura del proyecto](#estructura-del-proyecto)
15. [Estado y limitaciones conocidas](#estado-y-limitaciones-conocidas)
16. [Licencias](#licencias)

---

## Requisitos

- **Node.js 20.19 o posterior** (recomendado 22 LTS) y **npm**.
- Un navegador moderno. En el móvil: Chrome (Android) o Safari (iOS 16.4 o posterior).
- Para regenerar los datos geográficos (opcional), conexión a Internet: las fuentes se
  descargan de GitHub y de npm.

## Instalar las dependencias

```bash
git clone <url-de-tu-repositorio> brujula
cd brujula
npm install
```

Los datos geográficos ya generados están en `public/data/` y forman parte del
repositorio, así que no hace falta descargar nada más para usar la aplicación.

## Ejecutar en local

```bash
npm run dev
```

Abre <http://localhost:5173>. Para probarla desde el móvil en la misma red wifi:

```bash
npm run dev -- --host
```

y abre en el teléfono la dirección «Network» que muestra la consola. (En modo desarrollo el
*service worker* está desactivado: la instalación y el uso sin conexión se prueban con la
versión de producción desplegada con HTTPS).

## Pruebas y comprobaciones

```bash
npm test               # pruebas unitarias (Vitest)
npm run typecheck      # comprobación de tipos de TypeScript
npm run content:check  # coherencia de los datos publicados en public/data
```

Las pruebas cubren la corrección tolerante de respuestas escritas, el modelo de repetición
espaciada y los niveles de dominio, el planificador adaptativo, todos los generadores de
preguntas y su corrección, la base de datos local y las copias de seguridad, y la
integridad de los datos reales: entre otras cosas, comprueban que **cada modalidad de cada
tema genera preguntas en los tres niveles de dificultad**.

## Versión de producción

```bash
npm run build      # genera dist/
npm run preview    # sirve dist/ en http://localhost:4173 para revisarla
```

`dist/` es un sitio estático: se puede publicar en cualquier alojamiento. Incluye el
*service worker* que guarda la aplicación y todos los datos (unos 10 MB) para usarla sin
conexión.

Si se publica en un subdirectorio (por ejemplo, `https://usuario.github.io/brujula/`), hay
que indicarlo al compilar:

```bash
BASE_PATH=/brujula/ npm run build
```

## Desplegar gratis

La aplicación usa rutas con `#` (`#/progreso`), así que no necesita ninguna configuración
de redirecciones en el servidor.

### GitHub Pages (incluido)

El repositorio trae el flujo `.github/workflows/deploy.yml`, que en cada `push` a `main`
comprueba tipos, ejecuta las pruebas, valida los datos, compila con la ruta del repositorio
y publica.

1. Sube el proyecto a un repositorio de GitHub.
2. En el repositorio: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Haz `push` a `main`. La dirección aparecerá en la pestaña **Actions** y en
   **Settings → Pages** (`https://<usuario>.github.io/<repositorio>/`).

### Netlify, Cloudflare Pages o Vercel

Conecta el repositorio y usa:

| Opción | Valor |
|---|---|
| Comando de compilación | `npm run build` |
| Carpeta de publicación | `dist` |
| Versión de Node | 22 (variable `NODE_VERSION=22` si el servicio la pide) |

Si la aplicación queda en la raíz del dominio, no hace falta `BASE_PATH`. Los alojamientos
habituales sirven sin problema las tipografías del mapa (ficheros `.pbf`); si alguno no lo
hiciera, compila así:

```bash
VITE_GLYPHS_AS_JSON=1 npm run build && node scripts/glifos-json.mjs
```

## Instalar en el teléfono

Hace falta abrirla desde la dirección publicada con HTTPS (GitHub Pages, Netlify, etc.).

- **Android (Chrome)**: abre la dirección, pulsa el menú ⋮ y elige **Instalar aplicación**
  (o **Añadir a la pantalla de inicio**).
- **iPhone/iPad (Safari)**: abre la dirección, pulsa **Compartir** y elige **Añadir a la
  pantalla de inicio**.
- **Escritorio (Chrome o Edge)**: icono de instalar en la barra de direcciones.

Tras la primera carga, la aplicación funciona sin conexión. Para asegurarte de que todo
está descargado: **Ajustes → Uso sin conexión → Descargar todos los mapas y datos**.
Cuando publiques una versión nueva, la aplicación lo avisará con el botón **Actualizar**.

## Exportar e importar el progreso

El progreso (dominio de cada elemento, historial, rachas) vive en el almacenamiento local
del navegador (IndexedDB) del dispositivo donde juegas. Para no perderlo:

- **Exportar**: **Ajustes → Copia de seguridad → Exportar progreso** descarga un fichero
  `brujula-progreso-AAAA-MM-DD.json` con todo el progreso y tus ajustes. Guárdalo en tu nube.
- Si el navegador no permite descargar ficheros (algunos visores integrados), en
  **Copiar o pegar la copia como texto** puedes copiarla al portapapeles y, para
  recuperarla, pegar ese texto.
- **Importar**: **Ajustes → Copia de seguridad → Importar progreso** y elige el fichero.
  Antes, elige cómo:
  - **Combinar** (recomendado): para cada elemento se queda el estado repasado más
    recientemente y el historial se une sin duplicados. Sirve para pasar progreso entre
    el móvil y el ordenador.
  - **Reemplazar**: borra el progreso de este dispositivo y deja el de la copia.

Recomendaciones: exporta una copia de vez en cuando; en iPhone, instala la aplicación en la
pantalla de inicio (Safari puede borrar los datos de las webs que no se usan durante
semanas); no uses el modo de navegación privada.

---

## Cómo funciona el aprendizaje

### Modalidades

| Estudio (sin puntuación) | Juego |
|---|---|
| **Aprender**: fichas con todos los datos, ubicación en el mapa y listas ordenables (por ejemplo, los países más y menos poblados de un continente). | **Localizar**: te damos un nombre y lo señalas en el mapa (territorio, punto o recorrido). En los puntos se puntúa por distancia y se dibuja dónde tocaste y dónde estaba. |
| **Explorar**: mapa libre, sin nombres por defecto; al tocar un elemento se abre su ficha. Puede colorearse según tu dominio. | **Reconocer**: se resalta un elemento y dices cuál es (en avanzado, escribiéndolo). |
| **Tamaño real**: superpone siluetas a la misma escala con una proyección equivalente para comparar superficies sin la distorsión de Mercator. | **Test** con opciones verosímiles (de la misma región o continente), **Escritura** tolerante a tildes, erratas y variantes, **Asociación** (país-capital, río-desembocadura, nombre-silueta…), **Comparación** (más habitantes, más superficie, más alto, más largo, más o menos que España…), **Ordenación** arrastrando, **Intervalos** (población, superficie, altitud), **Silueta** y **Elige la silueta**, **Vecinos** (en avanzado, se marcan todos en el mapa) y **Techos** (montaña más alta de cada país y continente). |

Después de cada respuesta se muestra si es correcta, la respuesta correcta, la ubicación
real en el mapa (en verde; lo que señalaste, en rojo), una explicación con los datos
principales, una curiosidad cuando la hay y la ficha completa. Al terminar, un resumen
pregunta a pregunta y el botón **Repetir solo las falladas**. Lo que se falla vuelve a
salir unas preguntas más adelante en la misma partida.

### Repetición espaciada

Cada par *(habilidad, elemento)* —por ejemplo, «capital de Mongolia» o «ubicación del río
Paraná»— tiene un estado de memoria inspirado en FSRS: una **estabilidad** (días que tarda
la probabilidad de recordarlo en bajar al 90 %) y una **dificultad**. Los aciertos que
cuestan (porque ha pasado tiempo) aumentan mucho la estabilidad; repetir lo mismo el mismo
día apenas la aumenta; los fallos la reducen. Escribir o señalar en el mapa cuenta más que
elegir entre opciones, y usar la pista resta.

Niveles de dominio (una sola respuesta correcta nunca basta):

| Nivel | Condición |
|---|---|
| Sin estudiar | sin respuestas |
| En aprendizaje | fallo reciente o recuerdo de menos de un día |
| Familiarizado | al menos dos aciertos y recuerdo de un día para otro |
| Aprendido | dos aciertos seguidos y recuerdo de una semana |
| Dominado | tres aciertos seguidos, recuerdo de un mes y aciertos en tres días distintos |

### Elección de preguntas

En cada partida puedes elegir continente o región, dificultad, número de preguntas, límite
de tiempo y enfoque:

- **Adaptativo** (por defecto): primero lo que toca repasar (lo más olvidado), después tus
  puntos débiles y unos pocos elementos nuevos, ordenados de más a menos conocidos.
- **Solo nuevos**, **Solo fallados** o **Repaso general** (lo ya estudiado).

Las dificultades cambian el contenido y las ayudas: **principiante** usa los elementos
más conocidos, tres opciones y marca en el mapa los candidatos; **intermedio** amplía el
contenido y las opciones; **avanzado** incluye los elementos menos conocidos, pide escribir
en el reconocimiento, quita las marcas de los mapas de puntos y exige más precisión.

El **desafío general** mezcla temas y modalidades, sobre todo de lo que ya has estudiado
(con prioridad para los repasos pendientes y los puntos débiles) y, de vez en cuando, un
tema nuevo del itinerario recomendado.

**Mi progreso** muestra el dominio por categoría, tema, continente y región, el porcentaje
de aciertos, las respuestas por día, la evolución semanal del acierto, el tiempo de
estudio, las rachas, los puntos débiles y fuertes, los repasos pendientes, el historial de
partidas y un **mapa coloreado según lo que sabes** (países, provincias de España,
municipios de Galicia o estados de EE. UU.).

---

## Contenido incluido

| Bloque | Temas (nº de elementos) |
|---|---|
| 🌍 Países del mundo | Ubicación (195 Estados + 3 disputados, y opcionalmente 18 territorios), capitales, siluetas, fronteras y vecinos, población, superficie y tamaño real |
| 🌊 Ríos | 60 ríos con recorrido en el mapa, longitud, nacimiento, desembocadura, países y ciudades |
| ⛰️ Montes, picos y cordilleras | 95 montes y picos, los 14 ochomiles, techos de continentes y países (57), 46 cordilleras, 35 volcanes |
| 🧭 Miscelánea | Mares y océanos (46), golfos y bahías (31), estrechos (23), cabos (28), penínsulas e istmos (23), desiertos (22), lagos (28), cascadas (4), islas (37), archipiélagos (21), 190 ciudades, los 50 estados de EE. UU. con sus capitales y 30 ciudades, y los continentes |
| 🇪🇸 España | 17 comunidades y 2 ciudades autónomas, 52 provincias (con Ceuta y Melilla), capitales, 70 ciudades, 26 ríos, 9 picos, 9 sistemas montañosos, mares, golfos y estrechos (7), cabos (19), costas (14), islas y archipiélagos (11) y los 16 parques nacionales |
| 🌿 Galicia | 4 provincias, 53 comarcas, 313 municipios, ciudades y villas (53), 17 ríos, 18 rías, 11 cabos, 9 islas, 13 playas, 13 sierras y montes, 8 espacios naturales |

## Añadir nuevos contenidos

Los datos están separados del código. El código nunca contiene datos geográficos: lee
`public/data/`, que se genera a partir de `content/` (lo que se edita a mano) y de las
fuentes descargadas.

```
content/
├── catalog.json            categorías → temas → modalidades y plantillas de preguntas
├── collections.json        metadatos de colecciones (campos, unidades, fuentes, encuadre)
├── sources.json            bibliografía (cada dato cita una de estas claves)
├── world/                  países, capitales, ríos, montes, mares, ciudades…
├── usa/                    estados de EE. UU.
├── spain/                  comunidades, provincias, ríos, picos, costas, parques…
└── galicia/                comarcas, ríos, rías, cabos, islas, playas, sierras…
```

Después de editar, regenera y comprueba:

```bash
npm run data:build     # content/ + data-raw/ → public/data/ (valida el catálogo)
npm run content:check  # comprobaciones de coherencia
npm test               # incluye la prueba de que todas las modalidades generan preguntas
```

(`data:build` necesita las fuentes descargadas: si no tienes `data-raw/`, ejecuta antes
`npm run data:fetch`).

### Añadir un tema con datos que ya existen

Basta con el catálogo. Por ejemplo, un tema de «capitales de África» con test y escritura:

```jsonc
// content/catalog.json, dentro de la categoría "paises" → "subcategories"
{
  "id": "capitales-africa",
  "title": "Capitales de África",
  "description": "Las capitales de los países africanos.",
  "collection": "capitales",
  "skill": "capital",                      // comparte progreso con «Capitales»
  "itemFilter": { "field": "continent", "in": ["africa"] },
  "questions": [
    { "id": "capital", "ask": "name", "prompt": "¿Cuál es la capital de {country}?" }
  ],
  "modes": [{ "type": "quiz" }, { "type": "write" }, { "type": "locate" }]
}
```

- `skill` es la clave del progreso: dos temas con la misma habilidad comparten el dominio
  de sus elementos; usa una nueva para llevar la cuenta por separado.
- `itemFilter` acepta `in`, `equals`, `min`, `max` y `nonEmpty` sobre cualquier campo.
- `filters` añade selectores en la pantalla de la partida: `continents` o `region`.
- `optionalItems` añade un interruptor para incluir elementos extra (como los territorios
  dependientes en «Ubicación»).
- En las plantillas, `{campo}` se sustituye por el valor del elemento; `ask` es el campo
  que se responde (`name` es el nombre). Con `pickFromList` la pregunta elige un valor de
  una lista (por ejemplo, una ciudad por la que pasa el río).

### Modalidades disponibles

| `type` | Parámetros | Necesita |
|---|---|---|
| `learn` | `sortBy` (campo numérico para ordenar la lista) | — |
| `explore` | — | elementos con ubicación |
| `size` | — | polígonos (siluetas) |
| `locate`, `identify` | — | punto, polígono o línea |
| `quiz`, `write` | `questions` (ids de plantillas; por defecto, todas) | `questions` en el tema |
| `match` | `left`, `right` (campos; `right: "silhouette"` para siluetas) | — |
| `compare` | `field`, `label` y, opcional, `reference` (id de un elemento, p. ej. `pais:ESP`) | campo numérico |
| `order` | `field`, `label`, `ascending` | campo numérico |
| `range` | `field`, `buckets` (límites de los intervalos) | campo numérico |
| `silhouette`, `silhouette-pick` | — | polígonos |
| `neighbors` | — | campo `neighbors` |
| `highest` | — | campos `highestIn` / `highestOf` |

### Añadir elementos

Cada elemento publicado sigue este modelo (`src/types.ts`):

```jsonc
{
  "id": "ciudad:esp-vigo",          // único en toda la aplicación
  "name": "Vigo",
  "aliases": ["Vigo (Pontevedra)"], // variantes aceptadas al escribir
  "tier": 2,                        // 1 muy conocido · 2 intermedio · 3 avanzado
  "continent": "europa", "region": "Galicia", "countries": ["ESP"],
  "point": [-8.72, 42.24],          // lon, lat (WGS84)
  "shape": "36057",                 // o una geometría de la capa de la colección
  "data": { "population": 293837, "populationYear": 2024, "populationSource": "ine" },
  "facts": ["Curiosidad breve."],
  "src": ["ine"]
}
```

Los elementos se escriben en `content/` en un formato más compacto que cada constructor de
`scripts/build/*.mjs` completa con las fuentes (por ejemplo, los picos de España solo
indican su nombre en Natural Earth y el constructor añade coordenadas y altitud). Ejemplos:

- **Una ciudad del mundo**: añade `["Nombre en Natural Earth", "código ISO del país"]` a la
  lista `include` de `content/world/cities.json` (y, si quieres, su nombre en español, alias
  y curiosidades en las secciones correspondientes del mismo fichero). Las coordenadas se
  toman de Natural Earth y la población, de la proyección de la ONU para 2025.
- **Un pico de España sin coordenadas en Natural Earth**: en `content/spain/physical.json`,
  dentro de `peaks`, indica `point` ([lon, lat]) con su fuente `ps`, y `elev` con su
  fuente `es`; las claves de fuente deben existir en `content/sources.json`:

  ```json
  { "id": "veleta", "name": "Veleta", "point": [-3.36, 37.06], "ps": "mi-fuente",
    "elev": 3396, "es": "mi-fuente", "system": "betica", "province": "18", "tier": 2 }
  ```

- **Un elemento de Galicia** (cabo, playa, isla, sierra…): en `content/galicia/galicia.json`,
  indica el concello o concellos donde está; el mapa resalta esos términos municipales.

**Reglas de contenido**: no inventes cifras ni coordenadas; cita siempre la fuente (clave de
`sources.json`) y, para los datos que cambian, el año. Si una cifra varía según la fuente
(longitud de ríos, población urbana…), usa un criterio coherente dentro de cada colección y
explícalo con una nota (`note` o el campo `…Note`). Las comparaciones de población solo
mezclan cifras del mismo año y fuente.

### Añadir una colección nueva

1. Declara sus metadatos (campos, unidades, `view`, `geometry`, `layer`) en el
   `collections.json` correspondiente.
2. Escribe o amplía un constructor en `scripts/build/` que devuelva sus elementos (y, si
   tiene geometrías, que escriba su capa en `public/data/layers/`) y llámalo desde
   `scripts/build-data.mjs` con `emit(id, items)`.
3. Añade uno o varios temas en `content/catalog.json` que la usen.

## Actualizar los datos geográficos

```bash
npm run data:fetch            # descarga las fuentes que falten en data-raw/
npm run data:fetch -- --force # vuelve a descargarlas todas
npm run data:build            # regenera public/data/
npm run content:check && npm test
```

- **Natural Earth**: la versión está fijada en `scripts/fetch-sources.mjs`
  (`NATURAL_EARTH_TAG`). Para actualizar, cambia la etiqueta.
- **Población de los países (Banco Mundial)**: `data:fetch` descarga la serie más reciente
  publicada y se usa el último año disponible para cada país. El año aparece en cada ficha.
- **Límites de España (IGN)** y **de EE. UU.**: llegan con los paquetes npm `es-atlas` y
  `us-atlas`; para actualizarlos, sube su versión en `package.json` y ejecuta `npm install`.
- **Datos curados** (longitudes de ríos, altitudes, población municipal del INE,
  composición de las comarcas…): están en `content/` con su fuente; actualízalos a mano.
- **Ríos de Galicia con su recorrido**: si consigues las geometrías oficiales (por ejemplo,
  del Instituto de Estudos do Territorio), guárdalas como
  `data-raw/galicia/rios.geojson` con una propiedad `id` igual a la del río en
  `content/galicia/galicia.json`, y `data:build` las usará en lugar del concello de la
  desembocadura.

Después de publicar los datos nuevos, los dispositivos los recibirán con la siguiente
actualización de la aplicación.

## Fuentes de datos y criterios

La lista completa, con licencias y notas, está en **Ajustes → Fuentes de los datos** y en
`content/sources.json`.

| Datos | Fuente | Año / versión |
|---|---|---|
| Geometrías de países, ríos, lagos, mares, cordilleras, desiertos e islas; coordenadas de ciudades, picos y cabos | Natural Earth | v5.1.2 |
| Nombres en español de países y capitales | RAE y ASALE, *Ortografía* (2010), apéndice de países y capitales; FundéuRAE | 2010 |
| Población de los países | Banco Mundial, WDI (SP.POP.TOTL) | el último disponible (2025 en casi todos) |
| Superficie y fronteras terrestres de los países | mledoze/countries (paquete `world-countries`) | v5.1.0 |
| Población de las ciudades del mundo (aglomeración) | ONU, *World Urbanization Prospects 2018*, proyección para 2025 | 2025 |
| Límites de comunidades, provincias y municipios | IGN, vía `es-atlas` | 0.6.0 |
| Población municipal de España y Galicia | INE (padrón) | el indicado en cada municipio |
| Comarcas de Galicia | Decreto 65/1997, con las fusiones de 2013 y 2016 | 2016 |
| Longitudes de ríos | Wikipedia (listas de sistemas fluviales), INE (Anuario), Britannica | consulta de diciembre de 2026 |
| Altitud de los ochomiles | Wikipedia, «List of highest mountains on Earth» | consulta de diciembre de 2026 |
| Techos de las provincias | J. Martínez Hernández, *Los techos de España* (Desnivel) | 2001 |
| Estados de EE. UU. | U.S. Census Bureau vía `us-atlas` | 3.0.1 |

Criterios:

- **Países**: 195 Estados (los 193 miembros de la ONU, la Santa Sede y Palestina). Kosovo,
  Taiwán y el Sáhara Occidental aparecen como **disputados**; los territorios dependientes
  (Groenlandia, Puerto Rico…) solo si se activan. Las capitales con situaciones especiales
  (Jerusalén, Ramala, Sucre/La Paz, Pretoria, Berna, Yaren…) llevan una nota en su ficha.
- **Población**: se muestran magnitudes («48,8 millones») para aprender órdenes de magnitud.
  Las preguntas de comparar u ordenar solo mezclan cifras del mismo año y fuente. Las
  ciudades usan la población de la aglomeración urbana (ONU), que no coincide con la del
  municipio: está indicado en cada ficha.
- **Superficies**: de los países, la oficial de mledoze/countries. Cuando no hay cifra
  oficial disponible (por ejemplo, comarcas), se calcula sobre la geometría y se marca
  con «≈» y la fuente «Cálculo propio». El comparador de tamaño real usa proyecciones
  equivalentes (acimutal de Lambert centrada en cada territorio), así que las áreas dibujadas
  son proporcionales a las reales.
- **Ríos**: la longitud depende de dónde se sitúe el nacimiento (por ejemplo, si se cuenta
  el sistema fluvial completo); cuando hay discrepancias conocidas, la ficha lo indica.
- **Galicia**: los elementos físicos sin geometría propia en las fuentes abiertas (rías,
  cabos, islas, playas, sierras, espacios naturales y la mayoría de los ríos) se localizan
  por el concello o concellos en que se encuentran; el Miño y el Sil se dibujan con su
  recorrido.

## Estructura del proyecto

```
├── content/                datos curados (editables) → ver «Añadir nuevos contenidos»
├── data-raw/               fuentes descargadas (no se versiona)
├── docs/ARQUITECTURA.md    decisiones de diseño
├── public/
│   ├── data/               datos generados que lee la aplicación
│   ├── fonts/              tipografías de las etiquetas del mapa (sin conexión)
│   └── icons/              iconos de la PWA
├── scripts/                descarga, generación y validación de datos
├── src/
│   ├── components/         piezas reutilizables (fichas, siluetas, gráficos, barras…)
│   ├── data/               carga de datos y formato
│   ├── db/                 IndexedDB (Dexie): progreso, partidas, copias de seguridad
│   ├── engine/             generadores de preguntas, corrección, planificador, desafío
│   ├── hooks/              acceso a datos desde React
│   ├── lib/                utilidades (texto, geografía, fechas, azar)
│   ├── map/                mapa MapLibre (capas, estados, toques) y paleta
│   ├── play/               respuestas de la partida (opciones, escritura, asociación…)
│   ├── screens/            pantallas
│   ├── srs/                repetición espaciada y niveles de dominio
│   └── state/              estado global (ajustes y partida)
└── tests/                  pruebas (Vitest)
```

## Estado y limitaciones conocidas

Todo lo que aparece en la interfaz funciona. Lo pendiente o mejorable:

- **Contenidos con pocos elementos**: cascadas (4), picos de España (9) y sistemas
  montañosos de España (9). Solo se han incluido los que tienen coordenadas en Natural
  Earth; el constructor ya admite coordenadas manuales con su fuente para ampliarlos.
- **Precisión en Galicia**: cabos, playas, islas y rías se localizan por concello, no con
  su geometría exacta (ver *Actualizar los datos*). Población municipal: completa en A
  Coruña (2024) y Pontevedra (2018); en Lugo y Ourense solo de las capitales (2019).
- **Ciudades sin cifra de población**: 24 ciudades del mundo y una de EE. UU. no tienen
  proyección de la ONU con año conocido; se muestran sin población y no entran en las
  comparaciones.
- **Primer uso sin conexión**: la aplicación se guarda entera tras la primera visita (unos
  10 MB). Hasta entonces necesita conexión.
- **Progreso por dispositivo**: no hay sincronización en la nube; usa exportar/importar.
- El mapa no incluye relieve sombreado ni teselas: se dibuja con las capas propias para
  funcionar sin conexión y no delatar nombres en las preguntas.

## Licencias

- **Código**: MIT.
- **Datos**: Natural Earth (dominio público); mledoze/countries (ODbL 1.0); Banco Mundial
  (CC BY 4.0); IGN/CNIG vía es-atlas (CC BY 4.0); U.S. Census Bureau (dominio público);
  INE (reutilización con cita de la fuente); cifras de Wikipedia citadas por artículo.
- **Tipografías**: Barlow y Barlow Condensed (OFL), Source Serif 4 (OFL), Noto Sans (OFL,
  glifos del mapa de protomaps/basemaps-assets).
