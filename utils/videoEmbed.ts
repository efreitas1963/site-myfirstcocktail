// Converte o link de vídeo colado no formulário da receita em algo que a
// página consegue mostrar: um player embutido (YouTube, Vimeo, Instagram,
// TikTok), um <video> para arquivos .mp4/.webm, ou só um link quando o site
// não é reconhecido.

export type VideoEmbed =
  | { kind: 'iframe'; src: string; vertical: boolean; url: string }
  | { kind: 'file'; src: string; url: string }
  | { kind: 'link'; url: string };

export function parseVideoUrl(raw?: string | null): VideoEmbed | null {
  const url = (raw || '').trim();
  if (!url) return null;

  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;

  const host = u.hostname.replace(/^www\.|^m\./, '').toLowerCase();
  const path = u.pathname;
  const href = u.toString();

  // YouTube: watch?v=, youtu.be/, shorts/, embed/, live/
  if (host === 'youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
    let id = '';
    if (host === 'youtu.be') id = path.split('/')[1] || '';
    else if (u.searchParams.get('v')) id = u.searchParams.get('v') || '';
    else {
      const m = path.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/);
      if (m) id = m[1];
    }
    if (/^[A-Za-z0-9_-]{6,}$/.test(id)) {
      return { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${id}?rel=0`, vertical: path.startsWith('/shorts/'), url: href };
    }
  }

  // Vimeo: vimeo.com/123456
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const m = path.match(/(\d{5,})/);
    if (m) return { kind: 'iframe', src: `https://player.vimeo.com/video/${m[1]}`, vertical: false, url: href };
  }

  // Instagram: /p/ID, /reel/ID, /reels/ID, /tv/ID
  if (host === 'instagram.com') {
    const m = path.match(/^\/(?:[^/]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
    if (m) {
      const tipo = m[1] === 'reels' ? 'reel' : m[1];
      return { kind: 'iframe', src: `https://www.instagram.com/${tipo}/${m[2]}/embed`, vertical: true, url: href };
    }
  }

  // TikTok: /@usuario/video/123
  if (host === 'tiktok.com') {
    const m = path.match(/\/video\/(\d+)/);
    if (m) return { kind: 'iframe', src: `https://www.tiktok.com/embed/v2/${m[1]}`, vertical: true, url: href };
  }

  // Arquivo de vídeo direto (ex.: enviado para o Supabase Storage)
  if (/\.(mp4|webm|mov|m4v)$/i.test(path)) {
    return { kind: 'file', src: href, url: href };
  }

  return { kind: 'link', url: href };
}
