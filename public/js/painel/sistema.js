// Planilha e integrações (administração): situação da planilha do Google, do terminal e do boletim do IMA.
P.iniciar(async () => {
  const { api, esc, selo } = P;
  const quando = (ts) => (ts ? `${P.data(String(ts).slice(0, 10))} às ${String(ts).slice(11, 16)}` : '–');

  async function carregar() {
    try {
      const d = await api('/api/admin/sistema');
      const pl = d.planilha; const ima = d.balneabilidade;
      P.app.innerHTML = `
        <section class="bloco"><h2>Planilha do Google ${selo(pl.modo === 'planilha' ? (pl.erro ? 'Com erro' : 'Conectada') : 'Não configurada', pl.modo === 'planilha' && !pl.erro ? 'ok' : 'atencao')}</h2>
          ${pl.modo === 'planilha' ? '' : '<p class="aviso aviso-atencao">O site está usando a memória do servidor: tudo o que for gravado some quando ele reiniciar. Configure PLANILHA_ID e GOOGLE_CREDENCIAIS no Render (docs/configuracao.md).</p>'}
          <dl class="detalhe-lista">
            <dt>Onde estão os dados</dt><dd>${esc(pl.descricao)}</dd>
            ${pl.email_conta_servico ? `<dt>Conta de serviço</dt><dd><code>${esc(pl.email_conta_servico)}</code><br><small>A planilha precisa estar compartilhada com este e-mail, como Editor.</small></dd>` : ''}
            <dt>Última leitura</dt><dd>${quando(pl.lido_em)} <small>(o site relê a cada ${pl.cache_segundos} segundos)</small></dd>
            ${pl.erro ? `<dt>Erro</dt><dd>${esc(pl.erro)}</dd>` : ''}
            ${pl.avisos.length ? `<dt>Avisos</dt><dd>${pl.avisos.map(esc).join('<br>')}</dd>` : ''}
          </dl>
        </section>
        <section class="bloco"><h2>Terminal de presença ${selo(d.terminal.chave_configurada ? 'Chave configurada' : 'Sem chave', d.terminal.chave_configurada ? 'ok' : 'atencao')}</h2>
          <p>O ESP32 envia usuário e senha para <code>/api/terminal/registrar</code> com a chave <code>TERMINAL_CHAVE</code>, a mesma do <code>config.h</code>. Veja a situação de cada aparelho em <a href="/painel/terminal">Terminais</a>.</p>
        </section>
        <section class="bloco"><h2>Balneabilidade (IMA) ${selo(ima.pontos ? (ima.erro ? 'Última busca falhou' : 'Em dia') : 'Sem boletim', ima.pontos && !ima.erro ? 'ok' : 'atencao')}</h2>
          <dl class="detalhe-lista">
            <dt>Pontos no boletim</dt><dd>${ima.pontos}</dd>
            <dt>Coleta mais recente</dt><dd>${ima.coleta_mais_recente ? P.data(ima.coleta_mais_recente) : '–'}</dd>
            <dt>Boletim buscado em</dt><dd>${quando(ima.buscado_em)}</dd>
            <dt>Última tentativa</dt><dd>${quando(ima.ultima_tentativa)}</dd>
            ${ima.erro ? `<dt>Erro</dt><dd>${esc(ima.erro)}<br><small>O site continua mostrando o último boletim válido.</small></dd>` : ''}
            <dt>Agendador externo</dt><dd>${ima.agendador_externo ? 'IMA_SINC_CHAVE configurada' : 'Não configurado (o site busca sozinho a cada 6 horas enquanto está no ar)'}</dd>
          </dl>
          <button class="botao" type="button" id="buscar-ima" ${ima.sincronizando ? 'disabled' : ''}>Buscar o boletim agora</button>
        </section>`;
      document.getElementById('buscar-ima').addEventListener('click', async (ev) => {
        ev.target.disabled = true; ev.target.textContent = 'Buscando...';
        try { const r = await api('/api/admin/balneabilidade/sincronizar', { method: 'POST' }); P.mensagem('sucesso', r.mensagem); }
        catch (e) { P.mensagem('erro', e.message); }
        await carregar();
      });
    } catch (e) { P.app.innerHTML = P.estado('erro', e.message); }
  }
  await carregar();
});
