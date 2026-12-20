/* Conferência da biblioteca de objetos prontos (js/objetos.js): tamanho real de cada modelo, projeção nas
 * vistas de planta e de corte, faixas ocupadas na terceira dimensão e dados de calor.
 * Uso: node validacao/objetos.js */
global.LBM = require('../js/lbm.js');
var Cena = require('../js/cena.js');
var Objetos = require('../js/objetos.js');

var falhas = 0;
function confere(nome, ok, extra) {
  console.log((ok ? 'ok    ' : 'FALHOU') + '  ' + nome + (extra ? '  (' + extra + ')' : ''));
  if (!ok) falhas++;
}
function perto(a, b, tol) { return Math.abs(a - b) <= tol; }
var M = Objetos.MODELOS;

// tamanhos de referência (m): comprimento (x), largura (y) e altura (z), conforme as descrições e o LEIAME
var TAMANHOS = {
  'cama-casal': [1.93, 1.44, 1.1], 'cama-solteiro': [1.93, 0.94, 1.0], 'escrivaninha': [0.6, 1.2, 0.75],
  'cadeira': [0.45, 0.45, 0.9], 'guarda-roupa': [0.58, 1.6, 2.2], 'pessoa-em-pe': [null, null, 1.7], 'pessoa-sentada': [null, null, 1.33]
};
Object.keys(TAMANHOS).forEach(function (id) {
  var t = TAMANHOS[id], d = M[id].dim;
  confere('tamanho de ' + id, t.every(function (v, k) { return v == null || perto(d[k], v, 0.006); }), d.map(function (v) { return v.toFixed(3); }).join(' x '));
});
// todos os modelos com peças válidas e categoria
Object.keys(M).forEach(function (id) {
  var ok = M[id].pecas.every(function (p) { return p.r.every(function (r) { return r > 0; }) && p.c[2] - p.r[2] >= -1e-9; });
  var cat = Objetos.CATEGORIAS.some(function (c) { return c.modelos.indexOf(id) >= 0; });
  confere('peças de ' + id + ' acima do piso e em alguma categoria', ok && cat);
});

// planta: escrivaninha no centro (2, 2); o tampo ocupa só de 0,72 m a 0,75 m de altura no meio da mesa
var mesa = Objetos.novo('escrivaninha', 'planta', 2, 2, 2.6);
var f = Objetos.faixas(mesa, 2, 2);
confere('planta: faixa do tampo da mesa', f.length === 1 && perto(f[0][0], 0.72, 1e-9) && perto(f[0][1], 0.75, 1e-9), JSON.stringify(f));
confere('planta: fração ocupada com pé-direito de 2,6 m', perto(Objetos.fracao(mesa, 2, 2, 2.6), 0.03 / 2.6, 1e-9));
confere('planta: z0 e z1 da mesa', mesa.z0 === 0 && mesa.z1 === 0.75);
confere('planta: Cena.ocupa dentro e fora da projeção', Cena.ocupa(mesa, 2.29, 2.59, 0.01) && !Cena.ocupa(mesa, 2.31, 2, 0.01));
mesa.rot = 90; // girada 90 graus: a largura de 1,2 m passa para a horizontal da tela
var b = Cena.caixa(mesa, 0);
confere('planta: caixa da mesa girada de 90 graus', perto(b[2] - b[0], 1.2, 1e-9) && perto(b[3] - b[1], 0.6, 1e-9), b.map(function (v) { return v.toFixed(3); }).join(', '));
// notebook apoiado na mesa
var nb = Objetos.novo('notebook', 'planta', 2, 2, 2.6); nb.base = Objetos.topo(mesa, 2, 2); Objetos.atualizarExtensao(nb);
confere('planta: notebook apoiado no topo da mesa', perto(nb.z0, 0.75, 1e-9) && perto(nb.z1, 0.99, 1e-9), nb.z0 + ' a ' + nb.z1);

// corte: cama de casal vista de lado, piso em y = 3; entre os pés só os pés ocupam a faixa de 0 a 0,10 m
var cama = Objetos.novo('cama-casal', 'corte', 2, 3, 3);
var bc = Cena.caixa(cama, 0);
confere('corte: cama apoiada no piso', perto(bc[3], 3, 1e-9) && perto(bc[3] - bc[1], 1.1, 1e-9));
confere('corte: vão sob a cama livre no meio', !Cena.ocupa(cama, 2, 2.95, 0.01));
confere('corte: colchão ocupa 1,38 m na profundidade', (function () { var g = Objetos.faixas(cama, 2.2, 3 - 0.5); return g.length === 1 && perto(g[0][1] - g[0][0], 1.38, 1e-9); })());
confere('corte: pé da cama ocupa só 8 cm de cada lado', (function () { var g = Objetos.faixas(cama, bc[0] + 0.05 + 0.06, 2.95); return g.length === 2 && perto(g[0][1] - g[0][0], 0.08, 1e-9); })());
// corda de uma elipse: cabeça da pessoa em pé, no centro, tem a espessura inteira (0,16 m) e encolhe para fora
var p = Objetos.novo('pessoa-em-pe', 'corte', 1, 3, 3), cab = M['pessoa-em-pe'].pecas[M['pessoa-em-pe'].pecas.length - 1];
var xc = 1 + cab.c[0], yc = 3 - cab.c[2], g1 = Objetos.faixas(p, xc, yc), g2 = Objetos.faixas(p, xc + 0.6 * cab.r[0], yc);
confere('corte: corda da cabeça no centro e a 60 % do raio', perto(g1[0][1] - g1[0][0], 0.16, 1e-9) && perto(g2[0][1] - g2[0][0], 0.16 * 0.8, 1e-9));

// calor: potência sensível, área de troca e material no elemento, sem temperatura imposta
var sent = Objetos.novo('pessoa-sentada', 'planta', 0, 0, 2.6), nbk = Objetos.novo('notebook', 'planta', 0, 0, 2.6), arm = Objetos.novo('guarda-roupa', 'planta', 0, 0, 2.6);
confere('calor: pessoa sentada com 70 W, 1,8 m² e material corpo', sent.potencia === 70 && sent.areaTroca === 1.8 && sent.material === 'corpo' && sent.massa === 70 && sent.temp === null);
confere('calor: notebook com 30 W de eletrônico', nbk.potencia === 30 && nbk.material === 'eletronico');
confere('calor: guarda-roupa sem potência, de madeira', arm.potencia == null && arm.material === 'madeira' && arm.temp === null);

console.log(falhas ? falhas + ' conferência(s) falharam.' : 'Todas as conferências passaram.');
process.exit(falhas ? 1 : 0);
