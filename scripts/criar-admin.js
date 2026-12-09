#!/usr/bin/env node
// Cria (ou reativa com senha nova) um administrador na aba "usuarios" da planilha.
// A senha é pedida sem aparecer na tela, vira hash bcrypt aqui e só o hash vai para a planilha.
//
// Uso (na pasta do projeto, com as variáveis da planilha no arquivo .env ou no ambiente):
//   npm run criar-admin
//   npm run criar-admin -- --usuario gustavo --nome "Gustavo Fraga"
//   npm run criar-admin -- --so-hash          (só mostra o hash, para colar na planilha à mão)
//
// Variáveis: PLANILHA_ID e GOOGLE_CREDENCIAIS (ou GOOGLE_APPLICATION_CREDENTIALS com o caminho do JSON).
import fs from 'node:fs';
import readline from 'node:readline';
import bcrypt from 'bcryptjs';
import { criarBackendPlanilha, lerCredenciais } from '../server/dados/planilha.js';
import { criarRepositorio } from '../server/dados/repositorio.js';
import { horaReal } from '../server/dados/tempo.js';
import { usuarioNovo, senhaNova, ErroHttp } from '../server/regras/validacao.js';

// Lê o arquivo .env (CHAVE=valor por linha), se existir. Não sobrescreve o que já está no ambiente.
function lerEnv(arquivo = '.env') {
  if (!fs.existsSync(arquivo)) return;
  for (const linha of fs.readFileSync(arquivo, 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

function argumento(nome) {
  const i = process.argv.indexOf('--' + nome);
  return i > 0 ? process.argv[i + 1] : undefined;
}

// Pergunta no terminal. Com "oculto", a senha não aparece enquanto é digitada.
function perguntar(texto, { oculto = false } = {}) {
  return new Promise((resolver) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (oculto) rl._writeToOutput = (s) => { if (s.includes(texto)) rl.output.write(texto); else if (!/[\r\n]/.test(s)) rl.output.write('*'); };
    rl.question(texto, (r) => { rl.close(); if (oculto) process.stdout.write('\n'); resolver(r.trim()); });
  });
}

async function principal() {
  lerEnv();
  if (process.argv.includes('--so-hash')) {
    const senha = await perguntar('Senha (não aparece na tela): ', { oculto: true });
    console.log('\nHash bcrypt (cole na coluna senha_hash):\n' + bcrypt.hashSync(senha, 10));
    return;
  }

  const credenciais = lerCredenciais();
  if (!process.env.PLANILHA_ID || !credenciais) {
    throw new Error('Defina PLANILHA_ID e GOOGLE_CREDENCIAIS (no arquivo .env ou no ambiente). Veja docs/configuracao.md.');
  }
  const backend = await criarBackendPlanilha({ planilhaId: process.env.PLANILHA_ID.trim(), credenciais });
  await backend.preparar();
  const repo = criarRepositorio(backend, { ttl: 0 });
  console.log(`Planilha: ${backend.descricao}`);

  const usuario = usuarioNovo(argumento('usuario') || await perguntar('Usuário do administrador (ex.: gustavo): '), 'admin');
  const nome = argumento('nome') || await perguntar('Nome: ');
  if (!nome) throw new Error('Informe o nome.');
  const senha = senhaNova(await perguntar('Senha (pelo menos 8 caracteres, não aparece na tela): ', { oculto: true }), 'admin');
  if (senha !== await perguntar('Repita a senha: ', { oculto: true })) throw new Error('As duas senhas são diferentes.');
  const senhaHash = await bcrypt.hash(senha, 10);

  const s = await repo.obter();
  if (s.usuarios.some((u) => u.usuario === usuario)) {
    await repo.atualizarUsuario(usuario, { nome, perfil: 'admin', senha_hash: senhaHash, ativo: true });
    console.log(`\nO usuário ${usuario} já existia: agora é administrador ativo, com a senha nova.`);
  } else {
    await repo.criarUsuario({ usuario, nome, perfil: 'admin', posto_padrao: '', senha_hash: senhaHash, ativo: true, criado_em: horaReal() });
    console.log(`\nAdministrador ${usuario} criado na aba "usuarios". Entre no site em /entrar.`);
  }
}

principal().catch((e) => {
  console.error('\nNão deu certo: ' + (e instanceof ErroHttp ? e.message : e.message || e));
  process.exit(1);
});
