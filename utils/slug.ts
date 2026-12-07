// Slugs das URLs (/receitas/negroni). Calculados no codigo a partir do nome —
// o banco nao tem coluna `slug`. Por isso a mesma entrada precisa dar sempre o
// mesmo slug: nada de depender da ordem (aleatoria) em que a lista aparece.

/**
 * Minusculas, sem acento, e tudo que nao for letra/numero vira hifen.
 * "Gin & Tonic" -> "gin-tonic", "Acapulco´s Malibu" -> "acapulco-s-malibu",
 * "Tequila Sunrise Versão 2" -> "tequila-sunrise-versao-2".
 */
export function slugify(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export interface SlugMap<T> {
  byId: Map<string, string>;
  bySlug: Map<string, T>;
}

/**
 * Gera um slug unico para cada item. Se dois nomes colidirem, o desempate vem
 * de um diferenciador real (categoria, depois o comeco do id) — nunca
 * "nome-2". Os itens sao processados em ordem fixa (pelo id) para o resultado
 * nao mudar quando a lista e embaralhada ou reordenada.
 */
export function buildSlugMap<T extends { id: string | number }>(
  items: T[],
  getText: (item: T) => string,
  getCategory?: (item: T) => string | undefined,
): SlugMap<T> {
  const byId = new Map<string, string>();
  const bySlug = new Map<string, T>();
  const ordenados = [...items].sort((a, b) => String(a.id).localeCompare(String(b.id)));

  for (const item of ordenados) {
    const id = String(item.id);
    const curto = slugify(id).slice(0, 6) || 'x';
    const base = slugify(getText(item)) || curto;
    const categoria = getCategory ? slugify(getCategory(item) || '') : '';

    const candidatos = [base];
    if (categoria) candidatos.push(`${base}-${categoria}`);
    candidatos.push(`${base}-${curto}`);

    let slug = candidatos.find(c => !bySlug.has(c));
    if (!slug) slug = `${base}-${slugify(id)}`;

    byId.set(id, slug);
    bySlug.set(slug, item);
  }

  return { byId, bySlug };
}
