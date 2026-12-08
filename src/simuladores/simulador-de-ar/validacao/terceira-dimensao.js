/* Confere os modelos da terceira dimensão e da massa térmica (LEIAME, seções 1.2 e 1.3) contra resultados conhecidos:
 *   1. fresta sob a porta fechada: vazão contra a equação do orifício, Q = C_d A sqrt(2 dp/rho), com o C_d de Idelchik;
 *   2. efeito chaminé: cômodo aquecido com uma fresta junto ao piso e outra junto ao teto; a vazão deve seguir
 *      dp = rho g beta dT (H/2 - z), com o plano neutro a meia altura;
 *   3. ar e laje: energia do ar mais a da laje (piso e teto) conservada e constante de tempo rho c_p H / (h_piso + h_teto);
 *   4. objeto concentrado com potência num cômodo isolado: a energia total cresce exatamente P t;
 *   5. parede com condução entre dois cômodos fechados: energia do ar mais a da parede conservada.
 * Uso: node src/simuladores/simulador-de-ar/validacao/terceira-dimensao.js   (menos de 1 minuto) */
var caminho = require('path').join(__dirname, '..', 'js');
global.LBM = require(caminho + '/lbm.js');
global.Cena = require(caminho + '/cena.js');
global.Termica = require(caminho + '/termica.js');
var Motor = require(caminho + '/motor.js');

var falhas = 0;
function conferir(nome, valor, ref, tol, unidade) {
  var erro = Math.abs(valor - ref) / Math.abs(ref), ok = erro <= tol;
  if (!ok) falhas++;
  console.log((ok ? 'ok     ' : 'FALHOU ') + nome + ': ' + valor.toPrecision(4) + ' ' + (unidade || '') + ' (referência ' + ref.toPrecision(4) + ', diferença ' + (100 * erro).toFixed(2) + ' %, tolerância ' + (100 * tol).toFixed(1) + ' %)');
}
function montar(cfg, els) {
  var ar = Cena.propriedadesAr(cfg.T0); cfg.nu = ar.nu; cfg.alfa = ar.alfa;
  var esc = Cena.escalas(cfg, els), g = new Motor.Grade(esc.nx, esc.ny);
  Cena.rasterizar(g, els, esc, cfg);
  var nu = new Motor.Nucleo();
  nu.tratar(Motor.mensagemConfigurar(g, { novo: true, esc: esc, parametros: Motor.parametros(cfg, esc), Tinicial: cfg.Tinicial == null ? null : cfg.Tinicial - cfg.T0 }));
  return { nu: nu, esc: esc, ar: ar, cfg: cfg };
}
function avancar(m, segundos) {
  var r, alvo = Math.round(segundos / m.esc.dt);
  r = m.nu.tratar({ tipo: 'avancar', alvo: alvo, orcamento: 1e12, fontes: [], ids: [] }).resposta;
  if (r.instavel) { console.log('FALHOU: instável'); falhas++; }
  return r;
}
function cdIdelchik(phi) { return 1 / (1 + 0.707 * Math.sqrt(1 - phi)); }
// energia térmica (J) do ar e das paredes 1D de um caso, relativa a 0 °C
function energia(m) {
  var s = m.nu.sol, est = m.nu.termica, p = est.p, V = p.dx * p.dx * p.H3, E = 0, i, k;
  for (i = 0; i < s.N; i++) if (s.tipo[i] === LBM.FLUIDO) E += m.ar.rho * m.ar.cp * (s.T[i] + p.T0) * V;
  for (k = 0; k < p.pCel.length; k++) {
    var mt = Termica.MATERIAIS[Termica.LISTA_MATERIAIS[p.pMat[k]]], Z = est.pilha[p.pGrupo[k]], A = p.pAV[k] * V;
    for (var j = 0; j < Termica.NN; j++) E += mt.rho * mt.cp * p.pEsp[k] / Termica.NN * A * Z[p.pCel[k] * Termica.NN + j];
  }
  for (k = 0; k < p.celSol.length; k++) {
    var c = p.celSol[k], ms = Termica.MATERIAIS[Termica.LISTA_MATERIAIS[p.mat[c] - 1]];
    E += ms.rho * ms.cp * est.Tsol[c] * V;
  }
  p.objetos.forEach(function (o) { if (!o.regulado) E += o.mc * est.Tobj[o.id]; });
  return E;
}

// 1. fresta de 1 cm sob uma porta de 0,8 m, diferença de pressão de 2,4 Pa imposta pelo vento nas duas fachadas
(function () {
  var fr = 0.01, cfg = { largura: 4, altura: 2, nx: 160, T0: 20, gravidade: false, les: true, uRef: 1, termico: true, vista: 'planta', espessura: 2.7, vento: 2 };
  var m = montar(cfg, [
    { tipo: 'parede', x1: 2, y1: 0, x2: 2, y2: 2, esp: 0.1 },
    { tipo: 'vao', x1: 2, y1: 0.6, x2: 2, y2: 1.4, esp: 0.1, fechada: true, fresta: fr, z0: 0, z1: 2.1 },
    { tipo: 'abertura', x1: 0.001, y1: 0, x2: 0.001, y2: 2, cp: 0.5 },
    { tipo: 'abertura', x1: 3.999, y1: 0, x2: 3.999, y2: 2, cp: -0.5 }]);
  var r = avancar(m, 12), dp = 1.0 * 0.5 * m.ar.rho * 4;
  var Q = Math.abs(r.termica.vazao[1]), Qt = cdIdelchik(fr / 2.7) * 0.8 * fr * Math.sqrt(2 * dp / m.ar.rho);
  conferir('fresta sob a porta, vazão', Q * 3600, Qt * 3600, 0.05, 'm3/h');
})();

// 2. efeito chaminé: cômodo a 30 °C, fora a 10 °C, frestas de 1 cm junto ao piso e ao teto, de 1 m de largura
(function () {
  var cfg = { largura: 3, altura: 3, nx: 90, T0: 20, Tinicial: 30, gravidade: false, les: true, uRef: 0.5, termico: true, vista: 'planta', espessura: 2.7, Texterna: 10 };
  var m = montar(cfg, [
    { tipo: 'abertura', x1: 0.001, y1: 1, x2: 0.001, y2: 2, z0: 0, z1: 0.01 },
    { tipo: 'abertura', x1: 2.999, y1: 1, x2: 2.999, y2: 2, z0: 2.69, z1: 2.7 }]);
  var r = avancar(m, 20), dT = r.termica.ar - 10, dp = m.ar.rho * 9.81 * dT / (20 + 273.15) * (2.7 / 2 - 0.005);
  var Qt = cdIdelchik(0.01 / 2.7) * 1 * 0.01 * Math.sqrt(2 * dp / m.ar.rho);
  conferir('efeito chaminé, vazão de entrada pela fresta de baixo', r.termica.vazao[0] * 3600, Qt * 3600, 0.06, 'm3/h');
  conferir('efeito chaminé, saída igual à entrada', -r.termica.vazao[1] * 3600, r.termica.vazao[0] * 3600, 0.03, 'm3/h');
})();

// 3. ar a 30 °C e laje de concreto (piso e teto, 10 cm, isolada por fora) a 20 °C
(function () {
  var cfg = { largura: 2, altura: 2, nx: 40, T0: 25, Tinicial: 30, Tsuperficies: 20, gravidade: false, les: true, uRef: 0.5, termico: true, vista: 'planta', espessura: 2.7,
    faces: [{ material: 'concreto', esp: 0.1 }, { material: 'concreto', esp: 0.1 }] };
  var m = montar(cfg, []), E0 = energia(m);
  var r = avancar(m, 120), T1 = r.termica.ar, S1 = (r.termica.superficies[0] + r.termica.superficies[1]) / 2;
  conferir('ar e laje, conservação da energia', energia(m) / E0, 1, 1e-5);
  // ar mais quente que as duas superfícies: piso com fluxo para baixo (0,7) e teto com fluxo para cima (5,0), ISO 6946
  var tau = m.ar.rho * m.ar.cp * 2.7 / (0.7 + 5.0), dTesperado = (30 - 20) * Math.exp(-120 / tau);
  conferir('ar e laje, diferença ar-superfície após 120 s', T1 - S1, dTesperado, 0.05, 'K');
})();

// 4. pessoa (70 W) num cômodo isolado, sem laje: a energia do ar e do corpo cresce P t
(function () {
  var cfg = { largura: 3, altura: 3, nx: 60, T0: 22, Tinicial: 22, gravidade: false, les: true, uRef: 0.3, termico: true, vista: 'planta', espessura: 2.7 };
  var m = montar(cfg, [{ tipo: 'circulo', cx: 1.5, cy: 1.5, r: 0.25, z0: 0, z1: 1.3, material: 'corpo', massa: 70, potencia: 70, areaTroca: 1.8, tempInicial: 34 }]);
  var E0 = energia(m), r = avancar(m, 60);
  conferir('objeto com 70 W, energia acrescentada', energia(m) - E0, 70 * r.tempo, 0.005, 'J'); // arredondamento em 32 bits: 0,05 K no ar
})();

// 5. parede de tijolo entre um cômodo quente e um frio, tudo fechado e isolado: energia conservada
(function () {
  var cfg = { largura: 3, altura: 2, nx: 90, T0: 20, Tinicial: 20, Tsuperficies: 20, gravidade: false, les: true, uRef: 0.3, termico: true, vista: 'planta', espessura: 2.7 };
  var m = montar(cfg, [{ tipo: 'parede', x1: 1.5, y1: 0, x2: 1.5, y2: 2, esp: 0.15, material: 'tijolo' },
    { tipo: 'retangulo', cx: 0.6, cy: 1, w: 0.4, h: 0.4, rot: 0, z0: 0, z1: 0.6, material: 'aco', massa: 30, potencia: 500 }]);
  var E0 = energia(m), r = avancar(m, 60);
  conferir('parede com condução e aquecedor de 500 W, energia acrescentada', energia(m) - E0, 500 * r.tempo, 0.002, 'J');
  var p = m.nu.termica.p, Tp = 0; for (var k = 0; k < p.celSol.length; k++) Tp += m.nu.termica.Tsol[p.celSol[k]];
  console.log('       parede média ' + (Tp / p.celSol.length).toFixed(3) + ' °C, ar ' + r.termica.ar.toFixed(3) + ' °C');
})();

if (falhas) { console.log(falhas + ' verificação(ões) falharam.'); process.exit(1); }
console.log('Todas as verificações passaram.');
