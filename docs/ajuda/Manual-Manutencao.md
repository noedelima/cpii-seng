# Manual da Manutenção — Portal da Engenharia · Colégio Pedro II

**Colégio Pedro II · Seção de Engenharia — SENG/DECOF**

Guia do módulo de **Manutenção**: cadastro dos locais e dos ativos de cada campus, verificações periódicas (checklists) e ordens de serviço. Cada seção é autocontida e pode ser lida isoladamente.

> [!importante] **A manutenção continua sendo do campus.** A Prefeitura e a DIAD seguem responsáveis pela manutenção da unidade e pela fiscalização do contrato. A Seção de Engenharia fornece os **padrões** (o que verificar, com que periodicidade, e por quais etapas uma ordem de serviço passa) e presta **consultoria** quando o campus a solicita dentro da ordem de serviço.

> [!nota] **Implantação gradual.** O módulo é habilitado campus a campus pela Chefia da Seção de Engenharia. Enquanto o seu campus não estiver habilitado, o menu Manutenção não aparece.

---

## Sumário

1. Quem faz o quê
2. Conceitos essenciais
3. Seção de Engenharia — Padrões (classes, modelos e fluxos)
4. Gestor do campus — Locais do campus
5. Gestor do campus — Ativos
6. Gestor do campus — Empresas e equipes
7. Verificações — a agenda
8. Verificações — executar no celular
9. Verificações — não conformidades e "não realizada"
10. Ordens de serviço — abrir
11. Ordens de serviço — conduzir as etapas
12. Consultoria da Engenharia
13. Painel
14. Perguntas frequentes

---

## 1. Quem faz o quê

| Perfil | Quem é | O que faz no módulo |
|---|---|---|
| **Gestor do campus** | Prefeito(a) e DIAD (perfil Campus) | Cadastra locais, ativos, empresas e pessoas; acompanha as verificações; abre e conduz ordens de serviço; fiscaliza. |
| **Planejador** | Pessoa da empresa de manutenção | Abre e planeja ordens de serviço; executa verificações; pausa e retoma ordens. |
| **Equipe de manutenção** | Executantes da empresa | Executa as verificações e as etapas de execução das ordens; anexa evidências. |
| **Engenharia (destacados)** | Engenheiros designados pela Chefia, por disciplina | Criam e mantêm classes de ativo e modelos de verificação da sua disciplina; assumem consultorias. |
| **Chefia da Seção** | Chefe e Administrador | Define os fluxos e prazos das ordens de serviço; habilita campi; mantém qualquer padrão. |

Planejador e equipe de manutenção são **pessoas externas**: só enxergam os campi aos quais o gestor as vinculou.

## 2. Conceitos essenciais

- **Local** — onde as coisas estão: edificação, bloco, pavimento, ambiente. Cada campus monta a sua árvore, com quantos níveis precisar.
- **Classe de ativo** — o tipo do equipamento ou instalação (ex.: *Quadro elétrico*, *Extintor*). Definida pela Engenharia; traz a sigla do código, os campos da ficha técnica e os modelos de verificação aplicáveis.
- **Ativo** — um equipamento ou instalação concreto do campus (ex.: *QGBT do Bloco A*), ligado a uma classe e a um local.
- **Modelo de verificação** — o checklist, com a sua periodicidade (ex.: *Painel elétrico — inspeção visual*, bimestral).
- **Verificação** — a aplicação de um modelo a um ativo em um ciclo. A **data-base** informada no cadastro do ativo é a primeira; as seguintes seguem a periodicidade.
- **Não conformidade** — item de verificação reprovado. Vira ordem de serviço ou é dispensada, com motivo.
- **Ordem de serviço (OS)** — o serviço a executar, da abertura ao encerramento, passando pelas etapas do **fluxo** do seu tipo.

## 3. Seção de Engenharia — Padrões (classes, modelos e fluxos)

O grupo **Padrões de manutenção** do menu reúne três telas. Ele aparece apenas para quem mantém padrões: a Chefia e os engenheiros destacados (classes e modelos) e a Chefia (fluxos).

**Classes de ativo.** Use **+ Nova classe** (ou **+ Subclasse** em uma linha, para agrupar — ex.: *Instalações elétricas › Quadro elétrico*). Informe:

- **Sigla** (2 a 6 caracteres) — compõe o código dos ativos: `CAMPUS-SIGLA-001`.
- **Disciplina responsável** e **criticidade padrão**.
- **Ficha técnica** — campos próprios da classe (texto, número com unidade, data ou lista de opções), obrigatórios ou não. O campus os preenche ao cadastrar o ativo.
- **Modelos de verificação aplicáveis** — serão sugeridos automaticamente no cadastro do ativo.

**Modelos de verificação.** O modelo nasce como **rascunho**; só depois de **publicado** fica disponível. Versão publicada não é editada: use **Nova versão**, ajuste e publique — a nova passa a valer nas verificações seguintes. Em cada item, defina:

- o **tipo de resposta**: Conforme / Não conforme, Medida, Lista de opções ou Texto livre;
- em medidas, a **faixa admissível** (mínimo e máximo): fora dela, o item é marcado como não conforme automaticamente;
- se a **foto é obrigatória** e se a não conformidade **gera ordem de serviço**;
- opcionalmente, um **grupo** (para organizar a tela de execução) e uma **orientação** para quem executa.

> [!nota] **Destaque por disciplina.** Cada engenheiro mantém apenas os padrões das disciplinas para as quais foi destacado pela Chefia (Administração → Usuários). Para os demais, o grupo não aparece no menu.

**Fluxos de OS** (somente a Chefia). Para cada tipo de ordem — corretiva, preventiva, emergencial, melhoria — defina as **etapas**, o **responsável** e o **prazo** de cada uma, e o **prazo total por prioridade**. Só um fluxo fica **vigente** por tipo. A ordem copia as etapas no momento em que é aberta: alterar o fluxo não muda ordens em andamento. Sem fluxo vigente, o tipo não pode ser usado.

## 4. Gestor do campus — Locais do campus

Em **Manutenção → Locais do campus**, comece pelas edificações ou blocos (**+ Novo local**) e detalhe com **+ Dentro** em cada linha: pavimentos, alas, ambientes. Não há limite de níveis. Um local só pode ser excluído quando não contém outros locais nem ativos.

## 5. Gestor do campus — Ativos

Em **Manutenção → Ativos → + Novo ativo**:

1. Escolha a **classe**. O Portal traz a criticidade padrão, os campos da ficha técnica e os **modelos de verificação sugeridos**.
2. Informe o **nome** e o **local**. O **código** é gerado automaticamente se ficar em branco.
3. Se o ativo fizer parte de outro (ex.: quadro parcial alimentado pelo QGBT), indique o **ativo principal**.
4. Preencha os dados do equipamento e a ficha técnica.
5. Em cada verificação sugerida, informe a **data-base** (o dia da primeira verificação) — ou remova a linha, se não se aplicar.

> [!importante] **A data-base define a agenda.** As datas seguintes seguem a periodicidade do modelo a partir dela. Ciclos anteriores ao cadastro não são cobrados: informar uma data-base antiga não cria pendências retroativas.

Para retirar um ativo de uso, mude a situação para **Desativado** — ele deixa de gerar verificações e o histórico é preservado.

## 6. Gestor do campus — Empresas e equipes

Em **Manutenção → Empresas e equipes**, cadastre a empresa pelo **CNPJ** (com o contrato e o Processo SUAP) e, dentro dela, as pessoas: **planejador** e **equipe de manutenção**. Informe ao cadastrado a senha inicial; ele a troca no primeiro acesso, em *Meu espaço*.

Se a empresa já atende outro campus, basta informar o CNPJ: ela é vinculada também ao seu. Quando alguém deixar de atender o campus, use **Retirar acesso**.

## 7. Verificações — a agenda

**Manutenção → Verificações** mostra o que há para fazer:

| Visão | O que reúne |
|---|---|
| **A fazer** | Atrasadas, as que vencem hoje e as já iniciadas. |
| **Próximos 30 dias** | As programadas. Dentro de 7 dias da data prevista aparece o botão **Antecipar**. |
| **Concluídas no ciclo** | As já realizadas no ciclo corrente. |

Use os filtros por campus, classe e local. Abaixo da agenda ficam as **não conformidades em aberto** e o **histórico de cumprimento**, com exportação em planilha.

## 8. Verificações — executar no celular

1. Na agenda, toque em **Iniciar** (ou **Continuar**).
2. Responda item a item. Cada resposta é **gravada na hora**: dá para interromper e retomar depois, do mesmo ponto, inclusive em outro aparelho.
3. Em item **não conforme**, descreva o problema na observação (obrigatório).
4. Onde houver **foto obrigatória**, use **+ Foto**. Sem sinal no local, tire a foto com a câmera do aparelho e anexe depois.
5. Ao final, toque em **Concluir verificação**. O Portal aponta o que estiver faltando.

> [!importante] **Depois de concluída, a verificação não pode mais ser alterada.** Confira as respostas antes de concluir. Enquanto estiver em andamento, é possível **Descartar** e começar de novo.

## 9. Verificações — não conformidades e "não realizada"

**Não conformidades.** Abra a verificação concluída e, em cada item reprovado:

- **Abrir ordem de serviço** — o formulário já vem com o ativo, o local e a descrição do problema (gestor, planejador ou Chefia); ou
- **Dispensar**, informando o motivo (gestor ou Chefia).

**Não realizada.** A verificação pode ser feita da data prevista (ou até 7 dias antes) até a data seguinte da grade. Passado esse limite sem execução, o ciclo fica registrado como **não realizada** — registro permanente, que entra na estatística de cumprimento. O gestor pode anotar uma **justificativa** (ex.: campus em recesso), que não altera a situação do registro.

Verificação iniciada e concluída depois do limite conta como **realizada com atraso**.

## 10. Ordens de serviço — abrir

Em **Manutenção → Ordens de serviço → + Nova ordem de serviço** (ou a partir de uma não conformidade):

1. Escolha o **tipo** — aparecem apenas os tipos com fluxo vigente.
2. Informe **título** e **descrição**: o que precisa ser feito, o que foi observado, riscos e restrições de acesso ou horário.
3. Indique o **ativo** ou, não havendo, o **local**.
4. Defina a **prioridade** — ela determina o prazo total de atendimento.

A tela mostra as etapas pelas quais a ordem vai passar antes de você confirmar.

## 11. Ordens de serviço — conduzir as etapas

Na ordem, o quadro **Ação do momento** mostra de quem é a vez. Quem responde pela etapa pode:

- **Concluir etapa**, registrando o que foi feito ou decidido;
- quando a etapa seguinte for opcional, escolher entre **seguir para ela** ou **dispensá-la**;
- **Devolver à etapa anterior**, com motivo (ex.: planejamento a refazer; serviço não validado).

Etapas que **exigem evidência** só são concluídas com ao menos uma foto ou PDF anexado **durante a própria etapa**.

| Ação | Quem pode |
|---|---|
| Concluir ou devolver a etapa | O responsável pela etapa; o gestor do campus, como fiscal, nas etapas que não são da Engenharia; a Chefia. |
| Pausar e retomar | Gestor, planejador e Chefia. A pausa **não interrompe a contagem do prazo**. |
| Cancelar | Gestor e Chefia, com motivo. |
| Comentar e anexar evidências | Todos os envolvidos, enquanto a ordem estiver aberta. |

Ordem **encerrada** ou **cancelada** não é reaberta: se o problema voltar, abra uma nova.

## 12. Consultoria da Engenharia

Quando o fluxo tem a etapa **Consultoria da Engenharia**, quem conclui a etapa anterior decide se a ordem passa por ela. Use-a quando houver dúvida técnica, risco ou necessidade de especificação — ela substitui o chamado de consultoria para assuntos de manutenção.

Na Engenharia, a ordem aparece em **Aguardando minha ação**. O profissional clica em **Assumir consultoria**, registra o parecer na etapa e a conclui, devolvendo a ordem ao campus. A consultoria assumida aparece na carga de trabalho do profissional.

## 13. Painel

**Manutenção → Painel** resume a situação do campus (ou de todos os campi, para a Seção de Engenharia): verificações a fazer e atrasadas, percentual de cumprimento, não realizadas, não conformidades em aberto, ordens abertas e atrasadas, ordens aguardando a Engenharia e tempo médio de encerramento. O período dos indicadores é selecionável.

## 14. Perguntas frequentes

**O menu Manutenção não aparece para mim.** O módulo ainda não foi habilitado para o seu campus, ou — no caso de pessoa de empresa — o gestor ainda não fez o seu vínculo com o campus.

**Cadastrei o ativo e não apareceu nada na agenda.** Confira se há modelo associado **com data-base** e se o modelo está publicado. Verificações com data futura aparecem em *Próximos 30 dias* apenas quando faltam 30 dias ou menos.

**Não consigo abrir ordem de determinado tipo.** Ainda não há fluxo vigente para ele. Solicite à Chefia da Seção de Engenharia.

**Concluí a verificação com um erro.** Verificação concluída não é alterada. Registre a correção em uma ordem de serviço ou comunique o gestor do campus.

**A empresa não usa o sistema; a ordem fica parada?** Não: o gestor do campus pode concluir as etapas da empresa, registrando o que foi executado e anexando as evidências. Fica gravado em nome de quem registrou.

**Posso apagar um registro de "não realizada"?** Não. É possível apenas anotar a justificativa.
