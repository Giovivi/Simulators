/* Funções que dependem de onde o simulador está rodando: dentro do aplicativo
 * (Tauri) ou num navegador comum, durante o desenvolvimento. Os simuladores usam
 * só estas funções para salvar arquivos e pedir valores à pessoa, nunca
 * window.prompt nem links de download diretamente, porque o aplicativo no
 * computador e no celular não oferece essas APIs do navegador. */
var Plataforma = (function () {
  var tauri = typeof window !== 'undefined' && window.__TAURI__ ? window.__TAURI__ : null;

  function paraBase64(conteudo, tipo) {
    var blob = conteudo instanceof Blob ? conteudo : new Blob([conteudo], { type: tipo || 'application/octet-stream' });
    return new Promise(function (resolver, rejeitar) {
      var leitor = new FileReader();
      leitor.onload = function () { resolver(String(leitor.result).split(',')[1] || ''); };
      leitor.onerror = function () { rejeitar(leitor.error); };
      leitor.readAsDataURL(blob);
    });
  }

  /* Salva um arquivo. No aplicativo abre a janela "Salvar como" do sistema;
   * no navegador, baixa o arquivo. Devolve uma Promise com true se salvou. */
  function salvar(nome, conteudo, tipo) {
    if (tauri) {
      return paraBase64(conteudo, tipo).then(function (b64) {
        return tauri.core.invoke('salvar_arquivo', { nome: nome, base64: b64 });
      });
    }
    var blob = conteudo instanceof Blob ? conteudo : new Blob([conteudo], { type: tipo });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = nome;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    return Promise.resolve(true);
  }

  /* Pede um número positivo numa caixa dentro da página. Devolve uma Promise
   * com o número, ou null se a pessoa cancelar. Aceita vírgula decimal. */
  function pedirNumero(texto, padrao) {
    return new Promise(function (resolver) {
      var fundo = document.createElement('div');
      fundo.className = 'plataforma-modal';
      fundo.innerHTML = '<form class="plataforma-caixa"><label></label><input type="text" inputmode="decimal">' +
        '<p class="plataforma-erro" hidden>Informe um número maior que zero.</p>' +
        '<div class="plataforma-botoes"><button type="button" data-acao="cancelar">Cancelar</button><button type="submit">OK</button></div></form>';
      var form = fundo.querySelector('form'), campo = fundo.querySelector('input'), erro = fundo.querySelector('.plataforma-erro');
      fundo.querySelector('label').textContent = texto;
      campo.value = padrao != null ? String(padrao) : '';
      function fechar(valor) { fundo.remove(); resolver(valor); }
      form.onsubmit = function (ev) {
        ev.preventDefault();
        var v = parseFloat(campo.value.replace(',', '.'));
        if (isFinite(v) && v > 0) fechar(v); else erro.hidden = false;
      };
      fundo.querySelector('[data-acao="cancelar"]').onclick = function () { fechar(null); };
      fundo.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { ev.stopPropagation(); fechar(null); } });
      document.body.appendChild(fundo);
      campo.focus(); campo.select();
    });
  }

  return { noAplicativo: !!tauri, salvar: salvar, pedirNumero: pedirNumero };
})();
