// Dados fictícios para testar o site no computador, sem a planilha do Google.
// Nunca são usados com a planilha configurada. Todos os nomes são inventados.
import bcrypt from 'bcryptjs';
import { agora, somaDias, minParaHora } from './tempo.js';

export const CONTAS_DEMO = [
  { usuario: 'admin', senha: 'sigpo-admin', nome: 'Administração (demonstração)', perfil: 'admin', posto: '' },
  { usuario: 'supervisor', senha: 'sigpo-super', nome: 'Supervisão (demonstração)', perfil: 'supervisor', posto: '' },
  { usuario: '1001', senha: '246810', nome: 'Ana Souza (fictícia)', perfil: 'guarda-vidas', posto: 'L07' },
  { usuario: '1002', senha: '246810', nome: 'Bruno Lima (fictício)', perfil: 'guarda-vidas', posto: 'L07' },
  { usuario: '1003', senha: '246810', nome: 'Carla Dias (fictícia)', perfil: 'guarda-vidas', posto: 'N15' },
  { usuario: '1004', senha: '246810', nome: 'Diego Rocha (fictício)', perfil: 'guarda-vidas', posto: 'N15' },
  { usuario: '1005', senha: '246810', nome: 'Eva Martins (fictícia)', perfil: 'guarda-vidas', posto: 'N15' },
  { usuario: '1006', senha: '246810', nome: 'Felipe Costa (fictício)', perfil: 'guarda-vidas', posto: 'S03' },
];

// Escala de hoje e registros de entrada que já "aconteceram" (nada no futuro).
const ESCALA = [['L07', ['1001', '1002'], 2], ['N15', ['1003', '1004', '1005'], 3], ['S03', ['1006'], 2]];
const ENTRADAS = [['1001', 'L07', 2], ['1002', 'L07', 6], ['1003', 'N15', 1], ['1004', 'N15', 12], ['1006', 'S03', 4]]; // minutos depois das 08:00

export async function semearDemonstracao(memoria, { custo = 8 } = {}) {
  const hoje = agora();
  const ontem = somaDias(hoje.data, -1);
  const criado = `${somaDias(hoje.data, -30)} 09:00:00`;
  const L = memoria.abas;
  L.usuarios.linhas = CONTAS_DEMO.map((c) => [c.usuario, c.nome, c.perfil, c.posto, bcrypt.hashSync(c.senha, custo), 'sim', criado]);
  L.escalas.linhas = [];
  for (const dia of [ontem, hoje.data]) {
    for (const [posto, pessoas, previsto] of ESCALA) for (const u of pessoas) L.escalas.linhas.push([dia, posto, u, String(previsto)]);
  }
  L.registros.linhas = [];
  let n = 0;
  const id = () => 'DEMO' + String(++n).padStart(4, '0');
  for (const [u, posto, min] of ENTRADAS) {
    L.registros.linhas.push([`${ontem} ${minParaHora(8 * 60 + min)}:00`, u, posto, 'entrada', 'terminal', '', id(), '', '']);
    L.registros.linhas.push([`${ontem} ${minParaHora(19 * 60 + min)}:00`, u, posto, 'saída', 'terminal', '', id(), '', '']);
  }
  for (const [u, posto, min] of ENTRADAS) {
    if (hoje.minutos >= 8 * 60 + min) L.registros.linhas.push([`${hoje.data} ${minParaHora(8 * 60 + min)}:00`, u, posto, 'entrada', 'terminal', '', id(), '', '']);
  }
  console.log('Demonstração: dados fictícios na memória. Contas: admin / sigpo-admin, supervisor / sigpo-super, guarda-vidas 1001 a 1006 / 246810.');
}

// Postos que "têm terminal" na demonstração (o servidor finge que eles avisam que estão ligados).
export const TERMINAIS_DEMO = ['L07', 'N15'];
