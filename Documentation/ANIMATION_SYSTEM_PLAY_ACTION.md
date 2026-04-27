# Sistema de Animacao - Play Action (EDGE)

Date: 2026-04-27

## Objetivo
Documentar o comportamento atual do sistema de animacao 3D usado pelo node `Play Action`, incluindo:
- crossfade automatico entre states
- modos `Replace`, `Overlay` e `Additive`
- como os sinais `currentFrame` e `finished` sao calculados

## Escopo atual
- Este documento descreve o fluxo atual da engine.
- Nao existe caminho legado de `blendMode` separado no node `Play Action`.
- O tipo de mistura agora e controlado somente por `Mode`.

## Node Play Action (Logic Editor)
Inputs principais:
- `Object`
- `Action`
- `Speed`
- `Loop`
- `Blend In`
- `Blend Out`
- `Mode` (`Replace`, `Overlay`, `Additive`)
- `Influence` (0..1)

Outputs:
- `Frame` (`currentFrame`)
- `Finished` (`finished`)

## API publica usada pelos nodes
Assinatura atual em runtime:
- `EDGE.playAction(obj, actionName, speed, loop, blendIn, blendOut, influence, mode)`

Fluxo:
1. `ActionNodeExecutionService` resolve e normaliza `Mode`.
2. Chama `EDGE.playAction(...)`.
3. `EDGEAPI` encaminha para `GameObject.playAction(...)`.

## Fluxo interno por frame (deterministico)
Durante `Engine.update()` (play mode):
1. Engine incrementa `_animationIntentFrame`.
2. Para cada objeto:
- chama `beginActionPlaybackFrame(frameId)`
- atualiza `mixer.update(deltaTime)`
- executa scripts/logica (`update`)
- chama `finalizeActionPlaybackFrame(frameId)`

Isso garante que as intencoes de animacao do frame sejam resolvidas em bloco no final do frame.

## Como o Play Action funciona internamente
Quando `playAction(...)` e chamado:
1. Normaliza parametros (`speed`, `blendIn`, `blendOut`, `influence`, `mode`).
2. Decide se a acao usa blend normal ou aditivo:
- `Mode = Additive` -> `THREE.AdditiveAnimationBlendMode`
- outros modos -> `THREE.NormalAnimationBlendMode`
3. Garante que o clip exista (`preloader` -> fallback `fetch` de `/actions/<name>.action`).
4. Registra um `intent` no runtime da acao:
- `lastRequestedFrame`
- `mode`
- `blendIn`
- `blendOut`
- `influence`
- `requestOrder`
5. Aplica entrada da acao (play/fadeIn/weight/timeScale/loop).

## Regras de cada Mode
### 1) Replace
Uso: animacao base do state machine (`idle`, `run`, `attack`, etc).

No final do frame:
- entre as acoes `Replace` requisitadas no frame, apenas a ultima (`requestOrder` maior) e mantida como base.
- outras acoes `Replace` em execucao fazem fade-out com `blendOut` (ou param imediatamente se `blendOut = 0`).
- acoes `Overlay` nao sao derrubadas por essa regra.

### 2) Overlay
Uso: camada complementar por cima da base (ex: reacao, recoil, upper body, etc).

No final do frame:
- `Overlay` nao entra na disputa de "base ativa".
- continua misturando enquanto estiver sendo solicitada ou ate terminar/fade-out.

### 3) Additive
Uso: ajuste aditivo de pose (micro movimento, breathing, recoil leve, offset de tronco, etc).

Comportamento:
- semanticamente e tratado como `overlay`.
- tecnicamente usa `AdditiveAnimationBlendMode`.
- continua paralelo a camada base `Replace`.

## Blend In / Blend Out (com troca de state)
### Blend In
- Controla o tempo para a acao nova ganhar peso.

### Blend Out
- Controla o tempo para a acao antiga perder peso quando ela for descartada pela resolucao do frame.

Exemplo:
- `Attack`: `Blend In = 0.1`, `Blend Out = 0.6`
- troca para `Idle` antes de acabar:
- `Idle` sobe rapido (0.1)
- `Attack` sai suave (0.6)

## Regra importante com varios Play Action no mesmo state
Se existir mais de um `Play Action` no mesmo frame:
- `Replace`: ultimo chamado vence como base.
- `Overlay`/`Additive`: acumulam como camadas extras.

Ordem de execucao no grafo importa para `Replace`.

## Como a acao "ativa" e escolhida
Para `getCurrentActionName()` e selecao de status:
1. prioridade para melhor `Replace` em execucao (maior peso efetivo)
2. se nao houver `Replace`, usa melhor `Overlay`

Isso evita que overlays escondam a animacao base para consultas comuns.

## Output `currentFrame` e `finished`
`ActionPlaybackService.getPlayActionStatus(...)` calcula:
- `currentFrame`: baseado em `action.time`, duracao do clip e fps estimado pelos tracks.
- `finished`: verdadeiro quando ocorre qualquer um:
1. pulso de loop da acao selecionada
2. pulso de finished da acao selecionada
3. wrap de frame detectado (loop continuo)
4. `LoopOnce` chegou ao fim/parou

Observacao:
- em loop, `finished` funciona como pulso (true no evento), nao como estado permanente.

## Integracao com Stop Action
- `stopAction(name, fadeTime)` e `stopAllAnimations(fadeTime)` usam fade-out quando possivel.
- Sem fade (`0`), param imediatamente.

## Boas praticas recomendadas
1. Use `Replace` para animacao principal por state.
2. Use `Overlay` para camadas contextuais.
3. Use `Additive` para ajustes finos de pose.
4. Evite varios `Replace` no mesmo trecho sem necessidade.
5. Mantenha `Blend Out` maior quando quiser saida mais suave em troca de state.

## Checklist rapido de debug
Se uma animacao "sumir" ou "nao trocar":
1. confirme o `Mode` do node (`Replace/Overlay/Additive`).
2. valide ordem de execucao dos `Play Action` no state.
3. cheque se a `.action` existe em `/actions`.
4. teste `Blend Out = 0` para isolar problema de transicao.
5. monitore output `Frame` e `Finished`.
