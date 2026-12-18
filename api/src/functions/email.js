// =============================================================================
// Notificações por e-mail (v3.1) — ver docs/EMAIL-NOTIFICACOES.md
//
//   GET  /api/email/config        gestores (Chefe/Admin): configuração SEM segredos
//   PUT  /api/email/config        gestores: salva; segredo só é SUBSTITUÍDO, nunca lido
//   POST /api/email/teste         gestores: envia um e-mail de teste ao PRÓPRIO gestor
//   POST /api/notificacoes/email  qualquer usuário ativo: envia por e-mail as
//                                 notificações que ELE acabou de criar no sino
//
// Segurança:
//  • Envio sempre no servidor; segredos cifrados (AES-256-GCM) e nunca devolvidos.
//  • Gravações sob o token do gestor (as Security Rules conferem) e com o log de
//    auditoria no MESMO commit; o log nunca contém segredos.
//  • O envio de notificações só aceita notificações reais, recentes e criadas
//    pelo próprio chamador; o conteúdo vem do documento validado pelas rules
//    (texto ≤ 300, link restrito), nunca do corpo da requisição. Deduplicação e
//    limite por usuário evitam reenvio/abuso. Um e-mail por destinatário.
//  • Respeita a preferência pessoal (prefs/{uid}.emailNotif) e só envia a
//    usuários ativos.
// =============================================================================
const { app } = require('@azure/functions');
const { json, withAuth, ErroPublico, sanitizar } = require('../shared/http');
const { docGet, writeMerge, encFields, commitComLog, perfilDe } = require('../shared/firestore');
const { cifrar, cifragemDisponivel } = require('../shared/cripto');
const { docGetSistema, leituraSistemaDisponivel } = require('../shared/sistema');
const {
  DOC_CONFIG, CTX_SENHA, CTX_SEGREDO, TIPOS, TIPOS_PADRAO, RE_EMAIL,
  validarConfig, configPublica, montarMensagem, mensagemDaNotificacao, enviar, ErroEnvio,
} = require('../shared/email');

const GESTORES = ['admin', 'chefe'];

async function exigirGestor(user) {
  const p = await perfilDe(user);
  if (!p || p.ativo === false || !GESTORES.includes(p.role))
    throw new ErroPublico(403, 'Somente a Chefia da Seção ou o Administrador configuram o envio de e-mails.');
  return p;
}

async function diagnosticoLeitura() {
  if (!leituraSistemaDisponivel()) return { ok: false, motivo: 'Credencial do servidor (FB_SA_JSON) não configurada.' };
  try { await docGetSistema(DOC_CONFIG); return { ok: true }; }
  catch (e) {
    const m = String(e.message || '');
    return { ok: false, motivo: /\b403\b/.test(m)
      ? 'A credencial do servidor ainda não tem o papel "Cloud Datastore Viewer" no projeto Firebase.'
      : 'Falha ao ler a configuração pelo servidor.' };
  }
}

// ---- GET /api/email/config -------------------------------------------------------
app.http('emailConfigGet', {
  methods: ['GET'], authLevel: 'anonymous', route: 'email/config',
  handler: withAuth(async ({ user }) => {
    await exigirGestor(user);
    const d = await docGet(DOC_CONFIG, user.token);
    return json(200, {
      config: configPublica(d),
      tipos: TIPOS, tiposPadrao: TIPOS_PADRAO,
      diagnostico: {
        cifragem: cifragemDisponivel(),
        chaveDedicada: (process.env.EMAIL_CHAVE || '').length >= 32,
        leituraServidor: await diagnosticoLeitura(),
      },
    });
  }),
});

// ---- PUT /api/email/config -------------------------------------------------------
app.http('emailConfigPut', {
  methods: ['PUT'], authLevel: 'anonymous', route: 'email/config',
  handler: withAuth(async ({ request, user }) => {
    const perfil = await exigirGestor(user);
    const body = await request.json().catch(() => ({}));
    const { cfg, erros } = validarConfig((body && body.config) || {});
    if (erros.length) throw new ErroPublico(400, erros.join(' '));

    const senha = typeof body.senha === 'string' ? body.senha : '';
    const segredo = typeof body.segredo === 'string' ? body.segredo : '';
    if (senha.length > 512 || segredo.length > 512) throw new ErroPublico(400, 'Segredo longo demais.');
    if ((senha || segredo) && !cifragemDisponivel())
      throw new ErroPublico(503, 'O servidor ainda não tem chave para cifrar segredos (configure EMAIL_CHAVE ou FB_SA_JSON).');

    const atual = (await docGet(DOC_CONFIG, user.token)) || {};
    const campos = { ...cfg, atualizadoEm: Date.now(), atualizadoPor: perfil.nome || user.email || '' };
    if (senha) campos.senhaCifrada = cifrar(senha, CTX_SENHA);
    if (segredo) campos.segredoCifrado = cifrar(segredo, CTX_SEGREDO);
    const temSegredo = cfg.provedor === 'graph' ? !!(segredo || atual.segredoCifrado) : !!(senha || atual.senhaCifrada);
    if (cfg.ativo && !temSegredo)
      throw new ErroPublico(400, cfg.provedor === 'graph' ? 'Informe o segredo do aplicativo para ativar o envio.' : 'Informe a senha SMTP para ativar o envio.');

    const resumo = { ativo: cfg.ativo, provedor: cfg.provedor, host: cfg.host, porta: cfg.porta, usuario: cfg.usuario,
      tenantId: cfg.tenantId, clientId: cfg.clientId, remetente: cfg.remetente, tipos: cfg.tipos.length,
      senhaSubstituida: !!senha, segredoSubstituido: !!segredo };
    await commitComLog(user, [writeMerge(DOC_CONFIG, encFields(campos), Object.keys(campos))],
      'Configuração de e-mail alterada [via API]', DOC_CONFIG, JSON.stringify(resumo));
    cacheCfg = { at: 0, d: null };
    return json(200, { ok: true, config: configPublica({ ...atual, ...campos }) });
  }),
});

// ---- POST /api/email/teste -------------------------------------------------------
app.http('emailTeste', {
  methods: ['POST'], authLevel: 'anonymous', route: 'email/teste',
  handler: withAuth(async ({ user, context }) => {
    const perfil = await exigirGestor(user);
    const d = await docGet(DOC_CONFIG, user.token);
    if (!d || !d.remetente) throw new ErroPublico(400, 'Salve a configuração antes de testar.');
    const para = String(user.email || perfil.email || '').toLowerCase();
    if (!RE_EMAIL.test(para)) throw new ErroPublico(400, 'Seu cadastro não tem um e-mail válido para receber o teste.');

    const msg = montarMensagem({
      titulo: 'E-mail de teste',
      texto: `A configuração de envio do Portal da Engenharia está funcionando (${d.provedor === 'graph' ? 'Microsoft 365 / Graph' : 'SMTP ' + d.host}). Teste solicitado na área administrativa.`,
      url: d.urlPortal ? d.urlPortal + '/#/admin' : '',
      rotuloBotao: 'Abrir a administração',
      rodape: 'Você recebeu este e-mail porque pediu um teste de envio na área administrativa do Portal da Engenharia.',
    });
    let ok = true, mensagem = 'E-mail de teste enviado para ' + para + '. Confira a caixa de entrada (e o lixo eletrônico).', tecnico = '';
    try {
      await enviar(d, { para, ...msg }, { pool: false });
    } catch (e) {
      ok = false;
      if (e instanceof ErroEnvio) { mensagem = e.motivo; tecnico = e.tecnico; }
      else { mensagem = 'Falha inesperada no envio.'; tecnico = ''; context.error('emailTeste: ' + sanitizar(e.message)); }
    }
    const leitura = await diagnosticoLeitura();
    const ultimoTeste = { ts: Date.now(), ok, mensagem: mensagem.slice(0, 400), tecnico: tecnico.slice(0, 240), provedor: d.provedor || 'smtp', por: perfil.nome || '' };
    await commitComLog(user, [writeMerge(DOC_CONFIG, encFields({ ultimoTeste }), ['ultimoTeste'])],
      'Teste de envio de e-mail [via API]', DOC_CONFIG, (ok ? 'sucesso' : 'falha') + ' — ' + (tecnico || mensagem).slice(0, 300));
    return json(200, { ok, mensagem, tecnico, leituraServidor: leitura });
  }),
});

// ---- POST /api/notificacoes/email -----------------------------------------------
let cacheCfg = { at: 0, d: null };
async function configParaEnvio() {
  if (Date.now() - cacheCfg.at < 60e3) return cacheCfg.d;
  const d = await docGetSistema(DOC_CONFIG);
  cacheCfg = { at: Date.now(), d };
  return d;
}

const enviadas = new Map(); // id da notificação → ts (deduplicação por instância)
const porUsuario = new Map(); // uid → [ts de envios]
const JANELA = 10 * 60e3, LIMITE_USUARIO = 300, IDADE_MAX = 15 * 60e3;
function podar() {
  const agora = Date.now();
  if (enviadas.size > 5000) for (const [k, t] of enviadas) if (agora - t > 2 * IDADE_MAX) enviadas.delete(k);
  if (porUsuario.size > 2000) for (const [k, l] of porUsuario) if (!l.some((t) => agora - t < JANELA)) porUsuario.delete(k);
}

async function emParalelo(itens, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, itens.length) }, async () => {
    while (i < itens.length) { const x = itens[i++]; await fn(x); }
  }));
}

app.http('notificacoesEmail', {
  methods: ['POST'], authLevel: 'anonymous', route: 'notificacoes/email',
  handler: withAuth(async ({ request, user, context }) => {
    const body = await request.json().catch(() => ({}));
    const ids = [...new Set((Array.isArray(body && body.ids) ? body.ids : []).filter((x) => typeof x === 'string' && /^[A-Za-z0-9]{1,40}$/.test(x)))];
    if (!ids.length) return json(400, { error: 'Sem notificações.' });
    if (ids.length > 100) return json(400, { error: 'Notificações demais numa só chamada.' });
    if (!leituraSistemaDisponivel()) return json(200, { enviados: 0, motivo: 'indisponivel' });

    let d;
    try { d = await configParaEnvio(); }
    catch (e) { context.warn('notificacoesEmail config: ' + sanitizar(e.message)); return json(200, { enviados: 0, motivo: 'indisponivel' }); }
    if (!d || d.ativo !== true) return json(200, { enviados: 0, motivo: 'desativado' });
    const tipos = new Set(Array.isArray(d.tipos) ? d.tipos : TIPOS_PADRAO);

    podar();
    const agora = Date.now();
    const hist = (porUsuario.get(user.uid) || []).filter((t) => agora - t < JANELA);
    porUsuario.set(user.uid, hist);

    let enviados = 0, ignorados = 0, falhas = 0;
    await emParalelo(ids, 4, async (id) => {
      try {
        if (enviadas.has(id)) { ignorados++; return; }
        const n = await docGetSistema('notificacoes/' + id);
        // Só notificações reais, recentes, criadas pelo próprio chamador.
        if (!n || n.de !== user.uid || typeof n.criadoEm !== 'number'
          || Math.abs(Date.now() - n.criadoEm) > IDADE_MAX || !tipos.has(n.tipo)) { ignorados++; return; }
        if (hist.length >= LIMITE_USUARIO) { ignorados++; return; }
        enviadas.set(id, Date.now());
        const [u, pref] = await Promise.all([
          docGetSistema('usuarios/' + n.para), docGetSistema('prefs/' + n.para).catch(() => null)]);
        const para = String((u && u.email) || '').toLowerCase();
        if (!u || u.ativo === false || !RE_EMAIL.test(para) || (pref && pref.emailNotif === false)) { ignorados++; return; }
        hist.push(Date.now());
        await enviar(d, { para, ...mensagemDaNotificacao(n, d.urlPortal) });
        enviados++;
      } catch (e) {
        falhas++;
        context.warn(`notificacoesEmail ${id}: ` + sanitizar(e instanceof ErroEnvio ? e.motivo + ' | ' + e.tecnico : e.message));
      }
    });
    return json(200, { enviados, ignorados, falhas });
  }),
});
