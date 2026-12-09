// Abas da planilha do SIGPO-GV e as colunas de cada uma (linha 1 = cabeçalho).
// O site acha as colunas pelo nome, então a ordem pode mudar e colunas extras são ignoradas.
// Se faltar uma aba ou uma coluna, o próprio site cria ao ligar.
export const ABAS = {
  // Só recebe linhas novas: nada é apagado. Correção = nova linha com justificativa.
  registros: ['data_hora', 'usuario', 'posto', 'tipo', 'origem', 'justificativa', 'id', 'corrige', 'autor'],
  // senha_hash: só o hash bcrypt, nunca a senha.
  usuarios: ['usuario', 'nome', 'perfil', 'posto_padrao', 'senha_hash', 'ativo', 'criado_em'],
  // Uma linha por pessoa escalada; "previsto" é o efetivo previsto do posto no dia.
  escalas: ['data', 'posto', 'usuario', 'previsto'],
  // Cópia editável do catálogo de postos (o catálogo do site é a base).
  postos: ['codigo', 'praia', 'nome', 'latitude', 'longitude', 'conferido', 'hora_inicio', 'hora_fim'],
  // Pedidos de revisão dos guarda-vidas (a resposta é gravada na mesma linha).
  pedidos: ['id', 'criado_em', 'usuario', 'registro', 'data', 'posto', 'motivo', 'texto', 'hora_informada', 'situacao', 'resposta', 'respondido_por', 'respondido_em'],
  // Cópia do último boletim do IMA, escrita pelo site (serve de reserva quando o servidor reinicia).
  balneabilidade: ['codigo', 'balneario', 'ponto', 'localizacao', 'condicao', 'ultima_coleta', 'latitude', 'longitude', 'praia', 'regiao', 'buscado_em'],
};

// Colunas guardadas como texto: assim "0417" não vira 417 quando alguém digita na planilha.
export const COLUNAS_TEXTO = {
  registros: ['data_hora', 'usuario', 'posto', 'id', 'corrige', 'autor'],
  usuarios: ['usuario', 'posto_padrao', 'senha_hash', 'criado_em'],
  escalas: ['usuario', 'posto'],
  postos: ['codigo'],
  pedidos: ['id', 'usuario', 'registro', 'posto', 'respondido_por'],
};

export const NOMES_ABAS = Object.keys(ABAS);
