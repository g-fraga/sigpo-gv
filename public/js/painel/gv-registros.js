// Guarda-vidas: todos os próprios registros, com filtro de período.
P.iniciar(async (u) => {
  const { api, esc, tabela, seloDe, selo, nome } = P;
  const hoje = u.relogio.data;
  P.app.innerHTML = `
    <form class="barra-filtros" id="filtros">
      <label>De<input type="date" name="de" value="${P.somaDias(hoje, -6)}" max="${hoje}"></label>
      <label>Até<input type="date" name="ate" value="${hoje}" max="${hoje}"></label>
      <span class="empurra"></span>
      <a class="botao botao-secundario" href="/painel/minhas-revisoes">Pedir revisão</a>
    </form>
    <div id="lista">${P.estado('carregando', 'Carregando registros...')}</div>`;
  const filtros = P.filtros(document.getElementById('filtros'), () => carregar());

  async function carregar() {
    try {
      const d = await api('/api/gv/registros' + P.qs(filtros()));
      document.getElementById('lista').innerHTML = `<section class="bloco"><h2>Meus registros <small>${d.registros.length}</small></h2>
        ${tabela([
          { titulo: 'Data e hora', html: (r) => `${P.data(r.data)} <strong>${r.hora}</strong>` },
          { titulo: 'Tipo', html: (r) => esc(nome('tipo', r.tipo)) },
          { titulo: 'Posto', html: (r) => esc(r.posto) },
          { titulo: 'Origem', html: (r) => esc(nome('origem', r.origem)) },
          { titulo: 'Situação', html: (r) => `${seloDe('situacaoRegistro', r.situacao)}${r.em_revisao ? ` ${selo('Em revisão', 'atencao')}` : ''}${r.justificativa ? `<small>${esc(r.justificativa)}</small>` : ''}` },
        ], d.registros, 'Nenhum registro neste período.')}
      </section>`;
    } catch (e) { document.getElementById('lista').innerHTML = P.estado('erro', e.message); }
  }
  await carregar();
});
