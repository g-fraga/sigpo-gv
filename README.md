# SIGPO-GV Web

> Portal das praias de Florianópolis com os postos de guarda-vidas e área restrita para a equipe.

**Status:** Protótipo acadêmico · [ver online](https://sigpo-gv.onrender.com/)

## 📌 Sobre o projeto

Trabalho da disciplina Prática de Programação Web. O site público mostra o mapa e o efetivo dos postos de guarda-vidas, e a área da equipe tem três painéis com permissões próprias (administração, supervisão e guarda-vidas) para controle de presença por pulseira NFC simulada.

> **Dados fictícios.** Sem vínculo oficial com o Corpo de Bombeiros Militar de Santa Catarina.

## ✨ Funcionalidades

- Mapa com os 42 postos, busca e lista de praias por região
- Página de cada praia com efetivo e última atualização
- Painel da administração: cadastros de postos, guarda-vidas, pulseiras e escalas, mais auditoria
- Painel da supervisão: registros de presença, alertas e terminais
- Terminal com teclado (ESP32): os registros chegam por uma planilha do Google e entram na presença
- Painel do guarda-vidas: escala, registros e pedidos de revisão
- Controle de acesso conferido pelo servidor em todas as rotas

## 🛠️ Tecnologias

- Node.js 20+ com Express
- PostgreSQL (PGlite no computador, `pg` no Render)
- Leaflet para o mapa
- bcryptjs e cookie-session para login
- Testes com `node --test` e GitHub Actions
- Terminal físico: ESP32 (Arduino IDE), Google Sheets e Apps Script

## 🚀 Como executar

Com Node.js 20+ e Git instalados:

```bash
git clone https://github.com/g-fraga/sigpo-gv.git
cd sigpo-gv
npm install
npm run dev
```

Abra http://localhost:3000. Contas de teste (senha `demo1234`): `admin@sigpo.demo`, `supervisor@sigpo.demo` e `gv0417@sigpo.demo`.

## ⌨️ Terminal com teclado (ESP32)

Além do terminal simulado, o projeto tem um terminal físico: ESP32, teclado 4x4 e LCD 16x2. O guarda-vidas digita o número (o mesmo do código: 0417 para o GV 0417) e a senha. O ESP32 confere a senha e grava o registro numa planilha do Google, pelo Apps Script. O servidor busca os registros novos a cada minuto e trata cada um como uma leitura do terminal do posto.

```
Teclado ──► ESP32 ──► Apps Script ──► Planilha ◄── site (busca a cada minuto)
```

Para ligar, defina no servidor (no Render, em Environment):

| Variável | O que é |
|---|---|
| `PLANILHA_URL` | Link do Apps Script, o que termina em `/exec` |
| `PLANILHA_CHAVE` | A mesma chave secreta do `config.h` do ESP32 e do `Codigo.gs` |

Sem elas, a busca fica desligada e o resto do site funciona normalmente. O painel mostra a situação em **Ferramentas → Terminais**. A senha nunca sai do aparelho, cada registro tem um código único (reenvios não duplicam) e um número que não é de um guarda-vidas cadastrado não entra no site.

## 📁 Estrutura

```
server/        servidor, rotas, regras e banco
public/        CSS e JavaScript das páginas
views/         páginas
test/          testes automatizados
docs/          telas e guia completo
render.yaml    publicação no Render
```

## 📚 Documentação complementar

- [Guia completo](docs/guia-completo.md): roteiro de teste, painéis, regras e instalação no Linux, Windows e macOS

## 👤 Autor

**Gustavo Fraga** — estudante de Análise e Desenvolvimento de Sistemas na FMP · GitHub: [@g-fraga](https://github.com/g-fraga)
