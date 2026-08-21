# 15 — Arquitectura del cliente

> Plan de arquitectura para el cliente (Three.js + TS), no solo cómo se conecta a la red (eso
> está en [12](./12-integracion-cliente.md)). Aquí: cómo debe quedar estructurado el cliente para soportar
> multiplayer autoritativo, sandbox/editor, y todos los paneles de UI con datos reales —
> partiendo de tu **arquitectura custom actual** (`GameObject` + managers + `StoreManager`) y
> sin reescribirla, solo extendiéndola.

## Capas del cliente (objetivo)

```
┌──────────────────────────────────────────────────────────────────────┐
│  UI LAYER — Web Components (chat, inventory, contracts, store, editor) │
│  leen/escriben stores; nunca tocan Three.js directamente               │
└───────────────┬───────────────────────────────────────┬──────────────┘
                │ (stores: pub/sub)                     │ (commands de UI)
┌───────────────▼───────────────────────────────────────▼──────────────┐
│  APP / STATE LAYER                                                     │
│  GameStore (mundo) · UIStore (paneles) · NetStore (red) · EditorStore │
│  StoreManager pub/sub (lo que ya tienes, ampliado)                     │
└───────────────┬───────────────────────────────────────┬──────────────┘
                │                                       │
┌───────────────▼───────────────┐       ┌───────────────▼──────────────┐
│  SIM/PRESENTATION LAYER        │       │  NETWORK LAYER                │
│  Managers (update(dt) en orden)│◀─────▶│  NetworkManager (WS)          │
│  - InputManager                │       │  - serializa commands         │
│  - PredictionManager (local)   │       │  - recibe snapshots/eventos   │
│  - InterpolationManager (remoto)       │  - buffers reconc./interp.    │
│  - MovementManager (sandbox)   │       │  REST client (axios)          │
│  - CameraManager               │       │  - login, perfil, tienda…     │
│  - EditorManager               │       └───────────────────────────────┘
│  - CombatFXManager             │
└───────────────┬───────────────┘
┌───────────────▼───────────────────────────────────────────────────────┐
│  RENDER LAYER — Three.js                                               │
│  Scene · entidades (entityId → mesh) · cámara · luces · terreno        │
│  EntityViewRegistry (instancia/actualiza/elimina meshes desde estado)  │
└────────────────────────────────────────────────────────────────────────┘
```

Regla de oro de capas: **la UI no toca Three.js; los managers no tocan el DOM; ambos se
comunican por stores y commands.** Hoy ya casi lo cumples (los Web Components están aislados);
esto lo formaliza.

## Cómo evoluciona cada pieza actual

### `Sandbox` (bootstrap)
Hoy hace de todo (renderer, cámara, luces, terreno, UI, player, loop). Objetivo: que sea solo
el **compositor** que arma las capas y arranca el loop. Extraer:
- la creación de entidades → un **`EntityViewRegistry`** (ver abajo),
- la carga de mundo → un **`SceneLoader`** que construye la escena desde una `Scene` (doc [09](./09-modo-sandbox-engine.md))
  en vez de hardcodear terreno/player.

### `GameObject` y subclases
Se mantienen como la **vista** de una entidad (el mesh + presentación). En multiplayer dejan de
ser autoridad: su `position` la fija el estado autoritativo/interpolado, no el cliente. En
sandbox siguen siendo autoridad local. Es el mismo `GameObject`, distinto "quién lo mueve".

### Managers
Ver la tabla de evolución en [12](./12-integracion-cliente.md). Resumen: los que mutaban el mundo
(`ObjectMovementManager`, `EditorManager`) pasan a **emitir intención** en multiplayer y a
**aplicar lo confirmado**; en sandbox siguen mutando directo. Se añaden `NetworkManager`,
`PredictionManager`, `InterpolationManager`, `CombatFXManager`.

### `StoreManager` / `GameStore`
Tu store pub/sub es la base correcta. Se **divide por dominio** para no tener un mega-store:
- **`GameStore`**: estado del mundo/simulación visible (modo, player local, cámara, acción).
- **`NetStore`**: estado de red (conectado, RTT, server tick, lastProcessedSeq, calidad).
- **`UIStore`**: qué paneles están abiertos, foco, posición de ventanas flotantes.
- **`EditorStore`**: objeto a colocar, selección, valores de sliders (SimConfig local).
- **`SessionStore`**: identidad, wallet, loadout, facción activa (datos de cuenta vía REST).

Los Web Components se **suscriben** a su store relevante y se re-renderizan al cambiar; los
managers leen/escriben los suyos. Esto reemplaza los datos mock que hoy tienen los paneles.

## EntityViewRegistry (el puente estado ↔ Three.js)

El componente nuevo más importante del cliente. Mapea **entidades** (del servidor o del sandbox
local) a **meshes** de Three.js, y los mantiene sincronizados:

```
EntityViewRegistry
  views: Map<entityId, { gameObject, mesh, prefabId }>

  onEntityAppear(state)   → instanciar mesh desde su prefab/modelRef (.glb ya cargado), add a scene
  onEntityUpdate(state)   → aplicar pos/rot/anim (directo en sandbox; interpolado en multiplayer)
  onEntityRemove(id)      → quitar mesh de la escena, liberar
```

- Generaliza tu `mappedPlayers: Record<string, number>` a **todas** las entidades (jugadores,
  enemigos, proyectiles, furni).
- El `entityId` lo asigna el servidor en multiplayer; en sandbox lo asigna el cliente.
- Desacopla la red de Three.js: el `NetworkManager` actualiza estado, el registry refleja ese
  estado en meshes. Cambiar el transporte no toca el render y viceversa.

## Render layer: consideraciones

Tu render ya funciona; estas son mejoras a tener en el radar conforme crezca el número de entidades:

- **Instancing** para entidades repetidas (proyectiles, mismos muebles, enemigos iguales):
  `InstancedMesh` en vez de un mesh por objeto. Crítico para rooms con muchos enemigos/proyectiles.
- **Presupuesto de sombras**: hoy una directional con shadow map 2048². Con muchas entidades,
  limitar qué proyecta sombra (solo player/grandes) para no hundir el frame rate.
- **WebGPU vs WebGL**: hoy `forceWebGL: true`. Mantenerlo por compatibilidad; reevaluar quitar
  el force cuando el render exija más (partículas, post-proceso) y el soporte WebGPU sea sólido.
- **Culling/LOD**: para rooms grandes, no renderizar lo fuera de cámara; LOD para modelos lejanos.
- **Pooling de meshes**: reutilizar meshes de proyectiles/FX en vez de crear/destruir (igual que
  el pooling de `clickPointer` que ya haces, generalizado).
- **Separar simulación de render**: el render interpola a la tasa del monitor; la lógica corre a
  su ritmo. El `Timer` que ya usas (con Page Visibility API) es la base correcta.

## Capa de assets

- **GLTFLoader** ya en uso. Centralizar en un **`AssetManager`** que cachee modelos por
  `modelRef` (no recargar `basic_male.glb` por cada jugador; clonar el `gltf.scene` / usar
  `SkeletonUtils.clone` para skinned meshes).
- Un **catálogo prefab → asset** (datos): cada prefab declara su `modelRef`; el registry pide el
  modelo al `AssetManager`. Esto conecta el sistema de prefabs (doc [09](./09-modo-sandbox-engine.md)) con el render.
- **Animaciones**: tu `PlayerAnimations` (idle/run/walk/tpose…) y `GameAnimationAction`
  (incluye dash/sword-attack) → un **`AnimationController`** por entidad que mapea el `anim`
  del snapshot a la `AnimationAction` correcta, con crossfade (el `PLAYER_ANIMATION_FADE_DURATION`
  ya existe). El servidor manda *qué* animación; el cliente la reproduce.
- **Precarga**: cargar los assets de una room al hacer join (de su `Scene`) antes de spawnear, con
  una pantalla/transición de carga.

## UI ↔ datos (conectar los paneles reales)

Hoy los paneles (`inventory-panel`, `contracts-panel`, `friends-panel`, etc.) tienen **datos
mock**. El plan:

- Cada panel se **suscribe a un store** (`SessionStore` para inventario/loadout/wallet/facción,
  un `SocialStore` para amigos/presence, etc.) y renderiza desde ahí.
- Los stores se **hidratan vía REST** al entrar (perfil, inventario, contratos, catálogo de
  tienda) y se **actualizan vía WS** para lo que cambia en vivo (presence de amigos, chat,
  recompensas de contrato al instante, drops recogidos).
- Las **acciones de UI** (equipar, comprar, activar contrato, enviar whisper) emiten:
  - un **request REST** si es transaccional (comprar, equipar) → al confirmar, refrescan el store;
  - o un **command WS** si es de mundo (chat de room, editor, mover) (doc [04](./04-netcode-y-protocolo.md)).

El patrón de Web Component que ya tienes (Shadow DOM, `customElements.define`, eventos
custom como `nav-open`/`faction-select`) es perfecto; solo cambia la **fuente de datos**:
de mock → store hidratado por backend.

## El editor en el cliente

El sandbox/engine vive sobre todo en el cliente (doc [09](./09-modo-sandbox-engine.md)). Piezas:

- **`EditorManager`** (ya existe, lo amplías): selección, colocación, mover/rotar/escalar con
  **gizmos** (`TransformControls` de Three.js), borrar.
- **Panel de propiedades**: un Web Component que muestra los `editorParams` del prefab
  seleccionado y permite editarlos (escribe en `EditorStore` → aplica a la entidad/escena).
- **Sliders de SimConfig**: Web Components bindeados a claves de `SimConfig` en `EditorStore`.
  En sandbox mutan el `SimConfig` local que los managers leen cada frame; en multiplayer emiten
  `EditorOp{SetSimConfig}` (doc [09](./09-modo-sandbox-engine.md)).
- **Save/Load de escenas**: serializar la `Scene` (prefabs colocados + SimConfig) y mandarla por
  REST; cargarla reconstruye la escena vía `SceneLoader` + `EntityViewRegistry`.
- **Migrar `constants.ts`** de movimiento/combate a defaults de `SimConfig` (doc [09](./09-modo-sandbox-engine.md)): los
  managers del cliente leen `SimConfig` en vez de constantes, igual que el servidor.

## Modos del cliente

El `gameMode` que ya tienes (`"sandbox" | "multiplayer"`) es el interruptor maestro:

| | `sandbox` | `multiplayer` |
|---|-----------|---------------|
| Autoridad | local (el cliente simula) | el servidor (el cliente predice) |
| `NetworkManager` | inactivo (o solo para guardar escenas vía REST) | activo (WS) |
| Movimiento | `MovementManager` local (como hoy) | `PredictionManager` (local) + `InterpolationManager` (remotos) |
| Editor/sliders | libres | solo dueño, validados por server |
| Fuente de entidades | local | snapshots del server |

El objetivo de diseño: **cambiar de modo no cambia el render ni la UI**, solo cambia quién es
autoridad y de dónde vienen las entidades. El `EntityViewRegistry` es agnóstico al modo.

## Resumen de piezas nuevas/cambiadas en el cliente

**Nuevas**: `NetworkManager`, `PredictionManager`, `InterpolationManager`, `EntityViewRegistry`,
`AssetManager`, `AnimationController`, `SceneLoader`, `CombatFXManager`, stores por dominio
(`NetStore`/`UIStore`/`EditorStore`/`SessionStore`/`SocialStore`), `NavMap` cliente, panel de
propiedades + sliders del editor.

**Evolucionan**: `Sandbox` (a compositor), `InputManager` (emite commands), `ObjectMovementManager`
(predicción/sandbox), `EditorManager` (emite `EditorOp`), `GameObject` (vista, no autoridad),
los Web Components (datos reales en vez de mock), `constants.ts` → `SimConfig`.

**Se mantienen**: el patrón Web Component, el `StoreManager` pub/sub, el `Timer`/loop, `CameraManager`,
la estructura `GameObject` + managers (¡es la base correcta!).

El roadmap del cliente, milestone a milestone, está en [16](./16-cliente-roadmap.md).
