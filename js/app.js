// =============================================================================
// SENG Demandas — Shell da aplicação e roteador (hash-based, compatível Pages)
// =============================================================================
import { el, toast } from './ui.js';
import { APP } from './config.js';
import { navegacaoPara, itemAtivo, icone, ICONES } from './navegacao.js';
import { initStore, store } from './store.js';
import { EMBLEMA } from './logos.js';
import { viewInicio } from './views/inicio.js';
import { viewChamadosHub } from './views/chamados-hub.js';
import { viewLogin } from './views/login.js';
import { viewDemanda } from './views/demanda.js';
import { viewProfissionais } from './views/profissionais.js';
import { viewAgenda } from './views/agenda.js';
import { viewAdmin } from './views/admin.js';
import { viewConta } from './views/conta.js';
import { viewAjuda } from './views/ajuda.js';

import { viewChamadoNovo } from './views/chamado-novo.js';
import { viewChamado } from './views/chamado.js';
import { viewManutAtivos } from './views/manut-ativos.js';
import { viewManutModelos } from './views/manut-modelos.js';
import { viewManutEmpresas } from './views/manut-empresas.js';
import { viewManutClasses } from './views/manut-classes.js';
import { viewManutLocais } from './views/manut-locais.js';
import { viewManutFluxos } from './views/manut-fluxos.js';
import { viewManutVerificacoes } from './views/manut-verificacoes.js';
import { viewManutVerificacao } from './views/manut-verificacao.js';
import { viewManutOS } from './views/manut-os.js';
import { viewManutOSDetalhe } from './views/manut-os-detalhe.js';
import { viewManutPainel } from './views/manut-painel.js';

const main = document.getElementById('app');
const header = document.getElementById('cabecalho');
const rodape = document.getElementById('rodape');
// Casca (v2.1): coluna lateral + gaveta. Criadas aqui se o index.html em cache
// ainda for o anterior — o app nunca depende da ordem de atualização dos arquivos.
let lateral = document.getElementById('lateral');
if (!lateral) {
  const corpo = el('div', { id: 'corpo' });
  main.before(corpo);
  lateral = el('aside', { id: 'lateral' });
  corpo.append(lateral, main);
}
let gaveta = document.getElementById('gaveta');
if (!gaveta) { gaveta = el('div', { id: 'gaveta', hidden: true }); rodape.before(gaveta); }

// ---- Tema claro/escuro -------------------------------------------------------
function temaAtual() { return document.documentElement.dataset.tema; }
function alternarTema() {
  const novo = temaAtual() === 'escuro' ? 'claro' : 'escuro';
  document.documentElement.dataset.tema = novo;
  localStorage.setItem('seng-tema', novo);
  renderHeader();
}

// ---- Estado da casca ---------------------------------------------------------
// Lateral recolhida: preferência por navegador, como o tema. Gaveta (celular) e
// menu do usuário são estados de sessão — fecham ao navegar e com Esc.
let navRecolhida = localStorage.getItem('seng-nav-recolhida') === '1';
// Grupos do menu recolhidos pelo usuário (por título) — preferência guardada no navegador.
let gruposFechados = new Set();
try { gruposFechados = new Set(JSON.parse(localStorage.getItem('seng-nav-grupos') || '[]')); } catch { gruposFechados = new Set(); }
function alternarGrupo(titulo) {
  if (gruposFechados.has(titulo)) gruposFechados.delete(titulo); else gruposFechados.add(titulo);
  try { localStorage.setItem('seng-nav-grupos', JSON.stringify([...gruposFechados])); } catch { /* sem armazenamento: vale só nesta sessão */ }
  renderCasca();
}
let gavetaAberta = false;
let menuUsuario = false;
const mqLarga = window.matchMedia('(min-width: 1024px)');
const PAPEL_CURTO = { campus: 'Campus', engenharia: 'Engenharia', estagiario: 'Estágio',
  administrativo: 'Apoio', chefe: 'Chefia', codir: 'CODIR', admin: 'Admin' };
const rotaAtual = () => (location.hash || '#/').split('?')[0];

function alternarMenu() {
  if (mqLarga.matches) {
    navRecolhida = !navRecolhida;
    localStorage.setItem('seng-nav-recolhida', navRecolhida ? '1' : '0');
  } else {
    gavetaAberta = !gavetaAberta;
  }
  renderCasca();
  header.querySelector('.btn-menu')?.focus();
}
function fecharGaveta() { if (gavetaAberta) { gavetaAberta = false; renderCasca(); } }
function fecharMenuUsuario() { if (menuUsuario) { menuUsuario = false; renderHeader(); } }

window.addEventListener('hashchange', () => { gavetaAberta = false; menuUsuario = false; });
document.addEventListener('click', fecharMenuUsuario);
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || (!gavetaAberta && !menuUsuario)) return;
  const eraGaveta = gavetaAberta;
  gavetaAberta = false; menuUsuario = false;
  renderCasca();
  header.querySelector(eraGaveta ? '.btn-menu' : '.user-btn')?.focus();
});
mqLarga.addEventListener('change', () => { gavetaAberta = false; renderCasca(); });
gaveta.addEventListener('click', fecharGaveta); // toque fora do painel

function marca(compacta = false) {
  return el('a', { class: `marca${compacta ? ' compacta' : ''}`, href: '#/' },
    el('span', { class: 'marca-selo' },
      el('img', { src: EMBLEMA, alt: compacta ? '' : 'Brasão do Colégio Pedro II', width: 28, height: 23 })),
    el('span', { class: 'marca-texto' },
      el('strong', {}, APP.nome),
      el('span', {}, APP.orgao)));
}

// ---- Cabeçalho -----------------------------------------------------------------
function renderHeader() {
  const s = store();
  const user = s.user;
  const rota = rotaAtual();
  const larga = mqLarga.matches;

  const btnMenu = el('button', {
    class: 'btn-ic btn-menu', type: 'button',
    title: larga ? (navRecolhida ? 'Expandir menu' : 'Recolher menu') : 'Abrir menu de navegação',
    'aria-label': larga ? (navRecolhida ? 'Expandir menu' : 'Recolher menu') : 'Abrir menu de navegação',
    'aria-expanded': String(larga ? !navRecolhida : gavetaAberta),
    'aria-controls': larga ? 'lateral' : 'gaveta',
    onclick: (e) => { e.stopPropagation(); alternarMenu(); },
  }, icone(ICONES.menu));

  const escuro = temaAtual() === 'escuro';
  const btnTema = el('button', {
    class: 'btn-ic', type: 'button', title: escuro ? 'Tema claro' : 'Tema escuro',
    'aria-label': escuro ? 'Mudar para o tema claro' : 'Mudar para o tema escuro', onclick: alternarTema,
  }, icone(escuro ? ICONES.sol : ICONES.lua));

  const naoLidas = (user && typeof s.listNotificacoes === 'function') ? s.listNotificacoes().filter(n => !n.lida).length : 0;
  const sino = user ? el('a', {
    class: `btn-ic notif-sino${naoLidas ? ' tem' : ''}${rota === '#/conta' ? ' ativo' : ''}`,
    href: '#/conta', 'aria-label': naoLidas ? `Notificações no Meu espaço — ${naoLidas} não lida(s)` : 'Notificações (Meu espaço)',
    title: naoLidas ? `Notificações — ${naoLidas} não lida(s)` : 'Notificações',
  }, icone(ICONES.sino), naoLidas ? el('span', { class: 'notif-badge' }, naoLidas > 99 ? '99+' : String(naoLidas)) : null) : null;

  const sair = async () => { menuUsuario = false; await s.logout(); toast('Sessão encerrada.'); location.hash = '#/'; };
  const usuario = user
    ? el('div', { class: 'user-menu' },
        el('button', {
          class: 'user-btn', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': String(menuUsuario),
          title: 'Meu espaço e sessão',
          onclick: (e) => { e.stopPropagation(); menuUsuario = !menuUsuario; renderHeader(); header.querySelector('.user-btn')?.focus(); },
        },
          el('span', { class: 'user-nome' }, user.nome || user.email || ''),
          el('span', { class: 'user-papel' }, PAPEL_CURTO[user.role] || user.role || ''),
          icone(ICONES.seta, null, 'ic ic-sm')),
        menuUsuario ? el('div', { class: 'user-pop', role: 'menu' },
          el('a', { role: 'menuitem', href: '#/conta' }, 'Meu espaço'),
          el('button', { role: 'menuitem', type: 'button', onclick: sair }, 'Sair')) : null)
    : (rota !== '#/login' ? el('a', { class: 'entrar', href: '#/login' }, 'Entrar') : null);

  const partes = [
    el('div', { class: 'header-inner' }, btnMenu, marca(),
      el('div', { class: 'header-acoes' }, btnTema, sino, usuario)),
  ];
  // Homologação/prévia (hosts ...-homolog. ou ...-<nº do PR>. do SWA): o código é
  // de teste, mas o banco é o de PRODUÇÃO — o aviso evita gravações por engano.
  if (/^[a-z-]+-[0-9a-f]+-[a-z0-9]+\./.test(location.hostname)) {
    partes.push(el('div', { class: 'faixa-demo faixa-homolog', role: 'note' },
      'Ambiente de homologação — o que for gravado aqui vai para os dados reais do Portal.'));
  }
  if (s.mode === 'demo') {
    partes.push(el('div', { class: 'faixa-demo', role: 'note' },
      'Modo demonstração — dados fictícios armazenados apenas neste navegador. ',
      el('a', { href: 'https://github.com/' + (window.__REPO || '') + '/blob/main/firebase/SETUP.md', target: '_blank', rel: 'noopener' }, 'Como ativar a produção')));
  }
  header.replaceChildren(...partes);
}

// ---- Navegação lateral (coluna do desktop e gaveta do celular) ------------------
// Dica flutuante da coluna recolhida: `fixed` e posicionada por JS, porque a
// coluna rola (overflow) e recortaria um filho absoluto.
let dica = null;
function mostrarDica(e, texto) {
  if (!dica) { dica = el('span', { id: 'nav-dica', role: 'tooltip' }); document.body.append(dica); }
  const r = e.currentTarget.getBoundingClientRect();
  dica.textContent = texto;
  dica.style.top = (r.top + r.height / 2) + 'px';
  dica.hidden = false;
}
function ocultarDica() { if (dica) dica.hidden = true; }

function construirNav(recolhida, aoNavegar) {
  const s = store();
  const user = s.user;
  const rota = rotaAtual();
  const naoLidas = (user && typeof s.listNotificacoes === 'function') ? s.listNotificacoes().filter(n => !n.lida).length : 0;
  const nav = el('nav', { class: `nav-lateral${recolhida ? ' recolhida' : ''}`, 'aria-label': 'Navegação principal' });
  for (const g of navegacaoPara(user)) {
    if (g.rodape) nav.append(el('div', { class: 'nav-sep-rodape' }));
    // Rótulo do grupo; recolhida, vira um tracinho (mantém o ritmo sem texto cortado).
    // Grupo com título é recolhível (na coluna só de ícones, todos os itens ficam à vista).
    const fechado = !recolhida && !!g.titulo && gruposFechados.has(g.titulo);
    if (g.titulo) {
      if (recolhida) nav.append(el('div', { class: 'nav-traco', title: g.titulo }));
      else {
        const temSelo = fechado && naoLidas && g.itens.some(i => i.selo === 'notif');
        nav.append(el('button', { class: 'nav-titulo', type: 'button', 'aria-expanded': String(!fechado),
          title: fechado ? `Mostrar ${g.titulo}` : `Recolher ${g.titulo}`, onclick: () => alternarGrupo(g.titulo) },
          el('span', {}, g.titulo),
          temSelo ? el('span', { class: 'nav-badge' }, naoLidas > 99 ? '99+' : String(naoLidas)) : null,
          icone(ICONES.seta, null, 'ic nav-seta')));
      }
    }
    for (const i of g.itens) {
      const ativo = itemAtivo(i, rota);
      if (fechado && !ativo) continue;   // grupo fechado: só o item da página atual continua visível
      const selo = (i.selo === 'notif' && naoLidas) ? (naoLidas > 99 ? '99+' : String(naoLidas)) : null;
      nav.append(el('a', {
        href: i.href, class: `nav-item${ativo ? ' ativo' : ''}`,
        'aria-current': ativo ? 'page' : null,
        'aria-label': recolhida ? (selo ? `${i.label} — ${selo} não lida(s)` : i.label) : null,
        onclick: aoNavegar || null,
        ...(recolhida ? {
          onmouseenter: (e) => mostrarDica(e, i.label), onmouseleave: ocultarDica,
          onfocus: (e) => mostrarDica(e, i.label), onblur: ocultarDica,
        } : {}),
      },
        icone(i.d, i.d2),
        recolhida ? null : el('span', { class: 'nav-rotulo' }, i.label),
        selo ? el('span', { class: 'nav-badge' }, selo) : null));
    }
  }
  return nav;
}

function renderLateral() {
  ocultarDica();
  lateral.classList.toggle('recolhida', navRecolhida);
  lateral.replaceChildren(construirNav(navRecolhida));
  gaveta.hidden = !gavetaAberta;
  document.body.classList.toggle('sem-rolagem', gavetaAberta);
  gaveta.replaceChildren(...(gavetaAberta ? [
    el('div', { class: 'gaveta-painel', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Menu de navegação',
      onclick: (e) => e.stopPropagation() },
      el('div', { class: 'gaveta-topo' }, marca(true)),
      construirNav(false, fecharGaveta)),
  ] : []));
}

function renderCasca() { renderHeader(); renderLateral(); }

// ---- Roteador --------------------------------------------------------------------
const rotas = [
  { re: /^#\/$/, view: viewInicio, titulo: null },
  { re: /^#\/login$/, view: viewLogin, titulo: 'Entrar' },
  // Unificado: a Nova Solicitação deixou de existir como entrada própria — o
  // chamado é a única porta. Redireciona links/marcadores antigos.
  { re: /^#\/nova$/, view: () => { location.hash = '#/chamado-novo'; return document.createDocumentFragment(); }, titulo: null },
  { re: /^#\/demanda\/([\w-]+)$/, view: viewDemanda, titulo: (m) => `Demanda ${m[1]}` },
  { re: /^#\/equipe$/, view: viewProfissionais, titulo: 'Equipe' },
  { re: /^#\/agenda$/, view: viewAgenda, titulo: 'Agenda' },
  { re: /^#\/profissionais$/, view: viewProfissionais, titulo: 'Equipe' }, // rota antiga (compat)
  { re: /^#\/admin$/, view: viewAdmin, titulo: 'Administração' },
  { re: /^#\/conta$/, view: viewConta, titulo: 'Minha conta' },
  { re: /^#\/ajuda$/, view: viewAjuda, titulo: 'Ajuda' },
  { re: /^#\/notificacoes$/, view: () => { location.hash = '#/conta'; return document.createDocumentFragment(); }, titulo: null }, // página antiga → Meu espaço
  { re: /^#\/chamados(?:\?.*)?$/, view: viewChamadosHub, titulo: 'Chamados' },
  { re: /^#\/chamado-novo$/, view: viewChamadoNovo, titulo: 'Abrir chamado' },
  { re: /^#\/chamado\/([\w-]+)$/, view: viewChamado, titulo: (m) => `Chamado ${m[1]}` },
  // Módulo de Manutenção (v3.0 — ADR-005)
  { re: /^#\/manut\/ativos$/, view: viewManutAtivos, titulo: 'Ativos' },
  { re: /^#\/manut\/modelos$/, view: viewManutModelos, titulo: 'Modelos de verificação' },
  { re: /^#\/manut\/empresas$/, view: viewManutEmpresas, titulo: 'Empresas e equipes' },
  { re: /^#\/manut\/locais$/, view: viewManutLocais, titulo: 'Locais do campus' },
  { re: /^#\/manut\/classes$/, view: viewManutClasses, titulo: 'Classes de ativo' },
  { re: /^#\/manut\/fluxos$/, view: viewManutFluxos, titulo: 'Fluxos de OS' },
  { re: /^#\/manut\/verificacoes$/, view: viewManutVerificacoes, titulo: 'Verificações' },
  { re: /^#\/manut\/verificacao\/([\w-]+)$/, view: viewManutVerificacao, titulo: 'Verificação' },
  { re: /^#\/manut\/painel$/, view: viewManutPainel, titulo: 'Painel da manutenção' },
  { re: /^#\/manut\/os$/, view: viewManutOS, titulo: 'Ordens de serviço' },
  { re: /^#\/manut\/os\/([\w-]+)$/, view: viewManutOSDetalhe, titulo: (m) => `OS ${m[1]}` },
];

const TITULO_BASE = `${APP.nome} — ${APP.orgao}`;
let renderAgendado = false;
let rotaAnterior = null; // rota (sem query) do último render — controla o scroll
function render() {
  if (renderAgendado) return;
  renderAgendado = true;
  // queueMicrotask (e não rAF/setTimeout): rAF é pausado e timers são
  // severamente limitados em abas em segundo plano; microtasks executam
  // sempre — navegação e atualizações funcionam mesmo com a aba oculta.
  queueMicrotask(() => {
    renderAgendado = false;
    const hash = location.hash || '#/';
    const rota = rotas.find(r => r.re.test(hash));
    renderCasca();
    const foco = capturarFoco();
    main.replaceChildren();
    if (!rota) { location.hash = '#/'; return; }
    const m = hash.match(rota.re);
    // Título da aba do navegador acompanha a rota (achável entre várias abas).
    const t = typeof rota.titulo === 'function' ? rota.titulo(m) : rota.titulo;
    document.title = t ? `${t} · ${TITULO_BASE}` : TITULO_BASE;
    // v3.1: abrir um chamado/demanda marca como lidos os avisos daquele registro.
    const reg = hash.match(/^#\/(?:chamado|demanda)\/([\w-]+)$/);
    if (reg) { const s = store(); if (s && s.user && typeof s.marcarLidasDoRegistro === 'function') s.marcarLidasDoRegistro(reg[1]); }
    try {
      main.append(rota.view(render, m[1]));
    } catch (e) {
      console.error(e);
      main.append(el('section', { class: 'card' }, el('h1', {}, 'Erro inesperado'), el('p', {}, String(e?.message || e))));
    }
    // Navegar para outra página volta ao topo; rerenders da mesma rota preservam a rolagem.
    const soRota = hash.split('?')[0];
    if (soRota !== rotaAnterior) { rotaAnterior = soRota; window.scrollTo(0, 0); }
    if (!restaurarFoco(foco)) main.focus({ preventScroll: true });
  });
}

// v3.1: re-renders (busca dinâmica, atualizações ao vivo do Firestore) recriam a
// página inteira — sem isto o cursor saía do campo enquanto o usuário digitava.
// Guarda qual campo estava em foco (identificado pelo rótulo/placeholder e pela
// posição entre os iguais) e devolve o foco e o cursor ao campo equivalente.
const TIPOS_TEXTO = new Set(['text', 'search', 'email', 'url', 'tel', 'number', 'password', '']);
function chaveCampo(n) {
  return [n.tagName, n.type || '', n.getAttribute('aria-label') || n.getAttribute('placeholder') || n.name || n.id || ''].join('|');
}
function capturarFoco() {
  const a = document.activeElement;
  if (!a || !main.contains(a) || !/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return null;
  const chave = chaveCampo(a);
  const iguais = [...main.querySelectorAll(a.tagName)].filter(n => chaveCampo(n) === chave);
  let ini = null, fim = null;
  try { ini = a.selectionStart; fim = a.selectionEnd; } catch { /* tipo sem seleção */ }
  return { chave, tag: a.tagName, idx: iguais.indexOf(a), valor: a.value, type: a.type, ini, fim };
}
function restaurarFoco(f) {
  if (!f) return false;
  const iguais = [...main.querySelectorAll(f.tag)].filter(n => chaveCampo(n) === f.chave);
  const n = iguais[f.idx] || (iguais.length === 1 ? iguais[0] : null);
  if (!n || n.disabled) return false;
  // Em campos de busca, o que está digitado prevalece (o filtro alcança no próximo ciclo).
  if (f.type === 'search' && n.value !== f.valor) n.value = f.valor;
  n.focus({ preventScroll: true });
  if (f.ini != null && TIPOS_TEXTO.has(n.type || '') && n.value === f.valor) {
    try { n.setSelectionRange(f.ini, f.fim); } catch { /* tipo sem seleção */ }
  }
  return true;
}

// ---- Rodapé -------------------------------------------------------------------------
function renderRodape() {
  rodape.replaceChildren(
    el('div', { class: 'rodape-inner' },
      el('span', {}, `${APP.orgao} · ${APP.setor}`),
      el('span', {}, APP.portaria),
      el('span', { class: 'sub' }, `v${APP.versao} — dashboard público; cadastro e tratamento exigem autenticação.`)));
}

// ---- Inicialização --------------------------------------------------------------------
(async function boot() {
  main.append(el('div', { class: 'carregando' }, 'Carregando o sistema…'));
  try {
    const provider = await initStore();
    provider.subscribe(render);
    window.addEventListener('hashchange', render);
    renderRodape();
    render();
  } catch (e) {
    console.error(e);
    main.replaceChildren(el('section', { class: 'card' },
      el('h1', {}, 'Falha ao iniciar'),
      el('p', {}, 'Não foi possível carregar a camada de dados. Verifique a configuração do Firebase (js/firebase-config.js) ou recarregue a página.'),
      el('p', { class: 'sub mono' }, String(e?.message || e))));
  }
})();
