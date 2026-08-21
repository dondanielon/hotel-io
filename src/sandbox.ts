import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/examples/jsm/Addons.js";
import { assert, handleActiveInput, printInfoMessage } from "@shared/utils";
import { GameStore } from "@shared/stores";
import { Player } from "@objects/player";
import { InputManager } from "@managers/input-manager";
import { CameraManager } from "./managers/camera-manager";
import { EditorManager } from "./managers/editor-manager";

import {
  CAMERA_ASPECT_RATIO,
  CAMERA_FAR_VIEW,
  CAMERA_FOV,
  CAMERA_NEAR_VIEW,
  SETTING_SANDBOX_MAIN_CANVAS_ID,
  UI_BOTTOM_RIGHT_TAG_NAME,
  UI_CHAT_BAR_TAG_NAME,
  UI_CONTRACTS_PANEL_TAG_NAME,
  UI_EXAMINE_POPUP_TAG_NAME,
  UI_FRIENDS_PANEL_TAG_NAME,
  UI_INVENTORY_PANEL_TAG_NAME,
  UI_LEFT_NAV_TAG_NAME,
  UI_ROOMS_PANEL_TAG_NAME,
  UI_STORE_PANEL_TAG_NAME,
  UI_TOP_MENU_TAG_NAME,
} from "@shared/constants";
import { ObjectMovementManager } from "./managers/object-movement-manager";

export class Sandbox {
  private camera: THREE.PerspectiveCamera;
  private mainPlayer: Player | null;
  private players: Map<string, Player>;
  private renderer: THREE.WebGPURenderer;
  private scene: THREE.Scene;
  private terrain: THREE.Mesh | null;
  private timer: THREE.Timer;
  private glftLoader: GLTFLoader;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, CAMERA_ASPECT_RATIO, CAMERA_NEAR_VIEW, CAMERA_FAR_VIEW);
    this.mainPlayer = null;
    this.players = new Map();
    this.renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: true });
    this.scene = new THREE.Scene();
    this.terrain = null;
    this.timer = new THREE.Timer();
    this.glftLoader = new GLTFLoader();
  }

  public async init(): Promise<void> {
    GameStore.update("scene", this.scene);
    GameStore.update("gameMode", "sandbox");
    printInfoMessage();
    // Sync/Async core setup
    this.setupRenderer();
    this.setupCamera();
    this.setupSceneLighting();
    this.setupUI();
    await Promise.all([this.renderer.init(), this.setupPlayer(), this.setupTerrain()]);

    assert(this.mainPlayer, "mainPlayer");
    assert(this.terrain, "terrain");
    // Initialize managers after core setup
    const inputManager = new InputManager(this.renderer, this.camera, this.scene, this.mainPlayer, this.terrain);
    const editorManager = new EditorManager(this.scene, this.camera, this.terrain);
    const cameraManager = new CameraManager(this.camera, this.mainPlayer);
    const objectMovementManager = new ObjectMovementManager(this.players);
    // Use of the Page Visibility API to avoid large time delta values when the app is inactive
    this.timer.connect(document);

    this.renderer.setAnimationLoop((time, _frame) => {
      this.timer.update(time);

      const delta = this.timer.getDelta();
      const elapsed = this.timer.getElapsed();

      inputManager.update(delta, elapsed);
      editorManager.update(delta, elapsed);
      cameraManager.update(delta, elapsed);
      objectMovementManager.update(delta, elapsed);
      // Render at the end of the loop to ensure all updates are applied before rendering
      this.renderer.render(this.scene, this.camera);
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

  private setupSceneLighting(): void {
    const directionalLight_1 = new THREE.DirectionalLight(0xffffff, 1);
    const ambientLight = new THREE.AmbientLight(0x404040, 0.8);
    const hemisphereLight = new THREE.HemisphereLight(0x87ceeb, 0x8b4513, 0.6);

    directionalLight_1.position.set(100, 100, 100);
    directionalLight_1.castShadow = true;
    directionalLight_1.shadow.mapSize.width = 2048;
    directionalLight_1.shadow.mapSize.height = 2048;
    directionalLight_1.shadow.camera.near = 0.1;
    directionalLight_1.shadow.camera.far = 2048;
    directionalLight_1.shadow.camera.left = -20;
    directionalLight_1.shadow.camera.right = 20;
    directionalLight_1.shadow.camera.top = 20;
    directionalLight_1.shadow.camera.bottom = -20;

    this.scene.add(directionalLight_1);
    this.scene.add(ambientLight);
    this.scene.add(hemisphereLight);
  }

  private async setupTerrain(): Promise<void> {
    const model = await this.glftLoader.loadAsync("/models/plaza.glb");
    const map = model.scene;

    map.name = "plaza";
    map.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;

      mesh.castShadow = true;
      mesh.receiveShadow = true;
    });

    this.scene.add(map);

    // Managers raycast against a single mesh, so the map is scenery and clicks are
    // resolved on a flat invisible collider covering its footprint (movement is planar)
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
    this.scene.add(collider);
  }

  private async setupPlayer(): Promise<void> {
    const model = await this.glftLoader.loadAsync("/models/basic_male.glb");
    const player = new Player(model, model.scene);
    const playerWireframe = player.getWireframe();

    this.mainPlayer = player;
    this.players.set(player.id, player);
    this.scene.add(model.scene);
    this.scene.add(playerWireframe);

    GameStore.update("wireframeMesh", playerWireframe);
    GameStore.update("mainPlayerId", player.id);
  }

  private setupUI(): void {
    window.addEventListener("focusin", () => handleActiveInput());
    window.addEventListener("focusout", () => GameStore.update("isInputFocused", false));

    // const bottomright = document.createElement(UI_BOTTOM_RIGHT_TAG_NAME);
    // document.body.append(bottomright);

    const chatbar = document.createElement(UI_CHAT_BAR_TAG_NAME);
    document.body.append(chatbar);

    // const contractspanerl = document.createElement(UI_CONTRACTS_PANEL_TAG_NAME);
    // document.body.append(contractspanerl);

    // const examinepopu = document.createElement(UI_EXAMINE_POPUP_TAG_NAME);
    // document.body.append(examinepopu);

    // const friendspanel = document.createElement(UI_FRIENDS_PANEL_TAG_NAME);
    // document.body.append(friendspanel);

    // const inventory = document.createElement(UI_INVENTORY_PANEL_TAG_NAME);
    // document.body.append(inventory);

    // const leftnav = document.createElement(UI_LEFT_NAV_TAG_NAME);
    // document.body.append(leftnav);

    // const rooms = document.createElement(UI_ROOMS_PANEL_TAG_NAME);
    // document.body.append(rooms);

    // const storepanel = document.createElement(UI_STORE_PANEL_TAG_NAME);
    // document.body.append(storepanel);

    const topmenu = document.createElement(UI_TOP_MENU_TAG_NAME);
    document.body.append(topmenu);
  }
}
