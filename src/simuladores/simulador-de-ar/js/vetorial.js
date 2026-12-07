/* Plantas vetoriais: leitura de arquivos DXF (formato de troca do AutoCAD) e montagem do elemento
 * 'vetorial' da cena. Não usa APIs do navegador, para poder ser testado no Node.js.
 *
 * O DXF é um arquivo de texto em pares (código de grupo, valor), descrito na referência oficial
 * (Autodesk, "DXF Reference", AutoCAD 2012 em diante). São lidas as entidades geométricas planas
 * LINE, LWPOLYLINE, POLYLINE (2D e 3D), ARC, CIRCLE, ELLIPSE e SPLINE, e as referências a blocos
 * (INSERT), com posição, escala, rotação, matrizes de cópias e blocos dentro de blocos. Textos,
 * cotas, hachuras e as demais entidades não viram geometria; são só contadas. O DWG, formato
 * nativo do AutoCAD, é fechado e não é lido: no AutoCAD, use Salvar como (ou o comando DXFOUT)
 * e escolha DXF.
 *
 * O resultado da leitura é um "desenho": camadas (layers do CAD) com traços abertos e anéis
 * fechados, em unidades do desenho, com y para cima (como no CAD). montarElemento converte para
 * o sistema da cena (y para baixo, origem no canto do desenho) e escolhe um modo para cada camada:
 *   'ignorar'  : a camada aparece só como referência, sem efeito no ar;
 *   'linhas'   : cada linha vira um sólido com a espessura escolhida;
 *   'preencher': como 'linhas', e as formas fechadas ficam sólidas por dentro (regra par-ímpar,
 *                a mesma do estilo "Normal" de detecção de ilhas da hachura do AutoCAD: uma forma
 *                dentro de outra volta a ser vazia). */
var Vetorial = (function () {
  'use strict';

  // Unidades do cabeçalho ($INSUNITS) em metros, pela tabela da referência DXF.
  var UNIDADES = {
    1: ['pol', 0.0254], 2: ['pé', 0.3048], 3: ['milha', 1609.344], 4: ['mm', 0.001], 5: ['cm', 0.01], 6: ['m', 1], 7: ['km', 1000],
    8: ['micropolegada', 2.54e-8], 9: ['mil', 2.54e-5], 10: ['jarda', 0.9144], 11: ['angstrom', 1e-10], 12: ['nm', 1e-9], 13: ['µm', 1e-6],
    14: ['dm', 0.1], 15: ['dam', 10], 16: ['hm', 100],
    px: ['px (1/96 pol)', 0.0254 / 96] // unidade do SVG sem medida física (não existe no DXF)
  };
  var PASSO_ARCO = 10 * Math.PI / 180; // ângulo máximo por trecho reto ao aproximar arcos: flecha de 0,4 % do raio

  // ---------------- leitura dos pares ----------------
  function pares(texto) {
    var L = texto.split(/\r\n|\r|\n/), out = [];
    for (var i = 0; i + 1 < L.length; i += 2) {
      var c = parseInt(L[i], 10);
      if (isNaN(c)) { i--; continue; } // linha solta (arquivo malformado): ressincroniza
      out.push([c, L[i + 1].trim()]);
    }
    return out;
  }
  // agrupa os pares em objetos que começam no código 0
  function objetos(ps) {
    var out = [], atual = null;
    for (var i = 0; i < ps.length; i++) {
      if (ps[i][0] === 0) { atual = { tipo: ps[i][1], p: [] }; out.push(atual); }
      else if (atual) atual.p.push(ps[i]);
    }
    return out;
  }
  function val(o, c, padrao) { for (var i = 0; i < o.p.length; i++) if (o.p[i][0] === c) return o.p[i][1]; return padrao; }
  function num(o, c, padrao) { var v = val(o, c, null); if (v === null) return padrao; var n = parseFloat(v); return isFinite(n) ? n : padrao; }
  function todos(o, c) { var r = []; for (var i = 0; i < o.p.length; i++) if (o.p[i][0] === c) r.push(parseFloat(o.p[i][1])); return r; }

  // ---------------- geometria ----------------
  // pontos de um arco de centro (cx, cy), raio r, de a0 a a0 + varredura (radianos, anti-horário se positivo)
  function arco(cx, cy, r, a0, varre, pts, incluirInicio) {
    var n = Math.max(1, Math.ceil(Math.abs(varre) / PASSO_ARCO));
    for (var i = incluirInicio ? 0 : 1; i <= n; i++) { var a = a0 + varre * i / n; pts.push(cx + r * Math.cos(a), cy + r * Math.sin(a)); }
  }
  // trecho de polilinha com bojo (bulge) b = tan(ângulo incluído / 4); positivo = anti-horário
  function trechoBojo(x1, y1, x2, y2, b, pts) {
    if (!b || Math.abs(b) < 1e-9) { pts.push(x2, y2); return; }
    var dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy);
    if (d < 1e-12) return;
    var k = (1 - b * b) / (2 * b) / 2; // distância do centro ao meio da corda, em cordas, sobre a normal à esquerda
    var cx = (x1 + x2) / 2 - dy * k, cy = (y1 + y2) / 2 + dx * k, r = Math.hypot(x1 - cx, y1 - cy);
    arco(cx, cy, r, Math.atan2(y1 - cy, x1 - cx), 4 * Math.atan(b), pts, false);
  }
  function polilinha(vs, fechada) { // vs: [[x, y, bojo]]
    var pts = [];
    if (!vs.length) return pts;
    pts.push(vs[0][0], vs[0][1]);
    for (var i = 0; i + 1 < vs.length; i++) trechoBojo(vs[i][0], vs[i][1], vs[i + 1][0], vs[i + 1][1], vs[i][2], pts);
    if (fechada && vs.length > 1) { var u = vs[vs.length - 1]; trechoBojo(u[0], u[1], vs[0][0], vs[0][1], u[2], pts); }
    return pts;
  }
  // B-spline racional pelo algoritmo de de Boor (Piegl e Tiller, 1997, alg. A4.1)
  function spline(grau, nos, ctrl, pesos) {
    var n = ctrl.length, p = grau;
    if (n < 2 || nos.length !== n + p + 1) return null;
    var t0 = nos[p], t1 = nos[n], amostras = Math.max(8, n * 8), pts = [];
    for (var s = 0; s <= amostras; s++) {
      var t = t0 + (t1 - t0) * s / amostras, k = p;
      while (k < n - 1 && t >= nos[k + 1]) k++;
      var d = [];
      for (var j = 0; j <= p; j++) { var c = ctrl[k - p + j], w = pesos ? pesos[k - p + j] : 1; d.push([c[0] * w, c[1] * w, w]); }
      for (var r = 1; r <= p; r++) for (j = p; j >= r; j--) {
        var i = k - p + j, den = nos[i + p - r + 1] - nos[i], a = den > 0 ? (t - nos[i]) / den : 0;
        d[j] = [(1 - a) * d[j - 1][0] + a * d[j][0], (1 - a) * d[j - 1][1] + a * d[j][1], (1 - a) * d[j - 1][2] + a * d[j][2]];
      }
      pts.push(d[p][0] / d[p][2], d[p][1] / d[p][2]);
    }
    return pts;
  }

  // Sistema de coordenadas do objeto (OCS): com a direção de extrusão (0, 0, -1), comum em blocos espelhados,
  // o eixo x do objeto aponta para -x do desenho (algoritmo do eixo arbitrário da referência DXF).
  function espelhoOCS(o) { return num(o, 230, 1) < 0; }

  /* Converte uma entidade em pontos. Devolve [{ pts: [x, y, ...], fechado }] ou null se não for geometria. */
  function geometria(o) {
    var t = o.tipo, sx = espelhoOCS(o) ? -1 : 1, pts;
    if (t === 'LINE') return [{ pts: [num(o, 10, 0), num(o, 20, 0), num(o, 11, 0), num(o, 21, 0)], fechado: false }];
    if (t === 'LWPOLYLINE') {
      var vs = [], fech = (num(o, 70, 0) & 1) === 1;
      o.p.forEach(function (q) {
        if (q[0] === 10) vs.push([parseFloat(q[1]) * sx, 0, 0]);
        else if (q[0] === 20 && vs.length) vs[vs.length - 1][1] = parseFloat(q[1]);
        else if (q[0] === 42 && vs.length) vs[vs.length - 1][2] = parseFloat(q[1]) * sx;
      });
      return vs.length > 1 ? [{ pts: polilinha(vs, fech), fechado: fech }] : null;
    }
    if (t === 'POLYLINE') { // vértices já reunidos na leitura (o.vertices)
      var f = num(o, 70, 0);
      if (f & (16 | 64)) return null; // malhas de polígonos e de faces: não são contornos planos
      var vv = (o.vertices || []).filter(function (v) { return !(num(v, 70, 0) & (16 | 128)); })
        .map(function (v) { return [num(v, 10, 0) * sx, num(v, 20, 0), num(v, 42, 0) * sx]; });
      return vv.length > 1 ? [{ pts: polilinha(vv, (f & 1) === 1), fechado: (f & 1) === 1 }] : null;
    }
    if (t === 'CIRCLE') {
      pts = []; arco(num(o, 10, 0) * sx, num(o, 20, 0), num(o, 40, 0), 0, 2 * Math.PI, pts, true); pts.length -= 2;
      return [{ pts: pts, fechado: true }];
    }
    if (t === 'ARC') {
      var a0 = num(o, 50, 0) * Math.PI / 180, a1 = num(o, 51, 360) * Math.PI / 180, v = a1 - a0;
      while (v <= 0) v += 2 * Math.PI;
      pts = []; arco(num(o, 10, 0), num(o, 20, 0), num(o, 40, 0), a0, v, pts, true);
      if (sx < 0) for (var i = 0; i < pts.length; i += 2) pts[i] = -pts[i];
      return [{ pts: pts, fechado: false }];
    }
    if (t === 'ELLIPSE') { // centro e eixo maior já no sistema do desenho; eixo menor = N x eixo maior x razão
      var cx = num(o, 10, 0), cy = num(o, 20, 0), mx = num(o, 11, 1), my = num(o, 21, 0), raz = num(o, 40, 1), nz = num(o, 230, 1) < 0 ? -1 : 1;
      var p0 = num(o, 41, 0), p1 = num(o, 42, 2 * Math.PI), dp = p1 - p0;
      while (dp <= 0) dp += 2 * Math.PI;
      var cheia = Math.abs(dp - 2 * Math.PI) < 1e-6, n = Math.max(4, Math.ceil(dp / PASSO_ARCO));
      pts = [];
      for (var s = 0; s <= n - (cheia ? 1 : 0); s++) {
        var u = p0 + dp * s / n, c = Math.cos(u), sn = Math.sin(u) * raz;
        pts.push(cx + mx * c - nz * my * sn, cy + my * c + nz * mx * sn);
      }
      return [{ pts: pts, fechado: cheia }];
    }
    if (t === 'SPLINE') {
      var fl = num(o, 70, 0), grau = num(o, 71, 3), nos = todos(o, 40), xs = todos(o, 10), ys = todos(o, 20), pw = todos(o, 41);
      var ctrl = xs.map(function (x, j) { return [x * sx, ys[j]]; }), sp = null;
      if (ctrl.length) sp = spline(grau, nos, ctrl, (fl & 4) && pw.length === ctrl.length ? pw : null);
      if (!sp) { // sem nós válidos: liga os pontos de ajuste (ou os de controle)
        var fx = todos(o, 11), fy = todos(o, 21); sp = [];
        (fx.length ? fx.map(function (x, j) { return [x * sx, fy[j]]; }) : ctrl).forEach(function (q) { sp.push(q[0], q[1]); });
      }
      return sp.length >= 4 ? [{ pts: sp, fechado: (fl & 1) === 1 }] : null;
    }
    return null;
  }

  /* Lê o texto de um arquivo DXF (ASCII). Devolve
   * { unidade: código $INSUNITS (0 = não informada), camadas: { nome: { tracos: [[x, y, ...]], aneis: [[x, y, ...]],
   *   n: entidades, desligada } }, ignoradas: { TIPO: quantidade }, blocosFaltando } */
  function lerDXF(texto) {
    if (/^AutoCAD Binary DXF/.test(texto)) throw new Error('DXF binário não é aceito. No AutoCAD, salve como DXF em formato ASCII.');
    if (/^AC10\d\d/.test(texto)) throw new Error('Este arquivo é DWG. No AutoCAD, use Salvar como e escolha o tipo DXF.');
    var obs = objetos(pares(texto)), secao = null, unidade = 0, infoCamadas = {}, blocos = {}, entidades = [], bloco = null;
    for (var i = 0; i < obs.length; i++) {
      var o = obs[i];
      if (o.tipo === 'SECTION') {
        secao = val(o, 2, '');
        // o cabeçalho não tem códigos 0 entre as variáveis: vem todo no objeto SECTION, em pares (9, $VARIAVEL) e valor
        if (secao === 'HEADER') for (var j = 0; j + 1 < o.p.length; j++) if (o.p[j][0] === 9 && o.p[j][1] === '$INSUNITS') unidade = parseInt(o.p[j + 1][1], 10) || 0;
        continue;
      }
      if (o.tipo === 'ENDSEC') { secao = null; continue; }
      if (secao === 'HEADER') continue;
      if (secao === 'TABLES' && o.tipo === 'LAYER') {
        var nomeC = val(o, 2, null);
        if (nomeC != null) infoCamadas[nomeC] = { desligada: num(o, 62, 7) < 0 || (num(o, 70, 0) & 1) === 1 };
        continue;
      }
      if (o.tipo === 'POLYLINE') { // reúne os VERTEX até o SEQEND
        o.vertices = [];
        while (i + 1 < obs.length && obs[i + 1].tipo === 'VERTEX') o.vertices.push(obs[++i]);
        if (i + 1 < obs.length && obs[i + 1].tipo === 'SEQEND') i++;
      } else if (o.tipo === 'INSERT' && num(o, 66, 0) === 1) { // atributos do bloco: pula até o SEQEND
        while (i + 1 < obs.length && obs[i + 1].tipo !== 'SEQEND') i++;
        i++;
      }
      if (secao === 'BLOCKS') {
        if (o.tipo === 'BLOCK') { bloco = { nome: val(o, 2, ''), bx: num(o, 10, 0), by: num(o, 20, 0), externo: (num(o, 70, 0) & 4) === 4, ents: [] }; blocos[bloco.nome] = bloco; }
        else if (o.tipo === 'ENDBLK') bloco = null;
        else if (bloco) bloco.ents.push(o);
        continue;
      }
      if (secao === 'ENTITIES') entidades.push(o);
    }

    var camadas = {}, ignoradas = {}, faltando = {};
    function camada(nome) {
      if (!camadas[nome]) camadas[nome] = { tracos: [], aneis: [], n: 0, desligada: !!(infoCamadas[nome] && infoCamadas[nome].desligada) };
      return camadas[nome];
    }
    // T: transformação afim [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f
    function aplicar(T, pts) {
      var r = new Array(pts.length);
      for (var k = 0; k < pts.length; k += 2) { r[k] = T[0] * pts[k] + T[2] * pts[k + 1] + T[4]; r[k + 1] = T[1] * pts[k] + T[3] * pts[k + 1] + T[5]; }
      return r;
    }
    function compor(A, B) { // A depois de B
      return [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3],
        A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
    }
    function processar(lista, T, camadaPai, nivel) {
      lista.forEach(function (o) {
        if (num(o, 67, 0) === 1) return; // espaço do papel (folhas de impressão)
        var nomeC = val(o, 8, '0');
        if (nomeC === '0' && camadaPai) nomeC = camadaPai; // regra do AutoCAD: objetos de bloco na camada 0 herdam a camada da inserção
        if (o.tipo === 'INSERT') {
          var b = blocos[val(o, 2, '')];
          if (!b || b.externo) { faltando[val(o, 2, '?')] = 1; return; }
          if (nivel > 12) return; // proteção contra blocos que se referem a si mesmos
          var sx = num(o, 41, 1), sy = num(o, 42, 1), rot = num(o, 50, 0) * Math.PI / 180, c = Math.cos(rot), s = Math.sin(rot);
          var nc = Math.max(1, num(o, 70, 1)), nl = Math.max(1, num(o, 71, 1)), ec = num(o, 44, 0), el = num(o, 45, 0);
          var px = num(o, 10, 0), py = num(o, 20, 0), m = espelhoOCS(o) ? -1 : 1;
          for (var a = 0; a < nc; a++) for (var l = 0; l < nl; l++) {
            // ponto do bloco -> menos ponto-base -> escala -> rotação -> + inserção (+ deslocamento da matriz, no sistema girado) -> OCS
            var ox = a * ec, oy = l * el, tx = px + c * ox - s * oy, ty = py + s * ox + c * oy;
            var M = [c * sx, s * sx, -s * sy, c * sy, 0, 0];
            M[4] = tx - (M[0] * b.bx + M[2] * b.by); M[5] = ty - (M[1] * b.bx + M[3] * b.by);
            if (m < 0) M = compor([-1, 0, 0, 1, 0, 0], M);
            processar(b.ents, compor(T, M), nomeC, nivel + 1);
          }
          return;
        }
        var g = geometria(o);
        if (!g) { ignoradas[o.tipo] = (ignoradas[o.tipo] || 0) + 1; return; }
        var cam = camada(nomeC); cam.n++;
        g.forEach(function (q) { (q.fechado ? cam.aneis : cam.tracos).push(aplicar(T, q.pts)); });
      });
    }
    processar(entidades, [1, 0, 0, 1, 0, 0], null, 0);
    return { unidade: unidade, camadas: camadas, ignoradas: ignoradas, blocosFaltando: Object.keys(faltando) };
  }

  // ---------------- elemento da cena ----------------
  function semAcento(s) { return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  // Camadas de anotação, mobiliário e esquadrias começam ignoradas: textos e cotas não são sólidos, e a folha
  // e o arco de abertura de uma porta fechariam a passagem. As demais começam como linhas.
  var IGNORAR = /cota|dim|text|txt|anot|anno|hach|hatch|mobil|furn|equip|eletr|elec|hidr|plumb|sanit|louc|ilum|light|veget|paisag|jardim|porta|janela|door|window|esquad|defpoints|vport|viewport|carimbo|legend|norte|grid|eixo|axis|nivel|level|piso|forro|ceiling|layout|titul|title|simbol|symbol|nome/;
  function modoPadrao(nome, info) {
    if (info.desligada) return 'ignorar';
    return IGNORAR.test(semAcento(nome)) ? 'ignorar' : 'linhas';
  }
  function arred(v) { return Math.round(v * 1e4) / 1e4; }

  /* Unidade estimada pelo tamanho quando o arquivo não informa: uma planta tem de alguns metros a algumas
   * centenas de metros, então um desenho com mais de 2000 unidades provavelmente está em milímetros, e um
   * com mais de 200, em centímetros. */
  function estimarUnidade(larg, alt) {
    var L = Math.max(larg, alt);
    return L > 2000 ? 4 : L > 200 ? 5 : 6;
  }

  /* Monta o elemento 'vetorial' a partir de um desenho lido. Coordenadas guardadas em unidades do desenho,
   * com origem no canto superior esquerdo da caixa do desenho e y para baixo; esc = metros por unidade.
   * opc: { x0, y0 (posição em metros), esp (espessura em metros), unidade (código, para forçar) } */
  function montarElemento(des, nome, opc) {
    opc = opc || {};
    var b = [Infinity, Infinity, -Infinity, -Infinity];
    function inc(lista) { lista.forEach(function (p) { for (var k = 0; k < p.length; k += 2) { var x = p[k], y = p[k + 1]; if (x < b[0]) b[0] = x; if (x > b[2]) b[2] = x; if (y < b[1]) b[1] = y; if (y > b[3]) b[3] = y; } }); }
    var nomes = Object.keys(des.camadas).sort();
    // a caixa considera só as camadas que entram por padrão, para cotas e carimbos distantes não aumentarem o domínio;
    // se todas forem ignoradas, usa todas
    nomes.forEach(function (n) { var c = des.camadas[n]; if (modoPadrao(n, c) !== 'ignorar') { inc(c.tracos); inc(c.aneis); } });
    if (!isFinite(b[0])) nomes.forEach(function (n) { inc(des.camadas[n].tracos); inc(des.camadas[n].aneis); });
    if (!isFinite(b[0])) return null;
    var larg = b[2] - b[0], alt = b[3] - b[1];
    var u = opc.unidade || (UNIDADES[des.unidade] ? des.unidade : 0), estimada = false, esc;
    if (u) esc = UNIDADES[u][1];
    else if (des.metrosPorUnidade > 0) { esc = des.metrosPorUnidade; u = 0; } // SVG com largura em unidade física
    else { u = estimarUnidade(larg, alt); esc = UNIDADES[u][1]; estimada = true; }
    function conv(p) { var r = new Array(p.length); for (var k = 0; k < p.length; k += 2) { r[k] = arred(p[k] - b[0]); r[k + 1] = arred(b[3] - p[k + 1]); } return r; }
    var camadas = nomes.map(function (n) {
      var c = des.camadas[n];
      return { nome: n, modo: modoPadrao(n, c), n: c.n, tracos: c.tracos.map(conv), aneis: c.aneis.map(conv) };
    });
    return { tipo: 'vetorial', nome: nome || 'planta', x0: opc.x0 || 0, y0: opc.y0 || 0, esc: esc, unidade: u, unidadeEstimada: estimada,
      larg: arred(larg), alt: arred(alt), esp: opc.esp || 0.1, camadas: camadas, temp: null };
  }

  return { lerDXF: lerDXF, montarElemento: montarElemento, modoPadrao: modoPadrao, estimarUnidade: estimarUnidade, UNIDADES: UNIDADES, spline: spline, trechoBojo: trechoBojo };
})();
if (typeof module !== 'undefined') module.exports = Vetorial;
