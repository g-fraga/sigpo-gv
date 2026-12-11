// Escalas (administração e supervisão): quem trabalha em cada posto no dia e quantas pessoas o posto precisa.
// Cada posto/dia vira linhas na aba "escalas" da planilha (uma por pessoa, com o previsto do posto).
P.iniciar(async (u) => {
  const { api, esc, tabela } = P;
  const op = await P.opcoes();
  const hoje = u.relogio.data;

  P.app.innerHTML = `
    <form class="barra-filtros" id="filtros">
      <label>Dia<input type="date" name="data" value="${hoje}" min="${P.somaDias(hoje, -7)}"></label>
      <label>Região<select name="regiao"><option value="">Toda a cidade</option>${op.regioes.map((r) => `<option value="${r.id}">${esc(r.nome)}</option>`).join('')}</select></label>
      <label class="filtro-check"><input type="checkbox" name="so_com_escala"> Só postos com escala</label>
      <span class="empurra"></span>
      <button class="botao botao-secundario" type="button" id="gerar">Gerar pela lotação</button>
    </form>
    <div id="lista">${P.estado('carregando', 'Carregando escalas...')}</div>`;

  const filtros = P.filtros(document.getElementById('filtros'), () => carregar());
  let dados = null;

  function desenhar() {
    const lista = filtros().so_com_escala ? dados.postos.filter((p) => p.usuarios.length || p.previsto) : dados.postos;
    document.getElementById('lista').innerHTML = `<section class="bloco"><h2>${P.diaSemana(dados.data)}, ${P.data(dados.data)}</h2>
      <p class="bloco-nota">"Gerar pela lotação" preenche os postos sem escala com os guarda-vidas lotados neles (posto padrão). Sem nomes, informe só o previsto.</p>
      ${tabela([
        { titulo: 'Posto', html: (p) => `<strong>${esc(p.praia)}</strong>, ${esc(p.nome)} <small>nº ${esc(String(p.numero ?? ''))}, ${p.hora_inicio} às ${p.hora_fim}</small>` },
        { titulo: 'Previsto', classe: 'num', html: (p) => (p.previsto ?? '–') },
        { titulo: 'Escalados', html: (p) => (p.usuarios.length ? p.usuarios.map((x) => `${esc(x.nome)} <small>${esc(x.usuario)}${x.ativo ? '' : ', inativo'}</small>`).join('<br>') : '<small>ninguém</small>') },
        { titulo: 'Lotados no posto', classe: 'num', html: (p) => p.lotacao.length },
        { titulo: 'Ações', classe: 'acoes', html: (p) => `<button class="botao-pequeno" data-editar="${esc(p.codigo)}">Editar</button>` },
      ], lista, 'Nenhum posto com esses filtros.')}
    </section>`;
  }

  P.app.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-editar]'); if (!b) return;
    const p = dados.postos.find((x) => x.codigo === b.dataset.editar);
    const marcados = new Set(p.usuarios.map((x) => x.usuario));
    const pessoas = [...dados.guarda_vidas].sort((a, c) => (c.posto_padrao === p.codigo) - (a.posto_padrao === p.codigo) || a.nome.localeCompare(c.nome));
    P.dialogo({
      titulo: `Escala de ${p.praia}, ${p.nome}`, botao: 'Gravar na planilha', largo: true,
      corpo: `<p>${P.diaSemana(dados.data)}, ${P.data(dados.data)}. Os lotados neste posto aparecem primeiro.</p>
        <div class="campos">
          <label>Previsto (pessoas)<input type="number" name="previsto" min="0" max="30" value="${p.previsto ?? ''}" placeholder="quantos escalados"></label>
          <fieldset class="inteiro marcar-lista"><legend>Guarda-vidas escalados</legend>
            ${pessoas.map((g) => `<label class="marcar"><input type="checkbox" name="u_${esc(g.usuario)}" ${marcados.has(g.usuario) ? 'checked' : ''}> ${esc(g.nome)} <small>${esc(g.usuario)}${g.posto_padrao === p.codigo ? ', lotado aqui' : ''}</small></label>`).join('') || '<p>Nenhum guarda-vidas ativo cadastrado.</p>'}
          </fieldset>
        </div>`,
      aoEnviar: async (v) => {
        const usuarios = Object.entries(v).filter(([k, sim]) => k.startsWith('u_') && sim).map(([k]) => k.slice(2));
        const r = await api('/api/painel/escalas', { method: 'PUT', body: { data: dados.data, posto: p.codigo, usuarios, previsto: v.previsto } });
        await carregar(); return r.mensagem;
      },
    });
  });

  document.getElementById('gerar').addEventListener('click', () => P.dialogo({
    titulo: 'Gerar escala pela lotação', botao: 'Gerar',
    corpo: `<p>Para ${P.data(filtros().data)}, cada posto sem escala recebe os guarda-vidas ativos lotados nele. Postos que já têm escala não mudam.</p>`,
    aoEnviar: async () => { const r = await api('/api/painel/escalas/gerar', { method: 'POST', body: { data: filtros().data } }); await carregar(); return r.mensagem; },
  }));

  async function carregar() {
    try { dados = await api('/api/painel/escalas' + P.qs({ data: filtros().data, regiao: filtros().regiao })); desenhar(); }
    catch (e) { document.getElementById('lista').innerHTML = P.estado('erro', e.message); }
  }
  await carregar();
});
