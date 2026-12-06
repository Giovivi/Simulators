/* Lista de simuladores mostrada na tela inicial. Para incluir um simulador novo,
 * acrescente uma entrada aqui; a tela inicial monta cartões, áreas e busca a partir
 * desta lista. Caminhos relativos à pasta src/. */
var Catalogo = [
  {
    id: 'simulador-de-ar',
    nome: 'Simulador de ar',
    area: 'Mecânica dos fluidos',
    resumo: 'Escoamento de ar em duas dimensões pelo método de Lattice Boltzmann, com turbulência, temperatura e empuxo.',
    usos: ['Ventilação de ambientes e plantas de casas', 'Convecção natural', 'Túnel de vento com coeficientes de arrasto e sustentação'],
    etiquetas: ['2D', 'Lattice Boltzmann', 'LES', 'Térmica'],
    capa: 'simuladores/simulador-de-ar/capa.png',
    entrada: 'simuladores/simulador-de-ar/index.html'
  }
];
