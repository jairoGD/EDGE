const RPG_ROOT = globalThis.RPGTemplate || (globalThis.RPGTemplate = {});
RPG_ROOT.NPCState = RPG_ROOT.NPCState || {};

const bartenderState = RPG_ROOT.NPCState.bartender || (RPG_ROOT.NPCState.bartender = {
  lastOrder: "",
  heardRumor: false
});

/*
  Generic dialogue action examples.

  Functions called by DialogCore receive:
  - target: the NPC/object that started the dialogue.
  - ctx.dialog: dialogue API.
  - ctx.main: RPG state hub.
  - ctx.edge: logic API.
*/

function requestWater(target, ctx) {
  bartenderState.lastOrder = "water";
  console.log("[RPG Dialog] Requested water.", target && target.name);
}

function requestBread(target, ctx) {
  bartenderState.lastOrder = "bread";
  console.log("[RPG Dialog] Requested bread.", target && target.name);
}

function deliverOrder(target, ctx) {
  console.log(`[RPG Dialog] Delivered order: ${bartenderState.lastOrder || "none"}.`);
}

function markRumorHeard(target, ctx) {
  bartenderState.heardRumor = true;
  console.log("[RPG Dialog] Rumor marked as heard.");
}

function closeDialogue(target, ctx) {
  if (ctx && ctx.dialog && typeof ctx.dialog.close === "function") ctx.dialog.close();
}
