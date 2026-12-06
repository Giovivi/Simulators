/* Dica padrão dos simuladores: caixa com uma explicação curta que aparece quando o mouse fica parado
 * sobre um controle por cerca de meio segundo, ou quando o controle recebe o foco pelo teclado (Tab).
 * Some ao tirar o mouse, ao clicar, ao rolar a página ou com Esc.
 *
 * Basta carregar este arquivo (e comum/dica.css): a dica funciona sozinha para qualquer elemento com
 * o atributo data-dica, inclusive os criados depois pelo JavaScript. O atributo title comum também é
 * aproveitado: na primeira vez que o mouse ou o foco chega ao elemento, o texto passa para data-dica,
 * para que a caixa padrão substitua a do sistema.
 *
 * No HTML:        <button data-dica="Zera o escoamento e mantém a geometria">Reiniciar</button>
 * No JavaScript:  Dica.definir(elemento, 'Texto da explicação');
 *
 * Quebras de linha no texto (\n) viram parágrafos. A caixa recebe role="tooltip" e o elemento recebe
 * aria-describedby enquanto ela está visível, para que leitores de tela anunciem a explicação. */
var Dica = (function () {
  'use strict';
  var ATRASO_MS = 500;    // tempo parado sobre o controle até a dica aparecer
  var RETORNO_MS = 300;   // logo depois de uma dica sumir, a próxima aparece sem esperar o atraso
  var MARGEM = 8;         // distância mínima da borda da janela, em px

  var caixa = null, alvo = null, relogio = null, ultimaVisivel = 0, suprimido = null, vigia = null;

  function criarCaixa() {
    if (caixa) return caixa;
    caixa = document.createElement('div');
    caixa.id = 'dica-padrao';
    caixa.className = 'dica';
    caixa.setAttribute('role', 'tooltip');
    caixa.hidden = true;
    document.body.appendChild(caixa);
    return caixa;
  }

  // elemento com dica mais próximo; converte title em data-dica na primeira passagem
  function procurar(no) {
    while (no && no.nodeType === 1) {
      if (no.hasAttribute('data-dica')) return no.getAttribute('data-dica') ? no : null;
      if (no.hasAttribute('title') && no.getAttribute('title')) {
        no.setAttribute('data-dica', no.getAttribute('title'));
        no.removeAttribute('title');
        return no;
      }
      no = no.parentNode;
    }
    return null;
  }

  function posicionar(el) {
    var r = el.getBoundingClientRect(), L = window.innerWidth, A = window.innerHeight;
    caixa.style.left = '0px'; caixa.style.top = '0px';
    var w = caixa.offsetWidth, h = caixa.offsetHeight;
    var x = r.left + r.width / 2 - w / 2;
    x = Math.max(MARGEM, Math.min(L - w - MARGEM, x));
    var y = r.bottom + 6;
    if (y + h > A - MARGEM) y = r.top - h - 6;   // sem espaço embaixo: vai para cima
    if (y < MARGEM) y = MARGEM;
    caixa.style.left = Math.round(x) + 'px'; caixa.style.top = Math.round(y) + 'px';
  }

  function mostrar(el) {
    if (!el.isConnected) return;
    criarCaixa();
    caixa.innerHTML = '';
    el.getAttribute('data-dica').split('\n').forEach(function (par) {
      var p = document.createElement('p'); p.textContent = par; caixa.appendChild(p);
    });
    caixa.hidden = false;
    posicionar(el);
    el.setAttribute('aria-describedby', caixa.id);
    alvo = el;
    // painéis que se reconstroem podem tirar o elemento da página sem disparar mouseout
    clearInterval(vigia); vigia = setInterval(function () { if (!alvo || !alvo.isConnected) esconder(); }, 250);
  }

  function esconder() {
    clearTimeout(relogio); relogio = null; clearInterval(vigia); vigia = null;
    if (alvo) { alvo.removeAttribute('aria-describedby'); ultimaVisivel = Date.now(); }
    alvo = null;
    if (caixa) caixa.hidden = true;
  }

  // porFoco: a dica veio do teclado; senão, só aparece se o mouse ainda estiver sobre o elemento
  function agendar(el, porFoco) {
    clearTimeout(relogio);
    var espera = Date.now() - ultimaVisivel < RETORNO_MS ? 0 : ATRASO_MS;
    relogio = setTimeout(function () {
      relogio = null;
      if (porFoco ? el.contains(document.activeElement) : el.matches(':hover')) mostrar(el);
    }, espera);
  }
  // ao rolar, a caixa visível some (o elemento saiu do lugar); uma dica ainda esperando o atraso continua
  function aoRolar() {
    if (!alvo) return;
    alvo.removeAttribute('aria-describedby'); alvo = null; ultimaVisivel = 0;
    clearInterval(vigia); vigia = null;
    if (caixa) caixa.hidden = true;
  }

  function aoPassar(ev) {
    var el = procurar(ev.target);
    if (el === alvo || el === suprimido) return;
    if (alvo) esconder();
    suprimido = null;
    if (el) agendar(el); else { clearTimeout(relogio); relogio = null; }
  }
  function aoSair(ev) {
    var el = procurar(ev.target);
    if (!el || (ev.relatedTarget && el.contains(ev.relatedTarget))) return;
    if (el === suprimido) suprimido = null;
    if (el === alvo || relogio) esconder();
  }
  function aoFocar(ev) {
    var el = procurar(ev.target);
    if (!el) return;
    var teclado = false;
    try { teclado = ev.target.matches(':focus-visible'); } catch (e) { teclado = false; }
    if (teclado) { if (alvo !== el) esconder(); agendar(el, true); }
  }
  function aoPressionar(ev) {
    // um clique ou arraste no controle esconde a dica até o mouse sair dele
    var el = procurar(ev.target);
    esconder(); suprimido = el;
  }

  function iniciar() {
    document.addEventListener('mouseover', aoPassar);
    document.addEventListener('mouseout', aoSair);
    document.addEventListener('focusin', aoFocar);
    document.addEventListener('focusout', function () { if (alvo && alvo.contains(document.activeElement)) return; if (alvo && !alvo.matches(':hover')) esconder(); });
    document.addEventListener('pointerdown', aoPressionar, true);
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && alvo) esconder(); });
    window.addEventListener('scroll', aoRolar, true);
    window.addEventListener('wheel', aoRolar, { passive: true });
    window.addEventListener('blur', esconder);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
    else iniciar();
  }

  return {
    /* Define (ou troca) a explicação de um elemento. Texto vazio remove a dica. Devolve o elemento. */
    definir: function (el, texto) {
      if (!el) return el;
      el.removeAttribute('title');
      if (texto) el.setAttribute('data-dica', texto); else el.removeAttribute('data-dica');
      if (el === alvo) { if (texto) mostrar(el); else esconder(); }
      return el;
    },
    esconder: esconder,
    ATRASO_MS: ATRASO_MS
  };
})();
