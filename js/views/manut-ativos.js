// =============================================================================
// Manutenção — Ativos (estruturas, instalações e equipamentos do campus)
// O gestor do campus (Prefeito/DIAD) cadastra o ativo escolhendo a CLASSE (padrão
// da SENG) e o LOCAL (árvore do campus). A classe traz a sigla do código, a
// criticidade, os campos da ficha técnica e os modelos de verificação sugeridos;
// o gestor confirma os modelos e informa a data-base de cada um (ADR-005).
// =============================================================================
import { el, frag, campo, select, toast, confirmar, fmtData, debounce } from '../ui.js';
import { CAMPI, campusNome } from '../config.js';
import { store } from '../store.js';
import {
  CRITICIDADES, criticidadeNome, SITUACOES_ATIVO, situacaoAtivo, emArvore, opcoesArvore, descendentes, caminho,
  rotuloPeriodicidade, gradeVerificacao, podeVerManut, podeGerirCampus, proximoCodigo,
  normalizarAtivo, validarAtivo, tsParaInput, inputParaTs,
} from '../manut.js';

let filtro = { campus: '', classe: '', local: '', situacao: 'emuso', busca: '' };
let edit = null; // ativo em edição — sobrevive aos rerenders do store

// Campi que o usuário enxerga (null = todos) → opções do seletor.
export function opcoesCampus(s) {
  const vis = s.campiManut();
  return vis === null ? CAMPI : vis.map(id => ({ id, nome: campusNome(id) }));
}

const ativoVazio = (campus) => ({ campus, nome: '', classe: '', codigo: '', localId: null, localDetalhe: '', pai: null, criticidade: 'media',
  situacao: 'operacao', identificacao: '', fabricante: '', modelo: '', serie: '', instaladoEm: null, garantiaAte: null, obs: '', ficha: {}, planos: [] });

export function viewManutAtivos(rerender) {
  const s = store();
  const user = s.user;
  if (!user) { location.hash = '#/login'; return frag(); }
  if (!podeVerManut(user)) { location.hash = '#/'; return frag(); }

  const campi = opcoesCampus(s);
  const geriveis = campi.filter(c => podeGerirCampus(user, c.id));
  const modelos = s.listModelos();
  const classes = s.listClasses();
  const locais = s.listLocais();
  const todos = s.listAtivos();
  const vigente = (familia) => modelos.find(m => m.familia === familia && m.vigente) || null;
  if (edit && geriveis.length) return formAtivo(s, user, rerender, geriveis, modelos, classes, locais, todos);

  if (filtro.campus && !campi.some(c => c.id === filtro.campus)) filtro = { ...filtro, campus: '', local: '' };
  const campusFiltro = filtro.campus || (campi.length === 1 ? campi[0].id : '');
  const locaisCampus = locais.filter(l => l.campus === campusFiltro);
  if (filtro.local && !locaisCampus.some(l => l.id === filtro.local)) filtro = { ...filtro, local: '' };
  const classeNome = (id) => (classes.find(c => c.id === id) || {}).nome || '—';
  const dentroClasse = filtro.classe ? descendentes(classes, filtro.classe) : null;
  const dentroLocal = filtro.local ? descendentes(locaisCampus, filtro.local) : null;
  const txt = filtro.busca.trim().toLowerCase();
  const lista = todos.filter(a =>
    (!filtro.campus || a.campus === filtro.campus)
    && (!dentroClasse || dentroClasse.has(a.classe))
    && (!dentroLocal || dentroLocal.has(a.localId))
    && (!filtro.situacao || (filtro.situacao === 'emuso' ? a.situacao !== 'desativado' : a.situacao === filtro.situacao))
    && (!txt || `${a.nome} ${a.codigo || ''} ${a.identificacao || ''} ${classeNome(a.classe)} ${caminho(locais, a.localId)} ${a.localDetalhe || ''}`.toLowerCase().includes(txt)))
    .sort((a, b) => campusNome(a.campus).localeCompare(campusNome(b.campus), 'pt-BR') || (a.codigo || a.nome || '').localeCompare(b.codigo || b.nome || '', 'pt-BR', { numeric: true }));

  const mudar = (campoF) => (e) => { filtro = { ...filtro, [campoF]: e.target.value, ...(campoF === 'campus' ? { local: '' } : {}) }; rerender(); };
  const filtros = el('div', { class: 'filtros' },
    el('input', { type: 'search', placeholder: 'Buscar por nome, código, local ou patrimônio…', value: filtro.busca, 'aria-label': 'Buscar ativos',
      oninput: debounce((e) => { filtro = { ...filtro, busca: e.target.value }; rerender(); }, 220) }),
    campi.length > 1 ? select(campi, { value: filtro.campus, placeholder: 'Campus: todos', onchange: mudar('campus'), 'aria-label': 'Campus' }) : null,
    select(opcoesArvore(classes), { value: filtro.classe, placeholder: 'Classe: todas', onchange: mudar('classe'), 'aria-label': 'Classe de ativo' }),
    campusFiltro && locaisCampus.length ? select(opcoesArvore(locaisCampus), { value: filtro.local, placeholder: 'Local: todos', onchange: mudar('local'), 'aria-label': 'Local' }) : null,
    select([{ id: 'emuso', nome: 'Em uso' }, ...SITUACOES_ATIVO], { value: filtro.situacao, placeholder: 'Situação: todas', onchange: mudar('situacao'), 'aria-label': 'Situação' }));

  const linhaPlanos = (a) => {
    if (!(a.planos || []).length) return el('span', { class: 'sub' }, 'Sem verificação associada');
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
    const st = situacaoAtivo(a.situacao);
    const principal = a.pai ? todos.find(x => x.id === a.pai) : null;
    return el('tr', gere ? { onclick: () => { edit = structuredClone(a); rerender(); } } : { class: 'sem-clique' },
      campi.length > 1 ? el('td', {}, campusNome(a.campus)) : null,
      el('td', { class: 'objeto' }, el('strong', {}, a.nome), a.codigo ? el('span', { class: 'sub mono' }, a.codigo) : null,
        principal ? el('span', { class: 'sub' }, `Parte de: ${principal.nome}`) : null),
      el('td', {}, classeNome(a.classe)),
      el('td', {}, a.localId ? caminho(locais, a.localId) : el('span', { class: 'sub' }, '—'), a.localDetalhe ? el('span', { class: 'sub' }, ` · ${a.localDetalhe}`) : null),
      el('td', {}, el('div', { class: 'planos-celula' }, linhaPlanos(a))),
      el('td', {}, criticidadeNome(a.criticidade)),
      el('td', {}, el('span', { class: `badge ${st.cor}` }, st.nome)),
      el('td', {}, gere ? el('button', { class: 'btn ghost sm', type: 'button', onclick: (e) => { e.stopPropagation(); edit = structuredClone(a); rerender(); } }, 'Editar') : null));
  });
  const colunas = campi.length > 1 ? 8 : 7;
  const semPadroes = !classes.some(c => c.ativa !== false);

  return frag(
    el('div', { class: 'hero' },
      el('div', {},
        el('h1', {}, 'Ativos'),
        el('p', { class: 'sub' }, 'Estruturas, instalações e equipamentos do campus. Cada ativo pertence a uma classe e a um local, e recebe os modelos de verificação com a sua data-base.')),
      geriveis.length ? el('div', { class: 'hero-acoes' },
        el('button', { class: 'btn primario', type: 'button', disabled: semPadroes, onclick: () => {
          edit = ativoVazio(geriveis.length === 1 ? geriveis[0].id : (geriveis.some(c => c.id === filtro.campus) ? filtro.campus : ''));
          if (filtro.local) edit.localId = filtro.local;
          rerender();
        } }, '+ Novo ativo')) : null),
    semPadroes ? el('section', { class: 'card aviso-card' }, el('p', {}, 'Ainda não há classes de ativo publicadas pela Seção de Engenharia. O cadastro de ativos fica disponível assim que houver ao menos uma classe.')) : null,
    el('section', { class: 'card' },
      el('div', { class: 'card-cab' }, el('h2', {}, 'Ativos cadastrados ', el('span', { class: 'sub' }, `${lista.length} de ${todos.length}`))),
      filtros,
      el('div', { class: 'tabela-wrap' }, el('table', { class: 'tabela' },
        el('thead', {}, el('tr', {},
          campi.length > 1 ? el('th', {}, 'Campus') : null,
          el('th', {}, 'Ativo'), el('th', {}, 'Classe'), el('th', {}, 'Local'), el('th', {}, 'Verificações'), el('th', {}, 'Criticidade'), el('th', {}, 'Situação'), el('th', {}, ''))),
        el('tbody', {}, linhas.length ? linhas
          : el('tr', { class: 'sem-clique' }, el('td', { colspan: colunas, class: 'vazio' },
              todos.length ? 'Nenhum ativo com esses filtros.' : 'Nenhum ativo cadastrado ainda.')))))));
}

// ---------------------------------------------------------------------------
function formAtivo(s, user, rerender, geriveis, modelos, classes, locais, todos) {
  const a = edit;
  const novo = !a.id;
  const vigentes = modelos.filter(m => m.vigente);
  const classe = classes.find(c => c.id === a.classe) || null;
  const locaisCampus = locais.filter(l => l.campus === a.campus);
  const set = (k) => (e) => { a[k] = e.target.value; };
  a.ficha = a.ficha || {};
  a.planos = a.planos || [];

  // Ao escolher a classe: criticidade padrão e modelos sugeridos (sem data-base ainda).
  const aplicarClasse = (id) => {
    a.classe = id;
    const c = classes.find(x => x.id === id);
    if (!c) return;
    if (novo) a.criticidade = c.criticidade || 'media';
    const jaTem = new Set(a.planos.map(p => p.familia));
    a.planos = [...a.planos.filter(p => p.dataBase || !p.sugerido),
      ...(c.modelos || []).filter(f => !jaTem.has(f) && vigentes.some(m => m.familia === f)).map(f => ({ familia: f, dataBase: null, sugerido: true }))];
  };

  const selCampus = select(geriveis, { value: a.campus || '', required: true, disabled: !(novo && geriveis.length > 1), 'aria-label': 'Campus do ativo',
    onchange: (e) => { a.campus = e.target.value; a.localId = null; a.pai = null; rerender(); } });
  const classesOpc = opcoesArvore(classes.filter(c => c.ativa !== false || c.id === a.classe));
  const selClasse = select(classesOpc, { value: a.classe || '', required: true, placeholder: 'Selecione a classe…', 'aria-label': 'Classe do ativo', onchange: (e) => { aplicarClasse(e.target.value); rerender(); } });
  const inNome = el('input', { type: 'text', maxlength: 120, required: true, value: a.nome || '', placeholder: 'Ex.: QGBT do Bloco A', 'aria-label': 'Nome do ativo', oninput: set('nome') });
  const previsto = a.campus && classe ? proximoCodigo(todos, a.campus, classe.sigla) : '';
  const inCod = el('input', { type: 'text', maxlength: 40, class: 'mono', value: a.codigo || '', placeholder: previsto ? `Automático: ${previsto}` : 'Gerado ao salvar', 'aria-label': 'Código do ativo', oninput: set('codigo') });
  const selLocal = select(opcoesArvore(locaisCampus), { value: a.localId || '', placeholder: locaisCampus.length ? 'Selecione o local…' : 'Nenhum local cadastrado neste campus', 'aria-label': 'Local', onchange: (e) => { a.localId = e.target.value || null; } });
  const inLocalDet = el('input', { type: 'text', maxlength: 160, value: a.localDetalhe || '', placeholder: 'Ex.: atrás da porta, parede norte', oninput: set('localDetalhe') });
  const bloqueados = novo ? new Set() : descendentes(todos, a.id);
  const candidatosPai = todos.filter(x => x.campus === a.campus && !bloqueados.has(x.id)).map(x => ({ id: x.id, nome: `${x.codigo ? x.codigo + ' — ' : ''}${x.nome}`, pai: x.pai }));
  const selPai = select(opcoesArvore(candidatosPai), { value: a.pai || '', placeholder: 'Nenhum (ativo independente)', 'aria-label': 'Ativo principal', onchange: (e) => { a.pai = e.target.value || null; } });
  const selCrit = select(CRITICIDADES, { value: a.criticidade || 'media', placeholder: null, 'aria-label': 'Criticidade', onchange: set('criticidade') });
  const selSit = select(SITUACOES_ATIVO, { value: a.situacao || 'operacao', placeholder: null, 'aria-label': 'Situação', onchange: set('situacao') });
  const inIdent = el('input', { type: 'text', maxlength: 60, value: a.identificacao || '', placeholder: 'Nº de patrimônio ou etiqueta', oninput: set('identificacao') });
  const inFab = el('input', { type: 'text', maxlength: 120, value: a.fabricante || '', oninput: set('fabricante') });
  const inMod = el('input', { type: 'text', maxlength: 120, value: a.modelo || '', oninput: set('modelo') });
  const inSerie = el('input', { type: 'text', maxlength: 80, value: a.serie || '', oninput: set('serie') });
  const inInst = el('input', { type: 'date', value: tsParaInput(a.instaladoEm), onchange: (e) => { a.instaladoEm = inputParaTs(e.target.value); } });
  const inGar = el('input', { type: 'date', value: tsParaInput(a.garantiaAte), onchange: (e) => { a.garantiaAte = inputParaTs(e.target.value); } });
  const txObs = el('textarea', { rows: 2, maxlength: 2000, oninput: set('obs') });
  txObs.value = a.obs || '';

  // Ficha técnica: campos definidos pela classe.
  const campoFicha = (f) => {
    const rot = `${f.rotulo}${f.unidade ? ' (' + f.unidade + ')' : ''}${f.obrigatorio ? ' *' : ''}`;
    const gravar = (e) => { a.ficha[f.id] = e.target.value; };
    const attrs = { value: a.ficha[f.id] ?? '', 'aria-label': f.rotulo };
    const entrada = f.tipo === 'escolha' ? select(f.opcoes || [], { ...attrs, placeholder: 'Selecione…', onchange: gravar })
      : f.tipo === 'numero' ? el('input', { type: 'number', step: 'any', ...attrs, oninput: gravar })
      : f.tipo === 'data' ? el('input', { type: 'date', ...attrs, onchange: gravar })
      : el('input', { type: 'text', maxlength: 200, ...attrs, oninput: gravar });
    return campo(rot, entrada);
  };
  const ficha = (classe?.campos || []).map(campoFicha);

  // Modelos oferecidos: os da classe primeiro; os demais vigentes ficam disponíveis.
  const daClasse = vigentes.filter(m => (classe?.modelos || []).includes(m.familia));
  const outros = vigentes.filter(m => !(classe?.modelos || []).includes(m.familia));
  const opcoesModelo = [...daClasse, ...outros].map(m => ({
    id: m.familia, nome: `${m.nome} — ${rotuloPeriodicidade(m.periodicidade)}${daClasse.includes(m) ? '' : ' (outra classe)'}` }));

  const planos = a.planos.map((p, i) => {
    const m = vigentes.find(x => x.familia === p.familia);
    const g = m && p.dataBase ? gradeVerificacao(p.dataBase, m.periodicidade) : null;
    const prox = el('span', { class: 'campo-hint' }, g ? `Próxima verificação em ${fmtData(g.proxima)}`
      : (p.sugerido ? 'Sugerido pela classe — informe a data-base ou remova.' : 'Defina o modelo e a data-base.'));
    return el('div', { class: 'plano-linha' },
      select(opcoesModelo, { value: p.familia || '', placeholder: 'Selecione o modelo…', 'aria-label': `Modelo ${i + 1}`, onchange: (e) => { p.familia = e.target.value; p.sugerido = false; rerender(); } }),
      el('input', { type: 'date', value: tsParaInput(p.dataBase), 'aria-label': `Data-base do modelo ${i + 1}`, onchange: (e) => { p.dataBase = inputParaTs(e.target.value); rerender(); } }),
      el('button', { class: 'btn ghost perigo sm', type: 'button', 'aria-label': `Remover modelo ${i + 1}`, onclick: () => { a.planos.splice(i, 1); rerender(); } }, '✕'),
      prox);
  });

  const salvar = async () => {
    if (a.planos.some(p => !p.familia || !p.dataBase)) { toast('Há verificação sem modelo ou sem data-base — informe a data ou remova a linha.', 'erro'); return; }
    const dados = normalizarAtivo(a);
    const erro = validarAtivo(dados, classe, todos, a.id || null);
    if (erro) { toast(erro, 'erro'); return; }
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
        el('h3', { class: 'form-secao' }, 'Identificação'),
        el('div', { class: 'form-linha' }, campo('Campus *', selCampus), campo('Classe *', selClasse, classe?.descricao || 'A classe define a ficha técnica e as verificações sugeridas.')),
        el('div', { class: 'form-linha' }, campo('Nome *', inNome), campo('Código', inCod, 'Deixe em branco para gerar automaticamente.')),
        el('div', { class: 'form-linha' }, campo('Criticidade', selCrit), campo('Situação', selSit)),
        el('h3', { class: 'form-secao' }, 'Localização'),
        el('div', { class: 'form-linha' },
          campo('Local', selLocal, locaisCampus.length ? null : 'Cadastre os locais em Manutenção → Locais do campus.'),
          campo('Complemento do local', inLocalDet)),
        campo('Ativo principal', selPai, 'Preencha quando este ativo for parte de outro (ex.: quadro parcial alimentado pelo QGBT).'),
        el('h3', { class: 'form-secao' }, 'Dados do equipamento'),
        el('div', { class: 'form-linha' }, campo('Fabricante', inFab), campo('Modelo', inMod)),
        el('div', { class: 'form-linha' }, campo('Nº de série', inSerie), campo('Patrimônio', inIdent)),
        el('div', { class: 'form-linha' }, campo('Instalado em', inInst), campo('Garantia até', inGar)),
        ficha.length ? frag(
          el('h3', { class: 'form-secao' }, `Ficha técnica — ${classe.nome}`),
          el('div', { class: 'ficha-grid' }, ficha)) : null,
        el('h3', { class: 'form-secao' }, 'Verificações periódicas'),
        el('div', { class: 'campo' },
          el('span', { class: 'campo-hint' }, !a.classe ? 'Selecione a classe para ver as verificações sugeridas.'
            : vigentes.length ? 'A data-base é o dia da primeira verificação; as seguintes seguem a periodicidade do modelo.'
            : 'Ainda não há modelos publicados pela Seção de Engenharia. O ativo pode ser cadastrado agora e os modelos associados depois.'),
          el('div', { class: 'itens-editor' }, planos),
          vigentes.length ? el('div', {}, el('button', { class: 'btn ghost sm', type: 'button', disabled: a.planos.length >= 12,
            onclick: () => { a.planos.push({ familia: '', dataBase: null }); rerender(); } }, '+ Associar modelo')) : null),
        campo('Observações', txObs),
        el('div', { class: 'form-acoes' },
          (!novo && ['chefe', 'admin'].includes(user.role)) ? el('button', { class: 'btn ghost perigo', type: 'button', onclick: async () => {
            if (!await confirmar('Excluir ativo?', `“${a.nome}” será excluído definitivamente. Para apenas retirá-lo de uso, marque a situação “Desativado”.`, { ok: 'Excluir', perigo: true })) return;
            try { await s.excluirAtivo(a.id); edit = null; toast('Ativo excluído.'); rerender(); }
            catch (e) { toast(e.message || 'Falha ao excluir.', 'erro'); }
          } }, 'Excluir') : null,
          el('button', { class: 'btn ghost', type: 'button', onclick: () => { edit = null; rerender(); } }, 'Cancelar'),
          el('button', { class: 'btn primario', type: 'button', onclick: salvar }, 'Salvar')))));
}
