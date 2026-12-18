// =============================================================================
// SENG Demandas — Provedor Firebase (produção)
// Carregado dinamicamente apenas quando js/firebase-config.js está preenchido.
// Auth: e-mail/senha. Dados: Cloud Firestore (regras em firebase/firestore.rules).
// =============================================================================
import { api, apiLigada } from './api.js';
import { CATEGORIAS_CHAMADO, STATUS_CHAMADO_ABERTO, slaChamado, PARAMS_DEFAULT, roleNome } from './config.js';
import { normalizarModelo, normalizarAtivo, normalizarEmpresa, campiVisiveis, PAPEIS_EXTERNOS,
  idVerificacao, normalizarResposta, faltasVerificacao, resumoVerificacao, naoConformidades, ciclosPerdidos, registroNaoRealizada,
  normalizarOS, validarOS, montarOS, numeroOS, etapaAtualOS, avancarOS, devolverOS, pausarOS, retomarOS, cancelarOS, comentarOS,
  podeManterPadrao, assumirConsultoria, definirFonteCampiLiberados,
  normalizarClasse, validarClasse, normalizarFluxo, validarFluxo, normalizarLocal, validarLocal, validarAtivo, proximoCodigo } from './manut.js';
import { calcularTransparencia } from './calc.js';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2';

export class FirebaseProvider {
  constructor(config) {
    this.mode = 'firebase';
    this.user = null;
    this._subs = new Set();
    this._demandas = [];
    this._internas = {};
    this._profissionais = [];
    this._usuarios = [];
    this._tarefas = [];
    this._logs = [];
    this._notificacoes = [];
    this._diretorio = [];
    this._chamados = [];
    this._entradas = [];
    // Módulo de Manutenção (v3.0)
    this._modelos = []; this._ativos = []; this._empresas = []; this._equipes = []; this._classes = []; this._locais = []; this._fluxos = []; this._verifs = []; this._ordens = [];
    this._params = null;
    // v1.31 (#1): ficha pública (/publicas) + documentos completos autorizados.
    this._publicas = {};
    this._completas = {};
    this._veTodasDemandas = false;
    this._agenda = null;
    this._unsubPriv = [];
    this.ready = this._init(config);
  }

  // --- Log de auditoria (gravado a cada modificação; leitura só de admin) ---
  // v1.31 (#11): identidade/horário conferidos pelas rules (nome do perfil,
  // e-mail do token, ts plausível). Pela API, o log entra no mesmo commit.
  async _log(acao, alvo, detalhes = '') {
    if (!this.user?.uid) return;
    const fs = this._F;
    try {
      await fs.addDoc(fs.collection(this.db, 'logs'), {
        ts: Date.now(), uid: this.user.uid, nome: this.user.nome || '', email: this.user.email || '',
        acao: String(acao || '').slice(0, 120), alvo: String(alvo || '').slice(0, 160),
        detalhes: String(detalhes || '').slice(0, 1000),
      });
    } catch (e) { console.warn('log', e); }
  }
  listLogs() { return this.user?.role === 'admin' ? this._logs : []; }

  // Profissional vinculado ao usuário pelo e-mail de login
  profissionalDoUsuario(user = this.user) {
    if (!user?.email) return null;
    const e = user.email.toLowerCase();
    return this._profissionais.find(p => (p.email || '').toLowerCase() === e) || null;
  }

  async _init(config) {
    const [appMod, auth, fs, storage] = await Promise.all([
      import(`${FB}/firebase-app.js`),
      import(`${FB}/firebase-auth.js`),
      import(`${FB}/firebase-firestore.js`),
      import(`${FB}/firebase-storage.js`),
    ]);
    this._App = appMod; this._A = auth; this._F = fs; this._St = storage;
    this._config = config;
    const app = appMod.initializeApp(config);
    this.auth = auth.getAuth(app);
    this.db = fs.getFirestore(app);
    this.storage = storage.getStorage(app);

    // Público (v1.31 — auditoria #1): a fila aberta lê a PROJEÇÃO /publicas
    // (ficha resumida). O documento completo /demandas só é lido por perfis
    // autorizados (ver _assinarPrivados) e sobrepõe a ficha na mesclagem.
    fs.onSnapshot(fs.collection(this.db, 'publicas'), (snap) => {
      this._publicas = {};
      snap.docs.forEach(d => { this._publicas[d.id] = { id: d.id, ...d.data(), _publica: true }; });
      this._mesclarDemandas();
      this._talvezSincronizarPublicas();
    }, (e) => console.warn('publicas', e));
    fs.onSnapshot(fs.doc(this.db, 'config', 'params'), (snap) => {
      this._params = snap.exists() ? snap.data() : null;
      this._emit();
    });
    // Transparência: agregados públicos de chamados (só contagens — ver Início).
    fs.onSnapshot(fs.doc(this.db, 'config', 'transparencia'), (snap) => {
      this._transparencia = snap.exists() ? snap.data() : null;
      this._emit();
    });

    await new Promise((resolve) => {
      auth.onAuthStateChanged(this.auth, async (u) => {
        this._unsubPriv.forEach(fn => fn()); this._unsubPriv = [];
        if (u) {
          const prof = await fs.getDoc(fs.doc(this.db, 'usuarios', u.uid));
          this.user = { uid: u.uid, email: u.email, ...(prof.exists() ? prof.data() : { role: 'campus', nome: u.email }) };
          this._completas = {}; this._veTodasDemandas = false; this._agenda = null;
          await this._sincronizarClaims(u);
          this._assinarPrivados();
        } else {
          this.user = null;
          this._internas = {}; this._profissionais = []; this._usuarios = []; this._tarefas = [];
          this._notificacoes = []; this._diretorio = []; this._chamados = []; this._entradas = [];
          this._completas = {}; this._veTodasDemandas = false; this._agenda = null;
          this._modelos = []; this._ativos = []; this._empresas = []; this._equipes = []; this._classes = []; this._locais = []; this._fluxos = []; this._verifs = []; this._ordens = [];
          this._mesclarDemandas();
        }
        this._emit();
        resolve();
      });
    });
  }

  _assinarPrivados() {
    const fs = this._F;
    const uid = this.user.uid;
    this._unsubPriv.push(fs.onSnapshot(fs.collection(this.db, 'internas'), (snap) => {
      this._internas = {}; snap.docs.forEach(d => { this._internas[d.id] = d.data(); }); this._emit();
    }, () => {}));
    this._unsubPriv.push(fs.onSnapshot(fs.collection(this.db, 'profissionais'), (snap) => {
      this._profissionais = snap.docs.map(d => ({ id: d.id, ...d.data() })); this._emit(); this._talvezSincronizarDiretorio();
    }, () => {}));
    // Inbox pessoal: apenas as notificações destinadas a mim (regra reforça no servidor).
    this._unsubPriv.push(fs.onSnapshot(fs.query(fs.collection(this.db, 'notificacoes'), fs.where('para', '==', uid)), (snap) => {
      this._notificacoes = snap.docs.map(d => ({ id: d.id, ...d.data() })); this._emit();
    }, () => {}));
    // Diretório de roteamento (sem nomes) — todo perfil lê; só chefe/admin grava.
    this._unsubPriv.push(fs.onSnapshot(fs.doc(this.db, 'diretorio', 'atual'), (snap) => {
      this._diretorio = snap.exists() ? (snap.data().entradas || []) : [];
      this._diretorioTemUids = snap.exists() && Array.isArray(snap.data().uidsAtivos);
      this._emit();
    }, () => {}));
    const rl = this.user?.role;
    // v2.0 (ADR-004): ENTRADA ÚNICA — chamado e demanda são fases do mesmo
    // registro em /entradas. Equipe, CODIR e apoio veem todas; o campus, as
    // do(s) seu(s) campus (consultas em blocos de 10 — limite do operador `in`).
    if (['engenharia', 'estagiario', 'administrativo', 'chefe', 'codir', 'admin'].includes(rl)) {
      this._veTodasDemandas = true;
      this._unsubPriv.push(fs.onSnapshot(fs.collection(this.db, 'entradas'),
        (snap) => this._aplicarEntradas(snap.docs), (e) => console.warn('entradas', e)));
    } else if (rl === 'campus') {
      const campiD = (Array.isArray(this.user.campi) && this.user.campi.length) ? this.user.campi : (this.user.campus ? [this.user.campus] : []);
      const porBlocoD = [];
      for (let i = 0; i < campiD.length; i += 10) {
        const ix = porBlocoD.length; porBlocoD.push([]);
        this._unsubPriv.push(fs.onSnapshot(fs.query(fs.collection(this.db, 'entradas'), fs.where('campus', 'in', campiD.slice(i, i + 10))),
          (snap) => { porBlocoD[ix] = snap.docs; this._aplicarEntradas(porBlocoD.flat()); }, (e) => console.warn('entradas', e)));
      }
    }
    // Agenda interna (v1.31): saiu de config/params (público) para config/agenda.
    if (['engenharia', 'estagiario', 'administrativo', 'chefe', 'admin'].includes(rl)) {
      this._unsubPriv.push(fs.onSnapshot(fs.doc(this.db, 'config', 'agenda'), (snap) => {
        this._agenda = snap.exists() ? (snap.data().eventos || []) : null; this._emit();
      }, () => {}));
    }
    // (chamados: vista derivada de /entradas — ver _aplicarEntradas)
    // Tarefas da seção (v1.22): Eng/Chefe/Admin — erro silencioso p/ demais (rules).
    if (['engenharia', 'estagiario', 'administrativo', 'admin', 'chefe'].includes(this.user?.role)) {
      this._unsubPriv.push(fs.onSnapshot(fs.collection(this.db, 'tarefas'), (snap) => {
        this._tarefas = snap.docs.map(d => ({ id: d.id, ...d.data() })); this._emit();
      }, () => {}));
    }
    if (['admin', 'chefe'].includes(this.user?.role)) {
      this._unsubPriv.push(fs.onSnapshot(fs.collection(this.db, 'usuarios'), (snap) => {
        this._usuarios = snap.docs.map(d => ({ uid: d.id, ...d.data() })); this._emit(); this._talvezSincronizarDiretorio();
      }, () => {}));
    }
    if (this.user?.role === 'admin') {
      this._unsubPriv.push(fs.onSnapshot(
        fs.query(fs.collection(this.db, 'logs'), fs.orderBy('ts', 'desc'), fs.limit(500)),
        (snap) => { this._logs = snap.docs.map(d => ({ id: d.id, ...d.data() })).reverse(); this._emit(); },
        () => {}));
    }
    this._assinarManut();
  }

  _emit() { this._subs.forEach(cb => { try { cb(); } catch (e) { console.error(e); } }); }

  // --- Entrada única (v2.0 — ADR-004) ----------------------------------------
  // Vista DEMANDA: registros que já tiveram fase de demanda (`status` presente;
  // inclui os devolvidos, exibidos em Arquivados). Vista CHAMADO: registros com
  // fase de chamado; nela `status` = statusChamado e `demandaId` = o próprio id
  // quando a fase vigente é a demanda. Mesmo id, mesmos anexos/comentários/histórico.
  static vistaDemanda(e) {
    return { ...e, chamadoOrigem: e.statusChamado ? e.id : undefined };
  }
  static vistaChamado(e) {
    return { ...e, status: e.statusChamado, statusDemanda: e.status ?? null,
      demandaId: e.trilha === 'demanda' ? e.id : null };
  }
  _aplicarEntradas(docs) {
    this._entradas = docs.map(d => ({ id: d.id, ...d.data() }));
    this._completas = {};
    this._entradas.forEach(e => { if (e.status != null) this._completas[e.id] = FirebaseProvider.vistaDemanda(e); });
    this._chamados = this._entradas.filter(e => e.statusChamado != null).map(FirebaseProvider.vistaChamado);
    this._mesclarDemandas();
    this._talvezSincronizarPublicas();
    this._talvezSincronizarTransparencia();
  }

  // --- Fila pública por projeção (v1.31 — auditoria #1) ---------------------
  _mesclarDemandas() {
    const m = { ...this._publicas };
    Object.values(this._completas).forEach(d => { m[d.id] = d; });
    this._demandas = Object.values(m);
    this._emit();
  }
  // Ficha resumida aprovada pela SENG (26/10/2026). As Security Rules exigem que
  // cada campo seja IGUAL ao da demanda de origem — este método e as rules
  // precisam listar os mesmos campos.
  static CAMPOS_PUBLICOS = ['ano', 'seq', 'campus', 'objeto', 'status', 'fase', 'etapa', 'tipoDemanda',
    'projetoExiste', 'projetoOrigem', 'especialidades', 'emergencial', 'prazoEstimado', 'valorEstimado',
    'aval', 'codirAprovado', 'criadoEm', 'atualizadoEm', 'concluidoEm'];
  _projecaoPublica(d) {
    const p = {};
    FirebaseProvider.CAMPOS_PUBLICOS.forEach(k => { if (d[k] !== undefined) p[k] = d[k]; });
    p.ajusteValor = d.ajuste ? (d.ajuste.valor ?? null) : null;
    p.refDemanda = d.refs ? (d.refs.demanda ?? null) : null;   // nº antigo citado no SUAP
    return p;
  }
  // Mantém /publicas espelhando as demandas que ESTE usuário enxerga por
  // completo. Qualquer perfil ativo grava, mas as rules só aceitam espelho fiel.
  // Lotes pequenos: cada gravação consulta a origem (limite de 20 acessos por lote).
  async _talvezSincronizarPublicas() {
    if (!this.user?.uid || !this._F) return;
    if (this._syncPub) { this._syncPubPendente = true; return; }
    // serialização estável (ordem de chaves dos mapas do Firestore não é garantida)
    const est = (o) => {
      const ks = new Set();
      const walk = (x) => { if (x && typeof x === 'object') { if (!Array.isArray(x)) Object.keys(x).forEach(k => ks.add(k)); Object.values(x).forEach(walk); } };
      walk(o);
      return JSON.stringify(o, [...ks].sort());
    };
    const ops = [];
    for (const d of Object.values(this._completas)) {
      if (d.status === 'excluido' || d.status === 'devolvido' || d.trilha !== 'demanda') { if (this._publicas[d.id]) ops.push(['del', d.id]); continue; }
      const p = this._projecaoPublica(d);
      const atual = this._publicas[d.id];
      const { id: _i, _publica: _p, ...semMeta } = atual || {};
      if (!atual || est(semMeta) !== est(p)) ops.push(['set', d.id, p]);
    }
    if (this._veTodasDemandas) Object.keys(this._publicas).forEach(id => { if (!this._completas[id]) ops.push(['del', id]); });
    if (!ops.length) return;
    this._syncPub = true;
    const fs = this._F;
    try {
      for (let i = 0; i < ops.length; i += 8) {
        const lote = fs.writeBatch(this.db);
        ops.slice(i, i + 8).forEach(([op, id, p]) => op === 'del'
          ? lote.delete(fs.doc(this.db, 'publicas', id))
          : lote.set(fs.doc(this.db, 'publicas', id), p));
        await lote.commit();
      }
    } catch (e) { console.warn('sincronizar publicas', e); }
    finally {
      this._syncPub = false;
      if (this._syncPubPendente) { this._syncPubPendente = false; setTimeout(() => this._talvezSincronizarPublicas(), 0); }
    }
  }
  subscribe(cb) { this._subs.add(cb); return () => this._subs.delete(cb); }

  // --- Notificações + diretório de roteamento -----------------------------
  _montarDiretorio() {
    const porEmail = {};
    this._profissionais.forEach(p => { if (p.email) porEmail[p.email.toLowerCase()] = p; });
    return this._usuarios.map(u => {
      const p = porEmail[(u.email || '').toLowerCase()];
      const profAtivo = p && p.ativo !== false;
      const campi = Array.isArray(u.campi) && u.campi.length ? u.campi : (u.campus ? [u.campus] : []);
      return { uid: u.uid, role: u.role, ativo: u.ativo !== false, pid: profAtivo ? (p.id || null) : null, disc: profAtivo ? (p.area || null) : null, campi };
    });
  }
  getDiretorio() {
    // Chefe/Admin têm usuários+profissionais ao vivo → diretório preciso;
    // demais perfis usam o diretório armazenado (sem nomes).
    if (['admin', 'chefe'].includes(this.user?.role) && this._usuarios.length) return this._montarDiretorio();
    return this._diretorio || [];
  }
  async _talvezSincronizarDiretorio() {
    if (!['admin', 'chefe'].includes(this.user?.role) || !this._usuarios.length) return;
    const novo = this._montarDiretorio();
    if (JSON.stringify(novo) === JSON.stringify(this._diretorio || []) && this._diretorioTemUids) return;
    const fs = this._F;
    // uidsAtivos (#2): lista de destinatários válidos conferida pelas rules.
    const uidsAtivos = novo.filter(e => e.ativo && e.uid).map(e => e.uid);
    try { await fs.setDoc(fs.doc(this.db, 'diretorio', 'atual'), { entradas: novo, uidsAtivos, atualizadoEm: Date.now() }); }
    catch (e) { console.warn('diretorio', e); }
  }
  listNotificacoes() {
    return this.user ? [...this._notificacoes].sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0)) : [];
  }
  async criarNotificacoes(itens) {
    if (!this.user || !Array.isArray(itens) || !itens.length) return;
    const fs = this._F;
    const base = Date.now();
    const batch = fs.writeBatch(this.db);
    const ids = [];
    itens.forEach(it => {
      const ref = fs.doc(fs.collection(this.db, 'notificacoes'));
      ids.push(ref.id);
      batch.set(ref, {
        para: it.para, de: this.user.uid, deNome: this.user.nome || '',
        tipo: it.tipo, demandaId: it.demandaId, objeto: String(it.objeto || '').slice(0, 160), texto: String(it.texto || '').slice(0, 300),
        link: it.link || '', criadoEm: base, lida: false,
      });
    });
    try { await batch.commit(); } catch (e) { console.warn('criarNotificacoes', e); return; }
    // v3.1: cópia por e-mail — o SERVIDOR decide (configuração ativa, tipo
    // habilitado, preferência do destinatário) e envia. Sem espera: o e-mail
    // nunca atrasa nem quebra a ação do usuário.
    if (apiLigada()) api.notificarEmail(ids.slice(0, 100)).catch(e => console.warn('notificarEmail', e));
  }
  // v3.1: preferência pessoal de receber as notificações também por e-mail.
  async getPrefsEmail() {
    if (!this.user) return { emailNotif: true };
    try {
      const d = await this._F.getDoc(this._F.doc(this.db, 'prefs', this.user.uid));
      return { emailNotif: d.exists() ? d.data().emailNotif !== false : true };
    } catch (e) { console.warn('prefs', e); return { emailNotif: true }; }
  }
  async setPrefsEmail(emailNotif) {
    if (!this.user) return;
    await this._F.setDoc(this._F.doc(this.db, 'prefs', this.user.uid), { emailNotif: !!emailNotif, atualizadoEm: Date.now() });
  }
  // v3.1: marcação de leitura robusta — atualiza o estado local na hora (o sino
  // zera imediatamente), grava em lotes de até 400 (o lote do Firestore aceita
  // no máx. 500 operações: com mais avisos que isso, o lote único falhava
  // inteiro e nada era marcado) e, se um lote falhar, tenta item a item para
  // que um aviso problemático não impeça os demais.
  async _marcarLidas(ids) {
    const fs = this._F;
    const alvo = new Set(ids);
    if (!alvo.size) return;
    this._notificacoes = this._notificacoes.map(n => alvo.has(n.id) ? { ...n, lida: true } : n);
    this._emit();
    const lista = [...alvo];
    let falhas = 0;
    for (let i = 0; i < lista.length; i += 400) {
      const parte = lista.slice(i, i + 400);
      const batch = fs.writeBatch(this.db);
      parte.forEach(id => batch.update(fs.doc(this.db, 'notificacoes', id), { lida: true }));
      try { await batch.commit(); }
      catch (e) {
        console.warn('marcarLidas (lote)', e);
        for (const id of parte) {
          try { await fs.updateDoc(fs.doc(this.db, 'notificacoes', id), { lida: true }); }
          catch (e2) { falhas++; console.warn('marcarLidas', id, e2); }
        }
      }
    }
    if (falhas) throw new Error(`${falhas} aviso(s) não puderam ser marcados como lidos.`);
  }
  async marcarNotificacaoLida(id) {
    try { await this._marcarLidas([id]); } catch (e) { console.warn(e); }
  }
  async marcarTodasLidas() {
    await this._marcarLidas(this._notificacoes.filter(n => !n.lida).map(n => n.id));
  }
  // Abrir o chamado/demanda conta como leitura dos avisos daquele registro.
  async marcarLidasDoRegistro(registroId) {
    if (!registroId) return;
    const ids = this._notificacoes.filter(n => !n.lida && n.demandaId === registroId).map(n => n.id);
    if (ids.length) { try { await this._marcarLidas(ids); } catch (e) { console.warn(e); } }
  }
  // Limpeza automática do próprio inbox (regras permitem o dono apagar as suas):
  // remove avisos JÁ LIDOS com mais de `dias` e o excedente acima de 300 (mais
  // recentes preservados; não lidos têm prioridade de retenção).
  async purgarNotificacoes(dias = 30) {
    const fs = this._F;
    const limite = Date.now() - dias * 86400000;
    const remover = this._notificacoes.filter(n => n.lida && (n.criadoEm || 0) < limite);
    if (this._notificacoes.length > 300) {
      const ids = new Set(remover.map(n => n.id));
      [...this._notificacoes].sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0)).slice(300)
        .forEach(n => { if (!ids.has(n.id)) { remover.push(n); ids.add(n.id); } });
    }
    if (!remover.length) return 0;
    const batch = fs.writeBatch(this.db);
    remover.slice(0, 400).forEach(n => batch.delete(fs.doc(this.db, 'notificacoes', n.id)));
    try { await batch.commit(); } catch (e) { console.warn('purgarNotificacoes', e); }
    return remover.length;
  }

  async login(email, senha) {
    await this._A.signInWithEmailAndPassword(this.auth, email.trim(), senha);
    // aguarda o onAuthStateChanged carregar o perfil de /usuarios/{uid}
    for (let i = 0; i < 50 && !this.user; i++) await new Promise(r => setTimeout(r, 100));
    return this.user;
  }

  // Custom claims (hardening do Storage — ADR-002): garante que o ID token
  // carregue role/campi espelhando /usuarios/{uid}. As Storage rules dependem
  // disso. Caso comum (claims já corretas): custo zero — só leitura local do
  // token. Divergiu (1º acesso ou perfil alterado): sincroniza pela API e
  // renova o token. Best-effort: sem API/FB_SA_JSON, segue sem claims.
  async _sincronizarClaims(u) {
    try {
      if (!apiLigada()) return;
      const r = await u.getIdTokenResult();
      const doc = this.user || {};
      const roleDoc = doc.ativo === false ? '' : (doc.role || '');
      const campiDoc = roleDoc !== 'campus' ? []
        : (Array.isArray(doc.campi) && doc.campi.length) ? doc.campi
        : (doc.campus ? [doc.campus] : []);
      const roleTok = r.claims.role || '';
      const campiTok = Array.isArray(r.claims.campi) ? r.claims.campi : [];
      const iguais = roleTok === roleDoc
        && campiTok.length === campiDoc.length
        && campiDoc.every(c => campiTok.includes(c));
      if (iguais) return;
      await api.claimsSelf();
      await u.getIdToken(true); // força novo token já com as claims
    } catch (e) { console.warn('claims', e); }
  }
  async logout() { await this._A.signOut(this.auth); }
  async resetSenha(email) {
    if (!email) throw new Error('Informe o e-mail no campo acima.');
    await this._A.sendPasswordResetEmail(this.auth, email.trim());
  }

  // Troca de senha do próprio usuário (reautentica e atualiza)
  async trocarSenha(senhaAtual, novaSenha) {
    const u = this.auth.currentUser;
    if (!u) throw new Error('Sessão expirada — entre novamente.');
    if (!novaSenha || novaSenha.length < 6) throw new Error('A nova senha deve ter ao menos 6 caracteres.');
    const cred = this._A.EmailAuthProvider.credential(u.email, senhaAtual);
    try {
      await this._A.reauthenticateWithCredential(u, cred);
    } catch { throw new Error('Senha atual incorreta.'); }
    await this._A.updatePassword(u, novaSenha);
    await this._log('Senha alterada', u.email);
  }

  listDemandas() { return this._demandas; }
  getDemanda(id) {
    return this._demandas.find(d => d.id === id)
      || this._demandas.find(d => d.refs?.demanda === id || d.refDemanda === id) || null;
  }

  // --- Chamados (intake da SENG) ------------------------------------------
  listChamados() { return this._chamados; }
  getTransparencia() { return this._transparencia || null; }
  // Publica os agregados públicos (config/transparencia) quando mudarem —
  // auto-sincronizado por chefe/admin, no mesmo padrão do diretório.
  async _talvezSincronizarTransparencia() {
    if (!['chefe', 'admin'].includes(this.user?.role)) return;
    const novo = calcularTransparencia(this._chamados, slaChamado, STATUS_CHAMADO_ABERTO);
    const { atualizadoEm: _a, ...novoSem } = novo;
    const { atualizadoEm: _b, ...atualSem } = this._transparencia || {};
    if (JSON.stringify(novoSem) === JSON.stringify(atualSem)) return;
    try { await this._F.setDoc(this._F.doc(this.db, 'config', 'transparencia'), novo); }
    catch (e) { console.warn('transparencia', e); }
  }
  getChamado(id) { return this._chamados.find(c => c.id === id) || this._chamados.find(c => c.refs?.chamado === id) || null; }
  // Número antigo (ex.: CH2026CCE003, 2026CCE05) → número novo, pela coleção pública aliases.
  async resolverAlias(antigo) {
    if (!antigo) return null;
    const local = this._entradas.find(e => e.refs?.chamado === antigo || e.refs?.demanda === antigo);
    if (local) return local.id;
    try {
      const snap = await this._F.getDoc(this._F.doc(this.db, 'aliases', String(antigo)));
      return snap.exists() ? (snap.data().id || null) : null;
    } catch { return null; }
  }
  // Próximo número da entrada: ANO + CAMPUS + sequencial de 3 dígitos, único por (ano, campus).
  _proximoId(campus) {
    const ano = new Date().getFullYear();
    const seq = Math.max(0, ...this._entradas.filter(x => x.ano === ano && x.campus === campus).map(x => x.seq || 0)) + 1;
    return { ano, seq, id: `${ano}${campus}${String(seq).padStart(3, '0')}` };
  }
  async criarChamado(c) {
    const { ano, seq, id } = this._proximoId(c.campus);
    const cat = CATEGORIAS_CHAMADO.find(k => k.id === c.categoria);
    const now = Date.now();
    // #12: autor = usuário autenticado (rules e API conferem); quem registra por
    // outra pessoa informa `solicitanteRepresentado` (campo descritivo).
    const data = { ...c, autor: { nome: this.user?.nome || '', email: this.user?.email || '', uid: this.user?.uid },
      ano, seq, trilha: 'chamado', statusChamado: 'aberto', aberturaEm: now, atualizadoEm: now, prazoLimite: now + (cat ? cat.slaDias : 15) * 86400000 };
    delete data.status;
    if (!data.solicitanteRepresentado) delete data.solicitanteRepresentado;
    if (apiLigada()) { await api.criarChamado(id, data); return id; }
    data.historico = [{ ts: now, user: this.user?.nome || 'Sistema', acao: 'Chamado aberto' }];
    await this._F.setDoc(this._F.doc(this.db, 'entradas', id), data);
    await this._log('Chamado aberto', id, c.assunto || '');
    return id;
  }
  async atualizarChamado(id, patch, evento) {
    // Vista chamado → documento: `status` do chamado é `statusChamado`.
    const p = { ...patch };
    delete p.demandaId;
    if ('status' in p) { p.statusChamado = p.status; delete p.status; }
    if (apiLigada()) return api.atualizarChamado(id, p, evento);
    const fs = this._F;
    const upd = { ...p, atualizadoEm: Date.now() };
    if (evento) upd.historico = fs.arrayUnion({ ts: Date.now(), user: this.user?.nome || 'Sistema', acao: evento });
    await fs.updateDoc(fs.doc(this.db, 'entradas', id), upd);
    await this._log('Chamado atualizado', id, evento || Object.keys(patch).join(', '));
  }

  // Anexos (Cloud Storage): chamados/{campus}/{chamadoId}/{arquivo}. As Storage
  // Rules autorizam (SENG ou campus dono) — a apiKey não abre acesso.
  async uploadAnexoChamado(chamadoId, campus, file, onProgress) {
    const st = this._St;
    const nome = String(file.name || 'arquivo').replace(/[^\w.\-]+/g, '_').slice(-80);
    const path = `entradas/${campus}/${chamadoId}/${Date.now()}_${nome}`;
    const ref = st.ref(this.storage, path);
    await new Promise((resolve, reject) => {
      const task = st.uploadBytesResumable(ref, file, { contentType: file.type || 'application/octet-stream', customMetadata: { uid: this.user.uid } });
      task.on('state_changed',
        (snap) => { if (onProgress) onProgress(snap.totalBytes ? snap.bytesTransferred / snap.totalBytes : 0); },
        reject, resolve);
    });
    const url = await st.getDownloadURL(ref);
    return { nome: file.name || nome, path, url, tipo: file.type || '', tamanho: file.size || 0, ts: Date.now(), por: this.user?.nome || '', porUid: this.user.uid };
  }
  async removerAnexoChamado(path) {
    if (!path) return;
    try { await this._St.deleteObject(this._St.ref(this.storage, path)); }
    catch (e) { console.warn('removerAnexoChamado', e); }
  }
  // Miniatura de anexo (JPEG pequeno, gerada no cliente) — mesmo prefixo do
  // chamado no Storage (as rules valem igual: image/jpeg, < 10 MB).
  async uploadThumbChamado(chamadoId, campus, blob, baseNome) {
    return this._uploadThumb(`entradas/${campus}/${chamadoId}`, blob, baseNome);
  }
  // Anexos de DEMANDAS (unificação dos workflows): demandas/{campus}/{id}/{arquivo}.
  async uploadAnexoDemanda(demandaId, campus, file, onProgress) {
    const st = this._St;
    const nome = String(file.name || 'arquivo').replace(/[^\w.\-]+/g, '_').slice(-80);
    const path = `entradas/${campus}/${demandaId}/${Date.now()}_${nome}`;
    const ref = st.ref(this.storage, path);
    await new Promise((resolve, reject) => {
      const task = st.uploadBytesResumable(ref, file, { contentType: file.type || 'application/octet-stream', customMetadata: { uid: this.user.uid } });
      task.on('state_changed',
        (snap) => { if (onProgress) onProgress(snap.totalBytes ? snap.bytesTransferred / snap.totalBytes : 0); },
        reject, resolve);
    });
    const url = await st.getDownloadURL(ref);
    return { nome: file.name || nome, path, url, tipo: file.type || '', tamanho: file.size || 0, ts: Date.now(), por: this.user?.nome || '', porUid: this.user.uid };
  }
  async uploadThumbDemanda(demandaId, campus, blob, baseNome) {
    return this._uploadThumb(`entradas/${campus}/${demandaId}`, blob, baseNome);
  }
  // --- Meu espaço (v1.20): foto de perfil e autoatendimento do profissional ---
  async uploadFotoPerfil(blob) {
    const st = this._St;
    const path = `perfis/${this.user.uid}.jpg`;
    const ref = st.ref(this.storage, path);
    await st.uploadBytesResumable(ref, blob, { contentType: 'image/jpeg' });
    return await st.getDownloadURL(ref);
  }
  async removerFotoPerfil() {
    const st = this._St;
    try { await st.deleteObject(st.ref(this.storage, `perfis/${this.user.uid}.jpg`)); }
    catch (e) { if (e?.code !== 'storage/object-not-found') throw e; }
  }
  // Atualização restrita do PRÓPRIO profissional (foto/ausências) — as Rules
  // limitam os campos e exigem o vínculo por e-mail.
  async atualizarMeuProfissional(patch, evento) {
    const fs = this._F;
    const prof = this.profissionalDoUsuario();
    if (!prof) throw new Error('Nenhum profissional vinculado ao seu e-mail.');
    await fs.updateDoc(fs.doc(this.db, 'profissionais', prof.id), patch);
    await this._log(evento || 'Perfil do profissional atualizado', prof.nome, Object.keys(patch).join(', '));
  }

  // --- Tarefas da seção (v1.22) ---------------------------------------------
  listTarefas() { return this._tarefas; }
  async criarTarefa(t) {
    const fs = this._F;
    const id = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    await fs.setDoc(fs.doc(this.db, 'tarefas', id), { ...t, criadoEm: Date.now(), atualizadoEm: Date.now() });
    await this._log('Tarefa criada', t.titulo);
    return id;
  }
  async atualizarTarefa(id, patch, evento) {
    const fs = this._F;
    await fs.updateDoc(fs.doc(this.db, 'tarefas', id), { ...patch, atualizadoEm: Date.now() });
    await this._log(evento || 'Tarefa atualizada', id, Object.keys(patch).join(', '));
  }

  async _uploadThumb(prefixo, blob, baseNome) {
    const st = this._St;
    const nome = String(baseNome || 'thumb').replace(/[^\w.\-]+/g, '_').slice(-60);
    const path = `${prefixo}/${Date.now()}_${nome}.thumb.jpg`;
    const ref = st.ref(this.storage, path);
    await st.uploadBytesResumable(ref, blob, { contentType: 'image/jpeg', customMetadata: { uid: this.user.uid } });
    return { path, url: await st.getDownloadURL(ref) };
  }

  // v2.0: demanda não é criada diretamente — nasce da escalada de um chamado.
  async criarDemanda() { throw new Error('Demandas nascem da escalada de um chamado.'); }

  // Escalada (chamado → demanda, MESMO registro). Reescalada de chamado
  // devolvido volta à análise com nova deliberação (avaliação técnica mantida).
  async escalarChamado(id, classificacao, parecer = '') {
    if (apiLigada()) return api.escalar(id, classificacao, parecer);
    const fs = this._F;
    const e = this._entradas.find(x => x.id === id); if (!e) throw new Error('Registro não encontrado.');
    const now = Date.now();
    const reescalada = e.status === 'devolvido';
    const upd = { ...classificacao, trilha: 'demanda', statusChamado: 'obra', desfecho: 'obra', status: 'recebido',
      codirAprovado: false, ajuste: null, fase: null, atualizadoEm: now,
      historico: fs.arrayUnion({ ts: now, user: this.user?.nome || 'Sistema',
        acao: reescalada ? 'Reescalado para demanda — nova deliberação' : 'Escalado para demanda (fila de Obras)' }) };
    if (!e.criadoEm) upd.criadoEm = now;
    if (parecer) upd.resolucao = { texto: parecer };
    await fs.updateDoc(fs.doc(this.db, 'entradas', id), upd);
    await this._log(reescalada ? 'Chamado reescalado' : 'Chamado escalado', id, classificacao.objeto || '');
    return { id, reescalada };
  }
  // v2.0.1: demanda cadastrada direto → fase de chamado (triagem), mesmo registro.
  async converterEmChamado(id, { motivo, categoria, slaDias = 15 }) {
    if (apiLigada()) return api.converterEmChamado(id, motivo, categoria, slaDias);
    const fs = this._F;
    const e = this._entradas.find(x => x.id === id); if (!e) throw new Error('Registro não encontrado.');
    const now = Date.now();
    const sol = e.solicitante || {};
    await fs.updateDoc(fs.doc(this.db, 'entradas', id), {
      trilha: 'chamado', statusChamado: 'triagem', status: 'devolvido', statusAnterior: e.status, desfecho: null,
      assunto: String(e.objeto || 'Solicitação').slice(0, 140), categoria, urgencia: e.emergencial ? 'emergencial' : 'media',
      autor: { nome: sol.nome || this.user?.nome || '', email: sol.email || '', uid: '' },
      aberturaEm: now, prazoLimite: now + Math.min(90, Math.max(1, slaDias)) * 86400000,
      devolucao: { tipo: 'conversao', motivo: String(motivo || '').slice(0, 1000), por: this.user?.nome || '', papel: this.user?.role || '', em: now },
      atualizadoEm: now,
      historico: fs.arrayUnion({ ts: now, user: this.user?.nome || 'Sistema', acao: `Convertida em chamado (triagem) — ${motivo}`.slice(0, 300) }),
    });
    await this._log('Demanda convertida em chamado', id, motivo);
  }
  // Devolução (demanda → chamado, MESMO registro): Chefia/Admin até o
  // planejamento; CODIR na deliberação (as rules conferem). Motivo obrigatório.
  async devolverDemanda(id, motivo) {
    if (apiLigada()) return api.devolver(id, motivo);
    const fs = this._F;
    const e = this._entradas.find(x => x.id === id); if (!e) throw new Error('Registro não encontrado.');
    const now = Date.now();
    await fs.updateDoc(fs.doc(this.db, 'entradas', id), {
      trilha: 'chamado', statusChamado: 'triagem', status: 'devolvido', statusAnterior: e.status, desfecho: null,
      devolucao: { motivo: String(motivo || '').slice(0, 1000), por: this.user?.nome || '', papel: this.user?.role || '', em: now },
      atualizadoEm: now,
      historico: fs.arrayUnion({ ts: now, user: this.user?.nome || 'Sistema', acao: `Devolvida ao chamado — ${motivo}`.slice(0, 300) }),
    });
    await this._log('Demanda devolvida ao chamado', id, motivo);
  }
  async atualizarDemanda(id, patch, evento) {
    if (apiLigada()) return api.atualizarDemanda(id, patch, evento);
    const fs = this._F;
    const upd = { ...patch, atualizadoEm: Date.now() };
    if (evento) upd.historico = fs.arrayUnion({ ts: Date.now(), user: this.user?.nome || 'Sistema', acao: evento });
    await fs.updateDoc(fs.doc(this.db, 'entradas', id), upd);
    await this._log('Demanda atualizada', id, evento || Object.keys(patch).join(', '));
  }
  async excluirDemanda(id) {
    const fs = this._F;
    const d = this.getDemanda(id);
    if (d && ['atendimento', 'concluido'].includes(d.status))
      throw new Error('Demandas em atendimento ou concluídas não podem ser excluídas.');
    await fs.deleteDoc(fs.doc(this.db, 'entradas', id));
    await fs.deleteDoc(fs.doc(this.db, 'internas', id)).catch(() => {});
    await this._log('Demanda excluída', id);
  }
  // Arquivo morto: soft-delete recuperável; expurgarEm (Timestamp) alimenta o TTL do Firestore.
  async arquivarDemanda(id) {
    if (apiLigada()) return api.arquivar(id);
    const fs = this._F;
    const d = this.getDemanda(id); if (!d) throw new Error('Demanda não encontrada.');
    if (['atendimento', 'concluido'].includes(d.status))
      throw new Error('Demandas em atendimento ou concluídas não podem ser excluídas.');
    if (d.statusChamado) throw new Error('Esta demanda veio de um chamado: devolva-a ao chamado em vez de excluir.');
    const expurgar = fs.Timestamp.fromMillis(Date.now() + 30 * 86400000);
    await fs.updateDoc(fs.doc(this.db, 'entradas', id), {
      statusAnterior: d.status, status: 'excluido', excluidoEm: Date.now(), expurgarEm: expurgar, atualizadoEm: Date.now(),
      historico: fs.arrayUnion({ ts: Date.now(), user: this.user?.nome || 'Sistema', acao: 'Demanda enviada ao arquivo morto (excluída)' }),
    });
    if (this._internas[id]) await fs.setDoc(fs.doc(this.db, 'internas', id), { expurgarEm: expurgar }, { merge: true }).catch(() => {});
    await this._log('Demanda arquivada (excluída)', id, d.objeto || '');
  }
  async resgatarDemanda(id) {
    if (apiLigada()) return api.resgatar(id);
    const fs = this._F;
    const d = this.getDemanda(id); if (!d) throw new Error('Demanda não encontrada.');
    await fs.updateDoc(fs.doc(this.db, 'entradas', id), {
      status: d.statusAnterior || 'recebido', statusAnterior: fs.deleteField(), excluidoEm: fs.deleteField(), expurgarEm: fs.deleteField(), atualizadoEm: Date.now(),
      historico: fs.arrayUnion({ ts: Date.now(), user: this.user?.nome || 'Sistema', acao: 'Demanda resgatada do arquivo morto' }),
    });
    if (this._internas[id]) await fs.setDoc(fs.doc(this.db, 'internas', id), { expurgarEm: fs.deleteField() }, { merge: true }).catch(() => {});
    await this._log('Demanda resgatada', id, d.objeto || '');
  }
  async purgarExcluidos(dias = 30) {
    const fs = this._F;
    const limite = Date.now() - dias * 86400000;
    const expirados = this._demandas.filter(d => d.status === 'excluido' && (d.excluidoEm || 0) < limite);
    for (const d of expirados) {
      await fs.deleteDoc(fs.doc(this.db, 'entradas', d.id)).catch(() => {});
      await fs.deleteDoc(fs.doc(this.db, 'internas', d.id)).catch(() => {});
      await this._log('Demanda removida definitivamente (arquivo morto expirado)', d.id, d.objeto || '');
    }
    return expirados.length;
  }

  getInternas() { return this._internas; }
  async setInterna(id, patch) {
    if (apiLigada()) return api.setInterna(id, patch);
    const fs = this._F;
    await fs.setDoc(fs.doc(this.db, 'internas', id), patch, { merge: true });
    await this._log('Alocação atualizada', id, Object.keys(patch).join(', '));
  }

  listProfissionais() { return this._profissionais; }
  async salvarProfissional(p) {
    const fs = this._F;
    if (p.email && this._profissionais.some(x => x.id !== p.id && (x.email || '').toLowerCase() === p.email.toLowerCase()))
      throw new Error('Já existe profissional com este e-mail.');
    if (apiLigada()) { const r = await api.salvarProfissional(p); return r.id; }
    if (p.id) {
      const { id, ...rest } = p;
      await fs.setDoc(fs.doc(this.db, 'profissionais', id), rest, { merge: true });
      await this._log('Profissional atualizado', p.nome, p.email || '');
      return id;
    }
    const ref = await fs.addDoc(fs.collection(this.db, 'profissionais'), p);
    await this._log('Profissional criado', p.nome, p.email || '');
    return ref.id;
  }

  // ===========================================================================
  // Módulo de Manutenção (v3.0 — ADR-005) — fase 1: cadastros
  // Modelos e empresas: todos os perfis leem. Ativos e equipes: SENG vê tudo; o
  // gestor, os do(s) seu(s) campus; a pessoa externa, os campi dos seus VÍNCULOS
  // (/equipes) — é o vínculo, e não o perfil, que dá acesso (ver rules).
  // ===========================================================================
  _assinarManut() {
    definirFonteCampiLiberados(() => this.getParams().manutCampi);   // implantação gradual (config/params)
    const fs = this._F;
    const rl = this.user?.role;
    const uid = this.user.uid;
    const internos = ['engenharia', 'estagiario', 'administrativo', 'chefe', 'codir', 'admin'];
    if (![...internos, 'campus', ...PAPEIS_EXTERNOS].includes(rl)) return;
    const ouvir = (q, aplicar, nome) => {
      const un = fs.onSnapshot(q, (snap) => { aplicar(snap.docs.map(d => ({ id: d.id, ...d.data() }))); this._emit(); },
        (e) => console.warn(nome, e));
      this._unsubPriv.push(un);
      return un;
    };
    // Por campus, em blocos de 10 (limite do operador `in`).
    const porCampi = (col, campi, aplicar) => {
      const blocos = []; const uns = [];
      for (let i = 0; i < campi.length; i += 10) {
        const ix = blocos.length; blocos.push([]);
        uns.push(ouvir(fs.query(fs.collection(this.db, col), fs.where('campus', 'in', campi.slice(i, i + 10))),
          (l) => { blocos[ix] = l; aplicar(blocos.flat()); }, col));
      }
      if (!campi.length) aplicar([]);
      return uns;
    };
    ouvir(fs.collection(this.db, 'manutModelos'), (l) => { this._modelos = l; }, 'manutModelos');
    ouvir(fs.collection(this.db, 'empresas'), (l) => { this._empresas = l; }, 'empresas');
    ouvir(fs.collection(this.db, 'manutClasses'), (l) => { this._classes = l; }, 'manutClasses');
    ouvir(fs.collection(this.db, 'manutFluxos'), (l) => { this._fluxos = l; }, 'manutFluxos');
    if (internos.includes(rl)) {
      ouvir(fs.collection(this.db, 'ativos'), (l) => { this._ativos = l; }, 'ativos');
      ouvir(fs.collection(this.db, 'locais'), (l) => { this._locais = l; }, 'locais');
      ouvir(fs.collection(this.db, 'verificacoes'), (l) => { this._verifs = l; }, 'verificacoes');
      ouvir(fs.collection(this.db, 'ordens'), (l) => { this._ordens = l; }, 'ordens');
      ouvir(fs.collection(this.db, 'equipes'), (l) => { this._equipes = l; }, 'equipes');
    } else if (rl === 'campus') {
      const campi = (Array.isArray(this.user.campi) && this.user.campi.length) ? this.user.campi : (this.user.campus ? [this.user.campus] : []);
      porCampi('ativos', campi, (l) => { this._ativos = l; });
      porCampi('locais', campi, (l) => { this._locais = l; });
      porCampi('verificacoes', campi, (l) => { this._verifs = l; });
      porCampi('ordens', campi, (l) => { this._ordens = l; });
      porCampi('equipes', campi, (l) => { this._equipes = l; });
    } else {
      // Pessoa externa: os campi vêm dos vínculos ativos; os ativos são reassinados quando mudam.
      let atual = null; let uns = [];
      ouvir(fs.query(fs.collection(this.db, 'equipes'), fs.where('uid', '==', uid)), (l) => {
        this._equipes = l;
        const campi = l.filter(v => v.ativo !== false).map(v => v.campus).sort();
        this.user = { ...this.user, campi };
        if (campi.join() === atual) return;
        atual = campi.join();
        uns.forEach(fn => fn());
        uns = [...porCampi('ativos', campi, (x) => { this._ativos = x; }), ...porCampi('locais', campi, (x) => { this._locais = x; }),
          ...porCampi('verificacoes', campi, (x) => { this._verifs = x; }),
          ...porCampi('ordens', campi, (x) => { this._ordens = x; })];
      }, 'equipes');
    }
  }
  // Campi que o usuário enxerga no módulo (null = todos).
  campiManut() { return campiVisiveis(this.user); }

  // Gravação + registro de auditoria no MESMO lote (atômico; as rules conferem o log).
  async _loteComLog(montar, acao, alvo, detalhes = '') {
    const fs = this._F;
    const lote = fs.writeBatch(this.db);
    montar(lote, (col, id) => fs.doc(this.db, col, id));
    lote.set(fs.doc(fs.collection(this.db, 'logs')), {
      ts: Date.now(), uid: this.user.uid, nome: this.user.nome || '', email: this.user.email || '',
      acao: String(acao || '').slice(0, 120), alvo: String(alvo || '').slice(0, 160), detalhes: String(detalhes || '').slice(0, 1000),
    });
    await lote.commit();
  }
  _idNovo(prefixo) { return prefixo + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  // --- Modelos de verificação ---------------------------------------------------
  listModelos() { return this.user ? this._modelos : []; }
  async salvarModelo(m, classesIds = null) {
    const dados = normalizarModelo(m);
    const agora = Date.now();
    if (m.id) {
      const atual = this._modelos.find(x => x.id === m.id);
      if (!atual || atual.status !== 'rascunho') throw new Error('Só rascunhos podem ser editados — crie uma nova versão.');
      await this._loteComLog((lote, doc) => { lote.update(doc('manutModelos', m.id), { ...dados, atualizadoEm: agora }); this._vincularClasses(lote, doc, atual.familia, classesIds, agora); },
        'Modelo de verificação editado', m.id, dados.nome);
      return m.id;
    }
    const familia = this._idNovo('m');
    const id = `${familia}_v1`;
    await this._loteComLog((lote, doc) => { this._vincularClasses(lote, doc, familia, classesIds, agora); lote.set(doc('manutModelos', id), {
      ...dados, familia, versao: 1, status: 'rascunho', vigente: false,
      autor: { uid: this.user.uid, nome: this.user.nome || '' }, criadoEm: agora, atualizadoEm: agora,
    }); }, 'Modelo de verificação criado', id, dados.nome);
    return id;
  }
  async publicarModelo(id) {
    const m = this._modelos.find(x => x.id === id);
    if (!m || m.status !== 'rascunho') throw new Error('Só rascunhos podem ser publicados.');
    if (!(m.itens || []).length) throw new Error('Inclua ao menos um item de verificação antes de publicar.');
    const agora = Date.now();
    const anteriores = this._modelos.filter(x => x.familia === m.familia && x.vigente && x.id !== id);
    await this._loteComLog((lote, doc) => {
      lote.update(doc('manutModelos', id), { status: 'publicado', vigente: true, publicadoEm: agora, atualizadoEm: agora });
      anteriores.forEach(a => lote.update(doc('manutModelos', a.id), { vigente: false, atualizadoEm: agora }));
    }, 'Modelo de verificação publicado', id, `${m.nome} — v${m.versao}`);
  }
  async novaVersaoModelo(id) {
    const m = this._modelos.find(x => x.id === id);
    if (!m) throw new Error('Modelo não encontrado.');
    const daFamilia = this._modelos.filter(x => x.familia === m.familia);
    if (daFamilia.some(x => x.status === 'rascunho')) throw new Error('Já existe um rascunho deste modelo — edite-o ou exclua-o.');
    const versao = Math.max(...daFamilia.map(x => x.versao || 1)) + 1;
    const novoId = `${m.familia}_v${versao}`;
    const agora = Date.now();
    await this._loteComLog((lote, doc) => lote.set(doc('manutModelos', novoId), {
      ...normalizarModelo(m), familia: m.familia, versao, status: 'rascunho', vigente: false,
      autor: { uid: this.user.uid, nome: this.user.nome || '' }, criadoEm: agora, atualizadoEm: agora,
    }), 'Nova versão de modelo (rascunho)', novoId, m.nome);
    return novoId;
  }
  async arquivarModelo(id) {
    const m = this._modelos.find(x => x.id === id);
    if (!m || m.status !== 'publicado') throw new Error('Só modelos publicados podem ser arquivados.');
    await this._loteComLog((lote, doc) => lote.update(doc('manutModelos', id), { status: 'arquivado', vigente: false, atualizadoEm: Date.now() }),
      'Modelo de verificação arquivado', id, m.nome);
  }
  async excluirModelo(id) {
    const m = this._modelos.find(x => x.id === id);
    if (!m || m.status !== 'rascunho') throw new Error('Só rascunhos podem ser excluídos.');
    await this._loteComLog((lote, doc) => lote.delete(doc('manutModelos', id)), 'Rascunho de modelo excluído', id, m.nome);
  }

  // --- Ativos ------------------------------------------------------------------------
  // --- Classes de ativo (padrão da SENG) ---------------------------------------
  listClasses() { return this.user ? this._classes : []; }
  // Liga/desliga a família do modelo nas classes indicadas, no MESMO lote do modelo.
  _vincularClasses(lote, doc, familia, ids, agora) {
    if (!Array.isArray(ids)) return;
    for (const c of this._classes) {
      const tem = (c.modelos || []).includes(familia), deve = ids.includes(c.id);
      if (tem === deve || !podeManterPadrao(this.user, c.disciplina || null)) continue;   // só as classes que a pessoa mantém
      lote.update(doc('manutClasses', c.id), {
        modelos: deve ? [...(c.modelos || []), familia] : c.modelos.filter(f => f !== familia), atualizadoEm: agora });
    }
  }
  async salvarClasse(c) {
    const dados = normalizarClasse(c);
    const erro = validarClasse(dados, this._classes, c.id || null);
    if (erro) throw new Error(erro);
    const agora = Date.now();
    if (c.id) {
      await this._loteComLog((lote, doc) => lote.update(doc('manutClasses', c.id), { ...dados, atualizadoEm: agora }),
        'Classe de ativo atualizada', c.id, `${dados.sigla} · ${dados.nome}`);
      return c.id;
    }
    const id = this._idNovo('c');
    await this._loteComLog((lote, doc) => lote.set(doc('manutClasses', id), { ...dados, criadoEm: agora, atualizadoEm: agora, criadoPor: this.user.uid }),
      'Classe de ativo criada', id, `${dados.sigla} · ${dados.nome}`);
    return id;
  }
  async excluirClasse(id) {
    if (this._classes.some(x => x.pai === id)) throw new Error('A classe tem subclasses — exclua ou mova as subclasses primeiro.');
    if (this._ativos.some(a => a.classe === id)) throw new Error('Há ativos cadastrados nesta classe — torne-a indisponível em vez de excluir.');
    const c = this._classes.find(x => x.id === id);
    await this._loteComLog((lote, doc) => lote.delete(doc('manutClasses', id)), 'Classe de ativo excluída', id, c ? c.nome : '');
  }

  // --- Fluxos de ordem de serviço (padrão da Chefia) ---------------------------
  listFluxos() { return this.user ? this._fluxos : []; }
  async salvarFluxo(f) {
    const dados = normalizarFluxo(f);
    const erro = validarFluxo(dados);
    if (erro) throw new Error(erro);
    const agora = Date.now();
    if (f.id) {
      const atual = this._fluxos.find(x => x.id === f.id);
      if (!atual) throw new Error('Fluxo não encontrado.');
      await this._loteComLog((lote, doc) => lote.update(doc('manutFluxos', f.id), { ...dados, situacao: atual.situacao, atualizadoEm: agora }),
        'Fluxo de OS atualizado', f.id, dados.nome);
      return f.id;
    }
    const id = this._idNovo('f');
    await this._loteComLog((lote, doc) => lote.set(doc('manutFluxos', id), { ...dados, situacao: 'rascunho', criadoEm: agora, atualizadoEm: agora, criadoPor: this.user.uid }),
      'Fluxo de OS criado', id, dados.nome);
    return id;
  }
  async publicarFluxo(id) {
    const f = this._fluxos.find(x => x.id === id);
    if (!f) throw new Error('Fluxo não encontrado.');
    const erro = validarFluxo(normalizarFluxo(f));
    if (erro) throw new Error(erro);
    const agora = Date.now();
    const anteriores = this._fluxos.filter(x => x.tipoOS === f.tipoOS && x.situacao === 'vigente' && x.id !== id);
    await this._loteComLog((lote, doc) => {
      lote.update(doc('manutFluxos', id), { situacao: 'vigente', atualizadoEm: agora });
      anteriores.forEach(a => lote.update(doc('manutFluxos', a.id), { situacao: 'arquivado', atualizadoEm: agora }));
    }, 'Fluxo de OS tornado vigente', id, f.nome);
  }
  async arquivarFluxo(id) {
    const f = this._fluxos.find(x => x.id === id);
    if (!f) throw new Error('Fluxo não encontrado.');
    await this._loteComLog((lote, doc) => lote.update(doc('manutFluxos', id), { situacao: 'arquivado', atualizadoEm: Date.now() }),
      'Fluxo de OS arquivado', id, f.nome);
  }
  async excluirFluxo(id) {
    const f = this._fluxos.find(x => x.id === id);
    if (!f) return;
    if (f.situacao === 'vigente') throw new Error('Fluxo vigente não pode ser excluído — arquive-o antes.');
    await this._loteComLog((lote, doc) => lote.delete(doc('manutFluxos', id)), 'Fluxo de OS excluído', id, f.nome);
  }

  // --- Locais do campus (árvore livre) -----------------------------------------
  listLocais() { return this.user ? this._locais : []; }
  async salvarLocal(l) {
    const dados = normalizarLocal(l);
    const agora = Date.now();
    if (l.id) {
      const atual = this._locais.find(x => x.id === l.id);
      if (!atual) throw new Error('Local não encontrado.');
      dados.campus = atual.campus; // o local não muda de campus
      const erro = validarLocal(dados, this._locais, l.id);
      if (erro) throw new Error(erro);
      const { campus: _c, ...semCampus } = dados;
      await this._loteComLog((lote, doc) => lote.update(doc('locais', l.id), { ...semCampus, atualizadoEm: agora }),
        'Local atualizado', l.id, `${atual.campus} · ${dados.nome}`);
      return l.id;
    }
    const erro = validarLocal(dados, this._locais, null);
    if (erro) throw new Error(erro);
    const id = this._idNovo('l');
    await this._loteComLog((lote, doc) => lote.set(doc('locais', id), { ...dados, criadoEm: agora, atualizadoEm: agora, criadoPor: this.user.uid }),
      'Local cadastrado', id, `${dados.campus} · ${dados.nome}`);
    return id;
  }
  async excluirLocal(id) {
    const l = this._locais.find(x => x.id === id);
    if (!l) return;
    if (this._locais.some(x => x.pai === id)) throw new Error('Este local contém outros locais — exclua ou mova os de dentro primeiro.');
    if (this._ativos.some(a => a.localId === id)) throw new Error('Há ativos neste local — mova-os antes de excluir.');
    await this._loteComLog((lote, doc) => lote.delete(doc('locais', id)), 'Local excluído', id, `${l.campus} · ${l.nome}`);
  }

  // --- Ativos ------------------------------------------------------------------------
  listAtivos() { return this.user ? this._ativos : []; }
  async salvarAtivo(a) {
    const dados = normalizarAtivo(a);
    const agora = Date.now();
    const atual = a.id ? this._ativos.find(x => x.id === a.id) : null;
    if (a.id && !atual) throw new Error('Ativo não encontrado.');
    if (atual) dados.campus = atual.campus; // o campus do ativo não muda
    const classe = this._classes.find(c => c.id === dados.classe) || null;
    if (dados.classe && !classe) throw new Error('Classe de ativo não encontrada.');
    if (!dados.codigo && classe && dados.campus) dados.codigo = proximoCodigo(this._ativos, dados.campus, classe.sigla);
    const erro = validarAtivo(dados, classe, this._ativos, a.id || null);
    if (erro) throw new Error(erro);
    // `desde` = quando o modelo foi associado (ou a data-base mudou): ciclos anteriores não contam como não realizados.
    dados.planos = dados.planos.map(p => {
      const ant = ((atual && atual.planos) || []).find(x => x.familia === p.familia && x.dataBase === p.dataBase);
      return { ...p, desde: (ant && ant.desde) || agora };
    });
    if (atual) {
      const { campus: _c, ...semCampus } = dados;
      await this._loteComLog((lote, doc) => lote.update(doc('ativos', a.id), { ...semCampus, atualizadoEm: agora }),
        'Ativo atualizado', a.id, `${dados.campus} · ${dados.codigo} · ${dados.nome}`);
      return a.id;
    }
    const id = this._idNovo('a');
    await this._loteComLog((lote, doc) => lote.set(doc('ativos', id), { ...dados, criadoEm: agora, atualizadoEm: agora, criadoPor: this.user.uid }),
      'Ativo cadastrado', id, `${dados.campus} · ${dados.codigo} · ${dados.nome}`);
    return id;
  }
  async excluirAtivo(id) {
    const a = this._ativos.find(x => x.id === id);
    if (this._ativos.some(x => x.pai === id)) throw new Error('Este ativo tem componentes vinculados — desvincule-os primeiro.');
    await this._loteComLog((lote, doc) => lote.delete(doc('ativos', id)), 'Ativo excluído', id, a ? `${a.campus} · ${a.nome}` : '');
  }

  // --- Verificações (fase 2): agenda e execução dos checklists -------------------
  // Início e conclusão vão em lote com o registro de auditoria; as respostas são
  // gravadas item a item (rascunho contínuo), sem log por item.
  listVerificacoes() { return this.user ? this._verifs : []; }
  async iniciarVerificacao({ ativoId, familia, k, prevista, venceEm = null }) {
    const ativo = this._ativos.find(a => a.id === ativoId);
    if (!ativo) throw new Error('Ativo não encontrado.');
    const modelo = this._modelos.find(m => m.familia === familia && m.vigente);
    if (!modelo) throw new Error('O modelo de verificação não tem versão vigente.');
    const id = idVerificacao(ativoId, familia, k);
    if (this._verifs.some(v => v.id === id)) return id;   // já iniciada por outra pessoa: continua a mesma
    const agora = Date.now();
    await this._loteComLog((lote, doc) => lote.set(doc('verificacoes', id), {
      campus: ativo.campus, ativoId, ativoNome: ativo.nome, ativoCodigo: ativo.codigo || '', classe: ativo.classe, localId: ativo.localId || null,
      familia, modeloId: modelo.id, modeloNome: modelo.nome, k, prevista, venceEm, status: 'andamento', respostas: {}, obsGeral: '',
      iniciadaEm: agora, iniciadaPor: { uid: this.user.uid, nome: this.user.nome || '', role: this.user.role }, atualizadoEm: agora,
    }), 'Verificação iniciada', id, `${ativo.campus} · ${ativo.codigo || ativo.nome} · ${modelo.nome}`);
    return id;
  }
  _verificacaoAberta(id) {
    const v = this._verifs.find(x => x.id === id);
    if (!v) throw new Error('Verificação não encontrada.');
    if (v.status !== 'andamento') throw new Error('Verificação já concluída — não pode mais ser alterada.');
    const modelo = this._modelos.find(m => m.id === v.modeloId);
    if (!modelo) throw new Error('Modelo da verificação não encontrado.');
    return { v, modelo };
  }
  async responderItem(id, itemId, resposta) {
    const { modelo } = this._verificacaoAberta(id);
    const item = modelo.itens.find(i => i.id === itemId);
    if (!item) throw new Error('Item não encontrado no modelo.');
    const fs = this._F;
    await fs.updateDoc(fs.doc(this.db, 'verificacoes', id), {
      [`respostas.${itemId}`]: { ...normalizarResposta(item, resposta), por: this.user.uid, em: Date.now() }, atualizadoEm: Date.now() });
  }
  async concluirVerificacao(id, obsGeral = '') {
    const { v, modelo } = this._verificacaoAberta(id);
    const faltas = faltasVerificacao(modelo, v.respostas);
    if (faltas.length) throw new Error(`Faltam ${faltas.length} ponto(s) para concluir. ${faltas[0]}`);
    const agora = Date.now();
    const resumo = resumoVerificacao(modelo, v.respostas);
    await this._loteComLog((lote, doc) => lote.update(doc('verificacoes', id), {
      status: 'concluida', obsGeral: String(obsGeral || '').trim().slice(0, 1000), resumo, pendencias: naoConformidades(modelo, v.respostas),
      concluidaEm: agora, concluidaPor: { uid: this.user.uid, nome: this.user.nome || '', role: this.user.role }, atualizadoEm: agora,
    }), 'Verificação concluída', id, `${v.campus} · ${v.ativoCodigo || v.ativoNome} · ${resumo.naoConformes} não conformidade(s)`);
  }
  async descartarVerificacao(id) {
    const { v } = this._verificacaoAberta(id);
    const fotos = Object.values(v.respostas || {}).flatMap(r => r.fotos || []);
    await this._loteComLog((lote, doc) => lote.delete(doc('verificacoes', id)), 'Verificação descartada', id, `${v.campus} · ${v.ativoCodigo || v.ativoNome}`);
    for (const f of fotos) await this.removerFotoVerificacao(f.path);
  }
  // Fotos: verificacoes/{campus}/{id}/{arquivo} — as Storage Rules conferem o
  // perfil (ou o vínculo da pessoa externa) e que a verificação está em andamento.
  async uploadFotoVerificacao(id, campus, arquivo, nome = 'foto.jpg') {
    const st = this._St;
    const limpo = String(nome).replace(/[^\w.\-]+/g, '_').slice(-60);
    const path = `verificacoes/${campus}/${id}/${Date.now()}_${limpo}`;
    const ref = st.ref(this.storage, path);
    await st.uploadBytesResumable(ref, arquivo, { contentType: arquivo.type || 'image/jpeg', customMetadata: { uid: this.user.uid } });
    return { path, url: await st.getDownloadURL(ref), nome: limpo };
  }
  async removerFotoVerificacao(path) {
    if (!path) return;
    try { await this._St.deleteObject(this._St.ref(this.storage, path)); }
    catch (e) { console.warn('removerFotoVerificacao', e); }
  }
  // Ciclos encerrados sem execução → registros permanentes "não realizada" (em
  // lotes de 200, cada lote com o seu registro de auditoria).
  async registrarNaoRealizadas() {
    if (!this.user) return 0;
    const perdidos = ciclosPerdidos(this._ativos, this._modelos, this._verifs);
    const agora = Date.now();
    for (let i = 0; i < perdidos.length; i += 200) {
      const bloco = perdidos.slice(i, i + 200);
      await this._loteComLog((lote, doc) => bloco.forEach(c => lote.set(doc('verificacoes', c.id), registroNaoRealizada(c, this.user, agora))),
        'Verificações não realizadas registradas', `${bloco.length} ciclo(s)`, [...new Set(bloco.map(c => c.ativo.campus))].join(', '));
    }
    return perdidos.length;
  }
  async justificarNaoRealizada(id, texto) {
    const v = this._verifs.find(x => x.id === id);
    if (!v || v.status !== 'nao_realizada') throw new Error('Registro de verificação não realizada não encontrado.');
    const justificativa = String(texto || '').trim().slice(0, 600);
    await this._loteComLog((lote, doc) => lote.update(doc('verificacoes', id), {
      justificativa, justificadaPor: { uid: this.user.uid, nome: this.user.nome || '', em: Date.now() }, atualizadoEm: Date.now() }),
      'Verificação não realizada justificada', id, justificativa);
  }
  // --- Ordens de serviço (fase 3) -------------------------------------------------
  // Abertura e transições em lote com o registro de auditoria; comentários e
  // evidências gravam direto (ficam na linha do tempo da própria OS).
  listOrdens() { return this.user ? this._ordens : []; }
  _os(id) {
    const os = this._ordens.find(o => o.id === id);
    if (!os) throw new Error('Ordem de serviço não encontrada.');
    return os;
  }
  async abrirOS(dadosBrutos, origem = null) {
    const dados = normalizarOS(dadosBrutos);
    const erro = validarOS(dados);
    if (erro) throw new Error(erro);
    const fluxo = this._fluxos.find(f => f.tipoOS === dados.tipoOS && f.situacao === 'vigente');
    if (!fluxo) throw new Error('Não há fluxo vigente para este tipo de ordem de serviço. A Chefia da Engenharia define o fluxo em Padrões → Fluxos de OS.');
    const ativo = dados.ativoId ? this._ativos.find(a => a.id === dados.ativoId && a.campus === dados.campus) : null;
    if (dados.ativoId && !ativo) throw new Error('Ativo não encontrado neste campus.');
    let pendencias = null;
    if (origem && origem.tipo === 'verificacao') {
      const v = this._verifs.find(x => x.id === origem.verificacaoId);
      const p = v && (v.pendencias || []).find(x => x.itemId === origem.itemId);
      if (!p || p.situacao !== 'aberta') throw new Error('A não conformidade já foi tratada.');
      pendencias = v.pendencias;
    }
    // O número é o id do documento. Se outra pessoa abriu uma OS no mesmo instante,
    // as rules recusam a regravação e a abertura tenta o número seguinte.
    for (let salto = 0; salto < 5; salto++) {
      const agora = Date.now();
      const id = numeroOS(this._ordens, dados.campus, agora, salto);
      try {
        await this._loteComLog((lote, doc) => {
          lote.set(doc('ordens', id), { numero: id, ...montarOS(dados, fluxo, ativo, this.user, agora, origem) });
          if (pendencias) lote.update(doc('verificacoes', origem.verificacaoId), {
            pendencias: pendencias.map(p => (p.itemId === origem.itemId ? { ...p, situacao: 'os', osId: id } : p)), atualizadoEm: agora });
        }, 'Ordem de serviço aberta', id, `${dados.campus} · ${dados.titulo}`);
        return id;
      } catch (e) { if (e.code !== 'permission-denied' || salto === 4) throw e; }
    }
    return null;
  }
  async _transicaoOS(id, montarPatch, acao, detalhe = '') {
    const os = this._os(id);
    const patch = montarPatch(os);
    await this._loteComLog((lote, doc) => lote.update(doc('ordens', id), patch), acao, id, detalhe);
  }
  async avancarOS(id, opcoes = {}) { const etapa = (etapaAtualOS(this._os(id)) || {}).nome || ''; await this._transicaoOS(id, (os) => avancarOS(os, this.user, opcoes), 'Etapa de OS concluída', etapa); }
  async devolverOS(id, motivo) { await this._transicaoOS(id, (os) => devolverOS(os, this.user, motivo), 'OS devolvida à etapa anterior', motivo); }
  async pausarOS(id, motivo) { await this._transicaoOS(id, (os) => pausarOS(os, this.user, motivo), 'OS pausada', motivo); }
  async retomarOS(id, motivo = '') { await this._transicaoOS(id, (os) => retomarOS(os, this.user, motivo), 'OS retomada', motivo); }
  async cancelarOS(id, motivo) { await this._transicaoOS(id, (os) => cancelarOS(os, this.user, motivo), 'OS cancelada', motivo); }
  async comentarOS(id, texto) {
    const fs = this._F;
    await fs.updateDoc(fs.doc(this.db, 'ordens', id), comentarOS(this._os(id), this.user, texto));
  }
  async assumirConsultoriaOS(id) {
    const pid = (this.profissionalDoUsuario() || {}).id || null;
    await this._transicaoOS(id, (os) => assumirConsultoria(os, this.user, pid), 'Consultoria de OS assumida');
  }
  // Evidências: ordens/{campus}/{id}/{arquivo} (imagem ou PDF) — as Storage Rules
  // conferem o perfil/vínculo e que a ordem está aberta.
  async anexarEvidenciaOS(id, arquivo, nome = 'arquivo') {
    const os = this._os(id);
    const st = this._St; const fs = this._F;
    const limpo = String(nome).replace(/[^\w.\-]+/g, '_').slice(-60);
    const path = `ordens/${os.campus}/${id}/${Date.now()}_${limpo}`;
    const ref = st.ref(this.storage, path);
    await st.uploadBytesResumable(ref, arquivo, { contentType: arquivo.type || 'application/octet-stream', customMetadata: { uid: this.user.uid } });
    const etapa = etapaAtualOS(os);
    const ev = { path, url: await st.getDownloadURL(ref), nome: limpo, tipo: arquivo.type || '', etapaId: etapa ? etapa.id : '', etapaNome: etapa ? etapa.nome : '',
      por: this.user.nome || '', porUid: this.user.uid, ts: Date.now() };
    await fs.updateDoc(fs.doc(this.db, 'ordens', id), { evidencias: [...(this._os(id).evidencias || []), ev], atualizadoEm: Date.now() });
    return ev;
  }
  async removerEvidenciaOS(id, path) {
    const os = this._os(id);
    const fs = this._F;
    await fs.updateDoc(fs.doc(this.db, 'ordens', id), { evidencias: (os.evidencias || []).filter(e => e.path !== path), atualizadoEm: Date.now() });
    try { await this._St.deleteObject(this._St.ref(this.storage, path)); } catch (e) { console.warn('removerEvidenciaOS', e); }
  }
  // Não conformidade que não vira OS: o gestor (ou a Chefia) dispensa, com motivo.
  async dispensarPendencia(verificacaoId, itemId, motivo) {
    const v = this._verifs.find(x => x.id === verificacaoId);
    const p = v && (v.pendencias || []).find(x => x.itemId === itemId);
    if (!p || p.situacao !== 'aberta') throw new Error('A não conformidade já foi tratada.');
    const m = String(motivo || '').trim().slice(0, 600);
    if (!m) throw new Error('Informe o motivo da dispensa.');
    const agora = Date.now();
    await this._loteComLog((lote, doc) => lote.update(doc('verificacoes', verificacaoId), {
      pendencias: v.pendencias.map(x => (x.itemId === itemId ? { ...x, situacao: 'dispensada', motivo: m, por: { uid: this.user.uid, nome: this.user.nome || '', em: agora } } : x)), atualizadoEm: agora }),
      'Não conformidade dispensada', verificacaoId, `${p.texto} — ${m}`);
  }

  // --- Empresas (id = CNPJ) -------------------------------------------------------------
  listEmpresas() { return this.user ? this._empresas : []; }
  async salvarEmpresa(e, campus) {
    const dados = normalizarEmpresa(e);
    const agora = Date.now();
    const atual = this._empresas.find(x => x.id === dados.cnpj);
    if (!atual) {
      await this._loteComLog((lote, doc) => lote.set(doc('empresas', dados.cnpj), { ...dados, campi: campus ? [campus] : [], criadoEm: agora, atualizadoEm: agora }),
        'Empresa de manutenção cadastrada', dados.cnpj, `${dados.nome}${campus ? ' · ' + campus : ''}`);
      return dados.cnpj;
    }
    const jaVinculada = !campus || (atual.campi || []).includes(campus);
    // Empresa de outro campus: o gestor só acrescenta o SEU campus (os demais dados ficam como estão).
    const patch = jaVinculada ? { nome: dados.nome, contrato: dados.contrato, atualizadoEm: agora }
      : { campi: [...(atual.campi || []), campus], atualizadoEm: agora };
    await this._loteComLog((lote, doc) => lote.update(doc('empresas', dados.cnpj), patch),
      jaVinculada ? 'Empresa de manutenção atualizada' : 'Empresa vinculada ao campus', dados.cnpj, `${atual.nome}${campus ? ' · ' + campus : ''}`);
    return dados.cnpj;
  }
  async desvincularEmpresa(cnpj, campus) {
    const atual = this._empresas.find(x => x.id === cnpj);
    if (!atual) throw new Error('Empresa não encontrada.');
    await this._loteComLog((lote, doc) => lote.update(doc('empresas', cnpj), { campi: (atual.campi || []).filter(c => c !== campus), atualizadoEm: Date.now() }),
      'Empresa desvinculada do campus', cnpj, `${atual.nome} · ${campus}`);
  }

  // --- Equipes: vínculo pessoa externa × campus ---------------------------------------------
  listEquipe() { return this.user ? this._equipes : []; }
  async adicionarPessoa({ campus, empresaId, nome, email, role, senha }) {
    const fs = this._F;
    const agora = Date.now();
    email = String(email || '').trim().toLowerCase();
    if (!PAPEIS_EXTERNOS.includes(role)) throw new Error('Perfil inválido.');
    if (this._equipes.some(v => v.campus === campus && (v.email || '').toLowerCase() === email))
      throw new Error('Esta pessoa já tem acesso a este campus.');
    // Já atende outro campus? (o gestor lê os perfis EXTERNOS — rules)
    const snap = await fs.getDocs(fs.query(fs.collection(this.db, 'usuarios'), fs.where('email', '==', email), fs.where('role', 'in', PAPEIS_EXTERNOS)));
    const perfil = snap.docs[0] ? { uid: snap.docs[0].id, ...snap.docs[0].data() } : null;
    let uid = perfil ? perfil.uid : null;
    if (perfil) {
      if (perfil.role !== role) throw new Error(`Esta pessoa já está cadastrada como “${roleNome(perfil.role)}”. Use o mesmo perfil.`);
      if (perfil.ativo === false) throw new Error('A conta desta pessoa está desativada. Procure a Seção de Engenharia.');
    } else {
      if (!senha || senha.length < 6) throw new Error('Defina uma senha inicial com ao menos 6 caracteres.');
      if (!apiLigada()) throw new Error('A criação de credenciais exige a camada de API (Azure).');
      uid = (await api.criarCredencial(email, senha, true)).uid;
    }
    const nomeFinal = perfil ? (perfil.nome || nome) : nome;
    try {
      await this._loteComLog((lote, doc) => {
        if (!perfil) lote.set(doc('usuarios', uid), { nome: nomeFinal, email, role, ativo: true });
        lote.set(doc('equipes', `${campus}_${uid}`), { campus, uid, nome: nomeFinal, email, role, empresaId, ativo: true, criadoEm: agora, criadoPor: this.user.uid });
      }, 'Pessoa de empresa vinculada ao campus', email, `${campus} · ${role} · empresa ${empresaId}`);
    } catch (e) {
      if (!perfil && e && e.code === 'permission-denied')
        throw new Error('Este e-mail já pertence a um usuário do Portal com outro perfil. Procure a Seção de Engenharia.');
      throw e;
    }
    return { uid, jaExistia: !!perfil };
  }
  async removerVinculo(campus, uid) {
    const v = this._equipes.find(x => x.campus === campus && x.uid === uid);
    await this._loteComLog((lote, doc) => lote.delete(doc('equipes', `${campus}_${uid}`)),
      'Vínculo de pessoa de empresa removido', v ? v.email : uid, campus);
  }

  listUsuarios() { return this._usuarios; }
  // Criação/edição de usuários direto pela interface (sem console do Firebase).
  // A credencial é criada num app secundário para não derrubar a sessão do admin.
  // Salvaguarda: sempre ao menos um administrador ativo (ver também as rules).
  async salvarUsuario(u) {
    const fs = this._F;
    let uid = u.uid;
    const existente = uid ? this._usuarios.find(x => x.uid === uid) : null;
    if (!uid) {
      if (this._usuarios.some(x => (x.email || '').toLowerCase() === u.email.toLowerCase()))
        throw new Error('Já existe usuário com este e-mail.');
    }
    // Matrícula = identificador principal (SUAP): única entre os usuários.
    if (u.matricula && this._usuarios.some(x => x.uid !== uid && x.matricula === u.matricula))
      throw new Error('Já existe usuário com esta matrícula.');
    if (!uid) {
      uid = await this._criarCredencial(u.email, u.senha);
    }
    if (existente && existente.role === 'admin') {
      const perdeAdmin = (u.role && u.role !== 'admin') || u.ativo === false;
      if (perdeAdmin) {
        if (existente.uid === this.user?.uid)
          throw new Error('Um administrador não pode revogar o próprio perfil — somente outro administrador pode fazê-lo.');
        const outros = this._usuarios.filter(x => x.uid !== uid && x.role === 'admin' && x.ativo !== false);
        if (!outros.length) throw new Error('Deve haver sempre ao menos um administrador ativo.');
      }
    }
    const { uid: _u, senha: _s, ...rest } = u;
    await fs.setDoc(fs.doc(this.db, 'usuarios', uid), rest, { merge: true });
    // Claims (Storage): sincroniza o token do usuário afetado (best-effort).
    if (apiLigada()) { try { await api.claimsSync(uid); } catch (e) { console.warn('claimsSync', e); } }
    await this._log(existente ? 'Usuário atualizado' : 'Usuário criado', u.email || uid, `perfil: ${u.role}${u.ativo === false ? ' (desativado)' : ''}`);
  }

  // v1.31 (#2): o cadastro público de contas foi DESATIVADO no Firebase Auth —
  // a credencial é criada pela API (service account; somente administradores).
  async _criarCredencial(email, senha) {
    if (!senha || senha.length < 6) throw new Error('Defina uma senha inicial com ao menos 6 caracteres.');
    if (!apiLigada()) throw new Error('A criação de credenciais exige a camada de API (Azure).');
    const r = await api.criarCredencial(email.trim(), senha);
    return r.uid;
  }

  getParams() {
    // Mescla com os defaults: parâmetros novos ganham valor padrão mesmo em
    // docs de produção antigos (ex.: limites de referência). A Agenda interna
    // vem de config/agenda (v1.31) e é exposta no mesmo formato de antes.
    const p = { ...PARAMS_DEFAULT, ...(this._params || {}) };
    if (this._agenda) p.eventosAgenda = this._agenda;
    return p;
  }
  async setParams(p) {
    const { eventosAgenda, ...resto } = p || {};
    const fs = this._F;
    if (eventosAgenda !== undefined) {
      await fs.setDoc(fs.doc(this.db, 'config', 'agenda'), { eventos: eventosAgenda, atualizadoEm: Date.now() }, { merge: true });
      await this._log('Agenda atualizada', 'config/agenda', `${eventosAgenda.length} evento(s)`);
    }
    if (!Object.keys(resto).length) return;
    if (apiLigada()) return api.setParams(resto);
    await fs.setDoc(fs.doc(this.db, 'config', 'params'), resto, { merge: true });
    await this._log('Parâmetros alterados', 'config', JSON.stringify(resto));
  }
}
