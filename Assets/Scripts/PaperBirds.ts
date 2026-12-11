/**
 * Experience 2: paper birds. The pigeon is pressed flat like a paper cut-out. Food thrown on the floor in this
 * area brings a few of them down from above, swinging from side to side the way a sheet of paper falls, to
 * settle on the food. They stay lying where they land; when there are too many, the oldest lifts away again.
 */

import {blendClips, wakeClips, startClips} from "./FeedExtras"

const FLAP_CLIP = "Pigeon_Rig_v2|Pigeon_Flap"
const THICKNESS = 0.03
const MAX_BIRDS = 10

type PaperBird = {
  holder: SceneObject
  flat: SceneObject
  state: "fall" | "rest" | "lift" | "float"
  // where it is headed, and the point it started above
  tx: number
  tz: number
  offX: number
  offZ: number
  startH: number
  h: number
  phase: number
  rate: number
  swayDir: number
  heading: number
  spin: number
  tilt: number
  size: number
  age: number
  layer: number
  eat: (() => void) | null
}

export class PaperBirds {
  x = 0
  z = 0
  radius = 85
  private birds: PaperBird[] = []
  private count = 0

  constructor(
    private parent: SceneObject,
    private prefab: ObjectPrefab,
    private material: Material,
    private scale: number
  ) {}

  /** A few hang in the air over the place from the start and never come down, so it can be told from afar. */
  hover(n: number) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.9
      const b = this.make(this.x + Math.cos(a) * 22, this.z + Math.sin(a) * 22)
      if (b) {
        b.state = "float"
        b.startH = 150 + i * 38
        b.h = b.startH
        b.offX = 0
        b.offZ = 0
        b.rate = 1.1 + 0.25 * i
        b.spin = (i % 2 === 0 ? 1 : -1) * 0.35
        this.place(b)
      }
    }
  }

  /** A few lie on the floor from the start, so the area is easy to find. */
  scatter(n: number) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.6
      const r = this.radius * (0.35 + 0.4 * Math.random())
      const b = this.make(this.x + Math.cos(a) * r, this.z + Math.sin(a) * r)
      if (b) {
        b.state = "rest"
        b.h = 0
        b.age = 10
        this.place(b)
      }
    }
  }

  inside(x: number, z: number): boolean {
    const dx = x - this.x
    const dz = z - this.z
    return dx * dx + dz * dz < this.radius * this.radius
  }

  /** Food has come to rest at (x, z): birds come down for it. `eat` is called once the first has covered it. */
  onFood(x: number, z: number, eat: () => void, count: number = 0) {
    const n = count > 0 ? count : 2 + (Math.random() < 0.5 ? 1 : 0)
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      // The first settles right on the food, the others close round it.
      const r = i === 0 ? 0 : 14 + Math.random() * 16
      const b = this.make(x + Math.cos(a) * r, z + Math.sin(a) * r)
      if (b) {
        b.startH = 230 + i * 70 + Math.random() * 50
        b.h = b.startH
        b.eat = i === 0 ? eat : null
      }
    }
    // Too many on the floor: the oldest are taken up again.
    let resting = this.birds.filter((b) => b.state === "rest" || b.state === "fall").length
    for (const b of this.birds) {
      if (resting <= MAX_BIRDS) {
        break
      }
      if (b.state === "rest") {
        b.state = "lift"
        b.age = 0
        resting--
      }
    }
  }

  private make(tx: number, tz: number): PaperBird | null {
    if (!this.prefab || !this.parent) {
      return null
    }
    const holder = global.scene.createSceneObject("PaperBird_" + this.count)
    holder.setParent(this.parent)
    holder.layer = this.parent.layer
    const flat = global.scene.createSceneObject("Flat")
    flat.setParent(holder)
    flat.layer = this.parent.layer
    const inst = this.prefab.instantiate(flat)
    inst.getTransform().setLocalPosition(vec3.zero())
    inst.getTransform().setLocalRotation(quat.quatIdentity())
    this.dress(inst)
    // Wings held out, and held still: a cut-out does not flap.
    const player = inst.getComponent("Component.AnimationPlayer") as AnimationPlayer
    if (player) {
      try {
        wakeClips(player)
        blendClips(player, 1, 0)
        startClips(player)
        blendClips(player, 1, 0)
        const flap = player.getClip(FLAP_CLIP)
        if (flap) {
          player.playClipAt(FLAP_CLIP, flap.duration * (0.4 + Math.random() * 0.2))
          flap.playbackSpeed = 0
        }
      } catch (e) {
        // stays in whatever pose the prefab starts in
      }
    }
    const size = this.scale * (0.85 + Math.random() * 0.35)
    flat.getTransform().setLocalScale(new vec3(size, size * THICKNESS, size))
    const a = Math.random() * Math.PI * 2
    const d = 30 + Math.random() * 50
    const b: PaperBird = {
      holder,
      flat,
      state: "fall",
      tx,
      tz,
      offX: Math.cos(a) * d,
      offZ: Math.sin(a) * d,
      startH: 260,
      h: 260,
      phase: Math.random() * Math.PI * 2,
      rate: 2.2 + Math.random() * 0.9,
      swayDir: Math.random() * Math.PI * 2,
      heading: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.9,
      tilt: 0,
      size,
      age: 0,
      layer: this.count % 40,
      eat: null
    }
    this.count++
    this.birds.push(b)
    this.place(b)
    return b
  }

  /** Every part of the bird takes the paper material. */
  private dress(o: SceneObject) {
    o.layer = this.parent.layer
    const rmv = o.getComponent("Component.RenderMeshVisual") as RenderMeshVisual
    if (rmv && this.material) {
      rmv.mainMaterial = this.material
    }
    // The growth script would write an "Age" value the paper material does not have.
    for (const sc of o.getComponents("Component.ScriptComponent")) {
      sc.enabled = false
    }
    for (let i = 0; i < o.getChildrenCount(); i++) {
      this.dress(o.getChild(i))
    }
  }

  private smooth(x: number): number {
    const t = Math.max(0, Math.min(1, x))
    return t * t * (3 - 2 * t)
  }

  private place(b: PaperBird) {
    // The swing dies away as it nears the floor, and it closes on the spot it is making for.
    const high = this.smooth(b.h / 110)
    const amp = 34 * high
    const far = this.smooth(b.h / b.startH)
    const s = Math.sin(b.phase)
    const sx = Math.cos(b.swayDir)
    const sz = Math.sin(b.swayDir)
    const x = b.tx + b.offX * far + sx * amp * s
    const z = b.tz + b.offZ * far + sz * amp * s
    // Lifted at the end of each swing, like the bottom of a pendulum turned over.
    const y = Math.max(0, b.h) + amp * 0.22 * s * s + 0.35 + b.layer * 0.04
    const t = b.holder.getTransform()
    t.setLocalPosition(new vec3(x, y, z))
    // It leans into the swing: the edge that leads is the edge that is down.
    const axis = new vec3(-sz, 0, sx)
    const lean = quat.angleAxis(-b.tilt, axis)
    t.setLocalRotation(lean.multiply(quat.angleAxis(b.heading, vec3.up())))
  }

  update(dt: number) {
    for (let i = this.birds.length - 1; i >= 0; i--) {
      const b = this.birds[i]
      b.age += dt
      if (b.state === "fall") {
        b.phase += b.rate * dt
        const c = Math.cos(b.phase)
        const high = this.smooth(b.h / 110)
        // Quick through the middle of a swing, almost hanging at each end.
        b.h -= (16 + 52 * c * c) * (0.45 + 0.55 * high) * dt
        b.heading += b.spin * high * dt
        b.tilt = 0.75 * Math.sin(b.phase) * high
        if (b.h <= 0) {
          b.h = 0
          b.state = "rest"
          b.age = 0
        }
      } else if (b.state === "float") {
        // Held up on nothing: the same swing as a falling sheet, going nowhere.
        b.phase += b.rate * dt
        b.h = b.startH + 9 * Math.sin(b.phase * 0.37)
        b.heading += b.spin * dt
        b.tilt = 0.6 * Math.sin(b.phase)
      } else if (b.state === "rest") {
        // One last rock as the air goes out from under it.
        b.tilt = b.age < 1.2 ? 0.1 * Math.exp(-4 * b.age) * Math.cos(11 * b.age) : 0
        if (b.eat && b.age > 0.9) {
          b.eat()
          b.eat = null
        }
      } else {
        // Taken up again: the same fall, run backwards, and it dwindles as it goes.
        b.phase += b.rate * dt
        b.h += (30 + 60 * b.age) * dt
        b.tilt = 0.75 * Math.sin(b.phase) * this.smooth(b.h / 110)
        const k = Math.max(0.001, 1 - b.age / 3.2)
        b.flat.getTransform().setLocalScale(new vec3(b.size * k, b.size * THICKNESS * k, b.size * k))
        if (b.age > 3.2) {
          b.holder.destroy()
          this.birds.splice(i, 1)
          continue
        }
      }
      this.place(b)
    }
  }
}
