// =============================================================================
// Portal da Engenharia — Módulo de Manutenção (ADR-005, rev. 1): regras de domínio
// (padrões da SENG — classes de ativo, modelos de verificação e fluxos de OS —,
// cadastros do campus — locais e ativos —, periodicidades e permissões de tela).
// Sem acesso a dados nem a DOM — testável em Node.
// =============================================================================

export const PAPEIS_EXTERNOS = ['planejador', 'manutencao'];
const INTERNOS_SENG = ['engenharia', 'estagiario', 'administrativo', 'chefe', 'admin'];

export const DISCIPLINAS = ['Arquitetura', 'Civil', 'Elétrica', 'Mecânica', 'Segurança do Trabalho'];

// --- Implantação gradual --------------------------------------------------------
// Fora da SENG, o módulo só existe para os campi HABILITADOS pela Chefia
// (parâmetro `manutCampi`). O provedor de dados registra de onde ler a lista;
// sem lista, o módulo fica fechado para gestores e empresas.
let fonteLiberados = () => null;
export const definirFonteCampiLiberados = (f) => { fonteLiberados = f; };
export const campiLiberados = () => { const l = fonteLiberados(); return Array.isArray(l) ? l : []; };
export const campusLiberado = (c) => campiLiberados().includes(c);

const nomeDe = (lista) => (id) => (lista.find(x => x.id === id) || {}).nome || id || '—';

// --- Árvores (classes de ativo, locais do campus, ativo principal) ---------------
// Profundidade livre: cada registro aponta para o `pai` (ou null, na raiz).
const porNome = (a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR', { numeric: true });

// Lista achatada em ordem de árvore, com `nivel` e `temFilhos`. Registros cujo pai
// não existe na lista (filtrado ou excluído) sobem para a raiz — nada some da tela.
export function emArvore(lista, ordenar = porNome) {
  const ids = new Set(lista.map(x => x.id));
  const filhos = new Map();
  for (const x of lista) {
    const p = x.pai && ids.has(x.pai) && x.pai !== x.id ? x.pai : '';
    if (!filhos.has(p)) filhos.set(p, []);
    filhos.get(p).push(x);
  }
  const saida = []; const visto = new Set();
  const descer = (p, nivel) => {
    for (const x of (filhos.get(p) || []).slice().sort(ordenar)) {
      if (visto.has(x.id)) continue;
      visto.add(x.id);
      saida.push({ ...x, nivel, temFilhos: (filhos.get(x.id) || []).length > 0 });
      descer(x.id, nivel + 1);
    }
  };
  descer('', 0);
  for (const x of lista) if (!visto.has(x.id)) saida.push({ ...x, nivel: 0, temFilhos: false }); // ciclo herdado
  return saida;
}
// O próprio id + todos os que estão abaixo dele.
export function descendentes(lista, id) {
  const r = new Set([id]);
  let mudou = true;
  while (mudou) { mudou = false; for (const x of lista) if (x.pai && r.has(x.pai) && !r.has(x.id)) { r.add(x.id); mudou = true; } }
  return r;
}
// "Bloco A › Subsolo › Sala de quadros"
export function caminho(lista, id, sep = ' › ') {
  const partes = []; const visto = new Set();
  let x = lista.find(i => i.id === id);
  while (x && !visto.has(x.id)) { visto.add(x.id); partes.unshift(x.nome); x = x.pai ? lista.find(i => i.id === x.pai) : null; }
  return partes.join(sep);
}
// Opções de <select> com recuo por nível.
export function opcoesArvore(lista) {
  return emArvore(lista).map(x => ({ id: x.id, nome: '   '.repeat(x.nivel) + (x.nivel ? '└ ' : '') + x.nome }));
}

// --- Itens de checklist ----------------------------------------------------------
export const TIPOS_RESPOSTA = [
  { id: 'conforme', nome: 'Conforme / Não conforme' },
  { id: 'medida',   nome: 'Medida (valor numérico)' },
  { id: 'escolha',  nome: 'Lista de opções' },
  { id: 'texto',    nome: 'Texto livre' },
];
export const respostaNome = nomeDe(TIPOS_RESPOSTA);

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

// --- Utilitários de normalização (mesma forma nos dois provedores e nas rules) -------------
const txt = (v, max) => String(v ?? '').trim().slice(0, max);
const num = (v) => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
const inteiro = (v, min, max, padrao) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : padrao; };
const listaOpcoes = (v) => (Array.isArray(v) ? v : String(v || '').split(';')).map(o => txt(o, 40)).filter(Boolean).slice(0, 20);
export const novoIdItem = (p = 'i') => p + Math.random().toString(36).slice(2, 8);

// =============================================================================
// PADRÕES DA SENG
// =============================================================================

// --- Classes de ativo: a "ficha-modelo" de cada tipo de equipamento/instalação ---
export const CRITICIDADES = [
  { id: 'baixa', nome: 'Baixa' },
  { id: 'media', nome: 'Média' },
  { id: 'alta',  nome: 'Alta' },
];
export const criticidadeNome = nomeDe(CRITICIDADES);
export const TIPOS_CAMPO = [
  { id: 'texto',   nome: 'Texto' },
  { id: 'numero',  nome: 'Número' },
  { id: 'data',    nome: 'Data' },
  { id: 'escolha', nome: 'Lista de opções' },
];

export function normalizarClasse(c) {
  return {
    nome: txt(c.nome, 120),
    sigla: txt(c.sigla, 6).toUpperCase().replace(/[^A-Z0-9]/g, ''),
    disciplina: DISCIPLINAS.includes(c.disciplina) ? c.disciplina : null,
    pai: c.pai || null,
    criticidade: CRITICIDADES.some(x => x.id === c.criticidade) ? c.criticidade : 'media',
    descricao: txt(c.descricao, 600),
    ativa: c.ativa !== false,
    campos: (c.campos || []).slice(0, 30).map(f => {
      const tipo = TIPOS_CAMPO.some(x => x.id === f.tipo) ? f.tipo : 'texto';
      return { id: f.id || novoIdItem('f'), rotulo: txt(f.rotulo, 60), tipo,
        unidade: tipo === 'numero' ? txt(f.unidade, 20) : '',
        opcoes: tipo === 'escolha' ? listaOpcoes(f.opcoes) : [],
        obrigatorio: !!f.obrigatorio };
    }),
    modelos: [...new Set((c.modelos || []).filter(Boolean))].slice(0, 30),
  };
}
export function validarClasse(c, todas = [], id = null) {
  if (!c.nome) return 'Informe o nome da classe.';
  if (c.sigla.length < 2) return 'Informe a sigla (2 a 6 letras ou números) — ela compõe o código dos ativos.';
  if (todas.some(x => x.id !== id && x.sigla === c.sigla)) return `A sigla ${c.sigla} já é usada por outra classe.`;
  if (id && c.pai && descendentes(todas, id).has(c.pai)) return 'A classe superior não pode ser a própria classe nem uma subclasse dela.';
  if (c.campos.some(f => !f.rotulo)) return 'Há campo da ficha sem nome.';
  if (c.campos.some(f => f.tipo === 'escolha' && f.opcoes.length < 2)) return 'Campo do tipo lista precisa de ao menos duas opções (separe com ponto e vírgula).';
  const rot = c.campos.map(f => f.rotulo.toLowerCase());
  if (new Set(rot).size !== rot.length) return 'Há campos da ficha com o mesmo nome.';
  return null;
}

// --- Modelos de verificação (checklists com periodicidade) -----------------------
export function normalizarModelo(m) {
  return {
    nome: txt(m.nome, 120),
    disciplina: DISCIPLINAS.includes(m.disciplina) ? m.disciplina : null,
    periodicidade: {
      n: inteiro(m.periodicidade?.n, 1, 120, 1),
      unidade: ['dia', 'mes', 'ano'].includes(m.periodicidade?.unidade) ? m.periodicidade.unidade : 'mes',
    },
    baseNormativa: txt(m.baseNormativa, 300),
    orientacoes: txt(m.orientacoes, 2000),
    itens: (m.itens || []).slice(0, 80).map(i => {
      const resposta = TIPOS_RESPOSTA.some(x => x.id === i.resposta) ? i.resposta : 'conforme';
      return {
        id: i.id || novoIdItem(),
        grupo: txt(i.grupo, 60),
        texto: txt(i.texto, 300),
        ajuda: txt(i.ajuda, 300),
        resposta,
        unidade: resposta === 'medida' ? txt(i.unidade, 20) : '',
        min: resposta === 'medida' ? num(i.min) : null,
        max: resposta === 'medida' ? num(i.max) : null,
        opcoes: resposta === 'escolha' ? listaOpcoes(i.opcoes) : [],
        exigeFoto: !!i.exigeFoto,
        geraOS: resposta === 'texto' ? false : i.geraOS !== false,
      };
    }),
  };
}
export function validarModelo(m) {
  if (!m.nome) return 'Informe o nome do modelo.';
  if (m.itens.some(i => !i.texto)) return 'Há item de verificação sem descrição.';
  if (m.itens.some(i => i.resposta === 'escolha' && i.opcoes.length < 2)) return 'Item do tipo lista precisa de ao menos duas opções (separe com ponto e vírgula).';
  if (m.itens.some(i => i.min !== null && i.max !== null && i.min > i.max)) return 'Há item com faixa admissível invertida (mínimo maior que o máximo).';
  return null;
}
// Faixa admissível de um item de medida → 'conforme' | 'nao_conforme' | null (sem faixa).
export function avaliarMedida(item, valor) {
  const v = num(valor);
  if (v === null || (item.min === null && item.max === null) || (item.min === undefined && item.max === undefined)) return null;
  if (item.min !== null && item.min !== undefined && v < item.min) return 'nao_conforme';
  if (item.max !== null && item.max !== undefined && v > item.max) return 'nao_conforme';
  return 'conforme';
}
export function rotuloFaixa(i) {
  if (i.resposta !== 'medida') return '';
  const u = i.unidade ? ' ' + i.unidade : '';
  if (i.min !== null && i.min !== undefined && i.max !== null && i.max !== undefined) return `${i.min} a ${i.max}${u}`;
  if (i.min !== null && i.min !== undefined) return `mín. ${i.min}${u}`;
  if (i.max !== null && i.max !== undefined) return `máx. ${i.max}${u}`;
  return i.unidade || '';
}
// Situação de exibição de uma versão de modelo.
export function situacaoModelo(m) {
  if (m.status === 'rascunho') return { id: 'rascunho', nome: 'Rascunho', cor: 'st-analise' };
  if (m.status === 'arquivado') return { id: 'arquivado', nome: 'Arquivado', cor: 'st-suspenso' };
  return m.vigente ? { id: 'vigente', nome: 'Vigente', cor: 'st-atendimento' }
    : { id: 'substituido', nome: 'Substituído', cor: 'st-concluido' };
}

// --- Fluxos de ordem de serviço (etapas, responsáveis e prazos) -------------------
export const TIPOS_OS = [
  { id: 'corretiva',   nome: 'Corretiva' },
  { id: 'preventiva',  nome: 'Preventiva (originada de verificação)' },
  { id: 'emergencial', nome: 'Emergencial' },
  { id: 'melhoria',    nome: 'Melhoria / adequação' },
];
export const tipoOSNome = nomeDe(TIPOS_OS);
export const PRIORIDADES_OS = [
  { id: 'baixa',   nome: 'Baixa' },
  { id: 'media',   nome: 'Média' },
  { id: 'alta',    nome: 'Alta' },
  { id: 'critica', nome: 'Crítica' },
];
export const ACOES_ETAPA = [
  { id: 'triagem',      nome: 'Triagem',                    responsavel: 'gestor' },
  { id: 'planejamento', nome: 'Planejamento',               responsavel: 'planejador' },
  { id: 'aprovacao',    nome: 'Aprovação',                  responsavel: 'gestor' },
  { id: 'consultoria',  nome: 'Consultoria da Engenharia',  responsavel: 'engenharia' },
  { id: 'execucao',     nome: 'Execução',                   responsavel: 'manutencao' },
  { id: 'validacao',    nome: 'Validação do serviço',       responsavel: 'gestor' },
  { id: 'encerramento', nome: 'Encerramento',               responsavel: 'gestor' },
];
export const acaoNome = nomeDe(ACOES_ETAPA);
export const RESPONSAVEIS_ETAPA = [
  { id: 'gestor',     nome: 'Gestor do campus (Prefeito/DIAD)' },
  { id: 'planejador', nome: 'Planejador da empresa' },
  { id: 'manutencao', nome: 'Equipe de manutenção' },
  { id: 'engenharia', nome: 'Seção de Engenharia' },
];
export const responsavelNome = nomeDe(RESPONSAVEIS_ETAPA);

const etapa = (acao, nome, prazoDias, extra = {}) => {
  const a = ACOES_ETAPA.find(x => x.id === acao);
  return { id: novoIdItem('e'), nome: nome || a.nome, acao, responsavel: a.responsavel, prazoDias, opcional: false, exigeEvidencia: false, ...extra };
};
// Ponto de partida ao criar um fluxo — a Chefia ajusta à vontade.
export function etapasSugeridas(tipoOS) {
  if (tipoOS === 'emergencial') return [
    etapa('execucao', 'Atendimento imediato', 1, { exigeEvidencia: true }),
    etapa('validacao', null, 2),
    etapa('encerramento', null, 2),
  ];
  return [
    etapa('triagem', null, 2),
    etapa('planejamento', null, 5),
    etapa('consultoria', null, 10, { opcional: true }),
    etapa('aprovacao', 'Aprovação do planejamento', 3),
    etapa('execucao', null, 15, { exigeEvidencia: true }),
    etapa('validacao', null, 5),
    etapa('encerramento', null, 2),
  ];
}
export function normalizarFluxo(f) {
  const p = f.prazos || {};
  return {
    nome: txt(f.nome, 120),
    tipoOS: TIPOS_OS.some(x => x.id === f.tipoOS) ? f.tipoOS : '',
    descricao: txt(f.descricao, 600),
    situacao: ['rascunho', 'vigente', 'arquivado'].includes(f.situacao) ? f.situacao : 'rascunho',
    prazos: Object.fromEntries(PRIORIDADES_OS.map(x => [x.id, inteiro(p[x.id], 0, 730, 0)])),
    etapas: (f.etapas || []).slice(0, 15).map(e => {
      const acao = ACOES_ETAPA.some(x => x.id === e.acao) ? e.acao : 'execucao';
      return {
        id: e.id || novoIdItem('e'),
        nome: txt(e.nome, 80),
        acao,
        responsavel: acao === 'consultoria' ? 'engenharia' : (RESPONSAVEIS_ETAPA.some(x => x.id === e.responsavel) ? e.responsavel : 'gestor'),
        prazoDias: inteiro(e.prazoDias, 0, 365, 0),
        opcional: !!e.opcional,
        exigeEvidencia: !!e.exigeEvidencia,
      };
    }),
  };
}
export function validarFluxo(f) {
  if (!f.nome) return 'Informe o nome do fluxo.';
  if (!f.tipoOS) return 'Selecione o tipo de ordem de serviço.';
  if (f.etapas.length < 2) return 'O fluxo precisa de ao menos duas etapas.';
  if (f.etapas.some(e => !e.nome)) return 'Há etapa sem nome.';
  if (!f.etapas.some(e => e.acao === 'execucao')) return 'O fluxo precisa de uma etapa de execução.';
  const ultima = f.etapas[f.etapas.length - 1];
  if (ultima.acao !== 'encerramento') return 'A última etapa deve ser o encerramento.';
  if (ultima.opcional || f.etapas.find(e => e.acao === 'execucao' && !e.opcional) === undefined) return 'Execução e encerramento não podem ser opcionais.';
  return null;
}
export const prazoEtapas = (f, comOpcionais = false) => (f.etapas || []).filter(e => comOpcionais || !e.opcional).reduce((s, e) => s + (e.prazoDias || 0), 0);
export function situacaoFluxo(f) {
  if (f.situacao === 'vigente') return { id: 'vigente', nome: 'Vigente', cor: 'st-atendimento' };
  if (f.situacao === 'arquivado') return { id: 'arquivado', nome: 'Arquivado', cor: 'st-suspenso' };
  return { id: 'rascunho', nome: 'Rascunho', cor: 'st-analise' };
}

// =============================================================================
// CADASTROS DO CAMPUS
// =============================================================================

// --- Locais (árvore livre: edificação, bloco, pavimento, ambiente…) --------------
export const TIPOS_LOCAL = [
  { id: 'edificacao', nome: 'Edificação' },
  { id: 'bloco',      nome: 'Bloco' },
  { id: 'pavimento',  nome: 'Pavimento' },
  { id: 'ala',        nome: 'Ala / setor' },
  { id: 'ambiente',   nome: 'Ambiente' },
  { id: 'externa',    nome: 'Área externa' },
  { id: 'outro',      nome: 'Outro' },
];
export const tipoLocalNome = nomeDe(TIPOS_LOCAL);
export function normalizarLocal(l) {
  return {
    campus: txt(l.campus, 8),
    nome: txt(l.nome, 120),
    tipo: TIPOS_LOCAL.some(x => x.id === l.tipo) ? l.tipo : 'outro',
    codigo: txt(l.codigo, 20).toUpperCase(),
    pai: l.pai || null,
    obs: txt(l.obs, 600),
  };
}
export function validarLocal(l, todos = [], id = null) {
  if (!l.campus) return 'Selecione o campus.';
  if (!l.nome) return 'Informe o nome do local.';
  if (l.pai) {
    const pai = todos.find(x => x.id === l.pai);
    if (!pai || pai.campus !== l.campus) return 'O local superior precisa ser do mesmo campus.';
    if (id && descendentes(todos, id).has(l.pai)) return 'O local superior não pode ser o próprio local nem um local dentro dele.';
  }
  if (todos.some(x => x.id !== id && x.campus === l.campus && (x.pai || null) === l.pai && x.nome.toLowerCase() === l.nome.toLowerCase()))
    return 'Já existe um local com esse nome no mesmo nível.';
  return null;
}

// --- Ativos (estruturas, instalações e equipamentos) -----------------------------
export const SITUACOES_ATIVO = [
  { id: 'operacao',   nome: 'Em operação',   cor: 'st-atendimento' },
  { id: 'manutencao', nome: 'Em manutenção', cor: 'st-analise' },
  { id: 'desativado', nome: 'Desativado',    cor: 'st-suspenso' },
];
export const situacaoAtivo = (id) => SITUACOES_ATIVO.find(x => x.id === id) || SITUACOES_ATIVO[0];

export function normalizarAtivo(a) {
  const ficha = {};
  for (const [k, v] of Object.entries(a.ficha || {}).slice(0, 30)) { const val = txt(v, 200); if (val) ficha[txt(k, 20)] = val; }
  return {
    campus: txt(a.campus, 8),
    nome: txt(a.nome, 120),
    classe: txt(a.classe, 40),
    codigo: txt(a.codigo, 40).toUpperCase(),
    localId: a.localId || null,
    localDetalhe: txt(a.localDetalhe, 160),
    pai: a.pai || null,
    criticidade: CRITICIDADES.some(x => x.id === a.criticidade) ? a.criticidade : 'media',
    situacao: SITUACOES_ATIVO.some(x => x.id === a.situacao) ? a.situacao : 'operacao',
    identificacao: txt(a.identificacao, 60),
    fabricante: txt(a.fabricante, 120),
    modelo: txt(a.modelo, 120),
    serie: txt(a.serie, 80),
    instaladoEm: a.instaladoEm ? Number(a.instaladoEm) : null,
    garantiaAte: a.garantiaAte ? Number(a.garantiaAte) : null,
    obs: txt(a.obs, 2000),
    ficha,
    planos: (a.planos || []).filter(p => p.familia && p.dataBase).slice(0, 12)
      .map(p => ({ familia: p.familia, dataBase: Number(p.dataBase), desde: p.desde ? Number(p.desde) : null })),
  };
}
export function validarAtivo(a, classe = null, todos = [], id = null) {
  if (!a.campus) return 'Selecione o campus.';
  if (!a.classe) return 'Selecione a classe do ativo.';
  if (!a.nome) return 'Informe o nome do ativo.';
  if (a.codigo && todos.some(x => x.id !== id && x.campus === a.campus && x.codigo === a.codigo)) return `O código ${a.codigo} já está em uso neste campus.`;
  if (id && a.pai && descendentes(todos, id).has(a.pai)) return 'O ativo principal não pode ser o próprio ativo nem um componente dele.';
  for (const f of (classe?.campos || [])) if (f.obrigatorio && !a.ficha[f.id]) return `Preencha “${f.rotulo}” na ficha técnica.`;
  const fams = a.planos.map(p => p.familia);
  if (new Set(fams).size !== fams.length) return 'O mesmo modelo foi associado mais de uma vez.';
  return null;
}
// Código automático: CAMPUS-SIGLA-NNN (sequencial por campus e classe).
export function proximoCodigo(ativos, campus, sigla) {
  const prefixo = `${campus}-${sigla || 'ATV'}-`;
  let maior = 0;
  for (const a of ativos) if (a.campus === campus && (a.codigo || '').startsWith(prefixo)) {
    const n = parseInt(a.codigo.slice(prefixo.length), 10);
    if (Number.isFinite(n) && n > maior) maior = n;
  }
  return prefixo + String(maior + 1).padStart(3, '0');
}

export function normalizarEmpresa(e) {
  const c = e.contrato || {};
  return {
    cnpj: soDigitos(e.cnpj),
    nome: txt(e.nome, 160),
    contrato: { numero: txt(c.numero, 40), processoSuap: txt(c.processoSuap, 40), vigenciaFim: c.vigenciaFim ? Number(c.vigenciaFim) : null },
  };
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

// =============================================================================
// VERIFICAÇÕES (fase 2) — agenda de vencimentos e execução dos checklists
// =============================================================================
// Uma verificação = um modelo aplicado a um ativo em um ciclo da grade. O id é
// determinístico (ativo + família + ciclo): não há duas execuções do mesmo ciclo.
export const idVerificacao = (ativoId, familia, k) => `${ativoId}_${familia}_${k}`;

export const RESPOSTAS = [
  { id: 'conforme',     nome: 'Conforme',      cor: 'st-atendimento' },
  { id: 'nao_conforme', nome: 'Não conforme',  cor: 'st-cancelado' },
  { id: 'na',           nome: 'Não se aplica', cor: 'st-suspenso' },
];
export const ESTADOS_AGENDA = [
  { id: 'atrasada',  nome: 'Atrasada',     cor: 'st-cancelado' },
  { id: 'hoje',      nome: 'Vence hoje',   cor: 'st-analise' },
  { id: 'andamento', nome: 'Em andamento', cor: 'st-analise' },
  { id: 'proxima',   nome: 'Programada',   cor: 'st-suspenso' },
  { id: 'concluida', nome: 'Concluída',    cor: 'st-atendimento' },
];
export const estadoAgenda = (id) => ESTADOS_AGENDA.find(x => x.id === id) || ESTADOS_AGENDA[3];
const DIA_MS = 86400000;

// Agenda: para cada ativo em uso × modelo associado, o ciclo vigente da grade e,
// se ele já foi cumprido (ou a data-base ainda não chegou), o próximo dentro da
// janela. `verificacoes` = execuções já registradas.
//   estado: atrasada | hoje | andamento | proxima | concluida
const periodoDias = (p) => (p.unidade === 'dia' ? 1 : p.unidade === 'mes' ? 30 : 365) * p.n;
// Tolerância para ANTECIPAR a verificação: até 7 dias antes da data prevista,
// limitada à metade do período (uma verificação semanal antecipa até 3 dias).
export const toleranciaDias = (p) => Math.min(7, Math.floor(periodoDias(p) / 2));

export function agendaVerificacoes(ativos, modelos, verificacoes, agora = Date.now(), janelaDias = 30) {
  const hoje = inicioDoDia(agora);
  const porId = new Map(verificacoes.map(v => [v.id, v]));
  const vigente = new Map(modelos.filter(m => m.vigente).map(m => [m.familia, m]));
  const saida = []; const vistos = new Set();
  for (const ativo of ativos) {
    if (ativo.situacao === 'desativado') continue;
    for (const plano of (ativo.planos || [])) {
      const modelo = vigente.get(plano.familia);
      if (!modelo) continue;
      const p = modelo.periodicidade;
      const base = inicioDoDia(plano.dataBase);
      const g = gradeVerificacao(plano.dataBase, p, agora);
      const tol = toleranciaDias(p);
      const item = (k, prevista, estado, verificacao = null) => {
        const id = idVerificacao(ativo.id, plano.familia, k);
        vistos.add(id);
        const dias = Math.round((prevista - hoje) / DIA_MS);
        return { id, ativo, modelo, familia: plano.familia, k, prevista, venceEm: somaPeriodo(base, p, k + 1), estado, verificacao, dias,
          antecipavel: estado === 'proxima' && dias <= tol };
      };
      // Estado do ciclo k: o registro existente manda; sem registro, vale `semRegistro`.
      const ciclo = (k, prevista, semRegistro) => {
        const v = porId.get(idVerificacao(ativo.id, plano.familia, k));
        if (!v) return item(k, prevista, semRegistro);
        if (v.status === 'concluida' || v.status === 'andamento') return item(k, prevista, v.status, v);
        return null;                                    // não realizada: fora da agenda (fica no histórico)
      };
      const programar = (k) => {
        const data = somaPeriodo(base, p, k);
        if (data - hoje > janelaDias * DIA_MS) return;
        const e = ciclo(k, data, 'proxima');
        if (e) saida.push(e);
      };
      if (g.prevista === null) { programar(0); continue; }
      const atual = ciclo(g.k, g.prevista, g.prevista === hoje ? 'hoje' : 'atrasada');
      if (atual) saida.push(atual);
      if (!atual || atual.estado === 'concluida') programar(g.k + 1);
    }
  }
  // Execuções iniciadas em ciclos já vencidos seguem na agenda até serem concluídas ou descartadas.
  for (const v of verificacoes) {
    if (v.status !== 'andamento' || vistos.has(v.id)) continue;
    const ativo = ativos.find(a => a.id === v.ativoId);
    const modelo = modelos.find(m => m.id === v.modeloId);
    if (ativo && modelo) saida.push({ id: v.id, ativo, modelo, familia: v.familia, k: v.k, prevista: v.prevista, venceEm: v.venceEm || null,
      estado: 'andamento', verificacao: v, dias: Math.round((v.prevista - hoje) / DIA_MS), antecipavel: false });
  }
  const ordem = { atrasada: 0, hoje: 1, andamento: 2, proxima: 3, concluida: 4 };
  return saida.sort((a, b) => ordem[a.estado] - ordem[b.estado] || a.prevista - b.prevista || (a.ativo.nome || '').localeCompare(b.ativo.nome || '', 'pt-BR'));
}

// Ciclos ENCERRADOS sem execução — viram registros permanentes "não realizada"
// (evidência para a estatística de cumprimento). Conta o ciclo cuja janela fechou
// (a data seguinte da grade chegou), sem nenhum registro, e só a partir do momento
// em que o modelo foi associado ao ativo (`desde`) — uma data-base retroativa não
// cria faltas anteriores ao cadastro.
export function ciclosPerdidos(ativos, modelos, verificacoes, agora = Date.now(), limite = 300) {
  const ids = new Set(verificacoes.map(v => v.id));
  const vigente = new Map(modelos.filter(m => m.vigente).map(m => [m.familia, m]));
  const saida = [];
  for (const ativo of ativos) {
    if (ativo.situacao === 'desativado') continue;
    for (const plano of (ativo.planos || [])) {
      const modelo = vigente.get(plano.familia);
      if (!modelo) continue;
      const p = modelo.periodicidade;
      const base = inicioDoDia(plano.dataBase);
      const g = gradeVerificacao(plano.dataBase, p, agora);
      if (g.prevista === null) continue;
      const desde = plano.desde || ativo.criadoEm || 0;
      for (let k = g.k - 1; k >= 0 && saida.length < limite; k--) {
        const venceEm = somaPeriodo(base, p, k + 1);
        if (venceEm <= desde) break;
        const id = idVerificacao(ativo.id, plano.familia, k);
        if (!ids.has(id)) saida.push({ id, ativo, modelo, familia: plano.familia, k, prevista: somaPeriodo(base, p, k), venceEm });
      }
    }
  }
  return saida;
}

// Situação de um registro para a estatística: no_prazo | atraso | nao_realizada | andamento.
export function desfechoVerificacao(v) {
  if (v.status === 'nao_realizada') return 'nao_realizada';
  if (v.status !== 'concluida') return 'andamento';
  return v.venceEm && v.concluidaEm >= v.venceEm ? 'atraso' : 'no_prazo';
}
export const DESFECHOS = [
  { id: 'no_prazo',      nome: 'Realizada no prazo',    cor: 'st-atendimento' },
  { id: 'atraso',        nome: 'Realizada com atraso',  cor: 'st-analise' },
  { id: 'nao_realizada', nome: 'Não realizada',         cor: 'st-cancelado' },
  { id: 'andamento',     nome: 'Em andamento',          cor: 'st-recebido' },
];
export const desfechoInfo = (id) => DESFECHOS.find(x => x.id === id) || DESFECHOS[3];
// Indicadores de cumprimento das verificações previstas no período [de, ate].
export function indicadoresVerificacoes(verificacoes, de, ate) {
  const r = { previstas: 0, no_prazo: 0, atraso: 0, nao_realizada: 0, andamento: 0, cumprimento: null };
  for (const v of verificacoes) {
    if (v.prevista < de || v.prevista > ate) continue;
    r.previstas++; r[desfechoVerificacao(v)]++;
  }
  const fechadas = r.no_prazo + r.atraso + r.nao_realizada;
  r.cumprimento = fechadas ? Math.round(100 * (r.no_prazo + r.atraso) / fechadas) : null;
  return r;
}
// Documento "não realizada" de um ciclo perdido (ver ciclosPerdidos).
export function registroNaoRealizada(c, user, agora = Date.now()) {
  return { campus: c.ativo.campus, ativoId: c.ativo.id, ativoNome: c.ativo.nome, ativoCodigo: c.ativo.codigo || '', classe: c.ativo.classe, localId: c.ativo.localId || null,
    familia: c.familia, modeloId: c.modelo.id, modeloNome: c.modelo.nome, k: c.k, prevista: c.prevista, venceEm: c.venceEm, status: 'nao_realizada', respostas: {}, obsGeral: '',
    registradaEm: agora, iniciadaPor: { uid: user.uid, nome: user.nome || '', role: user.role }, atualizadoEm: agora };
}

// Resposta de um item, na forma gravada. r = marcação de quem executa
// (conforme | nao_conforme | na); valor/opcao/texto conforme o tipo do item.
export function normalizarResposta(item, r = {}) {
  const fotos = (r.fotos || []).filter(f => f && f.path).slice(0, 6).map(f => ({ path: String(f.path), url: String(f.url || ''), nome: txt(f.nome, 80) }));
  return {
    r: RESPOSTAS.some(x => x.id === r.r) ? r.r : null,
    valor: item.resposta === 'medida' ? num(r.valor) : null,
    opcao: item.resposta === 'escolha' && (item.opcoes || []).includes(r.opcao) ? r.opcao : '',
    texto: item.resposta === 'texto' ? txt(r.texto, 600) : '',
    obs: txt(r.obs, 600),
    fotos,
  };
}
// Resultado do item: conforme | nao_conforme | na | null (ainda não respondido).
// Em medida com faixa admissível, a faixa decide; nos demais, vale a marcação.
export function resultadoItem(item, r) {
  if (!r) return null;
  if (r.r === 'na') return 'na';
  if (item.resposta === 'medida') {
    if (r.valor === null || r.valor === undefined || r.valor === '') return null;
    return avaliarMedida(item, r.valor) || (r.r === 'nao_conforme' ? 'nao_conforme' : 'conforme');
  }
  if (item.resposta === 'escolha') return r.opcao ? (r.r === 'nao_conforme' ? 'nao_conforme' : 'conforme') : null;
  if (item.resposta === 'texto') return r.texto ? 'conforme' : null;
  return r.r === 'conforme' || r.r === 'nao_conforme' ? r.r : null;
}
export function resumoVerificacao(modelo, respostas = {}) {
  const res = { total: (modelo.itens || []).length, respondidos: 0, conformes: 0, naoConformes: 0, na: 0 };
  for (const i of (modelo.itens || [])) {
    const x = resultadoItem(i, respostas[i.id]);
    if (!x) continue;
    res.respondidos++;
    if (x === 'conforme') res.conformes++; else if (x === 'nao_conforme') res.naoConformes++; else res.na++;
  }
  return res;
}
// O que falta para concluir (lista de mensagens; vazia = pode concluir).
export function faltasVerificacao(modelo, respostas = {}) {
  const faltas = [];
  (modelo.itens || []).forEach((i, n) => {
    const r = respostas[i.id];
    const x = resultadoItem(i, r);
    const rot = `Item ${n + 1}`;
    if (!x) { faltas.push(`${rot}: sem resposta.`); return; }
    if (x === 'nao_conforme' && !(r.obs || '').trim()) faltas.push(`${rot}: descreva a não conformidade na observação.`);
    if (i.exigeFoto && x !== 'na' && !(r.fotos || []).length) faltas.push(`${rot}: foto obrigatória.`);
  });
  return faltas;
}
// Não conformidades de uma execução — viram pendências (e, na fase 3, ordens de serviço).
export function naoConformidades(modelo, respostas = {}) {
  return (modelo.itens || []).filter(i => resultadoItem(i, respostas[i.id]) === 'nao_conforme').map(i => {
    const r = respostas[i.id];
    const detalhe = i.resposta === 'medida' ? `${r.valor}${i.unidade ? ' ' + i.unidade : ''}` : (i.resposta === 'escolha' ? r.opcao : '');
    return { itemId: i.id, texto: i.texto, detalhe, obs: r.obs || '', geraOS: i.geraOS !== false, situacao: 'aberta', osId: null };
  });
}
// Quem executa verificações em um campus: equipe e planejador vinculados, o
// gestor do campus e a Chefia. `campiVis` = campi do usuário no módulo (null = todos).
export function podeExecutarVerificacao(user, campus, campiVis) {
  if (!user || !campus) return false;
  if (['chefe', 'admin'].includes(user.role)) return true;
  if (user.role === 'campus' || PAPEIS_EXTERNOS.includes(user.role)) return Array.isArray(campiVis) && campiVis.includes(campus);
  return false;
}

// =============================================================================
// ORDENS DE SERVIÇO (fase 3)
// A OS nasce com uma CÓPIA das etapas do fluxo vigente do seu tipo — mudar o
// fluxo depois não altera ordens em andamento. Cada etapa tem um responsável;
// só ele (ou o gestor do campus, como fiscal, e a Chefia) a conclui ou devolve.
// As funções de transição devolvem o PATCH a gravar e lançam Error se inválidas.
// =============================================================================
export const STATUS_OS = [
  { id: 'andamento', nome: 'Em andamento', cor: 'st-analise' },
  { id: 'pausada',   nome: 'Pausada',      cor: 'st-suspenso' },
  { id: 'concluida', nome: 'Encerrada',    cor: 'st-atendimento' },
  { id: 'cancelada', nome: 'Cancelada',    cor: 'st-cancelado' },
];
export const statusOS = (id) => STATUS_OS.find(x => x.id === id) || STATUS_OS[0];
export const prioridadeNome = nomeDe(PRIORIDADES_OS);
export const osAberta = (os) => os.status === 'andamento' || os.status === 'pausada';

// Número = id do documento: OS + ano + campus + sequencial (por campus e ano).
export function numeroOS(ordens, campus, agora = Date.now(), salto = 0) {
  const prefixo = `OS${new Date(agora).getFullYear()}${campus}`;
  let maior = 0;
  for (const o of ordens) if ((o.id || '').startsWith(prefixo)) { const n = parseInt(o.id.slice(prefixo.length), 10); if (Number.isFinite(n) && n > maior) maior = n; }
  return prefixo + String(maior + 1 + salto).padStart(3, '0');
}
export function normalizarOS(o) {
  return {
    campus: txt(o.campus, 8),
    tipoOS: TIPOS_OS.some(x => x.id === o.tipoOS) ? o.tipoOS : '',
    titulo: txt(o.titulo, 140),
    descricao: txt(o.descricao, 3000),
    prioridade: PRIORIDADES_OS.some(x => x.id === o.prioridade) ? o.prioridade : 'media',
    ativoId: o.ativoId || null,
    localId: o.localId || null,
    localDetalhe: txt(o.localDetalhe, 160),
  };
}
export function validarOS(o) {
  if (!o.campus) return 'Selecione o campus.';
  if (!o.tipoOS) return 'Selecione o tipo de ordem de serviço.';
  if (!o.titulo) return 'Informe o título da ordem de serviço.';
  if (!o.descricao) return 'Descreva o serviço a executar.';
  if (!o.ativoId && !o.localId) return 'Indique o ativo ou o local do serviço.';
  return null;
}
export const eventoOS = (tipo, texto, user, ts = Date.now()) => ({ ts, tipo, texto: txt(texto, 1000), uid: user.uid, nome: user.nome || '', role: user.role });

// Documento da OS (sem o id): dados normalizados + cópia das etapas do fluxo.
export function montarOS(dados, fluxo, ativo, user, agora = Date.now(), origem = null) {
  const dias = (fluxo.prazos || {})[dados.prioridade] || 0;
  return {
    ...dados,
    localId: dados.localId || (ativo && ativo.localId) || null,
    ativoNome: ativo ? ativo.nome : '', ativoCodigo: ativo ? (ativo.codigo || '') : '', classe: ativo ? ativo.classe : '',
    status: 'andamento', fluxoId: fluxo.id, fluxoNome: fluxo.nome,
    etapas: fluxo.etapas.map((e, i) => ({ id: e.id, nome: e.nome, acao: e.acao, responsavel: e.responsavel, prazoDias: e.prazoDias || 0, opcional: !!e.opcional, exigeEvidencia: !!e.exigeEvidencia,
      situacao: i === 0 ? 'atual' : 'pendente', iniciadaEm: i === 0 ? agora : null, concluidaEm: null, por: null, obs: '' })),
    etapaAtual: 0,
    prazoEm: dias ? agora + dias * DIA_MS : null,
    origem: origem || { tipo: 'manual' },
    abertaEm: agora, abertaPor: { uid: user.uid, nome: user.nome || '', role: user.role },
    historico: [eventoOS('abertura', 'Ordem de serviço aberta', user, agora)],
    evidencias: [], atualizadoEm: agora,
  };
}
export const etapaAtualOS = (os) => (os.etapas || [])[os.etapaAtual] || null;
// Próxima etapa, se for opcional (quem conclui a atual decide entre seguir para ela ou dispensá-la).
export const proximaOpcionalOS = (os) => { const p = (os.etapas || [])[os.etapaAtual + 1]; return p && p.opcional ? p : null; };

export function avancarOS(os, user, { obs = '', dispensarOpcional = false } = {}, agora = Date.now()) {
  if (os.status !== 'andamento') throw new Error('A ordem de serviço não está em andamento.');
  const i = os.etapaAtual; const e = os.etapas[i];
  if (e.exigeEvidencia && !(os.evidencias || []).some(x => x.etapaId === e.id)) throw new Error('Anexe ao menos uma evidência desta etapa antes de concluí-la.');
  const etapas = os.etapas.map(x => ({ ...x }));
  etapas[i] = { ...e, situacao: 'concluida', concluidaEm: agora, por: { uid: user.uid, nome: user.nome || '' }, obs: txt(obs, 1000) };
  const hist = [eventoOS('etapa', `Etapa concluída: ${e.nome}${obs ? ' — ' + obs : ''}`, user, agora)];
  let j = i + 1;
  while (dispensarOpcional && j < etapas.length && etapas[j].opcional) {
    etapas[j] = { ...etapas[j], situacao: 'pulada' };
    hist.push(eventoOS('etapa', `Etapa dispensada: ${etapas[j].nome}`, user, agora));
    j++;
  }
  if (j >= etapas.length)
    return { etapas, status: 'concluida', encerradaEm: agora, historico: [...os.historico, ...hist, eventoOS('encerramento', 'Ordem de serviço encerrada', user, agora)], atualizadoEm: agora };
  etapas[j] = { ...etapas[j], situacao: 'atual', iniciadaEm: agora };
  return { etapas, etapaAtual: j, historico: [...os.historico, ...hist], atualizadoEm: agora };
}
// Devolve à última etapa concluída (ex.: planejamento reprovado, serviço não validado).
export function devolverOS(os, user, motivo, agora = Date.now()) {
  if (os.status !== 'andamento') throw new Error('A ordem de serviço não está em andamento.');
  const m = txt(motivo, 1000);
  if (!m) throw new Error('Informe o motivo da devolução.');
  const i = os.etapaAtual;
  let p = i - 1;
  while (p >= 0 && (os.etapas[p].situacao !== 'concluida' || os.etapas[p].acao === 'consultoria')) p--;   // a consultoria é parecer: a devolução volta a quem decide
  if (p < 0) throw new Error('Não há etapa anterior para devolver.');
  const etapas = os.etapas.map((x, n) => (n > p ? { ...x, situacao: 'pendente', iniciadaEm: null, concluidaEm: null, por: null } : { ...x }));
  etapas[p] = { ...etapas[p], situacao: 'atual', iniciadaEm: agora, concluidaEm: null, por: null };
  return { etapas, etapaAtual: p, atualizadoEm: agora,
    historico: [...os.historico, eventoOS('devolucao', `Devolvida de “${os.etapas[i].nome}” para “${etapas[p].nome}”: ${m}`, user, agora)] };
}
const mudarStatusOS = (os, user, de, para, tipo, rotulo, motivo, agora, exigeMotivo = true) => {
  if (!de.includes(os.status)) throw new Error('Operação não disponível na situação atual da ordem de serviço.');
  const m = txt(motivo, 1000);
  if (exigeMotivo && !m) throw new Error('Informe o motivo.');
  return { status: para, atualizadoEm: agora, ...(para === 'cancelada' ? { encerradaEm: agora } : {}),
    historico: [...os.historico, eventoOS(tipo, `${rotulo}${m ? ': ' + m : ''}`, user, agora)] };
};
export const pausarOS = (os, user, motivo, agora = Date.now()) => mudarStatusOS(os, user, ['andamento'], 'pausada', 'pausa', 'Ordem pausada', motivo, agora);
export const retomarOS = (os, user, motivo = '', agora = Date.now()) => mudarStatusOS(os, user, ['pausada'], 'andamento', 'retomada', 'Ordem retomada', motivo, agora, false);
export const cancelarOS = (os, user, motivo, agora = Date.now()) => mudarStatusOS(os, user, ['andamento', 'pausada'], 'cancelada', 'cancelamento', 'Ordem cancelada', motivo, agora);
export function comentarOS(os, user, texto, agora = Date.now()) {
  const t = txt(texto, 1000);
  if (!t) throw new Error('Escreva o comentário.');
  if (!osAberta(os)) throw new Error('Ordem encerrada — não recebe novos comentários.');
  return { historico: [...os.historico, eventoOS('comentario', t, user, agora)], atualizadoEm: agora };
}
// Prazo total: sem_prazo | no_prazo | atrasada (aberta) | fechada_no_prazo | fechada_atrasada.
export function prazoOS(os, agora = Date.now()) {
  if (!os.prazoEm) return 'sem_prazo';
  if (osAberta(os)) return agora > os.prazoEm ? 'atrasada' : 'no_prazo';
  return (os.encerradaEm || 0) > os.prazoEm ? 'fechada_atrasada' : 'fechada_no_prazo';
}
// Prazo da etapa atual (limite e se já passou).
export function prazoEtapaOS(os, agora = Date.now()) {
  const e = etapaAtualOS(os);
  if (!e || !osAberta(os) || !e.prazoDias || !e.iniciadaEm) return null;
  const limite = e.iniciadaEm + e.prazoDias * DIA_MS;
  return { limite, atrasada: agora > limite };
}

// --- Quem faz o quê na OS (espelha as Security Rules) ---------------------------
const noCampus = (campiVis, campus) => Array.isArray(campiVis) && campiVis.includes(campus);
// Abrem OS: o gestor do campus, o planejador vinculado e a Chefia.
export function podeAbrirOS(user, campus, campiVis) {
  if (!user || !campus) return false;
  if (['chefe', 'admin'].includes(user.role)) return true;
  return ['campus', 'planejador'].includes(user.role) && noCampus(campiVis, campus);
}
// Conduz a etapa atual (concluir/devolver): o responsável por ela; o gestor do
// campus, como fiscal, em qualquer etapa que não seja da Engenharia; e a Chefia.
export function podeConduzirOS(user, os, campiVis) {
  const e = etapaAtualOS(os);
  if (!user || !e || os.status !== 'andamento') return false;
  if (['chefe', 'admin'].includes(user.role)) return true;
  if (e.responsavel === 'engenharia') return user.role === 'engenharia';
  if (!noCampus(campiVis, os.campus)) return false;
  if (user.role === 'campus') return true;
  if (user.role === 'planejador') return ['planejador', 'manutencao'].includes(e.responsavel);
  return user.role === 'manutencao' && e.responsavel === 'manutencao';
}
// Pausar/retomar: gestor, planejador e Chefia. Cancelar e mudar prioridade: gestor e Chefia.
export function podePausarOS(user, os, campiVis) {
  if (!user || !osAberta(os)) return false;
  if (['chefe', 'admin'].includes(user.role)) return true;
  return ['campus', 'planejador'].includes(user.role) && noCampus(campiVis, os.campus);
}
export function podeCancelarOS(user, os, campiVis) {
  if (!user || !osAberta(os)) return false;
  if (['chefe', 'admin'].includes(user.role)) return true;
  return user.role === 'campus' && noCampus(campiVis, os.campus);
}
// Comentar e anexar: todos os envolvidos enquanto a ordem está aberta.
export function podeParticiparOS(user, os, campiVis) {
  if (!user || !osAberta(os)) return false;
  if (['engenharia', 'chefe', 'admin'].includes(user.role)) return true;
  return ['campus', 'planejador', 'manutencao'].includes(user.role) && noCampus(campiVis, os.campus);
}

// =============================================================================
// CONSULTORIA DA ENGENHARIA E PAINEL (fase 4)
// =============================================================================
// OS paradas na etapa de consultoria (aguardando a Seção de Engenharia).
export const consultoriasOS = (ordens) => ordens.filter(o => o.status === 'andamento' && (etapaAtualOS(o) || {}).acao === 'consultoria');
// O engenheiro assume a consultoria: fica registrado na OS e conta na carga dele.
export function assumirConsultoria(os, user, pid = null, agora = Date.now()) {
  if (os.status !== 'andamento' || (etapaAtualOS(os) || {}).acao !== 'consultoria') throw new Error('A ordem não está na etapa de consultoria.');
  if (!['engenharia', 'chefe', 'admin'].includes(user.role)) throw new Error('A consultoria cabe à Seção de Engenharia.');
  return { consultor: { uid: user.uid, nome: user.nome || '', pid: pid || null, em: agora }, atualizadoEm: agora,
    historico: [...os.historico, eventoOS('consultoria', `Consultoria assumida por ${user.nome || '—'}`, user, agora)] };
}
// Consultorias assumidas, na forma de "chamado em atendimento" — entram na carga
// do profissional como os chamados de consultoria (sem pontos do art. 12).
export const consultoriasNaCarga = (ordens) => consultoriasOS(ordens).filter(o => o.consultor && o.consultor.pid)
  .map(o => ({ id: o.id, assunto: `${o.id} — ${o.titulo}`, status: 'atendimento', atendentes: [o.consultor.pid], os: true }));

// Painel: totais e quebra por campus, por responsável da etapa e por classe de ativo.
export function painelManutencao({ ativos, modelos, verificacoes, ordens }, agora = Date.now(), diasPeriodo = 90) {
  const de = agora - diasPeriodo * DIA_MS;
  const nova = (campus) => ({ campus, ativos: 0, aFazer: 0, atrasadas: 0, ncAbertas: 0, osAbertas: 0, osAtrasadas: 0, consultorias: 0, ind: null });
  const mapa = new Map();
  const de_ = (campus) => { if (!mapa.has(campus)) mapa.set(campus, nova(campus)); return mapa.get(campus); };
  for (const a of ativos) if (a.situacao !== 'desativado') de_(a.campus).ativos++;
  for (const e of agendaVerificacoes(ativos, modelos, verificacoes, agora)) {
    if (['atrasada', 'hoje', 'andamento'].includes(e.estado)) de_(e.ativo.campus).aFazer++;
    if (e.estado === 'atrasada') de_(e.ativo.campus).atrasadas++;
  }
  const porClasseMapa = new Map();
  for (const v of verificacoes) {
    if (v.status === 'concluida') de_(v.campus).ncAbertas += (v.pendencias || []).filter(p => p.situacao === 'aberta').length;
    if (v.prevista < de || v.prevista > agora) continue;
    const c = porClasseMapa.get(v.classe || '') || { classe: v.classe || '', previstas: 0, no_prazo: 0, atraso: 0, nao_realizada: 0, andamento: 0 };
    c.previstas++; c[desfechoVerificacao(v)]++;
    porClasseMapa.set(v.classe || '', c);
  }
  const resp = new Map(); let somaDias = 0, fechadas = 0;
  for (const o of ordens) {
    if (osAberta(o)) {
      const l = de_(o.campus);
      l.osAbertas++;
      if (prazoOS(o, agora) === 'atrasada' || (prazoEtapaOS(o, agora) || {}).atrasada) l.osAtrasadas++;
      const e = etapaAtualOS(o);
      const chave = o.status === 'pausada' ? 'pausada' : (e ? e.responsavel : 'gestor');
      resp.set(chave, (resp.get(chave) || 0) + 1);
      if (o.status === 'andamento' && e && e.acao === 'consultoria') l.consultorias++;
    } else if (o.status === 'concluida' && o.encerradaEm >= de) { somaDias += (o.encerradaEm - o.abertaEm) / DIA_MS; fechadas++; }
  }
  const campi = [...mapa.values()].map(l => ({ ...l, ind: indicadoresVerificacoes(verificacoes.filter(v => v.campus === l.campus), de, agora) }))
    .sort((a, b) => a.campus.localeCompare(b.campus));
  const total = campi.reduce((t, l) => { for (const k of ['ativos', 'aFazer', 'atrasadas', 'ncAbertas', 'osAbertas', 'osAtrasadas', 'consultorias']) t[k] += l[k]; return t; }, nova(''));
  total.ind = indicadoresVerificacoes(verificacoes, de, agora);
  const porClasse = [...porClasseMapa.values()].map(c => { const f = c.no_prazo + c.atraso + c.nao_realizada; return { ...c, cumprimento: f ? Math.round(100 * (c.no_prazo + c.atraso) / f) : null }; })
    .sort((a, b) => b.nao_realizada - a.nao_realizada || b.previstas - a.previstas);
  return { total, campi, porClasse, tempoMedio: fechadas ? Math.round(somaDias / fechadas) : null,
    porResponsavel: [...resp.entries()].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n) };
}

// --- Permissões de tela (espelham as Security Rules) ------------------------------------
const campiDe = (user) => !user ? [] : (Array.isArray(user.campi) && user.campi.length ? user.campi : (user.campus ? [user.campus] : []));

export const ehExterno = (user) => !!user && PAPEIS_EXTERNOS.includes(user.role);
export const ehGestorCampus = (user) => !!user && user.role === 'campus';
export const ehSeng = (user) => !!user && INTERNOS_SENG.includes(user.role);

// Quem enxerga o módulo: SENG (todos os campi), gestores e pessoas externas vinculadas.
const gestorHabilitado = (user) => ehGestorCampus(user) && campiDe(user).some(campusLiberado);
export function podeVerManut(user) {
  return ehSeng(user) || gestorHabilitado(user) || ehExterno(user);
}
// Padrões técnicos (classes de ativo e modelos de verificação): a Chefia e o Admin
// mantêm todos; na Engenharia, só quem a Chefia DESTACOU para a disciplina
// (usuário.padroes = ['Elétrica', ...] — Administração → Usuários).
export function disciplinasPadroes(user) {
  if (!user) return [];
  if (['chefe', 'admin'].includes(user.role)) return DISCIPLINAS;
  return user.role === 'engenharia' && Array.isArray(user.padroes) ? user.padroes.filter(d => DISCIPLINAS.includes(d)) : [];
}
export function podeEditarModelos(user) {
  return disciplinasPadroes(user).length > 0;
}
// Um padrão específico: a Chefia mantém qualquer um (inclusive sem disciplina);
// o engenheiro destacado, só os da(s) sua(s) disciplina(s).
export function podeManterPadrao(user, disciplina) {
  if (!user) return false;
  if (['chefe', 'admin'].includes(user.role)) return true;
  return !!disciplina && disciplinasPadroes(user).includes(disciplina);
}
// Painel da manutenção: SENG, gestores e planejadores.
export const podeVerPainel = (user) => ehSeng(user) || gestorHabilitado(user) || (!!user && user.role === 'planejador');
export const podeEditarClasses = podeEditarModelos;
// Fluxos e prazos das ordens de serviço: Chefia e Admin.
export function podeEditarFluxos(user) {
  return !!user && ['chefe', 'admin'].includes(user.role);
}
// Locais, ativos, empresas e equipe de um campus: o gestor daquele campus e a Chefia/Admin.
export function podeGerirCampus(user, campus) {
  if (!user || !campus) return false;
  if (['chefe', 'admin'].includes(user.role)) return true;
  return ehGestorCampus(user) && campusLiberado(campus) && campiDe(user).includes(campus);
}
// Tela de empresas e equipes e tela de fluxos: gestores e SENG (leitura para quem não gere).
export function podeVerEmpresas(user) {
  return ehSeng(user) || gestorHabilitado(user);
}
// Campi que o usuário enxerga no módulo: null = todos (SENG).
export function campiVisiveis(user) {
  if (ehSeng(user) || (user && user.role === 'codir')) return null;
  return campiDe(user).filter(campusLiberado);
}
