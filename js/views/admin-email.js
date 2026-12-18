// =============================================================================
// Administração › E-mail — configuração do envio das notificações (v3.1)
// -----------------------------------------------------------------------------
// Só Chefia/Admin. Tudo é configurado aqui, sem mexer no GitHub ou no Azure:
//   • Microsoft 365 (Graph) — registro de aplicativo criado pela DTI (recomendado)
//   • SMTP — servidor, porta, usuário e senha (STARTTLS/TLS, nunca em claro)
// Segredos: vão só para o servidor, que os guarda CIFRADOS e nunca os devolve —
// o campo apenas permite substituir. Cada alteração e cada teste vão para o log.
// =============================================================================
import { el, campo, select, toast, fmtDataHora } from '../ui.js';
import { api } from '../api.js';

let estado = { carregando: false, carregado: false, dados: null, erro: null };

const PRESET_M365 = { host: 'smtp.office365.com', porta: 587, seguranca: 'starttls' };
const GRUPOS = [
  { rotulo: 'Chamados', filtro: (t) => t.startsWith('chamado-') },
  { rotulo: 'Demandas', filtro: (t) => !t.startsWith('chamado-') },
];

function carregar(rerender) {
  if (estado.carregando) return;
  estado = { ...estado, carregando: true, erro: null };
  api.emailConfig()
    .then((d) => { estado = { carregando: false, carregado: true, dados: d, erro: null }; })
    .catch((e) => { estado = { carregando: false, carregado: true, dados: null, erro: e.message || 'Falha ao carregar.' }; })
    .finally(() => rerender());
}

export function secaoEmail(s, rerender) {
  if (s.mode !== 'firebase') {
    return el('section', { class: 'card' },
      el('h2', {}, 'Notificações por e-mail'),
      el('p', { class: 'sub' }, 'Disponível somente no ambiente de produção (o envio é feito pelo servidor). No modo demonstração nenhum e-mail é enviado.'));
  }
  if (!estado.carregado) {
    carregar(rerender);
    return el('section', { class: 'card', 'aria-busy': 'true' }, el('h2', {}, 'Notificações por e-mail'), el('p', { class: 'sub' }, 'Carregando a configuração…'));
  }
  if (estado.erro) {
    return el('section', { class: 'card' },
      el('h2', {}, 'Notificações por e-mail'),
      el('p', { class: 'email-msg erro', role: 'alert' }, estado.erro),
      el('p', { class: 'sub' }, 'A configuração de e-mail usa a camada de API do Portal (Azure). Neste endereço ela pode não estar disponível.'),
      el('button', { class: 'btn ghost', type: 'button', onclick: () => { estado.carregado = false; rerender(); } }, 'Tentar novamente'));
  }
  const { config, tipos, tiposPadrao, diagnostico } = estado.dados;
  return el('div', { class: 'email-admin' },
    cardStatus(config, diagnostico),
    cardForm(config || {}, tipos, tiposPadrao, rerender));
}

// ---------------------------------------------------------------------------
function linha(rotulo, valor) {
  return el('div', { class: 'linha-info' }, el('span', { class: 'linha-rotulo' }, rotulo), el('span', { class: 'linha-valor' }, valor));
}
const pilula = (ok, txtOk, txtNao, neutro = false) =>
  el('span', { class: `email-pilula ${ok ? 'ok' : (neutro ? 'neutro' : 'falha')}` }, ok ? txtOk : txtNao);

function cardStatus(c, diag) {
  const t = c && c.ultimoTeste;
  const leitura = (diag && diag.leituraServidor) || {};
  return el('section', { class: 'card email-status' },
    el('div', { class: 'card-cab' },
      el('h2', {}, 'Notificações por e-mail'),
      pilula(!!(c && c.ativo), 'Envio ativo', 'Envio desativado', true)),
    el('p', { class: 'sub' }, 'Quando ativo, cada aviso do sino também chega por e-mail ao destinatário, com um link para o Portal. O e-mail leva só o resumo do aviso, sem nomes nem dados pessoais.'),
    c ? [
      linha('Modo de envio', c.provedor === 'graph' ? 'Microsoft 365 (Graph)' : `SMTP — ${c.host || '—'}:${c.porta || '—'}`),
      linha('Remetente', c.remetente ? `${c.nomeRemetente || ''} <${c.remetente}>` : '—'),
      linha('Último teste', t
        ? el('span', {}, pilula(t.ok, 'Sucesso', 'Falhou'), ' ', fmtDataHora(t.ts), t.por ? ` — ${t.por}` : '')
        : 'nenhum teste ainda'),
      t && !t.ok ? el('div', { class: 'email-msg erro' }, t.mensagem,
        t.tecnico ? el('details', {}, el('summary', {}, 'Detalhe técnico'), el('code', {}, t.tecnico)) : null) : null,
      linha('Atualizado em', c.atualizadoEm ? `${fmtDataHora(c.atualizadoEm)}${c.atualizadoPor ? ' — ' + c.atualizadoPor : ''}` : '—'),
    ] : linha('Configuração', 'ainda não configurado'),
    linha('Leitura pelo servidor', leitura.ok
      ? pilula(true, 'OK', '')
      : el('span', {}, pilula(false, '', 'Pendente'), ' ', leitura.motivo || '')),
    linha('Cifragem dos segredos', diag && diag.cifragem
      ? (diag.chaveDedicada ? 'AES-256-GCM, chave dedicada do servidor' : 'AES-256-GCM, chave derivada da credencial do servidor')
      : el('span', {}, pilula(false, '', 'Indisponível'), ' o servidor não tem material de chave')),
    !leitura.ok ? el('p', { class: 'nota' }, 'Sem a leitura pelo servidor, o teste funciona, mas os avisos automáticos não saem por e-mail. Ver docs/EMAIL-NOTIFICACOES.md (papel “Cloud Datastore Viewer”).') : null);
}

// ---------------------------------------------------------------------------
function cardForm(c, tipos, tiposPadrao, rerender) {
  let sujo = false;
  const marcar = () => { sujo = true; };

  const ckAtivo = el('input', { type: 'checkbox', checked: !!c.ativo });
  const provAtual = c.provedor || 'graph';
  const rdGraph = el('input', { type: 'radio', name: 'email-prov', value: 'graph', checked: provAtual === 'graph' });
  const rdSmtp = el('input', { type: 'radio', name: 'email-prov', value: 'smtp', checked: provAtual === 'smtp' });

  // Microsoft 365 (Graph)
  const inTenant = el('input', { type: 'text', value: c.tenantId || '', placeholder: 'ex.: cp2.g12.br ou 00000000-0000-…', autocomplete: 'off', spellcheck: 'false' });
  const inClient = el('input', { type: 'text', value: c.clientId || '', placeholder: '00000000-0000-0000-0000-000000000000', autocomplete: 'off', spellcheck: 'false' });
  const inSegredo = el('input', { type: 'password', autocomplete: 'new-password', maxlength: 512,
    placeholder: c.segredoDefinido ? '•••••••• definido — deixe em branco para manter' : 'cole o segredo do aplicativo' });
  // SMTP
  const inHost = el('input', { type: 'text', value: c.host || '', placeholder: 'smtp.office365.com', autocomplete: 'off', spellcheck: 'false' });
  const inPorta = el('input', { type: 'number', min: 1, max: 65535, value: c.porta || 587 });
  const selSeg = select([{ id: 'starttls', nome: 'STARTTLS (porta 587)' }, { id: 'tls', nome: 'TLS direto (porta 465)' }], { value: c.seguranca || 'starttls', placeholder: null });
  const inUsuario = el('input', { type: 'text', value: c.usuario || '', placeholder: 'conta@cp2.g12.br', autocomplete: 'off', spellcheck: 'false' });
  const inSenha = el('input', { type: 'password', autocomplete: 'new-password', maxlength: 512,
    placeholder: c.senhaDefinida ? '•••••••• definida — deixe em branco para manter' : 'senha da conta' });
  // Comuns
  const inRem = el('input', { type: 'email', value: c.remetente || '', placeholder: 'engenharia@cp2.g12.br', autocomplete: 'off' });
  const inNome = el('input', { type: 'text', maxlength: 80, value: c.nomeRemetente || 'Portal da Engenharia — CPII' });
  const inResp = el('input', { type: 'email', value: c.responderPara || '', placeholder: 'opcional' });
  const inUrl = el('input', { type: 'url', value: c.urlPortal || location.origin, placeholder: 'https://…' });

  const tiposAtivos = new Set(Array.isArray(c.tipos) ? c.tipos : tiposPadrao);
  const cksTipo = [];
  const grupos = GRUPOS.map(g => el('fieldset', { class: 'email-tipos' },
    el('legend', {}, g.rotulo),
    Object.entries(tipos).filter(([id]) => g.filtro(id)).map(([id, nome]) => {
      const ck = el('input', { type: 'checkbox', value: id, checked: tiposAtivos.has(id) });
      cksTipo.push(ck);
      return el('label', { class: 'chk-item' }, ck, el('span', { class: 'chk-rotulo' }, nome));
    })));

  const blocoGraph = el('div', { class: 'email-bloco' },
    el('div', { class: 'form-linha' },
      campo('ID do locatário (tenant)', inTenant, 'Fornecido pela DTI (Microsoft Entra ID).'),
      campo('ID do aplicativo (client ID)', inClient)),
    campo('Segredo do aplicativo', inSegredo, c.segredoDefinido
      ? 'Guardado cifrado no servidor e nunca exibido. Preencha só para substituir.'
      : 'Vai direto para o servidor, onde fica cifrado. Depois de salvo, não aparece mais.'));
  const blocoSmtp = el('div', { class: 'email-bloco' },
    el('div', { class: 'form-linha' }, campo('Servidor SMTP', inHost), campo('Porta', inPorta)),
    el('div', { class: 'form-linha' }, campo('Segurança', selSeg), campo('Usuário (login)', inUsuario)),
    campo('Senha', inSenha, c.senhaDefinida
      ? 'Guardada cifrada no servidor e nunca exibida. Preencha só para substituir.'
      : 'Vai direto para o servidor, onde fica cifrada. Depois de salva, não aparece mais.'),
    el('button', { class: 'btn ghost sm', type: 'button', onclick: () => {
      inHost.value = PRESET_M365.host; inPorta.value = PRESET_M365.porta; selSeg.value = PRESET_M365.seguranca; marcar();
    } }, 'Preencher para Microsoft 365'),
    el('p', { class: 'email-msg aviso' },
      'A Microsoft está desligando o SMTP com senha no Microsoft 365 a partir do fim de janeiro de 2027 (exceções até 31/03/2027). Use este modo para começar e migre para o modo Microsoft 365 (Graph).'));

  const atualizarModo = () => {
    const graph = rdGraph.checked;
    blocoGraph.hidden = !graph; blocoSmtp.hidden = graph;
  };
  atualizarModo();
  [rdGraph, rdSmtp].forEach(r => r.addEventListener('change', () => { atualizarModo(); marcar(); }));
  inPorta.addEventListener('change', () => { if (+inPorta.value === 465) selSeg.value = 'tls'; else if (+inPorta.value === 587) selSeg.value = 'starttls'; });

  const resultado = el('div', { class: 'email-resultado', role: 'status', 'aria-live': 'polite' });
  const btnSalvar = el('button', { class: 'btn primario', type: 'submit' }, 'Salvar configuração');
  const btnTeste = el('button', { class: 'btn ghost', type: 'button' }, 'Enviar e-mail de teste');

  const coletar = () => ({
    ativo: ckAtivo.checked,
    provedor: rdGraph.checked ? 'graph' : 'smtp',
    tenantId: inTenant.value.trim(), clientId: inClient.value.trim(),
    host: inHost.value.trim(), porta: +inPorta.value, seguranca: selSeg.value, usuario: inUsuario.value.trim(),
    remetente: inRem.value.trim(), nomeRemetente: inNome.value.trim(), responderPara: inResp.value.trim(),
    urlPortal: inUrl.value.trim(), tipos: cksTipo.filter(k => k.checked).map(k => k.value),
  });

  const ocupado = (b) => { btnSalvar.disabled = b; btnTeste.disabled = b; };

  async function salvar() {
    const segredos = {};
    if (inSenha.value) segredos.senha = inSenha.value;
    if (inSegredo.value) segredos.segredo = inSegredo.value;
    const r = await api.salvarEmailConfig(coletar(), segredos);
    inSenha.value = ''; inSegredo.value = '';
    sujo = false;
    estado.dados = { ...estado.dados, config: r.config };
    return r;
  }

  const form = el('form', { class: 'form-grid', novalidate: true, oninput: marcar, onchange: marcar, onsubmit: async (e) => {
    e.preventDefault();
    ocupado(true); btnSalvar.textContent = 'Salvando…';
    try {
      await salvar();
      toast('Configuração de e-mail salva.');
      rerender();
    } catch (err) {
      resultado.replaceChildren(el('p', { class: 'email-msg erro', role: 'alert' }, err.message || 'Não foi possível salvar.'));
      ocupado(false); btnSalvar.textContent = 'Salvar configuração';
    }
  } },
    el('label', { class: 'email-chave' }, ckAtivo,
      el('span', {}, el('strong', {}, 'Enviar as notificações também por e-mail'),
        el('span', { class: 'campo-hint' }, 'Desligado, nada é enviado; o sino do Portal continua funcionando normalmente.'))),

    el('fieldset', { class: 'email-modo' },
      el('legend', {}, 'Modo de envio'),
      el('label', { class: 'email-opcao' }, rdGraph, el('span', {}, el('strong', {}, 'Microsoft 365 (Graph)'), el('span', { class: 'campo-hint' }, 'Recomendado. Registro de aplicativo criado uma vez pela DTI; envia como a caixa da Engenharia, sem senha de pessoa.'))),
      el('label', { class: 'email-opcao' }, rdSmtp, el('span', {}, el('strong', {}, 'SMTP'), el('span', { class: 'campo-hint' }, 'Servidor, usuário e senha. Útil para começar ou para outro provedor.')))),
    blocoGraph, blocoSmtp,

    el('h3', { class: 'sub-titulo' }, 'Remetente e link'),
    el('div', { class: 'form-linha' },
      campo('E-mail remetente', inRem, 'No SMTP, a conta precisa poder enviar por este endereço ("Enviar como"), ou use o próprio e-mail da conta.'),
      campo('Nome exibido', inNome)),
    el('div', { class: 'form-linha' },
      campo('Responder para', inResp, 'Opcional. Para onde vão as respostas (ex.: engenharia@cp2.g12.br).'),
      campo('Endereço do Portal', inUrl, 'Usado no botão “Abrir no Portal”.')),

    el('h3', { class: 'sub-titulo' }, 'Quais avisos vão por e-mail'),
    el('div', { class: 'email-grupos' }, grupos),
    el('p', { class: 'nota' }, 'Cada usuário também pode desligar os e-mails para si em “Meu espaço”.'),

    el('div', { class: 'email-acoes' }, btnSalvar, btnTeste),
    resultado,

    el('details', { class: 'email-ajuda' },
      el('summary', {}, 'Como preparar a conta de envio'),
      el('h4', {}, 'Microsoft 365 (Graph) — pedir à DTI'),
      el('ol', {},
        el('li', {}, 'Criar um registro de aplicativo no Microsoft Entra ID (ex.: “Portal da Engenharia — e-mail”).'),
        el('li', {}, 'Conceder a permissão de aplicativo Microsoft Graph “Mail.Send”, com consentimento de administrador.'),
        el('li', {}, 'Restringir o app à caixa remetente (RBAC for Applications ou Application Access Policy), para que ele só envie como essa caixa.'),
        el('li', {}, 'Gerar um segredo do cliente e informar aqui: ID do locatário, ID do aplicativo e o segredo. Anotar a validade do segredo para renová-lo.')),
      el('h4', {}, 'SMTP com conta do Microsoft 365'),
      el('ol', {},
        el('li', {}, 'A caixa precisa estar com “SMTP autenticado” habilitado (a DTI habilita por caixa).'),
        el('li', {}, 'A conta não pode exigir MFA no login por senha.'),
        el('li', {}, 'Para enviar como outra caixa (ex.: a compartilhada engenharia@), a conta precisa da permissão “Enviar como” nela.')),
      el('p', { class: 'nota' }, 'O botão de teste envia para o seu próprio e-mail e mostra a causa provável se falhar.')));

  btnTeste.addEventListener('click', async () => {
    ocupado(true); btnTeste.textContent = sujo ? 'Salvando e testando…' : 'Testando…';
    resultado.replaceChildren(el('p', { class: 'sub' }, 'Conectando ao serviço de e-mail…'));
    try {
      if (sujo) await salvar();
      const r = await api.testarEmail();
      estado.carregado = false; // recarrega o status (último teste)
      resultado.replaceChildren(
        el('p', { class: `email-msg ${r.ok ? 'ok' : 'erro'}`, role: r.ok ? null : 'alert' }, r.mensagem),
        r.tecnico ? el('details', {}, el('summary', {}, 'Detalhe técnico'), el('code', {}, r.tecnico)) : null,
        el('button', { class: 'btn ghost sm', type: 'button', onclick: () => rerender() }, 'Atualizar status'));
      toast(r.ok ? 'E-mail de teste enviado.' : 'O teste falhou. Veja o motivo abaixo.', r.ok ? 'ok' : 'erro');
    } catch (err) {
      resultado.replaceChildren(el('p', { class: 'email-msg erro', role: 'alert' }, err.message || 'Falha no teste.'));
    }
    ocupado(false); btnTeste.textContent = 'Enviar e-mail de teste';
  });

  return el('section', { class: 'card' }, el('h2', {}, 'Configuração'), form);
}
