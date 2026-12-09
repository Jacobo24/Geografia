# Arquitectura de Brújula

Este documento recoge las decisiones tomadas antes de programar: arquitectura general,
estructura de navegación, modelo de datos, tecnologías y fases de desarrollo.

## 1. Arquitectura general

Brújula es una aplicación web estática (SPA) que funciona como PWA. No tiene servidor
propio ni depende de servicios de pago: todo el contenido geográfico se genera de antemano
a partir de fuentes abiertas y se sirve como ficheros estáticos que el *service worker*
guarda para usarlos sin conexión. El progreso del usuario vive en IndexedDB, en el propio
dispositivo, y se puede exportar e importar como fichero JSON.

```
┌──────────────────────── Tiempo de construcción (Node) ────────────────────────┐
│ scripts/fetch-sources.mjs   descarga fuentes abiertas → data-raw/ (ignorado)  │
│ scripts/build-data.mjs      fuentes + content/ (curado) → public/data/        │
│ scripts/check-content.mjs   valida coherencia de contenidos y catálogo        │
└───────────────────────────────────────────────────────────────────────────────┘
┌──────────────────────────── Navegador (React) ────────────────────────────────┐
│  UI (pantallas)  ─►  Motor de juego (generadores de preguntas, corrección)    │
│        │                    │                                                 │
│        ▼                    ▼                                                 │
│  Mapas (MapLibre)     Planificador adaptativo ◄── Repetición espaciada (SRS)  │
│  Siluetas (d3-geo)          │                                                 │
│        │                    ▼                                                 │
│  Cargador de datos ──► Caché en memoria      IndexedDB (Dexie): progreso,     │
│  (public/data/*.json)                        partidas, respuestas, días       │
└───────────────────────────────────────────────────────────────────────────────┘
```

Principios:

- **Datos separados de la lógica.** El código no contiene ningún dato geográfico. Las
  colecciones (países, ríos, montes…) y el catálogo de categorías, subcategorías y
  modalidades son JSON. Añadir un tema nuevo consiste en añadir datos y una entrada de
  catálogo, sin tocar el código.
- **Motor genérico.** Cada modalidad de juego es un generador que trabaja sobre cualquier
  colección que tenga los campos que necesita (por ejemplo, «ordenar por» funciona con
  población, superficie, altitud o longitud indistintamente).
- **Mapa como protagonista.** Todas las modalidades que pueden apoyarse en el mapa lo
  hacen; la corrección siempre muestra la ubicación real.
- **Honestidad del contenido.** Cada dato procede de una fuente documentada; los datos que
  cambian con el tiempo llevan su año de referencia; lo que se calcula (por ejemplo, una
  superficie a partir de la geometría) se etiqueta como aproximado.

## 2. Estructura de navegación

```
Inicio
├── 🌍 Países del mundo
│   ├── Ubicación ─────────► modalidades ─► configuración ─► partida ─► resultados
│   ├── Capitales
│   ├── Siluetas y formas
│   ├── Población
│   ├── Superficie y tamaño (incluye comparador a escala real)
│   └── Fronteras y vecinos
├── 🌊 Ríos
├── ⛰️ Montes, picos y cordilleras
├── 🧭 Miscelánea geográfica (accidentes, ciudades, EE. UU., continentes, islas…)
├── 🇪🇸 Geografía de España
├── 🌿 Geografía de Galicia
├── 🎯 Desafío general (partida mixta adaptada a lo estudiado)
├── 📊 Mi progreso (estadísticas, mapa de dominio, historial, debilidades)
└── ⚙️ Ajustes (tema, preferencias, exportar/importar progreso)
```

Rutas (HashRouter, para desplegar en cualquier alojamiento estático sin configuración):

| Ruta | Pantalla |
|---|---|
| `#/` | Inicio |
| `#/c/:categoria` | Subcategorías de una categoría |
| `#/c/:categoria/:sub` | Modalidades de una subcategoría |
| `#/c/:categoria/:sub/:modo` | Configuración de partida (región, dificultad, nº de preguntas…) |
| `#/jugar` | Partida en curso |
| `#/resultados` | Resumen de la partida |
| `#/aprender/:categoria/:sub/:modo` | Fichas y mapa de estudio (el modo indica el orden inicial, p. ej. por población) |
| `#/explorar/:categoria/:sub` | Exploración libre del mapa |
| `#/tamano/:categoria/:sub` | Comparador de tamaños reales |
| `#/desafio` | Desafío general |
| `#/progreso` | Mi progreso |
| `#/ajustes` | Ajustes |

## 3. Modelo de datos

### 3.1 Contenido geográfico (estático, `public/data`)

**Colección** (`public/data/collections/<id>.json`): conjunto homogéneo de elementos.

```ts
interface Collection {
  id: string;                 // 'paises', 'rios-mundo', 'galicia-concellos'…
  title: string;
  geometry: 'polygon' | 'point' | 'line';
  layer?: string;             // capa geográfica con las geometrías (polígonos o líneas)
  view: [w, s, e, n];         // encuadre inicial del mapa
  fields: FieldDef[];         // atributos: clave, etiqueta, unidad, año y fuente
  items: GeoItem[];
  sources: string[];          // ids de la bibliografía (public/data/sources.json)
}

interface GeoItem {
  id: string;                 // único en toda la aplicación: 'pais:ESP', 'rio:nilo'
  name: string;               // nombre en español
  aliases?: string[];         // variantes aceptadas en escritura
  tier: 1 | 2 | 3;            // 1 conocido · 2 intermedio · 3 avanzado
  continent?: string;  continents?: string[];  region?: string;
  countries?: string[];       // ISO 3166-1 alfa-3
  point?: [lon, lat];         // ubicación o punto representativo
  bbox?: [w, s, e, n];
  shape?: string | string[];  // id(s) de la geometría en la capa de la colección
  line?: string;              // id en la capa de líneas (p. ej., Miño y Sil en Galicia)
  data: Record<string, number | string | string[] | null>;
  note?: string;  facts?: string[];  src?: string[];
}
```

**Capa geográfica** (`public/data/layers/<id>.json`): TopoJSON simplificado y cuantizado
(polígonos y líneas), en coordenadas geográficas WGS84. Cada geometría lleva el `shape`
que la enlaza con su elemento.

**Catálogo** (`public/data/catalog.json`, editado en `content/catalog.json`): árbol de
categorías → subcategorías → modalidades. Cada subcategoría declara su colección, la
*habilidad* que entrena (clave del progreso), los filtros disponibles y las modalidades
con sus parámetros (pregunta, campo de respuesta, campo numérico para comparar…).

### 3.2 Progreso del usuario (IndexedDB)

| Tabla | Clave | Contenido |
|---|---|---|
| `progress` | `skill|itemId` | estado de memoria del elemento para esa habilidad: estabilidad, dificultad, próxima revisión, aciertos, fallos, racha, días distintos con acierto |
| `sessions` | autoincremental | partida: tema, modalidad, filtros, dificultad, preguntas, aciertos, duración, elementos fallados |
| `answers` | autoincremental | cada respuesta: elemento, habilidad, modalidad, acierto, tiempo |
| `days` | `AAAA-MM-DD` | agregado diario: respuestas, aciertos, tiempo (rachas y evolución) |

Las preferencias (tema, ajustes) se guardan en `localStorage`.

### 3.3 Habilidades y niveles de dominio

Un mismo elemento puede entrenarse en varias habilidades (España: ubicación, capital,
silueta, población…). Cada par *(habilidad, elemento)* tiene su propio estado de memoria.
El nivel de dominio se deriva de ese estado:

| Nivel | Condición |
|---|---|
| Sin estudiar | ninguna respuesta |
| En aprendizaje | fallo reciente o estabilidad < 1 día |
| Familiarizado | ≥ 2 aciertos y estabilidad ≥ 1 día |
| Aprendido | racha ≥ 2 y estabilidad ≥ 7 días |
| Dominado | racha ≥ 3, estabilidad ≥ 30 días y aciertos en ≥ 3 días distintos |

Una sola respuesta correcta nunca basta para dominar un elemento.

## 4. Tecnologías

| Tecnología | Motivo |
|---|---|
| **React 19 + TypeScript** | componentes reutilizables y tipado estricto del modelo de datos |
| **Vite 8** | arranque y compilación rápidos, integración con PWA y Vitest |
| **Tailwind CSS 4** | sistema de diseño con *tokens* en CSS, modo claro/oscuro sin JavaScript extra |
| **MapLibre GL JS 6** | mapas vectoriales WebGL fluidos en móvil (zoom con los dedos, desplazamiento, inercia), *feature-state* para colorear por dominio, consultas de clic; funciona sin teselas ni servidores, solo con GeoJSON local; proyección de globo para explorar |
| **d3-geo** | siluetas con proyección acimutal equivalente centrada en cada territorio, y superposición a escala real para comparar superficies sin la distorsión de Mercator |
| **TopoJSON** | geometrías compartidas y cuantizadas: ficheros 5–10 veces más pequeños |
| **Dexie (IndexedDB)** | almacenamiento persistente y consultable del progreso, sin límite práctico de tamaño |
| **Repetición espaciada propia** | modelo de memoria inspirado en FSRS (estabilidad + dificultad + curva de olvido), adaptado a respuestas de cuestionario y a la exigencia de cada modalidad; es pequeño, explicable y está cubierto por pruebas |
| **vite-plugin-pwa (Workbox)** | instalación en el móvil y precarga de todos los datos para uso sin conexión |
| **@dnd-kit** | arrastrar y soltar accesible y táctil para el modo ordenación |
| **Vitest** | pruebas unitarias del motor, la corrección tolerante, el SRS y la integridad de los datos |

Se descartó Leaflet porque sin teselas de mapa sus capas SVG/canvas son menos fluidas en
móvil y las teselas con etiquetas delatarían las respuestas. Se descartó un mapa solo con
SVG de D3 porque el zoom y el desplazamiento táctil serían menos naturales con miles de
polígonos.

## 5. Fases de desarrollo

1. **Fase 0 — Cimientos.** Arquitectura, *pipeline* de datos reproducible, modelo de
   datos, catálogo.
2. **Fase 1 — Primera versión funcional.** Navegación completa, mapa interactivo
   (polígonos, puntos, recorridos), motor con todas las modalidades (aprendizaje,
   exploración, localización, reconocimiento, test, escritura, asociación, comparación,
   ordenación, intervalos, siluetas, vecinos y comparador de tamaños), sistema adaptativo,
   progreso y estadísticas, PWA sin conexión, exportar/importar.
3. **Fase 2 — Contenidos.** Países completos; ríos, montes y cordilleras del mundo;
   miscelánea; España (comunidades, provincias, capitales, ríos, montes, costas, islas,
   parques nacionales) y Galicia (provincias, comarcas, concellos, ríos, montes, costa,
   islas, espacios naturales).
4. **Fase 3 — Ampliaciones previstas.** Coordenadas oficiales del Nomenclátor del IET
   para playas, cabos y rías de Galicia; parroquias; relieve sombreado sin conexión;
   modo examen cronometrado por comarcas; logros.

El estado real de cada fase y lo que queda pendiente se mantiene en el README.
