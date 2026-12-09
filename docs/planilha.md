# Modelo da planilha do SIGPO-GV

Toda a informação operacional fica numa única planilha do Google, **privada**, compartilhada só com a conta de serviço usada pelo site. A linha 1 de cada aba é o cabeçalho. O site acha as colunas **pelo nome**: a ordem pode mudar e colunas a mais são ignoradas. Se faltar uma aba ou uma coluna, o próprio site cria quando liga.

## Abas e colunas

### registros
Só recebe linhas novas: **nada é apagado**. Correção = nova linha com justificativa.

| Coluna | Exemplo | O que é |
|---|---|---|
| data_hora | 2026-12-09 08:02:15 | Data e hora em Florianópolis |
| usuario | 0417 | Quem registrou (aba usuarios) |
| posto | L07 | Código do posto (aba postos ou catálogo) |
| tipo | entrada | `entrada` ou `saída` (em correção, também `anulação`) |
| origem | terminal | `terminal` ou `correção` (vazio = digitado direto na planilha) |
| justificativa | Terminal sem energia | Obrigatória nas correções |
| id | TA1B2C3D4 | Código único do registro; impede duplicar quando o terminal reenvia |
| corrige | TA1B2C3D4 | Na correção: o id do registro que ela substitui |
| autor | super | Na correção: quem lançou |

Uma correção com `corrige` preenchido substitui o registro original nos cálculos (a linha original continua na planilha). Uma `anulação` só cancela o original.

### usuarios

| Coluna | Exemplo | O que é |
|---|---|---|
| usuario | 0417 | Login. Guarda-vidas: 4 a 8 números (é o que digita no teclado do terminal) |
| nome | Rita Souza | Aparece só na área da equipe |
| perfil | guarda-vidas | `admin`, `supervisor` ou `guarda-vidas` |
| posto_padrao | L07 | Posto de lotação (obrigatório para guarda-vidas) |
| senha_hash | $2b$10$... | **Só o hash bcrypt.** A senha em texto nunca é gravada |
| ativo | sim | `sim` ou `não`. Desativado não entra no site nem registra no terminal; o histórico continua |
| criado_em | 2026-12-09 14:00:00 | Preenchido pelo site |

Crie, edite, desative e redefina senha pelo painel (**Cadastros > Pessoas e acessos**): o servidor gera o hash antes de gravar. Para colar um hash à mão, use `npm run criar-admin -- --so-hash`.

Senhas: guarda-vidas, 6 a 8 números (teclado); supervisão e administração, pelo menos 8 caracteres.

### escalas
Uma linha por pessoa escalada.

| Coluna | Exemplo | O que é |
|---|---|---|
| data | 2026-12-09 | Também aceita 09/12/2026 |
| posto | L07 | Código do posto |
| usuario | 0417 | Guarda-vidas escalado (pode ficar vazio numa linha só com o previsto) |
| previsto | 2 | Efetivo previsto do posto no dia. Vale o maior número das linhas do posto; sem número, conta quantos escalados |

O painel (**Escalas**) grava as linhas de um posto/dia de uma vez e tem o botão **Gerar pela lotação**.

### postos
Cópia editável do catálogo do site (`server/catalogo/postos.csv`). O que estiver aqui vale por cima do catálogo.

| Coluna | Exemplo | O que é |
|---|---|---|
| codigo | L07 | Código do posto |
| praia | joaquina | Slug da praia (o mesmo do endereço /praias/joaquina) |
| nome | Posto Central | Nome do posto |
| latitude | -27.629000 | Posição no mapa |
| longitude | -48.449000 | |
| conferido | sim | `sim` quando a posição foi conferida (some o aviso de posição aproximada) |
| hora_inicio / hora_fim | 08:00 / 19:00 | Opcionais. Sem elas, vale 08:00 às 19:00 |

A tela **Posição dos postos** grava aqui. Um código novo com uma praia existente vira um posto novo.

### pedidos
Pedidos de revisão dos guarda-vidas. A supervisão responde pelo painel e a resposta é gravada na mesma linha.

`id, criado_em, usuario, registro, data, posto, motivo, texto, hora_informada, situacao, resposta, respondido_por, respondido_em`

### balneabilidade
Cópia do último boletim do IMA, **escrita pelo site** (não edite). Serve de reserva quando o servidor do Render reinicia e perde os arquivos.

`codigo, balneario, ponto, localizacao, condicao, ultima_coleta, latitude, longitude, praia, regiao, buscado_em`

## Dicas para quem digita na planilha

- Formate as colunas `usuario`, `posto_padrao` e `posto` como **texto simples** (Formatar > Número > Texto simples). Se o Google transformar 0417 em 417, o site entende como 0417 mesmo assim, mas o texto evita confusão.
- Datas podem ser `2026-12-09` ou `09/12/2026`; horas, `08:05` ou `08:05:30`.
- `sim`/`não` aceita maiúsculas e sem acento (`Sim`, `NAO`). Célula vazia em `ativo` conta como `sim`.
- O site relê a planilha a cada 30 segundos: uma alteração feita à mão aparece no site em até meio minuto.
- Linhas com erro (data inválida, tipo desconhecido) são ignoradas e aparecem como aviso em **Planilha e integrações**.
