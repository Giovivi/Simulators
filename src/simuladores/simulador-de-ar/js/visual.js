/* Visualização: mapas de cor, campos derivados, linhas de corrente, partículas e vetores. */
var Visual = (function () {
  'use strict';
  // Paletas perceptualmente uniformes (aproximações de plasma, RdBu e RdYlBu por pontos de controle)
  var PALETAS = {
    plasma: [[13, 8, 135], [84, 2, 163], [139, 10, 165], [185, 50, 137], [219, 92, 104], [244, 136, 73], [254, 188, 43], [240, 249, 33]],
    divergente: [[33, 102, 172], [103, 169, 207], [209, 229, 240], [247, 247, 247], [253, 219, 199], [239, 138, 98], [178, 24, 43]],
    turbo: [[48, 18, 59], [70, 107, 227], [40, 187, 236], [49, 242, 153], [162, 252, 60], [237, 208, 58], [251, 128, 34], [208, 47, 5], [122, 4, 3]],
    termica: [[49, 54, 149], [69, 117, 180], [116, 173, 209], [171, 217, 233], [254, 224, 144], [253, 174, 97], [244, 109, 67], [215, 48, 39], [165, 0, 38]]
  };
  var LUT = {};
  Object.keys(PALETAS).forEach(function (n) {
    var st = PALETAS[n], lut = new Uint8Array(256 * 3);
    for (var j = 0; j < 256; j++) {
      var t = j / 255 * (st.length - 1), i = Math.min(st.length - 2, Math.floor(t)), f = t - i;
      for (var c = 0; c < 3; c++) lut[j * 3 + c] = Math.round(st[i][c] + (st[i + 1][c] - st[i][c]) * f);
    }
    LUT[n] = lut;
  });

  /* Campos em unidades físicas. Retorna Float32Array de tamanho N (NaN em sólidos). */
  function campo(nome, F, esc, cfg, buf) {
    var nx = F.nx, ny = F.ny, N = nx * ny, o = buf || new Float32Array(N), cv = esc.cv, tipo = F.tipo;
    var rhoAr = 101325 / (287.05 * (cfg.T0 + 273.15));
    var i, x, y;
    if (nome === 'velocidade') for (i = 0; i < N; i++) o[i] = Math.sqrt(F.ux[i] * F.ux[i] + F.uy[i] * F.uy[i]) * cv;
    else if (nome === 'pressao') { var k = rhoAr * cv * cv / 3; for (i = 0; i < N; i++) o[i] = (F.rho[i] - 1) * k; }
    else if (nome === 'temperatura') for (i = 0; i < N; i++) o[i] = F.T[i] + cfg.T0;
    else if (nome === 'vorticidade') {
      // omega = dv/dx - du/dy no referencial com y para cima = -dv_g/dx + du_g/dy_g ; diferenças centradas
      var idt = 1 / esc.dt;
      for (y = 0; y < ny; y++) for (x = 0; x < nx; x++) {
        i = y * nx + x;
        var xm = x > 0 && tipo[i - 1] !== 1 ? i - 1 : i, xp = x < nx - 1 && tipo[i + 1] !== 1 ? i + 1 : i;
        var ym = y > 0 && tipo[i - nx] !== 1 ? i - nx : i, yp = y < ny - 1 && tipo[i + nx] !== 1 ? i + nx : i;
        var hx = xp - xm, hy = (yp - ym) / nx;
        var dvdx = hx ? (F.uy[xp] - F.uy[xm]) / hx : 0, dudy = hy ? (F.ux[yp] - F.ux[ym]) / hy : 0;
        o[i] = (-dvdx + dudy) * idt;
      }
    }
    for (i = 0; i < N; i++) if (tipo[i] === 1) o[i] = NaN;
    return o;
  }

  var INFO = {
    velocidade: { rotulo: 'Velocidade |u|', unidade: 'm/s', paleta: 'plasma', simetrico: false, zero: true },
    pressao: { rotulo: 'Pressão relativa p − p₀', unidade: 'Pa', paleta: 'divergente', simetrico: true },
    vorticidade: { rotulo: 'Vorticidade ω (anti-horária > 0)', unidade: '1/s', paleta: 'divergente', simetrico: true, zero: true },
    temperatura: { rotulo: 'Temperatura', unidade: '°C', paleta: 'termica', simetrico: false }
  };

  /* Faixa robusta por percentis (2 % e 98 %) amostrando a grade. */
  function faixa(dados, nome) {
    var amostra = [], passo = Math.max(1, Math.floor(dados.length / 20000));
    for (var i = 0; i < dados.length; i += passo) { var v = dados[i]; if (v === v) amostra.push(v); }
    if (!amostra.length) return [0, 1];
    amostra.sort(function (a, b) { return a - b; });
    var lo = amostra[Math.floor(amostra.length * 0.02)], hi = amostra[Math.floor(amostra.length * 0.98)];
    var inf = INFO[nome];
    if (inf.simetrico) {
      var c = inf.zero ? 0 : amostra[amostra.length >> 1], d = Math.max(Math.abs(hi - c), Math.abs(c - lo), 1e-9);
      return [c - d, c + d];
    }
    if (inf.zero) lo = 0;
    if (hi - lo < 1e-9) hi = lo + 1;
    return [lo, hi];
  }

  function pintar(img, dados, lo, hi, paleta, tipo, solidoTransparente, corSolido) {
    var lut = LUT[paleta], d = img.data, k = 255 / (hi - lo), cs = corSolido || [64, 70, 82];
    for (var i = 0, n = dados.length; i < n; i++) {
      var j = i * 4;
      if (tipo[i] === 1) { d[j] = cs[0]; d[j + 1] = cs[1]; d[j + 2] = cs[2]; d[j + 3] = solidoTransparente ? 0 : 255; continue; }
      var t = (dados[i] - lo) * k; t = t < 0 ? 0 : t > 255 ? 255 : t | 0;
      d[j] = lut[t * 3]; d[j + 1] = lut[t * 3 + 1]; d[j + 2] = lut[t * 3 + 2]; d[j + 3] = 255;
    }
  }

  /* Cor [r, g, b] da paleta na posição t (0 a 1). */
  function cor(paleta, t) {
    var lut = LUT[paleta], j = Math.round((t < 0 ? 0 : t > 1 ? 1 : t) * 255) * 3;
    return [lut[j], lut[j + 1], lut[j + 2]];
  }

  function barra(canvas, paleta) {
    var g = canvas.getContext('2d'), lut = LUT[paleta], im = g.createImageData(256, 1);
    for (var j = 0; j < 256; j++) { im.data[j * 4] = lut[j * 3]; im.data[j * 4 + 1] = lut[j * 3 + 1]; im.data[j * 4 + 2] = lut[j * 3 + 2]; im.data[j * 4 + 3] = 255; }
    for (var y = 0; y < canvas.height; y++) g.putImageData(im, 0, y);
  }

  // interpolação bilinear da velocidade de rede no ponto (x, y) em células (centro da célula i em i + 0,5)
  function amostrar(F, x, y) {
    var nx = F.nx, ny = F.ny; x -= 0.5; y -= 0.5;
    if (x < 0) x = 0; if (y < 0) y = 0; if (x > nx - 1.001) x = nx - 1.001; if (y > ny - 1.001) y = ny - 1.001;
    var i = x | 0, j = y | 0, fx = x - i, fy = y - j, k = j * nx + i;
    var a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy;
    return [F.ux[k] * a + F.ux[k + 1] * b + F.ux[k + nx] * c + F.ux[k + nx + 1] * d,
            F.uy[k] * a + F.uy[k + 1] * b + F.uy[k + nx] * c + F.uy[k + nx + 1] * d];
  }

  /* Linhas de corrente: integração RK2 nos dois sentidos, com controle de densidade. Coordenadas em células. */
  function linhasCorrente(F, espaco) {
    var nx = F.nx, ny = F.ny, linhas = [], ocup = new Uint8Array(Math.ceil(nx / 2) * Math.ceil(ny / 2)), ow = Math.ceil(nx / 2);
    var umax = 1e-9; for (var i = 0; i < F.N; i += 7) umax = Math.max(umax, Math.abs(F.ux[i]) + Math.abs(F.uy[i]));
    for (var y0 = espaco / 2; y0 < ny; y0 += espaco) for (var x0 = espaco / 2; x0 < nx; x0 += espaco) {
      var c0 = ((y0 / 2) | 0) * ow + ((x0 / 2) | 0); if (ocup[c0]) continue;
      if (F.tipo[(y0 | 0) * nx + (x0 | 0)] === 1) continue;
      var lados = [];
      for (var dir = 1; dir >= -1; dir -= 2) {
        var x = x0, y = y0, pts = [];
        for (var k = 0; k < 2000; k++) {
          var ci = (y | 0) * nx + (x | 0);
          if (x < 0.5 || y < 0.5 || x > nx - 0.5 || y > ny - 0.5 || F.tipo[ci] === 1) break;
          var oc = ((y / 2) | 0) * ow + ((x / 2) | 0);
          if (k > 4 && ocup[oc] === 2) break;
          pts.push(x, y);
          var u = amostrar(F, x, y), m = Math.hypot(u[0], u[1]);
          if (m < umax * 0.002) break;
          var hx = x + dir * 0.35 * u[0] / m, hy = y + dir * 0.35 * u[1] / m, u2 = amostrar(F, hx, hy), m2 = Math.hypot(u2[0], u2[1]) || 1;
          x += dir * 0.7 * u2[0] / m2; y += dir * 0.7 * u2[1] / m2;
        }
        lados.push(pts);
      }
      var a = lados[1], b = lados[0], linha = [];
      for (var q = a.length - 2; q >= 2; q -= 2) linha.push(a[q], a[q + 1]);
      for (q = 0; q < b.length; q++) linha.push(b[q]);
      if (linha.length < 12) continue;
      for (q = 0; q < linha.length; q += 2) ocup[((linha[q + 1] / 2) | 0) * ow + ((linha[q] / 2) | 0)] = 2;
      linhas.push(linha);
    }
    return linhas;
  }

  /* Partículas traçadoras (posições em células). */
  function Particulas(n) { this.n = n; this.x = new Float32Array(n); this.y = new Float32Array(n); this.idade = new Float32Array(n); this.vida = new Float32Array(n); this.px = new Float32Array(n); this.py = new Float32Array(n); }
  Particulas.prototype.renascer = function (F, i, fontes) {
    var nx = F.nx, ny = F.ny;
    for (var t = 0; t < 20; t++) {
      var x, y;
      if (fontes.length && Math.random() < 0.35) { var c = fontes[(Math.random() * fontes.length) | 0]; x = (c % nx) + Math.random(); y = ((c / nx) | 0) + Math.random(); }
      else { x = Math.random() * nx; y = Math.random() * ny; }
      if (F.tipo[(y | 0) * nx + (x | 0)] !== 1) { this.x[i] = this.px[i] = x; this.y[i] = this.py[i] = y; this.idade[i] = 0; this.vida[i] = 200 + Math.random() * 400; return; }
    }
  };
  Particulas.prototype.avancar = function (F, passos, fontes) {
    var nx = F.nx, ny = F.ny;
    for (var i = 0; i < this.n; i++) {
      this.px[i] = this.x[i]; this.py[i] = this.y[i];
      var u = amostrar(F, this.x[i], this.y[i]);
      var mx = this.x[i] + 0.5 * u[0] * passos, my = this.y[i] + 0.5 * u[1] * passos, u2 = amostrar(F, mx, my);
      this.x[i] += u2[0] * passos; this.y[i] += u2[1] * passos; this.idade[i]++;
      var x = this.x[i], y = this.y[i];
      if (x < 0 || y < 0 || x >= nx || y >= ny || F.tipo[(y | 0) * nx + (x | 0)] === 1 || this.idade[i] > this.vida[i]) { this.renascer(F, i, fontes); }
    }
  };

  return { campo: campo, faixa: faixa, pintar: pintar, barra: barra, cor: cor, INFO: INFO, amostrar: amostrar, linhasCorrente: linhasCorrente, Particulas: Particulas, LUT: LUT };
})();
