/* Habitáculos de carros reais em corte longitudinal 2D (plano vertical que passa pelo eixo do motorista).
 *
 * As medidas publicadas pelos fabricantes (comprimento, altura, entre-eixos, espaço para cabeça e para
 * pernas, na norma SAE J1100) definem a posição dos ocupantes e do teto. O que não é publicado
 * (altura do assento, inclinação do para-brisa, posição do painel) é estimado com valores típicos e
 * está marcado como estimativa. Fontes e simplificações no LEIAME.md, seção 6.
 *
 * Sistema do carro (milímetros): X para trás a partir do eixo dianteiro, Z para cima a partir do chão.
 * A cena do simulador usa metros, x para a direita (para trás do carro) e y para baixo. */
var Carros = (function () {
  'use strict';
  var GRAU = Math.PI / 180, COS8 = Math.cos(8 * GRAU), SIN8 = Math.sin(8 * GRAU);
  var POL = 25.4; // milímetros por polegada

  /* Dados por modelo. Medidas em polegadas, como publicadas (EPA/SAE J1100), convertidas abaixo.
   *   alt: altura total; ee: distância entre eixos; cabF/cabT: espaço para a cabeça (H61/H63);
   *   pernaF/pernaT: espaço para as pernas (L34/L51).
   * Estimativas (mm e graus): h30F/h30T altura do ponto H acima do assoalho; para: inclinação do
   * para-brisa em relação à vertical; quedaTeto: quanto o forro desce entre a cabeça do motorista e a
   * do passageiro de trás; tras: forma da traseira. */
  var MODELOS = {
    golf: { nome: 'Volkswagen Golf GTI (7ª geração, hatch)', alt: 57.8, ee: 103.6, cabF: 38.4, cabT: 38.1, pernaF: 41.2, pernaT: 35.6,
      h30F: 280, para: 60, quedaTeto: 35, tras: 'hatch', vidroTras: 42, recuoBancoT: 280, porta: 650 },
    corolla: { nome: 'Toyota Corolla (12ª geração, sedã)', alt: 56.5, ee: 106.3, cabF: 38.3, cabT: 37.1, pernaF: 42.0, pernaT: 34.8,
      h30F: 260, para: 62, quedaTeto: 55, tras: 'seda', vidroTras: 64, recuoBancoT: 320 },
    compass: { nome: 'Jeep Compass (2ª geração, SUV)', alt: 64.8, ee: 103.8, cabF: 39.2, cabT: 38.5, pernaF: 41.2, pernaT: 38.3,
      h30F: 340, para: 57, quedaTeto: 25, tras: 'suv', vidroTras: 25, recuoBancoT: 260, porta: 900 }
  };

  // ponto de dobra entre duas barras (quadril-joelho-tornozelo), com o joelho para cima
  function joelho(H, A, coxa, canela) {
    var dx = A[0] - H[0], dz = A[1] - H[1], d = Math.min(Math.hypot(dx, dz), coxa + canela - 1);
    var a = (coxa * coxa - canela * canela + d * d) / (2 * d), h = Math.sqrt(Math.max(0, coxa * coxa - a * a));
    var ux = dx / d, uz = dz / d, mx = H[0] + a * ux, mz = H[1] + a * uz;
    var k1 = [mx - h * uz, mz + h * ux], k2 = [mx + h * uz, mz - h * ux];
    return k1[1] > k2[1] ? k1 : k2;
  }

  /* Monta a geometria em mm. Retorna pontos-chave e listas de formas. */
  function geometria(m) {
    var g = {}, H = m.alt * POL, EE = m.ee * POL;
    var dF = m.cabF * POL - 102, dT = m.cabT * POL - 102; // H61: distância do ponto H ao forro + 102 mm
    var tetoF = H - 35;                                     // forro: chapa do teto + forro, cerca de 35 mm (estimado)
    var hF = [0, tetoF - dF * COS8];                        // ponto H do motorista (X definido adiante)
    var piso = hF[1] - m.h30F;
    var tetoT = tetoF - m.quedaTeto, hTz = tetoT - dT * COS8, h30T = hTz - piso;
    // pernas: L34/L51 = distância do tornozelo ao ponto H + 254 mm; tornozelo a 90 mm do assoalho
    var pernaF = m.pernaF * POL - 254, pernaT = m.pernaT * POL - 254;
    var horF = Math.sqrt(pernaF * pernaF - Math.pow(m.h30F - 90, 2)), horT = Math.sqrt(pernaT * pernaT - Math.pow(h30T - 90, 2));
    var hTx = EE - m.recuoBancoT;                // ponto H traseiro à frente do eixo traseiro (estimado)
    var tornT = hTx - horT;                      // tornozelo do passageiro de trás
    hF[0] = tornT - 200;                         // pé de trás passa 200 mm atrás do ponto H dianteiro (estimado)
    var tornF = hF[0] - horF;
    var hT = [hTx, hTz];
    // para-brisa: borda superior 420 mm à frente do ponto H do motorista; base (capô) 430 mm acima dele
    var cap = [0, hF[1] + 430], topoPB = [hF[0] - 420, tetoF - 15];
    cap[0] = topoPB[0] - (topoPB[1] - cap[1]) * Math.tan(m.para * GRAU);
    var painelX = hF[0] - 700, painelZ = cap[1] - 50;
    g.H = H; g.piso = piso; g.hF = hF; g.hT = hT; g.h30T = h30T; g.tornF = [tornF, piso + 110]; g.tornT = [tornT, piso + 110]; // tornozelo a 110 mm: pés 65 mm acima do assoalho (ver LEIAME)
    g.capo = cap; g.topoPB = topoPB; g.painel = [painelX, painelZ]; g.tetoF = tetoF; g.tetoT = tetoT;

    // contorno do habitáculo, sentido horário visto de lado (frente à esquerda)
    var c = [];
    c.push([tornF - 230, piso + 260]);                     // parede corta-fogo, embaixo do painel
    c.push([tornF - 90, piso]);                            // fim do apoio inclinado dos pés
    c.push([hTx - 330, piso]);                             // assoalho até a base do banco traseiro
    c.push([hTx - 300, hTz - 210]); c.push([hTx + 120, hTz - 210]); // degrau sob o banco traseiro
    if (m.tras === 'seda') {
      // atrás do encosto traseiro fica a divisória do porta-malas; em cima dela, a tampa traseira (bagagito)
      var zTampa = hTz + 610;
      c.push([hTx + 170, hTz - 120]); c.push([hTx + 280, zTampa - 40]);
      var topoVT = [hTx + dT * SIN8 + 260, tetoT - 40];  // o vidro traseiro começa logo atrás da cabeça do passageiro
      var baseVT = [topoVT[0] + (topoVT[1] - zTampa) * Math.tan(m.vidroTras * GRAU), zTampa];
      c.push([hTx + 300, zTampa]); c.push(baseVT); c.push(topoVT);
      g.vidroT = [baseVT, topoVT];
      g.fimTeto = topoVT;
      // saída por uma grade na tampa traseira (bagagito): o ar segue pelo porta-malas até as válvulas de alívio
      g.saida = [[hTx + 420, zTampa], [hTx + 540, zTampa]];
    } else {
      var piso3 = hTz - 210, fundo = hTx + m.porta;          // assoalho do porta-malas e tampa
      c.push([fundo, piso3]);
      var cint = [fundo + 30, hTz + 420];                     // linha da cintura na tampa traseira
      c.push(cint);
      var topoT = [cint[0] - (tetoT - 30 - cint[1]) * Math.tan(m.vidroTras * GRAU), tetoT - 30];
      c.push(topoT); g.vidroT = [cint, topoT]; g.fimTeto = topoT;
      g.saida = [[fundo - 1, piso3 + 40], [fundo + 4, piso3 + 160]];
    }
    // teto: curva do fim do teto até o topo do para-brisa passando pelas duas linhas de cabeça
    var pT = [hTx + dT * SIN8, tetoT], pF = [hF[0] + dF * SIN8, tetoF];
    var teto = [g.fimTeto].concat(curva(g.fimTeto, pT, pF, topoPB));
    for (var i = 1; i < teto.length; i++) c.push(teto[i]);
    g.teto = teto;
    c.push(cap);                                            // para-brisa
    c.push([cap[0] + 60, cap[1] - 25]);                     // começo do painel
    c.push([painelX + 120, painelZ]); c.push([painelX, painelZ - 60]); // topo do painel e quina
    c.push([painelX + 15, painelZ - 200]);                  // face do painel (saídas de ar)
    c.push([painelX - 60, painelZ - 250]);                  // parte de baixo do painel (frente dos joelhos)
    c.push([tornF - 230, painelZ - 250]);
    g.baixoPainel = painelZ - 250;
    g.contorno = c;
    return g;
  }
  // curva suave (Catmull-Rom) entre quatro pontos, da traseira para a frente
  function curva(a, b, c2, d) {
    var p = [a, b, c2, d], out = [];
    for (var s = 0; s < 3; s++) {
      var p0 = p[Math.max(0, s - 1)], p1 = p[s], p2 = p[s + 1], p3 = p[Math.min(3, s + 2)];
      for (var k = 1; k <= 6; k++) {
        var t = k / 6, t2 = t * t, t3 = t2 * t;
        out.push([0, 1].map(function (j) {
          return 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3);
        }));
      }
    }
    return out;
  }

  /* Ocupante sentado (adulto de estatura média), em mm a partir do ponto H.
   * Tronco inclinado com o encosto; cabeça na linha de 8° da norma; coxa 440 mm e canela 450 mm. */
  function ocupante(H, tornozelo, encosto) {
    var a = encosto * GRAU, dir = [Math.sin(a), Math.cos(a)];
    var ombro = [H[0] + dir[0] * 470, H[1] + dir[1] * 470];
    var cabeca = [H[0] + 690 * SIN8, H[1] + 690 * COS8];
    var j = joelho(H, tornozelo, 440, 450);
    return { tronco: [[H[0] + dir[0] * 90, H[1] + dir[1] * 90], ombro], pescoco: [ombro, cabeca], cabeca: cabeca,
      coxa: [H, j], canela: [j, tornozelo] };
  }
  /* Banco: almofada e encosto como retângulos arredondados; encosto inclinado 25° (estimado). */
  function banco(H, encosto, larguraAlmofada) { // apoio de cabeça cerca de 60 mm atrás da cabeça
    var a = encosto * GRAU, n = [Math.cos(a), -Math.sin(a)], d = [Math.sin(a), Math.cos(a)];
    var off = 120 + 55; // tronco (raio 115) + metade da espessura do encosto
    var enc = [H[0] + n[0] * off + d[0] * 300, H[1] + n[1] * off + d[1] * 300]; // de 0 a 600 mm ao longo do tronco
    var apoio = [H[0] + 690 * SIN8 + 95 + 60 + 50, H[1] + 690 * COS8 - 60];
    // rot anti-horário na tela (Cena.ocupa); x cresce para trás, então ângulo negativo inclina o topo para trás
    // e levanta a frente da almofada
    return { almofada: { c: [H[0] - larguraAlmofada / 2 + 120, H[1] - 140], w: larguraAlmofada, h: 100, rot: -10 }, // embaixo fica o vão por onde passam os pés de trás
      encosto: { c: enc, w: 110, h: 600, rot: -encosto }, apoio: { c: apoio, w: 100, h: 210, rot: -8 } };
  }

  /* Monta a cena do simulador. op: { modelo, ocupantes, saidas: { painel, desemb, pes }, tempAr, T0, Tinicial,
   * tempPainel, tempVidro, tempPessoa, tempRoupa, nome } */
  function cena(op) {
    var m = MODELOS[op.modelo], g = geometria(m), els = [];
    var xs = g.contorno.map(function (p) { return p[0]; }), zs = g.contorno.map(function (p) { return p[1]; });
    var margem = 40, X0 = Math.min.apply(null, xs) - margem, Z1 = Math.max.apply(null, zs) + margem;
    var W = (Math.max.apply(null, xs) + margem - X0) / 1000, Hd = (Z1 - (Math.min.apply(null, zs) - margem)) / 1000;
    function P(p) { return [(p[0] - X0) / 1000, (Z1 - p[1]) / 1000]; }
    function ret(o, nome, temp) {
      var c = P(o.c), e = { tipo: 'retangulo', cx: c[0], cy: c[1], w: o.w / 1000, h: o.h / 1000, rot: o.rot, raioCanto: Math.min(o.w, o.h) / 2000, nome: nome };
      if (temp != null) e.temp = temp; return e;
    }
    function pincel(pts, raio, nome, temp) { var e = { tipo: 'pincel', pts: pts.map(P), raio: raio / 1000, nome: nome }; if (temp != null) e.temp = temp; return e; }

    els.push({ tipo: 'poligono', pts: g.contorno.map(P), inverter: true, nome: 'carroceria' });
    if (op.tempPainel != null) els.push(pincel([[g.capo[0] + 60, g.capo[1] - 25], [g.painel[0] + 120, g.painel[1]], [g.painel[0], g.painel[1] - 60]], 12, 'painel aquecido pelo sol', op.tempPainel));
    if (op.tempVidro != null) els.push(pincel([g.capo, g.topoPB], 12, 'para-brisa frio', op.tempVidro));
    if (op.tempTeto != null) els.push(pincel(g.teto, 12, 'teto aquecido pelo sol', op.tempTeto));
    var encF = 25, encT = 27;
    var bF = banco(g.hF, encF, 520), bT = banco(g.hT, encT, 480);
    [['dianteiro', bF], ['traseiro', bT]].forEach(function (b) {
      els.push(ret(b[1].almofada, 'assento ' + b[0], op.tempBanco));
      els.push(ret(b[1].encosto, 'encosto ' + b[0], op.tempBanco));
      els.push(ret(b[1].apoio, 'apoio de cabeça ' + b[0], op.tempBanco));
    });
    // volante: coluna saindo do painel e aro (no corte, o aro aparece como dois pontos, em cima e embaixo)
    var cv = [g.hF[0] - 470, g.hF[1] + 330], av = -65 * GRAU, r = 190;
    var topoV = [cv[0] + r * Math.cos(av + Math.PI / 2) , cv[1] + r * Math.sin(av + Math.PI / 2)];
    var baseV = [cv[0] - r * Math.cos(av + Math.PI / 2), cv[1] - r * Math.sin(av + Math.PI / 2)];
    els.push(pincel([[g.painel[0] - 40, g.painel[1] - 160], cv], 30, 'coluna de direção'));
    els.push(pincel([topoV, topoV], 18, 'volante (aro, em cima)'));
    els.push(pincel([baseV, baseV], 18, 'volante (aro, embaixo)'));

    (op.ocupantes || []).forEach(function (q) {
      var H = q === 'motorista' ? g.hF : g.hT, t = q === 'motorista' ? g.tornF : g.tornT, o = ocupante(H, t, q === 'motorista' ? encF : encT);
      els.push(pincel(o.tronco, 115, q + ': tronco', op.tempRoupa));
      els.push(pincel(o.pescoco, 50, q + ': pescoço', op.tempPessoa));
      els.push({ tipo: 'circulo', cx: P(o.cabeca)[0], cy: P(o.cabeca)[1], r: 0.095, temp: op.tempPessoa, nome: q + ': cabeça' });
      els.push(pincel(o.coxa, 75, q + ': coxa', op.tempRoupa));
      els.push(pincel(o.canela, 45, q + ': perna', op.tempRoupa));
    });

    var s = op.saidas || {}, ta = op.tempAr;
    function fonteMm(a, b, vel, ang, nome, extra) {
      var p = P(a), q = P(b), e = { tipo: 'fonte', x1: p[0], y1: p[1], x2: q[0], y2: q[1], vel: vel, ang: ang, perfil: 'uniforme', espalhamento: 0, turb: 0.02, rajada: 0, giro: 0, periodo: 4, temp: ta, nome: nome };
      for (var k in extra) e[k] = extra[k]; return e;
    }
    if (s.desemb) { // bocal do desembaçador no topo do painel, jato subindo rente ao vidro
      var a1 = [g.capo[0] + 60, g.capo[1] - 24], a2 = [g.capo[0] + 130, g.capo[1] - 32];
      els.push(fonteMm(a1, a2, s.desemb, 90 - m.para + 6, 'desembaçador (para-brisa)')); // 6° mais inclinado que o vidro: o jato bate nele e segue colado (efeito Coanda)
    }
    if (s.painel) { // saída de ar do painel do lado do motorista, na face voltada para a cabine
      var f1 = [g.painel[0] + 3, g.painel[1] - 85], f2 = [g.painel[0] + 9, g.painel[1] - 160];
      els.push(fonteMm(f1, f2, s.painel, s.angPainel || 3, 'saída do painel', { espalhamento: 6 }));
    }
    if (s.pes) { // saída para os pés, embaixo do painel
      var p1 = [g.painel[0] - 230, g.baixoPainel - 3], p2 = [g.painel[0] - 110, g.baixoPainel - 3];
      els.push(fonteMm(p1, p2, s.pes, -70, 'saída para os pés'));
    }
    // saída de ar da cabine (válvulas de alívio de pressão na traseira da carroceria)
    var sa = P(g.saida[0]), sb = P(g.saida[1]);
    els.push({ tipo: 'abertura', x1: sa[0], y1: sa[1], x2: sb[0], y2: sb[1], nome: 'saída de ar da cabine (alívio de pressão)' });

    var ar = Cena.propriedadesAr(op.T0); // ar na temperatura externa (gás ideal e Sutherland, seção 1)
    var cfg = { largura: W, altura: Hd, nx: Math.round(W / 0.0095), nu: ar.nu, alfa: ar.alfa, T0: op.T0, Tinicial: op.Tinicial, gravidade: true, les: true,
      uRef: 1, Lc: (g.tetoF - g.piso) / 1000, termico: true };
    return { cfg: cfg, elementos: els, geometria: g, modelo: m };
  }

  return { MODELOS: MODELOS, geometria: geometria, cena: cena };
})();
if (typeof module !== 'undefined') module.exports = Carros;
