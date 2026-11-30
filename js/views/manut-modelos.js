// =============================================================================
// Manutenção — Modelos de verificação (checklists com periodicidade)
// A SENG cria, edita e publica; os campi e as empresas consultam (ADR-005).
// Cada versão publicada é imutável: alterar = "Nova versão" (rascunho) + publicar.
// =============================================================================
import { el, frag, campo, select, toast, confirmar, fmtData, debounce } from '../ui.js';
import { store } from '../store.js';
import {
  TIPOS_ATIVO, tipoAtivo, tipoAtivoNome, DISCIPLINAS, TIPOS_RESPOSTA, UNIDADES_PERIODO, rotuloPeriodicidade,
  podeVerManut, podeEditarModelos, situacaoModelo, normalizarModelo, validarModelo, novoIdItem,
} from '../manut.js';

let filtro = { tipo: '', disciplina: '', situacao: 'vigentes', busca: '' };
let rasc = null;    // modelo em edição — sobrevive aos rerenders do store
let aberto = null;  // id do modelo em consulta

const novoItem = () => ({ id: novoIdItem(), texto: '', resposta: 'conforme', unidade: '', exigeFoto: false });
const selo = (m) => { const st = situacaoModelo(m); return el('span', { class: `badge ${st.cor}` }, st.nome); };

export function viewManutModelos(rerender) {
  const s = store();
  const user = s.user;
  if (!user) { location.hash = '#/login'; return frag(); }
  if (!podeVerManut(user)) { location.hash = '#/'; return frag(); }
  const edita = podeEditarModelos(user);
  if (rasc && edita) return formModelo(s, rerender);

  const todos = s.listModelos();
  const txt = filtro.busca.trim().toLowerCase();
  const lista = todos.filter(m => {
    const st = situacaoModelo(m).id;
    if (!edita && st !== 'vigente') return false;                       // campi/empresas: só os vigentes
    if (edita && filtro.situacao === 'vigentes' && !['vigente', 'rascunho'].includes(st)) return false;
    if (edita && filtro.situacao === 'rascunhos' && st !== 'rascunho') return false;
    if (filtro.tipo && m.tipoAtivo !== filtro.tipo) return false;
    if (filtro.disciplina && m.disciplina !== filtro.disciplina) return false;
    if (txt && !`${m.nome} ${tipoAtivoNome(m.tipoAtivo)} ${m.baseNormativa || ''}`.toLowerCase().includes(txt)) return false;
    return true;
  }).sort((a, b) => tipoAtivoNome(a.tipoAtivo).localeCompare(tipoAtivoNome(b.tipoAtivo), 'pt-BR')
    || (a.nome || '').localeCompare(b.nome || '', 'pt-BR') || (b.versao - a.versao));

  const mudar = (campoF) => (e) => { filtro = { ...filtro, [campoF]: e.target.value }; rerender(); };
  const filtros = el('div', { class: 'filtros' },
    el('input', { type: 'search', placeholder: 'Buscar modelo…', value: filtro.busca, 'aria-label': 'Buscar modelos',
      oninput: debounce((e) => { filtro = { ...filtro, busca: e.target.value }; rerender(); }, 220) }),
    select(TIPOS_ATIVO, { value: filtro.tipo, placeholder: 'Tipo de ativo: todos', onchange: mudar('tipo'), 'aria-label': 'Tipo de ativo' }),
    select(DISCIPLINAS, { value: filtro.disciplina, placeholder: 'Disciplina: todas', onchange: mudar('disciplina'), 'aria-label': 'Disciplina' }),
    edita ? select([{ id: 'vigentes', nome: 'Vigentes e rascunhos' }, { id: 'rascunhos', nome: 'Só rascunhos' }, { id: 'todas', nome: 'Todas as versões' }],
      { value: filtro.situacao, placeholder: null, onchange: mudar('situacao'), 'aria-label': 'Situação' }) : null);

  const linhas = lista.map(m => {
    const st = situacaoModelo(m).id;
    const acoes = [el('button', { class: 'btn ghost sm', type: 'button', onclick: (e) => { e.stopPropagation(); aberto = aberto === m.id ? null : m.id; rerender(); } }, aberto === m.id ? 'Fechar' : 'Ver')];
    if (edita && st === 'rascunho') {
      acoes.push(el('button', { class: 'btn ghost sm', type: 'button', onclick: (e) => { e.stopPropagation(); rasc = structuredClone(m); rerender(); } }, 'Editar'));
      acoes.push(el('button', { class: 'btn primario sm', type: 'button', onclick: (e) => { e.stopPropagation(); publicar(s, m, todos); } }, 'Publicar'));
    }
    if (edita && st === 'vigente')
      acoes.push(el('button', { class: 'btn ghost sm', type: 'button', onclick: (e) => { e.stopPropagation(); novaVersao(s, m, rerender); } }, 'Nova versão'));
    return el('tr', { onclick: () => { aberto = aberto === m.id ? null : m.id; rerender(); } },
      el('td', { class: 'objeto' }, el('strong', {}, m.nome), el('span', { class: 'sub' }, tipoAtivoNome(m.tipoAtivo))),
      el('td', {}, m.disciplina || '—'),
      el('td', {}, rotuloPeriodicidade(m.periodicidade)),
      el('td', { class: 'num' }, String((m.itens || []).length)),
      el('td', { class: 'num' }, `v${m.versao}`),
      el('td', {}, selo(m)),
      el('td', {}, el('div', { class: 'acoes-linha' }, acoes)));
  });

  const detalhe = aberto ? todos.find(m => m.id === aberto) : null;

  return frag(
    el('div', { class: 'hero' },
      el('div', {},
        el('h1', {}, 'Modelos de verificação'),
        el('p', { class: 'sub' }, edita
          ? 'Checklists com periodicidade, por tipo de equipamento ou instalação. Os campi associam os modelos vigentes aos seus ativos.'
          : 'Checklists publicados pela Seção de Engenharia. Associe-os aos ativos do campus em Manutenção → Ativos.')),
      edita ? el('div', { class: 'hero-acoes' },
        el('button', { class: 'btn primario', type: 'button', onclick: () => {
          rasc = { nome: '', tipoAtivo: '', disciplina: null, periodicidade: { n: 1, unidade: 'mes' }, baseNormativa: '', orientacoes: '', itens: [novoItem()] };
          rerender();
        } }, '+ Novo modelo')) : null),
    el('section', { class: 'card' },
      filtros,
      el('div', { class: 'tabela-wrap' }, el('table', { class: 'tabela' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Modelo'), el('th', {}, 'Disciplina'), el('th', {}, 'Periodicidade'),
          el('th', { class: 'num' }, 'Itens'), el('th', { class: 'num' }, 'Versão'), el('th', {}, 'Situação'), el('th', {}, ''))),
        el('tbody', {}, linhas.length ? linhas
          : el('tr', {}, el('td', { colspan: 7, class: 'vazio' }, todos.length ? 'Nenhum modelo com esses filtros.' : 'Nenhum modelo cadastrado ainda.')))))),
    detalhe ? cartaoDetalhe(s, detalhe, edita, rerender) : null);
}

// ---------------------------------------------------------------------------
function cartaoDetalhe(s, m, edita, rerender) {
  const st = situacaoModelo(m).id;
  const rot = { conforme: 'Conforme / Não conforme', medida: 'Medida', texto: 'Texto livre' };
  return el('section', { class: 'card' },
    el('div', { class: 'card-cab' },
      el('h2', {}, m.nome, ' ', el('span', { class: 'sub' }, `v${m.versao}`)), selo(m)),
    el('div', { class: 'linha-info' }, el('span', { class: 'linha-rotulo' }, 'Tipo de ativo'), el('span', { class: 'linha-valor' }, tipoAtivoNome(m.tipoAtivo))),
    el('div', { class: 'linha-info' }, el('span', { class: 'linha-rotulo' }, 'Disciplina'), el('span', { class: 'linha-valor' }, m.disciplina || '—')),
    el('div', { class: 'linha-info' }, el('span', { class: 'linha-rotulo' }, 'Periodicidade'), el('span', { class: 'linha-valor' }, rotuloPeriodicidade(m.periodicidade))),
    m.baseNormativa ? el('div', { class: 'linha-info' }, el('span', { class: 'linha-rotulo' }, 'Base normativa'), el('span', { class: 'linha-valor' }, m.baseNormativa)) : null,
    el('div', { class: 'linha-info' }, el('span', { class: 'linha-rotulo' }, 'Autoria'),
      el('span', { class: 'linha-valor' }, `${m.autor?.nome || '—'}${m.publicadoEm ? ' · publicado em ' + fmtData(m.publicadoEm) : ''}`)),
    m.orientacoes ? el('div', { class: 'detalhe-desc' }, el('h3', {}, 'Orientações de segurança e execução'), el('p', {}, m.orientacoes)) : null,
    el('h3', {}, `Itens de verificação (${(m.itens || []).length})`),
    el('ol', { class: 'manut-itens' }, (m.itens || []).map(i => el('li', {},
      el('span', {}, i.texto),
      el('span', { class: 'sub' }, ` — ${rot[i.resposta] || i.resposta}${i.resposta === 'medida' && i.unidade ? ' (' + i.unidade + ')' : ''}${i.exigeFoto ? ' · foto obrigatória' : ''}`)))),
    edita ? el('div', { class: 'form-acoes' },
      st === 'rascunho' ? el('button', { class: 'btn ghost perigo sm', type: 'button', onclick: async () => {
        if (!await confirmar('Excluir rascunho?', `O rascunho “${m.nome}” (v${m.versao}) será excluído.`, { ok: 'Excluir', perigo: true })) return;
        try { await s.excluirModelo(m.id); aberto = null; toast('Rascunho excluído.'); rerender(); }
        catch (e) { toast(e.message || 'Falha ao excluir.', 'erro'); }
      } }, 'Excluir rascunho') : null,
      st === 'vigente' ? el('button', { class: 'btn ghost perigo sm', type: 'button', onclick: async () => {
        if (!await confirmar('Arquivar modelo?', `“${m.nome}” deixa de ser oferecido para novos ativos. Verificações já realizadas são preservadas; ativos que o utilizam ficam sem modelo vigente.`, { ok: 'Arquivar', perigo: true })) return;
        try { await s.arquivarModelo(m.id); toast('Modelo arquivado.'); rerender(); }
        catch (e) { toast(e.message || 'Falha ao arquivar.', 'erro'); }
      } }, 'Arquivar') : null) : null);
}

async function publicar(s, m, todos) {
  const anterior = todos.find(x => x.familia === m.familia && x.vigente && x.id !== m.id);
  const ok = await confirmar('Publicar modelo?',
    anterior
      ? `A versão ${m.versao} substitui a versão ${anterior.versao} a partir das próximas verificações. Depois de publicada, a versão não pode mais ser editada.`
      : 'O modelo fica disponível para os campi associarem aos seus ativos. Depois de publicado, só pode ser alterado por uma nova versão.',
    { ok: 'Publicar' });
  if (!ok) return;
  try { await s.publicarModelo(m.id); toast('Modelo publicado.'); }
  catch (e) { toast(e.message || 'Falha ao publicar.', 'erro'); }
}

async function novaVersao(s, m, rerender) {
  try {
    const id = await s.novaVersaoModelo(m.id);
    const novo = s.listModelos().find(x => x.id === id);
    if (novo) rasc = structuredClone(novo);
    toast('Rascunho da nova versão criado — edite e publique.');
    rerender();
  } catch (e) { toast(e.message || 'Falha ao criar a nova versão.', 'erro'); }
}

// ---------------------------------------------------------------------------
// Formulário (rascunho). Os campos gravam direto em `rasc`; só a lista de itens
// pede rerender (incluir, remover, reordenar, trocar o tipo de resposta).
function formModelo(s, rerender) {
  const m = rasc;
  const inNome = el('input', { type: 'text', maxlength: 120, required: true, value: m.nome || '', oninput: (e) => { m.nome = e.target.value; } });
  const selTipo = select(TIPOS_ATIVO, { value: m.tipoAtivo || '', required: true, onchange: (e) => {
    m.tipoAtivo = e.target.value;
    const t = tipoAtivo(m.tipoAtivo);
    if (t && t.disciplina && !m.disciplina) { m.disciplina = t.disciplina; rerender(); }
  } });
  const selDisc = select(DISCIPLINAS, { value: m.disciplina || '', placeholder: 'Sem disciplina específica', onchange: (e) => { m.disciplina = e.target.value || null; } });
  const rotulo = el('span', { class: 'campo-hint' }, rotuloPeriodicidade(m.periodicidade));
  const inN = el('input', { type: 'number', min: 1, max: 120, step: 1, value: m.periodicidade?.n ?? 1, oninput: (e) => {
    m.periodicidade = { ...m.periodicidade, n: Math.round(Number(e.target.value) || 1) }; rotulo.textContent = rotuloPeriodicidade(m.periodicidade);
  } });
  const selUn = select(UNIDADES_PERIODO, { value: m.periodicidade?.unidade || 'mes', placeholder: null, onchange: (e) => {
    m.periodicidade = { ...m.periodicidade, unidade: e.target.value }; rotulo.textContent = rotuloPeriodicidade(m.periodicidade);
  } });
  const inBase = el('input', { type: 'text', maxlength: 300, value: m.baseNormativa || '', placeholder: 'Ex.: ABNT NBR 5674; NR-10', oninput: (e) => { m.baseNormativa = e.target.value; } });
  const txOri = el('textarea', { rows: 3, maxlength: 2000, placeholder: 'EPI, bloqueios, condições para a verificação…', oninput: (e) => { m.orientacoes = e.target.value; } });
  txOri.value = m.orientacoes || '';

  const mover = (i, d) => { const j = i + d; if (j < 0 || j >= m.itens.length) return; [m.itens[i], m.itens[j]] = [m.itens[j], m.itens[i]]; rerender(); };
  const itens = m.itens.map((it, i) => el('div', { class: 'item-linha' },
    el('span', { class: 'item-num', 'aria-hidden': 'true' }, String(i + 1)),
    el('input', { type: 'text', maxlength: 300, value: it.texto || '', placeholder: 'O que verificar', 'aria-label': `Item ${i + 1}`, oninput: (e) => { it.texto = e.target.value; } }),
    el('div', { class: 'item-resp' },
      select(TIPOS_RESPOSTA, { value: it.resposta, placeholder: null, 'aria-label': `Tipo de resposta do item ${i + 1}`, onchange: (e) => { it.resposta = e.target.value; rerender(); } }),
      it.resposta === 'medida' ? el('input', { type: 'text', maxlength: 20, value: it.unidade || '', placeholder: 'Unidade (ex.: °C, V)', 'aria-label': `Unidade do item ${i + 1}`, oninput: (e) => { it.unidade = e.target.value; } }) : null),
    el('div', { class: 'item-acoes' },
      el('label', { class: 'chip-check' }, el('input', { type: 'checkbox', ...(it.exigeFoto ? { checked: true } : {}), onchange: (e) => { it.exigeFoto = e.target.checked; } }), ' Foto'),
      el('button', { class: 'btn ghost sm', type: 'button', title: 'Subir', 'aria-label': `Subir item ${i + 1}`, ...(i === 0 ? { disabled: true } : {}), onclick: () => mover(i, -1) }, '↑'),
      el('button', { class: 'btn ghost sm', type: 'button', title: 'Descer', 'aria-label': `Descer item ${i + 1}`, ...(i === m.itens.length - 1 ? { disabled: true } : {}), onclick: () => mover(i, 1) }, '↓'),
      el('button', { class: 'btn ghost perigo sm', type: 'button', title: 'Remover', 'aria-label': `Remover item ${i + 1}`, onclick: () => { m.itens.splice(i, 1); rerender(); } }, '✕'))));

  const salvar = async () => {
    const dados = normalizarModelo(m);
    const erro = validarModelo(dados);
    if (erro) { toast(erro, 'erro'); return; }
    try {
      await s.salvarModelo({ ...m, ...dados });
      rasc = null;
      toast('Rascunho salvo — publique para disponibilizar aos campi.');
      rerender();
    } catch (e) { toast(e.message || 'Falha ao salvar.', 'erro'); }
  };

  return frag(
    el('button', { class: 'voltar btn-link', type: 'button', onclick: () => { rasc = null; rerender(); } }, '← Voltar aos modelos'),
    el('section', { class: 'card' },
      el('h1', {}, m.id ? `Editar rascunho — v${m.versao}` : 'Novo modelo de verificação'),
      el('p', { class: 'sub' }, 'O modelo nasce como rascunho. Só depois de publicado fica disponível para os campi.'),
      el('div', { class: 'form-grid' },
        campo('Nome do modelo *', inNome, 'Ex.: “Painel elétrico — inspeção visual”. Um mesmo equipamento pode ter vários modelos, com periodicidades diferentes.'),
        el('div', { class: 'form-linha' }, campo('Tipo de ativo *', selTipo), campo('Disciplina responsável', selDisc)),
        el('div', { class: 'form-linha' },
          el('div', { class: 'campo' }, el('span', { class: 'campo-label' }, 'Periodicidade *'),
            el('div', { class: 'periodo-linha' }, el('span', {}, 'A cada'), inN, selUn), rotulo),
          campo('Base normativa', inBase)),
        campo('Orientações de segurança e execução', txOri),
        el('div', { class: 'campo' },
          el('span', { class: 'campo-label' }, `Itens de verificação (${m.itens.length})`),
          el('div', { class: 'itens-editor' }, itens),
          el('div', {}, el('button', { class: 'btn ghost sm', type: 'button', ...(m.itens.length >= 80 ? { disabled: true } : {}), onclick: () => { m.itens.push(novoItem()); rerender(); } }, '+ Incluir item'))),
        el('div', { class: 'form-acoes' },
          el('button', { class: 'btn ghost', type: 'button', onclick: () => { rasc = null; rerender(); } }, 'Cancelar'),
          el('button', { class: 'btn primario', type: 'button', onclick: salvar }, 'Salvar rascunho')))));
}
