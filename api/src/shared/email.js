// =============================================================================
// Notificações por e-mail — configuração, modelo da mensagem e envio.
//
// Dois provedores, ambos configurados pela área administrativa do Portal:
//   • 'smtp'  — servidor SMTP com usuário e senha (STARTTLS na 587 ou TLS na 465;
//               NUNCA em claro). Serve para começar com uma caixa de usuário e
//               para qualquer provedor (inclusive Azure Communication Services).
//               Atenção: a Microsoft está desligando o SMTP com senha no
//               Exchange Online a partir do fim de janeiro de 2027.
//   • 'graph' — Microsoft 365 via Microsoft Graph (sendMail), com um registro de
//               aplicativo (OAuth 2.0, client credentials) criado pela DTI.
//               Envia como a caixa remetente (inclusive caixa COMPARTILHADA),
//               sem senha de pessoa e sem "Enviar como".
// Os segredos (senha SMTP / segredo do app) ficam cifrados (shared/cripto.js)
// e nunca voltam ao navegador.
// =============================================================================
const nodemailer = require('nodemailer');
const { decifrar } = require('./cripto');
const { sanitizar } = require('./http');

const DOC_CONFIG = 'config/email';
const CTX_SENHA = 'config/email#senhaSmtp';
const CTX_SEGREDO = 'config/email#segredoGraph';

// Tipos de notificação (iguais aos de js/notificacoes.js e das Security Rules).
const TIPOS = {
  'chamado-novo': 'Novo chamado',
  'chamado-diligencia': 'Chamado em diligência',
  'chamado-resolvido': 'Chamado resolvido',
  'chamado-desfecho': 'Desfecho do chamado',
  'chamado-atendimento': 'Chamado sob sua responsabilidade',
  'chamado-comentario': 'Comentário no chamado',
  'chamado-anexo': 'Anexos no chamado',
  'chamado-atualizado': 'Chamado atualizado',
  nova: 'Nova demanda',
  diligencia: 'Diligência da demanda',
  comentario: 'Comentário na demanda',
  codir: 'Envio ao CODIR',
  fila: 'Demanda na fila',
  concluido: 'Demanda concluída',
  devolvida: 'Demanda devolvida ao chamado',
};
const TIPOS_PADRAO = Object.keys(TIPOS).filter((t) => t !== 'chamado-anexo');

const PORTAS = [25, 465, 587, 2525];
const RE_EMAIL = /^[A-Za-z0-9._%+'-]{1,64}@[A-Za-z0-9.-]{1,180}\.[A-Za-z]{2,24}$/;
const RE_HOST = /^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const RE_GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RE_TENANT = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[A-Za-z0-9-]{1,63}(\.[A-Za-z0-9-]{1,63})+)$/i;
const semQuebra = (s) => String(s || '').replace(/[\r\n\t]+/g, ' ').trim();

// ---- Configuração -------------------------------------------------------------
// Normaliza e valida o que veio da tela. Retorna { cfg, erros[] }.
// Segredos NÃO passam por aqui (são tratados à parte, só para substituir).
function validarConfig(e = {}) {
  const erros = [];
  const cfg = {
    ativo: e.ativo === true,
    provedor: e.provedor === 'graph' ? 'graph' : 'smtp',
    host: semQuebra(e.host).toLowerCase(),
    porta: Number(e.porta) || 587,
    seguranca: e.seguranca === 'tls' ? 'tls' : 'starttls',
    usuario: semQuebra(e.usuario).slice(0, 254),
    tenantId: semQuebra(e.tenantId),
    clientId: semQuebra(e.clientId),
    remetente: semQuebra(e.remetente).toLowerCase(),
    nomeRemetente: semQuebra(e.nomeRemetente).slice(0, 80) || 'Portal da Engenharia — CPII',
    responderPara: semQuebra(e.responderPara).toLowerCase(),
    urlPortal: semQuebra(e.urlPortal).replace(/\/+$/, ''),
    tipos: Array.isArray(e.tipos) ? [...new Set(e.tipos.filter((t) => TIPOS[t]))] : TIPOS_PADRAO,
  };
  if (!RE_EMAIL.test(cfg.remetente)) erros.push('Informe um e-mail remetente válido.');
  if (cfg.responderPara && !RE_EMAIL.test(cfg.responderPara)) erros.push('O "responder para" não é um e-mail válido.');
  let u = null;
  try { u = new URL(cfg.urlPortal); } catch { /* inválida */ }
  if (!u || u.protocol !== 'https:' || u.username || u.password || u.search || u.hash)
    erros.push('Informe o endereço do Portal começando com https:// (sem parâmetros).');
  if (cfg.provedor === 'smtp') {
    if (!RE_HOST.test(cfg.host)) erros.push('Informe o servidor SMTP (ex.: smtp.office365.com).');
    if (!PORTAS.includes(cfg.porta)) erros.push('Porta SMTP deve ser 587 (STARTTLS), 465 (TLS), 25 ou 2525.');
    if (cfg.porta === 465 && cfg.seguranca !== 'tls') cfg.seguranca = 'tls';
    if (!cfg.usuario) erros.push('Informe o usuário (login) do SMTP.');
  } else {
    if (!RE_TENANT.test(cfg.tenantId)) erros.push('ID do locatário (tenant) inválido.');
    if (!RE_GUID.test(cfg.clientId)) erros.push('ID do aplicativo (client ID) inválido.');
  }
  return { cfg, erros };
}

// Visão segura para o navegador (sem cifras).
function configPublica(d) {
  if (!d) return null;
  const { senhaCifrada, segredoCifrado, ...resto } = d;
  return { ...resto, senhaDefinida: !!senhaCifrada, segredoDefinido: !!segredoCifrado };
}

// ---- Modelo da mensagem ---------------------------------------------------------
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// { titulo, texto, url, rotuloBotao, rodape } → { assunto, html, texto }
function montarMensagem({ titulo, texto, url, rotuloBotao = 'Abrir no Portal', rodape }) {
  const assunto = ('Portal da Engenharia: ' + semQuebra(texto || titulo)).slice(0, 160);
  const rod = rodape || 'Você recebe este aviso porque tem acesso ao Portal da Engenharia do Colégio Pedro II. '
    + 'Para deixar de receber estes e-mails, acesse “Meu espaço” no Portal. Mensagem automática.';
  const html = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><title>${esc(assunto)}</title></head>
<body style="margin:0;padding:0;background:#F3F1EA;">
<div style="display:none;max-height:0;overflow:hidden;">${esc(texto)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3F1EA;">
<tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:12px;overflow:hidden;border:1px solid #E2DED2;">
<tr><td style="background:#4A5834;padding:18px 28px;">
<span style="font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:17px;font-weight:700;color:#FFFFFF;letter-spacing:.2px;">Portal da Engenharia</span>
<span style="font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:13px;color:#E4DCC2;">&nbsp;·&nbsp;Colégio Pedro II</span>
</td></tr>
<tr><td style="height:4px;background:#A6925A;line-height:4px;font-size:0;">&nbsp;</td></tr>
<tr><td style="padding:28px 28px 8px;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
<p style="margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:.6px;text-transform:uppercase;color:#6B5F3A;">${esc(titulo)}</p>
<p style="margin:0 0 22px;font-size:17px;line-height:1.5;color:#1F2318;">${esc(texto)}</p>
${url ? `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:8px;background:#4A5834;">
<a href="${esc(url)}" style="display:inline-block;padding:12px 22px;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:8px;">${esc(rotuloBotao)}</a>
</td></tr></table>
<p style="margin:16px 0 0;font-size:12px;line-height:1.5;color:#5C6152;">Se o botão não funcionar, copie o endereço: <span style="color:#4A5834;word-break:break-all;">${esc(url)}</span></p>` : ''}
</td></tr>
<tr><td style="padding:22px 28px 26px;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
<p style="margin:0;padding-top:16px;border-top:1px solid #ECE8DC;font-size:12px;line-height:1.55;color:#5C6152;">${esc(rod)}</p>
<p style="margin:8px 0 0;font-size:12px;color:#5C6152;">Seção de Engenharia — SENG/DECOF</p>
</td></tr>
</table></td></tr></table></body></html>`;
  const txt = `${titulo}\n\n${texto}\n\n${url ? rotuloBotao + ': ' + url + '\n\n' : ''}--\n${rod}\nSeção de Engenharia — SENG/DECOF\n`;
  return { assunto, html, texto: txt };
}

// Mensagem de uma notificação do Portal (só o texto curto da notificação e o
// link — sem nomes nem dados pessoais: minimização, LGPD art. 6º, III).
function mensagemDaNotificacao(n, urlPortal) {
  const link = n.link && /^#\/(demanda|chamado)\/[A-Za-z0-9_-]{1,40}$/.test(n.link)
    ? n.link
    : (/^[A-Za-z0-9_-]{1,40}$/.test(n.demandaId || '') ? '#/' + (String(n.tipo).startsWith('chamado') ? 'chamado' : 'demanda') + '/' + n.demandaId : '');
  return montarMensagem({
    titulo: TIPOS[n.tipo] || 'Notificação',
    texto: String(n.texto || '').slice(0, 300),
    url: urlPortal ? urlPortal + '/' + link : '',
  });
}

// ---- Envio ----------------------------------------------------------------------
class ErroEnvio extends Error {
  constructor(motivo, tecnico) { super(motivo); this.motivo = motivo; this.tecnico = tecnico || ''; }
}

const remetenteFmt = (cfg) => ({ name: cfg.nomeRemetente, address: cfg.remetente });

// --- SMTP
const transportes = new Map(); // chave da config → transporter em pool
function transporteSmtp(cfg, senha, { pool = true } = {}) {
  const opts = {
    host: cfg.host, port: cfg.porta,
    secure: cfg.seguranca === 'tls',
    requireTLS: cfg.seguranca !== 'tls',      // nunca envia credencial em claro
    auth: { user: cfg.usuario, pass: senha },
    tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true, servername: cfg.host },
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000,
    disableFileAccess: true, disableUrlAccess: true,
  };
  if (!pool) return nodemailer.createTransport(opts);
  const k = JSON.stringify([cfg.host, cfg.porta, cfg.seguranca, cfg.usuario, cfg.atualizadoEm || 0]);
  if (!transportes.has(k)) {
    for (const t of transportes.values()) { try { t.close(); } catch { } }
    transportes.clear();
    transportes.set(k, nodemailer.createTransport({ ...opts, pool: true, maxConnections: 2, maxMessages: 50 }));
  }
  return transportes.get(k);
}

function traduzErroSmtp(e, cfg) {
  const resp = String((e && e.response) || '');
  const cod = (e && e.code) || '';
  const tec = sanitizar([cod, e && e.responseCode, resp || (e && e.message)].filter(Boolean).join(' ')).slice(0, 240);
  const has = (...xs) => xs.some((x) => resp.includes(x) || String(e && e.message).includes(x));
  if (has('5.7.139', 'SmtpClientAuthentication is disabled', 'basic authentication is disabled'))
    return new ErroEnvio('A Microsoft recusou o login por SMTP: o "SMTP autenticado" (SMTP AUTH) está desativado para esta caixa ou para o locatário, ou a política de segurança exige MFA. Peça à DTI para habilitá-lo nesta caixa ou use o modo Microsoft 365 (Graph).', tec);
  if (has('5.7.30', 'Basic authentication is not supported'))
    return new ErroEnvio('A Microsoft não aceita mais login com senha (autenticação básica) para SMTP nesta caixa. Use o modo Microsoft 365 (Graph).', tec);
  if (has('5.2.252', 'SendAsDenied', '5.7.60', 'SendAsDeniedException'))
    return new ErroEnvio(`A conta ${cfg.usuario} não tem permissão "Enviar como" no remetente ${cfg.remetente}. Peça a permissão à DTI ou use o próprio e-mail da conta como remetente.`, tec);
  if (has('5.7.708', '5.7.705', '5.7.750'))
    return new ErroEnvio('O envio foi bloqueado pela Microsoft por restrição do locatário ou da conta. Procure a DTI.', tec);
  if (cod === 'EAUTH' || has('535', '5.7.3', '5.7.57'))
    return new ErroEnvio('Usuário ou senha recusados pelo servidor. Confira a senha. Se a conta usa autenticação em dois fatores (MFA), o login por senha não funciona: use uma conta de serviço sem MFA ou o modo Microsoft 365 (Graph).', tec);
  if (cod === 'ETLS' || /certificate|self.signed|TLS|SSL/i.test(String(e && e.message)))
    return new ErroEnvio(`Falha na conexão segura (TLS) com ${cfg.host}. Confira o servidor e o modo de segurança (587 = STARTTLS, 465 = TLS).`, tec);
  if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ENOTFOUND', 'ECONNREFUSED', 'ECONNRESET'].includes(cod) || /ENOTFOUND|ECONNREFUSED|timeout/i.test(String(e && e.message)))
    return new ErroEnvio(`Não foi possível conectar a ${cfg.host}:${cfg.porta}. Confira o servidor e a porta.`, tec);
  if (cod === 'EENVELOPE' || has('550', '553', '554'))
    return new ErroEnvio('O servidor recusou o remetente ou o destinatário. Confira o e-mail remetente e se a conta pode enviar por ele.', tec);
  return new ErroEnvio('O servidor SMTP recusou o envio.', tec);
}

// --- Microsoft Graph
const tokensGraph = new Map();
async function tokenGraph(cfg, segredo) {
  const k = cfg.tenantId + '|' + cfg.clientId + '|' + (cfg.atualizadoEm || 0);
  const c = tokensGraph.get(k);
  if (c && c.exp > Date.now() + 60e3) return c.token;
  let r;
  try {
    r = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(cfg.tenantId)}/oauth2/v2.0/token`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: cfg.clientId, client_secret: segredo,
        scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }),
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) { throw new ErroEnvio('Não foi possível falar com o login da Microsoft (login.microsoftonline.com).', sanitizar(e.message)); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.access_token) {
    const d = String(data.error_description || data.error || r.status);
    const tec = sanitizar(d.split('\r\n')[0]).slice(0, 240);
    if (/AADSTS7000215|AADSTS7000222/.test(d)) throw new ErroEnvio('O segredo do aplicativo está errado ou expirou. Gere um novo segredo no registro do app (DTI) e substitua aqui.', tec);
    if (/AADSTS700016/.test(d)) throw new ErroEnvio('Aplicativo não encontrado neste locatário. Confira o ID do aplicativo (client ID) e o ID do locatário.', tec);
    if (/AADSTS90002|AADSTS900023/.test(d)) throw new ErroEnvio('Locatário (tenant) não encontrado. Confira o ID do locatário.', tec);
    throw new ErroEnvio('A Microsoft recusou as credenciais do aplicativo.', tec);
  }
  tokensGraph.clear();
  tokensGraph.set(k, { token: data.access_token, exp: Date.now() + (Number(data.expires_in) || 3600) * 1000 });
  return data.access_token;
}

async function enviarGraph(cfg, segredo, { para, assunto, html }) {
  const token = await tokenGraph(cfg, segredo);
  const message = {
    subject: assunto,
    body: { contentType: 'HTML', content: html },
    toRecipients: [{ emailAddress: { address: para } }],
    internetMessageHeaders: [{ name: 'X-Portal-Engenharia', value: 'notificacao' }],
  };
  if (cfg.responderPara) message.replyTo = [{ emailAddress: { address: cfg.responderPara } }];
  let r;
  try {
    r = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(cfg.remetente)}/sendMail`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, saveToSentItems: false }),
      signal: AbortSignal.timeout(20000),
    });
  } catch (e) { throw new ErroEnvio('Não foi possível falar com o Microsoft Graph.', sanitizar(e.message)); }
  if (r.status === 202) return;
  const err = (await r.json().catch(() => ({}))).error || {};
  const tec = sanitizar(`${r.status} ${err.code || ''} ${err.message || ''}`).slice(0, 240);
  if (r.status === 403 || err.code === 'ErrorAccessDenied')
    throw new ErroEnvio(`O aplicativo não tem permissão para enviar como ${cfg.remetente}. A DTI precisa conceder "Mail.Send" (aplicativo) com consentimento de administrador e incluir essa caixa no escopo permitido.`, tec);
  if (r.status === 404 || /ErrorInvalidUser|MailboxNotEnabledForRESTAPI|ResourceNotFound/.test(err.code || ''))
    throw new ErroEnvio(`A caixa remetente ${cfg.remetente} não foi encontrada no Microsoft 365.`, tec);
  if (r.status === 401) throw new ErroEnvio('A Microsoft não aceitou o token do aplicativo. Confira o registro do app.', tec);
  if (r.status === 429) throw new ErroEnvio('Limite de envio da Microsoft atingido. Tente novamente em alguns minutos.', tec);
  throw new ErroEnvio('O Microsoft Graph recusou o envio.', tec);
}

// Abre o segredo do provedor configurado (ou lança ErroEnvio).
function segredoDe(d) {
  if (d.provedor === 'graph') {
    const s = d.segredoCifrado ? decifrar(d.segredoCifrado, CTX_SEGREDO) : null;
    if (!s) throw new ErroEnvio('Segredo do aplicativo não definido (ou precisa ser redigitado). Informe-o e salve.');
    return s;
  }
  const s = d.senhaCifrada ? decifrar(d.senhaCifrada, CTX_SENHA) : null;
  if (!s) throw new ErroEnvio('Senha SMTP não definida (ou precisa ser redigitada). Informe-a e salve.');
  return s;
}

// Envia UMA mensagem (um destinatário por mensagem — nenhum endereço fica
// exposto a outros destinatários). `pool:false` no teste (conexão própria).
async function enviar(d, { para, assunto, html, texto }, { pool = true } = {}) {
  const segredo = segredoDe(d);
  if (d.provedor === 'graph') return enviarGraph(d, segredo, { para, assunto, html });
  const t = transporteSmtp(d, segredo, { pool });
  try {
    await t.sendMail({
      from: remetenteFmt(d), to: para, subject: assunto, html, text: texto,
      replyTo: d.responderPara || undefined,
      headers: { 'Auto-Submitted': 'auto-generated', 'X-Auto-Response-Suppress': 'All', 'X-Portal-Engenharia': 'notificacao' },
      disableFileAccess: true, disableUrlAccess: true,
    });
  } catch (e) {
    throw traduzErroSmtp(e, d);
  } finally {
    if (!pool) { try { t.close(); } catch { } }
  }
}

module.exports = {
  DOC_CONFIG, CTX_SENHA, CTX_SEGREDO, TIPOS, TIPOS_PADRAO, RE_EMAIL,
  validarConfig, configPublica, montarMensagem, mensagemDaNotificacao,
  enviar, ErroEnvio, traduzErroSmtp,
};
