import * as THREE from "three/webgpu";
import {
  COMBAT_DAMAGE_NUMBER_LIFETIME,
  COMBAT_DAMAGE_NUMBER_RISE,
  COMBAT_HEALTH_BAR_CHIP_DELAY,
  COMBAT_HEALTH_BAR_CHIP_SPEED,
  COMBAT_HEALTH_BAR_OFFSET,
  COMBAT_HEALTH_BAR_TICK,
} from "@config/combat";
import { CombatSettings } from "@stores/combat-store";

export type HealthTarget = {
  dead: boolean;
  friendly?: boolean;
  health: number;
  label?: string;
  maxHealth: number;
  getBarAnchor(target: THREE.Vector3, offset: number): THREE.Vector3;
};

type Bar = { chip: number; chipDelay: number; chipElement: HTMLDivElement; element: HTMLDivElement; fillElement: HTMLDivElement; labelElement: HTMLDivElement };

type FloatingNumber = { age: number; drift: number; element: HTMLSpanElement; position: THREE.Vector3 };

const STYLE = `.combat-overlay{position:fixed;inset:0;z-index:30;overflow:hidden;pointer-events:none;font-family:var(--font-mono,monospace)}.combat-bar{position:absolute;left:0;top:0;height:9px;padding:1px;background:#0b0d12;border:1px solid #000;box-shadow:0 1px 4px #0009;will-change:transform}.combat-bar-track{position:relative;width:100%;height:100%;overflow:hidden;background:#2a0e12}.combat-bar-chip,.combat-bar-fill,.combat-bar-ticks{position:absolute;inset:0;transform-origin:left center}.combat-bar-chip{background:#f4e6c8}.combat-bar-fill{background:linear-gradient(#ff6a5c,#d6262f 55%,#9c1520)}.combat-bar-ticks{background-image:repeating-linear-gradient(to right,transparent 0 calc(var(--tick) - 1px),#000a calc(var(--tick) - 1px) var(--tick))}.combat-bar.friendly .combat-bar-fill{background:linear-gradient(#8dffb0,#2fc466 55%,#1b8443)}.combat-bar-label{position:absolute;left:50%;bottom:100%;margin-bottom:2px;color:#fff;font-size:10px;text-shadow:0 0 2px #000,1px 1px 0 #000;transform:translateX(-50%);white-space:nowrap}.combat-number{position:absolute;left:0;top:0;color:#fff;font-size:15px;font-weight:800;letter-spacing:.02em;text-shadow:0 0 2px #000,1px 1px 0 #000,-1px -1px 0 #000,1px -1px 0 #000,-1px 1px 0 #000;white-space:nowrap;will-change:transform,opacity}.combat-number.crit{color:#ffd24a;font-size:21px}.combat-number.hurt{color:#ff5a4d;font-size:18px}.combat-number.dodge{color:#9fe8ff;font-size:13px}.combat-number.alert{color:#ff5a4d;font-size:30px}.combat-number.search{color:#ffd24a;font-size:26px}`;

export class CombatOverlay {
  private bars = new Map<HealthTarget, Bar>();
  private element: HTMLDivElement;
  private numbers: FloatingNumber[] = [];
  private point = new THREE.Vector3();

  constructor() {
    const style = document.createElement("style");
    style.textContent = STYLE;
    this.element = document.createElement("div");
    this.element.className = "combat-overlay";
    this.element.append(style);
    document.body.append(this.element);
  }

  public spawnNumber(position: THREE.Vector3, amount: number, crit: boolean): void {
    this.spawnText(position, crit ? `${amount}!` : String(amount), crit ? "crit" : "");
  }

  public spawnText(position: THREE.Vector3, text: string, variant: string): void {
    const element = document.createElement("span");
    element.className = `combat-number ${variant}`.trim();
    element.textContent = text;
    this.element.append(element);
    this.numbers.push({ age: 0, drift: (Math.random() - 0.5) * 36, element, position: position.clone() });
  }

  public update(delta: number, camera: THREE.Camera, targets: HealthTarget[], settings: CombatSettings): void {
    camera.updateMatrixWorld();

    for (const [target, bar] of this.bars) {
      if (targets.includes(target)) continue;
      bar.element.remove();
      this.bars.delete(target);
    }

    for (const target of targets) this.updateBar(delta, camera, target, settings);

    this.numbers = this.numbers.filter((number) => this.updateNumber(delta, camera, number));
  }

  public dispose(): void {
    this.element.remove();
    this.bars.clear();
    this.numbers = [];
  }

  private updateBar(delta: number, camera: THREE.Camera, target: HealthTarget, settings: CombatSettings): void {
    const bar = this.bars.get(target) ?? this.createBar(target);
    const ratio = THREE.MathUtils.clamp(target.health / Math.max(target.maxHealth, 1), 0, 1);
    const screen = this.project(target.getBarAnchor(this.point, COMBAT_HEALTH_BAR_OFFSET), camera);
    const visible = settings.healthBars && !target.dead && screen !== null;

    bar.element.style.display = visible ? "block" : "none";

    if (ratio >= bar.chip) {
      bar.chip = ratio;
      bar.chipDelay = COMBAT_HEALTH_BAR_CHIP_DELAY;
    } else if (bar.chipDelay > 0) {
      bar.chipDelay -= delta;
    } else {
      bar.chip = Math.max(bar.chip - COMBAT_HEALTH_BAR_CHIP_SPEED * delta, ratio);
    }

    if (!visible || !screen) return;

    const width = settings.healthBarWidth;
    bar.element.style.width = `${width}px`;
    bar.element.style.setProperty("--tick", `${(width * COMBAT_HEALTH_BAR_TICK) / Math.max(target.maxHealth, 1)}px`);
    bar.element.style.transform = `translate(${screen.x - width / 2}px, ${screen.y}px)`;
    if (bar.labelElement.textContent !== (target.label ?? "")) bar.labelElement.textContent = target.label ?? "";
    bar.fillElement.style.transform = `scaleX(${ratio})`;
    bar.chipElement.style.transform = `scaleX(${bar.chip})`;
  }

  private updateNumber(delta: number, camera: THREE.Camera, number: FloatingNumber): boolean {
    number.age += delta;
    const life = number.age / COMBAT_DAMAGE_NUMBER_LIFETIME;
    const screen = this.project(this.point.copy(number.position), camera);

    if (life >= 1 || !screen) {
      number.element.remove();
      return false;
    }

    const rise = 1 - Math.pow(1 - life, 3);
    const pop = life < 0.12 ? 1 + (1 - life / 0.12) * 0.6 : 1;
    number.element.style.opacity = String(Math.min(1, (1 - life) * 3));
    number.element.style.transform = `translate(${screen.x + number.drift * rise}px, ${screen.y - COMBAT_DAMAGE_NUMBER_RISE * rise}px) translate(-50%, -50%) scale(${pop})`;
    return true;
  }

  private createBar(target: HealthTarget): Bar {
    const element = document.createElement("div");
    const track = document.createElement("div");
    const chipElement = document.createElement("div");
    const fillElement = document.createElement("div");
    const ticks = document.createElement("div");
    const labelElement = document.createElement("div");

    element.className = target.friendly ? "combat-bar friendly" : "combat-bar";
    labelElement.className = "combat-bar-label";
    track.className = "combat-bar-track";
    chipElement.className = "combat-bar-chip";
    fillElement.className = "combat-bar-fill";
    ticks.className = "combat-bar-ticks";
    track.append(chipElement, fillElement, ticks);
    element.append(track, labelElement);
    this.element.append(element);

    const bar = { chip: 1, chipDelay: 0, chipElement, element, fillElement, labelElement };
    this.bars.set(target, bar);
    return bar;
  }

  private project(point: THREE.Vector3, camera: THREE.Camera): { x: number; y: number } | null {
    point.project(camera);
    if (point.z > 1 || point.z < -1) return null;
    return { x: (point.x * 0.5 + 0.5) * window.innerWidth, y: (-point.y * 0.5 + 0.5) * window.innerHeight };
  }
}
