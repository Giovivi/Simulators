# Simulators

Aplicativo que reúne vários simuladores físicos interativos, para computador e, mais adiante, celular. A base do aplicativo ainda está em definição; por enquanto cada simulador fica na sua própria pasta, com código, documentação técnica e validação.

## Simuladores

| Pasta | Descrição | Como testar durante o desenvolvimento |
|---|---|---|
| [`simulador-de-ar/`](simulador-de-ar/) | Escoamento de ar 2D pelo método de Lattice Boltzmann (D2Q9, TRT, LES de Smagorinsky, temperatura e empuxo de Boussinesq). Ventilação de ambientes, plantas, túnel de vento. | Abrir `simulador-de-ar/index.html` no navegador |

A física, as unidades, a validação e as limitações de cada simulador estão no `LEIAME.md` da respectiva pasta.

## Validação

Os simuladores que têm teste de validação trazem um script em `validacao/`, executado com Node.js. Exemplo:

```
node simulador-de-ar/validacao/benchmark.js 440 8
```
