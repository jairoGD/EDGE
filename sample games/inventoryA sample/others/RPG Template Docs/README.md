# Template RPG da EDGE

Documentação prática do template RPG usado no projeto `inventoryA sample`.

Este documento explica como criar um NPC com diálogo, como configurar um arquivo `.dialogue`, e qual é a responsabilidade dos scripts principais do template.

---

## 1. Visão geral

O template é dividido em duas partes principais:

- `scripts/main.js`
  - Funciona como o hub de estados gerais do jogo.
  - Decide se o jogo está em gameplay, diálogo, inventário ou outro modo.
  - Evita problemas como controlar o jogador enquanto uma interface está aberta.

- `scripts/dialogCore.js`
  - Controla o sistema de diálogo.
  - Abre e fecha a interface criada no GUI Editor.
  - Lê arquivos `.dialogue` criados no Dialogue Editor.
  - Controla texto, escolhas, mouse, teclado, typewriter e chamadas de função.

O NPC de teste atual usa:

- Diálogo: `others/npcTaberneiro.dialogue`
- Funções do diálogo: `scripts/rpgDialogueActions.js`
- Logic de interação: `logics/testNPC.logic`

---

## 2. Como criar um novo NPC com diálogo

### Passo 1: criar ou escolher um objeto na cena

Crie um objeto que representará o NPC.

Depois, configure a tag dele como:

```text
NPC
```

A tag não é obrigatória para o diálogo em si, mas ajuda a organizar a cena e usar filtros em logic nodes.

---

### Passo 2: adicionar variáveis no NPC

No Inspector do objeto NPC, adicione estas variáveis:

```text
dialoguePath
```

Tipo:

```text
String
```

Valor de exemplo:

```text
others/meuNpc.dialogue
```

Depois adicione:

```text
dialogueSheet
```

Tipo:

```text
String
```

Valor de exemplo:

```text
sheet_inicio
```

`dialoguePath` diz qual arquivo de diálogo o NPC usa.

`dialogueSheet` diz qual sheet será usada como ponto inicial caso o NPC ainda não tenha progresso salvo.

Depois que o diálogo mudar de sheet usando `Set Dialogue Sheet`, o sistema lembra a última sheet ativa daquele NPC.

---

### Passo 3: criar o arquivo de diálogo

No Asset Browser:

1. Abra a categoria `Others`.
2. Clique em `New Dialogue`.
3. Crie um arquivo `.dialogue`.
4. Abra o arquivo no Dialogue Editor.

O arquivo pode ficar em:

```text
others/meuNpc.dialogue
```

Exemplo de organização:

```text
others/dialogues/taberneiro.dialogue
others/dialogues/guarda.dialogue
others/dialogues/ferreiro.dialogue
```

Se criar subpastas, lembre de usar o caminho correto na variável `dialoguePath`.

---

### Passo 4: configurar a logic de interação

O NPC precisa chamar `scripts/dialogCore.js -> openDialog`.

Um fluxo simples no Logic Editor:

```text
Near
  +
On Input
  ->
And
  ->
Run Script
```

Configuração recomendada:

#### Node `Near`

Use para detectar o player perto do NPC.

Campos:

```text
Distance: 2.5
Mode: Always
Tag: Player
```

#### Node `On Input`

Use para detectar a interação.

Campos:

```text
State: pressed
Mapping: rpg_interact
Level: true
```

#### Node `Run Script`

Campos:

```text
Script: scripts/dialogCore.js
Function: openDialog
Target: vazio
```

Deixar `Target` vazio faz o node usar o próprio NPC como alvo. Assim o `dialogCore` consegue ler as variáveis `dialoguePath` e `dialogueSheet` do NPC.

---

## 3. Como montar o diálogo no Dialogue Editor

O Dialogue Editor trabalha com sheets e comandos em sequência.

### Sheets

Sheets são blocos separados de diálogo.

Exemplos:

```text
sheet_inicio
sheet_pedido
sheet_boato
sheet_final
```

Use sheets para representar estados diferentes da conversa.

Exemplo:

- primeira conversa com NPC;
- NPC depois de receber uma missão;
- NPC depois de virar amigo do player;
- NPC depois de completar uma quest.

---

### Add Dialogue

Adiciona uma fala simples.

Campos importantes:

```text
Speaker: nome do personagem
Text: texto da fala
```

Exemplo:

```text
Speaker: Taberneiro
Text: Bem-vindo. O que você quer?
```

---

### Add Choice

Adiciona uma pergunta com opções.

Cada opção pode ter comandos filhos.

Exemplo:

```text
Prompt: O que você quer fazer?

Opção 1: Pedir água
  - Call Function: pedirAgua
  - Set Dialogue Sheet: sheet_pedido

Opção 2: Ouvir boato
  - Set Dialogue Sheet: sheet_boato

Opção 3: Encerrar
  - Set Dialogue Sheet: sheet_final
```

---

### Call Function

Executa uma função JavaScript durante o diálogo.

No editor, escolha:

```text
Script: scripts/rpgDialogueActions.js
Function: nomeDaFuncao
```

Exemplo:

```text
Script: scripts/rpgDialogueActions.js
Function: pedirAgua
```

A função recebe:

```js
function pedirAgua(target, ctx) {
  // target: NPC que iniciou o diálogo
  // ctx.dialog: API do sistema de diálogo
  // ctx.edge: API EDGE
  // ctx.state: estado interno do diálogo
}
```

Exemplo real:

```js
function pedirAgua(target, ctx) {
  console.log("O player pediu água para:", target && target.name);
}
```

---

### Set Dialogue Sheet

Troca a conversa para outra sheet.

Exemplo:

```text
Set Dialogue Sheet: sheet_pedido
```

Importante:

- Trocar de sheet salva o progresso daquele NPC.
- Quando o player falar com o NPC de novo, o diálogo começa na última sheet salva.
- A sheet começa sempre do início, não do meio.

---

## 4. Como criar funções para Call Function

Crie um script dentro da pasta:

```text
scripts/
```

Exemplo:

```text
scripts/meuNpcActions.js
```

Conteúdo exemplo:

```js
const RPG_ROOT = globalThis.RPGTemplate || (globalThis.RPGTemplate = {});
RPG_ROOT.NPCState = RPG_ROOT.NPCState || {};

const npcState = RPG_ROOT.NPCState.meuNpc || (RPG_ROOT.NPCState.meuNpc = {
  falouComPlayer: false
});

function marcarComoConhecido(target, ctx) {
  npcState.falouComPlayer = true;
  console.log("NPC agora conhece o player.");
}

function fecharDialogo(target, ctx) {
  ctx.dialog.close();
}
```

No Dialogue Editor, use:

```text
Script: scripts/meuNpcActions.js
Function: marcarComoConhecido
```

---

## 5. Inputs usados pelo diálogo

Os inputs ficam no Input Mapping do projeto.

O sistema usa estes mappings:

```text
rpg_interact
rpg_cancel
rpg_dialog_up
rpg_dialog_down
rpg_pointer_select
```

Uso:

- `rpg_interact`: avança fala, confirma escolha e inicia diálogo via logic.
- `rpg_cancel`: fecha o diálogo.
- `rpg_dialog_up`: move seleção para cima.
- `rpg_dialog_down`: move seleção para baixo.
- `rpg_pointer_select`: clique do mouse nas opções.

Se quiser mudar teclas, altere no Input Mapping, não diretamente no script.

---

## 6. Script `main.js`

Arquivo:

```text
scripts/main.js
```

Responsabilidade:

- controlar estados principais do jogo;
- bloquear/desbloquear gameplay quando interface abre;
- mostrar/ocultar cursor quando necessário;
- receber mensagens gerais;
- chamar o sistema de diálogo quando necessário.

---

### Estados principais

O script registra automaticamente funções que começam com:

```text
state_
```

Exemplo:

```js
function state_gameplay() {
  // roda no estado GAMEPLAY
}

function state_dialog() {
  // roda no estado DIALOG
}
```

O nome depois de `state_` vira o nome do estado em maiúsculas:

```text
state_gameplay -> GAMEPLAY
state_dialog   -> DIALOG
```

Para criar um novo estado, basta criar uma função:

```js
function state_inventory() {
  // lógica do inventário
}
```

Ela será registrada como:

```text
INVENTORY
```

---

### Configurações gerais

No topo do `main.js`, existe o bloco:

```js
const CONFIG = {
  initialState: "GAMEPLAY",
  pauseGameWhenInterfaceOpen: false,
  showCursorWhenInterfaceOpen: true,
  setGameplayLockFlag: true,
  setInterfaceOpenFlag: true
};
```

Significado:

- `initialState`
  - estado inicial do jogo.

- `pauseGameWhenInterfaceOpen`
  - se `true`, pausa o tempo enquanto interface bloqueante está aberta.

- `showCursorWhenInterfaceOpen`
  - se `true`, mostra o cursor quando diálogo/inventário estiver aberto.

- `setGameplayLockFlag`
  - se `true`, atualiza uma flag interna dizendo que o gameplay está bloqueado.

- `setInterfaceOpenFlag`
  - se `true`, atualiza uma flag interna dizendo que existe interface aberta.

---

### Funções úteis do Main

O `Main` expõe algumas funções:

```js
RPG_ROOT.Main.setState("DIALOG");
RPG_ROOT.Main.getState();
RPG_ROOT.Main.openDialog("others/npc.dialogue", "sheet_inicio");
RPG_ROOT.Main.closeDialog();
RPG_ROOT.Main.canOpenInterface();
RPG_ROOT.Main.isGameplayMode();
```

Normalmente você não precisa chamar isso diretamente para NPCs. O fluxo recomendado é usar `Run Script -> scripts/dialogCore.js -> openDialog`.

---

## 7. Script `dialogCore.js`

Arquivo:

```text
scripts/dialogCore.js
```

Responsabilidade:

- abrir diálogo;
- fechar diálogo;
- ler variáveis do NPC;
- carregar arquivo `.dialogue`;
- processar sheets;
- processar comandos do Dialogue Editor;
- controlar seleção por teclado e mouse;
- atualizar a interface do GUI Editor.

---

### Função principal para NPC

O logic node deve chamar:

```text
scripts/dialogCore.js
openDialog
```

Essa função recebe o próprio NPC como `target`.

O `dialogCore` lê estas variáveis no target:

```text
dialoguePath
dialogueSheet
```

Se `dialoguePath` existir, ele abre o arquivo `.dialogue`.

---

### Formato novo: `.dialogue`

Este é o formato recomendado.

Exemplo de variáveis no NPC:

```text
dialoguePath = others/npcTaberneiro.dialogue
dialogueSheet = sheet_inicio
```

O sistema:

1. carrega o arquivo;
2. procura a sheet inicial;
3. mostra as falas;
4. executa escolhas e funções;
5. salva a última sheet ativa do NPC.

---

### Formato antigo: script JS legado

O sistema ainda aceita o formato antigo usado antes do Dialogue Editor.

Variáveis:

```text
dialogModule = npcTaberneiroDialogs
dialogNumber = 1
```

Esse formato lê dados registrados em:

```js
RPG_ROOT.Dialogs.nomeDoModulo
```

Mas, para novos NPCs, prefira `.dialogue`.

---

### Progresso de diálogo

Para arquivos `.dialogue`, o progresso salvo é:

```text
NPC + arquivo .dialogue -> última sheet ativa
```

Isso significa:

- dois NPCs podem usar o mesmo arquivo e ter progresso separado;
- o mesmo NPC lembra em qual sheet parou;
- quando a conversa reabre, a sheet começa do início;
- se quiser voltar manualmente ao começo, use `Set Dialogue Sheet` para a sheet inicial.

---

### Interface usada pelo diálogo

O diálogo usa a interface:

```text
interface_rpg_dialog
```

Widgets esperados:

```text
dialog_window
dialog_name_panel
dialog_name
dialog_text
dialog_hint
dialog_close_btn
dialog_options_panel
dialog_option_0
dialog_option_1
dialog_option_2
dialog_option_3
```

Se renomear widgets no GUI Editor, atualize a constante `UI` dentro de `dialogCore.js`.

---

## 8. Checklist rápido para NPC novo

Use este checklist quando criar um NPC:

```text
[ ] Criar objeto do NPC na cena
[ ] Adicionar tag NPC
[ ] Adicionar variável dialoguePath
[ ] Adicionar variável dialogueSheet
[ ] Criar arquivo .dialogue em others/
[ ] Criar sheets no Dialogue Editor
[ ] Criar falas com Add Dialogue
[ ] Criar escolhas com Add Choice
[ ] Usar Set Dialogue Sheet para mudar estado da conversa
[ ] Criar script de funções se precisar de Call Function
[ ] Adicionar logic Near + On Input + And + Run Script
[ ] Configurar Run Script para scripts/dialogCore.js -> openDialog
[ ] Testar aproximando do NPC e apertando rpg_interact
```

---

## 9. Problemas comuns

### O NPC não abre diálogo

Verifique:

- O logic node `Run Script` aponta para `scripts/dialogCore.js`.
- A função é `openDialog`.
- O NPC tem `dialoguePath`.
- O caminho do `.dialogue` está correto.
- O player tem tag `Player`, se o node `Near` usa filtro `Player`.
- O input `rpg_interact` existe no Input Mapping.

---

### A opção aparece, mas clicar não funciona

Verifique:

- O input `rpg_pointer_select` existe.
- As opções usam widgets `dialog_option_0`, `dialog_option_1`, etc.
- O mouse está visível quando a interface abre.

---

### A função do Call Function não roda

Verifique:

- O caminho do script está correto.
- A função existe no arquivo.
- O nome da função no Dialogue Editor está igual ao nome no script.
- A função está declarada no topo do arquivo, por exemplo:

```js
function minhaFuncao(target, ctx) {
  console.log("Rodou");
}
```

---

### O diálogo sempre volta para o início

Use `Set Dialogue Sheet` para trocar para a sheet desejada.

O sistema salva a última sheet ativa. Se a conversa volta para a primeira sheet, provavelmente nenhuma troca de sheet foi executada antes de fechar.

---

## 10. Organização sugerida

Para projetos maiores, uma organização boa seria:

```text
others/dialogues/
  taberneiro.dialogue
  guarda.dialogue
  ferreiro.dialogue

scripts/dialogues/
  taberneiroActions.js
  guardaActions.js
  ferreiroActions.js

logics/npcs/
  npcInteract.logic
```

Assim os dados do diálogo ficam separados da lógica JavaScript.

---

## 11. Sistema de inventário

O template agora também possui um inventário modular controlado por:

```text
scripts/inventoryCore.js
```

Esse script funciona como `globalScript`, então fica ativo o tempo inteiro, mesmo quando a cena muda.

Responsabilidades principais:

- abrir e fechar a interface de inventário;
- carregar itens do banco `others/itemDB.db`;
- controlar seleção com teclado e mouse;
- mostrar ícone, quantidade, nome, descrição e gold;
- abrir menu de ação do item com Use, Drop e Cancel;
- usar/equipar item selecionado;
- dropar item selecionado para a dropList;
- configurar atalhos rápidos `1`, `2` e `3` para itens consumíveis;
- avisar o `Main` para trocar entre `GAMEPLAY` e `INVENTORY`.

### Interface do inventário

A interface foi criada no GUI Editor com o nome:

```text
interface_rpg_inventory
```

O menu de ações (`Use`, `Drop`, `Cancel`) fica em uma interface separada, em camada mais alta, para aparecer sempre por cima do inventário:

```text
interface_rpg_inventory_action
```

Widgets principais:

```text
inventory_root
inventory_header
inventory_body
inventory_footer
inventory_grid
inventory_info_panel
inventory_item_name
inventory_item_description
inventory_gold
inventory_action_btn
inventory_slot_0 ... inventory_slot_15
inventory_slot_icon_0 ... inventory_slot_icon_15
inventory_slot_amount_0 ... inventory_slot_amount_15
inventory_hotkey_0 ... inventory_hotkey_2
inventory_hotkey_icon_0 ... inventory_hotkey_icon_2
inventory_hotkey_amount_0 ... inventory_hotkey_amount_2
```

Se renomear esses widgets no GUI Editor, atualize a constante `UI` dentro de `scripts/inventoryCore.js`.

### Inputs do inventário

Os inputs ficam no Input Mapping do projeto:

```text
rpg_inventory       -> abre/fecha inventário
rpg_interact        -> usa/equipa item selecionado
rpg_cancel          -> fecha inventário
rpg_inventory_up    -> move seleção para cima
rpg_inventory_down  -> move seleção para baixo
rpg_inventory_left  -> move seleção para esquerda
rpg_inventory_right -> move seleção para direita
rpg_hotkey_1        -> no inventário configura atalho 1; no gameplay usa atalho 1
rpg_hotkey_2        -> no inventário configura atalho 2; no gameplay usa atalho 2
rpg_hotkey_3        -> no inventário configura atalho 3; no gameplay usa atalho 3
```

Por padrão:

```text
I / C        abre o inventário
WASD/Setas   movem a seleção
E / Enter    abre/confirma o menu de ação
Esc          fecha o menu ou o inventário
1 / 2 / 3    configuram atalhos
Mouse        seleciona slots e botões
Clique no item abre Use / Drop / Cancel
```

### Banco de itens

O inventário lê o banco:

```text
others/itemDB.db
```

Formato recomendado de item:

```json
{
  "id": 1,
  "name": "Potion",
  "icon": "textures/itemIcons/potion.png",
  "description": "Restores health when used.",
  "type": "food",
  "stackable": true,
  "consumable": true,
  "maxStack": 99
}
```

Campos importantes:

- `id`: identificador único do item.
- `name`: nome mostrado no inventário.
- `icon`: textura usada no slot.
- `description`: texto mostrado no painel de informação.
- `type`: categoria do item.
- `stackable`: define se o item empilha.
- `consumable`: define se pode ser usado/consumido.
- `maxStack`: quantidade máxima na pilha.

Tipos de equipamento reconhecidos pelo comportamento padrão:

```text
HEAD
FACE
BODY
FEET
WEAPON
Off-HAND
ACCESSORY1
ACCESSORY2
```

Itens `food` ou `consumable: true` podem ser colocados nos atalhos `1`, `2` e `3`.

### API rápida do inventário

Você pode usar pelo script:

```js
RPG_ROOT.Inventory.open();
RPG_ROOT.Inventory.close();
RPG_ROOT.Inventory.addItem(2, 1);
RPG_ROOT.Inventory.removeItem(2, 1);
RPG_ROOT.Inventory.getSelectedItem();
RPG_ROOT.Inventory.useSelectedItem();
```

Exemplo para adicionar item:

```js
RPG_ROOT.Inventory.addItem(2, 3); // adiciona 3 potions
```

### Integração com o Main

O `main.js` possui o estado:

```js
function state_inventory() {
  // bloqueia gameplay enquanto o inventário está aberto
}
```

Quando o inventário abre, o `Main` muda para:

```text
INVENTORY
```

Quando fecha, volta para:

```text
GAMEPLAY
```

Isso impede controlar o player enquanto o inventário está aberto.

### Checklist rápido do inventário

```text
[ ] Conferir se scripts/inventoryCore.js está nos globalScripts
[ ] Conferir se interface_rpg_inventory existe no GUI Editor
[ ] Conferir se itemDB.db tem itens válidos
[ ] Conferir se os ícones existem em textures/itemIcons/
[ ] Conferir se rpg_inventory existe no Input Mapping
[ ] Apertar I ou C durante o jogo para abrir
[ ] Navegar com WASD ou setas
[ ] Clicar em um item ou apertar E/Enter para abrir Use/Drop/Cancel
[ ] Escolher Use para usar/equipar
[ ] Escolher Drop para remover o item e enviar para dropList
[ ] Usar 1/2/3 no inventário para configurar atalho de consumível
[ ] Usar 1/2/3 no gameplay para consumir o item do atalho
```
---

## 12. Resumo mental do fluxo

```text
Player perto do NPC
  -> aperta rpg_interact
  -> logic do NPC chama dialogCore.openDialog
  -> dialogCore lê dialoguePath/dialogueSheet
  -> carrega arquivo .dialogue
  -> Main troca estado para DIALOG
  -> GUI de diálogo aparece
  -> player avança falas/escolhas
  -> Set Dialogue Sheet altera a sheet ativa
  -> diálogo fecha
  -> Main volta para GAMEPLAY
```

Essa é a ideia central do template.




