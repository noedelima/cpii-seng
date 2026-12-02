// =============================================================================
// Manutenção — Fluxos de ordem de serviço (padrão da Chefia da SENG)
// Para cada tipo de OS, a Chefia define as etapas, quem responde por cada uma e
// os prazos. Só um fluxo fica VIGENTE por tipo; a OS copia as etapas no momento
// em que é aberta, de modo que mudar o fluxo não altera ordens em andamento.
// =============================================================================
import { el, frag, campo, select, toast, confirmar, fmtData } from '../ui.js';
import { store } from '../store.js';
import {
  TIPOS_OS, tipoOSNome, PRIORIDADES_OS, ACOES_ETAPA, acaoNome, RESPONSAVEIS_ETAPA, responsavelNome, etapasSugeridas,
  normalizarFluxo, validarFluxo, prazoEtapas, situacaoFluxo, podeVerEmpresas, podeEditarFluxos, novoIdItem,
} from '../manut.js';

let rasc = null;    // fluxo em edição — sobrevive aos rerenders do store
let aberto = null;  // id do fluxo em consulta
let verArquivados = false;

const selo = (f) => { const st = situacaoFluxo(f); return el('span', { class: `badge ${st.cor}` }, st.nome); };
const dias = (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`;
const fluxoVazio = () => ({ nome: '', tipoOS: '', descricao: '', situacao: 'rascunho', prazos: { baixa: 45, media: 30, alta: 10, critica: 3 }, etapas: [] });

export function viewManutFluxos(rerender) {
  const s = store();
  const user = s.user;
  if (!user) { location.hash = '#/login'; return frag(); }
  if (!podeVerEmpresas(user)) { location.hash = '#/'; return frag(); }
  const edita = podeEditarFluxos(user);
  if (rasc && edita) return formFluxo(s, rerender);

  const todos = s.listFluxos();
  const ordem = (f) => TIPOS_OS.findIndex(t => t.id === f.tipoOS);
  const lista = todos.filter(f => edita ? (verArquivados || f.situacao !== 'arquivado') : f.situacao === 'vigente')
    .sort((a, b) => ordem(a) - ordem(b) || (a.situacao === 'vigente' ? -1 : 1) - (b.situacao === 'vigente' ? -1 : 1) || (a.nome || '').localeCompare(b.nome || '', 'pt-BR'));
  const semFluxo = TIPOS_OS.filter(t => !todos.some(f => f.tipoOS === t.id && f.situacao === 'vigente'));

  const linhas = lista.map(f => {
    const acoes = [el('button', { class: 'btn ghost sm', type: 'button', onclick: (e) => { e.stopPropagation(); aberto = aberto === f.id ? null : f.id; rerender(); } }, aberto === f.id ? 'Fechar' : 'Ver')];
    if (edita) {
      acoes.push(el('button', { class: 'btn ghost sm', type: 'button', onclick: (e) => { e.stopPropagation(); rasc = structuredClone(f); rerender(); } }, 'Editar'));
      if (f.situacao !== 'vigente') acoes.push(el('button', { class: 'btn primario sm', type: 'button', onclick: (e) => { e.stopPropagation(); publicar(s, f, todos); } }, 'Tornar vigente'));
    }
    return el('tr', { onclick: () => { aberto = aberto === f.id ? null : f.id; rerender(); } },
      el('td', { class: 'objeto' }, el('strong', {}, f.nome), f.descricao ? el('span', { class: 'sub' }, f.descricao) : null),
      el('td', {}, tipoOSNome(f.tipoOS)),
      el('td', { class: 'num' }, String((f.etapas || []).length)),
      el('td', { class: 'num' }, dias(prazoEtapas(f))),
      el('td', {}, selo(f)),
      el('td', {}, el('div', { class: 'acoes-linha' }, acoes)));
  });
  const detalhe = aberto ? todos.find(f => f.id === aberto) : null;

  return frag(
    el('div', { class: 'hero' },
      el('div', {},
        el('h1', {}, 'Fluxos de ordem de serviço'),
        el('p', { class: 'sub' }, edita
          ? 'Etapas, responsáveis e prazos de cada tipo de ordem de serviço. Um fluxo vigente por tipo; ordens já abertas mantêm o fluxo com que nasceram.'
          : 'Etapas, responsáveis e prazos definidos pela Chefia da Seção de Engenharia para as ordens de serviço.')),
      edita ? el('div', { class: 'hero-acoes' },
        el('button', { class: 'btn primario', type: 'button', onclick: () => { rasc = fluxoVazio(); rerender(); } }, '+ Novo fluxo')) : null),
    edita && semFluxo.length ? el('section', { class: 'card aviso-card' },
      el('p', {}, el('strong', {}, 'Tipos de OS sem fluxo vigente: '), semFluxo.map(t => t.nome).join(' · '), '. Enquanto não houver fluxo vigente, o tipo não pode ser usado na abertura de ordens.')) : null,
    el('section', { class: 'card' },
      edita ? el('div', { class: 'filtros' },
        el('label', { class: 'chip-check' }, el('input', { type: 'checkbox', checked: verArquivados, onchange: (e) => { verArquivados = e.target.checked; rerender(); } }), ' Mostrar arquivados')) : null,
      el('div', { class: 'tabela-wrap' }, el('table', { class: 'tabela' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Fluxo'), el('th', {}, 'Tipo de OS'), el('th', { class: 'num' }, 'Etapas'),
          el('th', { class: 'num' }, 'Soma das etapas'), el('th', {}, 'Situação'), el('th', {}, ''))),
        el('tbody', {}, linhas.length ? linhas
          : el('tr', { class: 'sem-clique' }, el('td', { colspan: 6, class: 'vazio' }, 'Nenhum fluxo cadastrado ainda.')))))),
    detalhe ? cartaoDetalhe(s, detalhe, edita, rerender) : null);
}

function cartaoDetalhe(s, f, edita, rerender) {
  return el('section', { class: 'card' },
    el('div', { class: 'card-cab' }, el('h2', {}, f.nome), selo(f)),
    el('div', { class: 'linha-info' }, el('span', { class: 'linha-rotulo' }, 'Tipo de OS'), el('span', { class: 'linha-valor' }, tipoOSNome(f.tipoOS))),
    el('div', { class: 'linha-info' }, el('span', { class: 'linha-rotulo' }, 'Prazo total por prioridade'),
      el('span', { class: 'linha-valor' }, PRIORIDADES_OS.map(p => `${p.nome}: ${dias(f.prazos?.[p.id] || 0)}`).join(' · '))),
    el('div', { class: 'linha-info' }, el('span', { class: 'linha-rotulo' }, 'Atualizado em'), el('span', { class: 'linha-valor' }, fmtData(f.atualizadoEm))),
    el('h3', {}, `Etapas (${(f.etapas || []).length})`),
    el('ol', { class: 'fluxo-passos' }, (f.etapas || []).map(e => el('li', {},
      el('strong', {}, e.nome),
      el('span', { class: 'sub' }, ` — ${acaoNome(e.acao)} · ${responsavelNome(e.responsavel)} · ${dias(e.prazoDias || 0)}${e.opcional ? ' · opcional' : ''}${e.exigeEvidencia ? ' · exige evidência' : ''}`)))),
    edita ? el('div', { class: 'form-acoes' },
      el('button', { class: 'btn ghost sm', type: 'button', onclick: () => {
        rasc = { ...structuredClone(f), id: undefined, nome: `${f.nome} (cópia)`, situacao: 'rascunho', etapas: f.etapas.map(e => ({ ...e, id: novoIdItem('e') })) };
        rerender();
      } }, 'Duplicar'),
      f.situacao === 'vigente' ? el('button', { class: 'btn ghost perigo sm', type: 'button', onclick: async () => {
        if (!await confirmar('Arquivar fluxo?', `“${f.nome}” deixa de valer para novas ordens do tipo ${tipoOSNome(f.tipoOS)}. As ordens em andamento não mudam.`, { ok: 'Arquivar', perigo: true })) return;
        try { await s.arquivarFluxo(f.id); toast('Fluxo arquivado.'); rerender(); }
        catch (e) { toast(e.message || 'Falha ao arquivar.', 'erro'); }
      } }, 'Arquivar') : el('button', { class: 'btn ghost perigo sm', type: 'button', onclick: async () => {
        if (!await confirmar('Excluir fluxo?', `“${f.nome}” será excluído.`, { ok: 'Excluir', perigo: true })) return;
        try { await s.excluirFluxo(f.id); aberto = null; toast('Fluxo excluído.'); rerender(); }
        catch (e) { toast(e.message || 'Falha ao excluir.', 'erro'); }
      } }, 'Excluir')) : null);
}

async function publicar(s, f, todos) {
  const erro = validarFluxo(normalizarFluxo(f));
  if (erro) { toast(erro, 'erro'); return; }
  const anterior = todos.find(x => x.tipoOS === f.tipoOS && x.situacao === 'vigente' && x.id !== f.id);
  const ok = await confirmar('Tornar vigente?', anterior
    ? `“${f.nome}” substitui “${anterior.nome}” nas novas ordens do tipo ${tipoOSNome(f.tipoOS)}. As ordens em andamento mantêm o fluxo atual.`
    : `“${f.nome}” passa a valer para as novas ordens do tipo ${tipoOSNome(f.tipoOS)}.`, { ok: 'Tornar vigente' });
  if (!ok) return;
  try { await s.publicarFluxo(f.id); toast('Fluxo vigente.'); }
  catch (e) { toast(e.message || 'Falha ao publicar.', 'erro'); }
}

// ---------------------------------------------------------------------------
function formFluxo(s, rerender) {
  const f = rasc;
  const novo = !f.id;
  const inNome = el('input', { type: 'text', maxlength: 120, required: true, value: f.nome || '', placeholder: 'Ex.: Corretiva — padrão', 'aria-label': 'Nome do fluxo', oninput: (e) => { f.nome = e.target.value; } });
  const selTipo = select(TIPOS_OS, { value: f.tipoOS || '', required: true, 'aria-label': 'Tipo de OS', onchange: (e) => {
    f.tipoOS = e.target.value;
    if (f.tipoOS && !f.etapas.length) { f.etapas = etapasSugeridas(f.tipoOS); rerender(); }
  } });
  const txDesc = el('textarea', { rows: 2, maxlength: 600, placeholder: 'Quando este fluxo se aplica (opcional)', oninput: (e) => { f.descricao = e.target.value; } });
  txDesc.value = f.descricao || '';

  const soma = el('span', { class: 'campo-hint' });
  const atualizarSoma = () => {
    const obrig = prazoEtapas(f), todas = prazoEtapas(f, true);
    soma.textContent = `Soma dos prazos das etapas: ${dias(obrig)}${todas !== obrig ? ` (${dias(todas)} com as opcionais)` : ''}.`;
  };
  atualizarSoma();

  const prazos = el('div', { class: 'prazos-grid' }, PRIORIDADES_OS.map(p => el('label', { class: 'campo' },
    el('span', { class: 'campo-label' }, p.nome),
    el('input', { type: 'number', min: 0, max: 730, step: 1, value: f.prazos?.[p.id] ?? 0, 'aria-label': `Prazo total — prioridade ${p.nome}`,
      oninput: (e) => { f.prazos = { ...f.prazos, [p.id]: Math.max(0, Math.round(Number(e.target.value) || 0)) }; } }))));

  const mover = (i, d) => { const j = i + d; if (j < 0 || j >= f.etapas.length) return; [f.etapas[i], f.etapas[j]] = [f.etapas[j], f.etapas[i]]; rerender(); };
  const etapas = f.etapas.map((e, i) => el('div', { class: 'etapa-linha' },
    el('span', { class: 'item-num', 'aria-hidden': 'true' }, String(i + 1)),
    el('input', { type: 'text', maxlength: 80, value: e.nome || '', placeholder: 'Nome da etapa', 'aria-label': `Etapa ${i + 1}`, oninput: (ev) => { e.nome = ev.target.value; } }),
    select(ACOES_ETAPA, { value: e.acao, placeholder: null, 'aria-label': `Ação da etapa ${i + 1}`, onchange: (ev) => {
      const antes = ACOES_ETAPA.find(a => a.id === e.acao); const a = ACOES_ETAPA.find(x => x.id === ev.target.value);
      if (!e.nome || e.nome === antes?.nome) e.nome = a.nome;
      e.acao = a.id; e.responsavel = a.responsavel; rerender();
    } }),
    select(RESPONSAVEIS_ETAPA, { value: e.responsavel, placeholder: null, disabled: e.acao === 'consultoria', 'aria-label': `Responsável pela etapa ${i + 1}`, onchange: (ev) => { e.responsavel = ev.target.value; } }),
    el('div', { class: 'prazo-etapa' },
      el('input', { type: 'number', min: 0, max: 365, step: 1, value: e.prazoDias ?? 0, 'aria-label': `Prazo da etapa ${i + 1} em dias`,
        oninput: (ev) => { e.prazoDias = Math.max(0, Math.round(Number(ev.target.value) || 0)); atualizarSoma(); } }),
      el('span', { class: 'sub' }, 'dias')),
    el('div', { class: 'item-acoes' },
      el('label', { class: 'chip-check' }, el('input', { type: 'checkbox', checked: !!e.opcional, 'aria-label': `Etapa ${i + 1} opcional`, onchange: (ev) => { e.opcional = ev.target.checked; atualizarSoma(); } }), ' Opcional'),
      el('label', { class: 'chip-check' }, el('input', { type: 'checkbox', checked: !!e.exigeEvidencia, 'aria-label': `Etapa ${i + 1} exige evidência`, onchange: (ev) => { e.exigeEvidencia = ev.target.checked; } }), ' Evidência'),
      el('button', { class: 'btn ghost sm', type: 'button', 'aria-label': `Subir etapa ${i + 1}`, disabled: i === 0, onclick: () => mover(i, -1) }, '↑'),
      el('button', { class: 'btn ghost sm', type: 'button', 'aria-label': `Descer etapa ${i + 1}`, disabled: i === f.etapas.length - 1, onclick: () => mover(i, 1) }, '↓'),
      el('button', { class: 'btn ghost perigo sm', type: 'button', 'aria-label': `Remover etapa ${i + 1}`, onclick: () => { f.etapas.splice(i, 1); rerender(); } }, '✕'))));

  const salvar = async () => {
    const dados = normalizarFluxo(f);
    const erro = validarFluxo(dados);
    if (erro) { toast(erro, 'erro'); return; }
    try {
      await s.salvarFluxo({ ...(f.id ? { id: f.id } : {}), ...dados });
      rasc = null;
      toast(dados.situacao === 'vigente' ? 'Fluxo vigente atualizado — vale para as próximas ordens.' : 'Fluxo salvo como rascunho — torne-o vigente para entrar em uso.');
      rerender();
    } catch (e) { toast(e.message || 'Falha ao salvar.', 'erro'); }
  };

  return frag(
    el('button', { class: 'voltar btn-link', type: 'button', onclick: () => { rasc = null; rerender(); } }, '← Voltar aos fluxos'),
    el('section', { class: 'card' },
      el('h1', {}, novo ? 'Novo fluxo de ordem de serviço' : `Editar — ${f.nome}`),
      f.situacao === 'vigente' ? el('p', { class: 'sub' }, 'Este fluxo está vigente: as alterações valem para as ordens abertas a partir de agora.') : null,
      el('div', { class: 'form-grid' },
        el('div', { class: 'form-linha' }, campo('Nome do fluxo *', inNome), campo('Tipo de ordem de serviço *', selTipo)),
        campo('Descrição', txDesc),
        el('div', { class: 'campo' },
          el('span', { class: 'campo-label' }, 'Prazo total de atendimento, por prioridade (dias corridos)'),
          el('span', { class: 'campo-hint' }, 'Conta da abertura ao encerramento da ordem e alimenta o indicador “no prazo / atrasada”.'),
          prazos),
        el('div', { class: 'campo' },
          el('span', { class: 'campo-label' }, `Etapas (${f.etapas.length})`),
          el('span', { class: 'campo-hint' }, 'Na ordem em que acontecem. Etapa opcional pode ser pulada por quem conduz a anterior; a consultoria é sempre da Seção de Engenharia.'),
          el('div', { class: 'itens-editor' }, etapas),
          el('div', { class: 'acoes-linha esquerda' },
            el('button', { class: 'btn ghost sm', type: 'button', disabled: f.etapas.length >= 15, onclick: () => {
              // entra antes do encerramento, que é sempre a última etapa
              const pos = f.etapas.length && f.etapas[f.etapas.length - 1].acao === 'encerramento' ? f.etapas.length - 1 : f.etapas.length;
              f.etapas.splice(pos, 0, { id: novoIdItem('e'), nome: 'Execução', acao: 'execucao', responsavel: 'manutencao', prazoDias: 5, opcional: false, exigeEvidencia: false }); rerender();
            } }, '+ Incluir etapa'),
            el('button', { class: 'btn ghost sm', type: 'button', disabled: !f.tipoOS, onclick: async () => {
              if (f.etapas.length && !await confirmar('Substituir as etapas?', 'As etapas atuais serão trocadas pelas sugeridas para o tipo selecionado.', { ok: 'Substituir' })) return;
              f.etapas = etapasSugeridas(f.tipoOS); rerender();
            } }, 'Carregar etapas sugeridas')),
          soma),
        el('div', { class: 'form-acoes' },
          el('button', { class: 'btn ghost', type: 'button', onclick: () => { rasc = null; rerender(); } }, 'Cancelar'),
          el('button', { class: 'btn primario', type: 'button', onclick: salvar }, f.situacao === 'vigente' ? 'Salvar' : 'Salvar rascunho')))));
}
