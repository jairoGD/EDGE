# Prefab Spawn: Pool + Reveal When Ready (Roadmap)

Objetivo: eliminar hitch no `Spawn Prefab` e remover flick visual (mesh sem textura) sem exigir configuração manual do usuário.

## Status geral

- [x] Fase 0 - Telemetria de spawn e baseline
- [x] Fase 1 - Reveal somente quando render-ready (pipeline inicial)
- [x] Fase 2 - Pool de instância (reuso real de objetos)
- [ ] Fase 3 - Pré-instanciação automática (warm-up)
- [x] Fase 4 - Auto-seleção de prefabs candidatos
- [ ] Fase 5 - Robustez final + testes de regressão

## Fase 0 - Telemetria de spawn e baseline

- [x] Medir tempo de spawn por prefab (`samples`, `avg`, `max`, `last`).
- [x] Expor métricas em memória para depuração (`engine.prefabSpawnMetrics`).
- [x] Gate de log de profiling (`engine.debugSpawnPrefabProfile`).

Critério de pronto:
- Conseguimos comparar antes/depois de cada otimização por prefab.

## Fase 1 - Reveal somente quando render-ready

- [x] Spawn inicial oculto quando em play.
- [x] Espera por integridade de render (`ensureRenderableGeometryForRoots` + checagens de mesh/loading).
- [x] Reveal assíncrono com restore de visibilidade original.
- [x] Tratamento de edge cases (objeto removido antes do reveal, falha no pipeline).
- [x] Marcação de render-ready por prefab (`engine.markPrefabRenderReady`).

Critério de pronto:
- Spawn não aparece parcialmente (sem malha/textura) durante a montagem.

## Fase 2 - Pool de instância (reuso real)

Escopo inicial (seguro):
- [x] Reuso para spawns em runtime sem `PrefabActor` aninhado.
- [x] Reuso prioritário para casos sem física dinâmica/complexa.
- [x] Desativar/reativar instância sem destruir/recriar a hierarquia inteira.
- [x] Retorno ao pool ao fim de `lifeTime` (em vez de `removeGameObjectRecursive`).
- [x] Fallback automático para spawn normal quando não for seguro reutilizar.

Critério de pronto:
- Spawns repetidos do mesmo prefab reduzem custo de CPU e evitam picos.

## Fase 3 - Pré-instanciação automática (warm-up)

- [x] Criar instâncias "quentes" em background para prefabs candidatos.
- [x] Warm-up com budget por frame (evitar travar carregamento inicial).
- [x] Ready flag por prefab após warm-up efetivo.
- [x] Política de quantidade por prefab (ex.: min 1, max N configurável interno).

Critério de pronto:
- Primeiro spawn perceptível de prefabs candidatos sem hitch relevante.

## Fase 4 - Auto-seleção de candidatos

- [x] Identificar automaticamente prefabs usados em `Spawn Prefab` nos graph scripts.
- [x] Considerar histórico de uso (frequência de spawn) para priorização.
- [x] Invalidar/reaquecer quando prefab mudar em disco/editor.

Critério de pronto:
- Usuário não precisa marcar manualmente quais prefabs serão pré-instanciados.

## Fase 5 - Robustez final + regressão

- [x] Garantir limpeza de pool ao parar jogo/recarregar cena.
- [x] Evitar reuso de instância obsoleta após alteração de prefab (invalidar pool por prefab).
- [x] Limpar índices do pool quando objetos são removidos manualmente em runtime.
- [ ] Testar cenários com luzes (Point/Spot/Directional), sem helper em play.
- [ ] Testar sequência rápida de spawn/despawn.
- [ ] Testar coexistência com blend/anim/script startup.
- [ ] Testar fallback quando algum item do pool ficar inválido.

Critério de pronto:
- Sistema confiável em sessão longa, sem vazamento e sem regressão visual.

## Checklist operacional (para ir completando)

- [x] Criar documento de roadmap no repositório.
- [x] Implementar primeira entrega da Fase 2.
- [ ] Validar com teste manual no caso real do `fireball`.
- [ ] Medir ganho com métricas de spawn.
- [ ] Ajustar limites/política do pool.
- [x] Fechar Fase 2 e iniciar Fase 3.
