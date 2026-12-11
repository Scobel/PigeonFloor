/**
 * Experience 4: raining pigeons (after Magritte's "Golconda"). Pigeons hang perfectly still in the air in a
 * staggered grid, all facing the same way. Food on the floor beneath them brings the nearest ones over and
 * straight down, without a wingbeat; when it is eaten they go straight back up to their places.
 */

import {blendClips, wakeClips, startClips} from "./FeedExtras"

const IDLE_CLIP = "Pigeon_Rig_v2|Pigeon_Idle"

type Hanging = {
  holder: SceneObject
  pitchNode: SceneObject
  size: number
  home: vec3
  pos: vec3
  // where it is going, in order; empty when it is at home
  path: vec3[]
  delay: number
  row: number
  col: number
  // the lowest of its column: the one that goes down for food
  low: boolean
  fast: boolean
  // which place in the lattice is its own at the moment
  slot: number
  pecks: boolean
  wait: number
  peckT: number
  eat: (() => void) | null
  shown: number
}

export class Golconda {
  x = 0
  z = 0
  radius = 75
  /** The way every bird faces (radians about the up axis). */
  heading = 0
  private birds: Hanging[] = []
  // food that landed while the birds were still on their way: taken as soon as they are in place
  // every place in the lattice, sheet by sheet; the birds move round them
  private slots: {pos: vec3; low: boolean; sheet: number}[] = []
  private pending: {x: number; z: number; eat: () => void}[] = []

  constructor(
    private parent: SceneObject,
    private prefab: ObjectPrefab,
    private scale: number
  ) {}

  inside(x: number, z: number): boolean {
    const dx = x - this.x
    const dz = z - this.z
    return dx * dx + dz * dz < this.radius * this.radius
  }

  populate() {
    if (!this.prefab || !this.parent || this.birds.length > 0) {
      return
    }
    // The lattice of the painting: three flat sheets of figures facing the same way, one behind another.
    // Each sheet is a diamond grid (every other row set half a place across), and each sheet further back is
    // smaller and set into the gaps of the one in front.
    const fx = Math.sin(this.heading)
    const fz = Math.cos(this.heading)
    const rx = fz
    const rz = -fx
    const STEP = 46
    const sheets = [
      {depth: 36, size: 1, y0: 58, wideFirst: true},
      {depth: 0, size: 0.78, y0: 81, wideFirst: false},
      {depth: -36, size: 0.6, y0: 58, wideFirst: true}
    ]
    let n = 0
    for (let si = 0; si < sheets.length; si++) {
      const s = sheets[si]
      for (let row = 0; row < 3; row++) {
        const wide = (row % 2 === 0) === s.wideFirst
        const xs = wide ? [-STEP, 0, STEP] : [-STEP / 2, STEP / 2]
        for (const off of xs) {
          const home = new vec3(this.x + rx * off + fx * s.depth, s.y0 + row * STEP, this.z + rz * off + fz * s.depth)
          // The two lowest rows have nothing beneath them: those are the ones that can drop for food.
          this.make(home, this.scale * s.size, 0.45 * (2 - row) + 0.5 * si + 0.08 * (n % 3), n, row < 2)
          this.slots.push({pos: home, low: row < 2, sheet: si})
          this.birds[this.birds.length - 1].slot = this.slots.length - 1
          n++
        }
      }
    }
  }

  private make(home: vec3, size: number, delay: number, col: number, low: boolean) {
    const holder = global.scene.createSceneObject("HangingBird_" + this.birds.length)
    holder.setParent(this.parent)
    holder.layer = this.parent.layer
    const pitchNode = global.scene.createSceneObject("Pitch")
    pitchNode.setParent(holder)
    pitchNode.layer = this.parent.layer
    const inst = this.prefab.instantiate(pitchNode)
    inst.getTransform().setLocalPosition(vec3.zero())
    inst.getTransform().setLocalRotation(quat.quatIdentity())
    this.setLayer(inst)
    // Standing pose, and not a feather moving.
    const player = inst.getComponent("Component.AnimationPlayer") as AnimationPlayer
    if (player) {
      try {
        wakeClips(player)
        blendClips(player, 0, 0)
        startClips(player)
        blendClips(player, 0, 0)
        const idle = player.getClip(IDLE_CLIP)
        if (idle) {
          player.playClipAt(IDLE_CLIP, 0)
          idle.playbackSpeed = 0
        }
      } catch (e) {
        // stays as the prefab is set up
      }
    }
    // They are let down out of the sky into their places, lowest row first.
    const start = new vec3(home.x, home.y + 520, home.z)
    holder.getTransform().setLocalPosition(start)
    holder.getTransform().setLocalRotation(quat.angleAxis(this.heading, vec3.up()))
    pitchNode.getTransform().setLocalScale(new vec3(size, size, size))
    this.birds.push({holder, pitchNode, size, home, pos: start, path: [home], delay, col, low, fast: false, slot: 0, row: 0, pecks: false, wait: 0, peckT: 0, eat: null, shown: 1})
  }

  private setLayer(o: SceneObject) {
    o.layer = this.parent.layer
    for (let i = 0; i < o.getChildrenCount(); i++) {
      this.setLayer(o.getChild(i))
    }
  }

  /**
   * Food has come to rest at (x, z): the bird it lies under drops straight down onto it, eats, and shoots back
   * up to its place. Nothing else moves.
   */
  onFood(x: number, z: number, eat: () => void) {
    const free = this.birds.filter((b) => b.low && b.path.length === 0)
    if (free.length === 0) {
      this.pending.push({x, z, eat})
      return
    }
    const d2 = (b: Hanging) => (b.home.x - x) * (b.home.x - x) + (b.home.z - z) * (b.home.z - z)
    free.sort((a, b) => d2(a) - d2(b))
    const b = free[0]
    const fx = Math.sin(this.heading)
    const fz = Math.cos(this.heading)
    // Beak over the food: it stands a little behind it.
    // If every bird is in its place, the whole lattice moves with it: each bird goes on to the next place in
    // its own sheet, all at once, so the pattern is the same afterwards with every bird somewhere new.
    if (this.birds.every((o) => o.path.length === 0)) {
      for (let sheet = 0; sheet < 3; sheet++) {
        const ids: number[] = []
        for (let i = 0; i < this.slots.length; i++) {
          if (this.slots[i].sheet === sheet) {
            ids.push(i)
          }
        }
        for (const o of this.birds) {
          const k = ids.indexOf(o.slot)
          if (k < 0) {
            continue
          }
          o.slot = ids[(k + 1) % ids.length]
          o.home = this.slots[o.slot].pos
          o.low = this.slots[o.slot].low
          if (o !== b) {
            o.path = [o.home]
            o.delay = 0.12
            o.wait = 0
            o.pecks = false
            o.fast = true
            o.eat = null
          }
        }
      }
    }
    b.path = [new vec3(x - fx * 9, 0.3, z - fz * 9), b.home]
    b.delay = 0.12
    b.wait = 1.5
    b.pecks = true
    b.peckT = 0
    b.fast = true
    b.eat = eat
  }

  private smooth(x: number): number {
    const t = Math.max(0, Math.min(1, x))
    return t * t * (3 - 2 * t)
  }

  /** `eye`: the viewer's head, in the same space as the birds, so none hangs in their face. */
  update(dt: number, eye: vec3 | null) {
    if (this.pending.length > 0 && this.birds.some((b) => b.low && b.path.length === 0)) {
      const p = this.pending.shift()
      this.onFood(p.x, p.z, p.eat)
    }
    for (const b of this.birds) {
      let peck = 0
      if (b.path.length > 0 && b.delay > 0) {
        b.delay -= dt
      } else if (b.path.length > 0) {
        const target = b.path[0]
        const to = target.sub(b.pos)
        const dist = to.length
        // Even, unhurried, and easing to a stop: moved, rather than flying.
        const speed = b.fast ? Math.min(b.path.length === 2 ? 520 : 160, 30 + dist * 7) : Math.min(Math.abs(to.y) > 1 ? 120 : 60, 6 + dist * 3.2)
        if (dist <= speed * dt || dist < 0.05) {
          b.pos = target
          const standing = b.path.length === 2
          if (standing && b.wait > 0) {
            b.wait -= dt
            b.peckT += dt
            if (b.pecks && b.peckT > 0 && b.wait > 0.6) {
              const c = (b.peckT * 1.6) % 1
              peck = c < 0.5 ? 0.8 * Math.sin(Math.PI * this.smooth(c / 0.5)) : 0
            }
            if (b.eat && b.peckT > 0.7) {
              b.eat()
              b.eat = null
            }
          } else {
            b.path.shift()
            if (b.path.length === 0) {
              b.fast = false
            }
          }
        } else {
          b.pos = b.pos.add(to.uniformScale((speed * dt) / dist))
        }
      }
      // Any that would hang within arm's length of the viewer's head shrinks out of the way.
      let want = 1
      if (eye) {
        want = this.smooth((b.pos.add(new vec3(0, 8, 0)).distance(eye) - 35) / 30)
      }
      b.shown += (want - b.shown) * Math.min(1, dt * 6)
      const s = b.size * Math.max(0.001, b.shown)
      const t = b.holder.getTransform()
      t.setLocalPosition(b.pos)
      const pt = b.pitchNode.getTransform()
      pt.setLocalScale(new vec3(s, s, s))
      pt.setLocalRotation(quat.angleAxis(peck, vec3.right()))
    }
  }
}
