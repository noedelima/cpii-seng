// =============================================================================
// Módulo de Manutenção — dados fictícios do MODO DEMONSTRAÇÃO (nunca usados em
// produção). Mesma forma dos documentos do Firestore (ADR-005, rev. 1).
// =============================================================================
import { etapasSugeridas } from './manut.js';

const DIA = 86400000;

export function seedManut(agora = Date.now()) {
  const autor = { uid: 'u-eng', nome: 'Beatriz Antunes' };
  const ha = (d) => agora - d * DIA;
  const modelo = (familia, nome, disciplina, n, unidade, baseNormativa, itens) => ({
    id: `${familia}_v1`, familia, versao: 1, status: 'publicado', vigente: true, nome, disciplina,
    periodicidade: { n, unidade }, baseNormativa, orientacoes: '',
    itens: itens.map((it, i) => ({ id: `i${i + 1}`, grupo: it.grupo || '', texto: it.texto, ajuda: it.ajuda || '', resposta: it.resposta || 'conforme',
      unidade: it.unidade || '', min: it.min ?? null, max: it.max ?? null, opcoes: it.opcoes || [], exigeFoto: !!it.foto,
      geraOS: it.resposta === 'texto' ? false : it.geraOS !== false })),
    autor, criadoEm: ha(60), atualizadoEm: ha(60), publicadoEm: ha(60),
  });
  const campoF = (id, rotulo, tipo = 'texto', extra = {}) => ({ id, rotulo, tipo, unidade: '', opcoes: [], obrigatorio: false, ...extra });
  const classe = (id, nome, sigla, disciplina, pai, criticidade, campos = [], modelos = [], descricao = '') => ({
    id, nome, sigla, disciplina, pai, criticidade, descricao, ativa: true, campos, modelos, criadoEm: ha(70), atualizadoEm: ha(70) });
  const local = (id, nome, tipo, pai, codigo = '') => ({ id, campus: 'CSCII', nome, tipo, pai, codigo, obs: '', criadoEm: ha(40), atualizadoEm: ha(40) });
  const cnpj = '11222333000181';

  return {
    classes: [
      classe('cdemo-ele', 'Instalações elétricas', 'ELE', 'Elétrica', null, 'alta', [], [], 'Agrupa as classes de distribuição, proteção e geração.'),
      classe('cdemo-qd', 'Quadro / painel elétrico', 'QD', 'Elétrica', 'cdemo-ele', 'alta', [
        campoF('f1', 'Tensão nominal', 'escolha', { opcoes: ['127/220 V', '220/380 V'], obrigatorio: true }),
        campoF('f2', 'Corrente do disjuntor geral', 'numero', { unidade: 'A' }),
        campoF('f3', 'Nº de circuitos', 'numero'),
      ], ['mdemo1', 'mdemo2']),
      classe('cdemo-ger', 'Grupo gerador', 'GER', 'Elétrica', 'cdemo-ele', 'alta', [
        campoF('f1', 'Potência', 'numero', { unidade: 'kVA', obrigatorio: true }),
        campoF('f2', 'Combustível', 'escolha', { opcoes: ['Diesel', 'Gás natural'] }),
      ]),
      classe('cdemo-inc', 'Prevenção e combate a incêndio', 'INC', 'Segurança do Trabalho', null, 'alta'),
      classe('cdemo-ext', 'Extintor', 'EXT', 'Segurança do Trabalho', 'cdemo-inc', 'alta', [
        campoF('f1', 'Agente extintor', 'escolha', { opcoes: ['Água', 'Pó ABC', 'CO₂'], obrigatorio: true }),
        campoF('f2', 'Capacidade', 'texto'),
        campoF('f3', 'Validade da carga', 'data'),
      ], ['mdemo3']),
      classe('cdemo-res', 'Reservatório de água', 'RES', 'Civil', null, 'media', [
        campoF('f1', 'Capacidade', 'numero', { unidade: 'm³' }),
      ]),
    ],
    modelos: [
      modelo('mdemo1', 'Painel elétrico — inspeção visual', 'Elétrica', 2, 'mes', 'ABNT NBR 5410; NR-10', [
        { grupo: 'Invólucro', texto: 'Estado geral do invólucro, fechos e identificação do quadro' },
        { grupo: 'Invólucro', texto: 'Sinalização de segurança presente e legível' },
        { grupo: 'Componentes', texto: 'Sinais de aquecimento, odor ou ruído anormal', foto: true },
        { grupo: 'Componentes', texto: 'Dispositivos de proteção íntegros e identificados' },
        { grupo: 'Componentes', texto: 'Limpeza interna e ausência de materiais estranhos', geraOS: false },
      ]),
      modelo('mdemo2', 'Painel elétrico — termografia e reaperto', 'Elétrica', 1, 'ano', 'ABNT NBR 5410; NR-10', [
        { texto: 'Termografia dos barramentos e das conexões', foto: true },
        { texto: 'Temperatura máxima registrada', resposta: 'medida', unidade: '°C', max: 70, ajuda: 'Acima de 70 °C o item é marcado como não conforme.' },
        { texto: 'Reaperto das conexões' },
        { texto: 'Tensão entre fases', resposta: 'medida', unidade: 'V', min: 209, max: 231 },
      ]),
      modelo('mdemo3', 'Extintores — inspeção mensal', 'Segurança do Trabalho', 1, 'mes', 'ABNT NBR 12962', [
        { texto: 'Lacre e pino de segurança íntegros' },
        { texto: 'Manômetro', resposta: 'escolha', opcoes: ['Faixa verde', 'Faixa vermelha', 'Sem manômetro'] },
        { texto: 'Acesso desobstruído e sinalização visível' },
        { texto: 'Validade da carga e do teste hidrostático', resposta: 'texto' },
      ]),
    ],
    fluxos: [
      { id: 'fdemo1', nome: 'Corretiva — padrão', tipoOS: 'corretiva', descricao: 'Fluxo geral das ordens de serviço corretivas.', situacao: 'vigente',
        prazos: { baixa: 45, media: 30, alta: 10, critica: 3 }, etapas: etapasSugeridas('corretiva'), criadoEm: ha(50), atualizadoEm: ha(50) },
      { id: 'fdemo2', nome: 'Emergencial', tipoOS: 'emergencial', descricao: '', situacao: 'rascunho',
        prazos: { baixa: 2, media: 2, alta: 1, critica: 1 }, etapas: etapasSugeridas('emergencial'), criadoEm: ha(5), atualizadoEm: ha(5) },
    ],
    locais: [
      local('ldemo1', 'Bloco A', 'bloco', null, 'BLA'),
      local('ldemo2', 'Subsolo', 'pavimento', 'ldemo1'),
      local('ldemo3', 'Sala de quadros', 'ambiente', 'ldemo2'),
      local('ldemo4', 'Térreo', 'pavimento', 'ldemo1'),
      local('ldemo5', 'Bloco B', 'bloco', null, 'BLB'),
    ],
    empresas: [
      { id: cnpj, cnpj, nome: 'Conserva Predial Demonstração Ltda', campi: ['CSCII', 'CTII'],
        contrato: { numero: '08/2026', processoSuap: '23040.000123/2026-10', vigenciaFim: agora + 300 * DIA }, criadoEm: ha(50), atualizadoEm: ha(50) },
    ],
    equipes: [
      { id: 'CSCII_u-plan', campus: 'CSCII', uid: 'u-plan', nome: 'Paula Planejadora', email: 'planejador@empresa.demo', role: 'planejador', empresaId: cnpj, ativo: true, criadoEm: ha(40), criadoPor: 'u-csc2' },
      { id: 'CSCII_u-equipe', campus: 'CSCII', uid: 'u-equipe', nome: 'Marcos Manutenção', email: 'equipe@empresa.demo', role: 'manutencao', empresaId: cnpj, ativo: true, criadoEm: ha(40), criadoPor: 'u-csc2' },
    ],
    ativos: [
      { id: 'ademo1', campus: 'CSCII', nome: 'QGBT do Bloco A', classe: 'cdemo-qd', codigo: 'CSCII-QD-001', localId: 'ldemo3', localDetalhe: '', pai: null,
        criticidade: 'alta', situacao: 'operacao', identificacao: '', fabricante: '', modelo: '', serie: '', instaladoEm: null, garantiaAte: null, obs: '',
        ficha: { f1: '127/220 V', f2: '400' },
        planos: [{ familia: 'mdemo1', dataBase: ha(45) }, { familia: 'mdemo2', dataBase: agora + 20 * DIA }], criadoEm: ha(30), atualizadoEm: ha(30) },
      { id: 'ademo2', campus: 'CSCII', nome: 'Extintores do térreo', classe: 'cdemo-ext', codigo: 'CSCII-EXT-001', localId: 'ldemo4', localDetalhe: 'Circulações', pai: null,
        criticidade: 'alta', situacao: 'operacao', identificacao: '', fabricante: '', modelo: '', serie: '', instaladoEm: null, garantiaAte: null, obs: '12 unidades',
        ficha: { f1: 'Pó ABC' },
        planos: [{ familia: 'mdemo3', dataBase: ha(10) }], criadoEm: ha(30), atualizadoEm: ha(30) },
    ],
    usuarios: [
      { uid: 'u-plan', email: 'planejador@empresa.demo', senha: 'cp2demo', nome: 'Paula Planejadora', role: 'planejador', ativo: true },
      { uid: 'u-equipe', email: 'equipe@empresa.demo', senha: 'cp2demo', nome: 'Marcos Manutenção', role: 'manutencao', ativo: true },
    ],
  };
}
