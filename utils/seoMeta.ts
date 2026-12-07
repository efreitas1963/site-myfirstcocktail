// Meta tags por pagina (title, description, Open Graph, Twitter, canonical).
// Usado em dois lugares com as mesmas regras:
//  - scripts/prerender.ts grava as tags no HTML de cada pagina;
//  - o App chama applyMeta() ao trocar de tela, para a aba e o compartilhamento
//    refletirem a pagina atual mesmo sem recarregar.

export const SITE_URL = 'https://myfirstcocktail.com.br';
export const SITE_NAME = 'MyFirstCocktail';
const DEFAULT_IMAGE = '/img/logo-512.png';

export interface PageMeta {
  title: string;
  description: string;
  path: string;            // ex.: /receitas/negroni
  image?: string;          // relativa ou absoluta
  type?: 'website' | 'article';
}

const HOME_TITLE = 'MyFirstCocktail - Gerenciador de Drinks';
const HOME_DESC = 'Receitas de drinks e coquetéis para fazer em casa: clássicos, populares, sem álcool e shots, com ingredientes e modo de preparo passo a passo.';

function cortar(texto: string, max: number): string {
  const limpo = texto.replace(/\s+/g, ' ').trim();
  if (limpo.length <= max) return limpo;
  const corte = limpo.slice(0, max - 1);
  const ultimoEspaco = corte.lastIndexOf(' ');
  return (ultimoEspaco > max * 0.6 ? corte.slice(0, ultimoEspaco) : corte).replace(/[\s,.;:—-]+$/, '') + '…';
}

// "Nome — Receita | MyFirstCocktail", com o nome encurtado so se passar de ~72 (acima disso o Google corta).
function titulo(nome: string, sufixo: string): string {
  const fim = ` — ${sufixo} | ${SITE_NAME}`;
  return cortar(nome, Math.max(10, 72 - fim.length)) + fim;
}

// Lista "a, b e c".
function listar(itens: string[]): string {
  if (itens.length <= 1) return itens.join('');
  return `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;
}

const tira = (n: string) => n.replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim();

export function recipeMeta(
  r: { title: string; description?: string; ingredients: { name: string }[]; imageUrl?: string },
  slug: string,
): PageMeta {
  const principais = r.ingredients.map(i => tira(i.name)).filter(Boolean).slice(0, 3);
  const doBanco = (r.description || '').trim();
  const description = doBanco.length >= 40
    ? cortar(doBanco, 155)
    : cortar(
        `Aprenda a fazer ${r.title}${principais.length ? `: ${listar(principais)}` : ''}. Receita de drink fácil, com ingredientes e modo de preparo.`,
        155,
      );
  return { title: titulo(r.title, 'Receita'), description, path: `/receitas/${slug}`, image: r.imageUrl, type: 'article' };
}

export function preMadeMeta(
  kind: 'licores' | 'xaropes',
  r: { title: string; description?: string; ingredients: { name: string }[]; imageUrl?: string },
  slug: string,
): PageMeta {
  const nome = kind === 'licores' ? 'licor' : 'xarope';
  const principais = r.ingredients.map(i => tira(i.name)).filter(Boolean).slice(0, 3);
  const doBanco = (r.description || '').trim();
  const description = doBanco.length >= 40
    ? cortar(doBanco, 155)
    : cortar(`Receita caseira de ${r.title}${principais.length ? ` com ${listar(principais)}` : ''}: ingredientes, modo de preparo, rendimento e validade.`, 155);
  return { title: titulo(r.title, kind === 'licores' ? 'Licor artesanal' : 'Xarope de bar'), description, path: `/${kind}/${slug}`, image: r.imageUrl, type: 'article' };
}

export function ingredientMeta(
  r: { name: string; description?: string; category?: string; imageUrl?: string },
  slug: string,
): PageMeta {
  const doBanco = (r.description || '').trim();
  const description = doBanco.length >= 40
    ? cortar(doBanco, 155)
    : cortar(`${r.name}${r.category ? ` (${r.category})` : ''}: veja o que é e quais drinks levam esse ingrediente.`, 155);
  return { title: titulo(r.name, 'Ingrediente'), description, path: `/ingredientes/${slug}`, image: r.imageUrl, type: 'article' };
}

// Paginas fixas. A home mantem o titulo generico do site.
export const STATIC_META: Record<string, PageMeta> = {
  '/': { title: HOME_TITLE, description: HOME_DESC, path: '/', type: 'website' },
  '/receitas': {
    title: `Receitas de Drinks | ${SITE_NAME}`,
    description: 'Todas as receitas de drinks e coquetéis do MyFirstCocktail: clássicos, populares, sem álcool e shots, com ingredientes e modo de preparo.',
    path: '/receitas', type: 'website',
  },
  '/licores': {
    title: `Licores Artesanais | ${SITE_NAME}`,
    description: 'Receitas de licores artesanais para fazer em casa: ingredientes, modo de preparo, rendimento e validade.',
    path: '/licores', type: 'website',
  },
  '/xaropes': {
    title: `Xaropes de Bar | ${SITE_NAME}`,
    description: 'Receitas de xaropes caseiros para drinks e coquetéis: ingredientes, modo de preparo, rendimento e validade.',
    path: '/xaropes', type: 'website',
  },
  '/ingredientes': {
    title: `Ingredientes de Coquetelaria | ${SITE_NAME}`,
    description: 'Guia de ingredientes de coquetelaria: destilados, licores, frutas e mais, e os drinks que levam cada um.',
    path: '/ingredientes', type: 'website',
  },
  '/copos': {
    title: `Tipos de Copos para Drinks | ${SITE_NAME}`,
    description: 'Guia dos copos usados em coquetéis: tipos, capacidade em ml e oz, e qual drink servir em cada um.',
    path: '/copos', type: 'website',
  },
};

const abs = (u: string) => (/^https?:\/\//.test(u) ? u : `${SITE_URL}${u.startsWith('/') ? '' : '/'}${u}`);

/** Tags que cada pagina deve ter, na ordem em que entram no <head>. */
export function metaEntries(m: PageMeta): { kind: 'name' | 'property' | 'canonical'; key: string; value: string }[] {
  const url = abs(m.path === '/' ? '/' : m.path);
  const image = abs(m.image || DEFAULT_IMAGE);
  return [
    { kind: 'name', key: 'description', value: m.description },
    { kind: 'canonical', key: 'canonical', value: url },
    { kind: 'property', key: 'og:title', value: m.title },
    { kind: 'property', key: 'og:description', value: m.description },
    { kind: 'property', key: 'og:image', value: image },
    { kind: 'property', key: 'og:url', value: url },
    { kind: 'property', key: 'og:type', value: m.type || 'website' },
    { kind: 'property', key: 'og:site_name', value: SITE_NAME },
    { kind: 'property', key: 'og:locale', value: 'pt_BR' },
    { kind: 'name', key: 'twitter:card', value: 'summary_large_image' },
    { kind: 'name', key: 'twitter:title', value: m.title },
    { kind: 'name', key: 'twitter:description', value: m.description },
    { kind: 'name', key: 'twitter:image', value: image },
  ];
}

const escAttr = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** HTML do <title> + tags (para o prerender). */
export function headHtml(m: PageMeta): string {
  const tags = metaEntries(m).map(e =>
    e.kind === 'canonical'
      ? `<link rel="canonical" href="${escAttr(e.value)}" />`
      : `<meta ${e.kind}="${e.key}" content="${escAttr(e.value)}" />`,
  );
  return `<title>${escAttr(m.title)}</title>\n    ${tags.join('\n    ')}`;
}

/** Aplica as mesmas tags no documento aberto (navegacao dentro do SPA). */
export function applyMeta(m: PageMeta): void {
  document.title = m.title;
  for (const e of metaEntries(m)) {
    if (e.kind === 'canonical') {
      let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!el) { el = document.createElement('link'); el.rel = 'canonical'; document.head.appendChild(el); }
      el.href = e.value;
    } else {
      let el = document.head.querySelector<HTMLMetaElement>(`meta[${e.kind}="${e.key}"]`);
      if (!el) { el = document.createElement('meta'); el.setAttribute(e.kind, e.key); document.head.appendChild(el); }
      el.content = e.value;
    }
  }
}
