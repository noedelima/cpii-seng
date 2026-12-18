// =============================================================================
// SENG Demandas — Camada de dados
// Dois provedores intercambiáveis:
//   • DemoProvider     → localStorage com dados fictícios (modo demonstração)
//   • FirebaseProvider → Firebase Auth + Firestore (produção)  [firebase-provider.js]
// A aplicação consome apenas a API do `store`, indiferente ao provedor.
// Toda modificação gera entrada no LOG DE AUDITORIA (visível só ao administrador).
// =============================================================================
import { PARAMS_DEFAULT, CATEGORIAS_CHAMADO, STATUS_CHAMADO_ABERTO, slaChamado } from './config.js';
import { calcularTransparencia } from './calc.js';
import { FIREBASE_CONFIG } from './firebase-config.js';
import { seedDemo } from './seed.js';
import { seedManut } from './manut-seed.js';
import { normalizarModelo, normalizarAtivo, normalizarEmpresa, campiVisiveis, PAPEIS_EXTERNOS, podeGerirCampus,
  idVerificacao, normalizarResposta, faltasVerificacao, resumoVerificacao, naoConformidades, podeExecutarVerificacao, ciclosPerdidos, registroNaoRealizada,
  normalizarOS, validarOS, montarOS, numeroOS, etapaAtualOS, avancarOS, devolverOS, pausarOS, retomarOS, cancelarOS, comentarOS,
  podeAbrirOS, podeConduzirOS, podePausarOS, podeCancelarOS, podeParticiparOS,
  podeManterPadrao, podeEditarModelos, assumirConsultoria, DISCIPLINAS, definirFonteCampiLiberados, campusLiberado,
  normalizarClasse, validarClasse, normalizarFluxo, validarFluxo, normalizarLocal, validarLocal, validarAtivo, proximoCodigo } from './manut.js';

const LS_KEY = 'seng-demandas-demo-v1';
const LS_SESSION = 'seng-demandas-sessao-v1';
const LOG_MAX = 3000;

// ---------------------------------------------------------------------------
// Provedor DEMO (localStorage)
// ---------------------------------------------------------------------------
class DemoProvider {
  constructor() {
    this.mode = 'demo';
    this.user = null;
    this._subs = new Set();
    this._load();
    const sess = sessionStorage.getItem(LS_SESSION);
    if (sess) {
      const u = this.db.usuarios.find(x => x.uid === sess);
      if (u && u.ativo !== false) this.user = this._pub(u);
    }
  }
  _load() {
    try { this.db = JSON.parse(localStorage.getItem(LS_KEY)) || null; } catch { this.db = null; }
    if (!this.db || this.db._v !== 3) { this.db = seedDemo(); this._save(); }
    this.db.logs = this.db.logs || [];
    this.db.notificacoes = this.db.notificacoes || []; // inbox pessoal (não destrutivo)
    // v2.0 (ADR-004): entrada única — converte a base demo antiga (demandas +
    // chamados separados) em /entradas, com as vistas derivadas como na produção.
    if (!Array.isArray(this.db.entradas)) {
      this.db.entradas = [
        ...(this.db.demandas || []).map(d => ({ ...d, trilha: 'demanda' })),
        ...(this.db.chamados || []).map(({ status, demandaId, ...c }) => ({ ...c, trilha: 'chamado', statusChamado: status })),
      ];
      delete this.db.demandas; delete this.db.chamados;
      this._save();
    }
    // v3.0 (ADR-005): módulo de Manutenção — dados fictícios na primeira carga.
    if (!this.db.manut || !this.db.manut.classes) {   // rev.1: classes, locais e fluxos
      const m = seedManut();
      this.db.manut = { classes: m.classes, modelos: m.modelos, fluxos: m.fluxos, locais: m.locais, ativos: m.ativos, empresas: m.empresas, equipes: m.equipes };
      m.usuarios.forEach(u => { if (!this.db.usuarios.some(x => x.uid === u.uid)) this.db.usuarios.push(u); });
      this._save();
    }
    if (!this.db.manut.verificacoes) this.db.manut.verificacoes = [];   // fase 2
    if (!this.db.manut.ordens) this.db.manut.ordens = [];               // fase 3
    // fase 5: implantação gradual — no modo demonstração, três campi já vêm habilitados
    if (!this.db.params || !Array.isArray(this.db.params.manutCampi)) this.db.params = { ...(this.db.params || {}), manutCampi: ['CSCII', 'CTII', 'TST'] };
    definirFonteCampiLiberados(() => this.getParams().manutCampi);
    // fase 4: a engenheira de demonstração é destacada para os padrões de todas as disciplinas
    { const eng = this.db.usuarios.find(u => u.uid === 'u-eng'); if (eng && !Array.isArray(eng.padroes)) eng.padroes = [...DISCIPLINAS]; }
  }
  _entrada(id) { return this.db.entradas.find(e => e.id === id) || null; }
  static vistaDemanda(e) { return { ...e, chamadoOrigem: e.statusChamado ? e.id : undefined }; }
  static vistaChamado(e) {
    return { ...e, status: e.statusChamado, statusDemanda: e.status ?? null, demandaId: e.trilha === 'demanda' ? e.id : null };
  }
  _save() { localStorage.setItem(LS_KEY, JSON.stringify(this.db)); this._emit(); }
  _emit() { this._subs.forEach(cb => { try { cb(); } catch (e) { console.error(e); } }); }
  subscribe(cb) { this._subs.add(cb); return () => this._subs.delete(cb); }
  _pub(u) { const { senha, ...rest } = u; return rest; }

  // --- Log de auditoria (toda modificação: o quê, quando, quem) -------------
  _log(acao, alvo, detalhes = '') {
    this.db.logs.push({
      ts: Date.now(),
      uid: this.user?.uid || 'anon',
      nome: this.user?.nome || 'Sistema',
      email: this.user?.email || '',
      acao, alvo, detalhes,
    });
    if (this.db.logs.length > LOG_MAX) this.db.logs = this.db.logs.slice(-LOG_MAX);
  }
  listLogs() { return this.user?.role === 'admin' ? this.db.logs : []; }

  // --- Autenticação (somente demo: senhas locais, não usar em produção) ---
  async login(email, senha) {
    await new Promise(r => setTimeout(r, 250)); // simula latência
    const u = this.db.usuarios.find(x => x.email.toLowerCase() === email.trim().toLowerCase());
    if (!u || u.senha !== senha) throw new Error('E-mail ou senha incorretos.');
    if (u.ativo === false) throw new Error('Usuário desativado.');
    this.user = this._pub(u);
    sessionStorage.setItem(LS_SESSION, u.uid);
    this._emit();
    return this.user;
  }
  async logout() { this.user = null; sessionStorage.removeItem(LS_SESSION); this._emit(); }

  async trocarSenha(senhaAtual, novaSenha) {
    if (!this.user) throw new Error('Sessão expirada — entre novamente.');
    if (!novaSenha || novaSenha.length < 6) throw new Error('A nova senha deve ter ao menos 6 caracteres.');
    const u = this.db.usuarios.find(x => x.uid === this.user.uid);
    if (!u || u.senha !== senhaAtual) throw new Error('Senha atual incorreta.');
    u.senha = novaSenha;
    this._log('Senha alterada', u.email);
    this._save();
  }

  // Profissional vinculado ao usuário pelo e-mail de login
  profissionalDoUsuario(user = this.user) {
    if (!user?.email) return null;
    const e = user.email.toLowerCase();
    return this.db.profissionais.find(p => (p.email || '').toLowerCase() === e) || null;
  }

  // --- Demandas (vista da entrada única) ---
  listDemandas() { return this.db.entradas.filter(e => e.status != null).map(DemoProvider.vistaDemanda); }
  getDemanda(id) {
    const e = this.db.entradas.find(x => x.status != null && (x.id === id || x.refs?.demanda === id));
    return e ? DemoProvider.vistaDemanda(e) : null;
  }
  // --- Chamados (vista da entrada única) ---
  listChamados() {
    if (!this.user) return [];
    const r = this.user.role;
    const todos = this.db.entradas.filter(e => e.statusChamado != null).map(DemoProvider.vistaChamado);
    if (['engenharia', 'estagiario', 'administrativo', 'chefe', 'codir', 'admin'].includes(r)) return todos;
    if (r === 'campus') {
      const campi = (Array.isArray(this.user.campi) && this.user.campi.length) ? this.user.campi : (this.user.campus ? [this.user.campus] : []);
      return todos.filter(c => campi.includes(c.campus));
    }
    return [];
  }
  getChamado(id) {
    const e = this.db.entradas.find(x => x.statusChamado != null && (x.id === id || x.refs?.chamado === id));
    return e ? DemoProvider.vistaChamado(e) : null;
  }
  async resolverAlias(antigo) {
    const e = this.db.entradas.find(x => x.refs?.chamado === antigo || x.refs?.demanda === antigo);
    return e ? e.id : null;
  }
  async criarChamado(c) {
    const ano = new Date().getFullYear();
    const seq = Math.max(0, ...this.db.entradas.filter(x => x.ano === ano && x.campus === c.campus).map(x => x.seq || 0)) + 1;
    const id = `${ano}${c.campus}${String(seq).padStart(3, '0')}`;
    const cat = CATEGORIAS_CHAMADO.find(k => k.id === c.categoria);
    const now = Date.now();
    const { status: _s, ...dados } = c;
    this.db.entradas.push({ ...dados, id, ano, seq, trilha: 'chamado', statusChamado: 'aberto', aberturaEm: now, atualizadoEm: now,
      prazoLimite: now + (cat ? cat.slaDias : 15) * 86400000, historico: c.historico || [this._ev('Chamado aberto')] });
    this._log('Chamado aberto', id, c.assunto || '');
    this._save(); return id;
  }
  async atualizarChamado(id, patch, evento) {
    const e = this._entrada(id); if (!e || e.statusChamado == null) throw new Error('Chamado não encontrado.');
    const p = { ...patch }; delete p.demandaId;
    if ('status' in p) { p.statusChamado = p.status; delete p.status; }
    Object.assign(e, p, { atualizadoEm: Date.now() });
    if (evento) (e.historico = e.historico || []).push(this._ev(evento));
    this._log('Chamado atualizado', id, evento || Object.keys(patch).join(', '));
    this._save();
  }
  // Demo: anexo como data URL (limitado, pois vai para o localStorage).
  async uploadAnexoChamado(chamadoId, campus, file) {
    if ((file.size || 0) > 1.5 * 1024 * 1024)
      throw new Error('No modo demonstração, anexos são limitados a ~1,5 MB.');
    const url = await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result); fr.onerror = () => reject(new Error('Falha ao ler o arquivo.'));
      fr.readAsDataURL(file);
    });
    return { nome: file.name, path: `demo/${chamadoId}/${Date.now()}`, url, tipo: file.type || '', tamanho: file.size || 0, ts: Date.now(), por: this.user?.nome || 'Demo' };
  }
  // Miniatura no modo demonstração: dataURL local (blob pequeno).
  async uploadThumbChamado(chamadoId, campus, blob) {
    const url = await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result); fr.onerror = () => reject(new Error('Falha ao gerar miniatura.'));
      fr.readAsDataURL(blob);
    });
    return { path: `demo/${chamadoId}/thumb_${Date.now()}`, url };
  }
  async removerAnexoChamado() { /* demo: nada a remover no storage */ }
  async uploadAnexoDemanda(demandaId, campus, file, onProgress) {
    return this.uploadAnexoChamado(demandaId, campus, file, onProgress);
  }
  async uploadThumbDemanda(demandaId, campus, blob) {
    return this.uploadThumbChamado(demandaId, campus, blob);
  }
  // v2.0: demanda nasce da escalada de um chamado (mesmo registro).
  async criarDemanda() { throw new Error('Demandas nascem da escalada de um chamado.'); }
  async escalarChamado(id, classificacao, parecer = '') {
    const e = this._entrada(id); if (!e || e.trilha !== 'chamado') throw new Error('Chamado não encontrado.');
    if (!['triagem', 'atendimento', 'resolvido'].includes(e.statusChamado))
      throw new Error('Só é possível escalar chamados em triagem, em atendimento ou resolvidos.');
    const reescalada = e.status === 'devolvido';
    Object.assign(e, classificacao, { trilha: 'demanda', statusChamado: 'obra', desfecho: 'obra', status: 'recebido',
      codirAprovado: false, ajuste: null, fase: null, atualizadoEm: Date.now() });
    if (!e.criadoEm) e.criadoEm = Date.now();
    if (parecer) e.resolucao = { texto: parecer };
    (e.historico = e.historico || []).push(this._ev(reescalada ? 'Reescalado para demanda — nova deliberação' : 'Escalado para demanda (fila de Obras)'));
    this._log(reescalada ? 'Chamado reescalado' : 'Chamado escalado', id, classificacao.objeto || '');
    this._save(); return { id, reescalada };
  }
  async converterEmChamado(id, { motivo, categoria, slaDias = 15 }) {
    const e = this._entrada(id); if (!e || e.trilha !== 'demanda' || e.statusChamado) throw new Error('Só demandas cadastradas direto podem ser convertidas.');
    if (!['chefe', 'admin'].includes(this.user?.role)) throw new Error('Conversão restrita à Chefia.');
    const now = Date.now(); const sol = e.solicitante || {};
    Object.assign(e, { trilha: 'chamado', statusChamado: 'triagem', statusAnterior: e.status, status: 'devolvido', desfecho: null,
      assunto: String(e.objeto || 'Solicitação').slice(0, 140), categoria, urgencia: e.emergencial ? 'emergencial' : 'media',
      autor: { nome: sol.nome || this.user?.nome || '', email: sol.email || '', uid: '' }, aberturaEm: now,
      prazoLimite: now + slaDias * 86400000,
      devolucao: { tipo: 'conversao', motivo, por: this.user?.nome || '', papel: this.user?.role || '', em: now }, atualizadoEm: now });
    (e.historico = e.historico || []).push(this._ev(`Convertida em chamado (triagem) — ${motivo}`));
    this._log('Demanda convertida em chamado', id, motivo);
    this._save();
  }
  async devolverDemanda(id, motivo) {
    const e = this._entrada(id); if (!e || e.trilha !== 'demanda' || !e.statusChamado) throw new Error('Só demandas originadas de chamado podem ser devolvidas.');
    const ok = (['chefe', 'admin'].includes(this.user?.role)
        && (['recebido', 'analise', 'diligencia', 'codir', 'fila', 'suspenso'].includes(e.status)
          || (e.status === 'atendimento' && [null, undefined, 'planejamento'].includes(e.fase))))
      || (this.user?.role === 'codir' && ['codir', 'fila'].includes(e.status));
    if (!ok) throw new Error('Devolução não permitida nesta etapa ou para este perfil.');
    Object.assign(e, { trilha: 'chamado', statusChamado: 'triagem', statusAnterior: e.status, status: 'devolvido', desfecho: null,
      devolucao: { motivo, por: this.user?.nome || '', papel: this.user?.role || '', em: Date.now() }, atualizadoEm: Date.now() });
    (e.historico = e.historico || []).push(this._ev(`Devolvida ao chamado — ${motivo}`));
    this._log('Demanda devolvida ao chamado', id, motivo);
    this._save();
  }
  async atualizarDemanda(id, patch, evento) {
    const d = this._entrada(id); if (!d || d.status == null) throw new Error('Demanda não encontrada.');
    Object.assign(d, patch, { atualizadoEm: Date.now() });
    if (evento) (d.historico = d.historico || []).push(this._ev(evento));
    this._log('Demanda atualizada', id, evento || Object.keys(patch).join(', '));
    this._save();
  }
  async excluirDemanda(id) {
    const d = this._entrada(id);
    if (d && ['atendimento', 'concluido'].includes(d.status))
      throw new Error('Demandas em atendimento ou concluídas não podem ser excluídas.');
    this.db.entradas = this.db.entradas.filter(x => x.id !== id);
    delete this.db.internas[id];
    this._log('Demanda excluída', id, d?.objeto || '');
    this._save();
  }
  // Arquivo morto: exclusão recuperável (soft-delete) por 30 dias.
  async arquivarDemanda(id) {
    const d = this._entrada(id); if (!d || d.status == null) throw new Error('Demanda não encontrada.');
    if (['atendimento', 'concluido'].includes(d.status))
      throw new Error('Demandas em atendimento ou concluídas não podem ser excluídas.');
    if (d.statusChamado) throw new Error('Esta demanda veio de um chamado: devolva-a ao chamado em vez de excluir.');
    Object.assign(d, { statusAnterior: d.status, status: 'excluido', excluidoEm: Date.now(), atualizadoEm: Date.now() });
    (d.historico = d.historico || []).push(this._ev('Demanda enviada ao arquivo morto (excluída)'));
    this._log('Demanda arquivada (excluída)', id, d.objeto || '');
    this._save();
  }
  async resgatarDemanda(id) {
    const d = this._entrada(id); if (!d || d.status == null) throw new Error('Demanda não encontrada.');
    Object.assign(d, { status: d.statusAnterior || 'recebido', atualizadoEm: Date.now() });
    delete d.statusAnterior; delete d.excluidoEm; delete d.expurgarEm;
    (d.historico = d.historico || []).push(this._ev('Demanda resgatada do arquivo morto'));
    this._log('Demanda resgatada', id, d.objeto || '');
    this._save();
  }
  async purgarExcluidos(dias = 30) {
    const limite = Date.now() - dias * 86400000;
    const expirados = this.db.entradas.filter(d => d.status === 'excluido' && (d.excluidoEm || 0) < limite);
    if (!expirados.length) return 0;
    const ids = new Set(expirados.map(d => d.id));
    expirados.forEach(d => { delete this.db.internas[d.id]; this._log('Demanda removida definitivamente (arquivo morto expirado)', d.id, d.objeto || ''); });
    this.db.entradas = this.db.entradas.filter(d => !ids.has(d.id));
    this._save();
    return expirados.length;
  }
  _ev(texto) { return { ts: Date.now(), user: this.user ? this.user.nome : 'Sistema', acao: texto }; }

  // --- Dados internos (alocação) — como nas rules: só perfis internos leem ---
  getInternas() {
    return ['engenharia', 'estagiario', 'administrativo', 'chefe', 'codir', 'admin'].includes(this.user?.role) ? this.db.internas : {};
  }
  async setInterna(id, patch) {
    this.db.internas[id] = { ...(this.db.internas[id] || {}), ...patch };
    this._log('Alocação atualizada', id, Object.keys(patch).join(', '));
    this._save();
  }

  // --- Notificações (inbox pessoal) ---------------------------------------
  // Diretório de roteamento (sem nomes): uid, papel, ativo, e — para quem é
  // profissional ativo — id do profissional (pid) e disciplina (disc).
  getDiretorio() {
    const porEmail = {};
    (this.db.profissionais || []).forEach(p => { if (p.email) porEmail[p.email.toLowerCase()] = p; });
    return (this.db.usuarios || []).map(u => {
      const p = porEmail[(u.email || '').toLowerCase()];
      const profAtivo = p && p.ativo !== false;
      const campi = Array.isArray(u.campi) && u.campi.length ? u.campi : (u.campus ? [u.campus] : []);
      return { uid: u.uid, role: u.role, ativo: u.ativo !== false, pid: profAtivo ? p.id : null, disc: profAtivo ? p.area : null, campi };
    });
  }
  listNotificacoes() {
    if (!this.user) return [];
    return (this.db.notificacoes || []).filter(n => n.para === this.user.uid).sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0));
  }
  async criarNotificacoes(itens) {
    if (!this.user || !Array.isArray(itens) || !itens.length) return;
    const base = Date.now();
    itens.forEach((it, i) => this.db.notificacoes.push({
      id: 'n' + base.toString(36) + i.toString(36) + Math.random().toString(36).slice(2, 6),
      para: it.para, de: this.user.uid, deNome: this.user.nome || '',
      tipo: it.tipo, demandaId: it.demandaId, objeto: it.objeto || '', texto: it.texto || '',
      link: it.link || '', criadoEm: base, lida: false,
    }));
    if (this.db.notificacoes.length > 5000) this.db.notificacoes = this.db.notificacoes.slice(-5000);
    this._save();
  }
  // v3.1: preferência de e-mail (no modo demonstração nada é enviado).
  async getPrefsEmail() {
    return { emailNotif: ((this.db.prefs || {})[this.user?.uid] || {}).emailNotif !== false };
  }
  async setPrefsEmail(emailNotif) {
    if (!this.user) return;
    this.db.prefs = { ...(this.db.prefs || {}), [this.user.uid]: { emailNotif: !!emailNotif, atualizadoEm: Date.now() } };
    this._save();
  }
  async marcarNotificacaoLida(id) {
    const n = (this.db.notificacoes || []).find(x => x.id === id && x.para === this.user?.uid);
    if (n && !n.lida) { n.lida = true; this._save(); }
  }
  async marcarLidasDoRegistro(registroId) {
    let mud = false;
    (this.db.notificacoes || []).forEach(n => { if (n.para === this.user?.uid && !n.lida && n.demandaId === registroId) { n.lida = true; mud = true; } });
    if (mud) this._save();
  }
  async marcarTodasLidas() {
    let mud = false;
    (this.db.notificacoes || []).forEach(n => { if (n.para === this.user?.uid && !n.lida) { n.lida = true; mud = true; } });
    if (mud) this._save();
  }
  // Limpeza automática do próprio inbox: remove avisos JÁ LIDOS com mais de `dias`
  // (não lidos são preservados) e mantém no máximo 300 mais recentes.
  async purgarNotificacoes(dias = 30) {
    if (!this.user) return 0;
    const meu = this.user.uid;
    const limite = Date.now() - dias * 86400000;
    const antes = this.db.notificacoes.length;
    const outras = this.db.notificacoes.filter(n => n.para !== meu);
    let minhas = this.db.notificacoes.filter(n => n.para === meu)
      .filter(n => !(n.lida && (n.criadoEm || 0) < limite))
      .sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0));
    if (minhas.length > 300) minhas = minhas.slice(0, 300);
    this.db.notificacoes = [...outras, ...minhas];
    const rem = antes - this.db.notificacoes.length;
    if (rem) this._save();
    return rem;
  }

  // --- Meu espaço (v1.20): foto de perfil e autoatendimento (modo demonstração) ---
  async uploadFotoPerfil(blob) {
    return new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
  }
  async removerFotoPerfil() { /* demo: nada a remover no storage */ }
  async atualizarMeuProfissional(patch, evento) {
    const prof = this.profissionalDoUsuario(this.user);
    if (!prof) throw new Error('Nenhum profissional vinculado ao seu e-mail.');
    const i = this.db.profissionais.findIndex(x => x.id === prof.id);
    this.db.profissionais[i] = { ...this.db.profissionais[i], ...patch };
    this._log(evento || 'Perfil do profissional atualizado', prof.nome, Object.keys(patch).join(', '));
    this._save();
  }

  // --- Tarefas da seção (v1.22 — modo demonstração) ---
  listTarefas() { return this.user ? (this.db.tarefas || []) : []; }
  async criarTarefa(t) {
    const id = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    this.db.tarefas = [...(this.db.tarefas || []), { ...t, id, criadoEm: Date.now(), atualizadoEm: Date.now() }];
    this._log('Tarefa criada', t.titulo); this._save(); return id;
  }
  async atualizarTarefa(id, patch, evento) {
    this.db.tarefas = (this.db.tarefas || []).map(t => t.id === id ? { ...t, ...patch, atualizadoEm: Date.now() } : t);
    this._log(evento || 'Tarefa atualizada', id); this._save();
  }

  // --- Profissionais ---
  listProfissionais() { return this.user ? this.db.profissionais : []; }
  getTransparencia() {
    const ch = this.db.entradas.filter(e => e.statusChamado != null).map(DemoProvider.vistaChamado);
    return calcularTransparencia(ch, slaChamado, STATUS_CHAMADO_ABERTO);
  }
  async salvarProfissional(p) {
    if (p.email && this.db.profissionais.some(x => x.id !== p.id && (x.email || '').toLowerCase() === p.email.toLowerCase()))
      throw new Error('Já existe profissional com este e-mail.');
    let acao;
    if (p.id) {
      const i = this.db.profissionais.findIndex(x => x.id === p.id);
      if (i >= 0) this.db.profissionais[i] = { ...this.db.profissionais[i], ...p };
      acao = 'Profissional atualizado';
    } else {
      p.id = 'p' + Math.random().toString(36).slice(2, 9);
      this.db.profissionais.push(p);
      acao = 'Profissional criado';
    }
    this._log(acao, p.nome, p.email || '');
    this._save(); return p.id;
  }

  // --- Usuários — leitura para admin/chefe (vínculo de profissionais);
  //     gestão (escrita) apenas pelo admin. Salvaguarda: sempre ≥1 admin. ------
  listUsuarios() { return ['admin', 'chefe'].includes(this.user?.role) ? this.db.usuarios.map(u => this._pub(u)) : []; }
  async salvarUsuario(u) {
    if (!['admin', 'chefe'].includes(this.user?.role)) throw new Error('Apenas administradores e a Chefia gerenciam usuários.');
    if (this.user.role === 'chefe') {
      const alvo = u.uid ? this.db.usuarios.find(x => x.uid === u.uid) : null;
      if (u.role === 'admin' || alvo?.role === 'admin') throw new Error('Contas de administrador são geridas por um administrador.');
      if (alvo && alvo.uid === this.user.uid && (u.role !== alvo.role || (u.ativo ?? true) !== (alvo.ativo ?? true))) throw new Error('Seu próprio perfil só pode ser alterado por um administrador.');
    }
    const i = this.db.usuarios.findIndex(x => x.uid === u.uid);
    const existente = i >= 0 ? this.db.usuarios[i] : null;
    if (u.email && this.db.usuarios.some(x => x.uid !== u.uid && x.email.toLowerCase() === u.email.toLowerCase()))
      throw new Error('Já existe usuário com este e-mail.');
    if (u.matricula && this.db.usuarios.some(x => x.uid !== u.uid && x.matricula === u.matricula))
      throw new Error('Já existe usuário com esta matrícula.');
    if (existente && existente.role === 'admin') {
      const perdeAdmin = (u.role && u.role !== 'admin') || u.ativo === false;
      if (perdeAdmin) {
        if (existente.uid === this.user.uid)
          throw new Error('Um administrador não pode revogar o próprio perfil — somente outro administrador pode fazê-lo.');
        const outrosAdmins = this.db.usuarios.filter(x => x.uid !== existente.uid && x.role === 'admin' && x.ativo !== false);
        if (!outrosAdmins.length)
          throw new Error('Deve haver sempre ao menos um administrador ativo.');
      }
    }
    if (existente) {
      this.db.usuarios[i] = { ...existente, ...u };
      this._log('Usuário atualizado', u.email || existente.email, `perfil: ${u.role || existente.role}${u.ativo === false ? ' (desativado)' : ''}`);
    } else {
      this.db.usuarios.push({ ...u, uid: 'u' + Math.random().toString(36).slice(2, 9), senha: u.senha || 'cp2demo' });
      this._log('Usuário criado', u.email, `perfil: ${u.role}`);
    }
    this._save();
  }

  // ===========================================================================
  // Módulo de Manutenção (v3.0 — ADR-005) — modo demonstração. Mesmas regras de
  // visibilidade e de permissão das Security Rules (produção).
  // ===========================================================================
  _idNovo(prefixo) { return prefixo + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  // Campi que o usuário enxerga (null = todos). Pessoa externa: os dos seus vínculos ativos.
  campiManut() {
    if (!this.user) return [];
    if (PAPEIS_EXTERNOS.includes(this.user.role))
      return this.db.manut.equipes.filter(v => v.uid === this.user.uid && v.ativo !== false).map(v => v.campus).filter(campusLiberado);
    return campiVisiveis(this.user);
  }
  // Sem disciplina informada: basta manter padrões de alguma; com disciplina: precisa ser destacado para ela (ou ser Chefia).
  _exigeSeng(disc) {
    const ok = disc === undefined ? podeEditarModelos(this.user) : podeManterPadrao(this.user, disc);
    if (!ok) throw new Error('Somente a Chefia e os engenheiros destacados para a disciplina mantêm este padrão.');
  }
  _exigeGestor(campus) { if (!podeGerirCampus(this.user, campus)) throw new Error('Somente o gestor do campus (ou a Chefia) pode alterar este cadastro.'); }

  listModelos() { return this.user ? this.db.manut.modelos : []; }
  async salvarModelo(m, classesIds = null) {
    this._exigeSeng();
    const dados = normalizarModelo(m);
    this._exigeSeng(dados.disciplina || null);
    const agora = Date.now();
    if (m.id) {
      const atual = this.db.manut.modelos.find(x => x.id === m.id);
      if (!atual || atual.status !== 'rascunho') throw new Error('Só rascunhos podem ser editados — crie uma nova versão.');
      this._exigeSeng(atual.disciplina || null);
      Object.assign(atual, dados, { atualizadoEm: agora });
      this._vincularClasses(atual.familia, classesIds);
      this._log('Modelo de verificação editado', m.id, dados.nome); this._save(); return m.id;
    }
    const familia = this._idNovo('m');
    const id = `${familia}_v1`;
    this.db.manut.modelos.push({ id, ...dados, familia, versao: 1, status: 'rascunho', vigente: false,
      autor: { uid: this.user.uid, nome: this.user.nome }, criadoEm: agora, atualizadoEm: agora });
    this._vincularClasses(familia, classesIds);
    this._log('Modelo de verificação criado', id, dados.nome); this._save(); return id;
  }
  async publicarModelo(id) {
    this._exigeSeng();
    const m = this.db.manut.modelos.find(x => x.id === id);
    if (m) this._exigeSeng(m.disciplina || null);
    if (!m || m.status !== 'rascunho') throw new Error('Só rascunhos podem ser publicados.');
    if (!(m.itens || []).length) throw new Error('Inclua ao menos um item de verificação antes de publicar.');
    const agora = Date.now();
    this.db.manut.modelos.forEach(x => { if (x.familia === m.familia && x.vigente) { x.vigente = false; x.atualizadoEm = agora; } });
    Object.assign(m, { status: 'publicado', vigente: true, publicadoEm: agora, atualizadoEm: agora });
    this._log('Modelo de verificação publicado', id, `${m.nome} — v${m.versao}`); this._save();
  }
  async novaVersaoModelo(id) {
    this._exigeSeng();
    const m = this.db.manut.modelos.find(x => x.id === id);
    if (m) this._exigeSeng(m.disciplina || null);
    if (!m) throw new Error('Modelo não encontrado.');
    const daFamilia = this.db.manut.modelos.filter(x => x.familia === m.familia);
    if (daFamilia.some(x => x.status === 'rascunho')) throw new Error('Já existe um rascunho deste modelo — edite-o ou exclua-o.');
    const versao = Math.max(...daFamilia.map(x => x.versao || 1)) + 1;
    const novoId = `${m.familia}_v${versao}`;
    const agora = Date.now();
    this.db.manut.modelos.push({ id: novoId, ...normalizarModelo(m), familia: m.familia, versao, status: 'rascunho', vigente: false,
      autor: { uid: this.user.uid, nome: this.user.nome }, criadoEm: agora, atualizadoEm: agora });
    this._log('Nova versão de modelo (rascunho)', novoId, m.nome); this._save(); return novoId;
  }
  async arquivarModelo(id) {
    this._exigeSeng();
    const m = this.db.manut.modelos.find(x => x.id === id);
    if (m) this._exigeSeng(m.disciplina || null);
    if (!m || m.status !== 'publicado') throw new Error('Só modelos publicados podem ser arquivados.');
    Object.assign(m, { status: 'arquivado', vigente: false, atualizadoEm: Date.now() });
    this._log('Modelo de verificação arquivado', id, m.nome); this._save();
  }
  async excluirModelo(id) {
    this._exigeSeng();
    const m = this.db.manut.modelos.find(x => x.id === id);
    if (m) this._exigeSeng(m.disciplina || null);
    if (!m || m.status !== 'rascunho') throw new Error('Só rascunhos podem ser excluídos.');
    this.db.manut.modelos = this.db.manut.modelos.filter(x => x.id !== id);
    this._log('Rascunho de modelo excluído', id, m.nome); this._save();
  }

  // --- Classes de ativo (padrão da SENG) ---------------------------------------
  listClasses() { return this.user ? this.db.manut.classes : []; }
  // Liga/desliga a família do modelo nas classes indicadas (ids = lista completa desejada).
  _vincularClasses(familia, ids) {
    if (!Array.isArray(ids)) return;
    for (const c of this.db.manut.classes) {
      const tem = (c.modelos || []).includes(familia), deve = ids.includes(c.id);
      if (tem === deve || !podeManterPadrao(this.user, c.disciplina || null)) continue;   // só as classes que a pessoa mantém
      c.modelos = deve ? [...(c.modelos || []), familia] : c.modelos.filter(f => f !== familia);
      c.atualizadoEm = Date.now();
    }
  }
  async salvarClasse(c) {
    this._exigeSeng();
    const dados = normalizarClasse(c);
    this._exigeSeng(dados.disciplina || null);
    const erro = validarClasse(dados, this.db.manut.classes, c.id || null);
    if (erro) throw new Error(erro);
    const agora = Date.now();
    if (c.id) {
      const atual = this.db.manut.classes.find(x => x.id === c.id);
      if (!atual) throw new Error('Classe não encontrada.');
      this._exigeSeng(atual.disciplina || null);
      Object.assign(atual, dados, { atualizadoEm: agora });
      this._log('Classe de ativo atualizada', c.id, `${dados.sigla} · ${dados.nome}`); this._save(); return c.id;
    }
    const id = this._idNovo('c');
    this.db.manut.classes.push({ id, ...dados, criadoEm: agora, atualizadoEm: agora });
    this._log('Classe de ativo criada', id, `${dados.sigla} · ${dados.nome}`); this._save(); return id;
  }
  async excluirClasse(id) {
    this._exigeChefia();
    if (this.db.manut.classes.some(x => x.pai === id)) throw new Error('A classe tem subclasses — exclua ou mova as subclasses primeiro.');
    if (this.db.manut.ativos.some(a => a.classe === id)) throw new Error('Há ativos cadastrados nesta classe — torne-a indisponível em vez de excluir.');
    const c = this.db.manut.classes.find(x => x.id === id);
    this.db.manut.classes = this.db.manut.classes.filter(x => x.id !== id);
    this._log('Classe de ativo excluída', id, c ? c.nome : ''); this._save();
  }

  // --- Fluxos de ordem de serviço (padrão da Chefia) ---------------------------
  _exigeChefia() { if (!['chefe', 'admin'].includes(this.user?.role)) throw new Error('Somente a Chefia da Seção de Engenharia pode fazer esta alteração.'); }
  listFluxos() { return this.user ? this.db.manut.fluxos : []; }
  async salvarFluxo(f) {
    this._exigeChefia();
    const dados = normalizarFluxo(f);
    const erro = validarFluxo(dados);
    if (erro) throw new Error(erro);
    const agora = Date.now();
    if (f.id) {
      const atual = this.db.manut.fluxos.find(x => x.id === f.id);
      if (!atual) throw new Error('Fluxo não encontrado.');
      Object.assign(atual, dados, { situacao: atual.situacao, atualizadoEm: agora }); // a situação muda só por publicar/arquivar
      this._log('Fluxo de OS atualizado', f.id, dados.nome); this._save(); return f.id;
    }
    const id = this._idNovo('f');
    this.db.manut.fluxos.push({ id, ...dados, situacao: 'rascunho', criadoEm: agora, atualizadoEm: agora });
    this._log('Fluxo de OS criado', id, dados.nome); this._save(); return id;
  }
  async publicarFluxo(id) {
    this._exigeChefia();
    const f = this.db.manut.fluxos.find(x => x.id === id);
    if (!f) throw new Error('Fluxo não encontrado.');
    const erro = validarFluxo(normalizarFluxo(f));
    if (erro) throw new Error(erro);
    const agora = Date.now();
    this.db.manut.fluxos.forEach(x => { if (x.tipoOS === f.tipoOS && x.situacao === 'vigente' && x.id !== id) { x.situacao = 'arquivado'; x.atualizadoEm = agora; } });
    Object.assign(f, { situacao: 'vigente', atualizadoEm: agora });
    this._log('Fluxo de OS tornado vigente', id, f.nome); this._save();
  }
  async arquivarFluxo(id) {
    this._exigeChefia();
    const f = this.db.manut.fluxos.find(x => x.id === id);
    if (!f) throw new Error('Fluxo não encontrado.');
    Object.assign(f, { situacao: 'arquivado', atualizadoEm: Date.now() });
    this._log('Fluxo de OS arquivado', id, f.nome); this._save();
  }
  async excluirFluxo(id) {
    this._exigeChefia();
    const f = this.db.manut.fluxos.find(x => x.id === id);
    if (!f) return;
    if (f.situacao === 'vigente') throw new Error('Fluxo vigente não pode ser excluído — arquive-o antes.');
    this.db.manut.fluxos = this.db.manut.fluxos.filter(x => x.id !== id);
    this._log('Fluxo de OS excluído', id, f.nome); this._save();
  }

  // --- Locais do campus (árvore livre) -----------------------------------------
  listLocais() {
    const vis = this.campiManut();
    return vis === null ? this.db.manut.locais : this.db.manut.locais.filter(l => vis.includes(l.campus));
  }
  async salvarLocal(l) {
    const dados = normalizarLocal(l);
    const agora = Date.now();
    if (l.id) {
      const atual = this.db.manut.locais.find(x => x.id === l.id);
      if (!atual) throw new Error('Local não encontrado.');
      this._exigeGestor(atual.campus);
      dados.campus = atual.campus; // o local não muda de campus
      const erro = validarLocal(dados, this.db.manut.locais, l.id);
      if (erro) throw new Error(erro);
      Object.assign(atual, dados, { atualizadoEm: agora });
      this._log('Local atualizado', l.id, `${atual.campus} · ${dados.nome}`); this._save(); return l.id;
    }
    this._exigeGestor(dados.campus);
    const erro = validarLocal(dados, this.db.manut.locais, null);
    if (erro) throw new Error(erro);
    const id = this._idNovo('l');
    this.db.manut.locais.push({ id, ...dados, criadoEm: agora, atualizadoEm: agora });
    this._log('Local cadastrado', id, `${dados.campus} · ${dados.nome}`); this._save(); return id;
  }
  async excluirLocal(id) {
    const l = this.db.manut.locais.find(x => x.id === id);
    if (!l) return;
    this._exigeGestor(l.campus);
    if (this.db.manut.locais.some(x => x.pai === id)) throw new Error('Este local contém outros locais — exclua ou mova os de dentro primeiro.');
    if (this.db.manut.ativos.some(a => a.localId === id)) throw new Error('Há ativos neste local — mova-os antes de excluir.');
    this.db.manut.locais = this.db.manut.locais.filter(x => x.id !== id);
    this._log('Local excluído', id, `${l.campus} · ${l.nome}`); this._save();
  }

  // --- Ativos -------------------------------------------------------------------
  listAtivos() {
    const vis = this.campiManut();
    return vis === null ? this.db.manut.ativos : this.db.manut.ativos.filter(a => vis.includes(a.campus));
  }
  async salvarAtivo(a) {
    const dados = normalizarAtivo(a);
    const agora = Date.now();
    const atual = a.id ? this.db.manut.ativos.find(x => x.id === a.id) : null;
    if (a.id && !atual) throw new Error('Ativo não encontrado.');
    if (atual) dados.campus = atual.campus; // o ativo não muda de campus
    this._exigeGestor(dados.campus);
    const classe = this.db.manut.classes.find(c => c.id === dados.classe) || null;
    if (dados.classe && !classe) throw new Error('Classe de ativo não encontrada.');
    if (!dados.codigo && classe && dados.campus) dados.codigo = proximoCodigo(this.db.manut.ativos, dados.campus, classe.sigla);
    const erro = validarAtivo(dados, classe, this.db.manut.ativos, a.id || null);
    if (erro) throw new Error(erro);
    // `desde` = quando o modelo foi associado (ou a data-base mudou): ciclos anteriores não contam como não realizados.
    dados.planos = dados.planos.map(p => {
      const ant = ((atual && atual.planos) || []).find(x => x.familia === p.familia && x.dataBase === p.dataBase);
      return { ...p, desde: (ant && ant.desde) || agora };
    });
    if (atual) {
      Object.assign(atual, dados, { atualizadoEm: agora });
      this._log('Ativo atualizado', a.id, `${atual.campus} · ${dados.codigo} · ${dados.nome}`); this._save(); return a.id;
    }
    const id = this._idNovo('a');
    this.db.manut.ativos.push({ id, ...dados, criadoEm: agora, atualizadoEm: agora, criadoPor: this.user.uid });
    this._log('Ativo cadastrado', id, `${dados.campus} · ${dados.codigo} · ${dados.nome}`); this._save(); return id;
  }
  async excluirAtivo(id) {
    if (!['chefe', 'admin'].includes(this.user?.role)) throw new Error('Somente a Chefia exclui ativos — o campus pode desativá-los.');
    if (this.db.manut.ativos.some(x => x.pai === id)) throw new Error('Este ativo tem componentes vinculados — desvincule-os primeiro.');
    this.db.manut.ativos = this.db.manut.ativos.filter(x => x.id !== id);
    this._log('Ativo excluído', id); this._save();
  }

  // --- Verificações (fase 2): agenda e execução dos checklists -------------------
  _exigeExecutor(campus) {
    if (!podeExecutarVerificacao(this.user, campus, this.campiManut())) throw new Error('Sem permissão para executar verificações neste campus.');
  }
  listVerificacoes() {
    const vis = this.campiManut();
    return vis === null ? this.db.manut.verificacoes : this.db.manut.verificacoes.filter(v => vis.includes(v.campus));
  }
  async iniciarVerificacao({ ativoId, familia, k, prevista, venceEm = null }) {
    const ativo = this.db.manut.ativos.find(a => a.id === ativoId);
    if (!ativo) throw new Error('Ativo não encontrado.');
    this._exigeExecutor(ativo.campus);
    const modelo = this.db.manut.modelos.find(m => m.familia === familia && m.vigente);
    if (!modelo) throw new Error('O modelo de verificação não tem versão vigente.');
    const id = idVerificacao(ativoId, familia, k);
    if (this.db.manut.verificacoes.some(v => v.id === id)) return id;   // já iniciada por outra pessoa: continua a mesma
    const agora = Date.now();
    this.db.manut.verificacoes.push({ id, campus: ativo.campus, ativoId, ativoNome: ativo.nome, ativoCodigo: ativo.codigo || '', classe: ativo.classe, localId: ativo.localId || null,
      familia, modeloId: modelo.id, modeloNome: modelo.nome, k, prevista, venceEm, status: 'andamento', respostas: {}, obsGeral: '',
      iniciadaEm: agora, iniciadaPor: { uid: this.user.uid, nome: this.user.nome || '', role: this.user.role }, atualizadoEm: agora });
    this._log('Verificação iniciada', id, `${ativo.campus} · ${ativo.codigo || ativo.nome} · ${modelo.nome}`); this._save(); return id;
  }
  _verificacaoAberta(id) {
    const v = this.db.manut.verificacoes.find(x => x.id === id);
    if (!v) throw new Error('Verificação não encontrada.');
    if (v.status !== 'andamento') throw new Error('Verificação já concluída — não pode mais ser alterada.');
    this._exigeExecutor(v.campus);
    const modelo = this.db.manut.modelos.find(m => m.id === v.modeloId);
    if (!modelo) throw new Error('Modelo da verificação não encontrado.');
    return { v, modelo };
  }
  async responderItem(id, itemId, resposta) {
    const { v, modelo } = this._verificacaoAberta(id);
    const item = modelo.itens.find(i => i.id === itemId);
    if (!item) throw new Error('Item não encontrado no modelo.');
    v.respostas[itemId] = { ...normalizarResposta(item, resposta), por: this.user.uid, em: Date.now() };
    v.atualizadoEm = Date.now();
    this._save();
  }
  async concluirVerificacao(id, obsGeral = '') {
    const { v, modelo } = this._verificacaoAberta(id);
    const faltas = faltasVerificacao(modelo, v.respostas);
    if (faltas.length) throw new Error(`Faltam ${faltas.length} ponto(s) para concluir. ${faltas[0]}`);
    const agora = Date.now();
    const resumo = resumoVerificacao(modelo, v.respostas);
    Object.assign(v, { status: 'concluida', obsGeral: String(obsGeral || '').trim().slice(0, 1000), resumo, pendencias: naoConformidades(modelo, v.respostas),
      concluidaEm: agora, concluidaPor: { uid: this.user.uid, nome: this.user.nome || '', role: this.user.role }, atualizadoEm: agora });
    this._log('Verificação concluída', id, `${v.campus} · ${v.ativoCodigo || v.ativoNome} · ${resumo.naoConformes} não conformidade(s)`); this._save();
  }
  async descartarVerificacao(id) {
    const { v } = this._verificacaoAberta(id);
    this.db.manut.verificacoes = this.db.manut.verificacoes.filter(x => x.id !== id);
    this._log('Verificação descartada', id, `${v.campus} · ${v.ativoCodigo || v.ativoNome}`); this._save();
  }
  async uploadFotoVerificacao(id, campus, arquivo, nome = 'foto.jpg') {
    const a = await this.uploadAnexoChamado(`verif-${id}`, campus, arquivo);
    return { path: a.path, url: a.url, nome };
  }
  async removerFotoVerificacao() { /* demo: nada a remover no storage */ }
  // Ciclos encerrados sem execução → registros permanentes "não realizada".
  async registrarNaoRealizadas() {
    if (!this.user) return 0;
    const vis = this.campiManut();
    const seng = ['engenharia', 'chefe', 'admin'].includes(this.user.role);
    const pode = (campus) => seng || (Array.isArray(vis) && vis.includes(campus));
    const perdidos = ciclosPerdidos(this.db.manut.ativos.filter(a => pode(a.campus)), this.db.manut.modelos, this.db.manut.verificacoes);
    if (!perdidos.length) return 0;
    const agora = Date.now();
    for (const c of perdidos) this.db.manut.verificacoes.push({ id: c.id, ...registroNaoRealizada(c, this.user, agora) });
    this._log('Verificações não realizadas registradas', `${perdidos.length} ciclo(s)`, [...new Set(perdidos.map(c => c.ativo.campus))].join(', ')); this._save();
    return perdidos.length;
  }
  async justificarNaoRealizada(id, texto) {
    const v = this.db.manut.verificacoes.find(x => x.id === id);
    if (!v || v.status !== 'nao_realizada') throw new Error('Registro de verificação não realizada não encontrado.');
    this._exigeGestor(v.campus);
    Object.assign(v, { justificativa: String(texto || '').trim().slice(0, 600), justificadaPor: { uid: this.user.uid, nome: this.user.nome || '', em: Date.now() }, atualizadoEm: Date.now() });
    this._log('Verificação não realizada justificada', id, v.justificativa); this._save();
  }
  // --- Ordens de serviço (fase 3) -------------------------------------------------
  listOrdens() {
    const vis = this.campiManut();
    return vis === null ? this.db.manut.ordens : this.db.manut.ordens.filter(o => vis.includes(o.campus));
  }
  _os(id) {
    const os = this.db.manut.ordens.find(o => o.id === id);
    if (!os) throw new Error('Ordem de serviço não encontrada.');
    return os;
  }
  _exige(cond, msg = 'Sem permissão para esta operação na ordem de serviço.') { if (!cond) throw new Error(msg); }
  async abrirOS(dadosBrutos, origem = null) {
    const dados = normalizarOS(dadosBrutos);
    const erro = validarOS(dados);
    if (erro) throw new Error(erro);
    this._exige(podeAbrirOS(this.user, dados.campus, this.campiManut()), 'Somente o gestor do campus, o planejador ou a Chefia abrem ordens de serviço.');
    const fluxo = this.db.manut.fluxos.find(f => f.tipoOS === dados.tipoOS && f.situacao === 'vigente');
    if (!fluxo) throw new Error('Não há fluxo vigente para este tipo de ordem de serviço. A Chefia da Engenharia define o fluxo em Padrões → Fluxos de OS.');
    const ativo = dados.ativoId ? this.db.manut.ativos.find(a => a.id === dados.ativoId && a.campus === dados.campus) : null;
    if (dados.ativoId && !ativo) throw new Error('Ativo não encontrado neste campus.');
    const agora = Date.now();
    const id = numeroOS(this.db.manut.ordens, dados.campus, agora);
    if (origem && origem.tipo === 'verificacao') {
      const v = this.db.manut.verificacoes.find(x => x.id === origem.verificacaoId);
      const p = v && (v.pendencias || []).find(x => x.itemId === origem.itemId);
      if (!p || p.situacao !== 'aberta') throw new Error('A não conformidade já foi tratada.');
      Object.assign(p, { situacao: 'os', osId: id }); v.atualizadoEm = agora;
    }
    this.db.manut.ordens.push({ id, numero: id, ...montarOS(dados, fluxo, ativo, this.user, agora, origem) });
    this._log('Ordem de serviço aberta', id, `${dados.campus} · ${dados.titulo}`); this._save(); return id;
  }
  _gravarOS(os, patch, acao, detalhe = '') { Object.assign(os, patch); if (acao) this._log(acao, os.id, detalhe); this._save(); }
  async avancarOS(id, opcoes = {}) {
    const os = this._os(id);
    this._exige(podeConduzirOS(this.user, os, this.campiManut()), 'A etapa atual cabe a outro responsável.');
    const etapa = etapaAtualOS(os).nome;
    this._gravarOS(os, avancarOS(os, this.user, opcoes), 'Etapa de OS concluída', etapa);
  }
  async devolverOS(id, motivo) {
    const os = this._os(id);
    this._exige(podeConduzirOS(this.user, os, this.campiManut()), 'A etapa atual cabe a outro responsável.');
    this._gravarOS(os, devolverOS(os, this.user, motivo), 'OS devolvida à etapa anterior', motivo);
  }
  async pausarOS(id, motivo) { const os = this._os(id); this._exige(podePausarOS(this.user, os, this.campiManut())); this._gravarOS(os, pausarOS(os, this.user, motivo), 'OS pausada', motivo); }
  async retomarOS(id, motivo = '') { const os = this._os(id); this._exige(podePausarOS(this.user, os, this.campiManut())); this._gravarOS(os, retomarOS(os, this.user, motivo), 'OS retomada', motivo); }
  async cancelarOS(id, motivo) { const os = this._os(id); this._exige(podeCancelarOS(this.user, os, this.campiManut())); this._gravarOS(os, cancelarOS(os, this.user, motivo), 'OS cancelada', motivo); }
  async comentarOS(id, texto) { const os = this._os(id); this._exige(podeParticiparOS(this.user, os, this.campiManut())); this._gravarOS(os, comentarOS(os, this.user, texto), null); }
  async assumirConsultoriaOS(id) {
    const os = this._os(id);
    const prof = typeof this.profissionalDoUsuario === 'function' ? this.profissionalDoUsuario() : null;
    this._gravarOS(os, assumirConsultoria(os, this.user, prof ? prof.id : null), 'Consultoria de OS assumida', os.id);
  }
  async anexarEvidenciaOS(id, arquivo, nome = 'arquivo') {
    const os = this._os(id);
    this._exige(podeParticiparOS(this.user, os, this.campiManut()));
    const a = await this.uploadAnexoChamado(`os-${id}`, os.campus, arquivo);
    const etapa = etapaAtualOS(os);
    const ev = { path: a.path, url: a.url, nome: String(nome).slice(0, 80), tipo: arquivo.type || '', etapaId: etapa ? etapa.id : '', etapaNome: etapa ? etapa.nome : '',
      por: this.user.nome || '', porUid: this.user.uid, ts: Date.now() };
    this._gravarOS(os, { evidencias: [...(os.evidencias || []), ev], atualizadoEm: Date.now() }, null);
    return ev;
  }
  async removerEvidenciaOS(id, path) {
    const os = this._os(id);
    const ev = (os.evidencias || []).find(e => e.path === path);
    this._exige(ev && podeParticiparOS(this.user, os, this.campiManut()) && (ev.porUid === this.user.uid || ['chefe', 'admin'].includes(this.user.role)), 'Só quem enviou (ou a Chefia) remove a evidência.');
    this._gravarOS(os, { evidencias: os.evidencias.filter(e => e.path !== path), atualizadoEm: Date.now() }, null);
  }
  // Não conformidade que não vira OS: o gestor (ou a Chefia) dispensa, com motivo.
  async dispensarPendencia(verificacaoId, itemId, motivo) {
    const v = this.db.manut.verificacoes.find(x => x.id === verificacaoId);
    const p = v && (v.pendencias || []).find(x => x.itemId === itemId);
    if (!p || p.situacao !== 'aberta') throw new Error('A não conformidade já foi tratada.');
    this._exigeGestor(v.campus);
    const m = String(motivo || '').trim().slice(0, 600);
    if (!m) throw new Error('Informe o motivo da dispensa.');
    Object.assign(p, { situacao: 'dispensada', motivo: m, por: { uid: this.user.uid, nome: this.user.nome || '', em: Date.now() } }); v.atualizadoEm = Date.now();
    this._log('Não conformidade dispensada', verificacaoId, `${p.texto} — ${m}`); this._save();
  }

  listEmpresas() { return this.user ? this.db.manut.empresas : []; }
  async salvarEmpresa(e, campus) {
    const dados = normalizarEmpresa(e);
    const agora = Date.now();
    if (campus) this._exigeGestor(campus);
    else if (!['chefe', 'admin'].includes(this.user?.role)) throw new Error('Selecione o campus.');
    const atual = this.db.manut.empresas.find(x => x.id === dados.cnpj);
    if (!atual) {
      this.db.manut.empresas.push({ id: dados.cnpj, ...dados, campi: campus ? [campus] : [], criadoEm: agora, atualizadoEm: agora });
      this._log('Empresa de manutenção cadastrada', dados.cnpj, dados.nome);
    } else if (!campus || atual.campi.includes(campus)) {
      Object.assign(atual, { nome: dados.nome, contrato: dados.contrato, atualizadoEm: agora });
      this._log('Empresa de manutenção atualizada', dados.cnpj, dados.nome);
    } else {
      atual.campi.push(campus); atual.atualizadoEm = agora;
      this._log('Empresa vinculada ao campus', dados.cnpj, `${atual.nome} · ${campus}`);
    }
    this._save(); return dados.cnpj;
  }
  async desvincularEmpresa(cnpj, campus) {
    this._exigeGestor(campus);
    const atual = this.db.manut.empresas.find(x => x.id === cnpj);
    if (!atual) throw new Error('Empresa não encontrada.');
    atual.campi = atual.campi.filter(c => c !== campus); atual.atualizadoEm = Date.now();
    this._log('Empresa desvinculada do campus', cnpj, `${atual.nome} · ${campus}`); this._save();
  }

  listEquipe() {
    if (!this.user) return [];
    if (PAPEIS_EXTERNOS.includes(this.user.role)) return this.db.manut.equipes.filter(v => v.uid === this.user.uid);
    const vis = campiVisiveis(this.user);
    return vis === null ? this.db.manut.equipes : this.db.manut.equipes.filter(v => vis.includes(v.campus));
  }
  async adicionarPessoa({ campus, empresaId, nome, email, role, senha }) {
    this._exigeGestor(campus);
    email = String(email || '').trim().toLowerCase();
    if (!PAPEIS_EXTERNOS.includes(role)) throw new Error('Perfil inválido.');
    if (this.db.manut.equipes.some(v => v.campus === campus && v.email === email)) throw new Error('Esta pessoa já tem acesso a este campus.');
    let u = this.db.usuarios.find(x => x.email.toLowerCase() === email);
    const jaExistia = !!u;
    if (u && !PAPEIS_EXTERNOS.includes(u.role)) throw new Error('Este e-mail já pertence a um usuário do Portal com outro perfil. Procure a Seção de Engenharia.');
    if (u && u.role !== role) throw new Error('Esta pessoa já está cadastrada com outro perfil. Use o mesmo perfil.');
    if (!u) {
      if (!senha || senha.length < 6) throw new Error('Defina uma senha inicial com ao menos 6 caracteres.');
      u = { uid: this._idNovo('u'), email, senha, nome, role, ativo: true };
      this.db.usuarios.push(u);
    }
    this.db.manut.equipes.push({ id: `${campus}_${u.uid}`, campus, uid: u.uid, nome: u.nome, email, role, empresaId, ativo: true, criadoEm: Date.now(), criadoPor: this.user.uid });
    this._log('Pessoa de empresa vinculada ao campus', email, `${campus} · ${role} · empresa ${empresaId}`);
    this._save();
    return { uid: u.uid, jaExistia };
  }
  async removerVinculo(campus, uid) {
    this._exigeGestor(campus);
    this.db.manut.equipes = this.db.manut.equipes.filter(v => !(v.campus === campus && v.uid === uid));
    this._log('Vínculo de pessoa de empresa removido', uid, campus); this._save();
  }

  // --- Parâmetros ---
  getParams() { return { ...PARAMS_DEFAULT, ...this.db.params }; }
  async setParams(p) {
    this.db.params = { ...this.db.params, ...p };
    this._log('Parâmetros alterados', 'config', JSON.stringify(p));
    this._save();
  }

  async resetDemo() {
    localStorage.removeItem(LS_KEY);
    this.db = seedDemo();
    this._log('Dados de demonstração restaurados', 'sistema');
    this._save();
  }
}

// ---------------------------------------------------------------------------
// Seleção do provedor
// ---------------------------------------------------------------------------
let provider;
export async function initStore() {
  if (FIREBASE_CONFIG && FIREBASE_CONFIG.projectId) {
    const { FirebaseProvider } = await import('./firebase-provider.js');
    provider = new FirebaseProvider(FIREBASE_CONFIG);
    await provider.ready;
  } else {
    provider = new DemoProvider();
  }
  return provider;
}
export function store() { return provider; }
