/* Cena: elementos vetoriais em metros (x para a direita, y para baixo) e
 * conversão para a grade do LBM (rasterização) e para unidades de rede. */
var Cena = (function () {
  'use strict';
  var U_REDE = 0.08; // velocidade de rede para a maior velocidade de referência (Mach de rede 0,14)
  var TAU_MIN = 0.51; // padrão para o escoamento; um cenário pode pedir menos (cfg.tauMin) com LES ligado
  var TAUT_MIN = 0.51; // temperatura (D2Q5 instável perto de 0,5 com advecção)
  var Obj = typeof Objetos !== 'undefined' ? Objetos : typeof require !== 'undefined' ? require('./objetos.js') : null; // objetos prontos (js/objetos.js)

  function distSeg(px, py, x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy, t = L2 > 0 ? ((px - x1) * dx + (py - y1) * dy) / L2 : 0;
    t = Math.max(0, Math.min(1, t));
    var qx = x1 + t * dx - px, qy = y1 + t * dy - py;
    return { d: Math.sqrt(qx * qx + qy * qy), t: t };
  }
  function dentroPoligono(px, py, pts) {
    var c = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
      if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) c = !c;
    }
    return c;
  }
  // teste de ocupação de um ponto por um elemento sólido
  function ocupa(e, x, y, dx) {
    switch (e.tipo) {
      case 'circulo': var a = x - e.cx, b = y - e.cy; return a * a + b * b <= e.r * e.r;
      case 'retangulo':
        var c = Math.cos(e.rot * Math.PI / 180), s = Math.sin(e.rot * Math.PI / 180), lx = x - e.cx, ly = y - e.cy; // ângulo anti-horário na tela (y para baixo), como o desenho
        var rx = lx * c - ly * s, ry = lx * s + ly * c, rr = Math.min(e.raioCanto || 0, e.w / 2, e.h / 2);
        var qx = Math.abs(rx) - (e.w / 2 - rr), qy = Math.abs(ry) - (e.h / 2 - rr);
        if (qx > rr || qy > rr) return false;
        if (qx <= 0 || qy <= 0) return true;
        return qx * qx + qy * qy <= rr * rr;
      case 'parede': return distSeg(x, y, e.x1, e.y1, e.x2, e.y2).d <= Math.max(e.esp / 2, 0.75 * dx); // mínimo de ~1,5 célula: evita vazamento diagonal
      case 'poligono': return e.inverter ? !dentroPoligono(x, y, e.pts) : dentroPoligono(x, y, e.pts);
      case 'pincel':
        for (var i = 0; i < e.pts.length; i++) {
          var p = e.pts[i], q = e.pts[Math.min(i + 1, e.pts.length - 1)];
          if (distSeg(x, y, p[0], p[1], q[0], q[1]).d <= e.raio) return true;
        }
        return false;
      case 'mascara': // planta importada: grade booleana própria
        var mx = Math.floor((x - e.x0) / e.esc), my = Math.floor((y - e.y0) / e.esc);
        return mx >= 0 && my >= 0 && mx < e.mw && my < e.mh && e.dados[my * e.mw + mx] === 1;
      case 'vetorial': return ocupaVetorial(e, x, y, dx);
      case 'objeto': return Obj.ocupa(e, x, y);
    }
    return false;
  }
  var SOLIDOS = { circulo: 1, retangulo: 1, parede: 1, poligono: 1, pincel: 1, mascara: 1, vetorial: 1, objeto: 1 };

  /* Planta vetorial importada (js/vetorial.js): as linhas das camadas ativas viram sólidos de espessura e.esp
   * (no mínimo cerca de 1,5 célula, como a parede, para o ar não vazar pelas diagonais) e, nas camadas em modo
   * 'preencher', o interior das formas fechadas também, pela regra par-ímpar. Uma planta tem milhares de
   * segmentos, então o teste usa um índice em grade uniforme (baldes), montado uma vez por espessura e
   * guardado no próprio elemento fora da enumeração (não vai para o arquivo nem para o Web Worker). */
  function indiceVetorial(e, dx) {
    var r = Math.max(e.esp / 2, 0.75 * dx) / e.esc, chave = r + '|' + e.camadas.map(function (c) { return c.modo; }).join(',');
    if (!e._ind) Object.defineProperty(e, '_ind', { value: {}, configurable: true, writable: true });
    if (e._ind[chave]) return e._ind[chave];
    if (Object.keys(e._ind).length > 4) e._ind = {}; // espessuras e modos antigos
    var segs = [], bordas = [], b = [Infinity, Infinity, -Infinity, -Infinity];
    function seg(lista, x1, y1, x2, y2) { lista.push(x1, y1, x2, y2); }
    e.camadas.forEach(function (c) {
      if (c.modo === 'ignorar') return;
      c.tracos.forEach(function (p) { for (var k = 0; k + 3 < p.length; k += 2) seg(segs, p[k], p[k + 1], p[k + 2], p[k + 3]); });
      c.aneis.forEach(function (p) {
        for (var k = 0; k < p.length; k += 2) {
          var j = (k + 2) % p.length; seg(segs, p[k], p[k + 1], p[j], p[j + 1]);
          if (c.modo === 'preencher') seg(bordas, p[k], p[k + 1], p[j], p[j + 1]);
        }
      });
    });
    for (var k = 0; k < segs.length; k += 2) { var x = segs[k], y = segs[k + 1]; if (x < b[0]) b[0] = x; if (x > b[2]) b[2] = x; if (y < b[1]) b[1] = y; if (y > b[3]) b[3] = y; }
    var ind = { chave: chave, r: r, segs: segs, bordas: bordas, vazio: !segs.length };
    if (ind.vazio) { ind.caixa = [0, 0, 0, 0]; e._ind[chave] = ind; return ind; }
    b[0] -= r; b[1] -= r; b[2] += r; b[3] += r;
    var h = Math.max(2 * r, Math.max(b[2] - b[0], b[3] - b[1]) / 400), gx = Math.ceil((b[2] - b[0]) / h) + 1, gy = Math.ceil((b[3] - b[1]) / h) + 1;
    // baldes em formato compacto (CSR): primeiro conta, depois preenche
    function baldes(lista, raio, soLinhas) {
      var n = lista.length / 4, cont = new Int32Array(gx * gy + 1), pass;
      for (pass = 0; pass < 2; pass++) {
        var idx = pass ? new Int32Array(cont[gx * gy]) : null, pos = pass ? cont.slice() : null;
        for (var s = 0; s < n; s++) {
          var x1 = lista[4 * s], y1 = lista[4 * s + 1], x2 = lista[4 * s + 2], y2 = lista[4 * s + 3];
          var i0 = soLinhas ? 0 : Math.floor((Math.min(x1, x2) - raio - b[0]) / h), i1 = soLinhas ? 0 : Math.floor((Math.max(x1, x2) + raio - b[0]) / h);
          var j0 = Math.floor((Math.min(y1, y2) - raio - b[1]) / h), j1 = Math.floor((Math.max(y1, y2) + raio - b[1]) / h);
          i0 = Math.max(0, i0); j0 = Math.max(0, j0); i1 = Math.min(gx - 1, i1); j1 = Math.min(gy - 1, j1);
          for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) { var c = j * gx + i; if (pass) idx[pos[c]++] = s; else cont[c + 1]++; }
        }
        if (!pass) for (var c2 = 0; c2 < gx * gy; c2++) cont[c2 + 1] += cont[c2];
      }
      return { ini: cont, idx: idx };
    }
    ind.b = b; ind.h = h; ind.gx = gx; ind.gy = gy;
    ind.bs = baldes(segs, r, false);
    ind.bf = baldes(bordas, 0, true); // para o teste par-ímpar: arestas por faixa horizontal (coluna 0 da grade)
    ind.caixa = b;
    e._ind[chave] = ind;
    return ind;
  }
  function ocupaVetorial(e, x, y, dx) {
    var ind = indiceVetorial(e, dx); if (ind.vazio) return false;
    var lx = (x - e.x0) / e.esc, ly = (y - e.y0) / e.esc, b = ind.b;
    if (lx < b[0] || ly < b[1] || lx > b[2] || ly > b[3]) return false;
    var i = Math.min(ind.gx - 1, Math.floor((lx - b[0]) / ind.h)), j = Math.min(ind.gy - 1, Math.floor((ly - b[1]) / ind.h));
    var S = ind.segs, r2 = ind.r * ind.r, bs = ind.bs, c = j * ind.gx + i, k, s;
    for (k = bs.ini[c]; k < bs.ini[c + 1]; k++) {
      s = 4 * bs.idx[k];
      var x1 = S[s], y1 = S[s + 1], ex = S[s + 2] - x1, ey = S[s + 3] - y1, L2 = ex * ex + ey * ey;
      var t = L2 > 0 ? ((lx - x1) * ex + (ly - y1) * ey) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      var qx = x1 + t * ex - lx, qy = y1 + t * ey - ly;
      if (qx * qx + qy * qy <= r2) return true;
    }
    var B = ind.bordas; if (!B.length) return false;
    var bf = ind.bf, linha = j * ind.gx, dentro = false;
    for (k = bf.ini[linha]; k < bf.ini[linha + 1]; k++) {
      s = 4 * bf.idx[k];
      var xi = B[s], yi = B[s + 1], xj = B[s + 2], yj = B[s + 3];
      if (((yi > ly) !== (yj > ly)) && (lx < (xj - xi) * (ly - yi) / (yj - yi) + xi)) dentro = !dentro;
    }
    return dentro;
  }

  /* Propriedades do ar seco a pressão p (padrão: 1 atm) e temperatura T em °C.
   * Densidade pela equação dos gases ideais, rho = p/(R T).
   * Viscosidade dinâmica e condutividade térmica pela lei de Sutherland,
   * q = q0 (T/T0)^(3/2) (T0 + S)/(T + S), com as constantes da Tabela 1-2 de White (2006):
   * mu0 = 1,716e-5 Pa.s, S = 111 K; k0 = 0,0241 W/(m.K), S = 194 K; T0 = 273 K.
   * cp = 1006 J/(kg.K), praticamente constante entre -20 e 60 °C (Incropera et al., 2007, Tabela A.4). */
  var R_AR = 287.05, P_ATM = 101325, CP_AR = 1006;
  function propriedadesAr(Tc, p) {
    var T = Tc + 273.15, P = p || P_ATM, r = T / 273;
    var rho = P / (R_AR * T);
    var mu = 1.716e-5 * Math.pow(r, 1.5) * (273 + 111) / (T + 111);
    var k = 0.0241 * Math.pow(r, 1.5) * (273 + 194) / (T + 194);
    return { rho: rho, mu: mu, nu: mu / rho, k: k, cp: CP_AR, alfa: k / (rho * CP_AR), Pr: mu * CP_AR / k, beta: 1 / T };
  }

  /* Terceira dimensão (LEIAME, seção 1.2). Com cfg.vista = 'planta' ou 'corte' e cfg.espessura > 0, o campo 2D é a média
   * do escoamento na direção perpendicular ao plano, que tem extensão cfg.espessura (pé-direito na planta, profundidade
   * no corte). Cada elemento ocupa a faixa [z0, z1] dessa direção (padrão: a espessura inteira). Sem vista, o domínio é
   * 2D ideal (extrusão infinita) e tudo ocupa a espessura inteira. */
  function num(v, d) { return v == null || v === '' || isNaN(v) ? d : +v; }
  function espessura3D(cfg) { return cfg && (cfg.vista === 'planta' || cfg.vista === 'corte') && +cfg.espessura > 0 ? +cfg.espessura : 0; }
  /* Faixa ocupada (sólidos) ou aberta (vãos, aberturas, saídas de ar). Vão ou abertura fechados ficam abertos só na
   * fresta (e.fresta, em m), junto à base da faixa, e só na planta: é a fresta entre a folha da porta e o piso. */
  function faixa3D(e, cfg) {
    var H = espessura3D(cfg);
    if (!H) return { z0: 0, z1: 0, H: 0, fracao: 1, parcial: false };
    var z0 = Math.max(0, Math.min(H, num(e.z0, 0))), z1 = Math.max(z0, Math.min(H, num(e.z1, H)));
    if ((e.tipo === 'vao' || e.tipo === 'abertura') && e.fechada) z1 = Math.min(z1, z0 + (cfg.vista === 'planta' ? Math.max(0, num(e.fresta, 0)) : 0));
    return { z0: z0, z1: z1, H: H, fracao: (z1 - z0) / H, parcial: z1 - z0 < H * (1 - 1e-9) };
  }
  // sólido que não ocupa a espessura inteira: o ar passa por cima (ou ao lado), com perda de carga
  function parcial(e, cfg) { return !!SOLIDOS[e.tipo] && faixa3D(e, cfg).parcial; }
  /* Coeficiente de perda de carga de um orifício de parede delgada com fração livre phi, referido à velocidade média
   * na seção inteira (Idelchik, 2008, cap. 4): zeta = (1 + 0,707 sqrt(1 - phi) - phi)^2 / phi^2.
   * Equivale a Borda-Carnot com coeficiente de contração 1/(1 + 0,707 sqrt(1 - phi)), que tende a 0,59 em frestas. */
  function zeta(phi) {
    if (phi >= 1) return 0; if (!(phi > 0)) return Infinity;
    var a = 1 + 0.707 * Math.sqrt(1 - phi) - phi; return a * a / (phi * phi);
  }

  /* Escalas: dx (m), dt (s), conversões. */
  function escalas(cfg, elementos, fator) {
    var nx = cfg.nx, dx = cfg.largura / nx, ny = Math.max(8, Math.round(cfg.altura / dx));
    var Umax = 0;
    elementos.forEach(function (e) { if (e.tipo === 'fonte' && !e.fechada) Umax = Math.max(Umax, e.vel * (1 + (e.rajada || 0)) * (1 + 3 * (e.turb || 0))); });
    // aberturas com pressão de vento: escala u ~ U sqrt(delta Cp), pela equação de Bernoulli entre as fachadas
    var cps = elementos.filter(function (e) { return e.tipo === 'abertura' && (!e.fechada || +e.fresta > 0); }).map(function (e) { return num(e.cp, 0); });
    if (+cfg.vento > 0 && cps.length) {
      var dcp = cps.length > 1 ? Math.max.apply(null, cps) - Math.min.apply(null, cps) : Math.abs(cps[0]);
      Umax = Math.max(Umax, +cfg.vento * Math.sqrt(dcp));
    }
    if (Umax <= 0) Umax = cfg.uRef || 1;
    var dt = dx * U_REDE * (fator || 1) / Umax;
    var nuRede = cfg.nu * dt / (dx * dx);
    var tau = 3 * nuRede + 0.5, limitado = false;
    var tmin = cfg.tauMin || TAU_MIN;
    if (tau < tmin) { tau = tmin; limitado = true; }
    var nuEf = (tau - 0.5) / 3 * dx * dx / dt;
    var alfaRede = cfg.alfa * dt / (dx * dx), tauT = 3 * alfaRede + 0.5;
    if (tauT < TAUT_MIN) tauT = TAUT_MIN;
    var g = cfg.gravidade ? 9.81 : 0;
    var gBeta = g * (1 / (cfg.T0 + 273.15)) * dt * dt / dx; // aceleração de rede por kelvin
    return { nx: nx, ny: ny, dx: dx, dt: dt, Umax: Umax, cv: dx / dt, tau: tau, tauT: tauT, limitado: limitado, nuEf: nuEf, gBeta: gBeta,
      vista: cfg.vista || null, espessura: espessura3D(cfg) };
  }

  /* Rasteriza elementos na grade do solver. */
  function rasterizar(sol, elementos, esc, cfg) {
    var nx = sol.nx, ny = sol.ny, dx = esc.dx, N = sol.N;
    sol.tipo.fill(0); sol.dono.fill(-1); sol.Tfixa.fill(0); sol.fu.fill(0); sol.fv.fill(0); sol.fT.fill(0);
    var arr = sol.arrasto || new Float32Array(N); arr.fill(0);
    var fT = sol.fracaoT || new Float32Array(N); fT.fill(1); // fração aberta para a difusão de calor
    var aviso = { semSaida: true, fontes: 0 }, entradas = [], parciais = [];
    elementos.forEach(function (e, id) {
      if (!SOLIDOS[e.tipo]) return;
      var f3 = faixa3D(e, cfg);
      if (f3.parcial) { if (f3.fracao > 0) parciais.push({ e: e, id: id, f: f3 }); return; }
      var bb = caixa(e, dx);
      var x0 = Math.max(0, Math.floor(bb[0] / dx) - 1), x1 = Math.min(nx - 1, Math.ceil(bb[2] / dx) + 1);
      var y0 = Math.max(0, Math.floor(bb[1] / dx) - 1), y1 = Math.min(ny - 1, Math.ceil(bb[3] / dx) + 1);
      for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
        if (ocupa(e, (x + 0.5) * dx, (y + 0.5) * dx, dx)) {
          var i = y * nx + x; sol.tipo[i] = LBM.SOLIDO; sol.dono[i] = id;
          if (e.temp != null && e.temp !== '' && !isNaN(e.temp)) { sol.Tfixa[i] = 1; sol.fT[i] = e.temp - cfg.T0; }
        }
      }
    });
    elementos.forEach(function (e) { // vãos (portas e janelas): removem sólido ao longo do traço
      if (e.tipo !== 'vao') return;
      var f3 = faixa3D(e, cfg);
      if (e.fechada && !(f3.H && f3.fracao > 0)) return; // fechado e sem fresta: a parede continua
      if (f3.H && !(f3.fracao > 0)) return;
      var bb = caixa(e, dx), r = Math.max(e.esp / 2, 0.75 * dx);
      // abertura parcial na terceira dimensão: perda de carga zeta repartida pelas n = 2r/dx células de espessura do vão
      var c = f3.parcial ? zeta(f3.fracao) / (2 * Math.max(1, 2 * r / dx)) : 0;
      for (var y = Math.max(0, Math.floor(bb[1] / dx)); y <= Math.min(ny - 1, Math.ceil(bb[3] / dx)); y++)
        for (var x = Math.max(0, Math.floor(bb[0] / dx)); x <= Math.min(nx - 1, Math.ceil(bb[2] / dx)); x++)
          if (distSeg((x + 0.5) * dx, (y + 0.5) * dx, e.x1, e.y1, e.x2, e.y2).d <= r) {
            var i = y * nx + x; sol.tipo[i] = 0; sol.dono[i] = -1; sol.Tfixa[i] = 0; if (c) { arr[i] += c; fT[i] = Math.min(fT[i], f3.fracao); }
          }
    });
    var faixasAbertura = [];
    elementos.forEach(function (e) {
      if (e.tipo !== 'fonte' && e.tipo !== 'abertura') return;
      var f3 = faixa3D(e, cfg);
      if (e.fechada && !(e.tipo === 'abertura' && f3.H && f3.fracao > 0)) return; // janela ou saída fechada: vira parede (borda) ou some
      if (f3.H && !(f3.fracao > 0)) return;
      if (e.tipo === 'abertura' && f3.parcial) faixasAbertura.push({ e: e, c: zeta(f3.fracao) / 4 }); // faixa de 2 células: zeta/(2 n), n = 2
      if (e.tipo === 'abertura') aviso.semSaida = false; else aviso.fontes++;
      var L = Math.hypot(e.x2 - e.x1, e.y2 - e.y1), n = Math.max(2, Math.ceil(L / dx * 3));
      var meia = 0.75 * dx;
      var bb = [Math.min(e.x1, e.x2) - dx, Math.min(e.y1, e.y2) - dx, Math.max(e.x1, e.x2) + dx, Math.max(e.y1, e.y2) + dx];
      for (var y = Math.max(0, Math.floor(bb[1] / dx)); y <= Math.min(ny - 1, Math.ceil(bb[3] / dx)); y++)
        for (var x = Math.max(0, Math.floor(bb[0] / dx)); x <= Math.min(nx - 1, Math.ceil(bb[2] / dx)); x++) {
          var ds = distSeg((x + 0.5) * dx, (y + 0.5) * dx, e.x1, e.y1, e.x2, e.y2);
          if (ds.d > meia) continue;
          var i = y * nx + x;
          if (e.tipo === 'abertura') { // temperatura do ar que entra: a da própria abertura, a externa ou a de referência
            sol.tipo[i] = LBM.ABERTURA; sol.dono[i] = elementos.indexOf(e); // dono: para somar a vazão que passa (LBM.fluxo)
            sol.fT[i] = num(e.temp, num(cfg.Texterna, cfg.T0)) - cfg.T0; continue;
          }
          sol.tipo[i] = LBM.FONTE; sol.dono[i] = -1;
          // entrada de vento numa borda do domínio (direção apontando para dentro): recebe camada absorvente
          var a = e.ang * Math.PI / 180, cxv = Math.cos(a), cyv = -Math.sin(a);
          if ((x === 0 && cxv > 0.5) || (x === nx - 1 && cxv < -0.5) || (y === 0 && cyv > 0.5) || (y === ny - 1 && cyv < -0.5)) entradas.push(i);
          sol.fT[i] = (e.temp != null ? e.temp : cfg.T0) - cfg.T0;
        }
    });
    // faixa de perda de carga das aberturas parciais: células de ar a até 2 células da abertura
    /* Faixa de perda de carga das aberturas parciais: células de ar a 1 ou 2 passos (vizinhança de 8, a das direções
     * do D2Q9) de uma célula da abertura. Assim todo caminho do ar até a abertura atravessa duas células da faixa,
     * inclusive pelas diagonais junto às pontas. A faixa contorna as pontas, então a seção que o ar atravessa é mais
     * larga que o traço: largura efetiva w = (células da faixa)/2 vezes dx. Para a vazão sair igual à do traço de
     * comprimento L com a mesma perda, o coeficiente é multiplicado por (w/L)^2 (a vazão é proporcional a w/sqrt(c)). */
    faixasAbertura.forEach(function (o) {
      var e = o.e, id = elementos.indexOf(e), passo = new Int8Array(N), fila = [], lista = [], q, i;
      for (i = 0; i < N; i++) if (sol.tipo[i] === LBM.ABERTURA && sol.dono[i] === id) { passo[i] = -1; fila.push(i); }
      for (q = 0; q < fila.length; q++) {
        var c0 = fila[q], x0 = c0 % nx, y0 = (c0 - x0) / nx, p0 = passo[c0] < 0 ? 0 : passo[c0];
        if (p0 >= 2) continue;
        for (var oy = -1; oy <= 1; oy++) for (var ox = -1; ox <= 1; ox++) {
          var xx = x0 + ox, yy = y0 + oy; if (xx < 0 || yy < 0 || xx >= nx || yy >= ny) continue;
          var v = yy * nx + xx; if (passo[v] || sol.tipo[v] !== LBM.FLUIDO) continue;
          passo[v] = p0 + 1; fila.push(v); lista.push(v);
        }
      }
      var L = Math.max(dx, Math.hypot(e.x2 - e.x1, e.y2 - e.y1)), w = Math.max(L, lista.length * dx / 2), c = o.c * (w / L) * (w / L);
      lista.forEach(function (j) { arr[j] += c; });
    });
    /* Objetos que não ocupam a espessura inteira (uma cama vista de cima): as células continuam ar, com a perda de carga
     * do orifício que sobra (fração livre phi = 1 - altura/espessura) repartida pelas n = D_h/dx células, em que
     * D_h = 4 A/P é o diâmetro hidráulico da forma do objeto no plano. */
    parciais.forEach(function (o) {
      var e = o.e, bb = caixa(e, dx), lista = [], P = 0;
      var x0 = Math.max(0, Math.floor(bb[0] / dx) - 1), x1 = Math.min(nx - 1, Math.ceil(bb[2] / dx) + 1);
      var y0 = Math.max(0, Math.floor(bb[1] / dx) - 1), y1 = Math.min(ny - 1, Math.ceil(bb[3] / dx) + 1);
      var dentro = function (x, y) { return ocupa(e, (x + 0.5) * dx, (y + 0.5) * dx, dx); };
      for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
        if (!dentro(x, y)) continue;
        lista.push(y * nx + x);
        P += (dentro(x + 1, y) ? 0 : 1) + (dentro(x - 1, y) ? 0 : 1) + (dentro(x, y + 1) ? 0 : 1) + (dentro(x, y - 1) ? 0 : 1);
      }
      if (!lista.length) return;
      var n = Math.max(1, 4 * lista.length / P);
      // objetos da biblioteca (js/objetos.js) dizem a fração ocupada ponto a ponto; os demais usam a faixa z0, z1
      var porPonto = Obj && e.tipo === 'objeto' && Obj.fracao;
      lista.forEach(function (i) {
        if (sol.tipo[i] !== LBM.FLUIDO) return;
        var fr = porPonto ? Obj.fracao(e, (i % nx + 0.5) * dx, ((i / nx | 0) + 0.5) * dx, o.f.H) : o.f.fracao;
        if (!(fr > 0)) return;
        arr[i] += zeta(1 - Math.min(fr, 0.999)) / (2 * n); fT[i] = Math.min(fT[i], 1 - fr);
      });
    });
    // camada absorvente: viscosidade cresce perto das aberturas e das entradas de vento nas bordas para amortecer vórtices e ondas de pressão
    // que chegam à fronteira (evita reflexões e instabilidade com refluxo)
    sol.esponja.fill(0);
    var fila = [], dist = new Int16Array(N).fill(-1), LE = 14;
    for (var i0 = 0; i0 < N; i0++) if (sol.tipo[i0] === LBM.ABERTURA) { dist[i0] = 0; fila.push(i0); }
    entradas.forEach(function (j) { if (dist[j] < 0) { dist[j] = 0; fila.push(j); } });
    for (var q = 0; q < fila.length; q++) {
      var c = fila[q], cx = c % nx, cy = (c / nx) | 0, dc = dist[c];
      if (dc >= LE) continue;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
        var xx = cx + d[0], yy = cy + d[1]; if (xx < 0 || yy < 0 || xx >= nx || yy >= ny) return;
        var j = yy * nx + xx; if (dist[j] >= 0 || sol.tipo[j] === LBM.SOLIDO) return;
        dist[j] = dc + 1; fila.push(j);
      });
    }
    for (i0 = 0; i0 < N; i0++) if (dist[i0] > 0) { var z = 1 - dist[i0] / LE; sol.esponja[i0] = 0.25 * z * z; }
    var b = cfg.bordas || {};
    sol.bordas = { cima: b.cima === 'livre', baixo: b.baixo === 'livre', esquerda: b.esquerda === 'livre', direita: b.direita === 'livre' };
    sol.montarVizinhanca();
    if (sol.qParede) { if (cfg.contornoCurvo !== false) calcularQ(sol, elementos, esc); else sol.qParede.fill(0); }
    // massa térmica, trocas pela terceira dimensão e pressão das aberturas (js/termica.js), quando carregado
    if (typeof Termica !== 'undefined') sol.termica = Termica.preparar(sol, elementos, esc, cfg);
    return aviso;
  }

  /* Posição da parede em cada link fluido-sólido, para o bounce-back interpolado de Bouzidi et al. (2001).
   * Para a célula de fluido x_f e a direção de chegada k, o vizinho x_s = x_f - e_k é sólido; procura-se
   * q em (0, 1] tal que o ponto x_f + q (x_s - x_f) esteja na superfície. A busca é por bisseção com o
   * mesmo teste de ocupação usado na rasterização, então vale para qualquer elemento (círculo, retângulo,
   * polígono, traço, imagem importada); no círculo o erro de q fica abaixo de 1e-6.
   * Quando a interpolação não se aplica (o centro da célula de fluido está dentro de um sólido, como num
   * vão aberto em parede, ou q < 1/2 sem a segunda célula de fluido x_f + e_k), fica q = 0 e o núcleo usa
   * o bounce-back no meio do link. */
  function calcularQ(sol, elementos, esc) {
    // usa só o tipo das células (não a vizinhança do núcleo), para poder rodar na grade da interface
    var nx = sol.nx, ny = sol.ny, N = sol.N, dx = esc.dx, Q = sol.qParede, tipo = sol.tipo;
    var EX = LBM.EX, EY = LBM.EY, cand = [];
    elementos.forEach(function (e) { if (SOLIDOS[e.tipo] && !faixa3D(e, esc).parcial) cand.push({ e: e, b: caixa(e, dx) }); });
    function solido(x, y) {
      for (var c = 0; c < cand.length; c++) {
        var b = cand[c].b;
        if (x >= b[0] - dx && x <= b[2] + dx && y >= b[1] - dx && y <= b[3] + dx && ocupa(cand[c].e, x, y, dx)) return true;
      }
      return false;
    }
    Q.fill(0);
    for (var i = 0; i < N; i++) {
      if (tipo[i] !== LBM.FLUIDO) continue;
      var cx = i % nx, cy = i / nx | 0, xf = (cx + 0.5) * dx, yf = (cy + 0.5) * dx, dentro = null;
      for (var k = 1; k < 9; k++) {
        var xs = cx - EX[k], ys = cy - EY[k];
        if (xs < 0 || ys < 0 || xs >= nx || ys >= ny || tipo[ys * nx + xs] !== LBM.SOLIDO) continue;
        if (dentro === null) dentro = solido(xf, yf);
        if (dentro) continue;
        var ax = -EX[k] * dx, ay = -EY[k] * dx;
        if (!solido(xf + ax, yf + ay)) continue;
        var lo = 0, hi = 1;
        for (var it = 0; it < 24; it++) { var m = 0.5 * (lo + hi); if (solido(xf + m * ax, yf + m * ay)) hi = m; else lo = m; }
        var q = 0.5 * (lo + hi);
        var xa = cx + EX[k], ya = cy + EY[k]; // segunda célula de fluido x_f + e_k, usada quando q < 1/2
        if (q < 0.5 && (xa < 0 || ya < 0 || xa >= nx || ya >= ny || tipo[ya * nx + xa] !== LBM.FLUIDO)) continue;
        Q[k * N + i] = Math.max(q, 1e-6);
      }
    }
  }

  /* Atualiza velocidades impostas pelas fontes (chamado a cada passo: rajadas, turbulência, difusor). */
  function atualizarFontes(sol, elementos, esc, tempo) {
    var nx = sol.nx, ny = sol.ny, dx = esc.dx, k = 1 / esc.cv;
    elementos.forEach(function (e) {
      if (e.tipo !== 'fonte' || e.fechada) return;
      var mod = 1 + (e.rajada || 0) * Math.sin(2 * Math.PI * tempo / Math.max(0.05, e.periodo || 4));
      var ang0 = e.ang + (e.giro || 0) * Math.sin(2 * Math.PI * tempo / Math.max(0.05, e.periodo || 4));
      var L = Math.hypot(e.x2 - e.x1, e.y2 - e.y1), fr3 = faixa3D(e, esc).fracao;
      if (e.turb) { // fases evoluem com escala de tempo ~ 0,5 m / velocidade
        if (!e._fases) Object.defineProperty(e, '_fases', { value: [Math.random(), Math.random(), Math.random()], enumerable: false, writable: true });
        var passo = Math.sqrt(esc.dt * e.vel / 0.5) * 0.5;
        for (var m0 = 0; m0 < 3; m0++) e._fases[m0] += passo * (Math.random() * 2 - 1);
      }
      var bb = [Math.min(e.x1, e.x2) - dx, Math.min(e.y1, e.y2) - dx, Math.max(e.x1, e.x2) + dx, Math.max(e.y1, e.y2) + dx];
      for (var y = Math.max(0, Math.floor(bb[1] / dx)); y <= Math.min(ny - 1, Math.ceil(bb[3] / dx)); y++)
        for (var x = Math.max(0, Math.floor(bb[0] / dx)); x <= Math.min(nx - 1, Math.ceil(bb[2] / dx)); x++) {
          var i = y * nx + x; if (sol.tipo[i] !== LBM.FONTE) continue;
          var ds = distSeg((x + 0.5) * dx, (y + 0.5) * dx, e.x1, e.y1, e.x2, e.y2);
          if (ds.d > 0.75 * dx) continue;
          var s = ds.t, perfil = 1;
          if (e.perfil === 'parabolico') perfil = 4 * s * (1 - s);
          else if (e.perfil === 'atmosferico') { // lei de potência u(z) = U (z/zref)^a ; z medido do chão (fundo do domínio)
            var z = Math.max(0.01, (ny - y - 0.5) * dx); perfil = Math.pow(z / Math.max(0.1, e.zref || 10), 0.15);
          }
          // difusor: direção varia ao longo da abertura de -espalhamento a +espalhamento
          var am = ang0 * Math.PI / 180, txm = e.x2 - e.x1, tym = -(e.y2 - e.y1);
          var sg = (Math.cos(am) * tym - Math.sin(am) * txm) >= 0 ? 1 : -1; // gira para o lado da extremidade 2: abre em leque
          var ang = ang0 + sg * (e.espalhamento || 0) * (2 * s - 1);
          // turbulência: flutuação suave no espaço e no tempo (3 modos com fases em passeio aleatório)
          var ft = 0;
          if (e.turb) { var fs = e._fases; for (var m = 0; m < 3; m++) ft += Math.sin(2 * Math.PI * ((m + 1) * s * L / 0.5 + fs[m])) / 1.7; }
          // na planta ou no corte, a velocidade imposta é a média na espessura: U vezes a fração aberta da saída
          var U = e.vel * mod * perfil * (1 + (e.turb || 0) * ft) * fr3;
          var a = ang * Math.PI / 180;
          sol.fu[i] = U * Math.cos(a) * k; sol.fv[i] = -U * Math.sin(a) * k; // ângulo matemático (anti-horário), y da grade para baixo
        }
    });
  }

  function caixa(e, dx) {
    switch (e.tipo) {
      case 'circulo': return [e.cx - e.r, e.cy - e.r, e.cx + e.r, e.cy + e.r];
      case 'retangulo': var R = Math.hypot(e.w, e.h) / 2; return [e.cx - R, e.cy - R, e.cx + R, e.cy + R];
      case 'parede': case 'fonte': case 'abertura': case 'vao':
        var m = (e.esp || 0) / 2 + dx; return [Math.min(e.x1, e.x2) - m, Math.min(e.y1, e.y2) - m, Math.max(e.x1, e.x2) + m, Math.max(e.y1, e.y2) + m];
      case 'poligono': case 'pincel':
        if (e.inverter) return [-1e9, -1e9, 1e9, 1e9];
        var b = [1e9, 1e9, -1e9, -1e9], r = e.raio || 0;
        e.pts.forEach(function (p) { b[0] = Math.min(b[0], p[0] - r); b[1] = Math.min(b[1], p[1] - r); b[2] = Math.max(b[2], p[0] + r); b[3] = Math.max(b[3], p[1] + r); });
        return b;
      case 'mascara': return [e.x0, e.y0, e.x0 + e.mw * e.esc, e.y0 + e.mh * e.esc];
      case 'vetorial': var cv = indiceVetorial(e, dx || 0).caixa; return [e.x0 + cv[0] * e.esc, e.y0 + cv[1] * e.esc, e.x0 + cv[2] * e.esc, e.y0 + cv[3] * e.esc];
      case 'sonda': return [e.x, e.y, e.x, e.y];
      case 'objeto': return Obj.caixa(e);
    }
    return [0, 0, 0, 0];
  }
  // dimensão transversal ao escoamento (para coeficientes)
  function alturaProjetada(e) { var b = caixa(e, 0); return b[3] - b[1]; }

  /* O que a grade enxerga: detalhes pequenos demais para a resolução atual (LEIAME, seção 2.9).
   * Trabalha sobre a grade já rasterizada (sol.tipo) e sobre a ocupação de cada sólido calculada de novo,
   * sem os cortes dos vãos e sem a sobreposição de outros elementos. Critérios, com n_min = CELULAS_MIN:
   *   objeto que sumiu:   nenhum centro de célula cai dentro dele;
   *   objeto pequeno:     maior extensão (na direção x ou y) menor que n_min células;
   *   objeto partido:     as células ocupadas formam mais de um pedaço (vizinhança de 8), embora a forma seja contínua;
   *   passagem diagonal:  duas células de ar ligadas por uma direção diagonal do D2Q9 cujas duas vizinhas
   *                       ortogonais são sólidas; a população diagonal atravessa o sólido;
   *   fresta estreita:    região de ar que não cabe num bloco de n_min x n_min células de ar e liga pelo menos
   *                       duas bocas (regiões mais largas, saídas de ar ou aberturas). Bolsões sem saída não contam;
   *   fresta fechada:     o desenho deixa ar entre duas células vizinhas, mas a grade marcou as duas como sólido,
   *                       e essa passagem perdida ligaria duas bocas. */
  var CELULAS_MIN = 3;
  function analisarResolucao(sol, elementos, dx, cfg) {
    var nx = sol.nx, ny = sol.ny, N = nx * ny, tipo = sol.tipo, b = sol.bordas || {};
    var SOL = LBM.SOLIDO, FLU = LBM.FLUIDO, nmin = CELULAS_MIN, i, x, y;
    var r = { minimo: nmin, dx: dx, objetos: [], porElemento: {}, frestas: [], vazamentos: [] };

    // objetos: ocupação própria de cada sólido
    var marca = new Int32Array(N).fill(-1);
    elementos.forEach(function (e, id) {
      if (!SOLIDOS[e.tipo] || parcial(e, cfg)) return; // objetos parciais não são sólido na grade
      var bb = caixa(e, dx);
      var x0 = Math.max(0, Math.floor(bb[0] / dx) - 1), x1 = Math.min(nx - 1, Math.ceil(bb[2] / dx) + 1);
      var y0 = Math.max(0, Math.floor(bb[1] / dx) - 1), y1 = Math.min(ny - 1, Math.ceil(bb[3] / dx) + 1);
      var n = 0, mx0 = 1e9, my0 = 1e9, mx1 = -1, my1 = -1, celulas = [];
      for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
        if (!ocupa(e, (x + 0.5) * dx, (y + 0.5) * dx, dx)) continue;
        n++; celulas.push(y * nx + x); marca[y * nx + x] = id;
        if (x < mx0) mx0 = x; if (x > mx1) mx1 = x; if (y < my0) my0 = y; if (y > my1) my1 = y;
      }
      var info = { id: id, celulas: n, extensao: n ? Math.max(mx1 - mx0 + 1, my1 - my0 + 1) : 0, partes: 0 };
      // tamanho desenhado, em células (maior lado da caixa envolvente), para comparar com o que a grade guardou
      info.desenho = e.inverter ? 0 : Math.max(bb[2] - bb[0], bb[3] - bb[1]) / dx;
      if (n) { // pedaços com vizinhança de 8 (a mesma ligação das direções do D2Q9)
        var pilha = [], visto = id;
        for (var c = 0; c < celulas.length; c++) {
          var s = celulas[c]; if (marca[s] !== visto) continue;
          info.partes++; marca[s] = -2 - id; pilha.push(s);
          while (pilha.length) {
            var p = pilha.pop(), px = p % nx, py = (p - px) / nx;
            for (var oy = -1; oy <= 1; oy++) for (var ox = -1; ox <= 1; ox++) {
              var qx = px + ox, qy = py + oy; if (qx < 0 || qy < 0 || qx >= nx || qy >= ny) continue;
              var q = qy * nx + qx; if (marca[q] === visto) { marca[q] = -2 - id; pilha.push(q); }
            }
          }
        }
      }
      r.porElemento[id] = info;
      var problema = null;
      if (!n) problema = 'sumiu';
      else if (!e.inverter && info.extensao < nmin) problema = 'pequeno';
      else if (info.partes > 1 && e.tipo !== 'mascara' && e.tipo !== 'vetorial' && !e.inverter) problema = 'partido'; // plantas têm várias peças separadas
      if (problema) { info.problema = problema; r.objetos.push(info); }
    });

    // passagens diagonais através de sólidos
    for (y = 0; y < ny - 1; y++) for (x = 0; x < nx - 1; x++) {
      var a = y * nx + x, d = a + nx + 1, h = a + 1, v = a + nx;
      if (tipo[a] === FLU && tipo[d] === FLU && tipo[h] === SOL && tipo[v] === SOL) r.vazamentos.push(a, d);
      if (tipo[h] === FLU && tipo[v] === FLU && tipo[a] === SOL && tipo[d] === SOL) r.vazamentos.push(h, v);
    }
    r.vazamentos = new Int32Array(r.vazamentos);

    // frestas fechadas: entre duas células sólidas vizinhas (ou entre uma célula sólida e uma borda fechada)
    // o desenho deixa ar livre, mas a grade marcou as duas como sólido. Só contam as que ligam duas bocas.
    var cand = [];
    elementos.forEach(function (e) { if (SOLIDOS[e.tipo] && !parcial(e, cfg)) cand.push({ e: e, b: caixa(e, dx) }); });
    var dono = sol.dono;
    function livre(px, py, d1, d2) { // d1, d2: donos das duas células, testados primeiro
      if (d1 >= 0 && ocupa(elementos[d1], px, py, dx)) return false;
      if (d2 >= 0 && d2 !== d1 && ocupa(elementos[d2], px, py, dx)) return false;
      for (var c = 0; c < cand.length; c++) {
        var bb = cand[c].b;
        if (px >= bb[0] - dx && px <= bb[2] + dx && py >= bb[1] - dx && py <= bb[3] + dx && ocupa(cand[c].e, px, py, dx)) return false;
      }
      return true;
    }
    function segmentoLivre(x0, y0, x1, y1, d1, d2) { // amostras estritamente entre as pontas
      for (var s = 1; s < 10; s++) { var t = s / 10; if (livre(x0 + t * (x1 - x0), y0 + t * (y1 - y0), d1, d2)) return true; }
      return false;
    }
    var fechada = new Uint8Array(N), temFechada = false;
    for (y = 0; y < ny; y++) for (x = 0; x < nx; x++) {
      var ic = y * nx + x; if (tipo[ic] !== SOL) continue;
      var xc = (x + 0.5) * dx, yc = (y + 0.5) * dx;
      var da = dono[ic];
      if (x + 1 < nx && tipo[ic + 1] === SOL && segmentoLivre(xc, yc, xc + dx, yc, da, dono[ic + 1])) { fechada[ic] = fechada[ic + 1] = 1; temFechada = true; }
      if (y + 1 < ny && tipo[ic + nx] === SOL && segmentoLivre(xc, yc, xc, yc + dx, da, dono[ic + nx])) { fechada[ic] = fechada[ic + nx] = 1; temFechada = true; }
      if ((x === 0 && !b.esquerda && segmentoLivre(xc, yc, 0, yc, da, -1)) || (x === nx - 1 && !b.direita && segmentoLivre(xc, yc, nx * dx, yc, da, -1)) ||
          (y === 0 && !b.cima && segmentoLivre(xc, yc, xc, 0, da, -1)) || (y === ny - 1 && !b.baixo && segmentoLivre(xc, yc, xc, ny * dx, da, -1))) { fechada[ic] = 1; temFechada = true; }
    }

    // largura do ar: abertura morfológica com um bloco de 3 x 3 células. Uma célula de ar é "núcleo" se as oito
    // vizinhas também são ar; é larga se estiver no núcleo ou encostada nele. Larga, então, é a célula que cabe num
    // bloco de 3 x 3 células de ar: a passagem tem ao menos três nós de fluido de través em x, em y e nas diagonais.
    function ar(x, y) { // bordas livres contam como ar; bordas fechadas, como parede
      if (x < 0) return !!b.esquerda; if (x >= nx) return !!b.direita; if (y < 0) return !!b.cima; if (y >= ny) return !!b.baixo;
      return tipo[y * nx + x] === FLU;
    }
    var nucleo = new Uint8Array(N), larga = new Uint8Array(N);
    for (y = 0; y < ny; y++) for (x = 0; x < nx; x++)
      if (tipo[y * nx + x] === FLU && ar(x + 1, y) && ar(x - 1, y) && ar(x, y + 1) && ar(x, y - 1) &&
          ar(x + 1, y + 1) && ar(x - 1, y - 1) && ar(x + 1, y - 1) && ar(x - 1, y + 1)) nucleo[y * nx + x] = 1;
    for (y = 0; y < ny; y++) for (x = 0; x < nx; x++) {
      if (!nucleo[y * nx + x]) continue;
      for (var dy = -1; dy <= 1; dy++) for (var dx2 = -1; dx2 <= 1; dx2++) {
        var xx = x + dx2, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < nx && yy < ny) larga[yy * nx + xx] = 1;
      }
    }

    // regiões (vizinhança de 4) e suas bocas: células de ar vizinhas que não fazem parte da região, agrupadas
    // em pedaços que não se tocam (vizinhança de 8). Com duas bocas ou mais, a região é uma passagem.
    var comp = new Int32Array(N).fill(-1), carimbo = new Int32Array(N).fill(-1), nComp = 0;
    var V4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    function passagens(pertence, fechadaQ) {
      for (var i0 = 0; i0 < N; i0++) {
        if (comp[i0] >= 0 || !pertence(i0)) continue;
        var lista = [i0], bocas = [];
        comp[i0] = nComp;
        for (var t = 0; t < lista.length; t++) {
          var cel = lista[t], cx = cel % nx, cy = (cel - cx) / nx;
          for (var m = 0; m < 4; m++) {
            var x2 = cx + V4[m][0], y2 = cy + V4[m][1]; if (x2 < 0 || y2 < 0 || x2 >= nx || y2 >= ny) continue;
            var vz = y2 * nx + x2;
            if (pertence(vz)) { if (comp[vz] < 0) { comp[vz] = nComp; lista.push(vz); } }
            else if (tipo[vz] !== SOL && carimbo[vz] !== nComp) { carimbo[vz] = nComp; bocas.push(vz); }
          }
        }
        var grupos = 0, pilha = [];
        for (var q0 = 0; q0 < bocas.length; q0++) {
          if (carimbo[bocas[q0]] !== nComp) continue;
          grupos++; carimbo[bocas[q0]] = -2; pilha.push(bocas[q0]);
          while (pilha.length) {
            var pb = pilha.pop(), pbx = pb % nx, pby = (pb - pbx) / nx;
            for (var oy = -1; oy <= 1; oy++) for (var ox = -1; ox <= 1; ox++) {
              var qx = pbx + ox, qy = pby + oy; if (qx < 0 || qy < 0 || qx >= nx || qy >= ny) continue;
              var qb = qy * nx + qx; if (carimbo[qb] === nComp) { carimbo[qb] = -2; pilha.push(qb); }
            }
          }
        }
        if (grupos >= 2) {
          var sx = 0, sy = 0; lista.forEach(function (c) { sx += c % nx; sy += (c / nx) | 0; });
          r.frestas.push({ celulas: new Int32Array(lista), fechada: fechadaQ, cx: sx / lista.length + 0.5, cy: sy / lista.length + 0.5 });
        }
        nComp++;
      }
    }
    passagens(function (j) { return tipo[j] === FLU && !larga[j]; }, false);
    if (temFechada) passagens(function (j) { return fechada[j] === 1; }, true);
    // pedaços do mesmo tipo a até 2 células um do outro contam como uma fresta só (uma fenda longa entre dois
    // objetos costuma aparecer em trechos, separados por pontos em que a grade abriu uma célula)
    if (r.frestas.length > 1) {
      var rotulo = new Int32Array(N).fill(-1), pai = r.frestas.map(function (f, k) { return k; });
      var raiz = function (k) { while (pai[k] !== k) k = pai[k] = pai[pai[k]]; return k; };
      r.frestas.forEach(function (f, k) {
        for (var c = 0; c < f.celulas.length; c++) {
          var cx0 = f.celulas[c] % nx, cy0 = (f.celulas[c] - cx0) / nx;
          for (var oy = -2; oy <= 2; oy++) for (var ox = -2; ox <= 2; ox++) {
            var qx = cx0 + ox, qy = cy0 + oy; if (qx < 0 || qy < 0 || qx >= nx || qy >= ny) continue;
            var o = rotulo[qy * nx + qx];
            if (o >= 0 && o !== k && r.frestas[o].fechada === f.fechada) pai[raiz(o)] = raiz(k);
          }
        }
        for (c = 0; c < f.celulas.length; c++) rotulo[f.celulas[c]] = k;
      });
      var juntas = {};
      r.frestas.forEach(function (f, k) {
        var g = raiz(k), j = juntas[g];
        if (!j) { juntas[g] = { lista: Array.prototype.slice.call(f.celulas), fechada: f.fechada }; return; }
        Array.prototype.push.apply(j.lista, f.celulas);
      });
      r.frestas = Object.keys(juntas).map(function (g) {
        var j = juntas[g], sx = 0, sy = 0; j.lista.forEach(function (c) { sx += c % nx; sy += (c / nx) | 0; });
        return { celulas: new Int32Array(j.lista), fechada: j.fechada, cx: sx / j.lista.length + 0.5, cy: sy / j.lista.length + 0.5 };
      });
    }
    r.total = r.objetos.length + r.frestas.length + (r.vazamentos.length ? 1 : 0);
    return r;
  }

  // passos da rampa de partida das fontes: alguns tempos de travessia acústica do domínio (c_s = 1/sqrt(3))
  function passosRampa(sol) { return Math.round(4 * Math.sqrt(3) * Math.max(sol.nx, sol.ny)); }

  return { faixa3D: faixa3D, parcial: parcial, zeta: zeta, espessura3D: espessura3D, analisarResolucao: analisarResolucao, CELULAS_MIN: CELULAS_MIN, propriedadesAr: propriedadesAr, passosRampa: passosRampa, escalas: escalas, rasterizar: rasterizar, calcularQ: calcularQ, atualizarFontes: atualizarFontes, caixa: caixa, ocupa: ocupa, distSeg: distSeg,
    alturaProjetada: alturaProjetada, SOLIDOS: SOLIDOS, U_REDE: U_REDE, TAU_MIN: TAU_MIN };
})();
if (typeof module !== 'undefined') module.exports = Cena;
