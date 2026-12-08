/* Web Worker do simulador de ar: carrega o núcleo e o motor e responde às mensagens da interface.
 * O cálculo roda aqui, numa linha de execução separada, para a interface não travar em grades grandes. */
importScripts('objetos.js', 'lbm.js', 'cena.js', 'termica.js', 'motor.js');
var nucleo = new Motor.Nucleo();
self.onmessage = function (ev) {
  var r = nucleo.tratar(ev.data);
  if (r) self.postMessage(r.resposta, r.transferir);
};
