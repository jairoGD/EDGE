# GUI Runtime Node Roadmap

Roadmap de nodes core para construir interfaces dinamicas e presets plug and play. Todos os nodes listados aqui devem ser multiuso para listas, grids, menus, paineis, HUDs, dialogs, seletores, formularios e qualquer UI dinamica.

## Principio

- Nodes core nao devem conhecer conceitos de um jogo especifico ou de um sistema especifico.
- Presets podem ser especificos, mas devem ser montados com nodes genericos.
- Exemplos podem ser especificos, mas o node em si precisa servir para varios sistemas.

## Ja existe

- `ON GUI CLICK`: detecta eventos de widgets, incluindo `click`, `hold`, `released`, `focus`, `blur`, `input`, `change` e `submit`.
- `GET GUI WIDGET`: pega widget por ID/logical name.
- `GET WIDGET PARENT`: pega o pai direto de um widget.
- `GET WIDGET CHILDREN`: pega filho direto por indice ou nome.
- `GET WIDGET CHILD LIST`: retorna a lista de filhos diretos.
- `SET WIDGET TEXT` / `GET WIDGET TEXT`: controla texto.
- `SET WIDGET VALUE` / `GET WIDGET VALUE`: controla posicao, tamanho, opacidade, texto, valor, checked, aba ativa e opcao ativa.
- `SET WIDGET VISIBLE` / `SET WIDGET ENABLED`: liga/desliga visibilidade e interacao.
- `SPRITE`: troca sprite/textura, animacao, frame, loop e flip.
- `PROGRESS BAR`, `SWITCH`, `SLIDER`: controles especializados.
- `GRID LAYOUT`: pega quantidade de filhos visiveis e filho por indice/nome em grid layout.
- `MANAGE INTERFACE`: mostra/oculta interfaces.
- `KEY`: permite controle basico por teclado.
- Nodes de `Array`, `Dictionary` e `FOR EACH`: permitem trabalhar com dados dinamicos.

## Manipulacao dinamica de widgets

- [x] `CREATE WIDGET`
  - Cria um widget novo em runtime.
  - Multiuso para qualquer UI criada por logica.

- [x] `CREATE WIDGET FROM TEMPLATE`
  - Instancia um template/preset de widget, preservando filhos.
  - Multiuso para cards, linhas de lista, botoes compostos, celulas, dialogs e entradas de menu.

- [x] `CLONE WIDGET`
  - Duplica um widget existente com filhos.
  - Multiuso para reaproveitar um widget modelo escondido.

- [x] `DESTROY WIDGET`
  - Remove um widget e seus filhos.

- [x] `CLEAR WIDGET CHILDREN`
  - Remove filhos de um container.
  - Multiuso para reconstruir listas, grids e paineis.

## Hierarquia, ordem e layout

- [x] `SET WIDGET PARENT`
  - Move widget para outro container.

- [x] `GET WIDGET SIBLING INDEX`
  - Retorna o indice do widget dentro do pai.

- [x] `SET WIDGET SIBLING INDEX`
  - Reordena widgets dentro do mesmo pai.

- [x] `SET GRID LAYOUT SETTINGS`
  - Configura colunas/linhas, gap, padding, cell size, direcao e scrollbar em runtime.

- [x] `REFRESH WIDGET LAYOUT`
  - Forca recalculo visual depois de mudancas runtime.

- [x] `GET WIDGET RECT`
  - Retorna posicao/tamanho atual do widget em coordenadas de GUI.

- [x] `GET WIDGET SCREEN RECT`
  - Retorna posicao/tamanho atual do widget em coordenadas de tela.

- [x] `SCROLL WIDGET TO CHILD`
  - Faz um container scrollavel mostrar um filho especifico.

- [x] `SCROLL WIDGET BY`
  - Move o scroll de um container por delta X/Y ou por pagina.

- [x] `GET WIDGET SCROLL`
  - Retorna scroll atual, max scroll e percentual.

- [x] `SET WIDGET SCROLL`
  - Define scroll por valor absoluto ou percentual.

- [x] `GET VISIBLE CHILD RANGE`
  - Retorna intervalo de filhos visiveis dentro de um container scrollavel.

## Dados genericos por widget

- [x] `SET WIDGET DATA`
  - Salva dados temporarios no widget por `Key`/`Value`.
  - Multiuso para indice, id externo, estado, categoria, payload etc.

- [x] `GET WIDGET DATA`
  - Le dados temporarios do widget.

- [x] `CLEAR WIDGET DATA`
  - Limpa um campo ou todos os dados temporarios do widget.

- [x] `BIND WIDGET FIELD`
  - Liga uma propriedade de widget a um caminho de dados, como `name`, `icon`, `enabled`, `value`.
  - Deve ser generico, sem conhecer o significado do dado.

- [x] `APPLY DATA TO WIDGET`
  - Aplica um dictionary/objeto em um widget e seus filhos usando bindings configurados.
  - Multiuso para cards, rows, entradas de lista, tooltips e paineis de informacao.

- [x] `FORMAT TEXT`
  - Monta texto a partir de template e valores, como `"{name} x{count}"`.
  - Core de texto, sem formato hardcoded.

## Visual generico

- [x] `SET WIDGET STYLE STATE`
  - Aplica um estado visual nomeado, como `Normal`, `Selected`, `Disabled`, `Warning`, `Active`.
  - Os nomes devem ser livres/configuraveis.

- [x] `SET WIDGET COLOR`
  - Atalho para mudar cor de texto, background, border ou tint.

- [x] `SET WIDGET OPACITY`
  - Atalho direto para opacidade.

- [x] `SET WIDGET SPRITE TINT`
  - Muda tint/cor de um sprite widget.

- [x] `SET WIDGET CLASS`
  - Adiciona/remove classe ou tag visual generica para estilo.

- [x] `ANIMATE WIDGET`
  - Aplica animacao generica: pulse, shake, fade, scale, move.
  - Deve receber parametros, sem codificar casos especificos.

## Foco e navegacao por teclado/gamepad

- [x] `SET FOCUSED WIDGET`
  - Define qual widget esta focado.

- [x] `GET FOCUSED WIDGET`
  - Retorna o widget focado.

- [x] `MOVE GUI FOCUS`
  - Move foco em `Up`, `Down`, `Left`, `Right`.

- [x] `SET DEFAULT FOCUS`
  - Define foco inicial para uma UI.

- [x] `CLEAR GUI FOCUS`
  - Remove foco atual.

- [x] `IS WIDGET FOCUSED`
  - Retorna booleano para logica condicional.

- [x] `GET FOCUS NEIGHBOR`
  - Retorna o proximo widget navegavel numa direcao sem mover foco.

- [x] `SET FOCUS NAVIGATION`
  - Define vizinhos manuais: `Up`, `Down`, `Left`, `Right`.

- [x] `SET FOCUS SCOPE`
  - Restringe navegacao a um container/interface.

- [x] `GET FOCUS SCOPE`
  - Retorna o escopo atual de navegacao.

## Eventos GUI genericos

- [x] `ACTIVATE FOCUSED WIDGET`
  - Envia `submit`, `click` ou outro estado para o widget focado.

- [x] `ON GUI SUBMIT`
  - Evento generico de confirmacao em widget focado.

- [x] `ON GUI CANCEL`
  - Evento generico de cancelamento.

- [x] `ON GUI NAVIGATE`
  - Evento generico de navegacao com direcao.

- [x] `ON GUI FOCUS CHANGED`
  - Evento quando o foco muda.

- [x] `ON WIDGET CREATED`
  - Evento generico disparado quando widget runtime e criado.

- [x] `ON WIDGET DESTROYED`
  - Evento generico disparado quando widget runtime e removido.

## Input abstrato

- [x] `INPUT ACTION`
  - Le uma action abstrata configuravel, como `Confirm`, `Cancel`, `Up`, `Down`.
  - Deve funcionar para teclado, gamepad ou outro backend de input.

- [x] `INPUT AXIS 2D`
  - Retorna vetor 2D de uma action/axis abstrata.

- [x] `REPEAT INPUT`
  - Gera repeticao controlada ao segurar um input.

- [x] `SET INPUT CONTEXT`
  - Troca contexto ativo de input, como `Gameplay`, `UI`, `Paused`.
  - Os nomes devem ser livres.

- [x] `GET INPUT CONTEXT`
  - Retorna contexto ativo.

## Pilha/escopo de interfaces

- [x] `PUSH UI CONTEXT`
  - Abre/ativa um contexto de UI e guarda estado anterior.

- [x] `POP UI CONTEXT`
  - Fecha contexto atual e restaura o anterior.

- [x] `GET ACTIVE UI CONTEXT`
  - Retorna o contexto de UI atual.

- [x] `LOCK WIDGET GROUP`
  - Restringe interacao/foco a um grupo/container.

## Status

Todos os nodes core/multiuso planejados nesta lista foram implementados.
