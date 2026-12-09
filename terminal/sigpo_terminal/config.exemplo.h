// =====================================================================
//  SIGPO-GV: CONFIGURAÇÃO DO TERMINAL (versão 2)
//
//  1. Copie este arquivo com o nome config.h, na mesma pasta.
//  2. Preencha os valores abaixo e grave o código no ESP32.
//
//  ATENÇÃO: não publique o config.h (ele já está no .gitignore).
//  Ele guarda a senha do Wi-Fi e a chave do terminal.
//  A lista de usuários e senhas NÃO fica mais aqui: fica na planilha, conferida pelo site.
// =====================================================================
#pragma once

// 1) Wi-Fi. Precisa ser uma rede de 2,4 GHz (o ESP32 não conecta em 5 GHz).
#define WIFI_NOME   "NOME_DO_SEU_WIFI"
#define WIFI_SENHA  "SENHA_DO_SEU_WIFI"

// 2) Endereço do site, sem barra no fim.
#define URL_SITE  "https://sigpo-gv.onrender.com"

// 3) Chave do terminal: o MESMO valor da variável TERMINAL_CHAVE no Render.
//    No Render: Dashboard > sigpo-gv > Environment > TERMINAL_CHAVE (botão de olho para ver).
#define TERMINAL_CHAVE  "COLE_AQUI_A_TERMINAL_CHAVE_DO_RENDER"

// 4) Código do posto onde este terminal fica (coluna "codigo" da aba postos; ex.: L07 = Joaquina, Posto Central).
//    A lista está no painel, em Cadastros > Postos.
#define POSTO  "L07"

// 5) Horário em que o terminal avisa o site que está ligado (a cada 5 minutos).
//    Fora dele o site gratuito do Render pode "dormir"; o primeiro registro acorda o site.
#define PING_HORA_INICIO  7
#define PING_HORA_FIM     20
