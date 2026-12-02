// =============================================================================
// Manutenção — Empresas e equipes que atendem o campus (ADR-005)
// O gestor do campus (Prefeito/DIAD, fiscal do contrato) cadastra a empresa e as
// pessoas: PLANEJADOR (trata as OS) e EQUIPE DE MANUTENÇÃO (executa checklists).
// O acesso da pessoa vem do VÍNCULO com o campus — retirar o vínculo retira o
// acesso àquele campus, sem afetar os demais.
// =============================================================================
import { el, frag, campo, select, toast, confirmar, fmtData } from '../ui.js';
import { campusNome, roleNome } from '../config.js';
import { store } from '../store.js';
import {
  PAPEIS_EXTERNOS, podeVerEmpresas, podeGerirCampus, cnpjValido, fmtCnpj, soDigitos, normalizarEmpresa, tsParaInput, inputParaTs,
} from '../manut.js';
import { opcoesCampus } from './manut-ativos.js';

let campusSel = '';
let formEmp = null;  // { cnpj, nome, contrato:{...}, _edicao }
let formPes = null;  // { empresaId, nome, email, role, senha }

export function viewManutEmpresas(rerender) {
  const s = store();
  const user = s.user;
  if (!user) { location.hash = '#/login'; return frag(); }
  if (!podeVerEmpresas(user)) { location.hash = '#/'; return frag(); }

  const campi = opcoesCampus(s);
  if (!campi.some(c => c.id === campusSel)) campusSel = campi.length === 1 ? campi[0].id : '';
  const campus = campusSel;
  const gere = podeGerirCampus(user, campus);

  const cab = el('div', { class: 'hero' },
    el('div', {},
      el('h1', {}, 'Empresas e equipes'),
      el('p', { class: 'sub' }, 'Empresas de manutenção que atendem o campus e as pessoas com acesso ao Portal: planejador (trata as ordens de serviço) e equipe de manutenção (executa as verificações).')),
    el('div', { class: 'hero-acoes' },
      campi.length > 1 ? select(campi, { value: campus, placeholder: 'Selecione o campus…', 'aria-label': 'Campus',
        onchange: (e) => { campusSel = e.target.value; formEmp = null; formPes = null; rerender(); } }) : null,
      gere ? el('button', { class: 'btn primario', type: 'button', onclick: () => {
        formPes = null; formEmp = { cnpj: '', nome: '', contrato: { numero: '', processoSuap: '', vigenciaFim: null }, _edicao: false }; rerender();
      } }, '+ Empresa') : null));

  if (!campus) {
    return frag(cab, el('section', { class: 'card' }, el('p', { class: 'vazio' }, 'Selecione um campus para ver as empresas e as equipes que o atendem.')));
  }

  const empresas = s.listEmpresas().filter(e => (e.campi || []).includes(campus))
    .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR'));
  const equipe = s.listEquipe().filter(v => v.campus === campus);

  const cartoes = empresas.map(e => {
    const pessoas = equipe.filter(v => v.empresaId === e.cnpj)
      .sort((a, b) => (a.role || '').localeCompare(b.role || '') * -1 || (a.nome || '').localeCompare(b.nome || '', 'pt-BR'));
    const c = e.contrato || {};
    const outros = (e.campi || []).filter(x => x !== campus);
    return el('section', { class: 'card' },
      el('div', { class: 'card-cab' },
        el('h2', {}, e.nome),
        gere ? el('div', { class: 'acoes-linha' },
          el('button', { class: 'btn ghost sm', type: 'button', onclick: () => { formPes = null; formEmp = { ...structuredClone(e), contrato: { numero: '', processoSuap: '', vigenciaFim: null, ...(e.contrato || {}) }, _edicao: true }; rerender(); } }, 'Editar'),
          el('button', { class: 'btn primario sm', type: 'button', onclick: () => { formEmp = null; formPes = { empresaId: e.cnpj, nome: '', email: '', role: 'planejador', senha: '' }; rerender(); } }, '+ Pessoa')) : null),
      el('div', { class: 'linha-info' }, el('span', { class: 'linha-rotulo' }, 'CNPJ'), el('span', { class: 'linha-valor mono' }, fmtCnpj(e.cnpj))),
      el('div', { class: 'linha-info' }, el('span', { class: 'linha-rotulo' }, 'Contrato'),
        el('span', { class: 'linha-valor' }, [c.numero ? `nº ${c.numero}` : null, c.processoSuap ? `Processo SUAP nº ${c.processoSuap}` : null,
          c.vigenciaFim ? `vigente até ${fmtData(c.vigenciaFim)}` : null].filter(Boolean).join(' · ') || '—')),
      outros.length ? el('div', { class: 'linha-info' }, el('span', { class: 'linha-rotulo' }, 'Atende também'), el('span', { class: 'linha-valor' }, outros.map(campusNome).join(', '))) : null,
      el('h3', {}, `Pessoas com acesso (${pessoas.length})`),
      pessoas.length ? el('div', { class: 'tabela-wrap' }, el('table', { class: 'tabela tabela-compacta' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Nome'), el('th', {}, 'E-mail'), el('th', {}, 'Perfil'), el('th', {}, ''))),
        el('tbody', {}, pessoas.map(v => el('tr', { class: 'sem-clique' },
          el('td', {}, v.nome),
          el('td', { class: 'mono' }, v.email),
          el('td', {}, roleNome(v.role)),
          el('td', {}, gere ? el('button', { class: 'btn ghost perigo sm', type: 'button', onclick: async () => {
            if (!await confirmar('Retirar o acesso?', `${v.nome} deixa de acessar os dados de manutenção do campus ${campusNome(campus)}. O acesso a outros campi não é alterado.`, { ok: 'Retirar acesso', perigo: true })) return;
            try { await s.removerVinculo(campus, v.uid); toast('Acesso retirado.'); }
            catch (err) { toast(err.message || 'Falha ao retirar o acesso.', 'erro'); }
          } }, 'Retirar acesso') : null))))))
        : el('p', { class: 'sub' }, 'Nenhuma pessoa cadastrada para este campus.'),
      gere ? el('div', { class: 'zona-perigo' }, el('button', { class: 'btn ghost perigo sm', type: 'button', onclick: async () => {
        if (pessoas.length) { toast('Retire primeiro o acesso das pessoas desta empresa neste campus.', 'erro'); return; }
        if (!await confirmar('Desvincular a empresa?', `${e.nome} deixa de constar como empresa de manutenção do campus ${campusNome(campus)}.`, { ok: 'Desvincular', perigo: true })) return;
        try { await s.desvincularEmpresa(e.cnpj, campus); toast('Empresa desvinculada do campus.'); }
        catch (err) { toast(err.message || 'Falha ao desvincular.', 'erro'); }
      } }, 'Desvincular do campus')) : null);
  });

  return frag(cab,
    formEmp && gere ? formularioEmpresa(s, campus, rerender) : null,
    formPes && gere ? formularioPessoa(s, campus, rerender, empresas) : null,
    cartoes.length ? cartoes
      : el('section', { class: 'card' }, el('p', { class: 'vazio' }, gere
          ? 'Nenhuma empresa cadastrada para este campus. Use “+ Empresa” para começar.'
          : 'Nenhuma empresa cadastrada para este campus.')));
}

// ---------------------------------------------------------------------------
function formularioEmpresa(s, campus, rerender) {
  const f = formEmp;
  const existente = () => s.listEmpresas().find(e => e.cnpj === soDigitos(f.cnpj)) || null;
  const aviso = el('span', { class: 'campo-hint' }, '');
  const inNome = el('input', { type: 'text', maxlength: 160, required: true, value: f.nome || '', oninput: (e) => { f.nome = e.target.value; } });
  const inCnpj = el('input', { type: 'text', inputmode: 'numeric', maxlength: 18, required: true, value: f._edicao ? fmtCnpj(f.cnpj) : (f.cnpj || ''),
    placeholder: '00.000.000/0000-00', ...(f._edicao ? { disabled: true } : {}),
    oninput: (e) => {
      f.cnpj = e.target.value;
      const ja = cnpjValido(f.cnpj) ? existente() : null;
      if (ja && !(ja.campi || []).includes(campus)) {
        aviso.textContent = `Empresa já cadastrada (${ja.nome}) — será vinculada a este campus.`;
        if (!f.nome) { f.nome = ja.nome; inNome.value = ja.nome; }
      } else if (ja) aviso.textContent = 'Esta empresa já está vinculada a este campus.';
      else aviso.textContent = '';
    } });
  const inNum = el('input', { type: 'text', maxlength: 40, value: f.contrato.numero || '', placeholder: 'Ex.: 12/2026', oninput: (e) => { f.contrato.numero = e.target.value; } });
  const inProc = el('input', { type: 'text', maxlength: 40, value: f.contrato.processoSuap || '', placeholder: '23040.000000/0000-00', oninput: (e) => { f.contrato.processoSuap = e.target.value; } });
  const inVig = el('input', { type: 'date', value: tsParaInput(f.contrato.vigenciaFim), onchange: (e) => { f.contrato.vigenciaFim = inputParaTs(e.target.value); } });

  const salvar = async () => {
    if (!cnpjValido(f.cnpj)) { toast('CNPJ inválido.', 'erro'); return; }
    const dados = normalizarEmpresa(f);
    if (!dados.nome) { toast('Informe a razão social.', 'erro'); return; }
    try {
      await s.salvarEmpresa(dados, campus);
      formEmp = null;
      toast('Empresa salva.');
      rerender();
    } catch (e) { toast(e.message || 'Falha ao salvar.', 'erro'); }
  };

  return el('section', { class: 'card destaque' },
    el('h2', {}, f._edicao ? `Editar — ${f.nome}` : `Nova empresa — ${campusNome(campus)}`),
    el('div', { class: 'form-grid' },
      el('div', { class: 'form-linha' },
        el('label', { class: 'campo' }, el('span', { class: 'campo-label' }, 'CNPJ *'), inCnpj, aviso),
        campo('Razão social *', inNome)),
      el('div', { class: 'form-linha' }, campo('Contrato nº', inNum), campo('Processo SUAP', inProc)),
      el('div', { class: 'form-linha' }, campo('Vigência até', inVig), el('span', {})),
      el('div', { class: 'form-acoes' },
        el('button', { class: 'btn ghost', type: 'button', onclick: () => { formEmp = null; rerender(); } }, 'Cancelar'),
        el('button', { class: 'btn primario', type: 'button', onclick: salvar }, 'Salvar'))));
}

function formularioPessoa(s, campus, rerender, empresas) {
  const f = formPes;
  const emp = empresas.find(e => e.cnpj === f.empresaId);
  const inNome = el('input', { type: 'text', maxlength: 80, required: true, value: f.nome || '', oninput: (e) => { f.nome = e.target.value; } });
  const inEmail = el('input', { type: 'email', maxlength: 120, required: true, value: f.email || '', placeholder: 'nome@empresa.com.br', oninput: (e) => { f.email = e.target.value; } });
  const selRole = select(PAPEIS_EXTERNOS.map(r => ({ id: r, nome: roleNome(r) })), { value: f.role, placeholder: null, onchange: (e) => { f.role = e.target.value; } });
  const inSenha = el('input', { type: 'text', minlength: 6, maxlength: 40, value: f.senha || '', placeholder: 'Mínimo 6 caracteres', autocomplete: 'off', oninput: (e) => { f.senha = e.target.value; } });
  let enviando = false;

  const salvar = async (ev) => {
    if (enviando) return;
    const nome = (f.nome || '').trim();
    const email = (f.email || '').trim().toLowerCase();
    if (!nome) { toast('Informe o nome.', 'erro'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast('E-mail inválido.', 'erro'); return; }
    enviando = true; ev.target.disabled = true;
    try {
      const r = await s.adicionarPessoa({ campus, empresaId: f.empresaId, nome, email, role: f.role, senha: f.senha || '' });
      formPes = null;
      toast(r && r.jaExistia ? 'Pessoa já tinha conta no Portal — acesso a este campus liberado.' : 'Pessoa cadastrada. Informe a senha inicial a ela.');
      rerender();
    } catch (e) { toast(e.message || 'Falha ao cadastrar.', 'erro'); enviando = false; ev.target.disabled = false; }
  };

  return el('section', { class: 'card destaque' },
    el('h2', {}, `Nova pessoa — ${emp ? emp.nome : ''}`),
    el('p', { class: 'sub' }, 'Guardam-se apenas nome, e-mail, empresa e perfil. Se a pessoa já atende outro campus, informe o mesmo e-mail: o acesso a este campus é acrescentado à conta existente.'),
    el('div', { class: 'form-grid' },
      el('div', { class: 'form-linha' }, campo('Nome *', inNome), campo('E-mail *', inEmail)),
      el('div', { class: 'form-linha' },
        campo('Perfil *', selRole, 'Planejador: trata as ordens de serviço. Equipe de manutenção: executa as verificações.'),
        campo('Senha inicial', inSenha, 'Usada apenas se a pessoa ainda não tiver conta; ela troca depois em “Meu espaço”.')),
      el('div', { class: 'form-acoes' },
        el('button', { class: 'btn ghost', type: 'button', onclick: () => { formPes = null; rerender(); } }, 'Cancelar'),
        el('button', { class: 'btn primario', type: 'button', onclick: salvar }, 'Cadastrar'))));
}
