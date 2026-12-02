// =============================================================================
// Manutenção — Ordem de serviço (acompanhamento)
// Etapas copiadas do fluxo, "ação do momento" para quem responde pela etapa
// atual, evidências (fotos e PDFs) e linha do tempo com comentários.
// =============================================================================
import { el, frag, toast, confirmar, fmtData, fmtDataHora, previewAnexo } from '../ui.js';
import { campusNome } from '../config.js';
import { store } from '../store.js';
import {
  tipoOSNome, prioridadeNome, statusOS, osAberta, etapaAtualOS, proximaOpcionalOS, responsavelNome, acaoNome, prazoOS, prazoEtapaOS, caminho,
  podeVerManut, podeConduzirOS, podePausarOS, podeCancelarOS, podeParticiparOS,
} from '../manut.js';

// Textos em digitação (por OS): sobrevivem aos rerenders do store.
let rasc = { id: null, obs: '', motivo: '', comentario: '', painel: null };
let enviando = false;

const TIPO_EVENTO = { abertura: 'Abertura', etapa: 'Etapa', devolucao: 'Devolução', pausa: 'Pausa', retomada: 'Retomada', cancelamento: 'Cancelamento', encerramento: 'Encerramento', comentario: 'Comentário', consultoria: 'Consultoria' };

async function reduzirImagem(arquivo, lado = 1600, qualidade = 0.8) {
  if (!/^image\//.test(arquivo.type || '')) return arquivo;
  try {
    const bmp = await createImageBitmap(arquivo);
    const esc = Math.min(1, lado / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * esc); c.height = Math.round(bmp.height * esc);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return (await new Promise(r => c.toBlob(r, 'image/jpeg', qualidade))) || arquivo;
  } catch { return arquivo; }
}

export function viewManutOSDetalhe(rerender, id) {
  const s = store();
  const user = s.user;
  if (!user) { location.hash = '#/login'; return frag(); }
  if (!podeVerManut(user)) { location.hash = '#/'; return frag(); }

  const voltar = el('a', { class: 'voltar btn-link', href: '#/manut/os' }, '← Voltar às ordens de serviço');
  const os = s.listOrdens().find(o => o.id === id);
  if (!os) return frag(voltar, el('section', { class: 'card' }, el('h1', {}, 'Ordem de serviço não encontrada'),
    el('p', { class: 'sub' }, 'Confira o número, ou se você tem acesso ao campus desta ordem.')));

  if (rasc.id !== id) rasc = { id, obs: '', motivo: '', comentario: '', painel: null };
  const campiVis = s.campiManut();
  const locais = s.listLocais();
  const agora = Date.now();
  const st = statusOS(os.status);
  const etapa = etapaAtualOS(os);
  const conduz = podeConduzirOS(user, os, campiVis);
  const pausa = podePausarOS(user, os, campiVis);
  const cancela = podeCancelarOS(user, os, campiVis);
  const participa = podeParticiparOS(user, os, campiVis);
  const pz = prazoOS(os, agora);
  const pzEtapa = prazoEtapaOS(os, agora);
  const info = (rot, val) => el('div', { class: 'linha-info' }, el('span', { class: 'linha-rotulo' }, rot), el('span', { class: 'linha-valor' }, val));
  const executar = async (fn, ok) => {
    if (enviando) return;
    enviando = true;
    try { await fn(); rasc = { ...rasc, obs: '', motivo: '', painel: null }; if (ok) toast(ok); rerender(); }
    catch (e) { toast(e.message || 'Falha ao gravar.', 'erro'); }
    finally { enviando = false; }
  };

  // --- Etapas ---
  const SIT = { concluida: 'Concluída', atual: os.status === 'pausada' ? 'Pausada' : 'Em curso', pendente: 'A fazer', pulada: 'Dispensada' };
  const passos = el('ol', { class: 'os-etapas' }, os.etapas.map((e, i) => el('li', { class: `os-etapa sit-${e.situacao}` },
    el('span', { class: 'item-num', 'aria-hidden': 'true' }, e.situacao === 'concluida' ? '✓' : String(i + 1)),
    el('div', { class: 'os-etapa-corpo' },
      el('strong', {}, e.nome), ' ', el('span', { class: 'sub' }, SIT[e.situacao] || ''),
      el('span', { class: 'sub item-ajuda' }, `${acaoNome(e.acao)} · ${responsavelNome(e.responsavel)} · prazo de ${e.prazoDias || 0} ${e.prazoDias === 1 ? 'dia' : 'dias'}${e.opcional ? ' · opcional' : ''}${e.exigeEvidencia ? ' · exige evidência' : ''}`),
      e.concluidaEm ? el('span', { class: 'sub item-ajuda' }, `Concluída em ${fmtDataHora(e.concluidaEm)} por ${e.por?.nome || '—'}${e.obs ? ' — ' + e.obs : ''}`) : null))));

  // --- Ação do momento ---
  const acoes = [];
  if (os.status === 'andamento' && etapa) {
    if (etapa.acao === 'consultoria') {
      const eng = ['engenharia', 'chefe', 'admin'].includes(user.role);
      acoes.push(el('p', {}, os.consultor ? `Consultoria com: ${os.consultor.nome}. ` : 'Consultoria ainda não assumida por um profissional da Engenharia. ',
        eng && (!os.consultor || os.consultor.uid !== user.uid) ? el('button', { class: 'btn ghost sm', type: 'button',
          onclick: () => executar(() => s.assumirConsultoriaOS(os.id), 'Consultoria assumida.') }, os.consultor ? 'Assumir no lugar' : 'Assumir consultoria') : null));
    }
    if (conduz) {
      const opc = proximaOpcionalOS(os);
      const temEvidencia = (os.evidencias || []).some(x => x.etapaId === etapa.id);
      const txObs = el('textarea', { rows: 2, maxlength: 1000, 'aria-label': 'Registro da etapa', placeholder: 'O que foi feito ou decidido nesta etapa (opcional)', oninput: (e) => { rasc.obs = e.target.value; } });
      txObs.value = rasc.obs;
      const ultima = os.etapaAtual === os.etapas.length - 1;
      const concluir = (dispensarOpcional) => executar(() => s.avancarOS(os.id, { obs: rasc.obs.trim(), dispensarOpcional }), ultima ? 'Ordem de serviço encerrada.' : 'Etapa concluída.');
      acoes.push(
        el('p', {}, el('strong', {}, etapa.nome), ` — cabe a: ${responsavelNome(etapa.responsavel)}.`),
        etapa.exigeEvidencia && !temEvidencia ? el('p', { class: 'ref-acima' }, 'Esta etapa exige ao menos uma evidência (foto ou PDF) antes de ser concluída — anexe abaixo.') : null,
        txObs,
        el('div', { class: 'form-acoes' },
          os.etapaAtual > 0 ? el('button', { class: 'btn ghost', type: 'button', onclick: () => { rasc.painel = rasc.painel === 'devolver' ? null : 'devolver'; rerender(); } }, 'Devolver à etapa anterior') : null,
          opc ? el('button', { class: 'btn ghost', type: 'button', onclick: () => concluir(true) }, `Concluir e dispensar “${opc.nome}”`) : null,
          el('button', { class: 'btn primario', type: 'button', onclick: () => concluir(false) }, ultima ? 'Encerrar a ordem de serviço' : (opc ? `Concluir e seguir para “${opc.nome}”` : 'Concluir etapa'))));
    } else {
      acoes.push(el('p', { class: 'sub' }, `Aguardando: ${etapa.nome} — ${responsavelNome(etapa.responsavel)}.`));
    }
  } else if (os.status === 'pausada') {
    acoes.push(el('p', { class: 'sub' }, 'Ordem pausada. Os prazos seguem contando; retome para continuar as etapas.'));
  }
  const painelMotivo = (rotulo, botao, acao, perigo = false) => {
    const tx = el('textarea', { rows: 2, maxlength: 1000, 'aria-label': rotulo, placeholder: rotulo, oninput: (e) => { rasc.motivo = e.target.value; } });
    tx.value = rasc.motivo;
    return el('div', { class: 'os-painel' }, tx, el('div', { class: 'form-acoes' },
      el('button', { class: 'btn ghost', type: 'button', onclick: () => { rasc.painel = null; rasc.motivo = ''; rerender(); } }, 'Desistir'),
      el('button', { class: `btn ${perigo ? 'perigo' : 'primario'}`, type: 'button', onclick: acao }, botao)));
  };
  if (rasc.painel === 'devolver' && conduz) acoes.push(painelMotivo('Motivo da devolução (obrigatório)', 'Devolver', () => executar(() => s.devolverOS(os.id, rasc.motivo), 'Ordem devolvida à etapa anterior.')));
  if (rasc.painel === 'pausar' && pausa) acoes.push(painelMotivo('Motivo da pausa (obrigatório)', 'Pausar', () => executar(() => s.pausarOS(os.id, rasc.motivo), 'Ordem pausada.')));
  if (rasc.painel === 'cancelar' && cancela) acoes.push(painelMotivo('Motivo do cancelamento (obrigatório)', 'Cancelar a ordem', async () => {
    if (!rasc.motivo.trim()) { toast('Informe o motivo.', 'erro'); return; }
    if (!await confirmar('Cancelar a ordem de serviço?', 'A ordem é encerrada sem execução e não pode ser reaberta.', { ok: 'Cancelar a ordem', perigo: true })) return;
    executar(() => s.cancelarOS(os.id, rasc.motivo), 'Ordem cancelada.');
  }, true));
  const secundarias = osAberta(os) ? el('div', { class: 'acoes-linha esquerda' },
    os.status === 'andamento' && pausa ? el('button', { class: 'btn ghost sm', type: 'button', onclick: () => { rasc.painel = rasc.painel === 'pausar' ? null : 'pausar'; rerender(); } }, 'Pausar') : null,
    os.status === 'pausada' && pausa ? el('button', { class: 'btn primario sm', type: 'button', onclick: () => executar(() => s.retomarOS(os.id), 'Ordem retomada.') }, 'Retomar') : null,
    cancela ? el('button', { class: 'btn ghost perigo sm', type: 'button', onclick: () => { rasc.painel = rasc.painel === 'cancelar' ? null : 'cancelar'; rerender(); } }, 'Cancelar ordem') : null) : null;

  // --- Evidências ---
  const enviar = async (e) => {
    const arq = e.target.files && e.target.files[0];
    if (!arq) return;
    if (!/^image\/|^application\/pdf$/.test(arq.type || '')) { toast('Envie foto ou PDF.', 'erro'); return; }
    if (arq.size > 10 * 1024 * 1024) { toast('Arquivo acima de 10 MB.', 'erro'); return; }
    executar(async () => {
      const blob = await reduzirImagem(arq);
      const nome = blob === arq ? (arq.name || 'arquivo') : (arq.name || 'foto').replace(/\.[^.]+$/, '') + '.jpg';
      await s.anexarEvidenciaOS(os.id, blob, nome);
    }, 'Evidência anexada.');
  };
  const evidencias = (os.evidencias || []).map((ev, i) => {
    const img = /^image\//.test(ev.tipo || '') || /\.(jpe?g|png|webp)$/i.test(ev.nome || '');
    const meu = ev.porUid === user.uid || ['chefe', 'admin'].includes(user.role);
    return el('div', { class: 'os-evidencia' },
      el('button', { class: 'foto-abrir', type: 'button', 'aria-label': `Abrir evidência ${i + 1}`, onclick: () => previewAnexo({ url: ev.url, nome: ev.nome, tipo: img ? 'image/jpeg' : 'application/pdf' }) },
        img ? el('img', { src: ev.url, alt: `Evidência ${i + 1}`, loading: 'lazy' }) : el('span', { class: 'os-pdf' }, 'PDF')),
      el('div', { class: 'os-evidencia-info' }, el('span', {}, ev.nome),
        el('span', { class: 'sub item-ajuda' }, `${ev.etapaNome || '—'} · ${ev.por || '—'} · ${fmtDataHora(ev.ts)}`)),
      participa && meu ? el('button', { class: 'btn ghost perigo sm', type: 'button', 'aria-label': `Remover evidência ${i + 1}`,
        onclick: async () => { if (await confirmar('Remover a evidência?', `“${ev.nome}” será removida da ordem.`, { ok: 'Remover', perigo: true })) executar(() => s.removerEvidenciaOS(os.id, ev.path), 'Evidência removida.'); } }, '✕') : null);
  });

  // --- Linha do tempo ---
  const txCom = el('textarea', { rows: 2, maxlength: 1000, 'aria-label': 'Novo comentário', placeholder: 'Escreva um comentário para os envolvidos…', oninput: (e) => { rasc.comentario = e.target.value; } });
  txCom.value = rasc.comentario;
  const linha = (os.historico || []).slice().reverse().map(h => el('li', { class: `os-evento ev-${h.tipo}` },
    el('span', { class: 'sub' }, `${fmtDataHora(h.ts)} · ${TIPO_EVENTO[h.tipo] || h.tipo} · ${h.nome || '—'}`),
    el('span', { class: 'os-evento-texto' }, h.texto)));

  const origem = os.origem && os.origem.tipo === 'verificacao'
    ? el('a', { href: `#/manut/verificacao/${os.origem.verificacaoId}` }, 'Não conformidade de verificação') : 'Abertura direta';

  return frag(
    voltar,
    el('section', { class: 'card' },
      el('div', { class: 'card-cab' },
        el('h1', {}, os.titulo, el('span', { class: 'sub mono' }, ` ${os.id}`)),
        el('span', { class: `badge ${st.cor}` }, st.nome)),
      info('Tipo e prioridade', `${tipoOSNome(os.tipoOS).split(' (')[0]} · prioridade ${prioridadeNome(os.prioridade).toLowerCase()}`),
      info('Local', `${campusNome(os.campus)}${os.localId ? ' › ' + caminho(locais, os.localId) : ''}${os.localDetalhe ? ' · ' + os.localDetalhe : ''}`),
      os.ativoNome ? info('Ativo', `${os.ativoCodigo ? os.ativoCodigo + ' — ' : ''}${os.ativoNome}`) : null,
      info('Aberta em', `${fmtDataHora(os.abertaEm)} · ${os.abertaPor?.nome || '—'}`),
      info('Origem', origem),
      info('Prazo total', os.prazoEm ? frag(fmtData(os.prazoEm), pz === 'atrasada' ? el('span', { class: 'ref-acima' }, ' · atrasada') : (pz === 'fechada_atrasada' ? el('span', { class: 'ref-acima' }, ' · encerrada fora do prazo') : '')) : 'Sem prazo definido no fluxo'),
      pzEtapa ? info('Prazo da etapa atual', frag(fmtData(pzEtapa.limite), pzEtapa.atrasada ? el('span', { class: 'ref-acima' }, ' · atrasada') : '')) : null,
      os.encerradaEm ? info(os.status === 'cancelada' ? 'Cancelada em' : 'Encerrada em', fmtDataHora(os.encerradaEm)) : null,
      el('div', { class: 'detalhe-desc' }, el('h3', {}, 'Descrição do serviço'), el('p', {}, os.descricao))),
    osAberta(os) ? el('section', { class: 'card os-acao' }, el('h2', {}, 'Ação do momento'), acoes, secundarias) : null,
    el('section', { class: 'card' }, el('h2', {}, `Etapas — ${os.fluxoNome || 'fluxo'}`), passos),
    el('section', { class: 'card' },
      el('div', { class: 'card-cab' }, el('h2', {}, 'Evidências ', el('span', { class: 'sub' }, String((os.evidencias || []).length))),
        participa ? el('label', { class: 'btn ghost sm foto-add' }, enviando ? 'Enviando…' : '+ Foto ou PDF',
          el('input', { type: 'file', accept: 'image/*,application/pdf', 'aria-label': 'Anexar evidência', disabled: enviando, onchange: enviar })) : null),
      evidencias.length ? el('div', { class: 'os-evidencias' }, evidencias) : el('p', { class: 'sub' }, 'Nenhuma evidência anexada.')),
    el('section', { class: 'card' },
      el('h2', {}, 'Linha do tempo'),
      participa ? el('div', { class: 'os-painel' }, txCom, el('div', { class: 'form-acoes' },
        el('button', { class: 'btn ghost', type: 'button', onclick: () => executar(async () => { await s.comentarOS(os.id, rasc.comentario); rasc.comentario = ''; }, 'Comentário registrado.') }, 'Comentar'))) : null,
      el('ul', { class: 'os-linha' }, linha)));
}
