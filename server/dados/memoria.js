// Planilha "de mentira", guardada na memória do servidor.
// Usada nos testes e no computador de desenvolvimento quando a planilha do Google não está configurada.
// Tem exatamente as mesmas funções da versão do Google (planilha.js).
import { ABAS } from './abas.js';

export function criarMemoria(inicial = {}) {
  const abas = {};
  for (const [nome, colunas] of Object.entries(ABAS)) {
    const dados = inicial[nome];
    abas[nome] = {
      cabecalho: [...(dados?.cabecalho || colunas)],
      linhas: (dados?.linhas || []).map((l) => l.map((v) => String(v ?? ''))),
    };
  }
  const copia = (aba) => ({ cabecalho: [...abas[aba].cabecalho], linhas: abas[aba].linhas.map((l) => [...l]) });
  const conferir = (aba) => { if (!abas[aba]) throw new Error(`Aba desconhecida: ${aba}`); };

  return {
    tipo: 'memoria',
    descricao: 'memória do servidor (dados somem quando o site reinicia)',
    abas, // exposto para os testes conferirem o que foi gravado
    async preparar() {
      for (const [nome, colunas] of Object.entries(ABAS)) {
        for (const c of colunas) if (!abas[nome].cabecalho.includes(c)) abas[nome].cabecalho.push(c);
      }
    },
    async lerTudo() {
      return Object.fromEntries(Object.keys(abas).map((a) => [a, copia(a)]));
    },
    async lerAba(aba) { conferir(aba); return copia(aba); },
    async anexar(aba, linhas) {
      conferir(aba);
      for (const l of linhas) abas[aba].linhas.push(l.map((v) => String(v ?? '')));
    },
    async atualizarLinha(aba, indice, valores) {
      conferir(aba);
      if (!abas[aba].linhas[indice]) throw new Error('Linha não encontrada.');
      abas[aba].linhas[indice] = valores.map((v) => String(v ?? ''));
    },
    // Apaga linhas (índices das linhas de dados, sem o cabeçalho) e acrescenta outras, numa operação só.
    async substituirLinhas(aba, indices, novas) {
      conferir(aba);
      const apagar = new Set(indices);
      abas[aba].linhas = abas[aba].linhas.filter((_, i) => !apagar.has(i));
      for (const l of novas) abas[aba].linhas.push(l.map((v) => String(v ?? '')));
    },
    async substituirTudo(aba, linhas) {
      conferir(aba);
      abas[aba].linhas = linhas.map((l) => l.map((v) => String(v ?? '')));
    },
  };
}
