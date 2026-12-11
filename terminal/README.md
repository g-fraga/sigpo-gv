# SIGPO-GV: terminal de presença com teclado (ESP32), versão 2

A pessoa digita o usuário e a senha no teclado 4x4. O ESP32 envia os dois por HTTPS para o site do SIGPO-GV, que confere na aba `usuarios` da planilha e grava a entrada ou a saída na aba `registros`. A lista de senhas não fica mais no aparelho.

Protótipo acadêmico de Gustavo Fraga (ADS, FMP). Sem vínculo oficial com o Corpo de Bombeiros Militar de Santa Catarina.

```
Teclado 4x4 ──► ESP32 ──HTTPS──► site SIGPO-GV ──► planilha do Google (aba registros)
                  │                (confere a senha na aba usuarios)
                  └──► LCD 16x2 (mostra o que está acontecendo)
```

## O que mudou da versão 1

| Versão 1 (Apps Script) | Versão 2 (site) |
|---|---|
| Senhas no `config.h`, conferidas no ESP32 | Senhas só como hash na planilha, conferidas pelo site |
| Trocar senha = gravar o ESP32 de novo | Trocar senha = painel, em Pessoas e acessos |
| Usuário e senha de 4 dígitos | Usuário de 4 a 8 números, senha de 6 a 8 números |
| Registro ia para o Apps Script e o site buscava a cada minuto | Registro vai direto para o site e aparece na hora |
| Usuário desativado só saía regravando o ESP32 | Usuário com `ativo = não` na planilha não registra mais |

## 1. Materiais e ligações

Os mesmos da versão 1: ESP32 DevKit, teclado de membrana 4x4, LCD 16x2 com módulo I2C, protoboard, jumpers e cabo USB de dados.

### Teclado 4x4

Com as teclas viradas para você, os 8 fios vão da esquerda para a direita: 4 linhas e depois 4 colunas.

| Fio do teclado | O que é | Pino do ESP32 |
|---|---|---|
| 1 | Linha 1 (1 2 3 A) | D13 |
| 2 | Linha 2 (4 5 6 B) | D12 |
| 3 | Linha 3 (7 8 9 C) | D14 |
| 4 | Linha 4 (* 0 # D) | D27 |
| 5 | Coluna 1 (1 4 7 *) | D26 |
| 6 | Coluna 2 (2 5 8 0) | D25 |
| 7 | Coluna 3 (3 6 9 #) | D33 |
| 8 | Coluna 4 (A B C D) | D32 |

### LCD com módulo I2C

| Pino do módulo | Pino do ESP32 |
|---|---|
| GND | GND |
| VCC | VIN (em algumas placas: 5V) |
| SDA | D21 |
| SCL | D22 |

Use o VIN (5V): no 3,3V a maioria desses LCDs fica quase apagada. O código descobre sozinho o endereço do LCD (0x27 ou 0x3F). Se a tela acender sem letras, gire o parafuso azul do módulo (contraste).

## 2. Arduino IDE (uma vez por computador)

1. Instale o Arduino IDE 2 (arduino.cc/en/software).
2. **Ferramentas > Placa > Gerenciador de placas**: instale **esp32 by Espressif Systems** (o código foi compilado com a versão 4.0.0 e gravado com a 3.3.12).
3. **Ferramentas > Gerenciar bibliotecas**: instale **Keypad** (Mark Stanley e Alexander Brevig) e **LiquidCrystal I2C** (Frank de Brabander).

## 3. Antes de gravar: o site

1. No Render, a variável `TERMINAL_CHAVE` precisa existir (veja `docs/configuracao.md`). Copie o valor.
2. No painel do site, em **Cadastros > Pessoas e acessos**, crie os guarda-vidas com usuário de 4 a 8 números e senha de 6 a 8 números.
3. Veja em **Cadastros > Postos** o código do posto onde o terminal vai ficar (ex.: `L07`, Joaquina, Posto Central).

## 4. Configurar e gravar o ESP32

1. Abra `sigpo_terminal/sigpo_terminal.ino` no Arduino IDE. Não renomeie a pasta: ela precisa ter o mesmo nome do `.ino`.
2. Na aba **config.h**, preencha: `WIFI_NOME`, `WIFI_SENHA` (rede de 2,4 GHz), `URL_SITE`, `TERMINAL_CHAVE` e `POSTO`. O pacote ZIP já traz o `config.h` com os campos para preencher; quem baixou do GitHub copia `config.exemplo.h` para `config.h` na mesma pasta (o `config.h` não vai para o GitHub).
3. **Ferramentas > Placa > esp32 > ESP32 Dev Module**, escolha a porta e clique em **Carregar**. Se parar em `Connecting.....`, segure o botão **BOOT** até aparecer `Writing`.
4. **Ferramentas > Monitor Serial** em 115200 mostra tudo o que aparece no LCD e a resposta do site (a senha aparece só como asteriscos).

## 5. Como usar o teclado

| Tecla | O que faz |
|---|---|
| A | Registrar entrada |
| B | Registrar saída |
| 0 a 9 | Digitar |
| * | Apagar o último dígito |
| # | Confirmar |
| D | Cancelar e voltar ao início |
| C | Ver o estado: Wi-Fi, posto, último contato com o site e fila |

Exemplo: **A**, `0417`, **#**, senha, **#**. O LCD mostra `ENTRADA 08:02` e "Ola, Rita". Se a mesma pessoa repetir em menos de 1 minuto, aparece `JA FEITO 08:02` e nada é duplicado.

Senha errada mostra "Usuario ou senha incorretos". Depois de 3 erros seguidos o teclado trava por 30 segundos; o site, por segurança, bloqueia o usuário por 15 minutos depois de 5 senhas erradas.

## 6. Sem internet

O registro fica numa fila na memória (até 20), com o horário em que foi feito, e é enviado quando o sinal volta; o site grava com o horário original. A tela inicial mostra `Fila: N` enquanto houver registros esperando. A senha fica só na memória RAM até o envio: nunca é gravada na memória flash e some se o aparelho for desligado (por isso, desligar o terminal com fila apaga os registros guardados).

A cada 5 minutos, das 7h às 20h, o terminal avisa o site que está ligado. O painel mostra "Ligado" ou "Sem sinal" em **Ferramentas > Terminais**, e o site gratuito do Render não "dorme" no meio do expediente.

## 7. Problemas comuns

| O que acontece | O que fazer |
|---|---|
| LCD aceso, mas sem letras | Gire o parafuso azul do módulo I2C (contraste) |
| "Falta o WiFi" ou "Falta a chave" | Preencha o `config.h` e grave de novo |
| "Erro no terminal / Chave invalida" | A `TERMINAL_CHAVE` do `config.h` não é igual à do Render |
| "Erro no terminal / Site sem chave" | Falta a variável `TERMINAL_CHAVE` no Render |
| "Erro no terminal / Posto invalido" | O `POSTO` do `config.h` não existe na aba postos nem no catálogo |
| "Sem resposta: guardado, envia" logo cedo | O site gratuito estava "dormindo". O registro foi guardado e sai em seguida |
| "Usuario inativo" | A pessoa está com `ativo = não` na planilha |
| A hora aparece como `--:--` | O ESP32 ainda não pegou a hora na internet; ela também vem do site no primeiro contato |
| Teclas trocadas (a 1 aparece como D, a 2 como C, a A como A) | Os 8 fios do teclado estão na ordem inversa. Vire a fileira de fios, ou troque no código: `pinosLinhas = {32, 33, 25, 26}` e `pinosColunas = {27, 14, 12, 13}` |
| LCD com a luz fraca | O VCC do módulo está no 3,3 V. Passe para o VIN (5 V) e confira o jumper LED/BL atrás do módulo |
| Gravação para em "Unable to verify flash chip connection" | O D12 é um pino de configuração lido quando a placa liga. Solte o fio do D12 durante a gravação, use Upload Speed 115200 e segure o BOOT em `Connecting...`; depois religue o fio |
| Erro de compilação apontando para o `config.h` | Algum texto ficou sem aspas: `WIFI_NOME`, `WIFI_SENHA` e `TERMINAL_CHAVE` vão entre aspas retas (`"`) |
| "Wi-Fi fora do ar. Tentando reconectar..." sem parar | A rede precisa ser de 2,4 GHz e WPA2. Se o ESP32 enxerga a rede mas não entra (motivos 2 ou 204 no teste de rede), a senha ou a segurança do roteador estão sendo recusadas: teste com outra rede ou, só para uma demonstração curta, com uma rede aberta |

## 8. Segurança e limites do protótipo

- A senha vai do teclado para o site por HTTPS e é conferida com o hash da planilha. Ela não fica gravada no ESP32, na planilha nem nos registros do servidor.
- A `TERMINAL_CHAVE` impede que outra pessoa grave registros falsos pela rota do terminal. Não publique o `config.h` (o `.gitignore` da pasta já o deixa de fora do GitHub).
- Limite desta versão: o ESP32 não confere o certificado do site (`setInsecure`). A conexão é criptografada, mas uma rede Wi-Fi mal-intencionada poderia se passar pelo site. Para um terminal de verdade, grave o certificado raiz do site com `setCACert`.
