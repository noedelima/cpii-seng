// =============================================================================
// Módulo de Manutenção — dados fictícios do MODO DEMONSTRAÇÃO (nunca usados em
// produção). Mesma forma dos documentos do Firestore (ADR-005).
// =============================================================================
const DIA = 86400000;

export function seedManut(agora = Date.now()) {
  const autor = { uid: 'u-eng', nome: 'Beatriz Antunes' };
  const modelo = (familia, nome, tipoAtivo, disciplina, n, unidade, baseNormativa, itens) => ({
    id: `${familia}_v1`, familia, versao: 1, status: 'publicado', vigente: true, nome, tipoAtivo, disciplina,
    periodicidade: { n, unidade }, baseNormativa, orientacoes: '',
    itens: itens.map((it, i) => ({ id: `i${i + 1}`, texto: it[0], resposta: it[1] || 'conforme', unidade: it[2] || '', exigeFoto: !!it[3] })),
    autor, criadoEm: agora - 60 * DIA, atualizadoEm: agora - 60 * DIA, publicadoEm: agora - 60 * DIA,
  });
  const cnpj = '11222333000181';
  return {
    modelos: [
      modelo('mdemo1', 'Painel elétrico — inspeção visual', 'quadro-eletrico', 'Elétrica', 2, 'mes', 'ABNT NBR 5410; NR-10', [
        ['Estado geral do invólucro, fechos e identificação do quadro'],
        ['Sinais de aquecimento, odor ou ruído anormal', 'conforme', '', true],
        ['Dispositivos de proteção íntegros e identificados'],
        ['Limpeza interna e ausência de materiais estranhos'],
        ['Sinalização de segurança presente e legível'],
      ]),
      modelo('mdemo2', 'Painel elétrico — termografia e reaperto', 'quadro-eletrico', 'Elétrica', 1, 'ano', 'ABNT NBR 5410; NR-10', [
        ['Termografia dos barramentos e das conexões', 'conforme', '', true],
        ['Temperatura máxima registrada', 'medida', '°C'],
        ['Reaperto das conexões'],
        ['Tensão entre fases', 'medida', 'V'],
      ]),
      modelo('mdemo3', 'Extintores — inspeção mensal', 'extintores', 'Segurança do Trabalho', 1, 'mes', 'ABNT NBR 12962', [
        ['Lacre e pino de segurança íntegros'],
        ['Manômetro na faixa de operação'],
        ['Acesso desobstruído e sinalização visível'],
        ['Validade da carga e do teste hidrostático', 'texto'],
      ]),
    ],
    empresas: [
      { id: cnpj, cnpj, nome: 'Conserva Predial Demonstração Ltda', campi: ['CSCII', 'CTII'],
        contrato: { numero: '08/2026', processoSuap: '23040.000123/2026-10', vigenciaFim: agora + 300 * DIA }, criadoEm: agora - 50 * DIA, atualizadoEm: agora - 50 * DIA },
    ],
    equipes: [
      { id: 'CSCII_u-plan', campus: 'CSCII', uid: 'u-plan', nome: 'Paula Planejadora', email: 'planejador@empresa.demo', role: 'planejador', empresaId: cnpj, ativo: true, criadoEm: agora - 40 * DIA, criadoPor: 'u-csc2' },
      { id: 'CSCII_u-equipe', campus: 'CSCII', uid: 'u-equipe', nome: 'Marcos Manutenção', email: 'equipe@empresa.demo', role: 'manutencao', empresaId: cnpj, ativo: true, criadoEm: agora - 40 * DIA, criadoPor: 'u-csc2' },
    ],
    ativos: [
      { id: 'ademo1', campus: 'CSCII', nome: 'QGBT do Bloco A', tipo: 'quadro-eletrico', local: 'Bloco A — subsolo', identificacao: 'QGBT-A01', fabricante: '', situacao: 'ativo', obs: '',
        planos: [{ familia: 'mdemo1', dataBase: agora - 45 * DIA }, { familia: 'mdemo2', dataBase: agora + 20 * DIA }], criadoEm: agora - 30 * DIA, atualizadoEm: agora - 30 * DIA },
      { id: 'ademo2', campus: 'CSCII', nome: 'Extintores do Bloco A', tipo: 'extintores', local: 'Bloco A — circulações', identificacao: '', fabricante: '', situacao: 'ativo', obs: '12 unidades',
        planos: [{ familia: 'mdemo3', dataBase: agora - 10 * DIA }], criadoEm: agora - 30 * DIA, atualizadoEm: agora - 30 * DIA },
    ],
    usuarios: [
      { uid: 'u-plan', email: 'planejador@empresa.demo', senha: 'cp2demo', nome: 'Paula Planejadora', role: 'planejador', ativo: true },
      { uid: 'u-equipe', email: 'equipe@empresa.demo', senha: 'cp2demo', nome: 'Marcos Manutenção', role: 'manutencao', ativo: true },
    ],
  };
}
