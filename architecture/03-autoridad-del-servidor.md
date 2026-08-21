# 03 — Autoridad del servidor

> El objetivo que pediste: *"un juego donde el servidor sea la fuente de verdad para todas
> las acciones"*. Este es el documento central de ese objetivo.

## La regla de oro

> **El cliente envía intenciones. El servidor decide hechos.**

Nunca llega del cliente un mensaje que diga "estoy en la posición X" o "le hice 30 de daño".
Llega "quiero moverme hacia X" o "quiero lanzar la habilidad A hacia el punto P". El servidor
es quien calcula la posición resultante, si la habilidad fue válida y cuánto daño aplica.

Esto importa por tres razones concretas en Hotel IO:
1. Hay **PvP con ELO** → un cliente tramposo arruinaría la competición.
2. Hay **economía con valor** (ítems, gemas) → "darse" ítems sería trivial si el cliente mandara.
3. Hay **estado compartido** (rooms) → dos clientes deben ver lo mismo; solo una autoridad lo garantiza.

## Modelo de comandos (intents)

Cada acción del jugador es un **command** con esta forma conceptual:

```
Command {
  seq:        uint32   // número de secuencia incremental por cliente (para reconciliación/ack)
  clientTick: uint32   // en qué tick local lo originó (para lag compensation opcional)
  type:       enum     // MoveTo | Dash | CastAbility | Interact | Chat | EditorOp | ...
  payload:    ...      // específico del tipo (targetPos, abilityId, objetivo, etc.)
}
```

El servidor mantiene, por cada jugador, el **último seq procesado**. Lo devuelve en los
snapshots (`lastProcessedSeq`) para que el cliente sepa qué predicciones ya fueron confirmadas.
Ver reconciliación abajo y en [07](./07-movimiento-y-pathfinding.md).

### Catálogo de commands (inicial)

| Command | Payload | El servidor valida |
|---------|---------|--------------------|
| `MoveTo` | `targetPos` | que el destino sea alcanzable (navmesh), recalcula ruta |
| `Dash` | `direction` | cooldown, distancia máxima, que no atraviese paredes |
| `CastAbility` | `abilityId, targetPos/targetId` | cooldown, coste de recursos, rango, line-of-sight |
| `Interact` | `objectId` | proximidad, que el objeto sea interactuable, permisos |
| `PickUp` | `itemDropId` | proximidad, que el drop exista y no esté reclamado |
| `Chat` | `channel, text` | rate-limit, longitud, filtro, pertenencia al canal |
| `EditorOp` | `op, prefab, transform` | **solo dueño de la room**, dentro de límites, modo sandbox |
| `EquipItem` | `itemId, slot` | que el ítem esté en el inventario y encaje en el slot |

## El tick: dónde se aplica la autoridad

El servidor no procesa los commands al recibirlos, sino en el **siguiente tick** de la room.
Esto serializa todo el input en un orden determinista y elimina condiciones de carrera.

```
Cada tick (p.ej. cada 33 ms):
  1. Drenar la cola de commands recibidos desde el último tick.
  2. Para cada command: VALIDAR. Si es inválido, descartar (y opcionalmente avisar al cliente).
  3. Aplicar los commands válidos al estado (intents → cambios en las entidades/componentes del `World`).
  4. Correr los sistemas: movimiento, proyectiles, colisiones, combate, IA, regen…
  5. Resolver consecuencias: daño, muertes, loot, progreso de objetivos.
  6. Emitir eventos de dominio al bus (lo que debe persistir).
  7. Construir y difundir snapshots/deltas por AoI a cada cliente de la room.
```

Ver el detalle del loop en [05](./05-game-loop-y-arquitectura.md).

## Qué validar (la checklist anti-cheat)

Toda validación cae en una de estas categorías. Si un command no pasa, **se descarta en
silencio o se corrige** (nunca se confía):

1. **Autorización**: ¿este jugador puede hacer esto? (ej. `EditorOp` solo el dueño de la room).
2. **Posesión**: ¿tiene el recurso/ítem/habilidad que dice usar? (consultar estado autoritativo,
   nunca el payload del cliente).
3. **Cooldown / tasa**: ¿pasó el tiempo requerido? El servidor lleva los timers, no el cliente.
4. **Espacio**: ¿está en rango? ¿hay línea de visión? ¿el destino es alcanzable? ¿la velocidad
   de movimiento implícita es físicamente posible (anti speed-hack)?
5. **Recursos**: ¿tiene energía/maná/coste? Debitar en el servidor.
6. **Sanidad**: ¿los números están en rango razonable? (un `targetPos` a 10.000 unidades es basura).

### Anti speed-hack (ejemplo concreto)

El cliente predice su movimiento, pero el servidor recalcula la posición autoritativa cada
tick a la velocidad oficial del jugador (`PLAYER_SPEED`, hoy en `constants.ts`). Si la
posición que el cliente reporta/predice diverge más de un umbral de la que el servidor
calcula, **gana el servidor** y el cliente reconcilia (snap o corrección suave). El cliente
nunca puede "ir más rápido" porque su posición visible es solo predicción; la real la pone el
servidor. Ver [07](./07-movimiento-y-pathfinding.md).

## Reconciliación cliente-servidor (que no se sienta laggy)

El problema: si el servidor manda la posición y el cliente solo la dibuja, el jugador local
sentiría ~RTT de retraso en su propio movimiento. Solución estándar (la usan LoL, Overwatch,
etc.) y la que adoptamos:

```
LADO CLIENTE (jugador local):
  1. Al hacer un command (ej. MoveTo), aplícalo YA localmente (predicción) y guárdalo en un
     buffer de "commands no confirmados" con su seq.
  2. Sigue prediciendo cada tick local con esos commands.

LADO SERVIDOR:
  - Procesa el command, avanza la simulación, y en el snapshot incluye lastProcessedSeq + la
    posición autoritativa.

LADO CLIENTE (al recibir snapshot):
  3. Descarta del buffer todos los commands con seq <= lastProcessedSeq (ya confirmados).
  4. Toma la posición autoritativa del servidor como base.
  5. RE-APLICA sobre esa base los commands aún no confirmados (re-simulación rápida).
  6. Si el resultado difiere poco de lo que ya mostraba → nadie lo nota.
     Si difiere mucho (hubo corrección) → interpola suavemente hacia la posición correcta.
```

Para **otros jugadores** no hay predicción: se **interpolan** entre los dos últimos snapshots
recibidos (entity interpolation), aceptando ~100 ms de retraso de render a cambio de suavidad.

## Lag compensation (opcional, para hitscan/combate preciso)

Si más adelante hay habilidades hitscan donde "le di pero el server dice que no", se puede
hacer *lag compensation*: el servidor guarda un pequeño historial de posiciones (ring buffer
de N ticks) y, al validar un disparo, rebobina el mundo al tick en que el atacante lo vio.
Esto es avanzado; **no es necesario en la fase inicial** porque el combate es de proyectiles
con velocidad finita y áreas, no hitscan a 1 px. Anotado para [08](./08-sistema-de-combate.md).

## Qué pasa cuando el cliente y el servidor no coinciden

Política por defecto: **el servidor siempre gana**. Pero *cómo* se aplica importa para el feel:

- **Divergencia pequeña** (sub-umbral): ignorar, dejar que la interpolación lo absorba.
- **Divergencia media**: corrección suave (mover el render hacia la verdad en N frames).
- **Divergencia grande / acción rechazada** (ej. te mataron mientras dasheabas, o tu cast fue
  inválido): snap inmediato + cancelar la predicción de esa acción. Mejor un salto feo y
  honesto que un estado mentiroso.

## Resumen

- El cliente actual (`InputManager` + `ObjectMovementManager`) hoy **es** la autoridad: aplica
  el movimiento directo. El plan lo degrada a **predictor**: aplica local pero etiquetado como
  no confirmado, y reconcilia contra los snapshots del servidor. Ver [12](./12-integracion-cliente.md).
- El servidor Go gana una **cola de commands por jugador**, un **validador por tipo de command**,
  y un **emisor de snapshots con lastProcessedSeq**. Ese trío es el núcleo de la autoridad.
