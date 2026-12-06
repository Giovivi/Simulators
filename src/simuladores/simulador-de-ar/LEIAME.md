# Simulador de ar

Simulador interativo de escoamento de ar em duas dimensões, baseado no método de Lattice Boltzmann (LBM). Faz parte do aplicativo Simuladores e é aberto pela tela inicial do aplicativo. Não usa bibliotecas externas nem acesso à internet.

Com ele dá para:

- desenhar saídas de ar em qualquer lugar e direção, com velocidade, temperatura, formato (jato ou difuso), perfil, rajadas e turbulência próprios;
- desenhar aberturas por onde o ar sai, paredes, vãos de porta e janela, círculos, retângulos giráveis e arredondados, polígonos e formas à mão livre;
- abrir e fechar portas, janelas e saídas de ar;
- ajustar a largura e a altura do domínio em metros, mantendo os objetos ou escalando a cena inteira, com réguas em metros nas bordas da visualização e a posição do cursor;
- importar a imagem de uma planta, que fica de fundo com o mapa de cores por cima;
- importar a silhueta de um veículo e medir os coeficientes de arrasto e de sustentação em túnel de vento;
- ver velocidade, pressão, vorticidade e temperatura, com partículas, linhas de corrente, vetores e média no tempo;
- medir num ponto com a sonda (série temporal, frequência dominante e número de Strouhal), guardar resultados lado a lado e exportar imagem, CSV e a cena em JSON.

## Arquivos

| Arquivo | Conteúdo |
|---|---|
| `index.html`, `estilo.css` | página e estilo |
| `js/lbm.js` | núcleo numérico: D2Q9 com colisão TRT, LES de Smagorinsky, temperatura em D2Q5, empuxo e contornos |
| `js/cena.js` | elementos da cena em metros, conversão de unidades e rasterização na grade |
| `js/motor.js` | motor de cálculo: guarda o estado do LBM, avança os passos e devolve os campos à interface |
| `js/trabalhador.js` | Web Worker que roda o motor fora da linha de execução da interface |
| `js/execucao.js` | cria o Worker ou, se não for possível, roda o motor na própria página |
| `js/cenarios.js` | cenários prontos |
| `js/visual.js` | campos derivados, mapas de cor, linhas de corrente e partículas |
| `js/dominio.js` | mudança de tamanho do domínio e réguas em metros |
| `js/app.js` | interface: ferramentas, painel, pedidos de passos ao motor e desenho |
| `../../comum/plataforma.js` | funções compartilhadas do aplicativo: salvar arquivos e pedir valores numéricos |
| `capa.png` | imagem do cartão na tela inicial |
| `validacao/benchmark.js` | validação do escoamento (Schäfer e Turek, 1996), roda com Node.js |
| `validacao/cavidade-termica.js` | validação da temperatura e do empuxo (de Vahl Davis, 1983), roda com Node.js e no CI |
| `validacao/motor.js` | confere que o motor separado dá o mesmo resultado, bit a bit, que o cálculo direto |

## 1. Modelo físico

O ar é tratado como fluido newtoniano incompressível. Valem a continuidade e o balanço de quantidade de movimento (Navier-Stokes):

$$\nabla\cdot\mathbf u = 0,\qquad \frac{\partial \mathbf u}{\partial t} + (\mathbf u\cdot\nabla)\mathbf u = -\frac{1}{\rho_0}\nabla p + \nu\nabla^2\mathbf u + \mathbf f .$$

A hipótese de incompressibilidade é adequada para número de Mach $Ma = U/c \lesssim 0{,}3$. No ar a 20 °C ($c \approx 343$ m/s), isso vale até cerca de 100 m/s, o que inclui o vento de furacão do cenário pronto.

A temperatura é transportada por advecção e difusão:

$$\frac{\partial T}{\partial t} + \mathbf u\cdot\nabla T = \alpha\nabla^2 T .$$

Quando a gravidade está ligada, o empuxo entra pela aproximação de Boussinesq, $\mathbf f = -\beta (T - T_0)\,\mathbf g$, com $\beta = 1/T_0$ (gás ideal, $T_0$ em kelvin). Essa aproximação vale para $\beta\,\Delta T \ll 1$, o que dá diferenças de algumas dezenas de kelvin em torno da temperatura ambiente. Na vista de cima (plantas) a gravidade fica perpendicular ao plano e deve ser desligada.

### 1.1 Temperatura do ambiente e propriedades do ar

A temperatura do ambiente $T_0$, ajustada no painel "Ar do ambiente", tem três papéis:

1. é a temperatura inicial de todo o ar do domínio. Ao mudá-la, o escoamento é reiniciado, o que permite definir a sala a 30 °C, por exemplo, e então ligar uma saída de ar a 17 °C;
2. é a temperatura de referência da aproximação de Boussinesq, em torno da qual o empuxo é calculado;
3. é a temperatura das saídas de ar e das superfícies que não têm temperatura própria.

As propriedades do ar seco a 1 atm ($p = 101\,325$ Pa) são calculadas em $T_0$. A densidade vem da equação dos gases ideais, $\rho = p/(R T)$, com $R = 287{,}05$ J/(kg·K). A viscosidade dinâmica e a condutividade térmica seguem a lei de Sutherland (1893), com as constantes de White (2006, Tabela 1-2):

$$\mu = \mu_0\left(\frac{T}{T_r}\right)^{3/2}\frac{T_r + S_\mu}{T + S_\mu},\qquad k = k_0\left(\frac{T}{T_r}\right)^{3/2}\frac{T_r + S_k}{T + S_k},$$

com $T_r = 273$ K, $\mu_0 = 1{,}716\times10^{-5}$ Pa·s, $S_\mu = 111$ K, $k_0 = 0{,}0241$ W/(m·K) e $S_k = 194$ K. Daí $\nu = \mu/\rho$ e $\alpha = k/(\rho c_p)$, com $c_p = 1006$ J/(kg·K), praticamente constante nessa faixa de temperatura. A 20 °C, isso dá $\rho = 1{,}204$ kg/m³, $\nu = 1{,}51\times10^{-5}$ m²/s, $\alpha = 2{,}12\times10^{-5}$ m²/s e $Pr = 0{,}71$. Entre -20 e 50 °C, os valores ficam a menos de 2 % dos tabelados por Incropera et al. (2007, Tabela A.4).

As propriedades são avaliadas uma vez, em $T_0$, e valem para todo o domínio. A variação de $\nu$ e $\alpha$ com a temperatura local, dentro de um jato frio, por exemplo, é desprezada, o que é coerente com a aproximação de Boussinesq (Gray e Giorgini, 1976). O painel de grandezas mostra $\beta\,\max|T - T_0|$, a maior variação relativa de densidade, e a destaca acima de 0,1 (cerca de 30 K de diferença em relação ao ambiente). Para o ar, Gray e Giorgini (1976) estimam que o erro da aproximação chega a cerca de 10 % com diferenças dessa ordem.

No mapa de temperatura, a escala de cores vai da menor à maior temperatura imposta (ar inicial, saídas de ar e superfícies). Como não há fontes de calor no interior do ar, a temperatura fica entre esses extremos (princípio do máximo da equação de advecção-difusão), e as cores mantêm o mesmo significado ao longo da simulação.

Se o cenário ou a pessoa definir outro fluido em "Fluido e domínio" (outra viscosidade ou outro Reynolds), mudar $T_0$ não altera esse fluido, e o painel avisa que as propriedades em uso não são as do ar naquela temperatura.

## 2. Método numérico

### 2.1 Lattice Boltzmann D2Q9

O LBM resolve a equação de Boltzmann discretizada em 9 velocidades ($\mathbf e_k$) numa grade quadrada. A cada passo há uma colisão local e uma propagação para os vizinhos (Qian, d'Humières e Lallemand, 1992):

$$f_k(\mathbf x + \mathbf e_k\Delta t, t+\Delta t) = f_k(\mathbf x,t) + \Omega_k + S_k ,$$

$$f_k^{eq} = w_k\,\rho\left[1 + \frac{\mathbf e_k\cdot\mathbf u}{c_s^2} + \frac{(\mathbf e_k\cdot\mathbf u)^2}{2c_s^4} - \frac{\mathbf u^2}{2c_s^2}\right],\qquad c_s^2 = \tfrac13 .$$

A expansão de Chapman-Enskog mostra que os momentos $\rho = \sum f_k$ e $\rho\mathbf u = \sum f_k\mathbf e_k$ obedecem às equações de Navier-Stokes com pressão $p = c_s^2\rho$ e viscosidade $\nu = c_s^2(\tau - \tfrac12)\Delta t$. O erro de compressibilidade é de ordem $Ma^2$ (Krüger et al., 2017, cap. 4; Chen e Doolen, 1998).

**Armazenamento em 32 bits.** As populações ficam em memória como números de ponto flutuante de 32 bits (cerca de 7 algarismos significativos). Como $f_k = w_k + O(Ma) + O(\rho - 1)$, guardar $f_k$ diretamente gastaria quase toda a mantissa com a parte constante $w_k$, e o que interessa, o desvio causado pelo escoamento, ficaria com erro de arredondamento proporcional a $w_k$. Por isso o simulador guarda só o desvio em relação ao equilíbrio do ar parado ($\rho_0 = 1$, $\mathbf u = 0$):

$$\tilde f_k = f_k - w_k,\qquad \rho = 1 + \sum_k \tilde f_k,\qquad \rho\mathbf u = \sum_k \tilde f_k\,\mathbf e_k ,$$

$$\tilde f_k^{eq} = w_k\left[(\rho - 1) + \rho\left(\frac{\mathbf e_k\cdot\mathbf u}{c_s^2} + \frac{(\mathbf e_k\cdot\mathbf u)^2}{2c_s^4} - \frac{\mathbf u^2}{2c_s^2}\right)\right].$$

A colisão só usa diferenças $f_k - f_k^{eq}$, que não mudam, e as contas de cada passo são feitas em 64 bits; o arredondamento acontece apenas ao guardar o resultado. O erro passa a ser relativo ao próprio desvio, sem custo de memória nem de desempenho (Skordos, 1993; Lehmann et al., 2022). No caso de validação da seção 4, comparado com o mesmo cálculo guardado em 64 bits, o erro relativo do campo de velocidade após 2 s caiu de $2{,}8\times10^{-6}$ para $3{,}6\times10^{-7}$, e o de $\rho - 1$ (pressão relativa) de $8{,}2\times10^{-6}$ para $7{,}5\times10^{-7}$. Com velocidade de rede quatro vezes menor, situação em que o desvio é menor e o arredondamento pesa mais, os erros caíram de $3{,}7\times10^{-5}$ para $2{,}3\times10^{-7}$ (velocidade) e de $4{,}8\times10^{-4}$ para $1{,}2\times10^{-5}$ ($\rho - 1$).

### 2.2 Colisão TRT

A colisão usa dois tempos de relaxação (TRT), um para a parte par e outro para a parte ímpar das populações (Ginzburg, Verhaeghe e d'Humières, 2008):

$$\Omega_k = -\omega^+ (f_k^+ - f_k^{eq+}) - \omega^- (f_k^- - f_k^{eq-}),\qquad \omega^+ = 1/\tau,\quad \Lambda = \Big(\tfrac{1}{\omega^+} - \tfrac12\Big)\Big(\tfrac{1}{\omega^-} - \tfrac12\Big) = \tfrac14 .$$

Com $\Lambda = 1/4$, o esquema é mais estável que o BGK de um só tempo quando $\tau$ se aproxima de 1/2.

### 2.3 Turbulência: LES de Smagorinsky

Na escala de salas, carros e casas, o número de Reynolds do ar real passa de $10^5$ e a grade não resolve as menores escalas. O modelo de Smagorinsky (1963) acrescenta uma viscosidade turbulenta $\nu_t = (C_s\Delta)^2|\bar S|$, calculada localmente pelo tensor de não equilíbrio (Hou et al., 1996):

$$\tau_{ef} = \tfrac12\left(\tau_0 + \sqrt{\tau_0^2 + 18\sqrt2\,C_s^2\,|\Pi^{neq}|/\rho}\right),\qquad \Pi^{neq}_{\alpha\beta} = \sum_k e_{k\alpha}e_{k\beta}(f_k - f_k^{eq}) .$$

O padrão é $C_s = 0{,}18$, ajustável no painel. A simulação é 2D, e a turbulência 2D tem dinâmica diferente da 3D (cascata inversa de energia). Por isso os vórtices simulados tendem a ser maiores e a durar mais que os reais.

### 2.4 Temperatura (D2Q5) e empuxo

A temperatura usa uma segunda distribuição com 5 velocidades e equilíbrio $g_k^{eq} = w_k T(1 + 3\,\mathbf e_k\cdot\mathbf u)$, com $\alpha = c_s^2(\tau_T - \tfrac12)$ (Krüger et al., 2017, cap. 8). O empuxo entra pelo termo de força de Guo, Zheng e Shi (2002a), com a correção de meio passo na velocidade, $\mathbf u = (\sum f_k\mathbf e_k + \tfrac12\mathbf F)/\rho$:

$$S_k = w_k\left[\frac{\mathbf e_k\cdot\mathbf F}{c_s^2}\Big(1 - \frac{\omega^-}{2}\Big) + \Big(\frac{(\mathbf e_k\cdot\mathbf u)(\mathbf e_k\cdot\mathbf F)}{c_s^4} - \frac{\mathbf u\cdot\mathbf F}{c_s^2}\Big)\Big(1 - \frac{\omega^+}{2}\Big)\right] .$$

Na colisão TRT, a parte ímpar do termo de força (a que leva quantidade de movimento) é relaxada com $\omega^-$ e a parte par com $\omega^+$ (Krüger et al., 2017, cap. 6 e 10). Com o fator $(1-\omega^-/2)$ na parte ímpar, a quantidade de movimento recebe exatamente $\mathbf F$ por passo. O termo vale também para a direção de repouso ($k = 0$), o que garante $\sum_k S_k = 0$ e conserva a massa.

### 2.5 Condições de contorno

Todas ficam no meio do link entre uma célula de fluido e a vizinha de contorno:

| Elemento | Condição | Referência |
|---|---|---|
| Parede, obstáculo | bounce-back: $f_k = f_{\bar k}$ (não deslizamento) | Ladd (1994); Ziegler (1993) |
| Saída de ar (fonte) | bounce-back de parede em movimento: $f_k = f_{\bar k} + 6w_k\rho_0\,\mathbf e_k\cdot\mathbf u_w$ | Ladd (1994) |
| Abertura | anti-bounce-back de pressão: $f_k = -f_{\bar k} + 2w_k\rho_w[1 + \tfrac92(\mathbf e_k\cdot\mathbf u)^2 - \tfrac32\mathbf u^2]$, com $\rho_w = 1$ | Krüger et al. (2017), sec. 5.3 |
| Borda livre | reflexão especular (desliza sem atrito), para imitar campo aberto | |
| Temperatura imposta | anti-bounce-back: $g_k = -g_{\bar k} + 2w_kT_w$ | Krüger et al. (2017), cap. 8 |
| Parede isolada | bounce-back de $g$ (fluxo de calor nulo) | |

Uma saída de ar desenhada no meio do ar funciona como um ventilador fino: empurra o ar de um lado para o outro. Uma saída encostada numa parede funciona como insuflamento. Uma faixa de saída de ar ao longo do chão, na direção do vento, faz o papel de chão móvel (estrada), como no cenário de túnel de vento.

**Controle na interface.** A direção é o ângulo $\theta$ da velocidade imposta, medido no sentido anti-horário a partir do eixo $x$ (0° para a direita, 90° para cima). Ela é independente da orientação do traço: a saída pode soprar inclinada. A seta na tela tem comprimento $\ell = \ell_0 + k\log_2(1 + U)$, com $U$ em m/s, uma escala apenas visual que permite ajustar de brisa a vendaval arrastando a ponta; o valor exato aparece no rótulo e no painel. O painel mostra a inclinação $\varphi$ em relação à perpendicular do traço, a componente perpendicular $U\cos\varphi$ e a vazão volumétrica por metro de profundidade,

$$q = \int_0^L \mathbf u\cdot\mathbf n\,ds ,$$

que é a definição usual de vazão através de uma superfície (White, 2011, cap. 3), aqui por unidade de profundidade porque o domínio é 2D. O cálculo usa o perfil e o leque do difusor e ignora rajadas e turbulência. Para perfil uniforme e jato reto, $q = U L\cos\varphi$; para perfil parabólico, a média é $\tfrac23$ do valor máximo; no difusor com abertura $\pm\alpha$, a média de $\cos$ ao longo do leque dá o fator $\sin\alpha/\alpha$ (com $\alpha$ em radianos). Como referência de velocidades, a escala de Beaufort (WMO, 2018) classifica brisa leve de 1,6 a 3,3 m/s, brisa moderada de 5,5 a 7,9 m/s e ventania de 17,2 a 20,7 m/s.

**Jato e difuso.** No formato difuso, a direção da velocidade varia ao longo da saída, de $-\theta$ a $+\theta$ em torno da direção principal, abrindo o ar em leque. É assim que funcionam as aletas de um difusor.

**Perfis.** O perfil pode ser uniforme, parabólico (duto em regime laminar) ou atmosférico, pela lei de potência $u(z) = U(z/z_{ref})^{0{,}15}$, típica de terreno aberto (Simiu e Scanlan, 1996).

**Turbulência na saída.** É uma flutuação suave no espaço e no tempo, com três modos senoidais de fase aleatória. Serve para quebrar simetrias, mas não reproduz um espectro de turbulência real.

**Camada absorvente.** Perto das aberturas e das entradas de vento nas bordas, o tempo de relaxação cresce até $+0{,}25$ ao longo de 14 células. Isso amortece vórtices e ondas de pressão que chegam à fronteira e evita reflexões e instabilidade com refluxo. É uma técnica usual em LBM, que altera o escoamento só nessa faixa.

### 2.6 Forças e coeficientes

A força sobre cada obstáculo é calculada pela troca de quantidade de movimento nos links de contorno (Ladd, 1994; Mei et al., 2002):

$$\mathbf F = \sum_{\text{links}} 2 f_{\bar k}\,\mathbf e_{\bar k} .$$

Como as populações estão guardadas como desvio, a soma usa $f_{\bar k} = \tilde f_{\bar k} + w_{\bar k}$, em 64 bits.

O resultado é dado por metro de profundidade (N/m). Os coeficientes são $C_D = 2F_x/(\rho U^2 L)$ e $C_L = 2F_y/(\rho U^2 L)$. Para um obstáculo selecionado, $L$ é a sua altura projetada; para o total, é o comprimento característico do painel.

### 2.7 Organização do cálculo

O estado completo do LBM (populações $f_k$ e $h_k$, cerca de 28 números por célula em 32 bits) fica num motor de cálculo (`js/motor.js`) que roda num Web Worker, isto é, numa linha de execução separada da interface. A interface só rasteriza a cena na grade, envia ao motor a grade e os parâmetros de rede e pede lotes de passos. A cada lote, o motor devolve um retrato dos campos macroscópicos ($\rho$, $u$, $v$, $T$) e as forças acumuladas por elemento; os vetores do retrato são transferidos sem cópia e reaproveitados no lote seguinte. Desenho, sondas, média no tempo, partículas e o controle automático do passo de tempo usam esse retrato.

- No modo automático, cada lote dura até 14 ms de cálculo, e o próximo é pedido assim que o anterior chega. A interface desenha a 60 quadros por segundo com o retrato mais recente, mesmo quando um lote demora mais que um quadro. Com passos fixos por quadro, um lote é pedido a cada quadro.
- As operações sobre o estado são as mesmas e na mesma ordem que antes da separação, então o resultado numérico não muda: `validacao/motor.js` roda todos os cenários prontos pelos dois caminhos, incluindo uma reescala de velocidade no meio, e compara os campos bit a bit.
- Se o Worker não puder ser criado (por exemplo, com a página aberta direto do disco por `file://`), o mesmo motor roda na linha da interface, como antes. O painel Grandezas mostra qual dos dois modos está em uso.

Próximo passo previsto: dividir a grade em faixas horizontais, uma por Worker. A colisão é local e a propagação só lê vizinhos imediatos, então cada faixa precisa, a cada passo, apenas da linha de fronteira das faixas vizinhas, e o ganho tende a ser proporcional ao número de núcleos enquanto a largura de banda de memória não limita (Krüger et al., 2017, cap. 13). Para os Workers lerem a mesma memória sem cópia, isso exige `SharedArrayBuffer`, que só existe em páginas com isolamento de origem (cabeçalhos `Cross-Origin-Opener-Policy: same-origin` e `Cross-Origin-Embedder-Policy: require-corp`, configuráveis no Tauri 2 em `app.security.headers`). Com um único Worker isso não é necessário, então esses cabeçalhos ainda não foram ativados.

## 3. Unidades e escalas

A grade tem $N_x$ células na largura, então $\Delta x = L_x/N_x$. O passo de tempo é escolhido para que a maior velocidade das saídas de ar, $U_{max}$, corresponda a $u_{rede} = 0{,}08\,f$ em unidades de rede (Mach de rede de cerca de 0,14):

$$\Delta t = \frac{\Delta x\,u_{rede}}{U_{max}},\qquad \nu_{rede} = \nu\frac{\Delta t}{\Delta x^2},\qquad \tau = 3\nu_{rede} + \tfrac12 .$$

O fator $f \le 1$ é reduzido automaticamente quando o ar acelera muito em algum ponto (velocidade de rede acima de 0,17), por exemplo em vãos estreitos ou em quinas.

**Limitador de velocidade.** Como salvaguarda de estabilidade, o núcleo limita a velocidade usada na colisão a $|\mathbf u|^2 \le 0{,}12$ em unidades de rede, isto é, $|\mathbf u| \le 0{,}35$, Mach de rede de cerca de 0,6. Acima disso, $\mathbf u$ é reescalado mantendo a direção. Esse corte não faz parte do método: o equilíbrio passa a ter quantidade de movimento $\rho\mathbf u_{lim} \ne \sum_k f_k\mathbf e_k$, então a colisão deixa de conservar quantidade de movimento na célula, ao contrário do que exige o operador de colisão (Krüger et al., 2017, cap. 3). Ali, e na vizinhança para onde as populações se propagam, o resultado deixa de ser solução de Navier-Stokes. Mesmo antes do corte, com Mach de rede acima de 0,3 o erro de compressibilidade, de ordem $Ma^2$, já não é desprezível. O controle automático do passo de tempo normalmente evita o corte; ele ainda pode ocorrer em transientes entre duas verificações ou quando o fator $f$ já chegou ao limite inferior. O simulador registra as células em que o corte agiu nos últimos 400 passos, marca-as em verde sobre o mapa, mostra um aviso na tela e a linha "Células com velocidade limitada" no painel Grandezas.

**Tamanho do domínio.** A largura $L_x$ e a altura $L_y$ são definidas em metros no painel Tamanho do domínio e escala. Como $N_x$ fica fixo, mudar a largura muda $\Delta x$: um domínio maior com a mesma resolução tem células maiores, e detalhes menores que cerca de $2\Delta x$ deixam de ser resolvidos. Há dois modos:

- *Manter os objetos*: os objetos conservam tamanho e posição em relação ao canto inferior esquerdo (chão e parede da esquerda). Elementos encostados na borda direita ou no teto acompanham essa borda, e os que vão de uma borda à oposta são esticados.
- *Escalar tudo junto*: todas as coordenadas e dimensões, inclusive o comprimento característico $L$, são multiplicadas pelo mesmo fator $k$, mantendo a proporção. Velocidades e propriedades do fluido não mudam, então $Re = UL/\nu$ também é multiplicado por $k$: a cena escalada é geometricamente semelhante à original, mas não dinamicamente semelhante (Fox, McDonald e Pritchard, 2011, cap. 7).

As réguas usam $x$ da esquerda para a direita e a altura $z$ medida a partir da borda de baixo ($z = L_y - y$, pois internamente $y$ cresce para baixo).

Conversões usadas na tela e no CSV:

| Grandeza | Conversão |
|---|---|
| velocidade | $u = u_{rede}\,\Delta x/\Delta t$ |
| pressão relativa | $p - p_0 = \rho_{ar}\,c_s^2(\rho_{rede} - 1)(\Delta x/\Delta t)^2$ |
| vorticidade | $\omega = \omega_{rede}/\Delta t$ (positivo = anti-horário) |
| força por metro | $F = F_{rede}\,\rho_{ar}\Delta x^3/\Delta t^2$ |

**Reynolds simulado.** Para ficar estável, o método exige $\tau \ge \tau_{min}$ (0,51 por padrão; 0,502 no túnel de vento, com LES). Quando a viscosidade do ar real daria $\tau$ menor, a simulação usa a viscosidade efetiva $\nu_{ef} = c_s^2(\tau_{min} - \tfrac12)\Delta x^2/\Delta t$. O painel mostra o Reynolds do fluido real, $Re = UL/\nu$, e o simulado, $Re_{sim} = UL/\nu_{ef}$, destacando quando são diferentes. Por semelhança dinâmica, o resultado corresponde ao $Re_{sim}$. Para chegar mais perto do real, aumente a resolução ou reduza o domínio.

Outros adimensionais exibidos: número de Prandtl $Pr = \nu/\alpha$, número de Richardson $Ri = g\beta\Delta T L/U^2$ (importância do empuxo frente à inércia) e Mach de rede.

## 4. Validação

### 4.1 Escoamento: cilindro em canal

O caso 2D-2 de Schäfer e Turek (1996) é um cilindro de diâmetro $D = 0{,}1$ m num canal de 2,2 × 0,41 m, com entrada parabólica de velocidade média 1 m/s e $Re = 100$. Para rodar:

```
node src/simuladores/simulador-de-ar/validacao/benchmark.js 440 8
```

| Grandeza | Simulador (440 × 82 células, D = 20 células) | Referência |
|---|---|---|
| $C_{D,max}$ | 3,33 | 3,22 a 3,24 |
| $C_{L,max}$ | 1,04 | 0,99 a 1,01 |
| Strouhal $St = fD/U$ | 0,297 | 0,295 a 0,305 |

O Strouhal fica dentro da faixa de referência. Os coeficientes de força ficam cerca de 3 a 4 % acima, um desvio esperado para o bounce-back em escada, que representa a superfície curva com degraus de uma célula (Mei et al., 2002). Com 660 células na largura, o resultado é praticamente o mesmo ($C_{D,max} = 3{,}35$, $St = 0{,}298$).

### 4.2 Temperatura e empuxo: cavidade aquecida

A cavidade quadrada diferencialmente aquecida de de Vahl Davis (1983) é o caso de referência usual para convecção natural. A parede esquerda fica a $T_0 + \Delta T/2$, a direita a $T_0 - \Delta T/2$, o teto e o chão são isolados, todas as paredes são sem deslizamento, a gravidade aponta para baixo e $Pr = 0{,}71$. O escoamento depende só do número de Rayleigh,

$$Ra = \frac{g\beta\Delta T\,H^3}{\nu\alpha} .$$

As velocidades são adimensionalizadas por $\alpha/H$: $u_{max}$ é a maior velocidade horizontal na linha vertical central ($x = H/2$) e $v_{max}$ a maior velocidade vertical na linha horizontal central ($y = H/2$). O número de Nusselt local é $Nu = (H/\Delta T)(u T/\alpha - \partial T/\partial x)$, com $x$ e $T$ dimensionais; $\overline{Nu}$ é a sua média na cavidade e $Nu_0$ a média na parede quente.

No script, as paredes laterais são colunas de células sólidas com temperatura imposta (anti-bounce-back), o teto e o chão são a borda do domínio (bounce-back de $f$ e de $g$), e a velocidade de queda livre $U = \sqrt{g\beta\Delta T H}$ vale $0{,}1\,c_s$ em unidades de rede. Daí $\nu = UH\sqrt{Pr/Ra}$ e $\alpha = \nu/Pr$. A LES fica desligada. O cálculo marcha no tempo até que $\overline{Nu}$ e $u_{max}$ variem menos de $10^{-5}$ (relativo) entre verificações. O fluxo de calor em cada face vertical entre células usa a média de $u$ e $T$ das duas células e diferença central para a condução; nas paredes, o gradiente usa um polinômio de 2º grau que passa pela temperatura da parede (no meio do link) e pelas duas primeiras células. Para rodar:

```
npm run validar:termica          # Ra = 1e3 a 1e6, grades da tabela abaixo
npm run validar:ci               # Ra = 1e3 a 1e5 em grades menores (cerca de 1,5 min), roda em cada PR
```

| $Ra$ | Grandeza | Simulador | Referência | Desvio |
|---|---|---|---|---|
| $10^3$ (64 × 64) | $\overline{Nu}$ | 1,118 | 1,118 | 0,0 % |
| | $Nu_0$ | 1,118 | 1,117 | +0,1 % |
| | $u_{max}$ ($y$) | 3,649 (0,813) | 3,649 (0,813) | 0,0 % |
| | $v_{max}$ ($x$) | 3,697 (0,179) | 3,697 (0,178) | 0,0 % |
| $10^4$ (96 × 96) | $\overline{Nu}$ | 2,246 | 2,243 | +0,1 % |
| | $Nu_0$ | 2,246 | 2,238 | +0,4 % |
| | $u_{max}$ ($y$) | 16,183 (0,823) | 16,178 (0,823) | 0,0 % |
| | $v_{max}$ ($x$) | 19,632 (0,119) | 19,617 (0,119) | +0,1 % |
| $10^5$ (160 × 160) | $\overline{Nu}$ | 4,525 | 4,519 | +0,1 % |
| | $Nu_0$ | 4,526 | 4,509 | +0,4 % |
| | $u_{max}$ ($y$) | 34,754 (0,855) | 34,73 (0,855) | +0,1 % |
| | $v_{max}$ ($x$) | 68,678 (0,066) | 68,59 (0,066) | +0,1 % |

Todos os desvios ficam abaixo de 1 %. A solução de referência foi obtida por diferenças finitas em grades sucessivamente refinadas, com extrapolação de Richardson (de Vahl Davis, 1983). Na solução de referência, $\overline{Nu}$ e $Nu_0$ diferem entre si em até 0,2 %; aqui as duas paredes e todas as linhas verticais dão o mesmo Nusselt, porque o LBM conserva a energia exatamente no regime permanente. O CI usa grades menores (48, 64 e 96 células) e falha se algum desvio passar de 3 % no Nusselt ou de 4 % nas velocidades; nessas grades os desvios ficam abaixo de 0,6 %.

Esta validação mostrou dois erros no termo de força do núcleo, já corrigidos: a parte ímpar era multiplicada por $(1-\omega^+/2)$ em vez de $(1-\omega^-/2)$, o que reduzia o empuxo efetivo pelo fator $1 + (\omega^- - \omega^+)/2$ (de 40 a 70 % a menos nos casos acima), e faltava o termo da direção de repouso, o que fazia a massa crescer cerca de $2\times10^{-8}$ por passo onde havia empuxo. Cenas com gravidade e diferenças de temperatura têm agora correntes de convecção mais fortes que antes da correção.

A separação entre interface e cálculo (seção 2.7) é conferida por um teste próprio, que deve dar resultado idêntico em todos os cenários:

```
node src/simuladores/simulador-de-ar/validacao/motor.js
```

## 5. Limitações

1. **2D.** Tudo é um corte do espaço. Uma planta vista de cima ignora o pé-direito e o que acontece acima e abaixo das janelas. O corte central de um carro ignora o ar que passa pelas laterais. Por isso o $C_D$ do túnel de vento mede o arrasto do perfil por metro de largura e não é igual ao $C_D$ 3D publicado pelos fabricantes, que usa a área frontal. Ele serve para comparar formas entre si nas mesmas condições.
2. **Reynolds.** Em escala de casa ou de carro, o $Re_{sim}$ fica bem abaixo do real (ver seção 3). A turbulência de pequena escala é modelada (LES), não resolvida.
3. **Geometria em escada.** As paredes curvas e diagonais são aproximadas por células. Paredes têm no mínimo cerca de 1,5 célula de espessura, para que o ar não vaze pelas diagonais.
4. **Compressibilidade artificial.** O LBM é levemente compressível. Partidas bruscas geram ondas de pressão; por isso as saídas de ar ligam numa rampa de alguns tempos de travessia acústica do domínio.
5. **Térmica.** Não há radiação, umidade nem condução dentro dos sólidos. Um sólido com temperatura fixa representa uma superfície mantida naquela temperatura.
6. **Contornos.** Aberturas impõem pressão ambiente. A camada absorvente muda o escoamento numa faixa de 14 células junto a elas.
7. **Limitador de velocidade.** Onde o núcleo limita a velocidade (seção 3), a quantidade de movimento não é conservada. Velocidades, pressões e forças nas células marcadas em verde e perto delas não devem ser usadas; reduza a velocidade ou aumente a resolução até o aviso sumir.
8. **Desempenho.** O cálculo roda na CPU, numa única linha de execução separada da interface (seção 2.7). Grades de 300 a 450 células na largura rodam a algumas centenas de passos por segundo num computador comum. Em grades maiores a simulação avança mais devagar, mas a interface continua respondendo.

## 6. Referências

- Chen, S.; Doolen, G. D. (1998). Lattice Boltzmann method for fluid flows. *Annual Review of Fluid Mechanics*, 30, 329-364.
- de Vahl Davis, G. (1983). Natural convection of air in a square cavity: a bench mark numerical solution. *International Journal for Numerical Methods in Fluids*, 3(3), 249-264.
- Fox, R. W.; McDonald, A. T.; Pritchard, P. J. (2011). *Introdução à Mecânica dos Fluidos*. 7. ed. LTC.
- Ginzburg, I.; Verhaeghe, F.; d'Humières, D. (2008). Two-relaxation-time lattice Boltzmann scheme: about parametrization, velocity, pressure and mixed boundary conditions. *Communications in Computational Physics*, 3(2), 427-478.
- Guo, Z.; Zheng, C.; Shi, B. (2002a). Discrete lattice effects on the forcing term in the lattice Boltzmann method. *Physical Review E*, 65, 046308.
- Gray, D. D.; Giorgini, A. (1976). The validity of the Boussinesq approximation for liquids and gases. *International Journal of Heat and Mass Transfer*, 19(5), 545-551.
- Hou, S.; Sterling, J.; Chen, S.; Doolen, G. D. (1996). A lattice Boltzmann subgrid model for high Reynolds number flows. *Fields Institute Communications*, 6, 151-166.
- Incropera, F. P.; DeWitt, D. P.; Bergman, T. L.; Lavine, A. S. (2007). *Fundamentals of Heat and Mass Transfer*. 6. ed. Wiley.
- Krüger, T.; Kusumaatmaja, H.; Kuzmin, A.; Shardt, O.; Silva, G.; Viggen, E. M. (2017). *The Lattice Boltzmann Method: Principles and Practice*. Springer.
- Ladd, A. J. C. (1994). Numerical simulations of particulate suspensions via a discretized Boltzmann equation. Part 1. Theoretical foundation. *Journal of Fluid Mechanics*, 271, 285-309.
- Lehmann, M.; Krause, M. J.; Amati, G.; Sega, M.; Harting, J.; Gekle, S. (2022). Accuracy and performance of the lattice Boltzmann method with 64-bit, 32-bit, and customized 16-bit number formats. *Physical Review E*, 106, 015308.
- Mei, R.; Yu, D.; Shyy, W.; Luo, L.-S. (2002). Force evaluation in the lattice Boltzmann method involving curved geometry. *Physical Review E*, 65, 041203.
- Qian, Y. H.; d'Humières, D.; Lallemand, P. (1992). Lattice BGK models for Navier-Stokes equation. *Europhysics Letters*, 17(6), 479-484.
- Schäfer, M.; Turek, S. (1996). Benchmark computations of laminar flow around a cylinder. In: Hirschel, E. H. (ed.), *Flow Simulation with High-Performance Computers II*, Notes on Numerical Fluid Mechanics 52, Vieweg, 547-566.
- Simiu, E.; Scanlan, R. H. (1996). *Wind Effects on Structures*. 3. ed. Wiley.
- Skordos, P. A. (1993). Initial and boundary conditions for the lattice Boltzmann method. *Physical Review E*, 48(6), 4823-4842.
- Smagorinsky, J. (1963). General circulation experiments with the primitive equations. I. The basic experiment. *Monthly Weather Review*, 91(3), 99-164.
- Succi, S. (2001). *The Lattice Boltzmann Equation for Fluid Dynamics and Beyond*. Oxford University Press.
- Sutherland, W. (1893). The viscosity of gases and molecular force. *Philosophical Magazine*, 36(223), 507-531.
- White, F. M. (2006). *Viscous Fluid Flow*. 3. ed. McGraw-Hill.
- White, F. M. (2011). *Fluid Mechanics*. 7. ed. McGraw-Hill.
- Williamson, C. H. K. (1996). Vortex dynamics in the cylinder wake. *Annual Review of Fluid Mechanics*, 28, 477-539.
- Ziegler, D. P. (1993). Boundary conditions for lattice Boltzmann simulations. *Journal of Statistical Physics*, 71, 1171-1177.
- WMO (2018). *Guide to Instruments and Methods of Observation* (WMO-No. 8), vol. I, cap. 5 (medição do vento), equivalências da escala de Beaufort. Organização Meteorológica Mundial.
