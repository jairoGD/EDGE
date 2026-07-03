const RPG_ROOT = globalThis.RPGTemplate || (globalThis.RPGTemplate = {});
RPG_ROOT.NPCState = RPG_ROOT.NPCState || {};

const taberneiroState = RPG_ROOT.NPCState.taberneiro || (RPG_ROOT.NPCState.taberneiro = {
  ultimoPedido: "",
  ouviuBoato: false
});

/*
  Funcoes usadas pelo comando "Call Function" do Dialogue Editor.

  Assinatura recebida pelo DialogCore:
  - target: objeto/NPC que iniciou o dialogo.
  - ctx.dialog: API do sistema de dialogo.
  - ctx.edge: API EDGE.
  - ctx.state: estado interno do dialogo atual.
*/

function pedirAgua(target, ctx) {
  taberneiroState.ultimoPedido = "agua";
  console.log("[RPG Dialog] Pedido escolhido: agua", target && target.name);
}

function pedirPao(target, ctx) {
  taberneiroState.ultimoPedido = "pao";
  console.log("[RPG Dialog] Pedido escolhido: pao", target && target.name);
}

function entregarPedido(target, ctx) {
  console.log(`[RPG Dialog] Pedido entregue: ${taberneiroState.ultimoPedido || "nenhum"}`);

  /*
    Exemplo opcional:
    if (ctx.edge && ctx.target) ctx.edge.runlogic(ctx.target);
  */
}

function marcarBoatoOuvido(target, ctx) {
  taberneiroState.ouviuBoato = true;
  console.log("[RPG Dialog] Boato marcado como ouvido.");
}

function encerrar(target, ctx) {
  if (ctx.dialog) ctx.dialog.close();
}

function abrirCompra(target, ctx) {
  if (ctx.dialog) ctx.dialog.close();
  const shop = RPG_ROOT.Shop || null;
  if (shop && typeof shop.openBuy === "function") {
    return shop.openBuy(target, ctx && ctx.context ? ctx.context : {});
  }
  if (ctx.main && typeof ctx.main.openShop === "function") {
    return ctx.main.openShop("buy", target, ctx && ctx.context ? ctx.context : {});
  }
  return false;
}

function abrirVenda(target, ctx) {
  if (ctx.dialog) ctx.dialog.close();
  const shop = RPG_ROOT.Shop || null;
  if (shop && typeof shop.openSell === "function") {
    return shop.openSell(target, ctx && ctx.context ? ctx.context : {});
  }
  if (ctx.main && typeof ctx.main.openShop === "function") {
    return ctx.main.openShop("sell", target, ctx && ctx.context ? ctx.context : {});
  }
  return false;
}
