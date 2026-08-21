# 13 — Stack tecnológico (backend Go)

> Recomendaciones concretas de librerías, layout del repo y herramientas. Todas son
> sugerencias con justificación; elige según gusto del equipo, pero las marcadas
> **(recomendado)** son las apuestas seguras para arrancar.

## Librerías Go por área

### WebSocket / red
| Lib | Cuándo |
|-----|--------|
| **`coder/websocket`** (antes nhooyr) **(recomendado)** | API moderna, context-aware, simple. Ideal para empezar. |
| `gorilla/websocket` | Clásico, muy probado. Buena alternativa. |
| `gobwas/ws` + `nbio` | Event-driven/epoll para **decenas de miles** de conexiones por proceso. Migrar aquí solo si la concurrencia C10k+ lo exige. |

### Serialización
| Lib | Cuándo |
|-----|--------|
| **`google.golang.org/protobuf`** **(recomendado)** | Mensajes de control + snapshots iniciales. Codegen para Go y TS (`ts-proto`/`protobuf-ts`). |
| `google/flatbuffers` | Mover el hot-path de snapshots aquí si el ancho de banda/alocación duele. |
| `encoding/json` | Solo REST y debug. |

### Arquitectura de simulación — **custom, sin ECS**
No se usa ningún framework ECS. El motor replica tu **arquitectura custom del cliente**
(entidades por composición + managers con `update()` en orden fijo); en Go son **structs
embebidos + componentes opcionales como campos + managers que iteran colecciones tipadas**
(doc [05](./05-game-loop-y-arquitectura.md)). Cero dependencia, máxima afinidad con tu código actual.

| Pieza | Cómo se hace (sin lib) |
|-------|------------------------|
| Entidades | structs Go (`Entity` embebido + `Player`/`Enemy`/`Projectile`/`WorldObject`) |
| Colecciones | maps/slices tipados en el `World` (espejo de tu `Map<string, Player>`) |
| Sistemas | managers (`MovementManager`, `CombatManager`, …) con `Update(w, dt)` en orden fijo |
| Composición data-driven | componentes opcionales (`*CombatStats`, `*AIBrain`, …) decididos por el prefab |

> Si en el futuro las colecciones tipadas se quedan cortas, existen libs (arche, donburi) — pero
> **no se recomiendan ahora**: añaden un paradigma que tu proyecto deliberadamente no usa.

### Pathfinding
- **Grid A\***: implementación propia simple (es poco código) o `beefsack/go-astar`.
- **Navmesh** (futuro): `arl/go-detour` (port de Recast/Detour).

### Datos / infra
| Necesidad | Lib (recomendado) |
|-----------|-------------------|
| Postgres | **`jackc/pgx`** (driver + pool, rápido) |
| Migraciones | `golang-migrate/migrate` o `pressly/goose` |
| Redis | **`redis/go-redis`** |
| Message bus | **NATS** (`nats-io/nats.go`) — ligero, pub/sub + JetStream para durabilidad; Redis pub/sub como mínimo viable |
| gRPC entre servicios (Fase 3) | `grpc-go` + protobuf (ya lo tienes) |
| Config | `caarlos0/env` o `spf13/viper` |
| Logging | `log/slog` (stdlib, estructurado) |
| Métricas | `prometheus/client_golang` |
| Tracing | OpenTelemetry (`go.opentelemetry.io/otel`) |
| Tests de carga | `grafana/k6` (soporta WebSocket) o un bot-cliente en Go |

### Matemáticas
- Un pequeño paquete propio de `Vec2`/`Vec3` (structs de valor, sin punteros) suele ser mejor
  que una lib genérica para el hot-path. `gonum` solo si necesitas álgebra pesada (no es el caso).

## Layout del repo backend (monolito modular)

Diseñado para que **las fronteras de paquete sean futuras fronteras de proceso** (doc [02](./02-arquitectura-de-sistemas.md)):

```
hotel-io-server/
  cmd/
    server/main.go            # arranca todo (monolito Fase 1)
    gameserver/main.go        # (Fase 2) solo game servers
    gateway/main.go           # (Fase 2) solo gateway
  internal/
    gateway/                  # término WS, auth de sesión, rate-limit, enrutado a rooms
    transport/                # protocolo: codecs protobuf, envelope, (de)serialización
      proto/                  # .proto compartidos (fuente de verdad cliente+server)
    sim/                      # EL MOTOR — sin deps de red ni DB (candidato a WASM, doc 09)
      world/                  # World + entidades (structs) + componentes (datos), CUSTOM (sin ECS)
      managers/               # movement, pathfinding, collision, ability, projectile, combat, ai (con Update(w,dt))
      nav/                    # NavMap: grid A* (+ navmesh futuro)
      combat/                 # ability defs, effects, damage
    room/                     # RoomInstance, tick loop, inbox/outbox, snapshots, AoI
    registry/                 # room registry sobre Redis
    services/
      auth/
      inventory/
      economy/
      social/
      contracts/
      factions/
      rooms/                  # metadata de rooms persistidas / scenes
      ranking/
    domain/                   # entidades + reglas puras (compartidas por servicios)
    events/                   # definición de eventos de dominio + publicación/consumo (bus)
    store/                    # acceso a Postgres (pgx) y Redis (repos)
  migrations/                 # SQL (golang-migrate/goose)
  pkg/
    mathx/                    # Vec2/Vec3 y utilidades
  configs/
  Dockerfile
  go.mod
```

Claves del layout:
- **`internal/sim` no importa red ni DB.** Es simulación pura sobre datos. Esto la hace
  testeable de forma determinista y compilable a WASM para el sandbox del cliente (doc [09](./09-modo-sandbox-engine.md)).
- **`transport/proto` es la fuente de verdad** del protocolo; el cliente TS genera sus tipos de
  ahí (un solo esquema, dos lenguajes; doc [04](./04-netcode-y-protocolo.md)).
- **`services/*`** son módulos hoy, procesos mañana; se comunican por **interfaces** (en Fase 1
  llamadas de función; en Fase 3 gRPC) y por **eventos** (bus).

## Observabilidad (desde temprano)

El netcode es difícil de depurar a ciegas. Instrumentar pronto:
- **Métricas**: tick duration (p50/p99) por room, jugadores por room, tamaño de snapshot,
  commands/s, commands rechazados (señal de cheat/bug), RTT por conexión, lag de persistencia.
- **Logs estructurados** (`slog`) con `roomId`/`playerId`/`tick` para correlacionar.
- **pprof** habilitado para perfilar CPU/alocaciones del tick (doc [05](./05-game-loop-y-arquitectura.md), presupuesto de GC).
- Un **panel de debug** en el cliente (la maqueta del `console` ya tiene tabs `network`/`perf`/
  `debug`): mostrar RTT, ticks de desfase, predicciones corregidas, tamaño de snapshot. Esto
  acelera muchísimo el desarrollo del netcode.

## Testing

- **`internal/sim` con tests deterministas**: dado un estado + secuencia de commands, el
  resultado tras N ticks es fijo. Cubre movimiento, colisión, combate sin red ni DB.
- **Tests de servicios** contra una Postgres efímera (testcontainers o una DB de test).
- **Bot-cliente de carga**: un cliente Go headless que se conecta, se mueve y pelea, para
  medir cuántos caben por room/proceso y detectar regresiones de rendimiento del tick.

## Despliegue

- Binarios estáticos en contenedores. Game servers **stateful por room** (pero el estado es
  reconstruible/migrable, doc [06](./06-rooms-y-sesiones.md)) → escalado horizontal con un registry en Redis.
- Servicios de cuenta **stateless** → escalado trivial detrás de un balanceador.
- Postgres gestionado + Redis gestionado al inicio (no auto-hospedar la DB crítica pronto).
