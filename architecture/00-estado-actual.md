# 00 — Estado actual del código

Resumen honesto de lo que existe hoy en el repo, para que las propuestas de los demás
documentos partan de la realidad y no de una pizarra en blanco.

## Stack actual

- **Render**: Three.js `0.183` con `WebGPURenderer` pero `forceWebGL: true` (corre en WebGL).
- **Lenguaje/build**: TypeScript + Vite 7. Sin framework de UI.
- **UI**: Web Components nativos (Custom Elements + Shadow DOM), uno por panel.
- **HTTP**: `axios` está en dependencias pero **no se usa todavía**.
- **Estado**: store propio mínimo (`StoreManager<T>`, pub/sub) → `GameStore` y `ConsoleStore`.
- **Assets**: modelos `.glb` (`basic_male`, `female-warrior`, `girl`), textura de madera.

## Mapa de carpetas relevante

```
src/
  main.ts                 # registra web components + arranca Sandbox
  sandbox.ts              # dueño del render loop, escena, cámara, luces, terreno, players
  objects/
    game-object.ts        # base: { mesh, name, getPosition() }
    player.ts             # Player extends GameObject (id, speed, dash, targetPosition…)
    box.ts / cylinder.ts  # primitivas para colocar en el editor
  managers/
    input-manager.ts      # clicks/teclas → mueve/dashea al player local
    object-movement-manager.ts  # lerp de movimiento y dash (CLIENTE manda)
    camera-manager.ts     # cámara sigue al player
    editor-manager.ts     # selección/colocación de objetos
    store-manager.ts      # StoreManager<T> genérico (pub/sub)
  shared/
    constants.ts          # cámara, colisión, input, player, terreno, tags de UI
    enums.ts              # Action, CollisionLayer, CollisionShape2D, GameAnimationAction, KeyPressed
    stores.ts             # GameStore, ConsoleStore
    types.ts              # GameState, ConsoleState, PlayerAnimations
    utils.ts              # assert, raycast helpers, etc.
  ui/                     # web components implementados (chat, inventory, contracts, store…)
    concept/              # mockups React v2: la VISIÓN del producto (no se ejecuta)
```

## Cómo funciona hoy el ciclo de juego

`Sandbox.init()` arma renderer/cámara/luces/terreno/UI/player y registra un único
`setAnimationLoop`. En cada frame llama, en orden:

```
inputManager.update → editorManager.update → cameraManager.update → objectMovementManager.update → render
```

- **Movimiento**: click derecho hace raycast contra el terreno, fija `player.targetPosition`
  y `isMoving = true`; `ObjectMovementManager` interpola en línea recta hacia el target.
  La tecla `w` hace un dash en la dirección del cursor (con cooldown).
- **Toda la autoridad está en el cliente.** El `Player.id` se genera con
  `crypto.randomUUID()` en el navegador. No hay servidor, ni red, ni validación.

## Lo que ya está pensado pero no implementado

Estas señales indican hacia dónde apunta el proyecto (úsalas, no las inventes de nuevo):

- `GameState.gameMode: "sandbox" | "multiplayer" | null` — el modo multiplayer ya está
  contemplado en los tipos, solo que vacío.
- `GameState.mappedPlayers: Record<string, number>` — un mapeo id→algo; encaja con la idea
  de mapear *id de entidad del servidor* → índice/handle local. Ver [12](./12-integracion-cliente.md).
- `constants.ts` ya define **toda una capa de combate en constantes**: radios de colisión
  (player/enemigos S/M/L/proyectil), rangos de habilidad (short/medium/long/ultra), daños,
  velocidad de proyectil, y *world bounds*. No hay sistema que las use aún.
- `enums.ts` define `CollisionLayer` (bitmask: TERRAIN/PLAYER/ENEMY/PROJECTILE/WALLS/ABILITIES),
  `CollisionShape2D` (circle/box/line) y `GameAnimationAction` (incluye `dash`, `sword-attack`).
- `README.md` menciona **WebSockets + ECS (ECSY)** como intención original, pero **eso quedó
  obsoleto**: ya **no se usa ECS**. El proyecto adoptó una **arquitectura custom** (clases que
  extienden `GameObject` + managers con `update(delta, elapsed)` en orden fijo). El backend Go
  **replica ese mismo patrón** (entidades + managers), no un framework ECS (ver [05](./05-game-loop-y-arquitectura.md)).
- `.env`: `VITE_BASE_API_URL=http://localhost:3000` — ya hay un hueco para apuntar al backend.
- `src/ui/concept/` contiene la maqueta React completa (v2) con toda la economía, facciones,
  contratos, inventario, rooms, etc. Es la **fuente de verdad del diseño de producto** y de
  ahí salen los modelos de datos del doc [11](./11-sistemas-de-dominio.md).

## Deudas / incoherencias a corregir cuando toque

Nada de esto bloquea el diseño, pero conviene anotarlo:

1. **World bounds vs terreno.** `COLLISION_WORLD_BOUNDS_*` está en `-5..5` pero el terreno es
   un plano de `40×40` y el player arranca en `(20, 0, -20)`. Los límites de mundo deberán
   venir de la **room/escena** (data), no de constantes globales. Ver [09](./09-modo-sandbox-engine.md).
2. **Y se fuerza a 0** en el raycast de movimiento (`point.y = 0`). Funciona para suelo plano,
   pero el pathfinding real necesita altura/navmesh. Ver [07](./07-movimiento-y-pathfinding.md).
3. **`catch {}` silenciosos** en el input manager. Para depurar netcode habrá que loguear.
4. **ID del jugador generado en cliente.** Debe pasar a ser asignado por el servidor en el
   join. El UUID local solo sirve para el sandbox offline.
5. **`forceWebGL: true`.** Bien por compatibilidad ahora; revisar cuando el render exija más.

## Conclusión

El cliente está en un punto sano para pivotar: la lógica de movimiento ya está aislada en un
manager, el estado ya pasa por un store, y los modos (`sandbox`/`multiplayer`) ya existen como
concepto. El plan **no tira nada de esto**; lo reubica: el movimiento/combate/estado se vuelven
*predicción* sobre una verdad que ahora vive en Go. Ver [12](./12-integracion-cliente.md).
