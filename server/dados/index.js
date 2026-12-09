// Escolhe onde os dados ficam e prepara o repositório usado pelo site inteiro.
// - Com PLANILHA_ID e as credenciais da conta de serviço: a planilha do Google.
// - Sem elas: uma planilha na memória (testes e computador local). No computador local ela vem
//   com dados fictícios para testar; publicado sem planilha, começa vazia e o log avisa.
import { criarMemoria } from './memoria.js';
import { criarBackendPlanilha, lerCredenciais } from './planilha.js';
import { criarRepositorio } from './repositorio.js';

let repo = null;
let demonstracao = false;

export async function iniciarDados({ env = process.env, backend = null } = {}) {
  if (!backend) {
    const credenciais = lerCredenciais(env);
    if (env.PLANILHA_ID && credenciais) {
      backend = await criarBackendPlanilha({ planilhaId: env.PLANILHA_ID.trim(), credenciais });
    } else {
      if (env.PLANILHA_ID || credenciais) console.warn('Planilha: falta PLANILHA_ID ou GOOGLE_CREDENCIAIS; usando a memória do servidor.');
      backend = criarMemoria();
      demonstracao = env.DEMONSTRACAO === 'sim' || (env.NODE_ENV !== 'production' && env.NODE_ENV !== 'test' && env.DEMONSTRACAO !== 'nao');
      if (demonstracao) {
        const { semearDemonstracao } = await import('./demo.js');
        await semearDemonstracao(backend);
      } else if (env.NODE_ENV === 'production') {
        console.warn('ATENÇÃO: site publicado sem a planilha do Google. Configure PLANILHA_ID e GOOGLE_CREDENCIAIS (veja docs/configuracao.md).');
      }
    }
  }
  repo = criarRepositorio(backend);
  // Se a planilha estiver fora do ar ou mal configurada, o site liga mesmo assim (as páginas públicas
  // e a balneabilidade funcionam) e tenta preparar a planilha de novo a cada minuto.
  const preparar = async () => {
    try {
      const r = await backend.preparar();
      if (r?.criadas?.length) console.log(`Planilha: abas criadas: ${r.criadas.join(', ')}.`);
      return true;
    } catch (e) {
      console.error('Planilha: não foi possível preparar as abas:', e.message);
      return false;
    }
  };
  if (!(await preparar())) {
    const tentar = setInterval(async () => { if (await preparar()) clearInterval(tentar); }, 60_000);
    tentar.unref();
  }
  return repo;
}

export function dados() {
  if (!repo) throw new Error('Os dados ainda não foram iniciados (chame iniciarDados).');
  return repo;
}

// Usado pelos testes para trocar o repositório.
export function usarRepositorio(r, { demo = false } = {}) { repo = r; demonstracao = demo; }

export const emDemonstracao = () => demonstracao;
export const modoDosDados = () => repo?.backend.tipo || 'nenhum';
