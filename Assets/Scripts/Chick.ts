/**
 * The chick (after Magritte's changes of scale: the apple that fills the room). One tiny chick lives in the
 * ring. Every piece of food it eats makes it bigger, until the one bird fills the whole place. The piece after
 * that is one too many: it lifts off and is gone, and a new chick walks in.
 */

import {startClips} from "./FeedExtras"

const FLAP = "Pigeon_Rig_v2|Pigeon_Flap"
const IDLE = "Pigeon_Rig_v2|Pigeon_Idle"
const WALK = "Pigeon_Rig_v2|Pigeon_Walk"
const HOP = "Pigeon_Rig_v2|Pigeon_Hop"
const CLIPS = [FLAP, IDLE, WALK, HOP]

// Size after each piece (times the ordinary pigeon), and how grown-up it looks (0 chick ... 1 adult).
const SIZE = [1, 1.45, 2.1, 3.0, 4.2, 5.7, 7.6]
const AGE = [0, 0.22, 0.45, 0.7, 0.9, 1, 1]
// Half the width of an ordinary pigeon's body on the floor, cm
const BODY = 9
const BLEND = 0.18

type Food = {x: number; z: number; eat: () => void}

type Bird = {
  holder: SceneObject
  pitchNode: SceneObject
  player: AnimationPlayer | null
  growers: any[]
  pos: vec3
  facing: number
  stage: number
  size: number
  age: number
  growFrom: number
  ageFrom: number
  growT: number
  state: "enter" | "idle" | "walk" | "eat" | "leave"
  t: number
  target: vec3
  food: Food | null
  clip: string
  clipSpeed: number
  weights: {[k: string]: number}
  started: boolean
  hopAt: number
}

export class GrowingChick {
  x = 0
  z = 0
  radius = 70
  /** Which way is "in": the chick walks in from the far side, towards the feeder. */
  heading = 0
  private bird: Bird | null = null
  private foods: Food[] = []
  private made = 0
  private wait = -1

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
    if (this.bird || !this.prefab || !this.parent) {
      return
    }
    this.spawn()
  }

  onFood(x: number, z: number, eat: () => void) {
    if (!this.prefab || !this.parent) {
      eat()
      return
    }
    this.foods.push({x, z, eat})
  }

  private smooth(x: number): number {
    const t = Math.max(0, Math.min(1, x))
    return t * t * (3 - 2 * t)
  }

  /** Out past the end and back: the way something swells. */
  private swell(x: number): number {
    const t = Math.max(0, Math.min(1, x))
    const c = 1.9
    return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2)
  }

  private spawn() {
    const holder = global.scene.createSceneObject("Chick_" + this.made)
    this.made++
    holder.setParent(this.parent)
    holder.layer = this.parent.layer
    const pitchNode = global.scene.createSceneObject("Pitch")
    pitchNode.setParent(holder)
    pitchNode.layer = this.parent.layer
    const inst = this.prefab.instantiate(pitchNode)
    inst.getTransform().setLocalPosition(vec3.zero())
    inst.getTransform().setLocalRotation(quat.quatIdentity())
    const growers: any[] = []
    this.dress(inst, growers)
    const player = inst.getComponent("Component.AnimationPlayer") as AnimationPlayer
    // In from the edge of the ring on the side away from the feeder, to a little short of the middle.
    const back = this.heading + Math.PI
    const from = new vec3(this.x + Math.sin(back) * this.radius * 0.92, 0.3, this.z + Math.cos(back) * this.radius * 0.92)
    const b: Bird = {
      holder,
      pitchNode,
      player,
      growers,
      pos: from,
      facing: this.heading,
      stage: 0,
      size: SIZE[0],
      age: AGE[0],
      growFrom: SIZE[0],
      ageFrom: AGE[0],
      growT: 1,
      state: "enter",
      t: 0,
      target: new vec3(this.x + Math.sin(back) * 14, 0.3, this.z + Math.cos(back) * 14),
      food: null,
      clip: WALK,
      clipSpeed: 1.5,
      weights: {},
      started: false,
      hopAt: 3 + Math.random() * 3
    }
    this.bird = b
    this.applySize(b)
    this.place(b, 0)
    this.mix(b, 1)
  }

  private dress(o: SceneObject, growers: any[]) {
    o.layer = this.parent.layer
    for (const sc of o.getComponents("Component.ScriptComponent")) {
      if (typeof (sc as any).setGrowth === "function") {
        growers.push(sc)
      }
    }
    for (let i = 0; i < o.getChildrenCount(); i++) {
      this.dress(o.getChild(i), growers)
    }
  }

  /** How big it really is on the floor: the growth script makes a chick half the size of an adult. */
  private girth(b: Bird): number {
    return b.size * (0.5 + 0.5 * b.age)
  }

  private applySize(b: Bird) {
    const s = this.scale * b.size
    b.pitchNode.getTransform().setLocalScale(new vec3(s, s, s))
    for (const g of b.growers) {
      try {
        g.setGrowth(b.age)
      } catch (e) {
        // stays as it is
      }
    }
  }

  private place(b: Bird, pitch: number) {
    const t = b.holder.getTransform()
    t.setLocalPosition(b.pos)
    t.setLocalRotation(quat.angleAxis(b.facing, vec3.up()))
    b.pitchNode.getTransform().setLocalRotation(quat.angleAxis(pitch, vec3.right()))
  }

  /** Moves the clips' weights towards the one that is wanted, so no change of pose is a jump. */
  private mix(b: Bird, dt: number) {
    if (!b.player) {
      return
    }
    try {
      if (!b.started) {
        for (const name of CLIPS) {
          const clip = b.player.getClip(name)
          if (clip) {
            clip.disabled = false
            clip.weight = name === b.clip ? 1 : 0
          }
          b.weights[name] = name === b.clip ? 1 : 0
        }
        startClips(b.player)
        b.started = true
      }
      const k = Math.min(1, dt / BLEND)
      for (const name of CLIPS) {
        const clip = b.player.getClip(name)
        if (!clip) {
          continue
        }
        const want = name === b.clip ? 1 : 0
        const w = b.weights[name] + (want - b.weights[name]) * k
        b.weights[name] = w
        clip.weight = w
        if (name === b.clip) {
          clip.playbackSpeed = b.clipSpeed
        }
        // A clip that had no weight when the others were started is not running: start it when it is wanted.
        if (w > 0.001 && !b.player.getClipIsPlaying(name)) {
          b.player.playClip(name)
        }
      }
    } catch (e) {
      // plays as the prefab is set up
    }
  }

  private setClip(b: Bird, name: string, speed: number) {
    b.clip = name
    b.clipSpeed = speed
  }

  /** Where it stands to eat a piece: beside it, and never so far out that its body leaves the ring. */
  private standFor(b: Bird, f: Food): vec3 {
    const r = BODY * this.girth(b)
    let dx = b.pos.x - f.x
    let dz = b.pos.z - f.z
    const dl = Math.sqrt(dx * dx + dz * dz)
    if (dl < 0.01) {
      dx = Math.sin(this.heading + Math.PI)
      dz = Math.cos(this.heading + Math.PI)
    } else {
      dx /= dl
      dz /= dl
    }
    let sx = f.x + dx * r * 1.05
    let sz = f.z + dz * r * 1.05
    const room = Math.max(0, this.radius - r * 1.2)
    const ox = sx - this.x
    const oz = sz - this.z
    const ol = Math.sqrt(ox * ox + oz * oz)
    if (ol > room) {
      const k = ol < 0.01 ? 0 : room / ol
      sx = this.x + ox * k
      sz = this.z + oz * k
    }
    return new vec3(sx, 0.3, sz)
  }

  private turn(b: Bird, to: number, dt: number) {
    let d = to - b.facing
    while (d > Math.PI) {
      d -= Math.PI * 2
    }
    while (d < -Math.PI) {
      d += Math.PI * 2
    }
    b.facing += d * Math.min(1, dt * 9)
  }

  /** Walks towards its target. True when it is there. */
  private walk(b: Bird, dt: number): boolean {
    const dx = b.target.x - b.pos.x
    const dz = b.target.z - b.pos.z
    const dl = Math.sqrt(dx * dx + dz * dz)
    const g = this.girth(b)
    const speed = 26 * Math.pow(g, 0.6)
    if (dl <= speed * dt || dl < 0.4) {
      b.pos = b.target
      return true
    }
    b.pos = new vec3(b.pos.x + (dx / dl) * speed * dt, 0.3, b.pos.z + (dz / dl) * speed * dt)
    this.turn(b, Math.atan2(dx, dz), dt)
    // A chick's legs go fast; the giant's go slowly.
    this.setClip(b, WALK, 1.9 / Math.pow(g, 0.45))
    return false
  }

  update(dt: number) {
    if (dt <= 0) {
      return
    }
    if (!this.bird) {
      if (this.wait >= 0) {
        this.wait -= dt
        if (this.wait < 0) {
          this.spawn()
        }
      }
      return
    }
    const b = this.bird
    b.t += dt
    let pitch = 0

    // Growing goes on whatever else it is doing.
    if (b.growT < 1) {
      b.growT = Math.min(1, b.growT + dt / 0.9)
      const e = this.swell(b.growT)
      b.size = b.growFrom + (SIZE[b.stage] - b.growFrom) * e
      b.age = Math.max(0, Math.min(1, b.ageFrom + (AGE[b.stage] - b.ageFrom) * this.smooth(b.growT)))
      this.applySize(b)
      // Grown too wide for where it stands: it is pushed back inside the ring.
      const room = Math.max(0, this.radius - BODY * this.girth(b) * 1.2)
      const ox = b.pos.x - this.x
      const oz = b.pos.z - this.z
      const ol = Math.sqrt(ox * ox + oz * oz)
      if (ol > room && ol > 0.01) {
        const want = new vec3(this.x + (ox / ol) * room, 0.3, this.z + (oz / ol) * room)
        b.pos = vec3.lerp(b.pos, want, Math.min(1, dt * 4))
      }
    }

    if (b.state === "enter") {
      if (this.walk(b, dt)) {
        b.state = "idle"
        b.t = 0
        this.setClip(b, IDLE, 1)
      }
    } else if (b.state === "idle") {
      if (b.clip === HOP && b.t > 0.8) {
        this.setClip(b, IDLE, 1)
      }
      if (this.foods.length > 0 && b.growT >= 1) {
        b.food = this.foods.shift()
        b.target = this.standFor(b, b.food)
        b.state = "walk"
        b.t = 0
      } else if (b.stage < 3 && b.t > b.hopAt && b.clip === IDLE) {
        // While it is small it cannot keep still.
        b.t = 0
        b.hopAt = 3.5 + Math.random() * 3.5
        this.setClip(b, HOP, 1)
      }
    } else if (b.state === "walk") {
      if (this.walk(b, dt)) {
        b.state = "eat"
        b.t = 0
        this.setClip(b, IDLE, 1)
      }
    } else if (b.state === "eat") {
      const f = b.food
      if (f) {
        this.turn(b, Math.atan2(f.x - b.pos.x, f.z - b.pos.z), dt)
      }
      const c = (b.t * 2.2) % 1
      pitch = b.t < 1.36 && c < 0.45 ? 0.6 * Math.sin(Math.PI * this.smooth(c / 0.45)) : 0
      if (f && b.t > 0.95) {
        f.eat()
        b.food = null
        if (b.stage < SIZE.length - 1) {
          b.growFrom = b.size
          b.ageFrom = b.age
          b.stage++
          b.growT = 0
        } else {
          // One piece too many.
          b.state = "leave"
          b.t = 0
          this.setClip(b, FLAP, 0.75)
        }
      }
      if (b.state === "eat" && !b.food && b.t > 1.5) {
        b.state = "idle"
        b.t = 0
      }
    } else {
      // It rises slowly, as something that size would, turning away from the feeder as it goes.
      const u = Math.min(1, b.t / 5)
      const out = this.heading + Math.PI
      b.pos = new vec3(b.pos.x + Math.sin(out) * 60 * u * dt, 0.3 + 700 * u * u, b.pos.z + Math.cos(out) * 60 * u * dt)
      this.turn(b, out, dt * 0.25)
      pitch = -0.3 * this.smooth(u * 3)
      if (u >= 1) {
        b.holder.destroy()
        this.bird = null
        this.wait = 1.2
        return
      }
    }
    this.mix(b, dt)
    this.place(b, pitch)
  }
}
