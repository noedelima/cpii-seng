// =============================================================================
// Manutenção — Painel (visão geral por campus)
// Cumprimento das verificações, não conformidades, ordens de serviço e
// consultorias aguardando a Engenharia. A SENG vê todos os campi; o gestor e o
// planejador, os seus.
// =============================================================================
import { el, frag, select, toast } from '../ui.js';
import { CAMPI, campusNome } from '../config.js';
import { store } from '../store.js';
import { painelManutencao, responsavelNome, podeVerPainel, campiLiberados } from '../manut.js';

let dias = '90';
let selCampi = null;   // campi habilitados em edição (Chefia)
const PERIODOS = [{ id: '30', nome: 'Últimos 30 dias' }, { id: '90', nome: 'Últimos 90 dias' }, { id: '365', nome: 'Últimos 12 meses' }];
const pct = (v) => (v === null || v === undefined ? '—' : `${v}%`);

export function viewManutPainel(rerender) {
  const s = store();
  const user = s.user;
  if (!user) { location.hash = '#/login'; return frag(); }
  if (!podeVerPainel(user)) { location.hash = '#/'; return frag(); }

  const classes = s.listClasses();
  const p = painelManutencao({ ativos: s.listAtivos(), modelos: s.listModelos(), verificacoes: s.listVerificacoes(), ordens: s.listOrdens() }, Date.now(), Number(dias));
  const t = p.total;
  const cartao = (rotulo, valor, href, classe = '') => el('a', { class: 'kpi-card', href },
    el('div', { class: 'kpi-rotulo' }, rotulo), el('div', { class: `kpi-valor ${classe}` }, String(valor)));
  const classeNome = (id) => (classes.find(c => c.id === id) || {}).nome || 'Sem classe';
  const num = (v, alerta = false) => el('td', { class: `num${alerta && v ? ' ref-acima' : ''}` }, String(v));

  // Implantação gradual (Chefia): campi em que gestores e empresas enxergam o módulo.
  const chefia = ['chefe', 'admin'].includes(user.role);
  if (selCampi === null) selCampi = [...campiLiberados()];
  const implantacao = chefia ? el('section', { class: 'card' },
    el('h2', {}, 'Implantação do módulo'),
    el('p', { class: 'sub' }, 'O módulo de Manutenção aparece para os gestores (Prefeitura e DIAD) e para as empresas apenas nos campi marcados. A Seção de Engenharia enxerga todos. Desmarcar um campus oculta o módulo, sem apagar os dados.'),
    el('div', { class: 'chips' }, CAMPI.map(c => el('label', { class: 'chip-check' },
      el('input', { type: 'checkbox', checked: selCampi.includes(c.id), 'aria-label': `Habilitar ${c.nome}`,
        onchange: (e) => { selCampi = e.target.checked ? [...new Set([...selCampi, c.id])] : selCampi.filter(x => x !== c.id); } }), ' ' + c.nome))),
    el('div', { class: 'form-acoes' }, el('button', { class: 'btn primario', type: 'button', onclick: async () => {
      try { await s.setParams({ manutCampi: selCampi }); selCampi = null; toast('Campi habilitados atualizados.'); rerender(); }
      catch (e) { toast(e.message || 'Falha ao salvar.', 'erro'); }
    } }, 'Salvar campi habilitados'))) : null;

  return frag(
    el('div', { class: 'hero' },
      el('div', {},
        el('h1', {}, 'Painel da manutenção'),
        el('p', { class: 'sub' }, 'Situação das verificações periódicas e das ordens de serviço. Os indicadores de cumprimento consideram os ciclos previstos no período selecionado.')),
      el('div', { class: 'hero-acoes' },
        select(PERIODOS, { value: dias, placeholder: null, 'aria-label': 'Período dos indicadores', onchange: (e) => { dias = e.target.value; rerender(); } }))),
    el('div', { class: 'kpi-grid' },
      cartao('Ativos em uso', t.ativos, '#/manut/ativos'),
      cartao('Verificações a fazer', t.aFazer, '#/manut/verificacoes'),
      cartao('Verificações atrasadas', t.atrasadas, '#/manut/verificacoes', t.atrasadas ? 'ref-acima' : ''),
      cartao('Cumprimento das verificações', pct(t.ind.cumprimento), '#/manut/verificacoes', t.ind.cumprimento !== null && t.ind.cumprimento >= 90 ? 'ok' : ''),
      cartao('Não realizadas no período', t.ind.nao_realizada, '#/manut/verificacoes', t.ind.nao_realizada ? 'ref-acima' : ''),
      cartao('Não conformidades em aberto', t.ncAbertas, '#/manut/verificacoes', t.ncAbertas ? 'ref-acima' : ''),
      cartao('Ordens de serviço abertas', t.osAbertas, '#/manut/os'),
      cartao('Ordens atrasadas', t.osAtrasadas, '#/manut/os', t.osAtrasadas ? 'ref-acima' : ''),
      cartao('Aguardando a Engenharia', t.consultorias, '#/manut/os'),
      cartao('Tempo médio de encerramento', p.tempoMedio === null ? '—' : `${p.tempoMedio} ${p.tempoMedio === 1 ? 'dia' : 'dias'}`, '#/manut/os')),
    p.campi.length > 1 ? el('section', { class: 'card' },
      el('h2', {}, 'Por campus'),
      el('div', { class: 'tabela-wrap' }, el('table', { class: 'tabela' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Campus'), el('th', { class: 'num' }, 'Ativos'), el('th', { class: 'num' }, 'A fazer'), el('th', { class: 'num' }, 'Atrasadas'),
          el('th', { class: 'num' }, 'Cumprimento'), el('th', { class: 'num' }, 'Não realizadas'), el('th', { class: 'num' }, 'NC abertas'), el('th', { class: 'num' }, 'OS abertas'), el('th', { class: 'num' }, 'OS atrasadas'))),
        el('tbody', {}, p.campi.map(c => el('tr', { class: 'sem-clique' },
          el('td', {}, campusNome(c.campus)), num(c.ativos), num(c.aFazer), num(c.atrasadas, true),
          el('td', { class: 'num' }, pct(c.ind.cumprimento)), num(c.ind.nao_realizada, true), num(c.ncAbertas, true), num(c.osAbertas), num(c.osAtrasadas, true))))))) : null,
    el('section', { class: 'card' },
      el('h2', {}, 'Ordens abertas — de quem é a vez'),
      p.porResponsavel.length ? el('div', { class: 'kpi-grid' }, p.porResponsavel.map(r => el('div', { class: 'kpi-card' },
        el('div', { class: 'kpi-rotulo' }, r.id === 'pausada' ? 'Pausadas' : responsavelNome(r.id)), el('div', { class: 'kpi-valor' }, String(r.n)))))
        : el('p', { class: 'sub' }, 'Nenhuma ordem de serviço aberta.')),
    el('section', { class: 'card' },
      el('h2', {}, 'Verificações por classe de ativo'),
      p.porClasse.length ? el('div', { class: 'tabela-wrap' }, el('table', { class: 'tabela' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Classe'), el('th', { class: 'num' }, 'Previstas'), el('th', { class: 'num' }, 'Realizadas'),
          el('th', { class: 'num' }, 'Com atraso'), el('th', { class: 'num' }, 'Não realizadas'), el('th', { class: 'num' }, 'Cumprimento'))),
        el('tbody', {}, p.porClasse.map(c => el('tr', { class: 'sem-clique' },
          el('td', {}, classeNome(c.classe)), num(c.previstas), num(c.no_prazo + c.atraso), num(c.atraso), num(c.nao_realizada, true),
          el('td', { class: 'num' }, pct(c.cumprimento)))))))
        : el('p', { class: 'sub' }, 'Nenhuma verificação prevista no período.')),
    implantacao);
}
