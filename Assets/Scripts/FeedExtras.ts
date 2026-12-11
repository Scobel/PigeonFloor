/**
 * Two more ways of feeding.
 *
 * GiantCrumb (after Magritte's "The Listening Room", the apple that fills a room): a loaf of bread sits on the
 * floor. Food thrown to it makes it swell until it all but fills its part of the floor; birds come down, stand
 * on top of it, and peck it back down to the loaf it was.
 *
 * HandFeed: a pigeon waits on a perch. It takes food only from the hand: hold a piece out near the perch and it
 * flies to it, eats from your fingers, and goes back. Food thrown on the floor here it goes down to, looks at,
 * and leaves.
 */

const FLAP_CLIP = "Pigeon_Rig_v2|Pigeon_Flap"
const IDLE_CLIP = "Pigeon_Rig_v2|Pigeon_Idle"
// how far across the loaf is, full grown
const LOAF = 118
// how much of that it is when nobody has fed it
const REST = 0.24
// how tall the loaf is for its width
const LOAF_TALL = 0.619

const WALK_CLIP = "Pigeon_Rig_v2|Pigeon_Walk"
const HOP_CLIP = "Pigeon_Rig_v2|Pigeon_Hop"

/**
 * Sets a pigeon's clips for flying (flap 1) or standing (flap 0). The clips are layers, the later ones over
 * the earlier, and the prefab leaves walking and hopping at full weight: unless those two are taken out by
 * name the bird stands about with its wings out. (`player.clips` hands back copies; only `getClip` reaches
 * the real ones.)
 */
export function blendClips(player: AnimationPlayer, flap: number, speed: number) {
  for (const name of [WALK_CLIP, HOP_CLIP, FLAP_CLIP, IDLE_CLIP]) {
    const clip = player.getClip(name)
    if (!clip) {
      continue
    }
    if (name === FLAP_CLIP) {
      clip.weight = flap
      clip.playbackSpeed = speed
    } else if (name === IDLE_CLIP) {
      clip.weight = 1 - flap
      clip.playbackSpeed = speed
    } else {
      clip.weight = 0
    }
    // A clip that had no weight when the others were started is not running: start it when it is wanted.
    if (clip.weight > 0.001 && !player.getClipIsPlaying(name)) {
      player.playClip(name)
    }
  }
}

/** Once, before the clips are first played: all four switched on, as the birds over the hole have them. */
export function wakeClips(player: AnimationPlayer) {
  for (const name of [WALK_CLIP, HOP_CLIP, FLAP_CLIP, IDLE_CLIP]) {
    const clip = player.getClip(name)
    if (clip) {
      clip.disabled = false
    }
  }
}

type Visitor = {
  holder: SceneObject
  pitchNode: SceneObject
  player: AnimationPlayer | null
  state: "in" | "stay" | "out"
  t: number
  from: vec3
  pos: vec3
  facing: number
  // which way it leaves
  exit: number
  playing: boolean
  phase: number
}

function smooth(x: number): number {
  const t = Math.max(0, Math.min(1, x))
  return t * t * (3 - 2 * t)
}

function setLayer(o: SceneObject, layer: LayerSet) {
  o.layer = layer
  for (const sc of o.getComponents("Component.ScriptComponent")) {
    // Full grown, like the birds everywhere else; then the growth script is done with.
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
    setLayer(o.getChild(i), layer)
  }
}

function setClips(v: Visitor, flap: number, speed: number) {
  if (!v.player) {
    return
  }
  try {
    // Started once; after that only the blend between flying and standing changes.
    if (!v.playing) {
      wakeClips(v.player)
      blendClips(v.player, flap, speed)
      v.player.playAll()
      v.playing = true
    }
    blendClips(v.player, flap, speed)
  } catch (e) {
    // plays as the prefab is set up
  }
}

function makeVisitor(parent: SceneObject, prefab: ObjectPrefab, size: number, from: vec3, exit: number): Visitor {
  const holder = global.scene.createSceneObject("Visitor")
  holder.setParent(parent)
  holder.layer = parent.layer
  const pitchNode = global.scene.createSceneObject("Pitch")
  pitchNode.setParent(holder)
  pitchNode.layer = parent.layer
  const inst = prefab.instantiate(pitchNode)
  inst.getTransform().setLocalPosition(vec3.zero())
  inst.getTransform().setLocalRotation(quat.quatIdentity())
  setLayer(inst, parent.layer)
  pitchNode.getTransform().setLocalScale(new vec3(size, size, size))
  const v: Visitor = {
    holder,
    pitchNode,
    player: inst.getComponent("Component.AnimationPlayer") as AnimationPlayer,
    state: "in",
    t: 0,
    from,
    pos: from,
    facing: 0,
    exit,
    playing: false,
    phase: Math.random()
  }
  setClips(v, 1, 1)
  holder.getTransform().setLocalPosition(from)
  return v
}

/** Flies `v` from where it started to `to` over `dur` seconds, losing most of its height early. Returns 0..1. */
function flyIn(v: Visitor, to: vec3, dur: number): number {
  const u = Math.min(1, v.t / dur)
  const e = smooth(u)
  const y = to.y + (v.from.y - to.y) * (1 - smooth(u * 1.2))
  v.pos = new vec3(v.from.x + (to.x - v.from.x) * e, y, v.from.z + (to.z - v.from.z) * e)
  return u
}

/** Flies `v` up and away. Returns true once it is gone and destroyed. */
function flyOut(v: Visitor, dt: number): boolean {
  if (v.t === 0) {
    v.from = v.pos
    setClips(v, 1, 1.3)
  }
  v.t += dt
  const u = Math.min(1, v.t / 2.4)
  const dx = Math.sin(v.exit)
  const dz = Math.cos(v.exit)
  v.pos = new vec3(v.from.x + dx * 480 * u * u, v.from.y + 360 * smooth(u), v.from.z + dz * 480 * u * u)
  v.facing = v.exit
  place(v, -0.35 * (1 - u))
  if (u >= 1) {
    v.holder.destroy()
    return true
  }
  return false
}

function place(v: Visitor, pitch: number) {
  const t = v.holder.getTransform()
  t.setLocalPosition(v.pos)
  t.setLocalRotation(quat.angleAxis(v.facing, vec3.up()))
  v.pitchNode.getTransform().setLocalRotation(quat.angleAxis(pitch, vec3.right()))
}

function peckPitch(t: number, rate: number): number {
  const c = (t * rate) % 1
  return c < 0.45 ? 0.5 * Math.sin(Math.PI * smooth(c / 0.45)) : 0
}

export class GiantCrumb {
  x = 0
  z = 0
  radius = 70
  private lump: SceneObject | null = null
  // REST the loaf as it sits ... 1 full size; `shown` follows it
  private size = REST
  private shown = REST
  private age = 10
  private birds: Visitor[] = []
  private leaving: Visitor[] = []

  /** `makeLump` returns a loaf one centimetre across, standing on its own origin. */
  constructor(
    private parent: SceneObject,
    private prefab: ObjectPrefab,
    private scale: number,
    private makeLump: (parent: SceneObject) => SceneObject
  ) {}

  /** The loaf is there from the start, an ordinary size, in the middle of its part of the floor. */
  populate() {
    if (this.lump) {
      return
    }
    this.lump = this.makeLump(this.parent)
    this.fit()
  }

  /** A crumb has landed near it: the loaf takes it in and swells. */
  onFood(x: number, z: number, eat: () => void) {
    eat()
    this.populate()
    if (this.size > REST + 0.02) {
      this.size = Math.min(1, this.size + 0.35)
      return
    }
    this.size = 1
    this.age = 0
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.6
      const from = new vec3(this.x + Math.cos(a * 1.7) * 520, 400 + i * 40, this.z + Math.sin(a * 1.7) * 520)
      const v = makeVisitor(this.parent, this.prefab, this.scale * (0.95 + 0.04 * i), from, a)
      // Each has its own place on top, facing the middle. They come once it has grown, and are not to be seen
      // waiting their turn.
      v.phase = a
      v.t = -2.2 - 0.45 * i
      v.holder.enabled = false
      this.birds.push(v)
    }
  }

  private perch(v: Visitor): vec3 {
    const L = LOAF * this.shown
    // Never closer together than they can stand, however little is left.
    const r = Math.max(9, L * 0.3)
    // the height of the crust at that distance from the middle
    const q = Math.min(1, r / Math.max(1, L * 0.5))
    return new vec3(this.x + Math.cos(v.phase) * r, L * LOAF_TALL * Math.sqrt(1 - q * q * 0.9), this.z + Math.sin(v.phase) * r)
  }

  private fit() {
    // It rises like dough: in heaves, a little too far and back.
    const heave = 0.05 * Math.sin(this.age * 7) * Math.max(0, 1 - this.age / 3)
    const L = LOAF * this.shown
    const lt = this.lump.getTransform()
    lt.setLocalScale(new vec3(L * (1 - heave), L * (1 + 2 * heave), L * (1 - heave)))
    lt.setLocalPosition(new vec3(this.x, 0.2, this.z))
    lt.setLocalRotation(quat.angleAxis(0.7, vec3.up()))
  }

  update(dt: number) {
    if (dt <= 0) {
      return
    }
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      if (flyOut(this.leaving[i], dt)) {
        this.leaving.splice(i, 1)
      }
    }
    if (!this.lump) {
      return
    }
    this.age += dt
    // Slowly up, and it sinks evenly as it is eaten.
    this.shown += (this.size - this.shown) * Math.min(1, dt * (this.size > this.shown ? 1.3 : 6))
    this.fit()
    for (const v of this.birds) {
      v.t += dt
      if (v.t < 0) {
        continue
      }
      v.holder.enabled = true
      const p = this.perch(v)
      v.facing = Math.atan2(this.x - p.x, this.z - p.z)
      if (v.state === "in") {
        const u = flyIn(v, p, 2.6)
        place(v, -0.5 * Math.sin(Math.PI * smooth((u - 0.6) / 0.4)))
        if (u >= 1) {
          v.state = "stay"
          v.t = 0
          setClips(v, 0, 1)
        }
      } else {
        v.pos = p
        const pitch = peckPitch(v.t + v.phase, 2.1)
        place(v, pitch)
        // Every peck takes a little of it.
        if (pitch > 0.2) {
          this.size -= dt * 0.05
        }
      }
    }
    if (this.birds.length > 0 && this.size <= REST) {
      // Back to the loaf it was: the birds go.
      this.size = REST
      for (const v of this.birds) {
        v.holder.enabled = true
        v.state = "out"
        v.t = 0
        this.leaving.push(v)
      }
      this.birds = []
    }
  }
}

export class HandFeed {
  x = 0
  z = 0
  radius = 70
  // where the bird waits: the top of the perch's bar, and which way it looks from there
  perch = vec3.zero()
  heading = 0
  private bird: Visitor | null = null
  private mode: "perch" | "go" | "stay" | "back" = "perch"
  private t = 0
  private from = vec3.zero()
  private dwell = 0
  // whether it left the perch for a hand (true) or for food on the floor (false)
  private forHand = false
  // food left on the floor here: looked at, never eaten
  private floorFood: {pos: vec3; done: () => void} | null = null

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

  /** The bird is on its perch from the start. */
  populate() {
    if (this.bird || !this.prefab || !this.parent) {
      return
    }
    this.bird = makeVisitor(this.parent, this.prefab, this.scale * 1.05, this.perch, 0)
    this.bird.pos = this.perch
    this.bird.facing = this.heading
    setClips(this.bird, 0, 1)
    place(this.bird, 0)
  }

  /** Food thrown on the floor here: the bird goes down to look, and leaves it. */
  onFood(x: number, z: number, eat: () => void) {
    if (this.floorFood) {
      this.floorFood.done()
    }
    this.floorFood = {pos: new vec3(x, 0.3, z), done: eat}
  }

  private leave(mode: "go" | "back") {
    this.mode = mode
    this.t = 0
    this.from = this.bird.pos
    setClips(this.bird, 1, 1.2)
  }

  /** Flies from where it set off to `to` (which may be moving) in `dur` seconds. Returns 0..1. */
  private fly(to: vec3, dur: number, dt: number): number {
    const v = this.bird
    this.t += dt
    const u = Math.min(1, this.t / dur)
    const e = smooth(u)
    const dx = to.x - this.from.x
    const dz = to.z - this.from.z
    v.pos = new vec3(this.from.x + dx * e, this.from.y + (to.y - this.from.y) * e + 14 * Math.sin(Math.PI * u), this.from.z + dz * e)
    if (dx * dx + dz * dz > 4 && u < 0.85) {
      v.facing = Math.atan2(dx, dz)
    }
    // rears back as it comes in
    place(v, -0.45 * Math.sin(Math.PI * smooth((u - 0.6) / 0.4)))
    return u
  }

  /**
   * `offer`: where a piece of food is being held, if it is held near the perch; null otherwise.
   * `take` is called when the bird has eaten it out of the hand.
   */
  update(dt: number, offer: vec3 | null, take: () => void) {
    if (dt <= 0 || !this.bird) {
      return
    }
    const v = this.bird
    // The hand comes first; food on the floor is only looked at when no hand is offering.
    const target = offer ? offer : this.floorFood ? this.floorFood.pos : null
    // Beside the food, on the perch's side of it, beak to it.
    let stand = this.perch
    let faceFood = this.heading
    if (target) {
      const dx = this.perch.x - target.x
      const dz = this.perch.z - target.z
      const dl = Math.sqrt(dx * dx + dz * dz) || 1
      stand = new vec3(target.x + (dx / dl) * 10, target.y - (offer ? 4 : 0), target.z + (dz / dl) * 10)
      faceFood = Math.atan2(-dx, -dz)
    }
    if (this.mode === "perch") {
      v.pos = this.perch
      v.facing = this.heading
      // Now and then it looks at whoever is there: a dip of the head.
      this.t += dt
      const c = this.t % 5.5
      place(v, c < 0.5 ? 0.25 * Math.sin((Math.PI * c) / 0.5) : 0)
      this.dwell = target ? this.dwell + dt : 0
      // It waits a moment before it trusts the hand.
      if (target && this.dwell > 0.5) {
        this.forHand = !!offer
        this.leave("go")
      }
      return
    }
    if (this.mode === "go") {
      if (!target || this.forHand !== !!offer) {
        // What it set off for has gone: back to the perch.
        this.leave("back")
        return
      }
      if (this.fly(stand, 1.5, dt) >= 1) {
        this.mode = "stay"
        this.t = 0
        v.facing = faceFood
        // At the hand it keeps its wings going; on the floor it stands.
        setClips(v, offer ? 0.45 : 0, offer ? 1.5 : 1)
      }
      return
    }
    if (this.mode === "stay") {
      if (!target || this.forHand !== !!offer) {
        this.leave("back")
        return
      }
      this.t += dt
      v.pos = stand
      v.facing = faceFood
      if (offer) {
        // Eats out of the fingers, then is off.
        place(v, peckPitch(this.t, 2.4))
        if (this.t > 1.9) {
          take()
          this.leave("back")
        }
      } else {
        // Head down to it once, a long look, and away. The food is cleared when it goes.
        place(v, this.t < 0.6 ? 0.5 * Math.sin((Math.PI * this.t) / 0.6) : 0)
        if (this.t > 2.2) {
          this.floorFood.done()
          this.floorFood = null
          this.leave("back")
        }
      }
      return
    }
    // back
    if (this.fly(this.perch, 1.5, dt) >= 1) {
      this.mode = "perch"
      this.t = 1
      this.dwell = 0
      setClips(v, 0, 1)
    }
  }
}
