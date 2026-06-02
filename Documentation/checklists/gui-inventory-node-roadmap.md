# GUI Inventory Node Roadmap

Roadmap de nodes para permitir presets de GUI com comportamento pronto, especialmente inventarios dinamicos e menus estilo JRPG/console.

## Estado atual

### Ja existe

- `ON GUI CLICK`: detecta eventos de widgets, incluindo `click`, `hold`, `released`, `focus`, `blur`, `input`, `change` e `submit`.
- `GET GUI WIDGET`: pega widget por ID/logical name.
- `GET WIDGET PARENT`: pega o pai direto de um widget.
- `GET WIDGET CHILDREN`: pega filho direto por indice ou nome.
- `GET WIDGET CHILD LIST`: retorna a lista de filhos diretos.
- `SET WIDGET TEXT` / `GET WIDGET TEXT`: controla texto de labels, botoes e inputs.
- `SET WIDGET VALUE` / `GET WIDGET VALUE`: controla posicao, tamanho, opacidade, texto, valor, checked, aba ativa e opcao ativa.
- `SET WIDGET VISIBLE` / `SET WIDGET ENABLED`: liga/desliga visibilidade e interacao.
- `SPRITE`: troca sprite/textura, animacao, frame, loop e flip.
- `PROGRESS BAR`, `SWITCH`, `SLIDER`: controles especializados.
- `GRID LAYOUT`: pega quantidade de filhos visiveis e filho por indice/nome em grid layout.
- `MANAGE INTERFACE`: mostra/oculta interfaces.
- `KEY`: permite controle basico por teclado.
- Nodes de `Array`, `Dictionary` e `FOR EACH`: permitem manter listas de itens, quantidades e percorrer dados.

### Limitacao atual principal

Hoje ja da para manipular widgets existentes, mas ainda falta criar, duplicar, destruir, reparentar e configurar widgets em runtime. Sem isso, um inventario pode atualizar slots ja existentes, mas nao consegue crescer/diminuir de forma realmente dinamica sem deixar slots precriados escondidos.

## Nodes essenciais para inventario dinamico

### Criacao e vida util de widgets

- [x] `CREATE WIDGET`
  - Cria um widget novo em runtime.
  - Entradas: `Type`, `Parent`, `Name`, `ID Prefix`, `Position`, `Size`.
  - Saidas: `Widget`.

- [x] `CREATE WIDGET FROM TEMPLATE`
  - Instancia um widget template/preset, preservando filhos.
  - Essencial para slots de inventario compostos por panel + sprite + label de quantidade.
  - Entradas: `Template`, `Parent`, `ID Prefix`, `Index`.
  - Saidas: `Root Widget`, `Created Widgets`.

- [x] `CLONE WIDGET`
  - Duplica um widget existente com filhos.
  - Bom para usar um `SlotTemplate` escondido como fonte.
  - Entradas: `Source Widget`, `Parent`, `ID Prefix`.
  - Saidas: `Clone`.

- [x] `DESTROY WIDGET`
  - Remove um widget e seus filhos.
  - Entradas: `Widget`.

- [x] `CLEAR WIDGET CHILDREN`
  - Remove todos os filhos diretos de um container.
  - Opcoes: `Only Runtime Created`, `Keep Template Children`, `Include Hidden`.

### Hierarquia e layout

- [x] `SET WIDGET PARENT`
  - Move widget para outro container.
  - Entradas: `Widget`, `Parent`, `Keep Local Transform`.

- [x] `GET WIDGET SIBLING INDEX`
  - Retorna o indice do widget dentro do pai.
  - Essencial para descobrir qual slot foi clicado/selecionado.

- [ ] `SET WIDGET SIBLING INDEX`
  - Reordena widgets dentro do pai.
  - Util para ordenar inventario ou trocar slots.

- [ ] `SET GRID LAYOUT SETTINGS`
  - Configura colunas, linhas, gap, padding, cell size e direcao em runtime.

- [ ] `REFRESH WIDGET LAYOUT`
  - Forca recalculo visual depois de criar/remover/reparentar widgets.

### Dados por widget

- [x] `SET WIDGET DATA`
  - Salva metadados no widget, como `slotIndex`, `itemId`, `quantity`, `rarity`.
  - Entradas: `Widget`, `Key`, `Value`.

- [x] `GET WIDGET DATA`
  - Le metadados do widget.
  - Entradas: `Widget`, `Key`, `Default`.
  - Saida: `Value`.

- [x] `CLEAR WIDGET DATA`
  - Limpa um campo especifico ou todos os dados temporarios do widget.

- [ ] `BIND WIDGET TO DATA`
  - Liga widget a uma entrada de array/dict.
  - Bom para presets plug and play.

### Visual e estado de slot

- [ ] `SET WIDGET STYLE STATE`
  - Aplica estado visual tipo `Normal`, `Selected`, `Disabled`, `Hovered`, `Pressed`.

- [ ] `SET WIDGET COLOR`
  - Atalho direto para background, border, text, tint e opacity.

- [ ] `SET WIDGET SPRITE TINT`
  - Permite indicar raridade, cooldown ou item bloqueado.

- [ ] `SET WIDGET BADGE`
  - Atalho para mostrar quantidade, novo item, equipavel, bloqueado etc.

## Nodes importantes para inventario JRPG/console

Inventario estilo JRPG nao deve depender de mouse. O foco principal precisa ser navegacao por teclado/gamepad, selecao, confirmacao, cancelamento e menus empilhados.

### Foco e navegacao

- [ ] `SET FOCUSED WIDGET`
  - Define qual widget esta selecionado pelo controle/teclado.
  - Entradas: `Widget`, `Scroll Into View`.

- [ ] `GET FOCUSED WIDGET`
  - Retorna o widget atualmente focado.

- [ ] `MOVE GUI FOCUS`
  - Move foco em `Up`, `Down`, `Left`, `Right`.
  - Opcoes: `Wrap`, `Clamp`, `Skip Disabled`, `Skip Hidden`.
  - Deve funcionar bem com grid layouts.

- [ ] `SET DEFAULT FOCUS`
  - Define foco inicial quando a interface abre.

- [ ] `CLEAR GUI FOCUS`
  - Remove foco atual.

- [ ] `IS WIDGET FOCUSED`
  - Retorna booleano para aplicar highlight ou logica condicional.

- [ ] `GET FOCUS NEIGHBOR`
  - Retorna o proximo widget navegavel numa direcao sem mover ainda.
  - Util para preview e som de bloqueio.

- [ ] `SET FOCUS NAVIGATION`
  - Define vizinhos manuais: `Up`, `Down`, `Left`, `Right`.
  - Importante para menus que nao sao uma grade perfeita.

### Acao de menu

- [ ] `ACTIVATE FOCUSED WIDGET`
  - Simula confirmacao no widget focado.
  - Deve disparar evento equivalente a `submit` ou `click`.

- [ ] `ON GUI SUBMIT`
  - Evento para quando o jogador confirma o widget focado.
  - Deve funcionar com `Enter`, `Space`, `A / Cross` ou input action equivalente.

- [ ] `ON GUI CANCEL`
  - Evento para voltar/fechar menu.
  - Deve funcionar com `Esc`, `Backspace`, `B / Circle`.

- [ ] `ON GUI NAVIGATE`
  - Evento de navegacao com direcao.
  - Saidas: `Direction`, `Focused Widget`, `Previous Widget`.

- [ ] `ON GUI FOCUS CHANGED`
  - Evento quando o foco muda.
  - Saidas: `Current Widget`, `Previous Widget`, `Direction`.

### Input abstrato para teclado/gamepad

- [ ] `INPUT ACTION`
  - Lê uma acao abstrata, como `UI Up`, `UI Down`, `Confirm`, `Cancel`, `Menu`.
  - Mais adequado que usar teclas fixas em presets.

- [ ] `INPUT AXIS 2D`
  - Retorna vetor de navegacao para d-pad, analogico ou WASD.

- [ ] `REPEAT INPUT`
  - Controla repeticao de navegacao segurando direcional.
  - Entradas: `Pressed`, `Initial Delay`, `Repeat Rate`.

- [ ] `SET INPUT CONTEXT`
  - Troca contexto para `Gameplay`, `Menu`, `Dialogue`, `Inventory`.
  - Evita personagem andar enquanto menu esta aberto.

### Scroll, paginas e listas grandes

- [ ] `SCROLL WIDGET TO CHILD`
  - Faz container scrollar ate o slot focado.

- [ ] `SCROLL WIDGET BY PAGE`
  - Page up/down para listas grandes.

- [ ] `GET VISIBLE CHILD RANGE`
  - Retorna quais indices estao visiveis num container scrollavel.

- [ ] `SET INVENTORY PAGE`
  - Atalho para trocar paginas de slot quando o inventario e paginado.

- [ ] `GET PAGE FROM INDEX`
  - Calcula pagina/linha/coluna a partir de indice.

### Menu stack JRPG

- [ ] `PUSH MENU`
  - Abre submenu e guarda foco anterior.

- [ ] `POP MENU`
  - Fecha submenu e restaura foco anterior.

- [ ] `GET ACTIVE MENU`
  - Retorna menu/interface atual.

- [ ] `LOCK MENU GROUP`
  - Restringe navegacao a um painel/submenu.

### Feedback de console

- [ ] `PLAY UI SOUND`
  - Sons padrao: `Move`, `Confirm`, `Cancel`, `Error`.

- [ ] `SET SELECTION CURSOR`
  - Move um cursor visual para o widget focado.

- [ ] `SHAKE / PULSE WIDGET`
  - Feedback para item invalido, slot bloqueado ou erro.

- [ ] `SHOW ITEM DETAILS`
  - Atualiza painel de detalhes com dados do item focado.

## Preset recomendado: inventario JRPG basico

### Widgets

- `InventoryRoot`
- `InventoryGrid`
- `SlotTemplate`
- `DetailsPanel`
- `ItemNameLabel`
- `ItemDescriptionLabel`
- `ItemStatsPanel`
- `GoldLabel`
- `CategoryTabs`
- `SelectionCursor`

### Variaveis

- `items`: array de dicionarios.
- `selectedIndex`: inteiro.
- `focusedSlot`: widget.
- `category`: string.
- `columns`: inteiro.
- `visibleRows`: inteiro.
- `page`: inteiro.

### Logics

- `Inventory_Open.logic`
- `Inventory_RebuildSlots.logic`
- `Inventory_UpdateSlot.logic`
- `Inventory_MoveFocus.logic`
- `Inventory_Submit.logic`
- `Inventory_Cancel.logic`
- `Inventory_ShowDetails.logic`

## Ordem sugerida de implementacao

1. `CREATE WIDGET FROM TEMPLATE`, `CLONE WIDGET`, `DESTROY WIDGET`, `CLEAR WIDGET CHILDREN`.
2. `SET WIDGET PARENT`, `GET WIDGET SIBLING INDEX`, `SET WIDGET DATA`, `GET WIDGET DATA`.
3. `SET FOCUSED WIDGET`, `GET FOCUSED WIDGET`, `MOVE GUI FOCUS`, `ACTIVATE FOCUSED WIDGET`.
4. `INPUT ACTION`, `INPUT AXIS 2D`, `REPEAT INPUT`, `SET INPUT CONTEXT`.
5. `SCROLL WIDGET TO CHILD`, `PUSH MENU`, `POP MENU`, `ON GUI CANCEL`, `ON GUI FOCUS CHANGED`.
