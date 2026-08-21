# 06 — Rooms y sesiones

> El modelo Habbo es el que define el escalado: el mundo es un enjambre de **rooms**
> independientes. La maqueta ya tiene un `RoomsPanel` con dueño, capacidad, tags, live/locked.

## Qué es una room

Una **room** es un mundo aislado con:
- su propio `World` (estado de simulación) y tick loop (doc [05](./05-game-loop-y-arquitectura.md)),
- un conjunto de jugadores dentro,
- un **layout** (objetos/enemigos colocados) y un **SimConfig** (parámetros; doc [09](./09-modo-sandbox-engine.md)),
- metadatos (dueño, capacidad, tags, región, visibilidad).

Tipos de room (de la maqueta: tags `HUB`, `SOCIAL`, `DUELS`, `PVP`, `DUNGEON`, `CO-OP`, etc.):

| Clase | Ejemplos | Persistencia | Autoridad combate |
|-------|----------|--------------|-------------------|
| **Hub / Social** | "Neon Atrium" | Persistida (layout del dueño se guarda) | Movimiento sí, combate normalmente off |
| **Owned (Habbo)** | room decorada por un jugador | Persistida | Configurable por el dueño |
| **PvP / Duels** | arena | Efímera (se crea por match, se destruye al acabar) | Combate completo |
| **Dungeon / Co-op (PvE)** | "Glitch Caverns" | Efímera, generada de un template/seed | Combate + enemigos/IA |
| **Sandbox** | editor del engine | Persistida como escena del usuario | Igual que multiplayer, con editor on |

> Distinción clave: **persistida** = su layout vive en Postgres y se recarga; **efímera** =
> su estado solo vive en RAM y desaparece al vaciarse. El *estado de cuenta* (ítems, xp) de los
> jugadores **siempre** persiste, sea cual sea el tipo de room (doc [10](./10-modelo-de-datos-y-persistencia.md)).

## Modelo de datos de una room

```
RoomDefinition (persistida, Postgres)   ← la "plantilla"/estado guardado
  id, name, owner_id, kind, capacity, tags[], region, glyph, locked, password_hash?
  scene_ref            → layout (prefabs colocados) + SimConfig (doc 09)
  created_at, updated_at

RoomInstance (efímera, RAM en un game server)   ← la room "viva" ahora mismo
  instance_id, definition_id, game_server_id
  world (estado de simulación), tick, players{connID → entityID}, inbox, since
```

Una `RoomDefinition` puede tener 0..N `RoomInstance` vivas (p. ej. varias copias de un dungeon).
Una room social típica tiene como mucho 1 instancia.

## Room registry (Redis): quién hospeda qué

Para que el gateway sepa enrutar y para que "ir a la room de un amigo" funcione cross-server:

```
Redis:
  room:instance:{instanceId}  → { gameServerId, definitionId, players, capacity, since }
  room:byDefinition:{defId}    → set de instanceIds vivos
  server:{gameServerId}:rooms  → set de instanceIds que hospeda
  presence:{playerId}          → { instanceId, gameServerId, status } (doc 11)
```

El game server **publica** aquí cuando crea/destruye una instancia y cuando entra/sale gente.
El gateway **lee** aquí para enrutar. Redis es la fuente de verdad de la **topología viva**
(no del contenido de las rooms, que es Postgres).

## Ciclo de vida de una room efímera

```
crear → llenar → simular → vaciar → drenar → destruir
  │       │         │         │        │         │
  │       │         │         │        │         └─ liberar World, borrar del registry,
  │       │         │         │        │            (si persistida) flush del layout a Postgres
  │       │         │         │        └─ grace period (p.ej. 30s) por si vuelve alguien
  │       │         │         └─ último jugador sale
  │       │         └─ tick loop corriendo
  │       └─ jugadores hacen join, se crean sus entidades
  └─ a demanda (alguien pide entrar / matchmaking / dueño la abre)
```

El **grace period** evita crear/destruir en bucle si la gente entra y sale. Las rooms
persistidas hacen *flush* de su layout al destruirse (o periódicamente si están muy activas).

## Flujo de Join

```
1. Cliente envía JoinRoom{roomId} (o el gateway lo manda al hub por defecto al conectar).
2. Gateway consulta el registry:
   - ¿Existe una instancia con cupo? → enruta ahí.
   - ¿No existe? → pide a un game server (el menos cargado) crear la instancia desde la
     RoomDefinition (carga scene_ref de Postgres → construye World).
   - ¿Locked/con password? → validar antes de enrutar.
   - ¿Llena? → rechazar o crear otra instancia (dungeons) / cola (PvP).
3. El game server:
   a. Carga el perfil del jugador (loadout, stats) vía servicios de cuenta.
   b. Crea su entidad en el World con sus components (Position en spawn, Health, etc.).
   c. Asigna entityID autoritativo y manda Welcome (doc 04) con su id + RoomConfig.
   d. Manda snapshot inicial completo.
4. Publica "player joined" → presence + a los demás clientes de la room (spawn).
```

## Flujo de Leave

```
- Voluntario (LeaveRoom), desconexión (socket cae), o expulsión.
- El game server elimina la entidad del World, publica "player left" (presence + despawn a
  los demás), persiste lo que deba (posición no; pero sí progreso/ítems ya iban por eventos).
- Si la room queda vacía y es efímera → arranca el grace period.
- Si el que sale es el dueño de una room social, la room puede seguir o cerrarse según política.
```

## Sesiones y reconexión

- La **sesión** (identidad autenticada) la emite Auth como JWT y vive en Redis
  (`session:{token} → playerId, expiry`). El gateway la valida al abrir el socket (doc 02).
- **Reconexión**: si el socket cae pero la sesión sigue válida y el grace period no expiró, el
  jugador puede reconectar a la **misma instancia** y recuperar su entidad (útil ante un blip
  de red en mitad de un combate). El registry guarda el binding `playerId → instanceId` durante
  el grace period.
- **Un jugador, una sesión activa** (política recomendada): un segundo login expulsa al primero,
  para no duplicar entidades ni permitir multi-cuenta trivial.

## Migración de rooms entre servidores (avanzado, futuro)

Para balancear carga o drenar un game server antes de un deploy, una room efímera se puede
**migrar**: serializar su `World` (todo es data → serializable), recrearlo en otro game server,
re-enrutar los sockets vía gateway, y soltar el original. No es necesario al inicio, pero el
diseño "estado serializable + registry en Redis + gateway que re-enruta" lo hace posible sin
rediseñar nada. Anotado como capacidad futura.

## Matchmaking (ligero, para PvP/dungeons)

No hace falta un sistema de matchmaking sofisticado al inicio. Versión mínima:
- Una **cola en Redis** por modo (`mm:queue:duels`). El jugador entra a la cola.
- Un proceso simple empareja por cercanía de ELO (campo ya presente en el perfil) y crea una
  room efímera de tipo `DUELS`/`PVP` para los emparejados.
- Para dungeons co-op: agrupar N jugadores o permitir entrar a una instancia abierta de la party.

Esto se cuelga del mismo mecanismo de "crear instancia desde definición" descrito arriba.
