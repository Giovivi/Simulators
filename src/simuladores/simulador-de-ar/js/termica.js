/* Térmica das superfícies e dos objetos, e trocas pela terceira dimensão (LEIAME, seções 1.2 e 1.3).
 *
 * O ar é calculado pelo núcleo LBM (lbm.js). Este módulo cuida do que tem massa térmica e do que acontece fora do plano:
 *   - sólidos que ocupam a espessura inteira e têm material (paredes): condução de calor 2D dentro das células sólidas,
 *     com as propriedades do material, e troca convectiva com o ar nas faces;
 *   - superfícies fora do plano (cfg.faces: piso e teto na planta; paredes da frente e de trás no corte) e paredes nas
 *     bordas do domínio (cfg.paredesBorda): parede 1D, com NN nós na espessura, sob cada célula de ar;
 *   - objetos concentrados (cama, pessoa, notebook): a potência vai direto para o ar das células que o objeto ocupa
 *     (objeto parcial) ou que o cercam (objeto da espessura inteira), como carga interna de calor sensível; a massa do
 *     objeto é um nó de temperatura que troca calor com esse ar por convecção;
 *   - aberturas na planta: diferença de pressão do efeito chaminé na altura de cada abertura, troca bidirecional
 *     por aberturas altas e pressão do vento nas aberturas para fora.
 * As trocas com o ar entram no núcleo como fonte de calor (sol.fonteT, kelvin por passo) e força (sol.fx, sol.fy);
 * a pressão das aberturas, como desvio de densidade imposto (sol.fu nas células de abertura).
 * O módulo é atualizado a cada K passos do LBM (intervalo dtS de cerca de 0,25 s), muito menor que as escalas de tempo
 * térmicas envolvidas (minutos a horas); entre duas atualizações, as fontes ficam constantes, e a energia que sai de
 * um lado entra exatamente no outro.
 *
 * Unidades: SI (metros, segundos, kelvin, watts). Não usa APIs do navegador: funciona no Worker, na página e no Node.js.
 * Depende de LBM e Cena (variáveis globais). */
var Termica = (function () {
  'use strict';

  /* Propriedades a cerca de 300 K: densidade rho (kg/m^3), calor específico cp (J/(kg K)), condutividade k (W/(m K)).
   * Incropera et al. (2007), Tabelas A.1 e A.3; corpo humano: cp médio do corpo de 3490 J/(kg K) (ASHRAE, 2021, cap. 9),
   * densidade da água e condutividade típica de tecido mole. */
  var MATERIAIS = {
    concreto: { nome: 'Concreto', rho: 2300, cp: 880, k: 1.4 },
    tijolo: { nome: 'Tijolo comum', rho: 1920, cp: 835, k: 0.72 },
    gesso: { nome: 'Gesso (placa)', rho: 800, cp: 1090, k: 0.17 },
    madeira: { nome: 'Madeira macia (pinho)', rho: 510, cp: 1380, k: 0.12 },
    vidro: { nome: 'Vidro', rho: 2500, cp: 750, k: 1.4 },
    espuma: { nome: 'Espuma (colchão, estofado)', rho: 70, cp: 1045, k: 0.026 },
    colchao: { nome: 'Colchão (espuma)', rho: 70, cp: 1045, k: 0.026 },
    eletronico: { nome: 'Eletrônico (média estimada de plástico, alumínio e placas)', rho: 1500, cp: 1000, k: 1 },
    corpo: { nome: 'Corpo humano', rho: 1000, cp: 3490, k: 0.5 },
    aluminio: { nome: 'Alumínio', rho: 2702, cp: 903, k: 237 },
    aco: { nome: 'Aço carbono', rho: 7854, cp: 434, k: 60.5 }
  };
  var LISTA_MATERIAIS = Object.keys(MATERIAIS);

  /* Coeficientes de convecção (W/(m^2 K)). Superfícies internas com ar parado, ISO 6946 (2017), anexo C:
   * fluxo horizontal (parede vertical) 2,5; fluxo para cima 5,0; fluxo para baixo 0,7. Parcela forçada 4 v (v em m/s),
   * a mesma dependência da velocidade que a norma usa na face externa (h_ce = 4 + 4 v). Face externa: R_se = 0,04
   * m^2 K/W, isto é, h = 25. */
  var H_HORIZ = 2.5, H_CIMA = 5.0, H_BAIXO = 0.7, H_VEL = 4, H_EXT = 25;
  var CD = 0.6;     // coeficiente de descarga de aberturas de bordas vivas (Etheridge e Sandberg, 1996)
  var NN = 6;       // nós por parede 1D
  var DT_ALVO = 0.25; // intervalo entre atualizações, em segundos simulados

  // orientação da superfície: 0 = vertical (fluxo horizontal); 1 = voltada para cima (piso); 2 = voltada para baixo (teto)
  function hNatural(ori, Ts, Ta) {
    if (ori === 1) return Ts > Ta ? H_CIMA : H_BAIXO;
    if (ori === 2) return Ts > Ta ? H_BAIXO : H_CIMA;
    return H_HORIZ;
  }
  function num(v, d) { return v == null || v === '' || isNaN(v) ? d : +v; }
  function material(nome) { return MATERIAIS[nome] || null; }

  /* Prepara, a partir da grade já rasterizada, tudo o que o motor precisa (só vetores e números, copiáveis para o
   * Web Worker). Chamado por Cena.rasterizar. */
  function preparar(sol, elementos, esc, cfg) {
    var nx = sol.nx, ny = sol.ny, N = nx * ny, dx = esc.dx, tipo = sol.tipo, F = LBM.FLUIDO, S = LBM.SOLIDO;
    var H = Cena.espessura3D(cfg), H3 = H || 1, planta = cfg.vista === 'planta';
    var vertical = cfg.vista === 'corte' || (!cfg.vista && cfg.gravidade); // gravidade no plano (y para baixo)
    var ar = Cena.propriedadesAr(cfg.T0);
    var T0 = cfg.T0, Text = num(cfg.Texterna, T0), Tini = num(cfg.Tinicial, T0), Tsup = num(cfg.Tsuperficies, Tini);
    var p = {
      nx: nx, ny: ny, dx: dx, H: H, H3: H3, T0: T0, Text: Text, Tsup: Tsup, planta: planta,
      rhoCpAr: ar.rho * ar.cp, rhoAr: ar.rho, beta: 1 / (T0 + 273.15), g: 9.81,
      K: Math.max(1, Math.round(DT_ALVO / esc.dt)), dt: esc.dt, cv: esc.dx / esc.dt,
      gravCorte: !!(cfg.gravidade && cfg.termico && !planta), vento: num(cfg.vento, 0), vertical: !!vertical,
      TextSolido: cfg.Texterna == null || cfg.Texterna === '' || isNaN(cfg.Texterna) ? null : +cfg.Texterna // sem T externa: borda isolada
    };
    // 1. condução nas paredes: sólidos da espessura inteira com material e sem temperatura imposta
    var mat = new Int8Array(N), qv = new Float32Array(N), cel = [], i, x, y;
    var donoMat = {};
    elementos.forEach(function (e, id) {
      if (!Cena.SOLIDOS[e.tipo] || Cena.parcial(e, cfg)) return;
      var m = material(e.material); if (!m) return;
      if (e.temp != null && e.temp !== '' && !isNaN(e.temp)) return;
      donoMat[id] = LISTA_MATERIAIS.indexOf(e.material) + 1;
    });
    var contPorDono = {};
    for (i = 0; i < N; i++) if (tipo[i] === S && sol.dono[i] >= 0 && donoMat[sol.dono[i]]) {
      mat[i] = donoMat[sol.dono[i]]; cel.push(i); contPorDono[sol.dono[i]] = (contPorDono[sol.dono[i]] || 0) + 1;
    }
    for (i = 0; i < cel.length; i++) { // potência repartida pelo volume do objeto (W/m^3)
      var d0 = sol.dono[cel[i]], P0 = num(elementos[d0].potencia, 0);
      if (P0) qv[cel[i]] = P0 / (contPorDono[d0] * dx * dx * H3);
    }
    p.mat = mat; p.qv = qv; p.celSol = new Int32Array(cel);

    // 2. paredes 1D: faces fora do plano e paredes nas bordas
    var pilhas = []; // [célula, orientação, área por volume de ar, material, espessura, h externo, T externa (NaN = isolada), grupo]
    var faces = H && cfg.faces ? cfg.faces : [];
    for (var f = 0; f < 2; f++) {
      var fc = faces[f], mf = fc && material(fc.material);
      if (!mf || !(+fc.esp > 0)) continue;
      var oriF = planta ? (f === 0 ? 1 : 2) : 0;
      for (i = 0; i < N; i++) if (tipo[i] === F) pilhas.push([i, oriF, 1 / H, fc.material, +fc.esp, num(fc.hExterno, H_EXT), num(fc.externa, NaN), f]);
    }
    var pb = cfg.paredesBorda, mb = pb && material(pb.material), bl = cfg.bordas || {};
    if (mb && +pb.esp > 0) {
      var TeB = num(pb.externa, Text), hB = num(pb.hExterno, H_EXT);
      var lados = [['esquerda', 0], ['direita', 0], ['cima', 2], ['baixo', 1]];
      lados.forEach(function (l, s) {
        if (bl[l[0]] === 'livre') return;
        var ori = vertical ? l[1] : 0, n = s < 2 ? ny : nx;
        for (var j = 0; j < n; j++) {
          var c = s === 0 ? j * nx : s === 1 ? j * nx + nx - 1 : s === 2 ? j : (ny - 1) * nx + j;
          if (tipo[c] === F) pilhas.push([c, ori, 1 / dx, pb.material, +pb.esp, hB, TeB, 2 + s]);
        }
      });
    }
    var np = pilhas.length;
    p.pCel = new Int32Array(np); p.pOri = new Int8Array(np); p.pAV = new Float32Array(np); p.pMat = new Int8Array(np);
    p.pEsp = new Float32Array(np); p.pHe = new Float32Array(np); p.pTe = new Float32Array(np); p.pGrupo = new Int8Array(np);
    pilhas.forEach(function (q, k) {
      p.pCel[k] = q[0]; p.pOri[k] = q[1]; p.pAV[k] = q[2]; p.pMat[k] = LISTA_MATERIAIS.indexOf(q[3]); p.pEsp[k] = q[4]; p.pHe[k] = q[5]; p.pTe[k] = q[6]; p.pGrupo[k] = q[7];
    });

    // 3. objetos concentrados
    var objetos = [];
    elementos.forEach(function (e, id) {
      if (!Cena.SOLIDOS[e.tipo]) return;
      var f3 = Cena.faixa3D(e, cfg), par = f3.parcial;
      if (par && !(f3.fracao > 0)) return;
      var temFixa = e.temp != null && e.temp !== '' && !isNaN(e.temp), P = num(e.potencia, 0);
      if (!par && (donoMat[id] || temFixa)) return;         // parede com condução ou superfície fixa (núcleo)
      if (!par && !P && e.massa == null) return;             // sólido comum, isolado
      if (par && !P && !temFixa && e.massa == null && !material(e.material)) return; // obstáculo sem troca de calor
      var b = Cena.caixa(e, dx), lista = [], pesos = [], dentro = {}, A = 0, Per = 0;
      var x0 = Math.max(0, Math.floor(b[0] / dx) - 1), x1 = Math.min(nx - 1, Math.ceil(b[2] / dx) + 1);
      var y0 = Math.max(0, Math.floor(b[1] / dx) - 1), y1 = Math.min(ny - 1, Math.ceil(b[3] / dx) + 1);
      var oc = function (xx, yy) { return Cena.ocupa(e, (xx + 0.5) * dx, (yy + 0.5) * dx, dx); };
      for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) if (oc(x, y)) {
        A++; dentro[y * nx + x] = 1;
        Per += (oc(x + 1, y) ? 0 : 1) + (oc(x - 1, y) ? 0 : 1) + (oc(x, y + 1) ? 0 : 1) + (oc(x, y - 1) ? 0 : 1);
      }
      if (!A) return;
      if (par) { // troca com o ar das células que o objeto ocupa
        for (var c in dentro) if (tipo[+c] === F) { lista.push(+c); pesos.push(1); }
      } else { // troca com o ar das células vizinhas, proporcional ao número de faces
        var viz = {};
        for (var c2 in dentro) {
          var cc = +c2, cx = cc % nx, cy = (cc - cx) / nx;
          [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
            var xx = cx + d[0], yy = cy + d[1]; if (xx < 0 || yy < 0 || xx >= nx || yy >= ny) return;
            var v = yy * nx + xx; if (tipo[v] === F) viz[v] = (viz[v] || 0) + 1;
          });
        }
        for (var v2 in viz) { lista.push(+v2); pesos.push(viz[v2]); }
      }
      if (!lista.length) return;
      var area = A * dx * dx, perim = Per * dx, alt = par ? f3.z1 - f3.z0 : H3;
      var nExp = par ? (f3.z0 > 1e-9 ? 1 : 0) + (f3.z1 < f3.H - 1e-9 ? 1 : 0) : 0;
      var Atroca = num(e.areaTroca, area * nExp + perim * alt);
      var m = material(e.material) || MATERIAIS.madeira, vol = area * alt;
      var mc = e.massa != null && e.massa !== '' ? num(e.massa, 0) * num(e.cp, m.cp) : vol * m.rho * num(e.cp, m.cp);
      var soma = pesos.reduce(function (s0, w) { return s0 + w; }, 0);
      objetos.push({ id: id, cel: new Int32Array(lista), A: new Float32Array(pesos.map(function (w) { return Atroca * w / soma; })),
        mc: Math.max(mc, 1e-6), P: P, Tfixa: temFixa ? +e.temp : null, Tini: temFixa ? +e.temp : num(e.tempInicial, e.material === 'corpo' ? 34 : Tsup), ori: 0,
        // corpo humano: a temperatura é regulada e a potência já é todo o calor sensível; sem troca passiva da massa
        regulado: e.material === 'corpo' && !temFixa });
    });
    p.objetos = objetos;

    // 4. aberturas: vazão medida em todas as vistas; efeito chaminé e troca bidirecional só na planta
    var aberturas = [];
    elementos.forEach(function (e, id) {
      if (e.tipo !== 'vao' && e.tipo !== 'abertura') return;
      var f3 = Cena.faixa3D(e, cfg);
      if (e.fechada && !(f3.H && f3.fracao > 0)) return;
      if (f3.H && !(f3.fracao > 0)) return;
      var L = Math.hypot(e.x2 - e.x1, e.y2 - e.y1); if (L < 1e-9) return;
      var tx = (e.x2 - e.x1) / L, ty = (e.y2 - e.y1) / L, nX = -ty, nY = tx;
      var r = e.tipo === 'vao' ? Math.max(e.esp / 2, 0.75 * dx) : 0.75 * dx;
      var ladoA = [], ladoB = [], faixa = [];
      var mx = Math.max(r, dx) + 5 * dx;
      var b = [Math.min(e.x1, e.x2) - mx, Math.min(e.y1, e.y2) - mx, Math.max(e.x1, e.x2) + mx, Math.max(e.y1, e.y2) + mx];
      for (y = Math.max(0, Math.floor(b[1] / dx)); y <= Math.min(ny - 1, Math.ceil(b[3] / dx)); y++)
        for (x = Math.max(0, Math.floor(b[0] / dx)); x <= Math.min(nx - 1, Math.ceil(b[2] / dx)); x++) {
          var c = y * nx + x; if (tipo[c] !== F) continue;
          var px = (x + 0.5) * dx - e.x1, py = (y + 0.5) * dx - e.y1, t = (px * tx + py * ty) / L, s = px * nX + py * nY;
          if (t < 0 || t > 1) continue;
          var as = Math.abs(s);
          if (e.tipo === 'vao' && as <= r) faixa.push(c);
          else if (as > r + dx && as <= r + 4 * dx) (s < 0 ? ladoA : ladoB).push(c);
        }
      // medida da vazão no vão: velocidade normal nas células sobre o traço (na abertura, ver Termica.vazaoAberturas)
      var mCel = [], mX = [], mY = [], nA = Math.max(1, Math.round(L / dx));
      if (e.tipo === 'vao') for (var k = 0; k < nA; k++) {
        var tt = (k + 0.5) / nA, ix = Math.floor((e.x1 + tt * (e.x2 - e.x1)) / dx), iy = Math.floor((e.y1 + tt * (e.y2 - e.y1)) / dx);
        if (ix >= 0 && iy >= 0 && ix < nx && iy < ny && tipo[iy * nx + ix] === F) { mCel.push(iy * nx + ix); mX.push(nX * L / nA / dx); mY.push(nY * L / nA / dx); }
      }
      var o = { id: id, tipo: e.tipo, nX: nX, nY: nY, L: L, zc: (f3.z0 + f3.z1) / 2, alt: f3.H ? f3.z1 - f3.z0 : H3,
        n: Math.max(1, 2 * r / dx), faixa: new Int32Array(faixa), ladoA: new Int32Array(ladoA), ladoB: new Int32Array(ladoB),
        mCel: mCel, mX: mX, mY: mY, cel: null,
        cp: num(e.cp, 0), Te: num(e.temp, Text) };
      if (e.tipo === 'abertura') { // células da própria abertura, para impor a pressão
        var lc = [];
        for (y = Math.max(0, Math.floor(b[1] / dx)); y <= Math.min(ny - 1, Math.ceil(b[3] / dx)); y++)
          for (x = Math.max(0, Math.floor(b[0] / dx)); x <= Math.min(nx - 1, Math.ceil(b[2] / dx)); x++) {
            var c3 = y * nx + x; if (tipo[c3] === LBM.ABERTURA && Cena.distSeg((x + 0.5) * dx, (y + 0.5) * dx, e.x1, e.y1, e.x2, e.y2).d <= 0.75 * dx) lc.push(c3);
          }
        o.cel = new Int32Array(lc); o.ladoA = new Int32Array(ladoA.concat(ladoB)); o.ladoB = new Int32Array(0);
        // a vazão da abertura vem da massa que atravessa os links da própria abertura (sol.fluxo, no núcleo)
      }
      o.mCel = new Int32Array(o.mCel); o.mX = new Float32Array(o.mX); o.mY = new Float32Array(o.mY);
      aberturas.push(o);
    });
    p.aberturas = aberturas;

    /* Zonas: regiões de ar ligadas entre si sem passar pela faixa de um vão. A diferença de pressão do efeito chaminé
     * depende da temperatura de cada cômodo como um todo (modelo de zonas bem misturadas, Etheridge e Sandberg, 1996),
     * não só do ar junto à abertura, que é o primeiro a mudar quando o ar externo entra. */
    var zona = new Int32Array(N).fill(-1), barreira = new Uint8Array(N), nz = 0, pilhaZ = [];
    aberturas.forEach(function (o) { for (var j = 0; j < o.faixa.length; j++) barreira[o.faixa[j]] = 1; });
    for (i = 0; i < N; i++) {
      if (zona[i] >= 0 || tipo[i] !== F || barreira[i]) continue;
      zona[i] = nz; pilhaZ.push(i);
      while (pilhaZ.length) {
        var q0 = pilhaZ.pop(), qx0 = q0 % nx, qy0 = (q0 - qx0) / nx;
        for (var d1 = 0; d1 < 4; d1++) {
          var xx1 = qx0 + (d1 === 0 ? 1 : d1 === 1 ? -1 : 0), yy1 = qy0 + (d1 === 2 ? 1 : d1 === 3 ? -1 : 0);
          if (xx1 < 0 || yy1 < 0 || xx1 >= nx || yy1 >= ny) continue;
          var v1 = yy1 * nx + xx1; if (zona[v1] < 0 && tipo[v1] === F && !barreira[v1]) { zona[v1] = nz; pilhaZ.push(v1); }
        }
      }
      nz++;
    }
    function zonaDe(lista) { var cont = {}, melhor = -1, nm = 0; for (var j = 0; j < lista.length; j++) { var z = zona[lista[j]]; if (z < 0) continue; cont[z] = (cont[z] || 0) + 1; if (cont[z] > nm) { nm = cont[z]; melhor = z; } } return melhor; }
    aberturas.forEach(function (o) { o.zA = zonaDe(o.ladoA); o.zB = o.tipo === 'vao' ? zonaDe(o.ladoB) : -1; });
    p.zona = zona; p.nZonas = nz;

    var temArrasto = false; if (sol.arrasto) for (i = 0; i < N && !temArrasto; i++) if (sol.arrasto[i] > 0) temArrasto = true;
    var pressao = aberturas.some(function (o) { return o.tipo === 'abertura' && ((p.vento && o.cp) || (p.gravCorte && o.Te !== T0) || (planta && H && Math.abs(o.zc - H / 2) > 1e-9)); });
    p.trocaAberturas = planta && H > 0 && aberturas.length > 0;
    p.ativo = temArrasto || cel.length > 0 || np > 0 || objetos.length > 0 || pressao || p.trocaAberturas;
    return p;
  }

  /* Estado térmico (só no motor). anterior: estado da configuração anterior, para manter as temperaturas quando só a
   * geometria muda (mesma grade). */
  function Estado(p, anterior) {
    var N = p.nx * p.ny, i;
    this.p = p;
    var mesmo = anterior && anterior.p.nx === p.nx && anterior.p.ny === p.ny;
    this.Tsol = mesmo ? anterior.Tsol : new Float32Array(N).fill(p.Tsup);
    if (mesmo) for (i = 0; i < p.celSol.length; i++) if (!(this.Tsol[p.celSol[i]] > -300)) this.Tsol[p.celSol[i]] = p.Tsup;
    // paredes 1D por grupo (0 e 1: faces; 2 a 5: bordas), com NN nós por célula
    this.pilha = mesmo && anterior.pilha ? anterior.pilha : {};
    for (var k = 0; k < p.pCel.length; k++) {
      var g = p.pGrupo[k];
      if (!this.pilha[g]) this.pilha[g] = new Float32Array(N * NN).fill(p.Tsup);
    }
    this.Tobj = {};
    for (i = 0; i < p.objetos.length; i++) {
      var o = p.objetos[i];
      this.Tobj[o.id] = o.Tfixa != null ? o.Tfixa : (mesmo && anterior.Tobj[o.id] != null ? anterior.Tobj[o.id] : o.Tini);
    }
    this.S = new Float64Array(N); // potência entregue ao ar em cada célula (W)
    this.vazao = {};
  }

  /* Avança o estado térmico de dtS segundos e escreve no Solver as fontes que valem até a próxima atualização.
   * rampa (0 a 1): fator da partida suave, aplicado às pressões e forças impostas. */
  function atualizar(est, sol, dtS, rampa) {
    var p = est.p, N = p.nx * p.ny, nx = p.nx, ny = p.ny, dx = p.dx, H3 = p.H3, T0 = p.T0, cv = p.cv, S = est.S;
    var T = sol.T, ux = sol.ux, uy = sol.uy, tipo = sol.tipo, F = LBM.FLUIDO, i, k, c;
    S.fill(0);
    function vel(c0) { return Math.sqrt(ux[c0] * ux[c0] + uy[c0] * uy[c0]) * cv; }
    function hConv(ori, Ts, Ta, c0) { return hNatural(ori, Ts, Ta) + H_VEL * vel(c0); }

    // 1. condução nas paredes (explícita, com subpassos estáveis)
    var cel = p.celSol, Ts = est.Tsol, mat = p.mat;
    if (cel.length && dtS > 0) {
      var kmax = 0, rcmin = Infinity;
      for (k = 0; k < cel.length; k++) { var m0 = MATERIAIS[LISTA_MATERIAIS[mat[cel[k]] - 1]]; kmax = Math.max(kmax, m0.k + H_EXT * dx); rcmin = Math.min(rcmin, m0.rho * m0.cp); }
      var ns = Math.max(1, Math.ceil(dtS / (0.2 * rcmin * dx * dx / kmax))), dts = dtS / ns;
      var dT = new Float64Array(cel.length), Text = p.TextSolido;
      for (var sub = 0; sub < ns; sub++) {
        for (k = 0; k < cel.length; k++) {
          c = cel[k];
          var mA = MATERIAIS[LISTA_MATERIAIS[mat[c] - 1]], Tc = Ts[c], q = p.qv[c] * dx * dx; // W por metro de espessura
          var cx = c % nx, cy = (c - cx) / nx;
          for (var d = 0; d < 4; d++) {
            var xx = cx + (d === 0 ? 1 : d === 1 ? -1 : 0), yy = cy + (d === 2 ? 1 : d === 3 ? -1 : 0);
            if (xx < 0 || yy < 0 || xx >= nx || yy >= ny) { // borda do domínio: lado de fora
              if (Text != null) q += (Text - Tc) * dx / (1 / H_EXT + dx / (2 * mA.k));
              continue;
            }
            var v = yy * nx + xx;
            if (mat[v]) { var mB = MATERIAIS[LISTA_MATERIAIS[mat[v] - 1]]; q += 2 * mA.k * mB.k / (mA.k + mB.k) * (Ts[v] - Tc); }
            else if (tipo[v] === F) {
              var Ta = T0 + T[v], ori = 0;
              if (p.vertical) ori = d === 3 ? 1 : d === 2 ? 2 : 0; // ar acima do sólido: superfície voltada para cima
              var Uc = 1 / (1 / hConv(ori, Tc, Ta, v) + dx / (2 * mA.k)), qq = Uc * (Ta - Tc) * dx;
              q += qq; S[v] -= qq * H3 / ns;
            }
          }
          dT[k] = dts * q / (mA.rho * mA.cp * dx * dx);
        }
        for (k = 0; k < cel.length; k++) Ts[cel[k]] += dT[k];
      }
      for (k = 0; k < cel.length; k++) T[cel[k]] = Ts[cel[k]] - T0; // para o mapa de temperatura
    }

    // 2. paredes 1D (faces fora do plano e bordas)
    var np = p.pCel.length;
    if (np && dtS > 0) {
      for (k = 0; k < np; k++) {
        var mP = MATERIAIS[LISTA_MATERIAIS[p.pMat[k]]], dz = p.pEsp[k] / NN, al = mP.k / (mP.rho * mP.cp);
        var nsp = Math.max(1, Math.ceil(dtS / (0.2 * dz * dz / al))), dtp = dtS / nsp, Z = est.pilha[p.pGrupo[k]], c0 = p.pCel[k], o0 = c0 * NN;
        var Ta0 = T0 + T[c0], rc = mP.rho * mP.cp * dz, kd = mP.k / dz, Te = p.pTe[k];
        var Ue = isNaN(Te) ? 0 : 1 / (1 / p.pHe[k] + dz / (2 * mP.k));
        var Ui = 1 / (1 / hConv(p.pOri[k], Z[o0], Ta0, c0) + dz / (2 * mP.k));
        var Ear = 0;
        for (var s2 = 0; s2 < nsp; s2++) {
          var prev = Z[o0], qa = Ui * (Ta0 - prev); Ear -= qa;
          for (var j = 0; j < NN; j++) {
            var Tj = Z[o0 + j], qin = 0;
            qin += j === 0 ? qa : kd * (prev - Tj);
            qin += j === NN - 1 ? Ue * ((isNaN(Te) ? Tj : Te) - Tj) : kd * (Z[o0 + j + 1] - Tj);
            prev = Tj; Z[o0 + j] = Tj + dtp * qin / rc;
          }
        }
        S[c0] += Ear / nsp * p.pAV[k] * dx * dx * H3; // W/m^2 vezes a área da superfície ligada à célula
      }
    }

    // 3. objetos concentrados (implícito no nó do objeto)
    for (k = 0; k < p.objetos.length; k++) {
      var ob = p.objetos[k], To = est.Tobj[ob.id], sHA = 0, sHAT = 0;
      for (j = 0; j < ob.cel.length && !ob.regulado; j++) { var cc = ob.cel[j], Tac = T0 + T[cc], hA = hConv(0, To, Tac, cc) * ob.A[j]; sHA += hA; sHAT += hA * Tac; }
      /* A potência (pessoa, notebook) é carga interna de calor sensível e vai direto para o ar, repartida pela área de
       * troca (ASHRAE, 2021, cap. 18): o corpo regula a própria temperatura e os eletrônicos têm ventilação própria, de
       * modo que a potência não aquece o objeto até um equilíbrio por convecção natural, que daria temperaturas
       * irreais. A massa do objeto troca calor com o ar como um corpo passivo. */
      var Atot = 0; for (j = 0; j < ob.A.length; j++) Atot += ob.A[j];
      if (ob.Tfixa == null && !ob.regulado && dtS > 0) To = (ob.mc * To + dtS * sHAT) / (ob.mc + dtS * sHA);
      est.Tobj[ob.id] = To;
      for (j = 0; j < ob.cel.length; j++) {
        var cc2 = ob.cel[j];
        S[cc2] += (ob.regulado ? 0 : hConv(0, To, T0 + T[cc2], cc2) * ob.A[j] * (To - T0 - T[cc2])) + (Atot > 0 ? ob.P * ob.A[j] / Atot : 0);
      }
    }

    // 4. aberturas
    var fx = sol.fx, fy = sol.fy, gb = p.g * p.beta, rho = p.rhoAr, pc = rho * cv * cv / 3; // pressão por unidade de desvio de densidade
    fx.fill(0); fy.fill(0);
    var nZ = p.nZonas, sz = new Float64Array(nZ), cz = new Float64Array(nZ), zona = p.zona;
    if (p.aberturas.length) for (i = 0; i < N; i++) { var zi = zona[i]; if (zi >= 0) { sz[zi] += T[i]; cz[zi]++; } }
    function mediaZona(z, lista) { return z >= 0 && cz[z] > 0 ? sz[z] / cz[z] : media(T, lista); }
    for (k = 0; k < p.aberturas.length; k++) {
      var a = p.aberturas[k], TA, TB;
      if (a.tipo === 'abertura') { TA = mediaZona(a.zA, a.ladoA); TB = a.Te - T0; }
      else if (a.zA >= 0 && a.zB >= 0 && a.zA !== a.zB) { TA = mediaZona(a.zA); TB = mediaZona(a.zB); }
      else { TA = media(T, a.ladoA); TB = media(T, a.ladoB); } // os dois lados se ligam por outro caminho
      if (a.tipo === 'vao') { // m^3/s, com a velocidade média na espessura, do lado A para o B
        var Q = 0; for (j = 0; j < a.mCel.length; j++) { var ca = a.mCel[j]; Q += ux[ca] * a.mX[j] + uy[ca] * a.mY[j]; }
        est.vazao[a.id] = Q * cv * dx * H3;
      }
      if (TA == null) continue;
      if (TB == null) TB = TA;
      var dTab = TB - TA; // T_B - T_A (abertura: externa - interna)
      if (a.tipo === 'abertura') { // pressão imposta: vento + chaminé (planta) ou coluna externa (corte com gravidade)
        var pv = a.cp * 0.5 * rho * p.vento * p.vento, pz = p.planta && p.H ? rho * gb * dTab * (a.zc - p.H / 2) : 0;
        for (j = 0; j < a.cel.length; j++) {
          var cA = a.cel[j], extra = 0;
          if (p.gravCorte) extra = rho * gb * (a.Te - T0) * (ny - Math.floor(cA / nx) - 0.5) * dx;
          sol.fu[cA] = rampa * (pv + pz + extra) / pc;
        }
      } else if (p.planta && p.H) { // força do efeito chaminé na faixa do vão: -dp/(n dx) na direção A -> B
        var dp = rho * gb * dTab * (a.zc - p.H / 2), fl = -rampa * dp / (pc * 3) / a.n; // força de rede = (dp/rho cv^2)/n
        for (j = 0; j < a.faixa.length; j++) { fx[a.faixa[j]] += fl * a.nX; fy[a.faixa[j]] += fl * a.nY; }
      }
      // troca bidirecional por abertura alta (Linden, 1999): Q = (C_d/3) W h sqrt(g beta |dT| h)
      if (p.trocaAberturas && a.alt > 0.2 && a.ladoA.length && dtS > 0) {
        var Qx = CD / 3 * a.L * a.alt * Math.sqrt(gb * Math.abs(dTab) * a.alt), Pt = p.rhoCpAr * Qx * dTab;
        for (j = 0; j < a.ladoA.length; j++) S[a.ladoA[j]] += Pt / a.ladoA.length;
        for (j = 0; j < a.ladoB.length; j++) S[a.ladoB[j]] -= Pt / a.ladoB.length;
      }
    }

    // 5. fontes de calor no ar, em kelvin por passo: P dt / (rho cp V), V = dx^2 vezes a espessura
    var ft = sol.fonteT, fator = p.dt / (p.rhoCpAr * dx * dx * H3);
    for (i = 0; i < N; i++) ft[i] = tipo[i] === F ? S[i] * fator : 0;
  }
  function media(T, lista) {
    if (!lista.length) return null;
    var s = 0; for (var j = 0; j < lista.length; j++) s += T[lista[j]]; return s / lista.length;
  }

  /* Vazão das aberturas (m^3/s, positiva para dentro) a partir da massa que atravessou os seus links em n passos. */
  function vazaoAberturas(est, sol, n) {
    if (!n) return;
    var p = est.p;
    for (var k = 0; k < p.aberturas.length; k++) {
      var a = p.aberturas[k]; if (a.tipo !== 'abertura') continue;
      est.vazao[a.id] = sol.fluxo[a.id] / n * p.cv * p.dx * p.H3;
    }
  }

  /* Resumo para a interface: temperatura de cada objeto concentrado, vazão de cada abertura (m^3/s), média do ar e
   * temperatura média da superfície de cada grupo de paredes 1D. */
  function resumo(est, sol) {
    var p = est.p, r = { objetos: {}, vazao: {}, superficies: {} }, k;
    for (k in est.Tobj) r.objetos[k] = est.Tobj[k];
    for (k in est.vazao) r.vazao[k] = est.vazao[k];
    var soma = {}, n = {};
    for (k = 0; k < p.pCel.length; k++) { var g = p.pGrupo[k]; soma[g] = (soma[g] || 0) + est.pilha[g][p.pCel[k] * NN]; n[g] = (n[g] || 0) + 1; }
    for (k in soma) r.superficies[k] = soma[k] / n[k];
    if (p.celSol.length) { var s = 0; for (k = 0; k < p.celSol.length; k++) s += est.Tsol[p.celSol[k]]; r.paredes = s / p.celSol.length; }
    var sa = 0, na = 0; for (k = 0; k < sol.N; k++) if (sol.tipo[k] === LBM.FLUIDO) { sa += sol.T[k]; na++; }
    r.ar = na ? p.T0 + sa / na : null;
    return r;
  }

  return { MATERIAIS: MATERIAIS, LISTA_MATERIAIS: LISTA_MATERIAIS, preparar: preparar, Estado: Estado, atualizar: atualizar, resumo: resumo, vazaoAberturas: vazaoAberturas,
    hNatural: hNatural, H_EXT: H_EXT, CD: CD, NN: NN };
})();
if (typeof module !== 'undefined') module.exports = Termica;
