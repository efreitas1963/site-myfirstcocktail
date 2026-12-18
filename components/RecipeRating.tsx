import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getRatingSummary, rateRecipe, myRating, RatingSummary } from '../services/ratingsService';
import { updateRecipeRatingLd } from '../utils/seoMeta';

// Estrelas da receita: media atual (ex.: ★★★★☆ 4,6 · 23 avaliações) e as 5
// estrelas clicaveis para avaliar. Sem login; um voto por navegador, que pode
// ser trocado. Se o banco ainda nao tiver a tabela (SQL nao rodado), some.
export const RecipeRating: React.FC<{ recipeId: string }> = ({ recipeId }) => {
  const { t, i18n } = useTranslation();
  const [resumo, setResumo] = useState<RatingSummary | null>(null);
  const [minha, setMinha] = useState(0);
  const [hover, setHover] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState(false);
  const [obrigado, setObrigado] = useState(false);

  useEffect(() => {
    let vivo = true;
    setResumo(null); setMinha(myRating(recipeId)); setErro(false); setObrigado(false);
    getRatingSummary(recipeId).then(r => {
      if (!vivo || !r) return;
      setResumo(r);
      updateRecipeRatingLd(r.total > 0 ? { ratingValue: r.average, ratingCount: r.total } : null);
    });
    return () => { vivo = false; };
  }, [recipeId]);

  if (!resumo) return null;

  const votar = async (nota: number) => {
    if (enviando) return;
    setEnviando(true); setErro(false);
    try {
      const r = await rateRecipe(recipeId, nota);
      setResumo(r); setMinha(nota); setObrigado(true);
      updateRecipeRatingLd(r.total > 0 ? { ratingValue: r.average, ratingCount: r.total } : null);
    } catch (e) {
      console.warn('[avaliacoes] voto nao gravado:', e);
      setErro(true);
    } finally {
      setEnviando(false);
    }
  };

  const media = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(resumo.average);
  // Estrelas acesas: ao passar o mouse, a previa; senao, o voto deste navegador; senao, a media.
  const acesas = hover || minha || Math.round(resumo.average);

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-3 text-white drop-shadow-md">
      <div
        className="flex items-center"
        role="radiogroup"
        aria-label={t('recipe.rating_label')}
        onMouseLeave={() => setHover(0)}
      >
        {[1, 2, 3, 4, 5].map(n => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={minha === n}
            aria-label={t('recipe.rating_star', { count: n })}
            title={t('recipe.rating_star', { count: n })}
            disabled={enviando}
            onMouseEnter={() => setHover(n)}
            onFocus={() => setHover(n)}
            onBlur={() => setHover(0)}
            onClick={() => votar(n)}
            className="p-0.5 transition-transform hover:scale-125 focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded disabled:opacity-60"
          >
            <Star
              size={22}
              className={n <= acesas ? 'text-amber-400' : 'text-white/60'}
              fill={n <= acesas ? 'currentColor' : 'none'}
              strokeWidth={1.8}
            />
          </button>
        ))}
      </div>
      <span className="text-sm font-semibold">
        {resumo.total > 0
          ? <>{media} · {t('recipe.rating_count', { count: resumo.total })}</>
          : t('recipe.rating_first')}
      </span>
      {(erro || obrigado || minha > 0) && (
        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${erro ? 'bg-red-500/80' : 'bg-white/20'}`} role="status">
          {erro ? t('recipe.rating_error') : obrigado ? t('recipe.rating_thanks', { count: minha }) : t('recipe.rating_yours', { count: minha })}
        </span>
      )}
    </div>
  );
};
