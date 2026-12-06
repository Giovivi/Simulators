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
    vista: { s: 1, ox: 0, oy: 0 }, historico: [], ultimoHist: 0,
    desenho: null, arrasto: null, poligono: null,
    buf: null, somas: null, nMedia: 0, linhasCache: null, parts: null, fontesCel: [],
    forcasMed: {}, sondaHist: {}, aviso: '', alfaMapa: 0.62, comparacoes: [],
    regua: true, gradeRef: false, modoTamanho: 'manter'
  };

  var NOMES = { roda: 'Roda (só desenho)', fonte: 'Saída de ar', abertura: 'Abertura', parede: 'Parede', vao: 'Vão (porta/janela)', circulo: 'Círculo', retangulo: 'Retângulo',
    poligono: 'Polígono', pincel: 'Desenho livre', mascara: 'Planta importada', sonda: 'Sonda' };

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
    importarPerfil: '<path d="M2 16h20v-3l-3-1-3-4H8l-3 4-3 1z" fill="none"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>'
  };
  var FERRAMENTAS = [
    ['selecionar', 'Selecionar', 'V'], null, ['fonte', 'Saída de ar', 'F'], ['abertura', 'Abertura', 'A'], null,
    ['parede', 'Parede', 'P'], ['vao', 'Vão', 'O'], ['circulo', 'Círculo', 'C'], ['retangulo', 'Retângulo', 'R'],
    ['poligono', 'Polígono', 'G'], ['pincel', 'Desenho livre', 'D'], null, ['sonda', 'Sonda', 'S'], ['borracha', 'Apagar', 'E'], null,
    ['importar', 'Importar planta', 'I'], ['importarPerfil', 'Importar veículo', 'K']
  ];
  var DICAS = {
    selecionar: 'Clique para selecionar e arraste para mover. Na saída de ar, arraste a ponta da seta para mudar direção e velocidade; arraste os quadrados das pontas para mudar o tamanho.',
    fonte: 'Arraste um traço onde o ar sai. A seta começa perpendicular ao traço, apontando para dentro do ambiente.',
    abertura: 'Arraste um traço por onde o ar pode sair do ambiente (pressão ambiente).',
    parede: 'Arraste para criar a parede. As pontas se encaixam em paredes existentes. Shift prende o ângulo.',
    vao: 'Arraste sobre uma parede para abrir uma porta ou janela.',
    circulo: 'Arraste do centro para fora.', retangulo: 'Arraste de um canto ao outro. Gire e arredonde no painel.',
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
  function guardarHistorico(forcar) {
    var agora = performance.now();
    if (!forcar && agora - E.ultimoHist < 800) return;
    E.ultimoHist = agora; E.historico.push(serializar()); if (E.historico.length > 60) E.historico.shift();
  }
  function desfazer() {
    if (!E.historico.length) return;
    var o = desserializar(E.historico.pop()); E.cfg = o.cfg; E.elementos = o.elementos; E.sel = -1; reconstruir(); montarPainel();
  }
  function avisar(txt, info) { var a = $('aviso'); if (!txt) { a.hidden = true; return; } a.hidden = false; a.textContent = txt; a.className = 'aviso' + (info ? ' info' : ''); }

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
    return hi - lo >= 0.5 ? [lo, hi] : null;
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
    Visual.pintar(E.img, E.buf, E.faixa[0], E.faixa[1], paleta, sol.tipo, !!fundoImg, E.cfg.tunel ? [250, 250, 250] : null);
    fctx.putImageData(E.img, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0b0e13'; ctx.fillRect(0, 0, tela.width, tela.height);
    var a = paraTela(0, 0), L = E.cfg.largura * E.vista.s, H = E.cfg.altura * E.vista.s;
    ctx.imageSmoothingEnabled = true;
    if (fundoImg) { // planta importada de fundo, mapa de cores semitransparente por cima
      ctx.fillStyle = '#f4f1ea'; ctx.fillRect(a[0], a[1], L, H);
      var m = fundoImg.e, p0 = paraTela(m.x0, m.y0); ctx.drawImage(fundoImg.img, p0[0], p0[1], m.mw * m.esc * E.vista.s, m.mh * m.esc * E.vista.s);
      ctx.globalAlpha = E.alfaMapa; ctx.drawImage(fundo, a[0], a[1], L, H); ctx.globalAlpha = 1;
    } else ctx.drawImage(fundo, a[0], a[1], L, H);
    ctx.strokeStyle = '#5b6678'; ctx.lineWidth = 2 * dpr; ctx.strokeRect(a[0], a[1], L, H);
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
    if (E.vetores) desenharVetores(F, a, k);
    if (E.particulas && E.parts) {
      rctx.globalCompositeOperation = 'destination-out'; rctx.fillStyle = 'rgba(0,0,0,0.06)'; rctx.fillRect(0, 0, rastro.width, rastro.height);
      rctx.globalCompositeOperation = 'source-over'; rctx.strokeStyle = 'rgba(255,255,255,0.85)'; rctx.lineWidth = 1.2 * dpr; rctx.beginPath();
      var P = E.parts;
      for (var i = 0; i < P.n; i++) { if (P.idade[i] < 1) continue; rctx.moveTo(a[0] + P.px[i] * k, a[1] + P.py[i] * k); rctx.lineTo(a[0] + P.x[i] * k + 0.3, a[1] + P.y[i] * k + 0.3); }
      rctx.stroke(); ctx.drawImage(rastro, 0, 0);
    }
    desenharElementos();
    desenharPrevia();
    if (E.regua || E.gradeRef) Dominio.desenharRegua(ctx, { W: tela.width, H: tela.height, s: E.vista.s, ox: E.vista.ox, oy: E.vista.oy, largura: E.cfg.largura, altura: E.cfg.altura, dpr: dpr, grade: E.gradeRef, semRegua: !E.regua });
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
  function desenharElementos() {
    var s = E.vista.s;
    E.elementos.forEach(function (e, id) {
      var sel = id === E.sel;
      if (e.tipo === 'roda') {
        var pr = paraTela(e.cx, e.cy), rr = e.r * s;
        ctx.fillStyle = '#fff'; ctx.strokeStyle = sel ? '#8fd3ff' : '#111'; ctx.lineWidth = Math.max(2, rr * 0.18);
        ctx.beginPath(); ctx.arc(pr[0], pr[1], rr, 0, 7); ctx.fill(); ctx.stroke(); ctx.lineWidth = 1.5 * dpr; ctx.beginPath(); ctx.arc(pr[0], pr[1], rr * 0.55, 0, 7); ctx.stroke();
        return;
      }
      if (e.tipo === 'fonte' || e.tipo === 'abertura' || e.tipo === 'vao') {
        var p1 = paraTela(e.x1, e.y1), p2 = paraTela(e.x2, e.y2);
        ctx.lineWidth = (sel ? 6 : 4) * dpr; ctx.setLineDash(e.tipo === 'fonte' && !e.fechada ? [] : [8 * dpr, 5 * dpr]);
        ctx.strokeStyle = e.fechada ? '#8a8f99' : e.tipo === 'fonte' ? '#4fe39a' : e.tipo === 'abertura' ? '#f0b44c' : 'rgba(143,211,255,0.7)';
        ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke(); ctx.setLineDash([]);
        if (e.tipo === 'vao' || e.tipo === 'abertura' || e.fechada) {
          var tx = e.fechada ? 'FECHADA' : 'ABERTA', mm = paraTela((e.x1 + e.x2) / 2, (e.y1 + e.y2) / 2);
          ctx.font = '600 ' + (11 * dpr) + 'px sans-serif'; var tw = ctx.measureText(tx).width + 10 * dpr;
          ctx.fillStyle = 'rgba(255,255,255,0.88)'; ctx.fillRect(mm[0] - tw / 2, mm[1] - 9 * dpr, tw, 18 * dpr);
          ctx.fillStyle = '#222'; ctx.fillText(tx, mm[0] - tw / 2 + 5 * dpr, mm[1] + 4 * dpr);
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
          if (sel) {
            ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * dpr; ctx.beginPath(); ctx.arc(pt[0], pt[1], 8 * dpr, 0, 7); ctx.stroke();
            var ar = e.ang * Math.PI / 180, rot = fmt(e.vel, 1) + ' m/s  ' + fmt(normAng(e.ang), 0) + '°';
            ctx.font = '600 ' + (11.5 * dpr) + 'px sans-serif'; var lw = ctx.measureText(rot).width + 10 * dpr;
            var lx = pt[0] + 16 * dpr * Math.cos(ar) - (Math.cos(ar) < 0 ? lw : 0), ly = pt[1] - 16 * dpr * Math.sin(ar) + (Math.sin(ar) < 0 ? 12 * dpr : 0);
            ctx.fillStyle = 'rgba(12,16,23,0.85)'; ctx.fillRect(lx, ly - 13 * dpr, lw, 18 * dpr);
            ctx.fillStyle = '#4fe39a'; ctx.fillText(rot, lx + 5 * dpr, ly);
          } else {
            ctx.fillStyle = '#4fe39a'; ctx.font = (11 * dpr) + 'px sans-serif';
            ctx.fillText(fmt(e.vel, 1) + ' m/s' + (e.temp != null ? '  ' + fmt(e.temp, 0) + ' °C' : ''), m[0] + 8 * dpr, m[1] + 16 * dpr);
          }
        }
      } else if (e.tipo === 'roda') {
      box.appendChild(el('div', { class: 'nota', texto: 'Só ilustrativa: no corte central de um carro as rodas ficam fora do plano simulado, então não bloqueiam o ar.' }));
      box.appendChild(campoNum('Raio', e.r, 0.05, 1, 0.01, 'm', function (v) { e.r = v; }, { dec: 2 }));
    } else if (e.tipo === 'sonda') {
        var p = paraTela(e.x, e.y);
        ctx.strokeStyle = sel ? '#fff' : '#ffe08a'; ctx.lineWidth = 2 * dpr;
        ctx.beginPath(); ctx.arc(p[0], p[1], 6 * dpr, 0, 7); ctx.moveTo(p[0] - 11 * dpr, p[1]); ctx.lineTo(p[0] + 11 * dpr, p[1]); ctx.moveTo(p[0], p[1] - 11 * dpr); ctx.lineTo(p[0], p[1] + 11 * dpr); ctx.stroke();
        var v = valorEm(E.sol, e.x, e.y);
        if (v) {
          var txt = fmt(v.mod, 2) + ' m/s  ' + fmt(v.p, 2) + ' Pa' + (E.cfg.termico ? '  ' + fmt(v.T, 1) + ' °C' : '');
          ctx.font = (11.5 * dpr) + 'px sans-serif'; var w = ctx.measureText(txt).width;
          ctx.fillStyle = 'rgba(12,16,23,0.85)'; ctx.fillRect(p[0] + 10 * dpr, p[1] - 22 * dpr, w + 10 * dpr, 17 * dpr);
          ctx.fillStyle = '#ffe08a'; ctx.fillText(txt, p[0] + 15 * dpr, p[1] - 9 * dpr);
        }
      } else if (E.cfg.tunel && (e.tipo === 'poligono' || e.tipo === 'retangulo' || e.tipo === 'circulo') && !sel) {
        contorno(e, '#111', 1.6);
      } else if (sel || e.temp != null) {
        contorno(e, sel ? '#ffffff' : (e.temp > E.cfg.T0 ? '#ff8a65' : '#64b5f6'), sel ? 2 : 1.5);
      }
    });
    var es = E.elementos[E.sel];
    if (es && 'x1' in es && E.ferramenta === 'selecionar') { // alças para esticar e girar o traço
      [paraTela(es.x1, es.y1), paraTela(es.x2, es.y2)].forEach(function (q) {
        var h = 5 * dpr; ctx.fillStyle = '#fff'; ctx.strokeStyle = '#0c1017'; ctx.lineWidth = 1.5 * dpr;
        ctx.fillRect(q[0] - h, q[1] - h, 2 * h, 2 * h); ctx.strokeRect(q[0] - h, q[1] - h, 2 * h, 2 * h);
      });
    }
  }
  function contorno(e, cor, lw) {
    ctx.strokeStyle = cor; ctx.lineWidth = lw * dpr; ctx.setLineDash(lw > 1.8 ? [6 * dpr, 4 * dpr] : []); ctx.beginPath();
    var s = E.vista.s, p;
    if (e.tipo === 'circulo') { p = paraTela(e.cx, e.cy); ctx.arc(p[0], p[1], e.r * s, 0, 7); }
    else if (e.tipo === 'retangulo') {
      p = paraTela(e.cx, e.cy); ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(-e.rot * Math.PI / 180);
      var w = e.w * s, h = e.h * s, r = Math.min((e.raioCanto || 0) * s, w / 2, h / 2);
      if (ctx.roundRect) ctx.roundRect(-w / 2, -h / 2, w, h, r); else ctx.rect(-w / 2, -h / 2, w, h);
      ctx.restore();
    } else if (e.tipo === 'parede') { var a = paraTela(e.x1, e.y1), b = paraTela(e.x2, e.y2); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
    else if (e.tipo === 'poligono' || e.tipo === 'pincel') { e.pts.forEach(function (q, i) { p = paraTela(q[0], q[1]); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); if (e.tipo === 'poligono') ctx.closePath(); }
    else if (e.tipo === 'mascara') { p = paraTela(e.x0, e.y0); ctx.rect(p[0], p[1], e.mw * e.esc * s, e.mh * e.esc * s); }
    ctx.stroke(); ctx.setLineDash([]);
  }
  function desenharPrevia() {
    var d = E.desenho;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2 * dpr; ctx.setLineDash([5 * dpr, 4 * dpr]);
    if (d) {
      var a = paraTela(d.x0, d.y0), b = paraTela(d.x1, d.y1);
      ctx.beginPath();
      if (d.tipo === 'circulo') ctx.arc(a[0], a[1], Math.hypot(b[0] - a[0], b[1] - a[1]), 0, 7);
      else if (d.tipo === 'retangulo') ctx.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
      else if (d.tipo === 'pincel') d.pts.forEach(function (q, i) { var p = paraTela(q[0], q[1]); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      else { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
      ctx.stroke();
      if (d.tipo === 'parede' || d.tipo === 'fonte' || d.tipo === 'abertura' || d.tipo === 'vao') {
        var L = Math.hypot(d.x1 - d.x0, d.y1 - d.y0), ang = Math.atan2(-(d.y1 - d.y0), d.x1 - d.x0) * 180 / Math.PI;
        ctx.fillStyle = '#fff'; ctx.font = (11 * dpr) + 'px sans-serif'; ctx.fillText(fmt(L, 2) + ' m  ' + fmt(ang, 0) + '°', b[0] + 10 * dpr, b[1] - 8 * dpr);
      }
    }
    if (E.poligono) {
      ctx.beginPath(); E.poligono.pts.forEach(function (q, i) { var p = paraTela(q[0], q[1]); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      if (E.poligono.mouse) { var m = paraTela(E.poligono.mouse[0], E.poligono.mouse[1]); ctx.lineTo(m[0], m[1]); }
      ctx.stroke();
      var p0 = paraTela(E.poligono.pts[0][0], E.poligono.pts[0][1]); ctx.setLineDash([]); ctx.beginPath(); ctx.arc(p0[0], p0[1], 6 * dpr, 0, 7); ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  function atualizarBarra(inf, paleta) {
    if (E._barraPaleta !== paleta) { Visual.barra($('cbCanvas'), paleta); E._barraPaleta = paleta; }
    $('cbMin').textContent = fmt(E.faixa[0], 2); $('cbMax').textContent = fmt(E.faixa[1], 2) + ' ' + inf.unidade;
    $('cbNome').textContent = inf.rotulo + (E.media ? ' (média no tempo)' : '');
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
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(x, y, w + 20 * dpr, 52 * dpr);
    ctx.fillStyle = '#111'; ctx.font = '600 ' + (20 * dpr) + 'px sans-serif'; ctx.fillText(t1, x + 10 * dpr, y + 24 * dpr);
    ctx.font = (13 * dpr) + 'px sans-serif'; ctx.fillText(t2, x + 10 * dpr, y + 43 * dpr);
  }

  // ---------------- interação ----------------
  function largParedePadrao() { return Math.max(2.2 * E.esc.dx, E.cfg.largura * 0.008); }
  function encaixar(x, y) {
    var melhor = null, lim = 12 * dpr / E.vista.s;
    E.elementos.forEach(function (e) {
      if (e.tipo !== 'parede') return;
      [[e.x1, e.y1], [e.x2, e.y2]].forEach(function (p) { var d = Math.hypot(p[0] - x, p[1] - y); if (d < lim) { lim = d; melhor = p; } });
    });
    return melhor ? melhor.slice() : [x, y];
  }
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
    if (e.tipo === 'mascara') { e.x0 += dx; e.y0 += dy; }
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
    else if (naTela && acertar(w[0], w[1]) >= 0) cur = 'pointer';
    tela.style.cursor = cur;
    if (E._dica !== txt) { $('dica').textContent = txt; E._dica = txt; }
  }
  function adicionar(e) { guardarHistorico(true); E.elementos.push(e); E.sel = E.elementos.length - 1; reconstruir(); montarPainel(); }

  tela.addEventListener('mousedown', function (ev) {
    var p = posMouse(ev), w = paraMundo(p[0], p[1]), f = E.ferramenta;
    if (ev.button === 1 || ev.altKey) { E.arrasto = { pan: true, px: p[0], py: p[1] }; ev.preventDefault(); return; }
    if (ev.button !== 0) return;
    if (f === 'selecionar') {
      var alca = alcaEm(p);
      if (alca) { guardarHistorico(true); E.arrasto = alca === 'seta' ? { seta: true } : { ponta: alca }; tela.style.cursor = alca === 'seta' ? 'grabbing' : 'move'; return; }
      var antes = E.sel; E.sel = acertar(w[0], w[1]); montarPainel();
      if (E.sel >= 0) { guardarHistorico(true); E.arrasto = { mover: true, x: w[0], y: w[1], moveu: false, alternar: antes === E.sel && /fonte|abertura|vao/.test(E.elementos[E.sel].tipo) }; }
      return;
    }
    if (f === 'borracha') { var id = acertar(w[0], w[1]); if (id >= 0) { guardarHistorico(true); E.elementos.splice(id, 1); E.sel = -1; E.sondaHist = {}; reconstruir(); montarPainel(); } return; }
    if (f === 'sonda') { adicionar({ tipo: 'sonda', x: w[0], y: w[1], grandeza: 'mod' }); return; }
    if (f === 'poligono') {
      if (!E.poligono) E.poligono = { pts: [] };
      var P = E.poligono.pts;
      if (P.length >= 3) { var p0 = paraTela(P[0][0], P[0][1]); if (Math.hypot(p0[0] - p[0], p0[1] - p[1]) < 10 * dpr) { fecharPoligono(); return; } }
      var q = limitar(w[0], w[1]); if (ev.shiftKey && P.length) q = prenderAngulo(P[P.length - 1][0], P[P.length - 1][1], q[0], q[1]);
      P.push(q); return;
    }
    var q0 = limitar(w[0], w[1]); if (f === 'parede') q0 = encaixar(q0[0], q0[1]);
    E.desenho = { tipo: f, x0: q0[0], y0: q0[1], x1: q0[0], y1: q0[1], pts: [q0] };
  });
  window.addEventListener('mousemove', function (ev) {
    var p = posMouse(ev), w = paraMundo(p[0], p[1]), A = E.arrasto;
    if (E.poligono) E.poligono.mouse = w;
    if (ev.target === tela) mostrarCursor(w);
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
      var et = E.elementos[E.sel], q1 = limitar(w[0], w[1]), o = A.ponta === 'p1' ? [et.x2, et.y2] : [et.x1, et.y1];
      if (et.tipo === 'parede') q1 = encaixar(q1[0], q1[1]);
      if (ev.shiftKey) q1 = prenderAngulo(o[0], o[1], q1[0], q1[1]);
      if (Math.hypot(q1[0] - o[0], q1[1] - o[1]) < 1.5 * E.esc.dx) return;
      if (A.ponta === 'p1') { et.x1 = q1[0]; et.y1 = q1[1]; } else { et.x2 = q1[0]; et.y2 = q1[1]; }
      atualizarCamposSelecao(); return;
    }
    if (A && A.mover) { var el = E.elementos[E.sel]; mover(el, w[0] - A.x, w[1] - A.y); A.x = w[0]; A.y = w[1]; A.moveu = true; return; }
    if (!A && E.ferramenta === 'selecionar') atualizarPonteiro(p, w, ev.target === tela);
    var d = E.desenho; if (!d) return;
    var q = limitar(w[0], w[1]);
    if (d.tipo === 'parede') q = encaixar(q[0], q[1]);
    if (ev.shiftKey && d.tipo !== 'pincel' && d.tipo !== 'circulo' && d.tipo !== 'retangulo') q = prenderAngulo(d.x0, d.y0, q[0], q[1]);
    d.x1 = q[0]; d.y1 = q[1];
    if (d.tipo === 'pincel') { var u = d.pts[d.pts.length - 1]; if (Math.hypot(u[0] - q[0], u[1] - q[1]) > E.esc.dx) d.pts.push(q); }
  });
  window.addEventListener('mouseup', function () {
    var A = E.arrasto; E.arrasto = null;
    if (A && (A.seta || A.ponta)) tela.style.cursor = 'default';
    if (A && (A.seta || A.ponta || (A.mover && A.moveu))) { reconstruir(); montarPainel(); return; }
    if (A && A.mover && !A.moveu) {
      if (A.alternar) { var el0 = E.elementos[E.sel]; el0.fechada = !el0.fechada; reconstruir(); montarPainel(); return; } // clique no item já selecionado: abre/fecha
      E.historico.pop();
    }
    var d = E.desenho; if (!d) return; E.desenho = null;
    var L = Math.hypot(d.x1 - d.x0, d.y1 - d.y0), min = E.esc.dx * 1.5;
    if (d.tipo !== 'pincel' && L < min) return;
    var e;
    switch (d.tipo) {
      case 'fonte': e = { tipo: 'fonte', x1: d.x0, y1: d.y0, x2: d.x1, y2: d.y1, vel: E.ultimaVel || 2, ang: angParaDentro(d.x0, d.y0, d.x1, d.y1), perfil: 'uniforme', espalhamento: 0, turb: 0, rajada: 0, giro: 0, periodo: 4, temp: null }; break;
      case 'abertura': e = { tipo: 'abertura', x1: d.x0, y1: d.y0, x2: d.x1, y2: d.y1 }; break;
      case 'parede': e = { tipo: 'parede', x1: d.x0, y1: d.y0, x2: d.x1, y2: d.y1, esp: largParedePadrao(), temp: null }; break;
      case 'vao': e = { tipo: 'vao', x1: d.x0, y1: d.y0, x2: d.x1, y2: d.y1, esp: largParedePadrao() * 2.5 }; break;
      case 'circulo': e = { tipo: 'circulo', cx: d.x0, cy: d.y0, r: L, temp: null }; break;
      case 'retangulo': e = { tipo: 'retangulo', cx: (d.x0 + d.x1) / 2, cy: (d.y0 + d.y1) / 2, w: Math.abs(d.x1 - d.x0), h: Math.abs(d.y1 - d.y0), rot: 0, raioCanto: 0, temp: null };
        if (e.w < min || e.h < min) return; break;
      case 'pincel': if (d.pts.length < 2) d.pts.push([d.x1 + 1e-4, d.y1]); e = { tipo: 'pincel', pts: d.pts, raio: largParedePadrao() * 0.8, temp: null }; break;
    }
    if (e) adicionar(e);
  });
  tela.addEventListener('dblclick', function () { if (E.poligono) fecharPoligono(); });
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
    if (ev.key === 'Escape') { E.poligono = null; E.desenho = null; E.sel = -1; montarPainel(); return; }
    if (ev.key === 'Enter' && E.poligono) { fecharPoligono(); return; }
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && E.sel >= 0) { guardarHistorico(true); E.elementos.splice(E.sel, 1); E.sel = -1; E.sondaHist = {}; reconstruir(); montarPainel(); ev.preventDefault(); return; }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') { desfazer(); ev.preventDefault(); return; }
    var ef = E.elementos[E.sel];
    if (ef && ef.tipo === 'fonte' && /^[\[\]+=\-]$/.test(ev.key)) { // [ e ] giram 5°; + e - mudam a velocidade em 0,5 m/s
      guardarHistorico();
      if (ev.key === '[') ef.ang = normAng(ef.ang + 5); else if (ev.key === ']') ef.ang = normAng(ef.ang - 5);
      else { ef.vel = Math.max(0, Math.min(80, Math.round((ef.vel + (ev.key === '-' ? -0.5 : 0.5)) * 10) / 10)); E.ultimaVel = ef.vel; reconstruir(); }
      atualizarCamposSelecao(); ev.preventDefault(); return;
    }
    if (ev.key === ' ') { alternarPlay(); ev.preventDefault(); return; }
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    FERRAMENTAS.forEach(function (f) { if (f && f[2].toLowerCase() === ev.key.toLowerCase()) escolherFerramenta(f[0]); });
  });

  // ---------------- importação de imagem (planta ou silhueta de veículo) ----------------
  function importarImagem(arquivo, modo) {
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
  // campo numérico com controle deslizante; aplicar(valor) é chamado ao mudar
  function campoNum(rot, valor, min, max, passo, unid, aplicar, opc) {
    opc = opc || {};
    var saida = el('b', { texto: fmt(valor, opc.dec != null ? opc.dec : 2) + ' ' + unid });
    var num = el('input', { type: 'number', step: passo, value: valor });
    var rg = el('input', { type: 'range', min: min, max: max, step: passo, value: Math.max(min, Math.min(max, valor)) });
    function mudou(v) {
      v = parseFloat(String(v).replace(',', '.')); if (!isFinite(v)) return;
      guardarHistorico(); aplicar(v); saida.textContent = fmt(v, opc.dec != null ? opc.dec : 2) + ' ' + unid;
    }
    rg.addEventListener('input', function () { num.value = rg.value; mudou(rg.value); });
    num.addEventListener('change', function () { rg.value = num.value; mudou(num.value); });
    var c = el('div', { class: 'campo' }, [el('label', {}, [el('span', { texto: rot }), saida]), el('div', { class: 'linha' }, [rg]), opc.semNumero ? null : el('div', { class: 'linha' }, [num, el('span', { class: 'nota', texto: unid })])]);
    c._rg = rg; c._num = num; c._saida = saida;
    return c;
  }
  function chips(opcoes, atual, aplicar) {
    var box = el('div', { class: 'chips' });
    opcoes.forEach(function (o) {
      var b = el('button', { texto: o[1], class: o[0] === atual ? 'ativo' : '' });
      b.addEventListener('click', function () { aplicar(o[0]); Array.prototype.forEach.call(box.children, function (x) { x.className = ''; }); b.className = 'ativo'; });
      box.appendChild(b);
    });
    return box;
  }
  function campoTemp(e) {
    var ativo = e.temp != null, box = el('div', { class: 'campo' });
    var cb = el('input', { type: 'checkbox' }); cb.checked = ativo;
    var rot = e.tipo === 'fonte' ? 'Temperatura própria (senão, ambiente)' : 'Temperatura fixa (senão, isolado)';
    box.appendChild(el('label', {}, [el('span', { texto: rot }), cb]));
    var c = campoNum('Temperatura', ativo ? e.temp : E.cfg.T0, -20, 120, 0.5, '°C', function (v) { e.temp = v; reconstruir(); }, { dec: 1 });
    c.style.display = ativo ? '' : 'none'; box.appendChild(c);
    cb.addEventListener('change', function () { guardarHistorico(true); e.temp = cb.checked ? E.cfg.T0 : null; if (cb.checked && !E.cfg.termico) { E.cfg.termico = true; montarPainelFluido(); } reconstruir(); montarPainel(); });
    return box;
  }
  var refSel = {};
  function montarPainel() {
    var box = $('propElemento'); box.innerHTML = ''; refSel = {};
    var e = E.elementos[E.sel];
    if (!e) { box.appendChild(el('div', { class: 'nota', texto: 'Nenhum elemento selecionado. Use as ferramentas à esquerda para desenhar e Selecionar para editar.' })); montarSonda(); return; }
    var r = function () { reconstruir(); };
    box.appendChild(el('div', { class: 'linha' }, [el('b', { texto: NOMES[e.tipo] + (e.nome ? ': ' + e.nome : '') })]));
    if (e.tipo === 'fonte' || e.tipo === 'abertura' || e.tipo === 'vao') {
      box.appendChild(el('div', { class: 'linha', style: 'margin:6px 0' }, [el('button', { texto: e.fechada ? 'Fechada: clique para abrir' : 'Aberta: clique para fechar', class: e.fechada ? '' : 'ativo',
        onclick: function () { guardarHistorico(true); e.fechada = !e.fechada; r(); montarPainel(); } })]));
      box.appendChild(el('div', { class: 'nota', texto: 'Dica: clicar de novo no item já selecionado também abre e fecha.' }));
    }
    if (e.tipo === 'fonte') montarPainelFonte(box, e, r);
    if (e.tipo === 'abertura') {
      box.appendChild(el('div', { class: 'nota', texto: 'Na abertura a pressão é a ambiente e o ar entra ou sai livremente conforme o escoamento.' }));
    } else if (e.tipo === 'parede' || e.tipo === 'vao') {
      box.appendChild(campoNum(e.tipo === 'vao' ? 'Largura do corte' : 'Espessura', e.esp, E.esc.dx, Math.max(0.5, E.cfg.largura * 0.05), E.esc.dx / 4, 'm', function (v) { e.esp = v; r(); }, { dec: 3 }));
      if (e.tipo === 'parede') box.appendChild(campoTemp(e));
    } else if (e.tipo === 'circulo') {
      box.appendChild(campoNum('Raio', e.r, E.esc.dx, E.cfg.altura / 2, E.esc.dx / 4, 'm', function (v) { e.r = v; r(); }, { dec: 3 }));
      box.appendChild(campoTemp(e));
    } else if (e.tipo === 'retangulo') {
      box.appendChild(campoNum('Largura', e.w, E.esc.dx, E.cfg.largura, E.esc.dx / 4, 'm', function (v) { e.w = v; r(); }, { dec: 3 }));
      box.appendChild(campoNum('Altura', e.h, E.esc.dx, E.cfg.altura, E.esc.dx / 4, 'm', function (v) { e.h = v; r(); }, { dec: 3 }));
      box.appendChild(campoNum('Rotação', e.rot, -180, 180, 1, '°', function (v) { e.rot = v; r(); }, { dec: 0 }));
      box.appendChild(campoNum('Raio dos cantos', e.raioCanto || 0, 0, Math.min(e.w, e.h) / 2, E.esc.dx / 4, 'm', function (v) { e.raioCanto = v; r(); }, { dec: 3 }));
      box.appendChild(campoTemp(e));
    } else if (e.tipo === 'pincel') {
      box.appendChild(campoNum('Espessura do traço (raio)', e.raio, E.esc.dx * 0.6, E.cfg.largura * 0.05, E.esc.dx / 4, 'm', function (v) { e.raio = v; r(); }, { dec: 3 }));
      box.appendChild(campoTemp(e));
    } else if (e.tipo === 'poligono') {
      var cbi = el('input', { type: 'checkbox' }); cbi.checked = !!e.inverter;
      cbi.addEventListener('change', function () { guardarHistorico(true); e.inverter = cbi.checked; r(); });
      box.appendChild(el('div', { class: 'campo' }, [el('label', {}, [el('span', { texto: 'Sólido do lado de fora (contorno de cabine)' }), cbi])]));
      box.appendChild(campoTemp(e));
    } else if (e.tipo === 'mascara') {
      box.appendChild(campoNum('Largura real da imagem', e.mw * e.esc, 0.5, 100, 0.1, 'm', function (v) { e.esc = v / e.mw; r(); }, { dec: 2 }));
      if (e._lum) {
        box.appendChild(campoNum('Limiar de cinza (abaixo vira parede)', e.limiar, 10, 245, 1, '', function (v) { e.limiar = v; limiarizar(e); r(); }, { dec: 0 }));
        box.appendChild(campoNum('Espessura mínima de parede (ignora traços finos)', e.espMin || 0, 0, 0.6, 0.01, 'm', function (v) { e.espMin = v; limiarizar(e); r(); }, { dec: 2 }));
        var cbp = el('input', { type: 'checkbox' }); cbp.checked = !!e.preencher;
        cbp.addEventListener('change', function () { e.preencher = cbp.checked; limiarizar(e); r(); });
        box.appendChild(el('div', { class: 'campo' }, [el('label', {}, [el('span', { texto: 'Preencher interior (silhuetas só com contorno)' }), cbp])]));
        var cbm = el('input', { type: 'checkbox' }); cbm.checked = !!e.inverter;
        cbm.addEventListener('change', function () { e.inverter = cbm.checked; limiarizar(e); r(); });
        box.appendChild(el('div', { class: 'campo' }, [el('label', {}, [el('span', { texto: 'Inverter (paredes claras)' }), cbm])]));
      }
      box.appendChild(campoTemp(e));
    } else if (e.tipo === 'roda') {
      box.appendChild(el('div', { class: 'nota', texto: 'Só ilustrativa: no corte central de um carro as rodas ficam fora do plano simulado, então não bloqueiam o ar.' }));
      box.appendChild(campoNum('Raio', e.r, 0.05, 1, 0.01, 'm', function (v) { e.r = v; }, { dec: 2 }));
    } else if (e.tipo === 'sonda') {
      box.appendChild(el('div', { class: 'nota', texto: 'Arraste para mover. O gráfico aparece na seção Sonda.' }));
    }
    if (Cena.SOLIDOS[e.tipo]) {
      var f = E.forcasMed[E.sel];
      box.appendChild(refSel.forca = el('div', { class: 'grandezas' }));
      atualizarForca();
    }
    box.appendChild(el('div', { class: 'linha', style: 'margin-top:8px' }, [
      el('button', { texto: 'Duplicar', onclick: function () { guardarHistorico(true); var c = clonar(E.elementos[E.sel]); mover(c, E.cfg.largura * 0.03, E.cfg.altura * 0.03); if (E.elementos[E.sel]._lum) Object.defineProperty(c, '_lum', { value: E.elementos[E.sel]._lum }); if (c.tipo === 'mascara') c.dados = E.elementos[E.sel].dados.slice(); E.elementos.push(c); E.sel = E.elementos.length - 1; reconstruir(); montarPainel(); } }),
      el('button', { texto: 'Apagar', onclick: function () { guardarHistorico(true); E.elementos.splice(E.sel, 1); E.sel = -1; E.sondaHist = {}; reconstruir(); montarPainel(); } })
    ]));
    montarSonda();
  }
  function definirCampo(c, v, dec, unid) { if (!c) return; c._rg.value = v; c._num.value = +v.toFixed(dec); c._saida.textContent = fmt(v, dec) + ' ' + unid; }
  function atualizarCamposSelecao() {
    var e = E.elementos[E.sel]; if (!e || e.tipo !== 'fonte' || !refSel.ang) return;
    e.ang = normAng(e.ang);
    definirCampo(refSel.ang, e.ang, 0, '°'); definirCampo(refSel.vel, e.vel, 1, 'm/s');
    var g = geometriaSaida(e); definirCampo(refSel.comp, g.L, 2, 'm');
    refSel.descr.textContent = descreverDirecao(e.ang);
    if (refSel.dial) refSel.dial.atualizar();
    var q = vazaoSaida(e);
    refSel.info.innerHTML = '<span>Inclinação em relação à perpendicular</span><span>' + fmt(Math.abs(g.incl), 0) + '°</span>' +
      '<span>Componente perpendicular da velocidade</span><span>' + fmt(e.vel * Math.cos(g.incl * Math.PI / 180), 2) + ' m/s</span>' +
      '<span>Vazão por metro de profundidade</span><span>' + fmt(q, 3) + ' m²/s</span><span></span><span>' + fmt(q * 3600, 0) + ' m³/h por metro</span>';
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
    var mudouVel = function (v) { e.vel = Math.max(0, v); E.ultimaVel = e.vel; r(); atualizarCamposSelecao(); };
    box.appendChild(refSel.vel = campoNum('Velocidade do ar na saída', e.vel, 0, 80, 0.1, 'm/s', mudouVel, { dec: 1 }));
    box.appendChild(el('div', { class: 'nota', texto: 'Escala de Beaufort (OMM): brisa leve 1,6 a 3,3 m/s; brisa moderada 5,5 a 7,9 m/s; ventania 17,2 a 20,7 m/s.' }));

    box.appendChild(el('div', { class: 'subtitulo', texto: 'Direção e sentido' }));
    var grade = el('div', { class: 'rosa' });
    [[135, '\u2196'], [90, '\u2191'], [45, '\u2197'], [180, '\u2190'], null, [0, '\u2192'], [-135, '\u2199'], [-90, '\u2193'], [-45, '\u2198']].forEach(function (d) {
      if (!d) { grade.appendChild(el('span')); return; }
      grade.appendChild(el('button', { texto: d[1], title: d[0] + '°', onclick: function () { guardarHistorico(true); e.ang = d[0]; atualizarCamposSelecao(); } }));
    });
    refSel.dial = mostradorDirecao(e);
    box.appendChild(el('div', { class: 'linha direcao' }, [refSel.dial, grade]));
    box.appendChild(refSel.descr = el('div', { class: 'descricao' }));
    box.appendChild(el('div', { class: 'linha' }, [
      el('button', { texto: 'Perpendicular à saída', title: 'Aponta o ar na perpendicular ao traço, do lado para onde ele já aponta', onclick: function () { guardarHistorico(true); e.ang = Math.round(geometriaSaida(e).normal); atualizarCamposSelecao(); } }),
      el('button', { texto: 'Inverter sentido', title: 'Gira a direção em 180°', onclick: function () { guardarHistorico(true); e.ang = normAng(e.ang + 180); atualizarCamposSelecao(); } })
    ]));
    box.appendChild(refSel.ang = campoNum('Ângulo (0° = direita, 90° = para cima)', e.ang, -180, 180, 1, '°', function (v) { e.ang = v; atualizarCamposSelecao(); }, { dec: 0 }));

    box.appendChild(el('div', { class: 'subtitulo', texto: 'Tamanho e vazão' }));
    box.appendChild(refSel.comp = campoNum('Comprimento da saída', geometriaSaida(e).L, 1.5 * E.esc.dx, Math.max(E.cfg.largura, E.cfg.altura), E.esc.dx / 4, 'm', function (v) {
      var L = Math.hypot(e.x2 - e.x1, e.y2 - e.y1), mx = (e.x1 + e.x2) / 2, my = (e.y1 + e.y2) / 2, k = Math.max(1.5 * E.esc.dx, v) / L / 2;
      var ux = (e.x2 - e.x1) * k, uy = (e.y2 - e.y1) * k; e.x1 = mx - ux; e.y1 = my - uy; e.x2 = mx + ux; e.y2 = my + uy; r(); atualizarCamposSelecao();
    }, { dec: 2 }));
    box.appendChild(refSel.info = el('div', { class: 'grandezas' }));
    box.appendChild(el('div', { class: 'nota', texto: 'Simulação em 2D: a vazão vale para cada metro de profundidade fora do plano. Considera o perfil e o leque do difusor, sem rajadas nem turbulência.' }));

    box.appendChild(el('div', { class: 'subtitulo', texto: 'Forma do jato' }));
    box.appendChild(campoNum('Abertura do leque: jato (0°) até difuso (80°)', e.espalhamento || 0, 0, 80, 1, '°', function (v) { e.espalhamento = v; atualizarCamposSelecao(); }, { dec: 0 }));
    box.appendChild(el('div', { class: 'nota', texto: 'Perfil de velocidade ao longo da saída' }));
    box.appendChild(chips([['uniforme', 'Uniforme'], ['parabolico', 'Parabólico (duto)'], ['atmosferico', 'Vento atmosférico']], e.perfil, function (v) { guardarHistorico(true); e.perfil = v; atualizarCamposSelecao(); }));
    box.appendChild(campoTemp(e));

    var var_ = el('details', { class: 'interno' }, [el('summary', { texto: 'Variação no tempo' })]);
    if ((e.turb || 0) + (e.rajada || 0) + (e.giro || 0) > 0) var_.open = true;
    var_.appendChild(campoNum('Turbulência na saída', (e.turb || 0) * 100, 0, 30, 1, '%', function (v) { e.turb = v / 100; r(); }, { dec: 0 }));
    var_.appendChild(campoNum('Rajadas (amplitude)', (e.rajada || 0) * 100, 0, 60, 1, '%', function (v) { e.rajada = v / 100; r(); }, { dec: 0 }));
    var_.appendChild(campoNum('Oscilação da direção', e.giro || 0, 0, 90, 1, '°', function (v) { e.giro = v; }, { dec: 0 }));
    var_.appendChild(campoNum('Período das rajadas e oscilação', e.periodo || 4, 0.2, 30, 0.1, 's', function (v) { e.periodo = Math.max(0.05, v); }, { dec: 1 }));
    box.appendChild(var_);
    box.appendChild(el('div', { class: 'nota', texto: 'Na tela: arraste a ponta da seta (direção e velocidade) ou os quadrados das pontas (tamanho). Teclado: [ e ] giram 5°, + e - mudam 0,5 m/s.' }));
    atualizarCamposSelecao();
  }
  function atualizarForca() {
    var box = refSel.forca, e = E.elementos[E.sel]; if (!box || !e) return;
    var f = E.forcasMed[E.sel], esc = E.esc, rhoAr = 101325 / (287.05 * (E.cfg.T0 + 273.15));
    if (!f) { box.innerHTML = '<span>Força</span><span>sem contato com o ar</span>'; return; }
    var conv = rhoAr * Math.pow(esc.dx, 3) / (esc.dt * esc.dt), Uref = (E.cfg.uRefFixa ? E.cfg.uRef : esc.Umax) / esc.cv, D = Cena.alturaProjetada(e) / esc.dx;
    var cd = 2 * f[0] / (Uref * Uref * D), cl = -2 * f[1] / (Uref * Uref * D);
    box.innerHTML = '<span>Força horizontal</span><span>' + fmt(f[0] * conv, 3) + ' N/m</span><span>Força vertical (para cima)</span><span>' + fmt(-f[1] * conv, 3) + ' N/m</span>' +
      '<span>C<sub>D</sub> (arrasto)</span><span>' + fmt(cd, 3) + '</span><span>C<sub>L</sub> (sustentação)</span><span>' + fmt(cl, 3) + '</span>' +
      '<span class="nota" style="grid-column:1/3">Por metro de profundidade. Coeficientes com U de referência ' + fmt(Uref * esc.cv, 2) + ' m/s e altura projetada ' + fmt(D * esc.dx, 3) + ' m.</span>';
  }

  function montarPainelVisual() {
    var box = $('propVisual'); box.innerHTML = '';
    var opc = [['velocidade', 'Velocidade'], ['pressao', 'Pressão'], ['vorticidade', 'Vorticidade']];
    if (E.cfg.termico) opc.push(['temperatura', 'Temperatura']);
    box.appendChild(chips(opc, E.campo, function (v) { E.campo = v; E.faixaOk = false; E.escalaFixa = false; montarPainelVisual(); }));
    if (E.campo === 'velocidade') {
      box.appendChild(el('div', { class: 'nota', texto: 'Cores da velocidade' }));
      box.appendChild(chips([['plasma', 'Plasma (perceptual)'], ['turbo', 'Arco-íris (turbo)']], E.cfg.paleta || 'plasma', function (v) { E.cfg.paleta = v; }));
    }
    if (fundoPlanta()) box.appendChild(campoNum('Opacidade do mapa sobre a planta', E.alfaMapa * 100, 10, 100, 1, '%', function (v) { E.alfaMapa = v / 100; }, { dec: 0, semNumero: true }));
    box.appendChild(el('div', { class: 'linha', style: 'margin:6px 0' }, [el('button', { texto: 'Guardar para comparar', onclick: guardarComparacao }), el('button', { texto: 'Ver comparação', onclick: verComparacao })]));
    function cb(rot, chave, depois) {
      var c = el('input', { type: 'checkbox' }); c.checked = !!E[chave];
      c.addEventListener('change', function () { E[chave] = c.checked; if (depois) depois(); });
      return el('div', { class: 'campo' }, [el('label', {}, [el('span', { texto: rot }), c])]);
    }
    box.appendChild(cb('Partículas (traçadores animados)', 'particulas', function () { rctx.clearRect(0, 0, rastro.width, rastro.height); }));
    box.appendChild(cb('Linhas de corrente', 'linhas', function () { E.linhasCache = null; }));
    box.appendChild(cb('Vetores de velocidade', 'vetores'));
    box.appendChild(cb('Média no tempo (desde agora)', 'media', function () { zerarMedia(); E.faixaOk = false; }));
    box.appendChild(cb('Travar escala de cores', 'escalaFixa', function () { E.faixaFixa = E.faixa.slice(); montarPainelVisual(); }));
    if (E.escalaFixa) {
      var a = el('input', { type: 'number', value: +E.faixaFixa[0].toPrecision(4), step: 'any' }), b = el('input', { type: 'number', value: +E.faixaFixa[1].toPrecision(4), step: 'any' });
      a.addEventListener('change', function () { E.faixaFixa[0] = parseFloat(a.value); }); b.addEventListener('change', function () { E.faixaFixa[1] = parseFloat(b.value); });
      box.appendChild(el('div', { class: 'linha' }, [el('span', { texto: 'mín.' }), a, el('span', { texto: 'máx.' }), b]));
    }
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
  function montarPainelAmbiente() {
    var box = $('propAmbiente'), c = E.cfg; box.innerHTML = '';
    var info = el('div', { class: 'grandezas' }), aviso = el('div', {});
    function atualizarInfo() {
      var ar = Cena.propriedadesAr(c.T0);
      info.innerHTML = [['Densidade ρ', fmt(ar.rho, 3) + ' kg/m³'], ['Viscosidade cinemática ν', fmt(ar.nu * 1e5, 3) + '×10⁻⁵ m²/s'],
        ['Difusividade térmica α', fmt(ar.alfa * 1e5, 3) + '×10⁻⁵ m²/s'], ['Prandtl', fmt(ar.Pr, 3)]]
        .map(function (l) { return '<span>' + l[0] + '</span><span>' + l[1] + '</span>'; }).join('');
      aviso.innerHTML = '';
      if (!propriedadesSaoDoAr(c, c.T0)) aviso.appendChild(el('div', { class: 'nota alerta' }, [
        el('span', { texto: 'O fluido em uso tem ν = ' + fmt(c.nu, 7) + ' m²/s e α = ' + fmt(c.alfa, 7) + ' m²/s, diferentes do ar a ' + fmt(c.T0, 1) + ' °C (definidos pelo cenário ou em Fluido e domínio). ' }),
        el('button', { texto: 'Usar o ar a ' + fmt(c.T0, 1) + ' °C', onclick: function () { guardarHistorico(true); usarPropriedadesAr(); reconstruir(); montarPainelFluido(); } })]));
    }
    box.appendChild(campoNum('Temperatura inicial do ar', c.T0, -20, 50, 0.5, '°C', function (v) {
      definirTemperaturaAmbiente(v); atualizarInfo(); montarPainelFluido(true);
    }, { dec: 1 }));
    box.appendChild(el('div', { class: 'nota', texto: c.termico
      ? 'Todo o ar do domínio começa nessa temperatura, e o escoamento é reiniciado. Saídas de ar e superfícies sem temperatura própria ficam nela. Ex.: sala a 30 °C e saída do ar-condicionado a 17 °C.'
      : 'Com a temperatura desligada, este valor só define a densidade e a viscosidade do ar.' }));
    box.appendChild(el('div', { class: 'nota', texto: 'Ar seco a 1 atm: ρ pela lei dos gases ideais, ν e α pela lei de Sutherland.' }));
    box.appendChild(info); box.appendChild(aviso); atualizarInfo();
    var term = el('input', { type: 'checkbox' }); term.checked = !!c.termico;
    term.addEventListener('change', function () { guardarHistorico(true); c.termico = term.checked; reconstruir(); montarPainelFluido(); montarPainelVisual(); });
    box.appendChild(el('div', { class: 'campo' }, [el('label', {}, [el('span', { texto: 'Simular temperatura (transporte de calor)' }), term])]));
    if (c.termico) {
      var gr = el('input', { type: 'checkbox' }); gr.checked = !!c.gravidade;
      gr.addEventListener('change', function () { guardarHistorico(true); c.gravidade = gr.checked; reconstruir(); });
      box.appendChild(el('div', { class: 'campo' }, [el('label', {}, [el('span', { texto: 'Gravidade e empuxo (corte vertical; desligue em vista de cima)' }), gr])]));
    }
  }

  function montarPainelFluido(semAmbiente) {
    montarPainelDominio();
    if (!semAmbiente) montarPainelAmbiente();
    var box = $('propFluido'), c = E.cfg; box.innerHTML = '';
    function aplicar(f, reiniciar) { return function (v) { f(v); reconstruir(reiniciar); montarPainelVisual(); }; }
    box.appendChild(el('div', { class: 'nota', texto: 'As bordas do domínio são paredes. Para o ar sair, desenhe uma Abertura.' }));
    var nu = campoNum('Viscosidade cinemática ν', c.nu, 1e-6, 1e-1, 'any', 'm²/s', aplicar(function (v) { c.nu = Math.max(1e-7, v); }), { dec: 7 });
    nu._rg.style.display = 'none'; box.appendChild(nu);
    box.appendChild(el('div', { class: 'linha' }, [el('button', { texto: 'Ar na temperatura ambiente (' + fmt(c.T0, 1) + ' °C)', onclick: function () { guardarHistorico(true); usarPropriedadesAr(); reconstruir(); montarPainelFluido(); } })]));
    var re = campoNum('Ou defina o Reynolds (ajusta ν)', E.esc.Umax * c.Lc / c.nu, 1, 1e7, 'any', '', aplicar(function (v) { c.nu = (c.uRefFixa ? c.uRef : E.esc.Umax) * c.Lc / Math.max(1e-9, v); montarPainelFluido(); }), { dec: 0 });
    re._rg.style.display = 'none'; box.appendChild(re);
    box.appendChild(campoNum('Comprimento característico L', c.Lc, 0.001, 100, 'any', 'm', function (v) { c.Lc = Math.max(1e-4, v); }, { dec: 3 }));
    var ufix = el('input', { type: 'checkbox' }); ufix.checked = !!c.uRefFixa;
    ufix.addEventListener('change', function () { c.uRefFixa = ufix.checked; montarPainelFluido(); });
    box.appendChild(el('div', { class: 'campo' }, [el('label', {}, [el('span', { texto: 'Fixar U de referência (senão, maior saída de ar)' }), ufix])]));
    if (c.uRefFixa) box.appendChild(campoNum('U de referência', c.uRef, 0.01, 100, 'any', 'm/s', function (v) { c.uRef = v; }, { dec: 2 }));
    if (c.termico) {
      var al = campoNum('Difusividade térmica α', c.alfa, 1e-6, 1e-1, 'any', 'm²/s', aplicar(function (v) { c.alfa = Math.max(1e-7, v); montarPainelAmbiente(); }), { dec: 7 }); al._rg.style.display = 'none'; box.appendChild(al);
    }
    var les = el('input', { type: 'checkbox' }); les.checked = !!c.les;
    les.addEventListener('change', function () { guardarHistorico(true); c.les = les.checked; reconstruir(); });
    box.appendChild(el('div', { class: 'campo' }, [el('label', {}, [el('span', { texto: 'Modelo de turbulência LES (Smagorinsky)' }), les])]));
    box.appendChild(campoNum('Constante de Smagorinsky C_s', c.cs || 0.18, 0.05, 0.3, 0.01, '', function (v) { c.cs = v; exec.mudarParametros({ cs: v }); }, { dec: 2, semNumero: true }));
    var curvo = el('input', { type: 'checkbox' }); curvo.checked = c.contornoCurvo !== false;
    curvo.addEventListener('change', function () { guardarHistorico(true); c.contornoCurvo = curvo.checked; reconstruir(); });
    box.appendChild(el('div', { class: 'campo' }, [el('label', {}, [el('span', { texto: 'Contornos curvos (bounce-back interpolado de Bouzidi)' }), curvo])]));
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
    box.appendChild(el('div', { class: 'campo' }, [el('label', {}, [el('span', { texto: 'Largura (x)' }), el('b', { texto: fmt(c.largura, 2) + ' m' })]), el('div', { class: 'linha' }, [iL, el('span', { class: 'nota', texto: 'm' })])]));
    box.appendChild(el('div', { class: 'campo' }, [el('label', {}, [el('span', { texto: 'Altura (z)' }), el('b', { texto: fmt(c.altura, 2) + ' m' })]), el('div', { class: 'linha' }, [iH, el('span', { class: 'nota', texto: escalar ? 'm (segue a proporção)' : 'm' })])]));
    box.appendChild(el('div', { class: 'nota', texto: 'Ao mudar o tamanho:' }));
    box.appendChild(chips([['manter', 'Manter os objetos'], ['escalar', 'Escalar tudo junto']], E.modoTamanho, function (v) { E.modoTamanho = v; montarPainelDominio(); }));
    box.appendChild(el('div', { class: 'nota', texto: escalar
      ? 'A cena inteira cresce ou diminui na mesma proporção. Velocidades e fluido não mudam, então o Reynolds (Re = UL/ν) muda junto com o tamanho.'
      : 'Os objetos mantêm tamanho e ficam presos ao chão e à parede da esquerda. Saídas de ar e aberturas encostadas na borda direita ou no teto acompanham essa borda; as que vão de uma borda à outra são esticadas.' }));
    var res = el('select', {});
    [160, 240, 320, 400, 480, 600].forEach(function (n) { var o = el('option', { value: n, texto: n + ' células na largura' }); if (n === c.nx) o.selected = true; res.appendChild(o); });
    if ([160, 240, 320, 400, 480, 600].indexOf(c.nx) < 0) { var o2 = el('option', { value: c.nx, texto: c.nx + ' células na largura' }); o2.selected = true; res.appendChild(o2); }
    res.addEventListener('change', function () { guardarHistorico(true); c.nx = +res.value; reconstruir(true); montarPainel(); montarPainelDominio(); });
    box.appendChild(el('div', { class: 'campo' }, [el('label', {}, [el('span', { texto: 'Resolução (mais células: mais detalhe, mais lento)' })]), res]));
    var esc = E.esc;
    box.appendChild(el('div', { class: 'nota', texto: 'Grade ' + esc.nx + ' × ' + esc.ny + ' células; cada célula tem Δx = ' + (esc.dx < 0.1 ? fmt(esc.dx * 1000, 1) + ' mm' : fmt(esc.dx, 3) + ' m') + '. Detalhes menores que cerca de 2Δx não são resolvidos.' }));
    function cb(rot, chave) {
      var i = el('input', { type: 'checkbox' }); i.checked = !!E[chave];
      i.addEventListener('change', function () { E[chave] = i.checked; });
      return el('div', { class: 'campo' }, [el('label', {}, [el('span', { texto: rot }), i])]);
    }
    box.appendChild(cb('Régua em metros nas bordas', 'regua'));
    box.appendChild(cb('Linhas de referência sobre o domínio', 'gradeRef'));
    mostrarCursor([-1, -1]);
  }

  function atualizarGrandezas() {
    var esc = E.esc, c = E.cfg, sol = E.sol, box = $('grandezas');
    var Uref = c.uRefFixa ? c.uRef : esc.Umax, Re = Uref * c.Lc / c.nu, ReS = Uref * c.Lc / esc.nuEf;
    var umaxR = 0; for (var i = 0; i < sol.N; i += 3) { var m = sol.ux[i] * sol.ux[i] + sol.uy[i] * sol.uy[i]; if (m > umaxR) umaxR = m; } umaxR = Math.sqrt(umaxR);
    var Ma = umaxR * Math.sqrt(3);
    var linhas = [
      ['Tempo simulado', fmt(E.tempo, 3) + ' s'], ['Passos por segundo', fmt(E.passosPorSeg, 0)], ['Capacidade do cálculo', capacidade() > 0 ? Cronometro.formatarRazao(capacidade()) : '–'], ['Cálculo', exec.emSegundoPlano ? 'em segundo plano (Web Worker)' : 'na linha da interface'],
      ['Grade', esc.nx + ' × ' + esc.ny + ' células'], ['Δx', fmt(esc.dx * 1000, 2) + ' mm'], ['Δt', fmt(esc.dt * 1000, 4) + ' ms'],
      ['U de referência', fmt(Uref, 2) + ' m/s'], ['L característico', fmt(c.Lc, 3) + ' m'],
      ['Reynolds do fluido', fmt(Re, 0)],
      [esc.limitado ? 'Reynolds simulado' : 'Reynolds simulado', fmt(ReS, 0), esc.limitado],
      ['τ (relaxação)', fmt(esc.tau, 4)], ['ν efetiva', fmt(esc.nuEf, 7) + ' m²/s', esc.limitado],
      ['Mach de rede (máx.)', fmt(Ma, 3), Ma > 0.3],
      ['Células com velocidade limitada', fmt(E.nCortadas || 0, 0), E.nCortadas > 0]
    ];
    if (c.termico) {
      var Tmax = c.T0, Tmin = c.T0; E.elementos.forEach(function (e) { if (e.temp != null) { Tmax = Math.max(Tmax, e.temp); Tmin = Math.min(Tmin, e.temp); } });
      var dT = Tmax - Tmin, beta = 1 / (c.T0 + 273.15);
      linhas.push(['Prandtl ν/α', fmt(c.nu / c.alfa, 2)]);
      var bdT = beta * Math.max(Tmax - c.T0, c.T0 - Tmin); // maior variação relativa de densidade em torno de T0
      if (c.gravidade) linhas.push(['β·máx|T − T₀| (Boussinesq)', fmt(bdT, 3), bdT > 0.1]);
      if (c.gravidade) linhas.push(['Richardson gβΔT·L/U²', fmt(9.81 * beta * dT * c.Lc / (Uref * Uref), 3)]);
    }
    var ct = coefTotais();
    if (ct) { linhas.push(['C_D total (obstáculos)', fmt(ct.cd, 3)]); linhas.push(['C_L total', fmt(ct.cl, 3)]); }
    box.innerHTML = linhas.map(function (l) { return '<span>' + l[0] + '</span><span' + (l[2] ? ' class="alerta"' : '') + '>' + l[1] + '</span>'; }).join('') +
      (esc.limitado ? '<span class="nota alerta" style="grid-column:1/3">A resolução não alcança a viscosidade pedida: a simulação usa ν efetiva maior (τ mínimo ' + (E.cfg.tauMin || Cena.TAU_MIN) + '). Os resultados correspondem ao Reynolds simulado. Para chegar mais perto, aumente a resolução ou reduza o domínio.</span>' : '') +
      (E.nCortadas > 0 ? '<span class="nota alerta" style="grid-column:1/3">O cálculo limitou a velocidade em algumas células (Mach de rede acima de ' + fmt(Math.sqrt(3 * LBM.U2_MAX), 1) + '). Nelas a colisão não conserva quantidade de movimento e o resultado deixa de ser solução de Navier-Stokes.</span>' : '') +
      (c.termico && c.gravidade && bdT > 0.1 ? '<span class="nota alerta" style="grid-column:1/3">Há superfícies ou saídas de ar a mais de cerca de 30 K da temperatura ambiente. A aproximação de Boussinesq perde precisão, e o empuxo junto a elas é aproximado.</span>' : '') +
      (Ma > 0.3 ? '<span class="nota alerta" style="grid-column:1/3">Mach de rede alto: efeitos de compressibilidade artificiais. Reduza a velocidade ou aumente a resolução.</span>' : '');
    atualizarForca();
  }

  var sondaSel = null;
  function montarSonda() {
    var box = $('propSonda'); box.innerHTML = '';
    var ids = []; E.elementos.forEach(function (e, id) { if (e.tipo === 'sonda') ids.push(id); });
    if (!ids.length) { box.appendChild(el('div', { class: 'nota', texto: 'Use a ferramenta Sonda e clique no escoamento para medir num ponto e ver o gráfico no tempo.' })); sondaSel = null; return; }
    if (ids.indexOf(E.sel) >= 0) sondaSel = E.sel; else if (ids.indexOf(sondaSel) < 0) sondaSel = ids[ids.length - 1];
    var e = E.elementos[sondaSel];
    var gs = [['mod', '|u|'], ['u', 'u (horiz.)'], ['v', 'v (vert.)'], ['p', 'p'], ['T', 'T']];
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
    var un = { mod: 'm/s', u: 'm/s', v: 'm/s', p: 'Pa', T: '°C' }[ch];
    g.fillStyle = '#9aa4b2'; g.font = '11px sans-serif'; g.fillText(fmt(hi, 3) + ' ' + un, 4, 11); g.fillText(fmt(lo, 3) + ' ' + un, 4, H - 3); g.fillText(fmt(t1 - t0, 2) + ' s', W - 50, H - 3);
    if (refSel.sondaTxt) {
      var f = frequencia(h, ch === 'mod' ? 'v' : ch), Uref = E.cfg.uRefFixa ? E.cfg.uRef : E.esc.Umax, ult = h[h.length - 1][1];
      refSel.sondaTxt.innerHTML = '<span>Valor atual</span><span>' + fmt(ult[ch], 3) + ' ' + un + '</span>' +
        '<span>Frequência dominante</span><span>' + (f ? fmt(f, 3) + ' Hz' : '–') + '</span>' +
        '<span>Strouhal f·L/U</span><span>' + (f ? fmt(f * E.cfg.Lc / Uref, 3) : '–') + '</span>';
    }
  }

  // ---------------- comparação lado a lado ----------------
  function guardarComparacao() {
    var c = coefTotais(), sel = $('selCenario'), nome = E.elementos.some(function (e) { return e.tipo === 'mascara'; }) ? 'Imagem importada' : sel.options[sel.selectedIndex].text;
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

  // ---------------- botões ----------------
  function escolherFerramenta(f) {
    if (f === 'importar' || f === 'importarPerfil') { E.modoImport = f === 'importar' ? 'planta' : 'perfil'; $('arqPlanta').click(); return; }
    E.ferramenta = f; E.poligono = null; E.desenho = null;
    Array.prototype.forEach.call($('ferramentas').querySelectorAll('button'), function (b) { b.classList.toggle('ativo', b.dataset.f === f); });
    $('dica').textContent = DICAS[f] || ''; E._dica = null;
    tela.style.cursor = f === 'selecionar' ? 'default' : 'crosshair';
  }
  function montarFerramentas() {
    var nav = $('ferramentas');
    FERRAMENTAS.forEach(function (f) {
      if (!f) { nav.appendChild(el('div', { class: 'sep' })); return; }
      var b = el('button', { title: f[1] + ' (' + f[2] + ')', html: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + ICONES[f[0]] + '</svg><span>' + f[1] + '</span>' });
      b.dataset.f = f[0]; b.addEventListener('click', function () { escolherFerramenta(f[0]); });
      nav.appendChild(b);
    });
  }
  function alternarPlay() { E.rodando = !E.rodando; E.ritmo = null; atualizarBotaoPlay(); if (E.rodando) avisar(''); }
  function atualizarBotaoPlay() { $('btPlay').textContent = E.rodando ? 'Pausar' : 'Continuar'; }
  function carregarCenario(nome) {
    var c = Cenarios.lista[nome].criar();
    c.cfg.nxRef = c.cfg.nx; // resolução de referência (qualidade Precisa)
    E.cfg = c.cfg; E.elementos = c.elementos; E.sel = -1; E.sondaHist = {}; E.historico = []; E.faixaOk = false; E.rodando = true; atualizarBotaoPlay();
    if (E.campo === 'temperatura' && !E.cfg.termico) E.campo = 'velocidade';
    reconstruir(true); montarPainel(); montarPainelVisual(); montarPainelFluido();
    if (nome === 'benchmark') { E.cfg.uRefFixa = true; E.cfg.uRef = 1; montarPainelFluido(); }
  }

  function iniciar() {
    montarFerramentas();
    var s = $('selCenario');
    Object.keys(Cenarios.lista).forEach(function (k) { s.appendChild(el('option', { value: k, texto: Cenarios.lista[k].nome })); });
    s.value = 'karman';
    s.addEventListener('change', function () { carregarCenario(s.value); s.blur(); });
    $('btPlay').onclick = alternarPlay;
    $('btPasso').onclick = function () { E.rodando = false; atualizarBotaoPlay(); passoUnico(); };
    montarSeletorVelocidade(); montarSeletorQualidade();
    $('btMetaManter').onclick = function () { E.metaIgnorada = chaveMeta(); $('avisoMeta').hidden = true; };
    $('btMetaResolucao').onclick = aplicarResolucaoMeta;
    $('btReiniciar').onclick = function () { reconstruir(true); E.sondaHist = {}; };
    $('btDesfazer').onclick = desfazer;
    $('btSalvar').onclick = function () { baixar('cena_simulador_ar.json', serializar(), 'application/json'); };
    $('btAbrir').onclick = function () { $('arqCena').click(); };
    $('arqCena').onchange = function () {
      var f = this.files[0]; if (!f) return; var r = new FileReader();
      r.onload = function () { try { guardarHistorico(true); var o = desserializar(r.result); if (!o.cfg.nxRef) o.cfg.nxRef = o.cfg.nx; E.cfg = o.cfg; E.elementos = o.elementos; E.sel = -1; reconstruir(true); montarPainel(); montarPainelVisual(); montarPainelFluido(); } catch (err) { avisar('Arquivo de cena inválido.'); } };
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
