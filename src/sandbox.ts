import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/examples/jsm/Addons.js";
import { assert, handleActiveInput, printInfoMessage } from "@shared/utils";
import { GameStore, DebugStore } from "@shared/stores";
import { Player } from "@objects/player";
import { SandboxIsland } from "@objects/sandbox-island";
import { InputManager } from "@managers/input-manager";
import { CameraManager } from "./managers/camera-manager";
import { EditorManager } from "./managers/editor-manager";
import { LightManager } from "./managers/light-manager";
import { ObjectMovementManager } from "./managers/object-movement-manager";
import { TerrainManager } from "./managers/terrain-manager";
import { AbilityManager } from "./managers/ability-manager";
import { ParticleManager } from "./managers/particle-manager";
import { ToonManager } from "./managers/toon-manager";
import { WaterManager } from "./managers/water-manager";
import { IslandManager } from "./managers/island-manager";
import { DashTrailManager } from "./managers/dash-trail-manager";
import { CombatManager } from "./managers/combat-manager";
import { AIManager } from "./managers/ai-manager";
import { EnemyManager } from "./managers/enemy-manager";

import {
  CAMERA_ASPECT_RATIO,
  CAMERA_FAR_VIEW,
  CAMERA_FOV,
  CAMERA_NEAR_VIEW,
  PLAYER_RESPAWN_EVENT,
  PLAYER_SANDBOX_INITIAL_POSITION_X,
  PLAYER_SANDBOX_INITIAL_POSITION_Y,
  PLAYER_SANDBOX_INITIAL_POSITION_Z,
  SETTING_SANDBOX_MAIN_CANVAS_ID,
} from "@shared/constants";
import { Nullable } from "./shared/types";
import { MapBoundsManager } from "@managers/map-bounds-manager";

export class Sandbox {
  private abilityManager: Nullable<AbilityManager> = null;
  private aiManager: Nullable<AIManager> = null;
  private camera = new THREE.PerspectiveCamera(CAMERA_FOV, CAMERA_ASPECT_RATIO, CAMERA_NEAR_VIEW, CAMERA_FAR_VIEW);
  private cameraManager: Nullable<CameraManager> = null;
  private combatManager: Nullable<CombatManager> = null;
  private dashTrailManager: Nullable<DashTrailManager> = null;
  private editorManager: Nullable<EditorManager> = null;
  private enemyManager: Nullable<EnemyManager> = null;
  private fps = 0;
  private frame = 0;
  private glftLoader = new GLTFLoader();
  private inputManager: Nullable<InputManager> = null;
  private lightManager: Nullable<LightManager> = null;
  private mainPlayer: Nullable<Player> = null;
  private objectMovementManager: Nullable<ObjectMovementManager> = null;
  private particleManager: Nullable<ParticleManager> = null;
  private players = new Map<string, Player>();
  private renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: true });
  private scene = new THREE.Scene();
  private island: Nullable<SandboxIsland> = null;
  private islandManager: Nullable<IslandManager> = null;
  private terrain: Nullable<THREE.Mesh> = null;
  private terrainManager: Nullable<TerrainManager> = null;
  private timer = new THREE.Timer();
  private toonManager: Nullable<ToonManager> = null;
  private waterManager: Nullable<WaterManager> = null;

  constructor() {
    console.info("Sandbox Loaded");
  }

  public async init(): Promise<void> {
    GameStore.setState({
      camera: this.camera,
      gameMode: "sandbox",
      renderer: this.renderer,
      scene: this.scene,
    });
    printInfoMessage();
    // Sync/Async core setup
    this.setupRenderer();
    this.setupCamera();
    this.setupUI();
    await Promise.all([this.renderer.init(), this.setupPlayer(), this.setupTerrain()]);

    assert(this.mainPlayer, "mainPlayer");
    assert(this.island, "island");
    assert(this.terrain, "terrain");
    assert(this.terrainManager, "terrainManager");

    // Snap the player to the terrain height before the first frame
    this.mainPlayer.mesh.position.y = this.terrainManager.getHeightAt(
      this.mainPlayer.mesh.position.x,
      this.mainPlayer.mesh.position.z,
      this.mainPlayer.mesh.position.y,
    );
    // Initialize managers after core setup
    this.inputManager = new InputManager(
      this.renderer,
      this.camera,
      this.scene,
      this.mainPlayer,
      this.terrain,
      this.terrainManager,
    );
    this.editorManager = new EditorManager(this.scene);
    this.lightManager = new LightManager(this.scene, this.mainPlayer);
    this.cameraManager = new CameraManager(
      this.camera,
      this.mainPlayer,
      this.renderer,
      this.scene,
      this.island.terrain,
    );
    this.objectMovementManager = new ObjectMovementManager(this.players, this.terrainManager);
    this.particleManager = new ParticleManager(this.scene);
    this.abilityManager = new AbilityManager(this.scene, this.players, this.particleManager, this.terrainManager);
    this.dashTrailManager = new DashTrailManager(this.scene, this.players, this.particleManager);
    this.waterManager = new WaterManager(this.scene);
    this.islandManager = new IslandManager(this.scene, this.island);
    this.toonManager = new ToonManager(this.scene);
    this.enemyManager = new EnemyManager(this.scene, this.players, this.particleManager, this.terrainManager);
    this.aiManager = new AIManager(this.players, this.enemyManager, this.abilityManager, this.terrainManager);
    this.combatManager = new CombatManager(
      this.scene,
      this.camera,
      this.players,
      this.particleManager,
      this.terrainManager,
      this.abilityManager,
      this.enemyManager,
    );
    await this.combatManager.init(this.glftLoader, this.mainPlayer);
    await this.enemyManager.init(this.glftLoader, this.mainPlayer);
    this.particleManager.prewarm();
    this.enemyManager.prewarm(this.renderer, this.camera);
    this.dashTrailManager.prewarm(this.renderer, this.camera);
    // Use of the Page Visibility API to avoid large time delta values when the app is inactive
    this.timer.connect(document);

    this.renderer.setAnimationLoop((time, _frame) => {
      this.timer.update(time);

      const delta = this.timer.getDelta();
      const elapsed = this.timer.getElapsed();

      this.terrainManager!.update(delta, elapsed);
      this.inputManager!.update(delta, elapsed);
      this.editorManager!.update(delta, elapsed);
      this.cameraManager!.update(delta, elapsed);
      this.lightManager!.update(delta, elapsed);
      this.aiManager!.update(delta, elapsed);
      this.objectMovementManager!.update(delta, elapsed);
      this.abilityManager!.update(delta, elapsed);
      this.enemyManager!.update(delta, elapsed);
      this.particleManager!.update(delta, elapsed);
      this.waterManager!.update(delta, elapsed);
      this.islandManager!.update(delta, elapsed);
      this.toonManager!.update(delta, elapsed);

      for (const player of this.players.values()) {
        player.update(delta);
      }
      this.abilityManager!.lateUpdate(delta);
      this.dashTrailManager!.update(delta, elapsed);
      this.combatManager!.update(delta, elapsed);
      // Render at the end of the loop to ensure all updates are applied before rendering
      this.renderer.render(this.scene, this.camera);
      this.publishDebugState(delta);
    });
  }

  private setupRenderer(): void {
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.id = SETTING_SANDBOX_MAIN_CANVAS_ID;
    this.renderer.setPixelRatio(window.devicePixelRatio || 1);
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    document.body.appendChild(this.renderer.domElement);
  }

  private setupCamera(): void {
    this.camera.position.set(0, 10, 10);
    this.camera.lookAt(0, 0, 0);
    this.scene.add(this.camera);
  }

  private async setupTerrain(): Promise<void> {
    const island = new SandboxIsland(92384395835);

    const map = island.terrain;

    this.island = island;

    map.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;

      mesh.castShadow = !(mesh.material as THREE.Material)?.transparent;
      mesh.receiveShadow = true;
    });

    this.scene.add(map);

    const ground = map.getObjectByName("Ground") ?? map;
    const bounds = new THREE.Box3().setFromObject(ground);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());

    const geometry = new THREE.PlaneGeometry(size.x, size.z);
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, visible: false });
    const collider = new THREE.Mesh(geometry, material);
    collider.name = "terrain";
    collider.rotation.x = -Math.PI / 2;
    collider.position.set(center.x, 0, center.z);

    this.terrain = collider;
    this.terrainManager = new TerrainManager(map);
    GameStore.update("terrainBoundary", this.terrainManager.setBoundary(island.boundary));
    new MapBoundsManager(this.scene, this.terrainManager);
    this.scene.add(collider);
  }

  private async setupPlayer(): Promise<void> {
    const model = await this.glftLoader.loadAsync("/models/characters/rehi.glb");
    // const model = await this.glftLoader.loadAsync("/models/characters/prototype.glb");
    const player = new Player(model, model.scene);
    const playerWireframe = player.getWireframe();

    this.mainPlayer = player;
    this.mainPlayer.setPosition(
      PLAYER_SANDBOX_INITIAL_POSITION_X,
      PLAYER_SANDBOX_INITIAL_POSITION_Y,
      PLAYER_SANDBOX_INITIAL_POSITION_Z,
    );

    this.players.set(player.id, player);
    this.scene.add(model.scene);
    this.scene.add(playerWireframe);

    GameStore.update("wireframeMesh", playerWireframe);
    GameStore.update("mainPlayerId", player.id);

    await player.loadMixamoAnimations();
    player.equipSaber();
  }

  private setupUI(): void {
    window.addEventListener("focusin", () => handleActiveInput());
    window.addEventListener("focusout", () => GameStore.update("isInputFocused", false));
    window.addEventListener(PLAYER_RESPAWN_EVENT, () => this.respawnPlayer());
  }

  private respawnPlayer(): void {
    if (!this.mainPlayer || !this.terrainManager) return;

    const x = PLAYER_SANDBOX_INITIAL_POSITION_X;
    const z = PLAYER_SANDBOX_INITIAL_POSITION_Z;

    this.mainPlayer.revive();
    this.mainPlayer.setPosition(x, this.terrainManager.getHeightAt(x, z, PLAYER_SANDBOX_INITIAL_POSITION_Y), z);
  }

  private publishDebugState(delta: number): void {
    assert(this.abilityManager, "abilityManager");
    assert(this.combatManager, "combatManager");
    assert(this.enemyManager, "enemyManager");
    assert(this.particleManager, "particleManager");

    const instantFps = delta > 0 ? 1 / delta : 0;
    this.fps = THREE.MathUtils.lerp(this.fps || instantFps, instantFps, 0.1);
    this.frame += 1;

    const state = GameStore.getState();
    const particleStats = this.particleManager.getDebugStats();
    const render = this.renderer.info.render;

    DebugStore.setState({
      fps: this.fps,
      frame: this.frame,
      render: {
        calls: render.calls,
        triangles: render.triangles,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
      },
      player: this.mainPlayer
        ? {
            animation: this.mainPlayer.getActiveAnimation(),
            attacking: this.mainPlayer.isAttacking,
            combo: this.mainPlayer.comboStep,
            dashing: this.mainPlayer.isDashing,
            dead: this.mainPlayer.dead,
            health: this.mainPlayer.health,
            moving: this.mainPlayer.isMoving,
            position: this.mainPlayer.mesh.position.toArray() as [number, number, number],
            running: this.mainPlayer.isRunning,
          }
        : null,
      world: {
        action: state.action || "default",
        gameMode: state.gameMode ?? "unknown",
        inputFocused: state.isInputFocused,
        placingObject: state.objectToPlace !== null,
        players: this.players.size,
      },
      activity: {
        ...particleStats,
        slashes: this.abilityManager.getActiveSlashCount(),
      },
      combat: this.combatManager.getStats(),
      enemies: this.enemyManager.getStats(),
    });
  }
}
