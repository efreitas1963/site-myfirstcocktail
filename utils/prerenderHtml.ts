// HTML estatico das paginas pre-renderizadas (scripts/prerender.ts).
// Funcoes puras: recebem dados, devolvem texto. Ficam dentro de <div id="root">
// e somem quando o React monta — por isso o visual do app nao muda; o objetivo
// e so o conteudo existir no HTML inicial para buscadores e leitores sem JS.

export interface PreItem {
  slug: string;
  title: string;
  imageUrl?: string;
}

export interface PreRecipe extends PreItem {
  description: string;
  ingredients: { name: string; measure: string }[];
  instructions: string[];
  garnish: string;
  method: string;
  category: string;
  author?: string;
  prepTimeMinutes?: number;
  difficulty?: string;
  // "Você também pode gostar": links reais para as receitas parecidas.
  related?: PreItem[];
  // Media real de estrelas (so quando houver voto).
  rating?: { ratingValue: number; ratingCount: number };
}

export interface PrePreMade extends PreItem {
  description: string;
  ingredients: { name: string; amount: string; unit: string; note?: string }[];
  instructions: string[];
  yield_ml: string;
  storage: string;
  validity: string;
}

export interface PreIngredient extends PreItem {
  category: string;
  description: string;
}

export function esc(valor: unknown): string {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const img = (url: string | undefined, alt: string) =>
  url ? `<img src="${esc(url)}" alt="${esc(alt)}" width="400" loading="lazy">` : '';

const p = (texto: string | undefined) => (texto && texto.trim() ? `<p>${esc(texto)}</p>` : '');

const passos = (lista: string[]) =>
  lista.length ? `<h2>Modo de preparo</h2><ol>${lista.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : '';

const nav = `<nav><a href="/">Drinks</a> <a href="/licores">Licores</a> <a href="/xaropes">Xaropes</a> <a href="/ingredientes">Ingredientes</a> <a href="/copos">Copos</a></nav>`;

const envolver = (conteudo: string) => `${nav}<main>${conteudo}</main>`;

export function renderRecipe(r: PreRecipe): string {
  const ingredientes = r.ingredients.length
    ? `<h2>Ingredientes</h2><ul>${r.ingredients
        .map(i => `<li>${esc([i.measure, i.name].filter(Boolean).join(' '))}</li>`)
        .join('')}</ul>`
    : '';
  const detalhes = [
    r.category && `Categoria: ${r.category}`,
    r.method && `Método: ${r.method}`,
    r.garnish && `Guarnição: ${r.garnish}`,
    r.prepTimeMinutes && `Tempo de preparo: ${r.prepTimeMinutes} min`,
    r.difficulty && `Dificuldade: ${r.difficulty}`,
    r.author && `Autor: ${r.author}`,
  ].filter(Boolean) as string[];
  return envolver(
    `<article><h1>${esc(r.title)}</h1>${estrelas(r.rating)}${img(r.imageUrl, r.title)}${p(r.description)}` +
      `${ingredientes}${passos(r.instructions)}` +
      `${detalhes.length ? `<ul>${detalhes.map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}</article>` +
      relacionadas(r.related),
  );
}

/** "★★★★☆ 4,6 · 23 avaliações" — só com voto real. */
export const estrelas = (n: { ratingValue: number; ratingCount: number } | undefined) => {
  if (!n || n.ratingCount <= 0) return '';
  const cheias = Math.max(0, Math.min(5, Math.round(n.ratingValue)));
  const media = n.ratingValue.toFixed(1).replace('.', ',');
  return `<p>${'★'.repeat(cheias)}${'☆'.repeat(5 - cheias)} ${media} · ${n.ratingCount} ${n.ratingCount === 1 ? 'avaliação' : 'avaliações'}</p>`;
};

const relacionadas = (lista: PreItem[] | undefined) =>
  lista && lista.length
    ? `<section><h2>Você também pode gostar</h2><ul>${lista
        .map(it => `<li><a href="/receitas/${esc(it.slug)}">${img(it.imageUrl, it.title)}<span>${esc(it.title)}</span></a></li>`)
        .join('')}</ul></section>`
    : '';

export function renderPreMade(r: PrePreMade): string {
  const ingredientes = r.ingredients.length
    ? `<h2>Ingredientes</h2><ul>${r.ingredients
        .map(i => `<li>${esc([i.amount, i.unit, i.name].filter(Boolean).join(' '))}${i.note ? ` (${esc(i.note)})` : ''}</li>`)
        .join('')}</ul>`
    : '';
  const detalhes = [
    r.yield_ml && `Rendimento: ${r.yield_ml}`,
    r.storage && `Armazenamento: ${r.storage}`,
    r.validity && `Validade: ${r.validity}`,
  ].filter(Boolean) as string[];
  return envolver(
    `<article><h1>${esc(r.title)}</h1>${img(r.imageUrl, r.title)}${p(r.description)}` +
      `${ingredientes}${passos(r.instructions)}` +
      `${detalhes.length ? `<ul>${detalhes.map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}</article>`,
  );
}

export function renderIngredient(i: PreIngredient): string {
  return envolver(
    `<article><h1>${esc(i.title)}</h1>${img(i.imageUrl, i.title)}${p(i.description)}` +
      `${i.category ? `<p>Categoria: ${esc(i.category)}</p>` : ''}</article>`,
  );
}

/** Pagina de lista: titulo + um link por item (nome, e a foto quando houver). */
export function renderList(titulo: string, base: string, itens: PreItem[], subtitulo = ''): string {
  const cards = itens
    .map(
      it =>
        `<li><a href="${base}/${esc(it.slug)}">${it.imageUrl ? img(it.imageUrl, it.title) : ''}<span>${esc(it.title)}</span></a></li>`,
    )
    .join('');
  return envolver(`<h1>${esc(titulo)}</h1>${p(subtitulo)}<ul>${cards}</ul>`);
}

export function renderNotFound(): string {
  return envolver('<h1>Página não encontrada</h1><p>Esta página não existe. <a href="/">Veja todas as receitas</a>.</p>');
}

export function renderGlasses(): string {
  return envolver('<h1>Tipos de copos</h1><p>Guia dos copos usados em coquetéis.</p>');
}
