const RPG_ROOT = globalThis.RPGTemplate || (globalThis.RPGTemplate = {});

/*
  Ações padrão dos itens do template RPG.

  O InventoryCore chama estas funções quando o item selecionado possui o campo
  "func" no itemDB.db. A função decide se o item deve ser consumido, equipado
  ou apenas executar algum efeito.
*/

function createInventoryActions() {
  function getContextItem(ctx) {
    return ctx && ctx.item ? ctx.item : null;
  }

  function useConsumable(ctx) {
    const item = getContextItem(ctx);
    if (!item) return false;

    console.log(`[RPG Inventory] Usou consumivel: ${item.name}`);
    if (ctx && typeof ctx.consumeSelectedItem === "function") {
      ctx.consumeSelectedItem();
    }
    return true;
  }

  function equipItem(ctx) {
    const item = getContextItem(ctx);
    if (!item || !ctx || !ctx.data) return false;

    const type = String(item.type || "EQUIP").toUpperCase();
    ctx.data.equips = ctx.data.equips || {};
    ctx.data.equips[type] = { ...item, amount: 1 };

    console.log(`[RPG Inventory] Equipou ${type}: ${item.name}`);
    if (typeof ctx.consumeSelectedItem === "function") {
      ctx.consumeSelectedItem();
    }
    return true;
  }

  function inspectItem(ctx) {
    const item = getContextItem(ctx);
    if (!item) return false;

    console.log(`[RPG Inventory] Inspecionou: ${item.name}`);
    return true;
  }

  return {
    useConsumable,
    equipItem,
    inspectItem
  };
}

RPG_ROOT.InventoryActions = {
  ...(RPG_ROOT.InventoryActions || {}),
  ...createInventoryActions()
};

this.InventoryActions = RPG_ROOT.InventoryActions;
