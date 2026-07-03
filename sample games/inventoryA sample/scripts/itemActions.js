/*
  ItemActions
  -----------
  Funcoes chamadas pelos itens configurados no itemDB.db.

  No Database Editor, campos do tipo Func apontam para:
  - Script: scripts/itemActions.js
  - Function: uma das funcoes abaixo

  O InventoryCore chama a funcao escolhida passando um contexto:
  {
    inventory, item, data, state, edge,
    consumeSelectedItem, dropSelectedItem,
    equipItem, unequipItem
  }
*/

function useConsumable(ctx) {
  const item = ctx && ctx.item ? ctx.item : null;
  if (!item) return false;

  console.log(`[RPG Item] Usou consumivel: ${item.name}`);
  if (ctx && typeof ctx.consumeSelectedItem === "function") {
    return ctx.consumeSelectedItem();
  }
  return false;
}

function equipItem(ctx) {
  const item = ctx && ctx.item ? ctx.item : null;
  if (!item) return false;

  if (ctx && typeof ctx.equipItem === "function") {
    const equipped = ctx.equipItem();
    if (equipped) console.log(`[RPG Item] Equipou: ${item.name}`);
    return equipped;
  }

  console.warn("[RPG Item] InventoryCore nao forneceu ctx.equipItem.");
  return false;
}

function inspectItem(ctx) {
  const item = ctx && ctx.item ? ctx.item : null;
  if (!item) return false;

  console.log(`[RPG Item] Inspecionou: ${item.name}`);
  return true;
}
