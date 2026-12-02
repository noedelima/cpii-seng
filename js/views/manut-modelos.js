// =============================================================================
// Manutenção — Modelos de verificação (checklists com periodicidade)
// A SENG cria, edita e publica; os campi e as empresas consultam (ADR-005).
// Cada versão publicada é imutável: alterar = "Nova versão" (rascunho) + publicar.
// O vínculo modelo × tipo de equipamento fica na CLASSE de ativo (Padrões →
// Classes de ativo); aqui ele é mostrado e pode ser ajustado ao salvar.
// =============================================================================
import { el, frag, campo, select, toast, confirmar, fmtData, debounce } from '../ui.js';
import { store } from '../store.js';
import {
  DISCIPLINAS, TIPOS_RESPOSTA, respostaNome, UNIDADES_PERIODO, rotuloPeriodicidade, rotuloFaixa, opcoesArvore,
  podeVerManut, podeEditarModelos, podeManterPadrao, disciplinasPadroes, situacaoModelo, normalizarModelo, validarModelo, novoIdItem,
} from '../manut.js';

let filtro = { classe: '', disciplina: '', situacao: 'vigentes', busca: '' };
let rasc = null;    // modelo em edição — sobrevive aos rerenders do store
let aberto = null;  // id do modelo em consulta

const novoItem = (grupo = '') => ({ id: novoIdItem(), grupo, texto: '', ajuda: '', resposta: 'conforme', unidade: '', min: null, max: null, opcoes: [], exigeFoto: false, geraOS: true });
const selo = (m) => { const st = situacaoModelo(m); return el('span', { class: `badge ${st.cor}` }, st.nome); };
const numOuVazio = (v) => (v === '' ? null : Number(v));

export function viewManutModelos(rerender) {
  const s = store();
  const user = s.user;
  if (!user) { location.hash = '#/login'; return frag(); }
  if (!podeVerManut(user)) { location.hash = '#/'; return frag(); }
  const edita = podeEditarModelos(user);
  const classes = s.listClasses();
  if (rasc && edita) return formModelo(s, rerender, classes);

  const classesDe = (familia) => classes.filter(c => (c.modelos || []).includes(familia));
  const todos = s.listModelos();
  const txt = filtro.busca.trim().toLowerCase();
  const lista = todos.filter(m => {
    const st = situacaoModelo(m).id;
    if (!edita && st !== 'vigente') return false;                       // campi/empresas: só os vigentes
    if (edita && filtro.situacao === 'vigentes' && !['vigente', 'rascunho'].includes(st)) return false;
    if (edita && filtro.situacao === 'rascunhos' && st !== 'rascunho') return false;
    if (filtro.classe && !classesDe(m.familia).some(c => c.id === filtro.classe)) return false;
    if (filtro.disciplina && m.disciplina !== filtro.disciplina) return false;
    if (txt && !`${m.nome} ${m.baseNormativa || ''} ${classesDe(m.familia).map(c => c.nome).join(' ')}`.toLowerCase().includes(txt)) return false;
    return true;
  }).sort((a, b) => (a.disciplina || 'zz').localeCompare(b.disciplina || 'zz', 'pt-BR')
    || (a.nome || '').localeCompare(b.nome || '', 'pt-BR') || (b.versao - a.versao));

  const mudar = (campoF) => (e) => { filtro = { ...filtro, [campoF]: e.target.value }; rerender(); };
  const filtros = el('div', { class: 'filtros' },
    el('input', { type: 'search', placeholder: 'Buscar modelo…', value: filtro.busca, 'aria-label': 'Buscar modelos',
      oninput: debounce((e) => { filtro = { ...filtro, busca: e.target.value }; rerender(); }, 220) }),
    select(opcoesArvore(classes), { value: filtro.classe, placeholder: 'Classe de ativo: todas', onchange: mudar('classe'), 'aria-label': 'Classe de ativo' }),
    select(DISCIPLINAS, { value: filtro.disciplina, placeholder: 'Disciplina: todas', onchange: mudar('disciplina'), 'aria-label': 'Disciplina' }),
    edita ? select([{ id: 'vigentes', nome: 'Vigentes e rascunhos' }, { id: 'rascunhos', nome: 'Só rascunhos' }, { id: 'todas', nome: 'Todas as versões' }],
      { value: filtro.situacao, placeholder: null, onchange: mudar('situacao'), 'aria-label': 'Situação' }) : null);

  const editar = (m) => { rasc = { ...structuredClone(m), classes: classesDe(m.familia).map(c => c.id) }; rerender(); };
  const linhas = lista.map(m => {
    const st = situacaoModelo(m).id;
    const cs = classesDe(m.familia);
    const mantem = edita && podeManterPadrao(user, m.disciplina);
    const acoes = [el('button', { class: 'btn ghost sm', type: 'button', onclick: (e) => { e.stopPropagation(); aberto = aberto === m.id ? null : m.id; rerender(); } }, aberto === m.id ? 'Fechar' : 'Ver')];
    if (mantem && st === 'rascunho') {
      acoes.push(el('button', { class: 'btn ghost sm', type: 'button', onclick: (e) => { e.stopPropagation(); editar(m); } }, 'Editar'));
      acoes.push(el('button', { class: 'btn primario sm', type: 'button', onclick: (e) => { e.stopPropagation(); publicar(s, m, todos); } }, 'Publicar'));
    }
    if (mantem && st === 'vigente')
      acoes.push(el('button', { class: 'btn ghost sm', type: 'button', onclick: (e) => { e.stopPropagation(); novaVersao(s, m, rerender, classesDe); } }, 'Nova versão'));
    return el('tr', { onclick: () => { aberto = aberto === m.id ? null : m.id; rerender(); } },
      el('td', { class: 'objeto' }, el('strong', {}, m.nome),
        el('span', { class: cs.length ? 'sub' : 'sub ref-acima' }, cs.length ? cs.map(c => c.nome).join(' · ') : 'Sem classe de ativo associada')),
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
          ? 'Checklists com periodicidade. Associe cada modelo às classes de ativo a que se aplica: ele passa a ser sugerido quando o campus cadastra um ativo da classe.'
          : 'Checklists publicados pela Seção de Engenharia. São sugeridos conforme a classe do ativo, em Manutenção → Ativos.')),
      edita ? el('div', { class: 'hero-acoes' },
        el('button', { class: 'btn primario', type: 'button', onclick: () => {
          rasc = { nome: '', disciplina: null, periodicidade: { n: 1, unidade: 'mes' }, baseNormativa: '', orientacoes: '', itens: [novoItem()], classes: [] };
          rerender();
        } }, '+ Novo modelo')) : null),
    el('section', { class: 'card' },
      filtros,
      el('div', { class: 'tabela-wrap' }, el('table', { class: 'tabela' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Modelo'), el('th', {}, 'Disciplina'), el('th', {}, 'Periodicidade'),
          el('th', { class: 'num' }, 'Itens'), el('th', { class: 'num' }, 'Versão'), el('th', {}, 'Situação'), el('th', {}, ''))),
        el('tbody', {}, linhas.length ? linhas
          : el('tr', {}, el('td', { colspan: 7, class: 'vazio' }, todos.length ? 'Nenhum modelo com esses filtros.' : 'Nenhum modelo cadastrado ainda.')))))),
    detalhe ? cartaoDetalhe(s, detalhe, edita && podeManterPadrao(user, detalhe.disciplina), rerender, classesDe(detalhe.familia), editar) : null);
}

// ---------------------------------------------------------------------------
function cartaoDetalhe(s, m, edita, rerender, cs, editar) {
  const st = situacaoModelo(m).id;
  const info = (rot, val) => el('div', { class: 'linha-info' }, el('span', { class: 'linha-rotulo' }, rot), el('span', { class: 'linha-valor' }, val));
  const descItem = (i) => {
    const partes = [respostaNome(i.resposta)];
    const faixa = rotuloFaixa(i);
    if (faixa) partes.push(`admissível: ${faixa}`);
    if (i.resposta === 'escolha' && (i.opcoes || []).length) partes.push(i.opcoes.join(' / '));
    if (i.exigeFoto) partes.push('foto obrigatória');
    if (i.geraOS === false && i.resposta !== 'texto') partes.push('não gera OS');
    return ` — ${partes.join(' · ')}`;
  };
  // Itens agrupados na ordem em que os grupos aparecem.
  const grupos = [];
  for (const i of (m.itens || [])) {
    const g = i.grupo || '';
    let alvo = grupos.find(x => x.nome === g);
    if (!alvo) { alvo = { nome: g, itens: [] }; grupos.push(alvo); }
    alvo.itens.push(i);
  }
  return el('section', { class: 'card' },
    el('div', { class: 'card-cab' },
      el('h2', {}, m.nome, ' ', el('span', { class: 'sub' }, `v${m.versao}`)), selo(m)),
    info('Classes de ativo', cs.length ? cs.map(c => c.nome).join(' · ') : 'Nenhuma — o modelo não é sugerido em nenhum cadastro.'),
    info('Disciplina', m.disciplina || '—'),
    info('Periodicidade', rotuloPeriodicidade(m.periodicidade)),
    m.baseNormativa ? info('Base normativa', m.baseNormativa) : null,
    info('Autoria', `${m.autor?.nome || '—'}${m.publicadoEm ? ' · publicado em ' + fmtData(m.publicadoEm) : ''}`),
    m.orientacoes ? el('div', { class: 'detalhe-desc' }, el('h3', {}, 'Orientações de segurança e execução'), el('p', {}, m.orientacoes)) : null,
    el('h3', {}, `Itens de verificação (${(m.itens || []).length})`),
    grupos.map(g => frag(
      g.nome ? el('h4', { class: 'grupo-titulo' }, g.nome) : null,
      el('ol', { class: 'manut-itens' }, g.itens.map(i => el('li', {},
        el('span', {}, i.texto), el('span', { class: 'sub' }, descItem(i)),
        i.ajuda ? el('span', { class: 'sub item-ajuda' }, i.ajuda) : null))))),
    edita ? el('div', { class: 'form-acoes' },
      el('button', { class: 'btn ghost sm', type: 'button', onclick: () => {
        rasc = { ...structuredClone(m), id: undefined, familia: undefined, versao: undefined, status: undefined, nome: `${m.nome} (cópia)`,
          itens: m.itens.map(i => ({ ...i, id: novoIdItem() })), classes: cs.map(c => c.id) };
        rerender();
      } }, 'Duplicar'),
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

async function novaVersao(s, m, rerender, classesDe) {
  try {
    const id = await s.novaVersaoModelo(m.id);
    const novo = s.listModelos().find(x => x.id === id);
    if (novo) rasc = { ...structuredClone(novo), classes: classesDe(m.familia).map(c => c.id) };
    toast('Rascunho da nova versão criado — edite e publique.');
    rerender();
  } catch (e) { toast(e.message || 'Falha ao criar a nova versão.', 'erro'); }
}

// ---------------------------------------------------------------------------
// Formulário (rascunho). Os campos gravam direto em `rasc`; só a lista de itens
// pede rerender (incluir, remover, reordenar, trocar o tipo de resposta).
function formModelo(s, rerender, classes) {
  const m = rasc;
  const inNome = el('input', { type: 'text', maxlength: 120, required: true, value: m.nome || '', 'aria-label': 'Nome do modelo', oninput: (e) => { m.nome = e.target.value; } });
  const chefia = ['chefe', 'admin'].includes(s.user.role);
  const minhasDisc = disciplinasPadroes(s.user);
  if (!chefia && !m.disciplina && minhasDisc.length === 1) m.disciplina = minhasDisc[0];
  const selDisc = select(minhasDisc, { value: m.disciplina || '', placeholder: chefia ? 'Sem disciplina específica' : 'Selecione a disciplina…', 'aria-label': 'Disciplina responsável', onchange: (e) => { m.disciplina = e.target.value || null; } });
  const rotulo = el('span', { class: 'campo-hint' }, rotuloPeriodicidade(m.periodicidade));
  const inN = el('input', { type: 'number', min: 1, max: 120, step: 1, value: m.periodicidade?.n ?? 1, 'aria-label': 'Periodicidade — quantidade', oninput: (e) => {
    m.periodicidade = { ...m.periodicidade, n: Math.round(Number(e.target.value) || 1) }; rotulo.textContent = rotuloPeriodicidade(m.periodicidade);
  } });
  const selUn = select(UNIDADES_PERIODO, { value: m.periodicidade?.unidade || 'mes', placeholder: null, 'aria-label': 'Periodicidade — unidade', onchange: (e) => {
    m.periodicidade = { ...m.periodicidade, unidade: e.target.value }; rotulo.textContent = rotuloPeriodicidade(m.periodicidade);
  } });
  const inBase = el('input', { type: 'text', maxlength: 300, value: m.baseNormativa || '', placeholder: 'Ex.: ABNT NBR 5674; NR-10', oninput: (e) => { m.baseNormativa = e.target.value; } });
  const txOri = el('textarea', { rows: 3, maxlength: 2000, placeholder: 'EPI, bloqueios, condições para a verificação…', oninput: (e) => { m.orientacoes = e.target.value; } });
  txOri.value = m.orientacoes || '';

  // Classes de ativo a que o modelo se aplica (grava na classe, ao salvar).
  const marcaClasse = (id) => (e) => { m.classes = e.target.checked ? [...new Set([...(m.classes || []), id])] : (m.classes || []).filter(x => x !== id); };
  const listaClasses = opcoesArvore(classes.filter(c => c.ativa !== false)).map(c => el('label', { class: 'opcao-linha' },
    el('input', { type: 'checkbox', checked: (m.classes || []).includes(c.id), 'aria-label': `Classe ${(classes.find(x => x.id === c.id) || {}).nome || c.nome.trim()}`, onchange: marcaClasse(c.id),
      disabled: !podeManterPadrao(s.user, (classes.find(x => x.id === c.id) || {}).disciplina || null) }),
    el('span', {}, c.nome)));

  const mover = (i, d) => { const j = i + d; if (j < 0 || j >= m.itens.length) return; [m.itens[i], m.itens[j]] = [m.itens[j], m.itens[i]]; rerender(); };
  const itens = m.itens.map((it, i) => el('div', { class: 'item-linha' },
    el('span', { class: 'item-num', 'aria-hidden': 'true' }, String(i + 1)),
    el('input', { type: 'text', maxlength: 300, value: it.texto || '', placeholder: 'O que verificar', 'aria-label': `Item ${i + 1}`, oninput: (e) => { it.texto = e.target.value; } }),
    el('div', { class: 'item-resp' },
      select(TIPOS_RESPOSTA, { value: it.resposta, placeholder: null, 'aria-label': `Tipo de resposta do item ${i + 1}`, onchange: (e) => { it.resposta = e.target.value; rerender(); } })),
    el('div', { class: 'item-acoes' },
      el('button', { class: 'btn ghost sm', type: 'button', title: 'Subir', 'aria-label': `Subir item ${i + 1}`, disabled: i === 0, onclick: () => mover(i, -1) }, '↑'),
      el('button', { class: 'btn ghost sm', type: 'button', title: 'Descer', 'aria-label': `Descer item ${i + 1}`, disabled: i === m.itens.length - 1, onclick: () => mover(i, 1) }, '↓'),
      el('button', { class: 'btn ghost perigo sm', type: 'button', title: 'Remover', 'aria-label': `Remover item ${i + 1}`, onclick: () => { m.itens.splice(i, 1); rerender(); } }, '✕')),
    el('div', { class: 'item-extra' },
      el('input', { type: 'text', maxlength: 60, class: 'curto', value: it.grupo || '', placeholder: 'Grupo (opcional)', 'aria-label': `Grupo do item ${i + 1}`, oninput: (e) => { it.grupo = e.target.value; } }),
      it.resposta === 'medida' ? frag(
        el('input', { type: 'text', maxlength: 20, class: 'curto', value: it.unidade || '', placeholder: 'Unidade (°C, V…)', 'aria-label': `Unidade do item ${i + 1}`, oninput: (e) => { it.unidade = e.target.value; } }),
        el('input', { type: 'number', step: 'any', class: 'curto', value: it.min ?? '', placeholder: 'Mínimo', 'aria-label': `Mínimo admissível do item ${i + 1}`, oninput: (e) => { it.min = numOuVazio(e.target.value); } }),
        el('input', { type: 'number', step: 'any', class: 'curto', value: it.max ?? '', placeholder: 'Máximo', 'aria-label': `Máximo admissível do item ${i + 1}`, oninput: (e) => { it.max = numOuVazio(e.target.value); } })) : null,
      it.resposta === 'escolha' ? el('input', { type: 'text', maxlength: 400, value: (it.opcoes || []).join('; '), placeholder: 'Opções separadas por ponto e vírgula', 'aria-label': `Opções do item ${i + 1}`,
        oninput: (e) => { it.opcoes = e.target.value.split(';').map(o => o.trim()).filter(Boolean); } }) : null,
      el('input', { type: 'text', maxlength: 300, value: it.ajuda || '', placeholder: 'Orientação para quem executa (opcional)', 'aria-label': `Orientação do item ${i + 1}`, oninput: (e) => { it.ajuda = e.target.value; } }),
      el('label', { class: 'chip-check' }, el('input', { type: 'checkbox', checked: !!it.exigeFoto, 'aria-label': `Foto obrigatória no item ${i + 1}`, onchange: (e) => { it.exigeFoto = e.target.checked; } }), ' Foto obrigatória'),
      it.resposta !== 'texto' ? el('label', { class: 'chip-check', title: 'Quando o item for marcado como não conforme, o Portal propõe a abertura de uma ordem de serviço' },
        el('input', { type: 'checkbox', checked: it.geraOS !== false, 'aria-label': `Não conformidade do item ${i + 1} gera OS`, onchange: (e) => { it.geraOS = e.target.checked; } }), ' Não conformidade gera OS') : null)));

  const salvar = async () => {
    const dados = normalizarModelo(m);
    const erro = validarModelo(dados);
    if (erro) { toast(erro, 'erro'); return; }
    try {
      await s.salvarModelo({ ...(m.id ? { id: m.id, familia: m.familia, versao: m.versao } : {}), ...dados }, m.classes || []);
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
        el('div', { class: 'form-linha' },
          el('div', { class: 'campo' }, el('span', { class: 'campo-label' }, 'Periodicidade *'),
            el('div', { class: 'periodo-linha' }, el('span', {}, 'A cada'), inN, selUn), rotulo),
          campo('Disciplina responsável', selDisc)),
        campo('Base normativa', inBase),
        campo('Orientações de segurança e execução', txOri),
        el('div', { class: 'campo' },
          el('span', { class: 'campo-label' }, 'Classes de ativo a que se aplica'),
          el('span', { class: 'campo-hint' }, classes.length
            ? 'O modelo é sugerido automaticamente no cadastro dos ativos das classes marcadas.'
            : 'Ainda não há classes de ativo. Cadastre-as em Padrões → Classes de ativo.'),
          el('div', { class: 'opcoes-lista' }, listaClasses)),
        el('div', { class: 'campo' },
          el('span', { class: 'campo-label' }, `Itens de verificação (${m.itens.length})`),
          el('span', { class: 'campo-hint' }, 'Em itens de medida, a faixa admissível (mínimo e máximo) marca o item como não conforme automaticamente.'),
          el('div', { class: 'itens-editor' }, itens),
          el('div', {}, el('button', { class: 'btn ghost sm', type: 'button', disabled: m.itens.length >= 80,
            onclick: () => { m.itens.push(novoItem(m.itens.length ? m.itens[m.itens.length - 1].grupo : '')); rerender(); } }, '+ Incluir item'))),
        el('div', { class: 'form-acoes' },
          el('button', { class: 'btn ghost', type: 'button', onclick: () => { rasc = null; rerender(); } }, 'Cancelar'),
          el('button', { class: 'btn primario', type: 'button', onclick: salvar }, 'Salvar rascunho')))));
}
