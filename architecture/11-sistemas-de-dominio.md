# 11 — Sistemas de dominio

> Estos son los sistemas "de RPG/social" que viven en los **servicios de cuenta** (no en el
> tick de combate). Cada uno corresponde a un panel ya maquetado/implementado en `src/ui/`.
> El modelo de datos está en [10](./10-modelo-de-datos-y-persistencia.md); aquí va la lógica y las reglas.

## Economía y monedas

Tres monedas (de la maqueta): **coins** (gameplay), **gems** (premium), **energy** (recurso).

- **Servicio Economy** dueño de `wallet` + `currency_ledger`. Regla de oro: **toda** variación
  pasa por el ledger; el balance es la suma del ledger (auditable, doc [10](./10-modelo-de-datos-y-persistencia.md)).
- **Fuentes** (cómo entra moneda): recompensas de contratos, victorias PvP, drops vendidos,
  compras de gems con dinero real (si aplica). Cada fuente registra `reason` en el ledger.
- **Sumideros** (cómo sale): tienda, mejoras, reparaciones, energía consumida en habilidades/
  furni. La `energy` es a la vez recurso de combate (doc [08](./08-sistema-de-combate.md)) y moneda/recurso social
  (recargar en un "pod" de la maqueta restaura energy).
- **Concurrencia**: gastar/ganar siempre en transacción (debitar+acreditar+ledger juntos).
  Nunca confiar en el cliente para el precio: el precio lo pone el catálogo del servidor.

## Tienda (Store)

Panel `store-panel` con categorías (Featured, Avatar, Furniture, Rooms, Effects, Pets, Bundles)
e ítems con `cost`, `currency` (coins/gems), `rarity`, `tag` (new/hot/sale/legend).

- **Catálogo** = data en el servidor (tabla/JSON de `store_listing` → referencia `item_def` +
  precio + moneda + tags + ventana de disponibilidad). Versionable, con ofertas temporales.
- **Compra** (REST, no por el socket): el cliente pide `POST /store/buy {listingId}`. El
  servidor: valida disponibilidad y precio → **TX**: debita wallet (con ledger) + crea
  `item_instance` (o aplica el cosmético) → responde. Idempotente por `purchaseId`.
- Cosméticos (avatar/effects/pets) afectan presentación; furni/rooms entran al inventario para
  colocarse en el editor (doc [09](./09-modo-sandbox-engine.md)).

## Inventario y loadout

Tres zonas (maqueta): **Loadout** (equipado), **Backpack** (acceso rápido), **Vault** (almacén).
Implementado parcialmente en `inventory-panel.ts` (vault con glifos/qty/rarity).

- **Servicio Inventory** dueño de `item_instance` + `loadout`. `location` distingue
  backpack/vault/loadout/room_drop.
- **Equipar** (`EquipItem`): valida que el ítem sea del jugador y encaje en el `slot` (head/eyes/
  body/hands/feet/back/shield/core/imp). Al equipar, **recalcula los CombatStats** del jugador
  (base + bonus de equipo) que el game server usará al hacer join a una room (doc [08](./08-sistema-de-combate.md)).
- **Mover** entre zonas, **apilar** (stackables con `max_stack`), **stacks** con `qty` (@N).
- **Mods de arma** (la maqueta los muestra): `item_instance.mods` jsonb; afectan stats del arma.
- **Trade** entre jugadores (la maqueta tiene "Trade…" en el context menu): operación
  transaccional con escrow (ambos confirman; los ítems se mueven en una sola TX). Diseñar con
  cuidado anti-scam: confirmación doble, log en ledger/audit.

## Facciones y reputación

Cinco facciones (de la maqueta): **vulcan, aether, hexar, kyro, oni**, con color y rep/rank.

- **Servicio Factions** dueño de `player_faction`. El jugador tiene una **facción activa**
  (`player.active_faction`) que cambia desde el `top-menu`/faction strip.
- **Reputación** sube al completar contratos de esa facción y acciones afines; al cruzar
  umbrales, sube de **rank** (la maqueta muestra "Rank 3 · 270/300 REP"). Los ranks desbloquean
  contratos/ítems/cosméticos.
- Posible diseño futuro: rep negativa con facciones rivales (acción para una resta en otra),
  pero empezar simple: rep por facción, independiente.

## Contratos / quests

Panel `contracts-panel` (implementado con datos mock). Tipos: **LIAISON, STANDARD, WEEKLY,
DAILY, CHALLENGE**. Estructura ya definida (objectives con done/total/reward/locked; rewards
con glyph/rarity/plus). Ver el shape exacto en [10](./10-modelo-de-datos-y-persistencia.md).

- **Servicio Contracts** dueño de `contract_def` (plantillas) + `contract_progress` (por jugador).
- **Activar**: pasa a `active`; objetivos `locked` se desbloquean al completar el anterior.
- **Progreso**: el game server, durante el juego, emite eventos ("EnemyKilled", "TerminalHacked",
  "ItemAcquired", "ContainerScanned" — los objetivos de la maqueta son de ese estilo). El
  servicio Contracts los consume y avanza `objectives[].done`. Esto conecta el **combate/mundo**
  (simulación) con las **quests** (cuenta) vía el bus, sin acoplarlos.
- **Completar/Claim**: al llenar todos los objetivos → `completed`; el jugador reclama → **TX**:
  otorgar recompensas (monedas vía ledger + ítems vía inventory) + rep de facción + `claimed`.
- **Daily/Weekly**: reset por tiempo (job programado que reinicia `contract_progress` de esos tags).

## Social: amigos, party, presence, chat

### Amigos (`friends-panel`, implementado con mock)
- **Servicio Social** dueño de `friendship` (pending/accepted/blocked).
- Acciones de la maqueta: whisper, examine, invite-to-party, accept/decline requests, block, report.
- **Presence** (online/offline/afk/busy + "en room X") es **runtime** → Redis `presence:{playerId}`,
  actualizado por el game server al entrar/salir de rooms y por heartbeats. Los amigos se
  suscriben (vía bus) a cambios de presence de su lista.

### Party
- Grupo temporal de jugadores que viajan juntos (entrar a la misma instancia, compartir loot/
  objetivos co-op). Estado en Redis (efímero) + canal de chat `party`.
- Invitaciones por el bus; al aceptar, el sistema intenta meterlos a la misma `RoomInstance`.

### Chat (`chat-bar`, implementado)
Canales de la maqueta: **SAY, PARTY, ROOM, WHISPER** + mensajes **system**.

- **SAY/ROOM**: locales a la room → los reparte el **game server** de esa room (ya tiene a todos
  los sockets). Pueden ir por el socket de juego como `GameEvent` (doc [04](./04-netcode-y-protocolo.md)) o como command
  `Chat{channel,text}` validado (rate-limit, longitud, filtro de palabras).
- **WHISPER/PARTY**: cross-room → van por el **bus** (NATS/Redis pub/sub), porque emisor y
  receptor pueden estar en game servers distintos. El servicio Social/Chat los enruta a la
  conexión del destinatario esté donde esté (usando presence para localizarlo).
- **system**: eventos globales/anuncios ("X hizo un 12-streak") publicados por servicios al bus.
- **Moderación**: rate-limit, filtro, bloqueos (no recibir de bloqueados), reporte → cola de
  moderación. Importante desde temprano en un juego social.

## Examine / inspección (`examine-popup`, implementado)

Inspeccionar un **objeto** (stats del furni: tipo, tamaño, charge, dueño…) o un **jugador**
(nivel, tagline, ELO/WINS/K-D/STREAK, badges, bio).

- Datos de objeto: del prefab + estado de la instancia en la room (game server).
- Datos de jugador: del perfil (servicios de cuenta) + ranking + presence. El cliente pide un
  `GET /player/{id}/profile` (REST cacheable) o el game server adjunta lo básico en el snapshot.
- La maqueta tiene un canvas para preview 3D del objeto/jugador → render local con el `modelRef`.

## Progresión (XP / nivel / ranking)

- **XP/Level**: el game server emite `XpGained` por acciones; el servicio de progresión acumula
  y sube de nivel al cruzar umbrales (curva de xp = data). El nivel desbloquea contenido.
- **Ranking competitivo** (ELO/WINS/K-D/STREAK): de resultados de match PvP (doc [08](./08-sistema-de-combate.md)),
  persistido en `player_ranking`. Temporadas (`season`) para resets periódicos y leaderboards.

## Cómo todo esto se conecta con la simulación

El patrón se repite y conviene internalizarlo:

```
Game server (simulación, RAM)  ──emite eventos──▶  bus  ──▶  servicios de cuenta (Postgres, TX)
        ▲                                                              │
        └──────── al hacer join, carga perfil/loadout/stats ◀──────────┘
```

La simulación **lee** del estado de cuenta al entrar (loadout → stats) y **escribe** mediante
**eventos** (nunca toca Postgres directo). Los servicios de cuenta son la autoridad de lo
duradero; el game server es la autoridad de lo instantáneo. Esa división es lo que mantiene el
combate rápido y la economía a salvo a la vez (doc [01](./01-vision-y-pilares.md), tensión central).
