# 05 — Game loop y arquitectura de simulación (custom, sin ECS)

> **Corrección importante.** El `README.md` del repo menciona ECS (ECSY) porque fue una
> intención inicial, pero **ya no usas ECS**: tu cliente tiene una **arquitectura custom**
> (clases que extienden `GameObject` + *managers* con `update(delta, elapsed)` que corren en
> orden dentro del render loop + un store global). El backend Go **replica ese mismo patrón**,
> no introduce un framework ECS. Este documento define ese motor custom y su loop.

## El patrón que ya tienes (cliente) → el patrón del servidor

Tu cliente ya es, de hecho, un motor custom limpio:

| Concepto en tu cliente (TS) | Equivalente en el servidor (Go) |
|-----------------------------|----------------------------------|
| `GameObject` base + `Player`/`Box`/`Cylinder` que la extienden | `Entity` base (struct embebido) + `Player`/`Enemy`/`Projectile`/`WorldObject` que la embeben |
| `players: Map<string, Player>` en `Sandbox` | colecciones tipadas en el `World` (`Players map[EntityID]*Player`, …) |
| Managers (`InputManager`, `ObjectMovementManager`, `CameraManager`, `EditorManager`) con `update()` | Managers/sistemas (`MovementManager`, `CombatManager`, …) con `Update(w, dt)` |
| Orden fijo de `update()` en `setAnimationLoop` | Orden fijo de `Update()` en el tick loop de la room |
| `GameStore`/`StoreManager` (estado global) | campos del `World`, propiedad exclusiva de la goroutine de la room |

La idea clave: **no hace falta ECS para componer comportamiento**. Tú ya compones con herencia
(`extends GameObject`) y con managers que iteran colecciones. El servidor hace lo mismo en Go
con **structs embebidos + componentes opcionales como campos + managers que iteran**. Cero
dependencia de framework, máxima afinidad con tu código actual.

## Modelo de entidades (custom, idiomático Go)

Una **entidad** es un struct. Lo común va en un `Entity` embebido (como tu `GameObject`); lo
específico, en el struct que lo embebe:

```go
type EntityID uint64

// Base común a todas las entidades (espejo de tu GameObject).
type Entity struct {
    ID   EntityID
    Pos  Vec2     // el juego es 2.5D sobre el plano XZ → 2D basta (doc 07)
    RotY float32
    Name string
}

type Player struct {
    Entity                 // embebido (composición por embedding, no "ECS")
    Combat  CombatStats
    Path    *PathFollower  // componente OPCIONAL: nil si no se está moviendo
    ConnID  ConnID         // a qué conexión pertenece
    Anim    AnimState
}

type Enemy struct {
    Entity
    Combat CombatStats
    AI     AIBrain
    Path   *PathFollower
}

type Projectile struct {
    Entity
    OwnerID EntityID
    Vel     Vec2
    Damage  int
    TTL     float32
}
```

### Composición "como datos" sin ECS

Lo que un ECS hace con archetypes, aquí se logra con **componentes opcionales** (punteros que
pueden ser `nil`) y/o con structs específicos por tipo. Un manager simplemente recorre la
colección relevante y comprueba si el componente está presente:

```go
// Comportamiento data-driven sin archetype store:
for _, e := range world.Enemies {
    if e.AI.Enabled {        // este enemigo "tiene" IA → procesarla
        aiManager.step(e, dt)
    }
}
```

Esto es exactamente lo que hace tu `ObjectMovementManager` hoy (recorre `players` y actúa según
flags como `isMoving`/`isDashing`). El **prefab** (doc [09](./09-modo-sandbox-engine.md)) decide qué componentes recibe una
entidad al instanciarse → composición desde datos, sin framework.

## El `World` (estado de una room)

El `World` es el dueño de todo el estado de simulación de una room. Espejo de lo que hoy vive
disperso en `Sandbox` (`players`, `scene`, etc.), pero consolidado:

```go
type World struct {
    Tick     uint64
    Bounds   Bounds          // de la Scene, no de constantes globales (doc 09)
    Nav      NavMap          // grid A* / navmesh (doc 07)
    SimConfig SimConfig      // lo que mueven los sliders (doc 09)

    // Colecciones tipadas (espejo de tu Map<string, Player>):
    Players     map[EntityID]*Player
    Enemies     map[EntityID]*Enemy
    Projectiles map[EntityID]*Projectile
    Objects     map[EntityID]*WorldObject

    Grid    *SpatialGrid     // broadphase de colisión + AoI (doc 04/07)
    events  []DomainEvent    // buffer de eventos a publicar este tick
    nextID  EntityID
}
```

> Opción de diseño: si prefieres un único registro `entities map[EntityID]Entity` con
> interfaces en vez de colecciones tipadas, también es válido. Las colecciones tipadas son
> más simples y rápidas (sin type assertions en el hot-path) y se parecen más a tu cliente; es
> la recomendación para empezar.

## Managers / sistemas

Cada manager es un struct con un método `Update` que opera sobre el `World`. **Es el mismo
concepto que tus managers de cliente.** Pueden ser structs con estado o simples funciones; lo
importante es el **orden fijo**.

```go
type Manager interface {
    Update(w *World, dt float32)
}
```

## El tick loop (por room)

```go
const tickRate = 30
const dt = float32(1) / tickRate     // 33.3 ms, paso fijo

func (r *Room) Run(ctx context.Context) {
    ticker := time.NewTicker(time.Second / tickRate)
    defer ticker.Stop()
    for {
        select {
        case <-ctx.Done():
            r.shutdown(); return
        case <-ticker.C:
            r.tick()
        }
    }
}

func (r *Room) tick() {
    w := r.world

    // 1. Ingerir input: drenar la cola de commands recibidos por la red.
    cmds := r.inbox.Drain()

    // 2. Validar + aplicar intents (doc 03). Inválidos → descartados.
    for _, c := range cmds {
        if r.validate(c, w) {
            r.applyIntent(c, w)   // setea target, encola cast, mueve flags… (como tu InputManager)
        }
    }

    // 3. Correr los managers EN ORDEN FIJO (igual que tu setAnimationLoop):
    for _, m := range r.managers {
        m.Update(w, dt)
    }

    // 4. Recoger consecuencias (muertes, loot, progreso) → eventos de dominio.
    r.publishDomainEvents(w.drainEvents())   // al bus (doc 02/10)

    // 5. Construir y encolar snapshots por cliente (delta + AoI, doc 04).
    r.broadcastSnapshots(w)

    w.Tick++
}
```

### Orden de managers (importa, igual que en el cliente)

El orden es parte del diseño. Propuesta inicial (cada uno es un manager custom, no un "system"
de un framework):

```
1. IntentManager       // traduce commands ya validados a estado/objetivos (espejo de InputManager)
2. AIManager           // enemigos deciden (perseguir, atacar) → generan intents propios
3. PathfindingManager  // recalcula rutas para quien cambió de target (doc 07)
4. MovementManager     // integra posición desde ruta/velocidad a dt fijo (espejo de ObjectMovementManager)
5. CollisionManager    // broadphase (spatial grid) + resolución 2D (doc 07)
6. AbilityManager      // procesa casts: spawnea proyectiles, aplica efectos instantáneos
7. ProjectileManager   // mueve proyectiles, detecta impactos
8. CombatManager       // aplica daño, calcula muertes
9. LootManager         // genera drops a partir de muertes
10. TimerManager       // cooldowns, regeneración, TTLs, energía
11. CleanupManager     // elimina entidades muertas/expiradas, recoge eventos
```

## Fixed timestep (no atar la simulación al tiempo real)

El servidor simula a **dt fijo** (33.3 ms), no al delta real del reloj. Beneficios:

- **Reproducibilidad de tick**: el mismo input produce el mismo resultado. Esencial para que la
  reconciliación del cliente cuadre (doc [03](./03-autoridad-del-servidor.md)).
- **Estabilidad numérica**: el movimiento no se rompe con frames largos.

Si un tick se pasa de su presupuesto (GC, pico de carga), políticas: (a) saltar el snapshot pero
no la simulación, (b) si la deuda crece, **degradar el snapshot rate** antes que el tick rate.
Nunca acelerar la simulación.

> Diferencia con el cliente: tu cliente corre a la tasa del monitor con delta variable
> (`timer.getDelta()`) e **interpola** entre snapshots; no necesita el mismo tick que el
> servidor. La **predicción** del jugador local sí re-simula a pasos equivalentes al servidor
> para que la reconciliación cuadre (doc [12](./12-integracion-cliente.md)).

## Concurrencia: una room, una goroutine

- **Cada room corre en su propia goroutine** y es **dueña exclusiva de su `World`**. Solo ese
  hilo muta ese estado → **cero locks** dentro de la simulación, cero condiciones de carrera.
- La **red** (lectura de sockets) corre en otras goroutines y **no toca el World**: solo encola
  commands en el `inbox` de la room (channel o ring buffer). El tick los drena.
- La **escritura** de snapshots: el tick produce los bytes y los entrega a goroutines de
  escritura por socket (otro channel). El tick no se bloquea esperando la red.

```
   socket read goroutines ──(commands)──▶ [room.inbox] ──drena──▶ room tick goroutine (dueña del World)
   socket write goroutines ◀──(snapshots)── [per-conn outbox] ◀──produce── room tick goroutine
```

### Escalado de rooms dentro de un proceso

- **Simple**: una goroutine por room. Go maneja miles de goroutines sin problema; para cientos
  de rooms pequeñas va sobrado.
- **Avanzado** (miles de rooms casi vacías): un **scheduler** con un pool de workers que tickean
  N rooms cada uno, para no pagar un `time.Ticker` por room. Optimización futura; no empezar aquí.

## Presupuesto de basura (GC)

A 30 Hz × muchas rooms, alocar por tick castiga el GC. Reglas (sin necesidad de ningún framework):

- Reutilizar buffers entre ticks (`sync.Pool`, buffers por room para snapshots).
- Entidades en **slices/maps reutilizados**; evitar crear/destruir structs por tick (pool de
  proyectiles, por ejemplo).
- Componentes como **valores o punteros estables**, no asignaciones efímeras por tick.
- Serializar snapshots en buffers reutilizables.
- Medir con `pprof` desde temprano (doc [13](./13-stack-tecnologico.md)).

## Por qué esto encaja con tu arquitectura custom

No estás adoptando un paradigma nuevo en el servidor: estás **portando a Go el patrón que ya
tienes en el cliente** (entidades por composición + managers en orden fijo + estado central).
Esto tiene dos ventajas grandes:

1. **Mentalidad única**: piensas igual en cliente y servidor; el `MovementManager` de Go es el
   hermano del `ObjectMovementManager` de TS.
2. **Camino al código compartido**: como ambos lados comparten estructura y *datos*
   (prefabs, SimConfig, defs de habilidades), converger hacia un núcleo compartido (incluso Go
   → WASM) es natural, sin reescrituras (doc [09](./09-modo-sandbox-engine.md)).
