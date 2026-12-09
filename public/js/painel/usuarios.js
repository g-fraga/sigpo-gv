// Pessoas e acessos (administração): a aba "usuarios" da planilha.
// Guarda-vidas usam o mesmo usuário e senha no site e no teclado do terminal (só números).
// A senha vira hash bcrypt no servidor antes de ir para a planilha; a senha em texto não é gravada.
P.iniciar(async (u) => {
  const { api, esc, tabela, selo, nome } = P;
  const op = await P.opcoes();
  let dados = null;

  P.app.innerHTML = `
    <form class="barra-filtros" id="filtros">
      <label>Perfil<select name="perfil"><option value="">Todos</option><option value="guarda_vidas">Guarda-vidas</option><option value="supervisor">Supervisão</option><option value="admin">Administração</option></select></label>
      <label>Situação<select name="situacao"><option value="">Todas</option><option value="ativo">Ativos</option><option value="inativo">Inativos</option></select></label>
      <label>Buscar<input type="search" name="busca" placeholder="Nome ou usuário"></label>
      <span class="empurra"></span>
      <button class="botao" type="button" id="novo">Novo acesso</button>
    </form>
    <div id="lista">${P.estado('carregando', 'Carregando pessoas...')}</div>`;
  const filtros = P.filtros(document.getElementById('filtros'), () => carregar());

  const REGRAS = `<ul class="bloco-nota">
      <li>Guarda-vidas: usuário de 4 a 8 números e senha de 6 a 8 números (é o que ele digita no teclado do terminal).</li>
      <li>Supervisão e administração: senha com pelo menos 8 caracteres.</li>
      <li>Passe a senha pessoalmente. Ela não fica guardada em lugar nenhum: nem você vai conseguir ver depois.</li>
    </ul>`;
  const campoPerfil = (atual) => `<label>Perfil<select name="perfil">${['guarda_vidas', 'supervisor', 'admin'].map((p) => `<option value="${p}" ${p === atual ? 'selected' : ''}>${esc(nome('perfil', p))}</option>`).join('')}</select></label>`;
  const campoPosto = (atual) => `<label class="inteiro">Posto de lotação<select name="posto_padrao">${P.opcoesPostos(op.postos, atual || '', { vazio: 'Sem lotação (supervisão e administração)' })}</select></label>`;

  function desenhar() {
    document.getElementById('lista').innerHTML = `
      ${dados.avisos.length ? `<p class="aviso aviso-atencao">${dados.avisos.map(esc).join('<br>')}</p>` : ''}
      <section class="bloco"><h2>Pessoas <small>${dados.usuarios.length}</small></h2>
      ${tabela([
        { titulo: 'Usuário', html: (x) => `<strong>${esc(x.usuario)}</strong>` },
        { titulo: 'Nome', html: (x) => esc(x.nome) },
        { titulo: 'Perfil', html: (x) => (x.perfil_valido ? esc(nome('perfil', x.perfil)) : selo('Perfil inválido na planilha', 'perigo')) },
        { titulo: 'Lotação', html: (x) => esc(x.posto_nome || '–') },
        { titulo: 'Situação', html: (x) => `${selo(x.ativo ? 'Ativo' : 'Inativo', x.ativo ? 'ok' : 'neutro')}${x.senha_definida ? '' : ` ${selo('Sem senha', 'atencao')}`}` },
        { titulo: 'Ações', classe: 'acoes', html: (x) => `<button class="botao-pequeno" data-editar="${esc(x.usuario)}">Editar</button>
            <button class="botao-pequeno" data-senha="${esc(x.usuario)}">Nova senha</button>
            ${x.usuario === u.usuario ? '' : `<button class="botao-pequeno ${x.ativo ? 'perigo' : ''}" data-ativo="${esc(x.usuario)}">${x.ativo ? 'Desativar' : 'Reativar'}</button>`}` },
      ], dados.usuarios, 'Ninguém com esses filtros.')}
    </section>`;
  }

  document.getElementById('novo').addEventListener('click', () => P.dialogo({
    titulo: 'Novo acesso', botao: 'Criar na planilha',
    corpo: `${REGRAS}<div class="campos">
        <label class="inteiro">Nome<input name="nome" maxlength="80" required></label>
        <label>Usuário<input name="usuario" autocomplete="off" autocapitalize="none" required></label>
        ${campoPerfil('guarda_vidas')}
        ${campoPosto('')}
        <label class="inteiro">Senha inicial<input name="senha" type="password" autocomplete="new-password" required></label>
      </div>`,
    aoEnviar: async (v) => { const r = await api('/api/admin/usuarios', { method: 'POST', body: v }); P._opcoes = null; await carregar(); return r.mensagem; },
  }));

  P.app.addEventListener('click', async (ev) => {
    const alvo = ev.target.closest('[data-editar],[data-senha],[data-ativo]'); if (!alvo) return;
    const x = dados.usuarios.find((y) => y.usuario === (alvo.dataset.editar || alvo.dataset.senha || alvo.dataset.ativo));
    const caminho = '/api/admin/usuarios/' + encodeURIComponent(x.usuario);
    if (alvo.dataset.editar) {
      P.dialogo({
        titulo: `Editar ${x.usuario}`, botao: 'Gravar na planilha',
        corpo: `<div class="campos"><label class="inteiro">Nome<input name="nome" value="${esc(x.nome)}" maxlength="80" required></label>${campoPerfil(x.perfil)}${campoPosto(x.posto_padrao)}</div>`,
        aoEnviar: async (v) => { const r = await api(caminho, { method: 'PUT', body: v }); P._opcoes = null; await carregar(); return r.mensagem; },
      });
    } else if (alvo.dataset.senha) {
      P.dialogo({
        titulo: `Nova senha para ${x.nome}`, botao: 'Redefinir senha',
        corpo: `${REGRAS}<div class="campos"><label class="inteiro">Nova senha<input name="senha" type="password" autocomplete="new-password" required></label></div>`,
        aoEnviar: async (v) => { const r = await api(caminho + '/senha', { method: 'POST', body: v }); await carregar(); return r.mensagem; },
      });
    } else {
      P.dialogo({
        titulo: x.ativo ? `Desativar ${x.nome}?` : `Reativar ${x.nome}?`, botao: x.ativo ? 'Desativar' : 'Reativar',
        corpo: `<p>${x.ativo ? 'A pessoa não entra mais no site nem registra presença no terminal. O histórico dela continua na planilha.' : 'A pessoa volta a entrar no site e a registrar presença no terminal.'}</p>`,
        aoEnviar: async () => { const r = await api(caminho + '/ativo', { method: 'POST', body: { ativo: !x.ativo } }); P._opcoes = null; await carregar(); return r.mensagem; },
      });
    }
  });

  async function carregar() {
    try { dados = await api('/api/admin/usuarios' + P.qs(filtros())); desenhar(); }
    catch (e) { document.getElementById('lista').innerHTML = P.estado('erro', e.message); }
  }
  await carregar();
});
