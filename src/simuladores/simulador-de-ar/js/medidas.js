/* Medidas e encaixe: pontos notáveis e arestas dos elementos, encaixe (snap) de um ponto na grade
 * da régua e em cantos e arestas de outros objetos, e textos de medida em metros.
 * Coordenadas internas em metros, x para a direita e y para baixo; para a pessoa, a altura é
 * z = altura - y (medida a partir da borda de baixo, como na régua) e os ângulos são anti-horários.
 * Não usa APIs do navegador, para poder ser testado no Node.js. */
var Medidas = (function () {
  'use strict';
  var Dom = typeof Dominio !== 'undefined' ? Dominio : require('./dominio.js');

  /* Pontos notáveis de um elemento: extremidades dos traços, cantos do retângulo (girado),
   * vértices do polígono, centro e quadrantes do círculo, cantos da imagem importada. */
  function pontos(e) {
    switch (e.tipo) {
      case 'parede': case 'fonte': case 'abertura': case 'vao': return [[e.x1, e.y1], [e.x2, e.y2], [(e.x1 + e.x2) / 2, (e.y1 + e.y2) / 2]];
      case 'circulo': case 'roda': return [[e.cx, e.cy], [e.cx + e.r, e.cy], [e.cx - e.r, e.cy], [e.cx, e.cy - e.r], [e.cx, e.cy + e.r]];
      case 'retangulo': return cantosRetangulo(e).concat([[e.cx, e.cy]]);
      case 'poligono': return e.pts.map(function (p) { return [p[0], p[1]]; });
      case 'pincel': return e.pts.length ? [e.pts[0].slice(), e.pts[e.pts.length - 1].slice()] : [];
      case 'mascara': var W = e.mw * e.esc, H = e.mh * e.esc; return [[e.x0, e.y0], [e.x0 + W, e.y0], [e.x0 + W, e.y0 + H], [e.x0, e.y0 + H]];
      case 'sonda': return [[e.x, e.y]];
      case 'vetorial': return pontosVetorial(e);
      case 'objeto': // cantos da caixa e, no corte, o ponto do piso do objeto
        var b = Dom.caixaPontos(e), q = [[b[0], b[3]], [b[2], b[3]], [b[2], b[1]], [b[0], b[1]]];
        return q.concat([[e.cx, e.cy]]);
    }
    return [];
  }
  /* Planta vetorial: pontas das linhas das camadas ativas, em metros (no máximo 20 000, para o encaixe seguir rápido). */
  function pontosVetorial(e) {
    var r = [];
    e.camadas.forEach(function (c) {
      if (c.modo === 'ignorar') return;
      c.tracos.concat(c.aneis).forEach(function (q) { for (var k = 0; k < q.length && r.length < 20000; k += 2) r.push([e.x0 + q[k] * e.esc, e.y0 + q[k + 1] * e.esc]); });
    });
    return r;
  }
  // cantos do retângulo girado (rot em graus, anti-horário na tela, com y para baixo)
  function cantosRetangulo(e) {
    var a = e.rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), hw = e.w / 2, hh = e.h / 2;
    return [[-hw, hh], [hw, hh], [hw, -hh], [-hw, -hh]].map(function (q) { // começa no canto de baixo à esquerda (rot = 0)
      return [e.cx + q[0] * c + q[1] * s, e.cy - q[0] * s + q[1] * c];
    });
  }
  /* Arestas de um elemento como segmentos [x1, y1, x2, y2]; o círculo é tratado à parte. */
  function arestas(e) {
    var p, r = [], i;
    switch (e.tipo) {
      case 'parede': case 'fonte': case 'abertura': case 'vao': return [[e.x1, e.y1, e.x2, e.y2]];
      case 'retangulo': case 'mascara': case 'poligono':
        p = e.tipo === 'retangulo' ? cantosRetangulo(e) : e.tipo === 'mascara' ? pontos(e) : e.pts;
        for (i = 0; i < p.length; i++) { var q = p[(i + 1) % p.length]; r.push([p[i][0], p[i][1], q[0], q[1]]); }
        return r;
      case 'vetorial': // segmentos das camadas ativas, em metros
        e.camadas.forEach(function (c) {
          if (c.modo === 'ignorar') return;
          c.tracos.forEach(function (q) { for (var k = 0; k + 3 < q.length && r.length < 20000; k += 2) r.push([e.x0 + q[k] * e.esc, e.y0 + q[k + 1] * e.esc, e.x0 + q[k + 2] * e.esc, e.y0 + q[k + 3] * e.esc]); });
          c.aneis.forEach(function (q) { for (var k = 0; k < q.length && r.length < 20000; k += 2) { var m = (k + 2) % q.length; r.push([e.x0 + q[k] * e.esc, e.y0 + q[k + 1] * e.esc, e.x0 + q[m] * e.esc, e.y0 + q[m + 1] * e.esc]); } });
        });
        return r;
      case 'objeto':
        p = pontos(e).slice(0, 4);
        for (i = 0; i < 4; i++) { var q2 = p[(i + 1) % 4]; r.push([p[i][0], p[i][1], q2[0], q2[1]]); }
        return r;
      case 'pincel':
        for (i = 0; i + 1 < e.pts.length; i++) r.push([e.pts[i][0], e.pts[i][1], e.pts[i + 1][0], e.pts[i + 1][1]]);
        return r;
    }
    return [];
  }
  function arred(v) { return Math.round(v * 1e9) / 1e9; } // tira o resíduo de ponto flutuante (0,30000000000000004)
  function maisProximoNoSegmento(x, y, s) {
    var dx = s[2] - s[0], dy = s[3] - s[1], L2 = dx * dx + dy * dy, t = L2 > 0 ? ((x - s[0]) * dx + (y - s[1]) * dy) / L2 : 0;
    t = Math.max(0, Math.min(1, t));
    return [s[0] + t * dx, s[1] + t * dy];
  }

  /* Passo do encaixe na grade: o passo pedido (m) ou, com 0, a menor divisão da régua no zoom atual. */
  function passoGrade(pedido, pxPorMetro, dpr) {
    if (pedido > 0) return pedido;
    var p = Dom.passoRedondo(64 * (dpr || 1) / pxPorMetro);
    return p.passo / p.sub;
  }

  /* Encaixa o ponto (x, y).
   * o = { elementos, ignorar: índice a pular (ou -1) ou lista de índices, extras: lista de pontos adicionais,
   *       tol: distância máxima em metros, objetos: encaixar em objetos, grade: passo em metros (0 = sem grade),
   *       largura, altura: domínio (bordas e cantos também atraem) }
   * Prioridade: ponto notável, depois aresta, depois grade. A grade segue a régua: x a partir da esquerda
   * e z a partir da borda de baixo. Retorna { x, y, tipo: 'ponto' | 'aresta' | 'grade' | null }. */
  function encaixar(x, y, o) {
    var melhor = null, dMin = o.tol;
    function testar(px, py, tipo) { var d = Math.hypot(px - x, py - y); if (d < dMin) { dMin = d; melhor = { x: px, y: py, tipo: tipo }; } }
    if (o.objetos) {
      var L = o.largura, H = o.altura, segs = [];
      if (L && H) {
        [[0, 0], [L, 0], [L, H], [0, H]].forEach(function (p) { testar(p[0], p[1], 'ponto'); });
        segs.push([0, 0, L, 0], [L, 0, L, H], [L, H, 0, H], [0, H, 0, 0]);
      }
      (o.extras || []).forEach(function (p) { testar(p[0], p[1], 'ponto'); });
      (o.elementos || []).forEach(function (e, id) {
        if (id === o.ignorar || (Array.isArray(o.ignorar) && o.ignorar.indexOf(id) >= 0)) return;
        pontos(e).forEach(function (p) { testar(p[0], p[1], 'ponto'); });
        segs = segs.concat(arestas(e));
        if (e.tipo === 'circulo') segs.push({ circulo: e });
      });
      if (melhor) return melhor;
      segs.forEach(function (s) {
        var q;
        if (s.circulo) { var c = s.circulo, d = Math.hypot(x - c.cx, y - c.cy); if (d < 1e-12) return; q = [c.cx + (x - c.cx) * c.r / d, c.cy + (y - c.cy) * c.r / d]; }
        else q = maisProximoNoSegmento(x, y, s);
        testar(q[0], q[1], 'aresta');
      });
      if (melhor) return melhor;
    }
    if (o.grade > 0) {
      var g = o.grade, H2 = o.altura || 0;
      return { x: arred(Math.round(x / g) * g), y: arred(H2 - Math.round((H2 - y) / g) * g), tipo: 'grade' };
    }
    return { x: x, y: y, tipo: null };
  }

  /* Encaixe ao mover um elemento inteiro: procura o deslocamento (dx, dy) mais próximo do pedido
   * que leva um dos pontos notáveis do elemento na posição original (pts, de pontos(e)) a um ponto
   * ou aresta de outro objeto. Na grade, usa o primeiro ponto notável (extremidade, canto de baixo
   * à esquerda ou centro do círculo). Retorna { dx, dy, ponto: [x, y] encaixado, tipo }. */
  function encaixarDeslocamento(pts, dx, dy, o) {
    var melhor = null, dMin = Infinity;
    var oObj = {}; for (var k in o) oObj[k] = o[k]; oObj.grade = 0;
    pts.forEach(function (p) {
      var x = p[0] + dx, y = p[1] + dy, r = encaixar(x, y, oObj);
      if (!r.tipo) return;
      var d = Math.hypot(r.x - x, r.y - y) + (r.tipo === 'aresta' ? 0.5 * o.tol : 0); // pontos têm preferência
      if (d < dMin) { dMin = d; melhor = { dx: arred(dx + r.x - x), dy: arred(dy + r.y - y), ponto: [r.x, r.y], tipo: r.tipo }; }
    });
    if (melhor) return melhor;
    if (o.grade > 0 && pts.length) {
      var a = pts[0], g = encaixar(a[0] + dx, a[1] + dy, { grade: o.grade, altura: o.altura });
      return { dx: arred(g.x - a[0]), dy: arred(g.y - a[1]), ponto: [g.x, g.y], tipo: 'grade' };
    }
    return { dx: dx, dy: dy, ponto: null, tipo: null };
  }

  /* Ponto de referência da posição: centro do círculo e do retângulo, meio do traço, posição da sonda
   * e, nos demais, o centro da caixa que envolve o elemento. */
  function centro(e) {
    if ('cx' in e) return [e.cx, e.cy];
    if ('x1' in e) return [(e.x1 + e.x2) / 2, (e.y1 + e.y2) / 2];
    if (e.tipo === 'sonda') return [e.x, e.y];
    var b = Dom.caixaPontos(e);
    return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  }

  // ---------------- textos ----------------
  function num(v, d) { if (Math.abs(v) < 0.5 * Math.pow(10, -d)) v = 0; return v.toFixed(d).replace('.', ','); }
  /* Comprimento em metros com casas decimais conforme a escala: milímetros para objetos pequenos. */
  function comprimento(m) { var a = Math.abs(m); return a < 0.1 ? num(m, 3) + ' m' : a < 10 ? num(m, 2) + ' m' : num(m, 1) + ' m'; }
  /* Ângulo de um traço de (x0, y0) a (x1, y1), anti-horário a partir da horizontal para a direita, em (-180, 180]. */
  function angulo(x0, y0, x1, y1) { return Math.atan2(-(y1 - y0), x1 - x0) * 180 / Math.PI; }
  function graus(a) { var r = Math.round(a * 10) / 10; if (r === -180) r = 180; return (Math.abs(r - Math.round(r)) < 1e-9 ? String(Math.round(r)) : num(r, 1)) + '°'; }

  return { pontos: pontos, arestas: arestas, cantosRetangulo: cantosRetangulo, passoGrade: passoGrade, encaixar: encaixar,
    encaixarDeslocamento: encaixarDeslocamento, centro: centro, comprimento: comprimento, angulo: angulo, graus: graus, num: num };
})();
if (typeof module !== 'undefined') module.exports = Medidas;
