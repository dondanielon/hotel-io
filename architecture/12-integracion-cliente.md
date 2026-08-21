# 12 — Integración con el cliente

> Cómo conectar el cliente Three.js/TS actual al backend Go **sin tirar lo que ya funciona**.
> El cliente actual es client-authoritative; el plan lo convierte en *predictor + renderer*.
> Esto es un **plan**: no se modifica código ahora (solo esta carpeta).

## Filosofía del refactor

El cliente ya tiene una estructura sana que encaja con el modelo:
- un **store** (`GameStore`) para estado global,
- **managers** que hacen `update(delta, elapsed)` en orden dentro del render loop,
- modos `sandbox`/`multiplayer` ya tipados,
- un `mappedPlayers: Record<string, number>` que insinúa el mapeo id↔entidad.

El refactor **no reescribe**: añade un `NetworkManager` y reubica la autoridad. En `sandbox`
casi todo sigue igual (autoridad local); en `multiplayer` los managers pasan a predecir.

## Piezas nuevas en el cliente

### 1. `NetworkManager` (nuevo manager)
Hermano de los managers actuales, también con `update(delta, elapsed)`:
- abre/gestiona el **WebSocket** al gateway (doc [04](./04-netcode-y-protocolo.md)),
- serializa **commands** (protobuf) y los envía con `seq`/`clientTick`,
- recibe **snapshots/eventos**, los mete en buffers,
- expone al resto: "estado autoritativo más reciente", "lastProcessedSeq", eventos.

```
// Orden propuesto en el render loop (multiplayer):
networkManager.update()      // drena red: aplica snapshots a buffers, dispara eventos
inputManager.update()        // captura input → emite commands (no muta mundo)
predictionManager.update()   // jugador local: predice + reconcilia contra snapshots
interpolationManager.update()// entidades remotas: interpola entre 2 snapshots
cameraManager.update()       // igual que hoy
editorManager.update()       // emite EditorOp en multiplayer; muta local en sandbox
render()
```

### 2. Buffer de reconciliación (jugador local)
- Guarda commands enviados no confirmados (con `seq`).
- Al llegar snapshot: descarta `seq <= lastProcessedSeq`, parte de la pos autoritativa,
  **re-aplica** los pendientes (doc [03](./03-autoridad-del-servidor.md)). Corrección suave si diverge.

### 3. Buffer de interpolación (entidades remotas)
- Guarda los 2 últimos snapshots por entidad; renderiza ~100 ms en el pasado interpolando
  pos/rotación (doc [07](./07-movimiento-y-pathfinding.md)). Reemplaza el lerp directo para *otros*.

### 4. `NavMap` cliente
- Copia de la navegación de la room (del `Welcome`/`RoomConfig`) para predecir rutas igual que
  el servidor (doc [07](./07-movimiento-y-pathfinding.md)).

## Cómo evolucionan los managers actuales

| Manager actual | Hoy | En `multiplayer` | En `sandbox` |
|----------------|-----|------------------|--------------|
| `InputManager` | click → setea target/dash directo | click → **emite command** (`MoveTo`/`Dash`/`CastAbility`) | igual que hoy (autoridad local) |
| `ObjectMovementManager` | mueve a todos por lerp | **predice** solo al jugador local; los remotos los mueve el interpolador | sigue moviendo local (es la autoridad) |
| `EditorManager` | crea/mueve objetos directo | **emite `EditorOp`**; aplica al recibir confirmación del server | crea/mueve local directo |
| `CameraManager` | sigue al player local | igual | igual |
| `StoreManager`/`GameStore` | estado global | + estado de red (lastSeq, server tick, AoI) | igual |

> La regla: en **multiplayer**, los managers que *mutaban el mundo* pasan a *emitir intención* y
> a *aplicar lo que el servidor confirma*; en **sandbox** siguen mutando directo. El mismo
> `gameMode` que ya existe es el interruptor.

## Mapeo entidad servidor ↔ objeto cliente

- El servidor asigna `entityId` (uint64) en el `Welcome`/snapshots. El cliente mantiene un mapa
  `entityId → { mesh, GameObject }`. El `mappedPlayers` actual es el germen de esto; se
  generaliza a `mappedEntities` (jugadores, enemigos, proyectiles, furni).
- El `Player.id` generado con `crypto.randomUUID()` en cliente deja de ser autoritativo: en
  multiplayer, el id real lo da el servidor. El UUID local solo se usa en sandbox offline.
- Al recibir una entidad nueva en un snapshot → instanciar el mesh desde su `prefab/modelRef`
  (los `.glb` ya cargados). Al recibir `removed` → quitar el mesh.

## Predicción de combate en el cliente

- Al castear, el cliente **predice** el feedback (animación, proyectil "fantasma") y envía
  `CastAbility`. Si el servidor lo **rechaza** (cooldown/rango/recurso), llega un evento/ack que
  **cancela** la predicción (doc [08](./08-sistema-de-combate.md)). El daño y las muertes **nunca** se predicen como
  definitivos: se muestran al confirmarlos el servidor (mostrar daño falso y retirarlo se siente
  peor que un pequeño delay).
- Cooldowns/energía: el cliente los muestra como predicción inmediata, pero el servidor es quien
  permite el siguiente cast (el `lastDashTime` de `GameStore` se vuelve una copia de feedback).

## Sandbox: el cliente como autoridad local

En `sandbox` el cliente corre la simulación localmente (como hoy, ampliado):
- mismo `EditorManager` para colocar prefabs/enemigos,
- los **sliders** mutan un `SimConfig` local que los managers leen cada frame (migrar las
  constantes de `constants.ts` a `SimConfig` con esos defaults; doc [09](./09-modo-sandbox-engine.md)),
- opción futura: cargar el **core de simulación en WASM** para que sandbox y servidor compartan
  exactamente las mismas reglas (doc [09](./09-modo-sandbox-engine.md)).

## REST vs WebSocket en el cliente

- **REST** (`axios`, ya en deps, con `VITE_BASE_API_URL`): login, perfil, catálogo de tienda,
  inventario, contratos, listado de rooms. Cacheable, no urgente.
- **WebSocket** (`NetworkManager`): todo lo de tiempo real dentro de una room (movimiento,
  combate, chat local, editor en vivo, presence de la room).

## Orden sugerido de cambios en el cliente (resumen, sin tocar nada aún)

1. Añadir `NetworkManager` + esquema de mensajes (protobuf compartido con Go).
2. Hacer que `InputManager` pueda **emitir commands** (manteniendo el modo local para sandbox).
3. Separar movimiento **local (predicción)** de **remoto (interpolación)** en/junto al
   `ObjectMovementManager`.
4. Añadir reconciliación al jugador local.
5. Migrar `constants.ts` de combate/movimiento a `SimConfig` (defaults intactos).
6. Hacer que `EditorManager` emita `EditorOp` en multiplayer.
7. Mapear `entityId` del servidor a meshes (`mappedEntities`).

Cada paso es incremental y deja el sandbox funcionando en todo momento. Ver el orden global en
el [roadmap](./14-roadmap.md).
