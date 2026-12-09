# Configuração: planilha do Google, Render, terminal e IMA

Passo a passo para colocar o SIGPO-GV no ar com dados reais. Tudo pode ser feito pelo navegador (inclusive no celular), menos gravar o código no ESP32.

## 1. Conta de serviço do Google

A conta de serviço é um "usuário robô" do Google que o site usa para ler e gravar a planilha. Ela não tem senha: usa uma chave (um arquivo JSON).

1. Entre em [console.cloud.google.com](https://console.cloud.google.com/) com a sua conta Google.
2. No topo, clique na lista de projetos > **Novo projeto**. Nome: `sigpo-gv`. Criar.
3. Com o projeto selecionado, abra **APIs e serviços > Biblioteca**, procure **Google Sheets API** e clique em **Ativar**.
4. Abra **IAM e administrador > Contas de serviço > Criar conta de serviço**. Nome: `sigpo-gv-site`. Clique em **Criar e continuar**, pule as permissões e clique em **Concluir**.
5. Clique na conta criada > aba **Chaves** > **Adicionar chave > Criar nova chave** > **JSON** > **Criar**. O navegador baixa um arquivo `.json`.
6. Anote o e-mail da conta de serviço (termina com `iam.gserviceaccount.com`).

O arquivo JSON é uma senha: não envie para ninguém, não coloque no GitHub e não cole em conversas. Se vazar, apague a chave nessa mesma tela e crie outra.

Se o botão de criar chave estiver bloqueado, a conta Google é de uma organização que proíbe chaves. Use uma conta Gmail pessoal.

## 2. Planilha

1. Use a planilha criada para o projeto (**SIGPO-GV, dados operacionais**) ou crie uma em branco. O site cria as abas e cabeçalhos que faltarem (modelo em [planilha.md](planilha.md)).
2. Clique em **Compartilhar**, cole o e-mail da conta de serviço, escolha **Editor**, desmarque **Notificar pessoas** e clique em **Compartilhar**.
3. Copie o ID da planilha: é o trecho do endereço entre `/d/` e `/edit`.
   `https://docs.google.com/spreadsheets/d/`**`1AbC...xyz`**`/edit`

Não compartilhe a planilha com mais ninguém além de quem administra o sistema: ela tem nomes e os hashes das senhas.

## 3. Variáveis no Render

No [dashboard do Render](https://dashboard.render.com/), abra o serviço **sigpo-gv** > **Environment** e adicione:

| Variável | Valor | Obrigatória |
|---|---|---|
| `PLANILHA_ID` | O ID copiado no passo 2 | Sim |
| `GOOGLE_CREDENCIAIS` | O conteúdo **inteiro** do arquivo JSON da chave (abra num editor de texto, copie tudo, cole) | Sim |
| `SESSAO_SEGREDO` | Já existe (gerada pelo Render) | Sim |
| `TERMINAL_CHAVE` | Uma chave longa e aleatória (ex.: 32 letras e números). A mesma vai no `config.h` do ESP32 | Para o terminal |
| `IMA_SINC_CHAVE` | Outra chave longa e aleatória | Opcional (passo 6) |
| `PRIMEIRO_ACESSO_CODIGO` | Um código só seu, usado uma vez no passo 4 | Temporária |

Em vez de colar o JSON, você pode usar **Secret Files**: adicione um arquivo `google.json` com o conteúdo da chave e crie `GOOGLE_APPLICATION_CREDENTIALS` = `/etc/secrets/google.json`.

Clique em **Save Changes**. A variável antiga `DATABASE_URL` não é mais usada; depois que a versão nova estiver no ar e funcionando, apague a variável e o banco PostgreSQL gratuito (ele expira em 16/12/2026).

Para conferir: entre como administrador e abra **Ferramentas > Planilha e integrações**. Deve aparecer "Conectada" e o nome da planilha. Se aparecer erro de acesso, a planilha não foi compartilhada com o e-mail da conta de serviço.

## 4. Primeiro administrador

Escolha um dos caminhos.

**Pelo site (sem computador):** com `PRIMEIRO_ACESSO_CODIGO` definida, abra `https://sigpo-gv.onrender.com/primeiro-acesso`, digite o código, seu nome, usuário e senha. A tela só funciona enquanto não existe nenhum administrador. Depois, **apague a variável** no Render.

**Pelo computador:** na pasta do projeto, crie um arquivo `.env` (ele não vai para o GitHub):

```
PLANILHA_ID=1AbC...xyz
GOOGLE_APPLICATION_CREDENTIALS=C:\caminho\para\a-chave.json
```

e rode `npm run criar-admin`. O script pede usuário, nome e senha (a senha não aparece na tela) e grava só o hash na aba `usuarios`.

Os outros acessos (supervisão e guarda-vidas) você cria no painel, em **Cadastros > Pessoas e acessos**.

## 5. Terminal (ESP32)

1. No painel, crie os guarda-vidas com usuário de 4 a 8 números e senha de 6 a 8 números, e escolha o posto de lotação.
2. Na pasta `terminal/sigpo_terminal`, copie `config.exemplo.h` para `config.h` e preencha: Wi-Fi, `URL_SITE`, `TERMINAL_CHAVE` (a mesma do Render) e `POSTO` (o código do posto, ex.: `L07`).
3. Grave no ESP32 pelo Arduino IDE (placa ESP32 Dev Module; bibliotecas Keypad e LiquidCrystal_I2C, como antes).
4. No teclado: **A** (entrada) ou **B** (saída), usuário, **#**, senha, **#**. O LCD mostra `ENTRADA 08:02` e o nome.

O terminal conversa com o site por HTTPS (`POST /api/terminal/registrar`, com o cabeçalho `X-Terminal-Chave`). O site confere a senha na aba `usuarios` e grava a linha em `registros`. Sem internet, o registro fica na memória do aparelho com o horário em que foi feito e é enviado quando o sinal volta (a senha fica só na memória RAM até o envio). A cada 5 minutos, das 7h às 20h, o terminal avisa o site que está ligado: o painel mostra o terminal como "Ligado" e o site não "dorme" no meio do expediente.

## 6. Atualização do boletim do IMA

Não precisa fazer nada: o site busca o boletim em `balneabilidade.ima.sc.gov.br` quando liga (se o guardado tiver mais de 6 horas) e depois a cada 6 horas enquanto está no ar. O último boletim válido fica em `dados/balneabilidade.json` e numa cópia na aba `balneabilidade`. Se o IMA estiver fora do ar, o site continua mostrando o último boletim, com a data.

Como o plano gratuito do Render "dorme" sem visitas, você pode garantir buscas regulares de graça pelo GitHub Actions (o arquivo `.github/workflows/balneabilidade.yml` já está pronto):

1. No GitHub do projeto: **Settings > Secrets and variables > Actions > New repository secret**.
2. Nome `IMA_SINC_CHAVE`, valor igual ao da variável `IMA_SINC_CHAVE` do Render.

O agendamento roda às 06:17, 12:17 e 18:17. Também dá para rodar na hora em **Actions > Boletim de balneabilidade (IMA) > Run workflow**, ou pelo botão **Buscar o boletim agora** em **Planilha e integrações**.

Com um Cron Job do Render (pago), o comando é o mesmo:

```bash
curl -fsS -X POST -H "Authorization: Bearer $IMA_SINC_CHAVE" https://sigpo-gv.onrender.com/api/balneabilidade/sincronizar
```

## Limites dos planos gratuitos

- Render: o site "dorme" depois de 15 minutos sem acesso e leva cerca de 1 minuto para acordar. O terminal guarda o registro e reenvia, então nada se perde.
- Google Sheets API: cerca de 60 leituras por minuto para a conta de serviço. O site lê todas as abas numa chamada só e guarda por 30 segundos, ficando bem abaixo disso.
