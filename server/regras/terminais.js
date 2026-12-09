// Último contato de cada terminal (ESP32) com o site.
// O terminal manda um "ping" a cada poucos minutos e cada registro também conta como contato.
// Fica só na memória do servidor: depois de um reinício, o próximo ping (ou registro) refaz a lista.
export const ONLINE_MS = 15 * 60_000;       // sem contato há mais que isso = sem sinal
export const MEMORIA_MS = 7 * 24 * 3600_000; // terminal sem contato há 7 dias deixa de contar como existente

const contatos = new Map(); // posto → { ms, versao }

export function registrarContato(posto, ms = Date.now(), info = {}) {
  if (!posto) return;
  const atual = contatos.get(posto);
  if (!atual || ms >= atual.ms) contatos.set(posto, { ms, versao: info.versao || atual?.versao || null });
}

// Junta os pings com os registros vindos do terminal: o mais recente vale.
export function contatosDosTerminais(registros = []) {
  const mapa = new Map([...contatos].map(([p, c]) => [p, c.ms]));
  for (const r of registros) if (r.origem === 'terminal' && r.posto && r.ms > (mapa.get(r.posto) || 0)) mapa.set(r.posto, r.ms);
  return mapa;
}

export const versaoDoTerminal = (posto) => contatos.get(posto)?.versao || null;
export function limparContatos() { contatos.clear(); }
