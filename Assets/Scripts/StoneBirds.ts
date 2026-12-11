/**
 * Experience 5: stone birds (after Magritte's petrified still lifes). Food in the ring brings one pigeon down
 * out of the sky. It eats, and turns to stone where it stands. The statues gather; after a while each one
 * shudders, the stone lets go, and the bird inside flies off.
 */

import {blendClips, wakeClips, startClips} from "./FeedExtras"

const MAX_STATUES = 6
const STONE_TIME = 14

type Skin = {visual: RenderMeshVisual; own: Material}

type StoneBird = {
  holder: SceneObject
  pitchNode: SceneObject
  player: AnimationPlayer | null
  skins: Skin[]
  state: "in" | "eat" | "stone" | "crack" | "out" | "statue"
  t: number
  from: vec3
  spot: vec3
  facing: number
  eat: (() => void) | null
  peckAt: number
  playing: boolean
  // where it flies off to once the stone lets go
  away: vec3
}

export class StoneBirds {
  x = 0
  z = 0
  radius = 70
  private birds: StoneBird[] = []
  private made = 0

  constructor(
    private parent: SceneObject,
    private prefab: ObjectPrefab,
    private stone: Material,
    private scale: number
  ) {}

  inside(x: number, z: number): boolean {
    const dx = x - this.x
    const dz = z - this.z
    return dx * dx + dz * dz < this.radius * this.radius
  }

  // which way the statue on the plinth looks
  heading = 0
  // how high the top of the plinth is; the plinth itself is built by whoever owns the floor
  plinthTop = 0
  private statue = false

  /** The one that is always here: a stone pigeon on the plinth in the middle. */
  populate() {
    if (this.statue || !this.prefab || !this.parent) {
      return
    }
    this.statue = true
    const b = this.spawn(new vec3(this.x, this.plinthTop, this.z), new vec3(this.x, this.plinthTop, this.z), 1.8)
    b.state = "statue"
    b.facing = this.heading
    b.eat = null
    this.setClips(b, 0, 0)
    this.petrify(b, true)
    b.holder.getTransform().setLocalPosition(b.spot)
    b.holder.getTransform().setLocalRotation(quat.angleAxis(b.facing, vec3.up()))
    b.pitchNode.getTransform().setLocalRotation(quat.quatIdentity())
  }

  private farPoint(k: number): vec3 {
    const a = k * 2.4
    return new vec3(this.x + Math.cos(a) * 520, 380, this.z + Math.sin(a) * 520)
  }

  /** Food has come to rest at (x, z): one bird comes down to it. */
  onFood(x: number, z: number, eat: () => void) {
    if (!this.prefab || !this.parent) {
      eat()
      return
    }
    // Not inside the plinth: food that lies against it is eaten from just clear of it.
    let cx = x - this.x
    let cz = z - this.z
    const cl = Math.sqrt(cx * cx + cz * cz)
    if (cl < 30) {
      const k = cl < 0.01 ? 0 : 30 / cl
      cx = cl < 0.01 ? 30 : cx * k
      cz = cz * k
    }
    const fx = this.x + cx
    const fz = this.z + cz
    const from = this.farPoint(this.made)
    // It stands a little short of the food, on the side away from the plinth, beak towards it.
    const dl = Math.sqrt(cx * cx + cz * cz) || 1
    const spot = new vec3(fx + (cx / dl) * 10, 0.3, fz + (cz / dl) * 10)
    const b = this.spawn(from, spot, 0.95 + Math.random() * 0.2)
    b.facing = Math.atan2(fx - spot.x, fz - spot.z)
    b.eat = eat
    this.setClips(b, 1, 1)
    b.holder.getTransform().setLocalPosition(from)
    b.holder.getTransform().setLocalRotation(quat.angleAxis(b.facing, vec3.up()))
    // Too many statues: the oldest is the next to wake.
    const statues = this.birds.filter((s) => s.state === "stone")
    if (statues.length >= MAX_STATUES) {
      statues[0].t = STONE_TIME
    }
  }

  private spawn(from: vec3, spot: vec3, grow: number): StoneBird {
    const holder = global.scene.createSceneObject("StoneBird_" + this.made)
    holder.setParent(this.parent)
    holder.layer = this.parent.layer
    const pitchNode = global.scene.createSceneObject("Pitch")
    pitchNode.setParent(holder)
    pitchNode.layer = this.parent.layer
    const inst = this.prefab.instantiate(pitchNode)
    inst.getTransform().setLocalPosition(vec3.zero())
    inst.getTransform().setLocalRotation(quat.quatIdentity())
    const skins: Skin[] = []
    this.dress(inst, skins)
    const size = this.scale * grow
    pitchNode.getTransform().setLocalScale(new vec3(size, size, size))
    const player = inst.getComponent("Component.AnimationPlayer") as AnimationPlayer
    const b: StoneBird = {
      holder,
      pitchNode,
      player,
      skins,
      state: "in",
      t: 0,
      from,
      spot,
      facing: 0,
      eat: null,
      peckAt: 0,
      playing: false,
      away: from
    }
    this.made++
    this.birds.push(b)
    return b
  }

  private dress(o: SceneObject, skins: Skin[]) {
    o.layer = this.parent.layer
    for (const sc of o.getComponents("Component.ScriptComponent")) {
      // Full grown first (this may give the bird its own material), then the growth script is done with:
      // it would write an "Age" value the stone does not have.
      try {
        if (typeof (sc as any).setGrowth === "function") {
          ;(sc as any).setGrowth(1)
        }
      } catch (e) {
        // stays as the prefab is set up
      }
      sc.enabled = false
    }
    for (let i = 0; i < o.getChildrenCount(); i++) {
      this.dress(o.getChild(i), skins)
    }
    const rmv = o.getComponent("Component.RenderMeshVisual") as RenderMeshVisual
    if (rmv && rmv.mainMaterial) {
      skins.push({visual: rmv, own: rmv.mainMaterial})
    }
  }

  /** flap: 1 flying ... 0 standing. speed: how fast the clips run (0 holds the pose). */
  private setClips(b: StoneBird, flap: number, speed: number) {
    if (!b.player) {
      return
    }
    try {
      // Started once; after that only the blend between flying and standing changes.
      if (!b.playing) {
        wakeClips(b.player)
        blendClips(b.player, flap, speed)
        startClips(b.player)
        b.playing = true
      }
      blendClips(b.player, flap, speed)
    } catch (e) {
      // plays as the prefab is set up
    }
  }

  private petrify(b: StoneBird, on: boolean) {
    for (const s of b.skins) {
      s.visual.mainMaterial = on && this.stone ? this.stone : s.own
    }
  }

  private smooth(x: number): number {
    const t = Math.max(0, Math.min(1, x))
    return t * t * (3 - 2 * t)
  }

  update(dt: number) {
    if (dt <= 0) {
      return
    }
    for (let i = this.birds.length - 1; i >= 0; i--) {
      const b = this.birds[i]
      if (b.state === "statue") {
        continue
      }
      b.t += dt
      const ht = b.holder.getTransform()
      let pitch = 0
      if (b.state === "in") {
        const u = Math.min(1, b.t / 2.6)
        const e = this.smooth(u)
        // Most of the height goes early; it comes in low and level at the end.
        const y = b.from.y * (1 - this.smooth(u * 1.2)) + b.spot.y
        ht.setLocalPosition(new vec3(b.from.x + (b.spot.x - b.from.x) * e, y, b.from.z + (b.spot.z - b.from.z) * e))
        pitch = -0.5 * Math.sin(Math.PI * this.smooth((u - 0.6) / 0.4))
        if (u >= 1) {
          b.state = "eat"
          b.t = 0
          this.setClips(b, 0, 1)
        }
      } else if (b.state === "eat") {
        const c = (b.t * 2.2) % 1
        pitch = c < 0.45 ? 0.75 * Math.sin(Math.PI * this.smooth(c / 0.45)) : 0
        if (b.eat && b.t > 1.3) {
          b.eat()
          b.eat = null
        }
        // It stops with its head half raised from the last peck, and the stone takes it.
        if (b.t > 1.3 && c > 0.3 && c < 0.4) {
          b.peckAt = pitch
          b.state = "stone"
          b.t = 0
          this.setClips(b, 0, 0)
          this.petrify(b, true)
        }
      } else if (b.state === "stone") {
        pitch = b.peckAt
        if (b.t > STONE_TIME) {
          b.state = "crack"
          b.t = 0
        }
      } else if (b.state === "crack") {
        // A shudder that grows, then the stone lets go.
        const k = Math.min(1, b.t / 0.9)
        pitch = b.peckAt
        ht.setLocalPosition(
          new vec3(b.spot.x + Math.sin(b.t * 71) * 0.7 * k, b.spot.y, b.spot.z + Math.cos(b.t * 83) * 0.7 * k)
        )
        if (k >= 1) {
          b.state = "out"
          b.t = 0
          b.away = this.farPoint(this.made + 3)
          this.made++
          this.petrify(b, false)
          this.setClips(b, 1, 1.4)
        }
      } else {
        const u = Math.min(1, b.t / 2.4)
        const e = u * u
        const far = b.away
        ht.setLocalPosition(
          new vec3(b.spot.x + (far.x - b.spot.x) * e, b.spot.y + far.y * this.smooth(u), b.spot.z + (far.z - b.spot.z) * e)
        )
        ht.setLocalRotation(quat.angleAxis(Math.atan2(far.x - b.spot.x, far.z - b.spot.z), vec3.up()))
        pitch = -0.35 * (1 - u)
        if (u >= 1) {
          b.holder.destroy()
          this.birds.splice(i, 1)
          continue
        }
      }
      b.pitchNode.getTransform().setLocalRotation(quat.angleAxis(pitch, vec3.right()))
    }
  }
}
