// =============================================================================
// POST /api/usuarios/credencial — cria a credencial (e-mail/senha) de um novo
// usuário no Firebase Auth.
//
// v1.31 (auditoria #2): o cadastro PÚBLICO de contas foi desativado no Firebase
// Auth. A criação passa por aqui, pela service account dedicada (papel Firebase
// Authentication Admin). O PERFIL em /usuarios continua sendo gravado pelo
// cliente, sob as Security Rules — é ele (e, para pessoas externas, o vínculo em
// /equipes) que dá acesso; a credencial sozinha não abre nada.
//
// Quem pode:
//   • conta INTERNA (padrão): Administrador ou Chefe de Seção; e-mail
//     institucional pessoal @cp2.g12.br (política de cadastro de 04/09/2026).
//   • conta EXTERNA (v3.0 — ADR-005; body.externo = true): pessoas das empresas
//     de manutenção (planejador / equipe). Também o gestor do campus (perfil
//     campus). E-mail externo é aceito SOMENTE neste caso. Se o e-mail já tiver
//     credencial, devolve o uid existente (a pessoa pode já atender outro
//     campus) — as rules impedem transformar um usuário interno em externo.
// body: { email, senha, externo? } → { uid, existente? }
// =============================================================================
const { app } = require('@azure/functions');
const { json, withAuth, ErroPublico } = require('../shared/http');
const { PROJECT_ID } = require('../shared/auth');
const { perfilDe, commitComLog } = require('../shared/firestore');
const { claimsDisponiveis, accessToken } = require('../shared/adminAuth');

const CONTAS = `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/accounts`;

app.http('criarCredencial', {
  methods: ['POST'], authLevel: 'anonymous', route: 'usuarios/credencial',
  handler: withAuth(async ({ request, user }) => {
    if (!claimsDisponiveis()) return json(501, { error: 'Service account (FB_SA_JSON) não configurada.' });
    const body = await request.json().catch(() => ({}));
    const externo = !!(body && body.externo === true);
    const chamador = await perfilDe(user);
    const papeis = externo ? ['admin', 'chefe', 'campus'] : ['admin', 'chefe'];
    if (!papeis.includes(chamador.role) || chamador.ativo === false)
      return json(403, { error: externo
        ? 'Somente o gestor do campus, a Chefia e administradores cadastram pessoas das empresas.'
        : 'Somente administradores e a Chefia criam credenciais.' });

    const email = String((body && body.email) || '').trim().toLowerCase();
    const senha = String((body && body.senha) || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120)
      throw new ErroPublico(400, 'E-mail inválido.');
    // Política de cadastro do Portal (04/09/2026): contas internas, só e-mail institucional.
    if (!externo && !email.endsWith('@cp2.g12.br'))
      throw new ErroPublico(400, 'Use o e-mail institucional pessoal (@cp2.g12.br).');
    // O domínio institucional fica reservado ao cadastro interno (Chefia/Admin): o gestor
    // do campus não cria credencial @cp2.g12.br (evita pré-registrar a conta de um servidor).
    if (externo && chamador.role === 'campus' && email.endsWith('@cp2.g12.br'))
      throw new ErroPublico(400, 'Contas de servidores do Colégio são cadastradas pela Seção de Engenharia.');
    if (senha.length < 6 || senha.length > 128)
      throw new ErroPublico(400, 'A senha inicial deve ter entre 6 e 128 caracteres.');

    const t = await accessToken();
    const cab = { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' };
    const r = await fetch(CONTAS, { method: 'POST', headers: cab, body: JSON.stringify({ email, password: senha }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const cod = (j && j.error && j.error.message) || '';
      if (cod.startsWith('EMAIL_EXISTS')) {
        if (!externo)
          throw new ErroPublico(409, 'Este e-mail já possui credencial. Edite o usuário existente ou use a redefinição de senha.');
        // Pessoa externa que já tem conta: localizar o uid (a senha existente é mantida).
        const l = await fetch(CONTAS + ':lookup', { method: 'POST', headers: cab, body: JSON.stringify({ email: [email] }) });
        const lj = await l.json().catch(() => ({}));
        const uid = l.ok && lj.users && lj.users[0] && lj.users[0].localId;
        if (!uid) throw new ErroPublico(409, 'Este e-mail já possui credencial, mas não foi possível localizá-la.');
        await commitComLog(user, [], 'Credencial externa localizada [via API]', email, 'conta já existente');
        return json(200, { ok: true, uid, existente: true });
      }
      if (cod.startsWith('WEAK_PASSWORD')) throw new ErroPublico(400, 'Senha inicial fraca demais.');
      throw new Error('accounts.create ' + r.status + ': ' + cod);
    }
    await commitComLog(user, [], externo ? 'Credencial externa criada [via API]' : 'Credencial criada [via API]', email,
      'conta de acesso (e-mail/senha)');
    return json(200, { ok: true, uid: j.localId });
  }),
});
