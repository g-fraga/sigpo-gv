// Registros de entrada e saída, registro lançado pela supervisão e correção (administração e supervisão).
// Nada é apagado: corrigir ou anular grava uma linha nova na planilha, com justificativa e autor.
P.iniciar(async (u) => {
  const { api, esc, tabela, selo, seloDe, nome } = P;
  const op = await P.opcoes();
  const hoje = u.relogio.data;
  const inicial = new URLSearchParams(location.search);

  P.app.innerHTML = `
    <form class="barra-filtros" id="filtros">
      <label>De<input type="date" name="de" value="${hoje}" max="${hoje}"></label>
      <label>Até<input type="date" name="ate" value="${hoje}" max="${hoje}"></label>
      <label>Posto<select name="posto">${P.opcoesPostos(op.postos, inicial.get('posto') || '')}</select></label>
      <label>Pessoa<select name="usuario">${P.opcoesPessoas(op.guarda_vidas, inicial.get('usuario') || '')}</select></label>
      <label>Origem<select name="origem"><option value="">Todas</option>${Object.entries(P.NOMES.origem).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
      <span class="empurra"></span>
      <button class="botao" type="button" id="manual">Lançar registro</button>
    </form>
    <div id="resultado">${P.estado('carregando', 'Carregando registros...')}</div>`;

  const filtros = P.filtros(document.getElementById('filtros'), () => carregar());
  let dados = null;

  function desenhar() {
    const d = dados;
    document.getElementById('resultado').innerHTML = `
      <p class="aviso aviso-info">Uma ausência de registro não é falta: confirme com o posto antes de qualquer providência.</p>
      <section class="bloco"><h2>Registros <small>${d.registros.length}</small></h2>
        ${tabela([
          { titulo: 'Data e hora', html: (r) => `${P.data(r.data)} <strong>${r.hora}</strong>` },
          { titulo: 'Pessoa', html: (r) => `<strong>${esc(r.usuario)}</strong> ${esc(r.nome)}` },
          { titulo: 'Posto', html: (r) => esc(r.posto_nome) },
          { titulo: 'Tipo', html: (r) => esc(nome('tipo', r.tipo)) },
          { titulo: 'Origem', html: (r) => `${esc(nome('origem', r.origem))}${r.autor ? `<small>por ${esc(r.autor)}</small>` : ''}` },
          { titulo: 'Situação', html: (r) => `${seloDe('situacaoRegistro', r.situacao)}${r.corrige ? ` ${selo('Corrige ' + r.corrige, 'info')}` : ''}${r.justificativa ? `<small>${esc(r.justificativa)}</small>` : ''}` },
          { titulo: 'Ações', classe: 'acoes', html: (r) => (r.situacao === 'valido' ? `<button class="botao-pequeno" data-corrigir="${esc(r.id)}">Corrigir</button>` : '') },
        ], d.registros, 'Nenhum registro com esses filtros.')}
      </section>`;
  }

  // Lançamento pela supervisão: terminal com defeito, posto sem terminal, senha esquecida.
  document.getElementById('manual').addEventListener('click', () => P.dialogo({
    titulo: 'Lançar registro', botao: 'Gravar na planilha',
    corpo: `<p class="bloco-nota">Use quando não foi possível registrar no terminal. A linha fica na planilha como "correção", com o seu usuário e a justificativa.</p>
      <div class="campos">
        <label class="inteiro">Posto<select name="posto" required>${P.opcoesPostos(op.postos, '', { vazio: 'Escolha o posto' })}</select></label>
        <label class="inteiro">Guarda-vidas<select name="usuario" required>${P.opcoesPessoas(op.guarda_vidas.filter((g) => g.ativo), '', { vazio: 'Escolha' })}</select></label>
        <label>Tipo<select name="tipo"><option value="entrada">Entrada</option><option value="saida">Saída</option></select></label>
        <label>Data<input type="date" name="data" value="${hoje}" max="${hoje}" min="${P.somaDias(hoje, -30)}" required></label>
        <label>Horário<input type="time" name="hora" required value="${u.relogio.hhmm}"></label>
        <label class="inteiro">Justificativa<textarea name="justificativa" required minlength="10" placeholder="Ex.: terminal sem energia; chegada confirmada pelo rádio"></textarea></label>
      </div>`,
    aoEnviar: async (v) => {
      if (!v.posto || !v.usuario) throw new Error('Escolha o posto e o guarda-vidas.');
      const r = await api('/api/painel/registros/manual', { method: 'POST', body: v }); await carregar(); return r.mensagem;
    },
  }));

  P.app.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-corrigir]'); if (!b) return;
    const r = dados.registros.find((x) => x.id === b.dataset.corrigir);
    P.dialogo({
      titulo: `Corrigir registro ${r.id}`, botao: 'Gravar correção',
      corpo: `<p>${esc(r.usuario)} ${esc(r.nome)}: ${esc(nome('tipo', r.tipo))} às ${r.hora} de ${P.data(r.data)}, ${esc(r.posto_nome)}.</p>
        <p class="aviso aviso-info">O registro original continua na planilha. A correção entra como uma linha nova que aponta para ele.</p>
        <div class="campos">
          <label class="inteiro">O que fazer<select name="acao"><option value="corrigir">Corrigir horário, tipo ou posto</option><option value="anular">Anular (o registro não deveria existir)</option></select></label>
          <label>Tipo correto<select name="tipo"><option value="entrada" ${r.tipo === 'entrada' ? 'selected' : ''}>Entrada</option><option value="saida" ${r.tipo === 'saida' ? 'selected' : ''}>Saída</option></select></label>
          <label>Horário correto<input type="time" name="hora" value="${r.hora}"></label>
          <label class="inteiro">Posto correto<select name="posto">${P.opcoesPostos(op.postos, r.posto, { vazio: 'Manter o posto' })}</select></label>
          <label class="inteiro">Justificativa<textarea name="justificativa" required minlength="10"></textarea></label>
        </div>`,
      aoEnviar: async (v) => { const x = await api(`/api/painel/registros/${encodeURIComponent(r.id)}/correcao`, { method: 'POST', body: v }); await carregar(); return x.mensagem; },
    });
  });

  async function carregar() {
    try { dados = await api('/api/painel/registros' + P.qs(filtros())); desenhar(); }
    catch (e) { document.getElementById('resultado').innerHTML = P.estado('erro', e.message); }
  }
  await carregar();
});
