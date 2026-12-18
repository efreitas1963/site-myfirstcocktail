// Newsletter "1 drink novo por semana": so a captacao de e-mails.
// Banco: scripts/sql/newsletter.sql (tabela newsletter_subscribers + funcoes
// newsletter_subscribe e newsletter_unsubscribe). O site nunca acessa a
// tabela direto, entao ninguem de fora consegue ler a lista.
import { supabase } from './supabaseService';

export type OrigemNewsletter = 'home' | 'rodape' | 'receita';
export type ResultadoAssinatura = 'ok' | 'ja_inscrito' | 'invalido' | 'erro';
export type ResultadoCancelamento = 'ok' | 'invalido' | 'erro';

// Mesma regra da funcao newsletter_email_valido no banco.
const EMAIL_RE = /^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;

export const normalizarEmail = (email: string) => email.trim().toLowerCase();

export function emailValido(email: string): boolean {
  const e = normalizarEmail(email);
  return e.length >= 6 && e.length <= 254 && EMAIL_RE.test(e) && !e.includes('..');
}

export async function assinarNewsletter(email: string, origem: OrigemNewsletter, idioma?: string): Promise<ResultadoAssinatura> {
  if (!emailValido(email)) return 'invalido';
  const { data, error } = await supabase.rpc('newsletter_subscribe', {
    p_email: normalizarEmail(email),
    p_origem: origem,
    p_idioma: idioma ?? null,
  });
  if (error) {
    console.warn('[newsletter] indisponivel:', error.message);
    return 'erro';
  }
  return data === 'ok' || data === 'ja_inscrito' || data === 'invalido' ? data : 'erro';
}

export async function cancelarNewsletter(email: string): Promise<ResultadoCancelamento> {
  if (!emailValido(email)) return 'invalido';
  const { data, error } = await supabase.rpc('newsletter_unsubscribe', { p_email: normalizarEmail(email) });
  if (error) {
    console.warn('[newsletter] cancelamento indisponivel:', error.message);
    return 'erro';
  }
  return data === 'ok' || data === 'invalido' ? data : 'erro';
}
