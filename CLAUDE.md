# Simulators

Coleção de simuladores físicos interativos que rodam no navegador. Cada simulador é independente e fica numa pasta própria na raiz (por exemplo `simulador-de-ar/`).

## Estrutura de cada simulador

- `index.html` e `estilo.css`: página e estilo.
- `js/`: código em JavaScript puro, carregado por tags `<script>` comuns (sem módulos ES, sem bundler).
- `LEIAME.md`: modelo físico, método numérico, unidades, validação, limitações e referências.
- `validacao/`: scripts de validação contra casos de referência da literatura, executados com Node.js.

## Regras

- Sem dependências externas, sem build e sem acesso à internet. O simulador deve abrir com duplo clique no `index.html`.
- Os arquivos do núcleo que a validação importa (no simulador de ar: `lbm.js`, `cena.js`, `cenarios.js`) precisam funcionar tanto no navegador (variável global) quanto no Node.js (`if (typeof module !== 'undefined') module.exports = ...`). Não use APIs do navegador neles.
- Código, comentários, interface e documentação em português do Brasil.
- Textos claros e diretos, sem emojis.
- Explicações físicas e numéricas devem ser conceitualmente corretas e citar referências bibliográficas. Ao mudar o modelo, o método ou as condições de contorno, atualize o `LEIAME.md` na mesma mudança.
- Nomes de pastas e arquivos sem espaços nem acentos.

## Verificação

- Depois de mudar o núcleo numérico (por exemplo `simulador-de-ar/js/lbm.js`), rode a validação e compare com a tabela do `LEIAME.md`:
  `node simulador-de-ar/validacao/benchmark.js 440 8` (cerca de 1 minuto).
  Resultado atual: C_D,max = 3,33, C_L,max = 1,04, St = 0,297.
- Depois de mudar a interface, abra o `index.html` num navegador (ou com Playwright) e confira que todos os cenários carregam sem erros no console.

## Fluxo de trabalho

- Mudanças entram por pull request no branch `main`.
- Um simulador novo ganha pasta própria e uma linha na tabela do `README.md` da raiz.
