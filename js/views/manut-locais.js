// =============================================================================
// Manutenção — Locais do campus
// Árvore de profundidade livre (cada campus se organiza de um jeito): edificação,
// bloco, pavimento, ala, ambiente, área externa… O gestor do campus mantém; os
// ativos e as ordens de serviço apontam para um nó desta árvore.
// =============================================================================
import { el, frag, campo, select, toast, confirmar } from '../ui.js';
import { campusNome } from '../config.js';
import { store } from '../store.js';
import {
  TIPOS_LOCAL, tipoLocalNome, emArvore, opcoesArvore, descendentes, caminho,
  podeVerManut, podeGerirCampus, normalizarLocal, validarLocal,
} from '../manut.js';
import { opcoesCampus } from './manut-ativos.js';

let campusSel = '';
let edit = null; // local em edição — sobrevive aos rerenders do store

export function viewManutLocais(rerender) {
  const s = store();
  const user = s.user;
  if (!user) { location.hash = '#/login'; return frag(); }
  if (!podeVerManut(user)) { location.hash = '#/'; return frag(); }

  const campi = opcoesCampus(s);
  if (!campi.some(c => c.id === campusSel)) campusSel = campi.length === 1 ? campi[0].id : '';
  const gere = podeGerirCampus(user, campusSel);
  const todos = s.listLocais();
  const doCampus = todos.filter(l => l.campus === campusSel);
  const ativos = s.listAtivos().filter(a => a.campus === campusSel);
  const nAtivos = (id) => { const ids = descendentes(doCampus, id); return ativos.filter(a => ids.has(a.localId)).length; };

  const abrir = (l) => { edit = l; rerender(); };
  const linhas = emArvore(doCampus).map(l => el('tr', gere ? { onclick: () => abrir(structuredClone(doCampus.find(x => x.id === l.id))) } : { class: 'sem-clique' },
    el('td', { class: `objeto nv-${Math.min(l.nivel, 6)}` }, el('strong', {}, l.nome), l.codigo ? el('span', { class: 'sub mono' }, ' ' + l.codigo) : null),
    el('td', {}, tipoLocalNome(l.tipo)),
    el('td', { class: 'num' }, String(nAtivos(l.id))),
    gere ? el('td', {}, el('div', { class: 'acoes-linha' },
      el('button', { class: 'btn ghost sm', type: 'button', title: 'Criar um local dentro deste', onclick: (e) => { e.stopPropagation(); abrir({ campus: campusSel, nome: '', tipo: proximoTipo(l.tipo), codigo: '', pai: l.id, obs: '' }); } }, '+ Dentro'),
      el('button', { class: 'btn ghost sm', type: 'button', onclick: (e) => { e.stopPropagation(); abrir(structuredClone(doCampus.find(x => x.id === l.id))); } }, 'Editar'))) : null));

  return frag(
    el('div', { class: 'hero' },
      el('div', {},
        el('h1', {}, 'Locais do campus'),
        el('p', { class: 'sub' }, 'Organize o campus em edificações, blocos, pavimentos e ambientes — com quantos níveis forem necessários. Os ativos são cadastrados dentro desses locais.')),
      gere ? el('div', { class: 'hero-acoes' },
        el('button', { class: 'btn primario', type: 'button', onclick: () => abrir({ campus: campusSel, nome: '', tipo: 'edificacao', codigo: '', pai: null, obs: '' }) }, '+ Novo local')) : null),
    campi.length > 1 ? el('section', { class: 'card' }, el('div', { class: 'filtros' },
      select(campi, { value: campusSel, placeholder: 'Selecione o campus…', 'aria-label': 'Campus', onchange: (e) => { campusSel = e.target.value; edit = null; rerender(); } }))) : null,
    edit && gere ? formLocal(s, rerender, doCampus, ativos) : null,
    !campusSel ? el('section', { class: 'card' }, el('p', { class: 'vazio' }, 'Selecione um campus para ver os locais.'))
      : el('section', { class: 'card' },
        el('div', { class: 'card-cab' }, el('h2', {}, campusNome(campusSel), ' ', el('span', { class: 'sub' }, `${doCampus.length} ${doCampus.length === 1 ? 'local' : 'locais'}`))),
        el('div', { class: 'tabela-wrap' }, el('table', { class: 'tabela' },
          el('thead', {}, el('tr', {}, el('th', {}, 'Local'), el('th', {}, 'Tipo'), el('th', { class: 'num' }, 'Ativos'), gere ? el('th', {}, '') : null)),
          el('tbody', {}, linhas.length ? linhas
            : el('tr', { class: 'sem-clique' }, el('td', { colspan: gere ? 4 : 3, class: 'vazio' },
              gere ? 'Nenhum local cadastrado. Comece pelas edificações ou blocos e depois detalhe os pavimentos e ambientes.' : 'Nenhum local cadastrado neste campus.')))))));
}

// Sugestão de tipo para o nível seguinte (o gestor pode trocar).
function proximoTipo(tipo) {
  return { edificacao: 'pavimento', bloco: 'pavimento', pavimento: 'ambiente', ala: 'ambiente', externa: 'outro' }[tipo] || 'ambiente';
}

function formLocal(s, rerender, doCampus, ativos) {
  const l = edit;
  const novo = !l.id;
  const set = (k) => (e) => { l[k] = e.target.value; };
  const bloqueados = novo ? new Set() : descendentes(doCampus, l.id);
  const inNome = el('input', { type: 'text', maxlength: 120, required: true, value: l.nome || '', placeholder: 'Ex.: Bloco A, 2º pavimento, Sala 204', 'aria-label': 'Nome do local', oninput: set('nome') });
  const selTipo = select(TIPOS_LOCAL, { value: l.tipo || 'outro', placeholder: null, 'aria-label': 'Tipo de local', onchange: set('tipo') });
  const inCod = el('input', { type: 'text', maxlength: 20, class: 'mono', value: l.codigo || '', placeholder: 'Opcional (ex.: BLA)', oninput: set('codigo') });
  const selPai = select(opcoesArvore(doCampus.filter(x => !bloqueados.has(x.id))), { value: l.pai || '', placeholder: 'Nenhum (primeiro nível do campus)', 'aria-label': 'Local superior', onchange: (e) => { l.pai = e.target.value || null; } });
  const txObs = el('textarea', { rows: 2, maxlength: 600, oninput: set('obs') });
  txObs.value = l.obs || '';

  const salvar = async () => {
    const dados = normalizarLocal(l);
    const erro = validarLocal(dados, doCampus, l.id || null);
    if (erro) { toast(erro, 'erro'); return; }
    try {
      await s.salvarLocal({ ...(l.id ? { id: l.id } : {}), ...dados });
      edit = null;
      toast('Local salvo.');
      rerender();
    } catch (e) { toast(e.message || 'Falha ao salvar.', 'erro'); }
  };
  const excluir = async () => {
    if (doCampus.some(x => x.pai === l.id)) { toast('Este local contém outros locais — exclua ou mova os de dentro primeiro.', 'erro'); return; }
    if (ativos.some(a => a.localId === l.id)) { toast('Há ativos neste local — mova-os antes de excluir.', 'erro'); return; }
    if (!await confirmar('Excluir local?', `“${caminho(doCampus, l.id)}” será excluído.`, { ok: 'Excluir', perigo: true })) return;
    try { await s.excluirLocal(l.id); edit = null; toast('Local excluído.'); rerender(); }
    catch (e) { toast(e.message || 'Falha ao excluir.', 'erro'); }
  };

  return el('section', { class: 'card' },
    el('h2', {}, novo ? (l.pai ? `Novo local em ${caminho(doCampus, l.pai)}` : 'Novo local') : `Editar — ${l.nome}`),
    el('div', { class: 'form-grid' },
      el('div', { class: 'form-linha' }, campo('Nome *', inNome), campo('Tipo', selTipo)),
      el('div', { class: 'form-linha' }, campo('Local superior', selPai), campo('Código', inCod)),
      campo('Observações', txObs),
      el('div', { class: 'form-acoes' },
        !novo ? el('button', { class: 'btn ghost perigo', type: 'button', onclick: excluir }, 'Excluir') : null,
        el('button', { class: 'btn ghost', type: 'button', onclick: () => { edit = null; rerender(); } }, 'Cancelar'),
        el('button', { class: 'btn primario', type: 'button', onclick: salvar }, 'Salvar local'))));
}
