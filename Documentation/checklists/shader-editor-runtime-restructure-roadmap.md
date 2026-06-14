# Shader Editor Runtime Restructure Roadmap

Objetivo: transformar o Shader Editor em uma fonte única, responsiva e poderosa para gerenciar materiais em tempo real, mantendo flexibilidade para customização visual via nodes.

## North Star

- [ ] O material exibido na cena deve sempre refletir o graph atual, sem depender do Shader Editor estar aberto.
- [ ] Edição de valores deve atualizar o preview no próximo frame, sem reload visual perceptível.
- [ ] Mudanças pequenas devem atualizar uniforms/propriedades, não reconstruir o material inteiro.
- [ ] Mudanças estruturais devem recompilar somente quando necessário.
- [ ] O `.mat` deve salvar o shader graph como fonte primária; UIs legadas devem editar o graph por baixo.
- [ ] O sistema deve aceitar nodes cada vez mais avançados sem criar acoplamento com o inspector.

## Problemas Atuais

- [ ] O graph ainda é aplicado como tradução para propriedades de `MeshStandardMaterial`.
- [ ] O hot path do editor mistura preview, autosave, inspector refresh e material apply.
- [ ] Sliders/inputs podem disparar muitas aplicações completas por segundo.
- [ ] Texturas podem ser recarregadas/reatribuídas sem cache suficiente durante edição.
- [ ] Alguns nodes de textura/processamento usam CPU/canvas em vez de shader/GPU.
- [ ] O estado do material precisa ser zerado/aplicado de modo idempotente em todos os caminhos.
- [ ] O sistema antigo de texture layers ainda compete conceitualmente com o shader graph.

## Arquitetura Alvo

```mermaid
flowchart LR
    UI["Shader Editor UI"] --> Delta["Graph Delta Queue"]
    Delta --> Runtime["MaterialGraphRuntime"]
    Runtime --> Cache["Texture/Uniform Cache"]
    Runtime --> Compiler["Graph Compiler"]
    Compiler --> Material["Runtime Material"]
    Material --> Scene["Scene Renderer"]
    Runtime --> Save["Debounced .mat Save"]
    Inspector["Inspector UI"] --> Delta
```

## Fase 1 — Preview Em Tempo Real

- [x] Criar `queueShaderGraphPreviewApply(material, graph, reason)` com `requestAnimationFrame`.
- [x] Coalescer múltiplas mudanças no mesmo frame em uma única aplicação.
- [x] Separar apply imediato de autosave.
- [x] Remover `refreshInspector` do caminho de `oninput`.
- [x] Manter `refreshInspector` apenas para mudanças estruturais ou commit final.
- [x] Aumentar debounce de autosave para evitar escrita durante edição contínua.
- [x] Garantir que `markSceneDirty()` não faça trabalho pesado no hot path.
- [x] Adicionar medição simples de tempo de apply em modo debug.

### Critérios De Aceite

- [ ] Arrastar slider de cor/valor atualiza visualmente sem engasgos perceptíveis.
- [x] Digitar ou arrastar controles não reconstrói o inspector a cada evento.
- [x] Várias mudanças no mesmo frame geram só um apply.
- [x] Remover uma conexão limpa o material no frame seguinte.

## Fase 2 — Graph Como Fonte Única Do Material

- [ ] Definir defaults oficiais do `Material Output` para todos os sockets.
- [ ] Remover dependência de valores antigos do material como fallback visual.
- [ ] Fazer inspector de cor/textura editar nodes, não propriedades diretas.
- [ ] Fazer pickers de textura criarem/alterarem `Image Texture` nodes.
- [x] Fazer controles PBR criarem/alterarem `Value` nodes conectados ao output.
- [ ] Salvar `.mat` com `userData.shaderGraph` como fonte primária.
- [ ] Tratar propriedades legadas apenas como import/migração.
- [x] Criar rotina única `applyShaderGraphMaterialState()` usada por editor, scene load e save.

### Critérios De Aceite

- [x] Abrir cena aplica shader graph sem abrir editor.
- [ ] Inspector e Shader Editor nunca divergem visualmente.
- [ ] Remover nodes/conexões limpa mapas, cores, opacidade e escalares antigos.
- [ ] Arquivos `.mat` novos podem ser reconstruídos só a partir do graph.

## Fase 3 — `MaterialGraphRuntime`

- [x] Criar classe `MaterialGraphRuntime`.
- [x] Um runtime por material aberto no Shader Editor.
- [x] Runtime mantém `graph` e `dirtyFlags`.
- [ ] Runtime mantém `compiledGraph`, `textures` e `uniforms`.
- [ ] Adicionar dirty flags:
  - [x] `topologyDirty` para nodes/links.
  - [x] `uniformDirty` para números/cores/sliders.
  - [x] `textureDirty` para paths/config de textura.
  - [x] `renderStateDirty` para alpha/blending/depth.
- [x] Criar API `runtime.setGraph(graph)`.
- [x] Criar API `runtime.patchNodeValue(nodeId, key, value)`.
- [x] Criar API `runtime.patchLinks(links)`.
- [x] Criar API `runtime.applyToMaterial(material)`.
- [x] Reutilizar runtime no load da cena e no editor.

### Critérios De Aceite

- [x] Alterar RGB/Value atualiza só uniform/propriedade correspondente quando a topologia não muda.
- [x] Alterar link marca topologia/render state como dirty e cai em apply completo seguro.
- [x] Texturas carregadas permanecem cacheadas durante edição.
- [x] O mesmo material aberto no editor não cria múltiplos runtimes concorrentes.

## Fase 4 — Cache Forte De Texturas

- [x] Criar cache por path absoluto + opções relevantes.
- [x] Reutilizar textura existente quando `path`, `flipY` e papel da textura são iguais.
- [x] Registrar callbacks tardios para texturas cacheadas ainda carregando.
- [x] Evitar dispose/recreate quando a textura final não mudou.
- [x] Suportar invalidar cache por versão quando arquivo muda.
- [ ] Diferenciar cache editor-preview de cache runtime se necessário.
- [ ] Medir quantas texturas são criadas por segundo em edição debug.

### Critérios De Aceite

- [x] Arrastar sliders não recarrega textura.
- [x] Reaplicar graph com mesmo path mantém a mesma instância de textura.
- [x] ColorRamp/textura processada atualiza quando a imagem termina de carregar.
- [x] Reload manual de asset invalida cache corretamente.

## Fase 5 — Compiler Incremental

- [ ] Separar evaluator CPU atual em fases:
  - [x] `analyzeGraph()` inicial via assinaturas de topologia/textura.
  - [x] `resolveOutputs()` inicial via `compiledGraph.outputValues`.
  - [x] `buildUniformLayout()`.
  - [x] `buildMaterialPatch()`.
- [x] Cachear resultado por assinatura do graph.
- [x] Criar assinatura estável de topology.
- [x] Criar assinatura separada para textura.
- [x] Criar assinatura separada para valores/uniforms.
- [x] Evitar apply/recompile visível quando node desconectado muda.
- [x] Recalcular só subárvores afetadas por node editado.
- [x] Detectar ciclos no evaluator e registrar diagnóstico.
- [x] Criar diagnósticos de graph inválido sem quebrar material anterior.

### Critérios De Aceite

- [x] Alterar node desconectado não recompila material visível.
- [x] Alterar valor em node conectado atualiza apenas outputs dependentes.
- [x] Graph inválido mostra erro sem deixar material preto.
- [x] Ciclos são bloqueados ou marcados com diagnóstico claro.

## Fase 6 — Shader GPU Real

- [x] Definir backend GLSL inicial para `MeshStandardMaterial.onBeforeCompile`.
- [x] Gerar funções GLSL iniciais para nodes de cor e matemática.
- [x] Transformar `RGB` e `Value` em uniforms.
- [x] Transformar `ColorRamp` em função GLSL para modo RGB.
- [x] Transformar `Hue/Saturation`, `Brightness/Contrast`, `Gamma`, `Invert` em GLSL.
- [x] Transformar `Mix Color` em GLSL.
- [x] Transformar `Image Texture` em sampler uniform.
- [x] Gerar código inicial por socket do `Material Output`.
- [x] Manter fallback CPU apenas para compatibilidade temporária.

### Critérios De Aceite

- [x] `Image Texture -> ColorRamp -> Base Color` funciona sem depender do editor usando fallback estável.
- [ ] Reativar `Image Texture -> ColorRamp -> Base Color` na GPU sem instabilidade/piscada.
- [x] Editar RGB/Value troca uniform, sem recompilar shader.
- [ ] Editar link/topologia recompila shader apenas uma vez.
- [ ] Material não pisca preto durante recompilação.

## Fase 7 — Render State Por Graph

- [ ] Definir como `Alpha` controla `transparent`, `alphaTest`, `alphaHash` e `depthWrite`.
- [ ] Adicionar socket/controle para modo de transparência no output.
- [ ] Adicionar suporte a `Double Sided`/face orientation via graph ou material metadata.
- [ ] Tratar normal map, AO, roughness, metalness e emissive como outputs oficiais.
- [ ] Definir política de fallback para sockets desconectados.
- [ ] Expor preview de render state no editor.

### Critérios De Aceite

- [ ] Conectar/desconectar Alpha muda transparência corretamente.
- [ ] Roughness/Metalness desconectados voltam para defaults do output.
- [ ] Normal/AO não deixam resíduos antigos ao remover conexões.
- [ ] Render state não depende de controles antigos do inspector.

## Fase 8 — Unificação Com Texture Layers

- [ ] Mapear sistema atual de texture layers para nodes equivalentes.
- [ ] Criar node `Layer Stack` se for necessário preservar fluxo antigo.
- [ ] Migrar `.mat` com `textureLayers` para shader graph.
- [ ] Evitar dois pipelines competindo no mesmo material.
- [ ] Manter apenas um caminho de renderização final.
- [ ] Criar ferramenta de migração para materiais existentes.

### Critérios De Aceite

- [ ] Material com texture layers abre como graph editável.
- [ ] Salvar material não reintroduz estado duplicado.
- [ ] Runtime usa um pipeline consistente para todos os materiais.
- [ ] Inspector mostra a mesma fonte de verdade do shader editor.

## Fase 9 — UX De Editor Responsivo

- [ ] Atualizar links sem reconstruir todos os nodes quando só move node.
- [ ] Atualizar node DOM específico quando só muda valor.
- [ ] Virtualizar node graph se houver muitos nodes.
- [ ] Adicionar mini-profiler do shader editor.
- [ ] Mostrar status `Preview updated`, `Compiling`, `Error`, `Saved`.
- [ ] Adicionar overlay de erros por node/socket.
- [ ] Adicionar toggle de auto-preview para graphs muito pesados.
- [ ] Adicionar botão `Force Recompile`.

### Critérios De Aceite

- [ ] Mover nodes não dispara apply de material.
- [ ] Editar controles não recria DOM do graph inteiro.
- [ ] Graphs grandes continuam navegáveis.
- [ ] Erros são visíveis no editor sem quebrar a cena.

## Fase 10 — Poder De Customização

- [ ] Adicionar grupos/subgraphs.
- [ ] Adicionar node reroute.
- [ ] Adicionar frames/comments.
- [ ] Adicionar presets de materiais.
- [ ] Adicionar biblioteca de node groups reutilizáveis.
- [ ] Adicionar exposed parameters para scripts/logic nodes controlarem shader.
- [ ] Adicionar animação por uniforms sem recompilar.
- [ ] Adicionar preview sphere/plane/cube embutido no editor.
- [ ] Adicionar import/export de shader graph.

### Critérios De Aceite

- [ ] Usuário cria material complexo sem tocar em código.
- [ ] Scripts podem animar parâmetros expostos em runtime.
- [ ] Presets são graphs reais, não caminhos paralelos.
- [ ] Node groups podem ser compartilhados entre materiais.

## Fase 11 — Testes E Segurança Visual

- [ ] Testar desconexão de cada socket do `Material Output`.
- [ ] Testar load de cena sem editor aberto.
- [ ] Testar textura cacheada ainda carregando.
- [ ] Testar graph inválido/cíclico.
- [ ] Testar autosave sem travar preview.
- [ ] Testar migração de material legado.
- [ ] Testar não regressão de alpha/transparência.
- [ ] Testar múltiplos objetos compartilhando o mesmo material.
- [ ] Testar edição de material usado por cena aberta.

### Critérios De Aceite

- [ ] Nenhum graph inválido deixa material preto sem diagnóstico.
- [ ] Todas as operações comuns têm teste automatizado.
- [ ] Tests cobrem editor-runtime e scene-load-runtime.
- [ ] Bugs de estado antigo grudado ficam cobertos permanentemente.

## Ordem Recomendada De Execução

- [ ] 1. Implementar preview scheduler com `requestAnimationFrame`.
- [ ] 2. Tirar autosave/inspector refresh do hot path.
- [ ] 3. Introduzir `MaterialGraphRuntime`.
- [ ] 4. Adicionar cache forte de texturas.
- [ ] 5. Separar dirty flags e apply incremental.
- [ ] 6. Migrar nodes de cor/matemática para uniforms/GLSL.
- [ ] 7. Migrar `ColorRamp` para GPU.
- [ ] 8. Unificar texture layers dentro do graph.
- [ ] 9. Expandir node library e exposed parameters.
- [ ] 10. Polir UX, profiler e diagnósticos.

## Métricas De Sucesso

- [ ] Mudança de RGB/Value reflete no material em até 1 frame.
- [ ] Slider contínuo mantém edição fluida sem stutter perceptível.
- [ ] Mudança de valor não recria textura nem recompila shader.
- [ ] Mudança de link recompila no máximo uma vez.
- [ ] Abrir cena aplica todos os graphs sem abrir o editor.
- [ ] Remover conexão nunca deixa estado antigo no material.
- [ ] Graph inválido mostra erro, mas preserva último material válido.
- [ ] Materiais novos não dependem de sistema paralelo fora do graph.
