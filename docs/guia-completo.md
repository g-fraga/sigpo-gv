# SIGPO-GV Web

Portal das praias de Florianópolis com os postos de guarda-vidas e o efetivo em cada um, mais uma área restrita para a equipe (administração, supervisão e guarda-vidas).

> **Protótipo acadêmico com dados fictícios.** Trabalho da disciplina Prática de Programação Web (Análise e Desenvolvimento de Sistemas, FMP). Não tem vínculo oficial com o Corpo de Bombeiros Militar de Santa Catarina. Praias e postos seguem uma lista levantada pelo autor, com posições aproximadas no mapa; pessoas, escalas, horários e números de efetivo são inventados.

**Autor:** Gustavo Fraga

**Site publicado:** https://sigpo-gv.onrender.com/

## Como testar em 2 minutos

1. Abra **https://sigpo-gv.onrender.com/**. Na primeira visita o site pode levar cerca de 1 minuto para "acordar" (plano gratuito do Render).
2. No site público, veja o mapa dos postos, a lista de **Praias e postos** e a página de uma praia, como a Joaquina.
3. Clique em **Área da equipe** e entre com uma das contas abaixo. A senha das três é `demo1234`, e um clique na conta já preenche o formulário.

| Conta | O que olhar |
|---|---|
| `admin@sigpo.demo` (Administração) | **Visão geral** da cidade, cadastros de postos, guarda-vidas, pulseiras e escalas, e a **Auditoria**. |
| `supervisor@sigpo.demo` (Supervisão, região Leste) | **Minha região**, **Registros de presença** com as ausências do dia, **Alertas** e **Terminais** (parte do terminal simulado): escolha o GV 0388 (Joaquina, Posto Pinheirinho) e simule a pulseira para ver a pendência sumir. |
| `gv0417@sigpo.demo` (Guarda-vidas) | **Início**, **Minha escala**, **Meus registros** e **Pedidos de revisão**. |

Para ver a proteção de acesso, entre como supervisão e tente abrir `/painel/guarda-vidas`: a página responde "Acesso não permitido".

### Telas

| Site público: praias e postos | Administração: visão geral |
|---|---|
| ![Lista de praias e postos](docs/telas/1-praias.png) | ![Visão geral da administração](docs/telas/2-administracao.png) |
| **Supervisão: registros de presença** | **Guarda-vidas: início** |
| ![Registros de presença da supervisão](docs/telas/3-supervisao-registros.png) | ![Início do guarda-vidas](docs/telas/4-guarda-vidas.png) |

## O que já funciona

- **Início**: mapa com os 42 postos, busca de praia, números da cidade, dica do dia e as 42 praias por região (Norte, Leste, Sul e Continente). Atualiza sozinho a cada minuto.
- **Praias e postos**: lista com filtro por nome e região.
- **Página de cada praia** (`/praias/joaquina`, por exemplo): um cartão por posto, com o efetivo, o horário da última atualização e o aviso quando o terminal está sem sinal. Praias sem posto mostram orientações e o link da balneabilidade do IMA.
- **Conferir posição dos postos** (`/painel/posicoes`, conta admin): arraste o marcador até a guarita ou cole a coordenada do Google Maps.
- **Segurança**: orientações com fontes citadas.
- **Sobre**: o projeto, como funciona, dados e privacidade.
- **Área da equipe**: três painéis com permissões próprias (veja abaixo).

## Área da equipe: três painéis

Depois do login, cada perfil vai direto para o seu painel. O servidor confere o perfil em **todas** as páginas e rotas da API: esconder um botão não basta, e tentar abrir uma página ou um dado de outro perfil ou de outra região devolve "acesso não permitido".

| Perfil | Vê | Pode fazer |
|---|---|---|
| **Administração** (`admin@sigpo.demo`) | Todas as regiões | Visão geral com filtros e mapa; cadastrar, editar e desativar postos (o histórico fica); cadastrar guarda-vidas e definir o posto base; vincular, bloquear, substituir e desativar pulseiras (uma ativa por pessoa, sem código repetido); criar e alterar escalas (cada alteração é uma nova versão com justificativa), ver conflitos e quem está sem alocação; registros, alertas, revisões, terminais (teclado e simulado); auditoria e "Recriar demonstração" |
| **Supervisão** (`supervisor@sigpo.demo`, região Leste) | Só a própria região | Visão da região; consultar escalas; registros de entrada e saída com ausências e inconsistências; registro manual com justificativa; corrigir registro (o original fica no histórico); tratar alertas com histórico das providências; responder pedidos de revisão; terminais (teclado e simulado) |
| **Guarda-vidas** (`gv0417@sigpo.demo`) | Só os próprios dados | Início com posto, escala e situação de hoje; minha escala (próximos dias, últimos 14 dias e alterações); meus registros (incluindo os que aguardam sincronização); pedir revisão e acompanhar a resposta |

Regras que valem para todos:
- Nada é apagado: correções e respostas criam registros novos e o original fica marcado.
- Toda alteração relevante vai para a auditoria com o nome de quem fez.
- Uma ausência de registro aparece como pendência para verificar, nunca como falta automática.
- O **terminal com teclado** (ESP32) grava cada entrada e saída numa planilha do Google; o servidor busca os registros novos a cada minuto (variáveis `PLANILHA_URL` e `PLANILHA_CHAVE`). O número digitado é o do guarda-vidas (0417 = GV 0417); um número que não é de ninguém cadastrado aparece como aviso e não entra na presença.
- O **terminal simulado** faz o papel do leitor NFC: identifica a pulseira, ignora leitura repetida em menos de 1 minuto, recusa pulseira bloqueada e, sem sinal, guarda a leitura no aparelho até a conexão voltar.
- Novas regiões e novos supervisores cabem na estrutura (tabelas `regioes` e `usuarios.regiao_id`), sem mudar o código.

### Dias da demonstração

A demonstração começa com 6 dias de histórico. A cada novo dia, o sistema **mantém cadastros e histórico** e gera o dia de hoje: escalas a partir do posto base, o cenário das 10:30 e as escalas dos próximos 3 dias. O banco só é refeito do zero quando uma nova versão do sistema é publicada ou quando a administração usa "Recriar demonstração" (Auditoria).

## Como rodar no seu computador

Em qualquer sistema você precisa de **Node.js 20 ou mais novo** e do **Git**. Não é preciso instalar banco de dados: no computador, o sistema usa o PGlite, um PostgreSQL que roda dentro do próprio Node.

Depois de instalar, os comandos para baixar e rodar o projeto são os mesmos nos três sistemas:

```bash
git clone https://github.com/g-fraga/sigpo-gv.git
cd sigpo-gv
npm install
npm run dev
```

Abra **http://localhost:3000** no navegador. Na primeira vez, o servidor cria o banco sozinho na pasta `dados/`. Deixe o terminal aberto enquanto usa o site; para parar, aperte **Ctrl + C**.

### Linux (Ubuntu)

```bash
# 1. Git (se ainda não tiver)
sudo apt update
sudo apt install -y git

# 2. Node.js pelo nvm (só na primeira vez)
wget -qO- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
source ~/.bashrc
nvm install --lts
node -v     # deve mostrar v22 ou mais novo

# 3. Baixar e rodar
git clone https://github.com/g-fraga/sigpo-gv.git
cd sigpo-gv
npm install
npm run dev
```

Não use `sudo apt install nodejs`: a versão do Ubuntu costuma ser antiga demais.

### Windows (10 ou 11)

1. Instale o **Node.js**: baixe a versão **LTS** em [nodejs.org](https://nodejs.org/) e instale com as opções padrão.
2. Instale o **Git**: baixe em [git-scm.com](https://git-scm.com/download/win) e instale com as opções padrão.
3. Feche e abra de novo o terminal. Use o **Prompt de Comando** (procure por `cmd` no menu Iniciar) ou o **PowerShell**.
4. Confira as instalações e rode o projeto:

```bat
node -v
git --version

git clone https://github.com/g-fraga/sigpo-gv.git
cd sigpo-gv
npm install
npm run dev
```

Se preferir instalar pelo terminal, o Windows tem o `winget`:

```bat
winget install OpenJS.NodeJS.LTS
winget install Git.Git
```

### macOS

1. Abra o **Terminal** (Aplicativos > Utilitários > Terminal).
2. Instale o **Git**: digite `git --version`. Se ele não estiver instalado, o macOS oferece instalar as ferramentas de linha de comando; aceite e espere terminar.
3. Instale o **Node.js** de um destes jeitos:
   - baixando o instalador **LTS** em [nodejs.org](https://nodejs.org/); ou
   - pelo nvm, como no Linux (no macOS o terminal usa o arquivo `~/.zshrc`):

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
source ~/.zshrc
nvm install --lts
```

4. Baixe e rode o projeto:

```bash
node -v
git clone https://github.com/g-fraga/sigpo-gv.git
cd sigpo-gv
npm install
npm run dev
```

### Sem Git

Também dá para baixar sem o Git: na página do repositório no GitHub, clique em **Code > Download ZIP**, descompacte o arquivo, abra o terminal dentro da pasta descompactada (`sigpo-gv-main`) e rode `npm install` e depois `npm run dev`. O Node.js continua sendo necessário.

### Problemas comuns

| O que aparece | O que fazer |
|---|---|
| `node` ou `npm` "não é reconhecido" ou "comando não encontrado" | Feche e abra o terminal depois de instalar o Node.js. No Linux e no macOS com nvm, rode `source ~/.bashrc` (Linux) ou `source ~/.zshrc` (macOS). |
| No PowerShell: "a execução de scripts foi desabilitada neste sistema" | Use o Prompt de Comando (`cmd`) ou rode `npm.cmd install` e `npm.cmd run dev`. |
| `npm run dev` abre outro projeto ou diz que não acha `package.json` | O terminal não está dentro da pasta do projeto. Entre nela com `cd sigpo-gv` (ou `cd sigpo-gv-main`, se baixou o ZIP). |
| "address already in use" ou a porta 3000 está ocupada | Rode em outra porta. Linux e macOS: `PORT=3001 npm run dev`. Prompt de Comando: `set PORT=3001 && npm run dev`. PowerShell: `$env:PORT=3001; npm run dev`. Depois abra http://localhost:3001. |
| Quero começar a demonstração do zero | Pare o servidor (Ctrl + C) e rode `npm run reset`. |

### Contas de demonstração

| Perfil | E-mail | Senha |
|---|---|---|
| Administração | admin@sigpo.demo | demo1234 |
| Supervisão (região Leste) | supervisor@sigpo.demo | demo1234 |
| Guarda-vidas (GV 0417) | gv0417@sigpo.demo | demo1234 |

### Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Inicia o servidor e reinicia sozinho quando você salva um arquivo. |
| `npm start` | Inicia o servidor (modo de publicação). |
| `npm run reset` | Apaga e recria o banco com os dados de demonstração. |
| `npm test` | Roda os testes automáticos (veja abaixo). |

### Testes automáticos

`npm test` sobe o servidor com um banco novo e confere, em poucos segundos:

- o site público não mostra nomes de pessoas;
- senha errada é recusada e, sem login, as rotas internas respondem 401;
- cada perfil é levado ao seu painel;
- a administração vê todas as regiões, e a supervisão só a própria, mesmo pedindo outra;
- a supervisão não acessa a administração nem faz registro em posto de outra região;
- o registro manual exige justificativa;
- o guarda-vidas não vê dados de outros e não pede revisão de registro de outra pessoa.

Os mesmos testes rodam no GitHub a cada envio (aba **Actions**).

## Praias e postos (catálogo)

Os dados reais ficam em dois arquivos, que você pode abrir no LibreOffice/Excel (separados por ponto e vírgula):

- `server/catalogo/praias.csv`: as 42 praias e a Lagoa da Conceição, com região e observação.
- `server/catalogo/postos.csv`: os postos (código, praia, nome, tipo, se é sazonal, latitude, longitude, precisão e observação).

Hoje o arquivo tem **42 postos** e todos com posição **aproximada**. Para conferir:

1. Rode `npm run dev`, entre como `admin@sigpo.demo` e abra **Conferir a posição dos postos** (`/painel/posicoes`).
2. Arraste cada marcador até a guarita, ou cole a coordenada copiada do Google Maps (botão direito em cima da guarita, depois clique na coordenada).
3. Clique em **Baixar postos.csv** e substitua o arquivo `server/catalogo/postos.csv` no repositório.

As posições conferidas ficam guardadas mesmo quando a demonstração é recriada. No servidor publicado, o ajuste fica desligado (as contas de demonstração são públicas); para ligar, use a variável `AJUSTE_POSICOES=sim`.

Para incluir um posto novo, acrescente uma linha no `postos.csv` com um código novo (ex.: `N20`) e rode `npm run reset`.

## O relógio da demonstração

O site simula um dia de temporada. Quando o banco é criado, o relógio do sistema marca **10:30** e anda junto com o tempo real. Assim, mesmo apresentando à noite, os postos aparecem em operação. Na virada do dia, os cadastros e o histórico continuam e o sistema gera as escalas e o cenário do novo dia. Quando os arquivos de dados mudam (nova versão), o banco é recriado do zero. `npm run reset` recria tudo e volta o relógio para 10:30 na hora que você quiser.

## Tecnologias

| Parte | Tecnologia | Por quê |
|---|---|---|
| Páginas | HTML, CSS e JavaScript puro | Mostra a base da web sem esconder nada atrás de framework. |
| Servidor | Node.js + Express 5 | Rotas da API e das páginas em JavaScript, a mesma linguagem do navegador. |
| Banco | PostgreSQL (PGlite no computador, PostgreSQL no servidor) | Banco relacional de verdade. O PGlite roda dentro do Node, sem instalar nada. |
| Login | cookie-session + bcryptjs | Sessão em cookie assinado; senha guardada só como hash. |
| Mapa | Leaflet + OpenStreetMap | Mapa livre, sem chave de API. |
| Fontes | Barlow e Barlow Condensed (servidas pelo próprio site) | Sem depender de serviço externo. |

## Estrutura de pastas

```
server/
  index.js          servidor: segurança, sessão, rotas e recriação diária da demonstração
  db.js             conexão com o banco (PGlite ou PostgreSQL)
  relogio.js        relógio da demonstração
  dados-demo.js     cria o banco: catálogo real (CSV) + pessoas e leituras fictícias
  catalogo/         praias.csv e postos.csv
  reset.js          comando npm run reset
  paginas.js        monta cada página dentro do molde (cabeçalho, menu e rodapé)
  sql/schema.sql    tabelas do banco
  regras/presenca.js  calcula quem está em cada posto a partir da escala e das leituras
  rotas/publico.js  API pública (só números, sem dados pessoais)
  rotas/auth.js     login, logout e controle de perfil
  rotas/admin.js    administração: postos, guarda-vidas, pulseiras, escalas, auditoria
  rotas/painel.js   operação (admin e supervisão): visão, registros, alertas, revisões, terminal
  rotas/gv.js       área do guarda-vidas (só os próprios dados)
  regras/validacao.js  validações e escopo de região
views/
  molde.html        cabeçalho, menu e rodapé comuns
  paginas/          conteúdo de cada página
test/
  permissoes.test.js  testes automáticos (npm test)
docs/telas/         prints usados neste README
public/
  css/site.css      estilos
  js/               scripts das páginas públicas
  js/painel/        scripts dos painéis (base.js monta o menu de cada perfil)
  img/              ícone
```

## API pública

| Método e rota | Retorna |
|---|---|
| `GET /api/publico/situacao` | Relógio, totais da cidade, praias e postos com o efetivo atual. |
| `GET /api/publico/praias/:slug` | Uma praia e seus postos. |
| `POST /api/auth/entrar` | Faz login (`{ email, senha }`). |
| `POST /api/auth/sair` | Encerra a sessão. |
| `GET /api/auth/eu` | Usuário logado. |

## Publicação (Render)

O GitHub só guarda o código; quem roda o site é o Render (plano gratuito).

**Site publicado:** https://sigpo-gv.onrender.com

O repositório tem o arquivo `render.yaml` (Blueprint): ele cria o site e o banco e liga os dois sozinho, sem copiar senha. O serviço foi criado pelo endereço público do repositório, sem o aplicativo do GitHub ligado ao Render; por isso uma versão nova só entra no ar com **Manual Deploy > Deploy latest commit** no painel do Render. Para publicar sozinho a cada `git push`, conecte a conta do GitHub em Render > Account Settings > Git. Os passos abaixo são o caminho manual, caso precise refazer.

1. Entre em [render.com](https://render.com) com a sua conta do GitHub.
2. **New > Postgres**: nome `sigpo-gv-banco`, plano **Free**. Depois de criado, copie a **Internal Database URL**.
3. **New > Web Service**: escolha o repositório `sigpo-gv`, na mesma região do banco.
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Instance Type: **Free**
4. Em **Environment Variables**, adicione:
   - `NODE_ENV` = `production`
   - `SESSAO_SEGREDO` = clique em **Generate** (texto aleatório)
   - `DATABASE_URL` = a Internal Database URL copiada no passo 2
5. Clique em **Deploy**. O endereço fica parecido com `https://sigpo-gv.onrender.com`.

Cuidados do plano gratuito:
- O site "dorme" depois de 15 minutos sem visitas e leva cerca de 1 minuto para acordar. Abra o endereço uns minutos antes de apresentar.
- O banco gratuito do Render expira 30 dias depois de criado. Para uma apresentação, crie com até 30 dias de antecedência.
- Depois de um `git push`, publique com **Manual Deploy > Deploy latest commit**, ou deixe automático com o gancho de publicação (abaixo).

**Publicação automática com o gancho do Render.** O arquivo `.github/workflows/testes.yml` roda os testes a cada envio para a branch `main` e, se todos passarem, pede ao Render para publicar. Para ligar:

1. No Render, abra o serviço `sigpo-gv` > **Settings** > **Deploy Hook** e copie o endereço.
2. No GitHub, abra o repositório > **Settings** > **Secrets and variables** > **Actions** > **New repository secret**, com o nome `RENDER_DEPLOY_HOOK` e o endereço copiado como valor.

Sem esse segredo, os testes continuam rodando e a publicação automática é só pulada.

Neste repositório o segredo já está configurado: cada envio para a `main` que passa nos testes é publicado sozinho em https://sigpo-gv.onrender.com.
- No servidor, use PostgreSQL de verdade (`DATABASE_URL`). O PGlite usa memória demais para os 512 MB do plano gratuito.
