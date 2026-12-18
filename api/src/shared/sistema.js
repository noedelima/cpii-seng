// =============================================================================
// Leitura "de sistema" do Firestore — usada SÓ pelo envio de e-mails, quando o
// servidor precisa ler o que o usuário que disparou o evento não enxerga
// (o e-mail do destinatário, a preferência dele e a configuração de envio).
// Usa a service account FB_SA_JSON com escopo datastore, e exige nela o papel
// **Cloud Datastore Viewer** (somente leitura — ver docs/EMAIL-NOTIFICACOES.md).
// Nenhuma escrita é feita por aqui: o servidor continua sem privilégio de
// escrita sobre os dados.
// =============================================================================
const { accessToken, claimsDisponiveis, SCOPE_DATASTORE } = require('./adminAuth');
const { BASE, unwrap } = require('./firestore');

const leituraSistemaDisponivel = () => claimsDisponiveis();

async function docGetSistema(path) {
  const t = await accessToken(SCOPE_DATASTORE);
  const r = await fetch(`${BASE}/${path}`, { headers: { Authorization: 'Bearer ' + t } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('firestore(sistema) GET ' + r.status + ': ' + (await r.text()).slice(0, 200));
  return unwrap((await r.json()).fields || {});
}

module.exports = { docGetSistema, leituraSistemaDisponivel };
