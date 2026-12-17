# 17 — Plan de ejecución del backend (gateway · game servers · servicios de cuenta · bus)

> Plan operativo para construir el backend en el repo **`ais-summoner`**, siguiendo la
> arquitectura de los docs [02](./02-arquitectura-de-sistemas.md), [04](./04-netcode-y-protocolo.md), [05](./05-game-loop-y-arquitectura.md), [06](./06-rooms-y-sesiones.md), [10](./10-modelo-de-datos-y-persistencia.md) y [13](./13-stack-tecnologico.md).
> Escrito el 2026-09-21 contra el estado **real** del código, no contra el estado que los
> docs suponen.

---

## 1. Correcciones al estado que asumen los docs

Antes de planear, hay que corregir cuatro cosas que los docs dan por ciertas y no lo son:

| Doc | Dice | Realidad |
|-----|------|----------|
| [14](./14-roadmap.md) | «M0 ✅ HECHO — implementado en `../server/` (monorepo)» | **No existe `server/`**. No hay motor de simulación, ni `.proto`, ni docker-compose, ni migraciones. M0 está **sin empezar**. |
| [13](./13-stack-tecnologico.md) | Layout `hotel-io-server/` como monorepo junto al cliente | El backend vive en un **repo separado**: `ais-summoner` (remote `hotel-hub.git`). |
| [00](./00-estado-actual.md) | Terreno = plano 40×40; managers = input/editor/camera/movement; `src/ui/concept/` es la fuente de diseño | Terreno = `plaza.glb` con collider derivado; hay además `ability`, `particle`, `light`, `toon`, `water` managers, `Weapon`/`SwordSlash`, ataque de espada y toggle de correr. **`src/ui/concept/` ya no existe** (los modelos de dominio del doc 10 quedan sin fuente viva: el doc 10 pasa a ser la referencia). |
| — | — | `ais-summoner` tiene historia de un prototipo **Gin + MongoDB + OIDC**, con **todos los archivos borrados en el working tree** (deleciones sin commitear). |

**Decisión sobre el código viejo de `ais-summoner`**: arrancar limpio. Mongo se descarta
(el doc 10 es relacional + ledger transaccional → Postgres). Se rescatan solo dos ideas:
el flujo OIDC de `internal/pkg/authenticator` (para Google login más adelante) y el wrapper
de Redis. Recomendación: commitear las deleciones como «reset backend» para que la historia
quede legible, en vez de arrastrar un working tree sucio.

---

## 2. Decisiones que este plan fija

Se fijan ahora para no re-discutirlas en cada fase. Lo que queda abierto está en §8.

| Tema | Decisión | Por qué |
|------|----------|---------|
| Repo | `ais-summoner`, módulo `github.com/dondanielon/ais-summoner` | Ya existe y es el repo del backend. Los docs [13](./13-stack-tecnologico.md)/[14](./14-roadmap.md) hay que corregirlos a esto. |
| Despliegue inicial | **Un binario** (`cmd/server`) = gateway + game server + servicios, con fronteras de paquete estrictas | Doc [02](./02-arquitectura-de-sistemas.md): monolito modular, microservicios solo al doler. |
| Transporte juego | WebSocket binario, `coder/websocket` | Doc [04](./04-netcode-y-protocolo.md)/[13](./13-stack-tecnologico.md). |
| Serialización | protobuf (`proto/` en el backend = fuente de verdad; codegen Go + TS) | Un esquema, dos lenguajes. |
| Postgres | local vía docker-compose, driver `jackc/pgx`, migraciones `goose` | Cloud DB **no decidida** (§8) — por eso todo acceso va detrás de repositorios. |
| Redis | local vía docker-compose, `redis/go-redis` | Sesiones, presence, room registry, rate-limit. |
| Message bus | **interfaz `events.Bus` desde el día 1**; impl 1 = in-process (canales), impl 2 = NATS | Permite escribir los publishers/consumers reales sin levantar NATS todavía; cambiar de impl es una línea en el wiring. |
| Object store | **GCS**, detrás de interfaz `blob.Store`; impl local `fsblob` para dev | Evita depender de GCP para correr en local. |
| Auth | JWT propio (email+password, argon2id) en F2; Google OIDC como proveedor adicional después | Simple primero; el OIDC viejo se reintroduce como una `IdentityProvider` más. |
| Simulación | custom, sin ECS (doc [05](./05-game-loop-y-arquitectura.md)) | Espejo del cliente. |

---

## 3. Layout del repo `ais-summoner`

Adaptado del doc [13](./13-stack-tecnologico.md). **Las fronteras de paquete son las futuras fronteras de proceso.**

```
ais-summoner/
  cmd/
    server/main.go          # F1+: monolito (gateway + game server + servicios)
    gateway/main.go         # F6: solo gateway
    gameserver/main.go      # F6: solo game servers
    loadbot/main.go         # F3+: cliente headless de carga
  proto/                    # FUENTE DE VERDAD del protocolo (.proto)
  internal/
    gateway/                # upgrade WS, auth de sesión, rate-limit, enrutado a room
    transport/              # envelope [msgType|payload], codecs, conn read/write pumps
    sim/                    # EL MOTOR — sin red, sin DB, determinista
      world/                # World + Entity/Player/Enemy/Projectile + componentes
      managers/             # movement, collision, ability, projectile, combat, ai
      nav/                  # NavMap grid + A*
      combat/               # AbilityDef, efectos, daño
    room/                   # RoomInstance: tick loop, inbox, snapshots, AoI, join/leave
    registry/               # room registry + presence sobre Redis
    services/               # módulos hoy, procesos mañana (todos detrás de interfaz)
      auth/ inventory/ economy/ social/ contracts/ factions/ rooms/ ranking/
    domain/                 # entidades y reglas puras compartidas
    events/                 # Bus (interfaz) + inproc/ + nats/ + definición de eventos
    store/
      postgres/             # repos con pgx
      redis/                # repos efímeros
      blob/                 # interfaz Store + gcs/ + fsblob/
    config/                 # carga de env
    obs/                    # slog, prometheus, pprof
  migrations/
  pkg/mathx/                # Vec2/Vec3
  docker-compose.yml        # postgres + redis (+ nats en F5)
  Makefile                  # proto, migrate, run, test, lint
```

**Regla dura**: `internal/sim` no importa `transport`, `store`, `services` ni nada de red o DB.
Es lo que la hace testeable de forma determinista y compilable a WASM en el futuro.

**Regla de servicios**: cada `services/X` expone una interfaz en su paquete
(`type Inventory interface { ... }`) y el game server **solo** conoce la interfaz. En F1–F5 la
implementación se inyecta por llamada de función; en F6 se cambia por un cliente gRPC sin tocar
al llamador.

---

## 4. Las cuatro piezas que pediste, en concreto

### 4.1 Gateway
Responsabilidad mínima y estable desde F1:
1. `GET /ws` → upgrade a WebSocket.
2. Validar JWT del query param/header **una sola vez** (F1: stub que acepta cualquier id; F2: real contra Redis `session:{token}`).
3. Rate-limit por conexión (mensajes/s y bytes/s, token bucket en memoria; Redis solo si hay varias instancias).
4. Resolver destino: leer `registry` → `¿qué game server hospeda la room?`. En monolito es una llamada de función; en F6 es proxy WS o redirect `{gameServerId, url}`.
5. Crear la `Conn` (read pump → decodifica C2S → `room.Inbox`; write pump → drena snapshots/eventos).

Es **stateless**: toda la verdad de «quién está dónde» vive en Redis.

### 4.2 Game servers
- Un proceso hospeda N `RoomInstance`. Cada room = **una goroutine** dueña exclusiva de su `World` (nadie más lo muta → sin locks en el hot path).
- Tick fijo 30 Hz: `drenar inbox → validar commands → managers.Update(w, dt) en orden fijo → construir snapshot → encolar a los write pumps`.
- Orden de managers espejo del cliente: `movement → collision → ability → projectile → combat → ai`.
- Emite **eventos de dominio** al bus (`PlayerKilled`, `ItemPickedUp`, `XpGained`); **nunca** escribe Postgres en el tick.
- Publica en el registry al crear/destruir instancia y al entrar/salir jugadores.
- Presupuesto: 0 alocaciones por tick en el camino caliente (buffers reutilizados, structs de valor); medir con pprof desde F2.

### 4.3 Servicios de cuenta
Stateless sobre Postgres/Redis. Orden de construcción por dependencia:
1. **auth** (F2) — bloquea todo lo demás: registro, login, JWT, sesión en Redis.
2. **rooms** (F4) — metadata + `scene` JSONB; la necesita el join real.
3. **inventory** + **economy** (F5) — ítems, loadout, wallet, `currency_ledger`, tienda transaccional.
4. **contracts**, **factions**, **social**, **ranking** (F5–F6) — se cuelgan de los eventos que ya emite el game server.

Regla del doc [10](./10-modelo-de-datos-y-persistencia.md) que no se negocia: **gastar dinero nunca es optimista** (TX en Postgres manda);
**ganar loot sí es optimista** en la sim y se persiste por evento con dedupe idempotente.

### 4.4 Message bus
```go
package events
type Event interface{ Topic() string; ID() string }   // ID = clave de idempotencia
type Bus interface {
    Publish(ctx context.Context, e Event) error
    Subscribe(topic string, h Handler) (Unsubscribe, error)
}
```
- **F1–F4**: `inproc` (canales con buffer + worker pool). Cero infra, mismo código de negocio.
- **F5**: `nats` (JetStream para los topics que no pueden perderse: económicos). Los topics económicos son **durables**; chat y presence son **fire-and-forget**.
- Todo consumidor deduplica por `Event.ID()` → reentregas del bus son inocuas.

Topics iniciales: `game.player.killed`, `game.item.dropped`, `game.item.picked`, `game.xp.gained`,
`game.contract.progressed`, `presence.changed`, `chat.whisper`, `chat.party`.

---

## 5. Fases

Cada fase deja algo corriendo y medible. El mapeo con el doc [14](./14-roadmap.md) está entre paréntesis.

### F0 — Andamio (≈ M0)
- `go mod init`, layout de §3, `Makefile`, `.env.example`, `slog` + config.
- `docker-compose.yml`: Postgres 16 + Redis 7. `migrations/0001_init.sql` con el DDL del doc [10](./10-modelo-de-datos-y-persistencia.md) (solo `account`, `player` por ahora; el resto llega con su servicio).
- `pkg/mathx` (Vec2/Vec3 de valor).
- `internal/sim/world`: `Entity`, `Player`, `CombatStats`, `Collider`, `PathFollower`, `World`.
- `internal/sim/nav`: grid `NavMap` + A* con esquiva.
- `MovementManager` con **los mismos parámetros que el cliente** (`PLAYER_SPEED 1.5`, `PLAYER_RUN_SPEED 3.5`, `PLAYER_DASH_SPEED 10`, `PLAYER_DASH_DURATION 0.3`, `PLAYER_ROTATION_SPEED 10`) → si divergen, la predicción del cliente se corrige constantemente.
- `proto/game.proto` con `C2S{MoveTo, Dash, Ping}` y `S2C{Welcome, Snapshot, Pong}`; `make proto` genera Go y TS.
- **Done**: `go test ./internal/sim/...` mueve una entidad por una ruta A* a tick fijo, de forma determinista y reproducible.

### F1 — Columna vertebral: un jugador autoritativo (≈ M1)
- `transport`: envelope `[msgType u8][payload]`, read/write pumps por conexión.
- `gateway` mínimo: upgrade WS, auth **stub**, rate-limit, entrega la conexión a una room hardcodeada.
- `room.RoomInstance`: goroutine + ticker 30 Hz, inbox de commands, `Welcome` + snapshot **full** cada tick.
- Validación de `MoveTo`/`Dash`: destino navegable, clamp a bounds de la room, cooldown de dash server-side.
- **Cliente** (`hotel-io`): `NetworkManager`, `PredictionManager` (reconciliación por `lastProcessedSeq`), y el switch `gameMode === "multiplayer"` que convierte `InputManager` en emisor de intents. El `EditorManager`, `ability/particle/water/toon` siguen igual (puramente visuales).
- Panel debug (`cx-console`, tabs `network`/`perf`): RTT, server tick, correcciones/s, bytes/s.
- **Done**: te mueves y se siente instantáneo; matas el server y el personaje se congela.

### F2 — Auth real + dos jugadores (≈ M2)
- `services/auth`: `POST /v1/auth/register|login|refresh`, argon2id, JWT (access corto + refresh), sesión en Redis (`session:{token}`), política «un jugador, una sesión».
- Gateway deja de ser stub: valida JWT y resuelve `playerId`.
- Join/leave reales: el server asigna `entityId`, difunde spawn/despawn.
- Snapshots **delta** con `base_tick` + `field_mask` (sin AoI todavía: la room entera es AoI).
- `registry` en Redis: `room:instance:*`, `server:*:rooms`, `presence:*`. Reconexión dentro del grace period.
- **Cliente**: pantalla de login (REST con el `axios` que ya está en deps, `VITE_BASE_API_URL`), `mappedPlayers` → `mappedEntities`, interpolación (~100 ms de retraso) para entidades remotas, `Player.id` deja de venir de `crypto.randomUUID()` en multiplayer.
- **Done**: dos navegadores autenticados se ven moverse fluido en la misma room.

### F3 — Combate autoritativo (≈ M3)
- `AbilityDef` data-driven; `AbilityManager` / `ProjectileManager` / `CombatManager`; `CombatStats`, muerte y respawn.
- Portar al servidor lo que hoy es cliente-autoritativo: **sword attack** (el `AbilityManager` y el `SwordSlash` del cliente ya definen arco, alcance y timing → se vuelven datos del `AbilityDef`) + dash.
- Set inicial: 1 skillshot lineal, 1 AoE circular, 1 melee en arco. Sin hitscan (y por tanto sin lag compensation todavía).
- `GameEvent` S2C para sucesos discretos (daño, muerte, fx) separados del snapshot.
- **Cliente**: predicción de cast con cancelación al rechazo; el daño y la muerte **solo** se pintan al confirmarlos el servidor. Las partículas y el slash se disparan desde `GameEvent`.
- `cmd/loadbot`: cliente headless que se conecta, se mueve y pelea → medir jugadores/room y p99 del tick.
- **Done**: dos jugadores pelean y el resultado es consistente en ambas pantallas.

### F4 — Scene, rooms de verdad y sandbox (≈ M4)
- `Prefab` / `Scene` / `SimConfig`; cargar una Scene → construir `World`. El `plaza.glb` actual se describe como Scene (bounds + navmap + spawn points) en vez de estar hardcodeado.
- Migrar las constantes de combate/movimiento de `constants.ts` a `SimConfig` (mismos defaults).
- `services/rooms` + tabla `room_definition` con `scene` JSONB; join por `roomId` real vía registry (crear instancia bajo demanda, grace period, capacidad).
- `EditorOp` (Place/Move/Delete/SetParam/SetSimConfig) validado por el servidor; el `EditorManager` del cliente los emite en multiplayer.
- `AIManager` (state machine) + spawners de enemigos.
- **Object store (GCS)** entra aquí: bucket `hotel-io-scenes` para Scenes grandes/exports y `hotel-io-assets` para los `.glb` (hoy servidos por Vite desde `public/`). Detrás de `blob.Store`; en dev, `fsblob`. Las Scenes pequeñas siguen en JSONB — GCS solo cuando crezcan.
- **Done**: colocas enemigos, peleas, mueves un slider y el cambio se siente en vivo.

### F5 — Economía, inventario y bus real (≈ M5)
- NATS en el compose; `events.Bus` pasa de `inproc` a `nats` (JetStream en topics económicos).
- `services/inventory` + `economy` + `contracts` + `factions`, con `currency_ledger` y TX que tocan wallet + inventario + ledger juntas.
- Loadout → `CombatStats` al hacer join.
- Tienda REST transaccional; progreso de contratos alimentado por eventos del game server.
- **Cliente**: conectar `inventory-panel`, `contracts-panel`, `store-panel`, `friends-panel`, `rooms-panel` (ya implementados como web components, hoy desactivados en `sandbox.ts`) a datos reales.
- **Done**: ganas un ítem peleando, lo equipas, mejora tus stats, y matar el game server no pierde nada.

### F6 — Escala y social en vivo (≈ M6)
- Separar procesos: `cmd/gateway` + `cmd/gameserver`; el gateway pasa a proxy/redirect real.
- AoI con spatial grid para rooms sociales grandes; chat completo (room por game server, whisper/party por bus); presence y amigos en vivo; matchmaking ligero por ELO; ranking/temporadas.
- Decidir y migrar a la **DB en la nube** (§8).

---

## 6. Infra local y GCP

**Local (todo F0–F5)**
```
docker-compose: postgres:16 (5432) · redis:7 (6379) · nats:2 (4222, desde F5)
.env: DATABASE_URL, REDIS_URL, NATS_URL, JWT_SECRET, BLOB_DRIVER=fs|gcs, GCS_BUCKET, GOOGLE_APPLICATION_CREDENTIALS
```

**GCP ahora**: solo **GCS** (dos buckets: `assets` público tras Cloud CDN, `scenes` privado con
signed URLs). Se integra en F4; hasta entonces `BLOB_DRIVER=fs`. Service account con rol
`storage.objectAdmin` acotado a esos buckets.

**GCP después (no decidir ahora)**: Cloud Run para servicios stateless, GKE/Compute para game
servers (necesitan sesiones WS largas y afinidad → Cloud Run encaja peor), Memorystore para
Redis, Cloud SQL/AlloyDB para Postgres.

---

## 7. Cambios que este plan implica en `hotel-io` (cliente)

Nada se tira; se reubica la autoridad. Por fase: F1 `NetworkManager` + `PredictionManager` +
`InputManager` emisor de intents + panel de red; F2 login REST, `mappedEntities`, interpolación;
F3 predicción de cast y eventos de combate; F4 `EditorOp` + `SimConfig` desde `Welcome`;
F5 paneles UI contra datos reales.

Además, tareas de higiene que el netcode va a exigir:
- quitar los `catch {}` silenciosos de `input-manager.ts` (imposible depurar red a ciegas);
- `COLLISION_WORLD_BOUNDS_*` (hoy `-5..5`, incoherente con `plaza.glb`) pasa a venir de la room;
- el `point.y = 0` del raycast se sustituye por la altura del navmap cuando exista.

Y actualizar los docs desfasados: [00](./00-estado-actual.md) (estado real del cliente), [13](./13-stack-tecnologico.md) (repo `ais-summoner`, no monorepo),
[14](./14-roadmap.md) (M0 **no** está hecho).

---

## 8. Abierto a propósito

| Decisión | Cuándo hay que tomarla | Opciones |
|----------|------------------------|----------|
| Postgres gestionado | F6 (o antes si hay usuarios reales) | Cloud SQL (integración GCP), AlloyDB (caro, rápido), Neon/Supabase (barato, fuera de GCP). Mitigado: todo acceso pasa por repositorios en `store/postgres`. |
| Dónde corren los game servers | F6 | GKE con headless service vs VMs con registry en Redis. |
| Hitscan + lag compensation | Solo si el PvP lo exige | Rebobinado de mundo (doc [08](./08-sistema-de-combate.md)). |
| Core de sim en WASM compartido | Tras F4 | Elimina divergencia cliente/servidor; coste de build alto. |
| Google OIDC | Tras F2 | Reintroducir el `authenticator` viejo como `IdentityProvider`. |

---

## 9. Riesgos específicos de este plan

1. **Divergencia de constantes cliente/servidor.** Es el bug más probable de F1. Mitigación: los valores de movimiento viven en `SimConfig` (F4) y llegan en el `Welcome`; hasta entonces, un único sitio documentado con ambos números.
2. **Construir servicios antes que la columna vertebral.** El orden F0→F3 es deliberado: nada de inventario/tienda hasta que un jugador se mueva y pelee con autoridad del servidor.
3. **Acoplarse a Postgres local.** Mitigación: repositorios + migraciones desde F0, cero SQL fuera de `store/postgres`.
4. **El bus como excusa para microservicios tempranos.** `inproc` hasta F5; NATS solo cuando haya un consumidor que realmente deba sobrevivir a un crash.
