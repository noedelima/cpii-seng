# Notificações por e-mail (v3.1)

Cada aviso do sino do Portal pode chegar também por e-mail ao destinatário, com um
botão **Abrir no Portal**. A configuração é feita **inteira pela área
administrativa** (Administração › **E-mail**, perfis Chefe de Seção e
Administrador), sem precisar mexer no GitHub ou no Azure depois da implantação.

## Como funciona

```
ação no Portal (ex.: novo chamado)
  → o navegador cria as notificações do sino (como antes, sob as Security Rules)
  → POST /api/notificacoes/email { ids }            (sem esperar a resposta)
      → o servidor lê cada notificação (precisa ser real, recente e criada pelo
        próprio chamador), o e-mail e a preferência do destinatário
      → envia UM e-mail por destinatário (nenhum endereço é exposto a outros)
```

- **O envio é sempre no servidor** (Azure Functions do SWA). O navegador nunca vê
  credenciais.
- **O conteúdo vem da notificação já validada pelas rules** (texto ≤ 300
  caracteres, link restrito a `#/chamado/…` ou `#/demanda/…`), não do corpo da
  requisição. Não é possível usar o endpoint para mandar texto livre.
- **Limites:** deduplicação por notificação, janela de 15 min e até 300 e-mails
  por usuário a cada 10 min (por instância).
- **Preferência pessoal:** em *Meu espaço › Avisos por e-mail* cada usuário pode
  desligar os e-mails para si (`prefs/{uid}.emailNotif`). Usuários inativos não
  recebem.
- **Tipos de aviso:** a Chefia escolhe na tela quais tipos vão por e-mail (por
  padrão, todos menos "Anexos no chamado").

## Modos de envio

| | Microsoft 365 (Graph) — recomendado | SMTP |
|---|---|---|
| Credencial | Registro de aplicativo (tenant ID, client ID, segredo) | Usuário e senha |
| Remetente | Qualquer caixa permitida ao app, **inclusive a compartilhada `engenharia@`** | A própria conta, ou outra com "Enviar como" |
| MFA da conta | Não se aplica | Conta não pode exigir MFA |
| Validade | Segredo do app expira (renovar e colar no Portal) | **A Microsoft desliga o SMTP com senha no Exchange Online a partir do fim de jan/2027** (exceções até 31/03/2027) |

Fontes: [aviso da Microsoft de 16/12/2026](https://techcommunity.microsoft.com/blog/exchange/reminder-smtp-auth-basic-authentication-will-be-disabled-by-default-soon/4583078);
[cronograma atualizado](https://techcommunity.microsoft.com/blog/exchange/updated-exchange-online-smtp-auth-basic-authentication-deprecation-timeline/4489835);
[enviar e-mail de aplicativo pelo Microsoft 365](https://learn.microsoft.com/exchange/mail-flow-best-practices/how-to-set-up-a-multifunction-device-or-application-to-send-email-using-microsoft-365-or-office-365).

### Pedido à DTI — modo Microsoft 365 (Graph)

1. Criar um registro de aplicativo no Microsoft Entra ID (ex.: "Portal da Engenharia — e-mail").
2. Conceder a permissão **de aplicativo** Microsoft Graph `Mail.Send`, com consentimento de administrador.
3. **Restringir** o app à caixa remetente (RBAC for Applications no Exchange Online, ou Application Access Policy) — sem isso, `Mail.Send` permite enviar como qualquer caixa do locatário.
4. Gerar um segredo do cliente e repassar à SENG: ID do locatário, ID do aplicativo e o segredo (com a data de validade).

### Uso inicial — SMTP com `geeng@`

Servidor `smtp.office365.com`, porta 587 (STARTTLS), usuário `geeng@cp2.g12.br`.
Requer "SMTP autenticado" habilitado na caixa (DTI) e conta sem MFA. Para usar
`engenharia@` como remetente, `geeng@` precisa de "Enviar como" nela. O botão
**Enviar e-mail de teste** manda para o seu próprio e-mail e mostra a causa
provável da falha (SMTP AUTH desativado, senha/MFA, "Enviar como", conexão, TLS).

## Segurança

- **Segredos cifrados** com AES-256-GCM (`api/src/shared/cripto.js`), amarrados
  ao campo (AAD). A chave é derivada (HKDF-SHA256) da App Setting `EMAIL_CHAVE`
  ou, na falta dela, da chave privada da service account `FB_SA_JSON` que já
  existe — então **não é preciso criar nada no Azure para começar**. Se a origem da
  chave mudar, basta redigitar o segredo na tela.
- O segredo **nunca volta ao navegador**: a tela só mostra "definida" e permite
  substituir.
- `config/email` só é lido/gravado por Chefe/Admin (rules). Toda alteração e todo
  teste geram registro no **log de auditoria**, no mesmo commit, **sem segredos**.
- SMTP só com TLS (STARTTLS obrigatório na 587, TLS direto na 465), TLS ≥ 1.2 e
  certificado validado. Cabeçalhos sanitizados (sem quebra de linha).
- **LGPD (minimização, art. 6º, III):** o e-mail leva só o resumo do aviso e o
  link — sem nomes de quem agiu nem outros dados pessoais.

## Implantação (uma vez)

1. **Publicar as Security Rules** (`config/email` e `prefs/{uid}`):
   `firebase deploy --only firestore:rules --project cpii-seng`
2. **Leitura pelo servidor:** na service account do `FB_SA_JSON`, conceder o papel
   **Cloud Datastore Viewer** (somente leitura) no projeto `cpii-seng` (Google
   Cloud › IAM). É o mesmo papel previsto no ADR-003. Sem ele o teste funciona,
   mas os avisos automáticos não saem por e-mail — a tela mostra "Leitura pelo
   servidor: Pendente".
3. *(Opcional, recomendado)* App Setting `EMAIL_CHAVE` no SWA com 32+ caracteres
   aleatórios (`openssl rand -base64 48`), para não depender da chave da service
   account. Depois de criá-la, redigite o segredo na tela.
4. No Portal: Administração › **E-mail** → preencher, **Enviar e-mail de teste**,
   marcar "Enviar as notificações também por e-mail" e salvar.

## Endpoints

| Endpoint | Quem | O quê |
|---|---|---|
| `GET /api/email/config` | Chefe/Admin | configuração sem segredos + diagnóstico |
| `PUT /api/email/config` | Chefe/Admin | salva; `senha`/`segredo` só substituem |
| `POST /api/email/teste` | Chefe/Admin | e-mail de teste para o próprio gestor |
| `POST /api/notificacoes/email` | usuário ativo | envia as notificações que ele acabou de criar |
