/* Leitura de desenhos SVG como planta vetorial. Usa o próprio navegador para interpretar o arquivo
 * (DOMParser) e para medir os caminhos (SVGGeometryElement.getTotalLength e getPointAtLength), então
 * aceita qualquer caminho, com curvas e transformações, sem biblioteca externa. Devolve um "desenho"
 * no mesmo formato de Vetorial.lerDXF, em unidades do usuário do SVG, com y para cima.
 *
 * Camadas: grupos marcados como camada pelo Inkscape (inkscape:groupmode="layer"), senão o id do grupo
 * de primeiro nível, senão "desenho". Textos, imagens e elementos dentro de defs, clipPath, mask,
 * marker, pattern e symbol são ignorados; elementos <use> também (limitação).
 * Unidade: se a largura do SVG vier em mm, cm, in, pt ou pc e houver viewBox, a escala sai daí;
 * senão o usuário escolhe no painel (o padrão é px de 1/96 polegada, como no CSS). */
var LeitorSVG = (function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg', INK = 'http://www.inkscape.org/namespaces/inkscape';
  var POR_UNIDADE = { mm: 0.001, cm: 0.01, in: 0.0254, pt: 0.0254 / 72, pc: 0.0254 / 6, px: 0.0254 / 96, '': 0.0254 / 96 };

  function nomeCamada(el, raiz) {
    var g = el.parentNode, topo = null;
    while (g && g !== raiz) {
      if (g.getAttributeNS && g.getAttributeNS(INK, 'groupmode') === 'layer') return g.getAttributeNS(INK, 'label') || g.id || 'camada';
      if (g.tagName === 'g') topo = g;
      g = g.parentNode;
    }
    return topo ? (topo.id || topo.getAttribute('data-name') || 'grupo') : 'desenho';
  }

  function ler(texto) {
    var doc = new DOMParser().parseFromString(texto, 'image/svg+xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('O arquivo SVG está malformado.');
    var raiz = document.importNode(doc.documentElement, true);
    if (raiz.namespaceURI !== NS) throw new Error('O arquivo não é um SVG.');
    // metros por unidade do usuário, quando a largura tem unidade física e há viewBox
    var vb = (raiz.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(parseFloat), mpu = 0;
    var mL = /^\s*([\d.eE+-]+)\s*(mm|cm|in|pt|pc|px)?\s*$/.exec(raiz.getAttribute('width') || '');
    if (mL && vb.length === 4 && vb[2] > 0 && mL[2] && mL[2] !== 'px') mpu = parseFloat(mL[1]) * POR_UNIDADE[mL[2]] / vb[2];
    // o SVG precisa estar no documento para o navegador calcular comprimentos e transformações
    var caixa = document.createElement('div');
    caixa.style.cssText = 'position:absolute;left:-10000px;top:0;width:0;height:0;overflow:hidden;visibility:hidden';
    raiz.removeAttribute('width'); raiz.removeAttribute('height'); raiz.style.width = '1000px'; raiz.style.height = '1000px';
    caixa.appendChild(raiz); document.body.appendChild(caixa);
    try {
      var M0 = raiz.getCTM(), inv = M0 ? M0.inverse() : null, camadas = {}, ignoradas = {};
      var bb = raiz.getBBox(), passo = Math.max(bb.width, bb.height) / 2000 || 1;
      var lista = raiz.querySelectorAll('path, line, polyline, polygon, rect, circle, ellipse, text, image, use');
      for (var i = 0; i < lista.length; i++) {
        var el = lista[i], tag = el.tagName.toLowerCase();
        if (el.closest('defs, clipPath, mask, marker, pattern, symbol')) continue;
        if (tag === 'text' || tag === 'image' || tag === 'use') { ignoradas[tag] = (ignoradas[tag] || 0) + 1; continue; }
        var M = el.getCTM(); if (!M) continue;
        if (inv) M = inv.multiply(M);
        var nome = nomeCamada(el, raiz);
        if (!camadas[nome]) camadas[nome] = { tracos: [], aneis: [], n: 0, desligada: false };
        var cam = camadas[nome]; cam.n++;
        var pedacos = amostrar(el, tag, passo);
        pedacos.forEach(function (q) {
          var p = [];
          for (var k = 0; k < q.pts.length; k += 2) { var x = q.pts[k], y = q.pts[k + 1]; p.push(M.a * x + M.c * y + M.e, -(M.b * x + M.d * y + M.f)); }
          if (p.length >= 4) (q.fechado ? cam.aneis : cam.tracos).push(p);
        });
      }
      return { unidade: 0, metrosPorUnidade: mpu, camadas: camadas, ignoradas: ignoradas, blocosFaltando: [] };
    } finally { caixa.remove(); }
  }

  function amostrar(el, tag, passo) {
    var n = function (a) { return parseFloat(el.getAttribute(a)) || 0; };
    if (tag === 'line') return [{ pts: [n('x1'), n('y1'), n('x2'), n('y2')], fechado: false }];
    if (tag === 'polyline' || tag === 'polygon') {
      var v = (el.getAttribute('points') || '').trim().split(/[\s,]+/).map(parseFloat).filter(isFinite);
      if (v.length % 2) v.pop();
      return [{ pts: v, fechado: tag === 'polygon' }];
    }
    // demais formas: amostra ao longo do comprimento; um salto maior que alguns passos separa subcaminhos
    var L = el.getTotalLength ? el.getTotalLength() : 0; if (!(L > 0)) return [];
    var m = Math.min(20000, Math.max(8, Math.ceil(L / passo))), h = L / m, saida = [], atual = [], ant = null;
    for (var s = 0; s <= m; s++) {
      var p = el.getPointAtLength(s * h);
      if (ant && Math.hypot(p.x - ant.x, p.y - ant.y) > 3 * h) { saida.push(atual); atual = []; }
      atual.push(p.x, p.y); ant = p;
    }
    saida.push(atual);
    var fechadoForma = tag === 'rect' || tag === 'circle' || tag === 'ellipse', temZ = tag === 'path' && /[zZ]/.test(el.getAttribute('d') || '');
    return saida.filter(function (q) { return q.length >= 4; }).map(function (q) {
      var fecha = fechadoForma || (temZ && Math.hypot(q[0] - q[q.length - 2], q[1] - q[q.length - 1]) < 2 * h);
      if (fecha) q.length -= 2; // o último ponto repete o primeiro
      return { pts: q, fechado: fecha && q.length >= 6 };
    });
  }

  return { ler: ler };
})();
