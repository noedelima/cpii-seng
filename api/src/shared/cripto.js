// =============================================================================
// Cifragem de segredos guardados no Firestore (senha SMTP, segredo do app M365).
// AES-256-GCM (autenticada) com chave derivada por HKDF-SHA256 de um material
// que SÓ o servidor conhece:
//   1) App Setting `EMAIL_CHAVE` (recomendado; >= 32 caracteres aleatórios), ou
//   2) na falta dela, a chave privada da service account já existente
//      (`FB_SA_JSON`) — assim nada precisa ser criado no Azure para começar.
// O texto cifrado fica no Firestore e é inútil sem a chave (que nunca sai do
// servidor). O "contexto" (AAD) amarra cada cifra ao seu campo: uma cifra não
// pode ser copiada de um campo para outro.
// Formato: "v1.<id-da-chave>.<base64url(iv|tag|cifra)>"
// Trocar a origem da chave (ex.: criar EMAIL_CHAVE depois) exige apenas
// redigitar os segredos na tela de administração.
// =============================================================================
const crypto = require('crypto');

function materialDaChave() {
  const env = process.env.EMAIL_CHAVE || '';
  if (env.length >= 32) return { id: 'env', material: env };
  try {
    const sa = JSON.parse(process.env.FB_SA_JSON || '');
    if (sa && sa.private_key) return { id: 'sa', material: sa.private_key };
  } catch { /* sem service account */ }
  return null;
}

function chave(id, material) {
  return Buffer.from(crypto.hkdfSync('sha256', Buffer.from(material, 'utf8'),
    Buffer.from('cpii-seng/email', 'utf8'), Buffer.from('segredos-v1:' + id, 'utf8'), 32));
}

const cifragemDisponivel = () => !!materialDaChave();

function cifrar(texto, contexto) {
  const m = materialDaChave();
  if (!m) throw new Error('sem material de chave (EMAIL_CHAVE/FB_SA_JSON)');
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', chave(m.id, m.material), iv);
  c.setAAD(Buffer.from(String(contexto), 'utf8'));
  const ct = Buffer.concat([c.update(String(texto), 'utf8'), c.final()]);
  return `v1.${m.id}.` + Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64url');
}

// Devolve o texto claro, ou null se a cifra não puder ser aberta (chave trocada,
// cifra adulterada ou copiada de outro campo).
function decifrar(cifra, contexto) {
  try {
    const [v, id, corpo] = String(cifra || '').split('.');
    if (v !== 'v1' || !corpo) return null;
    const m = materialDaChave();
    if (!m || m.id !== id) return null;
    const buf = Buffer.from(corpo, 'base64url');
    if (buf.length < 29) return null;
    const d = crypto.createDecipheriv('aes-256-gcm', chave(m.id, m.material), buf.subarray(0, 12));
    d.setAAD(Buffer.from(String(contexto), 'utf8'));
    d.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8');
  } catch { return null; }
}

module.exports = { cifrar, decifrar, cifragemDisponivel };
