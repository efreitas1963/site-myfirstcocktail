if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js");
  });
}
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Search, Plus, Wine, Filter, ShoppingBag, Edit, Trash2, Upload, ChevronDown, FileText, Martini, Loader2, Sparkles, ArrowUp, AlertTriangle, X, Compass, Menu as MenuIcon, GlassWater, FlaskConical, Droplets, ExternalLink, Heart, ArrowLeft, Languages, ArrowDownAZ, Shuffle, Handshake, Clock, Star } from 'lucide-react';
import { useTranslation, Trans } from 'react-i18next';
import { DrinkRecipe, DrinkCategory, ViewState, IngredientItem, CategoryItem, GlassType, BasePreparation, Sponsor } from './types.ts';
import { CATEGORIES, INITIAL_RECIPES, INITIAL_INGREDIENTS } from './constants.ts';
import {
  getRecipes, saveRecipe, deleteRecipe, saveRecipesBulk,
  getIngredients, saveIngredient, deleteIngredient,
  initStorage,
  getIngredientCategories, saveIngredientCategories, deleteIngredientCategory,
  getGlasses, saveGlass, deleteGlass,
  getLiqueurs, saveLiquor, deleteLiquor, importLiqueurs,
  getSyrups, saveSyrup, deleteSyrup, importSyrups,
  getSponsors, saveSponsors
} from './services/supabaseService.ts';
import { RecipeCard } from './components/RecipeCard.tsx';
import { RecipeForm } from './components/RecipeForm.tsx';
import { RecipeDetail } from './components/RecipeDetail.tsx';
import { relatedRecipes } from './utils/relatedRecipes';
import { IngredientManager } from './components/IngredientManager.tsx';
import { IngredientExplorer } from './components/IngredientExplorer.tsx';
import { IngredientDetailView } from './components/IngredientDetailView.tsx';
import { LoginModal } from './components/LoginModal.tsx';
import { RecipeImportModal } from './components/RecipeImportModal.tsx';
import { GlassGuide } from './components/GlassGuide.tsx';
import { SponsorManager } from './components/SponsorManager.tsx';
import { PreMadeCard } from './components/PreMadeCard.tsx';
import { PreMadeDetail } from './components/PreMadeDetail.tsx';
import { PreMadeForm } from './components/PreMadeForm.tsx';
import { MultiIngredientRecipes } from './components/MultiIngredientRecipes.tsx';
import { SocialFooterLinks, YouTubeInvite } from './components/SocialLinks';
import { CollectionBanner, CollectionView } from './components/Collections.tsx';
import { colecaoPorSlug, receitasDaColecao, COLECAO_DESTAQUE_HOME, CARDS_NA_FAIXA } from './data/colecoes.ts';
import { ChatBot } from './components/ChatBot.tsx';
import { NewsletterSignup, NewsletterCancel } from './components/Newsletter.tsx';
import { WebScraperModal } from './src/components/WebScraperModal.tsx';
import { parseIngredients, downloadAndStoreRecipeImage, translateGarnish, matchCanonicalIngredientName } from './services/recipeProcessingService';
import { capitalizeSentences, ExtractedRecipe } from './services/firecrawlService';
import { sessaoAtual, aoMudarSessao, sair, ehAdmin, aoChegarPorRecuperacao } from './services/authService';
import { NovaSenhaModal } from './components/NovaSenhaModal.tsx';
import { TrocarSenhaModal } from './components/TrocarSenhaModal.tsx';
import { AccountMenu } from './components/AccountMenu.tsx';
import { listarFavoritos, adicionarFavorito, removerFavorito } from './services/favoritesService';
import { buildSlugMap, SlugMap } from './utils/slug.ts';
import { parseRoute, buildPath, ParsedRoute } from './utils/routes.ts';
import { cachedRating } from './services/ratingsService';
import { applyMeta, recipeMeta, preMadeMeta, ingredientMeta, collectionMeta, NOT_FOUND_META, STATIC_META } from './utils/seoMeta.ts';

/**
 * CONFIGURAÇÃO DE PATROCINADORES
 *
 * Usado apenas como fallback: a lista real vem da tabela `sponsors` no
 * Supabase e é editável no modo administrativo (ver SponsorManager).
 * Se a tabela ainda não existir ou a consulta falhar, estes valores aparecem.
 */
const FALLBACK_SPONSORS: Sponsor[] = [
  { id: '1', name: 'Cocktail Channel', logo: '/uploads/apoio-parceiros/cocktail-channel.webp', link: '#', sortOrder: 1 },
  { id: '2', name: 'Easy Drinks', logo: '/uploads/apoio-parceiros/easydrinks.webp', link: '#', sortOrder: 2 },
  { id: '3', name: 'Drinkeros', logo: '/uploads/apoio-parceiros/logo-drinkeros.webp', link: '#', sortOrder: 3 },
  { id: '4', name: 'Patrocinador', logo: '/uploads/apoio-parceiros/patrocinador.webp', link: '#', sortOrder: 4 },
  { id: '5', name: 'Cocktail Channel', logo: '/uploads/apoio-parceiros/cocktail-channel.webp', link: '#', sortOrder: 5 },
  { id: '6', name: 'Easy Drinks', logo: '/uploads/apoio-parceiros/easydrinks.webp', link: '#', sortOrder: 6 },
];

// Caminhos absolutos: com "./" a imagem quebraria em /receitas/negroni
// (o navegador procuraria /receitas/img/logo.png).
const LOGO_URL = '/img/logo.png';
const BACKGROUND_IMAGE_URL = '/img/fundo1.png';

const getOptimizedImageUrl = (url: string) => {
  if (!url) return '';
  if (url.includes('dropbox.com') && !url.includes('raw=1')) {
    return url.includes('?') ? `${url}&raw=1` : `${url}?raw=1`;
  }
  return url;
};

// Ordens em que a lista de receitas pode aparecer. O botao do cabecalho
// percorre as tres em ciclo.
type OrdemReceitas = 'popular' | 'random' | 'alpha' | 'recente';

// Aplica a ordem escolhida. Recebe uma copia porque sort() altera o array
// original — ordenar o proprio estado do React nao dispara o redesenho.
function ordenarReceitas(lista: DrinkRecipe[], ordem: OrdemReceitas): DrinkRecipe[] {
  const copia = [...lista];
  if (ordem === 'random') return copia.sort(() => Math.random() - 0.5);
  // Popular: a categoria Popular primeiro, depois o resto, cada grupo em ordem alfabetica.
  if (ordem === 'popular') {
    const peso = (r: DrinkRecipe) => (r.category === 'Popular' ? 0 : 1);
    return copia.sort((a, b) => peso(a) - peso(b) || a.title.localeCompare(b.title));
  }
  if (ordem === 'recente') return copia.sort((a, b) => b.createdAt - a.createdAt);
  return copia.sort((a, b) => a.title.localeCompare(b.title));
}

export default function App() {
  const { t, i18n } = useTranslation();
  const [recipes, setRecipes] = useState<DrinkRecipe[]>([]);
  const [liqueurs, setLiqueurs] = useState<BasePreparation[]>([]);
  const [syrups, setSyrups] = useState<BasePreparation[]>([]);  
  const [ingredients, setIngredients] = useState<IngredientItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [glasses, setGlasses] = useState<GlassType[]>([]);
  const [sponsors, setSponsors] = useState<Sponsor[]>(FALLBACK_SPONSORS);
  const [viewState, setViewState] = useState<ViewState>('LIST');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isImportMenuOpen, setIsImportMenuOpen] = useState(false);
  const [isLangMenuOpen, setIsLangMenuOpen] = useState(false);
  const [importModalType, setImportModalType] = useState<'recipes' | 'liqueurs' | 'syrups' | null>(null);
  const [showWebScraper, setShowWebScraper] = useState(false);
  // Ordem da lista de receitas. 'recente' usa a data de inclusao do banco, e
  // serve para achar o que acabou de entrar — uma receita importada de um site
  // em ingles costuma ser salva com o titulo ja traduzido, entao procurar pelo
  // nome original nao encontra nada.
  const [recipeSortOrder, setRecipeSortOrder] = useState<OrdemReceitas>(
    (localStorage.getItem('mixology_recipe_sort') as OrdemReceitas) || 'popular',
  );

  // `path` e a URL que a tela tinha ao ser empilhada (null = tela sem endereco
  // proprio, como os formularios). Serve para o "voltar" saber se pode usar o
  // historico do navegador.
  const [viewHistory, setViewHistory] = useState<{ view: ViewState; scrollPos: number; path: string | null }[]>([]);

  const pushView = (nextView: ViewState) => {
    // Salva a posição de rolagem atual antes de mudar de tela (MEXI AQUI)
    const currentScroll = window.scrollY;
    setViewHistory(prev => [...prev, { view: viewState, scrollPos: currentScroll, path: currentPath() }]);
    setViewState(nextView);
    // Rola para o topo apenas ao entrar em uma nova tela (MEXI AQUI)
    window.scrollTo({ top: 0, behavior: 'instant' });
    setIsMobileMenuOpen(false);
  };

  const popView = () => {
    if (viewHistory.length > 0) {
      const lastEntry = viewHistory[viewHistory.length - 1];
      // Entre duas telas com URL propria, voltar e voltar no navegador: o
      // handler de popstate restaura a tela e a rolagem. Assim a pilha do
      // navegador nao cresce a cada clique em "voltar".
      if (lastEntry.path !== null && currentPath() !== null) {
        history.back();
        return;
      }
      setViewHistory(prev => prev.slice(0, -1));
      setViewState(lastEntry.view);
      
      // Restaura a posição de rolagem anterior após um pequeno delay para o React renderizar (MEXI AQUI)
      setTimeout(() => {
        window.scrollTo({ top: lastEntry.scrollPos, behavior: 'instant' });
      }, 0);
    } else {
      setViewState('LIST');
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  };

  const [selectedRecipe, setSelectedRecipe] = useState<DrinkRecipe | null>(null);
  const [selectedIngredient, setSelectedIngredient] = useState<IngredientItem | null>(null);
  const [selectedMultiIngredients, setSelectedMultiIngredients] = useState<string[]>([]);
  const [editingIngredientId, setEditingIngredientId] = useState<string | null>(null);
  const [selectedPreMade, setSelectedPreMade] = useState<BasePreparation | null>(null);
  // Slug da colecao aberta (/colecoes/<slug>); pode nao existir em data/colecoes.ts.
  const [selectedCollection, setSelectedCollection] = useState<string | null>(null);
  const [preMadeType, setPreMadeType] = useState<'liquor' | 'syrup'>('syrup');
  const [isLoading, setIsLoading] = useState(true);
  const [showScrollTop, setShowScrollTop] = useState(false);
  // O botao flutuante some enquanto estiver por cima de um card (data-card) e
  // volta no proximo espaco livre, para nunca esconder o conteudo.
  const [scrollTopSobreCard, setScrollTopSobreCard] = useState(false);
  const scrollTopRef = useRef<HTMLButtonElement>(null);
  const [logoError, setLogoError] = useState(false);
  const [isMaster, setIsMaster] = useState(false);
  // Visitante com conta: pode favoritar, mas nao ve as telas de edicao.
  // Guardamos o e-mail (nao so um booleano) para o menu de conta mostrar com
  // qual sessao a pessoa esta no site.
  const [emailLogado, setEmailLogado] = useState<string | null>(null);
  const isLogado = emailLogado !== null;
  const [favoritos, setFavoritos] = useState<Set<string>>(new Set());
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [motivoLogin, setMotivoLogin] = useState<string | undefined>();
  // Tela de nova senha, aberta quando a pessoa volta pelo link do e-mail.
  const [trocandoSenha, setTrocandoSenha] = useState(false);
  // Troca de senha pedida pelo menu da conta, com a pessoa ja logada.
  const [alterandoSenha, setAlterandoSenha] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<DrinkCategory>('Todos');
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [visibleItems, setVisibleItems] = useState(6);
  const [visibleLiqueurs, setVisibleLiqueurs] = useState(6);
  const [visibleSyrups, setVisibleSyrups] = useState(6);

  // ---------------------------------------------------------------------
  // Rotas: o App segue guiado por `viewState`; a URL e um espelho dele.
  //  - estado -> URL: o efeito mais abaixo faz pushState/replaceState;
  //  - URL -> estado: `applyRoute`, na carga inicial e no popstate
  //    (botoes voltar/avancar do navegador).
  // Os slugs saem do titulo (utils/slug.ts), sem coluna nova no banco.
  // ---------------------------------------------------------------------
  const recipeSlugs = useMemo(() => buildSlugMap(recipes, r => r.title, r => r.category), [recipes]);
  const liqueurSlugs = useMemo(() => buildSlugMap(liqueurs, l => l.title), [liqueurs]);
  const syrupSlugs = useMemo(() => buildSlugMap(syrups, s => s.title), [syrups]);
  const ingredientSlugs = useMemo(() => buildSlugMap(ingredients, i => i.name, i => i.category), [ingredients]);

  // Endereco da tela atual (null = tela sem URL propria, como os formularios).
  const currentPath = (): string | null => buildPath(viewState, {
    recipeSlug: selectedRecipe ? recipeSlugs.byId.get(String(selectedRecipe.id)) : undefined,
    preMadeSlug: selectedPreMade
      ? (viewState === 'LIQUOR_DETAIL' ? liqueurSlugs : syrupSlugs).byId.get(String(selectedPreMade.id))
      : undefined,
    ingredientSlug: selectedIngredient ? ingredientSlugs.byId.get(String(selectedIngredient.id)) : undefined,
    collectionSlug: selectedCollection ?? undefined,
    category: activeCategory,
    q: searchQuery.trim() ? searchQuery : undefined,
  });

  const routeReady = useRef(false);
  const prevPathKey = useRef('');
  // O listener de popstate e registrado uma vez so; este ref entrega a ele os
  // dados da renderizacao mais recente.
  const navRef = useRef<{
    recipeSlugs: SlugMap<DrinkRecipe>;
    liqueurSlugs: SlugMap<BasePreparation>;
    syrupSlugs: SlugMap<BasePreparation>;
    ingredientSlugs: SlugMap<IngredientItem>;
    viewHistory: { view: ViewState; scrollPos: number; path: string | null }[];
  } | null>(null);
  navRef.current = { recipeSlugs, liqueurSlugs, syrupSlugs, ingredientSlugs, viewHistory };

  // URL -> estado. Endereco desconhecido ou slug que nao existe volta para a home.
  const applyRoute = (route: ParsedRoute | null, restoreScroll?: number) => {
    const nav = navRef.current!;
    let valido = route !== null;

    if (route) {
      if (route.view === 'DETAIL') {
        const r = nav.recipeSlugs.bySlug.get(route.slug!);
        if (r) setSelectedRecipe(r); else valido = false;
      } else if (route.view === 'LIQUOR_DETAIL') {
        const l = nav.liqueurSlugs.bySlug.get(route.slug!);
        if (l) { setSelectedPreMade(l); setPreMadeType('liquor'); } else valido = false;
      } else if (route.view === 'SYRUP_DETAIL') {
        const s = nav.syrupSlugs.bySlug.get(route.slug!);
        if (s) { setSelectedPreMade(s); setPreMadeType('syrup'); } else valido = false;
      } else if (route.view === 'INGREDIENT_DETAIL') {
        const i = nav.ingredientSlugs.bySlug.get(route.slug!);
        if (i) setSelectedIngredient(i); else valido = false;
      } else if (route.view === 'COLLECTION') {
        // Colecao inexistente fica na URL e a tela mostra "nao encontrada".
        setSelectedCollection(route.slug!);
      }
    }

    if (!valido || !route) {
      history.replaceState(null, '', '/');
      prevPathKey.current = '/';
      setViewState('LIST');
      setSearchQuery('');
      setActiveCategory('Todos');
    } else {
      setViewState(route.view);
      if (route.view === 'LIST') {
        setSearchQuery(route.q ?? '');
        setActiveCategory(route.category ?? 'Todos');
      }
    }

    setIsMobileMenuOpen(false);
    if (restoreScroll !== undefined) {
      setTimeout(() => window.scrollTo({ top: restoreScroll, behavior: 'instant' }), 30);
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  };

  // Estado -> URL. Tela nova empilha no historico do navegador; mudar so a
  // busca dentro da mesma tela apenas troca a entrada atual (senao cada letra
  // digitada viraria um passo de "voltar").
  useEffect(() => {
    if (!routeReady.current) return;
    const path = currentPath();
    if (path === null) return;
    const key = path.split('?')[0];
    const mudouTela = prevPathKey.current !== key;
    prevPathKey.current = key;
    if (path === window.location.pathname + window.location.search) return;
    if (mudouTela) window.history.pushState(null, '', path);
    else window.history.replaceState(null, '', path);
  }, [viewState, selectedRecipe, selectedPreMade, selectedIngredient, selectedCollection, activeCategory, searchQuery, recipeSlugs, liqueurSlugs, syrupSlugs, ingredientSlugs]);

  // Title, description, Open Graph e canonical acompanham a tela atual (as
  // paginas pre-renderizadas ja nascem com eles; aqui cobre a navegacao
  // dentro do SPA e o ambiente de desenvolvimento).
  useEffect(() => {
    if (!routeReady.current) return;
    const path = currentPath();
    if (path === null) return;
    const base = path.split('?')[0];
    if (viewState === 'DETAIL' && selectedRecipe) {
      // Media de estrelas ja buscada nesta visita (a RecipeRating atualiza ao chegar/votar).
      const nota = cachedRating(String(selectedRecipe.id));
      applyMeta(recipeMeta(
        { ...selectedRecipe, aggregateRating: nota && nota.total > 0 ? { ratingValue: nota.average, ratingCount: nota.total } : undefined },
        recipeSlugs.byId.get(String(selectedRecipe.id)) || '',
      ));
    } else if ((viewState === 'LIQUOR_DETAIL' || viewState === 'SYRUP_DETAIL') && selectedPreMade) {
      const liquor = viewState === 'LIQUOR_DETAIL';
      applyMeta(preMadeMeta(liquor ? 'licores' : 'xaropes', selectedPreMade, (liquor ? liqueurSlugs : syrupSlugs).byId.get(String(selectedPreMade.id)) || ''));
    } else if (viewState === 'INGREDIENT_DETAIL' && selectedIngredient) {
      applyMeta(ingredientMeta(selectedIngredient, ingredientSlugs.byId.get(String(selectedIngredient.id)) || ''));
    } else if (viewState === 'COLLECTION') {
      const c = colecaoPorSlug(selectedCollection ?? undefined);
      applyMeta(c
        ? collectionMeta(c, receitasColecaoAberta.map(r => ({ slug: recipeSlugs.byId.get(String(r.id)) || '', title: r.title, imageUrl: r.imageUrl })))
        : NOT_FOUND_META);
    } else {
      // Home, /busca e /receitas/categoria/* usam os dados da home; as demais listas, os seus.
      applyMeta(STATIC_META[base] || STATIC_META['/']);
    }
  }, [isLoading, viewState, selectedRecipe, selectedPreMade, selectedIngredient, selectedCollection, activeCategory, searchQuery]);

  // Carga inicial: com os dados prontos, abre o endereco em que a pessoa
  // chegou (ex.: /receitas/negroni).
  useEffect(() => {
    if (isLoading || routeReady.current) return;
    routeReady.current = true;
    const route = parseRoute(window.location.pathname, window.location.search);
    if (route && route.view === 'LIST' && !route.q && !route.category && window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/'); // /receitas e /busca vazia -> /
    }
    prevPathKey.current = window.location.pathname.replace(/\/+$/, '') || '/';
    applyRoute(route);
  }, [isLoading]);

  // Voltar/avancar do navegador. A rolagem e restaurada por nos (a da pagina
  // ficaria errada porque o conteudo troca sem recarregar).
  useEffect(() => {
    window.history.scrollRestoration = 'manual';
    const onPop = () => {
      if (!routeReady.current) return;
      const route = parseRoute(window.location.pathname, window.location.search);
      const aqui = window.location.pathname + window.location.search;
      const hist = navRef.current!.viewHistory;
      const ultimo = hist[hist.length - 1];
      if (ultimo && ultimo.path === aqui) {
        setViewHistory(prev => prev.slice(0, -1));
        prevPathKey.current = aqui.split('?')[0];
        applyRoute(route, ultimo.scrollPos);
      } else {
        prevPathKey.current = aqui.split('?')[0];
        applyRoute(route);
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    loadData();
    let quadro = 0;
    const verificarSobreposicao = () => {
      quadro = 0;
      const b = scrollTopRef.current?.getBoundingClientRect();
      if (!b) return;
      const pontos: [number, number][] = [
        [b.left + 2, b.top + 2], [b.right - 2, b.top + 2], [b.left + 2, b.bottom - 2],
        [b.right - 2, b.bottom - 2], [b.left + b.width / 2, b.top + b.height / 2],
      ];
      const sobre = pontos.some(([x, y]) =>
        document.elementsFromPoint(x, y).some(el => !!(el as HTMLElement).closest?.('[data-card]')));
      setScrollTopSobreCard(sobre);
    };
    const handleScroll = () => {
      setShowScrollTop(window.scrollY > 300);
      if (!quadro) quadro = requestAnimationFrame(verificarSobreposicao);
    };
    window.addEventListener('resize', handleScroll);
    window.addEventListener('scroll', handleScroll);

    // O modo admin segue a sessao do Supabase Auth, nao mais uma marca no
    // localStorage (que qualquer um podia escrever pelo console do navegador).
    // `aoMudarSessao` tambem desliga tudo quando a sessao expira.
    //
    // Estar logado e ser admin sao coisas diferentes: visitantes criam conta
    // para guardar favoritos, mas so o e-mail do admin alcanca as telas de
    // edicao — e so ele passa pelas policies de escrita no banco.
    const aplicarSessao = (s: { email: string } | null) => {
      setEmailLogado(s?.email ?? null);
      setIsMaster(ehAdmin(s));
      listarFavoritos().then(setFavoritos);
    };

    sessaoAtual().then(aplicarSessao);
    const cancelarEscuta = aoMudarSessao(aplicarSessao);

    // Quem chega pelo link de recuperacao tem de trocar a senha antes de
    // seguir: o Supabase ja abriu uma sessao temporaria com o token do link.
    const cancelarRecuperacao = aoChegarPorRecuperacao(() => setTrocandoSenha(true));

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
      cancelarEscuta();
      cancelarRecuperacao();
    };
  }, []);

  const loadData = async () => {
    setIsLoading(true);
    try {
      await initStorage();
      const [r, l, s, i, c, g, sp] = await Promise.all([
        getRecipes().catch(() => []),
        getLiqueurs().catch(() => []),
        getSyrups().catch(() => []),
        getIngredients().catch(() => []),
        getIngredientCategories().catch(() => []),
        getGlasses().catch(() => []),
        getSponsors().catch(() => [])
      ]);

      const ordemSalva = (localStorage.getItem('mixology_recipe_sort') as OrdemReceitas) || 'popular';
      const sortedRecipes = ordenarReceitas(r, ordemSalva);
      setRecipes(sortedRecipes);

      setLiqueurs(l.sort((a, b) => a.title.localeCompare(b.title)));
      setSyrups(s.sort((a, b) => a.title.localeCompare(b.title)));
      // Ordenação alfabética aplicada aqui (MEXI NESTA LINHA)
      setIngredients(i.sort((a, b) => a.name.localeCompare(b.name)));
      setCategories((c as CategoryItem[]).sort((a, b) => a.name.localeCompare(b.name)));
      setGlasses(g);
      // Keeps the hardcoded fallback visible if the table is missing or empty
      setSponsors(sp.length > 0 ? sp : FALLBACK_SPONSORS);

      return sortedRecipes;
    } catch (error) {
      console.error("Erro no carregamento:", error);
      return [];
    } finally {
      setIsLoading(false);
    }
  };
  
  // Percorre as tres ordens em ciclo: aleatoria -> alfabetica -> recentes.
  const toggleRecipeSort = () => {
    const ciclo: OrdemReceitas[] = ['popular', 'random', 'alpha', 'recente'];
    const newOrder = ciclo[(ciclo.indexOf(recipeSortOrder) + 1) % ciclo.length];
    setRecipeSortOrder(newOrder);
    localStorage.setItem('mixology_recipe_sort', newOrder);
    setRecipes(prev => ordenarReceitas(prev, newOrder));
  };

  // Texto e icone do botao descrevem a ordem ATIVA, nao a proxima: o botao
  // antes dizia "Ordenar Alfabeticamente" enquanto ja estava em ordem
  // alfabetica, o que confunde sobre o estado atual da lista.
  const rotuloOrdem: Record<OrdemReceitas, string> = {
    popular: t('common.sort_popular'),
    random: t('common.sort_random'),
    alpha: t('common.sort_alpha'),
    recente: t('common.sort_recent'),
  };
  const IconeOrdem = recipeSortOrder === 'popular' ? Star : recipeSortOrder === 'random' ? Shuffle : recipeSortOrder === 'alpha' ? ArrowDownAZ : Clock;

  const handleImportData = async (data: any[]) => {
    if (!importModalType) return;
    setIsLoading(true);
    try {
      const importar = { recipes: saveRecipesBulk, liqueurs: importLiqueurs, syrups: importSyrups }[importModalType];
      const { incluidos, ignorados } = await importar(data);
      await loadData();
      alert(`Importação concluída: ${incluidos} incluído(s), ${ignorados} ignorado(s) por já existirem no site.`);
    } catch (e) {
      alert("Erro na importação: " + (e instanceof Error ? e.message : "Desconhecido"));
    } finally {
      setIsLoading(false);
      setImportModalType(null);
    }
  };

  const handleRecipeScraped = async (recipe: ExtractedRecipe & { author: string }) => {
    try {
      console.log('Recipe scraped received:', recipe);

      // Reconstrói "quantidade nome" e usa o parser existente pra separar
      // medida/nome de forma consistente com o resto do site (conversão
      // oz/cl→ml, "N unidades" pra itens contados, Title Case, "completar"
      // quando sem medida fixa, etc.)
      const ingredientLines = (recipe.ingredients || []).map(ing => `${ing.amount || ''} ${ing.name}`.trim());
      const parsedIngredients = parseIngredients(ingredientLines);

      // Extract garnish: prefere o campo "garnish" que a extração já separa
      // (mais confiável que adivinhar por palavra-chave), com esse filtro
      // como reforço pra remover da lista de ingredientes qualquer item de
      // guarnição que a extração ainda tenha deixado misturado.
      const EXPLICIT_GARNISH = /\b(garnish|guarnição|decorar|decoração|guarnecer)\b/i;
      const GARNISH_SHAPE_KEYWORDS = /\b(slice|fatia|rim|wheel|wedge)\b/i;
      // "1 orange squeeze wheel" means squeeze the juice from an orange wheel as
      // an active ingredient, not decorate with one — squeeze/juice/zest/express
      // signal the fruit is being used for its liquid, not as a garnish
      const ACTIVE_USE_HINTS = /\b(squeeze|squeezed|juice|zest|express|expressed)\b/i;
      // Gelo nunca entra como ingrediente — se for relevante, já aparece no
      // modo de preparo. Reforço local pro caso a extração ainda inclua
      // (o prompt já pede pra não incluir, mas um LLM pode falhar nisso).
      const PLAIN_ICE = /^(crushed\s+)?(ice|gelo)(\s+(cubes?|cube|picado|moído|triturado|em\s+cubos?))?$/i;
      let garnish = (recipe.garnish || '').trim();
      const remainingIngredients = parsedIngredients
        // Um único filtro, indexado no array original, pra manter a correspondência
        // com ingredientLines[idx] correta (um .filter() encadeado depois de outro
        // reindexaria o array e quebraria essa correspondência)
        .filter((ing, idx) => {
          if (PLAIN_ICE.test(ing.name.trim())) return false;

          const rawText = ingredientLines[idx] || '';
          const isGarnish =
            (EXPLICIT_GARNISH.test(rawText) || GARNISH_SHAPE_KEYWORDS.test(ing.name)) &&
            !ACTIVE_USE_HINTS.test(ing.name);
          if (isGarnish && !garnish) {
            // Translate garnish to Portuguese
            garnish = translateGarnish(ing.name);
          }
          return !isGarnish;
        })
        // Usa o nome já cadastrado no catálogo de Ingredientes quando existe um
        // item idêntico (ignorando caixa/acentos), para manter a receita
        // consistente com o resto do site. Marcas específicas sem equivalente
        // no catálogo (ex: "Rivi Gin Grapefruit Flavored Gin") ficam como vieram.
        .map(ing => ({ ...ing, name: matchCanonicalIngredientName(ing.name, ingredients) }));

      // Download and store recipe image
      const storedImagePath = recipe.imageUrl
        ? await downloadAndStoreRecipeImage(recipe.imageUrl, recipe.title || 'recipe')
        : '';

      // As instruções já vêm traduzidas em português pela própria extração
      // (Firecrawl lê a página com um LLM e já devolve o texto em PT-BR), só
      // precisa limpar espaçamento e garantir a capitalização de cada frase.
      const translatedSteps = (recipe.instructions || [])
        .map(step => capitalizeSentences(step.replace(/[\n\r]+/g, ' ').replace(/\s+/g, ' ').trim()))
        .filter(Boolean);

      const fullRecipe: DrinkRecipe = {
        id: crypto.randomUUID(),
        title: recipe.title || 'Sem nome',
        ingredients: remainingIngredients,
        instructions: translatedSteps,
        description: '',
        garnish: garnish,
        method: recipe.method || 'Montado',
        category: (recipe.isAlcoholic === false ? 'Sem Álcool' : 'Alcoólico') as any,
        imageUrl: storedImagePath,
        author: recipe.author || undefined,
        // Só vêm preenchidos quando a página de origem informa; senão o
        // saveRecipe aplica o padrão (5 min, Fácil).
        prepTimeMinutes: recipe.prepTimeMinutes,
        difficulty: recipe.difficulty,
        isFavorite: false,
        createdAt: Date.now(),
      };

      console.log('Full recipe to save:', fullRecipe);

      // Check if recipe already exists by title
      const existingRecipe = recipes.find(r => r.title.toLowerCase() === fullRecipe.title.toLowerCase());
      if (existingRecipe) {
        console.log('Recipe already exists:', existingRecipe.id);
        alert('⚠️ Esta receita já existe no banco de dados!');
        setShowWebScraper(false);
        return;
      }

      const result = await saveRecipe(fullRecipe);
      console.log('Save result:', result);

      console.log('Loading data...');
      const loadedRecipes = await loadData();
      console.log('Data loaded, recipes count:', loadedRecipes?.length || 0);

      setShowWebScraper(false);
    } catch (e) {
      console.error('Error saving recipe:', e);
      alert('❌ Erro ao salvar receita: ' + (e instanceof Error ? e.message : 'Desconhecido'));
    }
  };

  const openPreMadeDetail = (item: BasePreparation, type: 'liquor' | 'syrup') => {
    setSelectedPreMade(item);
    setPreMadeType(type);
    pushView(type === 'liquor' ? 'LIQUOR_DETAIL' : 'SYRUP_DETAIL');
  };
  
  const openCreatePreMade = (type: 'liquor' | 'syrup') => {
    setSelectedPreMade(null);
    setPreMadeType(type);
    pushView('PREMADE_FORM');
  };

  const handleSavePreMade = async (item: BasePreparation) => {
    try {
      const salvo = await (preMadeType === 'liquor' ? saveLiquor : saveSyrup)(item);
      setSelectedPreMade(salvo);
    } catch (error) {
      avisarErro('salvar', error);
      return;
    }
    await loadData();
    popView();
  };

  const handleDeletePreMade = async (id: string, type: 'liquor' | 'syrup') => {
    if (window.confirm("Deseja realmente excluir este preparo?")) {
      setIsLoading(true);
      try {
        const deleteFn = type === 'liquor' ? deleteLiquor : deleteSyrup;
        await deleteFn(id);
        await loadData();
        popView();
      } catch (e) {
        avisarErro('excluir', e);
      } finally {
        setIsLoading(false);
      }
    }
  };

  const handleEditPreMade = (item: BasePreparation, type: 'liquor' | 'syrup') => {
    setSelectedPreMade(item);
    setPreMadeType(type);
    pushView('PREMADE_FORM');
  };

  const avisarErro = (acao: 'salvar' | 'excluir', error: unknown) => {
    console.error(`[App] Erro ao ${acao}:`, error);
    alert(`❌ Erro ao ${acao}: ` + (error instanceof Error ? error.message : 'Desconhecido'));
  };

  // Devolve false quando nao gravou, para o formulario manter o que foi digitado.
  const gravarCadastro = async (acao: 'salvar' | 'excluir', gravar: () => Promise<unknown>): Promise<boolean> => {
    try {
      await gravar();
    } catch (error) {
      avisarErro(acao, error);
      return false;
    }
    await loadData();
    return true;
  };

  const handleSaveIngredient = async (_list: IngredientItem[], item: IngredientItem): Promise<boolean> => {
    const salvou = await gravarCadastro('salvar', () => saveIngredient(item));
    if (salvou) popView();
    return salvou;
  };

  const handleDeleteIngredient = async (id: string) => {
    if (!window.confirm("Deseja realmente excluir este ingrediente?")) return;
    await gravarCadastro('excluir', () => deleteIngredient(id));
  };

  const handleDeleteGlass = async (id: string) => {
    if (!window.confirm("Deseja realmente excluir este copo?")) return;
    await gravarCadastro('excluir', () => deleteGlass(id));
  };

  const handleSaveRecipe = async (recipe: DrinkRecipe) => {
    try {
      // If editing existing recipe, preserve the original UUID
      const recipeToSave = selectedRecipe?.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(selectedRecipe.id)
        ? { ...recipe, id: selectedRecipe.id }
        : recipe;

      console.log('[App] handleSaveRecipe called:', {
        originalId: selectedRecipe?.id,
        formId: recipe.id,
        finalId: recipeToSave.id,
        title: recipeToSave.title,
        isUpdate: !!selectedRecipe?.id
      });

      const result = await saveRecipe(recipeToSave);
      if (result) {
        // Use the freshly loaded (properly mapped) recipe instead of the raw
        // Supabase row from saveRecipe(), whose column names (e.g. "imageurl")
        // don't match the frontend's DrinkRecipe shape (e.g. "imageUrl") and
        // would otherwise make the image disappear until the next reload.
        const freshRecipes = await loadData();
        const freshRecipe = freshRecipes.find(r => r.id === String(result.id));
        setSelectedRecipe(freshRecipe || recipeToSave);
        popView();
      }
    } catch (error) {
      console.error('[App] Error saving recipe:', error);
      alert('❌ Erro ao salvar receita: ' + (error instanceof Error ? error.message : 'Desconhecido'));
    }
  };

  const handleIngredientClick = (name: string) => {
    const ing = ingredients.find(i => i.name === name);
    if (ing) {
      setSelectedIngredient(ing);
      pushView('INGREDIENT_DETAIL');
    } else {
      setSearchQuery(name);
      setViewState('LIST');
      setViewHistory([]);
    }
  };

  const handleDeleteRecipe = async (id: string) => {
    const previousRecipes = [...recipes];
    setRecipes(prev => prev.filter(r => r.id !== id));
    popView();
    setSelectedRecipe(null);
    await deleteRecipe(id).catch(() => setRecipes(previousRecipes));
  };

  // Favoritos ficam na tabela `favorites`, por usuario. Antes o clique
  // chamava saveRecipe(), que grava na tabela `recipes` — alem de nao ter
  // onde guardar o favorito (a tabela nao tem essa coluna), hoje a escrita
  // ali e exclusiva do admin, entao um visitante receberia erro.
  const handleToggleFavorite = async (id: string) => {
    if (!isLogado) {
      pedirLogin(t('auth.login_reason_favorite'));
      return;
    }

    const eraFavorito = favoritos.has(id);

    // Atualiza a tela antes da ida ao banco; se falhar, volta atras.
    setFavoritos(prev => {
      const novo = new Set(prev);
      if (eraFavorito) novo.delete(id); else novo.add(id);
      return novo;
    });

    try {
      if (eraFavorito) await removerFavorito(id);
      else await adicionarFavorito(id);
    } catch (err) {
      console.error('Erro ao salvar favorito:', err);
      setFavoritos(prev => {
        const novo = new Set(prev);
        if (eraFavorito) novo.add(id); else novo.delete(id);
        return novo;
      });
      alert('Nao foi possivel salvar o favorito. Tente de novo.');
    }
  };

  // "Você também pode gostar" no fim da receita aberta.
  const receitasRelacionadas = useMemo(
    () => selectedRecipe
      ? relatedRecipes(selectedRecipe, recipes).map(r => ({ ...r, isFavorite: favoritos.has(r.id) }))
      : [],
    [selectedRecipe, recipes, favoritos],
  );

  const openDetail = (recipe: DrinkRecipe) => { setSelectedRecipe(recipe); pushView('DETAIL'); };
  const openCollection = (slug: string) => { setSelectedCollection(slug); pushView('COLLECTION'); };
  const irParaHome = () => { setViewState('LIST'); setViewHistory([]); setSearchQuery(''); setActiveCategory('Todos'); window.scrollTo({ top: 0, behavior: 'instant' }); };
  const openEdit = (recipe: DrinkRecipe) => { setSelectedRecipe(recipe); pushView('FORM'); };
  const openCreate = () => { setSelectedRecipe(null); pushView('FORM'); };

  const handleLogout = async () => { await sair(); setIsMaster(false); setEmailLogado(null); setFavoritos(new Set()); setShowFavoritesOnly(false); setViewState('LIST'); setViewHistory([]); setIsMobileMenuOpen(false); };

  const abrirLogin = () => { setMotivoLogin(undefined); setShowLoginModal(true); };

  // Abre o login explicando por que ele apareceu. Sem o motivo a pessoa so ve
  // um formulario surgir depois de clicar em outra coisa.
  const pedirLogin = (motivo: string) => { setMotivoLogin(motivo); setShowLoginModal(true); };

  // O filtro de favoritos sem conta mostraria uma lista vazia sem explicacao:
  // ninguem tem favoritos antes de entrar. Melhor oferecer o login.
  const alternarFiltroFavoritos = () => {
    if (!isLogado) {
      pedirLogin(t('auth.login_reason_favorites_filter'));
      return;
    }
    setShowFavoritesOnly(!showFavoritesOnly);
    setVisibleItems(6);
  };
  
  const handleLogoClick = () => {
    setViewState('LIST');
    setViewHistory([]);
    setSearchQuery('');
    setActiveCategory('Todos');
    setShowFavoritesOnly(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setIsMobileMenuOpen(false);
  };

  // `isFavorite` vem sempre false do banco (a tabela `recipes` nao guarda isso);
  // quem sabe o que e favorito e o conjunto carregado da tabela `favorites`.
  const recipesComFavoritos = useMemo(
    () => recipes.map(r => ({ ...r, isFavorite: favoritos.has(r.id) })),
    [recipes, favoritos]
  );

  // Colecoes (data/colecoes.ts): a aberta em /colecoes/<slug> e a da faixa da home.
  const slugDaReceita = (r: DrinkRecipe) => recipeSlugs.byId.get(String(r.id));
  const receitasColecaoAberta = useMemo(() => {
    const c = colecaoPorSlug(selectedCollection ?? undefined);
    return c ? receitasDaColecao(c, recipesComFavoritos, slugDaReceita) : [];
  }, [selectedCollection, recipesComFavoritos, recipeSlugs]);
  const colecaoDestaque = colecaoPorSlug(COLECAO_DESTAQUE_HOME ?? undefined);
  const receitasFaixaHome = useMemo(
    () => colecaoDestaque ? receitasDaColecao(colecaoDestaque, recipesComFavoritos, slugDaReceita).slice(0, CARDS_NA_FAIXA) : [],
    [colecaoDestaque, recipesComFavoritos, recipeSlugs],
  );

  const filteredRecipes = useMemo(() => {
    return recipesComFavoritos.filter(recipe => {
      const query = searchQuery.toLowerCase();
      const title = recipe.title?.toLowerCase() || '';
      const matchesSearch = title.includes(query) || (recipe.ingredients && recipe.ingredients.some(ing => ing.name.toLowerCase().includes(query)));
      const matchesCategory = activeCategory === 'Todos' || recipe.category === activeCategory;
      const matchesFavorite = !showFavoritesOnly || recipe.isFavorite;
      return matchesSearch && matchesCategory && matchesFavorite;
    });
  }, [recipesComFavoritos, searchQuery, activeCategory, showFavoritesOnly]);

  const filteredLiqueurs = useMemo(() => {
    return liqueurs.filter(l => l.title.toLowerCase().includes(searchQuery.toLowerCase()) || l.description.toLowerCase().includes(searchQuery.toLowerCase()));
  }, [liqueurs, searchQuery]);

  const filteredSyrups = useMemo(() => {
    return syrups.filter(s => s.title.toLowerCase().includes(searchQuery.toLowerCase()) || s.description.toLowerCase().includes(searchQuery.toLowerCase()));
  }, [syrups, searchQuery]);

  const logoSrc = getOptimizedImageUrl(LOGO_URL);
  const backgroundSrc = getOptimizedImageUrl(BACKGROUND_IMAGE_URL);

  const NavContent = ({ mobile = false }: { mobile?: boolean }) => (
    <>
      <button onClick={() => { setViewState('LIST'); setViewHistory([]); setSearchQuery(''); setVisibleItems(6); if(mobile) setIsMobileMenuOpen(false); }} className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${viewState === 'LIST' ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-brand-50'} ${mobile ? 'w-full text-left' : ''}`}>{t('common.drinks')}</button>
      <button onClick={() => { setViewState('LIQUORS_LIST'); setViewHistory([]); setSearchQuery(''); setVisibleLiqueurs(6); if(mobile) setIsMobileMenuOpen(false); }} className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${viewState === 'LIQUORS_LIST' ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-brand-50'} ${mobile ? 'w-full text-left' : ''}`}>{t('common.liqueurs')}</button>
      <button onClick={() => { setViewState('SYRUPS_LIST'); setViewHistory([]); setSearchQuery(''); setVisibleSyrups(6); if(mobile) setIsMobileMenuOpen(false); }} className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${viewState === 'SYRUPS_LIST' ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-brand-50'} ${mobile ? 'w-full text-left' : ''}`}>{t('common.syrups')}</button>
      <button onClick={() => { setViewState('INGREDIENT_EXPLORER'); setViewHistory([]); setSearchQuery(''); if(mobile) setIsMobileMenuOpen(false); }} className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${viewState === 'INGREDIENT_EXPLORER' ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-brand-50'} ${mobile ? 'w-full text-left' : ''}`}>{t('common.ingredients')}</button>
      <button onClick={() => { setViewState('GLASS_GUIDE'); setViewHistory([]); setSearchQuery(''); if(mobile) setIsMobileMenuOpen(false); }} className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${viewState === 'GLASS_GUIDE' ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-brand-50'} ${mobile ? 'w-full text-left' : ''}`}>{t('common.glasses')}</button>
    </>
  );

  const LanguageSwitcher = () => (
    <div className="relative">
      {/* Mobile: Dropdown */}
      <div className="md:hidden">
        <button 
          onClick={() => setIsLangMenuOpen(!isLangMenuOpen)} 
          className="flex items-center gap-1 bg-slate-100 px-2 py-1.5 rounded-lg text-[10px] font-bold text-slate-600 hover:bg-slate-200 transition-colors"
        >
          <Languages size={14} />
          <span className="uppercase">{i18n.language.substring(0, 2)}</span>
          <ChevronDown size={12} className={`transition-transform ${isLangMenuOpen ? 'rotate-180' : ''}`} />
        </button>
        {isLangMenuOpen && (
          <div className="absolute top-full right-0 mt-2 bg-white border border-slate-200 shadow-xl rounded-xl flex flex-col overflow-hidden z-50 min-w-[80px]">
            {['pt', 'en', 'es', 'fr', 'de'].map(lang => (
              <button 
                key={lang}
                onClick={() => { i18n.changeLanguage(lang); setIsLangMenuOpen(false); }}
                className={`px-3 py-2 text-xs font-bold text-left transition-colors ${i18n.language.startsWith(lang) ? 'text-brand-700 bg-brand-50' : 'text-slate-600 hover:bg-slate-50'}`}
              >
                {lang.toUpperCase()}
              </button>
            ))}
          </div>
        )}
      </div>
      
      {/* Desktop: Inline */}
      <div className="hidden md:flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
        {['pt', 'en', 'es', 'fr', 'de'].map(lang => (
          <button 
            key={lang}
            onClick={() => i18n.changeLanguage(lang)}
            className={`px-2 py-1 text-[10px] font-bold rounded-lg transition-all ${i18n.language.startsWith(lang) ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
          >
            {lang.toUpperCase()}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col font-sans text-slate-800 relative bg-[#fafaf9]">
      {backgroundSrc && (
        <div className="fixed inset-0 z-0" style={{ backgroundImage: `url(${backgroundSrc})`, backgroundSize: 'cover', backgroundPosition: 'center', backgroundAttachment: 'fixed' }}>
          <div className="absolute inset-0 bg-white/85 backdrop-blur-[2px]"></div>
        </div>
      )}

      <div className="relative z-10 flex flex-col min-h-screen">
        <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-sm">
          <div className="container mx-auto px-4 h-16 flex items-center justify-between">
            <button 
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)} 
              className="md:hidden p-2 text-slate-600 hover:bg-brand-50 rounded-lg transition-colors"
            >
              {isMobileMenuOpen ? <X size={24} /> : <MenuIcon size={24} />}
            </button>

            <div className="flex items-center gap-3 cursor-pointer group" onClick={handleLogoClick}>
              <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center overflow-hidden">
                {!logoError ? (
                  <img 
                    src={logoSrc} 
                    alt="Logo MyFirstCocktail" 
                    className="w-full h-full object-contain"
                    onError={() => setLogoError(true)}
                  />
                ) : (
                  <div className="w-full h-full bg-brand-600 flex items-center justify-center">
                    <Martini className="text-white" size={24} />
                  </div>
                )}
              </div>
              <div className="flex flex-col -space-y-0">
                <h1 className="text-base sm:text-lg font-bold text-slate-800 leading-none">MyFirstCocktail</h1>
                <span className="text-[9px] sm:text-[10px] text-brand-500 font-medium">{t('common.logo_subtitle')}</span>
              </div>
            </div>
            
            <nav className="hidden md:flex items-center gap-2">
              <NavContent />
            </nav>

            <div className="flex items-center gap-2">
			  {/* INÍCIO DA ALTERAÇÃO: Botão de ordenar receitas movido para fora do painel administrativo */}
              <button 
                onClick={toggleRecipeSort}
                className="hidden sm:flex bg-white border border-slate-200 text-slate-600 px-3 py-2 rounded-xl font-bold items-center gap-2 shadow-sm hover:bg-slate-50 transition-all text-sm"
                title={`${rotuloOrdem[recipeSortOrder]} — ${t('common.sort_cycle')}`}
              >
                <IconeOrdem size={16} />
              </button>
              {/* FIM DA ALTERAÇÃO */}
              <LanguageSwitcher />
              {isMaster && (
                <div className="flex items-center gap-2">
                  {/* Dropdown de Importação */}
                  <div className="relative">
                    <button 
                      onClick={() => setIsImportMenuOpen(!isImportMenuOpen)}
                      className="hidden sm:flex bg-white border border-slate-200 text-slate-600 px-4 py-2 rounded-xl font-bold items-center gap-2 shadow-sm hover:bg-slate-50 transition-all text-sm"
                    >
                      <FileText size={16} /> {t('common.import')} <ChevronDown size={14} className={`transition-transform ${isImportMenuOpen ? 'rotate-180' : ''}`} />
                    </button>
                    
                    {isImportMenuOpen && (
                      <div className="absolute top-full right-0 mt-2 w-48 bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden py-2 animate-fadeIn">
                        <button onClick={() => { setShowWebScraper(true); setIsImportMenuOpen(false); }} className="w-full text-left px-4 py-3 text-sm font-bold text-slate-700 hover:bg-brand-50 flex items-center gap-3"><Compass size={14} className="text-green-500" /> 🌐 Web Scraping</button>
                        <button onClick={() => { setImportModalType('recipes'); setIsImportMenuOpen(false); }} className="w-full text-left px-4 py-3 text-sm font-bold text-slate-700 hover:bg-brand-50 flex items-center gap-3"><Martini size={14} className="text-brand-500" /> {t('common.drinks')} (.json)</button>
                        <button onClick={() => { setImportModalType('liqueurs'); setIsImportMenuOpen(false); }} className="w-full text-left px-4 py-3 text-sm font-bold text-slate-700 hover:bg-brand-50 flex items-center gap-3"><FlaskConical size={14} className="text-amber-500" /> {t('common.liqueurs')} (.json)</button>
                        <button onClick={() => { setImportModalType('syrups'); setIsImportMenuOpen(false); }} className="w-full text-left px-4 py-3 text-sm font-bold text-slate-700 hover:bg-brand-50 flex items-center gap-3"><Droplets size={14} className="text-blue-500" /> {t('common.syrups')} (.json)</button>
                      </div>
                    )}
                  </div>

                  <button
                    onClick={() => pushView('SPONSORS')}
                    className="hidden sm:flex bg-white border border-slate-200 text-slate-600 px-3 py-2 rounded-xl font-bold items-center gap-2 shadow-sm hover:bg-slate-50 transition-all text-sm"
                    title={t('sponsors.manage_title')}
                  >
                    <Handshake size={16} />
                  </button>

                  <button onClick={openCreate} className="hidden sm:flex bg-brand-600 text-white px-4 py-2 rounded-xl font-bold items-center gap-2 shadow-lg hover:scale-105 transition-all text-sm"><Plus size={16} /> {t('common.new')}</button>
                </div>
              )}
              <AccountMenu email={emailLogado} isMaster={isMaster} onEntrar={abrirLogin} onSair={handleLogout} onTrocarSenha={() => setAlterandoSenha(true)} />
            </div>
          </div>
        </header>

        {isMobileMenuOpen && (
          <div className="md:hidden fixed inset-0 z-30 bg-white pt-20 px-4 animate-fadeIn">
            <nav className="flex flex-col gap-2">
              <NavContent mobile={true} />
			  
			  {/* INÍCIO DA ALTERAÇÃO: Botão de ordenar receitas no mobile destacado com cores da marca e fonte maior */}
              <button 
                onClick={() => { toggleRecipeSort(); setIsMobileMenuOpen(false); }} 
                className="mt-6 bg-brand-100 border-2 border-brand-500 text-brand-700 px-4 py-4 rounded-xl font-black text-lg flex items-center justify-center gap-3 shadow-lg hover:shadow-xl active:scale-95 transition-all"
              >
                <IconeOrdem size={24} />
                {rotuloOrdem[recipeSortOrder].toUpperCase()}
              </button>
              {/* FIM DA ALTERAÇÃO */}
			  
              {isMaster && (
                <>
                  <button
                    onClick={() => { pushView('SPONSORS'); setIsMobileMenuOpen(false); }}
                    className="mt-4 bg-slate-100 text-slate-700 px-4 py-3 rounded-xl font-bold flex items-center justify-center gap-2"
                  >
                    <Handshake size={18} /> {t('common.sponsors_manage')}
                  </button>
                  <button 
                    onClick={() => { setImportModalType('recipes'); setIsMobileMenuOpen(false); }} 
                    className="mt-2 bg-slate-100 text-slate-700 px-4 py-3 rounded-xl font-bold flex items-center justify-center gap-2"
                  >
                    <FileText size={18} /> {t('common.import')} {t('common.drinks')}
                  </button>
                  <button 
                    onClick={() => { openCreate(); setIsMobileMenuOpen(false); }} 
                    className="mt-2 bg-brand-600 text-white px-4 py-3 rounded-xl font-bold flex items-center justify-center gap-2 shadow-lg"
                  >
                    <Plus size={18} /> {t('common.new')} {t('common.drinks')}
                  </button>
                </>
              )}
            </nav>
          </div>
        )}

        <main className="container mx-auto px-4 pt-8 flex-grow pb-10">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-24"><Loader2 className="animate-spin text-brand-600 mb-4" size={48} /><p className="text-slate-500 font-medium">{t('common.loading')}</p></div>
          ) : (
            <div className="animate-fadeIn">
              {viewState === 'LIST' && (
                <div className="space-y-8">
                  <div className="relative overflow-hidden text-center py-10 px-8 bg-white/70 backdrop-blur-2xl rounded-3xl border border-white shadow-2xl max-w-4xl mx-auto mb-6 group">
                      <div className="relative z-10">
                        <h2 className="text-3xl md:text-5xl font-serif font-bold text-slate-800 mb-6 drop-shadow-sm leading-tight">
                          <Trans i18nKey="common.welcome_title">
                            Descubra, Misture e <span className="text-brand-700 italic">Surpreenda</span>
                          </Trans>
                        </h2>
                        <p className="text-slate-700 text-lg md:text-xl leading-relaxed font-light max-w-3xl mx-auto">
                          <Trans i18nKey="common.welcome_subtitle">
                            As melhores receitas para transformar qualquer <span className="font-semibold text-brand-800">bartender caseiro</span> em um verdadeiro <span className="font-serif italic text-2xl text-brand-600">mestre dos drinks</span>.
                          </Trans>
                        </p>
                      </div>
                  </div>
                  <div className="relative max-w-2xl mx-auto w-full">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-brand-700/60" size={20} />
                    <input type="text" placeholder={t('common.search_placeholder')} value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full bg-white border-2 border-brand-100 rounded-2xl pl-12 pr-4 py-4 outline-none focus:ring-4 focus:ring-brand-500/10 transition-all shadow-sm" />
                  </div>

                  <div className="flex flex-wrap justify-center gap-2 max-w-4xl mx-auto">
                    {/* "Popular" saiu dos filtros a pedido do dono do site (2026-12-17); a
                        categoria continua existindo nas receitas e no formulario. */}
                    {CATEGORIES.filter(cat => cat !== 'Popular').map((cat) => (
                      <button
                        key={cat}
                        onClick={() => {
                          setActiveCategory(cat);
                          setVisibleItems(6);
                        }}
                        className={`px-4 py-2 rounded-xl text-sm font-bold transition-all shadow-sm border ${
                          activeCategory === cat
                            ? 'bg-brand-600 text-white border-brand-600'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-brand-300 hover:bg-brand-50'
                        }`}
                      >
                        {t(`recipe.categories.${cat}`)}
                      </button>
                    ))}
                    <button
                      onClick={alternarFiltroFavoritos}
                      className={`px-4 py-2 rounded-xl text-sm font-bold transition-all shadow-sm border flex items-center gap-2 ${
                        showFavoritesOnly
                          ? 'bg-red-500 text-white border-red-500'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-red-300 hover:bg-red-50'
                      }`}
                    >
                      <Heart size={14} className={showFavoritesOnly ? 'fill-white' : ''} />
                      {t('common.favorites')}
                    </button>
                  </div>

                  {/* Faixa da colecao em destaque (data/colecoes.ts). Some durante
                      busca, filtro de categoria ou favoritos, para nao empurrar
                      o resultado para baixo. */}
                  {colecaoDestaque && !searchQuery.trim() && activeCategory === 'Todos' && !showFavoritesOnly && (
                    <CollectionBanner colecao={colecaoDestaque} receitas={receitasFaixaHome} onOpenCollection={openCollection} onOpenRecipe={openDetail} onToggleFavorite={handleToggleFavorite} />
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {filteredRecipes.slice(0, visibleItems).map(r => <RecipeCard key={r.id} recipe={r} onToggleFavorite={handleToggleFavorite} onClick={openDetail} />)}
                  </div>
                  {visibleItems < filteredRecipes.length && (
                    <div className="flex justify-center mt-4">
                      <button onClick={() => setVisibleItems(prev => prev + 12)} className="px-8 py-3 bg-white border border-slate-200 text-brand-700 rounded-full font-bold shadow-lg hover:bg-brand-50 transition-all">{t('common.see_more')}</button>
                    </div>
                  )}

                  {/* Convite para o canal do YouTube, abaixo da grade de receitas. */}
                  <YouTubeInvite />

                  {/* Newsletter "1 drink novo por semana" (so a captacao de e-mails). */}
                  <NewsletterSignup variante="home" origem="home" />

                  <div className={`mt-16 py-10 border-y border-brand-100/30 overflow-hidden ${sponsors.some(sp => sp.visible !== false) ? '' : 'hidden'}`}>
                    <div className="flex flex-col items-center mb-6">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em] mb-2">{t('common.sponsors_title')}</span>
                    </div>
                    <div className="relative flex overflow-x-auto no-scrollbar gap-12 items-center justify-start px-12 py-4 [&>*:first-child]:ml-auto [&>*:last-child]:mr-auto">
                       {sponsors.filter(s => s.visible !== false).map(sponsor => (
                         <a 
                           key={sponsor.id} 
                           href={sponsor.link} 
                           target="_blank" 
                           rel="noopener noreferrer"
                           className="flex-shrink-0 grayscale hover:grayscale-0 opacity-40 hover:opacity-100 transition-all duration-500 transform hover:scale-110"
                           title={sponsor.name}
                         >
                           <img 
                             src={sponsor.logo} 
                             alt={sponsor.name} 
                             className="h-10 md:h-12 w-auto object-contain"
                             // Logo antigo (.png) que hoje existe como .webp; se nem assim
                             // carregar, some o item em vez de mostrar imagem quebrada.
                             onError={(e) => {
                               const el = e.currentTarget;
                               if (/.png$/i.test(el.src) && !el.dataset.tentou) { el.dataset.tentou = '1'; el.src = el.src.replace(/.png$/i, '.webp'); }
                               else if (el.parentElement) el.parentElement.style.display = 'none';
                             }}
                           />
                         </a>
                       ))}
                    </div>
                  </div>
                </div>
              )}

              {viewState === 'LIQUORS_LIST' && (
                <div className="space-y-12">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 border-b border-slate-200 pb-8">
                    <div className="flex items-center gap-4">
                      <button 
                        onClick={popView}
                        className="p-2 bg-white rounded-lg text-slate-600 hover:text-brand-600 hover:bg-brand-50 transition-colors shadow-md border border-slate-200"
                      >
                        <ArrowLeft size={20} />
                      </button>
                      <div className="space-y-2">
                        <h2 className="text-3xl font-serif font-bold text-slate-800">{t('premade.liqueurs_title')}</h2>
                        <p className="text-slate-500 text-sm font-medium">{t('premade.liqueurs_subtitle')}</p>
                      </div>
                    </div>
                    {isMaster && (
                      <button 
                        onClick={() => openCreatePreMade('liquor')}
                        className="bg-brand-600 hover:bg-brand-700 text-white px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 shadow-lg shadow-brand-500/20 transition-all hover:scale-105 active:scale-95 shrink-0"
                      >
                        <Plus size={18} /> {t('premade.new_liquor')}
                      </button>
                    )}
                  </div>
                  
                  <div className="relative max-w-2xl mx-auto w-full">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-brand-700/60" size={20} />
                    <input type="text" placeholder={t('premade.search_liqueurs')} value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full bg-white border-2 border-brand-100 rounded-2xl pl-12 pr-4 py-4 outline-none focus:ring-4 focus:ring-brand-500/10 transition-all shadow-sm" />
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {filteredLiqueurs.slice(0, visibleLiqueurs).map(l => <PreMadeCard key={l.id} item={l} type="liquor" onClick={() => openPreMadeDetail(l, 'liquor')} />)}
                  </div>
                  {visibleLiqueurs < filteredLiqueurs.length && (
                    <div className="flex justify-center mt-4">
                      <button onClick={() => setVisibleLiqueurs(prev => prev + 12)} className="px-8 py-3 bg-white border border-amber-200 text-amber-600 rounded-full font-bold shadow-lg hover:bg-amber-50 transition-all">{t('premade.see_more_liqueurs')}</button>
                    </div>
                  )}
                </div>
              )}

              {viewState === 'SYRUPS_LIST' && (
                <div className="space-y-12">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 border-b border-slate-200 pb-8">
                    <div className="flex items-center gap-4">
                      <button 
                        onClick={popView}
                        className="p-2 bg-white rounded-lg text-slate-600 hover:text-brand-600 hover:bg-brand-50 transition-colors shadow-md border border-slate-200"
                      >
                        <ArrowLeft size={20} />
                      </button>
                      <div className="space-y-2">
                        <h2 className="text-3xl font-serif font-bold text-slate-800">{t('premade.syrups_title')}</h2>
                        <p className="text-slate-500 text-sm font-medium">{t('premade.syrups_subtitle')}</p>
                      </div>
                    </div>
                    {isMaster && (
                      <button 
                        onClick={() => openCreatePreMade('syrup')}
                        className="bg-brand-600 hover:bg-brand-700 text-white px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 shadow-lg shadow-brand-500/20 transition-all hover:scale-105 active:scale-95 shrink-0"
                      >
                        <Plus size={18} /> {t('premade.new_syrup')}
                      </button>
                    )}
                  </div>

                  <div className="relative max-w-2xl mx-auto w-full">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-brand-700/60" size={20} />
                    <input type="text" placeholder={t('premade.search_syrups')} value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full bg-white border-2 border-brand-100 rounded-2xl pl-12 pr-4 py-4 outline-none focus:ring-4 focus:ring-brand-500/10 transition-all shadow-sm" />
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {filteredSyrups.slice(0, visibleSyrups).map(s => <PreMadeCard key={s.id} item={s} type="syrup" onClick={() => openPreMadeDetail(s, 'syrup')} />)}
                  </div>
                  {visibleSyrups < filteredSyrups.length && (
                    <div className="flex justify-center mt-4">
                      <button onClick={() => setVisibleSyrups(prev => prev + 12)} className="px-8 py-3 bg-white border border-blue-200 text-blue-600 rounded-full font-bold shadow-lg hover:bg-blue-50 transition-all">{t('premade.see_more_syrups')}</button>
                    </div>
                  )}
                </div>
              )}

              {viewState === 'INGREDIENT_EXPLORER' && (
                <IngredientExplorer 
                  ingredients={ingredients} 
                  onIngredientClick={handleIngredientClick} 
                  onBack={popView} 
                  isMaster={isMaster}
                  onAddNew={() => pushView('INGREDIENTS')}
                  initialSelectedIngredients={selectedMultiIngredients}
                  onShowMultiIngredientRecipes={(selected) => {
                    setSelectedMultiIngredients(selected);
                    pushView('MULTI_INGREDIENT_RECIPES');
                  }}
                />
              )}
              {viewState === 'MULTI_INGREDIENT_RECIPES' && (
                <MultiIngredientRecipes
                  recipes={recipes}
                  selectedIngredients={selectedMultiIngredients}
                  onBack={popView}
                  onRecipeClick={openDetail}
                  onToggleFavorite={handleToggleFavorite}
                  isMaster={isMaster}
                />
              )}
              {viewState === 'INGREDIENT_DETAIL' && selectedIngredient && <IngredientDetailView ingredient={selectedIngredient} relatedRecipes={recipesComFavoritos.filter(r => r.ingredients.some(i => i.name === selectedIngredient.name))} onBack={popView} onEdit={(id) => { setEditingIngredientId(id); pushView('INGREDIENTS'); }} onRecipeClick={openDetail} onToggleFavorite={handleToggleFavorite} isMaster={isMaster} />}
              {viewState === 'COLLECTION' && <CollectionView colecao={colecaoPorSlug(selectedCollection ?? undefined)} receitas={receitasColecaoAberta} onBack={viewHistory.length > 0 ? popView : irParaHome} onOpenCollection={openCollection} onOpenRecipe={openDetail} onToggleFavorite={handleToggleFavorite} />}
              {viewState === 'DETAIL' && selectedRecipe && <RecipeDetail recipe={{ ...selectedRecipe, isFavorite: favoritos.has(selectedRecipe.id) }} onBack={popView} onEdit={openEdit} onDelete={handleDeleteRecipe} isMaster={isMaster} relatedRecipes={receitasRelacionadas} onOpenRecipe={openDetail} onToggleFavorite={handleToggleFavorite} />}
              {viewState === 'LIQUOR_DETAIL' && selectedPreMade && <PreMadeDetail item={selectedPreMade} type="liquor" onBack={popView} isMaster={isMaster} onEdit={() => handleEditPreMade(selectedPreMade, 'liquor')} onDelete={() => handleDeletePreMade(selectedPreMade.id, 'liquor')} />}
              {viewState === 'SYRUP_DETAIL' && selectedPreMade && <PreMadeDetail item={selectedPreMade} type="syrup" onBack={popView} isMaster={isMaster} onEdit={() => handleEditPreMade(selectedPreMade, 'syrup')} onDelete={() => handleDeletePreMade(selectedPreMade.id, 'syrup')} />}
              {viewState === 'SPONSORS' && isMaster && <SponsorManager sponsors={sponsors} onSave={async (list) => { const saved = await saveSponsors(list); setSponsors(saved.length > 0 ? saved : FALLBACK_SPONSORS); }} onBack={popView} />}
              {viewState === 'NEWSLETTER_CANCEL' && <NewsletterCancel onVoltar={irParaHome} />}
              {viewState === 'GLASS_GUIDE' && <GlassGuide glasses={glasses} onBack={popView} onSave={(g) => gravarCadastro('salvar', () => saveGlass(g))} onDelete={handleDeleteGlass} isMaster={isMaster} />}
              {viewState === 'FORM' && <RecipeForm initialData={selectedRecipe || undefined} onSave={handleSaveRecipe} onCancel={popView} availableIngredients={ingredients} />}
              {viewState === 'PREMADE_FORM' && <PreMadeForm initialData={selectedPreMade || undefined} type={preMadeType} onSave={handleSavePreMade} onCancel={popView} />}
              {viewState === 'INGREDIENTS' && <IngredientManager ingredients={ingredients} categories={categories} onSave={handleSaveIngredient} onDelete={handleDeleteIngredient} onUpdateCategories={(cats) => gravarCadastro('salvar', () => saveIngredientCategories(cats))} onDeleteCategory={(id) => gravarCadastro('excluir', () => deleteIngredientCategory(id))} onBack={popView} initialEditingId={editingIngredientId} />}

              {importModalType && (
                <RecipeImportModal
                  type={importModalType}
                  onImport={handleImportData}
                  onClose={() => setImportModalType(null)}
                />
              )}

              <WebScraperModal
                isOpen={showWebScraper}
                onClose={() => setShowWebScraper(false)}
                onRecipeScraped={handleRecipeScraped}
              />

              <div className="mt-20 mb-8 text-center border-t border-brand-100/50 pt-16 relative">
                 <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-transparent text-brand-500"><Sparkles size={40} /></div>
                 <h3 className="text-3xl md:text-5xl font-serif font-bold text-slate-800 leading-tight">{t('common.modern_mixology')}</h3>
                 <p className="mt-3 text-lg md:text-2xl text-slate-600 font-light">
                   <Trans i18nKey="common.modern_mixology_subtitle">
                     para <span className="text-brand-700 font-medium italic">criar</span>, <span className="text-brand-700 font-medium italic">experimentar</span> e <span className="text-brand-700 font-medium italic">impressionar</span> em casa.
                   </Trans>
                 </p>
              </div>
            </div>
          )}
        </main>

        <footer className="border-t border-brand-100 bg-white py-8 mt-auto text-slate-600">
          <div className="container mx-auto px-4 text-center">
            {/* Na tela inicial o bloco grande ja aparece acima; no rodape fica a versao compacta. */}
            {!(viewState === 'LIST' && !searchQuery.trim() && activeCategory === 'Todos' && !showFavoritesOnly) && viewState !== 'NEWSLETTER_CANCEL' && (
              <NewsletterSignup variante="rodape" origem={viewState === 'DETAIL' ? 'receita' : 'rodape'} />
            )}
            <SocialFooterLinks />
            <p className="font-bold mb-1 text-brand-700 text-lg">MyFirstCocktail</p>
            <p className="text-slate-400 text-sm">© {new Date().getFullYear()} - {t('common.footer_made_with')}</p>
          </div>
        </footer>

        <button ref={scrollTopRef} onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className={`fixed bottom-24 right-8 z-40 p-3 rounded-full bg-brand-600 text-white shadow-lg transition-all ${!showScrollTop ? 'opacity-0 translate-y-10 pointer-events-none' : scrollTopSobreCard ? 'opacity-0 pointer-events-none' : 'opacity-100 translate-y-0'}`}><ArrowUp size={24} /></button>
        {/* Chatbot: sugere receitas do site com o que o visitante tem em casa. */}
        <ChatBot recipes={recipes} onRecipeClick={openDetail} />
      </div>
      {/* Quem e admin e quem e visitante sai da propria sessao, via aoMudarSessao. */}
      {showLoginModal && <LoginModal motivo={motivoLogin} onLogin={() => setShowLoginModal(false)} onClose={() => { setShowLoginModal(false); setMotivoLogin(undefined); }} />}

      {/* Quem volta pelo link do e-mail de recuperacao cai aqui antes de tudo:
          o modal cobre a tela ate a senha nova ser gravada. */}
      {/* A confirmacao de sucesso e mostrada pelo proprio modal, no estilo do
          site — antes era um alert() do navegador. */}
      {trocandoSenha && <NovaSenhaModal onPronto={() => setTrocandoSenha(false)} />}

      {/* Troca de senha pedida no menu da conta, com a pessoa ja logada. */}
      {alterandoSenha && (
        <TrocarSenhaModal
          onClose={() => setAlterandoSenha(false)}
          onPronto={() => setAlterandoSenha(false)}
        />
      )}
    </div>
  );
}
