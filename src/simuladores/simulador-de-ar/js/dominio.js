/* Domínio: mudança de tamanho (largura e altura em metros) e régua com escala em metros
 * desenhada nas bordas da visualização. Não usa APIs do navegador além do contexto 2D recebido,
 * para poder ser testado no Node.js. */
var Dominio = (function () {
  'use strict';

  function Obj() { return typeof Objetos !== 'undefined' ? Objetos : require('./objetos.js'); }

  // ---------------- mudança de tamanho ----------------
  function caixaPontos(e) {
    var b = [Infinity, Infinity, -Infinity, -Infinity];
    function inc(x, y) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
    if ('x1' in e) { inc(e.x1, e.y1); inc(e.x2, e.y2); }
    if (e.pts) e.pts.forEach(function (p) { inc(p[0], p[1]); });
    if (e.tipo === 'sonda') inc(e.x, e.y);
    if (e.tipo === 'circulo' || e.tipo === 'roda') { inc(e.cx - e.r, e.cy - e.r); inc(e.cx + e.r, e.cy + e.r); }
    if (e.tipo === 'retangulo') { // caixa exata do retângulo girado
      var a = e.rot * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), hw = (e.w * c + e.h * s) / 2, hh = (e.w * s + e.h * c) / 2;
      inc(e.cx - hw, e.cy - hh); inc(e.cx + hw, e.cy + hh);
    }
    if (e.tipo === 'mascara') { inc(e.x0, e.y0); inc(e.x0 + e.mw * e.esc, e.y0 + e.mh * e.esc); }
    if (e.tipo === 'vetorial') { inc(e.x0, e.y0); inc(e.x0 + e.larg * e.esc, e.y0 + e.alt * e.esc); }
    if (e.tipo === 'objeto') { var bo = Obj().caixa(e); inc(bo[0], bo[1]); inc(bo[2], bo[3]); }
    return b;
  }

  /* Muda o tamanho do domínio de (cfg.largura, cfg.altura) para (L2, H2).
   * modo 'escalar': a cena inteira é multiplicada por k = L2 / L1 (proporção mantida; H2 é ignorado).
   * modo 'manter': os objetos mantêm tamanho e posição em relação ao canto inferior esquerdo
   *   (chão e parede da esquerda). Elementos encostados na borda direita acompanham essa borda
   *   (num traço, só a ponta encostada se move, como o chão móvel do túnel de vento);
   *   elementos encostados no teto ficam no teto; elementos que vão de uma borda à oposta
   *   (por exemplo a entrada de vento em toda a altura) são esticados.
   * Retorna o número de elementos que ficaram totalmente fora do novo domínio. */
  function redimensionar(cfg, elementos, L2, H2, modo) {
    var L1 = cfg.largura, H1 = cfg.altura;
    if (modo === 'escalar') {
      var k = L2 / L1;
      elementos.forEach(function (e) { escalarElemento(e, k); });
      cfg.largura = L2; cfg.altura = H1 * k; cfg.Lc = cfg.Lc * k;
      return 0;
    }
    var dL = L2 - L1, dH = H2 - H1, tx = 0.002 * L1, ty = 0.002 * H1;
    elementos.forEach(function (e) {
      var b = caixaPontos(e);
      var noTeto = b[1] <= ty, noChao = b[3] >= H1 - ty, naEsq = b[0] <= tx, naDir = b[2] >= L1 - tx;
      // horizontal: ancorado à esquerda; encostado só na direita: desloca; nas duas: estica
      var modoX = naDir ? (naEsq ? 'esticar' : 'deslocar') : 'fixo';
      if (naDir && 'x1' in e) modoX = 'esticar'; // traços (paredes, saídas, aberturas): só a ponta na borda direita acompanha
      // vertical: ancorado no chão (desloca com a altura); encostado só no teto: fixo; nos dois: estica
      var modoY = noTeto ? (noChao ? 'esticar' : 'fixo') : 'deslocar';
      var fx = function (x) { return modoX === 'deslocar' || (modoX === 'esticar' && x >= L1 - tx) ? x + dL : x; };
      var fy = function (y) { return modoY === 'deslocar' || (modoY === 'esticar' && y > ty) ? y + dH : y; };
      if ('x1' in e) { e.x1 = fx(e.x1); e.x2 = fx(e.x2); e.y1 = fy(e.y1); e.y2 = fy(e.y2); }
      if (e.pts) e.pts.forEach(function (p) { p[0] = fx(p[0]); p[1] = fy(p[1]); });
      if (e.tipo === 'sonda') { e.x = fx(e.x); e.y = fy(e.y); }
      if (e.tipo === 'circulo' || e.tipo === 'roda' || e.tipo === 'objeto') { e.cx += modoX === 'deslocar' ? dL : 0; e.cy += modoY === 'deslocar' ? dH : 0; }
      if (e.tipo === 'mascara' || e.tipo === 'vetorial') { e.x0 += modoX === 'deslocar' ? dL : 0; e.y0 += modoY === 'deslocar' ? dH : 0; }
      if (e.tipo === 'retangulo') {
        var reto = Math.abs(Math.sin(e.rot * Math.PI / 90)) < 1e-9; // 0, 90, 180 ou 270 graus
        var vira = reto && Math.abs(Math.sin(e.rot * Math.PI / 180)) > 0.5; // 90 ou 270: largura na vertical
        if (!reto) { e.cx += modoX === 'deslocar' ? dL : 0; e.cy += modoY === 'deslocar' ? dH : 0; }
        else {
          var x0 = fx(b[0]), x1 = fx(b[2]), y0 = fy(b[1]), y1 = fy(b[3]);
          e.cx = (x0 + x1) / 2; e.cy = (y0 + y1) / 2;
          if (vira) { e.h = x1 - x0; e.w = y1 - y0; } else { e.w = x1 - x0; e.h = y1 - y0; }
        }
      }
    });
    cfg.largura = L2; cfg.altura = H2;
    var fora = 0;
    elementos.forEach(function (e) { var b = caixaPontos(e); if (b[0] > L2 || b[1] > H2 || b[2] < 0 || b[3] < 0) fora++; });
    return fora;
  }

  function escalarElemento(e, k) {
    ['x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'w', 'h', 'raioCanto', 'esp', 'raio', 'x', 'y', 'x0', 'y0', 'esc'].forEach(function (c) {
      if (typeof e[c] === 'number' && !(e.tipo === 'sonda' && (c === 'r')) && !(c === 'esc' && e.tipo !== 'mascara' && e.tipo !== 'vetorial')) e[c] *= k;
    });
    if (e.pts) e.pts.forEach(function (p) { p[0] *= k; p[1] *= k; });
    if (typeof e.zref === 'number') e.zref *= k;
  }

  // ---------------- régua ----------------
  /* Passo "redondo" (1, 2 ou 5 vezes uma potência de 10) maior ou igual a 'minimo', com o número de subdivisões. */
  function passoRedondo(minimo) {
    var p = Math.pow(10, Math.floor(Math.log(minimo) / Math.LN10)), m = minimo / p;
    var b = m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10;
    return { passo: b * p, sub: b === 2 ? 4 : 5 };
  }
  function rotulo(v, passo) {
    var d = Math.max(0, -Math.floor(Math.log(passo) / Math.LN10 + 1e-9));
    if (Math.abs(v) < passo * 1e-6) v = 0;
    return v.toFixed(d).replace('.', ',');
  }
  var MARGEM = { esq: 46, topo: 30, dir: 16, base: 64 }; // pixels CSS reservados ao redor do domínio ao enquadrar (embaixo: legenda de cores)

  /* Desenha réguas em metros: em cima (x, da esquerda para a direita) e à esquerda (z, altura medida a partir
   * da borda de baixo). Se o domínio sair da tela pelo zoom, a régua fica presa na borda visível.
   * o = { W, H: tamanho do canvas em pixels; s: pixels por metro; ox, oy: posição do canto superior esquerdo;
   *       largura, altura: domínio em metros; dpr; grade: desenhar linhas de referência dentro do domínio } */
  function desenharRegua(ctx, o) {
    var d = o.dpr, s = o.s, xa = o.ox, ya = o.oy, xb = xa + o.largura * s, yb = ya + o.altura * s;
    var pr = passoRedondo(64 * d / s), passo = pr.passo, menor = passo / pr.sub;
    var faixaT = 26 * d, faixaE = 42 * d;
    var by = Math.min(Math.max(ya, faixaT), o.H), bx = Math.min(Math.max(xa, faixaE), o.W); // linhas de base das réguas
    var vx0 = Math.max(xa, bx), vx1 = Math.min(xb, o.W), vy0 = Math.max(ya, by), vy1 = Math.min(yb, o.H);
    ctx.save();
    ctx.setLineDash([]);
    if (o.grade) {
      ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1 * d; ctx.beginPath();
      for (var gx = Math.ceil((vx0 - xa) / s / passo) * passo; xa + gx * s <= vx1 + 0.5; gx += passo) { var px = Math.round(xa + gx * s) + 0.5; ctx.moveTo(px, vy0); ctx.lineTo(px, vy1); }
      for (var gz = Math.ceil((yb - vy1) / s / passo) * passo; yb - gz * s >= vy0 - 0.5; gz += passo) { var py = Math.round(yb - gz * s) + 0.5; ctx.moveTo(vx0, py); ctx.lineTo(vx1, py); }
      ctx.stroke();
    }
    if (o.semRegua) { ctx.restore(); return; }
    // fundo das faixas (necessário quando a régua fica sobre o mapa de cores)
    ctx.fillStyle = 'rgba(11,14,19,0.78)';
    if (vx1 > vx0) ctx.fillRect(vx0 - 1, by - faixaT, vx1 - vx0 + 2, faixaT);
    if (vy1 > vy0) ctx.fillRect(bx - faixaE, vy0 - 1, faixaE, vy1 - vy0 + 2);
    ctx.strokeStyle = '#aab4c3'; ctx.fillStyle = '#d7dde6'; ctx.lineWidth = 1 * d;
    ctx.font = (11 * d) + 'px sans-serif';
    // régua de cima: x
    ctx.beginPath();
    if (vx1 > vx0) { ctx.moveTo(vx0, by - 0.5); ctx.lineTo(vx1, by - 0.5); }
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    for (var x = Math.ceil((vx0 - xa) / s / menor - 1e-9) * menor; xa + x * s <= vx1 + 0.5 && x <= o.largura + 1e-9; x += menor) {
      var i = Math.round(x / menor), maior = i % pr.sub === 0, X = Math.round(xa + x * s) + 0.5;
      ctx.moveTo(X, by); ctx.lineTo(X, by - (maior ? 9 : 4) * d);
      if (maior) { // rótulo centrado no traço, sem invadir o canto da unidade
        var t = rotulo(i * menor, passo), lw = ctx.measureText(t).width;
        ctx.fillText(t, Math.max(X, bx + lw / 2 + 2 * d), by - 12 * d);
      }
    }
    // régua da esquerda: z (altura a partir da borda de baixo)
    if (vy1 > vy0) { ctx.moveTo(bx - 0.5, vy0); ctx.lineTo(bx - 0.5, vy1); }
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (var z = Math.ceil((yb - vy1) / s / menor - 1e-9) * menor; yb - z * s >= vy0 - 0.5 && z <= o.altura + 1e-9; z += menor) {
      var j = Math.round(z / menor), maiorZ = j % pr.sub === 0, Y = Math.round(yb - z * s) + 0.5;
      ctx.moveTo(bx, Y); ctx.lineTo(bx - (maiorZ ? 9 : 4) * d, Y);
      if (maiorZ) ctx.fillText(rotulo(j * menor, passo), bx - 11 * d, Y);
    }
    ctx.stroke();
    // canto: unidade
    ctx.fillStyle = 'rgba(11,14,19,0.9)'; ctx.fillRect(bx - faixaE, by - faixaT, faixaE, faixaT);
    ctx.fillStyle = '#8fd3ff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '600 ' + (11 * d) + 'px sans-serif';
    ctx.fillText('m', bx - faixaE / 2, by - faixaT / 2);
    ctx.restore();
  }

  return { redimensionar: redimensionar, desenharRegua: desenharRegua, passoRedondo: passoRedondo, MARGEM: MARGEM, caixaPontos: caixaPontos };
})();
if (typeof module !== 'undefined') module.exports = Dominio;
