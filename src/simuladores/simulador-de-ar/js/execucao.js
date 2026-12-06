/* Execução do motor de cálculo: tenta rodar o motor num Web Worker (js/trabalhador.js) e,
 * se isso não for possível (por exemplo, página aberta direto do disco por file://), roda o mesmo
 * motor na linha de execução da interface. A interface usa a mesma chamada nos dois casos.
 *
 * Só um pedido de passos fica pendente por vez (ocupado = true até a resposta chegar). */
var Execucao = (function () {
  'use strict';

  function Execucao(url) {
    this.ocupado = false; this.retorno = null; this.ultimaConfig = null; this.parametros = {};
    this.local = null; this.worker = null; this.emSegundoPlano = false;
    var self = this;
    try {
      this.worker = new Worker(url);
      this.emSegundoPlano = true;
      this.worker.onmessage = function (ev) { self.receber(ev.data); };
      // erro ao carregar o Worker (alguns navegadores só avisam depois): passa a calcular na página
      this.worker.onerror = function (ev) { if (ev && ev.preventDefault) ev.preventDefault(); self.usarLocal(); };
    } catch (err) {
      this.usarLocal();
    }
  }

  Execucao.prototype.usarLocal = function () {
    if (this.worker) { this.worker.terminate(); this.worker = null; }
    var reenviar = !this.local;
    this.emSegundoPlano = false;
    if (!this.local) this.local = new Motor.Nucleo();
    // o estado que estava no Worker se perdeu: recomeça a partir da última configuração
    if (reenviar && this.ultimaConfig) {
      var m = this.ultimaConfig; m.novo = true; m.reescala = 0;
      this.local.tratar(m);
      if (Object.keys(this.parametros).length) this.local.tratar({ tipo: 'parametros', parametros: this.parametros });
    }
    if (this.ocupado) { this.ocupado = false; this.retorno = null; }
  };

  Execucao.prototype.enviar = function (m, transferir) {
    if (this.worker) this.worker.postMessage(m, transferir || []);
    else { var r = this.local.tratar(m); if (r) this.receber(r.resposta); }
  };

  /* A mensagem leva cópias dos vetores da grade (structured clone), então a interface continua dona dos seus. */
  Execucao.prototype.configurar = function (m) {
    this.ultimaConfig = m; if (m.novo) this.parametros = {};
    this.enviar(m);
  };
  Execucao.prototype.mudarParametros = function (p) {
    for (var c in p) this.parametros[c] = p[c];
    this.enviar({ tipo: 'parametros', parametros: p });
  };
  /* Pede passos; retorno(resposta) é chamado quando o retrato chegar (na hora, se o motor estiver na página). */
  Execucao.prototype.avancar = function (m, retorno) {
    if (this.ocupado) return false;
    this.ocupado = true; this.retorno = retorno;
    var transf = [];
    if (this.worker && m.devolver) m.devolver.forEach(function (a) { if (a && a.byteLength) transf.push(a.buffer); });
    this.enviar(m, transf);
    return true;
  };
  Execucao.prototype.receber = function (r) {
    var f = this.retorno; this.ocupado = false; this.retorno = null;
    if (f) f(r);
  };

  return Execucao;
})();
