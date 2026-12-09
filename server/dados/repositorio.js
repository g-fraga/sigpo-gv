// Repositório: lê a planilha inteira numa chamada, guarda em cache por alguns segundos e
// transforma cada linha num objeto já conferido. Todas as escritas passam por aqui.
// Se a planilha falhar numa leitura, o site continua com a última cópia lida e mostra o aviso.
import { ABAS } from './abas.js';
import {
  chaveCabecalho, normUsuario, normPerfil, normSimNao, normTipo, normOrigem, normPosto, normInteiro,
  normData, normDataHora, normHora, PERFIL_NA_PLANILHA, TIPO_NA_PLANILHA, ORIGEM_NA_PLANILHA,
} from './normalizar.js';
import { paraMs } from './tempo.js';
import { mesclarPostos } from './catalogo.js';

const texto = (v) => String(v ?? '').trim();

// Linha da planilha → objeto { coluna: valor } (colunas pelo nome do cabeçalho).
export function paraObjetos({ cabecalho = [], linhas = [] }) {
  const chaves = cabecalho.map(chaveCabecalho);
  return linhas.map((l, i) => {
    const o = { _i: i };
    chaves.forEach((k, j) => { if (k && !(k in o)) o[k] = l[j] ?? ''; });
    return o;
  });
}

// Objeto → linha na ordem do cabeçalho da aba (colunas desconhecidas ficam vazias).
export const linhaDe = (cabecalho, obj) => cabecalho.map((h) => texto(obj[chaveCabecalho(h)]));
// Atualiza só as colunas pedidas, preservando o resto da linha.
export const mesclarLinha = (cabecalho, atual, mudancas) => cabecalho.map((h, j) => {
  const k = chaveCabecalho(h);
  return k in mudancas ? texto(mudancas[k]) : String(atual[j] ?? '');
});

export function lerUsuarios(bruto, avisos = []) {
  const vistos = new Set();
  const lista = [];
  for (const o of paraObjetos(bruto)) {
    const usuario = normUsuario(o.usuario);
    if (!usuario) continue;
    if (vistos.has(usuario)) { avisos.push(`O usuário ${usuario} aparece mais de uma vez na aba usuarios; vale a primeira linha.`); continue; }
    vistos.add(usuario);
    lista.push({
      usuario, nome: texto(o.nome) || usuario, perfil: normPerfil(o.perfil), posto_padrao: normPosto(o.posto_padrao) || null,
      senha_hash: texto(o.senha_hash), ativo: normSimNao(o.ativo, true), criado_em: texto(o.criado_em), _i: o._i,
    });
  }
  return lista;
}

export function lerRegistros(bruto, avisos = []) {
  const lista = [];
  let invalidas = 0;
  for (const o of paraObjetos(bruto)) {
    const vazia = !texto(o.data_hora) && !texto(o.usuario) && !texto(o.tipo);
    if (vazia) continue;
    const dataHora = normDataHora(o.data_hora);
    const tipo = normTipo(o.tipo);
    const usuario = normUsuario(o.usuario);
    if (!dataHora || !tipo || !usuario) { invalidas++; continue; }
    lista.push({
      id: texto(o.id) || `L${o._i + 2}`, // linha digitada à mão sem id: usa o número da linha
      data_hora: dataHora, data: dataHora.slice(0, 10), hora: dataHora.slice(11, 16), ms: paraMs(dataHora),
      usuario, posto: normPosto(o.posto), tipo, origem: normOrigem(o.origem),
      justificativa: texto(o.justificativa), corrige: texto(o.corrige), autor: normUsuario(o.autor), _i: o._i,
    });
  }
  if (invalidas) avisos.push(`${invalidas} linha(s) da aba registros sem data_hora, usuario ou tipo válidos foram ignoradas.`);
  return lista.sort((a, b) => a.ms - b.ms);
}

export function lerEscalas(bruto) {
  return paraObjetos(bruto).map((o) => ({
    data: normData(o.data), posto: normPosto(o.posto), usuario: normUsuario(o.usuario), previsto: normInteiro(o.previsto), _i: o._i,
  })).filter((e) => e.data && e.posto);
}

export function lerPedidos(bruto) {
  return paraObjetos(bruto).filter((o) => texto(o.id)).map((o) => ({
    id: texto(o.id), criado_em: normDataHora(o.criado_em) || texto(o.criado_em), usuario: normUsuario(o.usuario), registro: texto(o.registro),
    data: normData(o.data), posto: normPosto(o.posto), motivo: texto(o.motivo), texto: texto(o.texto), hora_informada: normHora(o.hora_informada),
    situacao: ['aceito', 'recusado'].includes(texto(o.situacao).toLowerCase()) ? texto(o.situacao).toLowerCase() : 'aberto',
    resposta: texto(o.resposta), respondido_por: normUsuario(o.respondido_por), respondido_em: normDataHora(o.respondido_em) || texto(o.respondido_em), _i: o._i,
  }));
}

export function criarRepositorio(backend, { ttl = (Number(process.env.CACHE_SEGUNDOS) || 30) * 1000 } = {}) {
  let cache = null;
  let validoAte = 0;
  let lendo = null;
  const estado = { lido_em: null, erro: null, avisos: [] };

  async function carregar() {
    const bruto = await backend.lerTudo();
    const avisos = [];
    const s = {
      lido_em: Date.now(),
      cabecalhos: Object.fromEntries(Object.keys(ABAS).map((a) => [a, bruto[a]?.cabecalho?.length ? bruto[a].cabecalho : ABAS[a]])),
      usuarios: lerUsuarios(bruto.usuarios, avisos),
      registros: lerRegistros(bruto.registros, avisos),
      escalas: lerEscalas(bruto.escalas),
      postosAba: paraObjetos(bruto.postos),
      pedidos: lerPedidos(bruto.pedidos),
      balneabilidade: paraObjetos(bruto.balneabilidade),
    };
    s.postos = mesclarPostos(s.postosAba);
    estado.lido_em = s.lido_em; estado.erro = null; estado.avisos = avisos;
    return s;
  }

  async function obter() {
    if (cache && Date.now() < validoAte) return cache;
    if (!lendo) {
      lendo = carregar()
        .then((s) => { cache = s; validoAte = Date.now() + ttl; return s; })
        .catch((e) => {
          estado.erro = e.message;
          if (cache) { validoAte = Date.now() + Math.min(ttl, 15_000); return cache; } // segue com a última cópia
          e.indisponivel = true;
          throw e;
        })
        .finally(() => { lendo = null; });
    }
    return lendo;
  }
  const invalidar = () => { validoAte = 0; };

  // Lê só uma aba, direto da planilha (antes de alterar uma linha, para não usar posição velha).
  async function abaAtual(aba) {
    const bruto = await backend.lerAba(aba);
    return { cabecalho: bruto.cabecalho.length ? bruto.cabecalho : ABAS[aba], linhas: bruto.linhas, objetos: paraObjetos(bruto) };
  }

  return {
    backend,
    estado: () => ({ modo: backend.tipo, descricao: backend.descricao, ...estado, cache_segundos: Math.round(ttl / 1000) }),
    obter,
    invalidar,

    // registros: só acrescenta. O cache recebe a linha nova na hora (sem esperar nova leitura).
    async anexarRegistro(r) {
      const s = await obter();
      const plan = {
        data_hora: r.data_hora, usuario: r.usuario, posto: r.posto || '', tipo: TIPO_NA_PLANILHA[r.tipo], origem: ORIGEM_NA_PLANILHA[r.origem] ?? '',
        justificativa: r.justificativa || '', id: r.id, corrige: r.corrige || '', autor: r.autor || '',
      };
      await backend.anexar('registros', [linhaDe(s.cabecalhos.registros, plan)]);
      const [novo] = lerRegistros({ cabecalho: ABAS.registros, linhas: [linhaDe(ABAS.registros, plan)] });
      for (const c of new Set([s, cache])) {
        if (c && !c.registros.some((x) => x.id === novo.id)) { c.registros.push({ ...novo, _i: -1 }); c.registros.sort((a, b) => a.ms - b.ms); }
      }
      return novo;
    },

    async criarUsuario(u) {
      const atual = await abaAtual('usuarios');
      if (lerUsuarios(atual).some((x) => x.usuario === u.usuario)) return false;
      await backend.anexar('usuarios', [linhaDe(atual.cabecalho, { ...u, perfil: PERFIL_NA_PLANILHA[u.perfil], ativo: u.ativo === false ? 'não' : 'sim' })]);
      invalidar();
      return true;
    },

    async atualizarUsuario(usuario, mudancas) {
      const atual = await abaAtual('usuarios');
      const i = atual.objetos.findIndex((o) => normUsuario(o.usuario) === usuario);
      if (i < 0) return false;
      const m = { ...mudancas };
      if (m.perfil) m.perfil = PERFIL_NA_PLANILHA[m.perfil];
      if (typeof m.ativo === 'boolean') m.ativo = m.ativo ? 'sim' : 'não';
      await backend.atualizarLinha('usuarios', i, mesclarLinha(atual.cabecalho, atual.linhas[i], m));
      invalidar();
      return true;
    },

    async anexarPedido(p) {
      const atual = await abaAtual('pedidos');
      await backend.anexar('pedidos', [linhaDe(atual.cabecalho, p)]);
      invalidar();
    },

    async atualizarPedido(id, mudancas) {
      const atual = await abaAtual('pedidos');
      const i = atual.objetos.findIndex((o) => texto(o.id) === id);
      if (i < 0) return false;
      await backend.atualizarLinha('pedidos', i, mesclarLinha(atual.cabecalho, atual.linhas[i], mudancas));
      invalidar();
      return true;
    },

    // Cria ou atualiza a linha do posto na aba "postos".
    async salvarPosto(codigo, mudancas) {
      const atual = await abaAtual('postos');
      const i = atual.objetos.findIndex((o) => normPosto(o.codigo) === codigo);
      if (i >= 0) await backend.atualizarLinha('postos', i, mesclarLinha(atual.cabecalho, atual.linhas[i], mudancas));
      else await backend.anexar('postos', [linhaDe(atual.cabecalho, { codigo, ...mudancas })]);
      invalidar();
    },

    // Troca a escala de um posto num dia: apaga as linhas daquele dia/posto e grava as novas.
    async substituirEscala(data, posto, linhas) {
      const atual = await abaAtual('escalas');
      const apagar = atual.objetos.map((o, i) => (normData(o.data) === data && normPosto(o.posto) === posto ? i : -1)).filter((i) => i >= 0);
      await backend.substituirLinhas('escalas', apagar, linhas.map((l) => linhaDe(atual.cabecalho, { data, posto, ...l })));
      invalidar();
      return { apagadas: apagar.length, gravadas: linhas.length };
    },

    async salvarBalneabilidade(linhas) {
      const atual = await abaAtual('balneabilidade');
      await backend.substituirTudo('balneabilidade', linhas.map((l) => linhaDe(atual.cabecalho, l)));
    },

    async lerBalneabilidade() {
      return (await abaAtual('balneabilidade')).objetos;
    },
  };
}
