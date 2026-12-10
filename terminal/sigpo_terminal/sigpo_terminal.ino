/*
  =====================================================================
  SIGPO-GV: terminal de presença com teclado 4x4 (versão 2)
  ESP32 + teclado de membrana 4x4 + LCD 16x2 com módulo I2C

  Protótipo acadêmico de Gustavo Fraga (ADS, FMP).
  Sem vínculo oficial com o Corpo de Bombeiros Militar de SC.

  COMO USAR O TECLADO
    A = registrar ENTRADA          B = registrar SAIDA
    0 a 9 = digitar                * = apagar o último dígito
    # = confirmar                  D = cancelar e voltar ao início
    C = ver o estado (Wi-Fi, site, fila de envio e hora)

  Exemplo: A, 0, 4, 1, 7, #, (senha de 6 a 8 números), #

  O QUE MUDOU NA VERSÃO 2
    O terminal não guarda mais a lista de usuários e senhas. Ele envia o usuário e a senha
    digitados, por HTTPS, para o site do SIGPO-GV (rota /api/terminal/registrar). O site confere
    na aba "usuarios" da planilha (só o hash da senha fica lá) e grava a entrada ou a saída na
    aba "registros". Usuário desativado na planilha não consegue registrar.

    Sem internet, o registro fica numa fila na memória RAM, com o horário em que foi feito,
    e é enviado quando o sinal volta. A senha fica só na RAM até o envio: nunca é gravada na
    memória flash e some se o aparelho for desligado.

  Tudo o que você precisa mudar fica no arquivo config.h (copie de config.exemplo.h).
  =====================================================================
*/

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <Keypad.h>
#include <LiquidCrystal_I2C.h>
#include <esp_random.h>
#include <sys/time.h>
#include <time.h>
#include "config.h"

#define VERSAO "2.1"

// ---------------------------------------------------------------------
// Ligações (tabela no README)
// ---------------------------------------------------------------------
const byte LINHAS = 4;
const byte COLUNAS = 4;
char teclas[LINHAS][COLUNAS] = {
  {'1', '2', '3', 'A'},
  {'4', '5', '6', 'B'},
  {'7', '8', '9', 'C'},
  {'*', '0', '#', 'D'}
};
byte pinosLinhas[LINHAS] = {13, 12, 14, 27};    // L1, L2, L3, L4 do teclado
byte pinosColunas[COLUNAS] = {26, 25, 33, 32};  // C1, C2, C3, C4 do teclado
const int PINO_SDA = 21;                        // LCD: SDA
const int PINO_SCL = 22;                        // LCD: SCL

// ---------------------------------------------------------------------
// Regras do terminal
// ---------------------------------------------------------------------
const unsigned long TEMPO_DIGITACAO = 20000UL;   // 20 s sem tecla: volta ao início
const int MAX_ERROS = 3;                         // erros seguidos antes de bloquear o teclado
const unsigned long TEMPO_BLOQUEIO = 30000UL;    // bloqueio de 30 s
const unsigned long INTERVALO_FILA = 15000UL;    // tenta reenviar a fila a cada 15 s
const unsigned long INTERVALO_WIFI = 30000UL;    // tenta reconectar o Wi-Fi a cada 30 s
const unsigned long INTERVALO_PING = 300000UL;   // avisa o site que está ligado a cada 5 min
const int TAMANHO_FILA = 20;                     // registros guardados enquanto não há internet
const unsigned int USUARIO_MIN = 4, USUARIO_MAX = 8;
const unsigned int SENHA_MIN = 6, SENHA_MAX = 8;
const char* FUSO_HORARIO = "<-03>3";             // Florianópolis: UTC-3, sem horário de verão

Keypad teclado = Keypad(makeKeymap(teclas), pinosLinhas, pinosColunas, LINHAS, COLUNAS);
LiquidCrystal_I2C* lcd = nullptr;   // criado no setup(), depois de achar o endereço do LCD

// ---------------------------------------------------------------------
// Estado do terminal
// ---------------------------------------------------------------------
enum Etapa { INICIO, DIGITANDO_USUARIO, DIGITANDO_SENHA, BLOQUEADO };
Etapa etapa = INICIO;

bool ehEntrada = true;              // A = entrada, B = saída
String usuarioDigitado = "";
String senhaDigitada = "";
unsigned long ultimaTecla = 0;
int errosSeguidos = 0;
unsigned long inicioBloqueio = 0;

// Tipos usados pelas funções abaixo. Ficam aqui no alto porque o Arduino IDE
// cria as declarações das funções antes da primeira função do arquivo.
// Resposta do site a um envio.
struct Resposta {
  int http;          // código HTTP (0 ou negativo = sem conexão)
  String corpo;      // JSON devolvido pelo site
};

// Resultado de um envio de registro.
enum Resultado { ENVIADO, RECUSADO, TENTAR_DEPOIS, ERRO_CONFIGURACAO };

// Um registro esperando envio. A senha fica aqui só até o site responder.
struct Registro {
  char id[9];        // código único (8 letras/números): se o envio se repetir, o site não duplica
  char usuario[USUARIO_MAX + 1];
  char senha[SENHA_MAX + 1];
  bool entrada;      // true = entrada, false = saída
  time_t quando;     // segundos desde 1970 (0 = relógio ainda sem hora)
};
Registro fila[TAMANHO_FILA];
int filaInicio = 0;
int filaQuantidade = 0;

String ultimoErro = "";
String ultimoContatoSite = "--:--";
unsigned long ultimaTentativaFila = 0;
unsigned long ultimaTentativaWifi = 0;
unsigned long ultimoAjusteRelogio = 0;
unsigned long ultimoPing = 0;
bool pingFeito = false;
String telaLinha1 = "";             // o que está escrito no LCD agora
String telaLinha2 = "";

// ---------------------------------------------------------------------
// LCD
// ---------------------------------------------------------------------

// Completa com espaços (ou corta) para ocupar exatamente 16 colunas.
String ajustar(String texto) {
  if (texto.length() > 16) texto = texto.substring(0, 16);
  while (texto.length() < 16) texto += ' ';
  return texto;
}

// Escreve as duas linhas do LCD. Só redesenha se algo mudou (assim a tela não pisca).
// Tudo o que aparece no LCD também sai no Monitor Serial (a senha nunca aparece: só asteriscos).
void mostrar(const String& linha1, const String& linha2) {
  String l1 = ajustar(linha1);
  String l2 = ajustar(linha2);
  if (l1 == telaLinha1 && l2 == telaLinha2) return;
  telaLinha1 = l1;
  telaLinha2 = l2;
  Serial.println("[LCD] " + l1 + " | " + l2);
  if (lcd == nullptr) return;
  lcd->setCursor(0, 0);
  lcd->print(l1);
  lcd->setCursor(0, 1);
  lcd->print(l2);
}

// ---------------------------------------------------------------------
// Relógio (a hora certa vem da internet, pelo NTP, ou do próprio site)
// ---------------------------------------------------------------------
bool relogioOk() {
  return time(nullptr) > 1700000000;   // passou de nov/2023: a hora já veio da internet
}

String horaAtual() {
  if (!relogioOk()) return "--:--";
  time_t agora = time(nullptr);
  struct tm t;
  localtime_r(&agora, &t);
  char texto[12];
  snprintf(texto, sizeof(texto), "%02d:%02d", t.tm_hour, t.tm_min);
  return String(texto);
}

int horaDoDia() {
  if (!relogioOk()) return -1;
  time_t agora = time(nullptr);
  struct tm t;
  localtime_r(&agora, &t);
  return t.tm_hour;
}

// Se a hora ainda não veio da internet, pede de novo a cada 1 minuto.
void manterRelogio() {
  if (relogioOk() || WiFi.status() != WL_CONNECTED) return;
  if (millis() - ultimoAjusteRelogio < 60000UL) return;
  ultimoAjusteRelogio = millis();
  configTzTime(FUSO_HORARIO, "pool.ntp.org", "time.google.com");
}

// O site devolve a hora em cada resposta ("epoch"): serve de reserva se o NTP falhar.
void acertarRelogioPeloSite(long epoch) {
  if (relogioOk() || epoch < 1700000000L) return;
  struct timeval tv = { (time_t)epoch, 0 };
  settimeofday(&tv, nullptr);
  Serial.println("Relogio acertado pela hora do site.");
}

// ---------------------------------------------------------------------
// Telas
// ---------------------------------------------------------------------

// Mostra o que já foi digitado (ou * na senha) e _ até o mínimo de dígitos.
String campo(const String& digitado, bool esconder, unsigned int minimo) {
  String texto = "";
  unsigned int total = digitado.length() > minimo ? digitado.length() : minimo;
  for (unsigned int i = 0; i < total; i++) {
    if (i < digitado.length()) texto += esconder ? '*' : digitado[i];
    else texto += '_';
  }
  return texto;
}

void telaInicial() {
  String estado;
  if (filaQuantidade > 0) estado = "Fila: " + String(filaQuantidade);
  else if (WiFi.status() != WL_CONNECTED) estado = "Sem WiFi";
  else estado = "SIGPO-GV";
  String hora = horaAtual();
  while (estado.length() + hora.length() < 16) estado += ' ';
  mostrar(estado + hora, "A=Entrar B=Sair");
}

void telaUsuario() {
  mostrar(ehEntrada ? "ENTRADA: usuario" : "SAIDA: usuario", ">" + campo(usuarioDigitado, false, USUARIO_MIN) + " #=OK");
}

void telaSenha() {
  mostrar("Senha de " + usuarioDigitado, ">" + campo(senhaDigitada, true, SENHA_MIN) + " #=OK");
}

void apagarSenhaDigitada() {
  for (unsigned int i = 0; i < senhaDigitada.length(); i++) senhaDigitada.setCharAt(i, '0');
  senhaDigitada = "";
}

void voltarAoInicio() {
  etapa = INICIO;
  usuarioDigitado = "";
  apagarSenhaDigitada();
  telaInicial();
}

// Tecla C: mostra Wi-Fi, último contato com o site, fila e hora por 3 segundos.
void mostrarEstado() {
  String wifi;
  if (WiFi.status() == WL_CONNECTED) wifi = "WiFi " + String(WiFi.RSSI()) + "dBm";
  else wifi = "WiFi: sem sinal";
  mostrar(wifi + " " + String(POSTO), "Site " + ultimoContatoSite + " Fila " + String(filaQuantidade));
  delay(3000);
  telaInicial();
}

// ---------------------------------------------------------------------
// Wi-Fi
// ---------------------------------------------------------------------
void conectarWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_NOME, WIFI_SENHA);
  mostrar("Conectando WiFi", WIFI_NOME);
  Serial.print("Conectando ao Wi-Fi ");
  Serial.println(WIFI_NOME);

  unsigned long inicio = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - inicio < 15000UL) {
    delay(250);
  }
  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("Wi-Fi conectado. IP: ");
    Serial.println(WiFi.localIP());
    mostrar("WiFi conectado", WiFi.localIP().toString());
  } else {
    Serial.println("Wi-Fi nao conectou. O terminal funciona assim mesmo e envia depois.");
    mostrar("Sem WiFi agora", "Envio depois");
  }
  ultimaTentativaWifi = millis();
  delay(1500);
}

// Se a conexão cair, tenta de novo a cada 30 s.
void manterWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  if (millis() - ultimaTentativaWifi < INTERVALO_WIFI) return;
  ultimaTentativaWifi = millis();
  Serial.println("Wi-Fi fora do ar. Tentando reconectar...");
  WiFi.disconnect();
  WiFi.begin(WIFI_NOME, WIFI_SENHA);
}

// ---------------------------------------------------------------------
// Conversa com o site (HTTPS + JSON)
// ---------------------------------------------------------------------

// Lê um campo de texto do JSON do site, por exemplo "mensagem". O site só manda texto simples, sem aspas.
String campoJson(const String& json, const char* nome) {
  String chave = "\"" + String(nome) + "\":";
  int i = json.indexOf(chave);
  if (i < 0) return "";
  i += chave.length();
  if (i < (int)json.length() && json[i] == '"') {
    int fim = json.indexOf('"', i + 1);
    return fim < 0 ? "" : json.substring(i + 1, fim);
  }
  int fim = i;
  while (fim < (int)json.length() && json[fim] != ',' && json[fim] != '}') fim++;
  return json.substring(i, fim);
}

Resposta postar(const String& caminho, const String& corpoJson) {
  Resposta r = { 0, "" };
  WiFiClientSecure conexao;
  // Protótipo: a conexão é criptografada (HTTPS), mas o certificado do site não é conferido.
  // Para um terminal de verdade, grave o certificado raiz do site com conexao.setCACert(...).
  conexao.setInsecure();

  HTTPClient http;
  http.setConnectTimeout(15000);
  http.setTimeout(25000);   // o site gratuito do Render pode levar alguns segundos para "acordar"
  if (!http.begin(conexao, String(URL_SITE) + caminho)) {
    ultimoErro = "Link invalido";
    return r;
  }
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Terminal-Chave", TERMINAL_CHAVE);
  r.http = http.POST(corpoJson);
  if (r.http > 0) r.corpo = http.getString();
  http.end();
  if (r.http > 0) {
    ultimoContatoSite = horaAtual();
    acertarRelogioPeloSite(campoJson(r.corpo, "epoch").toInt());
  }
  return r;
}

// Avisa o site que o terminal está ligado (o painel mostra "Ligado" e a hora do último contato).
void pingar() {
  String corpo = String("{\"posto\":\"") + POSTO + "\",\"versao\":\"" + VERSAO + "\"}";
  Resposta r = postar("/api/terminal/ping", corpo);
  Serial.printf("Ping: HTTP %d\n", r.http);
}


// Envia um registro. Mostra no LCD o que o site respondeu quando "mostrarTela" é true.
Resultado enviar(Registro& r, bool mostrarTela) {
  String corpo = String("{\"posto\":\"") + POSTO + "\",\"usuario\":\"" + r.usuario + "\",\"senha\":\"" + r.senha +
                 "\",\"tipo\":\"" + (r.entrada ? "entrada" : "saida") + "\",\"id\":\"" + r.id + "\",\"versao\":\"" + VERSAO + "\"";
  if (r.quando > 0) corpo += ",\"quando\":" + String((unsigned long)r.quando);
  corpo += "}";

  Resposta resp = postar("/api/terminal/registrar", corpo);
  corpo = "";   // o texto com a senha não fica guardado
  String mensagem = campoJson(resp.corpo, "mensagem");
  String erro = campoJson(resp.corpo, "erro");
  Serial.printf("Envio do usuario %s: HTTP %d %s\n", r.usuario, resp.http, mensagem.c_str());

  if (resp.http == 200 || resp.http == 201) {
    ultimoErro = "";
    if (mostrarTela) {
      mostrar(mensagem, "Ola, " + campoJson(resp.corpo, "nome"));
      delay(2500);
    }
    return ENVIADO;
  }
  if (resp.http == 401 && erro == "senha") return RECUSADO;
  if (resp.http == 403 || resp.http == 429 || resp.http == 400) {
    if (erro == "posto") { ultimoErro = "Posto invalido"; return ERRO_CONFIGURACAO; }
    if (mostrarTela) { mostrar(mensagem, ""); delay(2500); }
    return RECUSADO;
  }
  if (resp.http == 401 || resp.http == 503) {   // chave errada ou terminal desligado no site
    ultimoErro = (erro == "desligado") ? "Site sem chave" : "Chave invalida";
    return ERRO_CONFIGURACAO;
  }
  ultimoErro = resp.http <= 0 ? "Sem conexao" : "Erro " + String(resp.http);
  return TENTAR_DEPOIS;
}

void limparRegistro(Registro& r) {
  memset(r.senha, 0, sizeof(r.senha));
}

// Guarda um registro no fim da fila (só na RAM). Se a fila estiver cheia, descarta o mais antigo.
void colocarNaFila(const Registro& r) {
  if (filaQuantidade == TAMANHO_FILA) {
    Serial.println("Fila cheia: o registro mais antigo foi descartado.");
    limparRegistro(fila[filaInicio]);
    filaInicio = (filaInicio + 1) % TAMANHO_FILA;
    filaQuantidade--;
  }
  fila[(filaInicio + filaQuantidade) % TAMANHO_FILA] = r;
  filaQuantidade++;
}

// Envia a fila do mais antigo para o mais novo. Para no primeiro que precisa esperar.
void enviarFila() {
  while (filaQuantidade > 0 && WiFi.status() == WL_CONNECTED) {
    Registro& r = fila[filaInicio];
    Resultado res = enviar(r, false);
    if (res == TENTAR_DEPOIS || res == ERRO_CONFIGURACAO) return;
    if (res == RECUSADO) Serial.printf("Registro guardado do usuario %s foi recusado pelo site (senha, inativo ou bloqueio) e descartado.\n", r.usuario);
    limparRegistro(r);
    filaInicio = (filaInicio + 1) % TAMANHO_FILA;
    filaQuantidade--;
  }
}

// ---------------------------------------------------------------------
// Confirmação: monta o registro e tenta enviar na hora
// ---------------------------------------------------------------------
void confirmar() {
  Registro r;
  snprintf(r.id, sizeof(r.id), "%08lX", (unsigned long)esp_random());   // número aleatório do próprio chip
  strncpy(r.usuario, usuarioDigitado.c_str(), sizeof(r.usuario) - 1);
  r.usuario[sizeof(r.usuario) - 1] = '\0';
  strncpy(r.senha, senhaDigitada.c_str(), sizeof(r.senha) - 1);
  r.senha[sizeof(r.senha) - 1] = '\0';
  apagarSenhaDigitada();
  r.entrada = ehEntrada;
  r.quando = relogioOk() ? time(nullptr) : 0;

  if (WiFi.status() != WL_CONNECTED) {
    colocarNaFila(r);
    mostrar("Sem internet:", "guardado, envia");
    delay(2500);
    voltarAoInicio();
    return;
  }

  mostrar("Conferindo...", "");
  Resultado res = enviar(r, true);
  if (res == ENVIADO) {
    errosSeguidos = 0;
    limparRegistro(r);
  } else if (res == RECUSADO) {
    limparRegistro(r);
    if (telaLinha1.startsWith("Usuario inativo") || telaLinha1.startsWith("Aguarde")) {
      // a mensagem do site já apareceu
    } else {
      errosSeguidos++;
      // A mesma mensagem para usuário que não existe e para senha errada:
      // assim ninguém descobre quais usuários existem.
      mostrar("Usuario ou senha", "incorretos (" + String(errosSeguidos) + "/" + String(MAX_ERROS) + ")");
      delay(2500);
      if (errosSeguidos >= MAX_ERROS) {
        errosSeguidos = 0;
        usuarioDigitado = "";
        etapa = BLOQUEADO;
        inicioBloqueio = millis();
        return;   // o loop() mostra a contagem regressiva
      }
    }
  } else if (res == ERRO_CONFIGURACAO) {
    limparRegistro(r);
    mostrar("Erro no terminal", ultimoErro);
    delay(3500);
  } else {
    colocarNaFila(r);
    mostrar("Sem resposta:", "guardado, envia");
    delay(2500);
  }
  voltarAoInicio();
}

// ---------------------------------------------------------------------
// O que cada tecla faz
// ---------------------------------------------------------------------
void processarTecla(char tecla) {
  ultimaTecla = millis();
  if (etapa == BLOQUEADO) return;   // durante o bloqueio o teclado não responde

  if (etapa == INICIO) {
    if (tecla == 'A' || tecla == 'B') {
      ehEntrada = (tecla == 'A');
      usuarioDigitado = "";
      apagarSenhaDigitada();
      etapa = DIGITANDO_USUARIO;
      telaUsuario();
    } else if (tecla == 'C') {
      mostrarEstado();
    } else {
      mostrar("Primeiro escolha", "A=Entrar B=Sair");
      delay(1500);
      telaInicial();
    }
    return;
  }

  if (tecla == 'D') {   // cancelar
    mostrar("Cancelado", "");
    delay(1000);
    voltarAoInicio();
    return;
  }

  // O campo que está sendo digitado agora: o usuário ou a senha.
  bool noUsuario = (etapa == DIGITANDO_USUARIO);
  String& campoAtual = noUsuario ? usuarioDigitado : senhaDigitada;
  unsigned int minimo = noUsuario ? USUARIO_MIN : SENHA_MIN;
  unsigned int maximo = noUsuario ? USUARIO_MAX : SENHA_MAX;

  if (tecla >= '0' && tecla <= '9') {
    if (campoAtual.length() < maximo) campoAtual += tecla;
  } else if (tecla == '*') {
    if (campoAtual.length() > 0) campoAtual.remove(campoAtual.length() - 1);
  } else if (tecla == '#') {
    if (campoAtual.length() < minimo) {
      mostrar("Digite de " + String(minimo) + " a " + String(maximo), "numeros");
      delay(1200);
    } else if (noUsuario) {
      etapa = DIGITANDO_SENHA;
      apagarSenhaDigitada();
    } else {
      confirmar();
      return;
    }
  }
  // A, B e C no meio da digitação não fazem nada.

  if (etapa == DIGITANDO_USUARIO) telaUsuario();
  else telaSenha();
}

// ---------------------------------------------------------------------
// Inicialização
// ---------------------------------------------------------------------

// Procura o LCD no barramento I2C (o endereço costuma ser 0x27 ou 0x3F).
void iniciarLcd() {
  Wire.begin(PINO_SDA, PINO_SCL);
  byte endereco = 0;
  for (byte e = 1; e < 127; e++) {
    Wire.beginTransmission(e);
    if (Wire.endTransmission() == 0) {
      endereco = e;
      break;
    }
  }
  if (endereco == 0) {
    Serial.println("LCD nao encontrado! Confira: SDA no pino 21, SCL no 22, VCC no VIN (5V) e GND no GND.");
    endereco = 0x27;   // tenta o endereço mais comum mesmo assim
  } else {
    Serial.printf("LCD encontrado no endereco 0x%02X\n", endereco);
  }
  lcd = new LiquidCrystal_I2C(endereco, 16, 2);
  lcd->init();
  lcd->backlight();
}

// Avisa no LCD e no Monitor Serial se o config.h ainda não foi preenchido.
void avisarConfiguracao() {
  if (String(WIFI_NOME) == "NOME_DO_SEU_WIFI") {
    Serial.println("ATENCAO: preencha WIFI_NOME e WIFI_SENHA no config.h");
    mostrar("Falta o WiFi", "no config.h");
    delay(3000);
  }
  if (String(TERMINAL_CHAVE).startsWith("COLE_")) {
    Serial.println("ATENCAO: cole no config.h a TERMINAL_CHAVE (a mesma do Render)");
    mostrar("Falta a chave", "no config.h");
    delay(3000);
  }
}

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println();
  Serial.println("SIGPO-GV: terminal " VERSAO " iniciando, posto " POSTO);

  iniciarLcd();
  mostrar("SIGPO-GV " VERSAO, "Posto " POSTO);
  delay(800);
  avisarConfiguracao();

  conectarWifi();
  configTzTime(FUSO_HORARIO, "pool.ntp.org", "time.google.com");   // hora certa pela internet
  ultimoAjusteRelogio = millis();

  Serial.println("Pronto. A=entrada B=saida #=confirmar *=apagar D=cancelar C=estado");
  voltarAoInicio();
}

void loop() {
  char tecla = teclado.getKey();
  if (tecla) {
    Serial.print("Tecla: ");
    Serial.println(tecla);
    processarTecla(tecla);
  }

  unsigned long agora = millis();

  // Bloqueio depois de muitos erros: conta 30 s e volta ao início.
  if (etapa == BLOQUEADO) {
    unsigned long passou = agora - inicioBloqueio;
    if (passou >= TEMPO_BLOQUEIO) {
      voltarAoInicio();
    } else {
      unsigned long faltam = (TEMPO_BLOQUEIO - passou + 999) / 1000;
      mostrar("Muitos erros!", "Aguarde " + String(faltam) + " s");
    }
    return;
  }

  // Ninguém digitou nada por 20 s: cancela e volta ao início.
  if (etapa != INICIO && agora - ultimaTecla > TEMPO_DIGITACAO) {
    Serial.println("Tempo esgotado: voltando ao inicio");
    mostrar("Tempo esgotado", "");
    delay(1200);
    voltarAoInicio();
    return;
  }

  if (etapa == INICIO) {
    manterWifi();
    manterRelogio();
    bool parado = agora - ultimaTecla > 5000UL;

    // Registros guardados sem internet: envia quando o terminal está parado.
    if (filaQuantidade > 0 && WiFi.status() == WL_CONNECTED && parado && agora - ultimaTentativaFila > INTERVALO_FILA) {
      ultimaTentativaFila = agora;
      mostrar("Enviando fila...", String(filaQuantidade) + " registro(s)");
      enviarFila();
    }

    // "Estou ligado": a cada 5 minutos, só no horário de funcionamento (economiza as horas do Render).
    int hora = horaDoDia();
    bool noHorario = hora < 0 || (hora >= PING_HORA_INICIO && hora < PING_HORA_FIM);
    if (WiFi.status() == WL_CONNECTED && parado && noHorario && (!pingFeito || agora - ultimoPing > INTERVALO_PING)) {
      ultimoPing = agora;
      pingFeito = true;
      pingar();
    }
    telaInicial();   // atualiza o relógio e o estado (só redesenha se mudou)
  }
}
