/**
 * Experience 3: sky birds (after Magritte's "La Grande Famille"). Each pigeon is a cut-out with blue sky and
 * cloud showing through it; the sky stays put while the bird moves across it. They circle over their part of
 * the floor, and when food lands there the nearest come down, stand on the floor to eat it, and go up again.
 */

import {blendClips, wakeClips, startClips} from "./FeedExtras"

const FLAP_CLIP = "Pigeon_Rig_v2|Pigeon_Flap"
const IDLE_CLIP = "Pigeon_Rig_v2|Pigeon_Idle"

type SkyBird = {
  holder: SceneObject
  pitchNode: SceneObject
  player: AnimationPlayer | null
  // the circle it flies
  r: number
  height: number
  ang: number
  speed: number
  bobPhase: number
  // on the floor
  gx: number
  gz: number
  down: number // 0 in the air ... 1 standing on the floor
  want: number
  stay: number
  facing: number
  heading: number
  lastX: number
  lastZ: number
  peckT: number
  eat: (() => void) | null
  // snatching a piece out of the air
  pos: vec3
  catchT: number
  catchDur: number
  backT: number
  from: vec3
  to: vec3
  snatch: (() => void) | null
  // flying in at the start: below 0 it is still waiting its turn, 1 it has joined its circle
  enter: number
}

export class SkyBirds {
  x = 0
  z = 0
  radius = 85
  private birds: SkyBird[] = []
  // food that landed while every bird was busy: taken as soon as one is free
  private pending: {x: number; z: number; eat: () => void}[] = []

  constructor(
    private parent: SceneObject,
    private prefab: ObjectPrefab,
    private material: Material,
    private scale: number
  ) {}

  inside(x: number, z: number): boolean {
    const dx = x - this.x
    const dz = z - this.z
    return dx * dx + dz * dz < this.radius * this.radius
  }

  /** Where they come from: high up and well beyond their part of the floor. */
  private farPoint(): vec3 {
    return new vec3(this.x + 650, 420, this.z - 250)
  }

  populate(n: number) {
    if (!this.prefab || !this.parent || this.birds.length > 0) {
      return
    }
    for (let i = 0; i < n; i++) {
      const holder = global.scene.createSceneObject("SkyBird_" + i)
      holder.setParent(this.parent)
      holder.layer = this.parent.layer
      const pitchNode = global.scene.createSceneObject("Pitch")
      pitchNode.setParent(holder)
      pitchNode.layer = this.parent.layer
      const inst = this.prefab.instantiate(pitchNode)
      inst.getTransform().setLocalPosition(vec3.zero())
      inst.getTransform().setLocalRotation(quat.quatIdentity())
      this.dress(inst)
      const size = this.scale * (0.9 + Math.random() * 0.3)
      pitchNode.getTransform().setLocalScale(new vec3(size, size, size))
      const player = inst.getComponent("Component.AnimationPlayer") as AnimationPlayer
      if (player) {
        try {
          wakeClips(player)
          blendClips(player, 1, 1)
          startClips(player)
          blendClips(player, 1, 1)
          const flap = player.getClip(FLAP_CLIP)
          if (flap) {
            player.playClipAt(FLAP_CLIP, Math.random() * flap.duration)
            flap.playbackSpeed = 0.8 + Math.random() * 0.3
          }
        } catch (e) {
          // plays as the prefab is set up
        }
      }
      const r = 38 + (i / Math.max(1, n - 1)) * 50
      const dir = i % 2 === 0 ? 1 : -1
      const b: SkyBird = {
        holder,
        pitchNode,
        player,
        r,
        height: 95 + Math.random() * 70,
        ang: Math.random() * Math.PI * 2,
        speed: (dir * (95 + Math.random() * 40)) / r,
        bobPhase: Math.random() * 6,
        gx: 0,
        gz: 0,
        down: 0,
        want: 0,
        stay: 0,
        facing: 0,
        heading: 0,
        lastX: 0,
        lastZ: 0,
        peckT: 0,
        eat: null,
        pos: vec3.zero(),
        catchT: -1,
        catchDur: 0.3,
        backT: -1,
        from: vec3.zero(),
        to: vec3.zero(),
        snatch: null,
        enter: -i * 0.35
      }
      const p = this.farPoint()
      b.lastX = p.x
      b.lastZ = p.z
      b.pos = p
      holder.getTransform().setLocalPosition(p)
      this.birds.push(b)
    }
  }

  private dress(o: SceneObject) {
    o.layer = this.parent.layer
    const rmv = o.getComponent("Component.RenderMeshVisual") as RenderMeshVisual
    if (rmv && this.material) {
      rmv.mainMaterial = this.material
    }
    // The growth script would write an "Age" value this material does not have.
    for (const sc of o.getComponents("Component.ScriptComponent")) {
      sc.enabled = false
    }
    for (let i = 0; i < o.getChildrenCount(); i++) {
      this.dress(o.getChild(i))
    }
  }

  /** Food has come to rest at (x, z): the nearest birds in the air come down to it. */
  onFood(x: number, z: number, eat: () => void) {
    const free = this.birds.filter((b) => this.isFree(b))
    free.sort((a, b) => this.dist2(a, x, z) - this.dist2(b, x, z))
    const n = Math.min(free.length, 2 + (Math.random() < 0.4 ? 1 : 0))
    if (n === 0) {
      // Every bird is busy: it waits for the first one free.
      this.pending.push({x, z, eat})
      return
    }
    const base = Math.random() * Math.PI * 2
    for (let i = 0; i < n; i++) {
      const b = free[i]
      // They stand round the food, beaks towards it.
      const a = base + (i / n) * Math.PI * 2
      b.gx = x + Math.cos(a) * 11
      b.gz = z + Math.sin(a) * 11
      b.facing = Math.atan2(x - b.gx, z - b.gz)
      b.want = 1
      b.stay = 4 + i * 0.8 + Math.random() * 1.5
      b.peckT = -i * 0.25
      b.eat = i === 0 ? eat : null
    }
  }

  private isFree(b: SkyBird): boolean {
    return b.enter >= 1 && b.want === 0 && b.down < 0.05 && b.catchT < 0 && b.backT < 0
  }

  /**
   * A piece of food is falling through the birds' air at `pos` with velocity `vel`: the nearest free bird
   * darts to where it is about to be and takes it. Returns false if no bird can get there.
   */
  tryCatch(pos: vec3, vel: vec3, gravity: number, taken: () => void): boolean {
    if (!this.inside(pos.x, pos.z) || pos.y < 45) {
      return false
    }
    // Meet it a moment ahead, but well before it reaches the floor.
    let T = 0.38
    for (let i = 0; i < 4; i++) {
      const y = pos.y + vel.y * T - 0.5 * gravity * T * T
      if (y >= 28) {
        break
      }
      T *= 0.7
    }
    if (T < 0.14) {
      return false
    }
    const at = new vec3(pos.x + vel.x * T, pos.y + vel.y * T - 0.5 * gravity * T * T, pos.z + vel.z * T)
    let best: SkyBird | null = null
    let bestD = 190
    for (const b of this.birds) {
      if (this.isFree(b)) {
        const d = b.pos.distance(at)
        if (d < bestD) {
          bestD = d
          best = b
        }
      }
    }
    if (!best) {
      return false
    }
    best.catchT = 0
    best.catchDur = T
    best.from = best.pos
    // The beak, not the feet, meets the food.
    best.to = new vec3(at.x, at.y - 4, at.z)
    best.snatch = taken
    return true
  }

  private dist2(b: SkyBird, x: number, z: number): number {
    const p = this.airPoint(b)
    return (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z)
  }

  private airPoint(b: SkyBird): vec3 {
    return new vec3(
      this.x + Math.cos(b.ang) * b.r,
      b.height + 9 * Math.sin(b.bobPhase),
      this.z + Math.sin(b.ang) * b.r
    )
  }

  private smooth(x: number): number {
    const t = Math.max(0, Math.min(1, x))
    return t * t * (3 - 2 * t)
  }

  private turn(from: number, to: number, maxStep: number): number {
    let d = to - from
    while (d > Math.PI) {
      d -= Math.PI * 2
    }
    while (d < -Math.PI) {
      d += Math.PI * 2
    }
    return from + Math.max(-maxStep, Math.min(maxStep, d))
  }

  update(dt: number) {
    if (this.pending.length > 0 && this.birds.some((b) => this.isFree(b))) {
      const p = this.pending.shift()
      this.onFood(p.x, p.z, p.eat)
    }
    if (dt <= 0) {
      return
    }
    for (const b of this.birds) {
      // The circle goes on turning underneath, so it rejoins it wherever that has got to.
      b.ang += b.speed * dt
      b.bobPhase += dt * 1.3
      b.down += (b.want > b.down ? dt / 1.7 : -dt / 1.4) * (b.want === b.down ? 0 : 1)
      b.down = Math.max(0, Math.min(1, b.down))
      const k = this.smooth(b.down)
      const air = this.airPoint(b)
      let x = air.x + (b.gx - air.x) * k
      let z = air.z + (b.gz - air.z) * k
      // Comes in on a curve: most of the height is lost early, the last of it gently.
      let y = air.y * (1 - this.smooth(b.down * 1.15)) + 0.3
      let dart = 0
      if (b.catchT >= 0) {
        // Out of its circle and straight at the falling piece.
        b.catchT += dt
        const u = Math.min(1, b.catchT / b.catchDur)
        const e = u * u * (3 - 2 * u)
        x = b.from.x + (b.to.x - b.from.x) * e
        y = b.from.y + (b.to.y - b.from.y) * e
        z = b.from.z + (b.to.z - b.from.z) * e
        dart = 1
        if (u >= 1) {
          if (b.snatch) {
            b.snatch()
            b.snatch = null
          }
          b.catchT = -1
          b.backT = 0
        }
      } else if (b.backT >= 0) {
        // Swings up and round to its circle again.
        b.backT += dt
        const u = Math.min(1, b.backT / 1.2)
        const e = u * u * (3 - 2 * u)
        x = b.to.x + (x - b.to.x) * e
        y = b.to.y + (y - b.to.y) * e + 14 * Math.sin(Math.PI * u)
        z = b.to.z + (z - b.to.z) * e
        dart = 1 - u
        if (u >= 1) {
          b.backT = -1
        }
      }
      if (b.enter < 1) {
        // Still on its way in from far off.
        b.enter = Math.min(1, b.enter + dt / 4.5)
        const e = this.smooth(b.enter)
        const far = this.farPoint()
        x = far.x + (x - far.x) * e
        y = far.y + (y - far.y) * e
        z = far.z + (z - far.z) * e
      }
      b.pos = new vec3(x, y, z)
      const standing = b.down >= 1

      if (standing) {
        b.heading = this.turn(b.heading, b.facing, 5 * dt)
        b.stay -= dt
        b.peckT += dt
        if (b.eat && b.peckT > 1.6) {
          b.eat()
          b.eat = null
        }
        if (b.stay <= 0) {
          b.want = 0
        }
      } else {
        const vx = x - b.lastX
        const vz = z - b.lastZ
        if (vx * vx + vz * vz > 1e-6) {
          b.heading = this.turn(b.heading, Math.atan2(vx, vz), 7 * dt)
        }
      }
      b.lastX = x
      b.lastZ = z

      const t = b.holder.getTransform()
      t.setLocalPosition(new vec3(x, y, z))
      t.setLocalRotation(quat.angleAxis(b.heading, vec3.up()))

      // In the air it banks into its circle; coming in to land it rears back; on the floor it pecks.
      const flying = 1 - this.smooth(b.down * 1.4)
      const bank = -0.38 * Math.sign(b.speed) * flying * (1 - dart)
      const flare = -0.5 * Math.sin(Math.PI * this.smooth((b.down - 0.55) / 0.45)) * (b.want === 1 ? 1 : 0.4)
      let peck = 0
      if (standing && b.peckT > 0) {
        const c = (b.peckT * 2.3) % 1
        peck = 0.75 * Math.sin(Math.PI * this.smooth(c / 0.45)) * (c < 0.45 ? 1 : 0)
      }
      b.pitchNode
        .getTransform()
        .setLocalRotation(quat.angleAxis(bank, vec3.forward()).multiply(quat.angleAxis(flare + peck, vec3.right())))

      if (b.player) {
        const ground = this.smooth((b.down - 0.9) / 0.1)
        const flap = b.player.getClip(FLAP_CLIP)
        if (flap) {
          // quicker wingbeats in the dash for the food
          flap.playbackSpeed = 0.9 + 0.9 * dart
        }
        const idle = b.player.getClip(IDLE_CLIP)
        if (flap) {
          flap.weight = 1 - ground
        }
        if (idle) {
          idle.weight = ground
          // It had no weight when the clips were started, so it is not running: start it as the bird lands.
          if (ground > 0.001 && !b.player.getClipIsPlaying(IDLE_CLIP)) {
            b.player.playClip(IDLE_CLIP)
          }
        }
      }
    }
  }
}
