/* Conferência da leitura de plantas DXF (js/vetorial.js) e do teste de ocupação do elemento vetorial (js/cena.js).
 * Monta um DXF pequeno com as entidades e situações que costumam aparecer em plantas feitas no AutoCAD e confere
 * unidades, camadas, blocos (escala, rotação, espelhamento, camada 0), arcos de polilinha e o preenchimento.
 * Uso: node validacao/dxf.js [arquivo.dxf para gravar o exemplo] */
var fs = require('fs');
var path = require('path');
global.LBM = require('../js/lbm.js');
var Cena = require('../js/cena.js');
var Vetorial = require('../js/vetorial.js');

var falhas = 0;
function confere(nome, ok, extra) {
  console.log((ok ? 'ok    ' : 'FALHOU') + '  ' + nome + (extra ? '  (' + extra + ')' : ''));
  if (!ok) falhas++;
}
function perto(a, b, tol) { return Math.abs(a - b) <= tol; }

// ---------------- DXF de exemplo (em milímetros) ----------------
// Sala de 6 m x 4 m com paredes de 150 mm (faces internas e externas), uma porta de 0,9 m na parede de baixo,
// um pilar quadrado preenchível, uma mesa redonda como bloco (inserido duas vezes, uma espelhada), cotas e texto.
function g(c, v) { return c + '\n' + v + '\n'; }
function lw(camada, pts, fechada, bojos) {
  var s = g(0, 'LWPOLYLINE') + g(8, camada) + g(90, pts.length) + g(70, fechada ? 1 : 0);
  pts.forEach(function (p, i) { s += g(10, p[0]) + g(20, p[1]); if (bojos && bojos[i]) s += g(42, bojos[i]); });
  return s;
}
function linha(camada, x1, y1, x2, y2) { return g(0, 'LINE') + g(8, camada) + g(10, x1) + g(20, y1) + g(11, x2) + g(21, y2); }
function arcoE(camada, cx, cy, r, a0, a1) { return g(0, 'ARC') + g(8, camada) + g(10, cx) + g(20, cy) + g(40, r) + g(50, a0) + g(51, a1); }
function exemploDXF() {
  var s = g(0, 'SECTION') + g(2, 'HEADER') + g(9, '$ACADVER') + g(1, 'AC1015') + g(9, '$INSUNITS') + g(70, 4) + g(0, 'ENDSEC');
  s += g(0, 'SECTION') + g(2, 'TABLES') + g(0, 'TABLE') + g(2, 'LAYER') + g(70, 5);
  ['0', 'PAREDES', 'PORTAS', 'COTAS', 'TEXTO', 'MOBILIARIO', 'PILARES'].forEach(function (n) { s += g(0, 'LAYER') + g(2, n) + g(70, 0) + g(62, 7) + g(6, 'CONTINUOUS'); });
  s += g(0, 'LAYER') + g(2, 'RASCUNHO') + g(70, 0) + g(62, -7) + g(6, 'CONTINUOUS'); // camada desligada
  s += g(0, 'ENDTAB') + g(0, 'ENDSEC');
  // bloco: mesa redonda de raio 400 mm com base no centro, na camada 0 (herda a camada da inserção)
  s += g(0, 'SECTION') + g(2, 'BLOCKS') + g(0, 'BLOCK') + g(8, '0') + g(2, 'MESA') + g(70, 0) + g(10, 0) + g(20, 0) + g(3, 'MESA');
  s += g(0, 'CIRCLE') + g(8, '0') + g(10, 0) + g(20, 0) + g(40, 400);
  s += linha('0', 0, 0, 1000, 0); // traço que mostra a rotação e o espelhamento
  s += g(0, 'ENDBLK') + g(8, '0') + g(0, 'ENDSEC');
  s += g(0, 'SECTION') + g(2, 'ENTITIES');
  // faces externas: retângulo de 6300 x 4300 com origem em (-150, -150), aberto no vão da porta
  s += lw('PAREDES', [[1900, -150], [6150, -150], [6150, 4150], [-150, 4150], [-150, -150], [1000, -150]], false);
  // contorno fechado de uma área técnica fora da sala, para o teste par-ímpar
  s += lw('PAREDES', [[4000, 3000], [5800, 3000], [5800, 3800], [4000, 3800]], true);
  // faces internas: contorno aberto com o vão da porta entre x = 1000 e 1900 na parede de baixo
  s += lw('PAREDES', [[1900, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0], [1000, 0]], false);
  s += linha('PAREDES', 1000, 0, 1000, -150) + linha('PAREDES', 1900, 0, 1900, -150);
  // porta: folha e arco de abertura (ignorados por padrão)
  s += linha('PORTAS', 1000, 0, 1000, 900) + arcoE('PORTAS', 1000, 0, 900, 0, 90);
  // pilar de 300 x 300 em (3000..3300, 2000..2300), com um canto arredondado por bojo (quarto de círculo)
  s += lw('PILARES', [[3000, 2000], [3300, 2000], [3300, 2150], [3150, 2300], [3000, 2300]], true, [0, 0, Math.tan(Math.PI / 8), 0, 0]);
  // mesas: uma normal em (1500, 3000), uma girada 90° com escala 0,5 e outra espelhada (extrusão (0, 0, -1))
  s += g(0, 'INSERT') + g(8, 'MOBILIARIO') + g(2, 'MESA') + g(10, 1500) + g(20, 3000);
  s += g(0, 'INSERT') + g(8, 'PAREDES') + g(2, 'MESA') + g(10, 4500) + g(20, 1000) + g(41, 0.5) + g(42, 0.5) + g(50, 90);
  s += g(0, 'INSERT') + g(8, 'PAREDES') + g(2, 'MESA') + g(10, -5000) + g(20, 3000) + g(210, 0) + g(220, 0) + g(230, -1);
  // anotações
  s += g(0, 'TEXT') + g(8, 'TEXTO') + g(10, 2000) + g(20, 2000) + g(40, 200) + g(1, 'SALA');
  s += g(0, 'DIMENSION') + g(8, 'COTAS') + g(10, 0) + g(20, -800) + g(70, 0);
  s += linha('COTAS', -150, -800, 6150, -800);
  s += linha('RASCUNHO', 0, 0, 50000, 50000); // camada desligada, longe: não pode aumentar a planta
  s += linha('0', 2500, 1000, 2500, 1500); // traço solto na camada 0
  s += g(0, 'ENDSEC') + g(0, 'EOF');
  return s;
}

var texto = exemploDXF();
if (process.argv[2]) { fs.writeFileSync(path.resolve(process.argv[2]), texto); console.log('Exemplo gravado em ' + process.argv[2]); }

var des = Vetorial.lerDXF(texto);
confere('unidade lida do cabeçalho ($INSUNITS = 4, mm)', des.unidade === 4);
confere('camadas encontradas', ['0', 'COTAS', 'MOBILIARIO', 'PAREDES', 'PILARES', 'PORTAS', 'RASCUNHO'].every(function (n) { return des.camadas[n]; }), Object.keys(des.camadas).join(', '));
confere('texto e cota não viram geometria', des.ignoradas.TEXT === 1 && des.ignoradas.DIMENSION === 1);
confere('camada desligada marcada', des.camadas.RASCUNHO.desligada === true);
// bloco na camada 0 herda a camada da inserção: 2 mesas em PAREDES, 1 em MOBILIARIO
confere('objetos do bloco herdam a camada da inserção', des.camadas.MOBILIARIO.aneis.length === 1 && des.camadas.PAREDES.aneis.length === 2 + 1); // 2 mesas e a área técnica

// mesa girada 90° com escala 0,5: o traço (0,0)-(1000,0) vira (4500,1000)-(4500,1500)
var tr = des.camadas.PAREDES.tracos.filter(function (p) { return p.length === 4 && perto(p[0], 4500, 1e-6); })[0];
confere('inserção com rotação e escala', tr && perto(tr[1], 1000, 1e-6) && perto(tr[2], 4500, 1e-6) && perto(tr[3], 1500, 1e-6), tr && tr.join(' '));
// mesa espelhada: centro em x = +5000 (OCS com extrusão (0,0,-1)), traço indo para -x
var tm = des.camadas.PAREDES.tracos.filter(function (p) { return p.length === 4 && perto(p[0], 5000, 1e-6) && perto(p[1], 3000, 1e-6); })[0];
confere('inserção espelhada (extrusão negativa)', tm && perto(tm[2], 4000, 1e-6), tm && tm.join(' '));
// canto arredondado do pilar: pontos do arco de bojo a 150 mm do centro (3150, 2150)
var pil = des.camadas.PILARES.aneis[0], erroR = 0;
for (var k = 0; k < pil.length; k += 2) if (pil[k] > 3150 + 1e-9 && pil[k + 1] > 2150 + 1e-9) erroR = Math.max(erroR, Math.abs(Math.hypot(pil[k] - 3150, pil[k + 1] - 2150) - 150));
confere('arco de polilinha (bojo) no raio certo', erroR < 1e-9, 'erro ' + erroR.toExponential(1) + ' mm');

var e = Vetorial.montarElemento(des, 'exemplo.dxf', { x0: 1, y0: 1, esp: 0.15 });
var m = function (n) { for (var i = 0; i < e.camadas.length; i++) if (e.camadas[i].nome === n) return e.camadas[i].modo; };
confere('modos padrão das camadas', m('PAREDES') === 'linhas' && m('PORTAS') === 'ignorar' && m('COTAS') === 'ignorar' && m('MOBILIARIO') === 'ignorar' && m('RASCUNHO') === 'ignorar' && m('PILARES') === 'linhas',
  e.camadas.map(function (c) { return c.nome + '=' + c.modo; }).join(' '));
confere('escala em metros (mm -> 0,001)', e.esc === 0.001 && !e.unidadeEstimada);
// a caixa vem das camadas ativas: de x = -150 (face externa) a 6150, e a mesa espelhada vai até 5000 + 400
confere('tamanho da planta', perto(e.larg * e.esc, 6.3, 1e-9) && perto(e.alt * e.esc, 4.3, 1e-9), (e.larg * e.esc) + ' x ' + (e.alt * e.esc) + ' m');

// ocupação em metros: origem da planta em (1, 1) da cena; ponto do desenho (X, Y) mm -> cena (1 + (X + 150)/1000, 1 + (4150 - Y)/1000)
function cena(X, Y) { return [1 + (X + 150) / 1000, 1 + (4150 - Y) / 1000]; }
var dx = 0.05;
function ocupa(X, Y) { var p = cena(X, Y); return Cena.ocupa(e, p[0], p[1], dx); }
confere('face da parede é sólida', ocupa(3000, 0) && ocupa(3000, -150) && ocupa(6150, 2000));
confere('meio da sala é ar', !ocupa(2000, 2000));
confere('vão da porta aberto (camada PORTAS ignorada)', !ocupa(1450, -75) && !ocupa(1450, 400));
confere('pilar em modo linhas é oco', !ocupa(3150, 2100) && ocupa(3000, 2150));
e.camadas.forEach(function (c) { if (c.nome === 'PILARES') c.modo = 'preencher'; });
confere('pilar em modo preencher é cheio', ocupa(3150, 2100) && ocupa(3100, 2200));
e.camadas.forEach(function (c) { if (c.nome === 'PORTAS') c.modo = 'linhas'; });
confere('porta como linhas fecha a passagem', ocupa(1000, 400));
// regra par-ímpar: na camada PAREDES em modo preencher, o retângulo fechado e as mesas ficam cheios;
// a sala (contorno aberto) continua com ar
e.camadas.forEach(function (c) { if (c.nome === 'PAREDES') c.modo = 'preencher'; });
confere('preencher enche só as formas fechadas', ocupa(4900, 3400) && ocupa(4500, 1100) && !ocupa(2000, 2000));
// caixa e coerência com Cena.caixa
var cx = Cena.caixa(e, dx);
confere('caixa do elemento cobre a planta', cx[0] <= 1 && cx[2] >= 7.3 - 1e-9 && cx[1] <= 1 && cx[3] >= 5.3 - 1e-9, cx.map(function (v) { return v.toFixed(3); }).join(' '));

// rasterização numa grade de verdade, com Bouzidi
e.camadas.forEach(function (c) { c.modo = Vetorial.modoPadrao(c.nome, { desligada: c.nome === 'RASCUNHO' }); });
var cfg = { nx: 170, largura: 8.5, altura: 6.5, nu: 1.5e-5, alfa: 2.1e-5, T0: 20, uRef: 1 };
var elementos = [e, { tipo: 'fonte', x1: 0.001, y1: 0, x2: 0.001, y2: 6.5, vel: 1, ang: 0 }, { tipo: 'abertura', x1: 8.499, y1: 0, x2: 8.499, y2: 6.5 }];
var esc = Cena.escalas(cfg, elementos);
var sol = new LBM.Solver(esc.nx, esc.ny);
var t0 = Date.now();
Cena.rasterizar(sol, elementos, esc, cfg);
var sol0 = 0; for (var i = 0; i < sol.N; i++) if (sol.tipo[i] === LBM.SOLIDO) sol0++;
confere('rasterização em grade ' + esc.nx + ' x ' + esc.ny, sol0 > 0, sol0 + ' células sólidas, ' + (Date.now() - t0) + ' ms');
// a sala é conexa com o exterior só pela porta: inunda o ar a partir do meio da sala e confere que chega à borda
var inicio = cena(2000, 2000), ix = Math.floor(inicio[0] / esc.dx), iy = Math.floor(inicio[1] / esc.dx), vis = new Uint8Array(sol.N), pilha = [iy * esc.nx + ix], borda = false;
while (pilha.length) {
  var c = pilha.pop(); if (vis[c] || sol.tipo[c] === LBM.SOLIDO) continue; vis[c] = 1;
  var x = c % esc.nx, y = (c / esc.nx) | 0; if (x === 0 || y === 0 || x === esc.nx - 1 || y === esc.ny - 1) borda = true;
  if (x > 0) pilha.push(c - 1); if (x < esc.nx - 1) pilha.push(c + 1); if (y > 0) pilha.push(c - esc.nx); if (y < esc.ny - 1) pilha.push(c + esc.nx);
}
confere('o ar da sala chega ao exterior pela porta', borda);
e.camadas.forEach(function (c) { if (c.nome === 'PORTAS') c.modo = 'linhas'; });
Cena.rasterizar(sol, elementos, esc, cfg);
vis = new Uint8Array(sol.N); pilha = [iy * esc.nx + ix]; borda = false;
while (pilha.length) {
  c = pilha.pop(); if (vis[c] || sol.tipo[c] === LBM.SOLIDO) continue; vis[c] = 1;
  x = c % esc.nx; y = (c / esc.nx) | 0; if (x === 0 || y === 0 || x === esc.nx - 1 || y === esc.ny - 1) borda = true;
  if (x > 0) pilha.push(c - 1); if (x < esc.nx - 1) pilha.push(c + 1); if (y > 0) pilha.push(c - esc.nx); if (y < esc.ny - 1) pilha.push(c + esc.nx);
}
confere('com a porta como linhas, a sala fica fechada', !borda);

// unidade estimada quando o arquivo não informa
confere('unidade estimada pelo tamanho', Vetorial.estimarUnidade(12000, 8000) === 4 && Vetorial.estimarUnidade(1200, 800) === 5 && Vetorial.estimarUnidade(12, 8) === 6);
// DWG recusado com mensagem clara
var erro = ''; try { Vetorial.lerDXF('AC1032\u0000\u0000'); } catch (x) { erro = x.message; }
confere('DWG recusado com orientação', /DWG/.test(erro));

console.log(falhas ? falhas + ' conferência(s) falharam.' : 'Todas as conferências passaram.');
process.exit(falhas ? 1 : 0);
