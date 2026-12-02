// =============================================================================
// Manutenção — Execução de uma verificação (checklist de um ativo em um ciclo)
// Pensada para o celular: uma coluna, botões grandes, resposta gravada item a
// item (rascunho contínuo — dá para parar e retomar, ou anexar a foto depois).
// Concluída, a verificação fica imutável e as não conformidades viram pendências.
// =============================================================================
import { el, frag, toast, confirmar, fmtData, fmtDataHora, previewAnexo } from '../ui.js';
import { campusNome } from '../config.js';
import { store } from '../store.js';
import {
  RESPOSTAS, resultadoItem, resumoVerificacao, faltasVerificacao, rotuloFaixa, rotuloPeriodicidade, caminho, avaliarMedida,
  podeVerManut, podeExecutarVerificacao, podeGerirCampus, podeAbrirOS,
} from '../manut.js';
import { prepararOS } from './manut-os.js';

// Textos em digitação (por verificação): sobrevivem aos rerenders do store.
let rasc = { id: null, itens: {}, obsGeral: null, faltas: null };
let enviando = null; // id do item com foto em envio

const selo = (res) => {
  const r = RESPOSTAS.find(x => x.id === res);
  return r ? el('span', { class: `badge ${r.cor}` }, r.nome) : el('span', { class: 'badge st-recebido' }, 'Pendente');
};

// Reduz a foto no aparelho antes do envio (lado maior até 1600 px, JPEG).
async function reduzirImagem(arquivo, lado = 1600, qualidade = 0.8) {
  try {
    const bmp = await createImageBitmap(arquivo);
    const esc = Math.min(1, lado / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * esc); c.height = Math.round(bmp.height * esc);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', qualidade));
    return blob || arquivo;
  } catch { return arquivo; }
}

export function viewManutVerificacao(rerender, id) {
  const s = store();
  const user = s.user;
  if (!user) { location.hash = '#/login'; return frag(); }
  if (!podeVerManut(user)) { location.hash = '#/'; return frag(); }

  const voltar = el('a', { class: 'voltar btn-link', href: '#/manut/verificacoes' }, '← Voltar às verificações');
  const v = s.listVerificacoes().find(x => x.id === id);
  if (!v) return frag(voltar, el('section', { class: 'card' }, el('h1', {}, 'Verificação não encontrada'),
    el('p', { class: 'sub' }, 'Ela pode ter sido descartada, ou você não tem acesso ao campus. Volte à agenda para iniciar ou localizar a verificação.')));
  const modelo = s.listModelos().find(m => m.id === v.modeloId);
  if (!modelo) return frag(voltar, el('section', { class: 'card' }, el('h1', {}, 'Modelo não encontrado'), el('p', { class: 'sub' }, 'O modelo desta verificação não está mais disponível.')));

  if (rasc.id !== id) rasc = { id, itens: {}, obsGeral: null, faltas: null };
  const aberta = v.status === 'andamento';
  const executa = aberta && podeExecutarVerificacao(user, v.campus, s.campiManut());
  const locais = s.listLocais();
  const respostas = v.respostas || {};
  const resumo = resumoVerificacao(modelo, respostas);
  const info = (rot, val) => el('div', { class: 'linha-info' }, el('span', { class: 'linha-rotulo' }, rot), el('span', { class: 'linha-valor' }, val));

  if (v.status === 'nao_realizada') {
    const gere = podeGerirCampus(user, v.campus);
    const tx = el('textarea', { rows: 3, maxlength: 600, 'aria-label': 'Justificativa', placeholder: 'Ex.: campus fechado no período; equipamento em reparo externo…', oninput: (e) => { rasc.obsGeral = e.target.value; } });
    tx.value = rasc.obsGeral ?? v.justificativa ?? '';
    return frag(voltar, el('section', { class: 'card' },
      el('div', { class: 'card-cab' },
        el('h1', {}, v.ativoNome, v.ativoCodigo ? el('span', { class: 'sub mono' }, ` ${v.ativoCodigo}`) : null),
        el('span', { class: 'badge st-cancelado' }, 'Não realizada')),
      info('Verificação', `${v.modeloNome} · ${rotuloPeriodicidade(modelo.periodicidade)}`),
      info('Local', `${campusNome(v.campus)}${v.localId ? ' › ' + caminho(locais, v.localId) : ''}`),
      info('Prevista para', fmtData(v.prevista)),
      info('Limite do ciclo', fmtData(v.venceEm)),
      info('Registrada em', fmtDataHora(v.registradaEm)),
      el('p', { class: 'sub' }, 'O ciclo terminou sem execução. O registro é permanente e entra na estatística de cumprimento das verificações.'),
      v.justificativa && !gere ? info('Justificativa', `${v.justificativa} — ${v.justificadaPor?.nome || ''}`) : null,
      gere ? frag(
        el('h2', {}, 'Justificativa'),
        el('p', { class: 'sub' }, 'Opcional. Não altera a situação do registro — fica anotada ao lado dele, com o nome de quem justificou.'),
        tx,
        el('div', { class: 'form-acoes' }, el('button', { class: 'btn primario', type: 'button', onclick: async () => {
          try { await s.justificarNaoRealizada(v.id, rasc.obsGeral ?? v.justificativa ?? ''); rasc.obsGeral = null; toast('Justificativa salva.'); rerender(); }
          catch (e) { toast(e.message || 'Falha ao salvar.', 'erro'); }
        } }, 'Salvar justificativa'))) : null));
  }

  // Gravação de um item: mescla o que já está salvo, o rascunho de texto e a alteração.
  const salvar = async (item, patch) => {
    const d = rasc.itens[item.id] || {};
    const atual = { ...(respostas[item.id] || {}), ...d, ...patch };
    try { await s.responderItem(v.id, item.id, atual); delete rasc.itens[item.id]; rasc.faltas = null; rerender(); }
    catch (e) { toast(e.message || 'Falha ao gravar a resposta.', 'erro'); }
  };
  const digitando = (item, campoR) => (e) => { rasc.itens[item.id] = { ...(rasc.itens[item.id] || {}), [campoR]: e.target.value }; };
  const valorDe = (item, campoR) => (rasc.itens[item.id]?.[campoR] ?? respostas[item.id]?.[campoR] ?? '');

  const botoesResposta = (item, opcoes) => el('div', { class: 'resp-botoes', role: 'group', 'aria-label': `Resposta do item ${item._n}` },
    opcoes.map(o => {
      const r = RESPOSTAS.find(x => x.id === o);
      const sel = (respostas[item.id]?.r || null) === o;
      return el('button', { class: `resp-btn resp-${o}${sel ? ' sel' : ''}`, type: 'button', 'aria-pressed': sel ? 'true' : 'false', 'aria-label': `Item ${item._n}: ${r.nome}`,
        onclick: () => salvar(item, { r: sel ? null : o }) }, r.nome);
    }));

  const fotosDe = (item, edita) => {
    const fotos = respostas[item.id]?.fotos || [];
    const enviar = async (e) => {
      const arq = e.target.files && e.target.files[0];
      if (!arq) return;
      if (!/^image\//.test(arq.type || '')) { toast('Envie uma imagem (foto).', 'erro'); return; }
      enviando = item.id; rerender();
      try {
        const blob = await reduzirImagem(arq);
        const foto = await s.uploadFotoVerificacao(v.id, v.campus, blob, (arq.name || 'foto').replace(/\.[^.]+$/, '') + '.jpg');
        enviando = null;
        await salvar(item, { fotos: [...fotos, foto] });
      } catch (err) { enviando = null; toast(err.message || 'Falha ao enviar a foto.', 'erro'); rerender(); }
    };
    return el('div', { class: 'fotos-linha' },
      fotos.map((f, i) => el('span', { class: 'foto-mini' },
        el('button', { class: 'foto-abrir', type: 'button', 'aria-label': `Abrir foto ${i + 1} do item ${item._n}`, onclick: () => previewAnexo({ url: f.url, nome: f.nome || 'foto.jpg', tipo: 'image/jpeg' }) },
          el('img', { src: f.url, alt: `Foto ${i + 1} do item ${item._n}`, loading: 'lazy' })),
        edita ? el('button', { class: 'foto-remover', type: 'button', 'aria-label': `Remover foto ${i + 1} do item ${item._n}`, onclick: async () => {
          await salvar(item, { fotos: fotos.filter((_, j) => j !== i) });
          s.removerFotoVerificacao(f.path);
        } }, '✕') : null)),
      edita && fotos.length < 6 ? el('label', { class: 'btn ghost sm foto-add' },
        enviando === item.id ? 'Enviando…' : (item.exigeFoto && !fotos.length ? '+ Foto (obrigatória)' : '+ Foto'),
        el('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'sr-only', 'aria-label': `Adicionar foto ao item ${item._n}`, disabled: enviando === item.id, onchange: enviar })) : null);
  };

  const cartaoItem = (item) => {
    const r = respostas[item.id];
    const res = resultadoItem(item, r);
    const faixa = rotuloFaixa(item);
    const cab = el('div', { class: 'verif-cab' },
      el('span', { class: 'item-num', 'aria-hidden': 'true' }, String(item._n)),
      el('div', { class: 'verif-texto' }, el('strong', {}, item.texto),
        item.ajuda ? el('span', { class: 'sub item-ajuda' }, item.ajuda) : null,
        item.resposta === 'medida' && faixa ? el('span', { class: 'sub item-ajuda' }, `Faixa admissível: ${faixa}`) : null),
      selo(res));

    if (!executa) {
      const valor = item.resposta === 'medida' && r?.valor !== null && r?.valor !== undefined ? `${r.valor}${item.unidade ? ' ' + item.unidade : ''}`
        : (item.resposta === 'escolha' ? r?.opcao : (item.resposta === 'texto' ? r?.texto : ''));
      return el('div', { class: `verif-item res-${res || 'pendente'}` }, cab,
        valor ? el('p', { class: 'verif-valor' }, valor) : null,
        r?.obs ? el('p', { class: 'verif-obs' }, el('span', { class: 'sub' }, 'Observação: '), r.obs) : null,
        (r?.fotos || []).length ? fotosDe(item, false) : null);
    }

    let entrada;
    if (item.resposta === 'medida') {
      const temFaixa = avaliarMedida(item, 0) !== null;
      entrada = el('div', { class: 'verif-entrada' },
        el('div', { class: 'medida-linha' },
          el('input', { type: 'number', step: 'any', inputmode: 'decimal', value: valorDe(item, 'valor'), placeholder: 'Valor medido', 'aria-label': `Valor medido no item ${item._n}`,
            oninput: digitando(item, 'valor'), onchange: (e) => salvar(item, { valor: e.target.value, ...(r?.r === 'na' ? { r: null } : {}) }) }),
          item.unidade ? el('span', { class: 'sub' }, item.unidade) : null),
        botoesResposta(item, temFaixa ? ['na'] : ['nao_conforme', 'na']));
    } else if (item.resposta === 'escolha') {
      entrada = el('div', { class: 'verif-entrada' },
        el('div', { class: 'resp-botoes', role: 'group', 'aria-label': `Opções do item ${item._n}` }, (item.opcoes || []).map(o => {
          const sel = r?.opcao === o;
          return el('button', { class: `resp-btn${sel ? ' sel' : ''}`, type: 'button', 'aria-pressed': sel ? 'true' : 'false', 'aria-label': `Item ${item._n}: ${o}`,
            onclick: () => salvar(item, { opcao: sel ? '' : o, ...(r?.r === 'na' ? { r: null } : {}) }) }, o);
        })),
        botoesResposta(item, ['nao_conforme', 'na']));
    } else if (item.resposta === 'texto') {
      const tx = el('textarea', { rows: 2, maxlength: 600, placeholder: 'Registre a informação', 'aria-label': `Resposta do item ${item._n}`, oninput: digitando(item, 'texto'),
        onchange: (e) => salvar(item, { texto: e.target.value, ...(r?.r === 'na' ? { r: null } : {}) }) });
      tx.value = valorDe(item, 'texto');
      entrada = el('div', { class: 'verif-entrada' }, tx, botoesResposta(item, ['na']));
    } else {
      entrada = el('div', { class: 'verif-entrada' }, botoesResposta(item, ['conforme', 'nao_conforme', 'na']));
    }
    const obs = el('textarea', { rows: 2, maxlength: 600, class: 'verif-obs-campo', 'aria-label': `Observação do item ${item._n}`,
      placeholder: res === 'nao_conforme' ? 'Descreva a não conformidade (obrigatório)' : 'Observação (opcional)',
      oninput: digitando(item, 'obs'), onchange: (e) => salvar(item, { obs: e.target.value }) });
    obs.value = valorDe(item, 'obs');
    return el('div', { class: `verif-item res-${res || 'pendente'}` }, cab, entrada, obs, fotosDe(item, true));
  };

  // Itens numerados e agrupados na ordem em que os grupos aparecem.
  const grupos = [];
  (modelo.itens || []).forEach((i, n) => {
    const item = { ...i, _n: n + 1 };
    let g = grupos.find(x => x.nome === (i.grupo || ''));
    if (!g) { g = { nome: i.grupo || '', itens: [] }; grupos.push(g); }
    g.itens.push(item);
  });

  const txGeral = el('textarea', { rows: 2, maxlength: 1000, placeholder: 'Observações gerais da verificação (opcional)', 'aria-label': 'Observações gerais', oninput: (e) => { rasc.obsGeral = e.target.value; } });
  txGeral.value = rasc.obsGeral ?? v.obsGeral ?? '';

  const concluir = async () => {
    const faltas = faltasVerificacao(modelo, respostas);
    if (faltas.length) { rasc.faltas = faltas; toast(`Faltam ${faltas.length} ponto(s) para concluir.`, 'erro'); rerender(); return; }
    const nc = resumo.naoConformes;
    if (!await confirmar('Concluir a verificação?', nc
      ? `Serão registradas ${nc} não conformidade(s). Depois de concluída, a verificação não pode mais ser alterada.`
      : 'Todos os itens estão conformes. Depois de concluída, a verificação não pode mais ser alterada.', { ok: 'Concluir' })) return;
    try { await s.concluirVerificacao(v.id, rasc.obsGeral ?? ''); toast('Verificação concluída.'); rerender(); }
    catch (e) { toast(e.message || 'Falha ao concluir.', 'erro'); }
  };
  const descartar = async () => {
    if (!await confirmar('Descartar a verificação?', 'As respostas e fotos já registradas serão apagadas, e a verificação volta para a agenda como não iniciada.', { ok: 'Descartar', perigo: true })) return;
    try { await s.descartarVerificacao(v.id); toast('Verificação descartada.'); location.hash = '#/manut/verificacoes'; }
    catch (e) { toast(e.message || 'Falha ao descartar.', 'erro'); }
  };

  // Não conformidades: viram ordem de serviço (gestor, planejador, Chefia) ou são dispensadas, com motivo, pelo gestor.
  const campiVisP = s.campiManut();
  const pendenciaItem = (p) => {
    const acoes = [];
    if (p.situacao === 'os') acoes.push(el('a', { class: 'btn ghost sm', href: `#/manut/os/${p.osId}` }, `Ordem ${p.osId}`));
    else if (p.situacao === 'dispensada') acoes.push(el('span', { class: 'sub' }, `Dispensada por ${p.por?.nome || '—'}: ${p.motivo || ''}`));
    else {
      if (podeAbrirOS(user, v.campus, campiVisP)) acoes.push(el('button', { class: 'btn primario sm', type: 'button', 'aria-label': `Abrir ordem de serviço para: ${p.texto}`, onclick: () => prepararOS({
        campus: v.campus, tipoOS: 'preventiva', prioridade: 'media', ativoId: v.ativoId, localId: v.localId || null,
        titulo: `${p.texto} — ${v.ativoNome}`.slice(0, 140),
        descricao: `Não conformidade registrada na verificação “${v.modeloNome}”, concluída em ${fmtData(v.concluidaEm)}.\nItem: ${p.texto}${p.detalhe ? ' (' + p.detalhe + ')' : ''}\nObservação: ${p.obs || '—'}`,
        origem: { tipo: 'verificacao', verificacaoId: v.id, itemId: p.itemId } }) }, 'Abrir ordem de serviço'));
      if (podeGerirCampus(user, v.campus)) acoes.push(el('button', { class: 'btn ghost sm', type: 'button', 'aria-label': `Dispensar: ${p.texto}`,
        onclick: () => { rasc.dispensa = rasc.dispensa && rasc.dispensa.itemId === p.itemId ? null : { itemId: p.itemId, motivo: '' }; rerender(); } }, 'Dispensar'));
    }
    let painel = null;
    if (p.situacao === 'aberta' && rasc.dispensa && rasc.dispensa.itemId === p.itemId) {
      const tx = el('textarea', { rows: 2, maxlength: 600, 'aria-label': 'Motivo da dispensa', placeholder: 'Por que esta não conformidade não vira ordem de serviço (obrigatório)', oninput: (e) => { rasc.dispensa.motivo = e.target.value; } });
      tx.value = rasc.dispensa.motivo;
      painel = el('div', { class: 'os-painel' }, tx, el('div', { class: 'form-acoes' }, el('button', { class: 'btn primario sm', type: 'button', onclick: async () => {
        try { await s.dispensarPendencia(v.id, p.itemId, rasc.dispensa.motivo); rasc.dispensa = null; toast('Não conformidade dispensada.'); rerender(); }
        catch (e) { toast(e.message || 'Falha ao dispensar.', 'erro'); }
      } }, 'Confirmar dispensa')));
    }
    return el('li', {},
      el('span', {}, p.texto), p.detalhe ? el('span', { class: 'sub' }, ` · ${p.detalhe}`) : null,
      el('span', { class: 'sub item-ajuda' }, `${p.obs || 'Sem observação.'}${p.geraOS ? '' : ' (registro, sem ordem de serviço sugerida)'}`),
      el('div', { class: 'acoes-linha esquerda' }, acoes), painel);
  };

  return frag(
    voltar,
    el('section', { class: 'card' },
      el('div', { class: 'card-cab' },
        el('h1', {}, v.ativoNome, v.ativoCodigo ? el('span', { class: 'sub mono' }, ` ${v.ativoCodigo}`) : null),
        el('span', { class: `badge ${aberta ? 'st-analise' : 'st-atendimento'}` }, aberta ? 'Em andamento' : 'Concluída')),
      info('Verificação', `${v.modeloNome} · ${rotuloPeriodicidade(modelo.periodicidade)}`),
      info('Local', `${campusNome(v.campus)}${v.localId ? ' › ' + caminho(locais, v.localId) : ''}`),
      info('Prevista para', fmtData(v.prevista)),
      info('Iniciada', `${fmtDataHora(v.iniciadaEm)} · ${v.iniciadaPor?.nome || '—'}`),
      !aberta ? info('Concluída', `${fmtDataHora(v.concluidaEm)} · ${v.concluidaPor?.nome || '—'}`) : null,
      modelo.baseNormativa ? info('Base normativa', modelo.baseNormativa) : null,
      modelo.orientacoes ? el('div', { class: 'detalhe-desc' }, el('h3', {}, 'Orientações de segurança e execução'), el('p', {}, modelo.orientacoes)) : null),
    el('div', { class: 'verif-progresso', role: 'status' },
      el('progress', { max: resumo.total || 1, value: resumo.respondidos, 'aria-label': 'Itens respondidos' }),
      el('span', {}, `${resumo.respondidos} de ${resumo.total} itens`),
      resumo.naoConformes ? el('span', { class: 'ref-acima' }, `${resumo.naoConformes} não conforme(s)`) : null),
    grupos.map(g => el('section', { class: 'card verif-grupo' },
      g.nome ? el('h2', { class: 'grupo-titulo' }, g.nome) : null,
      g.itens.map(cartaoItem))),
    aberta
      ? (executa ? el('section', { class: 'card' },
          el('h2', {}, 'Concluir'),
          rasc.faltas && rasc.faltas.length ? el('div', { class: 'verif-faltas', role: 'alert' },
            el('strong', {}, 'Antes de concluir:'), el('ul', {}, rasc.faltas.slice(0, 12).map(f => el('li', {}, f)))) : null,
          txGeral,
          el('div', { class: 'form-acoes' },
            el('button', { class: 'btn ghost perigo', type: 'button', onclick: descartar }, 'Descartar'),
            el('button', { class: 'btn primario', type: 'button', onclick: concluir }, 'Concluir verificação')))
        : el('section', { class: 'card' }, el('p', { class: 'sub' }, 'Verificação em andamento. O preenchimento cabe à equipe de manutenção, ao planejador ou ao gestor do campus.')))
      : el('section', { class: 'card' },
          el('h2', {}, 'Resultado'),
          info('Itens', `${v.resumo?.conformes ?? resumo.conformes} conforme(s) · ${v.resumo?.naoConformes ?? resumo.naoConformes} não conforme(s) · ${v.resumo?.na ?? resumo.na} não se aplica(m)`),
          v.obsGeral ? info('Observações gerais', v.obsGeral) : null,
          (v.pendencias || []).length ? frag(
            el('h3', {}, `Não conformidades (${v.pendencias.length})`),
            el('ul', { class: 'manut-itens pendencias' }, v.pendencias.map(pendenciaItem))) : null));
}
