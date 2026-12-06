/* Validação da parte térmica do núcleo LBM com a cavidade quadrada diferencialmente aquecida
 * de de Vahl Davis (1983): parede esquerda quente (T = +ΔT/2), direita fria (T = -ΔT/2),
 * paredes de cima e de baixo isoladas, todas sem deslizamento, gravidade para baixo, Pr = 0,71.
 * Compara o Nusselt médio e as velocidades máximas nas linhas centrais com a solução de referência.
 *
 * Uso: node src/simuladores/simulador-de-ar/validacao/cavidade-termica.js [Ra ...] [--rapido]
 *   sem argumentos: Ra = 1e3, 1e4, 1e5 e 1e6
 *   --rapido: grades menores (usado no CI); as tolerâncias continuam as mesmas
 * Sai com código 1 se algum desvio passar da tolerância. */
var LBM = require(require('path').join(__dirname, '..', 'js', 'lbm.js'));

// de Vahl Davis (1983), tabela de valores de referência. Velocidades adimensionalizadas por alfa/L;
// u_max na linha vertical central (x = 1/2), v_max na linha horizontal central (y = 1/2);
// Nu_med = média de Nu em toda a cavidade, Nu_0 = Nu médio na parede quente.
var REF = {
  1e3: { uMax: 3.649, yU: 0.813, vMax: 3.697, xV: 0.178, nuMed: 1.118, nu0: 1.117 },
  1e4: { uMax: 16.178, yU: 0.823, vMax: 19.617, xV: 0.119, nuMed: 2.243, nu0: 2.238 },
  1e5: { uMax: 34.73, yU: 0.855, vMax: 68.59, xV: 0.066, nuMed: 4.519, nu0: 4.509 },
  1e6: { uMax: 64.63, yU: 0.850, vMax: 219.36, xV: 0.0379, nuMed: 8.800, nu0: 8.817 }
};
// células na altura da cavidade (normal e rápido)
var GRADE = { 1e3: [64, 48], 1e4: [96, 64], 1e5: [160, 96], 1e6: [256, 160] };
var TOL = { nu: 0.03, vel: 0.04 }; // desvio relativo máximo aceito
var PR = 0.71, MA = 0.1;           // Mach de rede da velocidade de queda livre U = sqrt(g beta dT H)

function rodar(Ra, H) {
  var nx = H + 2, ny = H;            // uma coluna de sólido de cada lado; teto e chão são a borda do domínio
  var s = new LBM.Solver(nx, ny), N = s.N;
  var U = MA / Math.sqrt(3);
  var nu = U * H * Math.sqrt(PR / Ra), alfa = nu / PR;
  s.tau0 = 3 * nu + 0.5; s.tauT = 3 * alfa + 0.5;
  s.les = false; s.termico = true;
  s.gBeta = U * U / H;               // g beta com dT = 1 K
  for (var y = 0; y < ny; y++) {
    var e = y * nx, d = y * nx + nx - 1;
    s.tipo[e] = s.tipo[d] = LBM.SOLIDO; s.Tfixa[e] = s.Tfixa[d] = 1;
    s.fT[e] = 0.5; s.fT[d] = -0.5;
    s.T[e] = 0.5; s.T[d] = -0.5;
  }
  s.montarVizinhanca();

  // Fluxo de calor por unidade de profundidade através de cada face vertical, somado na altura,
  // dividido por alfa*dT: é o Nusselt daquela linha vertical. Faces internas: advecção com
  // média de u e T nas duas células e condução por diferença central. Paredes: u = 0 e gradiente
  // de 2a ordem com a parede no meio do link (pontos a 0, 1/2 e 3/2 células).
  function nusselt() {
    var T = s.T, ux = s.ux, soma = 0, nu0 = 0, nuH = 0, i, x, y;
    for (y = 0; y < ny; y++) {
      i = y * nx;
      nu0 += (4 - 9 * T[i + 1] + T[i + 2]) / 3;           // -dT/dx na parede quente (T_w = +1/2)
      nuH += (4 + 9 * T[i + nx - 2] - T[i + nx - 3]) / 3;  // -dT/dx na parede fria (T_w = -1/2)
    }
    for (x = 1; x < nx - 2; x++) {
      var q = 0;
      for (y = 0; y < ny; y++) {
        i = y * nx + x;
        q += 0.25 * (ux[i] + ux[i + 1]) * (T[i] + T[i + 1]) - alfa * (T[i + 1] - T[i]);
      }
      soma += q / alfa;
    }
    // média sobre H + 1 linhas verticais: as duas paredes e as H - 1 faces internas
    return { med: (soma + nu0 + nuH) / (H + 1), nu0: nu0, nuH: nuH };
  }

  // máximo de um perfil amostrado nos centros das células, com interpolação parabólica do pico
  function maximo(vals, pos) {
    var k = 0;
    for (var j = 1; j < vals.length; j++) if (vals[j] > vals[k]) k = j;
    if (k === 0 || k === vals.length - 1) return { v: vals[k], p: pos(k) };
    var a = vals[k - 1], b = vals[k], c = vals[k + 1], den = a - 2 * b + c, d = den ? 0.5 * (a - c) / den : 0;
    return { v: b - 0.25 * (a - c) * d, p: pos(k + d) };
  }

  function velocidades() {
    var esc = H / alfa, perfU = [], perfV = [], j, x;
    // linha vertical central: entre as colunas H/2 e H/2+1 (fluido de 1 a H); u na direção x
    var c = H / 2;
    for (j = 0; j < ny; j++) perfU.push(0.5 * (s.ux[j * nx + c] + s.ux[j * nx + c + 1]) * esc);
    // y medido de baixo para cima: centro da célula j fica a (H - j - 1/2) da parede de baixo
    var mu = maximo(perfU, function (k) { return (H - k - 0.5) / H; });
    // linha horizontal central: entre as linhas H/2 - 1 e H/2; v para cima = -UY
    var l = H / 2 - 1;
    for (x = 1; x <= H; x++) perfV.push(-0.5 * (s.uy[l * nx + x] + s.uy[(l + 1) * nx + x]) * esc);
    var mv = maximo(perfV, function (k) { return (k + 0.5) / H; });
    return { uMax: mu.v, yU: mu.p, vMax: mv.v, xV: mv.p };
  }

  // marcha até o regime permanente: Nusselt médio e u_max variam menos de 1e-5 (relativo)
  // entre verificações espaçadas pelo menor entre 1/20 do tempo de difusão térmica, H^2/alfa,
  // e dois tempos de queda livre, H/U
  var intervalo = Math.max(500, Math.round(Math.min(0.05 * H * H / alfa, 2 * H / U))), maxPassos = 400 * intervalo;
  var ant = null, passos = 0, ini = Date.now(), r;
  while (passos < maxPassos) {
    for (var n = 0; n < intervalo; n++) s.passo(1);
    passos += intervalo;
    if (s.instavel) throw new Error('instável em Ra = ' + Ra + ' no passo ' + passos);
    r = nusselt(); var v = velocidades();
    if (ant && Math.abs(r.med - ant.med) < 1e-5 * r.med && Math.abs(v.uMax - ant.uMax) < 1e-5 * v.uMax) break;
    ant = { med: r.med, uMax: v.uMax };
  }
  var res = velocidades();
  res.nuMed = r.med; res.nu0 = r.nu0; res.nuH = r.nuH;
  res.H = H; res.tau = s.tau0; res.tauT = s.tauT; res.passos = passos;
  res.convergiu = passos < maxPassos; res.segundos = (Date.now() - ini) / 1000;
  return res;
}

function fmt(x, c) { return x.toFixed(c === undefined ? 3 : c).replace('.', ','); }

var args = process.argv.slice(2), rapido = args.indexOf('--rapido') >= 0;
var lista = args.filter(function (a) { return a[0] !== '-'; }).map(Number);
if (!lista.length) lista = [1e3, 1e4, 1e5, 1e6];
var falhas = 0;
lista.forEach(function (Ra) {
  var ref = REF[Ra]; if (!ref) { console.log('Ra = ' + Ra + ' não tem referência'); falhas++; return; }
  var r = rodar(Ra, GRADE[Ra][rapido ? 1 : 0]);
  console.log('\nRa = ' + Ra.toExponential(0) + ': grade ' + r.H + ' x ' + r.H + ', tau = ' + fmt(r.tau, 4) +
    ', tau_T = ' + fmt(r.tauT, 4) + ', ' + r.passos + ' passos, ' + fmt(r.segundos, 1) + ' s' +
    (r.convergiu ? '' : ' (NÃO CONVERGIU)'));
  if (!r.convergiu) falhas++;
  [['Nu médio', 'nuMed', TOL.nu], ['Nu parede quente', 'nu0', TOL.nu], ['u_max', 'uMax', TOL.vel],
   ['v_max', 'vMax', TOL.vel]].forEach(function (c) {
    var dv = (r[c[1]] - ref[c[1]]) / ref[c[1]], ok = Math.abs(dv) <= c[2];
    if (!ok) falhas++;
    console.log('  ' + (c[0] + '                ').slice(0, 17) + fmt(r[c[1]]) + '  ref. ' + fmt(ref[c[1]]) +
      '  desvio ' + (dv >= 0 ? '+' : '') + fmt(100 * dv, 2) + ' %' + (ok ? '' : '  FORA DA TOLERÂNCIA'));
  });
  console.log('  posição de u_max  y = ' + fmt(r.yU) + '  ref. ' + fmt(ref.yU));
  console.log('  posição de v_max  x = ' + fmt(r.xV, 4) + '  ref. ' + fmt(ref.xV, 4));
  console.log('  Nu parede fria    ' + fmt(r.nuH) + '  (deve igualar o da parede quente)');
});
console.log(falhas ? '\n' + falhas + ' verificação(ões) fora da tolerância' : '\nTodas as verificações dentro da tolerância');
process.exit(falhas ? 1 : 0);
