// Leitura tolerante dos valores da planilha.
// Quem digita direto na planilha escreve "Sim", "sim" ou "S"; "09/12/2026" ou "2026-12-09";
// e o Google transforma "0417" em 417 se a coluna não estiver como texto. Aqui tudo vira um formato só.
import { horaReal, doisDigitos } from './tempo.js';

// Tira acentos, espaços repetidos e maiúsculas: "Praia  do Pântano" → "praia do pantano".
export function simplificar(txt) {
  return String(txt ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Nome de coluna: "Data Hora" → "data_hora"; "posto_padrão" → "posto_padrao".
export const chaveCabecalho = (txt) => simplificar(txt).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

// Usuário: sem espaços, minúsculo; números com menos de 4 dígitos ganham zeros à esquerda (417 → "0417").
export function normUsuario(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (/^\d{1,3}$/.test(s)) return s.padStart(4, '0');
  return s;
}

export function normPerfil(v) {
  const s = simplificar(v).replace(/[\s_]+/g, '-');
  if (['admin', 'administrador', 'administracao', 'adm'].includes(s)) return 'admin';
  if (['supervisor', 'supervisao', 'supervisora'].includes(s)) return 'supervisor';
  if (['guarda-vidas', 'guardavidas', 'gv', 'guarda'].includes(s)) return 'guarda_vidas';
  return null;
}
export const PERFIL_NA_PLANILHA = { admin: 'admin', supervisor: 'supervisor', guarda_vidas: 'guarda-vidas' };

// Sim/não. Célula vazia conta como "sim" para a coluna ativo (quem desativa escreve "não").
export function normSimNao(v, vazio = true) {
  const s = simplificar(v);
  if (!s) return vazio;
  if (['sim', 's', 'true', 'verdadeiro', '1', 'x', 'yes', 'ativo', 'conferido', 'conferida'].includes(s)) return true;
  return false;
}

export function normTipo(v) {
  const s = simplificar(v);
  if (s === 'entrada' || s === 'e') return 'entrada';
  if (s === 'saida' || s === 's') return 'saida';
  if (['anulacao', 'anulado', 'anulada', 'anular', 'cancelado', 'cancelamento'].includes(s)) return 'anulacao';
  return null;
}
export const TIPO_NA_PLANILHA = { entrada: 'entrada', saida: 'saída', anulacao: 'anulação' };

// Origem: terminal, correção ou linha digitada direto na planilha.
export function normOrigem(v) {
  const s = simplificar(v);
  if (s === 'terminal' || s === 'teclado') return 'terminal';
  if (['correcao', 'correcoes', 'manual', 'supervisao'].includes(s)) return 'correcao';
  return 'planilha';
}
export const ORIGEM_NA_PLANILHA = { terminal: 'terminal', correcao: 'correção', planilha: '' };

export const normPosto = (v) => String(v ?? '').trim().toUpperCase();

export function normInteiro(v) {
  const s = String(v ?? '').trim();
  if (!/^\d+$/.test(s)) return null;
  return Number(s);
}

// Aceita "-27.6290", "-27,629" (planilha em português) e números.
export function normNumero(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v ?? '').trim().replace(/\s/g, '');
  if (!s) return null;
  const n = Number(s.includes(',') && !s.includes('.') ? s.replace(',', '.') : s.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

// Número de série de data do Google Planilhas (dias desde 30/12/1899).
function serialParaMs(n) { return Math.round((n - 25569) * 864e5); }

// Data: "2026-12-09", "09/12/2026", "9/12/26" ou número de série → "2026-12-09".
export function normData(v) {
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return valida(m[1], m[2], m[3]);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) return valida(m[3].length === 2 ? '20' + m[3] : m[3], m[2], m[1]);
  if (/^\d{5}(\.\d+)?$/.test(s)) return new Date(serialParaMs(Number(s))).toISOString().slice(0, 10);
  return null;
}
function valida(a, mes, d) {
  const iso = `${a}-${doisDigitos(mes)}-${doisDigitos(d)}`;
  const t = new Date(iso + 'T12:00:00Z');
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === iso ? iso : null;
}

// Hora: "8:05", "08:05:30" ou fração do dia → "08:05".
export function normHora(v) {
  const s = String(v ?? '').trim();
  const m = s.match(/^(\d{1,2}):(\d{2})/);
  if (m && Number(m[1]) < 24 && Number(m[2]) < 60) return `${doisDigitos(m[1])}:${m[2]}`;
  if (/^0?\.\d+$/.test(s)) { const min = Math.round(Number(s) * 1440); return `${doisDigitos(Math.floor(min / 60) % 24)}:${doisDigitos(min % 60)}`; }
  return null;
}

// Data e hora → "2026-12-09 14:05:00" no horário de Florianópolis.
// Aceita "2026-12-09 14:05[:00]", "09/12/2026 14:05[:00]", ISO com fuso ("…Z", "…-03:00") e número de série.
export function normDataHora(v) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (/[T ]\d{1,2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})$/.test(s) && /^\d{4}-/.test(s)) {
    const ms = Date.parse(s.replace(' ', 'T'));
    return Number.isNaN(ms) ? null : horaReal(ms);
  }
  let m = s.match(/^(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}\/\d{2,4})[T ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (m) {
    const data = normData(m[1]);
    if (!data || Number(m[2]) > 23 || Number(m[3]) > 59) return null;
    return `${data} ${doisDigitos(m[2])}:${m[3]}:${m[4] ? m[4] : '00'}`;
  }
  if (/^\d{5}\.\d+$/.test(s)) {
    // Série do Google: a parte inteira é o dia e a fração é a hora, já no horário local da planilha.
    const total = Number(s); const dia = Math.floor(total); const seg = Math.round((total - dia) * 86400);
    const data = new Date(serialParaMs(dia)).toISOString().slice(0, 10);
    return `${data} ${doisDigitos(Math.floor(seg / 3600) % 24)}:${doisDigitos(Math.floor(seg / 60) % 60)}:${doisDigitos(seg % 60)}`;
  }
  return null;
}
