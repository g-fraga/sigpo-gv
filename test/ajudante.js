// Ajudantes dos testes: planilha na memória com contas de teste, servidor numa porta livre e
// um cliente HTTP que guarda o cookie da sessão (como um navegador).
import bcrypt from 'bcryptjs';
import { criarMemoria } from '../server/dados/memoria.js';
import { criarRepositorio } from '../server/dados/repositorio.js';
import { usarRepositorio } from '../server/dados/index.js';
import { definirRelogio, paraMs } from '../server/dados/tempo.js';
import { limitePorIp, limitePorUsuario } from '../server/rotas/auth.js';
import { limiteTerminalUsuario, limiteTerminalPosto } from '../server/rotas/terminal.js';
import { limparContatos } from '../server/regras/terminais.js';

// Hash com custo baixo para o teste rodar rápido (o site usa custo 10).
const hash = (s) => bcrypt.hashSync(s, 4);
export const SENHAS = { admin: 'senha-admin-1', super: 'senha-super-1', gv: '123456' };

// Usuários de teste. A data "hoje" dos testes é 09/12/2026 às 10:30 (fixa).
export const HOJE = '2026-12-09';
export function planilhaDeTeste({ registros = [], escalas = [], pedidos = [], usuariosExtras = [] } = {}) {
  return criarMemoria({
    usuarios: {
      cabecalho: ['usuario', 'nome', 'perfil', 'posto_padrao', 'senha_hash', 'ativo', 'criado_em'],
      linhas: [
        ['admin', 'Ana Admin', 'admin', '', hash(SENHAS.admin), 'sim', ''],
        ['super', 'Sergio Supervisor', 'Supervisor', '', hash(SENHAS.super), 'Sim', ''],
        ['0417', 'Rita Guarda', 'guarda-vidas', 'L07', hash(SENHAS.gv), 'sim', ''],
        ['388', 'Tiago Guarda', 'Guarda-vidas', 'L07', hash(SENHAS.gv), '', ''], // "388" digitado sem zero: vira 0388
        ['0500', 'Ulisses Inativo', 'guarda-vidas', 'N15', hash(SENHAS.gv), 'não', ''],
        ...usuariosExtras,
      ],
    },
    registros: { cabecalho: ['data_hora', 'usuario', 'posto', 'tipo', 'origem', 'justificativa', 'id', 'corrige', 'autor'], linhas: registros },
    escalas: { cabecalho: ['data', 'posto', 'usuario', 'previsto'], linhas: escalas },
    pedidos: { cabecalho: ['id', 'criado_em', 'usuario', 'registro', 'data', 'posto', 'motivo', 'texto', 'hora_informada', 'situacao', 'resposta', 'respondido_por', 'respondido_em'], linhas: pedidos },
  });
}

export function prepararDados(opcoes = {}, { agora = `${HOJE} 10:30:00` } = {}) {
  const memoria = planilhaDeTeste(opcoes);
  const repo = criarRepositorio(memoria, { ttl: 0 });
  usarRepositorio(repo);
  definirRelogio(() => paraMs(agora));
  limparContatos();
  for (const l of [limitePorIp, limitePorUsuario, limiteTerminalUsuario, limiteTerminalPosto]) l.zerar();
  return { memoria, repo };
}

export async function iniciarServidor() {
  const { criarApp } = await import('../server/index.js');
  const servidor = criarApp().listen(0);
  await new Promise((r) => servidor.once('listening', r));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  return { base, fechar: () => new Promise((r) => servidor.close(r)) };
}

// Cliente com "pote de cookies": guarda os cookies da sessão entre as chamadas.
export function cliente(base) {
  const cookies = new Map();
  const pedir = async (caminho, { metodo = 'GET', corpo, cabecalhos = {} } = {}) => {
    const resp = await fetch(base + caminho, {
      method: metodo, redirect: 'manual',
      headers: { 'Content-Type': 'application/json', Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; '), ...cabecalhos },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    for (const c of resp.headers.getSetCookie()) { const [par] = c.split(';'); const i = par.indexOf('='); cookies.set(par.slice(0, i), par.slice(i + 1)); }
    const texto = await resp.text();
    let json = null; try { json = JSON.parse(texto); } catch { /* página HTML */ }
    return { status: resp.status, json, texto, local: resp.headers.get('location') };
  };
  return {
    pedir,
    entrar: (usuario, senha) => pedir('/api/auth/entrar', { metodo: 'POST', corpo: { usuario, senha } }),
  };
}
