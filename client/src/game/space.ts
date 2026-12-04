import * as THREE from 'three';
import { MATCH } from '@irondune/shared';

/**
 * The game is played on a flat plane (x to the right, y DOWN, like the server's numbers).
 * In 3D that plane is z = 0, with y flipped so up is up. Depth (z) is pure scenery:
 * positive z comes toward the camera, negative z goes back toward the mountains.
 */
export const toV3 = (x: number, y: number, z = 0, out = new THREE.Vector3()): THREE.Vector3 => out.set(x, -y, z);

/** The ground strip the tanks drive on is flat from back to front over this half-depth. */
export const PLAY_HALF_DEPTH = 34;
/** Where the ground is cut off in front, showing its layered side like a diorama. */
export const FRONT_Z = 46;
/** How far the cut face reaches down (world y). */
export const FACE_BOTTOM = 1900;
/** The line tanks stand on sits half a ground band above the heightmap value (see walkY). */
export const WALK_OFFSET = MATCH.groundBand * 0.5;
