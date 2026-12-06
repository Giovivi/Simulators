/* Validação do núcleo LBM com o caso 2D-2 de Schäfer e Turek (1996):
 * canal 2,2 m x 0,41 m, cilindro D = 0,1 m centrado em (0,2; 0,2), entrada parabólica com
 * Umax = 1,5 m/s (velocidade média 1 m/s), nu = 1e-3 m^2/s, Re = U_med*D/nu = 100.
 * Valores de referência: C_D,max = 3,22 a 3,24; C_L,max = 0,99 a 1,01; St = 0,295 a 0,305.
 * Uso: node src/simuladores/simulador-de-ar/validacao/benchmark.js [celulas_na_largura] [tempo_s] [contorno]
 * (padrão 440, 8 e curvo). contorno = curvo usa o bounce-back interpolado de Bouzidi et al. (2001);
 * contorno = degraus usa o bounce-back no meio do link, com a superfície em escada. */
var caminho = require('path').join(__dirname, '..', 'js');
global.LBM = require(caminho + '/lbm.js');
global.Cena = require(caminho + '/cena.js');
var Cenarios = require(caminho + '/cenarios.js');
var nx = +(process.argv[2] || 440), tFinal = +(process.argv[3] || 8), contorno = process.argv[4] || 'curvo';
var c = Cenarios.lista.benchmark.criar(); c.cfg.nx = nx; c.cfg.contornoCurvo = contorno !== 'degraus';
var esc = Cena.escalas(c.cfg, c.elementos), sol = new LBM.Solver(esc.nx, esc.ny);
sol.tau0 = esc.tau; sol.les = false; sol.termico = false;
Cena.rasterizar(sol, c.elementos, esc, c.cfg);
var idCil = c.elementos.findIndex(function (e) { return e.tipo === 'circulo'; });
var D = 0.1 / esc.dx, Umed = 1 / esc.cv, passos = Math.round(tFinal / esc.dt), serie = [];
console.log('grade ' + esc.nx + ' x ' + esc.ny + ', D = ' + D.toFixed(1) + ' células, tau = ' + esc.tau.toFixed(4) + ', passos = ' + passos + ', contorno ' + (c.cfg.contornoCurvo ? 'curvo (Bouzidi)' : 'em degraus'));
for (var n = 0; n < passos; n++) {
  sol.zerarForcas(); Cena.atualizarFontes(sol, c.elementos, esc, n * esc.dt); sol.passo(Math.min(1, n / 2000));
  if (sol.instavel) { console.log('instável no passo ' + n); process.exit(1); }
  var fx = sol.forcas[2 * idCil], fy = sol.forcas[2 * idCil + 1];
  serie.push([n * esc.dt, 2 * fx / (Umed * Umed * D), -2 * fy / (Umed * Umed * D)]);
}
var ult = serie.filter(function (s) { return s[0] > tFinal * 0.6; });
var cdMax = Math.max.apply(null, ult.map(function (s) { return s[1]; }));
var clMax = Math.max.apply(null, ult.map(function (s) { return s[2]; }));
var cruz = []; for (var i = 1; i < ult.length; i++) if (ult[i - 1][2] < 0 && ult[i][2] >= 0) cruz.push(ult[i][0]);
var f = (cruz.length - 1) / (cruz[cruz.length - 1] - cruz[0]), St = f * 0.1 / 1;
console.log('C_D,max = ' + cdMax.toFixed(3) + '  (ref. 3,22 a 3,24)');
console.log('C_L,max = ' + clMax.toFixed(3) + '  (ref. 0,99 a 1,01)');
console.log('St      = ' + St.toFixed(4) + '  (ref. 0,295 a 0,305)');
