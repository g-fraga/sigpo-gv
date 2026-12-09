// Alertas do momento (administração e supervisão). São calculados a partir da planilha a cada minuto:
// nada é gravado aqui. Ausência de registro não é falta: confirme com o posto antes de qualquer providência.
P.iniciar(async () => {
  const { api, esc } = P;
  const op = await P.opcoes();

  P.app.innerHTML = `
    <form class="barra-filtros" id="filtros">
      <label>Região<select name="regiao"><option value="">Toda a cidade</option>${op.regioes.map((r) => `<option value="${r.id}">${esc(r.nome)}</option>`).join('')}</select></label>
    </form>
    <div id="lista">${P.estado('carregando', 'Carregando alertas...')}</div>`;

  const filtros = P.filtros(document.getElementById('filtros'), () => carregar());
  const ACAO = {
    pendente: (a) => `<a class="botao-pequeno" href="/painel/registros${P.qs({ posto: a.posto })}">Ver registros do posto</a>`,
    sem_sinal: () => '<a class="botao-pequeno" href="/painel/terminal">Ver terminais</a>',
    abaixo: (a) => `<a class="botao-pequeno" href="/painel/escalas">Ver escala</a> <a class="botao-pequeno" href="/painel/registros${P.qs({ posto: a.posto })}">Registros</a>`,
    revisao: () => '<a class="botao-pequeno" href="/painel/revisoes">Responder pedidos</a>',
    planilha: () => '',
  };

  async function carregar() {
    const caixa = document.getElementById('lista');
    try {
      const d = await api('/api/painel/alertas' + P.qs(filtros()));
      caixa.innerHTML = `<section class="bloco"><h2>Agora, às ${d.relogio.hhmm} <small>${d.alertas.length}</small></h2>
        ${d.alertas.length ? `<ul class="lista-avisos">${d.alertas.map((a) => `<li class="aviso-item aviso-${a.tom === 'perigo' ? 'perigo' : a.tom === 'info' ? 'info' : 'atencao'}">
          <p class="aviso-titulo">${esc(a.titulo)}</p>
          <p class="aviso-detalhe">${esc(a.detalhe || '')}</p>
          <p>${(ACAO[a.tipo] || (() => ''))(a)}</p>
        </li>`).join('')}</ul>` : P.estado('vazio', 'Nenhum alerta agora.')}
      </section>`;
    } catch (e) { caixa.innerHTML = P.estado('erro', e.message); }
  }
  await carregar();
  setInterval(carregar, 60_000);
});
