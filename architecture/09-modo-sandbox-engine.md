# 09 — Modo sandbox / engine

> Tu pedido: *"un game engine donde quiero tener un modo de probar cosas como poner objetos
> que quiera, enemigos y tener sliders para ajustar settings."* Este documento es el corazón
> de esa idea, y es lo que diferencia a Hotel IO de un juego normal.

## La idea clave: una simulación, dos modos de hospedaje

El error caro sería escribir el juego dos veces (uno "de verdad" y un "editor"). La
arquitectura lo evita con un solo principio:

> **El sandbox no es otro motor. Es el mismo motor (entidades + managers/sistemas) con el editor encendido y
> la autoridad colocada en otro sitio.**

| | Multiplayer | Sandbox |
|---|-------------|---------|
| ¿Dónde corre la simulación? | Game server (Go) | Localmente en el cliente *o* en una room privada en el server |
| ¿Quién tiene autoridad? | El servidor | El propio jugador (offline) o el dueño (room privada) |
| ¿Editor activo? | Solo el dueño, con permisos | Sí, libre |
| ¿Sliders activos? | Solo dueño, validados | Sí, libres |
| Mismo motor (entidades + managers/sistemas) | ✅ | ✅ |

El `gameMode: "sandbox" | "multiplayer"` que ya existe en `GameState` es exactamente este
interruptor. En `sandbox` el cliente es autoritativo sobre sí mismo (como hoy); en
`multiplayer` delega en el servidor (doc [03](./03-autoridad-del-servidor.md)).

### Cómo no escribir el juego dos veces (estrategia de código compartido)

Tres caminos, de menor a mayor inversión:

1. **Espejo disciplinado (empezar aquí).** La lógica de movimiento/combate del servidor (Go) y
   la del cliente (TS) son **implementaciones espejo** de las mismas reglas data-driven. Como
   las reglas son **datos** (AbilityDef, prefabs, SimConfig), el riesgo de divergencia es bajo:
   ambos leen los mismos datos. El cliente ya tiene `ObjectMovementManager`; el sandbox lo usa
   tal cual como autoridad local.
2. **Núcleo en Go → WASM (medio plazo).** Compilar el núcleo de simulación de Go a WebAssembly
   y correrlo en el cliente para el sandbox. Una sola implementación de las reglas, cero
   divergencia. Es la opción más limpia a largo plazo; requiere estructurar el core de Go sin
   dependencias de red/SO.
3. **Núcleo compartido total.** Todo el núcleo de simulación en WASM tanto para predicción como para sandbox.
   Máxima pureza, máxima inversión. No empezar aquí.

**Recomendación**: (1) ahora, planear (2) cuando el sandbox madure.

## Todo es data: Scene, Prefab, SimConfig

El editor no crea objetos de código; **edita documentos**. Tres tipos:

### Prefab — plantilla de un objeto o enemigo

```
Prefab {
  id, name, kind: enum { Furni, Enemy, Spawner, Trigger, Decor, Light, ... }
  modelRef           // glb a renderizar (basic_male.glb, etc.)
  components: {       // qué componentes (datos) recibe la instancia (campos opcionales, no "ECS")
    collider?: { shape, radius/size, layer }
    interactable?: { actions: [...] }     // pod = "recharge", arcade = "play"…
    health?, combatStats?, aiBrain?       // si es enemigo
    spawner?: { prefabRef, rate, max }    // si es un generador de enemigos
    light?: { color, intensity }
    ...
  }
  editorParams: [ ... ]   // qué exponer en el panel de propiedades del editor
}
```

Los muebles de la maqueta (`pod`, `arcade`, `crate`, `plant`) y los enemigos S/M/L (de las
constantes de colisión) son **prefabs**.

### Scene — una room/nivel como documento

```
Scene {
  id, name, ownerId
  navMap: { kind: grid|navmesh, ... }        // doc 07
  bounds: { ... }                            // reemplaza COLLISION_WORLD_BOUNDS_* globales
  placed: [                                   // instancias colocadas
    { prefabId, transform: {pos, rotY, scale}, overrides: {...} }
  ]
  spawns: [ { pos, team } ]                  // puntos de aparición de jugadores
  simConfig: SimConfig                        // ↓
}
```

El game server **carga una Scene → construye el `World`** instanciando cada prefab colocado
con sus components. Es el mismo path tanto para una room social guardada como para un nivel
diseñado en el sandbox. Esto unifica "room de Habbo" y "nivel del engine": ambos son `Scene`.

### SimConfig — lo que mueven los sliders

```
SimConfig {
  // Movimiento
  playerSpeed, dashSpeed, dashCooldown
  // Combate
  globalDamageMultiplier, abilityCooldownMultiplier, projectileSpeedMultiplier
  friendlyFire: bool
  respawnTime
  // Enemigos
  enemySpawnRateMultiplier, enemyHealthMultiplier, enemyDamageMultiplier, aiAggroRange
  // Mundo
  gravity?, dayNightSpeed?, tickRate (read-only para el cliente)
  ... (extensible: cada slider es una clave aquí)
}
```

Cada **slider de la UI** está bindeado a una clave de `SimConfig`. Mover el slider:
- en **sandbox local**: muta el `SimConfig` del world local al instante.
- en **multiplayer**: envía un command `EditorOp{setSimConfig, key, value}` que el servidor
  valida (solo el dueño, dentro de rangos) y aplica al `World` de la room, difundiendo el
  cambio a todos vía `RoomState` (doc [04](./04-netcode-y-protocolo.md)). Todos ven el efecto del slider en vivo.

Los sistemas del motor **leen `SimConfig` cada tick** en vez de constantes hardcodeadas. Por
eso los valores de `constants.ts` (speed, cooldowns, daños) deben volverse campos de `SimConfig`
con esos valores como defaults. Así "ajustar settings con sliders" funciona sin recompilar.

## Operaciones del editor (EditorOp)

El editor produce **commands** como cualquier otra acción (doc [03](./03-autoridad-del-servidor.md)); en multiplayer los
valida el servidor, en sandbox los aplica el cliente:

```
EditorOp.op ∈ {
  Place    { prefabId, transform }      → instancia un prefab en la escena/world
  Move     { entityId, transform }      → reubica (ya existe parcialmente en EditorManager)
  Rotate   { entityId, rotY }
  Scale    { entityId, scale }
  Delete   { entityId }
  SetParam { entityId, key, value }     → editar overrides de una instancia
  SetSimConfig { key, value }           → mover un slider
  SaveScene / LoadScene                 → persistir/cargar (doc 10)
}
```

El `EditorManager` y el `ObjectMovementManager` actuales (que ya colocan/mueven boxes y
cylinders por raycast, y leen `objectToPlace` del store) son **el esqueleto del cliente del
editor**. Evolucionan para emitir `EditorOp` en vez de mutar la escena directamente cuando se
esté en multiplayer; en sandbox siguen mutando local. Ver [12](./12-integracion-cliente.md).

## Spawners y enemigos en el sandbox

"Poner enemigos" se hace colocando:
- un **prefab de enemigo** directamente (aparece uno), o
- un **Spawner** (prefab que genera enemigos según `rate`/`max`/`prefabRef`), para probar oleadas.

Como los enemigos reutilizan el pipeline de combate/IA (doc [08](./08-sistema-de-combate.md)), en el sandbox puedes
soltar un enemigo y pelear contra él inmediatamente, ajustando su vida/daño con sliders
(`enemyHealthMultiplier`, etc.) y viendo el efecto al instante.

## Persistencia de escenas

- **Sandbox personal**: el jugador guarda su Scene como documento (Postgres `scenes` o blob en
  object store si es grande; doc [10](./10-modelo-de-datos-y-persistencia.md)). Puede tener varias.
- **Room social (Habbo)**: la Scene **es** el layout de su room; se guarda en la `RoomDefinition`
  (`scene_ref`) y se recarga al abrir la room (doc [06](./06-rooms-y-sesiones.md)).
- **Compartir / publicar**: una Scene se puede marcar pública → otros la cargan como room
  jugable. Esto convierte el engine en una plataforma de niveles creados por usuarios (UGC),
  que es una dirección de producto muy potente para este tipo de juego.

## Validación y seguridad del editor en multiplayer

Como el editor edita el mundo autoritativo, en multiplayer **toda EditorOp se valida**:
- solo el **dueño** de la room (o roles con permiso) puede editar,
- los `SetSimConfig` se **clampan a rangos** definidos por slider (un slider de daño no puede
  ir a infinito en una room pública con ranking),
- las rooms con efectos sobre **economía/ranking** (PvP rankeado) tienen el editor y los
  sliders **bloqueados** o restringidos a presets oficiales, para no romper el balance competitivo.

En sandbox personal/offline no hay límites: es tu caja de arena.

## Resumen

- Sandbox = mismo motor, editor on, autoridad local (offline) o del dueño (room privada).
- **Scene + Prefab + SimConfig** son los tres documentos que hacen todo data-driven.
- Los **sliders** son bindings a `SimConfig`; los sistemas lo leen cada tick (migrar
  `constants.ts` a defaults de `SimConfig`).
- El `EditorManager`/`ObjectMovementManager` actuales son el cliente del editor; evolucionan a
  emitir `EditorOp`.
- Mismo path de carga para rooms sociales y niveles sandbox → unifica Habbo + engine + UGC.
