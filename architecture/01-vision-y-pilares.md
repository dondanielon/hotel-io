# 01 — Visión y pilares

## El producto en una frase

Un mundo persistente y social (Habbo) hecho de rooms con dueño, donde la gente progresa como
en un RPG (facciones, contratos, loadout, inventario) y pelea con combate de acción tipo MOBA
(click-to-move, dash, habilidades, proyectiles), **y** que por debajo es un motor donde puedes
abrir un sandbox, soltar objetos y enemigos, y mover sliders para tunear las reglas en vivo.

## Los tres ADN y qué impone cada uno

| ADN | Qué aporta al juego | Qué le exige a la arquitectura |
|-----|--------------------|--------------------------------|
| **RPG** | Progresión, identidad, economía, quests, loot | Persistencia fuerte y consistente (no se pierde un ítem). Transacciones. Estado de cuenta duradero. |
| **Habbo (social)** | Rooms con dueño, decorar, chat, amigos, party, presencia | Muchas instancias pequeñas, baratas de crear/destruir. Estado de room editable y persistible. Presencia y mensajería cross-room. |
| **LoL (acción)** | Movimiento en tiempo real, dash, habilidades, proyectiles, daño, ELO | Simulación a tick fijo, baja latencia percibida, autoridad del servidor, detección de hits, anti-cheat. |

El sandbox/engine no es un cuarto ADN: es **el mismo motor de acción expuesto como herramienta**.

## Tensión central de diseño

El RPG quiere **consistencia** (una base de datos transaccional, lenta y duradera).
El combate quiere **baja latencia** (estado en RAM, 30 veces por segundo, efímero).

La arquitectura resuelve esto separando **estado de simulación** (vive en RAM en el game
server, efímero, rápido) de **estado de cuenta** (vive en Postgres, duradero, transaccional).
El game server simula el combate; cuando algo "importa para siempre" (ganaste un ítem, subiste
de nivel, se cerró un contrato) emite un evento que un servicio persiste de forma transaccional.
Ver [10](./10-modelo-de-datos-y-persistencia.md).

## Pilares de diseño técnico

1. **Server-authoritative de verdad.** El servidor es la única fuente de verdad. El cliente
   manda intenciones, no resultados. Esto es no-negociable porque hay PvP y economía: si el
   cliente pudiera afirmar "me teletransporté" o "tengo 1000 gemas", el juego es trampa pura.

2. **Una simulación, reutilizada.** El motor (entidades + managers/sistemas de movimiento/combate) es código
   que corre igual en el game server (autoritativo, multiplayer) y, recompilado a WASM o
   reimplementado de forma espejo, en el sandbox local del cliente. Empezamos con el cliente
   actual de TS y converge hacia compartir lógica. Ver [09](./09-modo-sandbox-engine.md).

3. **Data-driven hasta el fondo.** Objetos, enemigos, habilidades, stats, layouts de rooms y
   los valores de los sliders son **datos**, no código. Esto hace posible el editor, el
   balance sin redeploy, y que el servidor cargue cualquier escena que el cliente diseñe.

4. **Rooms como unidad de escalado.** El mundo no es un continuo gigante: es un enjambre de
   rooms independientes. Cada room es barata, aislada y movible entre procesos. Esto es lo
   que hace el modelo Habbo y también lo que hace barato escalar horizontalmente.

5. **Optimista pero corregible.** El jugador local nunca espera al servidor para *empezar* a
   moverse o lanzar una habilidad (predicción); pero el servidor siempre tiene la última
   palabra y puede corregir (reconciliación). Ver [07](./07-movimiento-y-pathfinding.md).

## Requisitos no funcionales (objetivos, no promesas)

- **Latencia percibida del movimiento propio**: ~0 ms (predicción local inmediata).
- **Tick de simulación**: 20–30 Hz (33–50 ms por paso). Suficiente para acción isométrica.
- **Snapshot rate hacia el cliente**: igual al tick o la mitad (15–30 Hz) con delta + AoI.
- **Jugadores por room de combate**: objetivo inicial 10–20; rooms sociales hasta ~50.
- **Tiempo de arranque de una room**: milisegundos (crear estado en RAM, sin tocar disco en
  el camino crítico).
- **Durabilidad de la economía**: cero pérdida de ítems/moneda ante crash del game server.
  Logro mediante eventos persistidos transaccionalmente, no estado en RAM.
- **Anti-cheat base**: ninguna acción de jugador se aplica sin validación de servidor.

## Qué NO es objetivo (de momento)

Declararlo evita sobre-ingeniería:

- **No** es un mundo seamless masivo (no hace falta interest management entre celdas de un
  continente; el aislamiento por room ya particiona el problema).
- **No** necesita lockstep determinista (no es un RTS competitivo con replays bit-exactos;
  el modelo snapshot+reconciliación es más simple y tolera divergencias).
- **No** necesita físicas 3D completas. El gameplay es esencialmente 2.5D sobre un plano:
  colisión y pathfinding en 2D (XZ) bastan. Ver [07](./07-movimiento-y-pathfinding.md).
- **No** necesita microservicios desde el día 1. Empezamos con un monolito modular en Go y
  extraemos servicios cuando duela. Ver [02](./02-arquitectura-de-sistemas.md).
