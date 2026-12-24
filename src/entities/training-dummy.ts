import * as THREE from "three/webgpu";
import { CombatBody } from "@entities/combat-body";
import type { BodyShape } from "@root/types/combat";
import { CombatSettings } from "@stores/combat-store";

const toShape = (settings: CombatSettings): BodyShape => ({
  health: settings.dummyHealth,
  radius: settings.dummyRadius,
  scale: settings.dummyScale,
});

export class TrainingDummy extends CombatBody {
  private respawnTimer = 0;

  constructor(model: THREE.Object3D, baseHeight: number, baseScale: number, settings: CombatSettings) {
    super(model, baseHeight, baseScale, toShape(settings));
    this.root.name = "training-dummy";
  }

  public face(target: THREE.Vector3): void {
    this.model.rotation.y = Math.atan2(target.x - this.root.position.x, target.z - this.root.position.z);
  }

  public configure(settings: CombatSettings): void {
    this.applyShape(toShape(settings), settings);
  }

  public revive(): void {
    super.revive();
    this.respawnTimer = 0;
  }

  public update(delta: number, settings: CombatSettings): void {
    this.updateBody(delta);

    if (this.dead) {
      this.respawnTimer += delta;
      if (this.respawnTimer >= settings.dummyRespawn) this.revive();
    } else if (this.sinceHit >= settings.dummyRegenDelay && this.health < this.maxHealth) {
      this.health = Math.min(this.health + this.maxHealth * settings.dummyRegenRate * delta, this.maxHealth);
    }
  }
}
