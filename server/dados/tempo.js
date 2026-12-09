// Relógio do site: data e hora de Florianópolis.
// O site usa o horário real. Os testes podem fixar o "agora" com definirRelogio().
// Florianópolis está em UTC−3 o ano todo (o horário de verão acabou em 2019).
const FUSO = 'America/Sao_Paulo';
const DESLOCAMENTO = '-03:00';

let relogio = () => Date.now();
export function definirRelogio(fn) { relogio = fn || (() => Date.now()); }
export const agoraMs = () => relogio();

export const doisDigitos = (n) => String(n).padStart(2, '0');

// "2026-12-09 14:05:00" no horário de Florianópolis.
export function horaReal(ms = agoraMs()) {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const p = Object.fromEntries(partes.map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

// O "agora" em pedaços: data, minutos do dia, HH:MM e carimbo completo.
export function agora(ms = agoraMs()) {
  const ts = horaReal(ms);
  const minutos = Number(ts.slice(11, 13)) * 60 + Number(ts.slice(14, 16));
  return { ms, ts, data: ts.slice(0, 10), hhmm: ts.slice(11, 16), minutos };
}

// Converte "AAAA-MM-DD HH:MM:SS" (Florianópolis) em milissegundos.
export function paraMs(ts) {
  if (!ts) return NaN;
  return Date.parse(String(ts).replace(' ', 'T') + DESLOCAMENTO);
}

export function minParaHora(min) {
  const m = Math.max(0, Math.min(23 * 60 + 59, Math.floor(min)));
  return doisDigitos(Math.floor(m / 60)) + ':' + doisDigitos(m % 60);
}

export function horaParaMin(txt) {
  if (!txt) return null;
  const s = String(txt);
  const hora = s.length > 8 ? s.slice(11, 16) : s.slice(0, 5); // aceita "2026-11-16 10:42:00" ou "10:42"
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
}

export const somaDias = (d, n) => new Date(new Date(d + 'T12:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);

// "2026-12-09" → "09/12/2026"; "2026-12-09 14:05:00" → "09/12 14:05".
export const dataBr = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
export const diaHoraBr = (ts) => (ts ? `${ts.slice(8, 10)}/${ts.slice(5, 7)} ${ts.slice(11, 16)}` : '');
