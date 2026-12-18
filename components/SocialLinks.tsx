import React from 'react';
import { useTranslation } from 'react-i18next';

// Redes sociais do MyFirstCocktail. Para trocar um endereço, mude só aqui.
export const YOUTUBE_URL = 'https://www.youtube.com/@myfirstcocktailDrinks';
export const INSTAGRAM_URL = 'https://www.instagram.com/myfirstcocktail/';

// Ícones desenhados aqui mesmo (SVG simples), sem script de terceiros.
export const YouTubeIcon: React.FC<{ size?: number; className?: string }> = ({ size = 22, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8zM9.6 15.6V8.4l6.2 3.6-6.2 3.6z" />
  </svg>
);

export const InstagramIcon: React.FC<{ size?: number; className?: string }> = ({ size = 22, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
    <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
    <circle cx="12" cy="12" r="4.2" />
    <circle cx="17.6" cy="6.4" r="0.6" fill="currentColor" stroke="none" />
  </svg>
);

// Ícones redondos do rodapé (aparece em todas as páginas).
export const SocialFooterLinks: React.FC = () => {
  const { t } = useTranslation();
  const base = 'w-11 h-11 rounded-full flex items-center justify-center bg-brand-50 text-brand-600 border border-brand-100 hover:bg-brand-600 hover:text-white hover:border-brand-600 transition-colors';
  return (
    <div className="flex items-center justify-center gap-3 mb-4">
      <a href={YOUTUBE_URL} target="_blank" rel="noopener noreferrer" aria-label={t('social.youtube_label')} title={t('social.youtube_label')} className={base}>
        <YouTubeIcon size={20} />
      </a>
      <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" aria-label={t('social.instagram_label')} title={t('social.instagram_label')} className={base}>
        <InstagramIcon size={20} />
      </a>
    </div>
  );
};

// Bloco discreto da página inicial convidando para o canal do YouTube.
export const YouTubeInvite: React.FC = () => {
  const { t } = useTranslation();
  return (
    <section className="mt-12 rounded-2xl border border-brand-100 bg-brand-50/60 px-6 py-8 md:px-10 flex flex-col md:flex-row items-center gap-5 md:gap-8 text-center md:text-left">
      <div className="w-14 h-14 shrink-0 rounded-full bg-white border border-brand-100 flex items-center justify-center text-brand-600 shadow-sm">
        <YouTubeIcon size={28} />
      </div>
      <div className="flex-1">
        <h2 className="text-xl md:text-2xl font-serif font-bold text-brand-900">{t('social.youtube_invite_title')}</h2>
        <p className="mt-1 text-slate-600">{t('social.youtube_invite_text')}</p>
      </div>
      <a
        href={YOUTUBE_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t('social.youtube_label')}
        className="inline-flex items-center gap-2 bg-brand-600 hover:bg-brand-700 text-white px-5 py-2.5 rounded-full font-bold shadow-sm transition-colors whitespace-nowrap"
      >
        <YouTubeIcon size={18} /> {t('social.youtube_invite_button')}
      </a>
    </section>
  );
};
