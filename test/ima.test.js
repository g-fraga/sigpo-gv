// Testes do módulo de balneabilidade: leitura do JSON do IMA, associação às praias e sincronização.
// O arquivo test/fixtures/ima-mapa.json imita o formato do IMA com dados fictícios.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { extrairJson, lerPontosIma, normCondicao, buscarPontosIma } from '../server/balneabilidade/ima.js';
import { associarPontos, associarBalneario, chaveBalneario } from '../server/balneabilidade/associacao.js';
import {
  configurarBalneabilidade, zerarBalneabilidade, sincronizarBalneabilidade, boletimPublico, carregarBoletimGuardado, pontosDaPraia,
} from '../server/balneabilidade/servico.js';
import { criarMemoria } from '../server/dados/memoria.js';
import { criarRepositorio } from '../server/dados/repositorio.js';

const FIXTURE = fs.readFileSync(new URL('./fixtures/ima-mapa.json', import.meta.url), 'utf8');
const LISTA = JSON.parse(FIXTURE);
const resposta = (corpo, status = 200) => async () => ({ ok: status < 400, status, text: async () => corpo });

describe('leitura do JSON do IMA', () => {
  test('aceita o JSON puro e o JSON na primeira linha seguido de outro conteúdo', () => {
    assert.equal(extrairJson(FIXTURE).length, LISTA.length);
    assert.equal(extrairJson(FIXTURE + '\n<html>aviso do servidor</html>').length, LISTA.length);
    assert.throws(() => extrairJson('<html>fora do ar</html>'), /não trouxe a lista/);
  });

  test('fica só com Florianópolis (código IBGE 4205407) e normaliza os campos', () => {
    const pontos = lerPontosIma(LISTA);
    assert.equal(pontos.length, 31);
    assert.ok(pontos.every((p) => p.balneario && p.ponto && p.codigo));
    const p27 = pontos.find((p) => p.ponto === 'Ponto 27');
    assert.deepEqual([p27.condicao, p27.ultima_coleta, p27.numero, p27.latitude], ['propria', '2026-12-07', 27, -27.43]);
    assert.equal(pontos.find((p) => p.ponto === 'Ponto 49').condicao, 'suspensa');
    // Espaço duplo no nome do balneário vira um só.
    assert.ok(pontos.some((p) => p.balneario === 'Praia da Armação do Pântano do Sul' && p.ponto === 'Ponto 64'));
    // Ordem pelo número do ponto.
    assert.deepEqual(pontos.slice(0, 3).map((p) => p.numero), [2, 3, 4]);
  });

  test('aceita o formato antigo, com a lista ANALISES (a coleta mais recente vale)', () => {
    const [p] = lerPontosIma([{
      CODIGO: '214', MUNICIPIO: 'FLORIANÓPOLIS', PONTO_NOME: 'Ponto 01', BALNEARIO: 'PRAIA DOS INGLESES', LOCALIZACAO: 'teste', LATITUDE: '-27.43', LONGITUDE: '-48.39',
      ANALISES: [{ DATA: '02/03/2021', CONDICAO: 'PRÓPRIO', CHUVA: 'Ausente' }, { DATA: '09/03/2021', CONDICAO: 'IMPRÓPRIO', CHUVA: 'Fraca' }],
    }]);
    assert.deepEqual([p.condicao, p.ultima_coleta, p.chuva], ['impropria', '2021-03-09', 'Fraca']);
  });

  test('condição: próprio, impróprio, suspenso e valores estranhos', () => {
    assert.equal(normCondicao('PRÓPRIO'), 'propria');
    assert.equal(normCondicao('Imprópria'), 'impropria');
    assert.equal(normCondicao('SUSPENSO'), 'suspensa');
    assert.equal(normCondicao(''), 'indefinida');
  });

  test('busca: erro HTTP, poucos pontos e resposta boa', async () => {
    await assert.rejects(buscarPontosIma({ buscar: resposta('erro', 503) }), /HTTP 503/);
    await assert.rejects(buscarPontosIma({ buscar: resposta(JSON.stringify(LISTA.slice(0, 5))) }), /boletim anterior foi mantido/);
    await assert.rejects(buscarPontosIma({ buscar: async () => { throw new Error('rede'); } }), /Não foi possível falar com o site do IMA/);
    assert.equal((await buscarPontosIma({ buscar: resposta(FIXTURE) })).length, 31);
  });
});

describe('associação dos pontos às praias do site', () => {
  test('nomes do IMA batem com o catálogo, com e sem "Praia d..."', () => {
    assert.equal(chaveBalneario('Praia da Armação do  Pântano do Sul'), 'armacao do pantano do sul');
    assert.equal(associarBalneario('Praia dos Ingleses').praia, 'ingleses');
    assert.equal(associarBalneario('Praia do Cachoeira do Bom Jesus').praia, 'cachoeira-do-bom-jesus');
    assert.equal(associarBalneario('Praia da Cachoeira do Bom Jesus').praia, 'cachoeira-do-bom-jesus');
    assert.equal(associarBalneario('Praia de Jurerê').praia, 'jurere-tradicional');
    assert.equal(associarBalneario('Praia de Jurerê Internacional').praia, 'jurere-internacional');
    assert.equal(associarBalneario('Lagoa da Conceição').praia, 'lagoa-da-conceicao');
    assert.equal(associarBalneario('Praia Brava').praia, 'brava');
    assert.equal(associarBalneario('Praia da Saudade').praia, 'praia-da-saudade');
    assert.equal(associarBalneario('Praia do Balneário').praia, 'balneario-do-estreito');
  });

  test('Matadouro (continente) não é confundido com Matadeiro (sul da Ilha)', () => {
    assert.deepEqual(associarBalneario('Praia do Matadouro'), { praia: null, regiao_id: 'C' });
    assert.equal(associarBalneario('Praia do Matadeiro').praia, 'matadeiro');
  });

  test('lugares fora do catálogo ficam na região certa; um balneário novo vai para a região do ponto mais perto', () => {
    const pontos = associarPontos(lerPontosIma(LISTA));
    const por = (nome) => pontos.find((p) => p.ponto === nome);
    assert.deepEqual([por('Ponto 95').praia, por('Ponto 95').regiao_id], [null, 'C']); // Beira-Mar Norte
    assert.equal(por('Ponto 74').regiao_id, 'S'); // Lagoa do Peri
    assert.equal(por('Ponto 37').regiao, 'Leste da Ilha'); // Lagoa da Conceição fica no Leste
    assert.deepEqual([por('Ponto 99').praia, por('Ponto 99').regiao_id], [null, 'S']); // desconhecido, perto da Armação
    assert.ok(pontos.every((p) => p.regiao_id && p.regiao));
  });
});

describe('sincronização e último boletim válido', () => {
  let pasta;
  beforeEach(() => {
    pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'sigpo-ima-'));
    zerarBalneabilidade();
  });

  test('guarda o boletim em JSON e na planilha; se a busca falhar, mantém o anterior com aviso', async () => {
    const memoria = criarMemoria();
    const repo = criarRepositorio(memoria);
    const arquivo = path.join(pasta, 'balneabilidade.json');
    configurarBalneabilidade({ arquivo, repo, buscar: resposta(FIXTURE) });
    const r = await sincronizarBalneabilidade();
    assert.equal(r.ok, true);
    assert.equal(r.coleta_mais_recente, '2026-12-08');
    assert.ok(fs.existsSync(arquivo));
    assert.equal(memoria.abas.balneabilidade.linhas.length, 31);

    const b = boletimPublico({ hoje: '2026-12-09' });
    assert.deepEqual(b.resumo, { total: 31, proprias: 21, improprias: 9, suspensas: 1 });
    assert.equal(b.fonte.nome, 'Instituto do Meio Ambiente de Santa Catarina (IMA)');
    assert.equal(b.avisos.length, 0);
    assert.equal(b.pontos.find((p) => p.ponto === 'Ponto 96').coleta_antiga, true);
    assert.equal(pontosDaPraia('ingleses', b).length, 4);

    configurarBalneabilidade({ buscar: resposta('fora do ar', 500) });
    const falhou = await sincronizarBalneabilidade();
    assert.deepEqual([falhou.ok, falhou.mantido], [false, true]);
    const depois = boletimPublico({ hoje: '2026-12-09' });
    assert.equal(depois.resumo.total, 31);
    assert.match(depois.avisos.join(' '), /Não conseguimos atualizar com o IMA/);
  });

  test('servidor reiniciado sem o arquivo: recupera o boletim pela cópia da planilha', async () => {
    const memoria = criarMemoria();
    const repo = criarRepositorio(memoria);
    configurarBalneabilidade({ arquivo: path.join(pasta, 'a.json'), repo, buscar: resposta(FIXTURE) });
    await sincronizarBalneabilidade();
    zerarBalneabilidade();
    configurarBalneabilidade({ arquivo: path.join(pasta, 'nao-existe.json'), repo });
    assert.equal(await carregarBoletimGuardado(), 'planilha');
    assert.equal(boletimPublico({ hoje: '2026-12-09' }).resumo.improprias, 9);
  });

  test('sem nenhum boletim: avisa e não inventa dados', () => {
    configurarBalneabilidade({ arquivo: path.join(pasta, 'vazio.json'), repo: null });
    const b = boletimPublico({ hoje: '2026-12-09' });
    assert.equal(b.boletim, null);
    assert.equal(b.pontos.length, 0);
    assert.match(b.avisos[0], /ainda não foi carregado/);
  });

  test('coleta mais recente com mais de 14 dias: aviso de boletim possivelmente desatualizado', async () => {
    configurarBalneabilidade({ arquivo: path.join(pasta, 'b.json'), repo: null, buscar: resposta(FIXTURE) });
    await sincronizarBalneabilidade();
    assert.match(boletimPublico({ hoje: '2027-01-15' }).avisos.join(' '), /Confira o site do IMA/);
  });
});
