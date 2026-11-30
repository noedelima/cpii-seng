// =============================================================================
// Manutenção — Ativos (estruturas, instalações e equipamentos do campus)
// O gestor do campus (Prefeito/DIAD) cadastra, associa os modelos de verificação
// e define a data-base de cada um (ADR-005). SENG e empresas consultam.
// =============================================================================
import { el, frag, campo, select, toast, confirmar, fmtData, debounce } from '../ui.js';
import { CAMPI, campusNome } from '../config.js';
import { store } from '../store.js';
import {
  TIPOS_ATIVO, tipoAtivoNome, rotuloPeriodicidade, gradeVerificacao, podeVerManut, podeGerirCampus,
  normalizarAtivo, validarAtivo, tsParaInput, inputParaTs,
} from '../manut.js';

let filtro = { campus: '', tipo: '', situacao: 'ativo', busca: '' };
let edit = null; // ativo em edição — sobrevive aos rerenders do store

// Campi que o usuário enxerga (null = todos) → opções do seletor.
export function opcoesCampus(s) {
  const vis = s.campiManut();
  return vis === null ? CAMPI : vis.map(id => ({ id, nome: campusNome(id) }));
}

export function viewManutAtivos(rerender) {
  const s = store();
  const user = s.user;
  if (!user) { location.hash = '#/login'; return frag(); }
  if (!podeVerManut(user)) { location.hash = '#/'; return frag(); }

  const campi = opcoesCampus(s);
  const geriveis = campi.filter(c => podeGerirCampus(user, c.id));
  const modelos = s.listModelos();
  const vigente = (familia) => modelos.find(m => m.familia === familia && m.vigente) || null;
  if (edit && geriveis.length) return formAtivo(s, user, rerender, geriveis, modelos);

  if (filtro.campus && !campi.some(c => c.id === filtro.campus)) filtro = { ...filtro, campus: '' };
  const todos = s.listAtivos();
  const txt = filtro.busca.trim().toLowerCase();
  const lista = todos.filter(a =>
    (!filtro.campus || a.campus === filtro.campus)
    && (!filtro.tipo || a.tipo === filtro.tipo)
    && (!filtro.situacao || a.situacao === filtro.situacao)
    && (!txt || `${a.nome} ${a.local || ''} ${a.identificacao || ''} ${tipoAtivoNome(a.tipo)}`.toLowerCase().includes(txt)))
    .sort((a, b) => campusNome(a.campus).localeCompare(campusNome(b.campus), 'pt-BR') || (a.nome || '').localeCompare(b.nome || '', 'pt-BR'));

  const mudar = (campoF) => (e) => { filtro = { ...filtro, [campoF]: e.target.value }; rerender(); };
  const filtros = el('div', { class: 'filtros' },
    el('input', { type: 'search', placeholder: 'Buscar por nome, local ou identificação…', value: filtro.busca, 'aria-label': 'Buscar ativos',
      oninput: debounce((e) => { filtro = { ...filtro, busca: e.target.value }; rerender(); }, 220) }),
    campi.length > 1 ? select(campi, { value: filtro.campus, placeholder: 'Campus: todos', onchange: mudar('campus'), 'aria-label': 'Campus' }) : null,
    select(TIPOS_ATIVO, { value: filtro.tipo, placeholder: 'Tipo: todos', onchange: mudar('tipo'), 'aria-label': 'Tipo de ativo' }),
    select([{ id: 'ativo', nome: 'Em uso' }, { id: 'inativo', nome: 'Inativos' }], { value: filtro.situacao, placeholder: 'Situação: todas', onchange: mudar('situacao'), 'aria-label': 'Situação' }));

  const linhaPlanos = (a) => {
    if (!(a.planos || []).length) return el('span', { class: 'sub' }, 'Sem modelo associado');
    return a.planos.map(p => {
      const m = vigente(p.familia);
      if (!m) return el('span', { class: 'plano-item ref-acima' }, 'Modelo sem versão vigente');
      const g = gradeVerificacao(p.dataBase, m.periodicidade);
      return el('span', { class: 'plano-item' }, el('strong', {}, m.nome),
        el('span', { class: 'sub' }, ` · ${rotuloPeriodicidade(m.periodicidade)} · próxima em ${fmtData(g.proxima)}`));
    });
  };

  const linhas = lista.map(a => {
    const gere = podeGerirCampus(user, a.campus);
    return el('tr', gere ? { onclick: () => { edit = structuredClone(a); rerender(); } } : { class: 'sem-clique' },
      campi.length > 1 ? el('td', {}, campusNome(a.campus)) : null,
      el('td', { class: 'objeto' }, el('strong', {}, a.nome), a.identificacao ? el('span', { class: 'sub mono' }, a.identificacao) : null),
      el('td', {}, tipoAtivoNome(a.tipo)),
      el('td', {}, a.local || '—'),
      el('td', {}, el('div', { class: 'planos-celula' }, linhaPlanos(a))),
      el('td', {}, a.situacao === 'inativo' ? el('span', { class: 'badge st-suspenso' }, 'Inativo') : el('span', { class: 'badge st-atendimento' }, 'Em uso')),
      el('td', {}, gere ? el('button', { class: 'btn ghost sm', type: 'button', onclick: (e) => { e.stopPropagation(); edit = structuredClone(a); rerender(); } }, 'Editar') : null));
  });
  const colunas = campi.length > 1 ? 7 : 6;

  return frag(
    el('div', { class: 'hero' },
      el('div', {},
        el('h1', {}, 'Ativos'),
        el('p', { class: 'sub' }, 'Estruturas, instalações e equipamentos do campus. Cada ativo recebe um ou mais modelos de verificação, cada um com a sua data-base.')),
      geriveis.length ? el('div', { class: 'hero-acoes' },
        el('button', { class: 'btn primario', type: 'button', onclick: () => {
          edit = { campus: geriveis.length === 1 ? geriveis[0].id : (geriveis.some(c => c.id === filtro.campus) ? filtro.campus : ''),
            nome: '', tipo: '', local: '', identificacao: '', fabricante: '', situacao: 'ativo', obs: '', planos: [] };
          rerender();
        } }, '+ Novo ativo')) : null),
    el('section', { class: 'card' },
      el('div', { class: 'card-cab' }, el('h2', {}, 'Ativos cadastrados ', el('span', { class: 'sub' }, `${lista.length} de ${todos.length}`))),
      filtros,
      el('div', { class: 'tabela-wrap' }, el('table', { class: 'tabela' },
        el('thead', {}, el('tr', {},
          campi.length > 1 ? el('th', {}, 'Campus') : null,
          el('th', {}, 'Ativo'), el('th', {}, 'Tipo'), el('th', {}, 'Local'), el('th', {}, 'Verificações'), el('th', {}, 'Situação'), el('th', {}, ''))),
        el('tbody', {}, linhas.length ? linhas
          : el('tr', { class: 'sem-clique' }, el('td', { colspan: colunas, class: 'vazio' },
              todos.length ? 'Nenhum ativo com esses filtros.' : 'Nenhum ativo cadastrado ainda.')))))));
}

// ---------------------------------------------------------------------------
function formAtivo(s, user, rerender, geriveis, modelos) {
  const a = edit;
  const novo = !a.id;
  const vigentes = modelos.filter(m => m.vigente);
  const set = (k) => (e) => { a[k] = e.target.value; };

  const selCampus = select(geriveis, { value: a.campus || '', required: true, ...(novo && geriveis.length > 1 ? {} : { disabled: true }), onchange: set('campus') });
  const inNome = el('input', { type: 'text', maxlength: 120, required: true, value: a.nome || '', placeholder: 'Ex.: QGBT do Bloco A', oninput: set('nome') });
  const selTipo = select(TIPOS_ATIVO, { value: a.tipo || '', required: true, onchange: (e) => { a.tipo = e.target.value; rerender(); } });
  const inLocal = el('input', { type: 'text', maxlength: 160, value: a.local || '', placeholder: 'Bloco, pavimento, sala…', oninput: set('local') });
  const inIdent = el('input', { type: 'text', maxlength: 60, value: a.identificacao || '', placeholder: 'Patrimônio ou etiqueta', oninput: set('identificacao') });
  const inFab = el('input', { type: 'text', maxlength: 120, value: a.fabricante || '', placeholder: 'Fabricante / modelo', oninput: set('fabricante') });
  const selSit = select([{ id: 'ativo', nome: 'Em uso' }, { id: 'inativo', nome: 'Inativo (fora de uso)' }], { value: a.situacao || 'ativo', placeholder: null, onchange: set('situacao') });
  const txObs = el('textarea', { rows: 2, maxlength: 2000, oninput: set('obs') });
  txObs.value = a.obs || '';

  // Modelos oferecidos: os do tipo do ativo primeiro; os demais ficam disponíveis.
  const doTipo = vigentes.filter(m => m.tipoAtivo === a.tipo);
  const outros = vigentes.filter(m => m.tipoAtivo !== a.tipo);
  const opcoesModelo = [...doTipo, ...outros].map(m => ({
    id: m.familia, nome: `${m.nome} — ${rotuloPeriodicidade(m.periodicidade)}${m.tipoAtivo !== a.tipo ? ' (' + tipoAtivoNome(m.tipoAtivo) + ')' : ''}` }));

  const planos = (a.planos || []).map((p, i) => {
    const m = vigentes.find(x => x.familia === p.familia);
    const g = m && p.dataBase ? gradeVerificacao(p.dataBase, m.periodicidade) : null;
    const prox = el('span', { class: 'campo-hint' }, g ? `Próxima verificação em ${fmtData(g.proxima)}` : 'Defina o modelo e a data-base.');
    return el('div', { class: 'plano-linha' },
      select(opcoesModelo, { value: p.familia || '', placeholder: 'Selecione o modelo…', 'aria-label': `Modelo ${i + 1}`, onchange: (e) => { p.familia = e.target.value; rerender(); } }),
      el('input', { type: 'date', value: tsParaInput(p.dataBase), 'aria-label': `Data-base do modelo ${i + 1}`, onchange: (e) => { p.dataBase = inputParaTs(e.target.value); rerender(); } }),
      el('button', { class: 'btn ghost perigo sm', type: 'button', 'aria-label': `Remover modelo ${i + 1}`, onclick: () => { a.planos.splice(i, 1); rerender(); } }, '✕'),
      prox);
  });

  const salvar = async () => {
    const dados = normalizarAtivo(a);
    const erro = validarAtivo(dados);
    if (erro) { toast(erro, 'erro'); return; }
    if ((a.planos || []).some(p => !p.familia || !p.dataBase)) { toast('Há modelo associado sem modelo ou sem data-base.', 'erro'); return; }
    try {
      await s.salvarAtivo({ ...(a.id ? { id: a.id } : {}), ...dados });
      edit = null;
      toast('Ativo salvo.');
      rerender();
    } catch (e) { toast(e.message || 'Falha ao salvar.', 'erro'); }
  };

  return frag(
    el('button', { class: 'voltar btn-link', type: 'button', onclick: () => { edit = null; rerender(); } }, '← Voltar aos ativos'),
    el('section', { class: 'card' },
      el('h1', {}, novo ? 'Novo ativo' : `Editar — ${a.nome}`),
      el('div', { class: 'form-grid' },
        el('div', { class: 'form-linha' }, campo('Campus *', selCampus), campo('Tipo de ativo *', selTipo)),
        campo('Nome *', inNome),
        el('div', { class: 'form-linha' }, campo('Local', inLocal), campo('Identificação', inIdent)),
        el('div', { class: 'form-linha' }, campo('Fabricante / modelo', inFab), campo('Situação', selSit)),
        campo('Observações', txObs),
        el('div', { class: 'campo' },
          el('span', { class: 'campo-label' }, 'Verificações periódicas'),
          el('span', { class: 'campo-hint' }, vigentes.length
            ? 'Associe um ou mais modelos. A data-base é o dia da primeira verificação; as seguintes seguem a periodicidade do modelo.'
            : 'Ainda não há modelos publicados pela Seção de Engenharia. O ativo pode ser cadastrado agora e os modelos associados depois.'),
          el('div', { class: 'itens-editor' }, planos),
          vigentes.length ? el('div', {}, el('button', { class: 'btn ghost sm', type: 'button', ...((a.planos || []).length >= 12 ? { disabled: true } : {}),
            onclick: () => { (a.planos = a.planos || []).push({ familia: doTipo.length === 1 ? doTipo[0].familia : '', dataBase: null }); rerender(); } }, '+ Associar modelo')) : null),
        el('div', { class: 'form-acoes' },
          (!novo && ['chefe', 'admin'].includes(user.role)) ? el('button', { class: 'btn ghost perigo', type: 'button', onclick: async () => {
            if (!await confirmar('Excluir ativo?', `“${a.nome}” será excluído definitivamente. Para apenas retirá-lo de uso, marque a situação “Inativo”.`, { ok: 'Excluir', perigo: true })) return;
            try { await s.excluirAtivo(a.id); edit = null; toast('Ativo excluído.'); rerender(); }
            catch (e) { toast(e.message || 'Falha ao excluir.', 'erro'); }
          } }, 'Excluir') : null,
          el('button', { class: 'btn ghost', type: 'button', onclick: () => { edit = null; rerender(); } }, 'Cancelar'),
          el('button', { class: 'btn primario', type: 'button', onclick: salvar }, 'Salvar')))));
}
