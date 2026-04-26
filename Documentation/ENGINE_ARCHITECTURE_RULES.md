# Regras Gerais de Arquitetura (EDGE)

## Objetivo
Evitar regressao por acoplamento excessivo e crescimento de arquivos monoliticos.

## Regras

1. Evitar monolitos.
- Nao concentrar novas features em arquivos gigantes.
- Preferir modulos pequenos por dominio.

2. Programacao simples e direta.
- Funcionalidades da engine devem facilitar scripts claros e objetivos.
- Evitar API complicada para tarefas comuns.

3. API-first para gameplay.
- Nodes devem usar `EDGEAPI` (ou submodulos), nao chamadas diretas espalhadas de `Engine`.

4. Sem namespace `Scene`.
- A engine opera com uma unica cena ativa.
- Padronizar namespaces como `EDGE.Object`, `EDGE.Audio`, `EDGE.Camera`.

5. Estabilizacao primeiro.
- Nao manter caminho legado por padrao.
- Preferir um caminho unico e previsivel de execucao.

