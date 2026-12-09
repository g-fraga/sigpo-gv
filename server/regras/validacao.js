// Validações usadas pelas rotas. Toda regra de permissão fica no servidor:
// o navegador só mostra o que a API deixa ver.
import { REGIOES } from '../dados/catalogo.js';
import { normUsuario, normPosto } from '../dados/normalizar.js';

// Erro com status HTTP. As rotas lançam ErroHttp e o servidor responde { erro: mensagem }.
export class ErroHttp extends Error {
  constructor(status, mensagem) { super(mensagem); this.status = status; }
}
export const falha = (status, mensagem) => { throw new ErroHttp(status, mensagem); };

export function texto(valor, nome, { min = 1, max = 500, opcional = false } = {}) {
  const t = String(valor ?? '').trim();
  if (!t && opcional) return null;
  if (t.length < min) falha(400, min > 1 ? `${nome}: escreva pelo menos ${min} caracteres.` : `Informe ${nome.toLowerCase()}.`);
  if (t.length > max) falha(400, `${nome}: no máximo ${max} caracteres.`);
  return t;
}

export function opcao(valor, nome, lista) {
  if (!lista.includes(valor)) falha(400, `${nome} inválido.`);
  return valor;
}

export function data(valor, nome = 'Data') {
  const s = String(valor ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s + 'T12:00:00Z'))) falha(400, `${nome} inválida. Use o formato AAAA-MM-DD.`);
  return s;
}

export function hora(valor, nome = 'Horário') {
  const s = String(valor ?? '').slice(0, 5);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) falha(400, `${nome} inválido. Use o formato HH:MM.`);
  return s;
}

export function regiao(valor) {
  if (!valor) return null;
  return opcao(String(valor), 'Região', REGIOES.map((r) => r.id));
}

// Posto que existe no catálogo/planilha.
export function posto(valor, postos, nome = 'Posto') {
  const codigo = normPosto(valor);
  const p = postos.find((x) => x.codigo === codigo);
  if (!p) falha(400, `${nome} inválido.`);
  return p;
}

// Usuário de guarda-vidas: 4 a 8 dígitos (digitado no teclado do terminal).
// Administração e supervisão: letras, números, ponto, hífen ou sublinhado.
export function usuarioNovo(valor, perfil) {
  const u = normUsuario(valor);
  if (perfil === 'guarda_vidas') {
    if (!/^\d{4,8}$/.test(u)) falha(400, 'Usuário de guarda-vidas: de 4 a 8 números (é o que ele digita no teclado do terminal).');
  } else if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(u)) {
    falha(400, 'Usuário: de 3 a 30 caracteres, só letras sem acento, números, ponto, hífen ou sublinhado.');
  }
  return u;
}

// Senha de guarda-vidas: 6 a 8 números (o teclado só tem números).
// Administração e supervisão: pelo menos 8 caracteres.
export function senhaNova(valor, perfil) {
  const s = String(valor ?? '');
  if (perfil === 'guarda_vidas') {
    if (!/^\d{6,8}$/.test(s)) falha(400, 'Senha de guarda-vidas: de 6 a 8 números, para poder digitar no teclado do terminal.');
  } else if (s.length < 8 || s.length > 72) {
    falha(400, 'Senha: de 8 a 72 caracteres.');
  }
  return s;
}

export const somaDias = (d, n) => new Date(new Date(d + 'T12:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
