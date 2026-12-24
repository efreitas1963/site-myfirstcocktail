import React, { useEffect, useState } from 'react';
import { Mail, CheckCircle2, AlertCircle, Loader2, ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  assinarNewsletter, cancelarNewsletter, emailValido, OrigemNewsletter,
} from '../services/newsletterService';
import { applyMeta } from '../utils/seoMeta';

type Estado =
  | { tipo: 'parado' }
  | { tipo: 'enviando' }
  | { tipo: 'ok' | 'ja_inscrito' | 'invalido' | 'erro' };

// Formulario de assinatura. "home" = bloco grande abaixo da grade de receitas;
// "rodape" = versao compacta no rodape (aparece em todas as paginas).
export const NewsletterSignup: React.FC<{ variante: 'home' | 'rodape'; origem: OrigemNewsletter }> = ({ variante, origem }) => {
  const { t, i18n } = useTranslation();
  const [email, setEmail] = useState('');
  const [armadilha, setArmadilha] = useState(''); // campo invisivel: robo preenche, gente nao
  const [estado, setEstado] = useState<Estado>({ tipo: 'parado' });
  const idCampo = `newsletter-email-${variante}`;

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (estado.tipo === 'enviando') return;
    if (armadilha) { setEstado({ tipo: 'ok' }); return; }
    if (!emailValido(email)) { setEstado({ tipo: 'invalido' }); return; }
    setEstado({ tipo: 'enviando' });
    const r = await assinarNewsletter(email, origem, i18n.language);
    setEstado({ tipo: r });
    if (r === 'ok' || r === 'ja_inscrito') setEmail('');
  };

  const mensagem = (() => {
    switch (estado.tipo) {
      case 'ok': return { boa: true, texto: t('newsletter.success') };
      case 'ja_inscrito': return { boa: true, texto: t('newsletter.already') };
      case 'invalido': return { boa: false, texto: t('newsletter.invalid') };
      case 'erro': return { boa: false, texto: t('newsletter.error') };
      default: return null;
    }
  })();

  const formulario = (
    <form onSubmit={enviar} noValidate className={`flex flex-col sm:flex-row gap-2 w-full ${variante === 'home' ? 'md:max-w-md' : 'max-w-md mx-auto'}`}>
      <label htmlFor={idCampo} className="sr-only">{t('newsletter.email_label')}</label>
      <input
        id={idCampo}
        type="email"
        inputMode="email"
        autoComplete="email"
        value={email}
        onChange={e => { setEmail(e.target.value); if (estado.tipo !== 'enviando') setEstado({ tipo: 'parado' }); }}
        placeholder={t('newsletter.placeholder')}
        aria-invalid={estado.tipo === 'invalido'}
        aria-describedby={`${idCampo}-msg`}
        className={`flex-1 min-w-0 px-4 py-2.5 rounded-full border bg-white text-base text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-300 ${estado.tipo === 'invalido' ? 'border-red-400' : 'border-brand-200'}`}
      />
      {/* Armadilha para robos: escondida de quem enxerga e de leitores de tela. */}
      <input
        type="text"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        value={armadilha}
        onChange={e => setArmadilha(e.target.value)}
        className="absolute -left-[9999px] w-px h-px opacity-0"
        name="website"
      />
      <button
        type="submit"
        disabled={estado.tipo === 'enviando'}
        className="inline-flex items-center justify-center gap-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-70 text-white px-5 py-2.5 rounded-full font-bold shadow-sm transition-colors whitespace-nowrap"
      >
        {estado.tipo === 'enviando' ? <Loader2 size={18} className="animate-spin" /> : <Mail size={18} />}
        {t('newsletter.button')}
      </button>
    </form>
  );

  const aviso = (
    <p id={`${idCampo}-msg`} role="status" aria-live="polite" className={`min-h-[1.25rem] mt-2 text-sm flex items-center gap-1.5 ${variante === 'rodape' ? 'justify-center' : 'justify-center md:justify-start'} ${mensagem?.boa ? 'text-emerald-700' : 'text-red-600'}`}>
      {mensagem && (mensagem.boa ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />)}
      {mensagem?.texto}
    </p>
  );

  if (variante === 'rodape') {
    return (
      <div className="mb-6">
        <p className="font-bold text-slate-700">{t('newsletter.title')}</p>
        <p className="text-sm text-slate-500 mb-3">{t('newsletter.promise')}</p>
        {formulario}
        {aviso}
      </div>
    );
  }

  return (
    <section className="mt-12 rounded-2xl border border-brand-100 bg-white px-6 py-8 md:px-10 flex flex-col md:flex-row items-center gap-5 md:gap-8 text-center md:text-left shadow-sm">
      <div className="w-14 h-14 shrink-0 rounded-full bg-brand-50 border border-brand-100 flex items-center justify-center text-brand-600">
        <Mail size={26} />
      </div>
      <div className="flex-1">
        <h2 className="text-xl md:text-2xl font-serif font-bold text-brand-900">{t('newsletter.title')}</h2>
        <p className="mt-1 text-slate-600">{t('newsletter.promise')}</p>
      </div>
      <div className="w-full md:w-auto">
        {formulario}
        {aviso}
      </div>
    </section>
  );
};

// Pagina /newsletter/cancelar?email=... (link que vai no fim de cada e-mail).
// Pede um clique para confirmar: alguns programas de e-mail abrem os links
// sozinhos para checar virus, e isso nao pode cancelar ninguem.
export const NewsletterCancel: React.FC<{ onVoltar: () => void }> = ({ onVoltar }) => {
  const { t } = useTranslation();
  const [email, setEmail] = useState(() => {
    try { return new URLSearchParams(window.location.search).get('email') ?? ''; } catch { return ''; }
  });
  const [estado, setEstado] = useState<'parado' | 'enviando' | 'ok' | 'invalido' | 'erro'>('parado');

  useEffect(() => {
    applyMeta({
      title: `${t('newsletter.cancel_title')} | MyFirstCocktail`,
      description: t('newsletter.cancel_text'),
      path: '/newsletter/cancelar',
      type: 'website',
      noindex: true,
    });
  }, [t]);

  const confirmar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (estado === 'enviando') return;
    if (!emailValido(email)) { setEstado('invalido'); return; }
    setEstado('enviando');
    setEstado(await cancelarNewsletter(email));
  };

  return (
    <div className="max-w-lg mx-auto py-12 px-2">
      <button onClick={onVoltar} className="flex items-center gap-2 text-brand-700 font-bold mb-6 hover:underline">
        <ArrowLeft size={18} /> {t('newsletter.back_home')}
      </button>
      <div className="rounded-2xl border border-brand-100 bg-white px-6 py-8 shadow-sm text-center">
        <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-brand-50 border border-brand-100 flex items-center justify-center text-brand-600">
          {estado === 'ok' ? <CheckCircle2 size={26} /> : <Mail size={26} />}
        </div>
        <h1 className="text-2xl font-serif font-bold text-brand-900">
          {estado === 'ok' ? t('newsletter.cancel_done_title') : t('newsletter.cancel_title')}
        </h1>
        {estado === 'ok' ? (
          <p className="mt-2 text-slate-600">{t('newsletter.cancel_done_text')}</p>
        ) : (
          <>
            <p className="mt-2 text-slate-600">{t('newsletter.cancel_text')}</p>
            <form onSubmit={confirmar} noValidate className="mt-5 flex flex-col gap-3">
              <label htmlFor="newsletter-cancel-email" className="sr-only">{t('newsletter.email_label')}</label>
              <input
                id="newsletter-cancel-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={e => { setEmail(e.target.value); setEstado('parado'); }}
                placeholder={t('newsletter.placeholder')}
                aria-invalid={estado === 'invalido'}
                className={`px-4 py-2.5 rounded-full border bg-white text-base text-slate-800 text-center focus:outline-none focus:ring-2 focus:ring-brand-300 ${estado === 'invalido' ? 'border-red-400' : 'border-brand-200'}`}
              />
              <button
                type="submit"
                disabled={estado === 'enviando'}
                className="inline-flex items-center justify-center gap-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-70 text-white px-5 py-2.5 rounded-full font-bold shadow-sm transition-colors"
              >
                {estado === 'enviando' && <Loader2 size={18} className="animate-spin" />}
                {t('newsletter.cancel_button')}
              </button>
            </form>
            {(estado === 'invalido' || estado === 'erro') && (
              <p role="status" className="mt-3 text-sm text-red-600 flex items-center justify-center gap-1.5">
                <AlertCircle size={16} /> {estado === 'invalido' ? t('newsletter.invalid') : t('newsletter.error')}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
};
