// Chatbot do site: o visitante conta o que tem em casa e recebe receitas do
// proprio MyFirstCocktail. Pergunta primeiro a IA (api/chat, Gemini gratis);
// se ela nao responder, usa o plano B sem IA (utils/chatFallback.ts).
import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle, X, Send, Wine } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DrinkRecipe } from '../types.ts';
import { sugerirSemIA } from '../utils/chatFallback.ts';

interface Mensagem {
  role: 'user' | 'bot';
  text: string;
  receitas?: DrinkRecipe[];
  /** Por id: pediu "Xarope de Morango" mas a receita usa "Morango". */
  trocas?: Record<string, Array<{ pediu: string; usa: string }>>;
  /** Respostas do plano B nao vao para o historico enviado a IA. */
  semIA?: boolean;
}

interface ChatBotProps {
  recipes: DrinkRecipe[];
  onRecipeClick: (recipe: DrinkRecipe) => void;
}

const MAX_MENSAGEM = 500;

export const ChatBot: React.FC<ChatBotProps> = ({ recipes, onRecipeClick }) => {
  const { t, i18n } = useTranslation();
  const [aberto, setAberto] = useState(false);
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [texto, setTexto] = useState('');
  const [pensando, setPensando] = useState(false);
  const fimRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fimRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [mensagens, pensando, aberto]);

  useEffect(() => {
    if (aberto) inputRef.current?.focus();
  }, [aberto]);

  const respostaSemIA = (pergunta: string): Mensagem => {
    const { ingredientes, receitas, trocas } = sugerirSemIA(pergunta, recipes);
    if (receitas.length === 0) return { role: 'bot', text: t('chatbot.simple_none'), semIA: true };
    return {
      role: 'bot',
      text: t('chatbot.simple_found', { items: ingredientes.join(', ') }),
      receitas,
      trocas,
      semIA: true,
    };
  };

  const enviar = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const pergunta = texto.trim().slice(0, MAX_MENSAGEM);
    if (!pergunta || pensando) return;

    const historico = mensagens
      .filter(m => !m.semIA)
      .map(m => ({ role: m.role === 'user' ? 'user' : 'model', text: m.text }));
    setMensagens(prev => [...prev, { role: 'user', text: pergunta }]);
    setTexto('');
    setPensando(true);

    let resposta: Mensagem;
    try {
      const r = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: pergunta, history: historico, lang: i18n.language }),
      });
      const dados = r.ok ? await r.json() : null;
      if (dados && !dados.fallback && typeof dados.reply === 'string') {
        const porId = new Map(recipes.map(rec => [rec.id, rec]));
        const receitas = (Array.isArray(dados.recipeIds) ? dados.recipeIds : [])
          .map((id: string) => porId.get(String(id)))
          .filter(Boolean) as DrinkRecipe[];
        // A IA respondeu mas nao indicou receita: completa com a busca
        // simples, para o visitante nunca ficar sem sugestao do site.
        const local = sugerirSemIA(pergunta, recipes, 50);
        const extras = receitas.length === 0 ? local.receitas.slice(0, 6) : [];
        resposta = extras.length > 0
          ? { role: 'bot', text: `${dados.reply}\n\n${t('chatbot.also_found')}`, receitas: extras, trocas: local.trocas }
          : { role: 'bot', text: dados.reply, receitas, trocas: local.trocas };
      } else {
        resposta = respostaSemIA(pergunta);
      }
    } catch {
      resposta = respostaSemIA(pergunta);
    }
    setMensagens(prev => [...prev, resposta]);
    setPensando(false);
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  return (
    <>
      {!aberto && (
        <button
          onClick={() => setAberto(true)}
          aria-label={t('chatbot.open')}
          className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50 flex items-center gap-2 pl-3.5 pr-4 py-2.5 sm:pl-4 sm:pr-5 sm:py-3 text-sm sm:text-base rounded-full bg-brand-600 hover:bg-brand-700 text-white font-bold shadow-xl shadow-brand-500/30 transition-all hover:scale-105 active:scale-95"
        >
          <MessageCircle size={22} className="shrink-0" />
          <span className="whitespace-nowrap">{t('chatbot.button')}</span>
        </button>
      )}

      {aberto && (
        <div
          role="dialog"
          aria-label={t('chatbot.title')}
          className="fixed z-50 inset-x-0 bottom-0 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-[380px] h-[85vh] h-[85dvh] sm:h-[560px] flex flex-col bg-white sm:rounded-2xl rounded-t-2xl shadow-2xl border border-brand-100 overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-3 bg-brand-600 text-white">
            <div className="flex items-center gap-2 font-bold">
              <Wine size={20} /> {t('chatbot.title')}
            </div>
            <button onClick={() => setAberto(false)} aria-label={t('chatbot.close')} className="p-1 rounded-full hover:bg-white/20">
              <X size={20} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-brand-50/40">
            <div className="max-w-[85%] bg-white border border-brand-100 rounded-2xl rounded-tl-sm px-4 py-2.5 text-sm text-slate-700 shadow-sm">
              {t('chatbot.greeting')}
            </div>

            {mensagens.map((m, i) => (
              <div key={i} className={m.role === 'user' ? 'flex justify-end' : ''}>
                <div
                  className={
                    m.role === 'user'
                      ? 'max-w-[85%] bg-brand-600 text-white rounded-2xl rounded-tr-sm px-4 py-2.5 text-sm shadow-sm whitespace-pre-wrap break-words'
                      : 'max-w-[85%] bg-white border border-brand-100 rounded-2xl rounded-tl-sm px-4 py-2.5 text-sm text-slate-700 shadow-sm whitespace-pre-wrap break-words'
                  }
                >
                  {m.text}
                </div>
                {m.receitas && m.receitas.length > 0 && (
                  <div className="mt-2 flex flex-col gap-2 max-w-[85%]">
                    {m.receitas.map(rec => (
                      <button
                        key={rec.id}
                        onClick={() => { onRecipeClick(rec); setAberto(false); }}
                        className="flex items-center gap-3 text-left bg-white border border-brand-200 hover:border-brand-500 hover:bg-brand-50 rounded-xl p-2 transition-colors"
                      >
                        {rec.imageUrl ? (
                          <img src={rec.imageUrl} alt="" loading="lazy" className="w-11 h-11 rounded-lg object-cover shrink-0 bg-brand-50" />
                        ) : (
                          <div className="w-11 h-11 rounded-lg bg-brand-100 text-brand-600 flex items-center justify-center shrink-0"><Wine size={20} /></div>
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800 text-sm truncate">{rec.title}</div>
                          {(m.trocas?.[rec.id] || []).map((tr, i) => (
                            <div key={i} className="text-xs text-amber-700 leading-snug">
                              {t('chatbot.uses_instead', { usa: tr.usa, pediu: tr.pediu })}
                            </div>
                          ))}
                          <div className="text-xs text-brand-600 font-medium">{t('chatbot.see_recipe')}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {pensando && (
              <div className="max-w-[85%] bg-white border border-brand-100 rounded-2xl rounded-tl-sm px-4 py-2.5 text-sm text-slate-400 shadow-sm italic">
                {t('chatbot.thinking')}
              </div>
            )}
            <div ref={fimRef} />
          </div>

          {/* text-base no celular: com fonte menor que 16px o Safari do iPhone
              da zoom ao tocar no campo e a janela parece cortada na direita. */}
          <form onSubmit={enviar} className="border-t border-brand-100 p-3 bg-white">
            <div className="flex gap-2">
              <input
                ref={inputRef}
                value={texto}
                onChange={e => setTexto(e.target.value)}
                maxLength={MAX_MENSAGEM}
                placeholder={t('chatbot.placeholder')}
                className="flex-1 min-w-0 border-2 border-brand-100 rounded-xl px-3 py-2 text-base sm:text-sm outline-none focus:border-brand-500"
              />
              <button
                type="submit"
                disabled={!texto.trim() || pensando}
                aria-label={t('chatbot.send')}
                className="p-2.5 rounded-xl bg-brand-600 text-white disabled:opacity-40 hover:bg-brand-700 transition-colors"
              >
                <Send size={18} />
              </button>
            </div>
            <p className="mt-2 text-[11px] text-slate-400 text-center">{t('chatbot.disclaimer')}</p>
          </form>
        </div>
      )}
    </>
  );
};
