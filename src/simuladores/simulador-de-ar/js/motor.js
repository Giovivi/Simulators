/* Motor de cálculo: guarda o estado completo do LBM (populações f e h) e avança a simulação.
 * Roda dentro de um Web Worker (js/trabalhador.js), separado da linha de execução da interface.
 * Se o Worker não puder ser criado, a página usa o mesmo motor diretamente, sem mudar o resultado.
 *
 * A interface conversa com o motor só por mensagens (objetos simples, copiáveis por structured clone):
 *   configurar: grade rasterizada pela interface, parâmetros de rede e, se for o caso, novo estado inicial;
 *   parametros: muda parâmetros do núcleo sem reconstruir a grade (por exemplo C_s);
 *   avancar:    executa passos de tempo e devolve um retrato dos campos macroscópicos (rho, u, v, T)
 *               e as forças acumuladas, para a interface desenhar e medir.
 * A sequência de operações sobre o Solver é a mesma que a interface fazia antes da separação, então
 * o resultado numérico é idêntico (conferido por validacao/motor.js).
 *
 * Não usa APIs do navegador: funciona no Worker, na página e no Node.js. */
var Motor = (function () {
  'use strict';
  var W = [4 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 36, 1 / 36, 1 / 36, 1 / 36];
  var EX = [0, 1, 0, -1, 0, 1, -1, -1, 1], EY = [0, 0, 1, 0, -1, 1, 1, -1, -1];
  var TW = [1 / 3, 1 / 6, 1 / 6, 1 / 6, 1 / 6];
  var agora = typeof performance !== 'undefined' ? function () { return performance.now(); } : function () { return Date.now(); };

  /* Grade do lado da interface: os campos que Cena.rasterizar preenche (tipo, dono, valores impostos,
   * camada absorvente, bordas) e o retrato dos campos macroscópicos que o motor devolve.
   * Não guarda populações: o estado completo fica só no motor. */
  function Grade(nx, ny) {
    var N = nx * ny;
    this.nx = nx; this.ny = ny; this.N = N; this.id = 0; this.passos = 0;
    this.tipo = new Uint8Array(N); this.dono = new Int16Array(N).fill(-1);
    this.fu = new Float32Array(N); this.fv = new Float32Array(N); this.fT = new Float32Array(N);
    this.Tfixa = new Uint8Array(N); this.esponja = new Float32Array(N); this.arrasto = new Float32Array(N); this.fracaoT = new Float32Array(N).fill(1);
    this.termica = null; // plano da térmica e das trocas pela terceira dimensão (Termica.preparar)
    this.qParede = new Float32Array(9 * N); // posição da parede nos links (contornos curvos, ver Cena.calcularQ)
    this.bordas = { cima: false, baixo: false, esquerda: false, direita: false };
    this.rho = new Float32Array(N).fill(1); this.ux = new Float32Array(N); this.uy = new Float32Array(N); this.T = new Float32Array(N);
  }
  Grade.prototype.montarVizinhanca = function () {}; // chamado por Cena.rasterizar; o motor monta a vizinhança do lado dele

  /* Mensagem de configuração a partir de uma Grade já rasterizada. */
  function mensagemConfigurar(grade, o) {
    return {
      tipo: 'configurar', id: grade.id, novo: !!o.novo, nx: grade.nx, ny: grade.ny,
      Tinicial: o.Tinicial == null ? null : o.Tinicial, perturbacao: o.perturbacao || 0, reescala: o.reescala || 0,
      parametros: o.parametros, esc: { dx: o.esc.dx, dt: o.esc.dt, cv: o.esc.cv, vista: o.esc.vista || null, espessura: o.esc.espessura || 0 },
      grade: { tipo: grade.tipo, dono: grade.dono, fu: grade.fu, fv: grade.fv, fT: grade.fT, Tfixa: grade.Tfixa, esponja: grade.esponja, qParede: grade.qParede, bordas: grade.bordas,
        arrasto: grade.arrasto, fracaoT: grade.fracaoT, termica: grade.termica }
    };
  }

  /* Parâmetros do núcleo a partir da configuração e das escalas. */
  function parametros(cfg, esc) {
    return { tau0: esc.tau, tauT: esc.tauT, les: !!cfg.les, cs: cfg.cs || 0.18, termico: !!cfg.termico, gBeta: cfg.gravidade && cfg.termico ? esc.gBeta : 0 };
  }

  /* Mantém o estado físico quando a escala de velocidade muda (nova velocidade máxima):
   * u_rede é multiplicada por r e a flutuação de densidade por r^2, porque p - p0 = (rho - 1) c_s^2 rho0 u_c^2. */
  function reescalarMacros(F, r) {
    for (var i = 0; i < F.N; i++) { F.ux[i] *= r; F.uy[i] *= r; F.rho[i] = 1 + (F.rho[i] - 1) * r * r; }
  }
  // no motor, as populações voltam ao equilíbrio local com os campos reescalados (mesma conta que a interface fazia antes)
  function reescalarSolver(sol, r) {
    var N = sol.N;
    for (var i = 0; i < N; i++) {
      var u = sol.ux[i] * r, v = sol.uy[i] * r, rho = 1 + (sol.rho[i] - 1) * r * r, uu = u * u + v * v;
      sol.ux[i] = u; sol.uy[i] = v; sol.rho[i] = rho;
      for (var k = 0; k < 9; k++) { var eu = EX[k] * u + EY[k] * v; sol.f[k * N + i] = W[k] * ((rho - 1) + rho * (3 * eu + 4.5 * eu * eu - 1.5 * uu)); } // desvio f_k^eq - w_k (ver lbm.js)
    }
  }

  var JANELA_CORTE = 400; // passos durante os quais uma célula limitada pelo núcleo continua marcada na interface

  function Nucleo() {
    this.ultimoCorte = 0; // último passo em que o núcleo limitou a velocidade em alguma célula
    this.sol = null; this.id = 0; this.tempo = 0; this.rampa = 1; this.esc = null;
    this.fases = {}; this.reserva = []; // fases da turbulência por saída de ar; vetores devolvidos pela interface para reuso
    this.termica = null; // estado térmico (Termica.Estado), quando a cena usa a terceira dimensão ou massa térmica
  }

  Nucleo.prototype.configurar = function (m) {
    var sol = this.sol, i, k;
    if (m.novo || !sol || sol.nx !== m.nx || sol.ny !== m.ny) {
      sol = this.sol = new LBM.Solver(m.nx, m.ny); this.tempo = 0; this.ultimoCorte = 0; this.reserva = []; this.fases = {}; this.termica = null;
      if (m.Tinicial != null) sol.T.fill(m.Tinicial);
      if (m.perturbacao) for (i = 0; i < sol.N; i++) sol.T[i] += m.perturbacao * (2 * Math.random() - 1);
      if (m.Tinicial != null || m.perturbacao) for (i = 0; i < sol.N; i++) for (k = 0; k < 5; k++) sol.h[k * sol.N + i] = TW[k] * sol.T[i];
    } else if (m.reescala) reescalarSolver(sol, m.reescala);
    this.id = m.id;
    this.aplicarParametros(m.parametros);
    this.esc = m.esc; this.rampa = Cena.passosRampa(sol);
    var g = m.grade;
    sol.tipo.set(g.tipo); sol.dono.set(g.dono); sol.fu.set(g.fu); sol.fv.set(g.fv); sol.fT.set(g.fT); sol.Tfixa.set(g.Tfixa); sol.esponja.set(g.esponja);
    sol.bordas = { cima: !!g.bordas.cima, baixo: !!g.bordas.baixo, esquerda: !!g.bordas.esquerda, direita: !!g.bordas.direita };
    sol.montarVizinhanca();
    if (g.qParede) sol.qParede.set(g.qParede); // depois de montarVizinhanca, que zera as frações q
    if (g.arrasto) sol.arrasto.set(g.arrasto); else sol.arrasto.fill(0);
    if (g.fracaoT) sol.fracaoT.set(g.fracaoT); else sol.fracaoT.fill(1);
    var pt = g.termica;
    sol.extras = !!(pt && pt.ativo && typeof Termica !== 'undefined');
    sol.fx.fill(0); sol.fy.fill(0); sol.fonteT.fill(0);
    if (sol.extras) {
      this.termica = new Termica.Estado(pt, this.termica);
      Termica.atualizar(this.termica, sol, 0, Math.min(1, sol.passos / this.rampa)); // fontes e pressões iniciais
    } else this.termica = null;
  };

  Nucleo.prototype.aplicarParametros = function (p) {
    var sol = this.sol;
    for (var c in p) if (Object.prototype.hasOwnProperty.call(p, c)) sol[c] = p[c];
  };

  // vetor de tamanho N para o retrato: reaproveita os devolvidos pela interface
  Nucleo.prototype.vetor = function () {
    var N = this.sol.N;
    while (this.reserva.length) { var a = this.reserva.pop(); if (a && a.length === N && a.byteLength) return a; }
    return new Float32Array(N);
  };

  /* m = { alvo: passos pedidos, orcamento: tempo máximo em ms, fontes: saídas de ar abertas, ids: índice de cada uma
   *       na lista de elementos, devolver: vetores do retrato anterior }.
   * Retorna { resposta, transferir }: o retrato e a lista de buffers que podem ser transferidos sem cópia. */
  Nucleo.prototype.avancar = function (m) {
    var sol = this.sol, esc = this.esc, n = 0, t0 = agora(), i;
    if (m.devolver) for (i = 0; i < m.devolver.length; i++) this.reserva.push(m.devolver[i]);
    // as fases da turbulência evoluem passo a passo; ficam guardadas aqui entre os pedidos
    var fontes = m.fontes || [], ids = m.ids || [];
    for (i = 0; i < fontes.length; i++) {
      var fs = this.fases[ids[i]], e = fontes[i];
      if (!fs) continue;
      if ('_fases' in e) e._fases = fs; else Object.defineProperty(e, '_fases', { value: fs, enumerable: false, writable: true, configurable: true });
    }
    sol.zerarForcas();
    while (n < m.alvo && (agora() - t0) < m.orcamento) {
      Cena.atualizarFontes(sol, fontes, esc, this.tempo);
      sol.passo(Math.min(1, sol.passos / this.rampa));
      if (sol.cortesPasso > 0) this.ultimoCorte = sol.passos;
      var tm = this.termica;
      if (tm && sol.passos % tm.p.K === 0) Termica.atualizar(tm, sol, tm.p.K * esc.dt, Math.min(1, sol.passos / this.rampa));
      this.tempo += esc.dt; n++;
      if (sol.instavel) break;
    }
    for (i = 0; i < fontes.length; i++) if (fontes[i]._fases) this.fases[ids[i]] = fontes[i]._fases;
    if (this.termica) Termica.vazaoAberturas(this.termica, sol, n);
    var ms = agora() - t0;
    var rho = this.vetor(), ux = this.vetor(), uy = this.vetor(), T = this.vetor();
    rho.set(sol.rho); ux.set(sol.ux); uy.set(sol.uy); T.set(sol.T);
    var forcas = new Float64Array(sol.forcas), cortadas = this.celulasCortadas();
    var r = { tipo: 'passos', id: this.id, n: n, ms: ms, tempo: this.tempo, passos: sol.passos, instavel: sol.instavel,
      rho: rho, ux: ux, uy: uy, T: T, forcas: forcas, cortadas: cortadas,
      termica: this.termica ? Termica.resumo(this.termica, sol) : null }; // temperaturas de objetos e superfícies, vazão das aberturas
    return { resposta: r, transferir: [rho.buffer, ux.buffer, uy.buffer, T.buffer, forcas.buffer, cortadas.buffer] };
  };

  /* Células em que o núcleo limitou a velocidade (|u|^2 > LBM.U2_MAX) nos últimos JANELA_CORTE passos. */
  Nucleo.prototype.celulasCortadas = function () {
    var sol = this.sol, lista = [];
    if (this.ultimoCorte && sol.passos - this.ultimoCorte < JANELA_CORTE) {
      var lim = sol.passos - JANELA_CORTE, C = sol.corte;
      for (var i = 0; i < sol.N; i++) if (C[i] > lim) lista.push(i);
    }
    return new Int32Array(lista);
  };

  /* Ponto de entrada único para mensagens: devolve { resposta, transferir } ou null. */
  Nucleo.prototype.tratar = function (m) {
    if (m.tipo === 'configurar') { this.configurar(m); return null; }
    if (!this.sol) return null;
    if (m.tipo === 'parametros') { this.aplicarParametros(m.parametros); return null; }
    if (m.tipo === 'avancar') return this.avancar(m);
    return null;
  };

  return { JANELA_CORTE: JANELA_CORTE, Nucleo: Nucleo, Grade: Grade, mensagemConfigurar: mensagemConfigurar, parametros: parametros, reescalarMacros: reescalarMacros };
})();
if (typeof module !== 'undefined') module.exports = Motor;
