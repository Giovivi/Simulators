/* Tela inicial: monta a lista de simuladores a partir de Catalogo (simuladores/catalogo.js). */
(function () {
  'use strict';
  var areaAtual = null, $ = function (id) { return document.getElementById(id); };

  function el(tag, cls, texto) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (texto != null) e.textContent = texto;
    return e;
  }

  function areas() {
    var vistas = [];
    Catalogo.forEach(function (s) { if (vistas.indexOf(s.area) < 0) vistas.push(s.area); });
    return vistas.sort();
  }

  function montarAreas() {
    var nav = $('areas'); nav.innerHTML = '';
    [null].concat(areas()).forEach(function (a) {
      var n = Catalogo.filter(function (s) { return a === null || s.area === a; }).length;
      var b = el('button', 'area' + (a === areaAtual ? ' ativa' : ''));
      b.appendChild(el('span', null, a === null ? 'Todos' : a));
      b.appendChild(el('span', 'num', String(n)));
      b.onclick = function () { areaAtual = a; montarAreas(); montarLista(); };
      nav.appendChild(b);
    });
  }

  function cartao(s) {
    var a = el('a', 'cartao'); a.href = s.entrada;
    var capa = el('div', 'capa');
    var img = el('img'); img.src = s.capa; img.alt = ''; img.loading = 'lazy';
    img.onerror = function () { capa.classList.add('sem-imagem'); img.remove(); };
    capa.appendChild(img);
    a.appendChild(capa);
    var corpo = el('div', 'corpo');
    corpo.appendChild(el('span', 'area-rotulo', s.area));
    corpo.appendChild(el('h2', null, s.nome));
    corpo.appendChild(el('p', 'resumo', s.resumo));
    if (s.usos && s.usos.length) {
      var ul = el('ul', 'usos');
      s.usos.forEach(function (u) { ul.appendChild(el('li', null, u)); });
      corpo.appendChild(ul);
    }
    var tags = el('div', 'etiquetas');
    (s.etiquetas || []).forEach(function (t) { tags.appendChild(el('span', 'etiqueta', t)); });
    corpo.appendChild(tags);
    corpo.appendChild(el('span', 'abrir', 'Abrir simulador'));
    a.appendChild(corpo);
    return a;
  }

  function normalizar(t) { return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }

  function montarLista() {
    var termo = normalizar($('busca').value.trim());
    var itens = Catalogo.filter(function (s) {
      if (areaAtual !== null && s.area !== areaAtual) return false;
      if (!termo) return true;
      return normalizar([s.nome, s.area, s.resumo].concat(s.usos || [], s.etiquetas || []).join(' ')).indexOf(termo) >= 0;
    });
    var lista = $('lista'); lista.innerHTML = '';
    itens.forEach(function (s) { lista.appendChild(cartao(s)); });
    $('vazio').hidden = itens.length > 0;
    $('titulo').textContent = areaAtual === null ? 'Todos os simuladores' : areaAtual;
    $('contagem').textContent = itens.length === 1 ? '1 simulador' : itens.length + ' simuladores';
  }

  $('busca').addEventListener('input', montarLista);
  montarAreas();
  montarLista();
})();
