const RPG_ROOT = globalThis.RPGTemplate || (globalThis.RPGTemplate = {});
RPG_ROOT.Dialogs = RPG_ROOT.Dialogs || {};

RPG_ROOT.Dialogs.npcTaberneiroDialogs = {
  DIALOGS: {
    1: [
      ["text", "Taberneiro", "Bem-vindo a EDGE. Este e o primeiro NPC do template RPG portado da BGE."],
      [
        "question",
        "Taberneiro",
        [
          "O que voce quer saber?",
          "Tem trabalho por aqui?",
          "Que lugar e esse?",
          "Nada, obrigado."
        ],
        ["askWork", "askPlace", "goodbye"]
      ]
    ],
    2: [
      ["textAction", "Taberneiro", "Se voce encontrar pocoes pelo mapa, traga para o balcao. Por enquanto isto roda como acao de dialogo.", "logQuest"],
      ["endDialog", "Taberneiro", "Boa sorte. Volte quando quiser testar novas ramificacoes."]
    ],
    3: [
      ["text", "Taberneiro", "Isto e o sample de inventario da EDGE virando base de RPG. O Main controla quando voce esta jogando, conversando ou usando menu."],
      ["endDialog", "Taberneiro", "Esse porteiro de estados evita abrir inventario e dialogo ao mesmo tempo."]
    ],
    4: [
      ["endDialog", "Taberneiro", "Tudo bem. Aperte E de novo quando quiser conversar."]
    ]
  },
  ACTIONS: {
    askWork(ctx) {
      ctx.dialog.gotoDialog(2);
    },
    askPlace(ctx) {
      ctx.dialog.gotoDialog(3);
    },
    goodbye(ctx) {
      ctx.dialog.gotoDialog(4);
    },
    logQuest() {
      console.log("[RPG Dialog] Acao de dialogo executada: logQuest");
    }
  }
};
