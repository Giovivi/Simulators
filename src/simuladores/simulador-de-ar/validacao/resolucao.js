/* Confere a análise do que a grade enxerga (Cena.analisarResolucao, LEIAME seção 2.9).
 * Primeiro, casos montados à mão com resposta conhecida; depois, um relatório dos cenários prontos
 * em cada qualidade (fração da resolução de referência), sem critério de aprovação.
 * Uso: node src/simuladores/simulador-de-ar/validacao/resolucao.js */
var caminho = require('path').join(__dirname, '..', 'js');
global.LBM = require(caminho + '/lbm.js');
global.Cena = require(caminho + '/cena.js');
var Motor = require(caminho + '/motor.js');
var Cenarios = require(caminho + '/cenarios.js');

// domínio de 1 m x 0,5 m com 100 x 50 células (dx = 1 cm), bordas fechadas
function analisar(elementos, nx) {
  var cfg = { largura: 1, altura: 0.5, nx: nx || 100, T0: 20, nu: 1.5e-5, alfa: 2.1e-5, uRef: 1, contornoCurvo: false };
  var esc = Cena.escalas(cfg, elementos), g = new Motor.Grade(esc.nx, esc.ny);
  Cena.rasterizar(g, elementos, esc, cfg);
  return Cena.analisarResolucao(g, elementos, esc.dx);
}
function ret(cx, cy, w, h, rot) { return { tipo: 'retangulo', cx: cx, cy: cy, w: w, h: h, rot: rot || 0, raioCanto: 0 }; }
function circ(cx, cy, r) { return { tipo: 'circulo', cx: cx, cy: cy, r: r }; }

var falhas = 0;
function conferir(nome, ok, detalhe) {
  console.log((ok ? 'ok    ' : 'FALHA ') + nome + (detalhe ? '  (' + detalhe + ')' : ''));
  if (!ok) falhas++;
}
function problemas(r) { return r.objetos.map(function (o) { return o.problema; }).join(',') || '-'; }

var r;
r = analisar([circ(0.5, 0.25, 0.003)]);
conferir('círculo de 0,6 cm de diâmetro com dx = 1 cm some', r.objetos.length === 1 && r.objetos[0].problema === 'sumiu', problemas(r));
r = analisar([circ(0.505, 0.255, 0.008)]);
conferir('círculo de 1,6 cm vira objeto pequeno', r.objetos.length === 1 && r.objetos[0].problema === 'pequeno', problemas(r) + ', extensão ' + (r.objetos[0] || {}).extensao);
r = analisar([circ(0.5, 0.25, 0.05)]);
conferir('círculo de 10 cm sem aviso', r.total === 0, 'extensão ' + r.porElemento[0].extensao + ' células');
// dois quadrados ligados por uma barra de 0,4 cm que passa entre os centros das células
r = analisar([{ tipo: 'poligono', pts: [[0.2, 0.2], [0.3, 0.2], [0.3, 0.248], [0.5, 0.248], [0.5, 0.2], [0.6, 0.2], [0.6, 0.3], [0.5, 0.3], [0.5, 0.252], [0.3, 0.252], [0.3, 0.3], [0.2, 0.3]] }]);
conferir('polígono com ligação mais fina que uma célula fica partido', r.objetos.length === 1 && r.objetos[0].problema === 'partido', problemas(r) + ', ' + (r.porElemento[0] || {}).partes + ' pedaços');

// fresta entre dois blocos, horizontal: largura em células
// (centro da fresta no centro de uma linha de células, y = 0,255 m)
[[0.01, true], [0.02, true], [0.03, false], [0.04, false]].forEach(function (c) {
  var vao = c[0], h = 0.1, yc = vao === 0.02 || vao === 0.04 ? 0.25 : 0.255;
  r = analisar([ret(0.3, yc - vao / 2 - h / 2, 0.2, h), ret(0.3, yc + vao / 2 + h / 2, 0.2, h)]);
  conferir('fresta de ' + Math.round(vao * 100) + ' cm entre dois blocos ' + (c[1] ? 'detectada' : 'sem aviso'),
    (r.frestas.length > 0) === c[1], r.frestas.length + ' frestas');
});
// frestas inclinadas a 45 graus: a partir de qual largura deixam de ser avisadas (só informativo para larguras intermediárias)
[[0.02, true], [0.025, null], [0.03, null], [0.035, null], [0.045, false]].forEach(function (c) {
  var vao = c[0], d = (0.06 + vao) * Math.SQRT1_2, achou = false, n = 0;
  for (var k = 0; k < 8; k++) { // várias posições em relação à grade
    var o = k * 0.00125;
    r = analisar([ret(0.5 + o, 0.25, 0.3, 0.06, 45), ret(0.5 + o + d, 0.25 + d, 0.3, 0.06, 45)]);
    if (r.frestas.some(function (q) { return !q.fechada; })) n++;
  }
  var txt = n + ' de 8 posições com aviso';
  if (c[1] === null) console.log('info  fresta de ' + (vao * 100).toFixed(1) + ' cm inclinada a 45 graus: ' + txt);
  else conferir('fresta de ' + (vao * 100).toFixed(1) + ' cm inclinada a 45 graus ' + (c[1] ? 'detectada' : 'sem aviso'), c[1] ? n === 8 : n === 0, txt);
});
// fresta mais fina que uma célula: a grade fecha a passagem
r = analisar([ret(0.3, 0.25 - 0.002 - 0.05, 0.2, 0.1), ret(0.3, 0.25 + 0.002 + 0.05, 0.2, 0.1)]);
conferir('fresta de 0,4 cm entre dois blocos aparece como fechada', r.frestas.length === 1 && r.frestas[0].fechada, r.frestas.length + ' frestas');
// blocos que se sobrepõem: nada a avisar
r = analisar([ret(0.3, 0.2, 0.2, 0.1), ret(0.3, 0.29, 0.2, 0.1)]);
conferir('blocos sobrepostos sem aviso', r.total === 0, r.total + ' avisos');
// círculo tangente ao fundo: a cunha de cada lado não é passagem
r = analisar([circ(0.505, 0.5 - 0.05, 0.05)]);
conferir('círculo encostado no fundo sem aviso de fresta fechada', !r.frestas.some(function (q) { return q.fechada; }), r.frestas.length + ' frestas');
// círculo 3 mm acima do fundo: a passagem por baixo some
r = analisar([circ(0.505, 0.5 - 0.053, 0.05)]);
conferir('círculo a 3 mm do fundo: passagem por baixo fechada', r.frestas.some(function (q) { return q.fechada; }), r.frestas.length + ' frestas');
// bolsão sem saída: entalhe de 1 cm num bloco encostado no fundo
r = analisar([ret(0.3, 0.45, 0.2, 0.1), ret(0.5, 0.45, 0.18, 0.1), ret(0.405, 0.48, 0.02, 0.04)]);
conferir('entalhe sem saída não é fresta', r.frestas.length === 0, r.frestas.length + ' frestas');
// fresta entre objeto e a borda do domínio
r = analisar([ret(0.5, 0.06, 0.3, 0.1)]);
conferir('fresta de 1 cm entre bloco e a borda detectada', r.frestas.length === 1, r.frestas.length + ' frestas');
// passagem diagonal: dois quadrados que se tocam só pelo canto
r = analisar([ret(0.405, 0.245, 0.01, 0.01), ret(0.415, 0.255, 0.01, 0.01)]);
conferir('quadrados que se tocam pelo canto deixam passagem diagonal', r.vazamentos.length === 2, r.vazamentos.length / 2 + ' passagens');
// parede inclinada: a espessura mínima de 1,5 célula impede a passagem diagonal
r = analisar([{ tipo: 'parede', x1: 0.1, y1: 0.05, x2: 0.6, y2: 0.4, esp: 0.001 }]);
conferir('parede fina inclinada não deixa passagem diagonal', r.vazamentos.length === 0, r.vazamentos.length / 2 + ' passagens');

console.log('\nCenários prontos (sem critério de aprovação):');
Object.keys(Cenarios.lista).forEach(function (nome) {
  [1, 0.75, 0.5].forEach(function (f) {
    var c = Cenarios.lista[nome].criar(), cfg = c.cfg;
    cfg.nx = f === 1 ? cfg.nx : Math.max(48, Math.round(cfg.nx * f / 8) * 8);
    var esc = Cena.escalas(cfg, c.elementos), g = new Motor.Grade(esc.nx, esc.ny);
    Cena.rasterizar(g, c.elementos, esc, cfg);
    var t0 = Date.now(), a = Cena.analisarResolucao(g, c.elementos, esc.dx), ms = Date.now() - t0;
    console.log('  ' + (nome + ' ').padEnd(16) + String(esc.nx).padStart(4) + ' células: ' + a.objetos.length + ' objetos (' + problemas(a) + '), ' +
      a.frestas.filter(function (q) { return !q.fechada; }).length + ' frestas estreitas, ' + a.frestas.filter(function (q) { return q.fechada; }).length + ' fechadas' +
      ', ' + a.vazamentos.length / 2 + ' passagens diagonais; ' + ms + ' ms');
  });
});

if (falhas) { console.log('\n' + falhas + ' caso(s) falharam.'); process.exit(1); }
console.log('\nTodos os casos passaram.');
