# SIGPO-GV Web: guia completo

Portal das praias de Florianópolis com os postos de guarda-vidas, a balneabilidade (IMA) e uma área restrita para a equipe. Protótipo acadêmico, sem vínculo oficial com o Corpo de Bombeiros Militar de Santa Catarina.

- Configuração da planilha, do Render, do terminal e do IMA: [configuracao.md](configuracao.md)
- Modelo da planilha (abas e colunas): [planilha.md](planilha.md)

## Como funciona

```
Teclado ──► ESP32 ──HTTPS──► site (confere a senha) ──► planilha do Google (aba registros)
                                   │
                                   ├──► portal público: guarda-vidas por posto (só números)
                                   └──► painéis: administração, supervisão e guarda-vidas
IMA (balneabilidade.ima.sc.gov.br) ──► site (a cada 6 h) ──► dados/balneabilidade.json + aba balneabilidade
```

- **Dados operacionais** na planilha privada: `registros`, `usuarios`, `escalas`, `postos`, `pedidos` (e `balneabilidade`, escrita pelo site). O site lê todas as abas numa chamada e guarda por 30 segundos.
- **Login** pela aba `usuarios`: a senha é conferida com bcrypt e a sessão fica num cookie assinado (httpOnly, secure no site publicado). 5 senhas erradas para o mesmo usuário bloqueiam por 15 minutos.
- **Terminal**: o ESP32 envia usuário e senha para `POST /api/terminal/registrar`, protegido pela `TERMINAL_CHAVE`. A lista de senhas não fica no aparelho.
- **Presença**: o último registro do dia de cada pessoa diz onde ela está. Posto sem terminal ligado e sem registro no dia aparece como "Sem atualização", nunca como "sem guarda-vidas". Ausência de registro nunca vira falta automática.
- **Balneabilidade**: o site copia a classificação do IMA (própria ou imprópria) de cada ponto de coleta de Florianópolis, com a data da coleta, e liga cada ponto à praia do catálogo.

### Telas

Com os dados fictícios do modo de teste.

| Balneabilidade | Página da praia (celular) | Pessoas e acessos |
|---|---|---|
| ![Balneabilidade](telas/1-balneabilidade.png) | ![Praia no celular](telas/2-praia-celular.png) | ![Pessoas e acessos](telas/3-pessoas-e-acessos.png) |

## Área da equipe: três painéis

| Perfil | O que faz |
|---|---|
| Administração | Visão geral, alertas, registros, pedidos de revisão, **Pessoas e acessos**, escalas, postos, posição dos postos, terminais e **Planilha e integrações** |
| Supervisão | Visão geral, alertas, registros (com lançamento e correção), pedidos de revisão, escalas e terminais |
| Guarda-vidas | O próprio dia, a própria escala, os próprios registros e pedidos de revisão |

Cada rota da API confere o perfil no servidor; esconder um botão não basta.

## Como rodar no seu computador

Você precisa de **Node.js 20 ou mais novo** e do **Git**. Sem a planilha configurada, o site usa uma "planilha" na memória com dados fictícios (aviso amarelo no topo), para testar tudo sem o Google.

```bash
git clone https://github.com/g-fraga/sigpo-gv.git
cd sigpo-gv
npm install
npm run dev
```

Abra **http://localhost:3000**. Para usar a planilha de verdade no computador, crie um arquivo `.env` com `PLANILHA_ID` e `GOOGLE_APPLICATION_CREDENTIALS` (veja [configuracao.md](configuracao.md)) e rode `node --env-file=.env server/index.js`.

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
| `npm run dev` diz que não acha `package.json` | O terminal não está dentro da pasta do projeto. Entre nela com `cd sigpo-gv`. |
| A porta 3000 está ocupada | Linux e macOS: `PORT=3001 npm run dev`. Prompt de Comando: `set PORT=3001 && npm run dev`. PowerShell: `$env:PORT=3001; npm run dev`. |

### Contas de teste (só sem a planilha)

| Perfil | Usuário | Senha |
|---|---|---|
| Administração | admin | sigpo-admin |
| Supervisão | supervisor | sigpo-super |
| Guarda-vidas | 1001 a 1006 | 246810 |

Com a planilha configurada, essas contas não existem: os acessos são os da aba `usuarios`.

### Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Inicia o servidor e reinicia sozinho quando você salva um arquivo. |
| `npm start` | Inicia o servidor (modo de publicação). |
| `npm run criar-admin` | Cria o primeiro administrador na planilha (pede a senha sem mostrar). |
| `npm test` | Roda os testes automáticos. |

### Testes automáticos

`npm test` confere, sem precisar do Google nem do IMA (usa uma planilha na memória e um boletim de exemplo):

- leitura do JSON do IMA (formato atual e antigo), associação de cada ponto à praia e à região, e o último boletim válido mantido quando a busca falha;
- leitura de valores digitados à mão na planilha (datas, "sim/não", zero à esquerda) e as regras de presença;
- login, bloqueio por tentativas, usuário desativado e permissões de cada perfil;
- a rota do terminal: chave, senha, bloqueio, entrada e saída, repetição, reenvio e registros guardados sem internet;
- correções e pedidos de revisão gravando linhas novas, com justificativa e autor.

Os mesmos testes rodam no GitHub a cada envio (aba **Actions**).

## Praias, postos e regiões

O catálogo fica em `server/catalogo/praias.csv` (42 praias e a Lagoa da Conceição) e `server/catalogo/postos.csv`. A aba `postos` da planilha vale por cima do catálogo. Regiões: Norte da Ilha, Leste da Ilha (com a Lagoa da Conceição), Sul da Ilha, Centro e Continente.

## Estrutura de pastas

```
server/
  index.js              servidor Express, páginas e rotas
  paginas.js            monta as páginas (balneabilidade e praias já saem prontas do servidor)
  dados/                planilha do Google, planilha na memória, cache, leitura das abas, catálogo
  balneabilidade/       busca no IMA, associação às praias e último boletim
  regras/               presença, terminais e validações
  rotas/                API pública, login, terminal, administração, supervisão, guarda-vidas
  catalogo/             praias e postos (CSV)
public/                 CSS e JavaScript das páginas
views/                  páginas HTML
terminal/               código do ESP32 (versão 2) e exemplo de config.h
scripts/criar-admin.js  cria o primeiro administrador
test/                   testes automáticos
docs/                   este guia, configuração e modelo da planilha
```

## API

| Rota | Quem usa |
|---|---|
| `GET /api/publico/situacao` | Público: postos (só números), praias e resumo da balneabilidade |
| `GET /api/publico/praias/:slug` | Público: uma praia, seus postos e pontos do IMA |
| `GET /api/publico/balneabilidade` | Público: todos os pontos de Florianópolis do último boletim |
| `POST /api/terminal/registrar` | Terminal ESP32 (cabeçalho `X-Terminal-Chave`) |
| `POST /api/terminal/ping` | Terminal ESP32: "estou ligado" |
| `POST /api/balneabilidade/sincronizar` | Agendador externo (`Authorization: Bearer IMA_SINC_CHAVE`) ou administração |
| `/api/auth/*`, `/api/admin/*`, `/api/painel/*`, `/api/gv/*` | Área da equipe, com login e perfil conferidos no servidor |

## Publicação (Render)

Cada envio para a branch `main` roda os testes no GitHub Actions e, se passarem, pede ao Render para publicar (segredo `RENDER_DEPLOY_HOOK`). Variáveis de ambiente e o passo a passo estão em [configuracao.md](configuracao.md).
