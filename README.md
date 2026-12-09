# SIGPO-GV Web

> Portal das praias de Florianópolis: onde tem guarda-vidas agora e se a água está própria para banho. Com área restrita para a equipe.

**Status:** Protótipo acadêmico · [ver online](https://sigpo-gv.onrender.com/)

## 📌 Sobre o projeto

Trabalho da disciplina Prática de Programação Web (ADS, FMP). O site público mostra o mapa e o efetivo dos postos de guarda-vidas, calculado a partir dos registros reais do terminal de presença, e a balneabilidade de cada ponto de coleta, com os dados oficiais do IMA. A área da equipe tem três painéis com permissões próprias (administração, supervisão e guarda-vidas).

> Sem vínculo oficial com o Corpo de Bombeiros Militar de Santa Catarina nem com o IMA.

## ✨ Funcionalidades

- Mapa com os 42 postos, busca e lista de praias por região
- Página de cada praia com "Guarda-vidas no posto agora" e "Balneabilidade (IMA)" lado a lado
- Página **Balneabilidade**: cada ponto de coleta de Florianópolis, própria ou imprópria, com a data da coleta, busca e filtros por região e situação
- Terminal de presença (ESP32 + teclado + LCD) que envia usuário e senha para o site; o site confere na planilha
- Dados operacionais numa planilha privada do Google, acessada por conta de serviço
- Painéis: pessoas e acessos, escalas, postos, registros com correção, alertas, pedidos de revisão e terminais
- Controle de acesso conferido pelo servidor em todas as rotas; senhas só como hash bcrypt

## 🛠️ Tecnologias

- Node.js 20+ com Express, páginas em HTML, CSS e JavaScript sem framework
- Google Sheets API (`@googleapis/sheets`) com conta de serviço
- Leaflet e OpenStreetMap para o mapa
- bcryptjs e cookie-session para login
- Testes com `node --test` e GitHub Actions; publicação no Render
- Terminal: ESP32 programado no Arduino IDE

## 🚀 Como executar

Com Node.js 20+ e Git instalados:

```bash
git clone https://github.com/g-fraga/sigpo-gv.git
cd sigpo-gv
npm install
npm run dev
```

Abra http://localhost:3000. Sem a planilha configurada, o site roda com dados fictícios na memória. Contas de teste: `admin` / `sigpo-admin`, `supervisor` / `sigpo-super` e guarda-vidas `1001` / `246810`.

## ⚙️ Configuração com dados reais

Variáveis de ambiente (no Render, em Environment):

| Variável | O que é |
|---|---|
| `PLANILHA_ID` | ID da planilha do Google |
| `GOOGLE_CREDENCIAIS` | Conteúdo do arquivo JSON da chave da conta de serviço |
| `SESSAO_SEGREDO` | Segredo do cookie de sessão |
| `TERMINAL_CHAVE` | Chave do terminal ESP32 (a mesma do `config.h`) |
| `IMA_SINC_CHAVE` | Opcional: chave do agendador externo do boletim do IMA |
| `PRIMEIRO_ACESSO_CODIGO` | Temporária: libera a tela /primeiro-acesso para criar o primeiro administrador |

Passo a passo (conta de serviço, compartilhamento da planilha, Render, primeiro administrador, terminal e IMA) em [docs/configuracao.md](docs/configuracao.md). Modelo da planilha em [docs/planilha.md](docs/planilha.md).

## 📁 Estrutura

```
server/        servidor, rotas, regras, planilha e balneabilidade
public/        CSS e JavaScript das páginas
views/         páginas
terminal/      código do ESP32
scripts/       criar o primeiro administrador
test/          testes automatizados
docs/          guia, configuração e modelo da planilha
render.yaml    publicação no Render
```

## 📚 Documentação complementar

- [Guia completo](docs/guia-completo.md): como funciona, painéis, instalação no Linux, Windows e macOS, testes e API
- [Configuração](docs/configuracao.md) e [modelo da planilha](docs/planilha.md)

## 👤 Autor

**Gustavo Fraga** — estudante de Análise e Desenvolvimento de Sistemas na FMP · GitHub: [@g-fraga](https://github.com/g-fraga)
