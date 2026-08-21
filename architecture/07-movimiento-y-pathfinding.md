# 07 — Movimiento y pathfinding ("path tracing")

> **Nota sobre el término.** Interpreto "path tracing" en tu pedido como **pathfinding /
> trazado de rutas** (encontrar y seguir el camino hasta un punto al hacer click), no como la
> técnica de rendering de iluminación del mismo nombre. Todo este documento trata de eso: cómo
> el servidor calcula y valida el movimiento, y cómo el cliente lo predice e interpola.

## Lo que hay hoy

El cliente hace click derecho → raycast al terreno → `targetPosition` → el
`ObjectMovementManager` interpola en **línea recta** hacia el destino (sin esquivar nada), con
`y` forzado a 0. Funciona para un plano vacío pero:
- no esquiva obstáculos,
- es autoridad del cliente (hay que moverla al servidor),
- no contempla otras entidades ni paredes.

El movimiento tipo LoL/Habbo es **click-to-move con pathfinding**: el jugador hace click y el
personaje **traza una ruta** rodeando obstáculos. Eso es lo que construimos, autoritativo.

## Representación del mundo navegable

El gameplay es 2.5D sobre un plano: el pathfinding y la colisión viven en **2D (plano XZ)**.
Dos enfoques, y la recomendación es soportar ambos según el tipo de room:

### Opción A — Grid de tiles (recomendado para empezar y para rooms Habbo)

La maqueta ya muestra un suelo de tiles (9×9 en el concepto). Modela la room como una **grilla**:
cada celda es transitable o bloqueada (por una pared o un objeto colocado).

- **Pathfinding**: **A\*** sobre la grilla. Simple, robusto, rápido para grids pequeñas.
- **Ventaja**: encaja perfecto con el editor Habbo (colocas un mueble → marcas sus celdas como
  bloqueadas) y con rooms de tamaño acotado.
- **Movimiento resultante**: la ruta es una lista de celdas; se suaviza (string-pulling /
  line-of-sight smoothing) para que no se vea "en escalera".

### Opción B — Navmesh (para arenas/dungeons más orgánicas, futuro)

Si una arena PvP necesita geometría no-rejilla, usar un **navmesh** (malla de polígonos
transitables) con A* sobre polígonos + funnel algorithm para suavizar. En Go:
- `github.com/arl/go-detour` (port de Recast/Detour) o generar el navmesh offline y cargarlo.

**Recomendación**: arrancar con **grid A\*** (cubre Habbo y la mayoría de casos y es mucho más
simple). Añadir navmesh solo cuando una room concreta lo exija. La interfaz de pathfinding se
diseña para que ambos backends sean intercambiables:

```
type NavMap interface {
    FindPath(from, to Vec2) ([]Vec2, bool)   // ruta de waypoints, ok
    IsWalkable(p Vec2) bool
    ClampToNavigable(p Vec2) Vec2             // corrige un target inválido al punto válido más cercano
}
```

## Movimiento autoritativo en el servidor

El `MoveTo` command del jugador dispara, dentro del tick (doc [05](./05-game-loop-y-arquitectura.md)):

```
1. PathfindingSystem: si la entidad recibió un nuevo target, NavMap.FindPath(pos, target).
   - Si el target no es navegable → ClampToNavigable (o rechazar). El servidor NUNCA confía en
     que el target del cliente sea válido.
   - Guardar la ruta (lista de waypoints) en el component Path de la entidad.
2. MovementSystem: cada tick, avanzar la entidad a lo largo de la ruta a su `speed` oficial
   (PLAYER_SPEED), dt fijo. Al alcanzar un waypoint, pasar al siguiente. Al final, detener.
3. CollisionSystem: resolver solapamientos con otras entidades (separación) y nunca dejar
   atravesar geometría bloqueada.
```

La **velocidad** es autoritativa (anti speed-hack, doc [03](./03-autoridad-del-servidor.md)): el cliente no puede
moverse más rápido que `speed`, porque su posición visible es solo predicción; la real la
recalcula el servidor cada tick a la velocidad oficial.

### Dash

El dash actual (tecla `w`, dirección hacia el cursor, duración/cooldown en `constants.ts`) se
vuelve un command `Dash{direction}`. El servidor valida cooldown y **clampa la distancia** para
que no atraviese paredes (raycast por la grilla/navmesh hasta el primer bloqueo). Es un buen
primer caso de "habilidad de movimiento" validada por servidor.

## Colisión (2D)

Las constantes ya existen: `CollisionLayer` (bitmask TERRAIN/PLAYER/ENEMY/PROJECTILE/WALLS/
ABILITIES), `CollisionShape2D` (circle/box/line) y los radios por tipo. El servidor las usa así:

- **Broadphase**: un **spatial hash grid** (la room dividida en celdas) para no comparar todas
  las entidades contra todas. Cada entidad se indexa en su celda; las colisiones solo se
  comprueban entre vecinas. O(n) amortizado en vez de O(n²). Este grid es **también** el que
  alimenta el **AoI** del netcode (doc [04](./04-netcode-y-protocolo.md)): dos usos, una estructura.
- **Narrowphase**: tests 2D baratos — círculo-círculo (jugadores/enemigos), círculo-box
  (entidad vs mueble), círculo-línea (proyectil vs pared). Las layers deciden qué colisiona con
  qué (un proyectil aliado no colisiona con su dueño, etc.).
- **Resolución**: para entidades sólidas, separación posicional (empujar fuera del solapamiento).
  Para combate, la colisión es **detección de hit**, no física (doc [08](./08-sistema-de-combate.md)).

## Predicción e interpolación en el cliente

Aquí es donde el movimiento se siente instantáneo a pesar de ser autoritativo (doc [03](./03-autoridad-del-servidor.md)):

### Jugador local — predicción + reconciliación
```
1. Al hacer click (MoveTo), el cliente YA calcula una ruta local (mismo A* o una aproximación)
   y empieza a mover su avatar (predicción), guardando el command con su seq.
2. Envía MoveTo al servidor.
3. Cada snapshot trae la posición autoritativa + lastProcessedSeq.
4. El cliente descarta commands confirmados, parte de la posición autoritativa y re-simula los
   pendientes. Si coincide con lo que ya mostraba → invisible. Si no → corrección suave.
```
El cliente necesita una copia de la `NavMap` de la room (viene en el `Welcome`/`RoomConfig`)
para predecir rutas igual que el servidor. Para grids es barato enviarla.

### Otros jugadores / enemigos — interpolación
```
- El cliente guarda los 2 últimos snapshots de cada entidad remota.
- Renderiza ~100 ms "en el pasado", interpolando posición/rotación entre esas dos muestras.
- Resultado: movimiento suave aunque los snapshots lleguen a 15–30 Hz.
- Si falta el siguiente snapshot (pérdida), extrapola brevemente y luego corrige.
```

Esto reemplaza el lerp directo del `ObjectMovementManager` para entidades remotas; para el
jugador local, el manager pasa a ser el motor de **predicción**. Ver [12](./12-integracion-cliente.md).

## Rotación

La lógica de `calculatePlayerRotationY` (girar suave hacia la dirección de movimiento) es de
**presentación**: puede quedarse 100% en el cliente, derivada de la dirección de movimiento
del snapshot. El servidor puede mandar `rotY` para casos donde importe (apuntar una habilidad),
pero el giro suave es cosmético y no necesita autoridad estricta.

## Resumen de piezas a construir

**Servidor (Go):**
- `NavMap` (grid A* primero; interfaz lista para navmesh después).
- `PathfindingSystem`, `MovementSystem`, `CollisionSystem` con spatial hash grid.
- Validación de target (clamp a navegable) y de velocidad (anti speed-hack).
- Dash validado (cooldown + clamp por raycast de obstáculos).

**Cliente (TS), evolución de lo actual:**
- `NavMap` espejo para predecir rutas (cargada del `RoomConfig`).
- `ObjectMovementManager` → predictor del jugador local (con buffer de reconciliación).
- Nuevo interpolador para entidades remotas (buffer de 2 snapshots, render con delay).
