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

/**
 * Starts all four clips. `playAll` alone is not enough: a clip that has no weight at that moment is left
 * stopped, and later shows nothing however much weight it is given, so each one is started by name as well
 * (as the birds over the hole do).
 */
export function startClips(player: AnimationPlayer) {
  player.playAll()
  for (const name of [WALK_CLIP, HOP_CLIP, FLAP_CLIP, IDLE_CLIP]) {
    if (player.getClip(name)) {
      try {
        player.playClipAt(name, 0)
      } catch (e) {
        // starts when it next has weight
      }
    }
  }
}
