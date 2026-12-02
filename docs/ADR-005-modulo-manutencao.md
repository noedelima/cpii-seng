# ADR-005 — Módulo de Manutenção (v3.0) — PROPOSTA

**Status:** proposta para aprovação (Noé, 30/11/2026) · **Depende de:** ADR-004 (entrada única), casca v2.1 (`js/navegacao.js`), ambiente de homologação.

## 1. Contexto e premissas

A Seção de Engenharia passa a dar suporte aos campi na gestão da manutenção predial, sem assumir a execução. Premissas definidas pela Chefia:

1. A manutenção continua sendo responsabilidade das **Prefeituras** dos campi; o Prefeito é o gestor do campus e o **fiscal do contrato** de manutenção. Os DIADs têm o mesmo nível de acesso.
2. A SENG, pelos profissionais de cada área, publica **modelos de verificação** (checklists com periodicidade) por tipo de equipamento ou instalação.
3. O Prefeito cadastra os **ativos** do campus, associa os modelos e define a data-base das verificações.
4. O Prefeito mantém o cadastro das **empresas e profissionais** que atendem o campus: **planejador** (trata as OS) e **equipe fixa** (executa os checklists).
5. O Prefeito abre e acompanha as **Ordens de Serviço (OS)** e pode enviá-las à SENG quando precisar de consultoria especializada — o que substitui os chamados hoje abertos para esse fim.
6. O **workflow** das OS (etapas e prazos) é configurado pelo Chefe de Seção.

Decisões complementares (30/11/2026): contas de empresa podem usar e-mail externo (exceção à política de cadastro, só para os dois perfis novos); o Prefeito cria essas contas, limitado ao seu campus, sem prejuízo da Chefia/Admin; checklist preenchido no celular, **sem modo offline**; periodicidade **por modelo**, com **vários modelos por ativo**; item não conforme **sinaliza** (não abre OS sozinho); o **Prefeito atesta** a conclusão da OS; uma empresa pode atender vários campi.

## 2. Perfis e acesso

| Perfil | Quem é | Enxerga | Faz |
|---|---|---|---|
| `campus` (existente) | Prefeito / DIAD | Tudo do(s) seu(s) campus | Cadastra ativos, empresas e pessoas; abre, acompanha, envia à SENG, atesta e cancela OS |
| `planejador` (novo) | Empresa de manutenção | OS, ativos e verificações dos campi vinculados | Planeja, programa e conduz as OS; comenta e anexa |
| `manutencao` (novo) | Equipe fixa da empresa | Verificações e ativos dos campi vinculados; OS em que atua | Executa checklists; registra execução na OS |
| `engenharia` / `chefe` / `admin` | SENG | Todos os campi | Mantém modelos; emite parecer nas OS enviadas; Chefia configura o workflow |
| `estagiario` / `administrativo` | Apoio SENG | Todos os campi (leitura) | Comenta e anexa |
| `codir` | CODIR | Indicadores agregados | — |

Os perfis externos **não** veem chamados, demandas, equipe, agenda nem administração — só o grupo Manutenção. Visitante (sem login) não vê nada do módulo.

**Contas externas.** O Prefeito cria e desativa contas `planejador`/`manutencao` e só altera o vínculo com os **seus** campi (uma pessoa da empresa que já atende outro campus é vinculada, não recriada). E-mail externo é aceito apenas nesses dois perfis; todos os demais seguem exigindo `@cp2.g12.br`. A criação da credencial continua no servidor (`POST /api/usuarios/credencial`), com o papel e os campi conferidos contra o perfil de quem chama.

**LGPD.** Dos terceirizados guardam-se só nome, e-mail, empresa e função (princípio da necessidade — art. 6º, III, da Lei nº 13.709/2018), tratados para a execução e fiscalização do contrato (art. 7º, V). Sem CPF nem telefone pessoal. Ao sair da equipe, a conta é desativada (não excluída), preservando a autoria dos registros.

## 3. Modelo de dados (Firestore)

Todas as coleções novas são privadas e, exceto os modelos, segmentadas por `campus`.

| Coleção | Conteúdo principal |
|---|---|
| `manutModelos/{id}` | `familia` (identidade estável), `versao`, `vigente`, nome, tipo de ativo, disciplina, `periodicidade {n, unidade}`, `itens[] {id, texto, resposta: conforme/medida/texto, exigeFoto}`, base normativa, orientações de segurança, autor |
| `ativos/{id}` | campus, nome, tipo, local, identificação (patrimônio/etiqueta), situação, `planos[] {familia, dataBase}` — um plano por modelo associado |
| `empresas/{id}` | razão social, CNPJ, contrato (nº, Processo SUAP, vigência), `campi[]` |
| `verificacoes/{id}` | campus, ativo, modelo (versão exata), data prevista, executor, `respostas[]` (resultado, valor, observação, fotos), nº de não conformidades, situação (rascunho/concluída), OS geradas |
| `os/{id}` | número `OS` + ano + campus + sequencial (ex.: `OS2026CTI0007`), campus, origem (avulsa ou verificação/item), ativo, título, descrição, tipo (corretiva/preventiva/melhoria), prioridade, etapa, prazos, empresa, planejador, histórico (só-acréscimo), comentários, anexos, bloco `engenharia` (motivo, disciplina, atendentes, parecer), ateste, vínculo com chamado/demanda |
| `config/workflowOS` | etapas, transições e prazos (seção 5) |

**Versões de modelo.** Publicar uma alteração cria um novo documento da mesma `familia` e marca o anterior como não vigente. As verificações guardam a versão exata usada; os ativos apontam para a família e passam a usar a versão nova na verificação seguinte.

**Vencimentos sem agendador.** A grade é fixa: data prevista = data-base + k × periodicidade. O Portal calcula ao abrir a tela quais verificações estão vencidas, vencem na semana ou estão por vir; o registro só é gravado quando a equipe executa. O identificador da verificação deriva de ativo + família + data prevista, o que impede duplicidade. Ciclos perdidos não se acumulam como pendências: mostra-se o ciclo vigente em atraso e a contagem de ciclos não realizados (indicador de aderência).

**Anexos.** Storage em `manut/{campus}/{os|verificacoes}/{id}/…`, com as mesmas regras de hoje (tipo, tamanho, carimbo do autor, sem sobrescrita), estendidas aos perfis externos nos campi vinculados.

## 4. Verificações (checklists)

- **Agenda** por campus: vencidas, da semana, próximas — filtrável por ativo, disciplina e modelo.
- **Execução no celular:** um item por vez, botões grandes (Conforme / Não conforme / Não se aplica), campo de medida quando o modelo pedir, foto direto da câmera, salvar como rascunho e concluir depois (cobre o caso de local sem sinal: fotografa, preenche onde houver internet).
- **Não conformidade:** fica sinalizada na verificação e no ativo; Prefeito ou planejador decide abrir OS a partir do item (a OS nasce vinculada, com fotos e observação).
- **Histórico do ativo:** todas as verificações e OS do equipamento em uma linha do tempo.

## 5. Ordens de serviço e workflow

**Etapas fixas do sistema** (âncoras que o código e as regras conhecem): *Aberta*, *Em análise da Engenharia*, *Aguardando ateste*, *Concluída*, *Cancelada*.

**Etapas configuráveis** pela Chefia entre a abertura e o ateste — proposta inicial: *Em planejamento* → *Programada* → *Em execução*.

Para cada etapa a Chefia define o nome, **quem move** (Prefeito, planejador, equipe, SENG) e o **prazo em dias por prioridade** (baixa, média, alta, emergencial). As transições permitidas ficam em um mapa `de>para → perfis`, que as regras de segurança consultam a cada mudança de etapa — a configuração vale no servidor, não só na tela.

Regras fixas, independentes da configuração:
- Só o **Prefeito** abre, cancela e **atesta**; ateste recusado devolve à execução, com motivo.
- Só o Prefeito envia à Engenharia; só a SENG devolve com parecer. Enquanto a OS está com a Engenharia, o prazo da etapa anterior fica **pausado** (mesma lógica do SLA em diligência dos chamados).
- Histórico só-acréscimo; comentário editável apenas pelo autor; toda gravação pela API, com log de auditoria no mesmo commit.

**Integração com chamados e demandas.** A consultoria acontece **dentro da OS** (parecer registrado, visível ao campus e à empresa). Se o parecer concluir por obra ou contratação, a SENG gera, a partir da OS, um chamado já em triagem e vinculado, que segue o fluxo atual (GUT/CODIR, ADR-004); a OS mostra o vínculo e segue seu curso. Na transição, a categoria de chamado usada para consultoria de manutenção é desativada para novos registros.

## 6. Telas e navegação

Grupo **Manutenção** no menu lateral:

| Item | Perfis | Conteúdo |
|---|---|---|
| Painel | Campus, SENG, CODIR | Verificações em dia × atrasadas, OS por etapa, prazos, não conformidades abertas |
| Ordens de serviço | Campus, planejador, equipe, SENG | Lista por etapa e prazo; dossiê da OS com linha do tempo |
| Verificações | Campus, planejador, equipe, SENG | Agenda e execução |
| Ativos | Campus, planejador (leitura), SENG | Cadastro e histórico por ativo |
| Modelos | SENG (edição); Campus (consulta) | Catálogo de checklists |
| Empresas e equipes | Campus, Chefia | Empresas, planejadores e equipe fixa |

A configuração do workflow entra em **Administração** (Chefia). O Meu espaço e o sino passam a receber avisos de OS e verificações.

## 7. Segurança

- Regras por coleção, sempre com filtro de campus (perfil ao vivo em `/usuarios`, como hoje); perfis externos restritos aos campi vinculados.
- Regras novas em blocos próprios, curtos, para não reaproximar o limite de 1000 expressões.
- Suíte de testes de regras ampliada a cada fase (casos permitidos e negados por perfil), mantendo as 142 atuais.
- Conteúdo dos modelos e respostas sempre como texto (sem HTML); CSP inalterada.

## 8. Fases de entrega

| Fase | Entrega | Critério de aceite |
|---|---|---|
| 1. Fundação | Perfis novos; empresas e equipes; modelos (com versão); ativos | Prefeito cadastra empresa, pessoas e ativos do seu campus e não alcança outro campus |
| 2. Verificações | Agenda de vencimentos; execução no celular; não conformidades | Equipe executa um checklist completo, com foto, pelo celular |
| 3. Ordens de serviço | OS, workflow configurável, prazos, ateste | Ciclo completo abertura → ateste com prazos calculados pela configuração da Chefia |
| 4. Engenharia e indicadores | Etapa de consultoria, geração de chamado vinculado, painéis | OS vai à SENG e volta com parecer; painel por campus e visão geral |
| 5. Transição | Desativar a categoria de chamado substituída; Ajuda (manuais do Prefeito, da empresa e da SENG) | Manuais publicados; comunicado aos campi |

Cada fase passa pela **homologação** antes da produção. Como a homologação usa o banco real, os ensaios usam um **campus fictício "Teste"**, visível apenas na homologação.

O conteúdo inicial dos modelos parte do manual de Manutenção Predial do CPII (base de referências) e do ETP de manutenção, com a base normativa indicada em cada modelo (ex.: ABNT NBR 5674 — gestão da manutenção; NR-10 para instalações elétricas).

## 9. Pontos em aberto (com a solução que adotarei se não houver objeção)

1. **Publicação de modelos:** qualquer perfil Engenharia cria, edita e publica; o modelo registra autor e disciplina. *(Alternativa: publicação só pela Chefia.)*
2. **Carga da equipe:** OS em análise da Engenharia conta para o profissional como um chamado de consultoria em atendimento (mesmo limite de referência).
3. **Custos:** a OS não registra valores nesta versão. *(Alternativa: campos de custo estimado/realizado para medição do contrato.)*
4. **Transparência pública:** nada do módulo é público nesta versão.

---

## Revisão 1 — 02/12/2026 (fase 1B)

**Motivo.** No teste da fase 1 o cadastro se mostrou insuficiente: tipo de ativo fixo no código, local em texto livre e nenhum ambiente para a SENG manter os próprios padrões. A revisão partiu do estudo do `gem-platform` (árvore de locais, classes de ativo com modelos vinculados, agenda, execução item a item, OS com linha do tempo e fluxo por etapas), adaptado aos processos da SENG — sem copiar modelo de dados nem interface.

**Decisões do Noé (02/12/2026).** (1) Hierarquia de locais de profundidade **livre**, pois varia entre os campi. (2) Classes de ativo: só a Engenharia cria e edita; o campus escolhe. (3) Sem importação por planilha na interface — cargas em lote, se necessárias, são feitas por script direto no banco, com registro em `logs`. (4) O módulo precisa de um ambiente completo de criação e edição dos **padrões** (classes de ativo, modelos de verificação e fluxos de OS).

### O que muda em relação ao texto original

| Tema | Antes (fase 1) | Agora (rev. 1) |
|---|---|---|
| Tipo de ativo | Lista fixa de 21 tipos no código | Coleção `manutClasses`, mantida pela Engenharia, em árvore livre (`pai`) |
| Vínculo modelo × equipamento | Campo `tipoAtivo` no modelo | Lista `modelos[]` (famílias) na **classe** — a classe é mutável; o modelo publicado, não |
| Ficha do ativo | Nome, local (texto), identificação, fabricante | Classe, código automático `CAMPUS-SIGLA-NNN`, local (nó da árvore) + complemento, ativo principal (`pai`), criticidade, fabricante, modelo, série, instalação, garantia e **ficha técnica** com os campos definidos pela classe |
| Local | Texto livre | Coleção `locais` por campus, em árvore livre (edificação, bloco, pavimento, ala, ambiente, área externa, outro) |
| Situação do ativo | ativo / inativo | em operação / em manutenção / desativado |
| Item de verificação | Texto, tipo de resposta, unidade, foto | + grupo, orientação, lista de opções, **faixa admissível** (mín./máx.) e "não conformidade gera OS" |
| Fluxo de OS | Previsto para a fase 3 | Coleção `manutFluxos` já editável pela Chefia: um fluxo **vigente por tipo de OS**, etapas (ação, responsável, prazo em dias, opcional, exige evidência) e prazo total por prioridade |

### Coleções (rev. 1)

- `manutClasses/{id}` — `nome, sigla (2–6, única), disciplina, pai, criticidade, descricao, ativa, campos[{id, rotulo, tipo: texto|numero|data|escolha, unidade, opcoes[], obrigatorio}], modelos[familia]`. Leitura: todo usuário ativo. Escrita: Engenharia/Chefia/Admin. Exclusão: Chefia/Admin (o cliente recusa se houver subclasse ou ativo).
- `manutFluxos/{id}` — `nome, tipoOS: corretiva|preventiva|emergencial|melhoria, descricao, situacao: rascunho|vigente|arquivado, prazos{baixa, media, alta, critica}, etapas[{id, nome, acao: triagem|planejamento|aprovacao|consultoria|execucao|validacao|encerramento, responsavel: gestor|planejador|manutencao|engenharia, prazoDias, opcional, exigeEvidencia}]`. Escrita: Chefia/Admin. Regras do domínio: ao menos duas etapas, uma execução obrigatória, encerramento por último; consultoria é sempre da Engenharia. **A OS copiará as etapas no momento da abertura** (fase 3), de modo que editar o fluxo não altera ordens em andamento — por isso o fluxo não é versionado.
- `locais/{id}` — `campus, nome, tipo, codigo, pai, obs`. Mesma visibilidade dos ativos; escrita e exclusão pelo gestor do campus ou Chefia.
- `ativos/{id}` — `campus, nome, classe, codigo, localId, localDetalhe, pai, criticidade, situacao, identificacao, fabricante, modelo, serie, instaladoEm, garantiaAte, obs, ficha{campoId: valor}, planos[{familia, dataBase}]`.
- `manutModelos` — `tipoAtivo` deixa de existir; itens ganham `grupo, ajuda, min, max, opcoes[], geraOS`.

### Telas

Menu **Manutenção** (cadastros do campus): Ativos · Locais do campus · Empresas e equipes. Menu **Padrões de manutenção**: Classes de ativo · Modelos de verificação · Fluxos de OS (este último visível à SENG e aos gestores; edição só pela Chefia).

Ao cadastrar um ativo, o gestor escolhe a classe e o Portal já traz a criticidade padrão, os campos da ficha e os modelos sugeridos — restando informar a data-base de cada um (ou remover a sugestão).

### Fases revistas

1. Fundação — perfis externos, empresas e equipes (**feita**).
1B. Padrões e cadastros — classes, modelos, fluxos, locais e ficha do ativo (**em homologação desde 02/12/2026**).
2. Verificações — agenda (atrasadas / hoje / próximas) por campus e por empresa, execução item a item no celular com rascunho, foto e faixa admissível, e registro das não conformidades.
3. Ordens de serviço — abertura pelo gestor, pelo planejador ou a partir de não conformidade; etapas copiadas do fluxo vigente; linha do tempo, evidências e prazos.
4. Consultoria da Engenharia (etapa do fluxo), carga da equipe e painéis.
5. Transição da categoria de chamado e Ajuda.

### Fora do escopo (avaliado no estudo e descartado)

Multi-inquilino e planos comerciais; contratos e medições; preventiva por medidor ou por condição; modo offline com sincronização; assinatura com certificado; importação por planilha na interface.
