// Guarda-vidas: página inicial com os próprios dados.
P.iniciar(async () => {
  const { api, esc, selo, seloDe, nome } = P;
  const d = await api('/api/gv/inicio');
  const e = d.eu; const h = d.hoje;
  P.app.innerHTML = `
    <div class="grade-painel">
      <div>
        <section class="bloco gv-hoje">
          <h2>Hoje, ${P.data(d.relogio.data)}</h2>
          ${h ? `<p class="gv-hoje-posto">${esc(h.posto)}</p>
            <dl class="detalhe-lista">
              <dt>Região</dt><dd>${esc(h.regiao)}</dd>
              <dt>Horário do posto</dt><dd>${h.hora_inicio} às ${h.hora_fim}</dd>
              <dt>Situação agora</dt><dd>${d.presenca ? `${seloDe('situacaoPessoa', d.presenca.situacao)} <small>${d.presenca.desde ? 'desde ' + d.presenca.desde : ''}</small>` : '–'}</dd>
            </dl>
            ${d.presenca?.situacao === 'pendentes' ? '<p class="aviso">Sua entrada de hoje ainda não chegou ao sistema. Se você já digitou a senha no terminal, avise a supervisão ou peça revisão.</p>' : ''}`
          : P.estado('vazio', 'Você não está na escala de hoje.')}
          <a class="link-mais" href="/painel/minha-escala">Ver minha escala</a>
        </section>
        <section class="bloco"><h2>Registros recentes</h2>
          ${d.recentes.length ? `<ul class="lista-simples">${d.recentes.map((r) => `<li><span class="hora">${r.hora}</span><span><strong>${esc(nome('tipo', r.tipo))}</strong>
            ${r.situacao !== 'valido' ? selo(nome('situacaoRegistro', r.situacao), 'neutro') : ''}
            <small>${P.data(r.data)}, ${esc(r.posto)}${r.origem !== 'terminal' ? ' (' + esc(nome('origem', r.origem)) + ')' : ''}</small></span></li>`).join('')}</ul>`
            : P.estado('vazio', 'Nenhum registro ainda.')}
          <a class="link-mais" href="/painel/meus-registros">Ver todos os meus registros</a>
        </section>
      </div>
      <aside>
        <section class="bloco"><h2>Meus dados</h2>
          <dl class="detalhe-lista">
            <dt>Nome</dt><dd>${esc(e.nome)}</dd>
            <dt>Usuário</dt><dd>${esc(e.usuario)} <small>(o mesmo do teclado do terminal)</small></dd>
            <dt>Posto de lotação</dt><dd>${e.posto ? esc(e.posto) : 'Sem lotação'}</dd>
          </dl>
          <p class="bloco-nota">Esqueceu a senha? Peça à administração para redefinir.</p>
        </section>
        <section class="bloco"><h2>Avisos <small>${d.avisos.length}</small></h2>
          ${d.avisos.length ? `<ul class="lista-alertas">${d.avisos.map((a) => `<li>${a.link ? `<a href="${a.link}">${esc(a.texto)}</a>` : esc(a.texto)}</li>`).join('')}</ul>` : P.estado('vazio', 'Nenhum aviso.')}
        </section>
      </aside>
    </div>`;
});
