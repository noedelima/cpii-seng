// =============================================================================
// Manutenção — Verificações (agenda de vencimentos, histórico e indicadores)
// Cada ativo em uso × modelo associado gera um ciclo na grade da data-base. A
// agenda mostra o que está atrasado, o que vence hoje, o que está em andamento e
// o que vem nos próximos 30 dias; a execução abre em #/manut/verificacao/{id}.
// O ciclo que se encerra sem execução vira um registro permanente "não
// realizada" — evidência para a estatística de cumprimento.
// =============================================================================
import { el, frag, select, toast, fmtData, debounce } from '../ui.js';
import { campusNome } from '../config.js';
import { store } from '../store.js';
import {
  agendaVerificacoes, estadoAgenda, rotuloPeriodicidade, opcoesArvore, descendentes, caminho, ciclosPerdidos,
  indicadoresVerificacoes, desfechoVerificacao, desfechoInfo, DESFECHOS, podeVerManut, podeExecutarVerificacao, ehSeng,
} from '../manut.js';
import { opcoesCampus } from './manut-ativos.js';

let filtro = { campus: '', visao: 'pendentes', classe: '', local: '', busca: '' };
let hist = { dias: '90', desfecho: '' };
let ocupado = false;
let ultimoRegistro = 0;   // registro de ciclos não realizados: no máximo a cada 10 min por sessão

const VISOES = [
  { id: 'pendentes', nome: 'A fazer', estados: ['atrasada', 'hoje', 'andamento'] },
  { id: 'atrasada', nome: 'Atrasadas', estados: ['atrasada'] },
  { id: 'hoje', nome: 'Vencem hoje', estados: ['hoje'] },
  { id: 'andamento', nome: 'Em andamento', estados: ['andamento'] },
  { id: 'proxima', nome: 'Próximos 30 dias', estados: ['proxima'] },
  { id: 'concluida', nome: 'Concluídas no ciclo', estados: ['concluida'] },
];
const PERIODOS = [{ id: '30', nome: 'Últimos 30 dias' }, { id: '90', nome: 'Últimos 90 dias' }, { id: '365', nome: 'Últimos 12 meses' }, { id: '0', nome: 'Todo o período' }];
const DIA = 86400000;

const prazo = (e) => {
  if (e.estado === 'atrasada') return `há ${-e.dias} ${e.dias === -1 ? 'dia' : 'dias'}`;
  if (e.estado === 'proxima') return e.dias === 1 ? 'amanhã' : `em ${e.dias} dias`;
  return '';
};

// Planilha (CSV com ; e BOM — abre direto no Excel em português).
function baixarCsv(nome, linhas) {
  const cel = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const blob = new Blob(['﻿' + linhas.map(l => l.map(cel).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = el('a', { href: URL.createObjectURL(blob), download: nome });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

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
  const ativos = s.listAtivos();
  const modelos = s.listModelos();
  const locaisCampus = locais.filter(l => l.campus === campusFiltro);
  if (filtro.local && !locaisCampus.some(l => l.id === filtro.local)) filtro = { ...filtro, local: '' };
  const verifs = s.listVerificacoes();
  const dentroClasse = filtro.classe ? descendentes(classes, filtro.classe) : null;
  const dentroLocal = filtro.local ? descendentes(locaisCampus, filtro.local) : null;
  const txt = filtro.busca.trim().toLowerCase();

  // Ciclos encerrados sem execução → registros "não realizada" (quem tem permissão de gravar).
  const podeRegistrar = ehSeng(user) ? ['engenharia', 'chefe', 'admin'].includes(user.role) : true;
  if (podeRegistrar && Date.now() - ultimoRegistro > 600000 && ciclosPerdidos(ativos, modelos, verifs).length) {
    ultimoRegistro = Date.now();
    queueMicrotask(() => s.registrarNaoRealizadas().catch(e => console.warn('registrarNaoRealizadas', e)));
  }

  const passa = (campus, classe, localId, texto) =>
    (!filtro.campus || campus === filtro.campus)
    && (!dentroClasse || dentroClasse.has(classe))
    && (!dentroLocal || dentroLocal.has(localId))
    && (!txt || texto.toLowerCase().includes(txt));
  const base = agendaVerificacoes(ativos, modelos, verifs).filter(e =>
    passa(e.ativo.campus, e.ativo.classe, e.ativo.localId, `${e.ativo.nome} ${e.ativo.codigo || ''} ${e.modelo.nome} ${caminho(locais, e.ativo.localId)}`));
  const conta = (estados) => base.filter(e => estados.includes(e.estado)).length;
  const visao = VISOES.find(v => v.id === filtro.visao) || VISOES[0];
  const lista = base.filter(e => visao.estados.includes(e.estado));

  const abrir = async (e) => {
    if (e.verificacao) { location.hash = `#/manut/verificacao/${e.id}`; return; }
    if (ocupado) return;
    ocupado = true;
    try {
      const id = await s.iniciarVerificacao({ ativoId: e.ativo.id, familia: e.familia, k: e.k, prevista: e.prevista, venceEm: e.venceEm });
      location.hash = `#/manut/verificacao/${id}`;
    } catch (err) { toast(err.message || 'Falha ao iniciar a verificação.', 'erro'); }
    finally { ocupado = false; }
  };

  const mudar = (campoF) => (ev) => { filtro = { ...filtro, [campoF]: ev.target.value, ...(campoF === 'campus' ? { local: '' } : {}) }; rerender(); };
  const kpis = el('div', { class: 'kpis' }, VISOES.map(v => el('button', {
    class: `kpi ${estadoAgenda(v.estados[0]).cor}${filtro.visao === v.id ? ' ativo' : ''}`, type: 'button', 'aria-pressed': filtro.visao === v.id ? 'true' : 'false',
    onclick: () => { filtro = { ...filtro, visao: v.id }; rerender(); } },
    el('div', { class: 'kpi-num' }, String(conta(v.estados))), el('div', { class: 'kpi-label' }, v.nome))));

  const botaoAcao = (e, executa) => {
    const bt = (rotulo, classe) => el('button', { class: classe, type: 'button', onclick: (ev) => { ev.stopPropagation(); abrir(e); } }, rotulo);
    if (e.estado === 'concluida') return bt('Ver', 'btn ghost sm');
    if (e.estado === 'andamento') return executa ? bt('Continuar', 'btn primario sm') : bt('Ver', 'btn ghost sm');
    if (!executa) return null;
    if (e.estado === 'proxima') return e.antecipavel ? bt('Antecipar', 'btn ghost sm') : null;
    return bt('Iniciar', 'btn primario sm');
  };
  const linhas = lista.map(e => {
    const st = estadoAgenda(e.estado);
    const executa = podeExecutarVerificacao(user, e.ativo.campus, campiVis);
    return el('tr', { class: 'sem-clique' },
      el('td', {}, el('span', { class: `badge ${st.cor}` }, st.nome), prazo(e) ? el('span', { class: 'sub' }, ` ${prazo(e)}`) : null),
      el('td', {}, fmtData(e.prevista)),
      campi.length > 1 ? el('td', {}, campusNome(e.ativo.campus)) : null,
      el('td', { class: 'objeto' }, el('strong', {}, e.ativo.nome), e.ativo.codigo ? el('span', { class: 'sub mono' }, e.ativo.codigo) : null),
      el('td', {}, e.ativo.localId ? caminho(locais, e.ativo.localId) : el('span', { class: 'sub' }, '—')),
      el('td', {}, e.modelo.nome, el('span', { class: 'sub' }, ` · ${rotuloPeriodicidade(e.modelo.periodicidade)}`),
        e.verificacao && e.estado === 'andamento' ? el('span', { class: 'sub' }, ` · iniciada por ${e.verificacao.iniciadaPor?.nome || '—'}`) : null,
        e.verificacao?.resumo?.naoConformes ? el('span', { class: 'sub ref-acima' }, ` · ${e.verificacao.resumo.naoConformes} não conformidade(s)`) : null),
      el('td', {}, el('div', { class: 'acoes-linha' }, botaoAcao(e, executa))));
  });
  const colunas = campi.length > 1 ? 7 : 6;

  // Não conformidades em aberto (de qualquer ciclo) — viram ordens de serviço.
  const abertas = verifs.filter(v => v.status === 'concluida' && (!filtro.campus || v.campus === filtro.campus))
    .flatMap(v => (v.pendencias || []).filter(p => p.situacao === 'aberta').map(p => ({ v, p })))
    .sort((a, b) => (b.v.concluidaEm || 0) - (a.v.concluidaEm || 0));

  // Histórico e indicadores (registros fechados + em andamento, pela data prevista).
  const agora = Date.now();
  const de = hist.dias === '0' ? 0 : agora - Number(hist.dias) * DIA;
  const noFiltro = verifs.filter(v => passa(v.campus, v.classe, v.localId, `${v.ativoNome} ${v.ativoCodigo || ''} ${v.modeloNome} ${caminho(locais, v.localId)}`));
  const ind = indicadoresVerificacoes(noFiltro, de, agora);
  const historico = noFiltro.filter(v => v.prevista >= de && v.prevista <= agora && (!hist.desfecho || desfechoVerificacao(v) === hist.desfecho))
    .sort((a, b) => b.prevista - a.prevista);
  const exportar = () => baixarCsv(`verificacoes_${new Date().toISOString().slice(0, 10)}.csv`, [
    ['Campus', 'Ativo', 'Código', 'Local', 'Verificação', 'Ciclo', 'Prevista', 'Limite do ciclo', 'Situação', 'Iniciada em', 'Concluída em', 'Executada por', 'Não conformidades', 'Justificativa'],
    ...historico.map(v => [campusNome(v.campus), v.ativoNome, v.ativoCodigo || '', caminho(locais, v.localId), v.modeloNome, v.k, fmtData(v.prevista), v.venceEm ? fmtData(v.venceEm) : '',
      desfechoInfo(desfechoVerificacao(v)).nome, v.status === 'nao_realizada' ? '' : fmtData(v.iniciadaEm), v.concluidaEm ? fmtData(v.concluidaEm) : '',
      v.concluidaPor?.nome || (v.status === 'andamento' ? v.iniciadaPor?.nome || '' : ''), v.resumo?.naoConformes ?? '', v.justificativa || ''])]);
  const cartaoInd = (rotulo, valor, classe = '') => el('div', { class: 'kpi-card' }, el('div', { class: 'kpi-rotulo' }, rotulo), el('div', { class: `kpi-valor ${classe}` }, valor));

  return frag(
    el('div', { class: 'hero' },
      el('div', {},
        el('h1', {}, 'Verificações'),
        el('p', { class: 'sub' }, 'Agenda das verificações periódicas dos ativos em uso. Cada verificação pode ser iniciada a partir da data prevista (ou antecipada em até 7 dias) e vale até a data seguinte da grade; depois disso, fica registrada como não realizada.'))),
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
          el('td', {}, el('a', { class: 'btn ghost sm', href: `#/manut/verificacao/${v.id}` }, 'Tratar')))))))) : null,
    el('section', { class: 'card' },
      el('div', { class: 'card-cab' }, el('h2', {}, 'Histórico e cumprimento'),
        el('button', { class: 'btn ghost sm', type: 'button', disabled: !historico.length, onclick: exportar }, 'Exportar planilha')),
      el('p', { class: 'sub' }, 'Verificações previstas no período, com os mesmos filtros de campus, classe e local da agenda. O percentual considera os ciclos já encerrados.'),
      el('div', { class: 'filtros' },
        select(PERIODOS, { value: hist.dias, placeholder: null, 'aria-label': 'Período do histórico', onchange: (ev) => { hist = { ...hist, dias: ev.target.value }; rerender(); } }),
        select(DESFECHOS, { value: hist.desfecho, placeholder: 'Situação: todas', 'aria-label': 'Situação no histórico', onchange: (ev) => { hist = { ...hist, desfecho: ev.target.value }; rerender(); } })),
      el('div', { class: 'kpi-grid' },
        cartaoInd('Previstas no período', String(ind.previstas)),
        cartaoInd('Realizadas no prazo', String(ind.no_prazo), 'ok'),
        cartaoInd('Realizadas com atraso', String(ind.atraso)),
        cartaoInd('Não realizadas', String(ind.nao_realizada), ind.nao_realizada ? 'ref-acima' : ''),
        cartaoInd('Cumprimento', ind.cumprimento === null ? '—' : `${ind.cumprimento}%`)),
      el('div', { class: 'tabela-wrap' }, el('table', { class: 'tabela' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Prevista'), el('th', {}, 'Situação'), campi.length > 1 ? el('th', {}, 'Campus') : null,
          el('th', {}, 'Ativo'), el('th', {}, 'Verificação'), el('th', {}, 'Executada'), el('th', {}, ''))),
        el('tbody', {}, historico.length ? historico.slice(0, 100).map(v => {
          const d = desfechoInfo(desfechoVerificacao(v));
          return el('tr', { class: 'sem-clique' },
            el('td', {}, fmtData(v.prevista)),
            el('td', {}, el('span', { class: `badge ${d.cor}` }, d.nome)),
            campi.length > 1 ? el('td', {}, campusNome(v.campus)) : null,
            el('td', { class: 'objeto' }, el('strong', {}, v.ativoNome), v.ativoCodigo ? el('span', { class: 'sub mono' }, v.ativoCodigo) : null),
            el('td', {}, v.modeloNome),
            el('td', {}, v.concluidaEm ? `${fmtData(v.concluidaEm)} · ${v.concluidaPor?.nome || '—'}` : (v.status === 'nao_realizada' ? (v.justificativa ? 'Justificada' : '—') : 'Em andamento')),
            el('td', {}, el('a', { class: 'btn ghost sm', href: `#/manut/verificacao/${v.id}` }, 'Ver')));
        }) : el('tr', { class: 'sem-clique' }, el('td', { colspan: colunas, class: 'vazio' }, 'Nenhum registro no período.'))))),
      historico.length > 100 ? el('p', { class: 'sub' }, `Exibindo os 100 registros mais recentes de ${historico.length}. A planilha traz todos.`) : null));
}
