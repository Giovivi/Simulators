# Simulador de ar

Simulador interativo de escoamento de ar em duas dimensões, baseado no método de Lattice Boltzmann (LBM). Faz parte do aplicativo Simuladores e é aberto pela tela inicial do aplicativo. Não usa bibliotecas externas nem acesso à internet.

Com ele dá para:

- desenhar saídas de ar em qualquer lugar e direção, com velocidade, temperatura, formato (jato ou difuso), perfil, rajadas e turbulência próprios;
- desenhar aberturas por onde o ar sai, paredes, vãos de porta e janela, círculos, retângulos giráveis e arredondados, polígonos e formas à mão livre;
- abrir e fechar portas, janelas e saídas de ar, com fresta sob a porta fechada;
- tratar a cena como um corte de um mundo 3D: pé-direito na planta ou profundidade no corte, altura e peitoril de janelas, objetos mais baixos que o teto, efeito chaminé e pressão do vento nas aberturas (seção 1.2);
- dar massa térmica a paredes, lajes e objetos e potência a pessoas e aparelhos (seção 1.3);
- ajustar a largura e a altura do domínio em metros, mantendo os objetos ou escalando a cena inteira, com réguas em metros nas bordas da visualização e a posição do cursor;
- importar a planta feita no AutoCAD (arquivo DXF) ou num programa de desenho vetorial (SVG), em escala real, escolhendo quais camadas viram paredes;
- desenhar com medidas em metros (comprimento e ângulo do traço, raio, largura e altura) e encaixe na grade da régua e em pontas, cantos e arestas de outros objetos, e digitar a posição de cada objeto;
- importar a imagem de uma planta, que fica de fundo com o mapa de cores por cima;
- importar a silhueta de um veículo e medir os coeficientes de arrasto e de sustentação em túnel de vento;
- ver velocidade, pressão, vorticidade e temperatura, com partículas, linhas de corrente, vetores e média no tempo;
- medir num ponto com a sonda (série temporal, frequência dominante e número de Strouhal), guardar resultados lado a lado e exportar imagem, CSV e a cena em JSON.

## Arquivos

| Arquivo | Conteúdo |
|---|---|
| `index.html`, `estilo.css` | página e estilo |
| `js/lbm.js` | núcleo numérico: D2Q9 com colisão TRT, LES de Smagorinsky, temperatura em D2Q5, empuxo e contornos |
| `js/cena.js` | elementos da cena em metros, conversão de unidades, rasterização na grade e faixa de cada elemento na terceira dimensão |
| `js/termica.js` | massa térmica de paredes, lajes e objetos, cargas internas de calor, efeito chaminé e vento nas aberturas (seções 1.2 e 1.3) |
| `js/motor.js` | motor de cálculo: guarda o estado do LBM, avança os passos e devolve os campos à interface |
| `js/trabalhador.js` | Web Worker que roda o motor fora da linha de execução da interface |
| `js/execucao.js` | cria o Worker ou, se não for possível, roda o motor na própria página |
| `js/cenarios.js` | cenários prontos |
| `js/carros.js` | habitáculos de carros reais em corte (geometria a partir das medidas publicadas) |
| `js/visual.js` | campos derivados, mapas de cor, linhas de corrente e partículas |
| `js/dominio.js` | mudança de tamanho do domínio e réguas em metros |
| `js/vetorial.js` | leitura de plantas DXF e montagem da planta vetorial (seção 2.10) |
| `js/svg.js` | leitura de plantas SVG pelo próprio navegador (seção 2.10) |
| `js/medidas.js` | pontos notáveis dos objetos, encaixe na grade e em objetos, textos de medida |
| `js/objetos.js` | biblioteca de objetos prontos (pessoas, móveis e aparelhos) descritos em 3D (seção 2.11) |
| `js/app.js` | interface: ferramentas, painel, pedidos de passos ao motor e desenho |
| `../../comum/plataforma.js` | funções compartilhadas do aplicativo: salvar arquivos e pedir valores numéricos |
| `capa.png` | imagem do cartão na tela inicial |
| `validacao/benchmark.js` | validação do escoamento (Schäfer e Turek, 1996), roda com Node.js |
| `validacao/cavidade-termica.js` | validação da temperatura e do empuxo (de Vahl Davis, 1983), roda com Node.js e no CI |
| `validacao/motor.js` | confere que o motor separado dá o mesmo resultado, bit a bit, que o cálculo direto |
| `validacao/dxf.js` | confere a leitura de DXF (unidades, camadas, blocos, arcos) e a conversão em sólidos; roda no CI |
| `exemplos/planta-exemplo.dxf` | planta pequena em DXF para testar a importação (gerada por `validacao/dxf.js`) |
| `validacao/resolucao.js` | confere a análise do que a grade enxerga (seção 2.9) em casos com resposta conhecida |
| `validacao/objetos.js` | confere tamanhos, projeções, faixas na terceira dimensão e calor dos objetos prontos (seção 2.11); roda no CI |
| `validacao/terceira-dimensao.js` | confere fresta, efeito chaminé, troca com a laje e balanço de energia (seção 4.4); roda no CI |

## 1. Modelo físico

O ar é tratado como fluido newtoniano incompressível. Valem a continuidade e o balanço de quantidade de movimento (Navier-Stokes):

$$\nabla\cdot\mathbf u = 0,\qquad \frac{\partial \mathbf u}{\partial t} + (\mathbf u\cdot\nabla)\mathbf u = -\frac{1}{\rho_0}\nabla p + \nu\nabla^2\mathbf u + \mathbf f .$$

A hipótese de incompressibilidade é adequada para número de Mach $Ma = U/c \lesssim 0{,}3$. No ar a 20 °C ($c \approx 343$ m/s), isso vale até cerca de 100 m/s, o que cobre com folga todos os cenários prontos (o mais rápido é o túnel de vento, a 30 m/s).

A temperatura é transportada por advecção e difusão:

$$\frac{\partial T}{\partial t} + \mathbf u\cdot\nabla T = \alpha\nabla^2 T .$$

Quando a gravidade está ligada, o empuxo entra pela aproximação de Boussinesq, $\mathbf f = -\beta (T - T_0)\,\mathbf g$, com $\beta = 1/T_0$ (gás ideal, $T_0$ em kelvin). Essa aproximação vale para $\beta\,\Delta T \ll 1$, o que dá diferenças de algumas dezenas de kelvin em torno da temperatura ambiente. Na vista de cima (plantas) a gravidade fica perpendicular ao plano e deve ser desligada.

### 1.1 Temperatura do ambiente e propriedades do ar

A temperatura do ambiente $T_0$, ajustada na seção "Ambiente" do painel, tem três papéis:

1. é a temperatura inicial de todo o ar do domínio. Ao mudá-la, o escoamento é reiniciado, o que permite definir a sala a 30 °C, por exemplo, e então ligar uma saída de ar a 17 °C;
2. é a temperatura de referência da aproximação de Boussinesq, em torno da qual o empuxo é calculado;
3. é a temperatura das saídas de ar e das superfícies que não têm temperatura própria.

As propriedades do ar seco a 1 atm ($p = 101\,325$ Pa) são calculadas em $T_0$. A densidade vem da equação dos gases ideais, $\rho = p/(R T)$, com $R = 287{,}05$ J/(kg·K). A viscosidade dinâmica e a condutividade térmica seguem a lei de Sutherland (1893), com as constantes de White (2006, Tabela 1-2):

$$\mu = \mu_0\left(\frac{T}{T_r}\right)^{3/2}\frac{T_r + S_\mu}{T + S_\mu},\qquad k = k_0\left(\frac{T}{T_r}\right)^{3/2}\frac{T_r + S_k}{T + S_k},$$

com $T_r = 273$ K, $\mu_0 = 1{,}716\times10^{-5}$ Pa·s, $S_\mu = 111$ K, $k_0 = 0{,}0241$ W/(m·K) e $S_k = 194$ K. Daí $\nu = \mu/\rho$ e $\alpha = k/(\rho c_p)$, com $c_p = 1006$ J/(kg·K), praticamente constante nessa faixa de temperatura. A 20 °C, isso dá $\rho = 1{,}204$ kg/m³, $\nu = 1{,}51\times10^{-5}$ m²/s, $\alpha = 2{,}12\times10^{-5}$ m²/s e $Pr = 0{,}71$. Entre -20 e 50 °C, os valores ficam a menos de 2 % dos tabelados por Incropera et al. (2007, Tabela A.4).

As propriedades são avaliadas uma vez, em $T_0$, e valem para todo o domínio. A variação de $\nu$ e $\alpha$ com a temperatura local, dentro de um jato frio, por exemplo, é desprezada, o que é coerente com a aproximação de Boussinesq (Gray e Giorgini, 1976). O painel de grandezas mostra $\beta\,\max|T - T_0|$, a maior variação relativa de densidade, e a destaca acima de 0,1 (cerca de 30 K de diferença em relação ao ambiente). Para o ar, Gray e Giorgini (1976) estimam que o erro da aproximação chega a cerca de 10 % com diferenças dessa ordem.

No mapa de temperatura, a escala de cores vai da menor à maior temperatura imposta (ar inicial, ar de fora, superfícies e saídas de ar). Sem fontes de calor no interior do ar, a temperatura fica entre esses extremos (princípio do máximo da equação de advecção-difusão), e as cores mantêm o mesmo significado ao longo da simulação. Com objetos que têm potência (seção 1.3) esse limite não existe, e a escala acompanha os valores do campo. As paredes com material aparecem na cor da própria temperatura.

Se o cenário ou a pessoa definir outro fluido na seção "Avançado" (outra viscosidade ou outro Reynolds), mudar $T_0$ não altera esse fluido, e o painel avisa que as propriedades em uso não são as do ar naquela temperatura.

### 1.2 Terceira dimensão

O mundo simulado é 3D; a tela mostra um plano. Na seção "Ambiente", em "Terceira dimensão", a cena pode ser:

- **2D ideal**: tudo se estende sem fim para fora do plano. É o caso dos problemas de referência (cilindro em canal, cavidade aquecida, túnel de vento).
- **Planta** (vista de cima): a terceira dimensão é a altura, com extensão $H$ igual ao pé-direito. A gravidade é perpendicular ao plano.
- **Corte** (vista de lado): a terceira dimensão é a profundidade do cômodo, com extensão $H$. A gravidade age no plano.

Na planta e no corte, o campo calculado é a **média do escoamento ao longo da terceira dimensão**, $\bar{\mathbf u}(x,y) = \frac1H\int_0^H \mathbf u\,dz$, a mesma ideia dos modelos promediados na profundidade (de águas rasas) e dos modelos de zonas de ventilação (Etheridge e Sandberg, 1996). A vazão que atravessa uma linha do plano é $Q = H\int \bar{\mathbf u}\cdot\mathbf n\,ds$, e a energia de uma célula é $\rho c_p\,\Delta x^2 H\,\bar T$. Cada elemento ocupa (sólidos) ou deixa aberta (vãos, aberturas e saídas de ar) uma faixa $[z_0, z_1]$ da terceira dimensão: na planta, a altura acima do piso; no corte, a posição na profundidade a partir da face da frente. A fração ocupada é $\phi = (z_1 - z_0)/H$.

**Aberturas parciais.** Uma janela com peitoril, vista de cima, não é uma fresta do piso ao teto: só a fração $\phi$ da altura está aberta. Para o escoamento médio, é como uma placa com um orifício de fração livre $\phi$ num duto de altura $H$. A perda de carga de um orifício de parede delgada, referida à velocidade média na seção inteira, é (Idelchik, 2008, cap. 4)

$$\Delta p = \zeta\,\frac{\rho\bar u^2}{2},\qquad \zeta(\phi) = \frac{\big(1 + 0{,}707\sqrt{1-\phi} - \phi\big)^2}{\phi^2},$$

que vai a zero com $\phi = 1$ e equivale à expansão de Borda-Carnot a partir de uma veia contraída com coeficiente de contração $1/(1 + 0{,}707\sqrt{1-\phi})$. Para frestas ($\phi \to 0$), a vazão pela abertura fica $Q = C_d A\sqrt{2\Delta p/\rho}$ com $C_d \approx 0{,}59$, o valor usual de aberturas de bordas vivas (Etheridge e Sandberg, 1996; ASHRAE, 2021, cap. 16). No cálculo, a perda é uma força de arrasto quadrática $\mathbf F = -\rho c|\mathbf u|\mathbf u$ nas $n$ células da espessura do vão, com $c = \zeta/(2n)$ em unidades de rede, de modo que a soma ao longo do vão dá $\zeta\rho\bar u^2/2$. Na abertura para fora, a faixa tem duas células em volta das células da abertura (vizinhança de 8, para que todo caminho do ar atravesse duas células da faixa); como essa faixa contorna as pontas, $c$ é corrigido pelo quadrado da razão entre a largura da faixa e o comprimento da abertura. A força é tratada de forma implícita, como em modelos de meio poroso no LBM (Guo e Zhao, 2002): com $\mathbf v^* = (\mathbf j + \mathbf F_{outras}/2)/\rho$, a velocidade é $\mathbf u = 2\mathbf v^*/(1 + \sqrt{1 + 2c|\mathbf v^*|})$, estável mesmo nas frestas, em que $c$ chega a $10^5$. A força entra no termo de Guo com as duas componentes.

**Porta fechada com fresta.** Um vão ou uma abertura fechados continuam abertos na fresta junto à base, de altura `fresta` (na planta). Uma porta comum tem cerca de 1 a 2 cm sob a folha. A vazão pela fresta depende da diferença de pressão entre os dois lados, que inclui o vento e o efeito chaminé (abaixo).

**Objetos parciais.** Um objeto mais baixo que o teto (cama, mesa, pessoa) não bloqueia o ar na planta: o ar passa por cima. As células do objeto continuam sendo ar, com a perda de carga do orifício que sobra, $\zeta(1 - \phi)$, repartida pelas $n = D_h/\Delta x$ células, em que $D_h = 4A/P$ é o diâmetro hidráulico da forma do objeto no plano. No corte, o mesmo vale para um objeto mais estreito que a profundidade da sala, que deixa o ar passar ao lado. É uma estimativa da ordem de grandeza da obstrução; a perda real depende da forma 3D. Os objetos da biblioteca (`js/objetos.js`, quando presente) informam a fração ocupada ponto a ponto. O volume do objeto não é descontado do ar.

**Saídas de ar parciais.** A velocidade imposta por uma saída de ar é a média na espessura, $\phi U$, de modo que a vazão é a da saída real, $U$ vezes a sua área.

**Difusão pelas aberturas parciais.** A difusividade efetiva do ar no LBM é maior que a molecular quando $\tau_T$ fica no mínimo (seção 3). Para que essa difusão não troque calor através de uma porta fechada como se ela estivesse aberta, nas células de vãos e objetos parciais a difusividade é multiplicada pela fração aberta: $\tau_{T,i} = \tfrac12 + \phi_{livre}(\tau_T - \tfrac12)$. Nas aberturas para fora, o contorno da temperatura é só advectivo (seção 2.5).

**Efeito chaminé.** Na planta, a gravidade não aparece no plano, mas a pressão do ar muda com a altura: $p(z) = \bar p - \rho g(z - H/2)$, em que $\bar p$ é a pressão média na altura, que o cálculo resolve. Entre dois ambientes de densidades diferentes, a diferença de pressão na altura $z_c$ do centro de uma abertura é, além da diferença de $\bar p$,

$$\Delta p_{ch} = p_B(z_c) - p_A(z_c) = \rho_0\,g\,\beta\,(T_B - T_A)\Big(z_c - \frac H2\Big),$$

com $\beta = 1/T_0$ (aproximação de Boussinesq). Com o cômodo mais quente que o lado de fora, o ar frio entra pelas aberturas baixas e o quente sai pelas altas (ASHRAE, 2021, cap. 16; Etheridge e Sandberg, 1996). No vão entre dois cômodos, $\Delta p_{ch}$ entra como força de corpo nas células do vão; na abertura para fora, como pressão imposta. $T_A$ e $T_B$ são as temperaturas médias de cada cômodo (zona de ar ligada sem passar por um vão), não só do ar junto à abertura, que é o primeiro a mudar quando o ar de fora entra. No corte com gravidade, o efeito chaminé já está no plano; a abertura para fora recebe a pressão hidrostática da coluna de ar de fora, $\rho_0 g\beta(T_{fora} - T_0)z$, em relação à de referência.

**Troca bidirecional por aberturas altas.** Por uma abertura alta entre ambientes de temperaturas diferentes, o ar quente passa por cima num sentido e o frio por baixo no outro, mesmo sem vazão líquida. A média na altura não representa esse par de correntes. Para não perder o calor trocado, nas aberturas com mais de 20 cm de altura (na planta) ele é acrescentado como fonte de calor dos dois lados, com a vazão de troca $Q = \tfrac{C_d}{3}\,W h\sqrt{g\beta|\Delta T|h}$ (Linden, 1999), $C_d = 0{,}6$, $W$ a largura e $h$ a altura da abertura.

**Vento.** Uma abertura para fora recebe a pressão do vento $p = C_p\,\rho U^2/2$, em que $U$ é o vento de referência do Ambiente e $C_p$ é o coeficiente de pressão da fachada (na seleção, "Lado de fora"). Valores típicos para prédios baixos: +0,5 a +0,8 a barlavento, -0,3 a -0,5 a sotavento e cerca de -0,6 nas laterais (ASHRAE, 2021, cap. 24). Assim, a vazão de ventilação resulta do equilíbrio entre a diferença de pressão e as resistências das janelas, da porta e das frestas em série, como no vento real. Antes, a janela soprava uma velocidade imposta, o que dava vazão alta demais. Saídas de ar continuam impondo velocidade, o que é correto para ventiladores e insufladores.

**Medida.** O painel mostra a vazão de cada vão e abertura selecionados, em m³/h, em toda a altura. Na abertura, ela vem da massa que atravessa os links da própria abertura no núcleo; no vão, da velocidade média sobre o traço.

**Atrito no piso e no teto.** A tensão nas superfícies fora do plano, $\tau_w = C_f\rho\bar u^2/2$ em cada uma, dá uma perda $\Delta p/(\rho\bar u^2/2) = 2C_f L/H$ ao longo de um comprimento $L$. Com $C_f \approx 0{,}005$, num cômodo de 5 m e pé-direito de 2,7 m, isso é cerca de 0,02, desprezível diante das perdas nas aberturas, e não foi incluído.

### 1.3 Massa térmica e cargas internas

Paredes, lajes e objetos guardam calor e o trocam com o ar. Num quarto real, a laje e as paredes têm dezenas de vezes a capacidade térmica do ar (10 cm de concreto: $\rho c\,e \approx 2\times10^5$ J/(m² K); coluna de ar de 2,7 m: $3{,}3\times10^3$ J/(m² K)), por isso o ar volta para perto da temperatura das superfícies depois de uma ventilação rápida. O módulo `js/termica.js` cuida disso, atualizado a cada $K$ passos do LBM (intervalo $\Delta t_S \approx 0{,}25$ s, muito menor que as escalas de tempo térmicas, de minutos a horas). Entre duas atualizações, as trocas ficam constantes; a energia que sai de um lado entra exatamente no outro.

**Materiais** (Incropera et al., 2007, Tabelas A.1 e A.3; corpo humano: ASHRAE, 2021, cap. 9):

| Material | $\rho$ (kg/m³) | $c_p$ (J/(kg K)) | $k$ (W/(m K)) |
|---|---|---|---|
| concreto | 2300 | 880 | 1,4 |
| tijolo comum | 1920 | 835 | 0,72 |
| gesso | 800 | 1090 | 0,17 |
| madeira macia | 510 | 1380 | 0,12 |
| vidro | 2500 | 750 | 1,4 |
| espuma, colchão | 70 | 1045 | 0,026 |
| corpo humano | 1000 | 3490 | 0,5 |
| alumínio | 2702 | 903 | 237 |
| aço carbono | 7854 | 434 | 60,5 |
| eletrônico (estimativa) | 1500 | 1000 | 1 |

**Convecção.** O fluxo entre uma superfície e o ar vizinho é $q = h(T_s - T_{ar})$. A camada limite não é resolvida na grade, então $h$ vem de correlação: para superfícies internas com ar parado, a ISO 6946 (2017, anexo C) dá 2,5 W/(m² K) com fluxo horizontal (paredes verticais), 5,0 com fluxo para cima e 0,7 para baixo (piso mais quente que o ar ou teto mais frio, e o inverso). Com o ar em movimento soma-se $4v$, com $v$ a velocidade local em m/s, a mesma dependência que a norma usa na face externa ($h_{ce} = 4 + 4v$). É uma aproximação de convecção mista. Do lado de fora de paredes externas, $R_{se} = 0{,}04$ m² K/W ($h = 25$). Em série com $h$ entra a resistência de meia célula (ou de meio nó) do sólido. Não há radiação entre superfícies: o calor que, num quarto real, vai de uma superfície a outra por radiação aqui passa pelo ar.

**Paredes desenhadas com material.** Um sólido que ocupa toda a espessura e tem material conduz calor por dentro, em 2D nas próprias células da grade, com diferenças finitas explícitas ($\partial T/\partial t = \alpha_s\nabla^2T$, condutividade média harmônica entre materiais) e subpassos dentro do limite de estabilidade. As faces em contato com o ar trocam por convecção; as encostadas na borda do domínio trocam com a temperatura de fora, quando ela é definida.

**Superfícies fora do plano e paredes das bordas.** O piso e o teto (planta) ou as paredes da frente e de trás (corte) não aparecem no plano. Cada célula de ar tem embaixo e em cima uma parede 1D, com 6 nós na espessura, do material e da espessura escolhidos em "Superfícies com massa". O lado de fora é isolado (outro pavimento à mesma temperatura) ou a uma temperatura dada. A área por volume de ar é $1/H$. Do mesmo jeito, as bordas fechadas do domínio podem ser paredes externas, com área por volume $1/\Delta x$ nas células encostadas, trocando com o ar de fora.

**Objetos concentrados.** Um objeto parcial (ou um sólido da espessura inteira sem material, mas com potência ou massa) é um único nó de temperatura, com capacidade $mc_p$ (massa dada ou volume vezes densidade), que troca com o ar das células que ocupa (ou das vizinhas) por convecção, numa área de troca dada ou estimada pela base, pelo topo e pela lateral. O nó é atualizado de forma implícita.

**Cargas internas.** A potência de um objeto (pessoa, notebook, aquecedor) vai direto para o ar, repartida pela área de troca, como as cargas internas de calor sensível do cálculo de carga térmica (ASHRAE, 2021, cap. 18). Uma pessoa sentada em trabalho leve libera cerca de 70 W de calor sensível. O corpo humano regula a própria temperatura, então não tem troca passiva além da potência. Um aparelho com ventilação própria também não esquenta até o equilíbrio por convecção natural, que daria temperaturas irreais.

**Acoplamento com o ar.** As trocas entram no transporte de temperatura (D2Q5) como fonte $S$, em kelvin por passo, repartida pelos pesos, $g_k \leftarrow g_k + w_k S$ (Krüger et al., 2017, cap. 8), com $S = P\,\Delta t/(\rho c_p\,\Delta x^2 H)$. Num domínio 2D ideal, $H = 1$ m e a potência é por metro de profundidade.

**Campos dos elementos** (para quem cria objetos, como a biblioteca de objetos):

| Campo | Onde | Significado |
|---|---|---|
| `cfg.vista` | cena | `'planta'`, `'corte'` ou ausente (2D ideal) |
| `cfg.espessura` | cena | extensão $H$ da terceira dimensão (m) |
| `cfg.Texterna`, `cfg.vento` | cena | temperatura de fora (°C) e vento de referência (m/s) |
| `cfg.Tsuperficies` | cena | temperatura inicial de paredes, lajes e objetos (°C) |
| `cfg.faces` | cena | `[face0, face1]`, cada uma `{ material, esp, externa }`; piso e teto na planta |
| `cfg.paredesBorda` | cena | `{ material, esp }`: bordas fechadas como paredes externas |
| `z0`, `z1` | qualquer elemento | faixa na terceira dimensão (m); padrão: a espessura inteira |
| `fresta` | vão, abertura | altura aberta junto à base quando fechado (m) |
| `cp`, `temp` | abertura | coeficiente de pressão do vento e temperatura do ar de fora |
| `material` | sólido | chave de `Termica.MATERIAIS` |
| `potencia` | sólido | calor sensível entregue ao ar (W) |
| `massa`, `cp` | sólido | massa (kg) e calor específico; sem eles, volume vezes densidade do material |
| `areaTroca` | sólido | área de troca convectiva (m²); sem ela, estimada |
| `tempInicial` | sólido | temperatura inicial do objeto concentrado (°C) |
| `temp` | sólido | superfície com temperatura fixa, como antes; prevalece sobre o material |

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

Todas atuam no link entre uma célula de fluido e a vizinha de contorno. Nas paredes e obstáculos, a posição da superfície ao longo do link é levada em conta (contornos curvos, abaixo); nas demais, a superfície fica no meio do link:

| Elemento | Condição | Referência |
|---|---|---|
| Parede, obstáculo | bounce-back interpolado (não deslizamento na posição real da superfície) | Bouzidi, Firdaouss e Lallemand (2001) |
| Parede sem posição conhecida | bounce-back no meio do link: $f_k = f_{\bar k}$ | Ladd (1994); Ziegler (1993) |
| Saída de ar (fonte) | bounce-back de parede em movimento: $f_k = f_{\bar k} + 6w_k\rho_0\,\mathbf e_k\cdot\mathbf u_w$ | Ladd (1994) |
| Abertura | anti-bounce-back de pressão: $f_k = -f_{\bar k} + 2w_k\rho_w[1 + \tfrac92(\mathbf e_k\cdot\mathbf u)^2 - \tfrac32\mathbf u^2]$, com $\rho_w = 1 + 3p_w/(\rho_{ar}u_c^2)$ e $p_w$ a pressão do vento e do efeito chaminé (seção 1.2) | Krüger et al. (2017), sec. 5.3 |
| Borda livre | reflexão especular (desliza sem atrito), para imitar campo aberto | |
| Temperatura imposta | anti-bounce-back: $g_k = -g_{\bar k} + 2w_kT_w$ | Krüger et al. (2017), cap. 8 |
| Parede isolada | bounce-back de $g$ (fluxo de calor nulo); com material, a troca com a parede entra como fonte de calor (seção 1.3) | |
| Temperatura na abertura | só advectiva: $g_k = g_{\bar k} + (\mathbf e_k\cdot\mathbf u)\,T_{up}$, com $T_{up}$ a temperatura de fora quando o ar entra e a da célula quando sai; o fluxo pelo link é $u_nT_{up}$, sem difusão | |

Uma saída de ar desenhada no meio do ar funciona como um ventilador fino: empurra o ar de um lado para o outro. Uma saída encostada numa parede funciona como insuflamento. Uma faixa de saída de ar ao longo do chão, na direção do vento, faz o papel de chão móvel (estrada), como no cenário de túnel de vento.

**Contornos curvos.** O bounce-back simples coloca a parede sempre no meio do link, de modo que uma superfície curva ou inclinada vira uma escada de degraus de uma célula. O bounce-back interpolado linear de Bouzidi, Firdaouss e Lallemand (2001) usa a fração $q \in (0, 1]$ do link entre o centro da célula de fluido $\mathbf x_f$ e a superfície. Para a população que volta da parede na direção $k$ ($\bar k$ é a direção que aponta para a parede, $f^*$ é o valor após a colisão):

$$f_k(\mathbf x_f, t+1) = \begin{cases} 2q\,f^*_{\bar k}(\mathbf x_f) + (1 - 2q)\,f^*_{\bar k}(\mathbf x_f + \mathbf e_k), & q < \tfrac12,\\[4pt] \dfrac{1}{2q}\,f^*_{\bar k}(\mathbf x_f) + \Big(1 - \dfrac{1}{2q}\Big)\,f^*_{k}(\mathbf x_f), & q \ge \tfrac12 .\end{cases}$$

Com $q = \tfrac12$ as duas fórmulas voltam ao bounce-back simples. Os coeficientes ficam entre 0 e 1, então o esquema não amplifica perturbações. O erro de posição da parede passa de primeira para segunda ordem em $\Delta x$ em superfícies curvas (Bouzidi et al., 2001; Krüger et al., 2017, cap. 11). A interpolação não conserva massa exatamente, o que não pesa em escoamentos abertos como os dos cenários.

O valor de $q$ é calculado ao montar a grade, por bisseção ao longo de cada link, com o mesmo teste de ocupação da rasterização. Por isso vale para todos os sólidos: círculos, retângulos arredondados, polígonos, traços à mão livre e silhuetas importadas (nestas, a superfície é a borda da imagem na resolução em que foi importada). Quando não há como interpolar, o link volta ao meio do link: se o centro da célula de fluido está dentro de um sólido (vão aberto numa parede) ou se $q < \tfrac12$ e a segunda célula de fluido $\mathbf x_f + \mathbf e_k$ não existe (frestas de uma célula). Saídas de ar, aberturas e a temperatura continuam no meio do link. A opção pode ser desligada na seção "Avançado" do painel para comparar com a escada.

**Controle na interface.** A direção é o ângulo $\theta$ da velocidade imposta, medido no sentido anti-horário a partir do eixo $x$ (0° para a direita, 90° para cima). Ela é independente da orientação do traço: a saída pode soprar inclinada. A seta na tela tem comprimento $\ell = \ell_0 + k\log_2(1 + U)$, com $U$ em m/s, uma escala apenas visual que permite ajustar de brisa a vendaval arrastando a ponta; o valor exato aparece no rótulo e no painel. O painel mostra a inclinação $\varphi$ em relação à perpendicular do traço, a componente perpendicular $U\cos\varphi$ e a vazão volumétrica por metro de profundidade,

$$q = \int_0^L \mathbf u\cdot\mathbf n\,ds ,$$

que é a definição usual de vazão através de uma superfície (White, 2011, cap. 3), aqui por unidade de profundidade porque o domínio é 2D. O cálculo usa o perfil e o leque do difusor e ignora rajadas e turbulência. Para perfil uniforme e jato reto, $q = U L\cos\varphi$; para perfil parabólico, a média é $\tfrac23$ do valor máximo; no difusor com abertura $\pm\alpha$, a média de $\cos$ ao longo do leque dá o fator $\sin\alpha/\alpha$ (com $\alpha$ em radianos). Como referência de velocidades, a escala de Beaufort (WMO, 2018) classifica brisa leve de 1,6 a 3,3 m/s, brisa moderada de 5,5 a 7,9 m/s e ventania de 17,2 a 20,7 m/s.

**Jato e difuso.** No formato difuso, a direção da velocidade varia ao longo da saída, de $-\theta$ a $+\theta$ em torno da direção principal, abrindo o ar em leque. É assim que funcionam as aletas de um difusor.

**Perfis.** O perfil pode ser uniforme, parabólico (duto em regime laminar) ou atmosférico, pela lei de potência $u(z) = U(z/z_{ref})^{0{,}15}$, típica de terreno aberto (Simiu e Scanlan, 1996).

**Turbulência na saída.** É uma flutuação suave no espaço e no tempo, com três modos senoidais de fase aleatória. Serve para quebrar simetrias, mas não reproduz um espectro de turbulência real.

**Camada absorvente.** Perto das aberturas e das entradas de vento nas bordas, o tempo de relaxação cresce até $+0{,}25$ ao longo de 14 células. Isso amortece vórtices e ondas de pressão que chegam à fronteira e evita reflexões e instabilidade com refluxo. É uma técnica usual em LBM, que altera o escoamento só nessa faixa.

### 2.6 Forças e coeficientes

A força sobre cada obstáculo é calculada pela troca de quantidade de movimento nos links de contorno (Ladd, 1994; Mei et al., 2002):

$$\mathbf F = \sum_{\text{links}} \mathbf e_{\bar k}\left[f^*_{\bar k}(\mathbf x_f) + f_k(\mathbf x_f, t+1)\right] ,$$

em que a soma percorre os links entre fluido e obstáculo, $f^*_{\bar k}$ é a população que sai do fluido em direção à parede e $f_k$ a que volta dela. No bounce-back simples as duas são iguais e o termo vira $2f_{\bar k}\mathbf e_{\bar k}$; com contornos curvos, $f_k$ vem da interpolação (Mei et al., 2002).

Como as populações estão guardadas como desvio, a soma usa $f_{\bar k} = \tilde f_{\bar k} + w_{\bar k}$, em 64 bits.

O resultado é dado por metro de profundidade (N/m). Os coeficientes são $C_D = 2F_x/(\rho U^2 L)$ e $C_L = 2F_y/(\rho U^2 L)$. Para um obstáculo selecionado, $L$ é a sua altura projetada; para o total, é o comprimento característico do painel.

### 2.7 Organização do cálculo

O estado completo do LBM (populações $f_k$ e $h_k$, cerca de 28 números por célula em 32 bits) fica num motor de cálculo (`js/motor.js`) que roda num Web Worker, isto é, numa linha de execução separada da interface. A interface só rasteriza a cena na grade, envia ao motor a grade e os parâmetros de rede e pede lotes de passos. A cada lote, o motor devolve um retrato dos campos macroscópicos ($\rho$, $u$, $v$, $T$) e as forças acumuladas por elemento; os vetores do retrato são transferidos sem cópia e reaproveitados no lote seguinte. Desenho, sondas, média no tempo, partículas e o controle automático do passo de tempo usam esse retrato.

- Na velocidade Máxima, cada lote dura até 14 ms de cálculo, e o próximo é pedido assim que o anterior chega. A interface desenha a 60 quadros por segundo com o retrato mais recente, mesmo quando um lote demora mais que um quadro. Com passos fixos por quadro, um lote é pedido a cada quadro.
- As operações sobre o estado são as mesmas e na mesma ordem que antes da separação, então o resultado numérico não muda: `validacao/motor.js` roda todos os cenários prontos pelos dois caminhos, incluindo uma reescala de velocidade no meio, e compara os campos bit a bit.
- Se o Worker não puder ser criado (por exemplo, com a página aberta direto do disco por `file://`), o mesmo motor roda na linha da interface, como antes. O painel Grandezas mostra qual dos dois modos está em uso.

Próximo passo previsto: dividir a grade em faixas horizontais, uma por Worker. A colisão é local e a propagação só lê vizinhos imediatos, então cada faixa precisa, a cada passo, apenas da linha de fronteira das faixas vizinhas, e o ganho tende a ser proporcional ao número de núcleos enquanto a largura de banda de memória não limita (Krüger et al., 2017, cap. 13). Para os Workers lerem a mesma memória sem cópia, isso exige `SharedArrayBuffer`, que só existe em páginas com isolamento de origem (cabeçalhos `Cross-Origin-Opener-Policy: same-origin` e `Cross-Origin-Embedder-Policy: require-corp`, configuráveis no Tauri 2 em `app.security.headers`). Com um único Worker isso não é necessário, então esses cabeçalhos ainda não foram ativados.

### 2.8 Velocidade da simulação e tempo real

O seletor Velocidade, ao lado de Pausar, define quantos segundos simulados devem passar a cada segundo real (a meta). O passo de tempo físico $\Delta t$ é sempre o da seção 3; a meta só muda quantos passos são calculados por segundo, então a física é a mesma em qualquer opção.

- *Tempo real (1×), 2×, 10×, 60×*: a cada pedido, a interface calcula quanto tempo simulado falta para acompanhar o relógio, $t_{falta} = t_{ref} + m\,(t_{real} - t_{real,ref}) - t$, e pede $\lfloor t_{falta}/\Delta t \rfloor$ passos (até 14 ms de cálculo por lote). Se o cálculo fica para trás mais que 0,25 s de relógio, a referência é reposicionada, para que a simulação não dispare tentando recuperar o atraso depois de uma pausa ou de uma troca de cena.
- *Máxima*: o mais rápido que o computador consegue, como antes.
- *1, 3 ou 10 passos por quadro*: avanço fixo, útil para acompanhar devagar o início do escoamento.

O cronômetro (canto superior direito) mostra sempre a razão realmente atingida, medida pelo relógio, e ao lado a meta; abaixo de 90 % da meta, a linha fica amarela. O painel Grandezas mostra a *capacidade do cálculo*: passos por segundo de cálculo vezes $\Delta t$, isto é, a razão que a opção Máxima atingiria.

**Por que a simulação costuma ser mais lenta que o tempo real.** O método é explícito e o passo de tempo está preso ao tamanho da célula pelo Mach de rede (escala acústica, Krüger et al., 2017, cap. 7): $\Delta t = \Delta x\,u_{rede}/U_{max}$. Para avançar um segundo simulado são necessários $1/\Delta t$ passos sobre $N_x N_y$ células, e, como $N_y \propto N_x$ e $\Delta t \propto \Delta x \propto 1/N_x$, o custo de um segundo simulado cresce com $N_x^3$. Medições num núcleo de CPU (Node.js, mesma rotina do Worker):

| Cenário | Grade | $\Delta t$ | Capacidade |
|---|---|---|---|
| Sala com ar-condicionado | 300 × 168 | 0,44 ms | 0,09× |
| Sala com ar-condicionado | 160 × 90 | 0,83 ms | 0,65× |
| Sala com ar-condicionado | 120 × 67 | 1,11 ms | 1,6× |
| Sala com ar-condicionado | 96 × 54 | 1,39 ms | 3,1× |
| Carro: VW Golf | 288 × 129 | 0,18 ms | 0,08× |
| Carro: VW Golf | 144 × 64 | 0,36 ms | 0,9× |

Os números dependem do computador; a tendência $N_x^3$ não.

**Alavancas e o que cada uma custa.**

1. *Resolução.* É a alavanca maior: metade das células na largura dá cerca de 8 vezes mais velocidade. Quando a meta não é alcançada, um aviso propõe $N_x' = N_x\,[C/(1{,}15\,m)]^{1/3}$ (com 15 % de folga para o custo fixo de cada lote, arredondado para baixo a múltiplo de 8, mínimo de 48), em que $C$ é a capacidade medida e $m$ a meta, e diz o que se perde. A troca nunca é automática e reinicia o ar. O custo físico: detalhes menores que cerca de $2\Delta x'$ deixam de ser resolvidos (frestas, saídas de ar estreitas; o aviso conta as saídas que ficariam com menos de 4 células), e, com $\tau$ no mínimo, a viscosidade efetiva $\nu_{ef} = c_s^2(\tau_{min}-\tfrac12)\,\Delta x\,U_{max}/u_{rede}$ cresce proporcionalmente a $\Delta x$, de modo que o $Re_{sim}$ cai na mesma proporção (seção 3).

   O seletor **Qualidade**, ao lado de Velocidade, aplica a mesma alavanca de forma direta: *Precisa* usa a resolução de referência da cena ($N_{x,ref}$, a do cenário ou da cena aberta), *Equilibrada* usa $\tfrac34 N_{x,ref}$ (custo $(3/4)^3 \approx 0{,}42$, cerca de 2,4 vezes mais rápida) e *Rápida* usa $\tfrac12 N_{x,ref}$ (custo $1/8$), arredondadas a múltiplos de 8. As perdas são as mesmas descritas acima; ao trocar, um aviso diz o novo $\Delta x$ e quantas saídas de ar ficaram com menos de 4 células. Escolher a resolução à mão no painel Tamanho do domínio e escala aparece como *Personalizada*. Em cenas com passagens de ar estreitas, a grade grossa pode deixar uma passagem com uma ou duas células; o ar acelera ali até o limite do método e o cálculo fica instável. Nos testes (12 000 passos por cena), isso aconteceu com *Rápida* nos carros Golf e Compass, em que o espaço à frente da saída do painel fica com uma célula; todas as outras combinações de cenário e qualidade ficaram estáveis. Quando a simulação fica instável com qualidade reduzida, ela volta sozinha para a qualidade seguinte, mais fina, e avisa, antes de qualquer ajuste de viscosidade ou de LES. A análise da seção 2.9 marca essa passagem antes de rodar: no Golf com *Rápida*, a região à frente da saída do painel aparece como fresta com menos de 3 células.
2. *Mach de rede.* $\Delta t$ é proporcional a $u_{rede}$ (0,08, Mach de rede 0,14). Subir para cerca de 0,15 (Mach 0,26) quase dobraria a velocidade, mas o erro de compressibilidade, de ordem $Ma^2$, ficaria cerca de 3,5 vezes maior, e o controle automático do passo de tempo (que age a 0,17) passaria a intervir o tempo todo. O ganho é pequeno diante da resolução e mudaria os resultados de validação da seção 4, então não foi adotado.
3. *Escalas de tempo separadas.* O resfriamento de um cômodo é governado pela renovação do ar, com escala $V/Q$ (área do corte dividida pela vazão por metro das saídas; na sala, cerca de 14 m² / 0,42 m²/s ≈ 33 s), e leva alguns desses tempos, enquanto o escoamento evolui na escala $L/U$ de cerca de 1 s. Técnicas que exploram essa separação, como congelar o campo de velocidade e avançar só a temperatura com passos maiores, só valem quando o escoamento não depende da temperatura. Aqui o jato frio afunda por empuxo (número de Richardson no painel Grandezas da ordem de 0,1 a 1), então temperatura e escoamento estão acoplados e essa aproximação mudaria o resultado; não foi usada. Métodos feitos para simular ar em edifícios mais rápido que o tempo real, como o *Fast Fluid Dynamics* (Zuo e Chen, 2009), usam esquemas semi-lagrangianos implícitos com passos grandes, ao custo de difusão numérica maior; seriam outro núcleo numérico, não uma opção deste.
4. *Paralelismo.* Dividir a grade entre vários Workers (seção 2.7) acelera em proporção ao número de núcleos sem mudar a física. É o próximo passo previsto.

### 2.9 O que a grade enxerga

O cálculo não vê a geometria desenhada, e sim a grade: uma célula é sólida quando o seu centro fica dentro de um sólido (seção 2.5). Cada superfície pode, então, ficar deslocada de até $\Delta x/2$, e uma dimensão desenhada $D$ (a largura de um objeto ou de uma fresta, que tem duas superfícies) é representada com erro de até $\Delta x$. Os contornos curvos de Bouzidi corrigem a posição da superfície ao longo de cada link, mas só onde há nós de fluido suficientes para interpolar: com $q < \tfrac12$ eles precisam da segunda célula de fluido $\mathbf x_f + \mathbf e_k$, que não existe numa fresta de uma célula (seção 2.5). O simulador procura, depois de cada mudança na geometria ou na resolução, os detalhes que a grade não representa:

| Detalhe | Critério | Por que importa |
|---|---|---|
| Objeto que sumiu | nenhum centro de célula cai dentro dele | para o cálculo, o objeto não existe |
| Objeto pequeno | maior extensão, em $x$ ou em $y$, menor que 3 células | o erro de até $\Delta x$ passa de 1/3 da dimensão, e a forma (cantos, curvatura) vira um bloco de 1 ou 2 células |
| Objeto partido | as células ocupadas formam mais de um pedaço, ligados também pela diagonal, embora a forma desenhada seja contínua | ligações mais finas que uma célula somem |
| Fresta estreita | região de ar em que não cabe um bloco de 3 × 3 células de ar e que liga pelo menos duas bocas | menos de três nós de fluido de través; o erro de largura passa de 1/3, e a vazão, que num canal estreito em regime viscoso cresce com o cubo da largura ($q = w^3\Delta p/(12\mu L)$; White, 2011, cap. 6), fica muito incerta; o ar também acelera ali, o que eleva o Mach de rede |
| Fresta fechada | o desenho deixa ar em algum de nove pontos do segmento entre os centros de duas células vizinhas, mas as duas são sólidas, e essa passagem ligaria duas bocas | a passagem desaparece para o cálculo |
| Passagem diagonal | duas células de ar ligadas por uma direção diagonal do D2Q9 cujas duas vizinhas ortogonais são sólidas | na propagação, a população diagonal vai direto de uma célula à outra, e o bounce-back só age em links que terminam em célula sólida (Krüger et al., 2017, cap. 5); o sólido deixa o ar passar nesse ponto |

*Bocas* são as regiões de ar mais largas, as saídas de ar e as aberturas encostadas na região. Exigir duas bocas separadas deixa de fora os bolsões sem saída, como um entalhe numa parede ou a cunha entre um círculo e o chão em que ele encosta, onde quase não passa ar. Pedaços do mesmo tipo a até 2 células um do outro contam como uma fresta só, porque uma fenda longa entre dois objetos costuma aparecer em trechos. A largura mínima de 3 células é o limite para que o detalhe exista na grade com erro menor que 1/3; não é um critério de precisão. Para forças com erro de poucos por cento, o cilindro da seção 4.1 precisou de 20 células no diâmetro.

O bloco de 3 × 3 células (uma abertura morfológica do ar por esse bloco) mede a largura nas quatro direções da rede ao mesmo tempo. Num canal alinhado com a grade, frestas de 1 e 2 células são marcadas e as de 3 não. Inclinadas a 45 graus, são marcadas até cerca de 2,5 células de largura desenhada, e às vezes até 3, conforme a posição em relação à grade; com 3,5 células, não são.

**Na tela.** Quando há algum desses detalhes, um aviso diz quantos são e qual é o $\Delta x$, e eles ficam marcados sobre o mapa: frestas estreitas em laranja, frestas fechadas e passagens diagonais em rosa, objetos com um círculo tracejado e o nome do problema. O botão Ignorar esconde o aviso e as marcas até a geometria ou a resolução mudar. A opção **Células da grade**, na seção Visualização, mostra as células como o cálculo as vê (sólido em cinza claro, saídas de ar em verde, aberturas em laranja), sem suavização, com as linhas da grade quando a aproximação permite e, em azul, a forma desenhada; nos traços (parede e desenho livre), a faixa azul tem a espessura que o cálculo usa. No painel de um objeto selecionado aparecem quantas células ele ocupa e a maior extensão em células. O painel Grandezas conta os detalhes na linha "Detalhes abaixo da resolução".

A análise usa a ocupação de cada sólido sem os cortes de vãos e sem a sobreposição de outros elementos (uma parede com porta não conta como partida), e a grade final para as frestas e passagens diagonais. Ela roda na interface, sobre a grade rasterizada, e leva de alguns milissegundos a cerca de 0,1 s nos carros.

### 2.10 Plantas vetoriais (DXF e SVG)

Uma planta feita no AutoCAD entra pelo formato DXF, que é texto aberto e documentado (Autodesk, 2012). O DWG, formato nativo, é fechado e não é lido: no AutoCAD, use *Salvar como* (ou o comando DXFOUT) e escolha DXF; qualquer versão serve, desde que em ASCII. SVG, exportado por Inkscape, Illustrator e por muitos programas de CAD, também é aceito.

**O que é lido.** Do DXF, as entidades planas LINE, LWPOLYLINE e POLYLINE (com trechos em arco, dados pelo bojo $b = \tan(\theta/4)$, em que $\theta$ é o ângulo incluído do arco), ARC, CIRCLE, ELLIPSE e SPLINE (B-spline racional avaliada pelo algoritmo de de Boor; Piegl e Tiller, 1997, cap. 2 e 4), e as inserções de bloco (INSERT), com ponto-base, escala, rotação, espelhamento, matriz de cópias e blocos dentro de blocos. Objetos de um bloco desenhados na camada 0 passam para a camada da inserção, como no AutoCAD. Só o espaço do modelo é usado; as folhas de impressão (espaço do papel) ficam de fora. Textos, cotas, hachuras, imagens e as demais entidades não viram geometria; o aviso da importação diz quantas foram deixadas de lado. Arcos e círculos viram trechos retos de no máximo 10°, o que afasta a corda do arco em no máximo $r(1-\cos 5°) \approx 0{,}004\,r$; numa porta de 0,9 m, 3,4 mm, muito abaixo do tamanho de uma célula. Do SVG, caminhos e formas básicas são medidos pelo próprio navegador (`getTotalLength` e `getPointAtLength`; W3C, 2011), com as transformações dos grupos.

**Escala.** O cabeçalho do DXF guarda a unidade do desenho na variável `$INSUNITS` (4 = milímetro, 5 = centímetro, 6 = metro, 1 = polegada, entre outras), e a planta entra em metros por ela. Quando o arquivo não informa (valor 0, comum em desenhos antigos), a unidade é estimada pelo tamanho: acima de 2000 unidades, milímetros; acima de 200, centímetros; senão, metros, porque uma planta de edificação tem de alguns metros a algumas centenas de metros. O painel mostra a unidade como estimada e permite trocá-la; trocar a unidade ou a largura real escala a cena inteira, como em *Domínio > Escalar a cena*. No SVG, a escala sai da largura com unidade física (mm, cm, in) e do `viewBox`; sem isso, vale o px de 1/96 polegada do CSS e a largura real deve ser acertada à mão.

**Camadas.** Cada camada (layer) tem um de três modos:

- *Linhas*: cada linha vira um sólido de espessura $e$ (escolhida no painel; começa em 15 cm, a espessura de uma parede comum, para que as duas faces de uma parede assim formem um sólido só), isto é, as células cujo centro fica a menos de $\max(e/2;\ 0{,}75\,\Delta x)$ de algum segmento. O mínimo de 1,5 célula é o mesmo da parede desenhada à mão e impede que o ar atravesse um traço diagonal pelas diagonais da rede D2Q9. Uma parede desenhada com as duas faces fica sólida entre elas quando a espessura do traço cobre a distância entre as faces; senão, sobra entre as faces ar parado, sem ligação com o resto, que não muda o escoamento.
- *Preencher*: como *Linhas*, e o interior das formas fechadas (polilinhas fechadas, círculos, elipses) também fica sólido, pela regra par-ímpar: um ponto está dentro se uma semirreta que sai dele cruza as bordas um número ímpar de vezes (Haines, 1994). Assim, uma forma dentro de outra volta a ser vazia, como no estilo *Normal* de detecção de ilhas da hachura do AutoCAD. Serve para pilares e paredes desenhadas como contornos fechados. Uma sala desenhada como contorno fechado na camada das paredes fica cheia nesse modo; nesse caso use *Linhas*.
- *Ignorar*: a camada aparece em cinza, só como referência, sem efeito no ar.

As camadas começam em *Linhas*, exceto as desligadas ou congeladas no arquivo e as que pelo nome parecem anotação, mobiliário ou esquadria (cota, texto, hachura, mobiliário, porta, janela, louças, elétrica, hidráulica, eixos e semelhantes, em português e inglês), que começam em *Ignorar*. Portas e janelas ficam de fora de propósito: a folha e o arco de abertura de uma porta fechariam a passagem que ela representa. Para simular a porta fechada, mude a camada para *Linhas* ou desenhe uma parede no vão. A caixa da planta, que define o domínio (com uma margem de ar de 15 % do maior lado, no mínimo 1 m), considera só as camadas que entram, para que um carimbo ou uma cota longe do desenho não aumentem o domínio.

**Conversão em células.** O teste de ocupação usa um índice em grade uniforme sobre os segmentos (cada balde guarda os segmentos que passam a menos de $e/2$ dele), de modo que plantas com dezenas de milhares de segmentos são rasterizadas em frações de segundo. A posição da parede nos links (contornos curvos, seção 2.5) usa o mesmo teste.

**Conferência.** `validacao/dxf.js` monta um DXF com paredes de duas faces, porta, pilar com canto em arco de polilinha, blocos inseridos com rotação, escala e espelhamento, cotas, texto e uma camada desligada, e confere a unidade, as camadas, a herança da camada 0, a geometria dos blocos (erro de $10^{-12}$ mm), o raio do arco de polilinha, os modos padrão e, na grade do LBM, que o ar da sala chega ao exterior pela porta só quando a camada das portas é ignorada. Roda com `npm run validar:dxf` e no CI.

### 2.11 Objetos prontos (pessoas, móveis e aparelhos)

As categorias *Pessoas*, *Móveis* e *Aparelhos* da barra da esquerda abrem, ao passar o mouse, a lista de modelos. Um clique escolhe o modelo e outro clique na cena o põe ali, em tamanho real.

**Modelo 3D, vista 2D.** O ambiente simulado é tridimensional; só a vista é plana. Por isso cada modelo é descrito em 3D, em metros, por peças simples: caixas, elipsoides e cilindros com eixo paralelo a um dos eixos do objeto (x para a frente, y para o lado, z para cima a partir do piso). Na tela aparece a projeção das peças no plano da vista: na planta (vista de cima), o contorno visto de cima, que pode girar em torno do eixo vertical; no corte (vista vertical), a silhueta vista de lado ou de frente, sempre com a altura na vertical da tela, já que a gravidade fixa o que é para cima. A terceira dimensão, perpendicular à tela, não é descartada: o elemento guarda a faixa total que o objeto ocupa nela (`z0` e `z1`, em metros) e, ponto a ponto, a função `Objetos.faixas` dá os trechos ocupados. Na planta, essa dimensão é a altura acima do piso: o tampo de uma escrivaninha ocupa de 0,72 a 0,75 m e, sob ele, o ar passa. No corte, é a profundidade a partir da face da frente do ambiente: o colchão de casal ocupa 1,38 m dela, e os pés da cama, só 8 cm de cada lado. Para uma peça curva, o trecho é a corda da reta perpendicular à tela dentro dela: $2 r_k \sqrt{1 - d^2}$, em que $r_k$ é o semieixo na direção perpendicular e $d$ é a distância ao centro (ou ao eixo do cilindro) normalizada pelos semieixos no plano. `Objetos.fracao` divide o total pela espessura do domínio nessa direção.

**Como o cálculo usa a forma.** Com a vista e a espessura do ambiente definidas (seção 1.2), um objeto que ocupa a espessura inteira vira sólido na projeção; um objeto parcial, como a cama vista de cima, deixa as células como ar com perda de carga, e a fração ocupada em cada célula vem de `Objetos.fracao`, ponto a ponto. Sem vista definida (domínio 2D ideal, extrusão infinita), a projeção inteira é sólida. Os nomes dos campos (`z0`, `z1`, `potencia`, `material`, `massa`, `areaTroca`) são os mesmos usados para qualquer sólido (seção 1.3).

**Onde o objeto fica.** No corte, o objeto desce a partir do ponto clicado até apoiar no piso (a borda de baixo) ou na superfície de outro sólido: para cada coluna de largura $\Delta x$ sob o objeto, o ponto mais baixo dele desce até a primeira célula sólida, e o objeto para no primeiro contato. Assim um notebook clicado acima da mesa fica sobre o tampo, e a pessoa deitada, sobre o colchão. Se o clique cai dentro de um sólido, o objeto sobe até ficar sobre ele. Na planta, aparelhos e a pessoa deitada recebem como altura da base o topo do objeto embaixo do ponto clicado (0,75 m sobre a escrivaninha, 0,62 m sobre a cama). A altura da base, a profundidade e a face que fica de frente para o corte podem ser mudadas no painel.

**Calor.** Pessoas e aparelhos levam a potência sensível $P$ (W), que entra no ar como carga interna, e móveis e aparelhos levam material e massa, que dão massa térmica ao objeto (seção 1.3). O calor latente, isto é, o vapor de água da respiração e da pele, não aquece o ar e fica de fora. Pessoas têm material *corpo*, que regula a própria temperatura: a potência já é todo o calor sensível. A área de troca (`areaTroca`) é a área corporal de cerca de 1,8 m² (fórmula de DuBois) acrescida da roupa e, na pessoa deitada, reduzida à metade exposta ao ar; nos aparelhos, a área externa aproximada. *Temperatura fixa*, se ligada, impõe a temperatura da superfície e prevalece sobre o material.

**Modelos.** Medidas em metros; a base é dada pelas duas medidas horizontais.

| Modelo | Base | Altura | Potência sensível | Fontes |
|---|---|---|---|---|
| Pessoa em pé | 0,56 × 0,32 | 1,70 | 75 W (130 W no total) | estatura perto do percentil 50 de adultos (Tilley, 2002; Panero e Zelnik, 1979); calor: ASHRAE (2017), cap. 18, tab. 1, em pé, atividade leve |
| Pessoa sentada | 0,80 × 0,56 | 1,33 | 70 W (100 W no total) | assento a 0,45 m (Panero e Zelnik, 1979); calor: ASHRAE (2017), cap. 18, tab. 1, sentado, em repouso ou trabalho leve |
| Pessoa deitada | 1,77 × 0,56 | 0,22 | 50 W (70 W no total) | sono: 0,7 met = 40 W/m² (ASHRAE, 2017, cap. 9, tab. 4) × 1,8 m²; parcela sensível estimada |
| Cama de casal | 1,93 × 1,44 | 1,10 (colchão a 0,62) | sem potência | colchão de casal padrão 1,38 × 1,88 m, base box, vão de 0,10 m |
| Cama de solteiro | 1,93 × 0,94 | 1,00 (colchão a 0,62) | sem potência | colchão de solteiro padrão 0,88 × 1,88 m |
| Guarda-roupa | 1,60 × 0,58 | 2,20 | sem potência | |
| Criado-mudo | 0,46 × 0,40 | 0,55 | sem potência | |
| Escrivaninha | 1,20 × 0,60 | 0,75 | sem potência | tampo a 0,75 m (Panero e Zelnik, 1979) |
| Cadeira | 0,45 × 0,45 | 0,90 (assento a 0,45) | sem potência | Panero e Zelnik (1979) |
| Rack de TV | 1,60 × 0,40 | 0,50 | sem potência | |
| Notebook | 0,36 × 0,25 | 0,24 | 30 W (15 a 60 W) | Hosni e Beck (2010) |
| Monitor de 24" | 0,54 × 0,18 | 0,45 | 30 W (20 a 60 W) | Hosni e Beck (2010) |
| Televisor de 50" | 1,12 × 0,22 | 0,73 | 80 W | estimativa a partir de etiquetas de consumo |
| Aquecedor a óleo | 0,60 × 0,26 | 0,65 | 1500 W (potência máxima) | potência nominal |

Os móveis não têm potência; têm o material indicado (madeira ou colchão), que lhes dá massa térmica: guardam calor e trocam com o ar por convecção (seção 1.3). A tela do notebook, inclinada no objeto real, é representada na vertical, porque as peças só podem ficar alinhadas aos eixos.

**Conferência.** `validacao/objetos.js` confere os tamanhos de referência, a projeção na planta e no corte (com o objeto girado), as faixas do tampo da mesa e dos pés da cama, a corda da cabeça (elipsoide) no centro e a 60 % do raio, o apoio do notebook sobre a mesa e os dados de calor (potência, área, material). Roda com `npm run validar:objetos` e no CI.

## 3. Unidades e escalas

O cálculo, a cena salva e a tabela CSV usam unidades do SI: metros, segundos, m/s, Pa e °C para a temperatura. Na seção Visualização, as velocidades podem ser exibidas em km/h (legenda, rótulos na tela, painel e sonda); a conversão é só de exibição, $1\ \text{km/h} = 1000\ \text{m}/3600\ \text{s}$, isto é, o valor em km/h é o valor em m/s multiplicado por 3,6.

A grade tem $N_x$ células na largura, então $\Delta x = L_x/N_x$. O passo de tempo é escolhido para que a maior velocidade das saídas de ar, $U_{max}$, corresponda a $u_{rede} = 0{,}08\,f$ em unidades de rede (Mach de rede de cerca de 0,14):

$$\Delta t = \frac{\Delta x\,u_{rede}}{U_{max}},\qquad \nu_{rede} = \nu\frac{\Delta t}{\Delta x^2},\qquad \tau = 3\nu_{rede} + \tfrac12 .$$

O fator $f \le 1$ é reduzido automaticamente quando o ar acelera muito em algum ponto (velocidade de rede acima de 0,17), por exemplo em vãos estreitos ou em quinas.

**Limitador de velocidade.** Como salvaguarda de estabilidade, o núcleo limita a velocidade usada na colisão a $|\mathbf u|^2 \le 0{,}12$ em unidades de rede, isto é, $|\mathbf u| \le 0{,}35$, Mach de rede de cerca de 0,6. Acima disso, $\mathbf u$ é reescalado mantendo a direção. Esse corte não faz parte do método: o equilíbrio passa a ter quantidade de movimento $\rho\mathbf u_{lim} \ne \sum_k f_k\mathbf e_k$, então a colisão deixa de conservar quantidade de movimento na célula, ao contrário do que exige o operador de colisão (Krüger et al., 2017, cap. 3). Ali, e na vizinhança para onde as populações se propagam, o resultado deixa de ser solução de Navier-Stokes. Mesmo antes do corte, com Mach de rede acima de 0,3 o erro de compressibilidade, de ordem $Ma^2$, já não é desprezível. O controle automático do passo de tempo normalmente evita o corte; ele ainda pode ocorrer em transientes entre duas verificações ou quando o fator $f$ já chegou ao limite inferior. O simulador registra as células em que o corte agiu nos últimos 400 passos, marca-as em verde sobre o mapa, mostra um aviso na tela e a linha "Células com velocidade limitada" no painel Grandezas.

**Tamanho do domínio.** A largura $L_x$ e a altura $L_y$ são definidas em metros na seção "Domínio" do painel. Como $N_x$ fica fixo, mudar a largura muda $\Delta x$: um domínio maior com a mesma resolução tem células maiores, e detalhes menores que cerca de $2\Delta x$ deixam de ser resolvidos. Há dois modos:

- *Manter os objetos*: os objetos conservam tamanho e posição em relação ao canto inferior esquerdo (chão e parede da esquerda). Elementos encostados na borda direita ou no teto acompanham essa borda, e os que vão de uma borda à oposta são esticados.
- *Escalar tudo junto*: todas as coordenadas e dimensões, inclusive o comprimento característico $L$, são multiplicadas pelo mesmo fator $k$, mantendo a proporção. Velocidades e propriedades do fluido não mudam, então $Re = UL/\nu$ também é multiplicado por $k$: a cena escalada é geometricamente semelhante à original, mas não dinamicamente semelhante (Fox, McDonald e Pritchard, 2011, cap. 7).

As réguas usam $x$ da esquerda para a direita e a altura $z$ medida a partir da borda de baixo ($z = L_y - y$, pois internamente $y$ cresce para baixo). As mesmas coordenadas aparecem no grupo Posição do painel e nas medidas mostradas durante o desenho. Ângulos de traços e a rotação do retângulo são medidos no sentido anti-horário a partir do eixo $x$, com $z$ para cima.

**Encaixe ao desenhar.** O encaixe só muda onde a geometria é colocada; não altera o modelo físico. Um ponto a menos de 10 pixels de uma ponta, canto, vértice, centro ou aresta de outro objeto, ou das bordas do domínio, é levado até ele; senão, com a grade ligada, vai para a marca mais próxima, com $x$ e $z$ múltiplos do passo (por padrão, a menor divisão da régua no zoom atual). Ao mover um objeto, o deslocamento é escolhido para que um dos seus pontos notáveis caia no alvo. Mesmo com coordenadas exatas, a simulação enxerga o objeto rasterizado na grade de células de lado $\Delta x$ (seção 2), então posições que diferem menos que $\Delta x$ podem dar o mesmo conjunto de células sólidas.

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

O terceiro argumento escolhe o contorno: `curvo` (padrão) ou `degraus`. Resultados com 8 s de simulação:

| Grandeza | Curvo, D = 20 células (440 × 82) | Degraus, D = 20 células | Curvo, D = 30 células (660 × 123) | Degraus, D = 30 células | Referência |
|---|---|---|---|---|---|
| $C_{D,max}$ | 3,27 | 3,33 | 3,24 | 3,32 | 3,22 a 3,24 |
| $C_{L,max}$ | 0,97 | 1,04 | 0,97 | 1,03 | 0,99 a 1,01 |
| Strouhal $St = fD/U$ | 0,298 | 0,297 | 0,300 | 0,298 | 0,295 a 0,305 |

Com degraus, $C_{D,max}$ fica cerca de 3 % acima da referência e não melhora ao refinar a grade, um desvio típico da superfície em escada (Mei et al., 2002). Com contornos curvos, o erro de $C_{D,max}$ cai para 1 % com D = 20 células e entra na faixa de referência com D = 30. O Strouhal fica dentro da faixa nos dois casos.

$C_{L,max}$ fica cerca de 3 % abaixo da referência com contornos curvos e também não muda ao refinar, o que indica outra fonte de erro além da geometria. Uma candidata é a compressibilidade artificial: com a velocidade de rede reduzida à metade (Mach de rede 0,07), $C_{L,max}$ sobe para 0,98 e $C_{D,max}$ cai para 3,25 com D = 20 células. A boa concordância de $C_{L,max}$ com degraus vinha, provavelmente, em parte de erros que se compensavam.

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

### 4.3 Análise da grade

A análise da seção 2.9 é conferida em casos com resposta conhecida, numa grade de 1 cm: círculo menor que uma célula (some), círculo de 1,6 cm (pequeno), dois quadrados ligados por uma barra de 0,4 cm (partido), frestas entre blocos de 1, 2, 3 e 4 cm alinhadas com a grade (marcadas só as de 1 e 2), frestas a 45 graus de 2 e 4,5 cm em oito posições em relação à grade (marcada em todas e em nenhuma, respectivamente), fresta de 0,4 cm (fechada), blocos sobrepostos e círculo encostado no fundo (sem aviso), círculo a 3 mm do fundo (passagem fechada), entalhe sem saída (sem aviso), fresta entre bloco e borda (marcada), quadrados que se tocam pelo canto (passagem diagonal) e parede fina inclinada (sem passagem, pela espessura mínima de 1,5 célula). Também lista o que a análise encontra em cada cenário e qualidade. Roda no CI:

```
node src/simuladores/simulador-de-ar/validacao/resolucao.js
```

Ela mostrou que, no cenário da sala, o pé da mesa ficava 2 cm abaixo do tampo, deixando uma fresta de uma célula entre os dois; o pé foi estendido até o tampo.

### 4.4 Terceira dimensão e massa térmica

`validacao/terceira-dimensao.js` compara o modelo das seções 1.2 e 1.3 com resultados conhecidos. Roda no CI, em menos de um minuto:

| Caso | Simulado | Referência | Diferença |
|---|---|---|---|
| Fresta de 1 cm sob porta de 0,8 m, $\Delta p = 2{,}4$ Pa (vento) | 33,2 m³/h | 33,8 m³/h, $Q = C_dA\sqrt{2\Delta p/\rho}$, $C_d$ de Idelchik | -1,7 % |
| Efeito chaminé: frestas de 1 cm junto ao piso e ao teto, 20 K de diferença | 27,9 m³/h | 28,2 m³/h, plano neutro a meia altura | -1,1 % |
| Ar a 30 °C e laje de concreto a 20 °C: diferença após 120 s | 8,07 K | 8,08 K, $\exp[-t(h_{piso} + h_{teto})/(
ho c_p H)]$ | -0,2 % |
| Ar e laje isolados: energia total | conservada | - | $< 10^{-5}$ |
| Pessoa de 70 W em cômodo isolado: energia acrescentada | $Pt$ | - | 0,02 % |
| Parede de tijolo com condução e aquecedor de 500 W | $Pt$ | - | 0,04 % |

A vazão de saída no caso do efeito chaminé fica 3 % abaixo da de entrada nos primeiros 20 s, enquanto o cômodo se ajusta. Os resultados das seções 4.1 e 4.2 não mudaram: o núcleo só usa os termos novos (força, arrasto, fonte de calor) quando a cena tem terceira dimensão ou massa térmica.

## 5. Limitações

1. **2D.** O cálculo é feito num plano. Na planta e no corte, a terceira dimensão entra pela média ao longo dela (seção 1.2): perdas de carga das aberturas e dos objetos parciais, efeito chaminé e troca bidirecional por fórmulas da literatura. A estratificação vertical dentro de um cômodo visto de cima (ar quente junto ao teto) e a forma 3D dos jatos não são resolvidas. Os cenários de carro ainda são cortes 2D ideais, que ignoram o ar que passa pelas laterais (ver seção 6.4). Por isso o $C_D$ do túnel de vento mede o arrasto do perfil por metro de largura e não é igual ao $C_D$ 3D publicado pelos fabricantes, que usa a área frontal. Ele serve para comparar formas entre si nas mesmas condições.
2. **Reynolds.** Em escala de casa ou de carro, o $Re_{sim}$ fica bem abaixo do real (ver seção 3). A turbulência de pequena escala é modelada (LES), não resolvida.
3. **Geometria.** Plantas DXF entram como linhas com espessura escolhida, não como paredes com a espessura de projeto; polilinhas com largura própria (código 43) e hachuras não viram sólido; elementos `<use>` e textos do SVG são ignorados; referências externas (xrefs) do DXF não são carregadas. A ocupação dos sólidos é decidida pelo centro de cada célula; os contornos curvos corrigem a posição da superfície no escoamento, mas objetos e frestas com menos de 3 células não são representados (seção 2.9, que os marca na tela). Paredes têm no mínimo cerca de 1,5 célula de espessura, para que o ar não vaze pelas diagonais. Saídas de ar, aberturas e o transporte de temperatura nas paredes seguem em degraus.
4. **Compressibilidade artificial.** O LBM é levemente compressível. Partidas bruscas geram ondas de pressão; por isso as saídas de ar ligam numa rampa de alguns tempos de travessia acústica do domínio.
5. **Térmica.** Não há radiação nem umidade. A convecção nas superfícies usa coeficientes de norma (seção 1.3), não a camada limite resolvida. Objetos parciais são um único nó de temperatura. Um sólido com temperatura fixa representa uma superfície mantida naquela temperatura.
6. **Contornos.** Aberturas impõem a pressão de fora (ambiente, vento e efeito chaminé, seção 1.2), uniforme ao longo da abertura e constante no tempo; não há rajadas nem acoplamento com o escoamento externo em volta do edifício. A camada absorvente muda o escoamento numa faixa de 14 células junto a elas.
7. **Limitador de velocidade.** Onde o núcleo limita a velocidade (seção 3), a quantidade de movimento não é conservada. Velocidades, pressões e forças nas células marcadas em verde e perto delas não devem ser usadas; reduza a velocidade ou aumente a resolução até o aviso sumir.
8. **Desempenho.** O cálculo roda na CPU, numa única linha de execução separada da interface (seção 2.7). Grades de 300 a 450 células na largura rodam a algumas centenas de passos por segundo num computador comum, o que nos cenários de sala e de carro dá cerca de 0,1× o tempo real. Metas maiores pedem grade mais grossa (seção 2.8). Em grades maiores a simulação avança mais devagar, mas a interface continua respondendo.

## 6. Cenários de carros

Os três cenários de carro mostram o habitáculo em corte longitudinal, no plano vertical que passa pelo eixo do banco do motorista: painel, para-brisa, teto, vidro traseiro, bancos, volante e ocupantes. A geometria é gerada em `js/carros.js` a partir das medidas publicadas de cada modelo.

### 6.1 Medidas usadas

| Medida (SAE J1100) | VW Golf GTI, 7ª geração (2021) | Toyota Corolla sedã, 12ª geração (2024) | Jeep Compass, 2ª geração (2024) |
|---|---|---|---|
| Altura total | 1468 mm | 1435 mm | 1646 mm |
| Distância entre eixos | 2631 mm | 2700 mm | 2637 mm |
| Espaço para a cabeça, dianteiro (H61) | 975 mm | 973 mm | 996 mm |
| Espaço para a cabeça, traseiro (H63) | 968 mm | 942 mm | 978 mm |
| Espaço para as pernas, dianteiro (L34) | 1046 mm | 1067 mm | 1046 mm |
| Espaço para as pernas, traseiro (L51) | 904 mm | 884 mm | 973 mm |

Os valores são os da versão norte-americana de cada modelo, publicados em polegadas no padrão SAE J1100 e reunidos pelo iSeeCars (ver referências). O Corolla e o Compass vendidos no Brasil usam a mesma plataforma e carroceria.

### 6.2 Como a geometria é montada

Pela norma SAE J1100, o espaço para a cabeça (H61) é a distância do ponto H (articulação do quadril do manequim de referência) até o forro, medida numa linha inclinada 8° para trás da vertical, mais 102 mm. O espaço para as pernas (L34, L51) é a distância do tornozelo ao ponto H, mais 254 mm. Com isso:

1. o forro fica 35 mm abaixo da altura total (chapa do teto mais forro, estimado);
2. o ponto H do motorista fica abaixo do forro pela distância de H61 menos 102 mm, ao longo da linha de 8°;
3. o assoalho fica abaixo do ponto H pela altura do assento (estimada: 280 mm no Golf, 260 mm no Corolla, 340 mm no Compass, valores típicos de hatch, sedã e SUV);
4. o ponto H traseiro sai do H63 da mesma forma, com o forro um pouco mais baixo atrás da cabeça do motorista (queda estimada de 25 a 55 mm);
5. os tornozelos ficam à distância de L34 e L51 menos 254 mm dos pontos H; o pé do passageiro de trás fica 200 mm atrás do ponto H do motorista, sob o banco da frente (estimado);
6. o para-brisa sai do forro 420 mm à frente do ponto H do motorista, com inclinação estimada por fotos de perfil (60° da vertical no Golf, 62° no Corolla, 57° no Compass). O painel, o volante e os bancos têm medidas típicas.

Os ocupantes têm proporções de um adulto de estatura média: coxa de 440 mm, canela de 450 mm, cabeça com 190 mm de diâmetro, encosto inclinado 25° (27° atrás). A almofada do banco tem a frente 10° mais alta que a parte de trás e o apoio de cabeça acompanha a inclinação do encosto. Até dezembro de 2026, o sólido dos retângulos girados era rasterizado com a rotação no sentido oposto ao do contorno desenhado na tela; nos carros, o encosto aparecia inclinado para a frente. Resultados de cenas de carro salvos antes dessa correção não são comparáveis aos atuais.

Almofadas, encostos e apoios de cabeça são retângulos girados. Em toda a cena, o ângulo de um retângulo é medido no sentido anti-horário, como no painel, e a mesma convenção vale para o desenho na tela e para as células sólidas da grade de cálculo (`Cena.ocupa`).

### 6.3 Condições de cada cenário

| Cenário | Saídas de ar | Temperaturas |
|---|---|---|
| Golf, ar-condicionado após o carro ficar no sol | painel 4 m/s e desembaçador 2 m/s, a 10 °C | ar externo 38 °C; ar interno inicial 47 °C, painel 69 °C e bancos 51 °C, valores medidos por Vanos et al. (2018) após 1 h ao sol; pele 34 °C, roupa 32 °C |
| Corolla, desembaçamento no inverno | desembaçador 4 m/s a 40 °C | ar externo e interno 5 °C; para-brisa 2 °C; pele 34 °C, roupa 25 °C |
| Compass, ventilação com dois ocupantes | painel 4 m/s a 14 °C | ar externo e interno 32 °C; pele 34 °C, roupa 32 °C |

As velocidades ficam na faixa usual de saídas de ventilação de carros, alguns metros por segundo. Arpino et al. (2022) usam vazões de 43 a 432 m³/h numa cabine de carro grande, com metade da vazão no desembaçador quando ele está ligado. O ar sai da cabine por uma abertura na traseira, como nas válvulas de alívio de pressão dos carros reais: na tampa do porta-malas (hatch e SUV) ou numa grade da tampa traseira, rumo ao porta-malas (sedã). Arpino et al. (2022) também põem a saída atrás do banco traseiro.

No Golf, as maiores diferenças em relação ao ar externo (painel a 69 °C e jato a 10 °C contra 38 °C) dão $\beta\,|T - T_0| \approx 0{,}1$, no limite em que a aproximação de Boussinesq ainda é aceitável (seção 1.1).

O jato do desembaçador sai 6° mais inclinado que o vidro: bate nele e segue colado (efeito Coanda), como num bocal real.

### 6.4 Simplificações do corte 2D

- No corte, o tronco, as pernas e os bancos formam barreiras contínuas, como paredes. No carro real o ar passa pelos lados das pessoas e dos bancos. Para não fechar o caminho do ar, a estrutura sob o assento foi omitida e os pés ficam 65 mm acima do assoalho. Sem isso o ar teria de passar por frestas de poucos milímetros e aceleraria de forma irreal.
- O volante aparece como a coluna de direção e dois pontos do aro (em cima e embaixo), que é o que o plano de corte atravessa.
- A saída de ar do painel do lado do motorista está no mesmo plano do motorista. As saídas centrais e as laterais ficam fora do corte.
- Superfícies com temperatura fixa (painel ao sol, para-brisa frio, pele) não trocam calor por radiação nem aquecem ou esfriam com o tempo (seção 5, item 5).
- O Reynolds simulado fica na ordem de $10^3$, contra cerca de $3\times10^5$ no ar real ($U = 4$ m/s, $L \approx 1{,}1$ m) (seção 3). Os jatos espalham mais rápido que no carro.

O resultado serve para ver o caminho do ar e a estratificação térmica na cabine (ar frio acumulado nos pés com o desembaçador, ar quente preso no teto e atrás). Não serve para prever temperaturas exatas.

## 7. Referências

- Arpino, F.; Grossi, G.; Cortellessa, G.; Mikszewski, A.; Morawska, L.; Buonanno, G.; Stabile, L. (2022). Risk of SARS-CoV-2 in a car cabin assessed through 3D CFD simulations. arXiv:2201.09958.
- ASHRAE (2021). *ASHRAE Handbook: Fundamentals*. Atlanta: ASHRAE. Cap. 9 (conforto térmico), 16 (ventilação e infiltração), 18 (cálculo de carga térmica: calor liberado por pessoas) e 24 (escoamento em volta de edifícios: coeficientes de pressão do vento).
- Autodesk (2012). *AutoCAD 2012 DXF Reference*. San Rafael: Autodesk. Seções HEADER (variável $INSUNITS), TABLES (LAYER), BLOCKS e ENTITIES.
- ASHRAE (2017). *ASHRAE Handbook: Fundamentals*. Atlanta: ASHRAE. Cap. 9 (conforto térmico, tab. 4: taxas metabólicas) e cap. 18 (cargas de resfriamento e aquecimento, tab. 1: calor liberado por ocupantes).
- Bouzidi, M.; Firdaouss, M.; Lallemand, P. (2001). Momentum transfer of a Boltzmann-lattice fluid with boundaries. *Physics of Fluids*, 13(11), 3452-3459.
- Chen, S.; Doolen, G. D. (1998). Lattice Boltzmann method for fluid flows. *Annual Review of Fluid Mechanics*, 30, 329-364.
- de Vahl Davis, G. (1983). Natural convection of air in a square cavity: a bench mark numerical solution. *International Journal for Numerical Methods in Fluids*, 3(3), 249-264.
- Etheridge, D.; Sandberg, M. (1996). *Building Ventilation: Theory and Measurement*. Chichester: Wiley.
- Fox, R. W.; McDonald, A. T.; Pritchard, P. J. (2011). *Introdução à Mecânica dos Fluidos*. 7. ed. LTC.
- Ginzburg, I.; Verhaeghe, F.; d'Humières, D. (2008). Two-relaxation-time lattice Boltzmann scheme: about parametrization, velocity, pressure and mixed boundary conditions. *Communications in Computational Physics*, 3(2), 427-478.
- Guo, Z.; Zheng, C.; Shi, B. (2002a). Discrete lattice effects on the forcing term in the lattice Boltzmann method. *Physical Review E*, 65, 046308.
- Guo, Z.; Zhao, T. S. (2002). Lattice Boltzmann model for incompressible flows through porous media. *Physical Review E*, 66, 036304.
- Gray, D. D.; Giorgini, A. (1976). The validity of the Boussinesq approximation for liquids and gases. *International Journal of Heat and Mass Transfer*, 19(5), 545-551.
- Haines, E. (1994). Point in polygon strategies. In: Heckbert, P. (ed.), *Graphics Gems IV*. Academic Press, 24-46.
- Hosni, M. H.; Beck, B. T. (2010). *Updated Experimental Results for Heat Gain from Office Equipment in Buildings*. ASHRAE Research Project RP-1482, relatório final. Atlanta: ASHRAE.
- Hou, S.; Sterling, J.; Chen, S.; Doolen, G. D. (1996). A lattice Boltzmann subgrid model for high Reynolds number flows. *Fields Institute Communications*, 6, 151-166.
- Idelchik, I. E. (2008). *Handbook of Hydraulic Resistance*. 4. ed. rev. Redding: Begell House. Cap. 4 (orifícios e placas de orifício).
- Incropera, F. P.; DeWitt, D. P.; Bergman, T. L.; Lavine, A. S. (2007). *Fundamentals of Heat and Mass Transfer*. 6. ed. Wiley.
- ISO (2017). *ISO 6946: Building components and building elements: Thermal resistance and thermal transmittance: Calculation methods*. Genebra: ISO. Anexo C (resistências superficiais).
- iSeeCars. 2021 Volkswagen Golf GTI dimensions. https://www.iseecars.com/car/2021-volkswagen-golf_gti-dimensions (acesso em 6 dez. 2026).
- iSeeCars. 2024 Jeep Compass dimensions. https://www.iseecars.com/car/2024-jeep-compass-dimensions (acesso em 6 dez. 2026).
- iSeeCars. 2024 Toyota Corolla dimensions. https://www.iseecars.com/car/2024-toyota-corolla-dimensions (acesso em 6 dez. 2026).
- Krüger, T.; Kusumaatmaja, H.; Kuzmin, A.; Shardt, O.; Silva, G.; Viggen, E. M. (2017). *The Lattice Boltzmann Method: Principles and Practice*. Springer.
- Ladd, A. J. C. (1994). Numerical simulations of particulate suspensions via a discretized Boltzmann equation. Part 1. Theoretical foundation. *Journal of Fluid Mechanics*, 271, 285-309.
- Lehmann, M.; Krause, M. J.; Amati, G.; Sega, M.; Harting, J.; Gekle, S. (2022). Accuracy and performance of the lattice Boltzmann method with 64-bit, 32-bit, and customized 16-bit number formats. *Physical Review E*, 106, 015308.
- Linden, P. F. (1999). The fluid mechanics of natural ventilation. *Annual Review of Fluid Mechanics*, 31, 201-238.
- Mei, R.; Yu, D.; Shyy, W.; Luo, L.-S. (2002). Force evaluation in the lattice Boltzmann method involving curved geometry. *Physical Review E*, 65, 041203.
- Panero, J.; Zelnik, M. (1979). *Human Dimension and Interior Space*. Nova York: Whitney Library of Design.
- Piegl, L.; Tiller, W. (1997). *The NURBS Book*. 2. ed. Springer.
- Qian, Y. H.; d'Humières, D.; Lallemand, P. (1992). Lattice BGK models for Navier-Stokes equation. *Europhysics Letters*, 17(6), 479-484.
- SAE International (2009). *J1100: Motor Vehicle Dimensions*. Warrendale: SAE.
- Schäfer, M.; Turek, S. (1996). Benchmark computations of laminar flow around a cylinder. In: Hirschel, E. H. (ed.), *Flow Simulation with High-Performance Computers II*, Notes on Numerical Fluid Mechanics 52, Vieweg, 547-566.
- Simiu, E.; Scanlan, R. H. (1996). *Wind Effects on Structures*. 3. ed. Wiley.
- Skordos, P. A. (1993). Initial and boundary conditions for the lattice Boltzmann method. *Physical Review E*, 48(6), 4823-4842.
- Smagorinsky, J. (1963). General circulation experiments with the primitive equations. I. The basic experiment. *Monthly Weather Review*, 91(3), 99-164.
- Succi, S. (2001). *The Lattice Boltzmann Equation for Fluid Dynamics and Beyond*. Oxford University Press.
- Sutherland, W. (1893). The viscosity of gases and molecular force. *Philosophical Magazine*, 36(223), 507-531.
- Tilley, A. R. (2002). *The Measure of Man and Woman: Human Factors in Design*. Ed. revisada. Nova York: Wiley.
- Vanos, J. K.; Middel, A.; Poletti, M. N.; Selover, N. J. (2018). Evaluating the impact of solar radiation on pediatric heat balance within enclosed, hot vehicles. *Temperature*, 5(3), 276-292.
- White, F. M. (2006). *Viscous Fluid Flow*. 3. ed. McGraw-Hill.
- White, F. M. (2011). *Fluid Mechanics*. 7. ed. McGraw-Hill.
- Williamson, C. H. K. (1996). Vortex dynamics in the cylinder wake. *Annual Review of Fluid Mechanics*, 28, 477-539.
- Ziegler, D. P. (1993). Boundary conditions for lattice Boltzmann simulations. *Journal of Statistical Physics*, 71, 1171-1177.
- Zuo, W.; Chen, Q. (2009). Real-time or faster-than-real-time simulation of airflow in buildings. *Indoor Air*, 19(1), 33-44.
- W3C (2011). *Scalable Vector Graphics (SVG) 1.1 (Second Edition)*. Recomendação W3C. Interface SVGPathElement (getTotalLength, getPointAtLength).
- WMO (2018). *Guide to Instruments and Methods of Observation* (WMO-No. 8), vol. I, cap. 5 (medição do vento), equivalências da escala de Beaufort. Organização Meteorológica Mundial.
