// =============================================================================
// Manutenção — Classes de ativo (padrão da SENG)
// A classe é a "ficha-modelo" de um tipo de equipamento ou instalação: define a
// sigla do código, a criticidade padrão, os campos da ficha técnica e os modelos
// de verificação que se aplicam. O campus só escolhe a classe ao cadastrar o ativo.
// Árvore de profundidade livre (ex.: Instalações elétricas › Quadro elétrico).
// =============================================================================
import { el, frag, campo, select, toast, confirmar, debounce } from '../ui.js';
import { store } from '../store.js';
import {
  DISCIPLINAS, CRITICIDADES, criticidadeNome, TIPOS_CAMPO, emArvore, opcoesArvore, descendentes, caminho,
  rotuloPeriodicidade, podeVerManut, podeEditarClasses, podeManterPadrao, disciplinasPadroes, normalizarClasse, validarClasse, novoIdItem,
} from '../manut.js';

let filtro = { disciplina: '', busca: '', inativas: false };
let rasc = null; // classe em edição — sobrevive aos rerenders do store

const novoCampo = () => ({ id: novoIdItem('f'), rotulo: '', tipo: 'texto', unidade: '', opcoes: [], obrigatorio: false });
const classeVazia = (pai = null, base = null) => ({ nome: '', sigla: '', disciplina: base?.disciplina || null, pai,
  criticidade: base?.criticidade || 'media', descricao: '', ativa: true, campos: [], modelos: [] });

export function viewManutClasses(rerender) {
  const s = store();
  const user = s.user;
  if (!user) { location.hash = '#/login'; return frag(); }
  if (!podeVerManut(user)) { location.hash = '#/'; return frag(); }
  const edita = podeEditarClasses(user);
  const todas = s.listClasses();
  const modelos = s.listModelos();
  if (rasc && edita) return formClasse(s, user, rerender, todas, modelos);

  const ativos = s.listAtivos();
  const usos = (id) => ativos.filter(a => a.classe === id).length;
  const vigente = (familia) => modelos.find(m => m.familia === familia && m.vigente) || null;
  const txt = filtro.busca.trim().toLowerCase();
  const visiveis = todas.filter(c => edita ? (filtro.inativas || c.ativa !== false) : c.ativa !== false);
  const linhasArvore = emArvore(visiveis).filter(c =>
    (!filtro.disciplina || c.disciplina === filtro.disciplina)
    && (!txt || `${c.nome} ${c.sigla} ${c.descricao || ''}`.toLowerCase().includes(txt)));
  const filtrando = !!(filtro.disciplina || txt);

  const linhas = linhasArvore.map(c => {
    const ms = (c.modelos || []).map(vigente).filter(Boolean);
    const mantem = edita && podeManterPadrao(user, c.disciplina);   // só a disciplina para a qual a pessoa foi destacada
    return el('tr', mantem ? { onclick: () => { rasc = structuredClone(todas.find(x => x.id === c.id)); rerender(); } } : { class: 'sem-clique' },
      el('td', { class: `objeto nv-${filtrando ? 0 : Math.min(c.nivel, 6)}` },
        el('strong', {}, c.nome), ' ', el('span', { class: 'sub mono' }, c.sigla),
        filtrando && c.pai ? el('span', { class: 'sub' }, caminho(todas, c.pai)) : null),
      el('td', {}, c.disciplina || '—'),
      el('td', {}, criticidadeNome(c.criticidade)),
      el('td', {}, (c.campos || []).length
        ? el('span', { class: 'sub', title: c.campos.map(f => f.rotulo).join(' · ') }, c.campos.map(f => f.rotulo).slice(0, 3).join(' · ') + (c.campos.length > 3 ? ` +${c.campos.length - 3}` : ''))
        : el('span', { class: 'sub' }, '—')),
      el('td', {}, ms.length
        ? el('div', { class: 'planos-celula' }, ms.map(m => el('span', { class: 'plano-item' }, m.nome, el('span', { class: 'sub' }, ` · ${rotuloPeriodicidade(m.periodicidade)}`))))
        : el('span', { class: 'sub' }, 'Nenhum')),
      el('td', { class: 'num' }, String(usos(c.id))),
      edita ? el('td', {}, c.ativa === false ? el('span', { class: 'badge st-suspenso' }, 'Inativa') : el('span', { class: 'badge st-atendimento' }, 'Ativa')) : null,
      edita ? el('td', {}, !mantem ? null : el('div', { class: 'acoes-linha' },
        el('button', { class: 'btn ghost sm', type: 'button', title: 'Criar uma subclasse dentro desta', onclick: (e) => { e.stopPropagation(); rasc = classeVazia(c.id, c); rerender(); } }, '+ Subclasse'),
        el('button', { class: 'btn ghost sm', type: 'button', onclick: (e) => { e.stopPropagation(); rasc = structuredClone(todas.find(x => x.id === c.id)); rerender(); } }, 'Editar'))) : null);
  });
  const colunas = edita ? 8 : 6;

  return frag(
    el('div', { class: 'hero' },
      el('div', {},
        el('h1', {}, 'Classes de ativo'),
        el('p', { class: 'sub' }, edita
          ? 'Padrão técnico de cada tipo de equipamento ou instalação: sigla do código, criticidade, campos da ficha e modelos de verificação aplicáveis. Os campi escolhem a classe ao cadastrar um ativo.'
          : 'Tipos de equipamento e instalação definidos pela Seção de Engenharia, com os modelos de verificação aplicáveis a cada um.')),
      edita ? el('div', { class: 'hero-acoes' },
        el('button', { class: 'btn primario', type: 'button', onclick: () => { rasc = classeVazia(); rerender(); } }, '+ Nova classe')) : null),
    el('section', { class: 'card' },
      el('div', { class: 'filtros' },
        el('input', { type: 'search', placeholder: 'Buscar classe ou sigla…', value: filtro.busca, 'aria-label': 'Buscar classes',
          oninput: debounce((e) => { filtro = { ...filtro, busca: e.target.value }; rerender(); }, 220) }),
        select(DISCIPLINAS, { value: filtro.disciplina, placeholder: 'Disciplina: todas', 'aria-label': 'Disciplina', onchange: (e) => { filtro = { ...filtro, disciplina: e.target.value }; rerender(); } }),
        edita ? el('label', { class: 'chip-check' }, el('input', { type: 'checkbox', checked: filtro.inativas, onchange: (e) => { filtro = { ...filtro, inativas: e.target.checked }; rerender(); } }), ' Mostrar inativas') : null),
      el('div', { class: 'tabela-wrap' }, el('table', { class: 'tabela' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Classe'), el('th', {}, 'Disciplina'), el('th', {}, 'Criticidade'), el('th', {}, 'Ficha técnica'),
          el('th', {}, 'Modelos de verificação'), el('th', { class: 'num' }, 'Ativos'), edita ? el('th', {}, 'Situação') : null, edita ? el('th', {}, '') : null)),
        el('tbody', {}, linhas.length ? linhas
          : el('tr', { class: 'sem-clique' }, el('td', { colspan: colunas, class: 'vazio' }, todas.length ? 'Nenhuma classe com esses filtros.' : 'Nenhuma classe cadastrada ainda.')))))));
}

// ---------------------------------------------------------------------------
function formClasse(s, user, rerender, todas, modelos) {
  const c = rasc;
  const novo = !c.id;
  const set = (k) => (e) => { c[k] = e.target.value; };
  const bloqueadas = novo ? new Set() : descendentes(todas, c.id);
  const opcoesPai = opcoesArvore(todas.filter(x => !bloqueadas.has(x.id)));

  const inNome = el('input', { type: 'text', maxlength: 120, required: true, value: c.nome || '', placeholder: 'Ex.: Quadro / painel elétrico', oninput: set('nome') });
  const inSigla = el('input', { type: 'text', maxlength: 6, required: true, class: 'mono', value: c.sigla || '', placeholder: 'Ex.: QD', oninput: (e) => { c.sigla = e.target.value.toUpperCase(); } });
  const selPai = select(opcoesPai, { value: c.pai || '', placeholder: 'Nenhuma (classe de primeiro nível)', onchange: (e) => { c.pai = e.target.value || null; } });
  const chefia = ['chefe', 'admin'].includes(user.role);
  const minhasDisc = disciplinasPadroes(user);
  if (!chefia && !c.disciplina && minhasDisc.length === 1) c.disciplina = minhasDisc[0];
  const selDisc = select(minhasDisc, { value: c.disciplina || '', placeholder: chefia ? 'Sem disciplina específica' : 'Selecione a disciplina…', 'aria-label': 'Disciplina responsável', onchange: (e) => { c.disciplina = e.target.value || null; } });
  const selCrit = select(CRITICIDADES, { value: c.criticidade || 'media', placeholder: null, onchange: set('criticidade') });
  const txDesc = el('textarea', { rows: 2, maxlength: 600, placeholder: 'O que entra nesta classe (opcional)', oninput: set('descricao') });
  txDesc.value = c.descricao || '';

  // --- Campos da ficha técnica ---
  const mover = (i, d) => { const j = i + d; if (j < 0 || j >= c.campos.length) return; [c.campos[i], c.campos[j]] = [c.campos[j], c.campos[i]]; rerender(); };
  const campos = c.campos.map((f, i) => el('div', { class: 'campo-linha' },
    el('input', { type: 'text', maxlength: 60, value: f.rotulo || '', placeholder: 'Nome do campo (ex.: Potência)', 'aria-label': `Campo ${i + 1}`, oninput: (e) => { f.rotulo = e.target.value; } }),
    select(TIPOS_CAMPO, { value: f.tipo, placeholder: null, 'aria-label': `Tipo do campo ${i + 1}`, onchange: (e) => { f.tipo = e.target.value; rerender(); } }),
    f.tipo === 'numero' ? el('input', { type: 'text', maxlength: 20, value: f.unidade || '', placeholder: 'Unidade (ex.: kVA)', 'aria-label': `Unidade do campo ${i + 1}`, oninput: (e) => { f.unidade = e.target.value; } })
      : f.tipo === 'escolha' ? el('input', { type: 'text', maxlength: 400, value: (f.opcoes || []).join('; '), placeholder: 'Opções separadas por ponto e vírgula', 'aria-label': `Opções do campo ${i + 1}`, oninput: (e) => { f.opcoes = e.target.value.split(';').map(o => o.trim()).filter(Boolean); } })
      : el('span', {}),
    el('div', { class: 'item-acoes' },
      el('label', { class: 'chip-check' }, el('input', { type: 'checkbox', checked: !!f.obrigatorio, onchange: (e) => { f.obrigatorio = e.target.checked; } }), ' Obrigatório'),
      el('button', { class: 'btn ghost sm', type: 'button', 'aria-label': `Subir campo ${i + 1}`, disabled: i === 0, onclick: () => mover(i, -1) }, '↑'),
      el('button', { class: 'btn ghost sm', type: 'button', 'aria-label': `Descer campo ${i + 1}`, disabled: i === c.campos.length - 1, onclick: () => mover(i, 1) }, '↓'),
      el('button', { class: 'btn ghost perigo sm', type: 'button', 'aria-label': `Remover campo ${i + 1}`, onclick: () => { c.campos.splice(i, 1); rerender(); } }, '✕'))));

  // --- Modelos de verificação aplicáveis (uma opção por família) ---
  const familias = new Map();
  for (const m of modelos) {
    if (m.status === 'arquivado') continue;
    const atual = familias.get(m.familia);
    if (!atual || (m.vigente && !atual.vigente) || (!atual.vigente && m.versao > atual.versao)) familias.set(m.familia, m);
  }
  const opcoesModelos = [...familias.values()].sort((a, b) => (a.disciplina === c.disciplina ? 0 : 1) - (b.disciplina === c.disciplina ? 0 : 1)
    || (a.nome || '').localeCompare(b.nome || '', 'pt-BR'));
  const marcaModelo = (familia) => (e) => {
    c.modelos = e.target.checked ? [...new Set([...(c.modelos || []), familia])] : (c.modelos || []).filter(x => x !== familia);
  };
  const listaModelos = opcoesModelos.map(m => el('label', { class: 'opcao-linha' },
    el('input', { type: 'checkbox', checked: (c.modelos || []).includes(m.familia), 'aria-label': m.nome, onchange: marcaModelo(m.familia) }),
    el('span', {}, el('strong', {}, m.nome),
      el('span', { class: 'sub' }, ` · ${rotuloPeriodicidade(m.periodicidade)}${m.disciplina ? ' · ' + m.disciplina : ''}${m.vigente ? '' : ' · ainda em rascunho'}`))));

  const salvar = async () => {
    const dados = normalizarClasse(c);
    const erro = validarClasse(dados, todas, c.id || null);
    if (erro) { toast(erro, 'erro'); return; }
    try {
      await s.salvarClasse({ ...(c.id ? { id: c.id } : {}), ...dados });
      rasc = null;
      toast('Classe salva.');
      rerender();
    } catch (e) { toast(e.message || 'Falha ao salvar.', 'erro'); }
  };

  return frag(
    el('button', { class: 'voltar btn-link', type: 'button', onclick: () => { rasc = null; rerender(); } }, '← Voltar às classes'),
    el('section', { class: 'card' },
      el('h1', {}, novo ? 'Nova classe de ativo' : `Editar — ${c.nome}`),
      el('div', { class: 'form-grid' },
        el('div', { class: 'form-linha' },
          campo('Nome da classe *', inNome),
          campo('Sigla *', inSigla, 'De 2 a 6 letras ou números. Compõe o código dos ativos: CAMPUS-SIGLA-001.')),
        el('div', { class: 'form-linha' },
          campo('Classe superior', selPai, 'Use para agrupar (ex.: Instalações elétricas › Quadro elétrico).'),
          campo('Disciplina responsável', selDisc)),
        el('div', { class: 'form-linha' },
          campo('Criticidade padrão', selCrit, 'Sugerida no cadastro do ativo; o campus pode ajustar caso a caso.'),
          novo ? el('span', {}) : el('div', { class: 'campo' }, el('span', { class: 'campo-label' }, 'Situação'),
            el('label', { class: 'chip-check' }, el('input', { type: 'checkbox', checked: c.ativa !== false, onchange: (e) => { c.ativa = e.target.checked; } }), ' Disponível para novos ativos'))),
        campo('Descrição', txDesc),
        el('div', { class: 'campo' },
          el('span', { class: 'campo-label' }, `Ficha técnica — campos próprios da classe (${c.campos.length})`),
          el('span', { class: 'campo-hint' }, 'Além dos dados comuns a todo ativo (local, fabricante, modelo, série, garantia), o campus preenche estes campos.'),
          el('div', { class: 'itens-editor' }, campos),
          el('div', {}, el('button', { class: 'btn ghost sm', type: 'button', disabled: c.campos.length >= 30, onclick: () => { c.campos.push(novoCampo()); rerender(); } }, '+ Incluir campo'))),
        el('div', { class: 'campo' },
          el('span', { class: 'campo-label' }, 'Modelos de verificação aplicáveis'),
          el('span', { class: 'campo-hint' }, opcoesModelos.length
            ? 'Os modelos marcados são sugeridos automaticamente quando o campus cadastra um ativo desta classe.'
            : 'Ainda não há modelos de verificação. Crie-os em Padrões → Modelos de verificação e volte para associá-los.'),
          el('div', { class: 'opcoes-lista' }, listaModelos)),
        el('div', { class: 'form-acoes' },
          (!novo && ['chefe', 'admin'].includes(user.role)) ? el('button', { class: 'btn ghost perigo', type: 'button', onclick: async () => {
            if (!await confirmar('Excluir classe?', `“${c.nome}” será excluída. Só é possível excluir classes sem subclasses e sem ativos — para retirá-la de uso, desmarque “Disponível para novos ativos”.`, { ok: 'Excluir', perigo: true })) return;
            try { await s.excluirClasse(c.id); rasc = null; toast('Classe excluída.'); rerender(); }
            catch (e) { toast(e.message || 'Falha ao excluir.', 'erro'); }
          } }, 'Excluir') : null,
          el('button', { class: 'btn ghost', type: 'button', onclick: () => { rasc = null; rerender(); } }, 'Cancelar'),
          el('button', { class: 'btn primario', type: 'button', onclick: salvar }, 'Salvar')))));
}
