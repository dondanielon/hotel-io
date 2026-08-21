# 04 — Netcode y protocolo

## Transporte

- **Tiempo real (juego)**: **WebSocket binario**. Es lo que un navegador puede usar de forma
  fiable, ordenada y full-duplex. (WebTransport/UDP sobre QUIC es el futuro para acción más
  exigente, pero el soporte de navegador aún es irregular; dejarlo como mejora futura.)
- **No-tiempo-real (login, catálogo de tienda, perfil)**: **HTTPS/REST** normal. No todo
  necesita el socket; el catálogo de la tienda o el perfil se piden por REST y se cachean.

Una sola conexión WebSocket por cliente, multiplexando todos los mensajes de juego. El
`gameMode` actual del cliente ya distingue `sandbox` (sin socket) de `multiplayer` (con socket).

## Serialización

El formato del mensaje en el socket debe ser compacto y rápido de (de)serializar.

| Opción | Pros | Contras | Veredicto |
|--------|------|---------|-----------|
| **Protobuf** | Esquema versionado, codegen TS+Go, buen DX | Aloca al decodificar; algo de overhead | **Recomendado para empezar** (control + snapshots) |
| **FlatBuffers** | Zero-copy, ideal para snapshots grandes leídos parcialmente | DX más áspero, codegen más tosco | Migrar el hot-path de snapshots aquí si hace falta |
| **JSON** | Trivial, debuggeable | Verboso, lento, caro en GC | Solo para REST y depuración, **no** para el socket |
| **Binario a mano** | Máximo control | Frágil, propenso a bugs, sin versionado | Evitar salvo micro-optimización puntual |

**Recomendación práctica**: define los mensajes en `.proto` (una sola fuente de verdad,
generas tipos para Go y para TS con `protobuf-ts`/`ts-proto`). Si más adelante el ancho de
banda de snapshots duele, mueve **solo** el snapshot a FlatBuffers o a un encoding delta a
mano, dejando los mensajes de control en protobuf.

## Estructura de un frame

Cada frame WebSocket lleva un envelope mínimo para poder enrutar sin deserializar todo:

```
[ msgType: uint8 ][ payload: bytes ]
```

Donde `msgType` distingue snapshot / event / command / ping, etc. Para snapshots de tamaño
considerable, comprimir con algo barato (p. ej. delta + varint; la compresión genérica tipo
gzip rara vez vale la pena por frame a 30 Hz).

## Mensajes Cliente → Servidor (C2S)

Todos derivan del modelo de **command/intent** del doc [03](./03-autoridad-del-servidor.md).

```proto
// Conceptual; afinar al implementar.
message C2S {
  uint32 seq = 1;          // secuencia incremental del cliente
  uint32 client_tick = 2;  // tick local de origen
  oneof body {
    MoveTo       move_to       = 10;
    Dash         dash          = 11;
    CastAbility  cast_ability  = 12;
    Interact     interact      = 13;
    PickUp       pick_up       = 14;
    Chat         chat          = 15;
    EditorOp     editor_op     = 16;   // ver doc 09
    EquipItem    equip_item    = 17;
    JoinRoom     join_room     = 18;
    LeaveRoom    leave_room    = 19;
    Ping         ping          = 20;
  }
}

message MoveTo      { Vec3 target = 1; }
message Dash        { Vec3 direction = 1; }
message CastAbility { uint32 ability_id = 1; Vec3 target_pos = 2; uint64 target_entity = 3; }
message Vec3        { float x = 1; float y = 2; float z = 3; }   // y suele ser 0 en este juego
```

## Mensajes Servidor → Cliente (S2C)

```proto
message S2C {
  oneof body {
    Welcome      welcome       = 1;   // al unirse: tu entity id, tick rate, config de la room
    Snapshot     snapshot      = 2;   // estado del mundo (delta por AoI)
    GameEvent    event         = 3;   // sucesos discretos: muerte, loot, daño, chat, fx
    CommandAck   ack           = 4;   // (opcional) reconocimiento explícito / rechazo
    RoomState    room_state    = 5;   // cambios de layout de room / editor / sliders
    Pong         pong          = 6;
  }
}

message Welcome {
  uint64 your_entity_id = 1;
  uint32 tick_rate = 2;
  uint32 snapshot_rate = 3;
  RoomConfig room = 4;          // bounds, sim config, prefabs cargados (ver doc 09)
}

message Snapshot {
  uint32 server_tick = 1;
  uint32 last_processed_seq = 2;   // ← clave para reconciliación (doc 03)
  uint32 base_tick = 3;            // delta respecto a este tick reconocido (0 = full)
  repeated EntityState entities = 4;   // solo entidades en AoI y solo campos cambiados
  repeated uint64 removed = 5;         // entidades que salieron de AoI o murieron
}

message EntityState {
  uint64 id = 1;
  uint32 field_mask = 2;   // bitmask de qué campos vienen (delta a nivel de campo)
  Vec3 pos = 3;
  float rot_y = 4;
  uint32 anim = 5;         // GameAnimationAction (ya existe en el cliente)
  int32 hp = 6;
  // ... según field_mask
}
```

## Snapshots, deltas y Area of Interest (AoI)

Tres optimizaciones que se aplican juntas y deciden el ancho de banda:

1. **Snapshot vs delta.** El primer snapshot a un cliente es completo (full). Después, se
   envían **deltas**: solo entidades cuyos campos cambiaron desde el último snapshot que ese
   cliente **reconoció** (mecanismo de ack por `base_tick`). Si se pierde la referencia, se
   reenvía un full.

2. **AoI (Area of Interest).** Un cliente solo recibe entidades **relevantes para él**. En una
   room de combate pequeña pueden ser todas; en una room social de 50 personas, solo las
   cercanas + las de su party + las que ve en pantalla. Se calcula con el **spatial grid** del
   doc [07](./07-movimiento-y-pathfinding.md). Esto evita que cada cliente reciba el mundo entero.

3. **Delta a nivel de campo.** Dentro de una entidad, `field_mask` indica qué campos cambiaron
   (no mandar `hp` si no cambió). Barato y muy efectivo.

> Como las rooms son pequeñas y aisladas, el AoI es mucho más simple que en un MMO seamless:
> el primer recorte ya lo hace la room. Empieza con "toda la room es AoI" y añade el grid solo
> para rooms sociales grandes.

## Eventos vs estado

Hay dos clases de información S2C y no deben mezclarse:

- **Estado continuo** (posición, hp, animación) → va en **snapshots**, es idempotente, se
  puede perder un snapshot y el siguiente corrige. No requiere fiabilidad perfecta.
- **Eventos discretos** (te mataron, soltó loot, alguien habló, un fx de explosión) → van en
  **GameEvent**, **deben** entregarse exactamente una vez. Como WebSocket ya es fiable y
  ordenado, esto se cumple gratis; pero conceptualmente sepáralos: un evento no se "reenvía"
  en cada snapshot.

## Tick, snapshot rate y buffering

- **Tick de simulación**: 20–30 Hz. Empezar en 30 (33.3 ms).
- **Snapshot rate**: igual al tick o la mitad. Empezar igual (30 Hz) y bajar a 15–20 si el
  ancho de banda aprieta; la interpolación del cliente disimula el menor rate.
- **Interpolation buffer en cliente**: el cliente renderiza ~1–2 snapshots "en el pasado"
  (≈100 ms) para tener siempre dos muestras entre las que interpolar a los demás jugadores.
- **Ping/Pong**: para medir RTT y estimar el reloj del servidor (clock sync sencillo), útil
  para alinear `client_tick`.

## Versionado y compatibilidad

- Versiona el protocolo (`protocol_version` en el handshake/`Welcome`). Si cliente y servidor
  no coinciden en major, rechazar con un mensaje claro.
- Protobuf permite añadir campos sin romper; aprovecharlo para evolucionar sin big-bangs.

## Resumen de implementación

- Cliente: un **NetworkManager** que abre el WS, serializa commands, recibe snapshots/eventos,
  mantiene el buffer de interpolación y el buffer de reconciliación. Ver [12](./12-integracion-cliente.md).
- Servidor: por conexión, una goroutine de lectura (decodifica C2S → encola command en su
  room) y una de escritura (drena snapshots/eventos a ese socket). El tick loop de la room es
  el único que muta estado. Ver [05](./05-game-loop-y-arquitectura.md).
