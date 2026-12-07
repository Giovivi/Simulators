# Simulators

Aplicativo de computador que reúne vários simuladores físicos interativos. Feito com Tauri 2: a interface é HTML, CSS e JavaScript puro, exibida numa janela própria, e o Rust cuida só do que a página não pode fazer sozinha (por exemplo, a janela "Salvar como"). O foco atual é o computador (Windows, macOS, Linux). Celular (Android, iOS) fica para depois; não configure nada de mobile sem pedido.

## Estrutura

- `src/`: tudo o que aparece na janela do aplicativo.
  - `index.html`, `inicio.css`, `inicio.js`: tela inicial com a lista de simuladores.
  - `simuladores/catalogo.js`: lista de simuladores que a tela inicial mostra.
  - `simuladores/<pasta>/`: um simulador por pasta (por exemplo `simuladores/simulador-de-ar/`).
  - `comum/plataforma.js` e `comum/plataforma.css`: funções compartilhadas para salvar arquivos e pedir valores à pessoa.
  - `comum/cronometro.js` e `comum/cronometro.css`: cronômetro padrão do tempo simulado, no canto superior direito da área da simulação.
  - `comum/dica.js` e `comum/dica.css`: dica padrão, a caixa de explicação que aparece ao parar o mouse sobre um controle (cerca de 0,5 s) ou ao chegar nele com Tab.
- `src-tauri/`: projeto Rust do Tauri (`tauri.conf.json`, `src/lib.rs` com os comandos, ícones).

Cada simulador tem:
- `index.html` e `estilo.css`, com um link "Início" de volta para `../../index.html`.
- O cronômetro padrão: carregue `../../comum/cronometro.css` e `../../comum/cronometro.js`, crie `new Cronometro(areaDaSimulacao)` (o contêiner precisa de `position: relative`) e chame `atualizar(tempoSimuladoEmSegundos, rodando)` a cada quadro. Ele mostra o tempo físico simulado (mm:ss,cc), a razão tempo simulado / tempo real e "Pausado"; recomeça sozinho quando o tempo volta para trás. Com seletor de velocidade, chame `definirMeta(segundosSimuladosPorSegundoReal)` (0 = sem meta); a razão mostrada continua sendo a atingida, nunca a pedida.
- A dica padrão: carregue `../../comum/dica.css` e `../../comum/dica.js`. Qualquer elemento com `data-dica="texto"` (ou criado com `Dica.definir(elemento, texto)`) ganha a explicação; o `title` comum também é convertido. No painel de configurações, use rótulos curtos (uma a três palavras) e ponha a explicação na dica, não em parágrafos no painel; rótulos com dica levam a classe `com-dica` (sublinhado pontilhado). Agrupe as opções em seções e deixe recolhidas (`<details>` fechado) as avançadas e as de diagnóstico. O texto das dicas segue as mesmas regras de correção conceitual do `LEIAME.md`.
- `js/`: código carregado por tags `<script>` comuns (sem módulos ES, sem bundler).
- `capa.png`: imagem do cartão na tela inicial (proporção 16:7).
- `LEIAME.md`: modelo físico, método numérico, unidades, validação, limitações e referências.
- `validacao/`: scripts de validação contra casos de referência da literatura, executados com Node.js.

## Regras

- Sem dependências externas nem acesso à internet dentro dos simuladores.
- Não use `window.prompt`, `alert`, `confirm` nem links de download direto: a janela do Tauri não os oferece de forma confiável. Use `Plataforma.salvar(nome, conteudo, tipo)` e `Plataforma.pedirNumero(texto, padrao)`.
- A política de segurança de conteúdo (CSP) em `src-tauri/tauri.conf.json` só permite scripts de arquivos locais: nada de `<script>` embutido nem `onclick="..."` no HTML.
- Os arquivos do núcleo que a validação importa (no simulador de ar: `lbm.js`, `cena.js`, `cenarios.js`, `motor.js`, `vetorial.js`) precisam funcionar tanto na página (variável global) quanto no Node.js (`if (typeof module !== 'undefined') module.exports = ...`). Não use APIs do navegador neles.
- Código, comentários, interface e documentação em português do Brasil.
- Textos claros e diretos, sem emojis.
- Explicações físicas e numéricas devem ser conceitualmente corretas e citar referências bibliográficas. Ao mudar o modelo, o método ou as condições de contorno, atualize o `LEIAME.md` na mesma mudança.
- Nomes de pastas e arquivos sem espaços nem acentos.

## Comandos

- `npm install`: instala a ferramenta de linha de comando do Tauri.
- `npm run dev`: abre o aplicativo em modo de desenvolvimento.
- `npm run build`: gera o instalador em `src-tauri/target/release/bundle/`.
- `npm run validar`: roda a validação do simulador de ar: escoamento, cavidade aquecida e a conferência de que o motor separado dá o mesmo resultado que o cálculo direto (cerca de 3 minutos).
- `npm run validar:ci`: a leitura de plantas DXF (`validar:dxf`, menos de 1 segundo), a análise da grade (`validacao/resolucao.js`, poucos segundos) e a cavidade aquecida em grades menores (cerca de 1,5 minuto); roda no CI em cada PR.
- `npm run validar:termica`: cavidade aquecida de Ra = 1e3 a 1e6 nas grades do `LEIAME.md` (demorado).

Requisitos para compilar: Node.js, Rust e as dependências de sistema do Tauri (https://v2.tauri.app/start/prerequisites/).

## Verificação

- No simulador de ar, o cálculo roda num Web Worker (`js/trabalhador.js`, que carrega `lbm.js`, `cena.js` e `motor.js`). A interface não acessa o Solver: lê só o retrato dos campos em `E.sol`. Um dado novo do núcleo que a interface precise mostrar tem de ser incluído na resposta de `Nucleo.prototype.avancar` em `motor.js`.
- Depois de mudar o núcleo numérico (por exemplo `src/simuladores/simulador-de-ar/js/lbm.js`), rode `npm run validar` e compare com as tabelas do `LEIAME.md`. Resultado atual do escoamento (contorno curvo): C_D,max = 3,27, C_L,max = 0,97, St = 0,298. A cavidade aquecida falha sozinha se sair da tolerância.
- Depois de mudar a interface, abra o aplicativo (`npm run dev`) e confira a tela inicial, a abertura do simulador e que todos os cenários carregam sem erros. Para teste rápido sem compilar, sirva `src/` com um servidor local e abra no navegador; nesse modo `Plataforma.salvar` baixa o arquivo em vez de abrir a janela do sistema. Aberta por `file://`, a página não consegue criar o Web Worker e calcula na linha da interface; o painel Grandezas mostra o modo em uso.

## Fluxo de trabalho

- Mudanças entram por pull request no branch `main`.
- Simulador novo: pasta própria em `src/simuladores/`, entrada em `src/simuladores/catalogo.js` e linha na tabela do `README.md`.
