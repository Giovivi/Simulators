/* Biblioteca de objetos prontos (pessoas, móveis e aparelhos de um quarto).
 *
 * O mundo é 3D e a vista é 2D. Cada modelo é descrito em 3D, em metros, por peças simples (caixas,
 * elipsoides e cilindros com eixo paralelo a x, y ou z), em coordenadas locais:
 *   x: comprimento (a frente do objeto aponta para +x), y: largura, z: altura a partir do piso.
 * Na tela aparece a projeção das peças no plano da vista; a terceira dimensão (perpendicular à tela) fica
 * guardada no elemento e pode ser consultada ponto a ponto:
 *   vista 'planta' (de cima): w é a altura acima do piso; e.base é a altura em que o objeto se apoia
 *     (0 no piso; 0,75 m sobre uma mesa, por exemplo).
 *   vista 'corte' (vertical): w é a profundidade a partir da face da frente do domínio; e.prof é a
 *     profundidade do centro do objeto. e.lado diz qual face fica de frente para a tela: 'lado' (o plano
 *     contém o comprimento) ou 'frente' (o plano contém a largura).
 * faixas(e, x, y) dá os trechos de w ocupados no ponto, fracao(e, x, y, espessura) a fração da espessura do
 * domínio ocupada, e e.z0, e.z1 a faixa total. Um tampo de mesa, por exemplo, ocupa só w de 0,72 a 0,75 m
 * na planta, e os pés de uma cama, só os cantos. Veja o LEIAME.md, seção 2.11.
 *
 * Calor: cada modelo que aquece traz a potência sensível P (W) entregue ao ar e a área de troca A (m²).
 * Enquanto a superfície do sólido tiver temperatura imposta, ela é estimada por um balanço de convecção:
 * T_s = T_ar + f_conv P / (h A), com a fração convectiva f_conv e o coeficiente de convecção natural h
 * (W/m² K). Fontes no LEIAME.md.
 *
 * Não usa APIs do navegador: funciona na página, no Web Worker e no Node.js. */
var Objetos = (function () {
  'use strict';

  // ---------------- peças ----------------
  // Todas guardam centro c e semieixos r (metade da extensão em x, y, z). No cilindro, r ao longo do eixo é
  // metade do comprimento e os outros dois são os raios da seção (elíptica, se forem diferentes).
  function caixa(x0, x1, y0, y1, z0, z1) { return { f: 'caixa', c: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], r: [Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, Math.abs(z1 - z0) / 2] }; }
  function eli(cx, cy, cz, rx, ry, rz) { return { f: 'elipsoide', c: [cx, cy, cz], r: [rx, ry, rz] }; }
  function cil(eixo, cx, cy, cz, rx, ry, rz) { return { f: 'cilindro', eixo: 'xyz'.indexOf(eixo), c: [cx, cy, cz], r: [rx, ry, rz] }; }
  function par(f) { return [f(-1), f(1)]; } // peça repetida dos dois lados (y negativo e positivo)

  // ---------------- modelos ----------------
  // calor: P = potência total (W), sens = parcela sensível (W), conv = fração convectiva da parcela sensível,
  // A = área de troca (m²), h = coeficiente de convecção natural (W/m² K). Valores e fontes no LEIAME.md.
  var PESSOA = 'Corpo adulto com 1,70 m de estatura, perto do percentil 50 de adultos (Tilley, 2002; Panero e Zelnik, 1979).';
  var M = {
    'pessoa-em-pe': {
      nome: 'Pessoa em pé', cor: '#e8c4a0', material: 'corpo', massa: 70,
      descricao: PESSOA + ' Em pé, atividade leve: cerca de 130 W no total, 75 W sensíveis (ASHRAE, 2017, cap. 18, tab. 1).',
      calor: { P: 130, sens: 75, conv: 0.42, A: 1.9, h: 3.4 },
      pecas: [].concat(
        par(function (s) { return cil('z', 0, 0.1 * s, 0.43, 0.075, 0.075, 0.43); }),        // pernas
        par(function (s) { return caixa(-0.06, 0.2, 0.1 * s - 0.045, 0.1 * s + 0.045, 0, 0.07); }), // pés
        [cil('z', 0, 0, 1.12, 0.12, 0.17, 0.3)],                                              // tronco
        [eli(0, 0, 1.38, 0.11, 0.23, 0.08)],                                                  // ombros
        par(function (s) { return cil('z', 0, 0.235 * s, 1.1, 0.045, 0.045, 0.3); }),         // braços
        [cil('z', 0, 0, 1.47, 0.055, 0.055, 0.05), eli(0.01, 0, 1.585, 0.1, 0.08, 0.115)])     // pescoço e cabeça
    },
    'pessoa-sentada': {
      nome: 'Pessoa sentada', cor: '#e8c4a0', material: 'corpo', massa: 70,
      descricao: PESSOA + ' Sentada, com o assento a 0,45 m; use junto com a cadeira. Em repouso ou trabalho leve: cerca de 100 W no total, 70 W sensíveis (ASHRAE, 2017, cap. 18, tab. 1).',
      calor: { P: 100, sens: 70, conv: 0.42, A: 1.8, h: 3.3 },
      pecas: [].concat(
        par(function (s) { return cil('x', 0.17, 0.1 * s, 0.53, 0.23, 0.08, 0.075); }),       // coxas
        par(function (s) { return cil('z', 0.4, 0.1 * s, 0.29, 0.06, 0.06, 0.23); }),         // canelas
        par(function (s) { return caixa(0.36, 0.6, 0.1 * s - 0.045, 0.1 * s + 0.045, 0, 0.07); }), // pés
        [cil('z', -0.08, 0, 0.77, 0.12, 0.17, 0.3)],                                          // tronco
        [eli(-0.08, 0, 1.02, 0.11, 0.23, 0.08)],                                              // ombros
        par(function (s) { return cil('z', -0.06, 0.235 * s, 0.88, 0.045, 0.045, 0.15); }),   // braços
        par(function (s) { return cil('x', 0.08, 0.235 * s, 0.75, 0.15, 0.04, 0.04); }),      // antebraços
        [cil('z', -0.08, 0, 1.1, 0.055, 0.055, 0.05), eli(-0.07, 0, 1.215, 0.1, 0.08, 0.115)])
    },
    'pessoa-deitada': {
      nome: 'Pessoa deitada', cor: '#e8c4a0', material: 'corpo', massa: 70, sobre: true,
      descricao: PESSOA + ' Deitada de costas, com a cabeça em x negativo. Ponha sobre a cama. Dormindo: 0,7 met, cerca de 40 W/m² ou 70 W no total (ASHRAE, 2017, cap. 9, tab. 4); a parcela sensível de 50 W é estimada.',
      calor: { P: 70, sens: 50, conv: 0.42, A: 1.0, h: 3.0 }, // cerca de metade do corpo encostada no colchão ou coberta
      pecas: [].concat(
        [eli(-0.76, 0, 0.18, 0.115, 0.08, 0.1)],                                              // cabeça, apoiada num travesseiro de 8 cm
        [cil('x', -0.33, 0, 0.11, 0.3, 0.17, 0.11), eli(-0.6, 0, 0.1, 0.08, 0.23, 0.09)],      // tronco e ombros
        par(function (s) { return cil('x', -0.3, 0.235 * s, 0.07, 0.3, 0.045, 0.045); }),     // braços
        par(function (s) { return cil('x', 0.42, 0.1 * s, 0.08, 0.43, 0.075, 0.075); }),      // pernas
        par(function (s) { return caixa(0.83, 0.9, 0.1 * s - 0.045, 0.1 * s + 0.045, 0, 0.2); })) // pés
    },
    'cama-casal': {
      nome: 'Cama de casal', cor: '#b9a27f', material: 'colchao',
      descricao: 'Colchão de casal padrão (1,38 × 1,88 m) sobre base box, com cabeceira. Topo do colchão a 0,62 m; vão livre de 0,10 m embaixo, entre os pés.',
      pecas: [].concat(
        [caixa(0, 1.88, -0.69, 0.69, 0.1, 0.4), caixa(0, 1.88, -0.69, 0.69, 0.4, 0.62)],       // base e colchão
        par(function (s) { return caixa(0.02, 0.1, 0.69 * s - 0.04 * s - 0.04, 0.69 * s - 0.04 * s + 0.04, 0, 0.1); }),
        par(function (s) { return caixa(1.78, 1.86, 0.69 * s - 0.04 * s - 0.04, 0.69 * s - 0.04 * s + 0.04, 0, 0.1); }),
        [caixa(-0.05, 0, -0.72, 0.72, 0, 1.1)],                                               // cabeceira
        par(function (s) { return eli(0.17, 0.33 * s, 0.66, 0.13, 0.3, 0.04); }))             // travesseiros (8 cm de altura)
    },
    'cama-solteiro': {
      nome: 'Cama de solteiro', cor: '#b9a27f', material: 'colchao',
      descricao: 'Colchão de solteiro padrão (0,88 × 1,88 m) sobre base box, com cabeceira. Topo do colchão a 0,62 m; vão livre de 0,10 m embaixo, entre os pés.',
      pecas: [].concat(
        [caixa(0, 1.88, -0.44, 0.44, 0.1, 0.4), caixa(0, 1.88, -0.44, 0.44, 0.4, 0.62)],
        par(function (s) { return caixa(0.02, 0.1, 0.36 * s - 0.04, 0.36 * s + 0.04, 0, 0.1); }),
        par(function (s) { return caixa(1.78, 1.86, 0.36 * s - 0.04, 0.36 * s + 0.04, 0, 0.1); }),
        [caixa(-0.05, 0, -0.47, 0.47, 0, 1.0), eli(0.17, 0, 0.66, 0.13, 0.3, 0.04)])
    },
    'guarda-roupa': {
      nome: 'Guarda-roupa', icone: 'frente', material: 'madeira', cor: '#a68a64',
      descricao: 'Armário de 1,60 m de largura, 0,58 m de profundidade e 2,20 m de altura, fechado, sobre rodapé de 5 cm. A frente (portas) aponta para +x.',
      pecas: [caixa(-0.29, 0.29, -0.8, 0.8, 0.05, 2.2), caixa(-0.25, 0.25, -0.76, 0.76, 0, 0.05)]
    },
    'criado-mudo': {
      nome: 'Criado-mudo', material: 'madeira', cor: '#a68a64',
      descricao: 'Mesa de cabeceira de 0,45 × 0,40 m e 0,55 m de altura, com gavetas e pés de 0,10 m.',
      pecas: [].concat([caixa(-0.2, 0.2, -0.225, 0.225, 0.1, 0.55)],
        par(function (s) { return caixa(-0.19, -0.15, 0.21 * s - 0.02, 0.21 * s + 0.02, 0, 0.1); }),
        par(function (s) { return caixa(0.15, 0.19, 0.21 * s - 0.02, 0.21 * s + 0.02, 0, 0.1); }))
    },
    'escrivaninha': {
      nome: 'Escrivaninha', icone: 'frente', material: 'madeira', cor: '#a68a64',
      descricao: 'Mesa de trabalho de 1,20 × 0,60 m com tampo de 3 cm a 0,75 m do piso (altura usual de mesas de trabalho; Panero e Zelnik, 1979) e painéis laterais de 2 cm. A frente (lado da pessoa) aponta para +x.',
      pecas: [].concat([caixa(-0.3, 0.3, -0.6, 0.6, 0.72, 0.75)],
        par(function (s) { return caixa(-0.3, 0.3, 0.6 * s - 0.03 * s - 0.01, 0.6 * s - 0.03 * s + 0.01, 0, 0.72); }),
        [caixa(-0.3, -0.28, -0.57, 0.57, 0.35, 0.72)])                                        // painel do fundo
    },
    'cadeira': {
      nome: 'Cadeira', material: 'madeira', cor: '#8f7a5c',
      descricao: 'Cadeira com assento de 0,45 × 0,45 m a 0,45 m do piso e encosto até 0,90 m. A frente aponta para +x.',
      pecas: [].concat([caixa(-0.225, 0.225, -0.225, 0.225, 0.42, 0.46), caixa(-0.225, -0.2, -0.21, 0.21, 0.46, 0.9)],
        par(function (s) { return caixa(-0.225, -0.195, 0.195 * s - 0.015, 0.195 * s + 0.015, 0, 0.42); }),
        par(function (s) { return caixa(0.195, 0.225, 0.195 * s - 0.015, 0.195 * s + 0.015, 0, 0.42); }))
    },
    'rack-tv': {
      nome: 'Rack de TV', icone: 'frente', material: 'madeira', cor: '#a68a64',
      descricao: 'Móvel baixo de 1,60 × 0,40 m e 0,50 m de altura, com pés de 0,12 m.',
      pecas: [].concat([caixa(-0.2, 0.2, -0.8, 0.8, 0.12, 0.5)],
        par(function (s) { return caixa(-0.18, -0.14, 0.76 * s - 0.02, 0.76 * s + 0.02, 0, 0.12); }),
        par(function (s) { return caixa(0.14, 0.18, 0.76 * s - 0.02, 0.76 * s + 0.02, 0, 0.12); }))
    },
    'notebook': {
      nome: 'Notebook', cor: '#c9ced8', material: 'eletronico', massa: 2, sobre: true,
      descricao: 'Notebook de 15 polegadas aberto: base de 0,36 × 0,25 × 0,02 m e tela de 0,22 m de altura, representada na vertical. Ponha sobre a mesa. Em uso comum, cerca de 30 W (de 15 a 60 W, conforme a carga; Hosni e Beck, 2010).',
      calor: { P: 30, sens: 30, conv: 0.8, A: 0.25, h: 5 },
      pecas: [caixa(-0.125, 0.125, -0.18, 0.18, 0, 0.02), caixa(-0.125, -0.115, -0.18, 0.18, 0.02, 0.24)]
    },
    'monitor': {
      nome: 'Monitor', icone: 'frente', cor: '#c9ced8', material: 'eletronico', massa: 4, sobre: true,
      descricao: 'Monitor LCD de 24 polegadas (painel de 0,54 × 0,33 m) sobre pé. Ponha sobre a mesa. Cerca de 30 W ligado (de 20 a 60 W conforme o modelo e o brilho; Hosni e Beck, 2010).',
      calor: { P: 30, sens: 30, conv: 0.8, A: 0.4, h: 5 },
      pecas: [caixa(-0.09, 0.09, -0.11, 0.11, 0, 0.015), caixa(-0.05, -0.02, -0.03, 0.03, 0.015, 0.14), caixa(-0.05, 0, -0.27, 0.27, 0.12, 0.45)]
    },
    'televisor': {
      nome: 'Televisor', icone: 'frente', cor: '#c9ced8', material: 'eletronico', massa: 12, sobre: true,
      descricao: 'Televisor LED de 50 polegadas (painel de 1,12 × 0,65 m) sobre pé. Ponha sobre o rack. Cerca de 80 W ligado (estimativa: valor típico de etiquetas de consumo para esse tamanho).',
      calor: { P: 80, sens: 80, conv: 0.7, A: 1.4, h: 4 },
      pecas: [caixa(-0.11, 0.11, -0.2, 0.2, 0, 0.02), caixa(-0.04, -0.01, -0.04, 0.04, 0.02, 0.1), caixa(-0.05, 0.03, -0.56, 0.56, 0.08, 0.73)]
    },
    'aquecedor-oleo': {
      nome: 'Aquecedor a óleo', cor: '#d9dde4', material: 'eletronico', massa: 9,
      descricao: 'Radiador elétrico a óleo de 0,60 m de comprimento, 0,15 m de largura e 0,65 m de altura, sobre rodízios. Na potência máxima, 1500 W.',
      calor: { P: 1500, sens: 1500, conv: 0.6, A: 2.5, h: 7 },
      pecas: [].concat([caixa(-0.3, 0.3, -0.075, 0.075, 0.1, 0.65)],
        par(function (s) { return eli(0.25 * s, 0, 0.04, 0.035, 0.035, 0.04); }),
        [caixa(-0.3, 0.3, -0.13, 0.13, 0.06, 0.1)].map(function (p) { p.r[0] = 0.04; p.c[0] = 0; return p; })) // base dos rodízios
    }
  };
  var CATEGORIAS = [
    { id: 'pessoas', nome: 'Pessoas', modelos: ['pessoa-em-pe', 'pessoa-sentada', 'pessoa-deitada'],
      dica: 'Pessoas com corpo em escala real e calor do metabolismo.' },
    { id: 'moveis', nome: 'Móveis', modelos: ['cama-casal', 'cama-solteiro', 'guarda-roupa', 'criado-mudo', 'escrivaninha', 'cadeira', 'rack-tv'],
      dica: 'Móveis de quarto em escala real. Não aquecem o ar: as superfícies são isoladas.' },
    { id: 'aparelhos', nome: 'Aparelhos', modelos: ['notebook', 'monitor', 'televisor', 'aquecedor-oleo'],
      dica: 'Aparelhos elétricos em escala real, com a potência que viram calor.' }
  ];

  // dimensões e centro em planta de cada modelo (as peças são deslocadas para o centro da planta ficar na origem)
  Object.keys(M).forEach(function (id) {
    var m = M[id], b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    m.id = id;
    m.pecas.forEach(function (p) { for (var k = 0; k < 3; k++) { b[k] = Math.min(b[k], p.c[k] - p.r[k]); b[k + 3] = Math.max(b[k + 3], p.c[k] + p.r[k]); } });
    var mx = (b[0] + b[3]) / 2, my = (b[1] + b[4]) / 2;
    m.pecas.forEach(function (p) { p.c[0] -= mx; p.c[1] -= my; });
    m.dim = [b[3] - b[0], b[4] - b[1], b[5]]; // comprimento, largura, altura
  });

  // ---------------- vista 2D e terceira dimensão ----------------
  /* Eixos da vista: k é o eixo local que sai do plano da tela (a terceira dimensão); u fica na horizontal da
   * tela e v na outra direção (na planta, para baixo na tela; no corte, a altura). */
  function eixos(e) {
    if (e.vista === 'planta') return { k: 2, u: 0, v: 1 };
    return e.lado === 'frente' ? { k: 0, u: 1, v: 2 } : { k: 1, u: 0, v: 2 };
  }
  // posição w, na terceira dimensão, do zero local do eixo k: na planta, altura da base acima do piso;
  // no corte, profundidade do centro do objeto medida a partir da face da frente do domínio
  function origemW(e) { return e.vista === 'planta' ? e.base || 0 : e.prof || 0; }
  /* Projeção de cada peça no plano da vista, em metros na cena: lista de { t, cx, cy, a, b, rot, p },
   * retângulo (semilados a, b) ou elipse (semieixos a, b), girado de rot graus no sentido anti-horário na
   * tela, como o retângulo comum; p é a peça 3D. Guardada no elemento fora da enumeração (não vai para o
   * arquivo nem para o Web Worker) e refeita quando algo muda. */
  function formas(e) {
    var chave = [e.modelo, e.vista, e.lado, e.rot, e.espelhar, e.cx, e.cy].join('|');
    if (e._formas && e._formas.chave === chave) return e._formas.lista;
    var m = M[e.modelo], lista = [];
    if (m) {
      var x = eixos(e), sx = e.espelhar ? -1 : 1, planta = e.vista === 'planta';
      var rot = planta ? e.rot || 0 : 0, a = rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
      m.pecas.forEach(function (p) {
        var ret = p.f === 'caixa' || (p.f === 'cilindro' && p.eixo !== x.k);
        var u = sx * p.c[x.u], v = p.c[x.v], q = { t: ret ? 'r' : 'e', a: p.r[x.u], b: p.r[x.v], rot: rot, p: p };
        if (planta) { q.cx = e.cx + u * c + v * s; q.cy = e.cy - u * s + v * c; }
        else { q.cx = e.cx + u; q.cy = e.cy - v; } // corte: v é a altura e e.cy é o piso do objeto
        lista.push(q);
      });
    }
    if (!Object.getOwnPropertyDescriptor(e, '_formas')) Object.defineProperty(e, '_formas', { value: null, configurable: true, writable: true });
    e._formas = { chave: chave, lista: lista };
    return lista;
  }
  // coordenadas locais (du, dv) normalizadas pelos semieixos da forma; dentro quando |du| <= 1 e |dv| <= 1 (retângulo)
  // ou du² + dv² <= 1 (elipse)
  function local(q, x, y) {
    var a = q.rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), lx = x - q.cx, ly = y - q.cy;
    return [(lx * c - ly * s) / q.a, (lx * s + ly * c) / q.b];
  }
  function dentro(q, l) { return q.t === 'r' ? Math.abs(l[0]) <= 1 && Math.abs(l[1]) <= 1 : l[0] * l[0] + l[1] * l[1] <= 1; }
  // ponto (x, y) dentro da projeção do objeto
  function ocupa(e, x, y) {
    var L = formas(e);
    for (var i = 0; i < L.length; i++) if (dentro(L[i], local(L[i], x, y))) return true;
    return false;
  }
  /* Faixas ocupadas na terceira dimensão no ponto (x, y) da vista: lista ordenada de [w0, w1] em metros, já
   * unidas, em que w é a altura acima do piso (planta) ou a profundidade a partir da face da frente (corte).
   * Cada peça contribui com a corda que a reta perpendicular à tela faz dentro dela: a extensão inteira numa
   * caixa ou num cilindro de eixo perpendicular à tela; 2 r_k sqrt(1 - d²) numa elipse ou num cilindro deitado,
   * com d a distância normalizada ao eixo. */
  function faixas(e, x, y) {
    var L = formas(e), k = eixos(e).k, w0 = origemW(e), iv = [];
    for (var i = 0; i < L.length; i++) {
      var q = L[i], l = local(q, x, y); if (!dentro(q, l)) continue;
      var p = q.p, meia = p.r[k];
      if (p.f === 'elipsoide') meia *= Math.sqrt(Math.max(0, 1 - l[0] * l[0] - l[1] * l[1]));
      else if (p.f === 'cilindro' && p.eixo !== k) meia *= Math.sqrt(Math.max(0, 1 - (p.eixo === eixos(e).u ? l[1] * l[1] : l[0] * l[0])));
      if (meia > 0) iv.push([w0 + p.c[k] - meia, w0 + p.c[k] + meia]);
    }
    iv.sort(function (a, b) { return a[0] - b[0]; });
    var r = [];
    iv.forEach(function (f) { var u = r[r.length - 1]; if (u && f[0] <= u[1]) u[1] = Math.max(u[1], f[1]); else r.push(f.slice()); });
    return r;
  }
  // fração da espessura (m) ocupada no ponto (x, y): soma das faixas dentro de [0, espessura], dividida por ela
  function fracao(e, x, y, espessura) {
    var F = faixas(e, x, y), s = 0;
    F.forEach(function (f) { s += Math.max(0, Math.min(espessura, f[1]) - Math.max(0, f[0])); });
    return espessura > 0 ? Math.min(1, s / espessura) : 0;
  }
  // faixa total do objeto na terceira dimensão [z0, z1] (m), guardada no elemento como e.z0 e e.z1
  function extensaoW(e) {
    var m = M[e.modelo], k = eixos(e).k, w0 = origemW(e), b = [Infinity, -Infinity];
    m.pecas.forEach(function (p) { b[0] = Math.min(b[0], p.c[k] - p.r[k]); b[1] = Math.max(b[1], p.c[k] + p.r[k]); });
    return [Math.round((w0 + b[0]) * 1e4) / 1e4, Math.round((w0 + b[1]) * 1e4) / 1e4];
  }
  function atualizarExtensao(e) { var z = extensaoW(e); e.z0 = z[0]; e.z1 = z[1]; }
  function caixaObjeto(e) {
    var b = [Infinity, Infinity, -Infinity, -Infinity];
    formas(e).forEach(function (q) {
      var a = q.rot * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
      var hw = q.a * c + q.b * s, hh = q.a * s + q.b * c;
      b[0] = Math.min(b[0], q.cx - hw); b[1] = Math.min(b[1], q.cy - hh); b[2] = Math.max(b[2], q.cx + hw); b[3] = Math.max(b[3], q.cy + hh);
    });
    return isFinite(b[0]) ? b : [e.cx, e.cy, e.cx, e.cy];
  }
  // topo (maior w) do objeto no ponto (x, y), ou -Infinity fora dele; serve para apoiar um objeto sobre outro na planta
  function topo(e, x, y) { var F = faixas(e, x, y); return F.length ? F[F.length - 1][1] : -Infinity; }

  // ---------------- calor ----------------
  // Elevação da temperatura da superfície sobre o ar por convecção natural: f_conv P / (h A), em kelvin.
  function elevacao(m, P) { var q = m.calor; return q ? q.conv * P / (q.h * q.A) : 0; }
  function tempSuperficie(e, T0) { var m = M[e.modelo]; return Math.round((T0 + elevacao(m, e.potencia || 0)) * 10) / 10; }

  /* Elemento novo do modelo id na posição (x, y) da vista. Na planta, (x, y) é o centro da planta do objeto;
   * no corte, x é o centro e y é o piso do objeto. espessura: extensão do domínio na terceira dimensão (m). */
  function novo(id, vista, x, y, T0, espessura) {
    var m = M[id], e = { tipo: 'objeto', modelo: id, nome: m.nome, vista: vista, cx: x, cy: y, rot: 0, espelhar: false };
    if (vista === 'planta') e.base = 0; else { e.lado = 'lado'; e.prof = Math.round((espessura > 0 ? espessura / 2 : m.dim[1] / 2) * 1000) / 1000; }
    if (m.material) e.material = m.material;
    if (m.massa) e.massa = m.massa;
    if (m.calor) { e.potencia = m.calor.sens; e.areaTroca = m.calor.A; e.temp = tempSuperficie(e, T0); } else e.temp = null;
    atualizarExtensao(e);
    return e;
  }

  return { MODELOS: M, CATEGORIAS: CATEGORIAS, formas: formas, ocupa: ocupa, faixas: faixas, fracao: fracao, topo: topo,
    caixa: caixaObjeto, atualizarExtensao: atualizarExtensao, novo: novo, tempSuperficie: tempSuperficie, elevacao: elevacao };
})();
if (typeof module !== 'undefined') module.exports = Objetos;
