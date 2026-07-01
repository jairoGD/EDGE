const RPG_ROOT = globalThis.RPGTemplate || (globalThis.RPGTemplate = {});
RPG_ROOT.Dialogs = RPG_ROOT.Dialogs || {};
RPG_ROOT.NPCState = RPG_ROOT.NPCState || {};

/*
  Exemplo completo de dialogo para NPC.

  Formatos aceitos pelo DialogCore:
  - ["text", "Nome", "Texto"]
    Mostra uma fala normal e avanca com confirmar/click.

  - ["textAction", "Nome", "Texto", "nomeDaAcao"]
    Mostra uma fala e executa ACTIONS.nomeDaAcao quando a fala avancar.

  - ["question", "Nome", ["Pergunta", "Opcao 1", "Opcao 2"], ["acao1", "acao2"]]
    Mostra opcoes. Cada opcao chama a acao na mesma posicao.

  - ["changeDialog", numero]
    Troca automaticamente para outro bloco de dialogo.

  - ["endDialog", "Nome", "Texto final"]
    Mostra a fala final e fecha ao confirmar/clicar.

  O DialogCore chama as ACTIONS com este contexto:
  - ctx.dialog  -> API do dialogo: gotoDialog, close, advanceSentence...
  - ctx.target  -> NPC/objeto que chamou o dialogo pelo Run Script.
  - ctx.edge    -> API EDGE, incluindo EDGE.runlogic().
  - ctx.main    -> state machine principal do template.
  - ctx.state   -> estado interno do dialogo atual.
*/

const taberneiroState = RPG_ROOT.NPCState.taberneiro || (RPG_ROOT.NPCState.taberneiro = {
  ultimoPedido: "",
  ouviuBoato: false
});

RPG_ROOT.Dialogs.npcTaberneiroDialogs = {
  DIALOGS: {
    1: [
      ["text", "Taberneiro", "Bem-vindo. Este NPC demonstra o sistema de dialogo do template RPG da EDGE."],
      [
        "question",
        "Taberneiro",
        [
          "O que voce quer fazer?",
          "Pedir agua",
          "Pedir pao",
          "Ouvir um boato",
          "Encerrar conversa"
        ],
        ["pedirAgua", "pedirPao", "ouvirBoato", "encerrar"]
      ]
    ],

    2: [
      ["text", "Taberneiro", "Ja volto com seu pedido."],
      ["textAction", "Taberneiro", "Aqui esta. A acao desta fala ja foi executada.", "entregarPedido"],
      ["changeDialog", 4]
    ],

    3: [
      ["textAction", "Taberneiro", "Dizem que existe uma logic global cuidando dos eventos do mapa.", "marcarBoatoOuvido"],
      ["text", "Taberneiro", "Se quiser, voce pode chamar uma .logic por script usando EDGE.runlogic()."],
      [
        "question",
        "Taberneiro",
        [
          "Quer continuar?",
          "Voltar ao menu",
          "Fechar dialogo"
        ],
        ["voltarAoMenu", "encerrar"]
      ]
    ],

    4: [
      [
        "question",
        "Taberneiro",
        [
          "Mais alguma coisa?",
          "Voltar ao inicio",
          "Ouvir boato",
          "Fechar"
        ],
        ["voltarAoInicio", "ouvirBoato", "encerrar"]
      ]
    ],

    5: [
      ["endDialog", "Taberneiro", "Tudo bem. Interaja comigo de novo quando quiser testar outro fluxo."]
    ]
  },

  ACTIONS: {
    pedirAgua(ctx) {
      taberneiroState.ultimoPedido = "agua";
      ctx.dialog.gotoDialog(2);
    },

    pedirPao(ctx) {
      taberneiroState.ultimoPedido = "pao";
      ctx.dialog.gotoDialog(2);
    },

    entregarPedido(ctx) {
      console.log(`[RPG Dialog] Pedido entregue: ${taberneiroState.ultimoPedido || "nenhum"}`);

      /*
        Exemplos de execucao de logic por script:

        ctx.edge.runlogic(ctx.target);
          Executa a primeira .logic anexada ao NPC/objeto atual.

        ctx.edge.runlogic(ctx.target, "logics/minhaLogica.logic");
          Executa uma .logic especifica usando o NPC/objeto atual como alvo.

        ctx.edge.runlogic("global");
          Executa a logic global configurada no projeto.

        ctx.edge.runlogic("global", "logics/eventoGlobal.logic");
          Executa uma .logic especifica usando o host global como alvo.
      */
    },

    ouvirBoato(ctx) {
      ctx.dialog.gotoDialog(3);
    },

    marcarBoatoOuvido() {
      taberneiroState.ouviuBoato = true;
      console.log("[RPG Dialog] Boato marcado como ouvido.");
    },

    voltarAoMenu(ctx) {
      ctx.dialog.gotoDialog(4);
    },

    voltarAoInicio(ctx) {
      ctx.dialog.gotoDialog(1);
    },

    encerrar(ctx) {
      ctx.dialog.gotoDialog(5);
    }
  }
};
