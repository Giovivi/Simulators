/* Confere que a separação entre interface e cálculo não muda o resultado numérico.
 * Para cada cenário pronto, roda a simulação de dois jeitos e compara os campos bit a bit:
 *   direto: o Solver é criado e avançado como a interface fazia antes de existir o motor;
 *   motor:  a grade é rasterizada numa Motor.Grade e o estado evolui num Motor.Nucleo, só por mensagens,
 *           como acontece com o Web Worker.
 * No meio da simulação, a velocidade de uma saída de ar muda, o que exercita a reescala do estado.
 * Math.random é substituído por um gerador com semente, igual nos dois caminhos (perturbação inicial
 * e turbulência das saídas de ar).
 * Uso: node src/simuladores/simulador-de-ar/validacao/motor.js [quadros] [passos_por_quadro]   (padrão 30 e 4) */
var caminho = require('path').join(__dirname, '..', 'js');
global.LBM = require(caminho + '/lbm.js');
global.Cena = require(caminho + '/cena.js');
global.Termica = require(caminho + '/termica.js');
var Motor = require(caminho + '/motor.js');
var Cenarios = require(caminho + '/cenarios.js');
var QUADROS = +(process.argv[2] || 30), PASSOS = +(process.argv[3] || 4);

function semente(s) { Math.random = function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function clonar(o) { return JSON.parse(JSON.stringify(o)); }

// caminho direto: cópia fiel do laço que ficava em app.js
function direto(c) {
  var cfg = c.cfg, els = c.elementos, esc, sol, tempo = 0, rampa, saida = [], tm = null;
  function reconstruir(reiniciar) {
    var e2 = Cena.escalas(cfg, els, cfg.fatorU), i, k;
    if (!sol || reiniciar) {
      sol = new LBM.Solver(e2.nx, e2.ny); tempo = 0;
      if (cfg.Tinicial != null) sol.T.fill(cfg.Tinicial - cfg.T0);
      if (cfg.perturbacao) for (var j = 0; j < sol.N; j++) sol.T[j] += cfg.perturbacao * (2 * Math.random() - 1);
      if (cfg.Tinicial != null || cfg.perturbacao) for (i = 0; i < sol.N; i++) for (k = 0; k < 5; k++) sol.h[k * sol.N + i] = [1 / 3, 1 / 6, 1 / 6, 1 / 6, 1 / 6][k] * sol.T[i];
    } else if (esc && Math.abs(esc.cv / e2.cv - 1) > 1e-9) {
      var r = esc.cv / e2.cv, N = sol.N, W = [4 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 36, 1 / 36, 1 / 36, 1 / 36], EX = [0, 1, 0, -1, 0, 1, -1, -1, 1], EY = [0, 0, 1, 0, -1, 1, 1, -1, -1];
      for (i = 0; i < N; i++) {
        var u = sol.ux[i] * r, v = sol.uy[i] * r, rho = 1 + (sol.rho[i] - 1) * r * r, uu = u * u + v * v;
        sol.ux[i] = u; sol.uy[i] = v; sol.rho[i] = rho;
        for (k = 0; k < 9; k++) { var eu = EX[k] * u + EY[k] * v; sol.f[k * N + i] = W[k] * ((rho - 1) + rho * (3 * eu + 4.5 * eu * eu - 1.5 * uu)); } // desvio f_k^eq - w_k (ver lbm.js)
      }
    }
    sol.tau0 = e2.tau; sol.tauT = e2.tauT; sol.les = !!cfg.les; sol.cs = cfg.cs || 0.18; sol.termico = !!cfg.termico; sol.gBeta = cfg.gravidade && cfg.termico ? e2.gBeta : 0;
    esc = e2; rampa = Cena.passosRampa(sol);
    Cena.rasterizar(sol, els, esc, cfg);
    // térmica e terceira dimensão (js/termica.js), na mesma ordem do motor
    sol.extras = !!(sol.termica && sol.termica.ativo); sol.fx.fill(0); sol.fy.fill(0); sol.fonteT.fill(0);
    if (reiniciar) tm = null;
    if (sol.extras) { tm = new Termica.Estado(sol.termica, tm); Termica.atualizar(tm, sol, 0, Math.min(1, sol.passos / rampa)); } else tm = null;
  }
  reconstruir(true);
  for (var q = 0; q < QUADROS; q++) {
    if (q === QUADROS >> 1) { mudarVelocidade(els); reconstruir(false); }
    sol.zerarForcas();
    for (var n = 0; n < PASSOS; n++) {
      Cena.atualizarFontes(sol, els, esc, tempo);
      sol.passo(Math.min(1, sol.passos / rampa));
      if (tm && sol.passos % tm.p.K === 0) Termica.atualizar(tm, sol, tm.p.K * esc.dt, Math.min(1, sol.passos / rampa));
      tempo += esc.dt;
      if (sol.instavel) break;
    }
    saida.push(new Float64Array(sol.forcas));
  }
  return { rho: sol.rho, ux: sol.ux, uy: sol.uy, T: sol.T, forcas: saida, tempo: tempo, passos: sol.passos };
}

// caminho do motor: o que app.js faz hoje, com o Nucleo no lugar do Worker
function motor(c) {
  var cfg = c.cfg, els = c.elementos, esc, grade, nucleo = new Motor.Nucleo(), devolver = null, ultimo, saida = [];
  function reconstruir(reiniciar) {
    var e2 = Cena.escalas(cfg, els, cfg.fatorU), novo = false, reescala = 0;
    if (!grade || reiniciar) { grade = new Motor.Grade(e2.nx, e2.ny); grade.id = 1; novo = true; }
    else if (esc && Math.abs(esc.cv / e2.cv - 1) > 1e-9) { reescala = esc.cv / e2.cv; Motor.reescalarMacros(grade, reescala); }
    esc = e2;
    Cena.rasterizar(grade, els, esc, cfg);
    // structured clone, como no postMessage para o Worker
    var m = structuredClone(Motor.mensagemConfigurar(grade, { novo: novo, reescala: reescala, esc: esc, parametros: Motor.parametros(cfg, esc),
      Tinicial: cfg.Tinicial != null ? cfg.Tinicial - cfg.T0 : null, perturbacao: cfg.perturbacao }));
    nucleo.tratar(m);
  }
  reconstruir(true);
  for (var q = 0; q < QUADROS; q++) {
    if (q === QUADROS >> 1) { mudarVelocidade(els); reconstruir(false); }
    var fontes = [], ids = [];
    els.forEach(function (e, id) { if (e.tipo === 'fonte' && !e.fechada) { fontes.push(e); ids.push(id); } });
    var r = nucleo.tratar(structuredClone({ tipo: 'avancar', alvo: PASSOS, orcamento: 1e9, fontes: fontes, ids: ids, devolver: devolver })).resposta;
    devolver = ultimo ? [ultimo.rho, ultimo.ux, ultimo.uy, ultimo.T] : null;
    ultimo = structuredClone(r);
    saida.push(ultimo.forcas);
    if (r.instavel) break;
  }
  return { rho: ultimo.rho, ux: ultimo.ux, uy: ultimo.uy, T: ultimo.T, forcas: saida, tempo: ultimo.tempo, passos: ultimo.passos };
}

function mudarVelocidade(els) {
  var f = els.find(function (e) { return e.tipo === 'fonte' && !e.fechada; });
  if (f) f.vel *= 1.3;
}

function iguais(a, b) {
  if (a.length !== b.length) return false;
  for (var i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
  return true;
}

var falhas = 0;
Object.keys(Cenarios.lista).forEach(function (nome) {
  var base = Cenarios.lista[nome].criar();
  semente(12345); var A = direto(clonar(base));
  semente(12345); var B = motor(clonar(base));
  var ok = ['rho', 'ux', 'uy', 'T'].every(function (c) { return iguais(A[c], B[c]); }) &&
    A.forcas.length === B.forcas.length && A.forcas.every(function (f, i) { return iguais(f, B.forcas[i]); }) &&
    A.tempo === B.tempo && A.passos === B.passos;
  if (!ok) falhas++;
  console.log((ok ? 'igual     ' : 'DIFERENTE ') + nome + '  (' + A.passos + ' passos, grade ' + Cena.escalas(base.cfg, base.elementos, base.cfg.fatorU).nx + ')');
});
if (falhas) { console.log(falhas + ' cenário(s) com resultado diferente.'); process.exit(1); }
console.log('Todos os cenários dão o mesmo resultado com e sem o motor separado.');
