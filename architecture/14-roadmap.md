# 14 — Roadmap

> El principio rector #5 (doc [01](./01-vision-y-pilares.md)): **incremental y vertical**. No construir todos los
> subsistemas a la vez. Primero la columna vertebral (un jugador moviéndose con autoridad del
> servidor), luego todo lo demás colgado de ahí. Cada milestone deja algo **jugable y medible**.

## M0 — Cimientos (sin red todavía)

**Meta**: el motor de simulación puro corre y es testeable; el protocolo está definido.
**Estado: ✅ HECHO** — implementado en [`../server/`](../server) (monorepo). `go test ./...` y `go run ./cmd/server` verdes.

- [x] Repo Go (monorepo `server/`, módulo `github.com/dondanielon/hotel-io/server`). Postgres +
      Redis vía `docker-compose.yml` + `migrations/0001_init.sql` (infra lista; se consume en M5).
- [x] `internal/sim/world`: `World` custom (entidades como structs + componentes como datos),
      structs base (`Entity`, `Player`, `CombatStats`, `Collider`, `PathFollower`). **Sin ECS** (doc [05](./05-game-loop-y-arquitectura.md)).
- [x] `MovementManager` + grid `NavMap` + A* con esquiva de obstáculos (doc [07](./07-movimiento-y-pathfinding.md)). Tests deterministas.
- [x] Esquema `.proto` del protocolo (`proto/game.proto`, doc [04](./04-netcode-y-protocolo.md)). *Codegen Go+TS diferido a M1*
      (no hace falta para compilar el motor; `make proto` cuando entre la red).
- [x] **Done**: `TestEntityFollowsPathToGoal` mueve una entidad por una ruta A* a tick fijo y
      llega al destino; `TestMovementDeterministic` confirma la reproducibilidad.

## M1 — Columna vertebral: un jugador autoritativo en una room

**Meta**: te conectas, te mueves con click, y el servidor manda. Esto valida TODO el modelo.

- [ ] Gateway mínimo: acepta WebSocket, sin auth real aún (stub).
- [ ] `RoomInstance` con tick loop (doc [05](./05-game-loop-y-arquitectura.md)): inbox de commands, snapshots de salida.
- [ ] Cliente: `NetworkManager`, envía `MoveTo`, recibe snapshots (doc [12](./12-integracion-cliente.md)).
- [ ] Cliente: predicción + reconciliación del jugador local (doc [03](./03-autoridad-del-servidor.md)).
- [ ] Validación de movimiento (clamp a navegable, anti speed-hack).
- **Done cuando**: mueves tu personaje, se siente instantáneo, pero matas el server y se detiene
  (la autoridad es real). El RTT y las correcciones se ven en el panel debug.

## M2 — Multijugador real en una room

**Meta**: dos+ clientes se ven moverse suavemente en la misma room.

- [ ] Join/leave (doc [06](./06-rooms-y-sesiones.md)): el server asigna `entityId`, manda `Welcome` + spawn/despawn.
- [ ] Cliente: interpolación de entidades remotas (doc [07](./07-movimiento-y-pathfinding.md)); mapeo `entityId → mesh`.
- [ ] Snapshots delta (aún sin AoI; room pequeña = todo es AoI).
- [ ] Auth real (login → JWT → sesión en Redis) y registry de rooms en Redis.
- **Done cuando**: dos navegadores en la misma room se ven moverse fluido y consistente.

## M3 — Combate

**Meta**: dash + habilidades + proyectiles + daño + muerte, todo validado por el servidor.

- [ ] `Dash` validado (cooldown + clamp por obstáculos).
- [ ] `AbilityDef` data-driven + `AbilitySystem`/`ProjectileSystem`/`CombatSystem` (doc [08](./08-sistema-de-combate.md)).
- [ ] Set inicial: 1 skillshot (line), 1 AoE (circle), 1 melee. Sin hitscan aún.
- [ ] `CombatStats` por entidad; muerte/respawn básicos.
- [ ] Cliente: predicción de cast + cancelación si el server rechaza; daño/muerte solo al confirmar.
- **Done cuando**: dos jugadores pelean con habilidades y el resultado es justo y consistente.

## M4 — Enemigos y modo sandbox

**Meta**: el engine. Colocar objetos/enemigos y mover sliders en vivo.

- [ ] `Prefab`/`Scene`/`SimConfig` (doc [09](./09-modo-sandbox-engine.md)); cargar Scene → construir World.
- [ ] Migrar `constants.ts` de combate/movimiento a `SimConfig` (defaults intactos).
- [ ] `AISystem` (state machine) → enemigos que persiguen y atacan reusando el pipeline (doc [08](./08-sistema-de-combate.md)).
- [ ] `EditorOp` (Place/Move/Delete/SetParam/SetSimConfig); el `EditorManager` los emite.
- [ ] Sliders de la UI bindeados a `SimConfig`; efecto en vivo (sandbox local y room multiplayer).
- [ ] Spawners para probar oleadas.
- **Done cuando**: en sandbox sueltas enemigos, peleas, y mueves un slider de daño/velocidad y
  el cambio se siente al instante.

## M5 — RPG / social / economía

**Meta**: el juego "de verdad" alrededor del combate.

- [ ] Servicios de cuenta sobre Postgres (doc [10](./10-modelo-de-datos-y-persistencia.md), [11](./11-sistemas-de-dominio.md)): Inventory, Economy (+ledger), Loadout.
- [ ] Loadout → `CombatStats` al hacer join. Equipar/desequipar.
- [ ] Tienda (REST, compra transaccional). Las tres monedas.
- [ ] Contratos: progreso por eventos del game server; activar/claim.
- [ ] Facciones + reputación + rangos.
- [ ] Bus (NATS): eventos de dominio del game server → persistencia transaccional.
- [ ] Conectar los paneles ya implementados (inventory/contracts/store/friends) a datos reales.
- **Done cuando**: ganas un ítem en combate, lo equipas, mejora tus stats, y nada se pierde
  ante un crash del game server.

## M6 — Social en vivo, rooms persistidas y pulido

**Meta**: el mundo Habbo cohesionado.

- [ ] Chat completo (SAY/ROOM por game server; WHISPER/PARTY por bus). Moderación básica.
- [ ] Presence + amigos en vivo (doc [11](./11-sistemas-de-dominio.md)).
- [ ] Party + entrar juntos a instancias; matchmaking ligero para PvP/dungeons (doc [06](./06-rooms-y-sesiones.md)).
- [ ] Rooms persistidas (Habbo): guardar/cargar layout (Scene en `room_definition`).
- [ ] AoI con spatial grid para rooms sociales grandes (doc [04](./04-netcode-y-protocolo.md)).
- [ ] Ranking/temporadas; leaderboards.
- **Done cuando**: la gente vive en rooms, decora, socializa, pelea y progresa de forma persistente.

## Más allá (mejoras diferidas, anotadas para no olvidarlas)

- Hitscan + **lag compensation** (rebobinado de mundo) si el PvP exige precisión (doc [08](./08-sistema-de-combate.md)).
- **Core de sim en WASM** compartido cliente/servidor (cero divergencia, doc [09](./09-modo-sandbox-engine.md)).
- **Migración de rooms** entre game servers (balanceo/deploys sin downtime, doc [06](./06-rooms-y-sesiones.md)).
- **WebTransport/UDP** cuando el soporte de navegador madure (doc [04](./04-netcode-y-protocolo.md)).
- **UGC**: escenas públicas creadas por usuarios como rooms jugables (doc [09](./09-modo-sandbox-engine.md)).
- Object store para escenas/replays grandes.

## Riesgos y cómo mitigarlos

| Riesgo | Mitigación |
|--------|------------|
| Sobre-ingeniería temprana (microservicios para 0 jugadores) | Monolito modular; extraer solo al doler (doc [02](./02-arquitectura-de-sistemas.md)). |
| Divergencia predicción cliente vs servidor | Reglas como **datos** compartidos; tests deterministas en `sim`; plan WASM. |
| GC del game server a 30 Hz | Componentes de valor, pools, medir con pprof desde M1 (doc [05](./05-game-loop-y-arquitectura.md)). |
| Cheating | Server-authoritative estricto desde M1; validar todo; métricas de commands rechazados. |
| Pérdida de economía ante crash | Estado de cuenta en Postgres transaccional + ledger; nunca optimista en disco (doc [10](./10-modelo-de-datos-y-persistencia.md)). |
| Reescribir el juego dos veces (engine vs juego) | Una sola simulación, dos modos de hospedaje (doc [09](./09-modo-sandbox-engine.md)). |
| Netcode imposible de depurar | Observabilidad + panel debug en cliente desde M1 (doc [13](./13-stack-tecnologico.md)). |

## La primera semana, en concreto

Si quieres empezar **mañana**, el orden mínimo de mayor aprendizaje:
1. Levantar el repo Go + Postgres/Redis en docker-compose.
2. Implementar `sim` custom (entidades + managers, sin ECS) con `MovementManager` + grid A* y un test que mueva una entidad.
3. Definir el `.proto` con `MoveTo` y `Snapshot`.
4. Un `RoomInstance` con tick loop que acepte un `MoveTo` y emita `Snapshot` por WebSocket.
5. En el cliente, un `NetworkManager` que mande `MoveTo` y dibuje el snapshot.

Con eso tienes **M1** y habrás validado el 80% de las decisiones de arquitectura con el 5% del código.
