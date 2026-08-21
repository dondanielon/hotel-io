# 08 — Sistema de combate

> Combate de acción tipo LoL: movimiento, dash, habilidades con cooldown, proyectiles, daño,
> muertes y loot. Todo resuelto en el servidor (doc [03](./03-autoridad-del-servidor.md)). Las constantes de combate
> ya existen en `constants.ts` (rangos, daños, radios, velocidad de proyectil): este sistema
> las consume desde **datos por habilidad**, no como números globales.

## Stats de combate (data-driven)

De la maqueta salen stats de personaje (ELO, WINS, K/D, STREAK son de *ranking*; los de
*combate* en vivo son otros). El set inicial de stats vivos por entidad:

```
CombatStats {
  health, maxHealth
  energy, maxEnergy        // recurso para habilidades (la maqueta tiene "Energy" como moneda/recurso)
  attackDamage
  abilityPower
  armor / resist           // mitigación
  moveSpeed                // ya existe como PLAYER_SPEED, ahora por-entidad
  attackRange
  critChance?              // futuro
}
```

Vienen del **loadout** del jugador (armas + armadura + cores + implants; doc [11](./11-sistemas-de-dominio.md)). El game
server los **resuelve al hacer join** (suma base + bonus de equipo) y los guarda como component.
Para enemigos, vienen del **prefab** del enemigo (doc [09](./09-modo-sandbox-engine.md)).

## Habilidades como datos

Una habilidad es un documento, no código. Esto permite balancear y crear habilidades en el
editor sin recompilar:

```
AbilityDef {
  id, name, icon
  costEnergy
  cooldown                 // segundos
  castTime                 // 0 = instantáneo
  range                    // usa los COLLISION_ABILITY_RANGE_* como tablas (short/medium/long/ultra)
  shape: CollisionShape2D  // circle (AoE) | line (skillshot) | box (cono/rect)
  delivery: enum {
    Instant,               // se aplica al castear si el objetivo está en rango (validado)
    Projectile,            // spawnea una entidad proyectil que viaja (COLLISION_PROJECTILE_SPEED)
    Dash,                  // mueve al caster (ya tenemos dash)
    Zone,                  // crea un área persistente que tickea efectos
  }
  effects: [ Effect ]      // daño, curación, slow, stun, knockback, dot, buff… (composición)
  targeting: enum { Point, Direction, Entity, Self }
}

Effect {
  type: enum { Damage, Heal, Slow, Stun, Knockback, DoT, Shield, ... }
  amount / duration / tickRate según type
  scaling: por attackDamage / abilityPower
}
```

Los daños base de la maqueta (`COLLISION_ABILITY_DAMAGE_S/M/L/ULTRA_ENEMY`) se vuelven valores
por defecto de tablas; cada `AbilityDef` referencia o sobreescribe.

## Resolución de combate en el tick

Dentro del orden de managers/sistemas (doc [05](./05-game-loop-y-arquitectura.md)):

```
AbilitySystem (al recibir un CastAbility válido):
  1. VALIDAR (doc 03): cooldown listo, energía suficiente, objetivo/punto en rango, line-of-sight.
     Inválido → descartar (y avisar al cliente para cancelar su predicción de cast).
  2. Debitar energía, arrancar cooldown (timers del servidor).
  3. Según delivery:
     - Instant: resolver efectos sobre los objetivos en la forma (circle/line/box) ya.
     - Projectile: spawnear entidad Projectile{owner, ability, dir, ttl} → la mueve ProjectileSystem.
     - Zone: crear entidad Zone que aplica efectos cada N ticks durante su duración.
     - Dash: aplicar el desplazamiento validado (doc 07).

ProjectileSystem:
  - Mover proyectiles a COLLISION_PROJECTILE_SPEED * dt.
  - Detectar impacto vía CollisionSystem (layer PROJECTILE vs ENEMY/PLAYER/WALLS).
  - Al impactar: aplicar Effects, destruir el proyectil (o perforar según la def).

CombatSystem:
  - Aplicar daño = efecto - mitigación (armor/resist). Restar de health.
  - Registrar quién dañó a quién (para asignar la kill y el loot).
  - Si health <= 0 → marcar Dead → emitir evento PlayerKilled/EnemyKilled.

LootSystem:
  - A partir de muertes, generar drops (ItemDrop entidades en el suelo) según loot tables del
    enemigo, o aplicar consecuencias PvP (sin drop de inventario por defecto; configurable).
```

## Detección de hits: por qué proyectiles, no hitscan (al inicio)

- Los **proyectiles con velocidad finita** son fáciles de validar (el servidor los simula tick
  a tick) y perdonan la latencia (el cliente ve el proyectil viajar; un desfase de 50 ms no se
  nota). Encajan con `COLLISION_PROJECTILE_SPEED` y `CollisionShape2D.LINE`.
- El **hitscan** (impacto instantáneo a distancia) exige **lag compensation** (rebobinar el
  mundo al tick del atacante) para sentirse justo en PvP. Es más complejo. **Diferirlo.**
- Las **AoE/zonas** (`CIRCLE`/`BOX`) se resuelven por overlap en el tick; sin problema de latencia.

> Conclusión: el set inicial de habilidades debe ser **skillshots (line), AoE (circle) y
> melee (range corto)**. Hitscan + lag compensation queda como mejora cuando el combate exija
> precisión milimétrica. Esto está alineado con las constantes que ya tienes.

## Cooldowns, recursos y timers

- Todos los **cooldowns** los lleva el servidor (timestamps de servidor, no del cliente). El
  cliente muestra el cooldown localmente como predicción, pero el servidor es quien permite o
  rechaza el siguiente cast. El `lastDashTime` que hoy vive en `GameStore` migra a estado de
  servidor (el cliente conserva una copia para feedback inmediato).
- **Energía/recursos** se debitan en el servidor; la regen la maneja `RegenSystem` a dt fijo.

## Enemigos e IA (para PvE / dungeons / sandbox)

Los enemigos son entidades con `AIBrain`. IA inicial simple y suficiente (state machine):

```
AIBrain.state ∈ { Idle, Aggro, Chase, Attack, Flee, Return }

AISystem cada tick:
  - Idle: ¿hay un jugador dentro de aggroRange? → Aggro/Chase.
  - Chase: pedir path al jugador (PathfindingSystem) hasta entrar en attackRange → Attack.
  - Attack: si cooldown listo y en rango → castear su habilidad (mismo AbilitySystem que jugadores).
  - Return: si el jugador escapó del leash range → volver al spawn, curarse.
```

Reutiliza **todo** el pipeline de combate de los jugadores (pathfinding, abilities, daño): un
enemigo "castea" igual que un jugador, solo que sus intents los genera el `AISystem` en vez de
la red. Esto es una gran ventaja del modelo de entidades + managers + intents.

Comportamientos de IA más ricos (grupos, formaciones, telegrafías, jefes con fases) se modelan
como datos en el prefab del enemigo (un pequeño "behavior tree" o conjunto de reglas en la def).

## Stats de ranking (ELO, K/D, streak)

Son **estado de cuenta**, no de simulación: al terminar un match PvP, el game server emite un
evento `MatchResult{winners, losers, kills, ...}` al bus; un servicio de ranking actualiza ELO,
WINS, K/D, STREAK en Postgres transaccionalmente (doc [10](./10-modelo-de-datos-y-persistencia.md)). El game server no lleva ELO en RAM.

## Muerte y respawn

- **PvE/sandbox**: el jugador muerto respawnea en el spawn de la room tras un timer; el enemigo
  muerto puede reaparecer según el spawner (doc [09](./09-modo-sandbox-engine.md)) o quedarse muerto.
- **PvP**: según el modo (duelo a una vida, deathmatch con respawn, etc.) → política en el
  `SimConfig` de la room.

## Resumen

- Combate 100% en el servidor, con habilidades **como datos** (balanceables/creables en el editor).
- Empezar con skillshots/AoE/melee (proyectiles validables), diferir hitscan+lag compensation.
- Enemigos reutilizan el mismo pipeline de combate vía `AIBrain` que genera intents.
- Los stats de combate salen del loadout (jugadores) o del prefab (enemigos); los de ranking
  son estado de cuenta y se persisten por eventos.
