// =============================================================================
// Portal da Engenharia — Estrutura da navegação lateral (grupos, itens, ícones
// e visibilidade por perfil). Mesma organização do Portal da Nutrição
// (cpii-sane): grupos por TAREFA, rodapé com Ajuda/Administração.
//
// Fica fora da casca (app.js) de propósito: "quem enxerga o quê" é regra de
// negócio, e a lista num único arquivo deixa claro o custo de cada tela nova.
// Para incluir um módulo (ex.: Manutenção), acrescente um grupo aqui — a casca
// não muda.
// =============================================================================
import { can } from './auth.js';
import { podeVerManut, podeVerEmpresas, podeVerPainel, podeEditarModelos, podeEditarFluxos } from './manut.js';

const NS = 'http://www.w3.org/2000/svg';

// Ícone de traço 24×24 montado via DOM (sem innerHTML — CSP e sanitização).
export function icone(d, d2 = null, classe = 'ic') {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', classe);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const caminho of [d, d2]) {
    if (!caminho) continue;
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
    p.setAttribute('d', caminho);
    svg.append(p);
  }
  return svg;
}

export const ICONES = {
  menu: 'M4 6h16M4 12h16M4 18h16',
  inicio: 'M3 12l9-9 9 9M5 10v10a1 1 0 001 1h3a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1h3a1 1 0 001-1V10',
  chamados: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-6 0h.01M12 16h3m-6 0h.01',
  novo: 'M12 9v3m0 0v3m0-3h3m-3 0H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z',
  equipe: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z',
  agenda: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z',
  espaco: 'M5.121 17.804A13.937 13.937 0 0112 16c2.5 0 4.847.655 6.879 1.804M15 10a3 3 0 11-6 0 3 3 0 016 0zm6 2a9 9 0 11-18 0 9 9 0 0118 0z',
  ajuda: 'M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  engrenagem: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z',
  engrenagemMiolo: 'M15 12a3 3 0 11-6 0 3 3 0 016 0z',
  sino: 'M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1h6z',
  sol: 'M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z',
  lua: 'M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z',
  seta: 'M19 9l-7 7-7-7',
  ativos: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
  modelos: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4',
  confere: 'M9.5 15.5l1.8 1.8 3.4-3.6',
  painel: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z',
  os: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  locais: 'M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z',
  locaisMiolo: 'M15 11a3 3 0 11-6 0 3 3 0 016 0z',
  classes: 'M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10',
  fluxos: 'M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4',
  empresas: 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0H5m14 0h2M5 21H3m6-14h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5',
};

const EQUIPE_SENG = ['engenharia', 'estagiario', 'administrativo', 'chefe', 'admin'];

// Mapa completo, antes do filtro por perfil.
//   ver(user)  → quem enxerga (ausente = todos, inclusive visitante)
//   prefixos   → rotas-filhas que mantêm o item destacado
//   selo       → contador exibido no item ('notif' = notificações não lidas)
export const NAVEGACAO = [
  {
    titulo: '',
    itens: [{ href: '#/', label: 'Início', d: ICONES.inicio }],
  },
  {
    titulo: 'Atendimento',
    itens: [
      { href: '#/chamados', label: 'Chamados', d: ICONES.chamados, prefixos: ['#/chamado/', '#/demanda/'] },
      { href: '#/chamado-novo', label: 'Abrir chamado', d: ICONES.novo, ver: (u) => !!u && can(u, 'criar') },
    ],
  },
  // Módulo de Manutenção (v3.0 — ADR-005 rev.1). Cadastros do campus…
  {
    titulo: 'Manutenção',
    itens: [
      { href: '#/manut/painel', label: 'Painel', d: ICONES.painel, ver: podeVerPainel },
      { href: '#/manut/verificacoes', label: 'Verificações', d: ICONES.agenda, d2: ICONES.confere, prefixos: ['#/manut/verificacao/'], ver: podeVerManut },
      { href: '#/manut/os', label: 'Ordens de serviço', d: ICONES.os, prefixos: ['#/manut/os/'], ver: podeVerManut },
      { href: '#/manut/ativos', label: 'Ativos', d: ICONES.ativos, ver: podeVerManut },
      { href: '#/manut/locais', label: 'Locais do campus', d: ICONES.locais, d2: ICONES.locaisMiolo, ver: podeVerManut },
      { href: '#/manut/empresas', label: 'Empresas e equipes', d: ICONES.empresas, ver: podeVerEmpresas },
    ],
  },
  // …e padrões mantidos pela SENG (classes, modelos) e pela Chefia (fluxos). No menu,
  // cada item só aparece para quem o MANTÉM: Chefia/Admin e engenheiros destacados
  // (classes e modelos); Chefia/Admin (fluxos). Para os demais o grupo nem existe.
  {
    titulo: 'Padrões de manutenção',
    itens: [
      { href: '#/manut/classes', label: 'Classes de ativo', d: ICONES.classes, ver: podeEditarModelos },
      { href: '#/manut/modelos', label: 'Modelos de verificação', d: ICONES.modelos, ver: podeEditarModelos },
      { href: '#/manut/fluxos', label: 'Fluxos de OS', d: ICONES.fluxos, ver: podeEditarFluxos },
    ],
  },
  {
    titulo: 'Seção',
    itens: [
      { href: '#/equipe', label: 'Equipe', d: ICONES.equipe, prefixos: ['#/profissionais'], ver: (u) => !!u && can(u, 'verInterno') },
      { href: '#/agenda', label: 'Agenda', d: ICONES.agenda, ver: (u) => !!u && EQUIPE_SENG.includes(u.role) },
    ],
  },
  {
    titulo: 'Pessoal',
    itens: [
      { href: '#/conta', label: 'Meu espaço', d: ICONES.espaco, selo: 'notif', ver: (u) => !!u },
    ],
  },
  {
    titulo: '',
    rodape: true,
    itens: [
      { href: '#/ajuda', label: 'Ajuda', d: ICONES.ajuda },
      { href: '#/admin', label: 'Administração', d: ICONES.engrenagem, d2: ICONES.engrenagemMiolo,
        ver: (u) => !!u && (can(u, 'usuarios') || can(u, 'params')) },
    ],
  },
];

// Filtra pelo perfil e descarta grupos que ficaram vazios (senão o visitante
// veria o rótulo "Seção" sem nada embaixo).
export function navegacaoPara(user) {
  return NAVEGACAO
    .map((g) => ({ ...g, itens: g.itens.filter((i) => !i.ver || i.ver(user)) }))
    .filter((g) => g.itens.length > 0);
}

// `rota` = hash sem a query (ex.: '#/chamado/2026CTI006').
export function itemAtivo(item, rota) {
  return rota === item.href || (item.prefixos || []).some((p) => rota.startsWith(p));
}
