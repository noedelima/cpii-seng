// =============================================================================
// Portal da Engenharia — Módulo de Manutenção (ADR-005): regras de domínio
// (tipos de ativo, periodicidades, permissões de tela e cálculo de datas).
// Sem acesso a dados nem a DOM — testável em Node.
// =============================================================================

export const PAPEIS_EXTERNOS = ['planejador', 'manutencao'];
const INTERNOS_SENG = ['engenharia', 'estagiario', 'administrativo', 'chefe', 'admin'];

// --- Tipos de ativo (estrutura, instalação ou equipamento) --------------------
// `disciplina` = área do profissional da SENG que mantém os modelos do tipo.
export const TIPOS_ATIVO = [
  { id: 'quadro-eletrico',   nome: 'Quadro / painel elétrico',            disciplina: 'Elétrica' },
  { id: 'subestacao',        nome: 'Subestação / transformador',          disciplina: 'Elétrica' },
  { id: 'gerador',           nome: 'Grupo gerador',                       disciplina: 'Elétrica' },
  { id: 'spda',              nome: 'SPDA (para-raios e aterramento)',     disciplina: 'Elétrica' },
  { id: 'ilum-emergencia',   nome: 'Iluminação de emergência',            disciplina: 'Elétrica' },
  { id: 'reservatorio',      nome: 'Reservatório / caixa-d’água',         disciplina: 'Civil' },
  { id: 'bombas',            nome: 'Bombas e pressurização',              disciplina: 'Mecânica' },
  { id: 'rede-hidro',        nome: 'Rede hidrossanitária',                disciplina: 'Civil' },
  { id: 'cobertura',         nome: 'Cobertura / telhado / calhas',        disciplina: 'Civil' },
  { id: 'fachada',           nome: 'Fachada / revestimento externo',      disciplina: 'Civil' },
  { id: 'estrutura',         nome: 'Estrutura',                           disciplina: 'Civil' },
  { id: 'esquadrias',        nome: 'Esquadrias / portas / vidros',        disciplina: 'Arquitetura' },
  { id: 'acessibilidade',    nome: 'Rotas e equipamentos de acessibilidade', disciplina: 'Arquitetura' },
  { id: 'climatizacao',      nome: 'Ar-condicionado / climatização',      disciplina: 'Mecânica' },
  { id: 'elevador',          nome: 'Elevador / plataforma elevatória',    disciplina: 'Mecânica' },
  { id: 'exaustao',          nome: 'Exaustão / ventilação',               disciplina: 'Mecânica' },
  { id: 'extintores',        nome: 'Extintores',                          disciplina: 'Segurança do Trabalho' },
  { id: 'hidrantes',         nome: 'Hidrantes / mangotinhos',             disciplina: 'Segurança do Trabalho' },
  { id: 'alarme-incendio',   nome: 'Alarme e detecção de incêndio',       disciplina: 'Segurança do Trabalho' },
  { id: 'gas',               nome: 'Central e rede de gás',               disciplina: 'Mecânica' },
  { id: 'outros',            nome: 'Outros',                              disciplina: null },
];
export const tipoAtivo = (id) => TIPOS_ATIVO.find(t => t.id === id) || null;
export const tipoAtivoNome = (id) => (tipoAtivo(id) || {}).nome || id || '—';

export const DISCIPLINAS = ['Arquitetura', 'Civil', 'Elétrica', 'Mecânica', 'Segurança do Trabalho'];

// --- Itens de checklist ----------------------------------------------------------
export const TIPOS_RESPOSTA = [
  { id: 'conforme', nome: 'Conforme / Não conforme' },
  { id: 'medida',   nome: 'Medida (valor numérico)' },
  { id: 'texto',    nome: 'Texto livre' },
];

// --- Periodicidade -------------------------------------------------------------------
export const UNIDADES_PERIODO = [
  { id: 'dia', nome: 'dia(s)' },
  { id: 'mes', nome: 'mês(es)' },
  { id: 'ano', nome: 'ano(s)' },
];
const NOMES_PERIODO = { '1dia': 'Diária', '7dia': 'Semanal', '15dia': 'Quinzenal', '1mes': 'Mensal', '2mes': 'Bimestral',
  '3mes': 'Trimestral', '4mes': 'Quadrimestral', '6mes': 'Semestral', '1ano': 'Anual', '2ano': 'Bienal', '5ano': 'Quinquenal' };
export function rotuloPeriodicidade(p) {
  if (!p || !p.n || !p.unidade) return '—';
  const nome = NOMES_PERIODO[`${p.n}${p.unidade}`];
  if (nome) return nome;
  const u = { dia: ['dia', 'dias'], mes: ['mês', 'meses'], ano: ['ano', 'anos'] }[p.unidade] || ['', ''];
  return `A cada ${p.n} ${p.n === 1 ? u[0] : u[1]}`;
}

// Data-base + k períodos. Meses/anos preservam o dia do mês, limitado ao último
// dia do mês de destino (31/01 + 1 mês = 28 ou 29/02). Trabalha em horário local.
export function somaPeriodo(ts, p, k = 1) {
  const d = new Date(ts);
  if (p.unidade === 'dia') { d.setDate(d.getDate() + p.n * k); return d.getTime(); }
  const meses = (p.unidade === 'ano' ? 12 : 1) * p.n * k;
  const dia = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + meses);
  const ultimo = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(dia, ultimo));
  return d.getTime();
}

const inicioDoDia = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };

// Grade fixa de verificações a partir da data-base (ADR-005, seção 3):
//   prevista = data da grade vigente (a mais recente <= hoje), ou null se a
//              data-base ainda não chegou;
//   proxima  = primeira data da grade >= hoje (a própria data-base, se futura);
//   k        = índice do ciclo vigente (0 = data-base).
export function gradeVerificacao(dataBase, p, agora = Date.now()) {
  if (!dataBase || !p || !p.n) return { k: 0, prevista: null, proxima: null };
  const hoje = inicioDoDia(agora);
  const base = inicioDoDia(dataBase);
  if (base >= hoje) return { k: 0, prevista: base === hoje ? base : null, proxima: base };
  let k = 0;
  for (let i = 0; i < 20000; i++) {            // teto de segurança (diária por ~55 anos)
    if (somaPeriodo(base, p, k + 1) > hoje) break;
    k++;
  }
  const prevista = somaPeriodo(base, p, k);
  return { k, prevista, proxima: prevista === hoje ? prevista : somaPeriodo(base, p, k + 1) };
}

// --- CNPJ ----------------------------------------------------------------------------------
export const soDigitos = (s) => String(s || '').replace(/\D/g, '');
export function cnpjValido(v) {
  const c = soDigitos(v);
  if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
  const dv = (base) => {
    let soma = 0, peso = base.length - 7;
    for (const ch of base) { soma += Number(ch) * peso; peso = peso === 2 ? 9 : peso - 1; }
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const d1 = dv(c.slice(0, 12));
  const d2 = dv(c.slice(0, 12) + d1);
  return c.endsWith(`${d1}${d2}`);
}
export function fmtCnpj(v) {
  const c = soDigitos(v);
  return c.length === 14 ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}` : (v || '—');
}

// --- Normalização dos cadastros (mesma forma nos dois provedores e nas rules) -------------
const txt = (v, max) => String(v ?? '').trim().slice(0, max);
export const novoIdItem = () => 'i' + Math.random().toString(36).slice(2, 8);

export function normalizarModelo(m) {
  return {
    nome: txt(m.nome, 120),
    tipoAtivo: txt(m.tipoAtivo, 40),
    disciplina: m.disciplina || null,
    periodicidade: {
      n: Math.max(1, Math.min(120, Math.round(Number(m.periodicidade?.n) || 1))),
      unidade: ['dia', 'mes', 'ano'].includes(m.periodicidade?.unidade) ? m.periodicidade.unidade : 'mes',
    },
    baseNormativa: txt(m.baseNormativa, 300),
    orientacoes: txt(m.orientacoes, 2000),
    itens: (m.itens || []).slice(0, 80).map(i => ({
      id: i.id || novoIdItem(),
      texto: txt(i.texto, 300),
      resposta: ['conforme', 'medida', 'texto'].includes(i.resposta) ? i.resposta : 'conforme',
      unidade: i.resposta === 'medida' ? txt(i.unidade, 20) : '',
      exigeFoto: !!i.exigeFoto,
    })),
  };
}
export function validarModelo(m) {
  if (!m.nome) return 'Informe o nome do modelo.';
  if (!m.tipoAtivo) return 'Selecione o tipo de ativo.';
  if (m.itens.some(i => !i.texto)) return 'Há item de verificação sem descrição.';
  return null;
}

export function normalizarAtivo(a) {
  return {
    campus: txt(a.campus, 8),
    nome: txt(a.nome, 120),
    tipo: txt(a.tipo, 40),
    local: txt(a.local, 160),
    identificacao: txt(a.identificacao, 60),
    fabricante: txt(a.fabricante, 120),
    situacao: a.situacao === 'inativo' ? 'inativo' : 'ativo',
    obs: txt(a.obs, 2000),
    planos: (a.planos || []).filter(p => p.familia && p.dataBase).slice(0, 12)
      .map(p => ({ familia: p.familia, dataBase: Number(p.dataBase) })),
  };
}
export function validarAtivo(a) {
  if (!a.campus) return 'Selecione o campus.';
  if (!a.nome) return 'Informe o nome do ativo.';
  if (!a.tipo) return 'Selecione o tipo de ativo.';
  const fams = a.planos.map(p => p.familia);
  if (new Set(fams).size !== fams.length) return 'O mesmo modelo foi associado mais de uma vez.';
  return null;
}

export function normalizarEmpresa(e) {
  const c = e.contrato || {};
  return {
    cnpj: soDigitos(e.cnpj),
    nome: txt(e.nome, 160),
    contrato: { numero: txt(c.numero, 40), processoSuap: txt(c.processoSuap, 40), vigenciaFim: c.vigenciaFim ? Number(c.vigenciaFim) : null },
  };
}

// Situação de exibição de uma versão de modelo.
export function situacaoModelo(m) {
  if (m.status === 'rascunho') return { id: 'rascunho', nome: 'Rascunho', cor: 'st-analise' };
  if (m.status === 'arquivado') return { id: 'arquivado', nome: 'Arquivado', cor: 'st-suspenso' };
  return m.vigente ? { id: 'vigente', nome: 'Vigente', cor: 'st-atendimento' }
    : { id: 'substituido', nome: 'Substituído', cor: 'st-concluido' };
}

// Datas em campos <input type="date"> (horário local, sem fuso).
export function tsParaInput(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function inputParaTs(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() : null;
}

// --- Permissões de tela (espelham as Security Rules) ------------------------------------
const campiDe = (user) => !user ? [] : (Array.isArray(user.campi) && user.campi.length ? user.campi : (user.campus ? [user.campus] : []));

export const ehExterno = (user) => !!user && PAPEIS_EXTERNOS.includes(user.role);
export const ehGestorCampus = (user) => !!user && user.role === 'campus';
export const ehSeng = (user) => !!user && INTERNOS_SENG.includes(user.role);

// Quem enxerga o módulo: SENG (todos os campi), gestores e pessoas externas vinculadas.
export function podeVerManut(user) {
  return ehSeng(user) || ehGestorCampus(user) || ehExterno(user);
}
// Modelos: Engenharia, Chefia e Admin criam, editam e publicam.
export function podeEditarModelos(user) {
  return !!user && ['engenharia', 'chefe', 'admin'].includes(user.role);
}
// Ativos, empresas e equipe de um campus: o gestor daquele campus e a Chefia/Admin.
export function podeGerirCampus(user, campus) {
  if (!user || !campus) return false;
  if (['chefe', 'admin'].includes(user.role)) return true;
  return ehGestorCampus(user) && campiDe(user).includes(campus);
}
// Tela de empresas e equipes: gestores e SENG (leitura para quem não gere).
export function podeVerEmpresas(user) {
  return ehSeng(user) || ehGestorCampus(user);
}
// Campi que o usuário enxerga no módulo: null = todos (SENG).
export function campiVisiveis(user) {
  if (ehSeng(user) || (user && user.role === 'codir')) return null;
  return campiDe(user);
}
