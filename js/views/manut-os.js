// =============================================================================
// Manutenção — Ordens de serviço (lista e abertura)
// Abrem OS o gestor do campus (Prefeito/DIAD), o planejador da empresa e a
// Chefia — a partir de uma não conformidade de verificação ou diretamente. A OS
// segue o fluxo vigente do seu tipo (Padrões → Fluxos de OS).
// =============================================================================
import { el, frag, campo, select, toast, fmtData, debounce } from '../ui.js';
import { campusNome } from '../config.js';
import { store } from '../store.js';
import {
  TIPOS_OS, tipoOSNome, PRIORIDADES_OS, prioridadeNome, statusOS, osAberta, etapaAtualOS, responsavelNome, prazoOS, prazoEtapaOS,
  opcoesArvore, caminho, normalizarOS, validarOS, podeVerManut, podeAbrirOS, podeConduzirOS,
} from '../manut.js';
import { opcoesCampus } from './manut-ativos.js';

let filtro = { campus: '', visao: 'abertas', tipo: '', busca: '' };
let nova = null;      // OS em abertura — sobrevive aos rerenders do store
let enviando = false;

// Outras telas (ex.: não conformidade de verificação) preparam a abertura e navegam para cá.
export function prepararOS(prefill) {
  nova = { campus: '', tipoOS: '', titulo: '', descricao: '', prioridade: 'media', ativoId: null, localId: null, localDetalhe: '', origem: null, ...prefill };
  location.hash = '#/manut/os';
}

const VISOES = [
  { id: 'abertas', nome: 'Abertas', cor: 'st-analise' },
  { id: 'minhas', nome: 'Aguardando minha ação', cor: 'st-recebido' },
  { id: 'atrasadas', nome: 'Atrasadas', cor: 'st-cancelado' },
  { id: 'pausadas', nome: 'Pausadas', cor: 'st-suspenso' },
  { id: 'encerradas', nome: 'Encerradas e canceladas', cor: 'st-atendimento' },
];
const PRIO_COR = { baixa: 'st-suspenso', media: 'st-recebido', alta: 'st-analise', critica: 'st-cancelado' };

export function viewManutOS(rerender) {
  const s = store();
  const user = s.user;
  if (!user) { location.hash = '#/login'; return frag(); }
  if (!podeVerManut(user)) { location.hash = '#/'; return frag(); }

  const campi = opcoesCampus(s);
  const campiVis = s.campiManut();
  const abriveis = campi.filter(c => podeAbrirOS(user, c.id, campiVis));
  if (nova && abriveis.length) return formOS(s, rerender, abriveis);
  nova = null;

  if (filtro.campus && !campi.some(c => c.id === filtro.campus)) filtro = { ...filtro, campus: '' };
  const locais = s.listLocais();
  const agora = Date.now();
  const txt = filtro.busca.trim().toLowerCase();
  const base = s.listOrdens().filter(o =>
    (!filtro.campus || o.campus === filtro.campus)
    && (!filtro.tipo || o.tipoOS === filtro.tipo)
    && (!txt || `${o.id} ${o.titulo} ${o.ativoNome || ''} ${o.ativoCodigo || ''} ${caminho(locais, o.localId)}`.toLowerCase().includes(txt)));
  const atrasada = (o) => osAberta(o) && (prazoOS(o, agora) === 'atrasada' || prazoEtapaOS(o, agora)?.atrasada);
  const naVisao = {
    abertas: (o) => osAberta(o),
    minhas: (o) => podeConduzirOS(user, o, campiVis),
    atrasadas: atrasada,
    pausadas: (o) => o.status === 'pausada',
    encerradas: (o) => !osAberta(o),
  };
  const lista = base.filter(naVisao[filtro.visao] || naVisao.abertas)
    .sort((a, b) => (osAberta(a) ? (a.prazoEm || Infinity) - (b.prazoEm || Infinity) : 0) || (b.abertaEm - a.abertaEm));

  const kpis = el('div', { class: 'kpis' }, VISOES.map(v => el('button', {
    class: `kpi ${v.cor}${filtro.visao === v.id ? ' ativo' : ''}`, type: 'button', 'aria-pressed': filtro.visao === v.id ? 'true' : 'false',
    onclick: () => { filtro = { ...filtro, visao: v.id }; rerender(); } },
    el('div', { class: 'kpi-num' }, String(base.filter(naVisao[v.id]).length)), el('div', { class: 'kpi-label' }, v.nome))));

  const mudar = (campoF) => (ev) => { filtro = { ...filtro, [campoF]: ev.target.value }; rerender(); };
  const linhas = lista.map(o => {
    const st = statusOS(o.status);
    const e = etapaAtualOS(o);
    const pz = prazoOS(o, agora);
    return el('tr', { onclick: () => { location.hash = `#/manut/os/${o.id}`; } },
      el('td', { class: 'objeto' }, el('strong', {}, o.titulo), el('span', { class: 'sub mono' }, o.id)),
      campi.length > 1 ? el('td', {}, campusNome(o.campus)) : null,
      el('td', {}, o.ativoNome || el('span', { class: 'sub' }, '—'), el('span', { class: 'sub' }, o.localId ? caminho(locais, o.localId) : '')),
      el('td', {}, tipoOSNome(o.tipoOS).split(' (')[0]),
      el('td', {}, el('span', { class: `badge ${PRIO_COR[o.prioridade] || ''}` }, prioridadeNome(o.prioridade))),
      el('td', {}, osAberta(o)
        ? frag(el('span', { class: `badge ${st.cor}` }, o.status === 'pausada' ? 'Pausada' : (e ? e.nome : st.nome)), e ? el('span', { class: 'sub' }, ` ${responsavelNome(e.responsavel).split(' (')[0]}`) : null)
        : el('span', { class: `badge ${st.cor}` }, st.nome)),
      el('td', {}, o.prazoEm ? frag(fmtData(o.prazoEm), pz === 'atrasada' || pz === 'fechada_atrasada' ? el('span', { class: 'sub ref-acima' }, pz === 'atrasada' ? ' atrasada' : ' fora do prazo') : null) : el('span', { class: 'sub' }, 'Sem prazo')),
      el('td', {}, el('a', { class: 'btn ghost sm', href: `#/manut/os/${o.id}`, onclick: (ev) => ev.stopPropagation() }, 'Abrir')));
  });
  const colunas = campi.length > 1 ? 8 : 7;

  return frag(
    el('div', { class: 'hero' },
      el('div', {},
        el('h1', {}, 'Ordens de serviço'),
        el('p', { class: 'sub' }, 'Serviços de manutenção do campus, da abertura ao encerramento. Cada ordem segue as etapas e os prazos definidos pela Seção de Engenharia para o seu tipo.')),
      abriveis.length ? el('div', { class: 'hero-acoes' },
        el('button', { class: 'btn primario', type: 'button', onclick: () => {
          nova = { campus: abriveis.length === 1 ? abriveis[0].id : (abriveis.some(c => c.id === filtro.campus) ? filtro.campus : ''),
            tipoOS: '', titulo: '', descricao: '', prioridade: 'media', ativoId: null, localId: null, localDetalhe: '', origem: null };
          rerender();
        } }, '+ Nova ordem de serviço')) : null),
    kpis,
    el('section', { class: 'card' },
      el('div', { class: 'card-cab' }, el('h2', {}, (VISOES.find(v => v.id === filtro.visao) || VISOES[0]).nome, ' ', el('span', { class: 'sub' }, String(lista.length)))),
      el('div', { class: 'filtros' },
        el('input', { type: 'search', placeholder: 'Buscar por número, título, ativo ou local…', value: filtro.busca, 'aria-label': 'Buscar ordens de serviço',
          oninput: debounce((ev) => { filtro = { ...filtro, busca: ev.target.value }; rerender(); }, 220) }),
        campi.length > 1 ? select(campi, { value: filtro.campus, placeholder: 'Campus: todos', onchange: mudar('campus'), 'aria-label': 'Campus' }) : null,
        select(TIPOS_OS.map(t => ({ id: t.id, nome: t.nome.split(' (')[0] })), { value: filtro.tipo, placeholder: 'Tipo: todos', onchange: mudar('tipo'), 'aria-label': 'Tipo de OS' })),
      el('div', { class: 'tabela-wrap' }, el('table', { class: 'tabela' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Ordem'), campi.length > 1 ? el('th', {}, 'Campus') : null, el('th', {}, 'Ativo / local'), el('th', {}, 'Tipo'),
          el('th', {}, 'Prioridade'), el('th', {}, 'Etapa'), el('th', {}, 'Prazo'), el('th', {}, ''))),
        el('tbody', {}, linhas.length ? linhas
          : el('tr', { class: 'sem-clique' }, el('td', { colspan: colunas, class: 'vazio' }, base.length ? 'Nada nesta visão.' : 'Nenhuma ordem de serviço registrada.')))))));
}

// ---------------------------------------------------------------------------
function formOS(s, rerender, abriveis) {
  const o = nova;
  const set = (k) => (e) => { o[k] = e.target.value; };
  const fluxos = s.listFluxos().filter(f => f.situacao === 'vigente');
  const tipos = TIPOS_OS.filter(t => fluxos.some(f => f.tipoOS === t.id));
  const fluxo = fluxos.find(f => f.tipoOS === o.tipoOS) || null;
  const ativos = s.listAtivos().filter(a => a.campus === o.campus && a.situacao !== 'desativado');
  const locais = s.listLocais().filter(l => l.campus === o.campus);
  const daVerificacao = o.origem && o.origem.tipo === 'verificacao';

  const selCampus = select(abriveis, { value: o.campus || '', required: true, disabled: abriveis.length === 1 || daVerificacao, 'aria-label': 'Campus da ordem',
    onchange: (e) => { o.campus = e.target.value; o.ativoId = null; o.localId = null; rerender(); } });
  const selTipo = select(tipos, { value: o.tipoOS || '', required: true, placeholder: 'Selecione o tipo…', 'aria-label': 'Tipo de ordem de serviço', onchange: (e) => { o.tipoOS = e.target.value; rerender(); } });
  const selPrio = select(PRIORIDADES_OS, { value: o.prioridade || 'media', placeholder: null, 'aria-label': 'Prioridade', onchange: (e) => { o.prioridade = e.target.value; rerender(); } });
  const inTitulo = el('input', { type: 'text', maxlength: 140, required: true, value: o.titulo || '', placeholder: 'Ex.: Substituir disjuntor geral do QGBT', 'aria-label': 'Título da ordem', oninput: set('titulo') });
  const txDesc = el('textarea', { rows: 4, maxlength: 3000, required: true, placeholder: 'O que precisa ser feito, o que foi observado, riscos e restrições de acesso ou horário.', 'aria-label': 'Descrição do serviço', oninput: set('descricao') });
  txDesc.value = o.descricao || '';
  const selAtivo = select(ativos.slice().sort((a, b) => (a.codigo || a.nome).localeCompare(b.codigo || b.nome, 'pt-BR', { numeric: true })).map(a => ({ id: a.id, nome: `${a.codigo ? a.codigo + ' — ' : ''}${a.nome}` })),
    { value: o.ativoId || '', placeholder: 'Sem ativo específico', disabled: daVerificacao, 'aria-label': 'Ativo', onchange: (e) => {
      o.ativoId = e.target.value || null;
      const a = ativos.find(x => x.id === o.ativoId);
      if (a && a.localId) o.localId = a.localId;
      rerender();
    } });
  const selLocal = select(opcoesArvore(locais), { value: o.localId || '', placeholder: locais.length ? 'Selecione o local…' : 'Nenhum local cadastrado', 'aria-label': 'Local do serviço', onchange: (e) => { o.localId = e.target.value || null; } });
  const inDet = el('input', { type: 'text', maxlength: 160, value: o.localDetalhe || '', placeholder: 'Complemento (opcional)', oninput: set('localDetalhe') });

  const abrir = async () => {
    if (enviando) return;
    const dados = normalizarOS(o);
    const erro = validarOS(dados);
    if (erro) { toast(erro, 'erro'); return; }
    enviando = true;
    try {
      const id = await s.abrirOS(dados, o.origem || null);
      nova = null;
      toast(`Ordem de serviço ${id} aberta.`);
      location.hash = `#/manut/os/${id}`;
    } catch (e) { toast(e.message || 'Falha ao abrir a ordem de serviço.', 'erro'); }
    finally { enviando = false; }
  };
  const cancelar = () => { const volta = daVerificacao ? `#/manut/verificacao/${o.origem.verificacaoId}` : null; nova = null; if (volta) location.hash = volta; else rerender(); };
  const dias = fluxo ? (fluxo.prazos || {})[o.prioridade] || 0 : 0;

  return frag(
    el('button', { class: 'voltar btn-link', type: 'button', onclick: cancelar }, '← Voltar'),
    el('section', { class: 'card' },
      el('h1', {}, 'Nova ordem de serviço'),
      daVerificacao ? el('p', { class: 'sub' }, 'Aberta a partir de uma não conformidade de verificação — o ativo e a descrição já vêm preenchidos; ajuste o que for preciso.') : null,
      !tipos.length ? el('p', { class: 'ref-acima' }, 'Ainda não há fluxo vigente para nenhum tipo de ordem de serviço. A Chefia da Seção de Engenharia define os fluxos em Padrões → Fluxos de OS.') : null,
      el('div', { class: 'form-grid' },
        el('div', { class: 'form-linha' }, campo('Campus *', selCampus), campo('Tipo *', selTipo, 'Só aparecem os tipos com fluxo vigente.')),
        campo('Título *', inTitulo),
        campo('Descrição do serviço *', txDesc),
        el('div', { class: 'form-linha' }, campo('Ativo', selAtivo), campo('Local *', selLocal, 'Obrigatório quando não houver ativo.')),
        el('div', { class: 'form-linha' }, campo('Complemento do local', inDet),
          campo('Prioridade', selPrio, fluxo ? (dias ? `Prazo total de atendimento: ${dias} ${dias === 1 ? 'dia' : 'dias'}.` : 'Este fluxo não define prazo total para a prioridade.') : null)),
        fluxo ? el('div', { class: 'campo' },
          el('span', { class: 'campo-label' }, `Etapas previstas — ${fluxo.nome}`),
          el('ol', { class: 'fluxo-passos' }, fluxo.etapas.map(e => el('li', {}, el('strong', {}, e.nome),
            el('span', { class: 'sub' }, ` — ${responsavelNome(e.responsavel)} · ${e.prazoDias || 0} ${e.prazoDias === 1 ? 'dia' : 'dias'}${e.opcional ? ' · opcional' : ''}`))))) : null,
        el('div', { class: 'form-acoes' },
          el('button', { class: 'btn ghost', type: 'button', onclick: cancelar }, 'Cancelar'),
          el('button', { class: 'btn primario', type: 'button', disabled: !tipos.length, onclick: abrir }, 'Abrir ordem de serviço')))));
}
