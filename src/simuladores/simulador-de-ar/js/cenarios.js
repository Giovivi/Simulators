/* Cenários prontos. Coordenadas em metros, y para baixo, origem no canto superior esquerdo. */
var Cenarios = (function () {
  'use strict';
  function base(o) {
    var c = { largura: 2, altura: 1, nx: 300, T0: 20, gravidade: false, les: true, uRef: 1, Lc: 0.1, termico: true };
    for (var k in o) c[k] = o[k];
    // sem fluido próprio, o cenário usa as propriedades do ar na temperatura ambiente
    var ar = Cena.propriedadesAr(c.T0);
    if (c.nu == null) c.nu = ar.nu;
    if (c.alfa == null) c.alfa = ar.alfa;
    return c;
  }
  function fonte(x1, y1, x2, y2, vel, ang, extra) {
    var e = { tipo: 'fonte', x1: x1, y1: y1, x2: x2, y2: y2, vel: vel, ang: ang, perfil: 'uniforme', espalhamento: 0, turb: 0, rajada: 0, giro: 0, periodo: 4, temp: null };
    for (var k in extra) e[k] = extra[k];
    return e;
  }
  function abertura(x1, y1, x2, y2) { return { tipo: 'abertura', x1: x1, y1: y1, x2: x2, y2: y2 }; }
  function parede(x1, y1, x2, y2, esp, extra) { var e = { tipo: 'parede', x1: x1, y1: y1, x2: x2, y2: y2, esp: esp || 0.15 }; for (var k in extra) e[k] = extra[k]; return e; }
  function poli(pts, extra) { var e = { tipo: 'poligono', pts: pts }; for (var k in extra) e[k] = extra[k]; return e; }
  function bezier(a, c, b, n) { var p = []; for (var i = 0; i <= n; i++) { var t = i / n, u = 1 - t; p.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]); } return p; }
  function arco(cx, cy, rx, ry, a0, a1, n) { var p = []; for (var i = 0; i <= n; i++) { var a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; p.push([cx + rx * Math.cos(a), cy - ry * Math.sin(a)]); } return p; }

  // perfis de carro próprios (x da frente para trás, y de cima para baixo), comprimento ~4,1 m, altura 1,2 m
  function perfilCarro(tipo) {
    var B = function (a, c, b, n) { return bezier(a, c, b, n).slice(1); };
    if (tipo === 'A') return [[0, 0.62], [0.05, 0.38], [0.9, 0.33], [1.55, 0.3], [1.85, 0.0], [3.75, 0.0], [3.95, 0.12], [4.02, 0.55], [4.05, 1.05], [3.95, 1.2], [0.08, 1.2], [0.0, 1.0]];
    if (tipo === 'B') return [[0, 0.72]].concat(B([0, 0.72], [0.02, 0.45], [0.35, 0.42], 6), [[1.4, 0.36]], B([1.4, 0.36], [1.75, 0.05], [2.1, 0.02], 6), [[3.55, 0.03]], B([3.55, 0.03], [3.9, 0.08], [4.0, 0.4], 5), [[4.08, 1.0], [3.98, 1.2], [0.15, 1.2]], B([0.15, 1.2], [0.0, 1.1], [0, 0.72], 4));
    return [[0, 0.85]].concat(B([0, 0.85], [0.0, 0.55], [0.5, 0.48], 6), [[1.35, 0.40]], B([1.35, 0.40], [1.9, 0.02], [2.5, 0.0], 8), B([2.5, 0.0], [3.55, 0.0], [4.0, 0.38], 8), [[4.05, 0.55], [4.08, 1.0], [3.98, 1.2], [0.2, 1.2]], B([0.2, 1.2], [0.0, 1.15], [0, 0.85], 4));
  }
  /* Túnel de vento: vento de 30 m/s, chão móvel na mesma velocidade (como numa estrada), topo livre. */
  function tunel(tipo) {
    var W = 22, H = 7, x0 = 5, yTopo = H - 0.22 - 1.2;
    var pts = perfilCarro(tipo).map(function (p) { return [x0 + p[0], yTopo + p[1]]; });
    return { cfg: base({ tauMin: 0.502, largura: W, altura: H, nx: 360, termico: false, Lc: 1.2, uRef: 30, uRefFixa: true, bordas: { cima: 'livre' }, fatorU: 0.7, paleta: 'turbo', tunel: true }),
      elementos: [fonte(0.001, 0, 0.001, H, 30, 0, { nome: 'vento' }), abertura(W - 0.001, 0, W - 0.001, H),
        fonte(0.3, H - 0.001, W, H - 0.001, 30, 0, { nome: 'chão móvel (estrada)' }),
        poli(pts, { nome: 'carroceria' }),
        { tipo: 'roda', cx: x0 + 0.8, cy: H - 0.31, r: 0.31 }, { tipo: 'roda', cx: x0 + 3.3, cy: H - 0.31, r: 0.31 }] };
  }

  var lista = {
    benchmark: {
      nome: 'Validação: cilindro em canal (Schäfer e Turek 1996, caso 2D-2, Re = 100)',
      criar: function () {
        return { cfg: base({ largura: 2.2, altura: 0.41, nx: 440, nu: 1e-3, les: false, termico: false, uRef: 1, Lc: 0.1, Tinicial: null }),
          elementos: [fonte(0.001, 0, 0.001, 0.41, 1.5, 0, { perfil: 'parabolico' }), abertura(2.199, 0, 2.199, 0.41),
            { tipo: 'circulo', cx: 0.2, cy: 0.41 - 0.2, r: 0.05 }] };
      }
    },
    karman: {
      nome: 'Esteira de von Kármán atrás de um cilindro (Re = 150)',
      criar: function () {
        return { cfg: base({ largura: 3, altura: 1, nx: 360, nu: 1e-3, les: true, termico: false, Lc: 0.15 }),
          elementos: [fonte(0.001, 0, 0.001, 1, 1, 0), abertura(2.999, 0, 2.999, 1), { tipo: 'circulo', cx: 0.6, cy: 0.52, r: 0.075 }] };
      }
    },
    carro: {
      nome: 'Interior de carro: saídas de ar do painel (corte longitudinal)',
      criar: function () {
        var W = 2.9, H = 1.25;
        var teto = bezier([0.98, 0.08], [1.65, -0.02], [2.32, 0.12], 14); // curva do teto, da frente para trás
        var cabine = [[0.15, 1.2], [2.72, 1.2], [2.8, 0.78]].concat(teto.slice().reverse()).concat([[0.16, 0.6], [0.56, 0.62], [0.5, 0.86], [0.18, 0.95]]);
        var els = [
          poli(cabine, { inverter: true, nome: 'carroceria' }),
          { tipo: 'pincel', pts: teto, raio: 0.035, temp: 55, nome: 'teto aquecido pelo sol' },
          { tipo: 'retangulo', cx: 1.12, cy: 0.93, w: 0.5, h: 0.12, rot: -6, raioCanto: 0.05, nome: 'assento dianteiro' },
          { tipo: 'retangulo', cx: 1.42, cy: 0.62, w: 0.11, h: 0.58, rot: -14, raioCanto: 0.05, nome: 'encosto dianteiro' },
          { tipo: 'retangulo', cx: 2.12, cy: 0.95, w: 0.55, h: 0.12, rot: -4, raioCanto: 0.05, nome: 'banco traseiro' },
          { tipo: 'retangulo', cx: 2.5, cy: 0.66, w: 0.11, h: 0.55, rot: -16, raioCanto: 0.05, nome: 'encosto traseiro' },
          fonte(0.24, 0.612, 0.4, 0.618, 3, 40, { temp: 16, nome: 'desembaçador (jato no para-brisa)' }),
          fonte(0.54, 0.66, 0.52, 0.76, 3, 2, { temp: 16, espalhamento: 22, nome: 'saída frontal (difusa)' }),
          abertura(2.77, 0.95, 2.73, 1.15)
        ];
        return { cfg: base({ largura: W, altura: H, nx: 320, gravidade: true, T0: 35, Tinicial: 35, Lc: 1.1 }), elementos: els };
      }
    },
    furacao: {
      nome: 'Casa sob vento de furacão (corte vertical, 50 m/s com rajadas)',
      criar: function () {
        var W = 70, H = 28, chao = 28;
        return { cfg: base({ bordas: { cima: 'livre' }, fatorU: 0.75, largura: W, altura: H, nx: 320, termico: false, Lc: 9 }),
          elementos: [
            fonte(0.01, 0, 0.01, chao, 50, 0, { perfil: 'atmosferico', zref: 10, rajada: 0.25, periodo: 3, turb: 0.05, nome: 'vento' }),
            abertura(69.99, 0, 69.99, chao),
            poli([[18, chao], [18, chao - 6], [23, chao - 9.5], [28, chao - 6], [28, chao]], { nome: 'casa' }),
            poli([[17.3, chao - 5.6], [23, chao - 9.9], [28.7, chao - 5.6], [28.7, chao - 5.3], [23, chao - 9.5], [17.3, chao - 5.3]], { nome: 'beiral' }),
            { tipo: 'circulo', cx: 40, cy: chao - 8, r: 3, nome: 'copa de árvore' },
            { tipo: 'retangulo', cx: 40, cy: chao - 2.5, w: 0.6, h: 5, rot: 0, nome: 'tronco' }
          ] };
      }
    },
    planta: {
      nome: 'Planta de residência: ventilação cruzada (vista de cima)',
      criar: function () {
        var e = 0.15, els = [];
        function P(a, b, c, d) { els.push(parede(a, b, c, d, e)); }
        // contorno da casa 12 x 8 m, deslocada 2 m da borda (vento entra pela esquerda)
        var X = 9, Y = 7;
        P(X, Y, X + 12, Y); P(X + 12, Y, X + 12, Y + 3); P(X + 12, Y + 4.2, X + 12, Y + 8);
        P(X, Y + 8, X + 12, Y + 8);
        P(X, Y, X, Y + 1.5); P(X, Y + 2.7, X, Y + 5.5); P(X, Y + 6.7, X, Y + 8); // janelas na fachada oeste
        // divisórias internas com portas
        P(X + 5, Y, X + 5, Y + 2.5); P(X + 5, Y + 3.4, X + 5, Y + 8);
        P(X + 5, Y + 4.5, X + 7.5, Y + 4.5); P(X + 8.4, Y + 4.5, X + 12, Y + 4.5);
        P(X + 9, Y, X + 9, Y + 1.8); P(X + 9, Y + 2.7, X + 9, Y + 4.5);
        // diagonal (parede chanfrada do banheiro) e móveis arredondados
        els.push(parede(X + 9, Y + 4.5, X + 10.2, Y + 5.7, e)); els.push(parede(X + 10.2, Y + 5.7, X + 10.2, Y + 8, e));
        els.push({ tipo: 'retangulo', cx: X + 2.5, cy: Y + 4.3, w: 2.2, h: 0.9, rot: 0, raioCanto: 0.35, nome: 'sofá' });
        els.push({ tipo: 'circulo', cx: X + 7, cy: Y + 2, r: 0.55, nome: 'mesa' });
        els.push({ tipo: 'retangulo', cx: X + 7, cy: Y + 6.6, w: 2, h: 1.6, rot: 0, raioCanto: 0.2, nome: 'cama' });
        els.push(fonte(0.01, 0, 0.01, 22, 3, 0, { nome: 'vento externo', turb: 0.03 }));
        els.push(abertura(33.99, 0, 33.99, 22));
        return { cfg: base({ bordas: { cima: 'livre', baixo: 'livre' }, fatorU: 0.6, largura: 34, altura: 22, nx: 340, gravidade: false, termico: false, Lc: 1.2 }), elementos: els };
      }
    },
    sala: {
      nome: 'Sala com ar-condicionado e aquecedor (corte vertical)',
      criar: function () {
        var W = 5, H = 2.8;
        return { cfg: base({ largura: W, altura: H, nx: 300, gravidade: true, T0: 28, Tinicial: 28, Lc: 2.8 }),
          elementos: [
            { tipo: 'retangulo', cx: 0.22, cy: 0.35, w: 0.3, h: 0.28, rot: 0, raioCanto: 0.06, nome: 'split' },
            fonte(0.38, 0.47, 0.25, 0.52, 3, -20, { temp: 17, espalhamento: 8, nome: 'aleta do split' }),
            { tipo: 'retangulo', cx: 4.2, cy: 2.55, w: 0.8, h: 0.3, rot: 0, raioCanto: 0.05, temp: 60, nome: 'aquecedor/equipamento' },
            { tipo: 'retangulo', cx: 2.4, cy: 2.35, w: 1.4, h: 0.06, rot: 0, raioCanto: 0.02, nome: 'mesa' },
            { tipo: 'retangulo', cx: 2.4, cy: 2.6, w: 0.08, h: 0.4, rot: 0, nome: 'pé da mesa' },
            abertura(4.99, 0.7, 4.99, 1.5)
          ] };
      }
    },
    conveccao: {
      nome: 'Convecção natural: chão quente e teto frio (Rayleigh-Bénard)',
      criar: function () {
        return { cfg: base({ largura: 2, altura: 0.5, nx: 320, gravidade: true, T0: 20, Tinicial: 20, uRef: 0.2, Lc: 0.5, nu: 1.51e-5 * 40, alfa: 2.14e-5 * 40, les: false, perturbacao: 0.05 }),
          elementos: [ { tipo: 'retangulo', cx: 1, cy: 0.495, w: 2.2, h: 0.02, rot: 0, temp: 30, nome: 'chão quente' },
                       { tipo: 'retangulo', cx: 1, cy: 0.005, w: 2.2, h: 0.02, rot: 0, temp: 10, nome: 'teto frio' } ] };
      }
    },
    ventilacao: {
      nome: 'Ventilação natural: dois cômodos, porta e janelas (vista de cima)',
      criar: function () {
        return { cfg: base({ largura: 10, altura: 5, nx: 320, gravidade: false, termico: false, Lc: 1, fatorU: 0.8, paleta: 'turbo' }),
          elementos: [ parede(5, 0, 5, 5, 0.15, { nome: 'parede interna' }),
            { tipo: 'vao', x1: 5, y1: 2.9, x2: 5, y2: 3.9, esp: 0.4, fechada: false, nome: 'porta' },
            fonte(0.001, 3.6, 0.001, 4.5, 1.5, 0, { nome: 'janela do quarto (vento entra)', turb: 0.03 }),
            abertura(1.6, 0.001, 2.6, 0.001), abertura(6.6, 0.001, 7.6, 0.001), abertura(9.999, 3.6, 9.999, 4.5) ] };
      }
    },
    tunel1: { nome: 'Túnel de vento: perfil de carro 1 (caixa)', criar: function () { return tunel('A'); } },
    tunel2: { nome: 'Túnel de vento: perfil de carro 2 (arredondado)', criar: function () { return tunel('B'); } },
    tunel3: { nome: 'Túnel de vento: perfil de carro 3 (fastback com corte)', criar: function () { return tunel('C'); } },
    vazio: { nome: 'Domínio vazio', criar: function () { return { cfg: base({ largura: 4, altura: 2 }), elementos: [] }; } }
  };
  return { lista: lista, fonte: fonte, abertura: abertura, parede: parede, tunel: tunel, perfilCarro: perfilCarro };
})();
if (typeof module !== 'undefined') module.exports = Cenarios;
