# 16 — Roadmap del cliente

> Roadmap específico del **cliente** (Three.js + TS), alineado con los milestones del backend
> ([14](./14-roadmap.md)). Cada fila del backend tiene su contraparte aquí. La regla es la misma:
> incremental y vertical, y **el sandbox debe seguir funcionando en todo momento** (nunca se
> rompe el modo offline mientras se construye el multiplayer).

## Cómo leer este roadmap

Los milestones **C0–C6** del cliente son hermanos de los **M0–M6** del backend. Se desarrollan
en paralelo: C-n necesita normalmente M-n del servidor para probarse de extremo a extremo. Donde
hay dependencia, se indica.

## C0 — Preparar el terreno (refactor sin cambio de comportamiento)

**Meta**: dejar el cliente listo para enchufar la red, sin romper nada de lo actual.
*Depende de*: nada (trabajo puro de cliente).

- [ ] Extraer de `Sandbox` la creación de entidades a un **`EntityViewRegistry`** (hoy meshes
      sueltos → mapa `entityId → {gameObject, mesh}`). Generalizar `mappedPlayers`.
- [ ] Centralizar carga de modelos en un **`AssetManager`** con caché y clonado correcto de
      skinned meshes.
- [ ] Dividir `GameStore` en stores por dominio (`GameStore`/`NetStore`/`UIStore`/`EditorStore`/
      `SessionStore`) (doc [15](./15-cliente-arquitectura.md)). Sin cambiar lógica, solo organización.
- [ ] Definir el esquema de mensajes (protobuf) compartido con Go y generar tipos TS.
- **Done cuando**: el juego se comporta **exactamente igual que hoy**, pero las entidades pasan
  por el registry y los assets por el manager. Refactor invisible para el usuario.

## C1 — Conectar y moverse con autoridad del servidor

**Meta**: el jugador local se mueve prediciendo, el servidor manda.
*Depende de*: M1 (room autoritativa con `MoveTo` + snapshots).

- [ ] **`NetworkManager`**: abre WS al gateway, envía `MoveTo` con `seq`/`clientTick`, recibe
      snapshots, los expone por `NetStore`.
- [ ] `InputManager`: en `multiplayer`, el click derecho **emite `MoveTo`** (en `sandbox` sigue
      como hoy).
- [ ] **`PredictionManager`**: aplica el movimiento local de inmediato + buffer de commands no
      confirmados + reconciliación contra `lastProcessedSeq` (doc [03](./03-autoridad-del-servidor.md)).
- [ ] **`NavMap`** cliente (del `RoomConfig`) para predecir rutas igual que el servidor (doc [07](./07-movimiento-y-pathfinding.md)).
- [ ] **Panel de debug** (reusar el `console` con tabs `network`/`perf`): RTT, server tick,
      desfase, correcciones de predicción, tamaño de snapshot.
- **Done cuando**: te mueves y se siente instantáneo, pero al matar el server tu personaje se
  detiene (la autoridad es real) y las correcciones se ven en el panel debug.

## C2 — Ver a los demás (multijugador)

**Meta**: otras entidades aparecen, se mueven suaves y consistentes.
*Depende de*: M2 (join/leave, spawn/despawn, snapshots delta).

- [ ] **`InterpolationManager`**: buffer de 2 snapshots por entidad remota, render ~100 ms en el
      pasado, interpolación de pos/rot (doc [07](./07-movimiento-y-pathfinding.md)).
- [ ] `EntityViewRegistry`: `onEntityAppear/Update/Remove` conectados a los snapshots (instanciar
      mesh desde prefab/`.glb`, quitar al despawnear).
- [ ] **Login** (REST → JWT) y handshake del WS con el token; manejar el `Welcome` (tu `entityId`).
- [ ] **`AnimationController`**: mapear el `anim` del snapshot a la `AnimationAction` con crossfade
      (reusar `PlayerAnimations`/`GameAnimationAction`).
- **Done cuando**: dos navegadores en la misma room se ven moverse fluido y coherente.

## C3 — Combate (predicción + FX)

**Meta**: dash + habilidades + proyectiles + daño, con feedback inmediato y honesto.
*Depende de*: M3 (combate autoritativo).

- [ ] `InputManager`: emitir `Dash` y `CastAbility`; UI de habilidades (hotbar de `bottom-right`).
- [ ] Predicción de cast: animación + proyectil "fantasma" al instante; **cancelar** si el server
      rechaza (cooldown/rango/recurso) (doc [08](./08-sistema-de-combate.md)).
- [ ] **`CombatFXManager`**: proyectiles, impactos, números de daño, muerte/respawn. El daño y la
      muerte se muestran **al confirmarlos el server** (no se predicen como definitivos).
- [ ] Cooldowns/energía en HUD como predicción (copia de feedback del `lastDashTime` actual).
- [ ] Instancing/pooling para proyectiles y FX (doc [15](./15-cliente-arquitectura.md)).
- **Done cuando**: peleas con habilidades, el feedback es inmediato y el resultado coincide con
  el servidor.

## C4 — Editor y sandbox completos

**Meta**: el modo engine — colocar objetos/enemigos, sliders en vivo, guardar/cargar.
*Depende de*: M4 (prefabs/Scene/SimConfig, `EditorOp`, IA).

- [ ] `EditorManager`: gizmos (`TransformControls`) para mover/rotar/escalar; borrar; selección.
- [ ] **Panel de propiedades** (Web Component): editar `editorParams` del prefab seleccionado.
- [ ] **Sliders de SimConfig** (Web Components) bindeados a `EditorStore`; efecto en vivo.
- [ ] Migrar `constants.ts` de movimiento/combate a defaults de `SimConfig`; los managers leen
      `SimConfig` (doc [09](./09-modo-sandbox-engine.md)).
- [ ] `SceneLoader`: construir la escena desde una `Scene`; `EditorOp` en multiplayer / mutación
      local en sandbox.
- [ ] Save/Load de escenas vía REST; paleta de prefabs (objetos/enemigos/spawners) en la UI.
- **Done cuando**: en sandbox sueltas enemigos, peleas, y un slider de daño/velocidad cambia el
  juego al instante; puedes guardar y recargar tu escena.

## C5 — RPG/economía/social en la UI (datos reales)

**Meta**: los paneles ya implementados dejan de usar mock y muestran datos del backend.
*Depende de*: M5 (servicios de cuenta).

- [ ] `SessionStore`/`SocialStore` hidratados por REST al entrar (perfil, wallet, loadout,
      inventario, contratos, amigos).
- [ ] Conectar `inventory-panel` (loadout/backpack/vault), `contracts-panel`, `store-panel`,
      `friends-panel`, `top-menu` (facción/wallet), `examine-popup` a sus stores.
- [ ] Acciones transaccionales por REST (equipar, comprar, activar/claim contrato) con refresh
      del store al confirmar.
- [ ] Actualizaciones en vivo por WS: presence de amigos, recompensas de contrato al instante,
      drops recogidos reflejados en inventario.
- **Done cuando**: ganas un ítem en combate, aparece en el inventario, lo equipas y mejora tus
  stats — todo con datos reales y persistentes.

## C6 — Social en vivo y pulido del mundo

**Meta**: el mundo Habbo cohesionado y agradable.
*Depende de*: M6 (chat/presence/rooms persistidas/AoI).

- [ ] `chat-bar` conectado: SAY/ROOM por WS de la room; WHISPER/PARTY vía backend; canal `system`.
- [ ] `rooms-panel` con datos reales: listar/crear/unirse a rooms (REST + WS), filtros, capacidad,
      live/locked.
- [ ] Party (invitar, entrar juntos), presence en `friends-panel` en tiempo real.
- [ ] Pantalla de carga/transición al cambiar de room (precarga de assets de la `Scene`).
- [ ] Pulido de render: culling/LOD, presupuesto de sombras, partículas/post-proceso si procede.
- [ ] Audio (SFX de combate/UI, música por room) — no cubierto en otros docs; añadir un
      `AudioManager` simple.
- **Done cuando**: entras a rooms, socializas, peleas y progresas, y la experiencia se siente
  como un juego, no como un prototipo.

## Trabajo transversal (a lo largo de todo el roadmap)

- **Manejo de errores de red**: reconexión con backoff, estado "desconectado" en UI, recuperar
  sesión en el grace period (doc [06](./06-rooms-y-sesiones.md)).
- **Quitar los `catch {}` silenciosos** del `InputManager` y meter logging al `NetStore`/panel
  debug: depurar netcode a ciegas es inviable.
- **Responsive / DPI**: el `resizeHandler` ya existe; vigilar `devicePixelRatio` y rendimiento.
- **Accesibilidad/UX de input**: rebind de teclas, soporte de cursor (ya tienes `cursor-v1.png`).

## Resumen de paralelismo cliente ↔ backend

| Backend | Cliente | Resultado conjunto |
|---------|---------|--------------------|
| M0 cimientos | C0 refactor | base lista, sin red |
| M1 room autoritativa | C1 predicción | te mueves con autoridad del server |
| M2 multijugador | C2 interpolación | ves a los demás |
| M3 combate | C3 combate+FX | peleas |
| M4 sandbox/IA | C4 editor/sliders | el engine funciona |
| M5 cuenta | C5 paneles reales | RPG/economía vivos |
| M6 social/rooms | C6 mundo pulido | el juego cohesionado |
