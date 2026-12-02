// =============================================================================
// Manutenção — Verificações (agenda de vencimentos)
// Cada ativo em uso × modelo associado gera um ciclo na grade da data-base. A
// agenda mostra o que está atrasado, o que vence hoje, o que está em andamento e
// o que vem nos próximos 30 dias; a execução abre em #/manut/verificacao/{id}.
// =============================================================================
import { el, frag, select, toast, fmtData, debounce } from '../ui.js';
import { campusNome } from '../config.js';
import { store } from '../store.js';
import {
  agendaVerificacoes, estadoAgenda, rotuloPeriodicidade, opcoesArvore, descendentes, caminho,
  podeVerManut, podeExecutarVerificacao,
} from '../manut.js';
import { opcoesCampus } from './manut-ativos.js';

let filtro = { campus: '', visao: 'pendentes', classe: '', local: '', busca: '' };
let ocupado = false;

const VISOES = [
  { id: 'pendentes', nome: 'A fazer', estados: ['atrasada', 'hoje', 'andamento'] },
  { id: 'atrasada', nome: 'Atrasadas', estados: ['atrasada'] },
  { id: 'hoje', nome: 'Vencem hoje', estados: ['hoje'] },
  { id: 'andamento', nome: 'Em andamento', estados: ['andamento'] },
  { id: 'proxima', nome: 'Próximos 30 dias', estados: ['proxima'] },
  { id: 'concluida', nome: 'Concluídas no ciclo', estados: ['concluida'] },
];

const prazo = (e) => {
  if (e.estado === 'atrasada') return `há ${-e.dias} ${e.dias === -1 ? 'dia' : 'dias'}`;
  if (e.estado === 'proxima') return e.dias === 1 ? 'amanhã' : `em ${e.dias} dias`;
  return '';
};

export function viewManutVerificacoes(rerender) {
  const s = store();
  const user = s.user;
  if (!user) { location.hash = '#/login'; return frag(); }
  if (!podeVerManut(user)) { location.hash = '#/'; return frag(); }

  const campi = opcoesCampus(s);
  const campiVis = s.campiManut();
  if (filtro.campus && !campi.some(c => c.id === filtro.campus)) filtro = { ...filtro, campus: '', local: '' };
  const campusFiltro = filtro.campus || (campi.length === 1 ? campi[0].id : '');
  const classes = s.listClasses();
  const locais = s.listLocais();
  const locaisCampus = locais.filter(l => l.campus === campusFiltro);
  if (filtro.local && !locaisCampus.some(l => l.id === filtro.local)) filtro = { ...filtro, local: '' };
  const verifs = s.listVerificacoes();
  const dentroClasse = filtro.classe ? descendentes(classes, filtro.classe) : null;
  const dentroLocal = filtro.local ? descendentes(locaisCampus, filtro.local) : null;
  const txt = filtro.busca.trim().toLowerCase();

  const base = agendaVerificacoes(s.listAtivos(), s.listModelos(), verifs).filter(e =>
    (!filtro.campus || e.ativo.campus === filtro.campus)
    && (!dentroClasse || dentroClasse.has(e.ativo.classe))
    && (!dentroLocal || dentroLocal.has(e.ativo.localId))
    && (!txt || `${e.ativo.nome} ${e.ativo.codigo || ''} ${e.modelo.nome} ${caminho(locais, e.ativo.localId)}`.toLowerCase().includes(txt)));
  const conta = (estados) => base.filter(e => estados.includes(e.estado)).length;
  const visao = VISOES.find(v => v.id === filtro.visao) || VISOES[0];
  const lista = base.filter(e => visao.estados.includes(e.estado));

  const abrir = async (e) => {
    if (e.verificacao) { location.hash = `#/manut/verificacao/${e.id}`; return; }
    if (ocupado) return;
    ocupado = true;
    try {
      const id = await s.iniciarVerificacao({ ativoId: e.ativo.id, familia: e.familia, k: e.k, prevista: e.prevista });
      location.hash = `#/manut/verificacao/${id}`;
    } catch (err) { toast(err.message || 'Falha ao iniciar a verificação.', 'erro'); }
    finally { ocupado = false; }
  };

  const mudar = (campoF) => (ev) => { filtro = { ...filtro, [campoF]: ev.target.value, ...(campoF === 'campus' ? { local: '' } : {}) }; rerender(); };
  const kpis = el('div', { class: 'kpis' }, VISOES.map(v => el('button', {
    class: `kpi ${estadoAgenda(v.estados[0]).cor}${filtro.visao === v.id ? ' ativo' : ''}`, type: 'button', 'aria-pressed': filtro.visao === v.id ? 'true' : 'false',
    onclick: () => { filtro = { ...filtro, visao: v.id }; rerender(); } },
    el('div', { class: 'kpi-num' }, String(conta(v.estados))), el('div', { class: 'kpi-label' }, v.nome))));

  const linhas = lista.map(e => {
    const st = estadoAgenda(e.estado);
    const executa = podeExecutarVerificacao(user, e.ativo.campus, campiVis);
    const acao = e.estado === 'concluida' || e.estado === 'andamento'
      ? el('button', { class: e.estado === 'andamento' && executa ? 'btn primario sm' : 'btn ghost sm', type: 'button', onclick: (ev) => { ev.stopPropagation(); abrir(e); } },
          e.estado === 'andamento' && executa ? 'Continuar' : 'Ver')
      : (e.estado === 'proxima' ? null
        : (executa ? el('button', { class: 'btn primario sm', type: 'button', onclick: (ev) => { ev.stopPropagation(); abrir(e); } }, 'Iniciar') : null));
    return el('tr', { class: 'sem-clique' },
      el('td', {}, el('span', { class: `badge ${st.cor}` }, st.nome), prazo(e) ? el('span', { class: 'sub' }, ` ${prazo(e)}`) : null),
      el('td', {}, fmtData(e.prevista)),
      campi.length > 1 ? el('td', {}, campusNome(e.ativo.campus)) : null,
      el('td', { class: 'objeto' }, el('strong', {}, e.ativo.nome), e.ativo.codigo ? el('span', { class: 'sub mono' }, e.ativo.codigo) : null),
      el('td', {}, e.ativo.localId ? caminho(locais, e.ativo.localId) : el('span', { class: 'sub' }, '—')),
      el('td', {}, e.modelo.nome, el('span', { class: 'sub' }, ` · ${rotuloPeriodicidade(e.modelo.periodicidade)}`),
        e.verificacao && e.estado === 'andamento' ? el('span', { class: 'sub' }, ` · iniciada por ${e.verificacao.iniciadaPor?.nome || '—'}`) : null,
        e.verificacao?.resumo?.naoConformes ? el('span', { class: 'sub ref-acima' }, ` · ${e.verificacao.resumo.naoConformes} não conformidade(s)`) : null),
      el('td', {}, el('div', { class: 'acoes-linha' }, acao)));
  });
  const colunas = campi.length > 1 ? 7 : 6;

  // Não conformidades em aberto (de qualquer ciclo) — viram ordens de serviço na próxima etapa do módulo.
  const abertas = verifs.filter(v => v.status === 'concluida' && (!filtro.campus || v.campus === filtro.campus))
    .flatMap(v => (v.pendencias || []).filter(p => p.situacao === 'aberta').map(p => ({ v, p })))
    .sort((a, b) => (b.v.concluidaEm || 0) - (a.v.concluidaEm || 0));

  return frag(
    el('div', { class: 'hero' },
      el('div', {},
        el('h1', {}, 'Verificações'),
        el('p', { class: 'sub' }, 'Agenda das verificações periódicas dos ativos em uso. Cada verificação fica disponível a partir da data prevista e vale até a data seguinte da grade.'))),
    kpis,
    el('section', { class: 'card' },
      el('div', { class: 'card-cab' }, el('h2', {}, visao.nome, ' ', el('span', { class: 'sub' }, String(lista.length)))),
      el('div', { class: 'filtros' },
        el('input', { type: 'search', placeholder: 'Buscar por ativo, código, local ou modelo…', value: filtro.busca, 'aria-label': 'Buscar verificações',
          oninput: debounce((ev) => { filtro = { ...filtro, busca: ev.target.value }; rerender(); }, 220) }),
        campi.length > 1 ? select(campi, { value: filtro.campus, placeholder: 'Campus: todos', onchange: mudar('campus'), 'aria-label': 'Campus' }) : null,
        select(opcoesArvore(classes), { value: filtro.classe, placeholder: 'Classe: todas', onchange: mudar('classe'), 'aria-label': 'Classe de ativo' }),
        campusFiltro && locaisCampus.length ? select(opcoesArvore(locaisCampus), { value: filtro.local, placeholder: 'Local: todos', onchange: mudar('local'), 'aria-label': 'Local' }) : null),
      el('div', { class: 'tabela-wrap' }, el('table', { class: 'tabela' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Situação'), el('th', {}, 'Prevista'), campi.length > 1 ? el('th', {}, 'Campus') : null,
          el('th', {}, 'Ativo'), el('th', {}, 'Local'), el('th', {}, 'Verificação'), el('th', {}, ''))),
        el('tbody', {}, linhas.length ? linhas
          : el('tr', { class: 'sem-clique' }, el('td', { colspan: colunas, class: 'vazio' },
              base.length ? 'Nada nesta visão.' : 'Nenhuma verificação programada. Associe modelos aos ativos, com a data-base, em Manutenção → Ativos.')))))),
    abertas.length ? el('section', { class: 'card' },
      el('div', { class: 'card-cab' }, el('h2', {}, 'Não conformidades em aberto ', el('span', { class: 'sub' }, String(abertas.length)))),
      el('div', { class: 'tabela-wrap' }, el('table', { class: 'tabela' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Registrada em'), campi.length > 1 ? el('th', {}, 'Campus') : null, el('th', {}, 'Ativo'), el('th', {}, 'Item'), el('th', {}, 'Observação'), el('th', {}, ''))),
        el('tbody', {}, abertas.slice(0, 50).map(({ v, p }) => el('tr', { class: 'sem-clique' },
          el('td', {}, fmtData(v.concluidaEm)),
          campi.length > 1 ? el('td', {}, campusNome(v.campus)) : null,
          el('td', { class: 'objeto' }, el('strong', {}, v.ativoNome), v.ativoCodigo ? el('span', { class: 'sub mono' }, v.ativoCodigo) : null),
          el('td', {}, p.texto, p.detalhe ? el('span', { class: 'sub' }, ` · ${p.detalhe}`) : null),
          el('td', {}, p.obs || '—'),
          el('td', {}, el('a', { class: 'btn ghost sm', href: `#/manut/verificacao/${v.id}` }, 'Ver')))))))) : null);
}
