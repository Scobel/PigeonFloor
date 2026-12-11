import {IK} from "InteractionKit.lspkg/IK"
import {Interactable} from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import {InteractorEvent} from "InteractionKit.lspkg/Core/Interactor/InteractorEvent"
import {InteractorInputType} from "InteractionKit.lspkg/Core/Interactor/Interactor"
import {PaperBirds} from "./PaperBirds"
import {SkyBirds} from "./SkyBirds"
import {Golconda} from "./Golconda"
import {StoneBirds} from "./StoneBirds"
import {GrowingChick} from "./Chick"
import {CLIP_JOINTS, HIPS_LEN, POSE_FLAP, POSE_LAND, POSE_PECK, PoseClip} from "./PigeonClips"

/**
 * A hole broken through the floor (after Magritte): a jagged opening in the concrete, covered by a
 * pane of glass, with the sky underneath. The hole, its broken rim, the cracks and the pane are
 * generated here from a seeded outline, so every bound below follows that same outline.
 *
 * Sequence: the hole starts empty. When the viewer has walked up to it and looks down into it,
 * the first pigeon rises out of the sky below and lands under the glass. A plain stand beside the
 * hole holds bread: pinch at the dish to take a piece, then drop it or toss it (it keeps the hand's
 * motion). Every piece that lands on the pane brings more pigeons up to eat; pieces that miss fade.
 * In the editor: click the stand to take a piece, then click the glass to toss it there.
 * Pigeons stand upside down on the underside of the glass, keep a body's width apart, and gather
 * round each piece of food in a ring.
 *
 * All motion is computed in the local space of this SceneObject (the window root):
 * +Y is up (towards the viewer), the glass is the plane y = 0, the opening is an irregular outline on XZ.
 */

// The plain unlit material with its texture laid over the screen rather than over the mesh.
// How long the scene takes to come in through the light, in seconds.
const REVEAL_TIME = 3
// How far below the floor the sky lies, in centimetres.
const SKY_DEPTH = 3000
const SKY_BIRD_MATERIAL = requireAsset("../FW_SkyBird.mat") as Material
// Each place round the feeder has a voice of its own.
const CHICK_TRACK = requireAsset("../Audio/chick_cheep.wav") as AudioTrackAsset
const PAPER_TRACK = requireAsset("../Audio/paper_rustle.wav") as AudioTrackAsset
const STONE_TRACK = requireAsset("../Audio/stone_grind.wav") as AudioTrackAsset

const CLIP_IDLE = "Pigeon_Rig_v2|Pigeon_Idle"
const CLIP_WALK = "Pigeon_Rig_v2|Pigeon_Walk"
const CLIP_HOP = "Pigeon_Rig_v2|Pigeon_Hop"
const CLIP_FLAP = "Pigeon_Rig_v2|Pigeon_Flap"
const ALL_CLIPS = [CLIP_IDLE, CLIP_WALK, CLIP_HOP, CLIP_FLAP]
// What the clips contain (read from the package's animation files, which are left untouched):
// Walk: 0.8 s, two steps, in place, head held still. Hop: 0.8 s, in place, crouch until 0.2 s, off the ground
// 0.2-0.55 s. Flap: one wingbeat in 0.667 s. Idle: 2 s with a slow sweep of the head.
const WALK_LEN = 0.8
const HOP_LEN = 0.8
const HOP_AIR_FROM = 0.2
const HOP_AIR_TO = 0.56
/** Ground the Walk clip covers per second at normal speed, for a bird of scale 1 (measured from the feet). */
const STRIDE_SPEED = 20
/** How far from the middle of the bird its feet stand, scale 1. */
const FOOT_RADIUS = 15
/** The head as the Walk clip holds it: level, looking ahead. */
const HEAD_LEVEL = new quat(0.992, -0.123, 0, 0)
// Every joint the authored poses drive (the whole skeleton).
const POSED_JOINTS = CLIP_JOINTS
const WING_JOINT = CLIP_JOINTS.map((n) => n.indexOf("wing") >= 0 || n.indexOf("shoulder") >= 0)
const HEAD_JOINT = CLIP_JOINTS.map((n) => n === "neck" || n === "head" || n === "tail.002")
/** Pecks needed to finish one crumb. */
const CRUMB_BITES = 24
/** Places round one piece of food. */
const SLOTS = 3
/** Stand: height of the top surface and half sizes of the top, cm. */
const STAND_TOP = 92
const STAND_HX = 18
const STAND_HZ = 15
// Outside radius of the feeder's bowl
const BOWL_R = 22
// How far the middle of each area is from the feeder
const AREA_SPREAD = 400
// Every area is a circle of this radius on the floor, the hole included
const AREA_RADIUS = 70
// How far from an area's middle one may stand and still feed it
const AREA_REACH = AREA_RADIUS + 160
const AREA_LABELS: {[k: string]: string} = {hole: "1  Sky under the floor", sky: "3  Sky birds", paper: "2  Paper birds", golconda: "4  Hanging birds"}
// The areas in order round the feeder, clockwise seen from above, starting with the hole straight ahead.
// Add a name here and give it a builder to add another: the ring re-spaces itself.
const AREA_RING = ["hole", "sky", "stone", "chick", "paper", "golconda"]
// What is written on the small stand by each place, in the manner of the feeder's own sign.
const AREA_SIGNS: {[k: string]: string[]} = {
  hole: ["Ceci n'est pas un trou.", "C'est le ciel, sous vos pieds."],
  sky: ["Ceci n'est pas un vol.", "Ils ne mangent qu'en plein ciel."],
  stone: ["Ceci n'est pas une statue.", "Elle attend son pain."],
  chick: ["Ceci n'est pas un petit oiseau.", "Pas pour longtemps."],
  paper: ["Ceci n'est pas du papier.", "Ceci n'est pas un oiseau."],
  golconda: ["Ceci n'est pas une pluie.", "Personne ne tombe."]
}
type FoodArea = {onFood(x: number, z: number, eat: () => void): void}
// DEBUG-VIEW: name of an area (or "stand") to put in front of the camera and feed by itself; "" when not testing
const DEBUG_AREA: string = ""
const DEBUG_DIST = -40
// DEBUG-VIEW: drop food into the chosen area by itself
const DEBUG_DROP = false
/** Body radius and beak reach of a pigeon, in model units (multiplied by the bird's scale). */
const BODY_RADIUS = 78
const BEAK_REACH = 46
const GRAVITY = 900
/** Samples around the hole outline. */
const RIM_N = 120
/** Thickness of the broken slab edge, cm. */
const SLAB_DEPTH = 10
/** Centimetres of broken face covered by the face texture from top to bottom. */
const FACE_SPAN = 18
/** Region of the floor photo used for the concrete (kept clear of the joint in the middle of the photo). */
const UV_U0 = 0.56
const UV_DU = 0.38
const UV_V0 = 0.3
const UV_DV = 0.285
const UV_SPAN = 120

type Crumb = {
  obj: SceneObject
  pos: vec3
  vel: vec3
  state: "held" | "cupped" | "cursor" | "falling" | "onGlass" | "offGlass" | "onPaper" | "lifting"
  hand: "left" | "right" | null
  baseScale: vec3
  bitesLeft: number
  eaters: number
  slots: (Pigeon | null)[]
  slotBase: number
  halo: SceneObject | null
  phase: number
  trail: number
  age: number
  shrink: number
  /** A sky bird is on its way to take it out of the air / has taken it. */
  claimed?: boolean
  caught?: boolean
}

type PigeonState = "arrive" | "land" | "idle" | "wander" | "seek" | "peck"

/** A joint of the pigeon's rig that gets extra movement on top of the clips. */
type Joint = {t: Transform; rot: quat; pos: vec3; dirty: boolean}

class Pigeon {
  holder: SceneObject
  pitchNode: SceneObject
  player: AnimationPlayer | null
  joints: {[name: string]: Joint} = {}
  x = 0
  y = -0.6
  z = 0
  heading = 0
  // flight in from the sky below
  flyT = 0
  flyDur = 5
  startX = 0
  startY = 0
  startZ = 0
  ctrlX = 0
  ctrlZ = 0
  landX = 0
  landZ = 0
  topSpeed = 1
  state: PigeonState = "idle"
  timer = 0
  targetX = 0
  targetZ = 0
  crumb: Crumb | null = null
  contact: SceneObject | null = null
  reaction = 0
  noticeDelay = 0.2
  goDelay = 0.4
  noticed = false
  pitch = 0
  speedScale = 1
  /** Final scale of the bird (prefab scale x age), its body radius and beak reach in cm. */
  size = 0.14
  nodeScale = 0.14
  radius = 11
  reach = 10
  slot = -1
  flapPlayed = false
  turnTo: number | null = null
  /** 0 = just hatched, 1 = adult; young birds fidget more. */
  age = 1
  fidget = 1

  // ---- getting about
  /** Speed along its own heading, cm/s. */
  speed = 0
  gait: "walk" | "hop" | "flutter" = "walk"
  gaitT = 0
  gaitDur = 1
  fromX = 0
  fromZ = 0
  toX = 0
  toZ = 0
  arcHeight = 0
  seekT = 0
  lastX = 0
  lastZ = 0
  lastHeading = 0
  /** Ground actually covered per second, turning on the spot included: what the feet have to keep up with. */
  ground = 0
  walkPhase = 0
  landT = 0
  bounceT = 9
  bounceAmp = 0
  roll = 0
  rollTo = 0
  legs = 0

  // ---- clips
  wWalk = 0
  wHop = 0
  wFlap = 1
  walkRate = 1
  idleRate = 1
  hopRate = 1.25
  flapRate = 1

  // ---- head
  headYaw = 0
  headTilt = 0
  headNod = 0
  yawTo = 0
  tiltTo = 0
  nodTo = 0
  saccade = 0
  burst = 0
  lookX = 0
  lookZ = 0
  lookT = 0
  alertT = -1
  alertX = 0
  alertZ = 0

  // ---- pecking: 0 strike, 1 hold, 2 recoil, 3 pause, 4 look up
  peckStage = 4
  peckT = 0
  peckDur = 0.3
  pecksLeft = 0
  peckQ = 0
  peckQh = 0
  peckFrom = 0

  // ---- idle life
  shiftT = 1
  ruffleT = -1
  ruffleNext = 6
  tailT = -1
  tailNext = 3
  tailA = 0
  shake = 0
}

@component
export class FloorWindowController extends BaseScriptComponent {
  @input
  @hint("Main camera (used to place the window on the floor in front of the viewer)")
  camera: SceneObject

  @input
  @hint("Pigeon prefab from the Bird Export package")
  pigeonPrefab: ObjectPrefab

  @input crumbMesh: RenderMesh
  @input crumbMaterial: Material

  @input
  @hint("Parent for the pigeons (child of this object, no transform offset)")
  pigeonsRoot: SceneObject

  @input
  @hint("Parent for the crumbs (child of this object, no transform offset)")
  crumbsRoot: SceneObject

  @ui.separator
  @input
  @hint("Depth-only material that hides everything below the floor outside the hole")
  occluderMaterial: Material

  @input glassMaterial: Material

  @input
  @hint("Floor concrete (chipped lip around the hole)")
  concreteMaterial: Material

  @input
  @hint("Freshly broken concrete (upper part of the slab edge, crack edges)")
  breakMaterial: Material

  @input
  @hint("Broken concrete in shade (lower part of the slab edge)")
  breakDarkMaterial: Material

  @input
  @hint("Inner wall of a crack, upper part: the broken-concrete material with depth function Greater")
  crackWallMaterial: Material

  @input
  @hint("Inner wall of a crack, lower part: the shaded broken-concrete material with depth function Greater")
  crackWallDarkMaterial: Material

  @input
  @hint("Dark core of the cracks")
  crackMaterial: Material

  @ui.separator
  @input
  @hint("Approximate width of the hole, in cm")
  openingSize: number = 180

  @input
  @hint("Changes the outline of the hole and the cracks")
  shapeSeed: number = 11

  @input
  @hint("Most pigeons that will ever gather at the hole")
  pigeonCount: number = 7

  @input
  @hint("How close (cm, beyond the edge of the hole) the viewer must come before the first bird arrives")
  approachDistance: number = 100

  @input
  @hint("Extra scale applied to each pigeon prefab instance (a full-grown bird)")
  pigeonScale: number = 0.14

  @input
  @hint("Share of the later arrivals that are young birds (the first bird is always an adult)")
  juvenileShare: number = 0.45

  @input
  @hint("Youngest age a young bird can have (growth slider of the pigeon: 0 = baby, 1 = adult)")
  youngestGrowth: number = 0

  @input
  @hint("Oldest age a young bird can have")
  oldestJuvenileGrowth: number = 0.55

  @ui.separator
  @input
  @hint("Where the food stand sits: degrees round the hole from straight in front of the viewer toward their right")
  standAngle: number = 28

  @input
  @hint("Clear floor between the edge of the hole and the food stand, cm")
  standGap: number = 50

  @input
  @allowUndefined
  @hint("Modelled food stand with child objects named Dish and SignCard; a plain box stand is built when empty")
  standPrefab: ObjectPrefab

  @input
  @allowUndefined
  @hint("Concrete fragments (children named Rubble_01...) scattered round the hole")
  rubblePrefab: ObjectPrefab

  @input
  @hint("Script font of the card on the food stand")
  signFont: Font

  @input signLine1: string = "Ne pas nourrir les oiseaux."
  @input signLine2: string = "Ce ne sont pas des oiseaux."

  @ui.separator
  @input
  @hint("Overall loudness of all sounds, 0 to 1")
  masterVolume: number = 0.8

  @input ambienceTrack: AudioTrackAsset
  @input cooTrack1: AudioTrackAsset
  @input cooTrack2: AudioTrackAsset
  @input cooTrack3: AudioTrackAsset
  @input flapTrack1: AudioTrackAsset
  @input flapTrack2: AudioTrackAsset
  @input landTrack: AudioTrackAsset
  @input peckTrack1: AudioTrackAsset
  @input peckTrack2: AudioTrackAsset
  @input peckTrack3: AudioTrackAsset
  @input crumbLandTrack: AudioTrackAsset
  @input pickupTrack: AudioTrackAsset

  @input
  @hint("How far in front of the viewer the window opens, in cm")
  placeDistance: number = 250

  @input
  @hint("Assumed eye height above the floor (cm) when the real floor cannot be found")
  eyeHeight: number = 150

  @input
  @hint("Place the window relative to the viewer at start. Turn off to keep the authored position.")
  autoPlace: boolean = true

  @input
  @hint("Recording aid: below 1 the Lens slows to this speed while the preview camera is within 60 cm of the pane. Leave at 1.")
  debugTimeScale: number = 1

  private pigeons: Pigeon[] = []
  private crumbs: Crumb[] = []
  /** Outline radii per angle step: floor edge, bottom of the slab edge, outer edge of the chipped lip. */
  private rimTop: number[] = []
  private grooveDarkMat: Material
  /** Experience 2, on the far side of the food stand from the hole. */
  private paper: PaperBirds | null = null
  private roundTex: Texture | null = null
  private awake = false
  private stone: StoneBirds | null = null
  private chick: GrowingChick | null = null
  private pressAt: vec2 | null = null
  private pressTime = 0
  private areaLabels: SceneObject[] = []
  private debugT = 0
  private debugNext = 9
  /** Experience 4, on the other side of the food stand from the sky birds. */
  private golconda: Golconda | null = null
  /** Experience 3, to the side of the food stand. */
  private sky: SkyBirds | null = null
  /** Rest rotation of every joint, worked out once from a bird in plain flapping flight. */
  private restRot: quat[] | null = null
  private restHips: vec3 = vec3.zero()
  private poseScale = 1
  private restCheck = 0
  private poseCache: {[key: string]: quat[]} = {}
  private rimMid: number[] = []
  private rimBot: number[] = []
  private lipOut: number[] = []
  private minRadius = 20
  /** Recording aid (see debugTimeScale): slows the Lens while the preview camera is close to the pane. */
  private recording = false
  private animSpeed = 1
  /** Outline samples where a crack leaves the hole. */
  private crackAt: number[] = []
  private fadeMats: Material[] = []
  private faceMat: Material | null = null
  private grooveMat: Material | null = null
  private maxRadius = 40
  /** Delays (s) until each pigeon that is on its way appears. */
  private pending: number[] = []
  private firstCalled = false
  private lookTime = 0
  /** Direction (local XZ) the birds fly in from: away from the viewer, so they are seen coming. */
  private flyFromX = 0
  private flyFromZ = -1
  private seed = 11
  private placed = false
  private placeFrames = 0
  private hitSession: HitTestSession | null = null
  private hitTime = 0
  // The scene stays out of sight until the floor has been found, then springs up out of it.
  private revealed = false
  private revealT = -1
  private revealMoteT = 0
  private hint: {obj: SceneObject; text: Text; a: number} | null = null
  private curtain: {obj: SceneObject; mat: Material} | null = null
  private leaks: {obj: SceneObject; mat: Material; delay: number; col: vec3; y: number}[] = []
  private floorY: number | null = null
  /** Centre of the food stand on the floor (local XZ). */
  private standX = 0
  private standZ = 0
  private standTop = STAND_TOP
  private dishX = 0
  private dishZ = 3
  private realDt = 0
  // Where each wrist has been over the last quarter second while it holds a piece, for the throw
  private handTrail: {[k: string]: {p: vec3; t: number}[]} = {left: [], right: []}
  // A handful: how long each open palm has been scooping, and how long since it stopped being a cup.
  private cupScoop: {[k: string]: number} = {left: 0, right: 0}
  private cupLost: {[k: string]: number} = {left: 0, right: 0}
  private cupAway: {[k: string]: number} = {left: 0, right: 0}
  private floorHits: number[] = []
  private floorRay = 0
  private floorWait = 0
  // sound
  private ambience: AudioComponent | null = null
  private ambienceLevel = 0.08
  private presence = 0
  private birdVoices: AudioComponent[] = []
  private peckVoices: AudioComponent[] = []
  private handVoices: AudioComponent[] = []
  private cooTimer = 5
  private lastPeckSound = 0
  private clock = 0
  // look
  private glowTex: Texture | null = null
  private quadMesh: RenderMesh | null = null
  private moteHaloMat: Material | null = null
  private moteCoreMat: Material | null = null
  private contactMat: Material | null = null
  private billboards: SceneObject[] = []
  private pulses: {obj: SceneObject; size: number; phase: number}[] = []
  private sparks: {obj: SceneObject; pos: vec3; vel: vec3; life: number; max: number; size: number}[] = []
  private ripples: {obj: SceneObject; mat: Material; age: number}[] = []
  private cloudLayer: SceneObject | null = null
  private cloudShift = 0
  // Tuning of the movement added on top of the clips (radians, cm for a bird of the usual size).
  private peckHips = 0.6
  private peckChest = 0.13
  private peckNeck = 0.32
  private peckHead = 0.22
  private peckStretch = 2.3
  private bobShift = 0
  private bobMax = 1.7

  onAwake() {
    this.buildOutline()
    this.recording = this.debugTimeScale < 1
    this.createEvent("OnStartEvent").bind(() => this.onStart())
    this.createEvent("UpdateEvent").bind(() => this.onUpdate())
    this.createEvent("LateUpdateEvent").bind(() => this.onLateUpdate())
    // Mouse or trackpad in the Preview panel: acts on the press itself, so no hold or drag is ever needed.
    // A drag turns the view, so only a short press released where it began counts.
    this.createEvent("TouchStartEvent").bind((ev: TouchStartEvent) => {
      this.pressAt = ev.getTouchPosition()
      this.pressTime = getTime()
    })
    this.createEvent("TouchEndEvent").bind((ev: TouchEndEvent) => {
      const p = ev.getTouchPosition()
      if (this.pressAt && p.distance(this.pressAt) < 0.015 && getTime() - this.pressTime < 0.35) {
        this.onScreenPress(p)
      }
      this.pressAt = null
    })
  }

  // ---------------------------------------------------------------- setup

  private onStart() {
    if (this.glassMaterial) {
      this.glassMaterial = this.glassMaterial.clone()
    }
    this.buildLook()
    this.buildHoleMeshes()
    this.buildSkyDepth()
    this.buildGlassInteractable()
    this.buildStand()
    this.buildPaperBirds()
    this.buildSkyBirds()
    this.buildGolconda()
    this.buildExtras()
    this.buildAreaMarkers()
    this.buildRubble()
    this.buildAudio()

    for (const handType of ["left", "right"] as const) {
      const hand = IK.HandInputData.getHand(handType)
      hand.onPinchDown.add(() => this.pickUp(handType))
      hand.onPinchUp.add(() => this.letGo(handType))
      hand.onPinchCancel.add(() => this.letGo(handType))
    }
  }

  /** A thin collider on the pane so pinching / clicking at the glass also drops a crumb there. */
  private buildGlassInteractable() {
    const obj = global.scene.createSceneObject("GlassTouch")
    obj.setParent(this.sceneObject)
    obj.getTransform().setLocalPosition(new vec3(0, 0.5, 0))
    const collider = obj.createComponent("Physics.ColliderComponent") as ColliderComponent
    const shape = Shape.createBoxShape()
    // Covers the whole pane; a click outside the outline just lands the food on the floor.
    shape.size = new vec3(this.maxRadius * 2, 1, this.maxRadius * 2)
    collider.shape = shape
    const interactable = obj.createComponent(Interactable.getTypeName()) as Interactable
    interactable.onInteractorTriggerStart.add((e: InteractorEvent) => this.onGlassTriggered(e))
  }

  private isHand(e: InteractorEvent): "left" | "right" | null {
    const type = e.interactor.inputType
    if (type === InteractorInputType.LeftHand) {
      return "left"
    }
    if (type === InteractorInputType.RightHand) {
      return "right"
    }
    return null
  }

  /**
   * A click in the Preview panel. On the stand it lifts a piece above the dish; on the glass it tosses
   * the lifted piece there, or takes one from the dish and tosses it in one go.
   */
  private onScreenPress(screen: vec2) {
    if (!this.placed || !this.camera) {
      return
    }
    const cam = this.camera.getComponent("Component.Camera") as Camera
    if (!cam) {
      return
    }
    const o = this.worldToLocal(cam.screenSpaceToWorldSpace(screen, 1))
    const far = this.worldToLocal(cam.screenSpaceToWorldSpace(screen, 1000))
    const d = far.sub(o)
    let held: Crumb | null = null
    for (const c of this.crumbs) {
      if (c.state === "cursor") {
        held = c
        break
      }
    }
    // The stand: a generous box round its top, dish and card.
    const cx = this.standX + this.dishX
    const cz = this.standZ + this.dishZ
    const lo = [cx - 28, this.standTop - 14, cz - 28]
    const hi = [cx + 28, this.standTop + 24, cz + 34]
    const oo = [o.x, o.y, o.z]
    const dd = [d.x, d.y, d.z]
    let t0 = 0
    let t1 = 1
    for (let i = 0; i < 3; i++) {
      if (Math.abs(dd[i]) < 1e-6) {
        if (oo[i] < lo[i] || oo[i] > hi[i]) {
          t0 = 2
        }
        continue
      }
      const a = (lo[i] - oo[i]) / dd[i]
      const b = (hi[i] - oo[i]) / dd[i]
      t0 = Math.max(t0, Math.min(a, b))
      t1 = Math.min(t1, Math.max(a, b))
    }
    if (t0 <= t1) {
      if (!held) {
        const c = this.spawnCrumb(new vec3(cx, this.standTop + 9, cz))
        if (c) {
          c.state = "cursor"
          this.playOne(this.handVoices, this.pickupTrack, 0.3, new vec3(this.standX, this.standTop + 6, this.standZ))
        }
      }
      return
    }
    // The glass: where the click meets the floor plane, anywhere over the opening.
    if (d.y >= -1e-6) {
      return
    }
    const t = (0.5 - o.y) / d.y
    if (t <= 0 || t > 1) {
      return
    }
    const x = o.x + d.x * t
    const z = o.z + d.z * t
    // Only a ring one is standing by, or the glass, takes food: anywhere else the press does nothing.
    const onPaper = this.areaAt(x, z) !== null
    if (!onPaper && !this.insideOutline(x, z, this.rimTop, 1.5)) {
      return
    }
    if (!held) {
      held = this.spawnCrumb(new vec3(cx, this.standTop + 9, cz))
      if (!held) {
        return
      }
      this.playOne(this.handVoices, this.pickupTrack, 0.3, new vec3(this.standX, this.standTop + 6, this.standZ))
    }
    // Into the flying birds' ring it is lobbed high, so one of them can take it out of the air.
    const T = this.areaAt(x, z) === this.sky && this.sky ? 1.1 : 0.75
    const restY = held.baseScale.y * 0.5 + 0.3
    held.vel = new vec3((x - held.pos.x) / T, (restY - held.pos.y) / T + 0.5 * GRAVITY * T, (z - held.pos.z) / T)
    held.state = "falling"
    held.age = 0
  }

  private onGlassTriggered(e: InteractorEvent) {
    if (e.interactor.inputType === InteractorInputType.Mouse) {
      return // handled by onScreenPress
    }
    if (this.isHand(e)) {
      // Hands take food from the stand and drop or toss it through their own pinch events (below).
      return
    }
    // Mouse (editor) or another controller: a piece taken from the stand is tossed to the point that was hit.
    const info = e.interactor.targetHitInfo
    if (!info) {
      return
    }
    const local = this.worldToLocal(info.hit.position)
    for (const c of this.crumbs) {
      if (c.state === "cursor") {
        const T = 0.75
        const restY = c.baseScale.y * 0.5 + 0.3
        c.vel = new vec3((local.x - c.pos.x) / T, (restY - c.pos.y) / T + 0.5 * GRAVITY * T, (local.z - c.pos.z) / T)
        c.state = "falling"
        c.age = 0
        return
      }
    }
  }

  private onStandTriggered(e: InteractorEvent) {
    if (e.interactor.inputType === InteractorInputType.Mouse) {
      return // handled by onScreenPress
    }
    const hand = this.isHand(e)
    if (hand) {
      // Pinching at the stand from a distance also takes a piece.
      this.pickUp(hand, true)
      return
    }
    for (const c of this.crumbs) {
      if (c.state === "cursor") {
        return
      }
    }
    const c = this.spawnCrumb(new vec3(this.standX + this.dishX, this.standTop + 9, this.standZ + this.dishZ))
    if (c) {
      c.state = "cursor"
      this.playOne(this.handVoices, this.pickupTrack, 0.3, new vec3(this.standX, this.standTop + 6, this.standZ))
    }
  }

  private pinchPoint(handType: "left" | "right"): vec3 {
    const hand = IK.HandInputData.getHand(handType)
    return hand.indexTip.position.add(hand.thumbTip.position).uniformScale(0.5)
  }

  /** Pinch at the dish: a piece of bread comes away between thumb and finger and stays there until the pinch opens. */
  private pickUp(handType: "left" | "right", force: boolean = false) {
    for (const c of this.crumbs) {
      if (c.state === "held" && c.hand === handType) {
        return
      }
    }
    const at = this.worldToLocal(this.pinchPoint(handType))
    if (!force) {
      const dx = at.x - this.standX
      const dz = at.z - this.standZ
      if (dx * dx + dz * dz > 32 * 32 || Math.abs(at.y - (this.standTop + 6)) > 34) {
        return
      }
    }
    const c = this.spawnCrumb(at)
    if (c) {
      c.hand = handType
      this.handTrail[handType] = []
      this.playOne(this.handVoices, this.pickupTrack, 0.3, new vec3(this.standX, this.standTop + 6, this.standZ))
    }
  }

  /**
   * How the hand was moving when it threw. The wrist is measured, not the fingertips (they jump as the pinch
   * opens), and the fastest stretch of the last fifth of a second is taken, not the last frame: by the time
   * the pinch is seen to open the hand is already slowing down.
   */
  private throwVelocity(handType: "left" | "right"): vec3 {
    const trail = this.handTrail[handType]
    const now = getTime()
    let best = vec3.zero()
    let bestSpeed = 0
    for (let i = 0; i < trail.length; i++) {
      if (now - trail[i].t > 0.2) {
        continue
      }
      // against the sample about 50 ms after it, so one noisy frame does not decide the throw
      for (let j = i + 1; j < trail.length; j++) {
        const span = trail[j].t - trail[i].t
        if (span < 0.045) {
          continue
        }
        const v = trail[j].p.sub(trail[i].p).uniformScale(1 / span)
        if (v.length > bestSpeed) {
          bestSpeed = v.length
          best = v
        }
        break
      }
    }
    return best
  }

  /**
   * A throw that would come down just short of or just past a place is bent a little so that it lands inside:
   * nobody can judge four metres to a hand's breadth. A throw that is nowhere near is left alone.
   */
  private aimAssist(from: vec3, v: vec3): vec3 {
    const restY = 1.1
    // time to reach the floor
    const disc = v.y * v.y + 2 * GRAVITY * Math.max(0, from.y - restY)
    const T = (v.y + Math.sqrt(disc)) / GRAVITY
    if (!(T > 0.05)) {
      return v
    }
    const lx = from.x + v.x * T
    const lz = from.z + v.z * T
    let best: vec2 | null = null
    let bestMiss = 75
    for (const name of AREA_RING) {
      const c = this.areaCentre(name)
      const r = name === "hole" ? this.maxRadius * 0.7 : AREA_RADIUS
      const d = Math.sqrt((lx - c.x) * (lx - c.x) + (lz - c.y) * (lz - c.y))
      if (d <= r * 0.85) {
        return v // already well inside
      }
      const miss = d - r * 0.85
      if (miss < bestMiss) {
        bestMiss = miss
        // the nearest point comfortably inside
        const k = (r * 0.8) / d
        best = new vec2(c.x + (lx - c.x) * k, c.y + (lz - c.y) * k)
      }
    }
    if (!best) {
      return v
    }
    return new vec3((best.x - from.x) / T, v.y, (best.y - from.z) / T)
  }

  /**
   * A handful. An open hand held palm up is a cup: dipped into the dish it fills, a piece at a time, and the
   * pieces ride in the palm for as long as it stays level. Tip it, close it or drop it and they spill; flick it
   * and they are thrown together and scatter.
   */
  private updateCups(dt: number) {
    if (!this.placed) {
      return
    }
    for (const handType of ["left", "right"] as const) {
      const hand = IK.HandInputData.getHand(handType)
      const mine: Crumb[] = []
      for (const c of this.crumbs) {
        if (c.state === "cupped" && c.hand === handType) {
          mine.push(c)
        }
      }
      let cupped = false
      let palm = vec3.zero()
      if (hand && hand.isTracked() && !hand.isPinching()) {
        const w = hand.wrist.position
        // Out of the palm: the two knuckles and the wrist give its plane, and which hand it is gives the side.
        let n = hand.indexKnuckle.position.sub(w).cross(hand.pinkyKnuckle.position.sub(w))
        if (handType === "left") {
          n = n.uniformScale(-1)
        }
        const open = hand.middleTip.position.distance(w) > 9
        // Easier to keep than to make, so a tremble does not spill it.
        const level = n.length > 0.001 ? n.normalize().y : 0
        cupped = open && level > (mine.length > 0 ? 0.45 : 0.65)
        const centre = hand.getPalmCenter()
        palm = this.worldToLocal(centre ? centre : w)
      }
      if (cupped) {
        this.cupLost[handType] = 0
        const trail = this.handTrail[handType]
        const now = getTime()
        trail.push({p: this.worldToLocal(hand.wrist.position), t: now})
        while (trail.length > 0 && now - trail[0].t > 0.25) {
          trail.shift()
        }
        const dx = palm.x - (this.standX + this.dishX)
        const dz = palm.z - (this.standZ + this.dishZ)
        const atDish = dx * dx + dz * dz < 30 * 30 && palm.y > this.standTop - 12 && palm.y < this.standTop + 35
        if (atDish && mine.length < 6) {
          this.cupScoop[handType] += dt
          if (this.cupScoop[handType] > 0.28) {
            this.cupScoop[handType] = 0
            const c = this.spawnCrumb(palm)
            if (c) {
              c.state = "cupped"
              c.hand = handType
              mine.push(c)
              this.playOne(this.handVoices, this.pickupTrack, 0.3, new vec3(this.standX, this.standTop + 6, this.standZ))
            }
          }
        } else {
          this.cupScoop[handType] = 0.12
        }
        // Lifting the hand out of the dish is not a throw: the motion is only read once it is well clear.
        this.cupAway[handType] = atDish ? 0 : this.cupAway[handType] + dt
        // Four lie in the palm and the rest sit on top of them.
        for (let i = 0; i < mine.length; i++) {
          const top = i >= 4
          const a = (top ? 0.8 + (i - 4) * Math.PI : i * Math.PI * 0.5) + (handType === "left" ? 0.4 : 0)
          const r = top ? 1.1 : 2.3
          const want = new vec3(palm.x + Math.cos(a) * r, palm.y + (top ? 3.9 : 1.9), palm.z + Math.sin(a) * r)
          const c = mine[i]
          c.pos = c.pos.add(want.sub(c.pos).uniformScale(Math.min(1, dt * 22)))
          c.obj.getTransform().setLocalPosition(c.pos)
        }
        // A sharp lift of the hand throws the lot.
        if (mine.length > 0 && this.cupAway[handType] > 0.5) {
          const v = this.throwVelocity(handType)
          if (v.length > 170 && v.y > 50) {
            this.spill(handType, mine, v)
          }
        }
      } else if (mine.length > 0) {
        this.cupLost[handType] += dt
        if (this.cupLost[handType] > 0.12) {
          this.spill(handType, mine, this.throwVelocity(handType))
        }
      }
    }
  }

  /** The handful leaves the palm: dropped where it is, or thrown the way the hand was going, spreading as it flies. */
  private spill(handType: "left" | "right", pieces: Crumb[], v: vec3) {
    const speed = v.length
    for (const c of pieces) {
      c.state = "falling"
      c.hand = null
      c.age = 0
      if (speed < 35) {
        c.vel = new vec3((Math.random() - 0.5) * 14, 0, (Math.random() - 0.5) * 14)
        continue
      }
      let u = speed > 560 ? v.uniformScale(560 / speed) : v
      u = this.aimAssist(c.pos, u)
      const spread = 10 + speed * 0.05
      c.vel = new vec3(u.x + (Math.random() - 0.5) * spread, u.y + (Math.random() - 0.5) * spread * 0.6, u.z + (Math.random() - 0.5) * spread)
    }
    this.handTrail[handType] = []
    this.cupLost[handType] = 0
  }

  /** The pinch opens: the piece keeps the motion the hand had, so a flick of the wrist tosses it. */
  private letGo(handType: "left" | "right") {
    for (const c of this.crumbs) {
      if (c.state === "held" && c.hand === handType) {
        c.state = "falling"
        c.hand = null
        c.age = 0
        let v = this.throwVelocity(handType)
        const speed = v.length
        if (speed < 35) {
          // Simply let go of: it drops.
          v = vec3.zero()
        } else {
          if (speed > 560) {
            v = v.uniformScale(560 / speed)
          }
          v = this.aimAssist(c.pos, v)
        }
        c.vel = v
      }
    }
    this.handTrail[handType] = []
  }

  private worldToLocal(p: vec3): vec3 {
    return this.getTransform().getInvertedWorldTransform().multiplyPoint(p)
  }

  // ---------------------------------------------------------------- the hole

  /** Small seeded generator so the hole has the same outline every time. */
  private rnd(): number {
    let t = (this.seed += 0x6d2b79f5)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  private buildOutline() {
    this.seed = Math.floor(this.shapeSeed) * 7919 + 13
    const base = this.openingSize * 0.45
    const p1 = this.rnd() * 6.28
    const p2 = this.rnd() * 6.28
    const p3 = this.rnd() * 6.28
    // Coarse breaks every few samples (interpolated) plus a little grit on each sample,
    // so the edge reads as fractured chunks rather than a regular sawtooth.
    const coarse: number[] = []
    const flake: number[] = []
    const CHUNK = 4
    for (let i = 0; i < RIM_N / CHUNK; i++) {
      coarse.push((this.rnd() - 0.5) * 11)
      flake.push(this.rnd() < 0.3 ? 2 + this.rnd() * 5 : 0)
    }
    this.minRadius = 1e9
    this.maxRadius = 0
    for (let i = 0; i < RIM_N; i++) {
      const a = (i / RIM_N) * Math.PI * 2
      const lobes = 1 + 0.13 * Math.sin(2 * a + p1) + 0.1 * Math.sin(3 * a + p2) + 0.06 * Math.sin(5 * a + p3)
      const c0 = Math.floor(i / CHUNK)
      const c1 = (c0 + 1) % coarse.length
      const k = (i % CHUNK) / CHUNK
      const top = base * lobes + coarse[c0] * (1 - k) + coarse[c1] * k + (this.rnd() - 0.5) * 2.2
      const mid = top - (0.8 + this.rnd() * 3)
      const bot = mid - (2 + this.rnd() * 4.5)
      this.rimTop.push(top)
      this.rimMid.push(mid)
      this.rimBot.push(bot)
      // A thin chipped edge, with the odd shallow flake off the surface.
      this.lipOut.push(top + 0.5 + this.rnd() * 1.1 + flake[c0] * (1 - k) + flake[c1] * k)
      this.minRadius = Math.min(this.minRadius, bot)
    }
    // Each crack splits the rim: a wedge opens outward through the slab edge and the lip,
    // and the crack itself runs on from the tip of that wedge.
    const cracks = 7
    const wedge = [0.6, 4, 15, 4, 0.6]
    for (let j = 0; j < cracks; j++) {
      const ic = Math.floor(((j + 0.05 + this.rnd() * 0.9) / cracks) * RIM_N) % RIM_N
      this.crackAt.push(ic)
      const deep = 0.8 + this.rnd() * 0.5
      for (let d = -2; d <= 2; d++) {
        const i = (ic + d + RIM_N) % RIM_N
        const w = wedge[d + 2] * deep
        this.rimTop[i] += w
        this.rimMid[i] += w * 0.95
        this.rimBot[i] += w * 0.8
        if (Math.abs(d) <= 1) {
          this.lipOut[i] = this.rimTop[i] + (d === 0 ? 0.2 : 0.9)
        } else {
          this.lipOut[i] = Math.max(this.lipOut[i], this.rimTop[i] + 0.6)
        }
      }
    }
    for (let i = 0; i < RIM_N; i++) {
      this.maxRadius = Math.max(this.maxRadius, this.rimTop[i])
    }
  }

  /** Radius of an outline table in the direction `angle` (radians, measured from +X towards +Z). */
  private radiusAt(table: number[], angle: number): number {
    let f = (angle / (Math.PI * 2)) * RIM_N
    f = ((f % RIM_N) + RIM_N) % RIM_N
    const i = Math.floor(f)
    const k = f - i
    return table[i] * (1 - k) + table[(i + 1) % RIM_N] * k
  }

  private insideOutline(x: number, z: number, table: number[], margin: number): boolean {
    return Math.sqrt(x * x + z * z) <= this.radiusAt(table, Math.atan2(z, x)) - margin
  }

  /** Pulls a point back inside an outline; returns (x, z) as a vec2. */
  private clampToOutline(x: number, z: number, table: number[], margin: number): vec2 {
    const r = Math.sqrt(x * x + z * z)
    const max = Math.max(2, this.radiusAt(table, Math.atan2(z, x)) - margin)
    if (r <= max || r < 0.001) {
      return new vec2(x, z)
    }
    return new vec2((x / r) * max, (z / r) * max)
  }

  /** Repeatable pseudo-random number in 0..1 for a pair of integers (does not disturb the seeded outline). */
  private hash(i: number, k: number): number {
    const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453
    return x - Math.floor(x)
  }

  /** Smoothly varying 0..1 value round the rim. */
  private rimNoise(i: number, k: number): number {
    const c = 3
    const a = Math.floor(i / c)
    const f = (i % c) / c
    const n = Math.ceil(RIM_N / c)
    return this.hash(a % n, k) * (1 - f) + this.hash((a + 1) % n, k) * f
  }

  private tri(t: number): number {
    t -= Math.floor(t)
    return 1 - Math.abs(2 * t - 1)
  }

  /** Broken concrete seen in section: flecks of aggregate, uneven tone, a crisp pale top edge and a gentle falloff with depth. */
  private brokenFaceTexture(): Texture {
    const lattice = (x: number, y: number, k: number) => {
      const xi = Math.floor(x)
      const yi = Math.floor(y)
      const fx = x - xi
      const fy = y - yi
      const sx = fx * fx * (3 - 2 * fx)
      const sy = fy * fy * (3 - 2 * fy)
      const a = this.hash(xi + yi * 57, k)
      const b = this.hash(xi + 1 + yi * 57, k)
      const c = this.hash(xi + (yi + 1) * 57, k)
      const d = this.hash(xi + 1 + (yi + 1) * 57, k)
      return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
    }
    const CELLS = 80
    return this.makeTexture(256, (u, v, o) => {
      const tone = 0.9 + 0.2 * (lattice(u * 5, v * 5, 11) * 0.6 + lattice(u * 17, v * 17, 12) * 0.4)
      let fleck = 1
      let cool = 0
      const gx = u * CELLS
      const gy = v * CELLS
      const cx = Math.floor(gx)
      const cy = Math.floor(gy)
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const id = cx + i + (cy + j) * 131
          const pick = this.hash(id, 21)
          if (pick > 0.2) {
            continue
          }
          const px = cx + i + this.hash(id, 22)
          const py = cy + j + this.hash(id, 23)
          const r = 0.14 + this.hash(id, 24) * 0.3
          const ddx = (gx - px) * (0.7 + this.hash(id, 25) * 0.6)
          const ddy = gy - py
          if (ddx * ddx + ddy * ddy < r * r) {
            if (pick < 0.12) {
              fleck = 0.78
              cool = 1
            } else {
              fleck = 1.14
            }
          }
        }
      }
      const depth = v * FACE_SPAN
      const arris = depth < 0.4 ? 1.4 : 1
      const fall = 1 - 0.5 * this.smooth(0.3, 10, depth)
      const k = tone * fleck * arris * fall
      o[0] = 0.6 * k * (cool ? 0.95 : 1)
      o[1] = 0.53 * k * (cool ? 0.97 : 1)
      o[2] = 0.44 * k * (cool ? 1.03 : 1)
      o[3] = 1
    })
  }

  /** A band of broken face between two outlines with its own depth at every sample. */
  private wallBand(ra: number[], ya: number[], rb: number[], yb: number[], seed: number = 0) {
    // Every facet has its own corners, tone and diagonal, so the face reads as chipped planes
    // rather than two smooth ribbons.
    const verts: number[] = []
    const indices: number[] = []
    for (let i = 0; i < RIM_N; i++) {
      const j = (i + 1) % RIM_N
      const a0 = (i / RIM_N) * Math.PI * 2
      const a1 = (j / RIM_N) * Math.PI * 2
      const u0 = this.tri((i * 4.2) / (FACE_SPAN * 2) + this.hash(i, 31) * 0.08)
      const u1 = u0 + 0.06 + this.hash(i, 33 + seed) * 0.05
      // Shifting the facet up or down the depth shading gives each plane its own light.
      const shade = (this.hash(i, 71 + seed) - 0.5) * 0.22 + (this.hash(Math.floor(i / 3), 72 + seed) - 0.5) * 0.12
      const v = (y: number) => Math.max(0.03, Math.min(0.99, -y / FACE_SPAN + shade))
      const b = verts.length / 8
      verts.push(Math.cos(a0) * ra[i], ya[i], Math.sin(a0) * ra[i], 0, 1, 0, u0, v(ya[i]))
      verts.push(Math.cos(a0) * rb[i], yb[i], Math.sin(a0) * rb[i], 0, 1, 0, u0, v(yb[i]))
      verts.push(Math.cos(a1) * ra[j], ya[j], Math.sin(a1) * ra[j], 0, 1, 0, u1, v(ya[j]))
      verts.push(Math.cos(a1) * rb[j], yb[j], Math.sin(a1) * rb[j], 0, 1, 0, u1, v(yb[j]))
      if (this.hash(i, 73 + seed) > 0.5) {
        indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3)
      } else {
        indices.push(b, b + 2, b + 3, b, b + 3, b + 1)
      }
    }
    return {verts, indices}
  }

  /** A flat band lying on the floor between two outlines given as offsets beyond the lip. */
  private fadeMaterial(alpha: number): Material {
    const m = this.concreteMaterial.clone()
    const c = this.concreteMaterial.mainPass.baseColor
    m.mainPass.baseColor = new vec4(c.x, c.y, c.z, alpha)
    m.mainPass.blendMode = BlendMode.Normal
    m.mainPass.depthWrite = false
    m.mainPass.twoSided = true
    return m
  }

  /** Folds a floor coordinate back and forth across the clean part of the photo, so it never runs off it. */
  private fold(d: number): number {
    let t = d / (UV_SPAN * 2) + 0.5
    t -= Math.floor(t)
    return 1 - Math.abs(2 * t - 1)
  }

  private planarU(x: number): number {
    return UV_U0 + this.fold(x) * UV_DU
  }

  private planarV(z: number): number {
    return UV_V0 + this.fold(z) * UV_DV
  }

  private makeVisual(
    name: string,
    verts: number[],
    indices: number[],
    material: Material,
    order: number,
    twoSided: boolean,
    parent: SceneObject | null = null
  ): SceneObject | null {
    if (!material || indices.length === 0) {
      return null
    }
    const builder = new MeshBuilder([
      {name: "position", components: 3},
      {name: "normal", components: 3},
      {name: "texture0", components: 2}
    ])
    builder.topology = MeshTopology.Triangles
    builder.indexType = MeshIndexType.UInt16
    builder.appendVerticesInterleaved(verts)
    builder.appendIndices(indices)
    if (twoSided) {
      const back: number[] = []
      for (let i = 0; i < indices.length; i += 3) {
        back.push(indices[i], indices[i + 2], indices[i + 1])
      }
      builder.appendIndices(back)
    }
    builder.updateMesh()
    const obj = global.scene.createSceneObject(name)
    obj.setParent(parent ? parent : this.sceneObject)
    obj.layer = this.sceneObject.layer
    const visual = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    visual.mesh = builder.getMesh()
    visual.mainMaterial = material
    visual.setRenderOrder(order)
    return obj
  }

  /** A band between two outlines. `wall` maps the texture along the rim instead of flat onto the floor. */
  private ringBand(ra: number[], ya: number, rb: number[], yb: number, wall: boolean, va: number, vb: number) {
    const verts: number[] = []
    const indices: number[] = []
    for (let i = 0; i < RIM_N; i++) {
      const a = (i / RIM_N) * Math.PI * 2
      const cx = Math.cos(a)
      const cz = Math.sin(a)
      const t = i / RIM_N
      const tt = (t * 3) % 1
      const u = UV_U0 + UV_DU * (1 - Math.abs(2 * tt - 1))
      const ax = cx * ra[i]
      const az = cz * ra[i]
      const bx = cx * rb[i]
      const bz = cz * rb[i]
      verts.push(ax, ya, az, 0, 1, 0, wall ? u : this.planarU(ax), wall ? va : this.planarV(az))
      verts.push(bx, yb, bz, 0, 1, 0, wall ? u : this.planarU(bx), wall ? vb : this.planarV(bz))
      const j = (i + 1) % RIM_N
      indices.push(i * 2, j * 2, i * 2 + 1, i * 2 + 1, j * 2, j * 2 + 1)
    }
    return {verts, indices}
  }

  private buildHoleMeshes() {
    const far: number[] = []
    for (let i = 0; i < RIM_N; i++) {
      far.push(3000)
    }
    // Everything below the floor is hidden except through the hole.
    const occ = this.ringBand(this.rimTop, -0.2, far, -0.2, false, 0, 0)
    this.makeVisual("FloorOccluder", occ.verts, occ.indices, this.occluderMaterial, -100, true)

    // Broken slab edge: uneven facets, one material from the arris down.
    const face = this.brokenFaceTexture()
    this.faceMat = this.breakMaterial.clone()
    this.faceMat.mainPass.baseTex = face
    this.faceMat.mainPass.baseColor = new vec4(1, 1, 1, 1)
    this.grooveMat = this.crackWallMaterial.clone()
    this.grooveMat.mainPass.baseTex = face
    // A crack is a recess in shadow: clearly darker than the lit floor surface either side of it.
    this.grooveMat.mainPass.baseColor = new vec4(0.82, 0.8, 0.78, 1)
    this.grooveDarkMat = this.grooveMat.clone()
    // The slab is cracked right through: the core of every crack shows the sky below, like the hole itself.
    this.grooveDarkMat.mainPass.baseTex = this.makeTexture(4, (u, v, o) => {
      o[0] = 1
      o[1] = 1
      o[2] = 1
      o[3] = 1
    })
    this.grooveDarkMat.mainPass.baseColor = new vec4(0.62, 0.78, 0.95, 1)
    const yTop: number[] = []
    const yMid: number[] = []
    const yBot: number[] = []
    for (let i = 0; i < RIM_N; i++) {
      yTop.push(0)
      yMid.push(-SLAB_DEPTH * (0.1 + 0.3 * this.hash(i, 1) + 0.3 * this.rimNoise(i, 5)))
      yBot.push(-SLAB_DEPTH * (0.78 + 0.4 * this.rimNoise(i, 2)))
    }
    const upper = this.wallBand(this.rimTop, yTop, this.rimMid, yMid)
    this.makeVisual("SlabEdgeUpper", upper.verts, upper.indices, this.faceMat, 0, true)
    const lower = this.wallBand(this.rimMid, yMid, this.rimBot, yBot, 9)
    this.makeVisual("SlabEdgeLower", lower.verts, lower.indices, this.faceMat, 0, true)

    // Each crack runs on down the broken face as a dark split, so it reads as cutting through the slab
    // rather than stopping at the rim.
    const slitV: number[] = []
    const slitI: number[] = []
    for (const ic of this.crackAt) {
      const at = (i: number, r: number[], y: number[], f: number, pull: number) => {
        const j = (i + RIM_N) % RIM_N
        const c = (ic + RIM_N) % RIM_N
        const aj = (j / RIM_N) * Math.PI * 2
        const ac = (c / RIM_N) * Math.PI * 2
        const jx = Math.cos(aj) * (r[j] - pull)
        const jz = Math.sin(aj) * (r[j] - pull)
        const cx = Math.cos(ac) * (r[c] - pull)
        const cz = Math.sin(ac) * (r[c] - pull)
        return [cx + (jx - cx) * f, y[c] + (y[j] - y[c]) * f, cz + (jz - cz) * f]
      }
      const jit = 0.6 + 0.8 * this.hash(ic, 91)
      const pts = [
        at(ic + 1, this.rimTop, yTop, 0.42, 0.25),
        at(ic - 1, this.rimTop, yTop, 0.42, 0.25),
        at(ic + 1, this.rimMid, yMid, 0.2 * jit, 0.25),
        at(ic - 1, this.rimMid, yMid, 0.24 / jit, 0.25),
        at(ic, this.rimBot, yBot, 0, 0.25)
      ]
      const b0 = slitV.length / 8
      for (const q of pts) {
        slitV.push(q[0], q[1], q[2], 0, 1, 0, 0.5, 0.99)
      }
      slitI.push(b0, b0 + 1, b0 + 2, b0 + 2, b0 + 1, b0 + 3, b0 + 2, b0 + 3, b0 + 4)
    }
    const slitMat = this.faceMat.clone()
    slitMat.mainPass.baseColor = new vec4(0.22, 0.2, 0.18, 1)
    // (dark splits down the face were tried and read as smudges on an additive display)

    // Chipped lip lying on the real floor around the hole.
    const lip = this.ringBand(this.rimTop, 0.1, this.lipOut, 0.1, false, 0, 0)
    this.makeVisual("FloorLip", lip.verts, lip.indices, this.concreteMaterial, 2, true)

    // The pane, following the outline.
    const gv: number[] = [0, -0.15, 0, 0, 1, 0, 0.5, 0.5]
    const gi: number[] = []
    for (let i = 0; i < RIM_N; i++) {
      const a = (i / RIM_N) * Math.PI * 2
      const r = this.rimTop[i] - 0.3
      gv.push(Math.cos(a) * r, -0.15, Math.sin(a) * r, 0, 1, 0, 0.5, 0.5)
      gi.push(0, 1 + ((i + 1) % RIM_N), 1 + i)
    }
    this.makeVisual("GlassPane", gv, gi, this.glassMaterial, 50, false)

    // The lip fades out into the real floor instead of ending in a hard line.
    const edgeIn: number[] = []
    const edgeOut: number[] = []
    for (let i = 0; i < RIM_N; i++) {
      edgeOut.push(this.rimTop[i] - 0.3)
      edgeIn.push(this.rimTop[i] - 1.3)
    }
    // The lip thins away into the real floor over an uneven width, in the floor's own tone.
    this.fadeMats = [this.texMat(this.rampTexture(), new vec4(0.3, 0.27, 0.24, 0.32), BlendMode.Normal)]
    const lipFar: number[] = []
    for (let i = 0; i < RIM_N; i++) {
      const n = this.rimNoise(i, 40) * 0.75 + this.hash(i, 50) * 0.25
      lipFar.push(this.lipOut[i] + 0.4 + n * n * 4)
    }
    const feather = this.ringBand(this.lipOut, 0.1, lipFar, 0.1, true, 0.03, 0.97)
    this.makeVisual("FloorLipFeather", feather.verts, feather.indices, this.fadeMats[0], 1, true)

    // The cut edge of the pane catches a little light.
    const edge = this.ringBand(edgeIn, -0.12, edgeOut, -0.12, false, 0, 0)
    const edgeMat = this.crackMaterial.clone()
    edgeMat.mainPass.baseColor = new vec4(0.92, 0.98, 0.97, 0.45)
    edgeMat.mainPass.blendMode = BlendMode.Normal
    edgeMat.mainPass.depthWrite = false
    this.makeVisual("GlassEdge", edge.verts, edge.indices, edgeMat, 52, true)
    // A broader, fainter band inside it: the thickness of the pane seen at its edge.
    const softIn: number[] = []
    for (let i = 0; i < RIM_N; i++) {
      softIn.push(this.rimTop[i] - 3.2 - this.rimNoise(i, 60) * 2.5)
    }
    const soft = this.ringBand(softIn, -0.12, edgeIn, -0.12, false, 0, 0)
    const softMat = edgeMat.clone()
    softMat.mainPass.baseColor = new vec4(0.88, 0.96, 1, 0.1)
    this.makeVisual("GlassEdgeSoft", soft.verts, soft.indices, softMat, 51, true)

    this.buildCracks()
  }

  /**
   * Cracks running out across the floor, built as part of the same broken surface as the hole.
   * Each is a real groove cut into the floor: its mouth is the notch in the rim, its walls are the slab
   * edge carrying on outward and getting shallower, and the chipped lip and its soft edge run along both
   * sides. The groove is only visible through its own mouth (a depth mask drawn before the floor mask).
   */
  private buildCracks() {
    const lipV: number[] = []
    const lipI: number[] = []
    const fthV: number[] = []
    const fthI: number[] = []
    const maskV: number[] = []
    const maskI: number[] = []
    const capV: number[] = []
    const capI: number[] = []
    const upV: number[] = []
    const upI: number[] = []
    const loV: number[] = []
    const endV: number[] = []
    const endI: number[] = []
    const loI: number[] = []
    // Same mapping down the broken face as the slab edge round the hole.
    const vOf = (depth: number) => Math.min(0.99, depth / FACE_SPAN)
    const uOf = (dist: number) => this.tri(dist / (FACE_SPAN * 2))
    let crackId = 0
    type P = {x: number; y: number; z: number; u: number; v: number}
    const floorPt = (x: number, z: number, y: number): P => ({x, y, z, u: this.planarU(x), v: this.planarV(z)})
    const band = (verts: number[], indices: number[], a: P[], b: P[]) => {
      const start = verts.length / 8
      for (let k = 0; k < a.length; k++) {
        verts.push(a[k].x, a[k].y, a[k].z, 0, 1, 0, a[k].u, a[k].v)
        verts.push(b[k].x, b[k].y, b[k].z, 0, 1, 0, b[k].u, b[k].v)
        if (k > 0) {
          const i = start + k * 2
          indices.push(i - 2, i, i - 1, i - 1, i, i + 1)
        }
      }
    }
    type Start = {x: number; z: number; nx: number; nz: number; half: number} | null
    const crack = (
      x: number,
      z: number,
      heading: number,
      length: number,
      half: number,
      depth: number,
      level: number,
      mouth: Start
    ) => {
      const steps = level === 0 ? 16 : 9
      const cx: number[] = []
      const cz: number[] = []
      const hl: number[] = []
      const hr: number[] = []
      const ll: number[] = []
      const lr: number[] = []
      const dist: number[] = []
      let dir = heading
      let side = this.rnd() < 0.5 ? -1 : 1
      const forkAt = 3 + Math.floor(this.rnd() * (steps - 6))
      let run = 0
      for (let k = 0; k <= steps; k++) {
        const t = k / steps
        const w = half * (0.14 * (1 - t) + 0.86 * Math.pow(1 - t, 8)) + 0.05
        cx.push(x)
        cz.push(z)
        dist.push(run)
        if (k === 0) {
          hl.push(half)
          hr.push(half)
          ll.push(mouth ? 0.7 : 0.4)
          lr.push(mouth ? 0.7 : 0.4)
        } else {
          hl.push(w * (0.5 + this.rnd() * 1.0))
          hr.push(w * (0.5 + this.rnd() * 1.0))
          const fade = 0.3 + 0.7 * Math.pow(1 - t, 0.6)
          ll.push((0.06 + this.rnd() * 0.22 + (this.rnd() < 0.22 ? 0.5 + this.rnd() * 1.3 : 0)) * fade)
          lr.push((0.06 + this.rnd() * 0.22 + (this.rnd() < 0.22 ? 0.5 + this.rnd() * 1.3 : 0)) * fade)
        }
        if (level < 2 && k === forkAt && this.rnd() < (level === 0 ? 0.7 : 0.4)) {
          crack(
            x,
            z,
            dir - side * (0.5 + this.rnd() * 0.6),
            length * (0.22 + this.rnd() * 0.3),
            w * 0.8,
            depth * Math.pow(1 - t, 0.9) * 0.8,
            level + 1,
            null
          )
        }
        // Short straight runs with sharp turns, wandering about the overall heading.
        if (this.rnd() < 0.62) {
          side = -side
        }
        dir = k === 0 && mouth ? heading : heading + side * this.rnd() * this.rnd() * 0.95
        if (this.rnd() < 0.25) {
          heading += (this.rnd() - 0.5) * 0.5
        }
        let step = (length / steps) * (0.3 + this.rnd() * 1.4)
        if (k === 0 && mouth) {
          step = Math.max(step, 6)
        }
        x += Math.cos(dir) * step
        z += Math.sin(dir) * step
        run += step
      }
      const L: P[] = []
      const R: P[] = []
      const LL: P[] = []
      const RR: P[] = []
      const LM: P[] = []
      const LF: P[] = []
      const RM: P[] = []
      const RF: P[] = []
      crackId++
      const mL: P[] = []
      const mR: P[] = []
      const cL: P[] = []
      const cR: P[] = []
      const gL: P[] = []
      const gR: P[] = []
      const gLm: P[] = []
      const gRm: P[] = []
      const gB: P[] = []
      for (let k = 0; k <= steps; k++) {
        const t = k / steps
        // Edge of the groove follows every kink; the lip and its soft edge follow a slightly smoothed line.
        const side1 = (span: number) => {
          const a = Math.max(0, k - span)
          const b = Math.min(steps, k + span)
          let dx = cx[b] - cx[a]
          let dz = cz[b] - cz[a]
          const len = Math.sqrt(dx * dx + dz * dz) || 1
          return [-dz / len, dx / len]
        }
        let n = side1(1)
        let n2 = side1(2)
        if (k === 0 && mouth) {
          n = [mouth.nx, mouth.nz]
          n2 = n
        }
        const px = cx[k]
        const pz = cz[k]
        const lx = px + n[0] * hl[k]
        const lz = pz + n[1] * hl[k]
        const rx = px - n[0] * hr[k]
        const rz = pz - n[1] * hr[k]
        const llx = px + n2[0] * (hl[k] + ll[k])
        const llz = pz + n2[1] * (hl[k] + ll[k])
        const rrx = px - n2[0] * (hr[k] + lr[k])
        const rrz = pz - n2[1] * (hr[k] + lr[k])
        const taper = (0.3 + 0.7 * (1 - t)) * (level === 0 ? 1 : 0.6) * 0.35
        const fl1 = (0.3 + 1.6 * this.hash(k, crackId * 7 + 1)) * taper
        const fl2 = fl1 + (0.4 + 2.2 * this.hash(k, crackId * 7 + 2)) * taper
        const fr1 = (0.3 + 1.6 * this.hash(k, crackId * 7 + 3)) * taper
        const fr2 = fr1 + (0.4 + 2.2 * this.hash(k, crackId * 7 + 4)) * taper
        L.push(floorPt(lx, lz, 0.1))
        R.push(floorPt(rx, rz, 0.1))
        LL.push(floorPt(llx, llz, 0.1))
        RR.push(floorPt(rrx, rrz, 0.1))
        LM.push({x: llx, y: 0.1, z: llz, u: 0.5, v: 0.03})
        LF.push({x: llx + n2[0] * fl2, y: 0.1, z: llz + n2[1] * fl2, u: 0.5, v: 0.97})
        RM.push({x: rrx, y: 0.1, z: rrz, u: 0.5, v: 0.03})
        RF.push({x: rrx - n2[0] * fr2, y: 0.1, z: rrz - n2[1] * fr2, u: 0.5, v: 0.97})
        mL.push({x: lx, y: 0.12, z: lz, u: 0, v: 0})
        mR.push({x: rx, y: 0.12, z: rz, u: 0, v: 0})
        cL.push({x: lx, y: 0.14, z: lz, u: 0, v: 0})
        cR.push({x: rx, y: 0.14, z: rz, u: 0, v: 0})
        const d = Math.max(0.2, depth * Math.pow(1 - t, 0.9))
        const u = uOf(dist[k])
        const dm = d * 0.4
        gL.push({x: lx, y: 0.1, z: lz, u, v: vOf(1.2)})
        gR.push({x: rx, y: 0.1, z: rz, u, v: vOf(1.2)})
        gLm.push({x: lx + (px - lx) * 0.3, y: 0.1 - dm, z: lz + (pz - lz) * 0.4, u, v: vOf(1.2 + dm * 2)})
        gRm.push({x: rx + (px - rx) * 0.3, y: 0.1 - dm, z: rz + (pz - rz) * 0.4, u, v: vOf(1.2 + dm * 2)})
        gB.push({x: px, y: 0.1 - d, z: pz, u, v: 0.99})
      }
      band(lipV, lipI, LL, RR)
      band(fthV, fthI, LM, LF)
      band(fthV, fthI, RM, RF)
      if (mouth) {
        // The groove is closed where it meets the slab, so no sight line passes out through its end.
        const i0 = endV.length / 8
        for (const q of [gL[0], gR[0], gB[0]]) {
          endV.push(q.x, q.y, q.z, 0, 1, 0, q.u, 0.99)
        }
        endI.push(i0, i0 + 1, i0 + 2)
      }
      band(maskV, maskI, mL, mR)
      band(capV, capI, cL, cR)
      band(upV, upI, gL, gLm)
      band(upV, upI, gR, gRm)
      band(loV, loI, gLm, gB)
      band(loV, loI, gRm, gB)
    }
    const scale = this.openingSize / 180
    for (const ic of this.crackAt) {
      const a = (ic / RIM_N) * Math.PI * 2
      // The mouth is the notch itself: its two corners lie on the rim either side of the notch's point.
      const pt = (i: number) => {
        const j = (i + RIM_N) % RIM_N
        const b = (j / RIM_N) * Math.PI * 2
        return [Math.cos(b) * this.rimTop[j], Math.sin(b) * this.rimTop[j]]
      }
      const apex = pt(ic)
      const next = pt(ic + 1)
      const prev = pt(ic - 1)
      // The crack starts at the very tip of the rim's own wedge, so the hole's edge turns into the crack
      // with no separate piece sitting in the notch.
      const f = 0.07
      const l0 = [apex[0] + (next[0] - apex[0]) * f, apex[1] + (next[1] - apex[1]) * f]
      const r0 = [apex[0] + (prev[0] - apex[0]) * f, apex[1] + (prev[1] - apex[1]) * f]
      let nx = l0[0] - r0[0]
      let nz = l0[1] - r0[1]
      const w = Math.sqrt(nx * nx + nz * nz) || 1
      nx /= w
      nz /= w
      const u = this.rnd()
      let reach = (32 + u * u * 135) * scale
      // A crack heading for the food stand stops short of it.
      let off = a - Math.PI / 2
      off = Math.atan2(Math.sin(off), Math.cos(off))
      if (Math.abs(off) < 0.35) {
        reach = Math.min(reach, Math.max(12, this.standGap - 26))
      }
      crack((l0[0] + r0[0]) * 0.5, (l0[1] + r0[1]) * 0.5, a, reach, w * 0.5, SLAB_DEPTH, 0, {
        x: 0,
        z: 0,
        nx,
        nz,
        half: w * 0.5
      })
    }
    const mask = this.occluderMaterial.clone()
    mask.mainPass.twoSided = true
    mask.mainPass.colorMask = new vec4b(false, false, false, false)
    // Order matters: mouths, then the grooves seen through them, then the floor mask, then caps that
    // keep the lip and soft edge of any neighbouring break from being drawn across an open crack.
    this.makeVisual("CrackMouths", maskV, maskI, mask, -104, false)
    this.makeVisual("CrackWallsUpper", upV, upI, this.grooveMat, -103, false)
    this.makeVisual("CrackWallsLower", loV, loI, this.grooveDarkMat, -102, false)
    this.makeVisual("CrackEnds", endV, endI, this.grooveDarkMat, -102, true)
    this.makeVisual("CrackCaps", capV, capI, mask, -99, false)
    if (this.fadeMats.length) {
      // Fainter than the fade round the hole, so the cracks stay fine lines rather than glowing ones.
      const faint = this.texMat(this.rampTexture(), new vec4(0.3, 0.27, 0.24, 0.2), BlendMode.Normal)
      this.makeVisual("CrackFeather", fthV, fthI, faint, 1, true)
    }
    this.makeVisual("CrackLips", lipV, lipI, this.concreteMaterial, 2, true)
  }

  // ---------------------------------------------------------------- look

  private makeTexture(size: number, fill: (u: number, v: number, out: number[]) => void): Texture {
    const tex = ProceduralTextureProvider.create(size, size, Colorspace.RGBA)
    const data = new Uint8Array(size * size * 4)
    const px = [0, 0, 0, 0]
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        fill((x + 0.5) / size, (y + 0.5) / size, px)
        const o = (y * size + x) * 4
        data[o] = Math.max(0, Math.min(255, px[0] * 255))
        data[o + 1] = Math.max(0, Math.min(255, px[1] * 255))
        data[o + 2] = Math.max(0, Math.min(255, px[2] * 255))
        data[o + 3] = Math.max(0, Math.min(255, px[3] * 255))
      }
    }
    ;(tex.control as ProceduralTextureProvider).setPixels(0, 0, size, size, data)
    return tex
  }

  private smooth(a: number, b: number, x: number): number {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)
  }

  /** A textured, unlit, see-through material made from the concrete one. */
  private texMat(tex: Texture, color: vec4, blend: BlendMode): Material {
    const m = this.concreteMaterial.clone()
    m.mainPass.baseTex = tex
    m.mainPass.baseColor = color
    m.mainPass.blendMode = blend
    m.mainPass.depthWrite = false
    m.mainPass.twoSided = true
    return m
  }

  /** Opaque at one side, clear at the other. */
  private rampTexture(): Texture {
    return this.makeTexture(32, (u, v, o) => {
      const a = 1 - this.smooth(0, 1, v)
      o[0] = 1
      o[1] = 1
      o[2] = 1
      o[3] = a
    })
  }

  private glow(r: number, g: number, b: number, strength: number): Material {
    return this.texMat(this.glowTex, new vec4(r * strength, g * strength, b * strength, 1), BlendMode.Add)
  }

  private buildLook() {
    // Soft round glow, used for the food, its sparks and the lights mirrored in the pane.
    this.glowTex = this.makeTexture(64, (u, v, o) => {
      const r = Math.min(1, Math.sqrt((u - 0.5) * (u - 0.5) + (v - 0.5) * (v - 0.5)) * 2)
      const f = Math.pow(1 - r, 2.2)
      o[0] = f
      o[1] = f
      o[2] = f
      o[3] = f
    })
    const b = new MeshBuilder([
      {name: "position", components: 3},
      {name: "normal", components: 3},
      {name: "texture0", components: 2}
    ])
    b.topology = MeshTopology.Triangles
    b.indexType = MeshIndexType.UInt16
    b.appendVerticesInterleaved([-0.5, -0.5, 0, 0, 0, 1, 0, 0, 0.5, -0.5, 0, 0, 0, 1, 1, 0, 0.5, 0.5, 0, 0, 0, 1, 1, 1, -0.5, 0.5, 0, 0, 0, 1, 0, 1])
    b.appendIndices([0, 1, 2, 0, 2, 3])
    b.updateMesh()
    this.quadMesh = b.getMesh()
    this.moteHaloMat = this.glow(1, 0.72, 0.3, 1)
    this.moteCoreMat = this.flat(1, 0.82, 0.42)
    this.contactMat = this.glow(0.85, 0.93, 1, 0.13)
  }

  private quadObject(name: string, parent: SceneObject, material: Material, order: number): SceneObject {
    const o = global.scene.createSceneObject(name)
    o.setParent(parent)
    o.layer = this.sceneObject.layer
    const v = o.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    v.mesh = this.quadMesh
    v.mainMaterial = material
    v.setRenderOrder(order)
    return o
  }

  /** A small light: a pale core inside a soft halo that always faces the viewer and breathes slowly. */
  private makeMote(parent: SceneObject, name: string, size: number): {obj: SceneObject; halo: SceneObject} {
    const obj = global.scene.createSceneObject(name)
    obj.setParent(parent)
    obj.layer = this.sceneObject.layer
    const v = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    v.mesh = this.crumbMesh
    v.mainMaterial = this.moteCoreMat
    v.setRenderOrder(60)
    obj.getTransform().setLocalScale(new vec3(size, size, size))
    const halo = this.quadObject("Halo", obj, this.moteHaloMat, 61)
    halo.getTransform().setLocalScale(new vec3(7, 7, 7))
    this.billboards.push(halo)
    this.pulses.push({obj: halo, size: 7, phase: Math.random() * 6.28})
    return {obj, halo}
  }

  private spawnSpark(pos: vec3, vel: vec3, life: number, size: number) {
    if (this.sparks.length >= 70 || !this.crumbsRoot) {
      return
    }
    const obj = this.quadObject("Spark", this.crumbsRoot, this.moteHaloMat, 62)
    obj.getTransform().setLocalPosition(pos)
    obj.getTransform().setLocalScale(new vec3(size, size, size))
    this.billboards.push(obj)
    this.sparks.push({obj, pos, vel, life, max: life, size})
  }

  /** A ring of light spreading on the pane where food comes to rest. */
  private spawnRipple(pos: vec3) {
    if (this.ripples.length >= 4 || !this.crumbsRoot) {
      return
    }
    const mat = this.glow(1, 0.8, 0.45, 0.34)
    const obj = this.quadObject("Ripple", this.crumbsRoot, mat, 59)
    obj.getTransform().setLocalPosition(new vec3(pos.x, 0.25, pos.z))
    obj.getTransform().setLocalRotation(quat.angleAxis(-Math.PI / 2, vec3.right()))
    this.ripples.push({obj, mat, age: 0})
  }

  private updateGlowFx(dt: number) {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i]
      s.life -= dt
      if (s.life <= 0) {
        s.obj.destroy()
        this.sparks.splice(i, 1)
        continue
      }
      s.vel = s.vel.uniformScale(Math.max(0, 1 - dt * 1.8))
      s.pos = s.pos.add(s.vel.uniformScale(dt))
      const k = s.life / s.max
      const sc = s.size * k * (2 - k)
      s.obj.getTransform().setLocalPosition(s.pos)
      s.obj.getTransform().setLocalScale(new vec3(sc, sc, sc))
    }
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i]
      r.age += dt
      const k = r.age / 0.9
      if (k >= 1) {
        r.obj.destroy()
        this.ripples.splice(i, 1)
        continue
      }
      const sc = 8 + 34 * (1 - (1 - k) * (1 - k))
      const f = 0.5 * (1 - k) * (1 - k)
      r.obj.getTransform().setLocalScale(new vec3(sc, sc, sc))
      r.mat.mainPass.baseColor = new vec4(f, 0.8 * f, 0.45 * f, 1)
    }
    // The cloud layer nearer the pane drifts a little faster than the sky far below.
    if (this.cloudLayer) {
      this.cloudShift = (this.cloudShift + dt * 11) % 1800
      this.cloudLayer.getTransform().setLocalPosition(new vec3(this.cloudShift, -1200, this.cloudShift * 0.35))
    }
  }

  /** Every frame, in real time: glows face the viewer and the pane mirrors more at a glancing angle. */
  private updateLook() {
    if (!this.camera) {
      return
    }
    const camT = this.camera.getTransform()
    const rot = camT.getWorldRotation()
    const t = getTime()
    for (let i = this.billboards.length - 1; i >= 0; i--) {
      const o = this.billboards[i]
      if (isNull(o)) {
        this.billboards.splice(i, 1)
        continue
      }
      o.getTransform().setWorldRotation(rot)
    }
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i]
      if (isNull(p.obj)) {
        this.pulses.splice(i, 1)
        continue
      }
      const sc = p.size * (1 + 0.11 * Math.sin(t * 1.7 + p.phase))
      p.obj.getTransform().setLocalScale(new vec3(sc, sc, sc))
    }
    if (this.glassMaterial) {
      const eye = this.worldToLocal(camT.getWorldPosition())
      const len = Math.max(1, eye.length)
      const cos = Math.max(0, Math.min(1, eye.y / len))
      const fres = Math.pow(1 - cos, 3)
      this.glassMaterial.mainPass.baseColor = new vec4(0.86, 0.93, 1, 0.08 + 0.36 * fres)
    }
  }

  /** Depth below the pane: haze toward the distance, a nearer layer of thin cloud, and the room's lights mirrored faintly. */
  private buildSkyDepth() {
    const flat = quat.angleAxis(-Math.PI / 2, vec3.right())
    const hazeTex = this.makeTexture(64, (u, v, o) => {
      const r = Math.sqrt((u - 0.5) * (u - 0.5) + (v - 0.5) * (v - 0.5)) * 2
      o[0] = 1
      o[1] = 1
      o[2] = 1
      o[3] = this.smooth(0.07, 0.55, r)
    })
    const haze = this.quadObject("SkyHaze", this.sceneObject, this.texMat(hazeTex, new vec4(0.8, 0.88, 0.97, 0.7), BlendMode.Normal), 1)
    haze.getTransform().setLocalPosition(new vec3(0, -(SKY_DEPTH - 40), 0))
    haze.getTransform().setLocalRotation(flat)
    haze.getTransform().setLocalScale(new vec3(SKY_DEPTH * 13.8, SKY_DEPTH * 13.8, 1))

    // The sky itself lies far below, so it barely shifts against the rim of the hole as the head moves, the way
    // real sky does; its clouds are drawn small, and the camera is let see that far.
    for (let i = 0; i < this.sceneObject.getChildrenCount(); i++) {
      const child = this.sceneObject.getChild(i)
      if (child.name !== "Sky") {
        continue
      }
      child.getTransform().setLocalPosition(new vec3(0, -SKY_DEPTH, 0))
      child.getTransform().setLocalScale(new vec3(SKY_DEPTH * 14, 1, SKY_DEPTH * 14))
      const v = child.getComponent("Component.RenderMeshVisual") as RenderMeshVisual
      if (v && v.mainMaterial) {
        const pass = v.mainMaterial.mainPass as any
        pass.uv2Scale = new vec2(30, 30)
      }
    }
    if (this.camera) {
      const cam = this.camera.getComponent("Component.Camera") as Camera
      if (cam && cam.far < SKY_DEPTH * 12) {
        cam.far = SKY_DEPTH * 12
      }
    }

    // Thin cloud, repeating without seams.
    const P = [4, 8, 16, 32]
    const hash = (x: number, y: number, p: number) => {
      const n = Math.sin(((x % p) + p) % p * 127.1 + (((y % p) + p) % p) * 311.7 + p * 17.3) * 43758.5453
      return n - Math.floor(n)
    }
    const noise = (u: number, v: number, p: number) => {
      const x = u * p
      const y = v * p
      const xi = Math.floor(x)
      const yi = Math.floor(y)
      const fx = this.smooth(0, 1, x - xi)
      const fy = this.smooth(0, 1, y - yi)
      const a = hash(xi, yi, p)
      const b = hash(xi + 1, yi, p)
      const c = hash(xi, yi + 1, p)
      const d = hash(xi + 1, yi + 1, p)
      return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
    }
    const cloudTex = this.makeTexture(128, (u, v, o) => {
      let f = 0
      let w = 0.5
      for (const p of P) {
        f += noise(u, v, p) * w
        w *= 0.5
      }
      o[0] = 1
      o[1] = 1
      o[2] = 1
      o[3] = this.smooth(0.5, 0.78, f / 0.9375)
    })
    const verts: number[] = []
    const indices: number[] = []
    const N = 6
    const S = 900
    for (let ix = 0; ix < N; ix++) {
      for (let iz = 0; iz < N; iz++) {
        const x0 = (ix - N / 2) * S - S
        const z0 = (iz - N / 2) * S - S
        const n = verts.length / 8
        verts.push(x0, 0, z0, 0, 1, 0, 0, 0, x0 + S, 0, z0, 0, 1, 0, 1, 0, x0 + S, 0, z0 + S, 0, 1, 0, 1, 1, x0, 0, z0 + S, 0, 1, 0, 0, 1)
        indices.push(n, n + 1, n + 2, n, n + 2, n + 3)
      }
    }
    this.cloudLayer = this.makeVisual("SkyCloudLayer", verts, indices, this.texMat(cloudTex, new vec4(1, 0.99, 0.96, 0.4), BlendMode.Normal), 2, true)
    this.cloudLayer.getTransform().setLocalScale(new vec3(2, 1, 2))

    // Ceiling lights mirrored in the pane: they sit as far below it as the lights hang above the floor.
    const lightMat = this.glow(0.9, 0.95, 1, 0.14)
    const spots = [
      [-45, 40, 95],
      [75, -70, 80],
      [5, -170, 110],
      [-10, -40, 250]
    ]
    for (const sp of spots) {
      const o = this.quadObject("LightReflection", this.sceneObject, lightMat, 3)
      o.getTransform().setLocalPosition(new vec3(sp[0], -380, sp[1]))
      o.getTransform().setLocalRotation(flat)
      o.getTransform().setLocalScale(new vec3(sp[2], sp[2], 1))
    }
  }

  // ---------------------------------------------------------------- food stand

  private flat(r: number, g: number, b: number): Material {
    const m = this.crackMaterial.clone()
    m.mainPass.baseColor = new vec4(r, g, b, 1)
    return m
  }

  /** One rectangle (a, b, c, d in order round its edge). */
  private quad(verts: number[], indices: number[], a: number[], b: number[], c: number[], d: number[]) {
    const n = verts.length / 8
    for (const p of [a, b, c, d]) {
      verts.push(p[0], p[1], p[2], 0, 1, 0, 0.5, 0.5)
    }
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }

  /** The four upright faces of a box between two heights. */
  private boxSides(verts: number[], indices: number[], hx: number, hz: number, y0: number, y1: number) {
    const c = [
      [-hx, -hz],
      [hx, -hz],
      [hx, hz],
      [-hx, hz]
    ]
    for (let i = 0; i < 4; i++) {
      const p = c[i]
      const q = c[(i + 1) % 4]
      this.quad(verts, indices, [p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]])
    }
  }

  /**
   * A plain pedestal on the viewer's side of the hole with a dish of bread and a small card.
   * Flat colours, lit as if from above: the top is brightest and the sides fall off downward.
   */
  /** The food stand is the middle of the Lens; the paper birds have the floor on the far side of it from the hole. */
  private buildPaperBirds() {
    if (!this.pigeonPrefab) {
      return
    }
    const root = global.scene.createSceneObject("PaperBirds")
    root.setParent(this.sceneObject)
    root.layer = this.sceneObject.layer
    // Paper: off-white, with a little unevenness so it is not one flat patch of light.
    const tex = this.makeTexture(32, (u, v, out) => {
      const g = 0.9 + 0.1 * Math.sin(u * 37) * Math.sin(v * 29)
      out[0] = g
      out[1] = g
      out[2] = g * 0.97
      out[3] = 1
    })
    const mat = this.texMat(tex, new vec4(0.96, 0.95, 0.9, 1), BlendMode.Disabled)
    mat.mainPass.depthWrite = true
    this.paper = new PaperBirds(root, this.pigeonPrefab, mat, this.pigeonScale)
    const at = this.areaCentre("paper")
    this.paper.x = at.x
    this.paper.z = at.y
    this.paper.radius = AREA_RADIUS
  }

  /** Pigeons hanging still in the air in a grid, on the opposite side of the stand from the sky birds. */
  private buildGolconda() {
    if (!this.pigeonPrefab) {
      return
    }
    const root = global.scene.createSceneObject("Golconda")
    root.setParent(this.sceneObject)
    root.layer = this.sceneObject.layer
    const g = new Golconda(root, this.pigeonPrefab, this.pigeonScale)
    // To the left of the feeder, all facing it. Nothing is there until food is first picked up.
    const at = this.areaCentre("golconda")
    g.x = at.x
    g.z = at.y
    g.radius = AREA_RADIUS
    g.heading = Math.atan2(this.standX - g.x, this.standZ - g.z)
    this.golconda = g
  }

  /** Birds with the sky showing through them, circling over the floor to one side of the food stand. */
  private buildSkyBirds() {
    if (!this.pigeonPrefab || !SKY_BIRD_MATERIAL) {
      return
    }
    const root = global.scene.createSceneObject("SkyBirds")
    root.setParent(this.sceneObject)
    root.layer = this.sceneObject.layer
    // A Magritte sky: clear blue, paler lower down, with round white clouds.
    const puffs: number[][] = []
    for (let i = 0; i < 11; i++) {
      const cx = this.hash(i, 71)
      const cy = 0.12 + 0.76 * this.hash(i, 72)
      const w = 0.07 + 0.07 * this.hash(i, 73)
      for (let k = 0; k < 5; k++) {
        puffs.push([cx + (k - 2) * w * 0.55, cy + (k % 2 === 0 ? 0.012 : -0.018) - (k === 2 ? 0.02 : 0), w * (k === 2 ? 0.62 : 0.45)])
      }
    }
    const tex = this.makeTexture(256, (u, v, out) => {
      let cloud = 0
      for (const p of puffs) {
        // wraps across the left and right edges
        let dx = Math.abs(u - p[0])
        dx = Math.min(dx, 1 - dx)
        const dy = (v - p[1]) * 1.6
        const d = Math.sqrt(dx * dx + dy * dy) / p[2]
        cloud = Math.max(cloud, 1 - this.smooth(0.55, 1, d))
      }
      const r = 0.3 + 0.3 * v
      const g = 0.56 + 0.24 * v
      const b = 0.93 + 0.05 * v
      out[0] = r + (1 - r) * cloud
      out[1] = g + (0.99 - g) * cloud
      out[2] = b + (0.97 - b) * cloud
      out[3] = 1
    })
    const mat = SKY_BIRD_MATERIAL.clone()
    mat.mainPass.baseTex = tex
    mat.mainPass.baseColor = new vec4(1, 1, 1, 1)
    // Camouflage: the birds are clear as glass, so whatever is behind them shows through, and only a faint
    // sheen of sky gives their shape away.
    mat.mainPass.blendMode = BlendMode.Add
    mat.mainPass.baseColor = new vec4(0.3, 0.32, 0.36, 1)
    mat.mainPass.depthWrite = true
    this.sky = new SkyBirds(root, this.pigeonPrefab, mat, this.pigeonScale)
    // To the right of the feeder. They fly in when food is first picked up.
    const at = this.areaCentre("sky")
    this.sky.x = at.x
    this.sky.z = at.y
    this.sky.radius = AREA_RADIUS
  }

  /** A surface of revolution about the up axis: `profile` is a list of [radius, height] from bottom to top. */
  private lathe(profile: number[][], verts: number[], indices: number[], v0: number = 0, v1: number = 1) {
    const N = 40
    const base = verts.length / 8
    for (let k = 0; k < profile.length; k++) {
      const a = profile[Math.max(0, k - 1)]
      const b = profile[Math.min(profile.length - 1, k + 1)]
      // outward normal of the profile line
      let nr = b[1] - a[1]
      let ny = -(b[0] - a[0])
      const nl = Math.sqrt(nr * nr + ny * ny) || 1
      nr /= nl
      ny /= nl
      for (let i = 0; i <= N; i++) {
        const t = (i / N) * Math.PI * 2
        const c = Math.cos(t)
        const sn = Math.sin(t)
        verts.push(c * profile[k][0], profile[k][1], sn * profile[k][0], c * nr, ny, sn * nr, i / N, v0 + ((v1 - v0) * k) / (profile.length - 1))
      }
    }
    for (let k = 0; k < profile.length - 1; k++) {
      for (let i = 0; i < N; i++) {
        const p = base + k * (N + 1) + i
        const q = p + N + 1
        indices.push(p, q, p + 1, p + 1, q, q + 1)
      }
    }
  }

  /** Paint for a round object: lit from one side, so it reads as round on an unlit material. */
  private roundPaint(r: number, g: number, b: number): Material {
    if (!this.roundTex) {
      this.roundTex = this.makeTexture(64, (u, v, out) => {
        const side = 0.5 + 0.5 * Math.cos((u - 0.18) * Math.PI * 2)
        const l = 0.5 + 0.5 * side * side + 0.08 * v
        out[0] = l
        out[1] = l
        out[2] = l
        out[3] = 1
      })
    }
    const m = this.texMat(this.roundTex, new vec4(r, g, b, 1), BlendMode.Disabled)
    m.mainPass.depthWrite = true
    return m
  }

  /**
   * The feeder: a round bowl on a turned column, the same from every side, with the words running round the
   * outside of the bowl three times so they can be read from wherever one stands.
   */
  private buildStand() {
    // The viewer starts on +Z; the stand sits to the right of the path to the hole, within reach of its edge.
    // The feeder is the middle of everything: straight ahead of the viewer, just short of the hole. The hole
    // lies beyond it and the other three areas lie to its left, its right and behind where the viewer starts,
    // far enough round that only one is in view at a time.
    this.standX = 0
    this.standZ = AREA_SPREAD

    const root = global.scene.createSceneObject("FoodStand")
    root.setParent(this.sceneObject)
    root.layer = this.sceneObject.layer
    root.getTransform().setLocalPosition(new vec3(this.standX, 0, this.standZ))

    const RIM = STAND_TOP + 2 // top edge of the bowl
    const FLOOR = RIM - 7 // inside of the bowl, where the food lies
    const R = BOWL_R
    this.standTop = FLOOR
    this.dishX = 0
    this.dishZ = 0

    // Foot and column.
    const col: number[] = []
    const colI: number[] = []
    this.lathe(
      [
        [17, 0],
        [17, 2.2],
        [14.5, 3.4],
        [9, 5],
        [6.2, 9],
        [5.2, 24],
        [6.4, 40],
        [5.2, 56],
        [5.6, 70],
        [8.5, 76],
        [13, 79.5]
      ],
      col,
      colI
    )
    this.makeVisual("StandColumn", col, colI, this.roundPaint(0.74, 0.66, 0.54), 5, true, root)

    // Bowl: underside curving up to an upright wall, a rounded lip, then the inside.
    const under: number[] = []
    const underI: number[] = []
    this.lathe(
      [
        [12, 79.5],
        [17.5, 80.6],
        [20.8, 82.6],
        [R, 84.6]
      ],
      under,
      underI
    )
    this.makeVisual("BowlUnder", under, underI, this.roundPaint(0.5, 0.57, 0.68), 5, true, root)
    const lip: number[] = []
    const lipI: number[] = []
    this.lathe(
      [
        [R, RIM - 0.6],
        [R - 0.5, RIM],
        [R - 1.6, RIM],
        [R - 2.1, RIM - 0.7]
      ],
      lip,
      lipI
    )
    this.makeVisual("BowlLip", lip, lipI, this.roundPaint(0.66, 0.72, 0.82), 6, true, root)
    const inner: number[] = []
    const innerI: number[] = []
    this.lathe(
      [
        [R - 2.1, RIM - 0.7],
        [R - 3.4, FLOOR + 1.6],
        [R - 6, FLOOR + 0.3],
        [0.01, FLOOR]
      ],
      inner,
      innerI
    )
    this.makeVisual("BowlInside", inner, innerI, this.flat(0.3, 0.36, 0.46), 6, true, root)

    // The label: a cream band right round the wall of the bowl, edged in brown.
    const BAND_LO = 84.6
    const BAND_HI = RIM - 0.6
    const band: number[] = []
    const bandI: number[] = []
    this.lathe(
      [
        [R, BAND_LO],
        [R, BAND_HI]
      ],
      band,
      bandI
    )
    this.makeVisual("BowlLabel", band, bandI, this.roundPaint(0.97, 0.9, 0.7), 6, true, root)
    const edge: number[] = []
    const edgeI: number[] = []
    this.lathe(
      [
        [R + 0.05, BAND_LO],
        [R + 0.05, BAND_LO + 0.35]
      ],
      edge,
      edgeI
    )
    this.lathe(
      [
        [R + 0.05, BAND_HI - 0.35],
        [R + 0.05, BAND_HI]
      ],
      edge,
      edgeI
    )
    this.makeVisual("BowlLabelEdge", edge, edgeI, this.flat(0.3, 0.18, 0.09), 7, true, root)

    // The words, a word at a time, each lying against the curve. Both lines start together, three times round.
    const lines = [this.signLine1, this.signLine2]
    const lineH = (BAND_HI - BAND_LO - 1.3) / lines.length
    const COPIES = 3
    const width = (w: string) => {
      let n = 0
      for (let i = 0; i < w.length; i++) {
        const ch = w.charAt(i)
        n += "il.,'!:;".indexOf(ch) >= 0 ? 0.45 : "tfrjI".indexOf(ch) >= 0 ? 0.62 : "mwMW".indexOf(ch) >= 0 ? 1.35 : ch >= "A" && ch <= "Z" ? 1.15 : 0.9
      }
      return n
    }
    const SPACE = 0.55
    for (let li = 0; li < lines.length; li++) {
      const words = lines[li].split(" ").filter((w) => w.length > 0)
      let total = 0
      for (const w of words) {
        total += width(w) + SPACE
      }
      // One copy takes a third of the way round, less a pause before the next.
      const span = ((Math.PI * 2) / COPIES) * 0.64
      const y = BAND_HI - 0.65 - lineH * (li + 0.5)
      for (let c = 0; c < COPIES; c++) {
        let at = (c / COPIES) * Math.PI * 2 - span / 2
        for (const w of words) {
          const wa = (width(w) / total) * span
          const theta = at + wa / 2
          at += ((width(w) + SPACE) / total) * span
          const o = global.scene.createSceneObject("LabelWord")
          o.setParent(root)
          o.layer = this.sceneObject.layer
          const ot = o.getTransform()
          ot.setLocalPosition(new vec3(Math.sin(theta) * (R + 0.12), y, Math.cos(theta) * (R + 0.12)))
          ot.setLocalRotation(quat.angleAxis(theta, vec3.up()))
          const text = o.createComponent("Component.Text") as Text
          if (this.signFont) {
            text.font = this.signFont
          }
          text.text = w
          text.horizontalAlignment = HorizontalAlignment.Center
          text.verticalAlignment = VerticalAlignment.Center
          // Wide enough that only the height limits the size, so every word comes out the same size.
          text.worldSpaceRect = Rect.create(-14, 14, -lineH / 2, lineH / 2)
          text.sizeToFit = true
          text.depthTest = true
          text.textFill.color = new vec4(0.1, 0.05, 0.02, 1)
          text.setRenderOrder(8)
        }
      }
    }

    // A small cluster of lights in the bowl, and their glow on the bowl itself.
    const pile = [
      [-3.5, 0, 1.5, 1.5],
      [2.5, 0, 0.5, 1.7],
      [0, 0, 5.5, 1.4],
      [-1, 0, -2.5, 1.5],
      [4.5, 0, 4.5, 1.3],
      [-5, 0, -3, 1.3],
      [0.5, 1.6, 2, 1.5]
    ]
    for (const b of pile) {
      const m = this.makeMote(root, "FoodLight", b[3])
      m.obj.getTransform().setLocalPosition(new vec3(b[0], FLOOR + 1.8 + b[1], b[2] - 1.5))
    }
    const pool = this.quadObject("DishGlow", root, this.glow(1, 0.78, 0.4, 0.35), 58)
    pool.getTransform().setLocalPosition(new vec3(0, FLOOR + 0.5, 0))
    pool.getTransform().setLocalRotation(quat.angleAxis(-Math.PI / 2, vec3.right()))
    pool.getTransform().setLocalScale(new vec3(34, 34, 1))

    // Reaching, pointing or clicking at the bowl takes a piece.
    const touch = global.scene.createSceneObject("StandTouch")
    touch.setParent(root)
    touch.getTransform().setLocalPosition(new vec3(0, RIM + 2, 0))
    const collider = touch.createComponent("Physics.ColliderComponent") as ColliderComponent
    const shape = Shape.createBoxShape()
    shape.size = new vec3(R * 2 + 4, 18, R * 2 + 4)
    collider.shape = shape
    const interactable = touch.createComponent(Interactable.getTypeName()) as Interactable
    interactable.onInteractorTriggerStart.add((e: InteractorEvent) => this.onStandTriggered(e))
  }

  private findChild(o: SceneObject, name: string): SceneObject | null {
    if (o.name === name) {
      return o
    }
    for (let i = 0; i < o.getChildrenCount(); i++) {
      const r = this.findChild(o.getChild(i), name)
      if (r) {
        return r
      }
    }
    return null
  }

  /** A few fragments of the broken floor lying round the hole, clear of the pane and of the way up to it. */
  private buildRubble() {
    if (!this.rubblePrefab) {
      return
    }
    const holder = global.scene.createSceneObject("Rubble")
    holder.setParent(this.sceneObject)
    const inst = this.rubblePrefab.instantiate(holder)
    const toWorld = this.sceneObject.getTransform().getWorldTransform()
    // angle round the hole (degrees; the viewer arrives from 90) and distance beyond the lip, cm
    const spots = [
      [200, 4],
      [236, 11],
      [300, 3],
      [332, 20],
      [158, 6],
      [22, 26],
      [263, 5]
    ]
    let tinted: Material | null = null
    for (let i = 0; i < spots.length; i++) {
      const node = this.findChild(inst, "Rubble_0" + (i + 1))
      if (!node) {
        continue
      }
      // Toned to the sandy break colour of the slab rather than bright white.
      try {
        const rmv = node.getComponent("Component.RenderMeshVisual") as RenderMeshVisual
        if (!tinted) {
          tinted = rmv.mainMaterial.clone()
          ;(tinted.mainPass as any).baseColorFactor = new vec4(0.72, 0.66, 0.57, 1)
        }
        rmv.mainMaterial = tinted
      } catch (e) {
        // keeps the fragment as modelled
      }
      const a = (spots[i][0] / 180) * Math.PI
      const r = this.radiusAt(this.lipOut, a) + spots[i][1]
      const t = node.getTransform()
      t.setWorldPosition(toWorld.multiplyPoint(new vec3(Math.cos(a) * r, 0.15, Math.sin(a) * r)))
      t.setWorldRotation(quat.angleAxis(i * 1.7 + 0.4, vec3.up()).multiply(t.getWorldRotation()))
    }
  }

  // ---------------------------------------------------------------- sound

  /**
   * Each voice has an object of its own, so a sound can be put where the thing that makes it is and heard from
   * there. Sounds tied to the hand or to something seen happening are low-latency; the rest save power.
   */
  private makeVoice(lowLatency: boolean): AudioComponent {
    const o = global.scene.createSceneObject("Voice")
    o.setParent(this.sceneObject)
    const a = o.createComponent("Component.AudioComponent") as AudioComponent
    a.playbackMode = lowLatency ? Audio.PlaybackMode.LowLatency : Audio.PlaybackMode.LowPower
    try {
      const sp = a.spatialAudio
      sp.enabled = true
      sp.positionEffect.enabled = true
      sp.directivityEffect.enabled = false
      // Full strength within arm's reach of the feeder, falling away gently: the hole is five metres off and
      // must still be heard.
      sp.distanceEffect.enabled = true
      sp.distanceEffect.type = Audio.DistanceCurveType.Logarithm
      sp.distanceEffect.minDistance = 220
      sp.distanceEffect.maxDistance = 2200
    } catch (e) {
      // plays unplaced
    }
    return a
  }

  /** A quiet, sparse mix: a few shared voices, so only so many sounds can ever overlap. */
  private buildAudio() {
    try {
      // Placed sound needs ears: the listener rides on the camera.
      if (this.camera && !this.camera.getComponent("Component.AudioListenerComponent")) {
        this.camera.createComponent("Component.AudioListenerComponent")
      }
      for (let i = 0; i < 3; i++) {
        this.birdVoices.push(this.makeVoice(false))
      }
      for (let i = 0; i < 2; i++) {
        // A peck is heard as the beak is seen to strike.
        this.peckVoices.push(this.makeVoice(true))
        this.handVoices.push(this.makeVoice(true))
      }
      if (this.ambienceTrack) {
        this.ambience = this.makeVoice(false)
        this.ambience.audioTrack = this.ambienceTrack
        this.ambience.volume = this.ambienceLevel * this.masterVolume
        this.ambience.play(-1)
      }
    } catch (e) {
      print("FloorWindow: audio unavailable: " + e)
    }
  }

  /** Plays a one-shot on the first free voice of a group; dropped if they are all busy. */
  private playOne(voices: AudioComponent[], track: AudioTrackAsset, volume: number, at: vec3 | null = null) {
    if (!track || this.recording) {
      return
    }
    for (const v of voices) {
      if (!v.isPlaying()) {
        try {
          // where it comes from: the given point, or the middle of the hole
          v.getSceneObject().getTransform().setLocalPosition(at ? at : new vec3(0, 0, 0))
          v.audioTrack = track
          v.volume = Math.max(0, Math.min(1, volume * this.masterVolume))
          v.play(1)
        } catch (e) {
          // a missing or unsupported track must never stop the Lens
        }
        return
      }
    }
  }

  private pick(a: AudioTrackAsset, b: AudioTrackAsset, c: AudioTrackAsset | null): AudioTrackAsset {
    const list = [a, b, c].filter((t) => !!t)
    return list.length ? list[Math.floor(Math.random() * list.length)] : null
  }

  private updateAudio(dt: number) {
    this.clock += dt
    if (this.ambience) {
      // The sky is a little louder close to the hole and when looking down into it.
      const target = 0.07 + 0.13 * this.presence
      this.ambienceLevel += (target - this.ambienceLevel) * Math.min(1, dt * 1.5)
      this.ambience.volume = Math.max(0, Math.min(1, this.ambienceLevel * this.masterVolume))
    }
    this.cooTimer -= dt
    if (this.cooTimer <= 0) {
      this.cooTimer = 4 + Math.random() * 7
      let idle = 0
      for (const p of this.pigeons) {
        if (p.state === "idle" || p.state === "wander") {
          idle++
        }
      }
      if (idle > 0) {
        this.playOne(this.birdVoices, this.pick(this.cooTrack1, this.cooTrack2, this.cooTrack3), 0.3 + Math.random() * 0.12)
      }
    }
  }

  // ---------------------------------------------------------------- placement

  private updatePlacement(dt: number) {
    if (!this.autoPlace || !this.camera) {
      return
    }
    const t = this.getTransform()
    if (!this.placed) {
      // Give device tracking a few frames to report a real pose.
      this.placeFrames++
      if (this.placeFrames < 5) {
        return
      }
      const camT = this.camera.getTransform()
      const camPos = camT.getWorldPosition()
      let fwd = camT.back
      fwd = new vec3(fwd.x, 0, fwd.z)
      fwd = fwd.length > 0.01 ? fwd.normalize() : new vec3(0, 0, -1)
      const p = camPos.add(fwd.uniformScale(Math.max(this.placeDistance, AREA_SPREAD + 95)))
      t.setWorldPosition(new vec3(p.x, camPos.y - this.eyeHeight, p.z))
      t.setWorldRotation(quat.lookAt(fwd.uniformScale(-1), vec3.up()))
      if (DEBUG_AREA !== "") {
        // DEBUG-VIEW: stand at the feeder (DEBUG_DIST behind it) looking straight at the chosen area
        const c = DEBUG_AREA === "stand" ? new vec2(this.standX, this.standZ - 1) : this.areaCentre(DEBUG_AREA)
        const yaw = Math.PI - Math.atan2(c.x - this.standX, c.y - this.standZ)
        const rot = quat.lookAt(fwd.uniformScale(-1), vec3.up()).multiply(quat.angleAxis(yaw, vec3.up()))
        t.setWorldRotation(rot)
        const off = rot.multiplyVec3(new vec3(this.standX, 0, this.standZ))
        const want = camPos.add(fwd.uniformScale(DEBUG_DIST))
        t.setWorldPosition(new vec3(want.x - off.x, camPos.y - this.eyeHeight, want.z - off.z))
      }
      this.placed = true
      this.startFloorSearch()
      // Out of sight until the floor is known, so nothing is ever seen at the wrong height.
      t.setLocalScale(new vec3(0.000001, 0.000001, 0.000001))
      if (!this.hitSession) {
        this.reveal()
      }
      return
    }
    this.updateHint(dt)
    if (!this.revealed) {
      // The floor is settled (the search stops itself once six readings agree), or it could not be seen in
      // eight seconds and the guessed height has to do.
      if (!this.hitSession || this.hitTime > 8) {
        if (this.floorY !== null) {
          const cur = t.getWorldPosition()
          t.setWorldPosition(new vec3(cur.x, this.floorY, cur.z))
        }
        this.reveal()
      }
    } else if (this.revealT >= 0) {
      this.updateReveal(dt)
    }
    // The height is then taken from the real floor. The floor is looked for where the depth camera can see it
    // well, a step or two in front of the wearer, not out at the hole five metres off; a level floor is at the
    // same height there. Several readings are taken and the middle one used, so a chair leg or a bad frame
    // cannot set the floor, and the scene is eased to it, never jumped.
    if (this.hitSession) {
      this.hitTime += dt
      const camT = this.camera.getTransform()
      const cam = camT.getWorldPosition()
      let fwd = camT.back
      fwd = new vec3(fwd.x, 0, fwd.z)
      fwd = fwd.length > 0.01 ? fwd.normalize() : new vec3(0, 0, -1)
      const side = new vec3(fwd.z, 0, -fwd.x)
      // The depth map changes only a few times a second: asking every frame would read the same thing again.
      this.floorWait -= dt
      const ask = this.floorWait <= 0
      // The depth map covers only what the glasses are looking at, so the rays go out through the view itself,
      // two each time and different ones each time: from a little below the line of sight down to steeply below
      // it, and a little to either side. Whenever the wearer glances at the floor some of them land. The rays are
      // counted per ray, not per frame: at a steady frame rate a per-frame count lands on the same angle every
      // time, and that one angle may never reach the floor.
      const session = this.hitSession
      if (ask) {
        this.floorWait = 0.1
        const look = camT.back
        const flat = Math.sqrt(look.x * look.x + look.z * look.z)
        for (let k = 0; k < 2; k++) {
          this.floorRay++
          const pitch = Math.atan2(look.y, Math.max(1e-4, flat)) - (0.2 + (this.floorRay % 4) * 0.12)
          const yaw = ((this.floorRay % 3) - 1) * 0.2
          const cp = Math.cos(Math.max(-1.45, pitch))
          const sp = Math.sin(Math.max(-1.45, pitch))
          const dir = fwd
            .uniformScale(cp * Math.cos(yaw))
            .add(side.uniformScale(cp * Math.sin(yaw)))
            .add(new vec3(0, sp, 0))
          if (dir.y >= -0.12) {
            continue
          }
          session.hitTest(cam, cam.add(dir.uniformScale(900)), (hit) => {
            if (!hit || this.hitSession !== session) {
              return
            }
            const below = cam.y - hit.position.y
            // level, and where a floor can be under someone standing or sitting
            if (hit.normal.y > 0.92 && below > 70 && below < 230) {
              this.floorHits.push(hit.position.y)
            }
          })
        }
      }
      if (this.floorHits.length >= 5) {
        // A table or a sofa is level too, and higher: the floor is the lowest level thing seen. The second
        // lowest reading stands for it (one stray low reading cannot), and the readings within a hand's breadth
        // of that are averaged by their middle one.
        const sorted = this.floorHits.slice().sort((a, b) => a - b)
        const low = sorted[1]
        const near = sorted.filter((y) => Math.abs(y - low) < 8)
        const y = near[Math.floor(near.length / 2)]
        // Nothing on the floor may be seen to creep: a new reading replaces the old only if it differs by more
        // than a centimetre and a half, and once six readings agree the height is settled for good.
        if (this.floorY === null || Math.abs(y - this.floorY) > 1.5) {
          this.floorY = y
        }
        // A table is level too. Readings this far below the eyes can only be floor; nearer ones are not
        // trusted to be, and the looking goes on in case the floor shows up lower down.
        if (near.length >= 6 && cam.y - y > 105) {
          this.stopFloorSearch()
        }
      }
      if (this.hitSession && (this.floorHits.length >= 24 || this.hitTime > 60)) {
        this.stopFloorSearch()
      }
    }
    if (this.floorY !== null) {
      const cur = t.getWorldPosition()
      const d = this.floorY - cur.y
      if (Math.abs(d) > 0.05) {
        t.setWorldPosition(new vec3(cur.x, cur.y + d * Math.min(1, dt * 3), cur.z))
      }
    }
  }

  /**
   * The scene comes in the way light leaks onto film: warm blooms swell over each place and drift off while
   * everything beneath them fades up out of nothing, and motes of light rise from the floor.
   */
  private reveal() {
    if (this.revealed) {
      return
    }
    this.revealed = true
    this.revealT = 0
    this.revealMoteT = 0
    this.getTransform().setLocalScale(new vec3(1, 1, 1))
    // A veil across the whole view that clears slowly: on the glasses black is nothing at all, so the scene
    // behind it grows out of the room rather than switching on.
    if (this.camera) {
      const white = this.makeTexture(2, (u, v, o) => {
        o[0] = 1
        o[1] = 1
        o[2] = 1
        o[3] = 1
      })
      const mat = this.texMat(white, new vec4(0, 0, 0, 1), BlendMode.Normal)
      mat.mainPass.depthTest = false
      const obj = this.quadObject("RevealVeil", this.camera, mat, 9000)
      obj.getTransform().setLocalPosition(new vec3(0, 0, -30))
      obj.getTransform().setLocalScale(new vec3(400, 400, 1))
      this.curtain = {obj, mat}
    }
    const tones = [new vec3(1, 0.62, 0.28), new vec3(1, 0.8, 0.5), new vec3(1, 0.5, 0.42)]
    const spots: vec2[] = [new vec2(this.standX, this.standZ)]
    for (const name of AREA_RING) {
      spots.push(this.areaCentre(name))
    }
    for (let i = 0; i < spots.length; i++) {
      const mat = this.glow(1, 1, 1, 0)
      const obj = this.quadObject("LightLeak", this.sceneObject, mat, 9010)
      const y = 35 + Math.random() * 40
      obj.getTransform().setLocalPosition(new vec3(spots[i].x, y, spots[i].y))
      obj.getTransform().setLocalScale(new vec3(1, 1, 1))
      this.billboards.push(obj)
      this.leaks.push({obj, mat, delay: i === 0 ? 0 : 0.15 + Math.random() * 0.7, col: tones[i % tones.length], y})
    }
    // The birds of every place come in as it clears, so each ring can be seen for what it is.
    this.wakeAreas()
    this.playOne(this.birdVoices, this.pick(this.flapTrack1, this.flapTrack2, null), 0.4, new vec3(this.standX, 60, this.standZ))
  }

  /**
   * Nothing can be shown until the floor has been seen, and it is only seen when it is looked at: so if it has
   * not turned up after a moment, a line of writing hangs in the air a little below eye level and asks.
   */
  private updateHint(dt: number) {
    if (!this.camera) {
      return
    }
    const want = !this.revealed && this.hitSession !== null && this.hitTime > 3
    if (!this.hint) {
      if (!want) {
        return
      }
      const obj = global.scene.createSceneObject("FloorHint")
      obj.layer = this.sceneObject.layer
      const text = obj.createComponent("Component.Text") as Text
      if (this.signFont) {
        text.font = this.signFont
      }
      text.text = "Regardez par terre."
      text.horizontalAlignment = HorizontalAlignment.Center
      text.worldSpaceRect = Rect.create(-34, 34, -4, 4)
      text.sizeToFit = true
      text.depthTest = false
      text.textFill.color = new vec4(1, 0.93, 0.78, 0)
      text.setRenderOrder(8000)
      this.hint = {obj, text, a: 0}
      obj.getTransform().setWorldPosition(this.hintSpot())
    }
    const h = this.hint
    h.a = Math.max(0, Math.min(1, h.a + (want ? dt / 0.7 : -dt / 0.5)))
    if (!want && h.a <= 0) {
      h.obj.destroy()
      this.hint = null
      return
    }
    h.text.textFill.color = new vec4(1, 0.93, 0.78, h.a * 0.9)
    // It keeps its place in the room and only drifts after the head, so it reads as a thing there, not a label.
    const t = h.obj.getTransform()
    const p = t.getWorldPosition()
    const to = this.hintSpot()
    const np = p.add(to.sub(p).uniformScale(Math.min(1, dt * 1.6)))
    t.setWorldPosition(np)
    const cam = this.camera.getTransform().getWorldPosition()
    const face = new vec3(cam.x - np.x, 0, cam.z - np.z)
    if (face.length > 1) {
      t.setWorldRotation(quat.lookAt(face.normalize(), vec3.up()))
    }
  }

  private hintSpot(): vec3 {
    const camT = this.camera.getTransform()
    const cam = camT.getWorldPosition()
    let fwd = camT.back
    fwd = new vec3(fwd.x, 0, fwd.z)
    fwd = fwd.length > 0.01 ? fwd.normalize() : new vec3(0, 0, -1)
    return new vec3(cam.x + fwd.x * 110, cam.y - 34, cam.z + fwd.z * 110)
  }

  private updateReveal(dt: number) {
    this.revealT += dt
    const T = REVEAL_TIME
    const u = Math.min(1, this.revealT / T)
    if (this.curtain) {
      const a = 1 - this.smooth(0.05, 0.8, u)
      this.curtain.mat.mainPass.baseColor = new vec4(0, 0, 0, a)
    }
    for (const l of this.leaks) {
      const k = Math.max(0, Math.min(1, (this.revealT - l.delay * T * 0.3) / (T * 0.75)))
      // Swells quickly, lingers, thins away; all the while it widens and lifts.
      const f = Math.pow(Math.sin(Math.PI * Math.pow(k, 0.6)), 1.5) * 0.75
      const sc = 280 + 560 * k
      const p = l.obj.getTransform().getLocalPosition()
      l.obj.getTransform().setLocalPosition(new vec3(p.x, l.y + 45 * k, p.z))
      l.obj.getTransform().setLocalScale(new vec3(sc, sc, sc))
      l.mat.mainPass.baseColor = new vec4(l.col.x * f, l.col.y * f, l.col.z * f, 1)
    }
    if (u < 0.75) {
      this.revealMoteT -= dt
      while (this.revealMoteT <= 0) {
        this.revealMoteT += 0.045
        const c = Math.random() < 0.25 ? new vec2(this.standX, this.standZ) : this.areaCentre(AREA_RING[Math.floor(Math.random() * AREA_RING.length)])
        const a = Math.random() * Math.PI * 2
        const r = Math.sqrt(Math.random()) * AREA_RADIUS
        this.spawnSpark(
          new vec3(c.x + Math.cos(a) * r, 2 + Math.random() * 10, c.y + Math.sin(a) * r),
          new vec3((Math.random() - 0.5) * 14, 45 + Math.random() * 60, (Math.random() - 0.5) * 14),
          1.3 + Math.random() * 0.9,
          4 + Math.random() * 4
        )
      }
    }
    if (u >= 1) {
      if (this.curtain) {
        this.curtain.obj.destroy()
        this.curtain = null
      }
      for (const l of this.leaks) {
        l.obj.destroy()
      }
      this.leaks = []
      this.revealT = -1
    }
  }

  private startFloorSearch() {
    try {
      const worldQuery = require("LensStudio:WorldQueryModule") as WorldQueryModule
      const options = HitTestSessionOptions.create()
      // No smoothing between readings: each ray looks at a different spot, and blending them would smear a
      // table into the floor. The readings are sorted out above instead.
      options.filter = false
      this.hitSession = worldQuery.createHitTestSessionWithOptions(options)
      this.hitSession.start()
    } catch (e) {
      this.hitSession = null
    }
  }

  private stopFloorSearch() {
    if (this.hitSession) {
      try {
        this.hitSession.stop()
      } catch (e) {
        // ignore
      }
      this.hitSession = null
    }
  }

  // ---------------------------------------------------------------- crumbs

  /** Middle of a named area: they are spaced evenly on one ring round the feeder, the hole straight ahead. */
  private areaCentre(name: string): vec2 {
    const a = (AREA_RING.indexOf(name) / AREA_RING.length) * Math.PI * 2
    return new vec2(this.standX + Math.sin(a) * AREA_SPREAD, this.standZ - Math.cos(a) * AREA_SPREAD)
  }

  /** Which area a point of the floor belongs to, if any: only inside its ring. */
  private areaAt(x: number, z: number): FoodArea | null {
    for (const name of AREA_RING) {
      const c = this.areaCentre(name)
      const dx = x - c.x
      const dz = z - c.y
      if (dx * dx + dz * dz > AREA_RADIUS * AREA_RADIUS) {
        continue
      }
      const areas: {[k: string]: FoodArea | null} = {
        sky: this.sky,
        paper: this.paper,
        golconda: this.golconda,
        stone: this.stone,
        chick: this.chick
      }
      return areas[name] || null
    }
    return null
  }

  /** Stone birds, and the chick that grows. */
  private buildExtras() {
    if (!this.pigeonPrefab) {
      return
    }
    const root = global.scene.createSceneObject("FeedExtras")
    root.setParent(this.sceneObject)
    root.layer = this.sceneObject.layer
    // Stone: pale grey with a fine speckle.
    const stoneTex = this.makeTexture(64, (u, v, out) => {
      const g = 0.62 + 0.16 * this.hash(Math.floor(u * 64), Math.floor(v * 64) + 311) + 0.08 * Math.sin(u * 23) * Math.sin(v * 31)
      out[0] = g
      out[1] = g
      out[2] = g * 0.96
      out[3] = 1
    })
    const stoneMat = this.texMat(stoneTex, new vec4(0.72, 0.72, 0.7, 1), BlendMode.Disabled)
    stoneMat.mainPass.depthWrite = true
    this.stone = new StoneBirds(root, this.pigeonPrefab, stoneMat, this.pigeonScale)
    let at = this.areaCentre("stone")
    this.stone.x = at.x
    this.stone.z = at.y
    this.stone.radius = AREA_RADIUS
    // The plinth in the middle, with the statue that is always on it looking back at the feeder.
    const plinth = [
      [0, 0],
      [18, 0],
      [18, 4],
      [13, 6.5],
      [11.5, 56],
      [15.5, 58.5],
      [15.5, 62],
      [0, 62]
    ]
    const pv: number[] = []
    const pi: number[] = []
    this.lathe(plinth, pv, pi, 0, 3)
    const plinthObj = this.makeVisual("Plinth", pv, pi, stoneMat, 5, false, root)
    if (plinthObj) {
      plinthObj.getTransform().setLocalPosition(new vec3(at.x, 0.2, at.y))
    }
    this.stone.plinthTop = 62.2
    this.stone.heading = Math.atan2(this.standX - at.x, this.standZ - at.y) + 0.75

    this.chick = new GrowingChick(root, this.pigeonPrefab, this.pigeonScale)
    at = this.areaCentre("chick")
    this.chick.x = at.x
    this.chick.z = at.y
    this.chick.radius = AREA_RADIUS
    this.chick.heading = Math.atan2(this.standX - at.x, this.standZ - at.y)
  }

  /**
   * What marks each place: a faint line of light on the floor round where the food is to be thrown, a soft pool
   * of light inside it, and a small stand at its edge with a sentence on it, in the manner of the feeder's.
   */
  private buildAreaMarkers() {
    const root = global.scene.createSceneObject("AreaMarkers")
    root.setParent(this.sceneObject)
    root.layer = this.sceneObject.layer
    const pool = this.glow(1, 0.9, 0.72, 0.5)
    const white = this.makeTexture(2, (u, v, out) => {
      out[0] = 1
      out[1] = 1
      out[2] = 1
      out[3] = 1
    })
    // Additive, and very little of it: a wide breath of light with a fine line down the middle.
    const haze = this.texMat(white, new vec4(0.05, 0.045, 0.036, 1), BlendMode.Add)
    const line = this.texMat(white, new vec4(0.13, 0.117, 0.09, 1), BlendMode.Add)
    const column = this.roundPaint(0.74, 0.66, 0.54)
    const cream = this.flat(0.97, 0.9, 0.7)
    const brown = this.flat(0.3, 0.18, 0.09)
    for (const name of AREA_RING) {
      const c = this.areaCentre(name)
      if (name !== "hole") {
        const light = this.quadObject("Pool_" + name, root, pool, 57)
        light.getTransform().setLocalPosition(new vec3(c.x, 0.35, c.y))
        light.getTransform().setLocalRotation(quat.angleAxis(-Math.PI / 2, vec3.right()))
        light.getTransform().setLocalScale(new vec3(AREA_RADIUS * 3, AREA_RADIUS * 3, 1))
        const rings: [number, Material][] = [
          [5, haze],
          [0.5, line]
        ]
        for (const [half, mat] of rings) {
          const rv: number[] = []
          const ri: number[] = []
          this.lathe(
            [
              [AREA_RADIUS - half, 0],
              [AREA_RADIUS + half, 0]
            ],
            rv,
            ri
          )
          const ring = this.makeVisual("Bound_" + name, rv, ri, mat, 57, true, root)
          if (ring) {
            ring.getTransform().setLocalPosition(new vec3(c.x, 0.4, c.y))
          }
        }
        // The floor inside the ring is a target like the glass, so the cursor shows on it and food can be sent there.
        const touch = global.scene.createSceneObject("RingTouch_" + name)
        touch.setParent(root)
        touch.getTransform().setLocalPosition(new vec3(c.x, 0.5, c.y))
        const collider = touch.createComponent("Physics.ColliderComponent") as ColliderComponent
        const shape = Shape.createCylinderShape()
        shape.radius = AREA_RADIUS
        shape.length = 1
        collider.shape = shape
        const interactable = touch.createComponent(Interactable.getTypeName()) as Interactable
        interactable.onInteractorTriggerStart.add((e: InteractorEvent) => this.onGlassTriggered(e))
      }
      this.buildSignStand(root, name, c, column, cream, brown)
    }
  }

  /**
   * A small stand at the edge of a place, on the feeder's side of it and a little round to the right so it is
   * not in the way of a throw: a turned post with a cream card on it, leaning back, facing the feeder.
   */
  private buildSignStand(root: SceneObject, name: string, c: vec2, column: Material, cream: Material, brown: Material) {
    const lines = AREA_SIGNS[name]
    if (!lines) {
      return
    }
    const edge = (name === "hole" ? Math.max(AREA_RADIUS, this.maxRadius) : AREA_RADIUS) + 16
    const toFeeder = Math.atan2(this.standX - c.x, this.standZ - c.y)
    const a = toFeeder - 0.6
    const px = c.x + Math.sin(a) * edge
    const pz = c.y + Math.cos(a) * edge
    const stand = global.scene.createSceneObject("SignStand_" + name)
    stand.setParent(root)
    stand.layer = this.sceneObject.layer
    stand.getTransform().setLocalPosition(new vec3(px, 0, pz))
    // A little smaller than the feeder's own sign, so the six of them stay quiet beside it.
    stand.getTransform().setLocalScale(new vec3(0.8, 0.8, 0.8))
    // It faces whoever stands at the feeder.
    stand.getTransform().setLocalRotation(quat.angleAxis(Math.atan2(this.standX - px, this.standZ - pz), vec3.up()))
    const pv: number[] = []
    const pi: number[] = []
    this.lathe(
      [
        [9, 0],
        [9, 1.4],
        [7.4, 2.2],
        [4, 3.4],
        [2.6, 6.5],
        [2.1, 30],
        [2.8, 44],
        [2.1, 58],
        [2.3, 72],
        [3.6, 76],
        [0.01, 77]
      ],
      pv,
      pi
    )
    this.makeVisual("SignPost", pv, pi, column, 5, true, stand)
    const W = 46
    const H = 17
    const card = global.scene.createSceneObject("SignCard")
    card.setParent(stand)
    card.layer = this.sceneObject.layer
    card.getTransform().setLocalPosition(new vec3(0, 77 + H * 0.45, 0.6))
    card.getTransform().setLocalRotation(quat.angleAxis(-0.38, vec3.right()))
    const back = this.quadObject("SignBack", card, brown, 6)
    back.getTransform().setLocalPosition(new vec3(0, 0, -0.25))
    back.getTransform().setLocalRotation(quat.angleAxis(Math.PI, vec3.up()))
    back.getTransform().setLocalScale(new vec3(W + 1.6, H + 1.6, 1))
    const rim = this.quadObject("SignEdge", card, brown, 6)
    rim.getTransform().setLocalPosition(new vec3(0, 0, -0.1))
    rim.getTransform().setLocalScale(new vec3(W + 1.6, H + 1.6, 1))
    const face = this.quadObject("SignFace", card, cream, 7)
    face.getTransform().setLocalScale(new vec3(W, H, 1))
    const lineH = (H - 3) / lines.length
    for (let i = 0; i < lines.length; i++) {
      const o = global.scene.createSceneObject("SignLine")
      o.setParent(card)
      o.layer = this.sceneObject.layer
      o.getTransform().setLocalPosition(new vec3(0, (H - 3) / 2 - lineH * (i + 0.5), 0.12))
      const text = o.createComponent("Component.Text") as Text
      if (this.signFont) {
        text.font = this.signFont
      }
      text.text = lines[i]
      text.horizontalAlignment = HorizontalAlignment.Center
      text.verticalAlignment = VerticalAlignment.Center
      text.worldSpaceRect = Rect.create(-(W - 3) / 2, (W - 3) / 2, -lineH * 0.42, lineH * 0.42)
      text.sizeToFit = true
      text.depthTest = true
      text.textFill.color = new vec4(0.1, 0.05, 0.02, 1)
      text.setRenderOrder(8)
    }
  }

  private wakeAreas() {
    if (this.awake) {
      return
    }
    this.awake = true
    if (this.sky) {
      this.sky.populate(5)
    }
    if (this.golconda) {
      this.golconda.populate()
    }
    if (this.paper) {
      this.paper.hover(2)
    }
    if (this.stone) {
      this.stone.populate()
    }
    if (this.chick) {
      this.chick.populate()
    }
  }

  private spawnCrumb(localPos: vec3): Crumb | null {
    if (this.crumbs.length >= 40 || !this.crumbsRoot) {
      return null
    }
    this.wakeAreas()
    const s = 1.5 + Math.random() * 0.3
    const mote = this.makeMote(this.crumbsRoot, "Crumb", s)
    const obj = mote.obj
    const baseScale = new vec3(s, s, s)
    const startY = localPos.y
    const pos = new vec3(localPos.x, startY, localPos.z)
    const t = obj.getTransform()
    t.setLocalScale(baseScale)
    t.setLocalPosition(pos)
    const crumb: Crumb = {
      obj,
      pos,
      vel: new vec3((Math.random() - 0.5) * 8, 0, (Math.random() - 0.5) * 8),
      state: "held",
      hand: null,
      baseScale,
      bitesLeft: CRUMB_BITES,
      eaters: 0,
      slots: [],
      slotBase: Math.random() * Math.PI * 2,
      halo: mote.halo,
      phase: 0,
      trail: 0,
      age: 0,
      shrink: 1
    }
    this.crumbs.push(crumb)
    return crumb
  }

  /** Food on the pane calls more birds up from below. */
  private onFoodLanded() {
    const expected = this.pigeons.length + this.pending.length
    const room = Math.floor(this.pigeonCount) - expected
    if (room <= 0) {
      return
    }
    const n = Math.min(room, expected === 0 ? 1 : Math.random() < 0.55 ? 2 : 1)
    for (let i = 0; i < n; i++) {
      this.pending.push(0.4 + i * 1.3 + Math.random() * 0.8)
    }
    this.firstCalled = true
  }

  private updateCrumbs(dt: number) {
    for (let i = this.crumbs.length - 1; i >= 0; i--) {
      const c = this.crumbs[i]
      c.age += dt
      if (c.state === "cursor") {
        // Taken with a click: waits above the dish until the glass is clicked.
        c.obj.getTransform().setLocalPosition(new vec3(c.pos.x, c.pos.y + Math.sin(getTime() * 3) * 0.8, c.pos.z))
        continue
      }
      if (c.state === "cupped") {
        continue // carried in an open palm: see updateCups
      }
      if (c.state === "held") {
        const hand = c.hand ? IK.HandInputData.getHand(c.hand) : null
        if (!hand || (c.age > 0.25 && !hand.isPinching())) {
          // The pinch ended without an event (e.g. tracking dropped out): let it go.
          if (c.hand) {
            this.letGo(c.hand)
          } else {
            c.state = "falling"
          }
        } else if (hand.isTracked()) {
          // Fingertips tremble from frame to frame: the piece follows them closely but not slavishly.
          const tip = this.worldToLocal(this.pinchPoint(c.hand))
          c.pos = c.pos.add(tip.sub(c.pos).uniformScale(Math.min(1, dt * 28)))
          c.obj.getTransform().setLocalPosition(c.pos)
          // Remember how the wrist is moving, for the toss.
          const trail = this.handTrail[c.hand]
          const now = getTime()
          trail.push({p: this.worldToLocal(hand.wrist.position), t: now})
          while (trail.length > 0 && now - trail[0].t > 0.25) {
            trail.shift()
          }
        }
        continue
      }
      if (c.state === "falling") {
        if (c.caught) {
          // Taken on the wing.
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2 + Math.random()
            this.spawnSpark(c.pos, new vec3(Math.cos(a) * 16, 6 + Math.random() * 14, Math.sin(a) * 16), 0.7 + Math.random() * 0.4, 3.2)
          }
          this.playOne(this.peckVoices, this.pick(this.peckTrack1, this.peckTrack2, this.peckTrack3), 0.2, c.pos)
          c.obj.destroy()
          this.crumbs.splice(i, 1)
          continue
        }
        if (this.sky && !c.claimed && c.age > 0.1) {
          c.claimed = this.sky.tryCatch(c.pos, c.vel, GRAVITY, () => {
            c.caught = true
          })
        }
        c.vel.y -= GRAVITY * dt
        c.pos = c.pos.add(c.vel.uniformScale(dt))
        // A faint trail of light behind it.
        c.trail += dt
        if (c.trail > 0.035) {
          c.trail = 0
          this.spawnSpark(c.pos, vec3.zero(), 0.4, 4.2)
        }
        // Dropped straight back onto the stand: it rejoins the pile.
        if (
          c.vel.y < 0 &&
          c.pos.y <= this.standTop + 2 &&
          c.pos.y > this.standTop - 12 &&
          (c.pos.x - this.standX) * (c.pos.x - this.standX) + (c.pos.z - this.standZ) * (c.pos.z - this.standZ) < (BOWL_R - 2) * (BOWL_R - 2)
        ) {
          c.obj.destroy()
          this.crumbs.splice(i, 1)
          continue
        }
        const restY = c.baseScale.y * 0.5 + 0.3
        if (c.pos.y <= restY) {
          c.pos.y = restY
          if (Math.abs(c.vel.y) > 45) {
            // one small, dull bounce
            // Thrown a long way to one of the places round the feeder it must stop where it was aimed, not skid
            // on out of the ring.
            const keep = this.insideOutline(c.pos.x, c.pos.z, this.rimTop, 1.5) ? 0.5 : 0.1
            c.vel = new vec3(c.vel.x * keep, -c.vel.y * 0.22, c.vel.z * keep)
          } else {
            c.vel = vec3.zero()
            const onGlass = this.insideOutline(c.pos.x, c.pos.z, this.rimTop, 1.5)
            c.state = onGlass ? "onGlass" : "offGlass"
            c.age = 0
            // Off the glass, the floor is shared out by side of the feeder: behind it the paper birds, to its
            // right the sky birds, to its left the hanging ones. Food anywhere on a side is theirs, and they come
            // to wherever it lies.
            const area = onGlass ? null : this.areaAt(c.pos.x, c.pos.z)
            if (area && area === this.sky) {
              // The flying birds never come down for it: left alone, it lifts off the floor and is lost in the air.
              c.state = "lifting"
              this.playOne(this.handVoices, this.crumbLandTrack, 0.16, c.pos)
            } else if (area) {
              c.state = "onPaper"
              // Heard once as the birds there take notice, and again as the piece is eaten.
              const voice =
                area === this.chick ? CHICK_TRACK : area === this.paper ? PAPER_TRACK : area === this.stone ? STONE_TRACK : null
              area.onFood(c.pos.x, c.pos.z, () => {
                c.bitesLeft = 0
                this.playOne(
                  this.peckVoices,
                  voice ? voice : this.pick(this.peckTrack1, this.peckTrack2, this.peckTrack3),
                  voice ? 0.4 : 0.2,
                  c.pos
                )
              })
              if (voice) {
                this.playOne(this.birdVoices, voice, 0.28, c.pos)
              }
              this.playOne(this.handVoices, this.crumbLandTrack, 0.16, c.pos)
            }
            if (onGlass) {
              this.spawnRipple(c.pos)
              this.onFoodLanded()
              // Heads come round to it one after another, even on birds too far off to go for it yet.
              this.alertFlock(c.pos.x, c.pos.z, 400, null, 0.5)
              this.playOne(this.handVoices, this.crumbLandTrack, 0.16, c.pos)
            }
          }
        }
        c.obj.getTransform().setLocalPosition(c.pos)
      } else if (c.state === "lifting") {
        if (c.age > 1.1) {
          const u = c.age - 1.1
          c.pos = new vec3(
            c.pos.x + Math.sin(u * 2.1 + c.phase) * 5 * dt,
            c.pos.y + Math.min(30, 8 + u * 22) * dt,
            c.pos.z + Math.cos(u * 1.7 + c.phase) * 5 * dt
          )
          c.obj.getTransform().setLocalPosition(c.pos)
          c.shrink = Math.max(0, Math.min(c.shrink, 1 - (c.pos.y - 35) / 60))
          c.trail += dt
          if (c.trail > 0.12) {
            c.trail = 0
            this.spawnSpark(c.pos, new vec3(0, -5, 0), 0.6, 3.2)
          }
        }
      } else if (c.state === "offGlass" && c.age > 5) {
        // Out of the pigeons' reach: quietly goes away.
        c.shrink = Math.max(0, c.shrink - dt * 1.5)
      }
      const target =
        c.state === "onGlass"
          ? c.bitesLeft <= 0
            ? 0
            : 0.35 + 0.65 * (c.bitesLeft / CRUMB_BITES)
          : c.state === "onPaper" && c.bitesLeft <= 0
            ? 0
            : c.shrink
      c.shrink += (Math.max(0, target) - c.shrink) * Math.min(1, dt * 10)
      c.obj.getTransform().setLocalScale(c.baseScale.uniformScale(Math.max(0.001, c.shrink)))
      const gone =
        ((c.state === "onGlass" || c.state === "onPaper") && c.bitesLeft <= 0 && c.shrink < 0.06) ||
        ((c.state === "offGlass" || c.state === "lifting") && c.shrink <= 0.01)
      if (gone) {
        for (const p of this.pigeons) {
          if (p.crumb === c) {
            p.crumb = null
            p.slot = -1
          }
        }
        if (c.state === "onGlass") {
          // Eaten: what is left drifts apart as a few fading lights.
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2 + Math.random()
            this.spawnSpark(c.pos, new vec3(Math.cos(a) * 14, 10 + Math.random() * 16, Math.sin(a) * 14), 0.9 + Math.random() * 0.5, 3.4)
          }
        }
        c.obj.destroy()
        this.crumbs.splice(i, 1)
      }
    }
  }

  // ---------------------------------------------------------------- pigeons

  /** A new pigeon appears far below, beyond the hole, and flies up to land under the pane. */
  private spawnPigeon() {
    if (!this.pigeonPrefab || !this.pigeonsRoot) {
      return
    }
    const p = new Pigeon()
    p.holder = global.scene.createSceneObject("Pigeon_" + this.pigeons.length)
    p.holder.setParent(this.pigeonsRoot)
    p.pitchNode = global.scene.createSceneObject("Pitch")
    p.pitchNode.setParent(p.holder)
    const inst = this.pigeonPrefab.instantiate(p.pitchNode)
    const it = inst.getTransform()
    it.setLocalPosition(vec3.zero())
    it.setLocalRotation(quat.quatIdentity())
    // Age: the first bird is full grown, later ones are a mix of adults and young.
    let growth = 1
    if (this.pigeons.length > 0 && Math.random() < this.juvenileShare) {
      const lo = Math.max(0, Math.min(1, this.youngestGrowth))
      const hi = Math.max(lo, Math.min(1, this.oldestJuvenileGrowth))
      growth = lo + Math.random() * (hi - lo)
    }
    let ageScale = 1
    const grower = this.findGrowth(inst)
    if (grower) {
      // Young birds are part-way to the adult colouring, so the chick's yellow is a wash rather than a block.
      try {
        grower.colorStart = -0.6
        grower.colorEnd = 0.25
      } catch (e) {
        // colouring stays as the package sets it
      }
      grower.setGrowth(growth)
      // Same size curve as the pigeon's own growth script.
      const baby = typeof grower.babyScale === "number" ? grower.babyScale : 0.5
      const ease = typeof grower.easeOut === "number" ? grower.easeOut : 0.4
      const eased = growth + ease * (1 - (1 - growth) * (1 - growth) - growth)
      ageScale = baby + (1 - baby) * eased
    }
    const size = this.pigeonScale * (0.95 + Math.random() * 0.1)
    p.size = size * ageScale
    p.nodeScale = size
    p.age = growth
    p.fidget = 1 + 0.9 * (1 - growth)
    this.collectJoints(inst, p)
    p.radius = BODY_RADIUS * p.size
    p.reach = BEAK_REACH * p.size
    p.pitchNode.getTransform().setLocalScale(new vec3(size, size, size))
    p.player = inst.getComponent("Component.AnimationPlayer") as AnimationPlayer
    if (p.player) {
      for (const name of ALL_CLIPS) {
        const clip = p.player.getClip(name)
        if (clip) {
          clip.disabled = false
          clip.weight = name === CLIP_FLAP ? 1 : 0
        }
      }
      p.player.playAll()
      // No two birds are at the same point of any clip.
      for (const name of ALL_CLIPS) {
        const clip = p.player.getClip(name)
        if (clip && name !== CLIP_HOP) {
          try {
            p.player.playClipAt(name, Math.random() * clip.duration)
          } catch (e) {
            // starts from the beginning instead
          }
        }
      }
      p.idleRate = 0.8 + Math.random() * 0.4
    }
    // Small birds take smaller, quicker steps.
    p.speedScale = (0.85 + Math.random() * 0.3) * (0.62 + 0.38 * ageScale) * (1 + 0.2 * (1 - growth))
    p.ruffleNext = 3 + Math.random() * 10
    p.tailNext = 1 + Math.random() * 5

    // Land in a clear spot: near food if there is any, otherwise somewhere on the pane,
    // always a body's width or more from every other bird and from where others are about to land.
    let food: Crumb | null = null
    for (const c of this.crumbs) {
      if (c.state === "onGlass" && c.bitesLeft > 0) {
        food = c
        break
      }
    }
    let bestX = 0
    let bestZ = 0
    let bestClear = -1e9
    for (let k = 0; k < 28; k++) {
      const a = Math.random() * Math.PI * 2
      let cx: number
      let cz: number
      if (food && k < 16) {
        const r = 26 + Math.random() * 22
        cx = food.pos.x + Math.cos(a) * r
        cz = food.pos.z + Math.sin(a) * r
      } else {
        const r = Math.sqrt(Math.random()) * this.minRadius * 0.75
        cx = Math.cos(a) * r
        cz = Math.sin(a) * r
      }
      const spot = this.clampToOutline(cx, cz, this.rimBot, 12)
      let clear = 60
      for (const o of this.pigeons) {
        const ox = o.state === "arrive" ? o.landX : o.x
        const oz = o.state === "arrive" ? o.landZ : o.z
        const d = Math.sqrt((spot.x - ox) * (spot.x - ox) + (spot.y - oz) * (spot.y - oz)) - (p.radius + o.radius)
        clear = Math.min(clear, d)
      }
      for (const c of this.crumbs) {
        if (c.state === "onGlass") {
          const d = Math.sqrt((spot.x - c.pos.x) * (spot.x - c.pos.x) + (spot.y - c.pos.z) * (spot.y - c.pos.z)) - 20
          clear = Math.min(clear, d)
        }
      }
      if (clear > bestClear) {
        bestClear = clear
        bestX = spot.x
        bestZ = spot.y
      }
    }
    p.landX = bestX
    p.landZ = bestZ

    // Start deep in the sky, out beyond the far side of the hole, so the bird is seen coming.
    const spread = (Math.random() - 0.5) * 0.9
    const cs = Math.cos(spread)
    const sn = Math.sin(spread)
    const dx = this.flyFromX * cs - this.flyFromZ * sn
    const dz = this.flyFromX * sn + this.flyFromZ * cs
    const depth = 420 + Math.random() * 160
    const out = depth * (0.9 + Math.random() * 0.4)
    p.startX = p.landX + dx * out
    p.startZ = p.landZ + dz * out
    p.startY = -depth
    p.flyDur = 4.2 + Math.random() * 1.4
    p.flyT = 0
    // It comes in on a curve, not a straight line: the path bows out to one side.
    const side = (Math.random() < 0.5 ? -1 : 1) * (0.22 + Math.random() * 0.2)
    p.ctrlX = (p.startX + p.landX) * 0.5 + (p.landZ - p.startZ) * side
    p.ctrlZ = (p.startZ + p.landZ) * 0.5 - (p.landX - p.startX) * side
    p.state = "arrive"
    p.x = p.startX
    p.y = p.startY
    p.z = p.startZ
    p.heading = Math.atan2(p.ctrlX - p.startX, p.ctrlZ - p.startZ)
    p.lastHeading = p.heading
    p.lastX = p.x
    p.lastZ = p.z
    this.pigeons.push(p)
    this.applyPigeonTransform(p)
  }

  private collectJoints(o: SceneObject, p: Pigeon) {
    if ((POSED_JOINTS.indexOf(o.name) >= 0 || o.name === "toes.L") && !p.joints[o.name]) {
      const t = o.getTransform()
      p.joints[o.name] = {t, rot: t.getLocalRotation(), pos: t.getLocalPosition(), dirty: false}
    }
    for (let i = 0; i < o.getChildrenCount(); i++) {
      this.collectJoints(o.getChild(i), p)
    }
  }

  private findGrowth(o: SceneObject): any {
    for (const c of o.getComponents("Component.ScriptComponent")) {
      if (typeof (c as any).setGrowth === "function") {
        return c
      }
    }
    for (let i = 0; i < o.getChildrenCount(); i++) {
      const r = this.findGrowth(o.getChild(i))
      if (r) {
        return r
      }
    }
    return null
  }

  /** The viewer has come up to the hole and is looking down into it: the first bird answers. */
  private updateApproach(dt: number) {
    if (!this.camera || (this.autoPlace && !this.placed)) {
      return
    }
    const camT = this.camera.getTransform()
    const eye = this.worldToLocal(camT.getWorldPosition())
    const ahead = this.worldToLocal(camT.getWorldPosition().add(camT.back))
    const dx = ahead.x - eye.x
    const dy = ahead.y - eye.y
    const dz = ahead.z - eye.z

    // Birds come from the side of the hole away from the viewer.
    const flat = Math.sqrt(eye.x * eye.x + eye.z * eye.z)
    if (flat > 20) {
      this.flyFromX = -eye.x / flat
      this.flyFromZ = -eye.z / flat
    }
    const near = Math.max(0, Math.min(1, 1 - (flat - this.maxRadius) / 260))
    this.presence = near * (dy < -0.25 ? 1 : 0.55)
    if (this.firstCalled) {
      return
    }
    let looking = false
    if (flat < this.maxRadius + this.approachDistance && eye.y > 20 && dy < -0.25) {
      // Where the line of sight meets the floor.
      const t = -eye.y / dy
      looking = this.insideOutline(eye.x + dx * t, eye.z + dz * t, this.rimTop, -10)
    }
    this.lookTime = looking ? this.lookTime + dt : 0
    if (this.lookTime > 0.8) {
      this.firstCalled = true
      this.pending.push(0.5)
    }
  }

  private updateArrivals(dt: number) {
    for (let i = this.pending.length - 1; i >= 0; i--) {
      this.pending[i] -= dt
      if (this.pending[i] <= 0) {
        this.pending.splice(i, 1)
        if (this.pigeons.length < Math.floor(this.pigeonCount)) {
          this.spawnPigeon()
        }
      }
    }
  }

  /**
   * Flight in from the depths on a curve: fast at first, banking through the turn, a few slow beats on the
   * approach, then a flare (body tipped back, quick braking beats, feet forward) just before the pane.
   */
  private updateArrival(p: Pigeon, dt: number) {
    if (dt <= 0) {
      return
    }
    p.flyT += dt / p.flyDur
    const t = Math.min(1, p.flyT)
    const e = 0.85 * (1 - (1 - t) * (1 - t)) + 0.15 * t
    const a = (1 - e) * (1 - e)
    const b = 2 * e * (1 - e)
    const c = e * e
    const nx = a * p.startX + b * p.ctrlX + c * p.landX
    const nz = a * p.startZ + b * p.ctrlZ + c * p.landZ
    const ny = -0.6 + (p.startY + 0.6) * (1 - e) * (1 - e)
    const vx = (nx - p.x) / dt
    const vy = (ny - p.y) / dt
    const vz = (nz - p.z) / dt
    p.x = nx
    p.y = ny
    p.z = nz
    // It faces along its path.
    const tx = (1 - e) * (p.ctrlX - p.startX) + e * (p.landX - p.ctrlX)
    const tz = (1 - e) * (p.ctrlZ - p.startZ) + e * (p.landZ - p.ctrlZ)
    const want = Math.atan2(tx, tz)
    const turnRate = this.wrap(want - p.heading) / dt
    p.heading = want
    const flat = Math.sqrt(vx * vx + vz * vz)
    const speed = Math.sqrt(flat * flat + vy * vy)
    p.topSpeed = Math.max(p.topSpeed, speed)
    const pace = speed / p.topSpeed
    const flare = this.smooth(0.8, 0.94, t)
    // Banks into the turn, levels out for the landing.
    const bank = Math.max(-0.6, Math.min(0.6, turnRate * 0.9)) * (1 - flare)
    p.roll += (bank - p.roll) * Math.min(1, dt * 4)
    // Nose towards where it is going, then tipped right back to brake.
    const dive = Math.min(0.5, Math.atan2(Math.max(0, vy), Math.max(1, flat)) * 0.5)
    const targetPitch = dive * (1 - flare) - 0.62 * flare * (1 - 0.45 * this.smooth(0.96, 1, t))
    p.pitch += (targetPitch - p.pitch) * Math.min(1, dt * 7)
    p.legs = flare
    p.flapRate = (0.55 + 1.1 * pace) * (1 - flare) + 2.0 * flare
    this.blendClips(p, 0, 0, 1, dt, 10)
    if (!p.flapPlayed && (1 - t) * p.flyDur <= 2.75) {
      // Timed so the settle at the end of the sound meets the touchdown.
      p.flapPlayed = true
      this.playOne(this.birdVoices, this.pick(this.flapTrack1, this.flapTrack2, null), 0.7, new vec3(p.x, 0, p.z))
    }
    if (t >= 1) {
      this.playOne(this.birdVoices, this.landTrack, 0.45, new vec3(p.x, 0, p.z))
      p.y = -0.6
      p.state = "land"
      p.landT = 0
      p.bounceT = 0
      p.bounceAmp = 0.15
      p.speed = Math.min(6, flat)
      p.reaction = 0
      this.alertFlock(p.x, p.z, 60, p, 0.3)
      // A bird it has come down almost on top of steps aside.
      for (const o of this.pigeons) {
        if (o !== p && o.state === "idle") {
          const dx = o.x - p.x
          const dz = o.z - p.z
          const d = Math.sqrt(dx * dx + dz * dz)
          if (d < p.radius + o.radius + 7 && d > 0.01) {
            const away = this.clampToOutline(o.x + (dx / d) * 11, o.z + (dz / d) * 11, this.rimBot, 9)
            o.targetX = away.x
            o.targetZ = away.y
            o.state = "wander"
          }
        }
      }
    }
    p.lastX = p.x
    p.lastZ = p.z
    p.lastHeading = p.heading
    this.applyPigeonTransform(p)
  }

  /** Something happened at a spot on the pane: birds near it look round, each after its own short delay. */
  private alertFlock(x: number, z: number, within: number, except: Pigeon | null, spread: number) {
    for (const o of this.pigeons) {
      if (o === except || o.state === "arrive" || o.state === "land") {
        continue
      }
      const d = Math.sqrt((o.x - x) * (o.x - x) + (o.z - z) * (o.z - z))
      if (d < within) {
        o.alertT = 0.05 + Math.random() * spread + d * 0.003
        o.alertX = x
        o.alertZ = z
      }
    }
  }

  private look(p: Pigeon, x: number, z: number, hold: number) {
    p.lookX = x
    p.lookZ = z
    p.lookT = hold
    p.saccade = 0
  }

  /** Where a bird stands at place `k` round a piece of food (local XZ as a vec2). */
  private slotPoint(c: Crumb, k: number, reach: number): vec2 {
    const a = c.slotBase + (k / SLOTS) * Math.PI * 2
    const ring = reach + 2.5
    return new vec2(c.pos.x + Math.cos(a) * ring, c.pos.z + Math.sin(a) * ring)
  }

  /** The nearest free place at any piece of food, or -1. Places that fall outside the pane are skipped. */
  private freeSlotFor(p: Pigeon, c: Crumb): number {
    let best = -1
    let bestD = 1e9
    for (let k = 0; k < SLOTS; k++) {
      if (c.slots[k]) {
        continue
      }
      const s = this.slotPoint(c, k, p.reach)
      if (!this.insideOutline(s.x, s.y, this.rimBot, 7.5)) {
        continue
      }
      const d = (s.x - p.x) * (s.x - p.x) + (s.y - p.z) * (s.y - p.z)
      if (d < bestD) {
        bestD = d
        best = k
      }
    }
    if (best < 0 && c.eaters === 0) {
      // Food right at the edge: one bird can still get at it from the inside.
      return 0
    }
    return best
  }

  private freeCrumbFor(p: Pigeon): Crumb | null {
    let best: Crumb | null = null
    let bestD = 1e9
    for (const c of this.crumbs) {
      if (c.state !== "onGlass" || c.bitesLeft <= 0 || this.freeSlotFor(p, c) < 0) {
        continue
      }
      const d = (c.pos.x - p.x) * (c.pos.x - p.x) + (c.pos.z - p.z) * (c.pos.z - p.z) + c.eaters * 400
      if (d < bestD) {
        bestD = d
        best = c
      }
    }
    return best
  }

  private releaseCrumb(p: Pigeon) {
    if (p.crumb) {
      p.crumb.eaters = Math.max(0, p.crumb.eaters - 1)
      if (p.slot >= 0 && p.crumb.slots[p.slot] === p) {
        p.crumb.slots[p.slot] = null
      }
      p.crumb = null
    }
    p.slot = -1
  }

  private updatePigeon(p: Pigeon, dt: number) {
    if (dt <= 0) {
      return
    }
    const reach = p.reach
    if (p.state === "arrive") {
      this.updateArrival(p, dt)
      return
    }
    p.timer -= dt
    const sf = p.size / 0.14

    // A crumb that has been eaten or removed frees the bird.
    if ((p.state === "seek" || p.state === "peck") && (!p.crumb || p.crumb.bitesLeft <= 0)) {
      this.releaseCrumb(p)
      p.state = "idle"
      p.timer = (0.6 + Math.random() * 1.5) / p.fidget
      p.burst = 2
      p.saccade = 0.12
    }

    let wHop = 0
    let wFlap = 0
    let flapBlend = 10
    let targetPitch = 0
    let pecking = false
    p.legs = 0

    if (p.gait === "hop") {
      // One hop: crouch, then all of the travel happens while the clip has the bird off the ground.
      p.gaitT += dt * p.hopRate
      const u = this.smooth(HOP_AIR_FROM, HOP_AIR_TO, p.gaitT)
      p.x = p.fromX + (p.toX - p.fromX) * u
      p.z = p.fromZ + (p.toZ - p.fromZ) * u
      wHop = p.gaitT < HOP_LEN - 0.14 ? 1 : 0
      if (p.gaitT >= HOP_LEN) {
        p.gait = "walk"
        p.speed = 0
      }
    } else if (p.gait === "flutter") {
      // Too far to hop: a short flutter across, off the pane in a low arc.
      p.gaitT += dt / p.gaitDur
      const u = Math.min(1, p.gaitT)
      const s = this.smooth(0, 1, u)
      p.x = p.fromX + (p.toX - p.fromX) * s
      p.z = p.fromZ + (p.toZ - p.fromZ) * s
      p.y = -0.6 - p.arcHeight * Math.sin(Math.PI * u)
      p.heading = this.turnTowards(p.heading, Math.atan2(p.toX - p.fromX, p.toZ - p.fromZ), 6 * dt)
      wFlap = u < 0.9 ? 1 : 0
      p.flapRate = 1.5 + 0.5 * this.smooth(0.6, 0.9, u)
      targetPitch = 0.12 * (1 - this.smooth(0.1, 0.4, u)) - 0.42 * this.smooth(0.5, 0.85, u) * (1 - this.smooth(0.93, 1, u))
      p.legs = this.smooth(0.55, 0.9, u)
      if (u >= 1) {
        p.y = -0.6
        p.gait = "walk"
        p.speed = 0
        p.bounceT = 0
        p.bounceAmp = 0.09
        this.playOne(this.birdVoices, this.landTrack, 0.16, new vec3(p.x, 0, p.z))
      }
    } else if (p.state === "land") {
      // Touchdown: carries forward a couple of steps, sinks and springs back, folds its wings.
      p.landT += dt
      p.speed = Math.max(0, p.speed - 14 * dt)
      p.x += Math.sin(p.heading) * p.speed * dt
      p.z += Math.cos(p.heading) * p.speed * dt
      targetPitch = (this.restRot ? 0.04 : 0.16) * Math.exp(-5 * p.landT) * Math.sin(9 * p.landT)
      wFlap = p.landT < 0.1 ? 1 : 0
      flapBlend = 4.5
      p.flapRate = 0.75
      if (p.landT > 0.8) {
        // A beat of looking about before it does anything else.
        p.state = "idle"
        p.timer = (1.1 + Math.random() * 1.3) / p.fidget
        p.burst = 2 + Math.floor(Math.random() * 2)
        p.saccade = 0.05
      }
    } else {
      // Notice food: first the head snaps round to it, a moment later the bird sets off. Every bird's
      // delays are its own, so the flock never moves as one.
      if (p.state === "idle" || p.state === "wander") {
        const c = this.freeCrumbFor(p)
        if (c) {
          if (p.reaction === 0) {
            p.noticeDelay = (0.06 + Math.random() * 0.45) / p.fidget
            p.goDelay = 0.22 + Math.random() * 0.5
            p.noticed = false
          }
          p.reaction += dt
          if (!p.noticed && p.reaction > p.noticeDelay) {
            p.noticed = true
            this.look(p, c.pos.x, c.pos.z, 1)
          }
          if (p.reaction > p.noticeDelay + p.goDelay) {
            p.crumb = c
            p.slot = this.freeSlotFor(p, c)
            c.slots[p.slot] = p
            c.eaters++
            p.state = "seek"
            p.seekT = 0
            p.reaction = 0
          }
        } else {
          p.reaction = 0
        }
      }

      if (p.state === "idle") {
        this.idleLife(p, dt)
        if (p.ruffleT >= 0) {
          wFlap = 0.6 * Math.sin((Math.PI * p.ruffleT) / 0.7)
          flapBlend = 30
          p.flapRate = 2.4
        }
        if (p.timer <= 0) {
          const r = Math.random()
          if (r < 0.4) {
            p.state = "wander"
            const a = Math.random() * Math.PI * 2
            let waitAt: Crumb | null = null
            for (const c of this.crumbs) {
              if (c.state === "onGlass" && c.bitesLeft > 0) {
                waitAt = c
              }
            }
            if (waitAt && Math.random() < 0.65) {
              // No place at the food: hang about just behind the birds that are eating.
              const rr = 30 + Math.random() * 16
              const w = this.clampToOutline(waitAt.pos.x + Math.cos(a) * rr, waitAt.pos.z + Math.sin(a) * rr, this.rimBot, 9)
              p.targetX = w.x
              p.targetZ = w.y
            } else {
              const rr = Math.sqrt(Math.random()) * (this.radiusAt(this.rimBot, a) - 9)
              p.targetX = Math.cos(a) * rr
              p.targetZ = Math.sin(a) * rr
            }
          } else if (r < 0.62) {
            // A few steps to a new spot close by.
            const a = p.heading + (Math.random() - 0.5) * 1.6
            const rr = (5 + Math.random() * 7) * sf
            const w = this.clampToOutline(p.x + Math.sin(a) * rr, p.z + Math.cos(a) * rr, this.rimBot, 9)
            p.targetX = w.x
            p.targetZ = w.y
            p.state = "wander"
          } else {
            // Steps round to face another way.
            p.turnTo = p.heading + (Math.random() - 0.5) * 2.4
            p.timer = (1.5 + Math.random() * 3.5) / p.fidget
          }
        }
        if (p.turnTo !== null) {
          p.heading = this.turnTowards(p.heading, p.turnTo, 2.3 * dt)
          if (Math.abs(this.wrap(p.turnTo - p.heading)) < 0.03) {
            p.turnTo = null
          }
        }
        this.coast(p, dt)
      } else if (p.state === "wander") {
        p.turnTo = null
        if (this.steer(p, p.targetX, p.targetZ, Math.min(5.2 * p.speedScale, 2.1 * STRIDE_SPEED * p.size), 2, dt)) {
          p.state = "idle"
          p.timer = (1.8 + Math.random() * 4.5) / p.fidget
        }
      } else if (p.state === "seek" && p.crumb) {
        const c = p.crumb
        p.turnTo = null
        p.seekT += dt
        // Each bird has its own place in the ring round the food, far enough back that the beak,
        // not the feet, ends up under it; never further out than birds can stand.
        const place = this.slotPoint(c, Math.max(0, p.slot), reach)
        const stand = this.clampToOutline(place.x, place.y, this.rimBot, 7.5)
        const dx = stand.x - p.x
        const dz = stand.y - p.z
        const dist = Math.sqrt(dx * dx + dz * dz)
        const off = Math.abs(this.wrap(Math.atan2(dx, dz) - p.heading))
        if (dist > 30 * sf) {
          // Steps round to face it, then flutters over.
          this.steer(p, stand.x, stand.y, 0, 1, dt)
          if (off < 0.7 && p.speed < 3) {
            p.gait = "flutter"
            p.gaitT = 0
            p.gaitDur = 0.3 + dist / 62
            p.arcHeight = Math.min(15, 4 + dist * 0.16)
            p.fromX = p.x
            p.fromZ = p.z
            const short = Math.max(0, dist - 3) / dist
            p.toX = p.x + dx * short
            p.toZ = p.z + dz * short
            this.playOne(this.birdVoices, this.pick(this.flapTrack1, this.flapTrack2, null), 0.22, new vec3(p.x, 0, p.z))
          }
        } else if (dist > 11 * sf) {
          // A quick gap: one or two hops, each started facing the way it is going.
          this.steer(p, stand.x, stand.y, 0, 1, dt)
          if (off < 0.3 && p.speed < 3) {
            p.gait = "hop"
            p.gaitT = 0
            p.hopRate = 1.2 + Math.random() * 0.25
            const len = Math.min(dist - 1.5, (9.5 + Math.random() * 3) * sf)
            p.fromX = p.x
            p.fromZ = p.z
            p.toX = p.x + (dx / dist) * len
            p.toZ = p.z + (dz / dist) * len
            if (p.player) {
              try {
                p.player.playClipAt(CLIP_HOP, 0)
              } catch (e) {
                // plays from wherever the clip is
              }
            }
          }
        } else if (this.steer(p, stand.x, stand.y, Math.min(7.2 * p.speedScale, 2.6 * STRIDE_SPEED * p.size), 1.2, dt) || (p.seekT > 7 && dist < 5)) {
          p.state = "peck"
          p.peckStage = 4
          p.peckT = 0
          p.peckDur = 0.05 + Math.random() * 0.2
          p.pecksLeft = 0
        }
        if (p.seekT > 12) {
          // Cannot get there: gives up on this piece.
          this.releaseCrumb(p)
          p.state = "idle"
          p.timer = 1
        }
      } else if (p.state === "peck" && p.crumb) {
        const c = p.crumb
        const want = Math.atan2(c.pos.x - p.x, c.pos.z - p.z)
        const off = this.wrap(want - p.heading)
        p.heading = this.turnTowards(p.heading, want, 3 * dt)
        this.coast(p, dt)
        pecking = Math.abs(off) < 0.22
        if (pecking) {
          this.updatePeck(p, c, dt)
        }
      }
    }
    if (!pecking) {
      p.peckStage = 4
      p.peckT = 0
      p.peckQ += (0 - p.peckQ) * Math.min(1, dt * 12)
    }

    // Personal space: no bird stands inside another's body, whatever either is doing.
    // A bird that is eating holds its place; one walking to food gives way less than one idling.
    if (p.state !== "peck" && p.gait === "walk") {
      const settle = Math.min(1, dt * 6)
      for (const o of this.pigeons) {
        if (o === p || o.state === "arrive" || o.gait === "flutter") {
          continue
        }
        const dx = p.x - o.x
        const dz = p.z - o.z
        const d2 = dx * dx + dz * dz
        const min = p.radius + o.radius
        if (d2 >= min * min) {
          continue
        }
        const d = Math.sqrt(d2)
        let share = 0.5
        if (o.state === "peck") {
          share = 1
        } else if (p.state === "seek" && o.state !== "seek") {
          share = 0.25
        } else if (p.state !== "seek" && o.state === "seek") {
          share = 0.75
        }
        // Birds exactly on top of each other part along an arbitrary direction.
        const nx = d > 0.01 ? dx / d : Math.cos(p.heading * 7.3)
        const nz = d > 0.01 ? dz / d : Math.sin(p.heading * 7.3)
        const push = (min - d) * share * settle
        p.x += nx * push
        p.z += nz * push
      }
    }
    const kept = this.clampToOutline(p.x, p.z, this.rimBot, 7)
    p.x = kept.x
    p.z = kept.y

    // The feet keep pace with the ground actually covered this frame (turning on the spot counts),
    // so they neither slide nor tread on the spot.
    const mx = p.x - p.lastX
    const mz = p.z - p.lastZ
    const turned = Math.abs(this.wrap(p.heading - p.lastHeading))
    const onFeet = p.gait === "walk"
    const covered = onFeet ? (Math.sqrt(mx * mx + mz * mz) + turned * FOOT_RADIUS * p.size) / dt : 0
    p.ground += (covered - p.ground) * Math.min(1, dt * 12)
    const natural = STRIDE_SPEED * p.size
    p.walkRate = Math.max(0.6, Math.min(2.8, p.ground / natural))
    const wWalk = onFeet ? this.smooth(0.7, 3.2, p.ground) : 0
    p.walkPhase += (dt * p.walkRate) / WALK_LEN
    p.lastX = p.x
    p.lastZ = p.z
    p.lastHeading = p.heading

    this.updateHead(p, dt)
    if (p.state !== "idle") {
      p.rollTo = 0
    }
    p.roll += (p.rollTo - p.roll) * Math.min(1, dt * 3)
    p.bounceT += dt
    p.pitch += (targetPitch - p.pitch) * Math.min(1, dt * 12)
    this.blendClips(p, wWalk, wHop, wFlap, dt, flapBlend)
    this.applyPigeonTransform(p)
  }

  /** A run of two or three real pecks - quick strike, short hold on the glass, recoil - then the head comes up. */
  private updatePeck(p: Pigeon, c: Crumb, dt: number) {
    p.peckT += dt
    const u = Math.min(1, p.peckT / p.peckDur)
    if (p.peckStage === 0) {
      p.peckQ = p.peckFrom + (1 - p.peckFrom) * u * u
      if (u >= 1) {
        // The beak meets the glass: this is the bite and the tap.
        p.peckStage = 1
        p.peckT = 0
        p.peckDur = 0.055 + Math.random() * 0.03
        c.bitesLeft -= 1
        const sa = Math.random() * Math.PI * 2
        this.spawnSpark(c.pos, new vec3(Math.cos(sa) * 9, 8 + Math.random() * 10, Math.sin(sa) * 9), 0.7, 2.6)
        if (this.clock - this.lastPeckSound > 0.09) {
          this.lastPeckSound = this.clock
          this.playOne(this.peckVoices, this.pick(this.peckTrack1, this.peckTrack2, this.peckTrack3), 0.1 + Math.random() * 0.08, c.pos)
        }
      }
    } else if (p.peckStage === 1) {
      p.peckQ = 1
      if (u >= 1) {
        p.peckStage = 2
        p.peckT = 0
        p.peckDur = 0.13 + Math.random() * 0.05
      }
    } else if (p.peckStage === 2) {
      p.peckQ = 1 - 0.68 * (1 - (1 - u) * (1 - u))
      if (u >= 1) {
        p.peckStage = 3
        p.peckT = 0
        p.peckDur = (0.07 + Math.random() * 0.16) / p.fidget
        p.pecksLeft -= 1
      }
    } else if (p.peckStage === 3) {
      if (u >= 1) {
        p.peckT = 0
        if (p.pecksLeft > 0) {
          p.peckStage = 0
          p.peckFrom = p.peckQ
          p.peckDur = 0.075 + Math.random() * 0.025
        } else {
          p.peckStage = 4
          p.peckDur = (0.45 + Math.random() * 0.75) / p.fidget
          p.saccade = 0.12
          p.burst = 1
        }
      }
    } else {
      // Head up, a look about, then back to it.
      p.peckQ += (0 - p.peckQ) * Math.min(1, dt * 11)
      if (u >= 1) {
        p.peckStage = 0
        p.peckT = 0
        p.peckFrom = p.peckQ
        p.peckDur = 0.09 + Math.random() * 0.03
        p.pecksLeft = 2 + (Math.random() < 0.45 ? 1 : 0)
      }
    }
  }

  /** Standing about: shifts its weight, flicks its tail, now and then shakes its wings out. */
  private idleLife(p: Pigeon, dt: number) {
    p.shiftT -= dt
    if (p.shiftT <= 0) {
      p.rollTo = (Math.random() - 0.5) * 0.1
      p.shiftT = (2 + Math.random() * 4) / p.fidget
    }
    p.ruffleNext -= dt
    if (p.ruffleNext <= 0 && p.ruffleT < 0 && p.ground < 1) {
      p.ruffleT = 0
      p.ruffleNext = (8 + Math.random() * 14) / p.fidget
    }
    p.tailNext -= dt
    if (p.tailNext <= 0 && p.tailT < 0) {
      p.tailT = 0
      p.tailNext = (2.5 + Math.random() * 6) / p.fidget
    }
  }

  /** Head: held dead still, then a quick jump to a new angle - never a slow sweep. */
  private updateHead(p: Pigeon, dt: number) {
    if (p.alertT >= 0) {
      p.alertT -= dt
      if (p.alertT < 0 && p.state !== "peck" && p.state !== "seek") {
        this.look(p, p.alertX, p.alertZ, 0.6 + Math.random() * 0.8)
      }
    }
    if (p.ruffleT >= 0) {
      p.ruffleT += dt
      p.shake = 0.07 * Math.sin(p.ruffleT * 70) * Math.max(0, 1 - p.ruffleT / 0.7)
      if (p.ruffleT > 0.7) {
        p.ruffleT = -1
        p.shake = 0
      }
    }
    if (p.tailT >= 0) {
      p.tailT += dt
      p.tailA = 0.34 * Math.sin((Math.PI * 2 * p.tailT) / 0.17) * Math.max(0, 1 - p.tailT / 0.34)
      if (p.tailT > 0.34) {
        p.tailT = -1
        p.tailA = 0
      }
    }
    p.lookT -= dt
    p.saccade -= dt
    if (p.saccade <= 0) {
      const busy = p.gait !== "walk" || p.state === "land" || (p.state === "peck" && p.peckStage < 4 && p.peckQ > 0.2)
      if (busy) {
        p.yawTo = 0
        p.tiltTo = 0
        p.nodTo = 0
        p.saccade = 0.1
      } else if (p.lookT > 0) {
        const off = this.wrap(Math.atan2(p.lookX - p.x, p.lookZ - p.z) - p.heading)
        p.yawTo = Math.max(-1.2, Math.min(1.2, off)) * 0.85
        p.tiltTo = (Math.random() - 0.5) * 0.3
        p.nodTo = 0.12
        p.saccade = Math.min(p.lookT, 0.3)
      } else if (p.ground > 3) {
        // Walking: eyes front.
        p.yawTo = 0
        p.tiltTo = 0
        p.nodTo = 0
        p.saccade = 0.25
      } else {
        if (Math.random() < 0.2 && this.camera) {
          // Cocks its head to eye whoever is standing on the other side of the glass.
          const eye = this.worldToLocal(this.camera.getTransform().getWorldPosition())
          const off = this.wrap(Math.atan2(eye.x - p.x, eye.z - p.z) - p.heading)
          p.yawTo = Math.max(-1.1, Math.min(1.1, off)) * 0.6
          p.tiltTo = (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.2)
          p.nodTo = -0.05
        } else {
          p.yawTo = (Math.random() - 0.5) * 2
          p.tiltTo = (Math.random() - 0.5) * 0.5
          p.nodTo = (Math.random() - 0.5) * 0.36
        }
        p.saccade = (p.burst > 0 ? 0.2 + Math.random() * 0.2 : 0.45 + Math.random() * 1.6) / p.fidget
        p.burst = Math.max(0, p.burst - 1)
      }
    }
    const k = Math.min(1, dt * 26)
    p.headYaw += (p.yawTo - p.headYaw) * k
    p.headTilt += (p.tiltTo - p.headTilt) * k
    p.headNod += (p.nodTo - p.headNod) * k
  }

  /**
   * Walks to a point the way a bird does: steps round to face it (limited turn rate, hardly moving while it
   * is still side-on), speeds up, slows into the stop, and only ever travels the way it is facing.
   * Returns true once it has stopped within `stop` cm.
   */
  private steer(p: Pigeon, tx: number, tz: number, maxSpeed: number, stop: number, dt: number): boolean {
    const dx = tx - p.x
    const dz = tz - p.z
    const d = Math.sqrt(dx * dx + dz * dz)
    let target = 0
    if (d > stop) {
      const off = this.wrap(Math.atan2(dx, dz) - p.heading)
      p.heading = this.turnTowards(p.heading, p.heading + off, (p.speed < 3 ? 3.3 : 2.4) * dt)
      const facing = Math.max(0, Math.min(1, (Math.cos(off) - 0.45) / 0.5))
      target = Math.min(maxSpeed * facing, Math.sqrt(60 * Math.max(0, d - stop * 0.5)))
    }
    p.speed += Math.max(-45 * dt, Math.min(22 * dt, target - p.speed))
    p.x += Math.sin(p.heading) * p.speed * dt
    p.z += Math.cos(p.heading) * p.speed * dt
    return d <= stop && p.speed < 2.5
  }

  /** Not going anywhere: whatever speed is left runs out over a step. */
  private coast(p: Pigeon, dt: number) {
    if (p.speed > 0) {
      p.speed = Math.max(0, p.speed - 45 * dt)
      p.x += Math.sin(p.heading) * p.speed * dt
      p.z += Math.cos(p.heading) * p.speed * dt
    }
  }

  private wrap(a: number): number {
    while (a > Math.PI) {
      a -= Math.PI * 2
    }
    while (a < -Math.PI) {
      a += Math.PI * 2
    }
    return a
  }

  private turnTowards(from: number, to: number, maxStep: number): number {
    const diff = this.wrap(to - from)
    return from + Math.max(-maxStep, Math.min(maxStep, diff))
  }

  /** Crossfades the four clips. Whatever is not walking, hopping or flapping is the idle, so weights always sum to one. */
  private blendClips(p: Pigeon, walk: number, hop: number, flap: number, dt: number, flapBlend: number) {
    p.wFlap += (flap - p.wFlap) * Math.min(1, dt * flapBlend)
    p.wHop += (hop - p.wHop) * Math.min(1, dt * 16)
    p.wWalk += (walk - p.wWalk) * Math.min(1, dt * 9)
    if (!p.player) {
      return
    }
    const air = Math.min(1, p.wFlap + p.wHop)
    const wWalk = p.wWalk * (1 - air)
    const speed = this.recording ? this.animSpeed : 1
    for (const n of ALL_CLIPS) {
      const clip = p.player.getClip(n)
      if (!clip) {
        continue
      }
      if (n === CLIP_WALK) {
        clip.weight = wWalk
        clip.playbackSpeed = p.walkRate * speed
      } else if (n === CLIP_HOP) {
        clip.weight = p.wHop * (1 - p.wFlap)
        clip.playbackSpeed = p.hopRate * speed
      } else if (n === CLIP_FLAP) {
        clip.weight = p.wFlap
        clip.playbackSpeed = p.flapRate * speed
      } else {
        clip.weight = Math.max(0, 1 - wWalk - p.wHop * (1 - p.wFlap) - p.wFlap)
        clip.playbackSpeed = p.idleRate * speed
      }
    }
  }

  private applyPigeonTransform(p: Pigeon) {
    const t = p.holder.getTransform()
    // Feet on the underside of the pane, body hanging down into the sky.
    t.setLocalPosition(new vec3(p.x, p.y, p.z))
    const flip = quat.angleAxis(Math.PI, vec3.forward())
    t.setLocalRotation(quat.angleAxis(p.heading, vec3.up()).multiply(flip))
    const pt = p.pitchNode.getTransform()
    // The whole body tips only a little into a peck; the neck does the rest.
    const pitch = p.pitch + 0.05 * p.peckQ
    pt.setLocalRotation(quat.angleAxis(p.roll + p.shake, vec3.forward()).multiply(quat.angleAxis(pitch, vec3.right())))
    // Landing: the body sinks on its legs and springs back, feet staying where they are.
    const sq = p.bounceT < 1.2 ? -p.bounceAmp * Math.exp(-7 * p.bounceT) * Math.cos(19 * p.bounceT) : 0
    const s = p.nodeScale
    pt.setLocalScale(new vec3(s * (1 - 0.4 * sq), s * (1 + sq), s * (1 - 0.4 * sq)))
    // Where the feet meet the pane it catches a little light.
    if (!p.contact && this.contactMat) {
      p.contact = this.quadObject("FootContact", this.sceneObject, this.contactMat, 58)
      p.contact.getTransform().setLocalRotation(quat.angleAxis(-Math.PI / 2, vec3.right()))
    }
    if (p.contact) {
      const down = p.state !== "arrive" && p.y > -1.5
      p.contact.enabled = down
      if (down) {
        const sc = 120 * p.size
        p.contact.getTransform().setLocalPosition(new vec3(p.x, 0.2, p.z))
        p.contact.getTransform().setLocalScale(new vec3(sc, sc, 1))
      }
    }
  }

  /** Turns a joint about an axis given in world space, whatever way the joint itself is oriented. */
  private turnJoint(j: Joint | undefined, axis: vec3, angle: number) {
    if (j && Math.abs(angle) > 0.0005) {
      j.t.setWorldRotation(quat.angleAxis(angle, axis).multiply(j.t.getWorldRotation()))
    }
  }

  /**
   * Runs after the clips have posed the rig: adds what the four clips do not have - the head-bob of a walking
   * pigeon, the quick head turns, the neck strike of a peck, tail flicks, feet reaching forward to land.
   */
  private poseQuats(key: string, clip: PoseClip): quat[] {
    let q = this.poseCache[key]
    if (!q) {
      q = []
      for (let i = 0; i < clip.rot.length; i += 4) {
        q.push(new quat(clip.rot[i + 3], clip.rot[i], clip.rot[i + 1], clip.rot[i + 2]))
      }
      this.poseCache[key] = q
    }
    return q
  }

  private poseAt(key: string, clip: PoseClip, frame: number, j: number): quat {
    const q = this.poseQuats(key, clip)
    const n = CLIP_JOINTS.length
    const f = Math.max(0, Math.min(clip.frames - 1, frame))
    const f0 = Math.floor(f)
    const f1 = Math.min(clip.frames - 1, f0 + 1)
    return quat.slerp(q[f0 * n + j], q[f1 * n + j], f - f0)
  }

  private hipsAt(clip: PoseClip, frame: number): vec3 {
    const f = Math.max(0, Math.min(clip.frames - 1, frame))
    const f0 = Math.floor(f)
    const f1 = Math.min(clip.frames - 1, f0 + 1)
    const k = f - f0
    const h = clip.hips
    return new vec3(
      h[f0 * 3] + (h[f1 * 3] - h[f0 * 3]) * k,
      h[f0 * 3 + 1] + (h[f1 * 3 + 1] - h[f0 * 3 + 1]) * k,
      h[f0 * 3 + 2] + (h[f1 * 3 + 2] - h[f0 * 3 + 2]) * k
    )
  }

  /**
   * The authored poses are stored relative to the rig's rest pose. A bird in plain flapping flight is in a
   * known frame of the Flap clip, so the rest pose of every joint follows from what its joints read then.
   */
  private findRestPose(p: Pigeon) {
    if (p.state !== "arrive" || p.wFlap < 0.995 || !p.player) {
      return
    }
    if (this.restRot && this.restCheck !== 1) {
      return
    }
    const clip = p.player.getClip(CLIP_FLAP)
    if (!clip || clip.duration <= 0) {
      return
    }
    const t = p.player.getClipCurrentTime(CLIP_FLAP)
    const frame = (((t / clip.duration) % 1) + 1) % 1 * (POSE_FLAP.frames - 1)
    const rest: quat[] = []
    for (let i = 0; i < CLIP_JOINTS.length; i++) {
      const j = p.joints[CLIP_JOINTS[i]]
      if (!j) {
        return
      }
      rest.push(j.t.getLocalRotation().multiply(this.poseAt("flap", POSE_FLAP, frame, i).invert()))
    }
    if (this.restRot) {
      // Second reading at another moment of the wingbeat: the two agree only if the joints' own axes match.
      let worst = 0
      let name = ""
      for (let i = 0; i < rest.length; i++) {
        const a = (quat.angleBetween(rest[i], this.restRot[i]) * 180) / Math.PI
        if (a > worst) {
          worst = a
          name = CLIP_JOINTS[i]
        }
      }
      print("[pose] rest pose check: worst joint " + name + " differs by " + worst.toFixed(1) + " deg (frame " + frame.toFixed(1) + ")")
      this.restCheck = 2
      return
    }
    this.restRot = rest
    const hips = p.joints["hips"]
    const chest = p.joints["chest"]
    this.poseScale = chest.t.getLocalPosition().length / HIPS_LEN
    this.restHips = hips.t.getLocalPosition().sub(rest[0].multiplyVec3(this.hipsAt(POSE_FLAP, frame)).uniformScale(this.poseScale))
    this.restCheck = 1
    print("[pose] rest pose found at flap frame " + frame.toFixed(1) + ", scale " + this.poseScale.toFixed(3))
  }

  /** Blends the rig towards an authored pose. `which`: 0 all joints, 1 all but the wings. */
  private applyPose(p: Pigeon, key: string, clip: PoseClip, frame: number, headFrame: number, weight: number, which: number) {
    if (!this.restRot || weight <= 0.002) {
      return
    }
    const w = Math.min(1, weight)
    for (let i = 0; i < CLIP_JOINTS.length; i++) {
      if (which === 1 && WING_JOINT[i]) {
        continue
      }
      const j = p.joints[CLIP_JOINTS[i]]
      if (!j) {
        continue
      }
      const target = this.restRot[i].multiply(this.poseAt(key, clip, HEAD_JOINT[i] ? headFrame : frame, i))
      j.t.setLocalRotation(w >= 0.999 ? target : quat.slerp(j.t.getLocalRotation(), target, w))
    }
    const hips = p.joints["hips"]
    if (hips) {
      const target = this.restHips.add(this.restRot[0].multiplyVec3(this.hipsAt(clip, frame)).uniformScale(this.poseScale))
      hips.t.setLocalPosition(vec3.lerp(hips.t.getLocalPosition(), target, w))
    }
  }

  private poseBird(p: Pigeon) {
    const J = p.joints
    if (!J["head"] || !J["neck"]) {
      return
    }
    this.findRestPose(p)
    for (const n of POSED_JOINTS) {
      const j = J[n]
      if (j) {
        j.rot = j.t.getLocalRotation()
        j.pos = j.t.getLocalPosition()
        j.dirty = true
      }
    }
    const up = this.getTransform().up
    const fwd = p.holder.getTransform().forward
    let ax = fwd.cross(up)
    if (ax.length < 0.01) {
      return
    }
    // Turning about this axis by a positive angle swings the beak towards the glass.
    ax = ax.normalize()
    const grounded = p.state !== "arrive"
    const head = J["head"]
    const neck = J["neck"]
    if (grounded) {
      // The Idle clip sweeps the head slowly from side to side; hold it level instead and let the
      // quick turns below do the looking.
      head.t.setLocalRotation(quat.slerp(head.t.getLocalRotation(), HEAD_LEVEL, Math.max(0, 1 - p.wFlap)))
    }
    const q = p.peckQ
    p.peckQh += (q - p.peckQh) * Math.min(1, this.realDt * 20)
    if (this.restRot) {
      if (p.state === "land") {
        // Touchdown as authored on the artist's rig: sink, spring back, wings folding, tail flick, shuffle.
        this.applyPose(p, "land", POSE_LAND, 8 + p.landT * 30, 8 + p.landT * 30, 1 - this.smooth(0.62, 0.8, p.landT), 0)
      } else if (p.legs > 0.01) {
        // Braking flare: body back, tail down, feet reaching for the glass; the wings keep beating.
        this.applyPose(p, "land", POSE_LAND, 5, 5, 0.7 * p.legs, 1)
      }
      if (q > 0.002 && p.state !== "land") {
        // The peck as authored: hips tip, tail lifts as a counterweight, neck and head strike a beat later.
        this.applyPose(p, "peck", POSE_PECK, q * 8, p.peckQh * 8, Math.min(1, q * 5), 0)
      }
    } else if (q > 0.002) {
      // The body tips forward at the hips while the legs stay where they are.
      const hips = J["hips"]
      const toe = J["toes.L"]
      const stood = toe ? toe.t.getWorldPosition() : null
      this.turnJoint(hips, ax, this.peckHips * q)
      this.turnJoint(J["thigh.L"], ax, -this.peckHips * q)
      this.turnJoint(J["thigh.R"], ax, -this.peckHips * q)
      if (hips && toe && stood) {
        // Put the feet back exactly where they stood.
        hips.t.setWorldPosition(hips.t.getWorldPosition().add(stood.sub(toe.t.getWorldPosition())))
      }
      this.turnJoint(J["chest"], ax, this.peckChest * q)
      this.turnJoint(neck, ax, this.peckNeck * q)
      this.turnJoint(head, ax, this.peckHead * q)
      // The neck stretches out for the last of the way down.
      const reachOut = this.peckStretch * (p.size / 0.14) * q * q
      head.t.setWorldPosition(head.t.getWorldPosition().add(up.uniformScale(reachOut)).add(fwd.uniformScale(reachOut * 0.25)))
    }
    const walking = p.wWalk * (1 - Math.min(1, p.wFlap + p.wHop))
    if (grounded && walking > 0.03) {
      // Head-bob: the head stays put in the world while the body walks on under it, then darts forward.
      const clipT = p.player ? p.player.getClipCurrentTime(CLIP_WALK) : p.walkPhase * WALK_LEN
      const ph = ((((clipT / WALK_LEN) * 2 + this.bobShift) % 1) + 1) % 1
      const hold = 0.64
      const s = ph < hold ? 0.5 - ph / hold : -0.5 + this.smooth(0, 1, (ph - hold) / (1 - hold))
      const step = (p.ground * (WALK_LEN / 2)) / Math.max(0.6, p.walkRate)
      const amp = Math.min(step * hold * 1.25, this.bobMax * (p.size / 0.14)) * walking
      const move = fwd.uniformScale(s * amp * 0.5)
      neck.t.setWorldPosition(neck.t.getWorldPosition().add(move))
      head.t.setWorldPosition(head.t.getWorldPosition().add(move))
    }
    if (grounded) {
      const free = 1 - Math.min(1, q * 1.5)
      this.turnJoint(head, up, p.headYaw * free)
      this.turnJoint(head, fwd, p.headTilt * free)
      this.turnJoint(head, ax, p.headNod * free)
    }
    this.turnJoint(J["tail.001"], ax, p.tailA)
    if (p.legs > 0.01 && !this.restRot) {
      this.turnJoint(J["thigh.L"], ax, -0.32 * p.legs)
      this.turnJoint(J["thigh.R"], ax, -0.32 * p.legs)
    }
  }

  private onLateUpdate() {
    for (const p of this.pigeons) {
      this.poseBird(p)
    }
  }

  // ---------------------------------------------------------------- frame loop

  private onUpdate() {
    // Take back last frame's extra joint movement, so it never builds up on a joint a clip leaves alone.
    for (const p of this.pigeons) {
      for (const n of POSED_JOINTS) {
        const j = p.joints[n]
        if (j && j.dirty) {
          j.t.setLocalRotation(j.rot)
          j.t.setLocalPosition(j.pos)
          j.dirty = false
        }
      }
    }
    const real = Math.min(getDeltaTime(), 0.05)
    this.realDt = real
    this.updatePlacement(real)
    this.updateLook()
    // Recording aid: with debugTimeScale below 1, bringing the preview camera down close to the pane
    // slows the Lens to that speed (in effect a pause), so a moment can be held between captures.
    if (this.recording) {
      const camUp = this.camera.getTransform().getWorldPosition().y - this.getTransform().getWorldPosition().y
      const slow = camUp < 60 ? Math.max(0.001, Math.min(1, this.debugTimeScale)) : 1
      this.animSpeed = slow
      this.simulate(real * slow)
      return
    }
    this.simulate(real)
  }

  private simulate(dt: number) {
    this.updateApproach(dt)
    this.updateArrivals(dt)
    this.updateAudio(dt)
    this.updateGlowFx(dt)

    this.updateCups(dt)
    this.updateCrumbs(dt)
    for (const p of this.pigeons) {
      this.updatePigeon(p, dt)
    }
    if (DEBUG_AREA !== "" && this.placed) {
      // DEBUG-VIEW: wake the areas, then drop food into the chosen one every so often
      this.debugT += dt
      if (this.debugT > 1.5 && !this.awake) {
        this.wakeAreas()
        this.debugNext = 9
      }
      if (DEBUG_DROP && this.awake && this.debugT > this.debugNext && DEBUG_AREA !== "stand") {
        this.debugNext = this.debugT + 14
        const c = this.areaCentre(DEBUG_AREA)
        const crumb = this.spawnCrumb(new vec3(c.x + 20, 130, c.y + 25))
        if (crumb) {
          crumb.state = "falling"
          crumb.vel = vec3.zero()
        }
      }
    }
    if (this.paper) {
      this.paper.update(dt)
    }
    if (this.sky) {
      this.sky.update(dt)
    }
    if (this.stone) {
      this.stone.update(dt)
    }
    if (this.chick) {
      this.chick.update(dt)
    }
    if (this.camera) {
      // The names of the areas turn to face whoever is looking.
      const eye = this.worldToLocal(this.camera.getTransform().getWorldPosition())
      for (const o of this.areaLabels) {
        const p = o.getTransform().getLocalPosition()
        o.getTransform().setLocalRotation(quat.angleAxis(Math.atan2(eye.x - p.x, eye.z - p.z), vec3.up()))
      }
    }
    if (this.golconda) {
      this.golconda.update(dt, this.camera ? this.worldToLocal(this.camera.getTransform().getWorldPosition()) : null)
    }
  }
}
