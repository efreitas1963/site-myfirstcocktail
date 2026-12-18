import React from 'react';
import { ArrowLeft, ArrowRight, SearchX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DrinkRecipe } from '../types.ts';
import { RecipeCard } from './RecipeCard.tsx';
import { Colecao, COLECOES } from '../data/colecoes.ts';

// Coleções de receitas: a faixa de destaque da home e a página
// /colecoes/<slug>. O conteúdo de cada coleção fica em data/colecoes.ts.

// Título e descrição no idioma do visitante; sem tradução, o texto em
// português do arquivo de configuração.
function useTextoColecao() {
  const { t } = useTranslation();
  return (c: Colecao) => ({
    titulo: t(`collections.items.${c.slug}.title`, { defaultValue: c.titulo }),
    descricao: t(`collections.items.${c.slug}.description`, { defaultValue: c.descricao }),
  });
}

// Link de verdade (abre em nova aba, aparece para o Google), mas o clique
// normal troca de tela sem recarregar.
const cliqueInterno = (e: React.MouseEvent, acao: () => void) => {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  acao();
};

interface BannerProps {
  colecao: Colecao;
  receitas: DrinkRecipe[];
  onOpenCollection: (slug: string) => void;
  onOpenRecipe: (r: DrinkRecipe) => void;
  onToggleFavorite: (id: string) => void;
}

/** Faixa da home: título da coleção, 4 cards e o link para a coleção completa. */
export const CollectionBanner: React.FC<BannerProps> = ({ colecao, receitas, onOpenCollection, onOpenRecipe, onToggleFavorite }) => {
  const { t } = useTranslation();
  const texto = useTextoColecao()(colecao);
  if (receitas.length === 0) return null;
  const href = `/colecoes/${colecao.slug}`;
  const verTudo = (
    <a
      href={href}
      onClick={e => cliqueInterno(e, () => onOpenCollection(colecao.slug))}
      className="inline-flex items-center gap-2 bg-brand-600 hover:bg-brand-700 text-white px-5 py-2.5 rounded-full font-bold shadow-sm transition-colors whitespace-nowrap"
    >
      {t('collections.see_all')} <ArrowRight size={18} />
    </a>
  );
  return (
    <section className="rounded-3xl border border-brand-100 bg-brand-50/70 px-5 py-8 md:px-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-brand-600">{t('collections.featured')}</span>
          <h2 className="mt-1 text-2xl md:text-3xl font-serif font-bold text-brand-900">
            {colecao.emoji && <span className="mr-2" aria-hidden="true">{colecao.emoji}</span>}
            {texto.titulo}
          </h2>
          <p className="mt-1 text-slate-600 max-w-2xl">{texto.descricao}</p>
        </div>
        <div className="hidden md:block">{verTudo}</div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {receitas.map(r => <RecipeCard key={r.id} recipe={r} onClick={onOpenRecipe} onToggleFavorite={onToggleFavorite} />)}
      </div>
      <div className="mt-6 flex justify-center md:hidden">{verTudo}</div>
    </section>
  );
};

interface ViewProps {
  colecao: Colecao | undefined;
  receitas: DrinkRecipe[];
  onBack: () => void;
  onOpenCollection: (slug: string) => void;
  onOpenRecipe: (r: DrinkRecipe) => void;
  onToggleFavorite: (id: string) => void;
}

/** Página /colecoes/<slug>. Coleção inexistente mostra "não encontrada". */
export const CollectionView: React.FC<ViewProps> = ({ colecao, receitas, onBack, onOpenCollection, onOpenRecipe, onToggleFavorite }) => {
  const { t } = useTranslation();
  const textoDe = useTextoColecao();

  if (!colecao) {
    return (
      <div className="max-w-xl mx-auto text-center py-16 px-6 bg-white/80 rounded-3xl border border-white shadow-xl">
        <SearchX className="mx-auto text-brand-500 mb-4" size={48} />
        <h1 className="text-2xl md:text-3xl font-serif font-bold text-slate-800">{t('collections.not_found_title')}</h1>
        <p className="mt-3 text-slate-600">{t('collections.not_found_text')}</p>
        <a
          href="/"
          onClick={e => cliqueInterno(e, onBack)}
          className="mt-6 inline-flex items-center gap-2 bg-brand-600 hover:bg-brand-700 text-white px-6 py-3 rounded-full font-bold shadow-sm transition-colors"
        >
          {t('collections.not_found_button')}
        </a>
      </div>
    );
  }

  const texto = textoDe(colecao);
  const outras = COLECOES.filter(c => c.slug !== colecao.slug);

  return (
    <div className="space-y-8">
      <div className="flex items-start gap-4 border-b border-slate-200 pb-8">
        <button
          onClick={onBack}
          aria-label={t('common.back')}
          className="mt-1 p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-brand-50 hover:text-brand-700 transition-colors shrink-0"
        >
          <ArrowLeft size={20} />
        </button>
        <div>
          <h1 className="text-3xl md:text-4xl font-serif font-bold text-slate-800">
            {colecao.emoji && <span className="mr-2" aria-hidden="true">{colecao.emoji}</span>}
            {texto.titulo}
          </h1>
          <p className="mt-2 text-slate-600 text-lg max-w-3xl">{texto.descricao}</p>
          <p className="mt-2 text-sm font-bold text-brand-700">{t('collections.recipes_count', { count: receitas.length })}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {receitas.map(r => <RecipeCard key={r.id} recipe={r} onClick={onOpenRecipe} onToggleFavorite={onToggleFavorite} />)}
      </div>

      {outras.length > 0 && (
        <nav className="pt-6 border-t border-slate-200">
          <h2 className="text-lg font-bold text-slate-700 mb-3">{t('collections.other')}</h2>
          <div className="flex flex-wrap gap-2">
            {outras.map(c => (
              <a
                key={c.slug}
                href={`/colecoes/${c.slug}`}
                onClick={e => cliqueInterno(e, () => onOpenCollection(c.slug))}
                className="px-4 py-2 rounded-xl text-sm font-bold bg-white text-slate-600 border border-slate-200 hover:border-brand-300 hover:bg-brand-50 shadow-sm transition-all"
              >
                {c.emoji && <span className="mr-1" aria-hidden="true">{c.emoji}</span>}
                {textoDe(c).titulo}
              </a>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
};
