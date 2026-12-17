# Hotel IO — Arquitectura

> Documentación de diseño para el backend (Go) y la evolución del cliente hacia un
> modelo **server-authoritative**. Nada de esto está implementado todavía: es el plano
> a seguir. Ningún archivo fuera de esta carpeta fue modificado.

Hotel IO es tres cosas a la vez:

1. Un **RPG** (progresión, inventario, loadout, facciones, contratos/quests, stats).
2. Un **mundo social tipo Habbo** (rooms/instancias con dueño, chat, amigos, party, tienda, decorar espacios).
3. Un **arena tipo League of Legends** (movimiento click-to-move, dash, habilidades, proyectiles, combate PvP/PvE, ELO).

Y además quieres que sea un **game engine / sandbox**: un modo donde puedas colocar objetos
y enemigos a voluntad, y ajustar parámetros con sliders en vivo.

El reto central que estos documentos resuelven: **que el servidor sea la única fuente de
verdad** para todas las acciones (movimiento, combate, economía, estado de rooms) sin que
el juego se sienta lento, y que esa misma simulación funcione tanto en multiplayer como en
el modo sandbox.

---

## Cómo leer esto

Orden recomendado de lectura:

| # | Documento | De qué trata |
|---|-----------|--------------|
| 00 | [Estado actual del código](./00-estado-actual.md) | Qué hay hoy en el repo, qué falta, deudas técnicas |
| 01 | [Visión y pilares](./01-vision-y-pilares.md) | Producto, ADN, pilares de diseño, requisitos no funcionales |
| 02 | [Arquitectura de sistemas](./02-arquitectura-de-sistemas.md) | Topología completa: cliente, gateway, game servers, servicios, datastores |
| 03 | [Autoridad del servidor](./03-autoridad-del-servidor.md) | Modelo server-authoritative, command/intent, anti-cheat, reconciliación |
| 04 | [Netcode y protocolo](./04-netcode-y-protocolo.md) | Transporte, serialización, mensajes C2S/S2C, snapshots, AoI |
| 05 | [Game loop y arquitectura](./05-game-loop-y-arquitectura.md) | Tick fijo, arquitectura **custom (sin ECS)**, managers, world state |
| 06 | [Rooms y sesiones](./06-rooms-y-sesiones.md) | Instancias, ciclo de vida, join/leave, sharding, presence |
| 07 | [Movimiento y pathfinding](./07-movimiento-y-pathfinding.md) | "Path tracing", navmesh/grid, A*, predicción e interpolación |
| 08 | [Sistema de combate](./08-sistema-de-combate.md) | Stats, habilidades, proyectiles, daño, validación, IA de enemigos |
| 09 | [Modo sandbox / engine](./09-modo-sandbox-engine.md) | Scene-as-data, colocar objetos/enemigos, sliders → SimConfig |
| 10 | [Modelo de datos y persistencia](./10-modelo-de-datos-y-persistencia.md) | Entidades, Postgres, Redis, qué vive en RAM vs disco |
| 11 | [Sistemas de dominio](./11-sistemas-de-dominio.md) | Economía, facciones, contratos, inventario, social, tienda |
| 12 | [Integración con el cliente](./12-integracion-cliente.md) | Cómo conectar los managers actuales sin romperlos |
| 13 | [Stack tecnológico](./13-stack-tecnologico.md) | Librerías Go concretas, layout del repo, observabilidad |
| 14 | [Roadmap (backend)](./14-roadmap.md) | Fases incrementales, milestones, riesgos |
| 15 | [Arquitectura del cliente](./15-cliente-arquitectura.md) | Cómo estructurar el cliente: capas, entidades↔meshes, stores, render, editor |
| 16 | [Roadmap del cliente](./16-cliente-roadmap.md) | Fases C0–C6 del cliente, en paralelo al backend |
| 17 | [Plan de ejecución del backend](./17-plan-backend.md) | Plan operativo: repo `ais-summoner`, fases F0–F6, gateway/game servers/servicios/bus, GCS |
| — | [Memoria del chat](./CHAT-MEMORY.md) | Contexto y decisiones de la sesión donde nació esto |

> **Trío del cliente**: [12](./12-integracion-cliente.md) (cómo se conecta a la red), [15](./15-cliente-arquitectura.md) (cómo se estructura) y [16](./16-cliente-roadmap.md) (en qué orden construirlo).

---

## Principios rectores

Estos cinco principios atraviesan todos los documentos. Si alguna decisión los contradice,
gana el principio.

1. **El servidor simula, el cliente predice y renderiza.** El cliente nunca afirma estado;
   solo envía *intenciones* ("quiero moverme aquí", "quiero lanzar esta habilidad"). El
   servidor decide qué pasa y lo difunde. Ver [03](./03-autoridad-del-servidor.md).

2. **Una sola simulación, dos modos de hospedaje.** El mismo motor (entidades + managers/sistemas) corre
   la lógica tanto en una *room* multiplayer en el servidor como en el *sandbox* local del
   cliente. La diferencia es solo *dónde* corre y *quién* tiene autoridad. Esto evita
   escribir el juego dos veces. Ver [09](./09-modo-sandbox-engine.md).

3. **Todo es data.** Una room, una escena del sandbox, un prefab de objeto, un set de stats,
   los valores de los sliders: todo es un documento serializable que el servidor puede
   cargar y simular. El editor no "construye objetos", edita datos. Ver [09](./09-modo-sandbox-engine.md).

4. **Optimista en el cliente, autoritativo en el servidor.** El jugador local ve su acción
   al instante (predicción); el servidor confirma o corrige (reconciliación). Los demás
   jugadores se ven interpolados desde snapshots. Ver [07](./07-movimiento-y-pathfinding.md).

5. **Incremental y vertical.** No construir todos los subsistemas a la vez. La primera meta
   es *un jugador moviéndose con autoridad del servidor en una room*. Todo lo demás se cuelga
   de esa columna vertebral. Ver [14](./14-roadmap.md).

---

## Glosario rápido

- **Tick**: un paso de simulación del servidor (p. ej. 1/30 de segundo).
- **Snapshot**: foto del estado del mundo en un tick, que el servidor envía al cliente.
- **Delta**: solo lo que cambió desde el último snapshot reconocido por ese cliente.
- **AoI (Area of Interest)**: la porción del mundo que le importa a un cliente (lo que ve).
- **Intent / Command**: mensaje del cliente pidiendo una acción (no afirmando un resultado).
- **Reconciliación**: corregir la predicción del cliente cuando difiere del servidor.
- **Room / Instancia**: un mundo aislado con su propio estado y conjunto de jugadores.
- **Arquitectura custom (sin ECS)**: el motor usa el mismo patrón que tu cliente —entidades por composición (`GameObject`/structs embebidos) + *managers* con `update()` en orden fijo—, no un framework ECS.
- **Componente (como dato)**: pieza de datos opcional adjunta a una entidad (combate, IA, collider) para componer comportamiento sin un framework ECS.
- **SimConfig**: el conjunto de parámetros ajustables de una room (lo que mueven los sliders).
- **Prefab**: plantilla de objeto/enemigo lista para instanciar.
- **Scene**: conjunto de prefabs colocados + SimConfig que define una room o un nivel sandbox.
