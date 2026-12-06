/* Cronômetro padrão dos simuladores: mostra o tempo físico simulado no canto superior direito da
 * área da simulação e, logo abaixo, quantas vezes mais rápido ou mais devagar que o relógio real a
 * simulação está andando (razão tempo simulado / tempo real). Pausado, mostra "Pausado".
 *
 * O cronômetro não conta tempo por conta própria: cada simulador informa o seu tempo simulado em
 * segundos, porque só o simulador sabe quanto vale um passo (por exemplo, o Δt do método numérico).
 * Uso:
 *   var crono = new Cronometro(document.getElementById('palco'));
 *   // a cada quadro desenhado:
 *   crono.atualizar(tempoSimuladoEmSegundos, rodando);
 * Quando o tempo informado volta para trás (reinício, troca de cenário), o cronômetro recomeça sozinho.
 * Simuladores com seletor de velocidade informam a meta (segundos simulados por segundo real):
 *   crono.definirMeta(10);   // 0 = sem meta (o mais rápido possível)
 * A meta aparece ao lado da razão medida, que continua sendo a realmente atingida; abaixo de 90 % da
 * meta, a linha muda de cor. */
var Cronometro = (function () {
  'use strict';
  var JANELA_MS = 500; // intervalo de relógio real usado para medir a razão tempo simulado / tempo real
  var agora = typeof performance !== 'undefined' ? function () { return performance.now(); } : function () { return Date.now(); };

  function dois(n) { return (n < 10 ? '0' : '') + n; }

  /* Formata segundos como mm:ss,cc (ou h:mm:ss,cc a partir de uma hora). Trunca em vez de arredondar,
   * para que o mostrador nunca passe de 59,99 para 60,00 antes de virar o minuto. */
  function formatar(t) {
    if (!(t > 0)) t = 0;
    var cent = Math.floor(t * 100 + 1e-6), cc = cent % 100, s = Math.floor(cent / 100);
    var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = s % 60;
    return (h ? h + ':' + dois(m) : dois(m)) + ':' + dois(ss) + ',' + dois(cc);
  }

  /* Razão tempo simulado / tempo real em texto, com três algarismos significativos e vírgula decimal. */
  function formatarRazao(r) {
    if (!(r > 0)) return '';
    var casas = r >= 100 ? 0 : r >= 10 ? 1 : r >= 1 ? 2 : Math.min(6, 2 - Math.floor(Math.log10(r)));
    return r.toFixed(casas).replace('.', ',') + '× o tempo real';
  }

  function Cronometro(conteiner) {
    var caixa = document.createElement('div');
    caixa.className = 'cronometro';
    caixa.setAttribute('role', 'timer');
    caixa.title = 'Tempo físico simulado. Abaixo, quanto tempo é simulado a cada segundo real.';
    this.valor = document.createElement('div'); this.valor.className = 'cronometro-valor';
    this.ritmo = document.createElement('div'); this.ritmo.className = 'cronometro-ritmo';
    caixa.appendChild(this.valor); caixa.appendChild(this.ritmo);
    conteiner.appendChild(caixa);
    this.caixa = caixa;
    this.zerar();
  }

  Cronometro.prototype.zerar = function () {
    this.tempo = 0; this.razao = 0; this.ref = null; this.textoValor = null; this.textoRitmo = null; this.meta = this.meta || 0;
    this.mostrar(0, false);
  };

  Cronometro.prototype.definirMeta = function (meta) {
    this.meta = meta > 0 ? meta : 0; this.textoRitmo = null;
    this.mostrar(this.tempo, !this.caixa.classList.contains('pausado'));
  };

  /* tempo: tempo físico simulado em segundos; rodando: se a simulação está andando (não pausada). */
  Cronometro.prototype.atualizar = function (tempo, rodando) {
    var t = agora();
    if (tempo < this.tempo) { this.razao = 0; this.ref = null; } // reinício
    this.tempo = tempo;
    if (!rodando) this.ref = null;
    else if (!this.ref) this.ref = { real: t, sim: tempo };
    else if (t - this.ref.real >= JANELA_MS) {
      var r = (tempo - this.ref.sim) / ((t - this.ref.real) / 1000);
      this.razao = this.razao > 0 ? 0.5 * this.razao + 0.5 * r : r; // suaviza a leitura sem atrasar muito
      this.ref = { real: t, sim: tempo };
    }
    this.mostrar(tempo, rodando);
  };

  Cronometro.prototype.mostrar = function (tempo, rodando) {
    var v = formatar(tempo), r = rodando ? formatarRazao(this.razao) : 'Pausado';
    var abaixo = rodando && this.meta > 0 && this.razao > 0 && this.razao < 0.9 * this.meta;
    if (rodando && this.meta > 0) r += (r ? ' · ' : '') + 'meta ' + formatarRazao(this.meta).replace(' o tempo real', '');
    if (v !== this.textoValor) { this.valor.textContent = v; this.textoValor = v; } // evita mexer no DOM sem necessidade
    if (r !== this.textoRitmo) { this.ritmo.textContent = r; this.textoRitmo = r; }
    this.caixa.classList.toggle('pausado', !rodando);
    this.caixa.classList.toggle('abaixo', abaixo);
  };

  Cronometro.formatar = formatar;
  Cronometro.formatarRazao = formatarRazao;
  return Cronometro;
})();
