// Comprobaciones de coherencia del catálogo frente a las colecciones generadas.
export const MODE_TYPES = new Set([
  'learn',
  'explore',
  'locate',
  'identify',
  'quiz',
  'write',
  'match',
  'compare',
  'order',
  'range',
  'silhouette',
  'silhouette-pick',
  'neighbors',
  'highest',
  'size',
]);

const SPECIAL_FIELDS = new Set(['name', 'continent', 'region', 'lat', 'lon', 'silhouette']);

export function validateCatalog(catalog, meta, manifest, itemsByCollection) {
  const problems = [];
  const subIds = new Set();
  const hasField = (collection, key) => {
    if (SPECIAL_FIELDS.has(key)) return true;
    const items = itemsByCollection[collection] ?? [];
    return items.some((it) => it.data?.[key] !== undefined && it.data?.[key] !== null);
  };
  for (const cat of catalog.categories) {
    if (!cat.id || !cat.title) problems.push(`categoría sin id o título: ${JSON.stringify(cat).slice(0, 60)}`);
    for (const sub of cat.subcategories ?? []) {
      const where = `${cat.id}/${sub.id}`;
      if (subIds.has(where)) problems.push(`subcategoría duplicada: ${where}`);
      subIds.add(where);
      if (!meta[sub.collection]) problems.push(`${where}: la colección «${sub.collection}» no existe`);
      if (!manifest.collections[sub.collection]?.count) problems.push(`${where}: la colección «${sub.collection}» está vacía`);
      if (!sub.skill) problems.push(`${where}: falta «skill»`);
      const qIds = new Set((sub.questions ?? []).map((q) => q.id));
      for (const q of sub.questions ?? []) {
        if (!hasField(sub.collection, q.ask)) problems.push(`${where}: la pregunta «${q.id}» pide el campo inexistente «${q.ask}»`);
        for (const m of q.prompt.matchAll(/\{(\w+)\}/g)) {
          if (!hasField(sub.collection, m[1])) problems.push(`${where}: la plantilla «${q.id}» usa el campo inexistente «${m[1]}»`);
        }
      }
      for (const mode of sub.modes ?? []) {
        if (!MODE_TYPES.has(mode.type)) problems.push(`${where}: modalidad desconocida «${mode.type}»`);
        if ((mode.type === 'quiz' || mode.type === 'write') && !qIds.size) problems.push(`${where}: «${mode.type}» necesita «questions»`);
        for (const qid of mode.questions ?? []) if (!qIds.has(qid)) problems.push(`${where}: «${mode.type}» usa la pregunta inexistente «${qid}»`);
        if (['compare', 'order', 'range'].includes(mode.type) && !hasField(sub.collection, mode.field)) {
          problems.push(`${where}: «${mode.type}» usa el campo inexistente «${mode.field}»`);
        }
        if (mode.type === 'match' && mode.right !== 'silhouette' && !hasField(sub.collection, mode.right)) {
          problems.push(`${where}: «match» usa el campo inexistente «${mode.right}»`);
        }
        if (['locate', 'identify', 'explore'].includes(mode.type)) {
          const items = itemsByCollection[sub.collection] ?? [];
          if (!items.some((i) => i.point || i.shape || i.line)) problems.push(`${where}: «${mode.type}» necesita elementos con ubicación`);
        }
      }
    }
  }
  return problems;
}
