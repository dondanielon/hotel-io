# Memoria del chat — origen de esta carpeta

> Archivo de memoria de la sesión donde se diseñó esta arquitectura, para retomar el contexto
> en futuras conversaciones. No es documentación de diseño (eso está en los otros archivos);
> es el "registro" de qué se decidió, por qué, y qué falta.

## Fecha y contexto

- **Sesión**: 2026-06-02.
- **Pedido del usuario** (Daniel): revisar el proyecto completo, resumir la arquitectura del
  juego y proponer cómo mejorarlo, en concreto: **combate**, **"path tracing"** (interpretado
  como pathfinding/trazado de rutas, no rendering), y lograr que **el servidor sea la fuente de
  verdad para todas las acciones**, además de manejar el **estado de jugadores que se unen a
  rooms**. El **backend aún no existe** y se escribirá en **Go**.
- **Restricción explícita**: poner TODO en una carpeta `architecture/` y **no tocar ningún otro
  archivo** del repo. También crear un archivo de memoria del chat (este).
- **Naturaleza del juego**: combinación de **RPG + Habbo + League of Legends**, y a la vez un
  **game engine/sandbox** con modo para colocar objetos y enemigos y ajustar settings con sliders.

## Qué se entregó

Carpeta `architecture/` con 19 archivos (README índice + 00–16 + esta memoria). Resumen:
- **00**: estado actual del código (qué hay, deudas).
- **01**: visión y pilares (tensión RPG-consistencia vs LoL-latencia; 5 principios rectores).
- **02**: arquitectura de sistemas (gateway, game servers, servicios de cuenta, bus, Postgres+Redis;
  empezar **monolito modular**, no microservicios).
- **03**: autoridad del servidor (modelo command/intent, validación anti-cheat, reconciliación).
- **04**: netcode (WebSocket binario, protobuf, snapshots+delta+AoI, eventos vs estado).
- **05**: game loop + **arquitectura custom SIN ECS** (tick fijo 30 Hz; entidades+managers como
  en el cliente; una room = una goroutine dueña del World).
- **06**: rooms y sesiones (efímeras vs persistidas, registry en Redis, join/leave, reconexión).
- **07**: movimiento y pathfinding (grid A* primero, navmesh después; predicción local + interpolación remota).
- **08**: combate (habilidades como datos; skillshots/AoE/melee primero, hitscan+lag-comp después; IA reusa el pipeline).
- **09**: modo sandbox/engine (**una simulación, dos modos de hospedaje**; Scene+Prefab+SimConfig; sliders→SimConfig).
- **10**: modelo de datos y persistencia (estado simulación RAM vs estado cuenta Postgres; DDL; ledger).
- **11**: sistemas de dominio (economía, tienda, inventario/loadout, facciones, contratos, social/chat).
- **12**: integración cliente (NetworkManager, los managers actuales pasan de autoridad a predicción).
- **13**: stack Go (coder/websocket, protobuf, pgx, go-redis, NATS; sim **custom sin ECS**; layout del repo).
- **14**: roadmap backend (M0–M6 incremental y vertical; primera semana concreta).
- **15**: arquitectura del cliente (capas, EntityViewRegistry, stores por dominio, render, assets, editor).
- **16**: roadmap del cliente (C0–C6, en paralelo a M0–M6 del backend).

## Decisiones clave tomadas (y su porqué)

1. **Server-authoritative estricto**: cliente envía *intenciones*, servidor decide *hechos*.
   Obligatorio por PvP+ELO y economía con valor.
2. **Una sola simulación, dos modos de hospedaje**: el sandbox es el mismo motor con editor on
   y autoridad local; evita escribir el juego dos veces. Plan futuro: core de Go → WASM.
3. **Todo es data**: objetos, enemigos, habilidades, layouts y sliders son documentos
   (Prefab/Scene/SimConfig/AbilityDef). Habilita editor, balance sin redeploy, y UGC.
4. **Rooms como unidad de escalado** (modelo Habbo): enjambre de mundos pequeños y aislados.
5. **Dos clases de estado**: simulación (RAM/efímero/rápido) vs cuenta (Postgres/duradero/ACID);
   el game server escribe lo duradero **por eventos** al bus, nunca toca Postgres en el tick.
6. **Empezar monolito modular**, fronteras de paquete = futuras fronteras de proceso.
7. **Incremental y vertical**: M1 = un jugador autoritativo moviéndose; todo cuelga de ahí.

## Hallazgos del código actual (relevantes para el backend)

- Three.js (WebGPU con `forceWebGL`) + TS + Vite; UI en Web Components; estado en `StoreManager`.
- Movimiento hoy = **client-authoritative** (right-click → target → lerp en `ObjectMovementManager`).
- Ya existen señales del rumbo: `gameMode: "sandbox"|"multiplayer"`, `mappedPlayers`,
  `constants.ts` con TODA una capa de combate (radios, rangos, daños, world bounds),
  `enums.ts` con `CollisionLayer`/`CollisionShape2D`/`GameAnimationAction`, `.env` con `VITE_BASE_API_URL`.
- `src/ui/concept/` (React v2) es la **fuente de verdad del producto**: de ahí salieron las
  entidades (3 monedas coins/gems/energy; 5 facciones vulcan/aether/hexar/kyro/oni; contratos
  LIAISON/STANDARD/WEEKLY/DAILY/CHALLENGE; inventario loadout/backpack/vault; rooms con dueño/
  capacidad/tags; chat SAY/PARTY/ROOM/WHISPER; stats ELO/WINS/K-D/STREAK).
- Deudas anotadas: world bounds (-5..5) incoherentes con terreno 40×40 → deben venir de la
  Scene; `y` forzado a 0 en raycast; id de player generado en cliente (debe asignarlo el server).

## Estado / próximos pasos

- **Estado**: solo diseño escrito. **Cero código de backend** y **cero cambios** en el cliente
  (restricción del usuario respetada: solo se creó la carpeta `architecture/`).
- **Próximo paso natural**: M0/M1 del roadmap — repo Go con `sim` custom (entidades + managers
  + grid A*, **sin ECS**), `.proto`, una `RoomInstance` con tick loop y un cliente que mande
  `MoveTo` y dibuje snapshots.

## Notas para retomar

- Si el usuario pide empezar a implementar, seguir el [roadmap](./14-roadmap.md) y respetar el
  layout de [13](./13-stack-tecnologico.md). Recordar: la restricción de "no tocar otros archivos" fue para ESTA
  sesión de diseño; confirmar antes de modificar el cliente.
- "path tracing" en el pedido = pathfinding (confirmado por contexto). Si el usuario lo
  aclara de otra forma, ajustar el doc [07](./07-movimiento-y-pathfinding.md).

## Actualización (misma sesión, 2da iteración)

El usuario corrigió dos cosas tras la primera entrega:

1. **NADA de ECS.** El `README.md` del repo menciona ECS (ECSY) porque fue una intención
   inicial, pero el usuario ya **no usa ECS**: tiene una **arquitectura custom** (clases
   `GameObject` + managers con `update()`). Se reescribió el doc 05 (renombrado de
   `05-game-loop-y-ecs.md` → `05-game-loop-y-arquitectura.md`) para que el backend Go replique
   ESE patrón (structs embebidos + componentes opcionales + managers que iteran colecciones
   tipadas), y se purgaron todas las menciones a ECS/arche/donburi en los demás docs. **Si se
   implementa el backend, NO meter un framework ECS.**
2. **Planes para el cliente, no solo backend.** Se añadieron los docs **15** (arquitectura del
   cliente) y **16** (roadmap del cliente C0–C6 en paralelo al backend). Junto con el 12, forman
   el "trío del cliente".
