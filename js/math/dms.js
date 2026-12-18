// ============================================================
// js/math/dms.js — phason-strain matrices from the DMS project
// ------------------------------------------------------------
// DMS (ts_quasi.PhasonDistoArray) shifts each reciprocal vector as
//     Q∥' = Q∥ + M · Q⊥          (M row-major a11..a33)
// in the m6d·mmm frame that this app also uses (stars.js). A real-space
// linear phason strain A, accepting x if x⊥ − A·x∥ ∈ W, has reciprocal
// lattice (q∥ + Aᵀq⊥, q⊥): q·x is unchanged. So the tiling strain is
//     A = Mᵀ
// and the multigrid normals e∥ + Aᵀe⊥ = e∥ + M·e⊥ are exactly the DMS
// distorted reciprocal vectors.
//
// Files understood:
//   slider_state_*.json / fit configs  bravais 'icosahedral':
//       fit_result.res_x (18 values, last 9 = phason) or initial_guess[15..23]
//   tripfit configs:                   crystal.phason (9 values)
// ============================================================

/** Fits shipped with the app (values copied from the DMS project files). */
export const DMS_PRESETS = [
  {
    id: 'ann913123',
    label: 'Annealed — scan 913123 dp3',
    source: 'iAlPdMn_Annealed_913223.json (COBYLA, opt 20.85)',
    M: [0.0014789119743006188, 0.0009511257375011186, -0.0001301035681143712,
        0.0012530938143059107, -9.992275718211238e-05, -0.0023277750673562744,
        -0.001200821408684134, -0.0016008380882193694, 0.000979290153668547],
  },
  {
    id: 'ann_trip',
    label: 'Annealed — tripfit, fixed a',
    source: 'TripleIntersections/iAlPdMn_Annealed_tripfit_18Sept2026+fixed_a.json',
    M: [-0.0049868028772323695, -3.1314559324455205e-06, -7.429906836256468e-06,
        5.123962177878816e-05, 0.002122310590324821, -0.0001696156347343105,
        0.00024245076167709687, -0.00129096323573037, 0.00019038965094332578],
  },
  {
    id: 'na913232',
    label: 'Not annealed — scan 913232 dp9',
    source: 'slider_state_913232_dp9.json (Powell)',
    M: [0.0007591956166660249, 7.321930816505904e-05, -3.343498907876867e-05,
        0.001119164966999986, -0.00021820109153409978, -0.0015150464694799277,
        -5.257398631195538e-05, 0.00047609662484868464, 0.0007637126169105985],
  },
  {
    id: 'na913232new',
    label: 'Not annealed — 913232 dp9 (new alg.)',
    source: 'slider_state_913232_dp9_NewAlg.json (COBYLA)',
    M: [-0.0013336959698736876, 0.00018613287949553753, -0.00010736724866004108,
        0.001522749053910382, 0.0007707301100675141, -0.0011267401637930297,
        -0.0019932556524199473, 0.00010229557722236602, 0.0012250743690233],
  },
];

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const nine = (a) => Array.isArray(a) && a.length >= 9 && a.slice(0, 9).every(isNum);

/**
 * Pull the 9-element DMS phason matrix out of a parsed JSON file.
 * Returns { M, label, source } or throws with a readable message.
 */
export function parseDMS(j, name = 'file') {
  if (!j || typeof j !== 'object') throw new Error('not a JSON object');
  const brav = j.bravais || (j.computation && j.computation.bravais);
  if (brav && !String(brav).startsWith('icosahedral')) throw new Error(`bravais is '${brav}', not icosahedral`);
  if (j.crystal && nine(j.crystal.phason)) {
    return { M: j.crystal.phason.slice(0, 9), label: name, source: `${name} (tripfit crystal.phason)` };
  }
  const rx = j.fit_result && j.fit_result.res_x;
  if (Array.isArray(rx) && rx.length === 18 && rx.every(isNum)) {
    return { M: rx.slice(9, 18), label: name, source: `${name} (fit_result)` };
  }
  const ig = j.initial_guess;
  if (Array.isArray(ig) && ig.length >= 24 && ig.slice(15, 24).every(isNum)) {
    return { M: ig.slice(15, 24), label: name, source: `${name} (initial_guess[15:24])` };
  }
  if (nine(j.phason)) return { M: j.phason.slice(0, 9), label: name, source: name };
  throw new Error('no phason matrix found (expected fit_result, initial_guess or crystal.phason)');
}

/** DMS M (9, row-major) × amplification → tiling strain A = Mᵀ as rows. */
export function tilingStrain(M, amp = 1) {
  return [0, 1, 2].map((a) => [0, 1, 2].map((b) => amp * M[3 * b + a]));
}

/** Frobenius norm of a 9-vector. */
export const norm9 = (M) => Math.hypot(...M);
