/* Cenários prontos. Coordenadas em metros, y para baixo, origem no canto superior esquerdo. */
var Cenarios = (function () {
  'use strict';
  var Carros = typeof module !== 'undefined' ? require('./carros.js') : window.Carros;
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
            { tipo: 'retangulo', cx: 2.4, cy: 2.59, w: 0.08, h: 0.42, rot: 0, nome: 'pé da mesa' },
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
    golfVerao: {
      nome: 'Carro: VW Golf, ar-condicionado após o carro ficar no sol (corte pelo motorista)',
      criar: function () { // temperaturas iniciais de Vanos et al. (2018): ar 47 °C, painel 69 °C, bancos 51 °C
        return Carros.cena({ modelo: 'golf', ocupantes: ['motorista'], saidas: { painel: 4, desemb: 2 }, tempAr: 10,
          T0: 38, Tinicial: 47, tempPainel: 69, tempBanco: 51, tempPessoa: 34, tempRoupa: 32 });
      }
    },
    corollaInverno: {
      nome: 'Carro: Toyota Corolla, desembaçamento do para-brisa no inverno (corte pelo motorista)',
      criar: function () {
        return Carros.cena({ modelo: 'corolla', ocupantes: ['motorista', 'passageiro de trás'], saidas: { desemb: 4 }, tempAr: 40,
          T0: 5, Tinicial: 5, tempVidro: 2, tempPessoa: 34, tempRoupa: 25 });
      }
    },
    compassVerao: {
      nome: 'Carro: Jeep Compass, ventilação com motorista e passageiro de trás (corte pelo motorista)',
      criar: function () {
        return Carros.cena({ modelo: 'compass', ocupantes: ['motorista', 'passageiro de trás'], saidas: { painel: 4, angPainel: 8 }, tempAr: 14,
          T0: 32, Tinicial: 32, tempPessoa: 34, tempRoupa: 32 });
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
