# Simulators

Aplicativo de computador que reúne simuladores físicos interativos. Cada simulador é aberto a partir da tela inicial do aplicativo e traz sua própria documentação técnica e validação.

## Simuladores

| Simulador | Descrição | Documentação |
|---|---|---|
| Simulador de ar | Escoamento de ar 2D pelo método de Lattice Boltzmann (D2Q9, TRT, LES de Smagorinsky, temperatura e empuxo de Boussinesq). Ventilação de ambientes, habitáculos de carros reais (Golf, Corolla, Compass), convecção natural e túnel de vento. | [LEIAME](src/simuladores/simulador-de-ar/LEIAME.md) |

## Como rodar

Requisitos: [Node.js](https://nodejs.org/), [Rust](https://www.rust-lang.org/tools/install) e as [dependências de sistema do Tauri](https://v2.tauri.app/start/prerequisites/) para o seu sistema operacional (no Windows, o Microsoft C++ Build Tools e o WebView2, que já vem no Windows 10 e 11).

```
npm install
npm run dev
```

Para gerar o instalador:

```
npm run build
```

O instalador fica em `src-tauri/target/release/bundle/`.

## Validação

```
npm run validar
```

Roda a validação do simulador de ar (cerca de 3 minutos): o caso 2D-2 de Schäfer e Turek (1996), que imprime C_D, C_L e o número de Strouhal para comparar com a referência; a conferência de que o cálculo no Web Worker dá o mesmo resultado que o cálculo direto; a leitura de plantas DXF; a análise da grade; e a cavidade aquecida de de Vahl Davis (1983). O CI roda a parte rápida (`npm run validar:ci`) em cada pull request. Detalhes e tabelas de resultado no [LEIAME](src/simuladores/simulador-de-ar/LEIAME.md).
