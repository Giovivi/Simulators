/* Núcleo numérico: Lattice Boltzmann D2Q9 (escoamento) + D2Q5 (temperatura).
 * Colisão TRT (two-relaxation-time), LES de Smagorinsky opcional,
 * forçamento de Guo para empuxo (aproximação de Boussinesq),
 * bounce-back interpolado de Bouzidi et al. (2001) para paredes curvas (no meio do link
 * quando a posição da parede não é conhecida) e troca de momento para forças.
 * Convenção interna: x para a direita, y para BAIXO (linhas da grade).
 * Todas as grandezas aqui estão em unidades de rede (dx = dt = 1, rho0 = 1).
 * Armazenamento: os vetores f guardam o desvio em relação ao equilíbrio do ar parado,
 * f~_k = f_k - w_k (rho0 = 1, u = 0), e não f_k. Como f_k = w_k + O(Ma, drho), guardar f_k em
 * 32 bits gasta a mantissa com a parte constante w_k; guardando só o desvio, o erro de
 * arredondamento passa a ser relativo ao próprio desvio (Skordos, 1993; Lehmann et al., 2022).
 * A densidade é rho = 1 + sum f~_k e o equilíbrio é guardado da mesma forma, f~eq_k = f_k^eq - w_k. */
var LBM = (function () {
  'use strict';
  var EX = [0, 1, 0, -1, 0, 1, -1, -1, 1];
  var EY = [0, 0, 1, 0, -1, 1, 1, -1, -1];
  var W = [4 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 36, 1 / 36, 1 / 36, 1 / 36];
  var OPP = [0, 3, 4, 1, 2, 7, 8, 5, 6];
  // direção espelhada em relação a uma borda horizontal (inverte e_y) e vertical (inverte e_x)
  var ESPY = [0, 1, 4, 3, 2, 8, 7, 6, 5], ESPX = [0, 3, 2, 1, 4, 6, 5, 8, 7];
  // D2Q5 para temperatura (c_s^2 = 1/3 com w0 = 1/3)
  var TW = [1 / 3, 1 / 6, 1 / 6, 1 / 6, 1 / 6];

  var U2_MAX = 0.12; // limite de |u|^2 em unidades de rede (|u| ~ 0,35; Mach de rede ~ 0,6)

  var FLUIDO = 0, SOLIDO = 1, FONTE = 2, ABERTURA = 3;

  function Solver(nx, ny) {
    this.nx = nx; this.ny = ny; var N = this.N = nx * ny;
    this.f = new Float32Array(9 * N); this.f2 = new Float32Array(9 * N);
    this.h = new Float32Array(5 * N); this.h2 = new Float32Array(5 * N);
    this.rho = new Float32Array(N); this.ux = new Float32Array(N); this.uy = new Float32Array(N);
    this.T = new Float32Array(N);           // temperatura relativa (T - T0) em kelvin
    this.tipo = new Uint8Array(N);
    this.dono = new Int16Array(N).fill(-1);  // índice do elemento que ocupa a célula
    this.fu = new Float32Array(N); this.fv = new Float32Array(N); this.fT = new Float32Array(N); // valores impostos (fontes/sólidos aquecidos)
    this.Tfixa = new Uint8Array(N);
    this.esponja = new Float32Array(N);      // acréscimo de tau junto às aberturas (camada absorvente)
    /* Termos da terceira dimensão (LEIAME, seção 1.2), usados só pelo núcleo com extras (this.extras = true):
     * arrasto: coeficiente c da perda de carga quadrática F = -rho c |u| u (aberturas e objetos que não ocupam toda a espessura);
     * fx, fy: força de corpo adicional (efeito chaminé através das aberturas, vista de planta);
     * fonteT: fonte de calor no ar, em kelvin por passo (paredes, piso, teto e objetos com massa térmica e potência). */
    this.arrasto = new Float32Array(N);
    // fracaoT: fração aberta da célula para a difusão de calor (1 = toda; vãos parciais e objetos parciais < 1)
    this.fracaoT = new Float32Array(N).fill(1);
    this.fx = new Float32Array(N); this.fy = new Float32Array(N); this.fonteT = new Float32Array(N);
    this.extras = false;
    this.puxa = new Int32Array(9 * N);
    // fração q do link entre o centro da célula de fluido e a parede (0 < q <= 1), por direção de chegada;
    // 0 = posição desconhecida, usa o bounce-back no meio do link (equivale a q = 1/2)
    this.qParede = new Float32Array(9 * N);
    // parâmetros (unidades de rede)
    this.tau0 = 0.6; this.tauT = 0.6; this.les = true; this.cs = 0.18;
    this.lambdaTRT = 0.25; this.gBeta = 0; // g*beta em unidades de rede (força por kelvin), positivo = empuxo para cima
    this.termico = true;
    this.forcas = new Float64Array(2 * 512); // força acumulada por elemento (troca de momento)
    this.fluxo = new Float64Array(512);      // massa acumulada que entra pelas células de abertura de cada elemento (unidades de rede)
    this.passos = 0; this.instavel = false;
    /* Limitador de velocidade: se |u|^2 passar de U2_MAX na colisão, u é reescalado para |u|^2 = U2_MAX.
     * corte[i] guarda o número do último passo em que a célula i foi limitada (0 = nunca);
     * cortesPasso é quantas células foram limitadas no último passo. */
    this.corte = new Int32Array(N); this.cortesPasso = 0;
    this.bordas = { cima: false, baixo: false, esquerda: false, direita: false }; // true = livre (desliza)
    this.reiniciar();
  }

  Solver.prototype.reiniciar = function () {
    var N = this.N, f = this.f, h = this.h;
    for (var i = 0; i < N; i++) {
      this.rho[i] = 1; this.ux[i] = 0; this.uy[i] = 0; this.T[i] = 0;
      for (var k = 0; k < 9; k++) f[k * N + i] = 0; // repouso: f_k = w_k, desvio nulo
      for (k = 0; k < 5; k++) h[k * N + i] = 0;
    }
    this.passos = 0; this.instavel = false; this.corte.fill(0); this.cortesPasso = 0;
  };

  /* Recalcula, para cada célula e direção, de onde vem a população no passo de propagação.
   * >=0: índice da célula vizinha; -1: borda do domínio (parede); <= -2: célula sólida -(s+2). */
  Solver.prototype.montarVizinhanca = function () {
    var nx = this.nx, ny = this.ny, N = this.N, tipo = this.tipo, p = this.puxa;
    for (var y = 0; y < ny; y++) for (var x = 0; x < nx; x++) {
      var i = y * nx + x;
      for (var k = 0; k < 9; k++) {
        var xs = x - EX[k], ys = y - EY[k], v;
        if (xs < 0 || ys < 0 || xs >= nx || ys >= ny) {
          // borda do domínio: parede (bounce-back) ou livre (reflexão especular, sem atrito)
          var foraX = xs < 0 || xs >= nx, foraY = ys < 0 || ys >= ny, livre = false, kk = k;
          if (foraY && !foraX) { livre = ys < 0 ? this.bordas.cima : this.bordas.baixo; kk = ESPY[k]; }
          else if (foraX && !foraY) { livre = xs < 0 ? this.bordas.esquerda : this.bordas.direita; kk = ESPX[k]; }
          v = livre ? -(N + 2 + kk) : -1;
        }
        else { var s = ys * nx + xs; v = tipo[s] !== FLUIDO ? -(s + 2) : s; }
        p[k * N + i] = v;
      }
    }
    this.qParede.fill(0); // a geometria mudou: as frações q precisam ser recalculadas (Cena.calcularQ)
    // células que viraram sólido: zera velocidade; que viraram fluido: equilíbrio em repouso
    for (i = 0; i < N; i++) if (tipo[i] !== FLUIDO) {
      this.ux[i] = 0; this.uy[i] = 0; this.rho[i] = 1;
      for (k = 0; k < 9; k++) this.f[k * N + i] = 0;
      for (k = 0; k < 5; k++) this.h[k * N + i] = TW[k] * this.T[i];
    }
  };

  /* O laço principal é gerado com as 9 direções desenroladas (variáveis locais),
   * o que é várias vezes mais rápido em JavaScript do que laços internos sobre k.
   * Condições de contorno aplicadas no meio do link (half-way), na propagação:
   *   parede (tipo 1):   bounce-back interpolado linear de Bouzidi, Firdaouss e Lallemand (2001),
   *                      com q = fração do link entre o fluido e a parede e x_ff = x_f + e_k:
   *                      q < 1/2:  f_k = 2q f*_opp(x_f) + (1 - 2q) f*_opp(x_ff)
   *                      q >= 1/2: f_k = f*_opp(x_f)/(2q) + (1 - 1/(2q)) f*_k(x_f)
   *                      sem q (qParede = 0): f_k = f*_opp(x_f), bounce-back no meio do link
   *   fonte (tipo 2):    bounce-back com parede em movimento (Ladd)  f_k = f_opp + 6 w_k rho0 (e_k . u_w)
   *   abertura (tipo 3): anti-bounce-back de pressão  f_k = -f_opp + 2 w_k rho_w [1 + 4,5 (e_k.u)^2 - 1,5 u^2], rho_w = 1 + fu
   *                      (fu = desvio de densidade imposto: vento e efeito chaminé; 0 = pressão de referência)
   *   Como w_k = w_opp, as regras valem iguais para o desvio f~, exceto o anti-bounce-back, que vira
   *   f~_k = -f~_opp + 2 w_k [fu + (1 + fu)(4,5 (e_k.u)^2 - 1,5 u^2)]. A troca de momento soma de volta w_k (em 64 bits).
   *   borda livre:      reflexão especular (sem atrito), para simular campo aberto
   * Temperatura (D2Q5): parede isolada = bounce-back; parede ou fonte com temperatura = anti-bounce-back
   * (Dirichlet); abertura = fluxo só advectivo, g_k = g_opp + (e_k.u) T_up, com T_up = temperatura externa fT quando o ar
   * entra (e_k.u > 0) e a da própria célula quando sai: o fluxo pelo link é u_n T_up, sem difusão pela abertura.
   * Com extras = true o núcleo também aplica a perda de carga quadrática (implícita), a força fx, fy e a fonte
   * de calor; sem extras, o código gerado é o mesmo de antes desses termos. */
  function gerarNucleo(extras) {
    var L = [], k;
    L.push('var N=s.N,ESP=s.esponja,f=s.f,g=s.f2,h=s.h,hn=s.h2,tipo=s.tipo,P=s.puxa,QP=s.qParede,dono=s.dono,rho=s.rho,UX=s.ux,UY=s.uy,TT=s.T,FU=s.fu,FV=s.fv,FT=s.fT,Tfixa=s.Tfixa,forcas=s.forcas,fluxo=s.fluxo;');
    if (extras) L.push('var ARR=s.arrasto,FXE=s.fx,FYE=s.fy,STT=s.fonteT,FTR=s.fracaoT,tT5=s.tauT-0.5;');
  L.push('var tau0=s.tau0,les=s.les,cs2c=18*Math.SQRT2*s.cs*s.cs,lam=s.lambdaTRT,omT=1/s.tauT,termico=s.termico,gb=s.gBeta,instavel=false,CO=s.corte,pc=s.passos+1,nc=0;');
    L.push('var omP0=1/tau0,omM0=1/(lam/(tau0-0.5)+0.5);');
    L.push('for(var i=0;i<N;i++){var t=tipo[i];');
    L.push('if(t!==0){if(t===2){UX[i]=FU[i]*rampa;UY[i]=FV[i]*rampa;rho[i]=1;TT[i]=FT[i];}continue;}');
    L.push('var p,d,fo,sv,ts,qq,uw=UX[i],vw=UY[i],uw2=uw*uw+vw*vw,eb;');
    for (k = 0; k < 9; k++) {
      var o = OPP[k];
      if (k === 0) { L.push('var f0=f[i];'); continue; }
      var ek = (EX[k] ? (EX[k] > 0 ? '+' : '-') + '(' : '(') ;
      var eus = (EX[k] ? (EX[k] > 0 ? '+uw' : '-uw') : '') + (EY[k] ? (EY[k] > 0 ? '+vw' : '-vw') : '');
      var euf = (EX[k] ? (EX[k] > 0 ? '+FU[sv]' : '-FU[sv]') : '') + (EY[k] ? (EY[k] > 0 ? '+FV[sv]' : '-FV[sv]') : '');
      L.push('p=P[' + k + '*N+i];var f' + k + ';if(p>=0)f' + k + '=f[' + k + '*N+p];else{fo=f[' + o + '*N+i];' +
        'if(p===-1)f' + k + '=fo;else{sv=-p-2;if(sv>=N)f' + k + '=f[(sv-N)*N+i];else{ts=tipo[sv];' +
        'if(ts===1){qq=QP[' + k + '*N+i];' +
        'if(qq===0)f' + k + '=fo;else if(qq<0.5)f' + k + '=2*qq*fo+(1-2*qq)*f[' + o + '*N+P[' + o + '*N+i]];' +
        'else f' + k + '=(fo+(2*qq-1)*f[' + k + '*N+i])/(2*qq);' +
        // troca de momento no link: o corpo recebe -e_k (f*_opp + f_k), com os w de volta (f guarda o desvio)
        'd=dono[sv];if(d>=0){forcas[2*d]-=' + EX[k] + '*(fo+f' + k + '+' + (2 * W[o]) + ');forcas[2*d+1]-=' + EY[k] + '*(fo+f' + k + '+' + (2 * W[o]) + ');}}' +
        'else if(ts===2)f' + k + '=fo+' + (6 * W[k]) + '*(' + euf + ')*rampa;' +
        'else{eb=' + eus + ';f' + k + '=-fo+' + (2 * W[k]) + '*(FU[sv]+(1+FU[sv])*(4.5*eb*eb-1.5*uw2));d=dono[sv];if(d>=0)fluxo[d]+=f' + k + '-fo;}}}}');
    }
    L.push('var dr=f0+f1+f2+f3+f4+f5+f6+f7+f8,r=1+dr;var jx=f1-f3+f5-f6-f7+f8;var jy=f2-f4+f5+f6-f7-f8;');
    L.push('if(!(r>0.3&&r<3)){instavel=true;r=1;dr=0;}');
    L.push('var Ti=TT[i];var h0,h1,h2,h3,h4;');
    L.push('if(termico){');
    for (k = 0; k < 5; k++) {
      var o2 = OPP[k];
      if (k === 0) { L.push('h0=h[i];'); continue; }
      var eut = (EX[k] ? (EX[k] > 0 ? '+uw' : '-uw') : '') + (EY[k] ? (EY[k] > 0 ? '+vw' : '-vw') : '');
      L.push('p=P[' + k + '*N+i];if(p>=0)h' + k + '=h[' + k + '*N+p];else if(p===-1)h' + k + '=h[' + o2 + '*N+i];else if(-p-2>=N)h' + k + '=h[(-p-2-N)*N+i];else{sv=-p-2;ts=tipo[sv];' +
        'if(ts===3){eb=' + eut + ';h' + k + '=h[' + o2 + '*N+i]+eb*(eb>0?FT[sv]:Ti);}' +
        'else if(ts===2||Tfixa[sv])h' + k + '=-h[' + o2 + '*N+i]+' + (2 * TW[k]) + '*FT[sv];' +
        'else h' + k + '=h[' + o2 + '*N+i];}');
    }
    L.push('Ti=h0+h1+h2+h3+h4;}');
    if (!extras) L.push('var Fy=termico?-gb*Ti:0;var u=jx/r,v=(jy+0.5*Fy)/r;');
  else {
    /* Perda de carga quadrática F_d = -rho c |u| u, tratada de forma implícita como em Guo e Zhao (2002):
     * u = v* - (c/2)|u| u, com v* = (j + F/2)/rho das demais forças, dá |u| = (sqrt(1 + 2 c |v*|) - 1)/c,
     * estável para qualquer c (mesmo as frestas, com c da ordem de 1e6). */
    L.push('var Fx=FXE[i],Fy=(termico?-gb*Ti:0)+FYE[i];var u=(jx+0.5*Fx)/r,v=(jy+0.5*Fy)/r;');
    L.push('var ca=ARR[i];if(ca>0){var vm=Math.sqrt(u*u+v*v);if(vm>0){var fa=2/(1+Math.sqrt(1+2*ca*vm));u*=fa;v*=fa;var cr=r*ca*vm*fa;Fx-=cr*u;Fy-=cr*v;}}');
  }
    // limitador de segurança (Mach de rede ~0,6): a colisão deixa de conservar quantidade de movimento na célula
    L.push('var uu=u*u+v*v;if(uu>' + U2_MAX + '){var sc=Math.sqrt(' + U2_MAX + '/uu);u*=sc;v*=sc;uu=' + U2_MAX + ';nc++;CO[i]=pc;}');
    L.push('rho[i]=r;UX[i]=u;UY[i]=v;TT[i]=Ti;var eu;');
    for (k = 0; k < 9; k++) {
      var eu2 = (EX[k] ? (EX[k] > 0 ? '+u' : '-u') : '') + (EY[k] ? (EY[k] > 0 ? '+v' : '-v') : '');
      // desvio do equilíbrio: f~eq_k = w_k [drho + rho (3 e.u + 4,5 (e.u)^2 - 1,5 u^2)]
      if (k === 0) L.push('var q=-1.5*uu,e0=' + W[0] + '*(dr+r*q);');
      else L.push('eu=' + eu2 + ';var e' + k + '=' + W[k] + '*(dr+r*(q+3*eu+4.5*eu*eu));');
    }
    L.push('var omP=omP0,omM=omM0,ta=tau0+ESP[i];if(ta!==tau0){omP=1/ta;omM=1/(lam/(ta-0.5)+0.5);}');
    L.push('if(les){var n1=f1-e1,n2=f2-e2,n3=f3-e3,n4=f4-e4,n5=f5-e5,n6=f6-e6,n7=f7-e7,n8=f8-e8;');
    L.push('var pxx=n1+n3+n5+n6+n7+n8,pyy=n2+n4+n5+n6+n7+n8,pxy=n5-n6+n7-n8;');
    L.push('var Q=Math.sqrt(pxx*pxx+pyy*pyy+2*pxy*pxy);var tau=0.5*(ta+Math.sqrt(ta*ta+cs2c*Q/r));omP=1/tau;omM=1/(lam/(tau-0.5)+0.5);}');
    // Termo de força de Guo com Fx = 0: w_k [3 (e_y - v) + 9 (e.u) e_y] F_y. Na colisão TRT, a parte
    // ímpar (3 e_y F_y) é multiplicada por (1 - omega-/2) e a parte par (-3 v + 9 (e.u) e_y) F_y por
    // (1 - omega+/2); assim a força entra inteira no momento, qualquer que seja omega- (Krüger et al.,
    // 2017, cap. 6 e 10). Usar omega+ nas duas partes reduziria a força pelo fator 1 + (omega- - omega+)/2.
    if (!extras) {
    L.push('var cP=Fy!==0?(1-0.5*omP)*Fy:0,cM=Fy!==0?(1-0.5*omM)*Fy:0;');
    // k = 0 também recebe a parte par (-3 v F_y w_0); sem ela, a soma dos termos de força não é nula e
    // a massa cresce a cada passo onde há empuxo
    L.push('g[i]=f0-omP*(f0-e0)-' + (3 * W[0]) + '*cP*v;');
    for (k = 1; k < 9; k++) {
      var o3 = OPP[k], ey = EY[k];
      var eu3 = (EX[k] ? (EX[k] > 0 ? '+u' : '-u') : '') + (EY[k] ? (EY[k] > 0 ? '+v' : '-v') : '');
      var Sk = '+' + W[k] + '*(' + (ey ? 'cM*' + (3 * ey) + '+' : '') + 'cP*(-3*v' + (ey ? '+9*(' + eu3 + ')*' + ey : '') + '))';
      L.push('g[' + k + '*N+i]=f' + k + '-omP*(0.5*(f' + k + '+f' + o3 + ')-0.5*(e' + k + '+e' + o3 + '))-omM*(0.5*(f' + k + '-f' + o3 + ')-0.5*(e' + k + '-e' + o3 + '))' + Sk + ';');
    }
    } else {
      // termo de Guo com as duas componentes: w_k [3 (e.F)(1 - w-/2) + (9 (e.u)(e.F) - 3 u.F)(1 - w+/2)]
      L.push('var aP=1-0.5*omP,aM=1-0.5*omM,pX=aP*Fx,pY=aP*Fy,mX=aM*Fx,mY=aM*Fy,uF=u*pX+v*pY;');
      L.push('g[i]=f0-omP*(f0-e0)-' + (3 * W[0]) + '*uF;');
      for (k = 1; k < 9; k++) {
        var o4 = OPP[k], ex4 = EX[k], ey4 = EY[k];
        var eu4 = (ex4 ? (ex4 > 0 ? '+u' : '-u') : '') + (ey4 ? (ey4 > 0 ? '+v' : '-v') : '');
        var eM = (ex4 ? (ex4 > 0 ? '+mX' : '-mX') : '') + (ey4 ? (ey4 > 0 ? '+mY' : '-mY') : '');
        var eP = (ex4 ? (ex4 > 0 ? '+pX' : '-pX') : '') + (ey4 ? (ey4 > 0 ? '+pY' : '-pY') : '');
        var Sk4 = '+' + W[k] + '*(3*(' + eM + ')+9*(' + eu4 + ')*(' + eP + ')-3*uF)';
        L.push('g[' + k + '*N+i]=f' + k + '-omP*(0.5*(f' + k + '+f' + o4 + ')-0.5*(e' + k + '+e' + o4 + '))-omM*(0.5*(f' + k + '-f' + o4 + ')-0.5*(e' + k + '-e' + o4 + '))' + Sk4 + ';');
      }
    }
    L.push('if(termico){var a3=3*' + TW[1] + '*Ti;var c0=' + TW[0] + '*Ti,c1=' + TW[1] + '*Ti;');
    if (!extras) L.push('hn[i]=h0-omT*(h0-c0);hn[N+i]=h1-omT*(h1-c1-a3*u);hn[2*N+i]=h2-omT*(h2-c1-a3*v);hn[3*N+i]=h3-omT*(h3-c1+a3*u);hn[4*N+i]=h4-omT*(h4-c1+a3*v);}');
    // fonte de calor S (kelvin por passo) repartida pelos pesos: h_k += w_k S (Krüger et al., 2017, cap. 8)
    // difusão reduzida na fração fechada da célula: alfa_i = fracaoT alfa, isto é, tau_T,i = 1/2 + fracaoT (tau_T - 1/2)
    else L.push('var omTi=FTR[i]<1?1/(0.5+FTR[i]*tT5):omT;var sT=STT[i],s0=' + TW[0] + '*sT,s1=' + TW[1] + '*sT;hn[i]=h0-omTi*(h0-c0)+s0;hn[N+i]=h1-omTi*(h1-c1-a3*u)+s1;hn[2*N+i]=h2-omTi*(h2-c1-a3*v)+s1;hn[3*N+i]=h3-omTi*(h3-c1+a3*u)+s1;hn[4*N+i]=h4-omTi*(h4-c1+a3*v)+s1;}');
    L.push('}');
    L.push('s.cortesPasso=nc;');
    L.push('return instavel;');
    return new Function('s', 'rampa', L.join('\n'));
  }
  var nucleo = gerarNucleo(false), nucleoExtras = gerarNucleo(true);

  Solver.prototype.passo = function (rampa) {
    var inst = (this.extras ? nucleoExtras : nucleo)(this, rampa);
    var f = this.f; this.f = this.f2; this.f2 = f;
    if (this.termico) { var h = this.h; this.h = this.h2; this.h2 = h; }
    this.passos++;
    if (inst) this.instavel = true;
  };

  Solver.prototype.zerarForcas = function () { this.forcas.fill(0); this.fluxo.fill(0); };

  return { Solver: Solver, EX: EX, EY: EY, OPP: OPP, U2_MAX: U2_MAX, FLUIDO: FLUIDO, SOLIDO: SOLIDO, FONTE: FONTE, ABERTURA: ABERTURA };
})();
if (typeof module !== 'undefined') module.exports = LBM;
