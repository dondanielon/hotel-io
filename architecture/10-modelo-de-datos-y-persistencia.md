# 10 — Modelo de datos y persistencia

> Las entidades de dominio salen directamente de la maqueta React (`src/ui/concept/`) y de los
> web components implementados. Aquí se consolidan en un modelo de datos y se decide qué vive
> dónde. El detalle de la lógica de cada sistema está en [11](./11-sistemas-de-dominio.md).

## Principio: dos clases de estado

| | **Estado de simulación** | **Estado de cuenta** |
|---|--------------------------|----------------------|
| Qué | posición, hp, cooldowns, proyectiles, layout vivo de la room | cuenta, ítems, monedas, xp, contratos, facciones, amigos |
| Dónde | **RAM** del game server (efímero) + **Redis** (topología viva) | **Postgres** (duradero, ACID) |
| Cadencia | 30 Hz | a eventos / transaccional |
| Si crashea | se pierde (reconstruible), no pasa nada grave | **NO se puede perder** |

El game server **no escribe en Postgres en el camino caliente**. Cuando algo de la simulación
debe volverse permanente (ganaste un ítem, subiste de nivel), emite un **evento de dominio** al
bus (doc [02](./02-arquitectura-de-sistemas.md)); un servicio de cuenta lo persiste transaccionalmente. Esto mantiene el
tick rápido y la economía a salvo.

## Elección de almacenes

- **Postgres**: relacional, transaccional, ACID. Para todo lo que no se puede perder y necesita
  integridad (cuentas, inventario, ledger de monedas, contratos, facciones, rooms persistidas,
  ranking). Soporta JSONB para campos flexibles (stats de ítem, overrides de scene).
- **Redis**: efímero y rápido. Sesiones, presence, room registry, colas de matchmaking,
  rate-limit, locks, pub/sub mínimo. Nada aquí es la única copia de algo valioso.
- **Object store (S3-compatible)**: opcional, para Scenes grandes/exports/replays. Empezar
  guardando Scenes como JSONB en Postgres y mover a blob solo si crecen mucho.

## Esquema relacional (Postgres) — DDL conceptual

> Tipos/índices a afinar; esto fija las entidades y relaciones, no el SQL final.

```sql
-- ── Cuenta / identidad ─────────────────────────────────────────────
account (
  id            uuid primary key,
  username      text unique not null,
  email         text unique,
  password_hash text not null,         -- o referencia a proveedor OAuth
  created_at    timestamptz default now()
)

player (                                -- el "personaje" jugable
  id            uuid primary key,
  account_id    uuid references account(id),
  display_name  text not null,
  level         int  default 1,
  xp            bigint default 0,
  color         text,                   -- hex/oklch del avatar (maqueta usa colores por jugador)
  active_faction text references faction(id),
  bio           text,
  tagline       text,
  created_at    timestamptz default now()
)

-- ── Economía ───────────────────────────────────────────────────────
wallet (                                -- las tres monedas de la maqueta
  player_id uuid primary key references player(id),
  coins     bigint default 0,
  gems      bigint default 0,
  energy    int    default 0            -- recurso/energy del concepto
)

currency_ledger (                        -- libro contable: TODA variación de moneda (auditable)
  id         bigserial primary key,
  player_id  uuid references player(id),
  currency   text check (currency in ('coins','gems','energy')),
  delta      bigint not null,
  reason     text not null,             -- 'store_purchase','contract_reward','match_win'...
  ref_id     text,                      -- id de la compra/contrato/match
  created_at timestamptz default now()
)

-- ── Ítems e inventario ─────────────────────────────────────────────
item_def (                               -- catálogo (data-driven, no por jugador)
  id        text primary key,           -- "repeater_hpr", etc.
  glyph     text,                        -- "REP","OVR","AMM" (maqueta usa glifos de 3 letras)
  name      text,
  kind      text,                        -- weapon|armor|consumable|mod|core|implant|furni
  rarity    text,                        -- common|rare|epic|legendary|mythic
  slot      text,                        -- head|eyes|body|hands|feet|back|shield|core|imp|null
  base_stats jsonb,                      -- {attackDamage:..., armor:...}
  stackable bool default false,
  max_stack int default 1
)

item_instance (                          -- ítem concreto que posee un jugador
  id         uuid primary key,
  item_def   text references item_def(id),
  owner_id   uuid references player(id),
  qty        int default 1,              -- @N de la maqueta
  location   text,                       -- 'backpack'|'vault'|'loadout'|'room_drop'
  slot       text,                       -- si está equipado, en qué slot
  mods       jsonb,                       -- mods aplicados (la maqueta tiene weapon mods)
  acquired_at timestamptz default now()
)

loadout (                                -- el equipamiento activo (maqueta: 2 armas + slots)
  player_id  uuid primary key references player(id),
  weapon_1   uuid references item_instance(id),
  weapon_2   uuid references item_instance(id),
  head uuid, eyes uuid, body uuid, hands uuid, feet uuid, back uuid,
  shield uuid, core_a uuid, core_b uuid,
  imp_1 uuid, imp_2 uuid, imp_3 uuid       -- implants
)

-- ── Facciones y reputación ─────────────────────────────────────────
faction ( id text primary key, name text, color text )   -- vulcan,aether,hexar,kyro,oni
player_faction (
  player_id uuid references player(id),
  faction_id text references faction(id),
  rep        int default 0,
  rank       int default 0,
  primary key (player_id, faction_id)
)

-- ── Contratos / quests ─────────────────────────────────────────────
contract_def (                            -- plantilla (data-driven)
  id text primary key,
  faction_id text references faction(id),
  title text, tag text,                   -- LIAISON|STANDARD|WEEKLY|DAILY|CHALLENGE
  description text,
  objectives jsonb,                       -- [{text,total,reward,locked}]
  rewards    jsonb                         -- [{glyph,rarity,plus}]
)
contract_progress (                        -- estado por jugador
  player_id   uuid references player(id),
  contract_id text references contract_def(id),
  state       text,                        -- available|active|completed|claimed
  objectives  jsonb,                       -- [{done,total}] progreso
  started_at  timestamptz,
  primary key (player_id, contract_id)
)

-- ── Social ─────────────────────────────────────────────────────────
friendship (                               -- estado online/afk/busy es runtime (Redis presence)
  player_id  uuid references player(id),
  friend_id  uuid references player(id),
  status     text,                         -- pending|accepted|blocked
  created_at timestamptz default now(),
  primary key (player_id, friend_id)
)

-- ── Rooms persistidas (Habbo) y escenas (sandbox) ──────────────────
room_definition (
  id          uuid primary key,
  owner_id    uuid references player(id),
  name        text, kind text,             -- hub|social|owned|pvp|dungeon|sandbox
  capacity    int, tags text[], region text, glyph text,
  locked      bool default false, password_hash text,
  scene       jsonb,                        -- la Scene (doc 09): placed[], simConfig, navMap...
  updated_at  timestamptz default now()
)

scene (                                    -- escenas sandbox del usuario (no necesariamente rooms)
  id uuid primary key, owner_id uuid references player(id),
  name text, data jsonb, public bool default false, updated_at timestamptz
)

-- ── Ranking / stats competitivos ───────────────────────────────────
player_ranking (
  player_id uuid primary key references player(id),
  elo int default 1000, wins int default 0, losses int default 0,
  kills int default 0, deaths int default 0, streak int default 0, season int
)
```

## Qué guarda Redis (efímero)

```
session:{token}            → { playerId, expiresAt }
presence:{playerId}        → { status: online|afk|busy|offline, instanceId, gameServerId, lastSeen }
room:instance:{id}         → { gameServerId, definitionId, players, capacity, since }
room:byDefinition:{defId}  → set<instanceId>
server:{id}:rooms          → set<instanceId>
mm:queue:{mode}            → lista/zset de jugadores en cola (por ELO)
ratelimit:{conn}           → contadores con TTL
lock:{recurso}             → locks distribuidos cuando hagan falta
```

## Flujo de un evento económico (cómo se persiste sin frenar el tick)

```
1. En el tick, un jugador recoge un ItemDrop (PickUp validado). El game server marca el drop
   reclamado en su World (RAM) y, optimista, ya muestra el ítem al cliente.
2. Emite ItemPickedUp{playerId, itemDefId, qty, dropId} al bus.
3. Inventory service consume el evento → INSERT item_instance en una TRANSACCIÓN.
   - Idempotencia: dedupe por dropId (un drop solo se reclama una vez aunque el evento se repita).
4. Si fallara la persistencia (rarísimo), reconciliar: el ítem no "existió" en cuenta; el cliente
   se corrige en la próxima sync de inventario. La economía nunca queda inconsistente en disco.
```

Para compras de tienda (gastar monedas) **se hace al revés**: la transacción en Postgres es la
que manda (debitar wallet + crear item_instance en una sola TX, con el ledger), y el resultado
se refleja en el cliente. El dinero no se gasta "optimista": eso sí espera confirmación.

## Cadencia de guardado

- **Inmediato/transaccional**: monedas, ítems, compras, resultado de match, claim de contrato.
  (Cosas con valor → nunca optimistas en disco.)
- **A eventos**: progreso de objetivos, xp, reputación (se acumulan y persisten al cambiar).
- **Periódico/al cerrar**: layout de rooms persistidas y escenas (flush al editar/cerrar room).
- **Nunca**: posición/hp/cooldowns en combate (estado de simulación, muere con la room).

## Idempotencia y consistencia

- Cada evento de dominio lleva un **id único**; los consumidores deduplican (clave de
  idempotencia) para tolerar reentregas del bus.
- Las operaciones con valor (compra, trade, claim) van en **una transacción** que toca wallet +
  inventario + ledger juntos. Nunca a medias.
- El **ledger** (`currency_ledger`) hace auditable toda la economía: el balance de la wallet
  debe ser siempre la suma del ledger. Detecta bugs/exploits y permite rollback contable.
