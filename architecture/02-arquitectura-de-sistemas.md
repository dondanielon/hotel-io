# 02 — Arquitectura de sistemas

## Topología general

```
                            ┌─────────────────────────────────────────┐
                            │              NAVEGADOR (cliente)          │
                            │  Three.js render · Web Components UI      │
                            │  NetworkManager (WS) · predicción/interp  │
                            └───────────────┬───────────────┬──────────┘
                                 HTTPS/REST  │               │  WebSocket (binario)
                                  (auth, REST)│              │  (tiempo real)
                                              ▼               ▼
                            ┌──────────────────────────────────────────┐
                            │                 GATEWAY / EDGE            │
                            │  TLS · auth de sesión (JWT) · rate-limit  │
                            │  enruta cada socket a su Game Server      │
                            └───────┬───────────────────────────┬──────┘
                                    │                           │
                  ┌─────────────────┴───────┐        ┌──────────┴──────────────────┐
                  │     GAME SERVERS (Go)    │        │     SERVICIOS DE CUENTA (Go) │
                  │  N procesos, cada uno    │        │  Auth · Inventory · Social   │
                  │  hospeda M rooms.        │        │  Economy · Contracts · Store │
                  │  World + tick loop por   │        │  (stateless, gRPC/HTTP)      │
                  │  room. Estado en RAM.    │        └──────────┬───────────────────┘
                  │  SOURCE OF TRUTH de la   │                   │
                  │  simulación (movimiento, │                   │
                  │  combate, room state).   │                   │
                  └───────┬──────────────────┘                   │
                          │                                       │
                          │  eventos de juego (loot, kill, xp)    │
                          ▼                                       ▼
                  ┌───────────────────────────────────────────────────────┐
                  │                    MESSAGE BUS (NATS / Redis)           │
                  │  pub/sub: chat cross-room, presence, eventos económicos │
                  └───────┬───────────────────────────────────┬───────────┘
                          │                                   │
                          ▼                                   ▼
                  ┌────────────────┐                  ┌──────────────────┐
                  │   REDIS         │                  │   POSTGRES        │
                  │ sesiones,       │                  │ cuentas, ítems,   │
                  │ presence,       │                  │ inventario,       │
                  │ matchmaking,    │                  │ contratos, rooms  │
                  │ room registry,  │                  │ persistidas,      │
                  │ rate-limit      │                  │ facciones, ledger │
                  │ (efímero/rápido)│                  │ (duradero/ACID)   │
                  └────────────────┘                  └──────────────────┘
                          ▲
                          │ (opcional, escala) blob/objeto para escenas grandes,
                          │ assets, replays
                  ┌────────────────┐
                  │  OBJECT STORE   │  (S3-compatible) — escenas sandbox, exports
                  └────────────────┘
```

## Empieza monolito modular, no microservicios

El diagrama de arriba es el **destino**, no el punto de partida. La trampa más común es
construir 6 microservicios para 0 jugadores. La recomendación:

- **Fase 1**: un solo binario Go = gateway + game server + servicios de cuenta, todo
  in-process, con **interfaces limpias entre paquetes** (no entre procesos). Postgres + Redis.
- **Fase 2**: cuando un game server se llena, separar el **gateway** y correr **N game
  servers**. Los servicios de cuenta siguen juntos.
- **Fase 3**: extraer servicios de cuenta (inventory, economy…) a procesos propios detrás de
  gRPC cuando el equipo o la carga lo justifiquen.

La clave es que las **fronteras de paquete** desde el día 1 sean las mismas que serán
fronteras de proceso después. Diseña los módulos como si fueran servicios; despliégalos como
monolito. Ver [13](./13-stack-tecnologico.md) para el layout del repo.

## Responsabilidad de cada pieza

### Cliente (navegador)
Renderiza, captura input, **predice** el resultado de las acciones del jugador local e
**interpola** a los demás. Nunca es autoridad fuera del sandbox offline. Ver [12](./12-integracion-cliente.md).

### Gateway / Edge
- Termina TLS y el WebSocket.
- Autentica la sesión (valida el JWT emitido por Auth) **una vez** al conectar.
- Aplica rate-limit por conexión (frecuencia de mensajes, tamaño).
- Decide a qué **game server** y **room** pertenece ese socket y hace de proxy/relay, o
  reenvía la conexión. En Fase 1 esto es una llamada de función; en Fase 2+ es un proxy de
  WebSocket o una redirección ("conéctate a game-server-7").
- Es **stateless**: toda la verdad de "quién está dónde" vive en el room registry (Redis).

### Game Server (el corazón)
- Hospeda muchas **rooms**. Cada room tiene su propio `World` (estado de simulación) y su propio
  tick loop (o comparten un scheduler; ver [05](./05-game-loop-y-arquitectura.md)).
- Es la **fuente de verdad de la simulación**: posiciones, vida, cooldowns, proyectiles,
  layout actual de la room, quién está dentro.
- Recibe *intents* de los clientes, los valida, los aplica en el tick, y difunde snapshots.
- Emite **eventos de dominio** ("PlayerKilled", "ItemPickedUp", "ContractObjectiveProgressed",
  "XpGained") al bus. No escribe en Postgres directamente: delega en los servicios de cuenta.
- Su estado en RAM es **reconstruible**: si un game server muere, las rooms efímeras se
  pierden pero el estado de cuenta (en Postgres) está intacto, y las rooms persistidas
  (sociales, con dueño) se recargan desde disco.

### Servicios de cuenta (stateless sobre Postgres/Redis)
- **Auth**: login, sesiones, emisión de JWT.
- **Inventory**: ítems, loadout, vault, backpack. Transaccional.
- **Economy**: las tres monedas (coins/gems/energy), ledger (libro contable), tienda.
- **Social**: amigos, party, presence, bloqueos.
- **Contracts**: progreso de quests, recompensas.
- **Factions**: reputación y rangos.
- **Rooms** (metadata): catálogo de rooms persistidas, dueños, capacidad, tags.

Son **stateless**: cualquier instancia atiende cualquier request; el estado vive en las DB.
Esto los hace triviales de escalar y de testear.

### Message bus (NATS recomendado; Redis pub/sub como mínimo viable)
Desacopla a quien produce un evento de quien lo consume:
- **Chat cross-room / whisper / party** se reparten por aquí.
- **Presence** ("X se conectó / entró a la room Y") se propaga aquí.
- **Eventos económicos** del game server llegan a los servicios de cuenta aquí.
- Permite que un game server no sepa ni le importe dónde está físicamente otro jugador.

### Datastores
Ver detalle en [10](./10-modelo-de-datos-y-persistencia.md). Resumen del *por qué dos*:
- **Postgres** = lo que no se puede perder y necesita transacciones (cuentas, ítems, ledger,
  contratos, rooms persistidas, facciones). ACID.
- **Redis** = lo efímero, lo rápido y lo compartido entre procesos (sesiones, presence, room
  registry "qué game server hospeda qué room", colas de matchmaking, rate-limit, locks).

## Flujos de extremo a extremo

### A) Login y entrada a una room

```
1. Cliente → Auth (HTTPS): credenciales → JWT.
2. Cliente abre WebSocket al Gateway con el JWT.
3. Gateway valida JWT, consulta room registry (Redis): ¿a qué game server va este jugador?
   - Si pidió una room concreta, busca dónde está hospedada (o pide crearla).
   - Si no, lo manda a un hub por defecto.
4. Gateway enruta el socket al Game Server X.
5. Game Server X carga el perfil del jugador (vía Inventory/Social services), crea su entidad
   en el `World` de la room, le manda un snapshot inicial completo + su entity id asignado
   por el servidor.
6. Game Server publica "player joined room" en el bus → presence se actualiza, los amigos
   ven que entró, los demás clientes de la room reciben el spawn.
```

### B) Una acción de combate

```
1. Cliente predice localmente (lanza la animación, mueve el proyectil) y envía
   CastAbility{abilityId, targetPos, clientTick, seq} al game server.
2. Game server, en su próximo tick, valida: ¿cooldown listo? ¿en rango? ¿recursos?
3. Aplica el efecto en la simulación (spawnea proyectil entidad, etc.).
4. Difunde el resultado en el snapshot (con el seq reconocido para reconciliación).
5. Si la habilidad mató a algo y dropeó loot, emite "ItemDropped"/"PlayerKilled" al bus.
   Economy/Inventory persisten el cambio transaccionalmente en Postgres.
```

Ver el detalle de validación en [03](./03-autoridad-del-servidor.md) y de combate en [08](./08-sistema-de-combate.md).

## Por qué Go encaja aquí

- **Goroutines + channels**: una room = una goroutine con su tick loop; miles de conexiones
  con I/O no bloqueante son el caso de uso natural de Go.
- **GC de baja pausa**: tolerable a 20–30 Hz si se evita basura por tick (pools, structs de
  valor, slices reutilizados). Ver [05](./05-game-loop-y-arquitectura.md).
- **Despliegue simple**: un binario estático, fácil de contenerizar y escalar horizontalmente.
- **Ecosistema**: WebSocket maduro, protobuf/flatbuffers, drivers de Postgres/Redis/NATS
  sólidos. Ver [13](./13-stack-tecnologico.md).
