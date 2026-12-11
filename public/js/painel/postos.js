// Postos (administração): nome, horário e posição. O catálogo do site é a base; o que for alterado
// aqui vai para a aba "postos" da planilha e passa a valer por cima do catálogo.
P.iniciar(async () => {
  const { api, esc, tabela, selo } = P;
  let dados = null;

  P.app.innerHTML = `
    <form class="barra-filtros" id="filtros">
      <label>Buscar<input type="search" name="busca" placeholder="Praia, posto ou número"></label>
      <span class="empurra"></span>
      <a class="botao botao-secundario" href="/painel/posicoes">Ajustar posições no mapa</a>
      <a class="botao botao-secundario" href="/api/admin/postos.csv" download>Baixar postos.csv</a>
    </form>
    <div id="lista">${P.estado('carregando', 'Carregando postos...')}</div>`;
  const filtros = P.filtros(document.getElementById('filtros'), () => desenhar());

  function desenhar() {
    const t = filtros().busca.toLowerCase();
    const lista = dados.postos.filter((p) => !t || `${p.praia} ${p.nome} ${p.numero}`.toLowerCase().includes(t));
    document.getElementById('lista').innerHTML = `<section class="bloco"><h2>Postos <small>${lista.length}</small></h2>
      ${tabela([
        { titulo: 'Nº', html: (p) => `<strong>${esc(String(p.numero ?? ''))}</strong>` },
        { titulo: 'Posto', html: (p) => `${esc(p.praia)}, ${esc(p.nome)}${p.tipo === 'avancado' ? ' <small>avançado</small>' : ''}${p.sazonal ? ' <small>só na temporada</small>' : ''}` },
        { titulo: 'Região', html: (p) => esc(p.regiao) },
        { titulo: 'Horário', html: (p) => `${p.hora_inicio} às ${p.hora_fim}` },
        { titulo: 'Posição', html: (p) => selo(p.conferido ? 'Conferida' : 'Aproximada', p.conferido ? 'ok' : 'neutro') },
        { titulo: 'Na planilha', html: (p) => (p.na_planilha ? 'Sim' : '<small>Só no catálogo</small>') },
        { titulo: 'Ações', classe: 'acoes', html: (p) => `<button class="botao-pequeno" data-editar="${esc(p.codigo)}">Editar</button>` },
      ], lista)}
    </section>`;
  }

  P.app.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-editar]'); if (!b) return;
    const p = dados.postos.find((x) => x.codigo === b.dataset.editar);
    P.dialogo({
      titulo: `Editar posto nº ${p.numero}`, botao: 'Gravar na planilha',
      corpo: `<p>${esc(p.praia)} (${esc(p.regiao)})</p>
        <div class="campos">
          <label class="inteiro">Nome do posto<input name="nome" value="${esc(p.nome)}" maxlength="60" required></label>
          <label>Abre às<input type="time" name="hora_inicio" value="${p.hora_inicio}" required></label>
          <label>Fecha às<input type="time" name="hora_fim" value="${p.hora_fim}" required></label>
        </div>
        <p class="bloco-nota">A posição no mapa se ajusta em "Ajustar posições no mapa".</p>`,
      aoEnviar: async (v) => { const r = await api('/api/admin/postos/' + encodeURIComponent(p.codigo), { method: 'PUT', body: v }); await carregar(); return r.mensagem; },
    });
  });

  async function carregar() {
    try { dados = await api('/api/admin/postos'); desenhar(); }
    catch (e) { document.getElementById('lista').innerHTML = P.estado('erro', e.message); }
  }
  await carregar();
});
