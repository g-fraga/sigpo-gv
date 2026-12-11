// Base da área da equipe: confere o login, monta o menu do perfil e oferece funções comuns às telas.
// Importante: o menu só mostra o que o perfil pode usar, mas quem garante a permissão é o servidor.
(() => {
  const { api, esc } = window.SIGPO;

  // Menu lateral de cada perfil, em grupos: o que se usa no dia a dia vem primeiro.
  const MENU = {
    admin: [
      ['Hoje', [['/painel/admin', 'Visão geral'], ['/painel/alertas', 'Alertas'], ['/painel/registros', 'Registros de presença'], ['/painel/revisoes', 'Pedidos de revisão']]],
      ['Cadastros', [['/painel/usuarios', 'Pessoas e acessos'], ['/painel/escalas', 'Escalas'], ['/painel/postos', 'Postos']]],
      ['Ferramentas', [['/painel/terminal', 'Terminais'], ['/painel/posicoes', 'Posição dos postos'], ['/painel/sistema', 'Planilha e integrações']]],
    ],
    supervisor: [
      ['Hoje', [['/painel/supervisao', 'Visão geral'], ['/painel/alertas', 'Alertas'], ['/painel/registros', 'Registros de presença'], ['/painel/revisoes', 'Pedidos de revisão']]],
      ['Planejamento', [['/painel/escalas', 'Escalas']]],
      ['Ferramentas', [['/painel/terminal', 'Terminais']]],
    ],
    guarda_vidas: [
      ['', [['/painel/meu', 'Início'], ['/painel/minha-escala', 'Minha escala'], ['/painel/meus-registros', 'Meus registros'], ['/painel/minhas-revisoes', 'Pedidos de revisão']]],
    ],
  };

  // Uma frase simples no topo de cada tela, dizendo para que ela serve.
  const AJUDA = {
    '/painel/admin': 'Como está a operação agora: quem já chegou aos postos e o que precisa de atenção.',
    '/painel/supervisao': 'Como está a operação agora: quem já chegou aos postos e o que precisa de atenção.',
    '/painel/alertas': 'Situações que precisam de alguém olhar agora, calculadas a partir da planilha. Ausência de registro não é falta: confirme com o posto antes de qualquer providência.',
    '/painel/registros': 'Cada vez que um guarda-vidas digita a senha no terminal do posto, ou a supervisão lança uma correção, aparece uma linha aqui (e na aba "registros" da planilha).',
    '/painel/revisoes': 'Pedidos dos guarda-vidas para corrigir um registro. Analise e responda: aceitar grava a correção na planilha.',
    '/painel/usuarios': 'Quem pode entrar no site e registrar presença no terminal. Tudo fica na aba "usuarios" da planilha; a senha vira hash antes de ser gravada.',
    '/painel/escalas': 'Quem trabalha em cada posto, em cada dia, e quantas pessoas o posto precisa. Fica na aba "escalas" da planilha.',
    '/painel/postos': 'Os postos do catálogo, com nome, horário e posição. As alterações vão para a aba "postos" da planilha.',
    '/painel/terminal': 'Os terminais de presença (ESP32): quais estão ligados e os últimos registros que mandaram.',
    '/painel/sistema': 'A ligação do site com a planilha do Google, com o terminal e com o boletim de balneabilidade do IMA.',
    '/painel/meu': 'O seu dia de hoje e os seus últimos registros.',
    '/painel/minha-escala': 'Os dias em que você está escalado.',
    '/painel/meus-registros': 'Todas as vezes que a sua presença foi registrada.',
    '/painel/minhas-revisoes': 'Se algum registro seu está errado, peça a revisão aqui e acompanhe a resposta.',
  };
  const PERFIL = { admin: 'Administração', supervisor: 'Supervisão', guarda_vidas: 'Guarda-vidas' };

  // Nomes amigáveis dos códigos usados pelo sistema.
  const NOMES = {
    tipo: { entrada: 'Entrada', saida: 'Saída', anulacao: 'Anulação' },
    origem: { terminal: 'Terminal', correcao: 'Correção', planilha: 'Digitado na planilha' },
    situacaoRegistro: { valido: 'Válido', corrigido: 'Corrigido', anulacao: 'Anulação' },
    situacaoPessoa: { presentes: 'No posto', transito: 'Em outro posto', pendentes: 'Pendente', aguardando: 'Aguardando abertura', sairam: 'Saiu' },
    revisao: { aberto: 'Aguardando análise', aceito: 'Aceito', recusado: 'Recusado' },
    perfil: PERFIL,
  };
  const TOM = {
    valido: 'ok', aceito: 'ok', presentes: 'ok', completo: 'ok', ativo: 'ok',
    aguardando: 'neutro', transito: 'atencao', reduzido: 'atencao', aberto: 'atencao',
    recusado: 'perigo', pendentes: 'perigo', sem_efetivo: 'perigo', anulacao: 'neutro',
    corrigido: 'neutro', sairam: 'neutro', sem_atualizacao: 'neutro', fechado: 'neutro', inativo: 'neutro',
  };

  const app = document.getElementById('app');
  const caixaMsg = document.getElementById('mensagens');

  const P = {
    app, NOMES, api, esc,
    nome: (grupo, chave) => NOMES[grupo]?.[chave] || chave || '',
    selo: (texto, tom = 'neutro') => `<span class="etiqueta etiqueta-${tom}">${esc(texto)}</span>`,
    seloDe: (grupo, chave) => P.selo(P.nome(grupo, chave), TOM[chave] || 'neutro'),
    tom: (chave) => TOM[chave] || 'neutro',
    data: (iso) => (iso ? iso.split('-').reverse().join('/') : ''),
    diaSemana: (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', ''),
    somaDias: (iso, n) => new Date(new Date(iso + 'T12:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10),

    // Mensagem de sucesso ou erro no topo da tela; some sozinha depois de alguns segundos.
    mensagem(tipo, texto) {
      const el = document.createElement('p');
      el.className = `mensagem mensagem-${tipo}`;
      el.textContent = texto;
      caixaMsg.prepend(el);
      setTimeout(() => el.remove(), tipo === 'erro' ? 9000 : 5000);
    },

    estado: (tipo, texto) => `<p class="estado estado-${tipo}">${esc(texto)}</p>`,

    // Tabela a partir de colunas { titulo, html(linha), classe }.
    tabela(colunas, linhas, vazio = 'Nada encontrado com esses filtros.') {
      if (!linhas.length) return P.estado('vazio', vazio);
      return `<div class="tabela-rolagem"><table class="tabela">
        <thead><tr>${colunas.map((c) => `<th scope="col" class="${c.classe || ''}">${esc(c.titulo)}</th>`).join('')}</tr></thead>
        <tbody>${linhas.map((l) => `<tr>${colunas.map((c) => `<td class="${c.classe || ''}" data-titulo="${esc(c.titulo)}">${c.html(l)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>`;
    },

    // Lê os campos de um formulário como objeto.
    valores(form) {
      const v = {};
      for (const el of form.elements) {
        if (!el.name) continue;
        if (el.type === 'checkbox') v[el.name] = el.checked;
        else if (el.type === 'radio') { if (el.checked) v[el.name] = el.value; }
        else v[el.name] = el.value.trim();
      }
      return v;
    },

    // Janela com formulário. aoEnviar(valores, form) devolve a mensagem de sucesso; um erro mantém a janela aberta.
    dialogo({ titulo, corpo, botao = 'Salvar', aoEnviar, largo = false, aoAbrir }) {
      const d = document.createElement('dialog');
      d.className = 'janela' + (largo ? ' janela-larga' : '');
      d.innerHTML = `<form method="dialog" novalidate>
        <div class="janela-topo"><h2>${esc(titulo)}</h2><button type="button" class="janela-fechar" aria-label="Fechar">×</button></div>
        <div class="janela-corpo">${corpo}<p class="janela-erro" role="alert"></p></div>
        ${aoEnviar ? `<div class="janela-acoes"><button type="button" class="botao botao-secundario" data-cancelar>Cancelar</button><button type="submit" class="botao">${esc(botao)}</button></div>` : ''}
      </form>`;
      document.body.appendChild(d);
      const form = d.querySelector('form');
      const fechar = () => { d.close(); d.remove(); };
      d.querySelector('.janela-fechar').onclick = fechar;
      d.querySelector('[data-cancelar]')?.addEventListener('click', fechar);
      d.addEventListener('cancel', (e) => { e.preventDefault(); fechar(); });
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        if (!aoEnviar) return fechar();
        const erro = d.querySelector('.janela-erro');
        const enviar = form.querySelector('button[type=submit]');
        erro.textContent = '';
        enviar.disabled = true; const rotulo = enviar.textContent; enviar.textContent = 'Salvando...';
        try {
          const msg = await aoEnviar(P.valores(form), form);
          fechar();
          if (msg) P.mensagem('sucesso', msg);
        } catch (e) {
          erro.textContent = e.message;
          enviar.disabled = false; enviar.textContent = rotulo;
        }
      });
      d.showModal();
      aoAbrir?.(form, d);
      return d;
    },

    // Opções dos filtros (regiões, praias, postos e guarda-vidas do escopo do usuário).
    _opcoes: null,
    opcoes: () => (P._opcoes ||= api('/api/painel/opcoes')),
    opcoesPostos(postos, selecionado = '', { vazio = 'Todos os postos' } = {}) {
      const grupos = {};
      for (const p of postos) (grupos[p.praia] ||= []).push(p);
      return `<option value="">${esc(vazio)}</option>` + Object.entries(grupos).map(([praia, ps]) => `<optgroup label="${esc(praia)}">${ps.map((p) =>
        `<option value="${esc(p.codigo)}" ${p.codigo === selecionado ? 'selected' : ''}>${esc(praia)}, ${esc(p.nome)}${p.numero ? ` (nº ${p.numero})` : ''}</option>`).join('')}</optgroup>`).join('');
    },
    opcoesPessoas(pessoas, selecionado = '', { vazio = 'Todas as pessoas' } = {}) {
      return `<option value="">${esc(vazio)}</option>` + pessoas.map((g) => `<option value="${esc(g.usuario)}" ${g.usuario === selecionado ? 'selected' : ''}>${esc(g.nome)} (${esc(g.usuario)})${g.ativo === false ? ', inativo' : ''}</option>`).join('');
    },
    hoje: () => P.usuario?.relogio?.data,

    // Liga um formulário de filtros: qualquer mudança chama aoMudar(valores).
    filtros(form, aoMudar) {
      let espera;
      form.addEventListener('input', (e) => { clearTimeout(espera); espera = setTimeout(() => aoMudar(P.valores(form)), e.target.type === 'search' || e.target.type === 'text' ? 350 : 0); });
      form.addEventListener('submit', (e) => { e.preventDefault(); aoMudar(P.valores(form)); });
      return () => P.valores(form);
    },

    // Monta a query string ignorando filtros vazios.
    qs: (obj) => { const s = new URLSearchParams(Object.entries(obj).filter(([, v]) => v !== '' && v != null && v !== false)).toString(); return s ? '?' + s : ''; },

    usuario: null,
    iniciar: null,
  };

  const pronto = api('/api/auth/eu');
  P.iniciar = (fn) => pronto.then(async (u) => {
    try { await fn(u); } catch (e) { app.innerHTML = P.estado('erro', e.message); }
  });

  const texto = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
  pronto.then((u) => {
    P.usuario = u;
    texto('painel-nome', u.nome);
    texto('painel-perfil', `${PERFIL[u.perfil]}, usuário ${u.usuario}`);
    texto('painel-relogio', `${u.demonstracao ? 'Modo de teste, ' : ''}${u.relogio.hhmm}`);
    const atual = location.pathname;
    if (AJUDA[atual] && document.getElementById('painel-ajuda')) texto('painel-ajuda', AJUDA[atual]);
    document.getElementById('painel-nav').innerHTML = MENU[u.perfil].map(([grupo, itens]) => `<div class="app-menu-grupo">
      ${grupo ? `<p>${esc(grupo)}</p>` : ''}
      ${itens.map(([href, rotulo]) => `<a href="${href}" ${href === atual ? 'aria-current="page"' : ''}>${esc(rotulo)}</a>`).join('')}
    </div>`).join('');
  }).catch(() => { location.href = '/entrar'; });

  // No celular, o menu lateral vira uma lista que abre com o botão "Menu".
  const botaoMenu = document.querySelector('.app-menu-botao');
  const menu = document.getElementById('app-menu');
  botaoMenu?.addEventListener('click', () => {
    const aberto = menu.classList.toggle('aberto');
    botaoMenu.setAttribute('aria-expanded', String(aberto));
    botaoMenu.textContent = aberto ? 'Fechar' : 'Menu';
  });

  document.getElementById('sair').addEventListener('click', async () => {
    try { await api('/api/auth/sair', { method: 'POST' }); } finally { location.href = '/'; }
  });

  window.P = P;
})();
