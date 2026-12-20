/* Interface do simulador: ferramentas de desenho, painel de propriedades, laço de simulação e desenho. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var tela = $('tela'), ctx = tela.getContext('2d');
  var fundo = document.createElement('canvas'), fctx = fundo.getContext('2d');   // campo na resolução da grade
  var rastro = document.createElement('canvas'), rctx = rastro.getContext('2d'); // rastros das partículas
  var dpr = window.devicePixelRatio || 1;

  var E = {
    cfg: null, elementos: [], esc: null, sol: null, img: null,
    sel: -1, ferramenta: 'selecionar', rodando: true, tempo: 0, quadro: 0,
    campo: 'velocidade', particulas: true, linhas: false, vetores: false, media: false,
    escalaFixa: false, faixa: [0, 1], faixaFixa: [0, 1],
    velocidade: 'max', ritmo: null, passosPorSeg: 0, metaIgnorada: null,
    vista: { s: 1, ox: 0, oy: 0 }, historico: [], refazer: [], ultimoHist: 0, copia: null,
    desenho: null, arrasto: null, poligono: null,
    buf: null, somas: null, nMedia: 0, linhasCache: null, parts: null, fontesCel: [],
    forcasMed: {}, sondaHist: {}, aviso: '', alfaMapa: 0.62, comparacoes: [],
    regua: true, gradeRef: false, modoTamanho: 'manter',
    verCelulas: false, resolucao: null, resolucaoOculta: null, celulasImg: null,
    encaixe: lerEncaixe(), marca: null, // encaixe ao desenhar e ponto encaixado (para a marca na tela)
    unidadeVel: lerUnidadeVel(), grupo: [] // unidade das velocidades exibidas; índices da seleção múltipla
  };
  // preferências de encaixe guardadas entre as sessões
  function lerEncaixe() {
    var o = { grade: true, objetos: true, passo: 0 };
    try { var g = JSON.parse(localStorage.getItem('simuladorAr.encaixe')); if (g) for (var k in o) if (k in g) o[k] = g[k]; } catch (err) { /* sem armazenamento local */ }
    return o;
  }
  /* Unidade em que as velocidades aparecem na tela e no painel. O cálculo, a cena salva e o CSV usam sempre m/s;
   * 1 km/h = 1000 m / 3600 s, então o valor em km/h é o valor em m/s multiplicado por 3,6. */
  var UNIDADES_VEL = { 'm/s': 1, 'km/h': 3.6 };
  function lerUnidadeVel() {
    try { var u = localStorage.getItem('simuladorAr.unidadeVel'); if (UNIDADES_VEL[u]) return u; } catch (err) { /* sem armazenamento local */ }
    return 'm/s';
  }
  function fatorVel() { return UNIDADES_VEL[E.unidadeVel] || 1; }
  function fmtVel(v, d) { return fmt(v * fatorVel(), d) + ' ' + E.unidadeVel; }
  function gravarEncaixe() { try { localStorage.setItem('simuladorAr.encaixe', JSON.stringify(E.encaixe)); } catch (err) { /* sem armazenamento local */ } }

  var NOMES = { roda: 'Roda (só desenho)', fonte: 'Saída de ar', abertura: 'Abertura', parede: 'Parede', vao: 'Vão (porta/janela)', circulo: 'Círculo', retangulo: 'Retângulo',
    poligono: 'Polígono', pincel: 'Desenho livre', mascara: 'Planta importada', vetorial: 'Planta vetorial', sonda: 'Sonda', objeto: 'Objeto' };

  var ICONES = {
    selecionar: '<path d="M6 3l12 9-5 1 3 7-3 1-3-7-4 4z"/>',
    fonte: '<path d="M4 5v14" stroke-width="3"/><path d="M8 12h10m-4-4l4 4-4 4" fill="none"/>',
    abertura: '<path d="M20 5v14" stroke-dasharray="3 2" stroke-width="3"/><path d="M4 12h10m-4-4l4 4-4 4" fill="none"/>',
    parede: '<path d="M4 18L20 6" stroke-width="4"/>',
    vao: '<path d="M3 12h6m6 0h6" stroke-width="4"/><path d="M9 12a6 6 0 0 1 6-6" fill="none"/>',
    circulo: '<circle cx="12" cy="12" r="7"/>',
    retangulo: '<rect x="5" y="7" width="14" height="10" rx="3" transform="rotate(-15 12 12)"/>',
    poligono: '<path d="M5 18l3-11 8-2 4 8-6 6z"/>',
    pincel: '<path d="M4 17c3-6 6 2 9-4s5-5 7-4" fill="none" stroke-width="3"/>',
    sonda: '<circle cx="12" cy="12" r="3"/><path d="M12 3v5m0 8v5M3 12h5m8 0h5" fill="none"/>',
    borracha: '<path d="M8 19h11M5 14l8-8 6 6-6 6H9z"/>',
    importar: '<path d="M4 4h16v16H4z" fill="none"/><path d="M4 12h7v8M11 4v5h9" fill="none"/>',
    importarPerfil: '<path d="M2 16h20v-3l-3-1-3-4H8l-3 4-3 1z" fill="none"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>',
    pessoas: '<circle cx="12" cy="5" r="2.6"/><path d="M8.5 21v-8.5c0-2 1.5-3.5 3.5-3.5s3.5 1.5 3.5 3.5V21" fill="none" stroke-width="2.4"/>',
    moveis: '<path d="M3 19V8m0 5h18v6M3 13v-2h7v2" fill="none" stroke-width="2"/><path d="M10 13v-3h9a2 2 0 0 1 2 2v1" fill="none" stroke-width="2"/>',
    aparelhos: '<path d="M5 15V6h14v9" fill="none" stroke-width="2"/><path d="M2.5 15h19l-1.5 3H4z" stroke-width="1.2"/>'
  };
  var FERRAMENTAS = [
    ['selecionar', 'Selecionar', 'V'], null, ['fonte', 'Saída de ar', 'F'], ['abertura', 'Abertura', 'A'], null,
    ['parede', 'Parede', 'P'], ['vao', 'Vão', 'O'], ['circulo', 'Círculo', 'C'], ['retangulo', 'Retângulo', 'R'],
    ['poligono', 'Polígono', 'G'], ['pincel', 'Desenho livre', 'D'], null, ['@objetos'], null, ['sonda', 'Sonda', 'S'], ['borracha', 'Apagar', 'E'], null,
    ['importar', 'Importar planta', 'I'], ['importarPerfil', 'Importar veículo', 'K']
  ];
  var DICAS = {
    selecionar: 'Clique para selecionar e arraste para mover. Arraste a partir de uma área vazia para selecionar com um retângulo tudo o que ficar inteiro dentro dele; Shift+clique acrescenta ou tira um objeto. Nas formas, os quadrados mudam o tamanho, a bolinha de cima gira e, no polígono, os vértices se arrastam. Na saída de ar, arraste a ponta da seta para mudar direção e velocidade. As setas do teclado movem o selecionado uma célula (Shift: dez; Alt: um décimo).',
    fonte: 'Arraste um traço onde o ar sai. A seta começa perpendicular ao traço, apontando para dentro do ambiente.',
    abertura: 'Arraste um traço por onde o ar pode sair do ambiente (pressão ambiente).',
    parede: 'Arraste para criar a parede. Shift prende o ângulo; Ctrl desliga o encaixe.',
    vao: 'Arraste sobre uma parede para abrir uma porta ou janela.',
    circulo: 'Arraste do centro para fora. Depois, com Selecionar, as alças mudam o raio.', retangulo: 'Arraste de um canto ao outro. Depois, com Selecionar, use as alças para mudar o tamanho e girar.',
    poligono: 'Clique nos vértices. Feche com duplo clique, Enter ou clicando no primeiro ponto. Esc cancela.',
    pincel: 'Arraste para desenhar um obstáculo à mão livre.', sonda: 'Clique para medir velocidade, pressão e temperatura no ponto.',
    borracha: 'Clique num elemento para apagá-lo.'
  };

  // ---------------- utilidades ----------------
  function fmt(v, d) { if (v == null || !isFinite(v)) return '–'; var a = Math.abs(v); if (a !== 0 && (a < 1e-3 || a >= 1e5)) return v.toExponential(2).replace('.', ','); return v.toFixed(d == null ? 2 : d).replace('.', ','); }
  function clonar(o) { return JSON.parse(JSON.stringify(o)); }
  function serializar() {
    return JSON.stringify({ versao: 1, cfg: E.cfg, elementos: E.elementos.map(function (e) {
      if (e.tipo !== 'mascara') return e;
      var c = {}; for (var k in e) if (k !== 'dados') c[k] = e[k]; c.rle = rle(e.dados); return c;
    }) });
  }
  function desserializar(txt) {
    var o = JSON.parse(txt);
    o.elementos.forEach(function (e) { if (e.tipo === 'mascara' && e.rle) { e.dados = derle(e.rle, e.mw * e.mh); delete e.rle; } });
    return o;
  }
  function rle(a) { var r = [], v = a[0], n = 0; for (var i = 0; i < a.length; i++) { if (a[i] === v) n++; else { r.push(n); v = a[i]; n = 1; } } r.push(n); return { inicio: a[0], runs: r }; }
  function derle(o, N) { var a = new Uint8Array(N), v = o.inicio, p = 0; o.runs.forEach(function (n) { a.fill(v, p, p + n); p += n; v = 1 - v; }); return a; }
  // Histórico: E.historico guarda estados anteriores (Desfazer) e E.refazer os desfeitos (Refazer).
  // Qualquer mudança nova apaga o que havia para refazer.
  function empilhar(estado) {
    E.historico.push(estado); if (E.historico.length > 60) E.historico.shift();
    E.refazer = []; atualizarBotoesHistorico();
  }
  function guardarHistorico(forcar) {
    var agora = performance.now();
    if (!forcar && agora - E.ultimoHist < 800) return; // agrupa ajustes seguidos (teclas repetidas) num passo só
    E.ultimoHist = agora; empilhar(serializar());
  }
  function aplicarEstado(txt) {
    var o = desserializar(txt); E.cfg = o.cfg; E.elementos = o.elementos; E.sel = -1; E.grupo = []; E.sondaHist = {}; E.ultimoHist = 0;
    reconstruir(); montarPainel(); atualizarBotoesHistorico();
  }
  function desfazer() {
    if (!E.historico.length) return;
    E.refazer.push(serializar()); aplicarEstado(E.historico.pop());
  }
  function refazer() {
    if (!E.refazer.length) return;
    var r = E.refazer.pop(); E.historico.push(serializar()); aplicarEstado(r);
  }
  function atualizarBotoesHistorico() { $('btDesfazer').disabled = !E.historico.length; $('btRefazer').disabled = !E.refazer.length; }

  // ---------------- copiar, colar, duplicar, mover e espelhar o selecionado ----------------
  function copiarElemento(e) { // cópia independente; a planta importada leva a grade (dados) e a imagem de origem (_lum)
    var raso = {}; for (var k in e) if (k !== 'dados') raso[k] = e[k];
    var c = clonar(raso);
    if (e.dados) c.dados = e.dados.slice();
    if (e._lum) Object.defineProperty(c, '_lum', { value: e._lum, enumerable: false });
    return c;
  }
  /* Seleção: E.sel é o índice do objeto selecionado (ou -1). Com vários objetos selecionados (retângulo de
   * seleção, Shift+clique ou Ctrl+A), E.grupo guarda os índices em ordem crescente e E.sel fica -1. */
  function grupoAtivo() { return E.sel < 0 && E.grupo.length > 1; }
  function selecionados() { return grupoAtivo() ? E.grupo.slice() : E.sel >= 0 ? [E.sel] : []; }
  function definirSelecao(ids) {
    ids = ids.filter(function (id, i) { return id >= 0 && id < E.elementos.length && ids.indexOf(id) === i; }).sort(function (a, b) { return a - b; });
    E.sel = ids.length === 1 ? ids[0] : -1; E.grupo = ids.length > 1 ? ids : [];
  }
  function deslocamentoColar() { return [E.cfg.largura * 0.03, E.cfg.altura * 0.03]; }
  function inserirCopias(lista) {
    guardarHistorico(true); var n0 = E.elementos.length;
    lista.forEach(function (c) { E.elementos.push(c); });
    definirSelecao(lista.map(function (c, i) { return n0 + i; })); reconstruir(); montarPainel();
  }
  function copiar() {
    var ids = selecionados(); if (!ids.length) return false;
    E.copia = { lista: ids.map(function (id) { return copiarElemento(E.elementos[id]); }), n: 0 }; return true;
  }
  function recortar() { if (copiar()) apagarSelecionado(); }
  function colar() { // cada colagem seguida desloca a cópia um pouco mais, para não ficarem sobrepostas
    if (!E.copia) return;
    var d = deslocamentoColar(); E.copia.n++;
    inserirCopias(E.copia.lista.map(function (e) { var c = copiarElemento(e); mover(c, d[0] * E.copia.n, d[1] * E.copia.n); return c; }));
  }
  function duplicar() {
    var ids = selecionados(); if (!ids.length) return;
    var d = deslocamentoColar();
    inserirCopias(ids.map(function (id) { var c = copiarElemento(E.elementos[id]); mover(c, d[0], d[1]); return c; }));
  }
  function apagarSelecionado() {
    var ids = selecionados(); if (!ids.length) return;
    guardarHistorico(true);
    ids.sort(function (a, b) { return b - a; }).forEach(function (id) { E.elementos.splice(id, 1); });
    E.sel = -1; E.grupo = []; E.sondaHist = {}; reconstruir(); montarPainel();
  }
  // setas do teclado: o desenho acompanha na hora; a grade é refeita quando as teclas param
  function moverComTeclado(dx, dy) {
    var ids = selecionados(); if (!ids.length) return;
    guardarHistorico(); ids.forEach(function (id) { mover(E.elementos[id], dx, dy); }); atualizarCamposSelecao();
    clearTimeout(E.timerSetas); E.timerSetas = setTimeout(function () { reconstruir(); montarPainel(); }, 200);
  }
  // Reflexão em torno do eixo vertical (horizontal = true, troca esquerda e direita) ou horizontal
  // que passa pelo centro da caixa do objeto ou, na seleção múltipla, da caixa que contém todos os selecionados.
  // Ângulos medidos no sentido anti-horário a partir de +x: a reflexão esquerda-direita leva θ em 180° - θ
  // e a de cima-baixo leva θ em -θ.
  function caixaSelecao(ids) { // caixa alinhada aos eixos que contém os objetos; no retângulo girado, pelos cantos
    var b = [Infinity, Infinity, -Infinity, -Infinity];
    ids.forEach(function (id) {
      var e = E.elementos[id], c = e.tipo === 'retangulo' ? null : Cena.caixa(e, 0);
      if (!c) { c = [Infinity, Infinity, -Infinity, -Infinity]; Medidas.pontos(e).forEach(function (q) { c[0] = Math.min(c[0], q[0]); c[1] = Math.min(c[1], q[1]); c[2] = Math.max(c[2], q[0]); c[3] = Math.max(c[3], q[1]); }); }
      b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]); b[2] = Math.max(b[2], c[2]); b[3] = Math.max(b[3], c[3]);
    });
    return b;
  }
  function espelhar(horizontal) {
    var ids = selecionados(); if (!ids.length) return;
    if (ids.some(function (id) { return E.elementos[id].tipo === 'mascara'; })) { avisar('A planta importada não pode ser espelhada; espelhe a imagem antes de importar.', true); return; }
    if (!horizontal && ids.some(function (id) { var o = E.elementos[id]; return o.tipo === 'objeto' && o.vista !== 'planta'; })) { avisar('No corte, a vertical é a da gravidade: um objeto pronto não pode ficar de cabeça para baixo.', true); return; }
    var b = caixaSelecao(ids), c = horizontal ? (b[0] + b[2]) / 2 : (b[1] + b[3]) / 2;
    guardarHistorico(true);
    ids.forEach(function (id) { espelharEm(E.elementos[id], horizontal, c); });
    reconstruir(); montarPainel();
  }
  function espelharEm(e, horizontal, c) {
    var ref = function (v) { return 2 * c - v; };
    if (e.tipo === 'vetorial') { // reflete o desenho dentro da própria caixa (coordenadas locais) e leva o centro para o lado refletido
      var b0 = Cena.caixa(e, 0), c0 = horizontal ? (b0[0] + b0[2]) / 2 : (b0[1] + b0[3]) / 2;
      var j = horizontal ? 0 : 1, lim = horizontal ? e.larg : e.alt;
      e.camadas.forEach(function (cm) { cm.tracos.concat(cm.aneis).forEach(function (q) { for (var k = j; k < q.length; k += 2) q[k] = lim - q[k]; }); });
      if (e._ind) e._ind = {}; if (e._caminhos) e._caminhos = null;
      var b1 = Cena.caixa(e, 0), c1 = horizontal ? (b1[0] + b1[2]) / 2 : (b1[1] + b1[3]) / 2;
      if (horizontal) e.x0 += ref(c0) - c1; else e.y0 += ref(c0) - c1;
      return;
    }
    if ('x1' in e) { if (horizontal) { e.x1 = ref(e.x1); e.x2 = ref(e.x2); } else { e.y1 = ref(e.y1); e.y2 = ref(e.y2); } }
    if (e.pts) e.pts.forEach(function (p) { if (horizontal) p[0] = ref(p[0]); else p[1] = ref(p[1]); });
    if ('cx' in e) { if (horizontal) e.cx = ref(e.cx); else e.cy = ref(e.cy); } // círculo, retângulo e roda: o centro
    if (e.tipo === 'sonda') { if (horizontal) e.x = ref(e.x); else e.y = ref(e.y); }
    if (e.tipo === 'retangulo') e.rot = normAng(-(e.rot || 0));
    // objeto pronto: espelha o modelo e troca o ângulo, R(θ)M vira R(-θ)M' (esquerda-direita) ou R(180° - θ)M' (cima-baixo, só na planta)
    if (e.tipo === 'objeto') { e.espelhar = !e.espelhar; if (e.vista === 'planta') e.rot = normAng(horizontal ? -(e.rot || 0) : 180 - (e.rot || 0)); }
    // a oscilação da direção (giro) não troca de sinal: a reflexão só a defasa de meio período
    if (e.tipo === 'fonte') e.ang = normAng(horizontal ? 180 - e.ang : -e.ang);
  }
  function avisar(txt, info) { var a = $('aviso'); if (!txt) { a.hidden = true; posicionarAvisoResolucao(); return; } a.hidden = false; a.textContent = txt; a.className = 'aviso' + (info ? ' info' : ''); posicionarAvisoResolucao(); }
  // o aviso de resolução fica logo abaixo do aviso geral, quando este aparece
  function posicionarAvisoResolucao() {
    var g = $('aviso'), r = $('avisoResolucao'); if (!r || r.hidden) return;
    r.style.top = g.hidden ? '' : (g.offsetTop + g.offsetHeight + 8) + 'px';
  }

  // ---------------- vista ----------------
  function ajustarTela() {
    var r = tela.getBoundingClientRect();
    tela.width = Math.max(10, Math.round(r.width * dpr)); tela.height = Math.max(10, Math.round(r.height * dpr));
    rastro.width = tela.width; rastro.height = tela.height;
  }
  function enquadrar() {
    var W = tela.width, H = tela.height, M = Dominio.MARGEM;
    var mE = M.esq * dpr, mT = M.topo * dpr, mD = M.dir * dpr, mB = M.base * dpr; // espaço para as réguas em metros
    var s = Math.min((W - mE - mD) / E.cfg.largura, (H - mT - mB) / E.cfg.altura);
    E.vista.s = s; E.vista.ox = mE + (W - mE - mD - E.cfg.largura * s) / 2; E.vista.oy = mT + (H - mT - mB - E.cfg.altura * s) / 2;
    rctx.clearRect(0, 0, rastro.width, rastro.height);
  }
  function paraTela(x, y) { return [E.vista.ox + x * E.vista.s, E.vista.oy + y * E.vista.s]; }
  function paraMundo(px, py) { return [(px - E.vista.ox) / E.vista.s, (py - E.vista.oy) / E.vista.s]; }
  function posMouse(ev) { var r = tela.getBoundingClientRect(); return [(ev.clientX - r.left) * dpr, (ev.clientY - r.top) * dpr]; }

  // ---------------- simulação ----------------
  /* O estado completo do LBM fica no motor (js/motor.js), que roda num Web Worker quando possível.
   * E.sol é a grade do lado da interface: tipo das células (rasterizado aqui) e o último retrato dos
   * campos macroscópicos (rho, ux, uy, T) que o motor devolveu. Desenho, sondas, médias e partículas
   * leem só E.sol. */
  var exec = new Execucao('js/trabalhador.js');
  var crono = new Cronometro($('palco')); // tempo físico simulado (E.tempo), no canto superior direito
  E.exec = exec; E.idGrade = 0; E.devolver = null;

  function reconstruir(reiniciarFluxo) {
    var cfg = E.cfg, esc = Cena.escalas(cfg, E.elementos, cfg.fatorU), sol = E.sol, novo = false, reescala = 0, i;
    if (!sol || sol.nx !== esc.nx || sol.ny !== esc.ny || reiniciarFluxo) {
      sol = E.sol = new Motor.Grade(esc.nx, esc.ny); sol.id = ++E.idGrade; novo = true; E.tempo = 0; E.devolver = null; E.ritmo = null; E.amostrasVel = 0;
      if (cfg.Tinicial != null) sol.T.fill(cfg.Tinicial - cfg.T0);
      E.buf = new Float32Array(sol.N); E.img = fctx.createImageData(esc.nx, esc.ny); fundo.width = esc.nx; fundo.height = esc.ny;
      E.parts = new Visual.Particulas(Math.min(6000, Math.round(sol.N / 12)));
    } else if (E.esc && Math.abs(E.esc.cv / esc.cv - 1) > 1e-9) {
      reescala = E.esc.cv / esc.cv; Motor.reescalarMacros(sol, reescala);
    }
    E.esc = esc;
    var av = Cena.rasterizar(sol, E.elementos, esc, cfg);
    exec.configurar(Motor.mensagemConfigurar(sol, { novo: novo, reescala: reescala, esc: esc, parametros: Motor.parametros(cfg, esc),
      Tinicial: cfg.Tinicial != null ? cfg.Tinicial - cfg.T0 : null, perturbacao: cfg.perturbacao }));
    E.fontesCel = []; for (i = 0; i < sol.N; i++) if (sol.tipo[i] === LBM.FONTE) E.fontesCel.push(i);
    if (novo) for (i = 0; i < E.parts.n; i++) E.parts.renascer(sol, i, E.fontesCel);
    zerarMedia(); E.linhasCache = null; E.forcasMed = {};
    if (av.fontes && av.semSaida) avisar('Não há abertura: o ar não tem por onde sair e a pressão sobe. Use a ferramenta Abertura.', true); else avisar('');
    if (novo) enquadrar();
    atualizarSeletorQualidade();
    agendarAnaliseGrade();
  }
  function zerarMedia() { if (!E.sol) return; var N = E.sol.N; E.somas = { ux: new Float64Array(N), uy: new Float64Array(N), rho: new Float64Array(N), T: new Float64Array(N) }; E.nMedia = 0; }

  /* Velocidade da simulação (E.velocidade):
   *   'max':   o mais rápido possível. Cada lote dura até 14 ms de cálculo; com o motor no Worker, o
   *            próximo lote é pedido assim que o anterior chega, e a interface segue livre entretanto.
   *   número:  meta de segundos simulados por segundo real (1 = tempo real). O lote pede só os passos
   *            que faltam para o tempo simulado acompanhar o relógio: alvo = (meta·Δt_real - avanço)/Δt.
   *            Se o cálculo não alcança a meta, ele vai no máximo possível e o atraso não se acumula
   *            (o relógio de referência é reposicionado), para não disparar depois de uma pausa.
   *   'pN':    N passos fixos por quadro (para acompanhar o início do escoamento devagar).
   * Os passos têm sempre o mesmo Δt físico: a meta muda quantos passos são feitos, não a física. */
  var ATRASO_MAX = 0.25; // atraso máximo tolerado em relação ao relógio, em segundos reais
  function metaVelocidade() { return typeof E.velocidade === 'number' ? E.velocidade : 0; }
  function encadear() { return E.velocidade === 'max' || metaVelocidade() > 0; }
  function simular() {
    var fontes = [], ids = [], v = E.velocidade, alvo = 1e9, orcamento = 14;
    if (typeof v === 'number') {
      var t = performance.now();
      if (!E.ritmo || E.tempo < E.ritmo.sim) E.ritmo = { real: t, sim: E.tempo };
      var falta = E.ritmo.sim + v * (t - E.ritmo.real) / 1000 - E.tempo;
      if (falta > v * ATRASO_MAX) { E.ritmo = { real: t - 1000 * ATRASO_MAX, sim: E.tempo }; falta = v * ATRASO_MAX; }
      alvo = Math.floor(falta / E.esc.dt);
      if (alvo < 1) return; // adiantado em relação ao relógio: espera
    } else if (v !== 'max') { alvo = +v.slice(1); orcamento = 1e9; }
    E.elementos.forEach(function (e, id) { if (e.tipo === 'fonte' && !e.fechada) { fontes.push(e); ids.push(id); } });
    if (exec.avancar({ tipo: 'avancar', alvo: alvo, orcamento: orcamento, fontes: fontes, ids: ids, devolver: E.devolver }, receberPassos)) E.devolver = null;
  }
  // "Passo": avança um lote só (o que couber em 14 ms de cálculo, ou os N passos fixos escolhidos)
  function passoUnico() {
    var v = E.velocidade, guarda = v;
    if (typeof v === 'number') E.velocidade = 'max';
    simular(); E.velocidade = guarda; E.ritmo = null;
  }

  var VELOCIDADES = [['max', 'Máxima'], [1, 'Tempo real (1×)'], [2, '2×'], [10, '10×'], [60, '60×'],
    ['p1', '1 passo por quadro'], ['p3', '3 passos por quadro'], ['p10', '10 passos por quadro']];
  function montarSeletorVelocidade() {
    var sel = $('selVelocidade');
    VELOCIDADES.forEach(function (o, i) { var op = el('option', { value: i, texto: o[1] }); if (o[0] === E.velocidade) op.selected = true; sel.appendChild(op); });
    sel.addEventListener('change', function () {
      E.velocidade = VELOCIDADES[+sel.value][0]; E.ritmo = null; E.metaIgnorada = null; $('avisoMeta').hidden = true;
      crono.definirMeta(metaVelocidade());
      if (E.rodando && exec.emSegundoPlano) simular();
    });
    crono.definirMeta(metaVelocidade());
  }

  /* Meta de velocidade não alcançada: o custo de um segundo simulado é proporcional a (células) x
   * (passos por segundo simulado) = (nx·ny) x (1/Δt). Como Δt = Δx·U_rede/U_max é proporcional a Δx
   * (escala acústica, Mach de rede fixo) e ny é proporcional a nx, o custo cresce com nx^3. A
   * resolução que alcança a meta é então nx·(capacidade/meta)^(1/3), com 15 % de folga. A troca nunca é automática:
   * o aviso mostra o que se perde e a pessoa decide. */
  var NX_MIN_META = 48;
  function chaveMeta() { return metaVelocidade() + '|' + E.cfg.nx; }
  function capacidade() { return E.amostrasVel >= 5 ? E.passosPorSeg * E.esc.dt : 0; } // segundos simulados por segundo de cálculo
  function sugestaoResolucao() {
    var meta = metaVelocidade(), cap = capacidade(), nx = E.cfg.nx;
    if (!(meta > 0) || !(cap > 0) || cap >= 0.9 * meta) return null;
    var n = Math.floor(nx * Math.pow(cap / (1.15 * meta), 1 / 3) / 8) * 8; // folga de 15 % para o custo fixo de cada lote (retrato, mensagens)
    var o = { meta: meta, cap: cap, nx: n, viavel: n >= NX_MIN_META };
    if (!o.viavel) { o.nx = NX_MIN_META; o.capMin = cap * Math.pow(nx / NX_MIN_META, 3); }
    o.dx = E.cfg.largura / o.nx;
    // saídas de ar que ficariam com poucas células na nova grade
    o.estreitas = E.elementos.filter(function (e) { return e.tipo === 'fonte' && !e.fechada && Math.hypot(e.x2 - e.x1, e.y2 - e.y1) < 4 * o.dx; }).length;
    return o;
  }
  function textoComprimento(m) { return m < 0.1 ? fmt(m * 1000, 0) + ' mm' : m < 1 ? fmt(m * 100, 1) + ' cm' : fmt(m, 2) + ' m'; }
  function verificarMeta() {
    var a = $('avisoMeta'), s = E.rodando ? sugestaoResolucao() : null;
    if (!s || crono.razao >= 0.9 * s.meta || E.metaIgnorada === chaveMeta()) { a.hidden = true; return; }
    var meta = Cronometro.formatarRazao(s.meta).replace(' o tempo real', ''), cap = Cronometro.formatarRazao(s.cap);
    var t = 'Meta de ' + meta + ' não alcançada: com ' + E.cfg.nx + ' células na largura, o cálculo chega a cerca de ' + cap + '. ';
    var bt = $('btMetaResolucao');
    if (s.viavel) {
      t += 'Com ' + s.nx + ' células (Δx = ' + textoComprimento(s.dx) + ') chegaria perto da meta, mas detalhes menores que cerca de ' + textoComprimento(2 * s.dx) +
        ' deixam de ser resolvidos e a viscosidade numérica aumenta' + (s.estreitas ? '; ' + s.estreitas + (s.estreitas > 1 ? ' saídas de ar ficariam' : ' saída de ar ficaria') + ' com menos de 4 células' : '') + '. Trocar a resolução reinicia o ar.';
      bt.textContent = 'Usar ' + s.nx + ' células'; bt.hidden = false; bt.dataset.nx = s.nx;
    } else {
      t += 'Nem com ' + NX_MIN_META + ' células a meta seria alcançada (chegaria a cerca de ' + Cronometro.formatarRazao(s.capMin) + '). Escolha uma meta menor.';
      bt.hidden = true;
    }
    $('avisoMetaTexto').textContent = t; a.hidden = false;
  }
  /* Qualidade: fração da resolução de referência da cena (cfg.nxRef, a do cenário ou da cena aberta).
   * Como o custo de um segundo simulado cresce com nx^3 (seção 2.8 do LEIAME), 3/4 da resolução
   * deixa o cálculo cerca de 2,4 vezes mais rápido e metade, cerca de 8 vezes. A física é a mesma;
   * muda o que a grade consegue representar. */
  var QUALIDADES = [
    { id: 'precisa', nome: 'Precisa', f: 1, dica: 'Resolução completa da cena. Mais detalhe, mais lenta.' },
    { id: 'equilibrada', nome: 'Equilibrada', f: 0.75, dica: '3/4 das células na largura: cerca de 2,4 vezes mais rápida. Detalhes um pouco maiores deixam de ser resolvidos.' },
    { id: 'rapida', nome: 'Rápida', f: 0.5, dica: 'Metade das células na largura: cerca de 8 vezes mais rápida. Frestas e saídas de ar estreitas ficam grosseiras e a viscosidade numérica dobra.' }
  ];
  function nxQualidade(q) { return q.f === 1 ? E.cfg.nxRef : Math.max(NX_MIN_META, Math.round(E.cfg.nxRef * q.f / 8) * 8); }
  function montarSeletorQualidade() {
    var sel = $('selQualidade');
    QUALIDADES.forEach(function (q, i) { sel.appendChild(el('option', { value: i, texto: q.nome, title: q.dica })); });
    sel.appendChild(el('option', { value: 'outra', texto: 'Personalizada', title: 'Resolução escolhida à mão em Tamanho do domínio e escala.' }));
    sel.addEventListener('change', function () { if (sel.value !== 'outra') aplicarQualidade(QUALIDADES[+sel.value]); });
  }
  function atualizarSeletorQualidade() {
    var sel = $('selQualidade'); if (!sel || !sel.options.length) return;
    var v = 'outra';
    QUALIDADES.forEach(function (q, i) { if (nxQualidade(q) === E.cfg.nx && v === 'outra') v = String(i); });
    sel.value = v; sel.options[sel.options.length - 1].hidden = v !== 'outra';
    sel.title = v === 'outra' ? 'Resolução personalizada: ' + E.cfg.nx + ' células na largura.' : QUALIDADES[+v].dica;
  }
  function aplicarQualidade(q) {
    var n = nxQualidade(q); if (n === E.cfg.nx) return;
    guardarHistorico(true); E.cfg.nx = n; reconstruir(true); montarPainel(); montarPainelDominio();
    var dx = E.cfg.largura / n, estreitas = E.elementos.filter(function (e) { return e.tipo === 'fonte' && !e.fechada && Math.hypot(e.x2 - e.x1, e.y2 - e.y1) < 4 * dx; }).length;
    avisar('Qualidade ' + q.nome + ': ' + n + ' células na largura (Δx = ' + textoComprimento(dx) + ')' +
      (q.f < 1 ? ', cerca de ' + fmt(1 / Math.pow(q.f, 3), 1) + ' vezes mais rápida que a Precisa; detalhes menores que cerca de ' + textoComprimento(2 * dx) + ' deixam de ser resolvidos' : '') +
      (estreitas ? '. ' + estreitas + (estreitas > 1 ? ' saídas de ar ficam' : ' saída de ar fica') + ' com menos de 4 células' : '') + '. O ar foi reiniciado.', true);
  }

  function aplicarResolucaoMeta() {
    var n = +$('btMetaResolucao').dataset.nx; if (!(n > 0)) return;
    guardarHistorico(true); E.cfg.nx = n; reconstruir(true); montarPainel(); montarPainelDominio();
    $('avisoMeta').hidden = true;
  }

  function receberPassos(r) {
    var sol = E.sol;
    if (r.id !== sol.id) { // lote calculado numa grade que já foi substituída
      if (E.rodando && exec.emSegundoPlano && encadear()) simular();
      return;
    }
    var n = r.n;
    E.devolver = [sol.rho, sol.ux, sol.uy, sol.T];
    sol.rho = r.rho; sol.ux = r.ux; sol.uy = r.uy; sol.T = r.T; sol.passos = r.passos; sol.cortadas = r.cortadas; E.tempo = r.tempo;
    E.termica = r.termica || null; // temperaturas de objetos e superfícies e vazão das aberturas (js/termica.js)
    if (r.instavel) {
      // com qualidade reduzida, a instabilidade costuma vir de passagens estreitas que ficaram com uma ou
      // duas células (o ar acelera demais ali): volta para a qualidade seguinte, mais fina, antes de mexer na física
      if (E.cfg.nxRef && E.cfg.nx < E.cfg.nxRef) {
        var nxAntes = E.cfg.nx, prox = null;
        QUALIDADES.slice().reverse().forEach(function (q) { if (!prox && nxQualidade(q) > nxAntes) prox = q; });
        E.cfg.nx = nxQualidade(prox); reconstruir(true); montarPainel(); montarPainelDominio();
        avisar('A simulação ficou instável com ' + nxAntes + ' células na largura: nesta cena, alguma passagem de ar estreita fica com uma ou duas células e o ar acelera demais ali. A qualidade voltou para ' + prox.nome + ' (' + E.cfg.nx + ' células) e o ar foi reiniciado.', true);
        return;
      }
      var ligouLES = !E.cfg.les, subiuTau = !ligouLES && E.cfg.tauMin && E.cfg.tauMin < Cena.TAU_MIN;
      E.cfg.les = true; if (subiuTau) E.cfg.tauMin = Cena.TAU_MIN;
      reconstruir(true);
      if (subiuTau) avisar('A simulação ficou instável e foi reiniciada com viscosidade numérica um pouco maior (τ mínimo ' + (E.cfg.tauMin || Cena.TAU_MIN) + ').', true);
      else if (ligouLES) { montarPainelFluido(); avisar('A simulação ficou instável e foi reiniciada com o modelo de turbulência (LES) ligado, necessário para esse Reynolds nesta resolução.', true); }
      else { E.rodando = false; atualizarBotaoPlay(); avisar('A simulação ficou instável (velocidade alta demais para a resolução). Reduza a velocidade ou aumente a resolução. O ar foi reiniciado.'); }
      return;
    }
    // com o motor no Worker, o próximo lote começa antes de a interface processar este
    if (E.rodando && exec.emSegundoPlano && encadear()) simular();
    if (n < 1) return;
    // forças médias por passo (média móvel exponencial)
    for (var id = 0; id < E.elementos.length; id++) {
      var fx = r.forcas[2 * id] / n, fy = r.forcas[2 * id + 1] / n;
      if (fx === 0 && fy === 0) continue;
      var m = E.forcasMed[id] || (E.forcasMed[id] = [fx, fy]);
      m[0] += 0.1 * (fx - m[0]); m[1] += 0.1 * (fy - m[1]);
    }
    if (E.media) { var s = E.somas; for (var i = 0; i < sol.N; i++) { s.ux[i] += sol.ux[i]; s.uy[i] += sol.uy[i]; s.rho[i] += sol.rho[i]; s.T[i] += sol.T[i]; } E.nMedia++; }
    var pps = n / Math.max(r.ms / 1000, 1e-3); // passos por segundo de cálculo (não inclui a espera do ritmo)
    E.passosPorSeg = E.amostrasVel ? E.passosPorSeg * 0.9 + 0.1 * pps : pps; E.amostrasVel = (E.amostrasVel || 0) + 1;
    if (E.parts && E.particulas) E.parts.avancar(fonteDados(), n, E.fontesCel);
    registrarSondas();
  }
  /* Controle automático do passo de tempo: se a velocidade local (em unidades de rede) passar de 0,17
   * (Mach de rede ~0,3), o passo de tempo físico é reduzido. Isso acontece quando o escoamento acelera
   * muito acima da velocidade das saídas de ar (contornos de obstáculos, vãos estreitos, vórtices). */
  function adaptarPasso() {
    var sol = E.sol, m = 0;
    for (var i = 0; i < sol.N; i += 2) if (sol.tipo[i] === 0) { var q = sol.ux[i] * sol.ux[i] + sol.uy[i] * sol.uy[i]; if (q > m) m = q; }
    m = Math.sqrt(m);
    var f = E.cfg.fatorU || 1;
    if (m > 0.17 && f > 0.15) {
      E.cfg.fatorU = f * 0.75; reconstruir();
      avisar('O ar acelerou bastante em algum ponto; o passo de tempo foi reduzido automaticamente para manter a precisão (fator ' + fmt(E.cfg.fatorU, 2) + ').', true);
    }
  }
  /* Células em que o núcleo limitou a velocidade (|u|^2 > LBM.U2_MAX) nos últimos Motor.JANELA_CORTE passos,
   * calculadas pelo motor a cada lote. Ali a colisão não conserva quantidade de movimento e o resultado deixa de ser físico. */
  function celulasCortadas() { return E.sol && E.sol.cortadas ? E.sol.cortadas : []; }
  function mostrarCorte(lista) {
    var a = $('avisoCorte');
    if (!lista.length) { a.hidden = true; return; }
    a.hidden = false;
    a.textContent = 'Velocidade limitada pelo cálculo em ' + lista.length + (lista.length > 1 ? ' células' : ' célula') +
      ' (marcadas em verde). Ali o resultado não é físico, e forças e velocidades próximas ficam comprometidas. Reduza a velocidade ou aumente a resolução.';
  }
  /* O que a grade enxerga (LEIAME, seção 2.9): objetos e frestas pequenos demais para a resolução atual.
   * A análise roda depois de cada reconstrução, com um pequeno atraso para não repetir a conta enquanto
   * um controle deslizante é arrastado. */
  var temporizadorGrade = 0;
  function agendarAnaliseGrade() {
    E.celulasImg = null;
    clearTimeout(temporizadorGrade);
    temporizadorGrade = setTimeout(analisarGrade, 150);
  }
  function analisarGrade() {
    if (!E.sol || !E.esc) return;
    E.resolucao = Cena.analisarResolucao(E.sol, E.elementos, E.esc.dx, E.cfg);
    E.resolucao.sol = E.sol;
    atualizarAvisoResolucao(); atualizarInfoGrade();
  }
  var TEXTO_PROBLEMA = { sumiu: 'some na grade', pequeno: 'menor que 3 células', partido: 'partido pela grade' };
  function assinaturaResolucao(r) {
    return E.cfg.nx + '|' + r.objetos.map(function (o) { return o.id + o.problema; }).join(',') + '|' + r.frestas.length + '|' + r.vazamentos.length;
  }
  function resolucaoVisivel() { var r = E.resolucao; return r && r.sol === E.sol && r.total > 0 && E.resolucaoOculta !== assinaturaResolucao(r); }
  function plural(n, um, varios) { return n + ' ' + (n > 1 ? varios : um); }
  function atualizarAvisoResolucao() {
    var a = $('avisoResolucao'), r = E.resolucao;
    if (!resolucaoVisivel()) { a.hidden = true; return; }
    var partes = [], cont = {};
    r.objetos.forEach(function (o) { cont[o.problema] = (cont[o.problema] || 0) + 1; });
    var estreitas = r.frestas.filter(function (f) { return !f.fechada; }).length, fechadas = r.frestas.length - estreitas, diag = r.vazamentos.length / 2;
    if (cont.sumiu) partes.push(plural(cont.sumiu, 'objeto sumiu', 'objetos sumiram'));
    if (cont.pequeno) partes.push(plural(cont.pequeno, 'objeto tem', 'objetos têm') + ' menos de 3 células');
    if (cont.partido) partes.push(plural(cont.partido, 'objeto ficou partido', 'objetos ficaram partidos'));
    if (estreitas) partes.push(plural(estreitas, 'fresta tem', 'frestas têm') + ' menos de 3 células de largura');
    if (fechadas) partes.push(plural(fechadas, 'fresta desenhada ficou fechada', 'frestas desenhadas ficaram fechadas'));
    if (diag) partes.push('o ar atravessa sólidos pela diagonal em ' + plural(diag, 'ponto', 'pontos'));
    $('avisoResolucaoTexto').textContent = 'Pequeno demais para a grade (Δx = ' + textoComprimento(E.esc.dx) + '): ' + partes.join('; ') + '. Marcado na tela.';
    $('btResolucaoCelulas').textContent = E.verCelulas ? 'Esconder células' : 'Ver células';
    a.hidden = false; posicionarAvisoResolucao();
  }
  function atualizarInfoGrade() {
    var box = refSel.grade, r = E.resolucao, e = E.elementos[E.sel];
    if (!box || !e) return;
    var info = r && r.sol === E.sol ? r.porElemento[E.sel] : null;
    if (!info) { box.textContent = ''; return; }
    var t = 'Na grade: ' + plural(info.celulas, 'célula', 'células') + (info.celulas ? ', ' + info.extensao + ' na maior extensão' : '') + '.';
    if (info.problema) t += ' ' + ({ sumiu: 'O objeto não ocupa nenhum centro de célula e não existe para o cálculo.',
      pequeno: 'Com menos de 3 células, a forma desenhada se perde: o cálculo vê um bloco de 1 ou 2 células.',
      partido: 'Partes mais finas que uma célula sumiram e o objeto virou ' + info.partes + ' pedaços.' })[info.problema];
    box.textContent = t; box.className = 'nota' + (info.problema ? ' alerta' : '');
  }
  // camada com as células como o cálculo as vê: sólido, saída de ar e abertura, sem suavização
  var celCanvas = document.createElement('canvas'), celCtx = celCanvas.getContext('2d');
  function imagemCelulas() {
    var sol = E.sol;
    if (E.celulasImg === sol) return celCanvas;
    celCanvas.width = sol.nx; celCanvas.height = sol.ny;
    var img = celCtx.createImageData(sol.nx, sol.ny), d = img.data;
    for (var i = 0; i < sol.N; i++) {
      var t = sol.tipo[i], j = 4 * i;
      if (t === LBM.SOLIDO) { d[j] = 214; d[j + 1] = 222; d[j + 2] = 235; d[j + 3] = 235; }
      else if (t === LBM.FONTE) { d[j] = 79; d[j + 1] = 227; d[j + 2] = 154; d[j + 3] = 235; }
      else if (t === LBM.ABERTURA) { d[j] = 240; d[j + 1] = 180; d[j + 2] = 76; d[j + 3] = 235; }
    }
    celCtx.putImageData(img, 0, 0); E.celulasImg = sol;
    return celCanvas;
  }
  function desenharCelulas(a, k) {
    var sol = E.sol, L = sol.nx * k, H = sol.ny * k;
    ctx.imageSmoothingEnabled = false; ctx.drawImage(imagemCelulas(), a[0], a[1], L, H); ctx.imageSmoothingEnabled = true;
    if (k >= 6 * dpr) { // linhas da grade, só na parte visível
      var x0 = Math.max(0, Math.floor(-a[0] / k)), x1 = Math.min(sol.nx, Math.ceil((tela.width - a[0]) / k));
      var y0 = Math.max(0, Math.floor(-a[1] / k)), y1 = Math.min(sol.ny, Math.ceil((tela.height - a[1]) / k));
      ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1; ctx.beginPath();
      for (var x = x0; x <= x1; x++) { ctx.moveTo(a[0] + x * k, a[1] + y0 * k); ctx.lineTo(a[0] + x * k, a[1] + y1 * k); }
      for (var y = y0; y <= y1; y++) { ctx.moveTo(a[0] + x0 * k, a[1] + y * k); ctx.lineTo(a[0] + x1 * k, a[1] + y * k); }
      ctx.stroke();
    }
    E.elementos.forEach(function (e) { // forma desenhada por cima das células
      if (!Cena.SOLIDOS[e.tipo]) return;
      if (e.tipo === 'pincel' || e.tipo === 'parede') { // traços: faixa com a espessura que o cálculo usa
        var larg = 2 * (e.tipo === 'pincel' ? e.raio : Math.max(e.esp / 2, 0.75 * E.esc.dx)) * E.vista.s;
        var pts = e.tipo === 'pincel' ? e.pts : [[e.x1, e.y1], [e.x2, e.y2]];
        ctx.strokeStyle = 'rgba(90,184,255,0.35)'; ctx.lineWidth = larg; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
        pts.forEach(function (q, i) { var p = paraTela(q[0], q[1]); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
        if (pts.length === 1) { var p0 = paraTela(pts[0][0], pts[0][1]); ctx.lineTo(p0[0] + 0.01, p0[1]); }
        ctx.stroke(); ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
      }
      contorno(e, '#5ab8ff', 1.4);
    });
  }
  // marca o que a grade não representa: células das frestas, pontos de passagem diagonal e objetos
  function desenharProblemas(a, k) {
    var r = E.resolucao, nx = E.sol.nx, R = 11 * dpr;
    function celulas(lista, cor) {
      ctx.fillStyle = cor;
      for (var c = 0; c < lista.length; c++) { var i = lista[c], x = i % nx, y = (i - x) / nx; ctx.fillRect(a[0] + x * k, a[1] + y * k, Math.max(k, 1), Math.max(k, 1)); }
    }
    function anel(px, py, raio, cor) { ctx.strokeStyle = cor; ctx.lineWidth = 2 * dpr; ctx.beginPath(); ctx.arc(px, py, raio, 0, 7); ctx.stroke(); }
    r.frestas.forEach(function (f) {
      celulas(f.celulas, f.fechada ? 'rgba(255,92,170,0.85)' : 'rgba(255,176,32,0.85)');
      anel(a[0] + f.cx * k, a[1] + f.cy * k, Math.max(R, 0.7 * k * Math.sqrt(f.celulas.length)), f.fechada ? '#ff5caa' : '#ffb020');
    });
    for (var v = 0; v < r.vazamentos.length; v += 2) { // canto comum das quatro células
      var i0 = Math.min(r.vazamentos[v], r.vazamentos[v + 1]), x0 = i0 % nx, y0 = (i0 - x0) / nx;
      var cx = r.vazamentos[v] < r.vazamentos[v + 1] && r.vazamentos[v + 1] - r.vazamentos[v] === nx + 1 ? x0 + 1 : x0;
      anel(a[0] + cx * k, a[1] + (y0 + 1) * k, Math.max(0.6 * R, 1.2 * k), '#ff5caa');
    }
    ctx.font = '600 ' + (11 * dpr) + 'px sans-serif';
    r.objetos.forEach(function (o) {
      var e = E.elementos[o.id]; if (!e) return;
      var b = Cena.caixa(e, 0), p = paraTela((b[0] + b[2]) / 2, (b[1] + b[3]) / 2), raio = Math.max(R, 0.5 * Math.hypot(b[2] - b[0], b[3] - b[1]) * E.vista.s + 4 * dpr);
      ctx.setLineDash([5 * dpr, 4 * dpr]); anel(p[0], p[1], raio, '#ffb020'); ctx.setLineDash([]);
      var tx = TEXTO_PROBLEMA[o.problema], w = ctx.measureText(tx).width + 10 * dpr;
      ctx.fillStyle = 'rgba(12,16,23,0.85)'; ctx.fillRect(p[0] + raio * 0.7, p[1] - raio * 0.7 - 16 * dpr, w, 17 * dpr);
      ctx.fillStyle = '#ffb020'; ctx.fillText(tx, p[0] + raio * 0.7 + 5 * dpr, p[1] - raio * 0.7 - 4 * dpr);
    });
  }
  // campo exibido: instantâneo ou média no tempo
  function fonteDados() {
    var sol = E.sol;
    if (!E.media || E.nMedia < 1) return sol;
    var N = sol.N, s = E.somas, k = 1 / E.nMedia;
    if (!E._med || E._med.N !== N) E._med = { nx: sol.nx, ny: sol.ny, N: N, tipo: sol.tipo, ux: new Float32Array(N), uy: new Float32Array(N), rho: new Float32Array(N), T: new Float32Array(N) };
    var M = E._med; M.tipo = sol.tipo;
    for (var i = 0; i < N; i++) { M.ux[i] = s.ux[i] * k; M.uy[i] = s.uy[i] * k; M.rho[i] = s.rho[i] * k; M.T[i] = s.T[i] * k; }
    return M;
  }

  // ---------------- sondas ----------------
  function valorEm(F, x, y) {
    var esc = E.esc, cx = x / esc.dx, cy = y / esc.dx, i = Math.floor(cy) * F.nx + Math.floor(cx);
    if (cx < 0 || cy < 0 || cx >= F.nx || cy >= F.ny) return null;
    var u = Visual.amostrar(F, cx, cy), rhoAr = 101325 / (287.05 * (E.cfg.T0 + 273.15));
    return { u: u[0] * esc.cv, v: -u[1] * esc.cv, mod: Math.hypot(u[0], u[1]) * esc.cv, p: (F.rho[i] - 1) * rhoAr * esc.cv * esc.cv / 3, T: F.T[i] + E.cfg.T0, solido: F.tipo[i] === 1 };
  }
  function registrarSondas() {
    E.elementos.forEach(function (e, id) {
      if (e.tipo !== 'sonda') return;
      var v = valorEm(E.sol, e.x, e.y); if (!v) return;
      var h = E.sondaHist[id] || (E.sondaHist[id] = []);
      h.push([E.tempo, v]); if (h.length > 1500) h.shift();
    });
  }
  function frequencia(h, chave) {
    if (h.length < 40) return null;
    var m = 0; h.forEach(function (p) { m += p[1][chave]; }); m /= h.length;
    var cruz = [];
    for (var i = 1; i < h.length; i++) { var a = h[i - 1][1][chave] - m, b = h[i][1][chave] - m; if (a < 0 && b >= 0) cruz.push(h[i - 1][0] + (h[i][0] - h[i - 1][0]) * (-a / (b - a))); }
    if (cruz.length < 3) return null;
    var dp = 0; h.forEach(function (p) { dp += Math.pow(p[1][chave] - m, 2); }); dp = Math.sqrt(dp / h.length);
    var ref = chave === 'p' ? 1e-3 : chave === 'T' ? 0.02 : 0.01 * (E.cfg.uRefFixa ? E.cfg.uRef : E.esc.Umax);
    if (dp < ref) return null; // sinal sem oscilação significativa
    return (cruz.length - 1) / (cruz[cruz.length - 1] - cruz[0]);
  }

  /* Escala de cores da temperatura: da menor à maior temperatura imposta (ar inicial, saídas de ar, superfícies).
   * Sem fontes de calor no interior, a temperatura do ar fica entre esses extremos (princípio do máximo). */
  function faixaTemperatura() {
    var c = E.cfg, lo = c.Tinicial != null ? c.Tinicial : c.T0, hi = lo;
    lo = Math.min(lo, c.T0); hi = Math.max(hi, c.T0);
    E.elementos.forEach(function (e) { if (e.temp != null && e.temp !== '' && !isNaN(e.temp) && !e.fechada) { lo = Math.min(lo, +e.temp); hi = Math.max(hi, +e.temp); } });
    // temperatura de fora e das superfícies também limitam; com potência (fonte de calor interna) não há limite fixo
    [c.Texterna, c.Tsuperficies].forEach(function (v) { if (v != null && v !== '' && !isNaN(v)) { lo = Math.min(lo, +v); hi = Math.max(hi, +v); } });
    if (E.elementos.some(function (e) { return +e.potencia > 0; })) return null;
    return hi - lo >= 0.5 ? [lo, hi] : null;
  }

  /* No mapa de temperatura, as paredes com material (condução de calor) aparecem na cor da própria temperatura. */
  function tipoPintura(sol) {
    var pt = sol.termica;
    if (E.campo !== 'temperatura' || !pt || !pt.celSol || !pt.celSol.length) return sol.tipo;
    if (!E.tipoPint || E.tipoPint.fonte !== sol.tipo || E.tipoPint.plano !== pt) {
      var t = new Uint8Array(sol.tipo); for (var k = 0; k < pt.celSol.length; k++) t[pt.celSol[k]] = 0;
      E.tipoPint = { fonte: sol.tipo, plano: pt, tipo: t };
    }
    return E.tipoPint.tipo;
  }
  // ---------------- desenho ----------------
  function desenhar() {
    var sol = E.sol, F = fonteDados(), esc = E.esc, inf = Visual.INFO[E.campo];
    if (E.campo === 'temperatura' && !E.cfg.termico) E.campo = 'velocidade';
    Visual.campo(E.campo, F, esc, E.cfg, E.buf);
    var ft = E.campo === 'temperatura' ? faixaTemperatura() : null;
    if (E.escalaFixa) E.faixa = E.faixaFixa.slice();
    else if (ft) { E.faixa = ft; E.faixaOk = true; }
    else if (E.quadro % 8 === 0 || !E.faixaOk) { var fx = Visual.faixa(E.buf, E.campo); E.faixa = E.faixaOk ? [E.faixa[0] * 0.7 + fx[0] * 0.3, E.faixa[1] * 0.7 + fx[1] * 0.3] : fx; E.faixaOk = true; }
    var paleta = E.campo === 'velocidade' ? (E.cfg.paleta || 'plasma') : inf.paleta, fundoImg = fundoPlanta();
    Visual.pintar(E.img, E.buf, E.faixa[0], E.faixa[1], paleta, tipoPintura(sol), !!fundoImg, E.cfg.tunel ? [250, 250, 250] : null);
    fctx.putImageData(E.img, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0b0e13'; ctx.fillRect(0, 0, tela.width, tela.height);
    var a = paraTela(0, 0), L = E.cfg.largura * E.vista.s, H = E.cfg.altura * E.vista.s;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 18 * dpr; ctx.fillStyle = '#0b0e13'; ctx.fillRect(a[0], a[1], L, H); ctx.restore();
    ctx.imageSmoothingEnabled = true;
    if (fundoImg) { // planta importada de fundo, mapa de cores semitransparente por cima
      ctx.fillStyle = '#f4f1ea'; ctx.fillRect(a[0], a[1], L, H);
      var m = fundoImg.e, p0 = paraTela(m.x0, m.y0); ctx.drawImage(fundoImg.img, p0[0], p0[1], m.mw * m.esc * E.vista.s, m.mh * m.esc * E.vista.s);
      ctx.globalAlpha = E.alfaMapa; ctx.drawImage(fundo, a[0], a[1], L, H); ctx.globalAlpha = 1;
    } else ctx.drawImage(fundo, a[0], a[1], L, H);
    ctx.strokeStyle = '#5b6678'; ctx.lineWidth = 1.5 * dpr; ctx.strokeRect(a[0], a[1], L, H);
    var k = esc.dx * E.vista.s; // pixels por célula
    if (E.linhas) {
      if (!E.linhasCache || (E.rodando && E.quadro % 20 === 0)) E.linhasCache = Visual.linhasCorrente(F, Math.max(3, Math.round(14 * dpr / k)));
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1 * dpr; ctx.beginPath();
      E.linhasCache.forEach(function (l) { ctx.moveTo(a[0] + l[0] * k, a[1] + l[1] * k); for (var q = 2; q < l.length; q += 2) ctx.lineTo(a[0] + l[q] * k, a[1] + l[q + 1] * k); });
      ctx.stroke();
    }
    var cortadas = celulasCortadas();
    if (cortadas.length) { // destaca as células onde o núcleo limitou a velocidade
      var lado = Math.max(k, 3 * dpr), nxC = sol.nx;
      ctx.fillStyle = '#4fe39a';
      for (var c = 0; c < cortadas.length; c++) { var ic = cortadas[c], xc = ic % nxC, yc = (ic - xc) / nxC; ctx.fillRect(a[0] + (xc + 0.5) * k - lado / 2, a[1] + (yc + 0.5) * k - lado / 2, lado, lado); }
    }
    mostrarCorte(cortadas);
    E.nCortadas = cortadas.length;
    if (E.verCelulas) desenharCelulas(a, k);
    if (resolucaoVisivel()) desenharProblemas(a, k);
    if (E.vetores) desenharVetores(F, a, k);
    if (E.particulas && E.parts) {
      rctx.globalCompositeOperation = 'destination-out'; rctx.fillStyle = 'rgba(0,0,0,0.06)'; rctx.fillRect(0, 0, rastro.width, rastro.height);
      rctx.globalCompositeOperation = 'source-over'; rctx.strokeStyle = 'rgba(255,255,255,0.85)'; rctx.lineWidth = 1.2 * dpr; rctx.beginPath();
      var P = E.parts;
      for (var i = 0; i < P.n; i++) { if (P.idade[i] < 1) continue; rctx.moveTo(a[0] + P.px[i] * k, a[1] + P.py[i] * k); rctx.lineTo(a[0] + P.x[i] * k + 0.3, a[1] + P.y[i] * k + 0.3); }
      rctx.stroke(); ctx.drawImage(rastro, 0, 0);
    }
    rotulosPendentes = [];
    desenharElementos();
    if (E.regua || E.gradeRef) Dominio.desenharRegua(ctx, { W: tela.width, H: tela.height, s: E.vista.s, ox: E.vista.ox, oy: E.vista.oy, largura: E.cfg.largura, altura: E.cfg.altura, dpr: dpr, grade: E.gradeRef, semRegua: !E.regua });
    desenharPrevia(); // medidas por cima da régua
    // rótulos por último, para que os que ficam perto da borda não sejam cobertos pela régua
    var rp = rotulosPendentes; rotulosPendentes = null; rp.forEach(function (r) { rotuloTela.apply(null, r); });
    atualizarBarra(inf, paleta);
    if (E.cfg.tunel) desenharCd();
  }
  function desenharVetores(F, a, k) {
    var passo = Math.max(1, Math.round(26 * dpr / k)), umax = Cena.U_REDE, esc = E.esc;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.2 * dpr;
    for (var y = passo / 2; y < F.ny; y += passo) for (var x = passo / 2; x < F.nx; x += passo) {
      var i = (y | 0) * F.nx + (x | 0); if (F.tipo[i] === 1) continue;
      var u = F.ux[i], v = F.uy[i], m = Math.hypot(u, v); if (m < umax * 0.02) continue;
      var c = Math.min(1, m / umax) * passo * k * 0.9, px = a[0] + x * k, py = a[1] + y * k, ex = px + u / m * c, ey = py + v / m * c;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(ex, ey); ctx.stroke();
      var an = Math.atan2(v, u), h = 4 * dpr; ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - h * Math.cos(an - 0.5), ey - h * Math.sin(an - 0.5)); ctx.lineTo(ex - h * Math.cos(an + 0.5), ey - h * Math.sin(an + 0.5)); ctx.fill();
    }
  }
  function seta(x, y, ang, L, cor) {
    var a = ang * Math.PI / 180, ex = x + L * Math.cos(a), ey = y - L * Math.sin(a), h = 9 * dpr;
    ctx.strokeStyle = cor; ctx.fillStyle = cor; ctx.lineWidth = 2.5 * dpr;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ex + 3 * dpr * Math.cos(a), ey - 3 * dpr * Math.sin(a)); ctx.lineTo(ex - h * Math.cos(a - 0.45), ey + h * Math.sin(a - 0.45)); ctx.lineTo(ex - h * Math.cos(a + 0.45), ey + h * Math.sin(a + 0.45)); ctx.fill();
    return [ex, ey];
  }
  // Seta da saída de ar: o comprimento na tela cresce com a velocidade, em escala logarítmica, para que
  // uma brisa e um vendaval caibam na mesma vista. O valor exato aparece no rótulo e no painel.
  var SETA_MIN = 26, SETA_K = 30; // pixels: seta de velocidade zero e acréscimo a cada dobra de (1 + v)
  function compSeta(vel) { return (SETA_MIN + SETA_K * Math.log(1 + Math.max(0, vel)) / Math.LN2) * dpr; }
  function velDaSeta(Lpx) { return Math.max(0, Math.pow(2, (Lpx / dpr - SETA_MIN) / SETA_K) - 1); }
  function meioTela(e) { return paraTela((e.x1 + e.x2) / 2, (e.y1 + e.y2) / 2); }
  function pontaSeta(e) { var m = meioTela(e), a = e.ang * Math.PI / 180, L = compSeta(e.vel); return [m[0] + L * Math.cos(a), m[1] - L * Math.sin(a)]; }
  function normAng(a) { return ((a % 360) + 540) % 360 - 180; } // leva para [-180, 180)
  // geometria de um traço de saída: comprimento, perpendicular mais próxima da direção atual e inclinação em relação a ela
  function geometriaSaida(e) {
    var L = Math.hypot(e.x2 - e.x1, e.y2 - e.y1), aSeg = Math.atan2(-(e.y2 - e.y1), e.x2 - e.x1) * 180 / Math.PI;
    var n1 = normAng(aSeg + 90), n2 = normAng(aSeg - 90);
    var n = Math.abs(normAng(e.ang - n1)) <= Math.abs(normAng(e.ang - n2)) ? n1 : n2;
    return { L: L, normal: n, incl: normAng(e.ang - n) };
  }
  /* Vazão volumétrica por metro de profundidade (m²/s): q = integral de u·n ao longo do traço.
   * Repete o perfil e o leque de Cena.atualizarFontes, sem rajadas nem turbulência (valor médio). */
  function vazaoSaida(e) {
    var g = geometriaSaida(e), N = 200, soma = 0, esc = E.esc, H = esc.ny * esc.dx, nr = g.normal * Math.PI / 180;
    var am = e.ang * Math.PI / 180, txm = e.x2 - e.x1, tym = -(e.y2 - e.y1), sg = (Math.cos(am) * tym - Math.sin(am) * txm) >= 0 ? 1 : -1;
    for (var i = 0; i < N; i++) {
      var s = (i + 0.5) / N, perfil = 1;
      if (e.perfil === 'parabolico') perfil = 4 * s * (1 - s);
      else if (e.perfil === 'atmosferico') perfil = Math.pow(Math.max(0.01, H - (e.y1 + s * (e.y2 - e.y1))) / Math.max(0.1, e.zref || 10), 0.15);
      var a = (e.ang + sg * (e.espalhamento || 0) * (2 * s - 1)) * Math.PI / 180;
      soma += perfil * Math.cos(a - nr);
    }
    return e.vel * g.L * soma / N;
  }
  function descreverDirecao(ang) {
    var a = Math.round(normAng(ang));
    if (a === 0) return 'Horizontal, para a direita.';
    if (a === -180) return 'Horizontal, para a esquerda.';
    if (a === 90) return 'Vertical, para cima.';
    if (a === -90) return 'Vertical, para baixo.';
    var lado = Math.abs(a) < 90 ? 'para a direita' : 'para a esquerda', incl = Math.abs(a) < 90 ? Math.abs(a) : 180 - Math.abs(a);
    return 'Para ' + (a > 0 ? 'cima' : 'baixo') + ' e ' + lado + ', ' + incl + '° ' + (a > 0 ? 'acima' : 'abaixo') + ' da horizontal.';
  }
  // alça do elemento selecionado sob o ponteiro (pixels de tela): 'seta', 'p1', 'p2' ou null
  function alcaEm(p) {
    var e = E.elementos[E.sel]; if (!e || !('x1' in e)) return null;
    var r = 10 * dpr;
    if (e.tipo === 'fonte' && !e.fechada) { var pt = pontaSeta(e); if (Math.hypot(pt[0] - p[0], pt[1] - p[1]) < r + 2 * dpr) return 'seta'; }
    var a = paraTela(e.x1, e.y1), b = paraTela(e.x2, e.y2);
    if (Math.hypot(a[0] - p[0], a[1] - p[1]) < r) return 'p1';
    if (Math.hypot(b[0] - p[0], b[1] - p[1]) < r) return 'p2';
    return null;
  }
  /* Rótulo em pílula (fundo escuro arredondado, texto colorido) com o ponto (x, y) de referência
   * no centro ('centro') ou na borda esquerda ('esq'). Fica sempre dentro da tela. */
  var rotulosPendentes = null; // durante o desenho dos elementos, os rótulos esperam a régua
  function rotuloTela(txt, x, y, cor, alinhar, peso) {
    if (rotulosPendentes) { rotulosPendentes.push([txt, x, y, cor, alinhar, peso]); return; }
    ctx.font = (peso || '600') + ' ' + (11 * dpr) + 'px "Segoe UI", Inter, Arial, sans-serif';
    var pad = 6 * dpr, w = ctx.measureText(txt).width + 2 * pad, h = 18 * dpr, m = 4 * dpr;
    var x0 = alinhar === 'esq' ? x : x - w / 2, y0 = y - h / 2;
    x0 = Math.max(m, Math.min(tela.width - w - m, x0)); y0 = Math.max(m, Math.min(tela.height - h - m, y0));
    ctx.fillStyle = 'rgba(12,16,23,0.86)'; ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1 * dpr;
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x0, y0, w, h, h / 2); else ctx.rect(x0, y0, w, h); ctx.fill(); ctx.stroke();
    ctx.fillStyle = cor || '#e6e9ef'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x0 + pad, y0 + h / 2 + 0.5 * dpr); ctx.textBaseline = 'alphabetic';
  }
  /* Cor do contorno de um obstáculo com temperatura própria: paleta térmica centrada na temperatura do
   * ar (T0), com o extremo da paleta na maior diferença de temperatura da cena. Mais quente que o ar
   * puxa para o vermelho; mais frio, para o azul. */
  function corTemperatura(temp) {
    var dmax = 0.5, T0 = E.cfg.T0;
    E.elementos.forEach(function (e) { if (e.temp != null && e.temp !== '' && !isNaN(e.temp)) dmax = Math.max(dmax, Math.abs(e.temp - T0)); });
    var t = 0.5 + 0.5 * (temp - T0) / dmax, c = Visual.cor('termica', t < 0.5 ? Math.min(Math.max(t, 0.12), 0.32) : Math.max(Math.min(t, 0.86), 0.68));
    return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
  }
  /* Objeto pronto: projeção das peças preenchida com a cor do modelo (peças sobrepostas ficam mais escuras,
   * o que dá ideia de volume) e contorno da união das peças. O contorno segue as mesmas cores dos outros
   * sólidos: branco tracejado quando selecionado, paleta térmica quando tem temperatura própria. */
  function caminhoForma(c, q) {
    var p = paraTela(q.cx, q.cy), s = E.vista.s;
    c.save(); c.translate(p[0], p[1]); c.rotate(-q.rot * Math.PI / 180);
    if (q.t === 'r') c.rect(-q.a * s, -q.b * s, 2 * q.a * s, 2 * q.b * s); else { c.moveTo(q.a * s, 0); c.ellipse(0, 0, q.a * s, q.b * s, 0, 0, 2 * Math.PI); }
    c.restore();
  }
  function contornoUniao(L, cor, lw, traco) {
    var s = E.vista.s, bx = [Infinity, Infinity, -Infinity, -Infinity];
    L.forEach(function (q) { var p = paraTela(q.cx, q.cy), r = Math.hypot(q.a, q.b) * s; bx[0] = Math.min(bx[0], p[0] - r); bx[1] = Math.min(bx[1], p[1] - r); bx[2] = Math.max(bx[2], p[0] + r); bx[3] = Math.max(bx[3], p[1] + r); });
    var m = lw * dpr + 2, x0 = Math.floor(bx[0] - m), y0 = Math.floor(bx[1] - m), w = Math.ceil(bx[2] - bx[0] + 2 * m), h = Math.ceil(bx[3] - bx[1] + 2 * m);
    if (w <= 0 || h <= 0 || w > 8192 || h > 8192) return;
    if (auxTraco.width < w || auxTraco.height < h) { auxTraco.width = Math.max(auxTraco.width, w); auxTraco.height = Math.max(auxTraco.height, h); }
    actx.setTransform(1, 0, 0, 1, 0, 0); actx.clearRect(0, 0, w, h); actx.setTransform(1, 0, 0, 1, -x0, -y0);
    actx.beginPath(); L.forEach(function (q) { caminhoForma(actx, q); });
    actx.globalCompositeOperation = 'source-over'; actx.strokeStyle = cor; actx.lineWidth = 2 * lw * dpr; actx.lineJoin = 'round'; actx.setLineDash(traco || []); actx.stroke();
    actx.globalCompositeOperation = 'destination-out'; actx.setLineDash([]); actx.fill('nonzero');
    actx.globalCompositeOperation = 'source-over'; actx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(auxTraco, 0, 0, w, h, x0, y0, w, h);
  }
  function desenharObjeto(e, sel, fantasma) {
    var L = Objetos.formas(e), m = Objetos.MODELOS[e.modelo]; if (!m) return;
    var quente = e.temp != null && e.temp !== '' && !isNaN(e.temp), potente = !quente && +e.potencia > 0;
    ctx.save(); ctx.globalAlpha = fantasma ? 0.3 : 0.42; ctx.fillStyle = m.cor;
    L.forEach(function (q) { ctx.beginPath(); caminhoForma(ctx, q); ctx.fill(); });
    ctx.restore();
    if (fantasma) { contornoUniao(L, 'rgba(143,211,255,0.9)', 1.2, [5 * dpr, 4 * dpr]); return; }
    if (sel) { contornoUniao(L, 'rgba(12,16,23,0.8)', 3); contornoUniao(L, '#ffffff', 1.6, [6 * dpr, 4 * dpr]); }
    else if (quente) { contornoUniao(L, 'rgba(12,16,23,0.6)', 2.6); contornoUniao(L, corTemperatura(+e.temp), 1.5); }
    else if (potente) { contornoUniao(L, 'rgba(12,16,23,0.6)', 2.6); contornoUniao(L, '#ff9f7a', 1.5); } // entrega calor ao ar
    else contornoUniao(L, 'rgba(230,233,239,0.55)', 1);
    if (sel) {
      var b = Cena.caixa(e), p = paraTela((b[0] + b[2]) / 2, b[1]);
      rotuloTela(e.nome || m.nome, p[0], p[1] - 12 * dpr, '#e6e9ef');
      var c = paraTela((b[0] + b[2]) / 2, (b[1] + b[3]) / 2);
      if (quente) rotuloTela(fmt(+e.temp, 1) + ' °C', c[0], c[1], +e.temp >= E.cfg.T0 ? '#ffb199' : '#a9d4ff');
      else if (potente) rotuloTela(fmt(+e.potencia, 0) + ' W', c[0], c[1], '#ffb199');
    }
  }
  var COR_TRACO = { fonte: '#4fe39a', abertura: '#f0b44c', vao: '#8fd3ff' };
  function desenharElementos() {
    var s = E.vista.s, noGrupo = {};
    if (grupoAtivo()) E.grupo.forEach(function (id) { noGrupo[id] = true; });
    E.elementos.forEach(function (e, id) {
      var sel = id === E.sel || noGrupo[id];
      if (e.tipo === 'vetorial') { desenharVetorial(e); if (sel) contorno(e, '#ffffff', 2); return; }
      if (e.tipo === 'objeto') { desenharObjeto(e, sel); return; }
      if (e.tipo === 'roda') {
        var pr = paraTela(e.cx, e.cy), rr = e.r * s;
        ctx.fillStyle = '#fff'; ctx.strokeStyle = sel ? '#8fd3ff' : '#111'; ctx.lineWidth = Math.max(2, rr * 0.18);
        ctx.beginPath(); ctx.arc(pr[0], pr[1], rr, 0, 7); ctx.fill(); ctx.stroke(); ctx.lineWidth = 1.5 * dpr; ctx.beginPath(); ctx.arc(pr[0], pr[1], rr * 0.55, 0, 7); ctx.stroke();
        return;
      }
      if (e.tipo === 'fonte' || e.tipo === 'abertura' || e.tipo === 'vao') {
        var p1 = paraTela(e.x1, e.y1), p2 = paraTela(e.x2, e.y2), corT = e.fechada ? '#8a8f99' : COR_TRACO[e.tipo];
        ctx.lineCap = 'round';
        if (sel) { ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 8 * dpr; ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke(); }
        ctx.strokeStyle = 'rgba(12,16,23,0.7)'; ctx.lineWidth = 6 * dpr; ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
        ctx.lineWidth = 3.5 * dpr; ctx.setLineDash(e.tipo === 'fonte' && !e.fechada ? [] : [7 * dpr, 6 * dpr]);
        ctx.strokeStyle = corT;
        ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = 'butt';
        if (e.tipo === 'vao' || e.tipo === 'abertura' || e.fechada) {
          var mm = paraTela((e.x1 + e.x2) / 2, (e.y1 + e.y2) / 2);
          rotuloTela(e.fechada ? 'Fechada' : e.tipo === 'vao' ? 'Vão aberto' : 'Abertura', mm[0], mm[1], corT);
        }
        if (e.tipo === 'fonte' && !e.fechada) {
          var m = meioTela(e), sp = e.espalhamento || 0, Ls = compSeta(e.vel);
          if (sel && E.arrasto && E.arrasto.seta) { // referência: perpendicular à saída
            var gn = geometriaSaida(e).normal * Math.PI / 180;
            ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1.2 * dpr; ctx.setLineDash([4 * dpr, 4 * dpr]);
            ctx.beginPath(); ctx.moveTo(m[0], m[1]); ctx.lineTo(m[0] + Ls * Math.cos(gn), m[1] - Ls * Math.sin(gn)); ctx.stroke(); ctx.setLineDash([]);
          }
          if (sp > 2) { seta(m[0], m[1], e.ang + sp, Ls * 0.65, 'rgba(79,227,154,0.6)'); seta(m[0], m[1], e.ang - sp, Ls * 0.65, 'rgba(79,227,154,0.6)'); }
          var pt = seta(m[0], m[1], e.ang, Ls, '#4fe39a');
          var ar = e.ang * Math.PI / 180;
          if (id === E.sel) {
            ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * dpr; ctx.beginPath(); ctx.arc(pt[0], pt[1], 8 * dpr, 0, 7); ctx.stroke();
            ctx.font = '600 ' + (11 * dpr) + 'px sans-serif';
            var rot = fmtVel(e.vel, 1) + '   ' + fmt(normAng(e.ang), 0) + '°', lw = ctx.measureText(rot).width + 12 * dpr;
            rotuloTela(rot, pt[0] + Math.cos(ar) * (20 * dpr + lw / 2), pt[1] - Math.sin(ar) * 22 * dpr, '#4fe39a');
          } else { // rótulo logo depois da ponta da seta
            var rt = fmtVel(e.vel, 1) + (e.temp != null && e.temp !== '' ? '   ' + fmt(+e.temp, 0) + ' °C' : '');
            ctx.font = '600 ' + (11 * dpr) + 'px sans-serif'; var lr = ctx.measureText(rt).width + 12 * dpr;
            rotuloTela(rt, pt[0] + Math.cos(ar) * (12 * dpr + lr / 2), pt[1] - Math.sin(ar) * 14 * dpr, '#4fe39a', null, '500');
          }
        }
      } else if (e.tipo === 'sonda') {
        var p = paraTela(e.x, e.y);
        ctx.lineWidth = 4 * dpr; ctx.strokeStyle = 'rgba(12,16,23,0.7)';
        ctx.beginPath(); ctx.arc(p[0], p[1], 6 * dpr, 0, 7); ctx.moveTo(p[0] - 11 * dpr, p[1]); ctx.lineTo(p[0] + 11 * dpr, p[1]); ctx.moveTo(p[0], p[1] - 11 * dpr); ctx.lineTo(p[0], p[1] + 11 * dpr); ctx.stroke();
        ctx.strokeStyle = sel ? '#fff' : '#ffe08a'; ctx.lineWidth = 2 * dpr; ctx.stroke();
        var v = valorEm(E.sol, e.x, e.y);
        if (v) rotuloTela(fmtVel(v.mod, 2) + '   ' + fmt(v.p, 2) + ' Pa' + (E.cfg.termico ? '   ' + fmt(v.T, 1) + ' °C' : ''), p[0] + 14 * dpr, p[1] - 16 * dpr, '#ffe08a', 'esq', '500');
      } else if (Cena.parcial(e, E.cfg) && !sel) { // ocupa só parte da espessura: o ar passa por cima (planta) ou ao lado (corte)
        contorno(e, 'rgba(12,16,23,0.6)', 3, false); contorno(e, 'rgba(230,233,239,0.75)', 1.6, false);
        var cp = centroTela(e), f3 = Cena.faixa3D(e, E.cfg);
        if (cp && E.vista.s * Math.max(Cena.caixa(e, 0)[2] - Cena.caixa(e, 0)[0], 0.3) > 60 * dpr) rotuloTela((e.nome ? e.nome + '  ' : '') + fmt(f3.z0, 2) + '–' + fmt(f3.z1, 2) + ' m', cp[0], cp[1], '#e6e9ef', null, '500');
      } else if (E.cfg.tunel && (e.tipo === 'poligono' || e.tipo === 'retangulo' || e.tipo === 'circulo') && !sel) {
        contorno(e, '#111', 1.6);
      } else if (sel) {
        contorno(e, 'rgba(12,16,23,0.8)', 4, true); contorno(e, '#ffffff', 2);
        if (e.temp != null && e.temp !== '' && !isNaN(e.temp)) { var cc = centroTela(e); if (cc) rotuloTela(fmt(+e.temp, 1) + ' °C', cc[0], cc[1], +e.temp >= E.cfg.T0 ? '#ffb199' : '#a9d4ff'); }
      } else if (e.temp != null && e.temp !== '' && !isNaN(e.temp)) {
        contorno(e, 'rgba(12,16,23,0.6)', 3.5, true); contorno(e, corTemperatura(+e.temp), 1.8, true);
      } else if (Cena.SOLIDOS[e.tipo] && e.tipo !== 'mascara') {
        contorno(e, 'rgba(230,233,239,0.32)', 1);
      }
    });
    var es = E.elementos[E.sel];
    if (es && 'x1' in es && E.ferramenta === 'selecionar') { // alças para esticar e girar o traço
      [paraTela(es.x1, es.y1), paraTela(es.x2, es.y2)].forEach(function (q) {
        var h = 5 * dpr; ctx.fillStyle = '#fff'; ctx.strokeStyle = '#0c1017'; ctx.lineWidth = 1.5 * dpr;
        ctx.fillRect(q[0] - h, q[1] - h, 2 * h, 2 * h); ctx.strokeRect(q[0] - h, q[1] - h, 2 * h, 2 * h);
      });
    }
    if (es && FORMAS_EDITAVEIS[es.tipo] && E.ferramenta === 'selecionar') desenharAlcasForma(es);
    if (grupoAtivo()) { // caixa tracejada em volta da seleção múltipla
      var b = caixaSelecao(E.grupo), q0 = paraTela(b[0], b[1]), q1 = paraTela(b[2], b[3]), f = 6 * dpr;
      ctx.strokeStyle = '#8fd3ff'; ctx.lineWidth = 1.5 * dpr; ctx.setLineDash([6 * dpr, 4 * dpr]);
      ctx.strokeRect(q0[0] - f, q0[1] - f, q1[0] - q0[0] + 2 * f, q1[1] - q0[1] + 2 * f); ctx.setLineDash([]);
      rotuloTela(E.grupo.length + ' objetos', (q0[0] + q1[0]) / 2, q0[1] - f - 12 * dpr, '#8fd3ff');
    }
  }

  /* ---------------- alças das formas: círculo, retângulo, polígono e desenho livre ----------------
   * Cada forma tem uma moldura: centro (m), meias-dimensões (m) e ângulo (graus, anti-horário, como no painel).
   * No retângulo a moldura é a própria forma; no polígono e no desenho livre é a caixa alinhada aos eixos que
   * contém os pontos (a forma gira, a caixa é recalculada). As alças de tamanho ficam nos cantos e no meio
   * dos lados; arrastar uma alça mantém parado o canto ou o lado oposto. A alça de giro fica acima da moldura. */
  var FORMAS_EDITAVEIS = { circulo: 1, retangulo: 1, poligono: 1, pincel: 1, objeto: 1 };
  var GIRO_PX = 26, FOLGA_PX = 8; // distância da alça de giro à moldura e folga da caixa do polígono (px sem dpr)
  var CURSORES_TAM = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];
  function moldura(e) {
    if (e.tipo === 'circulo') return { cx: e.cx, cy: e.cy, hw: e.r, hh: e.r, rot: 0, folga: 0 };
    if (e.tipo === 'retangulo') return { cx: e.cx, cy: e.cy, hw: e.w / 2, hh: e.h / 2, rot: e.rot || 0, folga: 0 };
    if (e.tipo === 'objeto') { // na planta, o retângulo da base do objeto, girado com ele; no corte, a caixa
      if (e.vista === 'planta') { var dm = Objetos.MODELOS[e.modelo].dim; return { cx: e.cx, cy: e.cy, hw: dm[0] / 2, hh: dm[1] / 2, rot: e.rot || 0, folga: 0 }; }
      var bo = Cena.caixa(e); return { cx: (bo[0] + bo[2]) / 2, cy: (bo[1] + bo[3]) / 2, hw: (bo[2] - bo[0]) / 2, hh: (bo[3] - bo[1]) / 2, rot: 0, folga: 0 };
    }
    var b = [Infinity, Infinity, -Infinity, -Infinity], r = e.raio || 0;
    e.pts.forEach(function (p) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); });
    return { cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, hw: (b[2] - b[0]) / 2, hh: (b[3] - b[1]) / 2, rot: 0, folga: r + FOLGA_PX * dpr / E.vista.s };
  }
  // coordenadas locais da moldura: u ao longo da largura, v ao longo da altura (para baixo quando o ângulo é zero)
  function paraLocal(f, x, y) {
    var a = f.rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), lx = x - f.cx, ly = y - f.cy;
    return [lx * c - ly * s, lx * s + ly * c];
  }
  function deLocal(f, u, v) {
    var a = f.rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return [f.cx + u * c + v * s, f.cy - u * s + v * c];
  }
  function angDoCentro(f, x, y) { return Math.atan2(-(y - f.cy), x - f.cx) * 180 / Math.PI; } // anti-horário, como o painel
  function alcasForma(e) {
    var L = [], f = moldura(e), s = E.vista.s;
    if (e.tipo === 'circulo') {
      [[1, 0], [0, -1], [-1, 0], [0, 1]].forEach(function (d, i) { L.push({ tipo: 'raio', chave: 'r' + i, p: paraTela(e.cx + d[0] * e.r, e.cy + d[1] * e.r) }); });
      return L;
    }
    if (e.tipo === 'objeto') { // objeto pronto tem tamanho real: só gira, e só na planta (no corte, a gravidade fixa o que é para cima)
      if (e.vista !== 'planta') return L;
      var tg = deLocal(f, 0, -f.hh), gg = deLocal(f, 0, -f.hh - GIRO_PX * dpr / s);
      L.push({ tipo: 'giro', chave: 'g', p: paraTela(gg[0], gg[1]), base: paraTela(tg[0], tg[1]) });
      return L;
    }
    if (e.tipo === 'poligono') e.pts.forEach(function (q, i) { L.push({ tipo: 'vertice', i: i, chave: 'v' + i, p: paraTela(q[0], q[1]) }); });
    var hw = f.hw + f.folga, hh = f.hh + f.folga;
    var topo = deLocal(f, 0, -hh), giro = deLocal(f, 0, -hh - GIRO_PX * dpr / s);
    L.push({ tipo: 'giro', chave: 'g', p: paraTela(giro[0], giro[1]), base: paraTela(topo[0], topo[1]) });
    var largo = 2 * hw * s > 34 * dpr, alto = 2 * hh * s > 34 * dpr; // sem espaço, só os cantos
    for (var sy = -1; sy <= 1; sy++) for (var sx = -1; sx <= 1; sx++) {
      if (!sx && !sy) continue;
      if ((!sx && !largo) || (!sy && !alto)) continue;
      if (!sx && 2 * f.hh < 1e-9) continue; if (!sy && 2 * f.hw < 1e-9) continue; // traço reto: não estica na direção sem espessura
      var q = deLocal(f, sx * hw, sy * hh);
      L.push({ tipo: sx && sy ? 'canto' : 'lado', sx: sx, sy: sy, chave: 't' + sx + sy, p: paraTela(q[0], q[1]) });
    }
    return L;
  }
  // alça da forma selecionada sob o ponteiro (pixels de tela); vértices têm prioridade
  function alcaFormaEm(p) {
    var e = E.elementos[E.sel]; if (!e || !FORMAS_EDITAVEIS[e.tipo] || E.ferramenta !== 'selecionar') return null;
    var L = alcasForma(e), melhor = null, lim = 9 * dpr;
    L.forEach(function (h) { var d = Math.hypot(h.p[0] - p[0], h.p[1] - p[1]) - (h.tipo === 'vertice' ? 1 * dpr : 0); if (d < lim) { lim = d; melhor = h; } });
    return melhor;
  }
  // lado do polígono selecionado perto do ponto (m): índice do vértice inicial e ponto projetado
  function ladoPoligonoEm(e, x, y) {
    if (!e || e.tipo !== 'poligono') return null;
    var tol = 7 * dpr / E.vista.s, melhor = null;
    e.pts.forEach(function (a, i) {
      var b = e.pts[(i + 1) % e.pts.length], d = Cena.distSeg(x, y, a[0], a[1], b[0], b[1]);
      if (d.d < tol) { tol = d.d; melhor = { i: i, p: [a[0] + d.t * (b[0] - a[0]), a[1] + d.t * (b[1] - a[1])] }; }
    });
    return melhor;
  }
  function cursorAlca(h) {
    if (h.tipo === 'vertice') return 'move';
    if (h.tipo === 'giro') return E.arrasto ? 'grabbing' : 'grab';
    var e = E.elementos[E.sel], c = paraTela(moldura(e).cx, moldura(e).cy);
    var ang = Math.atan2(h.p[1] - c[1], h.p[0] - c[0]) * 180 / Math.PI;
    return CURSORES_TAM[((Math.round(ang / 45) % 4) + 4) % 4];
  }
  var DICA_ALCA = {
    canto: 'Arraste o canto para mudar largura e altura; o canto oposto fica parado. Shift mantém a proporção.',
    lado: 'Arraste para mudar só esta dimensão; o lado oposto fica parado.',
    giro: 'Arraste para girar a forma em torno do centro. Shift prende em 15°.',
    raio: 'Arraste para mudar o raio; o centro fica parado.',
    vertice: 'Arraste o vértice para mudar a forma; Shift prende o ângulo do lado. Duplo clique no vértice o apaga (mínimo de três).',
    lado_poligono: 'Duplo clique no lado acrescenta um vértice ali.'
  };
  function iniciarArrastoForma(h, w) {
    var e = E.elementos[E.sel], f = moldura(e);
    E.arrasto = { forma: h, orig: clonar(e), f: f, a0: angDoCentro(f, w[0], w[1]), moveu: false, mouse: w, estado: serializar() };
    tela.style.cursor = cursorAlca(h);
  }
  function arrastarForma(A, w, shift) {
    var e = E.elementos[E.sel], o = A.orig, f = A.f, h = A.forma, min = 1.5 * E.esc.dx, d;
    A.mouse = w; A.moveu = true;
    if (h.tipo === 'vertice') {
      var q = limitar(w[0], w[1]), n = e.pts.length, ant = e.pts[(h.i - 1 + n) % n];
      if (shift) q = prenderAngulo(ant[0], ant[1], q[0], q[1]);
      e.pts[h.i] = q;
      A.rotulo = 'x ' + textoComprimento(q[0]) + '   z ' + textoComprimento(E.cfg.altura - q[1]);
      return;
    }
    if (h.tipo === 'raio') {
      e.r = Math.max(E.esc.dx, Math.hypot(w[0] - e.cx, w[1] - e.cy));
      A.rotulo = 'Raio ' + textoComprimento(e.r) + '   diâmetro ' + textoComprimento(2 * e.r);
      return;
    }
    if (h.tipo === 'giro') {
      d = normAng(angDoCentro(f, w[0], w[1]) - A.a0);
      if (e.tipo === 'retangulo' || e.tipo === 'objeto') {
        var r = normAng(o.rot + d); if (shift) r = Math.round(r / 15) * 15;
        e.rot = normAng(Math.round(r)); A.rotulo = 'Rotação ' + fmt(e.rot, 0) + '°';
      } else {
        if (shift) d = Math.round(d / 15) * 15;
        var g = { cx: f.cx, cy: f.cy, rot: d }; // gira os pontos originais de d graus no sentido anti-horário
        e.pts = o.pts.map(function (p) { var l = paraLocal({ cx: f.cx, cy: f.cy, rot: 0 }, p[0], p[1]); return deLocal(g, l[0], l[1]); });
        A.rotulo = 'Giro ' + fmt(d, 0) + '°';
      }
      return;
    }
    // canto ou lado: âncora no lado oposto, na moldura sem folga
    var l = paraLocal(f, w[0], w[1]), uA = -h.sx * f.hw, vA = -h.sy * f.hh, W = 2 * f.hw, H = 2 * f.hh;
    if (h.sx) W = Math.max(min, h.sx * (l[0] - h.sx * f.folga - uA));
    if (h.sy) H = Math.max(min, h.sy * (l[1] - h.sy * f.folga - vA));
    if (shift && h.sx && h.sy && f.hw > 0 && f.hh > 0) { var k = Math.max(W / (2 * f.hw), H / (2 * f.hh)); W = 2 * f.hw * k; H = 2 * f.hh * k; }
    var uc = h.sx ? uA + h.sx * W / 2 : 0, vc = h.sy ? vA + h.sy * H / 2 : 0;
    if (e.tipo === 'retangulo') {
      var c = deLocal(f, uc, vc); e.cx = c[0]; e.cy = c[1]; e.w = W; e.h = H;
      e.raioCanto = Math.min(o.raioCanto || 0, W / 2, H / 2);
    } else {
      var fx = f.hw > 0 ? W / (2 * f.hw) : 1, fy = f.hh > 0 ? H / (2 * f.hh) : 1;
      e.pts = o.pts.map(function (p) {
        var pl = paraLocal(f, p[0], p[1]);
        return deLocal(f, h.sx ? uA + (pl[0] - uA) * fx : pl[0], h.sy ? vA + (pl[1] - vA) * fy : pl[1]);
      });
    }
    A.rotulo = textoComprimento(W) + ' × ' + textoComprimento(H);
  }
  function desenharAlcasForma(e) {
    var L = alcasForma(e), f = moldura(e), A = E.arrasto, sobre = A && A.forma ? A.forma.chave : E.alcaSobre;
    ctx.lineWidth = 1.2 * dpr;
    if (e.tipo !== 'circulo') {
      var hw = f.hw + f.folga, hh = f.hh + f.folga;
      if (e.tipo !== 'retangulo' && !(e.tipo === 'objeto' && e.vista !== 'planta')) { // caixa do polígono, do desenho livre ou da base do objeto
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.setLineDash([4 * dpr, 4 * dpr]); ctx.beginPath();
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (c, i) { var q = deLocal(f, c[0] * hw, c[1] * hh), p = paraTela(q[0], q[1]); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
        ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    if (A && A.forma && A.forma.tipo === 'giro') { // linha do centro até o ponteiro durante o giro
      var cc = paraTela(f.cx, f.cy), pm = paraTela(A.mouse[0], A.mouse[1]);
      ctx.strokeStyle = 'rgba(143,211,255,0.8)'; ctx.setLineDash([4 * dpr, 4 * dpr]); ctx.beginPath(); ctx.moveTo(cc[0], cc[1]); ctx.lineTo(pm[0], pm[1]); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#8fd3ff'; ctx.beginPath(); ctx.arc(cc[0], cc[1], 3 * dpr, 0, 7); ctx.fill();
    }
    L.forEach(function (h) {
      var ativo = h.chave === sobre, p = h.p;
      ctx.strokeStyle = '#0c1017'; ctx.fillStyle = ativo ? '#8fd3ff' : '#fff'; ctx.lineWidth = 1.5 * dpr;
      if (h.tipo === 'giro') {
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.moveTo(h.base[0], h.base[1]); ctx.lineTo(p[0], p[1]); ctx.stroke();
        ctx.strokeStyle = '#0c1017'; ctx.beginPath(); ctx.arc(p[0], p[1], 6 * dpr, 0, 7); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = '#0c1017'; ctx.lineWidth = 1.3 * dpr; ctx.beginPath(); ctx.arc(p[0], p[1], 3 * dpr, -2.6, 1.2); ctx.stroke(); // seta curva
      } else if (h.tipo === 'vertice') {
        ctx.fillStyle = ativo ? '#8fd3ff' : '#0c1017'; ctx.strokeStyle = '#fff';
        ctx.beginPath(); ctx.arc(p[0], p[1], 4.5 * dpr, 0, 7); ctx.fill(); ctx.stroke();
      } else {
        var r = (h.tipo === 'lado' ? 4 : 5) * dpr;
        ctx.fillRect(p[0] - r, p[1] - r, 2 * r, 2 * r); ctx.strokeRect(p[0] - r, p[1] - r, 2 * r, 2 * r);
      }
    });
    if (E.alcaLado && !A) { // ponto onde o duplo clique acrescenta um vértice
      var pl = paraTela(E.alcaLado.p[0], E.alcaLado.p[1]);
      ctx.strokeStyle = '#8fd3ff'; ctx.lineWidth = 1.5 * dpr; ctx.beginPath(); ctx.arc(pl[0], pl[1], 4 * dpr, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(pl[0] - 2.5 * dpr, pl[1]); ctx.lineTo(pl[0] + 2.5 * dpr, pl[1]); ctx.moveTo(pl[0], pl[1] - 2.5 * dpr); ctx.lineTo(pl[0], pl[1] + 2.5 * dpr); ctx.stroke();
    }
    if (A && A.forma && A.rotulo) { // medida durante o arrasto, perto do ponteiro
      var pt = paraTela(A.mouse[0], A.mouse[1]);
      ctx.font = '600 ' + (11.5 * dpr) + 'px sans-serif'; var lw = ctx.measureText(A.rotulo).width + 10 * dpr;
      var lx = Math.min(pt[0] + 16 * dpr, tela.width - lw - 4 * dpr), ly = Math.max(pt[1] - 14 * dpr, 18 * dpr);
      ctx.fillStyle = 'rgba(12,16,23,0.88)'; ctx.fillRect(lx, ly - 13 * dpr, lw, 18 * dpr);
      ctx.fillStyle = '#8fd3ff'; ctx.fillText(A.rotulo, lx + 5 * dpr, ly);
    }
  }
  /* Linhas da planta vetorial sobre o mapa de cores: camadas ativas em branco, ignoradas em cinza claro (só referência,
   * por exemplo portas e móveis). Os caminhos ficam guardados em unidades do desenho e a escala vai na transformação. */
  function desenharVetorial(e) {
    var chave = e.camadas.map(function (c) { return c.modo; }).join(',');
    if (!e._caminhos || e._caminhos.chave !== chave) {
      var ativo = new Path2D(), ref = new Path2D();
      e.camadas.forEach(function (c) {
        var P = c.modo === 'ignorar' ? ref : ativo;
        c.tracos.forEach(function (q) { P.moveTo(q[0], q[1]); for (var k = 2; k < q.length; k += 2) P.lineTo(q[k], q[k + 1]); });
        c.aneis.forEach(function (q) { P.moveTo(q[0], q[1]); for (var k = 2; k < q.length; k += 2) P.lineTo(q[k], q[k + 1]); P.closePath(); });
      });
      if (!Object.getOwnPropertyDescriptor(e, '_caminhos')) Object.defineProperty(e, '_caminhos', { value: null, configurable: true, writable: true });
      e._caminhos = { chave: chave, ativo: ativo, ref: ref };
    }
    var k = E.vista.s * e.esc, p = paraTela(e.x0, e.y0), d0 = paraTela(0, 0);
    ctx.save(); ctx.beginPath(); ctx.rect(d0[0], d0[1], E.cfg.largura * E.vista.s, E.cfg.altura * E.vista.s); ctx.clip(); // só dentro do domínio
    ctx.setTransform(k, 0, 0, k, p[0], p[1]); ctx.lineWidth = 1 * dpr / k; ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(230,236,245,0.28)'; ctx.stroke(e._caminhos.ref);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke(e._caminhos.ativo);
    ctx.restore();
  }
  /* Contorno da região formada pelos pontos a até r metros de uma linha (parede, desenho livre):
   * traço largo de 2r + 2lw numa tela auxiliar, com o miolo de largura 2r apagado. */
  var auxTraco = document.createElement('canvas'), actx = auxTraco.getContext('2d');
  function contornoTraco(pts, r, cor, lw, traco) {
    if (!pts.length) return;
    var q = pts.map(function (p) { return paraTela(p[0], p[1]); }), R = r * E.vista.s, L = lw * dpr;
    var b = [Infinity, Infinity, -Infinity, -Infinity];
    q.forEach(function (p) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); });
    var m = R + L + 2, x0 = Math.floor(b[0] - m), y0 = Math.floor(b[1] - m), w = Math.ceil(b[2] - b[0] + 2 * m), h = Math.ceil(b[3] - b[1] + 2 * m);
    if (w <= 0 || h <= 0 || w > 8192 || h > 8192) return;
    if (auxTraco.width < w || auxTraco.height < h) { auxTraco.width = Math.max(auxTraco.width, w); auxTraco.height = Math.max(auxTraco.height, h); }
    actx.clearRect(0, 0, w, h); actx.lineCap = 'round'; actx.lineJoin = 'round';
    actx.beginPath(); q.forEach(function (p, i) { if (i) actx.lineTo(p[0] - x0, p[1] - y0); else actx.moveTo(p[0] - x0, p[1] - y0); });
    if (q.length === 1) actx.lineTo(q[0][0] - x0 + 0.01, q[0][1] - y0);
    actx.globalCompositeOperation = 'source-over'; actx.strokeStyle = cor; actx.lineWidth = 2 * R + 2 * L; actx.setLineDash(traco && traco.length ? traco : []); actx.stroke();
    actx.globalCompositeOperation = 'destination-out'; actx.setLineDash([]); actx.lineWidth = 2 * R; actx.stroke();
    actx.globalCompositeOperation = 'source-over';
    ctx.drawImage(auxTraco, 0, 0, w, h, x0, y0, w, h);
  }
  // centro aproximado do elemento na tela (centro da caixa que o envolve), para pôr um rótulo
  function centroTela(e) {
    var b = Dominio.caixaPontos(e); if (!isFinite(b[0])) return null;
    return paraTela((b[0] + b[2]) / 2, (b[1] + b[3]) / 2);
  }
  /* Contorno vetorial do elemento. Tracejado só no selecionado (largura 2); 'continuo' força linha cheia. */
  function contorno(e, cor, lw, continuo) {
    ctx.strokeStyle = cor; ctx.lineWidth = lw * dpr; ctx.lineJoin = 'round'; ctx.setLineDash(!continuo && lw > 1.8 ? [6 * dpr, 4 * dpr] : []); ctx.beginPath();
    var s = E.vista.s, p;
    if (e.tipo === 'circulo') { p = paraTela(e.cx, e.cy); ctx.arc(p[0], p[1], e.r * s, 0, 7); }
    else if (e.tipo === 'retangulo') {
      p = paraTela(e.cx, e.cy); ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(-e.rot * Math.PI / 180);
      var w = e.w * s, h = e.h * s, r = Math.min((e.raioCanto || 0) * s, w / 2, h / 2);
      if (ctx.roundRect) ctx.roundRect(-w / 2, -h / 2, w, h, r); else ctx.rect(-w / 2, -h / 2, w, h);
      ctx.restore();
    } else if (e.tipo === 'parede') { // pontos até esp/2 do segmento, como em Cena.rasterizar
      contornoTraco([[e.x1, e.y1], [e.x2, e.y2]], Math.max((e.esp || 0) / 2, 0.75 * E.esc.dx), cor, lw, ctx.getLineDash()); ctx.setLineDash([]); return;
    } else if (e.tipo === 'pincel') { // pontos até raio da linha desenhada
      contornoTraco(e.pts, e.raio, cor, lw, ctx.getLineDash()); ctx.setLineDash([]); return;
    }
    else if (e.tipo === 'poligono') { e.pts.forEach(function (q, i) { p = paraTela(q[0], q[1]); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); if (e.tipo === 'poligono') ctx.closePath(); }
    else if (e.tipo === 'mascara') { p = paraTela(e.x0, e.y0); ctx.rect(p[0], p[1], e.mw * e.esc * s, e.mh * e.esc * s); }
    else if (e.tipo === 'vetorial') { var cv = Cena.caixa(e, E.esc.dx); p = paraTela(cv[0], cv[1]); ctx.rect(p[0], p[1], (cv[2] - cv[0]) * s, (cv[3] - cv[1]) * s); }
    ctx.stroke(); ctx.setLineDash([]);
  }
  // etiqueta de medida: texto claro sobre fundo escuro, com o canto (x, y) em pixels de tela; alinhar: 'esq', 'meio' ou 'dir'
  function etiqueta(texto, x, y, alinhar, cor) {
    ctx.font = '600 ' + (11.5 * dpr) + 'px sans-serif';
    var w = ctx.measureText(texto).width + 12 * dpr, h = 18 * dpr;
    var x0 = alinhar === 'meio' ? x - w / 2 : alinhar === 'dir' ? x - w : x;
    x0 = Math.max(2 * dpr, Math.min(tela.width - w - 2 * dpr, x0)); y = Math.max(h + 2 * dpr, Math.min(tela.height - 2 * dpr, y));
    ctx.fillStyle = 'rgba(12,16,23,0.86)'; ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1 * dpr; // mesma pílula de rotuloTela
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x0, y - h, w, h, h / 2); else ctx.rect(x0, y - h, w, h); ctx.fill(); ctx.stroke();
    ctx.fillStyle = cor || '#ffffff'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(texto, x0 + 6 * dpr, y - 5 * dpr);
  }
  function textoTraco(x0, y0, x1, y1) { return Medidas.comprimento(Math.hypot(x1 - x0, y1 - y0)) + '   ' + Medidas.graus(Medidas.angulo(x0, y0, x1, y1)); }
  function textoPosicao(x, y) { return 'x ' + Medidas.comprimento(x) + '   z ' + Medidas.comprimento(E.cfg.altura - y); }
  // marca do ponto encaixado: quadrado em pontos notáveis, losango em arestas, cruz na grade
  function desenharMarca() {
    var m = E.marca; if (!m) return;
    var p = paraTela(m.x, m.y), r = 6 * dpr;
    ctx.save(); ctx.setLineDash([]); ctx.lineWidth = 1.6 * dpr; ctx.strokeStyle = '#8fd3ff'; ctx.beginPath();
    if (m.tipo === 'ponto') ctx.rect(p[0] - r, p[1] - r, 2 * r, 2 * r);
    else if (m.tipo === 'aresta') { ctx.moveTo(p[0], p[1] - r); ctx.lineTo(p[0] + r, p[1]); ctx.lineTo(p[0], p[1] + r); ctx.lineTo(p[0] - r, p[1]); ctx.closePath(); }
    else { r = 4 * dpr; ctx.moveTo(p[0] - r, p[1]); ctx.lineTo(p[0] + r, p[1]); ctx.moveTo(p[0], p[1] - r); ctx.lineTo(p[0], p[1] + r); }
    ctx.stroke(); ctx.restore();
  }
  function desenharPrevia() {
    var d = E.desenho, A = E.arrasto, gap = 12 * dpr;
    if (E.fantasma && modeloDaFerramenta(E.ferramenta)) { // objeto que vai ser posto: forma e altura em que fica
      var fe = E.fantasma, fb = Cena.caixa(fe), fp = paraTela((fb[0] + fb[2]) / 2, fb[1]);
      desenharObjeto(fe, false, true);
      etiqueta(fe.nome + (fe.vista === 'planta' ? (fe.base > 0 ? '   apoiado a ' + Medidas.comprimento(fe.base) : '') : '   base em z ' + Medidas.comprimento(E.cfg.altura - fe.cy)), fp[0], fp[1] - 8 * dpr, 'meio', '#8fd3ff');
    }
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2 * dpr; ctx.setLineDash([5 * dpr, 4 * dpr]);
    if (d) {
      var a = paraTela(d.x0, d.y0), b = paraTela(d.x1, d.y1);
      ctx.beginPath();
      if (d.tipo === 'circulo') { ctx.arc(a[0], a[1], Math.hypot(b[0] - a[0], b[1] - a[1]), 0, 7); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
      else if (d.tipo === 'retangulo') ctx.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
      else if (d.tipo === 'pincel') d.pts.forEach(function (q, i) { var p = paraTela(q[0], q[1]); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      else { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
      ctx.stroke(); ctx.setLineDash([]);
      if (d.tipo === 'circulo') {
        var R = Math.hypot(d.x1 - d.x0, d.y1 - d.y0);
        etiqueta('r ' + Medidas.comprimento(R) + '   Ø ' + Medidas.comprimento(2 * R), b[0] + gap, b[1] - gap / 2);
      } else if (d.tipo === 'retangulo') { // largura sobre a aresta de cima, altura ao lado da aresta direita
        var xa = Math.min(a[0], b[0]), xb = Math.max(a[0], b[0]), ya = Math.min(a[1], b[1]), yb = Math.max(a[1], b[1]);
        etiqueta(Medidas.comprimento(Math.abs(d.x1 - d.x0)), (xa + xb) / 2, ya - 6 * dpr, 'meio');
        etiqueta(Medidas.comprimento(Math.abs(d.y1 - d.y0)), xb + 8 * dpr, (ya + yb) / 2 + 9 * dpr);
      } else if (d.tipo !== 'pincel') etiqueta(textoTraco(d.x0, d.y0, d.x1, d.y1), b[0] + gap, b[1] - gap / 2);
    }
    if (A && A.area) { // retângulo de seleção
      var ra = paraTela(A.x0, A.y0), rb = paraTela(A.x1, A.y1);
      ctx.fillStyle = 'rgba(143,211,255,0.12)'; ctx.fillRect(Math.min(ra[0], rb[0]), Math.min(ra[1], rb[1]), Math.abs(rb[0] - ra[0]), Math.abs(rb[1] - ra[1]));
      ctx.strokeStyle = '#8fd3ff'; ctx.lineWidth = 1.5 * dpr;
      ctx.strokeRect(Math.min(ra[0], rb[0]), Math.min(ra[1], rb[1]), Math.abs(rb[0] - ra[0]), Math.abs(rb[1] - ra[1]));
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2 * dpr;
    }
    if (E.poligono) {
      var P = E.poligono.pts, mw = E.poligono.mouse;
      ctx.beginPath(); P.forEach(function (q, i) { var p = paraTela(q[0], q[1]); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      if (mw) { var m = paraTela(mw[0], mw[1]); ctx.lineTo(m[0], m[1]); }
      ctx.stroke();
      var p0 = paraTela(P[0][0], P[0][1]); ctx.setLineDash([]); ctx.beginPath(); ctx.arc(p0[0], p0[1], 6 * dpr, 0, 7); ctx.stroke();
      if (mw) { var u = P[P.length - 1]; etiqueta(textoTraco(u[0], u[1], mw[0], mw[1]), m[0] + gap, m[1] - gap / 2); }
    }
    ctx.setLineDash([]);
    var es = E.elementos[E.sel];
    if (A && es && A.ponta) { var pp = A.ponta === 'p1' ? paraTela(es.x1, es.y1) : paraTela(es.x2, es.y2);
      etiqueta(A.ponta === 'p1' ? textoTraco(es.x2, es.y2, es.x1, es.y1) : textoTraco(es.x1, es.y1, es.x2, es.y2), pp[0] + gap, pp[1] - gap / 2); }
    if (A && A.mover && A.moveu && A.ids.length > 1) { var bg = caixaSelecao(A.ids), cg = [(bg[0] + bg[2]) / 2, (bg[1] + bg[3]) / 2], pg = paraTela(cg[0], cg[1]);
      etiqueta(textoPosicao(cg[0], cg[1]), pg[0] + gap, pg[1] - gap / 2, 'esq', '#8fd3ff'); }
    if (A && es && A.mover && A.moveu) { var c = Medidas.centro(es), pc = paraTela(c[0], c[1]);
      ctx.strokeStyle = '#8fd3ff'; ctx.lineWidth = 1.5 * dpr; ctx.beginPath(); ctx.arc(pc[0], pc[1], 3 * dpr, 0, 7); ctx.stroke();
      etiqueta(textoPosicao(c[0], c[1]), pc[0] + gap, pc[1] - gap / 2, 'esq', '#8fd3ff'); }
    desenharMarca();
  }
  function atualizarBarra(inf, paleta) {
    if (E._barraPaleta !== paleta) { Visual.barra($('cbCanvas'), paleta); E._barraPaleta = paleta; }
    var k = inf.unidade === 'm/s' ? fatorVel() : 1, un = inf.unidade === 'm/s' ? E.unidadeVel : inf.unidade;
    $('cbMin').textContent = fmt(E.faixa[0] * k, 2); $('cbMeio').textContent = fmt((E.faixa[0] + E.faixa[1]) / 2 * k, 2); $('cbMax').textContent = fmt(E.faixa[1] * k, 2);
    $('cbNome').textContent = inf.rotulo + ' (' + un + ')' + (E.media ? ', média no tempo' : '');
  }

  function fundoPlanta() {
    for (var i = 0; i < E.elementos.length; i++) {
      var e = E.elementos[i];
      if (e.tipo === 'mascara' && e.fundo) {
        if (!e._img) { var im = new Image(); im.src = e.fundo; Object.defineProperty(e, '_img', { value: im, enumerable: false, writable: true }); }
        if (e._img.complete && e._img.naturalWidth) return { e: e, img: e._img };
      }
    }
    return null;
  }
  // arrasto e sustentação somando todos os obstáculos sólidos (coeficientes com U e L de referência)
  function coefTotais() {
    var fx = 0, fy = 0, tem = false, esc = E.esc;
    E.elementos.forEach(function (e, id) { var f = E.forcasMed[id]; if (f && Cena.SOLIDOS[e.tipo]) { fx += f[0]; fy += f[1]; tem = true; } });
    if (!tem) return null;
    var U = (E.cfg.uRefFixa ? E.cfg.uRef : esc.Umax) / esc.cv, L = E.cfg.Lc / esc.dx;
    return { cd: 2 * fx / (U * U * L), cl: -2 * fy / (U * U * L) };
  }
  function desenharCd() {
    var c = coefTotais(); if (!c) return;
    var Uref = E.cfg.uRefFixa ? E.cfg.uRef : E.esc.Umax, trans = E.tempo < 3 * E.cfg.largura / Uref;
    var t1 = 'C_D = ' + fmt(c.cd, 3) + (trans ? '  (estabilizando)' : ''), t2 = 'C_L = ' + fmt(c.cl, 3) + '   (2D, L = ' + fmt(E.cfg.Lc, 2) + ' m)';
    ctx.font = '600 ' + (20 * dpr) + 'px sans-serif'; var w = Math.max(ctx.measureText(t1).width, 0); ctx.font = (13 * dpr) + 'px sans-serif'; w = Math.max(w, ctx.measureText(t2).width);
    var a = paraTela(0, 0), x = Math.max(8 * dpr, a[0] + 8 * dpr), y = Math.max(8 * dpr, a[1] + 8 * dpr);
    ctx.fillStyle = 'rgba(12,16,23,0.88)'; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w + 20 * dpr, 52 * dpr, 8 * dpr); else ctx.rect(x, y, w + 20 * dpr, 52 * dpr); ctx.fill();
    ctx.fillStyle = '#e6e9ef'; ctx.font = '600 ' + (20 * dpr) + 'px sans-serif'; ctx.fillText(t1, x + 10 * dpr, y + 24 * dpr);
    ctx.fillStyle = '#9aa4b2'; ctx.font = (13 * dpr) + 'px sans-serif'; ctx.fillText(t2, x + 10 * dpr, y + 43 * dpr);
  }

  // ---------------- interação ----------------
  function largParedePadrao() { return Math.max(2.2 * E.esc.dx, E.cfg.largura * 0.008); }
  /* Encaixe (snap): opções para Medidas.encaixar. ignorar: índice do elemento que não atrai (o que está
   * sendo editado); extras: pontos adicionais, como os vértices do polígono em construção. */
  function opcEncaixe(ignorar, extras) {
    return { elementos: E.elementos, ignorar: ignorar == null ? -1 : ignorar, extras: extras, tol: 10 * dpr / E.vista.s,
      objetos: E.encaixe.objetos, grade: E.encaixe.grade ? Medidas.passoGrade(E.encaixe.passo, E.vista.s, dpr) : 0,
      largura: E.cfg.largura, altura: E.cfg.altura };
  }
  function semEncaixe(ev) { return ev && (ev.ctrlKey || ev.metaKey); } // Ctrl (ou Cmd) desenha livre
  // ponto encaixado e limitado ao domínio; guarda a marca a desenhar
  function encaixar(x, y, ev, ignorar, extras) {
    if (semEncaixe(ev)) { E.marca = null; return limitar(x, y); }
    var r = Medidas.encaixar(x, y, opcEncaixe(ignorar, extras));
    E.marca = r.tipo ? r : null;
    return limitar(r.x, r.y);
  }
  var DESENHA = { fonte: 1, abertura: 1, parede: 1, vao: 1, circulo: 1, retangulo: 1, poligono: 1, sonda: 1 }; // ferramentas com encaixe
  function prenderAngulo(x0, y0, x, y) {
    var L = Math.hypot(x - x0, y - y0), a = Math.atan2(y - y0, x - x0), q = Math.PI / 12; a = Math.round(a / q) * q;
    return [x0 + L * Math.cos(a), y0 + L * Math.sin(a)];
  }
  function limitar(x, y) { return [Math.max(0, Math.min(E.cfg.largura, x)), Math.max(0, Math.min(E.cfg.altura, y))]; }

  function acertar(x, y) {
    var tol = 8 * dpr / E.vista.s;
    for (var id = E.elementos.length - 1; id >= 0; id--) {
      var e = E.elementos[id];
      if (e.tipo === 'sonda') { if (Math.hypot(e.x - x, e.y - y) < tol * 1.5) return id; continue; }
      if (e.tipo === 'roda') { if (Math.hypot(e.cx - x, e.cy - y) < e.r) return id; continue; }
      if (e.tipo === 'fonte' || e.tipo === 'abertura' || e.tipo === 'vao' || e.tipo === 'parede') {
        if (Cena.distSeg(x, y, e.x1, e.y1, e.x2, e.y2).d <= Math.max((e.esp || 0) / 2, tol)) return id; continue;
      }
      if (e.tipo === 'poligono' && e.inverter) continue;
      if (Cena.ocupa(e, x, y, E.esc.dx)) return id;
    }
    for (id = E.elementos.length - 1; id >= 0; id--) { e = E.elementos[id]; if (e.tipo === 'poligono' && e.inverter && Cena.ocupa(e, x, y, E.esc.dx)) return id; }
    return -1;
  }
  function mover(e, dx, dy) {
    if ('x1' in e) { e.x1 += dx; e.x2 += dx; e.y1 += dy; e.y2 += dy; }
    if ('cx' in e) { e.cx += dx; e.cy += dy; }
    if (e.tipo === 'sonda') { e.x += dx; e.y += dy; }
    if (e.pts) e.pts.forEach(function (p) { p[0] += dx; p[1] += dy; });
    if (e.tipo === 'mascara' || e.tipo === 'vetorial') { e.x0 += dx; e.y0 += dy; }
  }
  function angParaDentro(x1, y1, x2, y2) {
    var nx = -(y2 - y1), ny = x2 - x1, mx = (x1 + x2) / 2, my = (y1 + y2) / 2, cx = E.cfg.largura / 2 - mx, cy = E.cfg.altura / 2 - my;
    if (nx * cx + ny * cy < 0) { nx = -nx; ny = -ny; }
    return Math.round(Math.atan2(-ny, nx) * 180 / Math.PI);
  }
  // cursor e dica conforme o que está sob o ponteiro na ferramenta Selecionar
  function atualizarPonteiro(p, w, naTela) {
    var alca = naTela ? alcaEm(p) : null, txt = DICAS.selecionar, cur = 'default';
    if (alca === 'seta') { cur = 'grab'; txt = 'Arraste a ponta da seta: o ângulo define para onde o ar vai e o comprimento define a velocidade. Shift prende em 15°; Ctrl muda só a direção.'; }
    else if (alca) { cur = 'move'; txt = 'Arraste a extremidade para mudar o tamanho e a inclinação do traço. Shift prende o ângulo.'; }
    var af = naTela && !alca ? alcaFormaEm(p) : null, lado = null;
    if (af) { cur = cursorAlca(af); txt = DICA_ALCA[af.tipo]; }
    else if (naTela && !alca && (lado = ladoPoligonoEm(E.elementos[E.sel], w[0], w[1]))) { cur = 'copy'; txt = DICA_ALCA.lado_poligono; }
    else if (!alca && naTela && acertar(w[0], w[1]) >= 0) cur = 'pointer';
    E.alcaSobre = af ? af.chave : null; E.alcaLado = lado;
    tela.style.cursor = cur;
    if (E._dica !== txt) { $('dica').textContent = txt; E._dica = txt; }
  }
  function selecionarTudo() { escolherFerramenta('selecionar'); definirSelecao(E.elementos.map(function (e, id) { return id; })); montarPainel(); }
  function adicionar(e) { guardarHistorico(true); E.elementos.push(e); E.sel = E.elementos.length - 1; reconstruir(); montarPainel(); }

  tela.addEventListener('mousedown', function (ev) {
    var p = posMouse(ev), w = paraMundo(p[0], p[1]), f = E.ferramenta;
    if (ev.button === 1 || ev.altKey) { E.arrasto = { pan: true, px: p[0], py: p[1] }; ev.preventDefault(); return; }
    if (ev.button !== 0) return;
    if (f === 'selecionar') {
      var alca = alcaEm(p);
      // o estado de antes só entra no histórico se o arrasto mudar algo (um clique simples não ocupa o Desfazer)
      if (alca) { E.arrasto = alca === 'seta' ? { seta: true } : { ponta: alca }; E.arrasto.estado = serializar(); tela.style.cursor = alca === 'seta' ? 'grabbing' : 'move'; return; }
      var af = alcaFormaEm(p); if (af) { iniciarArrastoForma(af, w); return; }
      var antes = E.sel; E.alcaLado = null;
      if (!ladoPoligonoEm(E.elementos[E.sel], w[0], w[1])) { // clique no lado mantém a seleção (duplo clique acrescenta vértice)
        var alvo = acertar(w[0], w[1]), atuais = selecionados();
        if (ev.shiftKey && alvo >= 0) { // Shift+clique acrescenta o objeto à seleção ou o tira dela
          var k = atuais.indexOf(alvo); if (k >= 0) atuais.splice(k, 1); else atuais.push(alvo);
          definirSelecao(atuais); montarPainel(); return;
        }
        if (alvo < 0) { // área vazia: arrastar desenha o retângulo de seleção (com Shift, soma à seleção atual)
          if (!ev.shiftKey) { definirSelecao([]); montarPainel(); }
          E.arrasto = { area: true, somar: ev.shiftKey, x0: w[0], y0: w[1], x1: w[0], y1: w[1] }; return;
        }
        var doGrupo = grupoAtivo() && E.grupo.indexOf(alvo) >= 0; // clicar num objeto do grupo e arrastar move o grupo inteiro
        if (!doGrupo) { definirSelecao([alvo]); montarPainel(); }
      }
      var ids = selecionados(); if (!ids.length) return;
      E.arrasto = { mover: true, ids: ids, x0: w[0], y0: w[1], feito: [0, 0], moveu: false, estado: serializar(),
        pts: [].concat.apply([], ids.map(function (id) { return Medidas.pontos(E.elementos[id]); })),
        unico: doGrupo ? alvo : -1, alternar: ids.length === 1 && antes === E.sel && /fonte|abertura|vao/.test(E.elementos[E.sel].tipo) };
      return;
    }
    if (f === 'borracha') { var id = acertar(w[0], w[1]); if (id >= 0) { guardarHistorico(true); E.elementos.splice(id, 1); E.sel = -1; E.grupo = []; E.sondaHist = {}; reconstruir(); montarPainel(); } return; }
    if (f === 'sonda') { var qs = encaixar(w[0], w[1], ev); E.marca = null; adicionar({ tipo: 'sonda', x: qs[0], y: qs[1], grandeza: 'mod' }); return; }
    if (modeloDaFerramenta(f)) { colocarObjeto(f.slice(7), w[0], w[1]); E.fantasma = null; return; }
    if (f === 'poligono') {
      if (!E.poligono) E.poligono = { pts: [] };
      var P = E.poligono.pts;
      if (P.length >= 3) { var p0 = paraTela(P[0][0], P[0][1]); if (Math.hypot(p0[0] - p[0], p0[1] - p[1]) < 10 * dpr) { fecharPoligono(); return; } }
      var q = ev.shiftKey && P.length ? limitar.apply(null, prenderAngulo(P[P.length - 1][0], P[P.length - 1][1], w[0], w[1])) : encaixar(w[0], w[1], ev, -1, P);
      P.push(q); return;
    }
    var q0 = f === 'pincel' ? limitar(w[0], w[1]) : encaixar(w[0], w[1], ev);
    E.desenho = { tipo: f, x0: q0[0], y0: q0[1], x1: q0[0], y1: q0[1], pts: [q0] };
  });
  window.addEventListener('mousemove', function (ev) {
    var p = posMouse(ev), w = paraMundo(p[0], p[1]), A = E.arrasto;
    if (E.poligono) E.poligono.mouse = ev.shiftKey && E.poligono.pts.length ? prenderAngulo(E.poligono.pts[E.poligono.pts.length - 1][0], E.poligono.pts[E.poligono.pts.length - 1][1], w[0], w[1]) : encaixar(w[0], w[1], ev, -1, E.poligono.pts);
    else if (!A && !E.desenho && DESENHA[E.ferramenta]) { if (ev.target === tela) encaixar(w[0], w[1], ev); else E.marca = null; } // mostra onde o clique cairia
    if (ev.target === tela) mostrarCursor(w);
    if (!A && modeloDaFerramenta(E.ferramenta)) E.fantasma = ev.target === tela ? posicaoObjeto(E.ferramenta.slice(7), w[0], w[1]) : null;
    if (A && A.estado && !A.registrado && !A.mover) { empilhar(A.estado); E.ultimoHist = performance.now(); A.registrado = true; }
    if (A && A.pan) { E.vista.ox += p[0] - A.px; E.vista.oy += p[1] - A.py; A.px = p[0]; A.py = p[1]; rctx.clearRect(0, 0, rastro.width, rastro.height); return; }
    if (A && A.seta) { // direção pelo ângulo e velocidade pelo comprimento da seta; Ctrl muda só a direção
      var e = E.elementos[E.sel], m = meioTela(e), dxp = p[0] - m[0], dyp = p[1] - m[1], ang = Math.atan2(-dyp, dxp) * 180 / Math.PI;
      if (ev.shiftKey) ang = Math.round(ang / 15) * 15;
      e.ang = Math.round(ang);
      if (!(ev.ctrlKey || ev.metaKey)) {
        var v = Math.min(80, Math.round(velDaSeta(Math.hypot(dxp, dyp)) * 10) / 10);
        if (v !== e.vel) { e.vel = v; E.ultimaVel = v; reconstruir(); } // nova escala de tempo antes do próximo passo
      }
      atualizarCamposSelecao(); return;
    }
    if (A && A.ponta) { // estica ou gira o traço pela extremidade
      var et = E.elementos[E.sel], o = A.ponta === 'p1' ? [et.x2, et.y2] : [et.x1, et.y1];
      var q1 = ev.shiftKey ? limitar.apply(null, prenderAngulo(o[0], o[1], w[0], w[1])) : encaixar(w[0], w[1], ev, E.sel);
      if (Math.hypot(q1[0] - o[0], q1[1] - o[1]) < 1.5 * E.esc.dx) return;
      if (A.ponta === 'p1') { et.x1 = q1[0]; et.y1 = q1[1]; } else { et.x2 = q1[0]; et.y2 = q1[1]; }
      atualizarCamposSelecao(); atualizarPosicoes(); return;
    }
    if (A && A.mover) { // desloca a partir da posição original, com encaixe de um ponto notável do objeto
      var ddx = w[0] - A.x0, ddy = w[1] - A.y0;
      if (!A.moveu && Math.hypot(ddx, ddy) * E.vista.s < 4 * dpr) return; // clique sem arrasto não move nem encaixa
      if (!A.registrado) { empilhar(A.estado); E.ultimoHist = performance.now(); A.registrado = true; }
      var rd = semEncaixe(ev) ? { dx: ddx, dy: ddy, ponto: null } : Medidas.encaixarDeslocamento(A.pts, ddx, ddy, opcEncaixe(A.ids));
      A.ids.forEach(function (id) { mover(E.elementos[id], rd.dx - A.feito[0], rd.dy - A.feito[1]); }); A.feito = [rd.dx, rd.dy]; A.moveu = true;
      E.marca = rd.ponto ? { x: rd.ponto[0], y: rd.ponto[1], tipo: rd.tipo } : null;
      atualizarPosicoes(); return;
    }
    if (A && A.forma) { arrastarForma(A, w, ev.shiftKey); atualizarPosicoes(); return; }
    if (A && A.area) { A.x1 = w[0]; A.y1 = w[1]; return; }
    if (!A && E.ferramenta === 'selecionar') atualizarPonteiro(p, w, ev.target === tela);
    var d = E.desenho; if (!d) return;
    var q;
    if (d.tipo === 'pincel') q = limitar(w[0], w[1]);
    else if (ev.shiftKey && d.tipo !== 'circulo' && d.tipo !== 'retangulo') { q = limitar.apply(null, prenderAngulo(d.x0, d.y0, w[0], w[1])); E.marca = null; }
    else q = encaixar(w[0], w[1], ev);
    d.x1 = q[0]; d.y1 = q[1];
    if (d.tipo === 'pincel') { var u = d.pts[d.pts.length - 1]; if (Math.hypot(u[0] - q[0], u[1] - q[1]) > E.esc.dx) d.pts.push(q); }
  });
  window.addEventListener('mouseup', function () {
    var A = E.arrasto; E.arrasto = null; E.marca = null;
    if (A && (A.seta || A.ponta || A.forma)) tela.style.cursor = 'default';
    if (A && A.forma) { if (A.moveu) { reconstruir(); montarPainel(); } return; }
    if (A && A.area) { selecionarArea(A); return; }
    if (A && (A.seta || A.ponta) && !A.registrado) return; // clique na alça sem arrastar
    if (A && (A.seta || A.ponta || (A.mover && A.moveu))) { reconstruir(); montarPainel(); return; }
    if (A && A.mover && !A.moveu && A.unico >= 0) { definirSelecao([A.unico]); montarPainel(); return; } // clique sem arrasto num objeto do grupo: só ele
    if (A && A.mover && !A.moveu && A.alternar) { // clique no item já selecionado: abre/fecha
      empilhar(A.estado); var el0 = E.elementos[E.sel]; el0.fechada = !el0.fechada; reconstruir(); montarPainel(); return;
    }
    var d = E.desenho; if (!d) return; E.desenho = null;
    var L = Math.round(Math.hypot(d.x1 - d.x0, d.y1 - d.y0) * 1e9) / 1e9, min = E.esc.dx * 1.5; // sem resíduo de ponto flutuante
    if (d.tipo !== 'pincel' && L < min) return;
    var e;
    switch (d.tipo) {
      case 'fonte': e = { tipo: 'fonte', x1: d.x0, y1: d.y0, x2: d.x1, y2: d.y1, vel: E.ultimaVel || 2, ang: angParaDentro(d.x0, d.y0, d.x1, d.y1), perfil: 'uniforme', espalhamento: 0, turb: 0, rajada: 0, giro: 0, periodo: 4, temp: null }; break;
      case 'abertura': e = { tipo: 'abertura', x1: d.x0, y1: d.y0, x2: d.x1, y2: d.y1 }; break;
      case 'parede': e = { tipo: 'parede', x1: d.x0, y1: d.y0, x2: d.x1, y2: d.y1, esp: largParedePadrao(), temp: null }; break;
      case 'vao': e = { tipo: 'vao', x1: d.x0, y1: d.y0, x2: d.x1, y2: d.y1, esp: largParedePadrao() * 2.5 };
        if (E.cfg.vista === 'planta') { e.z0 = 0; e.z1 = Math.min(2.1, E.cfg.espessura); e.fresta = 0.01; } // porta comum, com fresta sob a folha
        break;
      case 'circulo': e = { tipo: 'circulo', cx: d.x0, cy: d.y0, r: L, temp: null }; break;
      case 'retangulo': e = { tipo: 'retangulo', cx: (d.x0 + d.x1) / 2, cy: (d.y0 + d.y1) / 2, w: Math.round(Math.abs(d.x1 - d.x0) * 1e9) / 1e9, h: Math.round(Math.abs(d.y1 - d.y0) * 1e9) / 1e9, rot: 0, raioCanto: 0, temp: null };
        if (e.w < min || e.h < min) return; break;
      case 'pincel': if (d.pts.length < 2) d.pts.push([d.x1 + 1e-4, d.y1]); e = { tipo: 'pincel', pts: d.pts, raio: largParedePadrao() * 0.8, temp: null }; break;
    }
    if (e) adicionar(e);
  });
  /* Seleciona os objetos que ficam inteiros dentro do retângulo arrastado (a caixa do objeto toda dentro). */
  function selecionarArea(A) {
    var x0 = Math.min(A.x0, A.x1), x1 = Math.max(A.x0, A.x1), y0 = Math.min(A.y0, A.y1), y1 = Math.max(A.y0, A.y1);
    if ((x1 - x0) * E.vista.s < 3 * dpr && (y1 - y0) * E.vista.s < 3 * dpr) return; // clique sem arrasto
    var ids = A.somar ? selecionados() : [];
    E.elementos.forEach(function (e, id) {
      var b = caixaSelecao([id]);
      if (b[0] >= x0 && b[2] <= x1 && b[1] >= y0 && b[3] <= y1) ids.push(id);
    });
    definirSelecao(ids); montarPainel();
  }
  tela.addEventListener('dblclick', function (ev) {
    if (E.poligono) { fecharPoligono(); return; }
    var e = E.elementos[E.sel]; if (!e || e.tipo !== 'poligono' || E.ferramenta !== 'selecionar') return;
    var p = posMouse(ev), w = paraMundo(p[0], p[1]), h = alcaFormaEm(p);
    if (h && h.tipo === 'vertice') { // apaga o vértice, mantendo pelo menos um triângulo
      if (e.pts.length <= 3) { avisar('O polígono precisa de pelo menos três vértices.', true); return; }
      guardarHistorico(true); e.pts.splice(h.i, 1);
    } else {
      var lado = ladoPoligonoEm(e, w[0], w[1]); if (!lado) return;
      guardarHistorico(true); e.pts.splice(lado.i + 1, 0, lado.p);
    }
    E.alcaLado = null; reconstruir(); montarPainel();
  });
  function fecharPoligono() {
    var P = E.poligono; E.poligono = null;
    if (!P) return;
    var pts = P.pts.filter(function (p, i) { return i === 0 || Math.hypot(p[0] - P.pts[i - 1][0], p[1] - P.pts[i - 1][1]) > 1e-6; });
    if (pts.length >= 3) adicionar({ tipo: 'poligono', pts: pts, temp: null });
  }
  tela.addEventListener('wheel', function (ev) {
    ev.preventDefault(); var p = posMouse(ev), f = Math.exp(-ev.deltaY * 0.0015), w = paraMundo(p[0], p[1]);
    E.vista.s *= f; E.vista.ox = p[0] - w[0] * E.vista.s; E.vista.oy = p[1] - w[1] * E.vista.s; rctx.clearRect(0, 0, rastro.width, rastro.height);
  }, { passive: false });
  tela.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
  window.addEventListener('keydown', function (ev) {
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (ev.key === 'Escape' && modeloDaFerramenta(E.ferramenta)) { escolherFerramenta('selecionar'); return; }
    if (ev.key === 'Escape') { E.poligono = null; E.desenho = null; E.marca = null; E.sel = -1; E.grupo = []; montarPainel(); return; }
    if (ev.key === 'Enter' && E.poligono) { fecharPoligono(); return; }
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && selecionados().length) { apagarSelecionado(); ev.preventDefault(); return; }
    var k = ev.key.toLowerCase(), ctrl = ev.ctrlKey || ev.metaKey;
    if (ctrl && !ev.altKey) {
      var acao = { z: ev.shiftKey ? refazer : desfazer, y: refazer, c: copiar, x: recortar, v: colar, d: duplicar, a: selecionarTudo }[k];
      if (acao) { acao(); ev.preventDefault(); return; }
    }
    var ef = E.elementos[E.sel], algum = selecionados().length > 0;
    if (algum && /^Arrow/.test(ev.key) && !ctrl) { // uma célula; Shift: dez células; Alt: um décimo de célula
      var passo = E.esc.dx * (ev.shiftKey ? 10 : ev.altKey ? 0.1 : 1);
      moverComTeclado(ev.key === 'ArrowLeft' ? -passo : ev.key === 'ArrowRight' ? passo : 0, ev.key === 'ArrowUp' ? -passo : ev.key === 'ArrowDown' ? passo : 0);
      ev.preventDefault(); return;
    }
    if (algum && ev.shiftKey && !ctrl && !ev.altKey && (k === 'h' || k === 'v')) { espelhar(k === 'h'); ev.preventDefault(); return; }
    if (ef && ef.tipo === 'fonte' && /^[\[\]+=\-]$/.test(ev.key)) { // [ e ] giram 5°; + e - mudam a velocidade em 0,5 m/s
      guardarHistorico();
      if (ev.key === '[') ef.ang = normAng(ef.ang + 5); else if (ev.key === ']') ef.ang = normAng(ef.ang - 5);
      else { ef.vel = Math.max(0, Math.min(80, Math.round((ef.vel + (ev.key === '-' ? -0.5 : 0.5)) * 10) / 10)); E.ultimaVel = ef.vel; reconstruir(); }
      atualizarCamposSelecao(); ev.preventDefault(); return;
    }
    if (ev.key === ' ') { alternarPlay(); ev.preventDefault(); return; }
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    FERRAMENTAS.forEach(function (f) { if (f && f[2] && f[2].toLowerCase() === ev.key.toLowerCase()) escolherFerramenta(f[0]); });
  });

  // ---------------- importação de imagem (planta ou silhueta de veículo) ----------------
  function importarImagem(arquivo, modo) {
    var ext = (/\.([a-z0-9]+)$/i.exec(arquivo.name || '') || [])[1];
    ext = ext ? ext.toLowerCase() : '';
    if (modo === 'planta' && (ext === 'dxf' || ext === 'svg')) { importarVetorial(arquivo, ext); return; }
    if (ext === 'dwg') { avisar('Arquivos DWG não podem ser lidos diretamente (o formato é fechado). No AutoCAD, use Salvar como e escolha DXF; depois importe o arquivo .dxf.'); return; }
    var leitor = new FileReader();
    leitor.onload = function () {
      var url = leitor.result, img = new Image();
      img.onload = function () {
        var maxPx = 900, k = Math.min(1, maxPx / Math.max(img.width, img.height)), w = Math.round(img.width * k), h = Math.round(img.height * k);
        var c = document.createElement('canvas'); c.width = w; c.height = h; var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
        var px = g.getImageData(0, 0, w, h).data, lum = new Uint8Array(w * h);
        for (var i = 0; i < w * h; i++) lum[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
        if (modo === 'perfil') importarPerfil(lum, w, h); else importarPlanta(lum, w, h, url);
      };
      img.src = url;
    };
    leitor.readAsDataURL(arquivo);
  }
  function importarPlanta(lum, w, h, url) {
    Plataforma.pedirNumero('Largura real da planta, em metros:', '12').then(function (largura) { if (largura) aplicarPlanta(lum, w, h, url, largura); });
  }
  function aplicarPlanta(lum, w, h, url, largura) {
    var esc = largura / w, margem = Math.max(2, largura * 0.2);
    guardarHistorico(true);
    E.cfg.largura = +(largura + 2 * margem).toFixed(2); E.cfg.altura = +(h * esc + 2 * margem).toFixed(2);
    E.cfg.gravidade = false; E.cfg.paleta = 'turbo'; E.cfg.tunel = false; E.cfg.bordas = { cima: 'livre', baixo: 'livre' };
    var e = { tipo: 'mascara', x0: margem, y0: margem, esc: esc, mw: w, mh: h, limiar: 110, espMin: Math.max(0.08, 2.5 * esc), inverter: false, temp: null, fundo: url, preencher: false };
    Object.defineProperty(e, '_lum', { value: lum, enumerable: false });
    limiarizar(e);
    E.elementos = [e,
      { tipo: 'fonte', x1: 0.001, y1: 0, x2: 0.001, y2: E.cfg.altura, vel: 2, ang: 0, perfil: 'uniforme', espalhamento: 0, turb: 0.03, rajada: 0, giro: 0, periodo: 4, temp: null, nome: 'vento' },
      { tipo: 'abertura', x1: E.cfg.largura - 0.001, y1: 0, x2: E.cfg.largura - 0.001, y2: E.cfg.altura }];
    E.sel = 0; E.cfg.fatorU = 0.7; reconstruir(true); montarPainel(); montarPainelFluido(); montarPainelVisual();
    avisar('Planta importada (vista de cima, gravidade desligada). Ajuste o limiar e a espessura mínima de parede no painel. Use Vão para abrir portas e janelas, ou desenhe Saídas de ar e Aberturas nas janelas.', true);
  }
  // ---------------- planta vetorial (DXF do AutoCAD ou SVG) ----------------
  function importarVetorial(arquivo, ext) {
    var leitor = new FileReader();
    leitor.onload = function () {
      var des;
      try { des = ext === 'dxf' ? Vetorial.lerDXF(String(leitor.result)) : LeitorSVG.ler(String(leitor.result)); }
      catch (x) { avisar('Não consegui ler o arquivo: ' + x.message); return; }
      var e = Vetorial.montarElemento(des, arquivo.name, { esp: 0.15 }); // parede comum de 15 cm: as duas faces de uma parede assim viram um sólido só
      if (!e) { avisar('O arquivo não tem linhas, polilinhas, arcos nem círculos que possam virar paredes.'); return; }
      aplicarVetorial(e, des);
    };
    leitor.onerror = function () { avisar('Não consegui abrir o arquivo.'); };
    // DXF de versões antigas usa a página de código do Windows (latim 1); a partir do AutoCAD 2007, UTF-8
    leitor.readAsText(arquivo, ext === 'dxf' ? 'windows-1252' : 'utf-8');
  }
  /* A planta define a cena: o domínio passa a ser a caixa do desenho com uma margem de ar em volta, vista de cima
   * (sem gravidade), com vento entrando pela esquerda e saindo pela direita, como na planta por imagem. */
  function aplicarVetorial(e, des) {
    var L = e.larg * e.esc, H = e.alt * e.esc;
    if (!(L > 0 && H > 0)) { avisar('O desenho não tem largura e altura: confira as camadas.'); return; }
    var margem = Math.max(1, 0.15 * Math.max(L, H));
    guardarHistorico(true);
    E.cfg.largura = +(L + 2 * margem).toFixed(2); E.cfg.altura = +(H + 2 * margem).toFixed(2);
    E.cfg.gravidade = false; E.cfg.paleta = 'turbo'; E.cfg.tunel = false; E.cfg.bordas = { cima: 'livre', baixo: 'livre' };
    e.x0 = margem; e.y0 = margem;
    E.elementos = [e,
      { tipo: 'fonte', x1: 0.001, y1: 0, x2: 0.001, y2: E.cfg.altura, vel: 2, ang: 0, perfil: 'uniforme', espalhamento: 0, turb: 0.03, rajada: 0, giro: 0, periodo: 4, temp: null, nome: 'vento' },
      { tipo: 'abertura', x1: E.cfg.largura - 0.001, y1: 0, x2: E.cfg.largura - 0.001, y2: E.cfg.altura }];
    E.sel = 0; E.cfg.fatorU = 0.7; reconstruir(true); montarPainel(); montarPainelFluido(); montarPainelVisual(); montarPainelDominio();
    var ativas = e.camadas.filter(function (c) { return c.modo !== 'ignorar'; }).length, ign = Object.keys(des.ignoradas || {});
    var txt = 'Planta importada: ' + fmt(L, 2) + ' m x ' + fmt(H, 2) + ' m, ' + ativas + ' de ' + e.camadas.length + ' camadas viram paredes';
    txt += e.unidadeEstimada ? '. O arquivo não informa a unidade; estimei ' + Vetorial.UNIDADES[e.unidade][0] + ' pelo tamanho. Confira no painel.' : '.';
    if (ign.length) txt += ' Não viram geometria: ' + ign.map(function (t) { return t + ' (' + des.ignoradas[t] + ')'; }).join(', ') + '.';
    if (des.blocosFaltando && des.blocosFaltando.length) txt += ' Blocos externos não encontrados: ' + des.blocosFaltando.join(', ') + '.';
    txt += ' Escolha no painel quais camadas viram paredes.';
    avisar(txt, true);
  }
  function importarPerfil(lum, w, h) {
    Plataforma.pedirNumero('Comprimento real do veículo, em metros:', '4.2').then(function (comp) { if (comp) aplicarPerfil(lum, w, h, comp); });
  }
  function aplicarPerfil(lum, w, h, comp) {
    var e = { tipo: 'mascara', x0: 0, y0: 0, esc: 1, mw: w, mh: h, limiar: 128, espMin: 0, inverter: false, temp: null, preencher: true };
    Object.defineProperty(e, '_lum', { value: lum, enumerable: false });
    limiarizar(e);
    // recorta à caixa da silhueta
    var x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (e.dados[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) { avisar('Não encontrei uma forma escura na imagem. Use uma silhueta escura sobre fundo claro.'); return; }
    var cw = x1 - x0 + 1, ch = y1 - y0 + 1, lum2 = new Uint8Array(cw * ch);
    for (y = 0; y < ch; y++) for (x = 0; x < cw; x++) lum2[y * cw + x] = lum[(y + y0) * w + x + x0];
    var c = Cenarios.tunel('C'); guardarHistorico(true);
    E.cfg = c.cfg; E.elementos = c.elementos.filter(function (q) { return q.tipo !== 'poligono' && q.tipo !== 'roda'; });
    var esc = comp / cw;
    var m = { tipo: 'mascara', x0: 5, y0: E.cfg.altura - 0.15 - ch * esc, esc: esc, mw: cw, mh: ch, limiar: 128, espMin: 0, inverter: false, temp: null, preencher: true, nome: 'veículo importado' };
    Object.defineProperty(m, '_lum', { value: lum2, enumerable: false });
    limiarizar(m); E.elementos.push(m); E.cfg.Lc = +(ch * esc).toFixed(3);
    E.sel = E.elementos.length - 1; reconstruir(true); montarPainel(); montarPainelFluido(); montarPainelVisual();
    $('selCenario').value = 'tunel3';
    avisar('Veículo importado a 15 cm do chão. Se a silhueta tiver rodas, elas fecham a passagem de ar por baixo, o que não acontece no corte central de um carro real; prefira uma silhueta sem rodas.', true);
  }
  /* Limiarização: escuro (abaixo do limiar) vira sólido. Abertura morfológica remove traços mais finos que a
   * espessura mínima (linhas de móveis numa planta). Preencher: fecha o interior de silhuetas só com contorno. */
  function limiarizar(e) {
    var lum = e._lum; if (!lum) return; var w = e.mw, h = e.mh, d = new Uint8Array(w * h);
    for (var i = 0; i < d.length; i++) { var esc = lum[i] < e.limiar; d[i] = (e.inverter ? !esc : esc) ? 1 : 0; }
    var r = e.espMin ? Math.round(e.espMin / e.esc / 2) : 0;
    if (r > 0) d = dilatar(erodir(d, w, h, r), w, h, r);
    if (e.preencher) { // inunda o fundo a partir das bordas; o que não for alcançado é interior
      var vis = new Uint8Array(w * h), pilha = [];
      for (var x = 0; x < w; x++) { pilha.push(x, (h - 1) * w + x); } for (var y = 0; y < h; y++) { pilha.push(y * w, y * w + w - 1); }
      while (pilha.length) { var p = pilha.pop(); if (vis[p] || d[p]) continue; vis[p] = 1; var px = p % w, py = (p / w) | 0;
        if (px > 0) pilha.push(p - 1); if (px < w - 1) pilha.push(p + 1); if (py > 0) pilha.push(p - w); if (py < h - 1) pilha.push(p + w); }
      for (i = 0; i < d.length; i++) if (!vis[i]) d[i] = 1;
    }
    e.dados = d;
  }
  function filtroMinMax(d, w, h, r, minimo) {
    var t = new Uint8Array(w * h), o = new Uint8Array(w * h), x, y, k, v;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { v = minimo ? 1 : 0; for (k = -r; k <= r; k++) { var xx = Math.min(w - 1, Math.max(0, x + k)), q = d[y * w + xx]; if (minimo ? !q : q) { v = minimo ? 0 : 1; break; } } t[y * w + x] = v; }
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { v = minimo ? 1 : 0; for (k = -r; k <= r; k++) { var yy = Math.min(h - 1, Math.max(0, y + k)), q2 = t[yy * w + x]; if (minimo ? !q2 : q2) { v = minimo ? 0 : 1; break; } } o[y * w + x] = v; }
    return o;
  }
  function erodir(d, w, h, r) { return filtroMinMax(d, w, h, r, true); }
  function dilatar(d, w, h, r) { return filtroMinMax(d, w, h, r, false); }

  // ---------------- painel ----------------
  function el(tag, attrs, filhos) {
    var n = document.createElement(tag);
    for (var k in attrs) { if (k === 'texto') n.textContent = attrs[k]; else if (k === 'html') n.innerHTML = attrs[k]; else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]); else n.setAttribute(k, attrs[k]); }
    (filhos || []).forEach(function (f) { if (f) n.appendChild(f); });
    return n;
  }
  // rótulo com dica: o texto ganha sublinhado pontilhado e a explicação aparece ao parar o mouse
  function rotulo(texto, dica) {
    var s = el('span', { texto: texto });
    if (dica) { s.className = 'com-dica'; Dica.definir(s, dica); }
    return s;
  }
  // campo numérico com controle deslizante; aplicar(valor) é chamado ao mudar.
  // opc: dec (casas decimais), dica (explicação), semNumero (só o controle deslizante), semBarra (só a caixa de número)
  function campoNum(rot, valor, min, max, passo, unid, aplicar, opc) {
    opc = opc || {};
    var dec = opc.dec != null ? opc.dec : 2;
    var saida = el('b', { texto: fmt(valor, dec) + (unid ? ' ' + unid : '') });
    var num = el('input', { type: 'number', step: passo, value: valor });
    var rg = el('input', { type: 'range', min: min, max: max, step: passo, value: Math.max(min, Math.min(max, valor)) });
    function mudou(v) {
      v = parseFloat(String(v).replace(',', '.')); if (!isFinite(v)) return;
      guardarHistorico(); aplicar(v); saida.textContent = fmt(v, dec) + (unid ? ' ' + unid : '');
    }
    rg.addEventListener('input', function () { num.value = rg.value; mudou(rg.value); });
    num.addEventListener('change', function () { rg.value = num.value; mudou(num.value); });
    var cab = el('label', {}, [rotulo(rot, opc.dica)]);
    if (opc.semNumero) cab.appendChild(saida);
    else cab.appendChild(el('span', { class: 'valor' }, [num, el('span', { class: 'unid', texto: unid })]));
    var c = el('div', { class: 'campo' }, [cab, opc.semBarra ? null : el('div', { class: 'linha' }, [rg])]);
    c._rg = rg; c._num = num; c._saida = saida;
    return c;
  }
  /* Par de coordenadas em metros: x a partir da esquerda e z a partir da borda de baixo, como na régua.
   * ler() devolve o ponto interno [x, y]; aplicar(x, y) recebe o ponto interno novo. */
  function campoXZ(rot, ler, aplicar, dica) {
    var ix = el('input', { type: 'number', step: 'any' }), iz = el('input', { type: 'number', step: 'any' });
    function mudou() {
      var x = parseFloat(String(ix.value).replace(',', '.')), z = parseFloat(String(iz.value).replace(',', '.'));
      if (!isFinite(x) || !isFinite(z)) { atualizar(); return; }
      guardarHistorico(true); aplicar(x, E.cfg.altura - z); reconstruir(); atualizarPosicoes(); atualizarCamposSelecao();
    }
    function atualizar() {
      var p = ler();
      if (document.activeElement !== ix) ix.value = +p[0].toFixed(3);
      if (document.activeElement !== iz) iz.value = +(E.cfg.altura - p[1]).toFixed(3);
    }
    ix.addEventListener('change', mudou); iz.addEventListener('change', mudou);
    var c = el('div', { class: 'campo xz' }, [el('label', {}, [rotulo(rot, dica), el('span', { class: 'valor' }, [
      el('span', { class: 'eixo', texto: 'x' }), ix, el('span', { class: 'eixo', texto: 'z' }), iz, el('span', { class: 'unid', texto: 'm' })])])]);
    c._atualizar = atualizar; atualizar();
    (refSel.posicoes = refSel.posicoes || []).push(c);
    return c;
  }
  // campo numérico simples (sem controle deslizante) que acompanha o objeto ao ser arrastado
  function campoMedida(rot, ler, aplicar, unid, dec, dica) {
    var c = campoNum(rot, +ler().toFixed(dec), -1e6, 1e6, 'any', unid, function (v) { aplicar(v); reconstruir(); atualizarPosicoes(); }, { dec: dec, dica: dica, semBarra: true });
    c._atualizar = function () { if (document.activeElement !== c._num) c._num.value = +ler().toFixed(dec); };
    (refSel.posicoes = refSel.posicoes || []).push(c);
    return c;
  }
  function atualizarPosicoes() { (refSel.posicoes || []).forEach(function (c) { c._atualizar(); }); }
  var DICA_POS = 'x medido a partir da borda esquerda e z (altura) a partir da borda de baixo do domínio, como nas réguas.';
  /* Grupo Posição: coordenadas em metros de cada objeto, editáveis. */
  function grupoPosicao(e) {
    var g = grupo('Posição', e.tipo !== 'fonte', 'Coordenadas em metros. ' + DICA_POS + ' Arrastar o objeto na tela atualiza os valores.');
    if ('x1' in e) {
      g.appendChild(campoXZ('Início', function () { return [e.x1, e.y1]; }, function (x, y) { e.x1 = x; e.y1 = y; }, 'Primeira ponta do traço.'));
      g.appendChild(campoXZ('Fim', function () { return [e.x2, e.y2]; }, function (x, y) { e.x2 = x; e.y2 = y; }, 'Segunda ponta do traço.'));
      if (e.tipo !== 'fonte') { // na saída de ar, o comprimento fica na própria seção e "ângulo" é a direção do ar
        g.appendChild(campoMedida('Comprimento', function () { return Math.hypot(e.x2 - e.x1, e.y2 - e.y1); }, function (v) {
          var L = Math.hypot(e.x2 - e.x1, e.y2 - e.y1), k = Math.max(v, 1.5 * E.esc.dx) / (L || 1); e.x2 = e.x1 + (e.x2 - e.x1) * k; e.y2 = e.y1 + (e.y2 - e.y1) * k;
        }, 'm', 3, 'Distância entre as pontas. Muda a posição do fim, mantendo o início.'));
        g.appendChild(campoMedida('Ângulo', function () { return Medidas.angulo(e.x1, e.y1, e.x2, e.y2); }, function (v) {
          var L = Math.hypot(e.x2 - e.x1, e.y2 - e.y1), a = v * Math.PI / 180; e.x2 = e.x1 + L * Math.cos(a); e.y2 = e.y1 - L * Math.sin(a);
        }, '°', 1, 'Inclinação do traço do início para o fim, no sentido anti-horário a partir da horizontal para a direita. Gira em torno do início.'));
      }
    } else {
      var nomeRef = e.tipo === 'sonda' ? 'Posição' : e.tipo === 'objeto' && e.vista !== 'planta' ? 'Base' : 'Centro';
      var dicaRef = e.tipo === 'objeto' ? (e.vista === 'planta' ? 'Centro da base do objeto, visto de cima.' : 'Ponto do meio da base do objeto, onde ele se apoia. z é a altura dessa base.') : e.tipo === 'circulo' || e.tipo === 'retangulo' || e.tipo === 'roda' ? 'Centro do objeto.' : e.tipo === 'sonda' ? 'Ponto medido.' : 'Centro do retângulo que envolve o objeto.';
      g.appendChild(campoXZ(nomeRef, function () { return Medidas.centro(e); }, function (x, y) { var c = Medidas.centro(e); mover(e, x - c[0], y - c[1]); }, dicaRef));
      if (e.tipo === 'poligono') {
        var vs = grupo('Vértices (' + e.pts.length + ')', false, 'Coordenadas de cada vértice, na ordem em que foram desenhados.');
        e.pts.forEach(function (p, i) { vs.appendChild(campoXZ(String(i + 1), function () { return p; }, function (x, y) { p[0] = x; p[1] = y; })); });
        g.appendChild(vs);
      }
    }
    return g;
  }
  // caixa de marcar com rótulo e dica; aoMudar(marcado) é chamado ao mudar
  function campoCaixa(rot, marcado, aoMudar, dica) {
    var i = el('input', { type: 'checkbox' }); i.checked = !!marcado;
    i.addEventListener('change', function () { aoMudar(i.checked); });
    var c = el('div', { class: 'campo' }, [el('label', {}, [rotulo(rot, dica), i])]);
    c._cb = i;
    return c;
  }
  // botões de escolha; cada opção é [valor, texto, dica opcional]
  function chips(opcoes, atual, aplicar) {
    var box = el('div', { class: 'chips' });
    opcoes.forEach(function (o) {
      var b = el('button', { texto: o[1], class: o[0] === atual ? 'ativo' : '' });
      if (o[2]) Dica.definir(b, o[2]);
      b.addEventListener('click', function () { aplicar(o[0]); Array.prototype.forEach.call(box.children, function (x) { x.className = ''; }); b.className = 'ativo'; });
      box.appendChild(b);
    });
    return box;
  }
  // subtítulo dentro de uma seção, com dica opcional
  function subtitulo(texto, dica) { return el('div', { class: 'subtitulo' }, [rotulo(texto, dica)]); }
  // grupo recolhível dentro de uma seção
  function grupo(titulo, aberto, dica) {
    var d = el('details', { class: 'interno' }, [el('summary', {}, [rotulo(titulo, dica)])]);
    if (aberto) d.open = true;
    return d;
  }
  var DICA_TIPO = {
    fonte: 'Impõe a velocidade do ar ao longo do traço. Encostada numa parede, funciona como insuflamento; no meio do ar, como um ventilador fino que empurra o ar de um lado para o outro.\nNa tela: arraste a ponta da seta para mudar direção e velocidade, e os quadrados das pontas para mudar o tamanho. Teclado: [ e ] giram 5°; + e - mudam 0,5 m/s.',
    abertura: 'Fronteira com o ar de fora: o ar entra ou sai conforme a diferença de pressão, que inclui o vento (coeficiente de pressão) e, na planta, o efeito chaminé na altura da abertura. As bordas do domínio são paredes; sem uma abertura, o ar não tem por onde sair.',
    parede: 'Sólido em que o ar não escorrega (condição de não deslizamento). As pontas se encaixam nas de outras paredes.',
    vao: 'Abre passagem numa parede, como uma porta ou uma janela. Fechado, pode deixar uma fresta junto à base (porta com vão sob a folha).',
    circulo: 'Obstáculo sólido. Abaixo aparecem a força do ar sobre ele e os coeficientes de arrasto e sustentação.\nNa tela: arraste um dos quadrados da borda para mudar o raio.',
    retangulo: 'Obstáculo sólido. Abaixo aparecem a força do ar sobre ele e os coeficientes de arrasto e sustentação.\nNa tela: os quadrados dos cantos e dos lados mudam o tamanho (o lado oposto fica parado; Shift no canto mantém a proporção) e a bolinha de cima gira (Shift prende em 15°).',
    poligono: 'Obstáculo sólido. Abaixo aparecem a força do ar sobre ele e os coeficientes de arrasto e sustentação.\nNa tela: arraste os vértices para mudar a forma; duplo clique num lado acrescenta um vértice e num vértice o apaga. Os quadrados da caixa mudam o tamanho e a bolinha de cima gira.',
    pincel: 'Obstáculo sólido desenhado à mão livre.\nNa tela: os quadrados da caixa mudam o tamanho e a bolinha de cima gira.',
    mascara: 'Imagem convertida em sólido: os pixels escuros viram parede.',
    vetorial: 'Desenho vetorial (DXF do AutoCAD ou SVG) em escala real. As linhas das camadas ativas viram sólidos com a espessura escolhida; as camadas ignoradas aparecem só como referência, em cinza.',
    roda: 'Só ilustrativa: no corte central de um carro as rodas ficam fora do plano simulado, então não bloqueiam o ar.',
    sonda: 'Mede o escoamento neste ponto ao longo do tempo. Arraste para mover; o gráfico aparece na seção Sonda.'
  };
  function campoTemp(e) {
    var ativo = e.temp != null, box = el('div', {});
    var fonte = e.tipo === 'fonte';
    box.appendChild(campoCaixa(fonte ? 'Temperatura própria' : 'Temperatura fixa', ativo, function (v) {
      guardarHistorico(true); e.temp = v ? E.cfg.T0 : null;
      if (v && !E.cfg.termico) { E.cfg.termico = true; montarPainelFluido(); montarPainelVisual(); }
      reconstruir(); montarPainel();
    }, fonte
      ? 'Ligada: o ar sai na temperatura escolhida. Desligada: sai na temperatura do ambiente. Ligar também liga a simulação de temperatura.'
      : 'Ligada: a superfície fica na temperatura escolhida e troca calor com o ar. Desligada: a superfície é isolada, sem fluxo de calor. Ligar também liga a simulação de temperatura.'));
    if (ativo) box.appendChild(campoNum('Temperatura', e.temp, -20, 120, 0.5, '°C', function (v) { e.temp = v; reconstruir(); }, { dec: 1 }));
    return box;
  }
  // unidades oferecidas no painel da planta vetorial (códigos de $INSUNITS do DXF, mais o px do SVG)
  var UNIDADES_PAINEL = [4, 5, 14, 6, 1, 2, 'px'];
  /* Muda a escala da planta (metros por unidade do desenho). A planta define a cena, então a cena inteira é
   * escalada junto (domínio, saídas de ar, aberturas), como em Domínio > Escalar a cena; a espessura das
   * linhas, que é uma escolha em metros, é mantida. */
  function reescalarPlanta(e, novoEsc, unidade) {
    if (!(novoEsc > 0)) return;
    guardarHistorico(true);
    var k = novoEsc / e.esc, esp = e.esp;
    Dominio.redimensionar(E.cfg, E.elementos, E.cfg.largura * k, E.cfg.altura * k, 'escalar');
    e.esc = novoEsc; e.esp = esp; e.unidade = unidade; e.unidadeEstimada = false;
    E.cfg.largura = +E.cfg.largura.toFixed(3); E.cfg.altura = +E.cfg.altura.toFixed(3);
    reconstruir(true); enquadrar(); montarPainel(); montarPainelFluido(); montarPainelVisual(); montarPainelDominio();
  }
  function montarPainelVetorial(box, e, r) {
    var opcoes = UNIDADES_PAINEL.map(function (u) { return [u, Vetorial.UNIDADES[u][0]]; });
    if (!Vetorial.UNIDADES[e.unidade] || UNIDADES_PAINEL.indexOf(e.unidade) < 0) opcoes.push([e.unidade || 0, Vetorial.UNIDADES[e.unidade] ? Vetorial.UNIDADES[e.unidade][0] : 'do arquivo']);
    var sel = el('select', {});
    opcoes.forEach(function (o) { var op = el('option', { value: String(o[0]), texto: o[1] }); if (String(o[0]) === String(e.unidade)) op.selected = true; sel.appendChild(op); });
    sel.addEventListener('change', function () { var u = isNaN(+sel.value) ? sel.value : +sel.value; if (Vetorial.UNIDADES[u]) reescalarPlanta(e, Vetorial.UNIDADES[u][1], u); });
    box.appendChild(el('div', { class: 'campo' }, [el('label', {}, [rotulo('Unidade do desenho' + (e.unidadeEstimada ? ' (estimada)' : ''),
      'Unidade em que o desenho foi feito. O DXF costuma informá-la no cabeçalho ($INSUNITS); quando não informa, ela é estimada pelo tamanho do desenho e aparece como estimada. Confira pelas réguas: uma porta comum tem cerca de 0,8 m. Mudar a unidade escala a cena inteira.'), sel])]));
    box.appendChild(campoNum('Largura real', e.larg * e.esc, 0.5, 200, 0.01, 'm', function (v) { reescalarPlanta(e, v / e.larg, 0); }, { dec: 2, semBarra: true,
      dica: 'Largura das camadas usadas, em metros. Use para acertar a escala de um desenho sem unidade conhecida; a cena inteira acompanha.' }));
    box.appendChild(campoNum('Espessura das linhas', e.esp, 0, 0.6, 0.01, 'm', function (v) { e.esp = v; r(); }, { dec: 2,
      dica: 'Cada linha das camadas ativas vira um sólido com esta espessura. Com 15 cm, as duas faces de uma parede comum viram um sólido só. Abaixo de cerca de 1,5 célula vale o mínimo de 1,5 célula, para o ar não vazar pelas diagonais.' }));
    var g = grupo('Camadas (' + e.camadas.length + ')', true, 'Camadas (layers) do desenho. Linhas: cada linha vira sólido. Preencher: além disso, o interior das formas fechadas fica sólido (uma forma dentro de outra volta a ser vazia). Ignorar: aparece só como referência, sem efeito no ar. Cotas, textos, móveis, portas e janelas começam ignorados pelo nome da camada.');
    e.camadas.forEach(function (c) {
      var s = el('select', {});
      [['linhas', 'Linhas'], ['preencher', 'Preencher'], ['ignorar', 'Ignorar']].forEach(function (o) { var op = el('option', { value: o[0], texto: o[1] }); if (o[0] === c.modo) op.selected = true; s.appendChild(op); });
      s.addEventListener('change', function () { guardarHistorico(true); c.modo = s.value; r(); });
      var n = c.tracos.length + c.aneis.length;
      g.appendChild(el('div', { class: 'campo' }, [el('label', {}, [el('span', { texto: c.nome, title: n + ' linhas e formas', class: 'nome-camada' }), s])]));
    });
    box.appendChild(g);
  }
  /* Painel do objeto pronto: tamanho real (só leitura), orientação, posição na terceira dimensão e calor. */
  function montarPainelObjeto(box, e, r) {
    var m = Objetos.MODELOS[e.modelo], planta = e.vista === 'planta';
    var mudouW = function () { Objetos.atualizarExtensao(e); r(); atualizarFaixa(); };
    box.appendChild(el('div', { class: 'nota', texto: 'Tamanho real: ' + textoDim(m) + '. Vista ' + (planta ? 'de cima' : 'em corte') + '.' }));
    if (planta) {
      box.appendChild(campoNum('Rotação', e.rot || 0, -180, 180, 1, '°', function (v) { e.rot = v; r(); }, { dec: 0, dica: 'Giro em torno do eixo vertical, no sentido anti-horário. Na tela, arraste a bolinha acima do objeto (Shift prende em 15°).' }));
      box.appendChild(campoNum('Altura da base', e.base || 0, 0, 2.5, 0.01, 'm', function (v) { e.base = Math.max(0, v); mudouW(); }, { dec: 2,
        dica: 'Altura em que o objeto se apoia, acima do piso: 0 no chão, cerca de 0,75 m sobre uma mesa, 0,62 m sobre a cama. Ao pôr um aparelho sobre um móvel, ela é preenchida sozinha.' }));
    } else {
      box.appendChild(el('div', { class: 'campo' }, [el('label', {}, [rotulo('Face na tela', 'Qual face do objeto fica de frente para quem olha o corte. Lado: o comprimento fica na horizontal da tela. Frente: a largura fica na horizontal (por exemplo, a cama vista dos pés).')]),
        chips([['lado', 'Lado'], ['frente', 'Frente']], e.lado || 'lado', function (v) { guardarHistorico(true); e.lado = v; mudouW(); montarPainel(); })]));
      box.appendChild(campoNum('Profundidade', e.prof || 0, 0, Math.max(5, E.cfg.espessura || 0), 0.01, 'm', function (v) { e.prof = Math.max(0, v); mudouW(); }, { dec: 2,
        dica: 'Distância do centro do objeto até a face da frente do ambiente, na direção perpendicular à tela.' }));
    }
    var faixa = el('div', { class: 'nota' });
    function atualizarFaixa() { faixa.textContent = (planta ? 'Ocupa da altura ' : 'Ocupa na profundidade, de ') + fmt(e.z0, 2) + ' m a ' + fmt(e.z1, 2) + ' m' + (planta ? ' acima do piso.' : '.'); }
    atualizarFaixa(); box.appendChild(faixa);
    if (m.calor) box.appendChild(el('div', { class: 'nota', texto: 'Calor típico: ' + m.calor.sens + ' W sensíveis' + (m.calor.P !== m.calor.sens ? ' (' + m.calor.P + ' W no total; o restante é calor latente, o vapor de água da respiração e da pele, que não aquece o ar)' : '') + '. Ajuste em Calor, abaixo.' }));
    box.appendChild(campoTemp(e));
  }
  var refSel = {};
  function numOu(v, d) { return v == null || v === '' || isNaN(v) ? d : +v; }
  // lista de escolha com rótulo e dica; opcoes: [valor, texto]
  function campoLista(rot, opcoes, atual, aplicar, dica) {
    var s = el('select', {});
    opcoes.forEach(function (o) { var op = el('option', { value: o[0], texto: o[1] }); if (String(o[0]) === String(atual == null ? '' : atual)) op.selected = true; s.appendChild(op); });
    s.addEventListener('change', function () { guardarHistorico(true); aplicar(s.value); });
    return el('div', { class: 'campo' }, [el('label', {}, [rotulo(rot, dica), s])]);
  }
  function opcoesMaterial(nenhum) {
    return [['', nenhum]].concat(Termica.LISTA_MATERIAIS.map(function (k) { return [k, Termica.MATERIAIS[k].nome]; }));
  }
  /* Faixa ocupada (sólidos) ou aberta (vãos, aberturas, saídas de ar) na terceira dimensão: altura na planta,
   * profundidade no corte (LEIAME, seção 1.2). */
  function grupo3D(e, r) {
    var c = E.cfg, H = Cena.espessura3D(c); if (!H) return null;
    var temFaixa = Cena.SOLIDOS[e.tipo] || e.tipo === 'vao' || e.tipo === 'abertura' || e.tipo === 'fonte';
    if (!temFaixa || e.tipo === 'mascara' || e.tipo === 'vetorial') return null;
    var planta = c.vista === 'planta', passagem = !Cena.SOLIDOS[e.tipo];
    var g = grupo(planta ? 'Altura' : 'Profundidade', true, planta
      ? 'Faixa de altura, medida do piso, que o objeto ocupa (ou que a abertura deixa livre). A simulação é a média do ar ao longo do pé-direito: um objeto mais baixo que o teto não bloqueia o ar, que passa por cima com perda de carga; uma janela com peitoril deixa passar menos ar que um vão do piso ao teto.'
      : 'Faixa da profundidade, medida da face da frente, que o objeto ocupa (ou que a abertura deixa livre). A simulação é a média do ar ao longo da profundidade: um objeto mais estreito que a sala não bloqueia o ar, que passa ao lado.');
    var z0 = numOu(e.z0, 0), z1 = numOu(e.z1, H);
    g.appendChild(campoNum(planta ? (passagem ? 'Peitoril' : 'Base') : 'Início', z0, 0, H, 0.01, 'm', function (v) {
      e.z0 = Math.max(0, Math.min(v, H)); if (numOu(e.z1, H) < e.z0) e.z1 = e.z0; r(); atualizarTermicaSel();
    }, { dec: 2, dica: planta ? (passagem ? 'Altura da borda de baixo da abertura, acima do piso. Porta: 0.' : 'Altura da parte de baixo do objeto, acima do piso.') : 'Começo da faixa ocupada, medido da face da frente.' }));
    g.appendChild(campoNum(planta ? 'Topo' : 'Fim', z1, 0, H, 0.01, 'm', function (v) {
      e.z1 = Math.max(numOu(e.z0, 0), Math.min(v, H)); r(); atualizarTermicaSel();
    }, { dec: 2, dica: planta ? 'Altura da borda de cima, acima do piso. Igual ao pé-direito: ocupa (ou abre) até o teto.' : 'Fim da faixa, medido da face da frente.' }));
    if (e.tipo === 'vao' || e.tipo === 'abertura') {
      g.appendChild(campoNum('Fresta fechada', numOu(e.fresta, 0), 0, 0.05, 0.001, 'm', function (v) { e.fresta = Math.max(0, v); r(); }, { dec: 3,
        dica: 'Altura da fresta que fica aberta junto à base quando a porta ou a janela está fechada, como o vão entre a folha da porta e o piso (tipicamente 1 a 2 cm). A vazão por ela segue a equação do orifício e depende da diferença de pressão, que inclui o vento e o efeito chaminé. Só na planta.' }));
    }
    var f = Cena.faixa3D(e, c);
    g.appendChild(el('div', { class: 'nota', texto: (passagem ? 'Aberto: ' : 'Ocupa ') + fmt(100 * f.fracao, 1) + ' % da espessura' +
      (passagem && f.fracao < 1 && f.fracao > 0 ? '; perda de carga ζ = ' + fmt(Cena.zeta(f.fracao), f.fracao < 0.1 ? 0 : 2) : '') + '.' }));
    return g;
  }
  /* Ar de fora de uma abertura: temperatura e coeficiente de pressão do vento. */
  function grupoFora(e, r) {
    var c = E.cfg, g = grupo('Lado de fora', false, 'Condições do ar do outro lado da abertura.');
    var Tf = numOu(e.temp, numOu(c.Texterna, c.T0));
    g.appendChild(campoNum('Temperatura de fora', Tf, -20, 50, 0.5, '°C', function (v) { e.temp = v; r(); },
      { dec: 1, dica: 'Temperatura do ar que entra por esta abertura. Sem valor próprio, vale a temperatura externa do Ambiente.' }));
    g.appendChild(campoNum('Coeficiente de pressão', numOu(e.cp, 0), -1, 1, 0.05, '', function (v) { e.cp = v; r(); },
      { dec: 2, dica: 'C_p: pressão do vento nesta fachada, p = C_p ρU²/2, com U o vento do Ambiente. Valores típicos em prédios baixos: +0,5 a +0,8 na fachada que recebe o vento (barlavento), -0,3 a -0,5 na de trás (sotavento) e cerca de -0,6 nas laterais (ASHRAE, 2021, cap. 24).' }));
    return g;
  }
  /* Calor do objeto: material (massa térmica), potência e massa. */
  function grupoCalor(e, r) {
    var g = grupo('Calor', !!(e.material || +e.potencia > 0), 'Massa térmica e calor liberado pelo objeto (LEIAME, seção 1.3). Uma temperatura fixa, se ligada, prevalece sobre o material.');
    g.appendChild(campoLista('Material', opcoesMaterial('Nenhum (isolado, sem massa)'), e.material || '', function (v) {
      e.material = v || null; if (v && !E.cfg.termico) { E.cfg.termico = true; montarPainelFluido(); montarPainelVisual(); } r(); montarPainel();
    }, 'Com material, o objeto guarda calor e troca com o ar por convecção. Paredes que ocupam toda a espessura conduzem calor por dentro; objetos menores viram um único nó de temperatura. Propriedades de Incropera et al. (2007).'));
    g.appendChild(campoNum('Potência', numOu(e.potencia, 0), 0, 3000, 5, 'W', function (v) {
      e.potencia = Math.max(0, v); if (v > 0 && !E.cfg.termico) { E.cfg.termico = true; montarPainelFluido(); montarPainelVisual(); } r();
    }, { dec: 0, dica: 'Calor sensível entregue ao ar, como uma carga interna: pessoa sentada, cerca de 70 W; notebook, 30 a 60 W (ASHRAE, 2021, cap. 18). Num domínio 2D ideal, é por metro de profundidade.' }));
    if (e.material) g.appendChild(campoNum('Massa', numOu(e.massa, 0), 0, 500, 0.5, 'kg', function (v) { e.massa = v > 0 ? v : null; r(); },
      { dec: 1, dica: 'Massa do objeto. Zero: calcula pelo volume e pela densidade do material.' }));
    return g;
  }
  /* Valores medidos pelo motor para o item selecionado: vazão de vãos e aberturas, temperatura de objetos. */
  function atualizarTermicaSel() {
    var box = refSel.termica, e = E.elementos[E.sel], t = E.termica; if (!box || !e) return;
    var linhas = [];
    if (t && t.vazao && t.vazao[E.sel] != null) {
      var Q = t.vazao[E.sel], txt = fmt(Math.abs(Q) * 3600, Math.abs(Q) * 3600 < 10 ? 2 : 0) + ' m³/h';
      if (e.tipo === 'abertura') txt += Math.abs(Q) * 3600 < 0.01 ? '' : Q > 0 ? ', entrando' : ', saindo';
      else { var L = Math.hypot(e.x2 - e.x1, e.y2 - e.y1) || 1, nx = -(e.y2 - e.y1) / L, ny = (e.x2 - e.x1) / L, sg = Q >= 0 ? 1 : -1;
        txt += ' ' + descreverDirecao(Math.atan2(-ny * sg, nx * sg) * 180 / Math.PI).replace(/^(Horizontal|Vertical), /, '').toLowerCase().replace(/\.$/, ''); }
      linhas.push(['Vazão', 'Volume de ar que atravessa por hora, em toda a altura (ou profundidade), medido no escoamento simulado.', txt]);
    }
    if (t && t.objetos && t.objetos[E.sel] != null) linhas.push(['Temperatura do objeto', 'Temperatura do nó térmico do objeto. Pessoas mantêm a própria temperatura; aparelhos levam a potência direto para o ar.', fmt(t.objetos[E.sel], 1) + ' °C']);
    if (!linhas.length) { box.innerHTML = ''; box._chave = null; return; }
    tabela(box, linhas);
  }
  function montarPainel() {
    var box = $('propElemento'); box.innerHTML = ''; refSel = {};
    if (E.sel >= 0) E.grupo = [];
    if (grupoAtivo()) { montarPainelGrupo(box); montarSonda(); return; }
    var e = E.elementos[E.sel];
    if (!e) { box.appendChild(el('div', { class: 'nota', texto: 'Nada selecionado. Desenhe com as ferramentas à esquerda; use Selecionar para editar.' })); montarSonda(); return; }
    var r = function () { reconstruir(); };
    var titulo = e.tipo === 'objeto' ? e.nome || Objetos.MODELOS[e.modelo].nome : NOMES[e.tipo] + (e.nome ? ': ' + e.nome : '');
    var cab = el('div', { class: 'linha cabecalho' }, [el('b', {}, [rotulo(titulo, e.tipo === 'objeto' ? Objetos.MODELOS[e.modelo].descricao : DICA_TIPO[e.tipo])])]);
    if (e.tipo === 'fonte' || e.tipo === 'abertura' || e.tipo === 'vao') {
      cab.appendChild(el('button', { texto: e.fechada ? 'Fechada' : 'Aberta', class: 'alternar' + (e.fechada ? '' : ' ativo'),
        'data-dica': 'Abre ou fecha sem apagar. Clicar de novo no item já selecionado faz o mesmo.',
        onclick: function () { guardarHistorico(true); e.fechada = !e.fechada; r(); montarPainel(); } }));
    }
    box.appendChild(cab);
    box.appendChild(grupoPosicao(e));
    if (e.tipo === 'fonte') montarPainelFonte(box, e, r);
    if (e.tipo === 'parede' || e.tipo === 'vao') {
      box.appendChild(campoNum(e.tipo === 'vao' ? 'Largura do corte' : 'Espessura', e.esp, E.esc.dx, Math.max(0.5, E.cfg.largura * 0.05), E.esc.dx / 4, 'm', function (v) { e.esp = v; r(); },
        { dec: 3, dica: e.tipo === 'vao' ? 'Espessura da faixa aberta na parede.' : 'Espessura da parede. Paredes mais finas que cerca de uma célula podem deixar o ar vazar.' }));
      if (e.tipo === 'parede') box.appendChild(campoTemp(e));
    } else if (e.tipo === 'circulo') {
      box.appendChild(campoNum('Raio', e.r, E.esc.dx, E.cfg.altura / 2, E.esc.dx / 4, 'm', function (v) { e.r = v; r(); }, { dec: 3 }));
      box.appendChild(campoTemp(e));
    } else if (e.tipo === 'retangulo') {
      box.appendChild(campoNum('Largura', e.w, E.esc.dx, E.cfg.largura, E.esc.dx / 4, 'm', function (v) { e.w = v; r(); }, { dec: 3 }));
      box.appendChild(campoNum('Altura', e.h, E.esc.dx, E.cfg.altura, E.esc.dx / 4, 'm', function (v) { e.h = v; r(); }, { dec: 3 }));
      box.appendChild(campoNum('Rotação', e.rot, -180, 180, 1, '°', function (v) { e.rot = v; r(); }, { dec: 0, dica: 'Ângulo no sentido anti-horário.' }));
      box.appendChild(campoNum('Raio dos cantos', e.raioCanto || 0, 0, Math.min(e.w, e.h) / 2, E.esc.dx / 4, 'm', function (v) { e.raioCanto = v; r(); }, { dec: 3, dica: 'Arredonda os cantos. Zero deixa cantos vivos.' }));
      box.appendChild(campoTemp(e));
    } else if (e.tipo === 'pincel') {
      box.appendChild(campoNum('Espessura', e.raio, E.esc.dx * 0.6, E.cfg.largura * 0.05, E.esc.dx / 4, 'm', function (v) { e.raio = v; r(); }, { dec: 3, dica: 'Raio do traço, isto é, metade da espessura do sólido desenhado.' }));
      box.appendChild(campoTemp(e));
    } else if (e.tipo === 'poligono') {
      box.appendChild(campoCaixa('Sólido do lado de fora', e.inverter, function (v) { guardarHistorico(true); e.inverter = v; r(); },
        'O interior do polígono fica com ar e o exterior vira sólido, como o contorno de uma cabine.'));
      box.appendChild(campoTemp(e));
    } else if (e.tipo === 'mascara') {
      box.appendChild(campoNum('Largura real', e.mw * e.esc, 0.5, 100, 0.1, 'm', function (v) { e.esc = v / e.mw; r(); }, { dec: 2, dica: 'Largura da imagem em metros; define a escala da planta ou da silhueta.' }));
      if (e._lum) {
        var ajuste = grupo('Conversão da imagem', false, 'Como a imagem vira parede.');
        ajuste.appendChild(campoNum('Limiar de cinza', e.limiar, 10, 245, 1, '', function (v) { e.limiar = v; limiarizar(e); r(); }, { dec: 0, dica: 'Pixels mais escuros que este valor (de 0, preto, a 255, branco) viram parede.' }));
        ajuste.appendChild(campoNum('Espessura mínima', e.espMin || 0, 0, 0.6, 0.01, 'm', function (v) { e.espMin = v; limiarizar(e); r(); }, { dec: 2, dica: 'Traços mais finos que isto são ignorados, como textos, cotas e hachuras da planta.' }));
        ajuste.appendChild(campoCaixa('Preencher interior', e.preencher, function (v) { e.preencher = v; limiarizar(e); r(); }, 'Torna sólido o que está dentro de contornos fechados. Use em silhuetas desenhadas só com a linha de fora.'));
        ajuste.appendChild(campoCaixa('Inverter cores', e.inverter, function (v) { e.inverter = v; limiarizar(e); r(); }, 'Use quando as paredes são claras sobre fundo escuro.'));
        box.appendChild(ajuste);
      }
      box.appendChild(campoTemp(e));
    } else if (e.tipo === 'vetorial') {
      montarPainelVetorial(box, e, r);
      box.appendChild(campoTemp(e));
    } else if (e.tipo === 'roda') {
      box.appendChild(campoNum('Raio', e.r, 0.05, 1, 0.01, 'm', function (v) { e.r = v; }, { dec: 2 }));
    } else if (e.tipo === 'objeto') montarPainelObjeto(box, e, r);
    var g3 = e.tipo === 'objeto' ? null : grupo3D(e, r); if (g3) box.appendChild(g3); // no objeto pronto, a faixa sai do modelo 3D (painel próprio)
    if (e.tipo === 'abertura') box.appendChild(grupoFora(e, r));
    if (Cena.SOLIDOS[e.tipo] && e.tipo !== 'mascara' && e.tipo !== 'vetorial') box.appendChild(grupoCalor(e, r));
    if (e.tipo === 'vao' || e.tipo === 'abertura' || Cena.SOLIDOS[e.tipo]) { box.appendChild(refSel.termica = el('div', { class: 'grandezas' })); atualizarTermicaSel(); }
    if (Cena.SOLIDOS[e.tipo]) {
      box.appendChild(refSel.grade = el('div', { class: 'nota' }));
      atualizarInfoGrade();
      box.appendChild(refSel.forca = el('div', { class: 'grandezas' }));
      atualizarForca();
    }
    var simetrico = e.tipo === 'circulo' || e.tipo === 'roda' || e.tipo === 'sonda';
    if (!simetrico && e.tipo !== 'mascara') {
      box.appendChild(el('div', { class: 'linha acoes' }, [
        el('span', { texto: 'Espelhar' }),
        el('button', { texto: 'Horizontal', 'data-dica': 'Troca esquerda e direita em torno do centro do objeto (Shift+H). Na saída de ar, a direção do jato também é espelhada.', onclick: function () { espelhar(true); } }),
        el('button', { texto: 'Vertical', 'data-dica': 'Troca cima e baixo em torno do centro do objeto (Shift+V). Na saída de ar, a direção do jato também é espelhada.', onclick: function () { espelhar(false); } })
      ]));
    }
    box.appendChild(el('div', { class: 'linha acoes' }, [
      el('button', { texto: 'Duplicar', 'data-dica': 'Cria uma cópia ao lado (Ctrl+D). Ctrl+C copia, Ctrl+X recorta e Ctrl+V cola.', onclick: duplicar }),
      el('button', { texto: 'Apagar', 'data-dica': 'Apaga o objeto selecionado (Delete). Ctrl+Z desfaz.', onclick: apagarSelecionado })
    ]));
    box.appendChild(el('div', { class: 'nota', texto: 'Setas movem uma célula; Shift+setas, dez; Alt+setas, um décimo.' }));
    montarSonda();
  }
  /* Painel da seleção múltipla: quantos objetos de cada tipo e as ações que valem para o grupo. */
  function montarPainelGrupo(box) {
    var cont = {};
    E.grupo.forEach(function (id) { var t = NOMES[E.elementos[id].tipo] || E.elementos[id].tipo; cont[t] = (cont[t] || 0) + 1; });
    box.appendChild(el('div', { class: 'linha cabecalho' }, [el('b', {}, [rotulo(E.grupo.length + ' objetos selecionados',
      'Arraste qualquer um deles para mover o grupo inteiro. Shift+clique acrescenta ou tira um objeto; clique fora para desfazer a seleção.')])]));
    box.appendChild(el('div', { class: 'nota', texto: Object.keys(cont).map(function (t) { return cont[t] + ' × ' + t; }).join(', ') }));
    if (!E.grupo.some(function (id) { return E.elementos[id].tipo === 'mascara'; })) {
      box.appendChild(el('div', { class: 'linha acoes' }, [
        el('span', { texto: 'Espelhar' }),
        el('button', { texto: 'Horizontal', 'data-dica': 'Troca esquerda e direita em torno do centro do grupo (Shift+H).', onclick: function () { espelhar(true); } }),
        el('button', { texto: 'Vertical', 'data-dica': 'Troca cima e baixo em torno do centro do grupo (Shift+V).', onclick: function () { espelhar(false); } })
      ]));
    }
    box.appendChild(el('div', { class: 'linha acoes' }, [
      el('button', { texto: 'Duplicar', 'data-dica': 'Cria uma cópia do grupo ao lado (Ctrl+D). Ctrl+C copia, Ctrl+X recorta e Ctrl+V cola.', onclick: duplicar }),
      el('button', { texto: 'Apagar', 'data-dica': 'Apaga os objetos selecionados (Delete). Ctrl+Z desfaz.', onclick: apagarSelecionado })
    ]));
    box.appendChild(el('div', { class: 'nota', texto: 'Setas movem o grupo uma célula; Shift+setas, dez; Alt+setas, um décimo.' }));
  }
  function definirCampo(c, v, dec, unid) { if (!c) return; c._rg.value = v; if (document.activeElement !== c._num) c._num.value = +v.toFixed(dec); c._saida.textContent = fmt(v, dec) + ' ' + unid; }
  // rótulo com dica para tabelas montadas em HTML (grandezas)
  function escHTML(t) { return String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  function rotHTML(rot, dica) { return dica ? '<span class="com-dica" data-dica="' + escHTML(dica) + '">' + rot + '</span>' : '<span>' + rot + '</span>'; }
  /* Tabela de duas colunas (rótulo e valor). linhas: [rótulo, dica, valor em HTML, alerta]. Se os rótulos são
   * os mesmos da última vez, só os valores são trocados: os rótulos continuam no lugar e a dica aberta não some. */
  function tabela(box, linhas, extra) {
    var chave = linhas.map(function (l) { return l[0] + '|' + (l[1] || ''); }).join('\n');
    if (box._chave !== chave) {
      box.innerHTML = linhas.map(function (l) { return rotHTML(l[0], l[1]) + '<span class="v"></span>'; }).join('') + '<div class="extra" style="grid-column:1/3"></div>';
      box._chave = chave; box._v = box.querySelectorAll('span.v'); box._extra = box.lastChild;
    }
    linhas.forEach(function (l, i) { var v = box._v[i], h = String(l[2]); if (v._h !== h) { v.innerHTML = h; v._h = h; } v.className = 'v' + (l[3] ? ' alerta' : ''); });
    var x = extra || ''; if (box._extra._h !== x) { box._extra.innerHTML = x; box._extra._h = x; }
  }
  function atualizarCamposSelecao() {
    var e = E.elementos[E.sel]; if (!e || e.tipo !== 'fonte' || !refSel.ang) return;
    e.ang = normAng(e.ang);
    definirCampo(refSel.ang, e.ang, 0, '°'); definirCampo(refSel.vel, e.vel * fatorVel(), 1, E.unidadeVel);
    var g = geometriaSaida(e); definirCampo(refSel.comp, g.L, 2, 'm');
    refSel.descr.textContent = descreverDirecao(e.ang);
    if (refSel.dial) refSel.dial.atualizar();
    var q = vazaoSaida(e);
    tabela(refSel.info, [
      ['Inclinação', 'Ângulo entre a direção do ar e a perpendicular ao traço da saída.', fmt(Math.abs(g.incl), 0) + '°'],
      ['Velocidade normal', 'Componente da velocidade perpendicular à saída, U cos φ, com φ a inclinação. É a parte que atravessa a saída.', fmtVel(e.vel * Math.cos(g.incl * Math.PI / 180), 2)],
      ['Vazão por metro', 'Vazão volumétrica que atravessa a saída por metro de profundidade, q = ∫ u·n ds (a simulação é 2D). Considera o perfil e o leque, sem rajadas nem turbulência. Multiplique pela profundidade real da saída para obter m³/s.', fmt(q, 3) + ' m²/s (' + fmt(q * 3600, 0) + ' m³/h por m)']
    ]);
  }
  /* Mostrador de direção: círculo com a seta da saída e o traço da saída ao fundo. Clique ou arraste para apontar. */
  function mostradorDirecao(e) {
    var NS = 'http://www.w3.org/2000/svg', T = 120, c = T / 2, R = 48;
    function n(tag, a) { var x = document.createElementNS(NS, tag); for (var k in a) x.setAttribute(k, a[k]); return x; }
    var svg = n('svg', { viewBox: '-16 0 ' + (T + 32) + ' ' + T, width: T + 32, height: T, class: 'mostrador' });
    svg.appendChild(n('circle', { cx: c, cy: c, r: R, fill: '#0c1017', stroke: '#2a3343', 'stroke-width': 1.5 }));
    for (var a = 0; a < 360; a += 45) { var ra = a * Math.PI / 180; svg.appendChild(n('line', { x1: c + (R - 5) * Math.cos(ra), y1: c - (R - 5) * Math.sin(ra), x2: c + R * Math.cos(ra), y2: c - R * Math.sin(ra), stroke: '#5b6678', 'stroke-width': 1.5 })); }
    [['0°', c + R + 7, c + 4, 'start'], ['90°', c, c - R - 4, 'middle'], ['180°', c - R - 7, c + 4, 'end'], ['-90°', c, c + R + 12, 'middle']].forEach(function (t) {
      var x = n('text', { x: t[1], y: t[2], 'text-anchor': t[3], fill: '#9aa4b2', 'font-size': 9 }); x.textContent = t[0]; svg.appendChild(x);
    });
    var traco = n('line', { stroke: '#4fe39a', 'stroke-opacity': 0.35, 'stroke-width': 5, 'stroke-linecap': 'round' });
    var perp = n('line', { stroke: '#ffffff', 'stroke-opacity': 0.35, 'stroke-width': 1.2, 'stroke-dasharray': '3 3' });
    var haste = n('line', { stroke: '#4fe39a', 'stroke-width': 3, 'stroke-linecap': 'round' });
    var cabeca = n('polygon', { fill: '#4fe39a' });
    [traco, perp, haste, cabeca].forEach(function (x) { svg.appendChild(x); });
    function atualizar() {
      var g = geometriaSaida(e), aS = (g.normal + 90) * Math.PI / 180, an = g.normal * Math.PI / 180, ar = e.ang * Math.PI / 180, L = R - 8;
      traco.setAttribute('x1', c - 26 * Math.cos(aS)); traco.setAttribute('y1', c + 26 * Math.sin(aS)); traco.setAttribute('x2', c + 26 * Math.cos(aS)); traco.setAttribute('y2', c - 26 * Math.sin(aS));
      perp.setAttribute('x1', c); perp.setAttribute('y1', c); perp.setAttribute('x2', c + L * Math.cos(an)); perp.setAttribute('y2', c - L * Math.sin(an));
      var ex = c + L * Math.cos(ar), ey = c - L * Math.sin(ar);
      haste.setAttribute('x1', c); haste.setAttribute('y1', c); haste.setAttribute('x2', ex - 6 * Math.cos(ar)); haste.setAttribute('y2', ey + 6 * Math.sin(ar));
      cabeca.setAttribute('points', [[ex + 2 * Math.cos(ar), ey - 2 * Math.sin(ar)], [ex - 10 * Math.cos(ar - 0.45), ey + 10 * Math.sin(ar - 0.45)], [ex - 10 * Math.cos(ar + 0.45), ey + 10 * Math.sin(ar + 0.45)]].map(function (q) { return q.join(','); }).join(' '));
    }
    function apontar(ev) {
      var b = svg.getBoundingClientRect(), x = (ev.clientX - b.left) / b.width * (T + 32) - 16 - c, y = (ev.clientY - b.top) / b.height * T - c;
      if (Math.hypot(x, y) < 4) return;
      var a = Math.atan2(-y, x) * 180 / Math.PI; if (ev.shiftKey) a = Math.round(a / 15) * 15;
      e.ang = Math.round(a); atualizarCamposSelecao();
    }
    svg.addEventListener('pointerdown', function (ev) { guardarHistorico(true); svg.setPointerCapture(ev.pointerId); apontar(ev); ev.preventDefault(); });
    svg.addEventListener('pointermove', function (ev) { if (svg.hasPointerCapture(ev.pointerId)) apontar(ev); });
    svg.atualizar = atualizar; atualizar();
    return svg;
  }
  function montarPainelFonte(box, e, r) {
    var kv = fatorVel(), mudouVel = function (v) { e.vel = Math.max(0, Math.min(80, v / kv)); E.ultimaVel = e.vel; r(); atualizarCamposSelecao(); };
    box.appendChild(refSel.vel = campoNum('Velocidade', e.vel * kv, 0, 80 * kv, kv === 1 ? 0.1 : 0.5, E.unidadeVel, mudouVel, { dec: 1,
      dica: 'Velocidade do ar na saída. Com perfil parabólico, é a do centro; com perfil atmosférico, a da altura de referência.\nEscala de Beaufort (OMM): brisa leve 1,6 a 3,3 m/s (6 a 11 km/h); brisa moderada 5,5 a 7,9 m/s (20 a 28 km/h); ventania 17,2 a 20,7 m/s (62 a 74 km/h).' }));

    box.appendChild(subtitulo('Direção', 'Para onde o ar sai. Não depende da inclinação do traço: a saída pode soprar inclinada.'));
    var grade = el('div', { class: 'rosa' });
    [[135, '↖'], [90, '↑'], [45, '↗'], [180, '←'], null, [0, '→'], [-135, '↙'], [-90, '↓'], [-45, '↘']].forEach(function (d) {
      if (!d) { grade.appendChild(el('span')); return; }
      grade.appendChild(el('button', { texto: d[1], 'aria-label': d[0] + '°', 'data-dica': d[0] + '°', onclick: function () { guardarHistorico(true); e.ang = d[0]; atualizarCamposSelecao(); } }));
    });
    refSel.dial = mostradorDirecao(e);
    Dica.definir(refSel.dial, 'Clique ou arraste para apontar o ar. Shift prende em múltiplos de 15°. A linha tracejada é a perpendicular à saída.');
    box.appendChild(el('div', { class: 'linha direcao' }, [refSel.dial, grade]));
    box.appendChild(refSel.descr = el('div', { class: 'descricao' }));
    box.appendChild(el('div', { class: 'linha' }, [
      el('button', { texto: 'Perpendicular', 'data-dica': 'Aponta o ar na perpendicular ao traço, do lado para onde ele já aponta.', onclick: function () { guardarHistorico(true); e.ang = Math.round(geometriaSaida(e).normal); atualizarCamposSelecao(); } }),
      el('button', { texto: 'Inverter', 'data-dica': 'Gira a direção em 180°.', onclick: function () { guardarHistorico(true); e.ang = normAng(e.ang + 180); atualizarCamposSelecao(); } })
    ]));
    box.appendChild(refSel.ang = campoNum('Ângulo', e.ang, -180, 180, 1, '°', function (v) { e.ang = v; atualizarCamposSelecao(); },
      { dec: 0, dica: 'Medido a partir da horizontal, no sentido anti-horário: 0° para a direita, 90° para cima, 180° para a esquerda e -90° para baixo.' }));

    box.appendChild(subtitulo('Tamanho e vazão'));
    box.appendChild(refSel.comp = campoNum('Comprimento', geometriaSaida(e).L, 1.5 * E.esc.dx, Math.max(E.cfg.largura, E.cfg.altura), E.esc.dx / 4, 'm', function (v) {
      var L = Math.hypot(e.x2 - e.x1, e.y2 - e.y1), mx = (e.x1 + e.x2) / 2, my = (e.y1 + e.y2) / 2, k = Math.max(1.5 * E.esc.dx, v) / L / 2;
      var ux = (e.x2 - e.x1) * k, uy = (e.y2 - e.y1) * k; e.x1 = mx - ux; e.y1 = my - uy; e.x2 = mx + ux; e.y2 = my + uy; r(); atualizarCamposSelecao();
    }, { dec: 2, dica: 'Tamanho do traço da saída no plano simulado. Em 2D, a saída é uma fenda que se estende na profundidade.' }));
    box.appendChild(refSel.info = el('div', { class: 'grandezas' }));
    box.appendChild(campoTemp(e));

    var forma = grupo('Forma do jato', (e.espalhamento || 0) > 0 || (e.perfil && e.perfil !== 'uniforme'), 'Abertura em leque e distribuição da velocidade ao longo da saída.');
    forma.appendChild(campoNum('Leque', e.espalhamento || 0, 0, 80, 1, '°', function (v) { e.espalhamento = v; atualizarCamposSelecao(); },
      { dec: 0, dica: 'Meia abertura do leque. Em 0° o jato sai reto; com valor θ, a direção varia ao longo da saída de -θ a +θ em torno da direção principal, como nas aletas de um difusor.' }));
    forma.appendChild(el('div', { class: 'campo' }, [el('label', {}, [rotulo('Perfil', 'Como a velocidade se distribui ao longo da saída.')])]));
    forma.appendChild(chips([
      ['uniforme', 'Uniforme', 'A mesma velocidade em toda a saída.'],
      ['parabolico', 'Duto', 'Perfil parabólico de duto em regime laminar: nulo nas bordas e máximo no centro. A velocidade escolhida é a do centro; a média é 2/3 dela.'],
      ['atmosferico', 'Vento', 'Vento sobre terreno aberto, pela lei de potência u(z) = U (z/z_ref)^0,15, com z medido a partir da borda de baixo e z_ref = ' + fmt(e.zref || 10, 1) + ' m. A velocidade escolhida é a da altura z_ref.']
    ], e.perfil, function (v) { guardarHistorico(true); e.perfil = v; atualizarCamposSelecao(); }));
    box.appendChild(forma);

    var var_ = grupo('Variação no tempo', (e.turb || 0) + (e.rajada || 0) + (e.giro || 0) > 0, 'Rajadas, oscilação da direção e flutuações na saída.');
    var_.appendChild(campoNum('Turbulência', (e.turb || 0) * 100, 0, 30, 1, '%', function (v) { e.turb = v / 100; r(); },
      { dec: 0, dica: 'Flutuação suave da velocidade ao longo da saída e no tempo, com amplitude proporcional a esta porcentagem. Serve para quebrar simetrias; não reproduz o espectro de uma turbulência real.' }));
    var_.appendChild(campoNum('Rajadas', (e.rajada || 0) * 100, 0, 60, 1, '%', function (v) { e.rajada = v / 100; r(); },
      { dec: 0, dica: 'Amplitude da variação periódica (senoidal) da velocidade, em porcentagem da velocidade escolhida.' }));
    var_.appendChild(campoNum('Oscilação', e.giro || 0, 0, 90, 1, '°', function (v) { e.giro = v; },
      { dec: 0, dica: 'Amplitude da oscilação periódica da direção, como uma aleta que vai e volta.' }));
    var_.appendChild(campoNum('Período', e.periodo || 4, 0.2, 30, 0.1, 's', function (v) { e.periodo = Math.max(0.05, v); },
      { dec: 1, dica: 'Duração de um ciclo das rajadas e da oscilação.' }));
    box.appendChild(var_);
    atualizarCamposSelecao();
  }
  function atualizarForca() {
    var box = refSel.forca, e = E.elementos[E.sel]; if (!box || !e) return;
    var f = E.forcasMed[E.sel], esc = E.esc;
    var rhoAr = 101325 / (287.05 * (E.cfg.T0 + 273.15));
    if (!f) { tabela(box, [['Força', '', 'sem contato com o ar']]); return; }
    var conv = rhoAr * Math.pow(esc.dx, 3) / (esc.dt * esc.dt), Uref = (E.cfg.uRefFixa ? E.cfg.uRef : esc.Umax) / esc.cv, D = Cena.alturaProjetada(e) / esc.dx;
    var cd = 2 * f[0] / (Uref * Uref * D), cl = -2 * f[1] / (Uref * Uref * D);
    var U = fmtVel(Uref * esc.cv, 2), Dm = fmt(D * esc.dx, 3) + ' m';
    tabela(box, [
      ['Força horizontal', 'Força do ar sobre o objeto por metro de profundidade, positiva para a direita. Média móvel ao longo do tempo.', fmt(f[0] * conv, 3) + ' N/m'],
      ['Força vertical', 'Força do ar sobre o objeto por metro de profundidade, positiva para cima. Média móvel ao longo do tempo.', fmt(-f[1] * conv, 3) + ' N/m'],
      ['C<sub>D</sub> (arrasto)', 'Coeficiente de arrasto, C_D = 2F_x/(ρU²D), com U a velocidade de referência e D a altura projetada do objeto (valores abaixo). É o arrasto quando o escoamento é horizontal.', fmt(cd, 3)],
      ['C<sub>L</sub> (sustentação)', 'Coeficiente de sustentação, C_L = 2F_y/(ρU²D), com F_y positiva para cima.', fmt(cl, 3)]
    ], '<span class="nota">U = ' + U + ', D = ' + Dm + '</span>');
  }

  /* Seção Desenho: encaixe na grade da régua e em objetos. */
  var PASSOS_GRADE = [[0, 'Automático'], [0.01, '1 cm'], [0.05, '5 cm'], [0.1, '10 cm'], [0.25, '25 cm'], [0.5, '50 cm'], [1, '1 m']];
  function montarPainelDesenho() {
    var box = $('propDesenho'), c = E.encaixe; box.innerHTML = '';
    box.appendChild(campoCaixa('Encaixar na grade', c.grade, function (v) { c.grade = v; gravarEncaixe(); montarPainelDesenho(); },
      'Pontos desenhados e objetos movidos caem nas marcas da grade, com x contado da borda esquerda e z da borda de baixo, como nas réguas. Segure Ctrl para desenhar livre.'));
    if (c.grade) {
      var sel = el('select', {});
      PASSOS_GRADE.forEach(function (o) { var op = el('option', { value: o[0], texto: o[1] }); if (o[0] === c.passo) op.selected = true; sel.appendChild(op); });
      sel.addEventListener('change', function () { c.passo = +sel.value; gravarEncaixe(); });
      box.appendChild(el('div', { class: 'campo' }, [el('label', {}, [rotulo('Passo', 'Distância entre as marcas da grade. Automático usa a menor divisão da régua, que fica mais fina ao aproximar a vista.'), sel])]));
    }
    box.appendChild(campoCaixa('Encaixar em objetos', c.objetos, function (v) { c.objetos = v; gravarEncaixe(); },
      'Pontos a menos de 10 pixels de uma ponta, canto, vértice, centro ou aresta de outro objeto, ou das bordas do domínio, se prendem a ele. Tem prioridade sobre a grade. Segure Ctrl para desenhar livre.'));
  }
  function definirUnidadeVel(u) {
    E.unidadeVel = u;
    try { localStorage.setItem('simuladorAr.unidadeVel', u); } catch (err) { /* sem armazenamento local */ }
    montarPainel(); montarPainelVisual(); montarPainelFluido();
  }
  function montarPainelVisual() {
    var box = $('propVisual'); box.innerHTML = '';
    var opc = [
      ['velocidade', 'Velocidade', 'Módulo da velocidade do ar, |u|.'],
      ['pressao', 'Pressão', 'Pressão relativa p − p₀, em relação à pressão de referência do ar. Valores negativos indicam sucção.'],
      ['vorticidade', 'Vorticidade', 'Rotação local do ar, ω = ∂v/∂x − ∂u/∂y, igual ao dobro da velocidade angular de rotação. Positiva no sentido anti-horário.']];
    if (E.cfg.termico) opc.push(['temperatura', 'Temperatura', 'Temperatura do ar. A escala vai da menor à maior temperatura imposta.']);
    box.appendChild(chips(opc, E.campo, function (v) { E.campo = v; E.faixaOk = false; E.escalaFixa = false; montarPainelVisual(); }));
    if (E.campo === 'velocidade') {
      box.appendChild(el('div', { class: 'linha' }, [rotulo('Cores', 'Paleta usada no mapa de velocidade.'), chips([
        ['plasma', 'Plasma', 'Paleta perceptualmente uniforme: o brilho cresce sempre com o valor, e a leitura se mantém em tons de cinza e para a maioria das pessoas com daltonismo.'],
        ['turbo', 'Arco-íris', 'Paleta Turbo, um arco-íris aprimorado: mais contraste entre faixas, mas o brilho não cresce sempre com o valor, o que pode sugerir fronteiras que não existem.']
      ], E.cfg.paleta || 'plasma', function (v) { E.cfg.paleta = v; })]));
    }
    box.appendChild(el('div', { class: 'linha' }, [rotulo('Unidade', 'Unidade em que as velocidades aparecem: legenda, rótulos na tela, painel e sonda. 1 m/s = 3,6 km/h. O cálculo e os arquivos salvos (cena e CSV) usam sempre m/s.'), chips([
      ['m/s', 'm/s', 'Metros por segundo, a unidade do SI.'], ['km/h', 'km/h', 'Quilômetros por hora, como no velocímetro de um carro.']
    ], E.unidadeVel, definirUnidadeVel)]));
    if (fundoPlanta()) box.appendChild(campoNum('Opacidade sobre a planta', E.alfaMapa * 100, 10, 100, 1, '%', function (v) { E.alfaMapa = v / 100; }, { dec: 0, semNumero: true }));
    function cb(rot, chave, dica, depois) {
      return campoCaixa(rot, E[chave], function (v) { E[chave] = v; if (depois) depois(); }, dica);
    }
    box.appendChild(cb('Partículas', 'particulas', 'Pontos levados pelo ar, com rastro. Mostram as trajetórias, o caminho que o ar percorre.', function () { rctx.clearRect(0, 0, rastro.width, rastro.height); }));
    box.appendChild(cb('Linhas de corrente', 'linhas', 'Curvas tangentes à velocidade no instante atual. Só coincidem com as trajetórias quando o escoamento não muda no tempo.', function () { E.linhasCache = null; }));
    box.appendChild(cb('Vetores', 'vetores', 'Setas com a direção e a intensidade da velocidade em pontos de uma grade.'));
    box.appendChild(cb('Células da grade', 'verCelulas', 'Mostra as células como o cálculo as vê: claras são sólido, verdes são saída de ar e laranja, abertura. Em azul, a forma desenhada (nos traços, a faixa com a espessura usada). Detalhes menores que uma célula não existem para o cálculo.', atualizarAvisoResolucao));
    box.appendChild(cb('Média no tempo', 'media', 'Mostra a média dos campos a partir do momento em que é ligada, em vez do instante atual. Útil quando o escoamento oscila.', function () { zerarMedia(); E.faixaOk = false; }));
    box.appendChild(cb('Travar escala', 'escalaFixa', 'Mantém os limites da barra de cores, em vez de ajustá-los ao campo atual. Útil para comparar instantes ou cenas.', function () { E.faixaFixa = E.faixa.slice(); montarPainelVisual(); }));
    if (E.escalaFixa) { // limites na unidade da legenda (km/h ou m/s, no mapa de velocidade)
      var kf = E.campo === 'velocidade' ? fatorVel() : 1;
      var a = el('input', { type: 'number', value: +(E.faixaFixa[0] * kf).toPrecision(4), step: 'any' }), b = el('input', { type: 'number', value: +(E.faixaFixa[1] * kf).toPrecision(4), step: 'any' });
      a.addEventListener('change', function () { E.faixaFixa[0] = parseFloat(a.value) / kf; }); b.addEventListener('change', function () { E.faixaFixa[1] = parseFloat(b.value) / kf; });
      box.appendChild(el('div', { class: 'linha' }, [el('span', { texto: 'mín.' }), a, el('span', { texto: 'máx.' }), b]));
    }
    box.appendChild(el('div', { class: 'linha', style: 'margin:8px 0 2px' }, [
      el('button', { texto: 'Guardar para comparar', 'data-dica': 'Guarda uma imagem da tela e os coeficientes de força, para pôr lado a lado com outras situações.', onclick: guardarComparacao }),
      el('button', { texto: 'Ver comparação', onclick: verComparacao })]));
  }

  /* Ar do ambiente: temperatura inicial do ar (que é também a referência T0 da aproximação de Boussinesq
   * e a temperatura das saídas de ar e superfícies sem temperatura própria) e propriedades do ar nessa temperatura. */
  function propriedadesSaoDoAr(c, T) {
    var ar = Cena.propriedadesAr(T);
    return Math.abs(c.nu / ar.nu - 1) < 0.03 && Math.abs(c.alfa / ar.alfa - 1) < 0.03;
  }
  function usarPropriedadesAr() { var ar = Cena.propriedadesAr(E.cfg.T0); E.cfg.nu = ar.nu; E.cfg.alfa = ar.alfa; }
  function definirTemperaturaAmbiente(v) {
    var c = E.cfg, acompanha = propriedadesSaoDoAr(c, c.T0);
    c.T0 = v; c.Tinicial = v;
    if (acompanha) usarPropriedadesAr();
    reconstruir(true); E.sondaHist = {}; E.faixaOk = false;
  }
  /* Terceira dimensão (LEIAME, seção 1.2) e envoltória com massa térmica (seção 1.3). */
  function grupoTerceiraDimensao() {
    var c = E.cfg, planta = c.vista === 'planta';
    var g = grupo('Terceira dimensão', !!c.vista, 'O mundo simulado é 3D; a tela mostra um plano. Na planta (vista de cima) e no corte (vista de lado), a simulação é a média do ar ao longo da direção que não aparece, com a extensão real dessa direção.');
    var mudar = function (f, reiniciar) { return function (v) { f(v); reconstruir(reiniciar); montarPainel(); }; };
    g.appendChild(chips([['', '2D ideal', 'Sem terceira dimensão: tudo se estende sem fim para fora do plano. Use para casos de referência, como o cilindro em canal.'],
      ['planta', 'Planta', 'Vista de cima. A espessura é o pé-direito; janelas têm peitoril e altura; objetos baixos deixam o ar passar por cima. A gravidade fica perpendicular ao plano e entra pelo efeito chaminé nas aberturas.'],
      ['corte', 'Corte', 'Vista de lado. A espessura é a profundidade do cômodo; a gravidade age no plano.']], c.vista || '', function (v) {
      guardarHistorico(true); c.vista = v || null;
      if (v === 'planta') c.gravidade = false;
      if (v && !(c.espessura > 0)) c.espessura = v === 'planta' ? 2.7 : 3;
      reconstruir(); montarPainelAmbiente(); montarPainel();
    }));
    if (c.vista) g.appendChild(campoNum(planta ? 'Pé-direito' : 'Profundidade', c.espessura, 0.3, 20, 0.05, 'm', mudar(function (v) { c.espessura = Math.max(0.1, v); }),
      { dec: 2, dica: planta ? 'Altura do piso ao teto.' : 'Profundidade do cômodo, perpendicular ao corte.' }));
    g.appendChild(campoNum('Temperatura de fora', numOu(c.Texterna, c.T0), -20, 50, 0.5, '°C', mudar(function (v) { c.Texterna = v; }),
      { dec: 1, dica: 'Ar que entra pelas aberturas sem temperatura própria e lado de fora das paredes externas.' }));
    g.appendChild(campoNum('Vento', numOu(c.vento, 0), 0, 30, 0.1, 'm/s', mudar(function (v) { c.vento = Math.max(0, v); }),
      { dec: 1, dica: 'Velocidade do vento de referência. Cada abertura recebe a pressão p = C_p ρU²/2 com o seu coeficiente C_p (Lado de fora, na seleção).' }));
    if (!c.vista) return g;
    var env = grupo('Superfícies com massa', false, 'Lajes e paredes que guardam calor e trocam calor com o ar por convecção (ISO 6946, anexo C). Cada uma é uma parede 1D com 6 nós na espessura.');
    env.appendChild(campoNum('Temperatura inicial', numOu(c.Tsuperficies, numOu(c.Tinicial, c.T0)), -20, 60, 0.5, '°C', mudar(function (v) { c.Tsuperficies = v; }, true),
      { dec: 1, dica: 'Temperatura em que as superfícies começam. Mudar reinicia a simulação.' }));
    var faces = c.faces || (c.faces = [null, null]);
    [planta ? 'Piso' : 'Face da frente', planta ? 'Teto' : 'Face de trás'].forEach(function (nome, i) {
      var f = faces[i] || {};
      env.appendChild(campoLista(nome, opcoesMaterial('Sem massa (isolado)'), f.material || '', function (v) {
        faces[i] = v ? { material: v, esp: f.esp || (v === 'concreto' ? 0.1 : 0.15), externa: f.externa == null ? null : f.externa } : null; reconstruir(); montarPainelAmbiente();
      }, i === 0 && planta ? 'Material da laje do piso. O lado de baixo é considerado isolado (outro pavimento à mesma temperatura).' : 'Material da superfície fora do plano.'));
      if (f.material) env.appendChild(campoNum('Espessura', f.esp, 0.01, 0.5, 0.01, 'm', mudar(function (v) { f.esp = Math.max(0.01, v); }), { dec: 2 }));
    });
    var pb = c.paredesBorda || {};
    env.appendChild(campoLista('Paredes das bordas', opcoesMaterial('Sem massa (isoladas)'), pb.material || '', function (v) {
      c.paredesBorda = v ? { material: v, esp: pb.esp || 0.15 } : null; reconstruir(); montarPainelAmbiente();
    }, 'As bordas fechadas do domínio são paredes externas: guardam calor e trocam com o ar de fora (temperatura de fora, R_se = 0,04 m² K/W).'));
    if (pb.material) env.appendChild(campoNum('Espessura', pb.esp, 0.03, 0.6, 0.01, 'm', mudar(function (v) { pb.esp = Math.max(0.01, v); }), { dec: 2 }));
    g.appendChild(env);
    return g;
  }
  function montarPainelAmbiente() {
    var box = $('propAmbiente'), c = E.cfg; box.innerHTML = '';
    var info = el('div', { class: 'grandezas' }), aviso = el('div', {});
    function atualizarInfo() {
      var ar = Cena.propriedadesAr(c.T0);
      tabela(info, [
        ['Densidade ρ', 'Pela equação dos gases ideais, ρ = p/(RT), a 1 atm.', fmt(ar.rho, 3) + ' kg/m³'],
        ['Viscosidade ν', 'Viscosidade cinemática, ν = μ/ρ, com μ pela lei de Sutherland.', fmt(ar.nu * 1e5, 3) + '×10⁻⁵ m²/s'],
        ['Difusividade α', 'Difusividade térmica, α = k/(ρ c_p), com a condutividade k pela lei de Sutherland.', fmt(ar.alfa * 1e5, 3) + '×10⁻⁵ m²/s'],
        ['Prandtl', 'Pr = ν/α: razão entre a difusão de quantidade de movimento e a de calor. Cerca de 0,71 para o ar.', fmt(ar.Pr, 3)]]);
      aviso.innerHTML = '';
      if (!propriedadesSaoDoAr(c, c.T0)) aviso.appendChild(el('div', { class: 'nota alerta' }, [
        el('span', { texto: 'O fluido em uso (definido pelo cenário ou em Avançado) não é o ar a ' + fmt(c.T0, 1) + ' °C. ' }),
        el('button', { texto: 'Usar o ar a ' + fmt(c.T0, 1) + ' °C', onclick: function () { guardarHistorico(true); usarPropriedadesAr(); reconstruir(); montarPainelFluido(); } })]));
    }
    box.appendChild(campoNum('Temperatura do ar', c.T0, -20, 50, 0.5, '°C', function (v) {
      definirTemperaturaAmbiente(v); atualizarInfo(); montarPainelFluido(true);
    }, { dec: 1, dica: c.termico
      ? 'Temperatura em que todo o ar começa; mudar reinicia o escoamento. É também a referência T₀ do empuxo e a temperatura das saídas de ar e superfícies sem temperatura própria. Exemplo: sala a 30 °C com o ar-condicionado soprando a 17 °C.'
      : 'Com a temperatura desligada, este valor só define a densidade e a viscosidade do ar. Mudar reinicia o escoamento.' }));
    box.appendChild(aviso);
    box.appendChild(campoCaixa('Simular temperatura', c.termico, function (v) { guardarHistorico(true); c.termico = v; reconstruir(); montarPainelFluido(); montarPainelVisual(); },
      'Calcula também o transporte de calor pelo ar (advecção e difusão). Desligado, o ar fica com temperatura uniforme e o cálculo é mais leve.'));
    if (c.termico) box.appendChild(campoCaixa('Gravidade e empuxo', c.gravidade, function (v) { guardarHistorico(true); c.gravidade = v; reconstruir(); },
      'Ar mais quente fica menos denso e sobe (aproximação de Boussinesq). Use em cortes verticais; desligue em vista de cima, em que a gravidade é perpendicular ao plano.'));
    box.appendChild(grupoTerceiraDimensao());
    var props = grupo('Propriedades do ar', false, 'Ar seco a 1 atm na temperatura escolhida. Densidade pelos gases ideais; viscosidade e condutividade pela lei de Sutherland, com as constantes de White (2006).');
    props.appendChild(info); box.appendChild(props); atualizarInfo();
  }

  function montarPainelFluido(semAmbiente) {
    montarPainelDominio();
    if (!semAmbiente) montarPainelAmbiente();
    var box = $('propFluido'), c = E.cfg; box.innerHTML = '';
    function aplicar(f, reiniciar) { return function (v) { f(v); reconstruir(reiniciar); montarPainelVisual(); }; }
    box.appendChild(subtitulo('Fluido'));
    box.appendChild(campoNum('Viscosidade ν', c.nu, 1e-6, 1e-1, 'any', 'm²/s', aplicar(function (v) { c.nu = Math.max(1e-7, v); }),
      { dec: 7, semBarra: true, dica: 'Viscosidade cinemática do fluido. Ar a 20 °C: 1,51×10⁻⁵ m²/s.' }));
    box.appendChild(campoNum('Reynolds', E.esc.Umax * c.Lc / c.nu, 1, 1e7, 'any', '', aplicar(function (v) { c.nu = (c.uRefFixa ? c.uRef : E.esc.Umax) * c.Lc / Math.max(1e-9, v); montarPainelFluido(); }),
      { dec: 0, semBarra: true, dica: 'Re = UL/ν, razão entre as forças de inércia e as viscosas. Mudar este valor ajusta ν, mantendo U e L.' }));
    if (c.termico) box.appendChild(campoNum('Difusividade α', c.alfa, 1e-6, 1e-1, 'any', 'm²/s', aplicar(function (v) { c.alfa = Math.max(1e-7, v); montarPainelAmbiente(); }),
      { dec: 7, semBarra: true, dica: 'Difusividade térmica do fluido. Ar a 20 °C: 2,12×10⁻⁵ m²/s.' }));
    box.appendChild(el('div', { class: 'linha' }, [el('button', { texto: 'Usar o ar a ' + fmt(c.T0, 1) + ' °C',
      'data-dica': 'Volta ν e α aos valores do ar seco na temperatura do ambiente.',
      onclick: function () { guardarHistorico(true); usarPropriedadesAr(); reconstruir(); montarPainelFluido(); } })]));

    box.appendChild(subtitulo('Escalas de referência', 'Usadas no Reynolds, no Richardson, no Strouhal e nos coeficientes de força.'));
    box.appendChild(campoNum('Comprimento L', c.Lc, 0.001, 100, 'any', 'm', function (v) { c.Lc = Math.max(1e-4, v); },
      { dec: 3, semBarra: true, dica: 'Comprimento característico, como o diâmetro de um obstáculo ou a largura de uma saída de ar. Também é o comprimento do C_D total.' }));
    box.appendChild(campoCaixa('Fixar U', c.uRefFixa, function (v) { c.uRefFixa = v; montarPainelFluido(); },
      'Desligado, a velocidade de referência U é a maior entre as saídas de ar. Ligado, usa o valor escolhido.'));
    if (c.uRefFixa) box.appendChild(campoNum('U de referência', c.uRef * fatorVel(), 0.01, 100, 'any', E.unidadeVel, function (v) { c.uRef = Math.max(1e-3, v / fatorVel()); }, { dec: 2, semBarra: true }));

    box.appendChild(subtitulo('Modelo numérico'));
    box.appendChild(campoCaixa('Turbulência (LES)', c.les, function (v) { guardarHistorico(true); c.les = v; reconstruir(); },
      'Modelo de Smagorinsky (1963): acrescenta a viscosidade turbulenta ν_t = (C_s Δ)²|S| para representar os turbilhões menores que uma célula. Em Reynolds altos, evita que a simulação fique instável.'));
    box.appendChild(campoNum('Constante C_s', c.cs || 0.18, 0.05, 0.3, 0.01, '', function (v) { c.cs = v; exec.mudarParametros({ cs: v }); },
      { dec: 2, semNumero: true, dica: 'Constante do modelo de Smagorinsky. O padrão é 0,18; valores maiores amortecem mais os turbilhões pequenos.' }));
    box.appendChild(campoCaixa('Contornos curvos', c.contornoCurvo !== false, function (v) { guardarHistorico(true); c.contornoCurvo = v; reconstruir(); },
      'Usa a posição real da superfície dentro de cada célula (Bouzidi, Firdaouss e Lallemand, 2001), em vez de transformar contornos curvos e inclinados em degraus. Mais preciso; desligue só para comparar.'));
  }

  // ---------------- domínio e escala ----------------
  function mostrarCursor(w) {
    var c = E.cfg, dentro = w[0] >= 0 && w[1] >= 0 && w[0] <= c.largura && w[1] <= c.altura;
    $('coords').textContent = 'Domínio ' + fmt(c.largura, 2) + ' × ' + fmt(c.altura, 2) + ' m' +
      (dentro ? '   ·   x = ' + fmt(w[0], 2) + ' m, z = ' + fmt(c.altura - w[1], 2) + ' m' : '');
  }
  function montarPainelDominio() {
    var box = $('propDominio'), c = E.cfg; box.innerHTML = '';
    var iL = el('input', { type: 'number', min: 0.05, max: 1000, step: 'any', value: +c.largura.toPrecision(6) });
    var iH = el('input', { type: 'number', min: 0.05, max: 1000, step: 'any', value: +c.altura.toPrecision(6) });
    var escalar = E.modoTamanho === 'escalar';
    iH.disabled = escalar;
    function aplicar() {
      var L = parseFloat(String(iL.value).replace(',', '.')), H = parseFloat(String(iH.value).replace(',', '.'));
      if (!(L > 0) || !(H > 0)) { montarPainelDominio(); return; }
      L = Math.max(0.05, Math.min(1000, L)); H = Math.max(0.05, Math.min(1000, H));
      if (Math.abs(L - c.largura) < 1e-9 && (escalar || Math.abs(H - c.altura) < 1e-9)) return;
      guardarHistorico(true);
      var fora = Dominio.redimensionar(c, E.elementos, L, H, E.modoTamanho);
      E.sondaHist = {}; reconstruir(true); montarPainel(); montarPainelFluido(); montarPainelVisual();
      if (fora) avisar(fora + (fora > 1 ? ' elementos ficaram' : ' elemento ficou') + ' fora do domínio. Use Desfazer (Ctrl+Z) para voltar.', true);
    }
    iL.addEventListener('change', aplicar); iH.addEventListener('change', aplicar);
    if (escalar) iL.addEventListener('input', function () { var L = parseFloat(iL.value); if (L > 0) iH.value = +(c.altura * L / c.largura).toPrecision(6); });
    box.appendChild(el('div', { class: 'campo' }, [el('label', {}, [rotulo('Largura (x)', 'Mudar o tamanho reinicia o ar.'), el('span', { class: 'valor' }, [iL, el('span', { class: 'unid', texto: 'm' })])])]));
    box.appendChild(el('div', { class: 'campo' }, [el('label', {}, [rotulo('Altura (z)', escalar ? 'Segue a proporção da largura.' : 'A altura z é medida a partir da borda de baixo.'), el('span', { class: 'valor' }, [iH, el('span', { class: 'unid', texto: 'm' })])])]));
    box.appendChild(el('div', { class: 'linha' }, [rotulo('Ao mudar', 'O que acontece com os objetos quando a largura ou a altura mudam.'), chips([
      ['manter', 'Manter objetos', 'Os objetos mantêm o tamanho e ficam presos ao chão e à parede da esquerda. Saídas de ar e aberturas na borda direita ou no teto acompanham essa borda; as que vão de uma borda à outra são esticadas.'],
      ['escalar', 'Escalar tudo', 'A cena inteira cresce ou diminui na mesma proporção. Velocidades e fluido não mudam, então o Reynolds (Re = UL/ν) muda junto com o tamanho: a cena fica geometricamente, mas não dinamicamente, semelhante.']
    ], E.modoTamanho, function (v) { E.modoTamanho = v; montarPainelDominio(); })]));
    var res = el('select', {}), opcoes = [160, 240, 320, 400, 480, 600];
    if (opcoes.indexOf(c.nx) < 0) opcoes.push(c.nx);
    opcoes.sort(function (a, b) { return a - b; }).forEach(function (n) { var o = el('option', { value: n, texto: n + ' células' }); if (n === c.nx) o.selected = true; res.appendChild(o); });
    res.addEventListener('change', function () { guardarHistorico(true); c.nx = +res.value; reconstruir(true); montarPainel(); montarPainelDominio(); });
    box.appendChild(el('div', { class: 'campo' }, [el('label', {}, [rotulo('Resolução', 'Número de células na largura. Mais células resolvem detalhes menores, mas o custo de cada segundo simulado cresce com cerca do cubo desse número (mais células e passos de tempo menores). Mudar reinicia o ar.'), res])]));
    var esc = E.esc;
    box.appendChild(el('div', { class: 'nota' }, [rotulo('Grade ' + esc.nx + ' × ' + esc.ny + ', célula de ' + (esc.dx < 0.1 ? fmt(esc.dx * 1000, 1) + ' mm' : fmt(esc.dx, 3) + ' m'),
      'Δx, o lado de uma célula. Detalhes menores que cerca de 2Δx não são resolvidos.')]));
    function cb(rot, chave, dica) { return campoCaixa(rot, E[chave], function (v) { E[chave] = v; }, dica); }
    box.appendChild(cb('Régua', 'regua', 'Distâncias em metros nas bordas de cima e da esquerda.'));
    box.appendChild(cb('Linhas de referência', 'gradeRef', 'Linhas de grade sobre o domínio, alinhadas com a régua.'));
    mostrarCursor([-1, -1]);
  }

  var DICA_GRANDEZA = {
    'Ar (média)': 'Temperatura média do ar em todo o domínio.',
    'Paredes (média)': 'Temperatura média das paredes com material, que conduzem calor por dentro.',
    'Piso (superfície)': 'Temperatura média da superfície do piso, que troca calor com o ar e guarda calor na laje.',
    'Teto (superfície)': 'Temperatura média da superfície do teto.',
    'Face da frente (superfície)': 'Temperatura média da parede da frente, fora do plano do corte.',
    'Face de trás (superfície)': 'Temperatura média da parede de trás, fora do plano do corte.',
    'Borda esquerda (superfície)': 'Temperatura média da face interna da parede na borda esquerda do domínio.',
    'Borda direita (superfície)': 'Temperatura média da face interna da parede na borda direita do domínio.',
    'Borda de cima (superfície)': 'Temperatura média da face interna da parede na borda de cima do domínio.',
    'Borda de baixo (superfície)': 'Temperatura média da face interna da parede na borda de baixo do domínio.',
    'Detalhes abaixo da resolução': 'Objetos e frestas que a grade não representa: objetos com menos de 3 células ou que sumiram ou se partiram, frestas com menos de 3 células de largura ou fechadas pela grade e pontos em que o ar atravessa um sólido pela diagonal. O aviso na tela diz quais são.',
    'Tempo simulado': 'Tempo físico decorrido na simulação.',
    'Passos por segundo': 'Passos de tempo calculados por segundo real.',
    'Capacidade do cálculo': 'Quantos segundos simulados o computador consegue calcular por segundo real, sem esperar pela meta de velocidade.',
    'Cálculo': 'Em segundo plano (Web Worker), a interface continua respondendo enquanto o cálculo roda. Aberto direto do arquivo, sem servidor, o navegador não permite isso e o cálculo roda na linha da interface.',
    'Grade': 'Número de células na largura e na altura.',
    'Δx': 'Lado de uma célula da grade.',
    'Δt': 'Passo de tempo físico. É escolhido para que a maior velocidade das saídas de ar fique em cerca de 0,08 em unidades de rede (Mach de rede perto de 0,14) e diminui sozinho se o ar acelerar muito.',
    'U de referência': 'Velocidade usada no Reynolds e nos coeficientes: a maior entre as saídas de ar, ou a fixada em Avançado.',
    'L característico': 'Comprimento usado no Reynolds, no Richardson e no C_D total (Avançado).',
    'Reynolds do fluido': 'Re = UL/ν com a viscosidade do fluido escolhido.',
    'Reynolds simulado': 'Re com a viscosidade efetiva do cálculo. Fica menor que o do fluido quando a grade não alcança a viscosidade pedida; o resultado corresponde a este valor.',
    'τ (relaxação)': 'Tempo de relaxação do método de Lattice Boltzmann, τ = 3ν_rede + 1/2. O cálculo exige τ acima de um mínimo (0,51 por padrão) para ficar estável.',
    'ν efetiva': 'Viscosidade usada de fato no cálculo. Maior que a do fluido quando τ chega ao mínimo.',
    'Mach de rede (máx.)': 'Maior velocidade em unidades de rede dividida pela velocidade do som da rede (1/√3). Acima de 0,3, os erros de compressibilidade artificial deixam de ser desprezíveis.',
    'Células com velocidade limitada': 'Células em que o núcleo cortou a velocidade para manter a estabilidade (marcadas em verde). Nelas o resultado deixa de ser solução de Navier-Stokes.',
    'Prandtl ν/α': 'Razão entre a difusão de quantidade de movimento e a de calor.',
    'β·máx|T − T₀| (Boussinesq)': 'Maior variação relativa de densidade, com β = 1/T₀. Acima de 0,1 a aproximação de Boussinesq perde precisão (Gray e Giorgini, 1976).',
    'Richardson gβΔT·L/U²': 'Importância do empuxo frente à inércia. Ri muito menor que 1: domina a convecção forçada (ventilação). Muito maior que 1: domina a convecção natural.',
    'C_D total (obstáculos)': 'Coeficiente de arrasto de todos os obstáculos somados, com o L característico.',
    'C_L total': 'Coeficiente de sustentação de todos os obstáculos somados, com o L característico.'
  };

  function atualizarGrandezas() {
    var esc = E.esc, c = E.cfg, sol = E.sol, box = $('grandezas');
    var Uref = c.uRefFixa ? c.uRef : esc.Umax, Re = Uref * c.Lc / c.nu, ReS = Uref * c.Lc / esc.nuEf;
    var umaxR = 0; for (var i = 0; i < sol.N; i += 3) { var m = sol.ux[i] * sol.ux[i] + sol.uy[i] * sol.uy[i]; if (m > umaxR) umaxR = m; } umaxR = Math.sqrt(umaxR);
    var Ma = umaxR * Math.sqrt(3);
    var linhas = [
      ['Tempo simulado', fmt(E.tempo, 3) + ' s'], ['Passos por segundo', fmt(E.passosPorSeg, 0)], ['Capacidade do cálculo', capacidade() > 0 ? Cronometro.formatarRazao(capacidade()) : '–'], ['Cálculo', exec.emSegundoPlano ? 'em segundo plano (Web Worker)' : 'na linha da interface'],
      ['Grade', esc.nx + ' × ' + esc.ny + ' células'], ['Δx', fmt(esc.dx * 1000, 2) + ' mm'], ['Δt', fmt(esc.dt * 1000, 4) + ' ms'],
      ['U de referência', fmtVel(Uref, 2)], ['L característico', fmt(c.Lc, 3) + ' m'],
      ['Reynolds do fluido', fmt(Re, 0)],
      [esc.limitado ? 'Reynolds simulado' : 'Reynolds simulado', fmt(ReS, 0), esc.limitado],
      ['τ (relaxação)', fmt(esc.tau, 4)], ['ν efetiva', fmt(esc.nuEf, 7) + ' m²/s', esc.limitado],
      ['Mach de rede (máx.)', fmt(Ma, 3), Ma > 0.3],
      ['Células com velocidade limitada', fmt(E.nCortadas || 0, 0), E.nCortadas > 0],
      ['Detalhes abaixo da resolução', E.resolucao && E.resolucao.sol === sol ? fmt(E.resolucao.total, 0) : '–', !!(E.resolucao && E.resolucao.sol === sol && E.resolucao.total > 0)]
    ];
    if (c.termico) {
      var Tmax = c.T0, Tmin = c.T0; E.elementos.forEach(function (e) { if (e.temp != null) { Tmax = Math.max(Tmax, e.temp); Tmin = Math.min(Tmin, e.temp); } });
      var dT = Tmax - Tmin, beta = 1 / (c.T0 + 273.15);
      linhas.push(['Prandtl ν/α', fmt(c.nu / c.alfa, 2)]);
      var bdT = beta * Math.max(Tmax - c.T0, c.T0 - Tmin); // maior variação relativa de densidade em torno de T0
      if (c.gravidade) linhas.push(['β·máx|T − T₀| (Boussinesq)', fmt(bdT, 3), bdT > 0.1]);
      if (c.gravidade) linhas.push(['Richardson gβΔT·L/U²', fmt(9.81 * beta * dT * c.Lc / (Uref * Uref), 3)]);
    }
    var tm = E.termica;
    if (tm) {
      if (tm.ar != null) linhas.push(['Ar (média)', fmt(tm.ar, 2) + ' °C']);
      if (tm.paredes != null) linhas.push(['Paredes (média)', fmt(tm.paredes, 2) + ' °C']);
      var planta = c.vista === 'planta', nomesSup = [planta ? 'Piso (superfície)' : 'Face da frente (superfície)', planta ? 'Teto (superfície)' : 'Face de trás (superfície)', 'Borda esquerda (superfície)', 'Borda direita (superfície)', 'Borda de cima (superfície)', 'Borda de baixo (superfície)'];
      for (var gk in tm.superficies) linhas.push([nomesSup[gk], fmt(tm.superficies[gk], 2) + ' °C']);
    }
    var ct = coefTotais();
    if (ct) { linhas.push(['C_D total (obstáculos)', fmt(ct.cd, 3)]); linhas.push(['C_L total', fmt(ct.cl, 3)]); }
    var alertas = linhas.filter(function (l) { return l[2]; }).length;
    tabela(box, linhas.map(function (l) { return [l[0], DICA_GRANDEZA[l[0]], l[1], l[2]]; }), '' +
      (esc.limitado ? '<span class="nota alerta" style="grid-column:1/3">A resolução não alcança a viscosidade pedida: a simulação usa ν efetiva maior (τ mínimo ' + (E.cfg.tauMin || Cena.TAU_MIN) + '). Os resultados correspondem ao Reynolds simulado. Para chegar mais perto, aumente a resolução ou reduza o domínio.</span>' : '') +
      (E.nCortadas > 0 ? '<span class="nota alerta" style="grid-column:1/3">O cálculo limitou a velocidade em algumas células (Mach de rede acima de ' + fmt(Math.sqrt(3 * LBM.U2_MAX), 1) + '). Nelas a colisão não conserva quantidade de movimento e o resultado deixa de ser solução de Navier-Stokes.</span>' : '') +
      (c.termico && c.gravidade && bdT > 0.1 ? '<span class="nota alerta" style="grid-column:1/3">Há superfícies ou saídas de ar a mais de cerca de 30 K da temperatura ambiente. A aproximação de Boussinesq perde precisão, e o empuxo junto a elas é aproximado.</span>' : '') +
      (Ma > 0.3 ? '<span class="nota alerta" style="grid-column:1/3">Mach de rede alto: efeitos de compressibilidade artificiais. Reduza a velocidade ou aumente a resolução.</span>' : ''));
    var resumo = $('resumoGrandezas');
    var tr = alertas ? 'Grandezas (' + alertas + (alertas > 1 ? ' alertas)' : ' alerta)') : 'Grandezas';
    if (resumo.textContent !== tr) { resumo.textContent = tr; resumo.classList.toggle('alerta', alertas > 0); }
    atualizarForca();
    atualizarTermicaSel();
  }

  var sondaSel = null;
  function montarSonda() {
    var box = $('propSonda'); box.innerHTML = '';
    var ids = []; E.elementos.forEach(function (e, id) { if (e.tipo === 'sonda') ids.push(id); });
    $('secSonda').hidden = !ids.length;
    if (!ids.length) { sondaSel = null; return; }
    if (ids.indexOf(E.sel) >= 0) sondaSel = E.sel; else if (ids.indexOf(sondaSel) < 0) sondaSel = ids[ids.length - 1];
    var e = E.elementos[sondaSel];
    var gs = [['mod', '|u|', 'Módulo da velocidade.'], ['u', 'u', 'Componente horizontal da velocidade, positiva para a direita.'], ['v', 'v', 'Componente vertical da velocidade, positiva para cima.'], ['p', 'p', 'Pressão relativa p − p₀.'], ['T', 'T', 'Temperatura.']];
    if (!E.cfg.termico) gs.pop();
    box.appendChild(chips(gs, e.grandeza || 'mod', function (v) { e.grandeza = v; }));
    box.appendChild(refSel.sondaTxt = el('div', { class: 'grandezas' }));
  }
  function desenharGrafico() {
    var cv = $('grafico'), g = cv.getContext('2d'), W = cv.width, H = cv.height;
    g.fillStyle = '#0c1017'; g.fillRect(0, 0, W, H);
    if (sondaSel == null || !E.elementos[sondaSel]) return;
    var e = E.elementos[sondaSel], h = E.sondaHist[sondaSel], ch = e.grandeza || 'mod';
    if (!h || h.length < 2) return;
    var lo = Infinity, hi = -Infinity; h.forEach(function (p) { lo = Math.min(lo, p[1][ch]); hi = Math.max(hi, p[1][ch]); });
    if (hi - lo < 1e-9) { hi += 1e-3; lo -= 1e-3; }
    var t0 = h[0][0], t1 = h[h.length - 1][0];
    g.strokeStyle = '#2a3343'; g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
    g.strokeStyle = '#ffe08a'; g.lineWidth = 1.5; g.beginPath();
    h.forEach(function (p, i) { var x = (p[0] - t0) / (t1 - t0 || 1) * (W - 8) + 4, y = H - 14 - (p[1][ch] - lo) / (hi - lo) * (H - 28); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.stroke();
    var un = { mod: E.unidadeVel, u: E.unidadeVel, v: E.unidadeVel, p: 'Pa', T: '°C' }[ch], kq = /^(mod|u|v)$/.test(ch) ? fatorVel() : 1;
    g.fillStyle = '#9aa4b2'; g.font = '11px sans-serif'; g.fillText(fmt(hi * kq, 3) + ' ' + un, 4, 11); g.fillText(fmt(lo * kq, 3) + ' ' + un, 4, H - 3); g.fillText(fmt(t1 - t0, 2) + ' s', W - 50, H - 3);
    if (refSel.sondaTxt) {
      var f = frequencia(h, ch === 'mod' ? 'v' : ch), Uref = E.cfg.uRefFixa ? E.cfg.uRef : E.esc.Umax, ult = h[h.length - 1][1];
      tabela(refSel.sondaTxt, [
        ['Valor atual', '', fmt(ult[ch] * kq, 3) + ' ' + un],
        ['Frequência dominante', 'Frequência de oscilação do sinal, estimada pelos cruzamentos do valor médio no trecho do gráfico.', f ? fmt(f, 3) + ' Hz' : '–'],
        ['Strouhal f·L/U', 'St = fL/U, com L e U as escalas de referência (Avançado). Na esteira de um cilindro, St fica perto de 0,2 numa ampla faixa de Reynolds (Williamson, 1996).', f ? fmt(f * E.cfg.Lc / Uref, 3) : '–']
      ]);
    }
  }

  // ---------------- comparação lado a lado ----------------
  function guardarComparacao() {
    var c = coefTotais(), sel = $('selCenario'), nome = E.elementos.some(function (e) { return e.tipo === 'mascara' || e.tipo === 'vetorial'; }) ? 'Planta importada' : sel.options[sel.selectedIndex].text;
    var url = tela.toDataURL('image/png');
    E.comparacoes.push({ img: url, nome: nome, cd: c ? c.cd : null, cl: c ? c.cl : null, t: E.tempo, media: E.media });
    if (E.comparacoes.length > 3) E.comparacoes.shift();
    avisar('Resultado guardado (' + E.comparacoes.length + ' de 3). Mude a cena e guarde outro para comparar.', true);
  }
  function verComparacao() {
    var m = $('comparar'), box = $('listaComparar'); box.innerHTML = '';
    if (!E.comparacoes.length) box.appendChild(el('p', { texto: 'Nenhum resultado guardado ainda. Use "Guardar para comparar" no painel Visualização.' }));
    E.comparacoes.forEach(function (c) {
      box.appendChild(el('div', { class: 'comp' }, [el('img', { src: c.img }), el('div', { class: 'nota', html: '<b>' + c.nome + '</b>' + (c.cd != null ? ' &middot; C<sub>D</sub> = ' + fmt(c.cd, 3) + ', C<sub>L</sub> = ' + fmt(c.cl, 3) : '') + ' &middot; t = ' + fmt(c.t, 2) + ' s' + (c.media ? ' (média no tempo)' : '') })]));
    });
    m.hidden = false;
  }

  // ---------------- arquivos ----------------
  function baixar(nome, conteudo, tipo) {
    Plataforma.salvar(nome, conteudo, tipo).then(function (ok) { if (ok && Plataforma.noAplicativo) avisar('Arquivo salvo.', true); })
      .catch(function (e) { avisar('Não foi possível salvar o arquivo: ' + e); });
  }
  function exportarCSV() {
    var F = fonteDados(), esc = E.esc, c = E.cfg, N = F.nx * F.ny, vel = Visual.campo('velocidade', F, esc, c), p = Visual.campo('pressao', F, esc, c), w = Visual.campo('vorticidade', F, esc, c);
    var linhas = ['# Simulador de ar (LBM D2Q9). t = ' + E.tempo.toFixed(5) + ' s' + (E.media ? ', média de ' + E.nMedia + ' quadros' : '') + '. y medido de baixo para cima. Pressão relativa a p0.',
      'x_m,y_m,u_m_s,v_m_s,velocidade_m_s,pressao_Pa,vorticidade_1_s' + (c.termico ? ',temperatura_C' : '') + ',solido'];
    for (var j = 0; j < F.ny; j++) for (var i = 0; i < F.nx; i++) {
      var k = j * F.nx + i, s = F.tipo[k] === 1;
      linhas.push([((i + 0.5) * esc.dx).toFixed(5), ((F.ny - j - 0.5) * esc.dx).toFixed(5), s ? 0 : (F.ux[k] * esc.cv).toFixed(5), s ? 0 : (-F.uy[k] * esc.cv).toFixed(5), s ? 0 : vel[k].toFixed(5), s ? 0 : p[k].toFixed(5), s ? 0 : w[k].toFixed(4)].concat(c.termico ? [(F.T[k] + c.T0).toFixed(3)] : []).concat([s ? 1 : 0]).join(','));
    }
    baixar('simulacao_ar.csv', linhas.join('\n'), 'text/csv');
  }

  // ---------------- biblioteca de objetos prontos (js/objetos.js) ----------------
  var DICA_OBJETO = 'clique na cena para pôr o objeto, em tamanho real. No corte, ele desce até apoiar no piso ou em outro objeto; na planta, aparelhos e a pessoa deitada ficam no topo do móvel embaixo deles. Esc volta para Selecionar.';
  function modeloDaFerramenta(f) { return f && f.slice(0, 7) === 'objeto:' ? Objetos.MODELOS[f.slice(7)] : null; }
  function categoriaDo(id) { for (var i = 0; i < Objetos.CATEGORIAS.length; i++) if (Objetos.CATEGORIAS[i].modelos.indexOf(id) >= 0) return Objetos.CATEGORIAS[i]; return null; }
  // vista da cena: a declarada em cfg.vista ou, sem ela, corte vertical quando há gravidade e planta quando não há
  function vistaCena() { return E.cfg.vista || (E.cfg.gravidade ? 'corte' : 'planta'); }
  function textoDim(m) { var d = m.dim; return 'base ' + fmt(Math.max(d[0], d[1]), 2) + ' × ' + fmt(Math.min(d[0], d[1]), 2) + ' m, altura ' + fmt(d[2], 2) + ' m'; }
  /* Ícone do modelo desenhado a partir das próprias peças, visto de lado (projeção no plano x-z). */
  function iconeModelo(m) {
    var u = m.icone === 'frente' ? 1 : 0, kk = 1 - u; // eixo horizontal do ícone (x: de lado; y: de frente) e o que sai da tela
    var W = 34, H = 24, d = m.dim, k = Math.min((W - 4) / d[u], (H - 4) / d[2]), ox = W / 2, oy = H - 2 - (H - 4 - d[2] * k) / 2, partes = '';
    m.pecas.forEach(function (p) {
      var ret = p.f === 'caixa' || (p.f === 'cilindro' && p.eixo !== kk), cx = ox + p.c[u] * k, cy = oy - p.c[2] * k, a = Math.max(0.5, p.r[u] * k), b = Math.max(0.5, p.r[2] * k);
      partes += ret ? '<rect x="' + (cx - a).toFixed(2) + '" y="' + (cy - b).toFixed(2) + '" width="' + (2 * a).toFixed(2) + '" height="' + (2 * b).toFixed(2) + '"/>'
        : '<ellipse cx="' + cx.toFixed(2) + '" cy="' + cy.toFixed(2) + '" rx="' + a.toFixed(2) + '" ry="' + b.toFixed(2) + '"/>';
    });
    return '<svg class="icone-modelo" viewBox="0 0 ' + W + ' ' + H + '" fill="currentColor" fill-opacity="0.55" stroke="none">' + partes + '</svg>';
  }
  /* Botão de categoria na barra da esquerda. Ao passar o mouse (ou clicar, ou Enter/seta para a direita no
   * teclado) abre ao lado um submenu com os modelos da categoria. */
  var submenus = [];
  function montarCategoria(nav, cat) {
    var b = el('button', { class: 'categoria', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
      html: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + ICONES[cat.id] + '</svg><span>' + cat.nome + '</span>' });
    b.dataset.cat = cat.id;
    var menu = el('div', { class: 'submenu', role: 'menu' }); menu.hidden = true;
    menu.appendChild(el('div', { class: 'titulo', texto: cat.nome }));
    cat.modelos.forEach(function (id) {
      var m = Objetos.MODELOS[id];
      var it = el('button', { role: 'menuitem', html: iconeModelo(m) + '<span class="nome">' + m.nome + '</span><span class="dim">' + textoDim(m) + '</span>' });
      it.dataset.f = 'objeto:' + id;
      var mostrar = function () { desc.textContent = m.descricao; };
      it.addEventListener('mouseenter', mostrar); it.addEventListener('focus', mostrar);
      it.addEventListener('click', function () { escolherFerramenta('objeto:' + id); fechar(); });
      it.addEventListener('keydown', function (ev) {
        var itens = Array.prototype.slice.call(menu.querySelectorAll('button')), i = itens.indexOf(it);
        if (ev.key === 'ArrowDown') { itens[(i + 1) % itens.length].focus(); ev.preventDefault(); }
        else if (ev.key === 'ArrowUp') { itens[(i - 1 + itens.length) % itens.length].focus(); ev.preventDefault(); }
        else if (ev.key === 'Escape' || ev.key === 'ArrowLeft') { fechar(); b.focus(); ev.preventDefault(); ev.stopPropagation(); }
      });
      menu.appendChild(it);
    });
    var desc = el('div', { class: 'descricao', 'aria-live': 'polite', texto: cat.dica });
    menu.appendChild(desc); // descrição do modelo sob o mouse, dentro do próprio submenu (uma dica solta cobriria os outros itens)
    menu.addEventListener('mouseleave', function () { desc.textContent = cat.dica; });
    document.body.appendChild(menu);
    var relogio = null;
    function abrir(foco) {
      clearTimeout(relogio); submenus.forEach(function (f) { if (f !== fechar) f(); });
      var r = b.getBoundingClientRect(); menu.hidden = false;
      menu.style.left = (r.right + 6) + 'px';
      menu.style.top = Math.max(6, Math.min(r.top - 8, window.innerHeight - menu.offsetHeight - 6)) + 'px';
      b.setAttribute('aria-expanded', 'true');
      if (foco) menu.querySelector('button').focus();
    }
    function fechar() { clearTimeout(relogio); menu.hidden = true; b.setAttribute('aria-expanded', 'false'); }
    function adiar() { clearTimeout(relogio); relogio = setTimeout(fechar, 280); } // tempo para levar o mouse do botão ao submenu
    submenus.push(fechar);
    b.addEventListener('mouseenter', function () { abrir(false); });
    b.addEventListener('mouseleave', adiar);
    menu.addEventListener('mouseenter', function () { clearTimeout(relogio); });
    menu.addEventListener('mouseleave', adiar);
    b.addEventListener('click', function (ev) { abrir(ev.detail === 0); }); // o clique também abre (o mouse já pode tê-lo aberto); pelo teclado, foca o primeiro item
    b.addEventListener('keydown', function (ev) { if (ev.key === 'ArrowRight' || ev.key === 'Enter' || ev.key === ' ') { abrir(true); ev.preventDefault(); } });
    nav.appendChild(b);
  }
  /* Posição em que o objeto fica ao ser posto em (x, y).
   * Corte: o objeto desce até apoiar no piso (borda de baixo) ou na superfície de outro sólido. Para cada coluna
   * de largura dx sob o objeto, o ponto mais baixo dele desce até a primeira célula sólida; o objeto para no
   * primeiro contato. Se o ponto clicado já está dentro de um sólido, o objeto sobe até ficar sobre ele. Outro objeto
   * pronto só conta se as faixas dos dois na profundidade se cruzam.
   * Planta: aparelhos e a pessoa deitada (modelo.sobre) ficam na altura do topo do objeto embaixo do centro. */
  function posicaoObjeto(id, x, y) {
    var vista = vistaCena(), e = Objetos.novo(id, vista, x, y, Cena.espessura3D ? Cena.espessura3D(E.cfg) : E.cfg.espessura);
    var cadeira = id === 'pessoa-sentada' ? sentarNaCadeira(e, x, y) : null;
    if (cadeira && vista !== 'planta') { e.cy = cadeira.cy; return e; } // pés no mesmo piso da cadeira, mesmo que entrem sob uma mesa
    x = e.cx; y = vista === 'planta' ? e.cy : y;
    if (vista === 'planta') {
      if (Objetos.MODELOS[id].sobre) {
        var topo = 0;
        E.elementos.forEach(function (o) { if (o.tipo === 'objeto') topo = Math.max(topo, Objetos.topo(o, x, y)); });
        e.base = Math.round(topo * 1000) / 1000; Objetos.atualizarExtensao(e);
      }
      return e;
    }
    var dx = E.esc.dx, H = E.cfg.altura, L = Objetos.formas(e), b = Cena.caixa(e), passo = Math.max(dx / 2, 0.005);
    var solido = function (px, py) {
      if (py >= H) return true;
      for (var i = 0; i < E.elementos.length; i++) {
        var o = E.elementos[i];
        if (o.tipo === 'objeto' && (o.z1 <= e.z0 || o.z0 >= e.z1)) continue; // em profundidades diferentes, um passa ao lado do outro
        if (Cena.SOLIDOS[o.tipo] && Cena.ocupa(o, px, py, dx)) return true;
      }
      return false;
    };
    var desce = Infinity, sobe = 0;
    for (var px = b[0] + passo / 2; px < b[2]; px += passo) {
      var fundo = -Infinity; // ponto mais baixo do objeto nesta coluna (y cresce para baixo)
      L.forEach(function (q) {
        var t = (px - q.cx) / q.a; if (Math.abs(t) > 1) return;
        fundo = Math.max(fundo, q.cy + (q.t === 'r' ? q.b : q.b * Math.sqrt(1 - t * t)));
      });
      if (!isFinite(fundo)) continue;
      var py = fundo - 1e-6, d = 0;
      if (solido(px, py)) { while (d < 1.5 && solido(px, py - d)) d += passo; sobe = Math.max(sobe, d); continue; }
      while (py + d < H + passo && !solido(px, py + d + passo)) d += passo;
      desce = Math.min(desce, d);
    }
    e.cy = sobe > 0 ? y - sobe : y + (isFinite(desce) ? desce : 0);
    e.cy = Math.min(e.cy, H);
    return e;
  }
  /* Pessoa sentada posta sobre uma cadeira: fica com as costas no encosto, virada para o mesmo lado da cadeira.
   * Nos modelos, o encosto da cadeira está 0,225 m atrás do centro dela e as costas da pessoa, 0,40 m atrás do
   * centro da caixa da pessoa; logo o centro da pessoa fica 0,175 m à frente do centro da cadeira. No corte, os pés
   * ficam no piso da cadeira, sem a descida até o apoio, para que possam entrar sob uma mesa. */
  function sentarNaCadeira(e, x, y) {
    var c = null;
    E.elementos.forEach(function (o) {
      if (o.tipo !== 'objeto' || o.modelo !== 'cadeira' || o.vista !== e.vista) return;
      var b = Cena.caixa(o); if (x >= b[0] && x <= b[2] && (e.vista !== 'planta' || (y >= b[1] && y <= b[3]))) c = o;
    });
    if (!c) return null;
    var u = 0.175 * (c.espelhar ? -1 : 1);
    e.espelhar = c.espelhar;
    if (e.vista === 'planta') { var a = (c.rot || 0) * Math.PI / 180; e.rot = c.rot || 0; e.cx = c.cx + u * Math.cos(a); e.cy = c.cy - u * Math.sin(a); }
    else if ((c.lado || 'lado') === 'lado') { e.cx = c.cx + u; e.prof = c.prof; }
    else { e.lado = 'frente'; e.cx = c.cx; e.prof = c.prof + u; }
    Objetos.atualizarExtensao(e);
    return c;
  }
  function colocarObjeto(id, x, y) {
    var e = posicaoObjeto(id, x, y);
    if ((e.temp != null || +e.potencia > 0) && !E.cfg.termico) { E.cfg.termico = true; montarPainelFluido(); montarPainelVisual(); }
    adicionar(e);
  }

  // ---------------- botões ----------------
  function escolherFerramenta(f) {
    if (f === 'importar' || f === 'importarPerfil') { E.modoImport = f === 'importar' ? 'planta' : 'perfil'; $('arqPlanta').click(); return; }
    E.ferramenta = f; E.poligono = null; E.desenho = null; E.marca = null; E.fantasma = null;
    var mod = modeloDaFerramenta(f), cat = mod ? categoriaDo(mod.id) : null;
    Array.prototype.forEach.call(document.querySelectorAll('#ferramentas button, .submenu button'), function (b) {
      b.classList.toggle('ativo', b.dataset.f === f || (!!cat && b.dataset.cat === cat.id));
    });
    $('dica').textContent = mod ? mod.nome + ': ' + DICA_OBJETO : DICAS[f] || ''; E._dica = null;
    tela.style.cursor = f === 'selecionar' ? 'default' : 'crosshair';
  }
  function montarFerramentas() {
    var nav = $('ferramentas');
    FERRAMENTAS.forEach(function (f) {
      if (!f) { nav.appendChild(el('div', { class: 'sep' })); return; }
      if (f[0] === '@objetos') { Objetos.CATEGORIAS.forEach(function (c) { montarCategoria(nav, c); }); return; }
      var b = el('button', { html: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + ICONES[f[0]] + '</svg><span>' + f[1] + '</span>' });
      b.dataset.f = f[0]; b.addEventListener('click', function () { escolherFerramenta(f[0]); });
      Dica.definir(b, f[1] + ' (tecla ' + f[2] + '). ' + (DICAS[f[0]] || (f[0] === 'importar' ? 'Abre uma imagem de planta; os traços escuros viram paredes.' : 'Abre a silhueta de um veículo para o túnel de vento.')));
      nav.appendChild(b);
    });
  }
  function alternarPlay() { E.rodando = !E.rodando; E.ritmo = null; atualizarBotaoPlay(); if (E.rodando) avisar(''); }
  function atualizarBotaoPlay() { $('btPlay').textContent = E.rodando ? 'Pausar' : 'Continuar'; }
  function carregarCenario(nome) {
    var c = Cenarios.lista[nome].criar();
    c.cfg.nxRef = c.cfg.nx; // resolução de referência (qualidade Precisa)
    E.cfg = c.cfg; E.elementos = c.elementos; E.sel = -1; E.grupo = []; E.sondaHist = {}; E.historico = []; E.refazer = []; atualizarBotoesHistorico(); E.faixaOk = false; E.rodando = true; atualizarBotaoPlay();
    if (E.campo === 'temperatura' && !E.cfg.termico) E.campo = 'velocidade';
    reconstruir(true); montarPainel(); montarPainelVisual(); montarPainelFluido();
    if (nome === 'benchmark') { E.cfg.uRefFixa = true; E.cfg.uRef = 1; montarPainelFluido(); }
  }

  function iniciar() {
    montarFerramentas();
    montarPainelDesenho();
    var s = $('selCenario');
    Object.keys(Cenarios.lista).forEach(function (k) { s.appendChild(el('option', { value: k, texto: Cenarios.lista[k].nome })); });
    s.value = 'karman';
    s.addEventListener('change', function () { carregarCenario(s.value); s.blur(); });
    $('btPlay').onclick = alternarPlay;
    $('btPasso').onclick = function () { E.rodando = false; atualizarBotaoPlay(); passoUnico(); };
    montarSeletorVelocidade(); montarSeletorQualidade();
    $('btMetaManter').onclick = function () { E.metaIgnorada = chaveMeta(); $('avisoMeta').hidden = true; };
    $('btMetaResolucao').onclick = aplicarResolucaoMeta;
    $('btResolucaoCelulas').onclick = function () { E.verCelulas = !E.verCelulas; montarPainelVisual(); atualizarAvisoResolucao(); };
    $('btResolucaoOcultar').onclick = function () { if (E.resolucao) E.resolucaoOculta = assinaturaResolucao(E.resolucao); atualizarAvisoResolucao(); };
    $('btReiniciar').onclick = function () { reconstruir(true); E.sondaHist = {}; };
    $('btDesfazer').onclick = desfazer;
    $('btRefazer').onclick = refazer;
    $('btSalvar').onclick = function () { baixar('cena_simulador_ar.json', serializar(), 'application/json'); };
    $('btAbrir').onclick = function () { $('arqCena').click(); };
    $('arqCena').onchange = function () {
      var f = this.files[0]; if (!f) return; var r = new FileReader();
      r.onload = function () { try { guardarHistorico(true); var o = desserializar(r.result); if (!o.cfg.nxRef) o.cfg.nxRef = o.cfg.nx; E.cfg = o.cfg; E.elementos = o.elementos; E.sel = -1; E.grupo = []; reconstruir(true); montarPainel(); montarPainelVisual(); montarPainelFluido(); } catch (err) { avisar('Arquivo de cena inválido.'); } };
      r.readAsText(f); this.value = '';
    };
    $('arqPlanta').onchange = function () { if (this.files[0]) importarImagem(this.files[0], E.modoImport || 'planta'); this.value = ''; };
    $('btPNG').onclick = function () { tela.toBlob(function (b) { baixar('simulacao_ar.png', b); }); };
    $('btCSV').onclick = exportarCSV;
    $('btAjuda').onclick = function () { $('ajuda').hidden = false; };
    $('btFecharAjuda').onclick = function () { $('ajuda').hidden = true; };
    $('btFecharComparar').onclick = function () { $('comparar').hidden = true; };
    $('btLimparComparar').onclick = function () { E.comparacoes = []; verComparacao(); };
    window.addEventListener('resize', function () { ajustarTela(); enquadrar(); });
    ajustarTela();
    carregarCenario('karman');
    escolherFerramenta('selecionar');
    requestAnimationFrame(quadro);
  }
  function quadro() {
    try {
      if (E.rodando) simular();
      desenhar();
      crono.atualizar(E.tempo, E.rodando);
      if (E.quadro % 30 === 0) verificarMeta();
      if (E.quadro % 10 === 0) { atualizarGrandezas(); desenharGrafico(); if (E.rodando) adaptarPasso(); }
      E.quadro++;
    } catch (err) { console.error(err); avisar('Erro: ' + err.message); }
    requestAnimationFrame(quadro);
  }
  window.Simulador = E; // acesso para depuração e testes
  iniciar();
})();
