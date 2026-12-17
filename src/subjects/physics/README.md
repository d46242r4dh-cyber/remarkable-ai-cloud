# Scientific Intelligence — physics (Agent 3)

`createPhysicsSolver()` (`solver.ts`) implements `SubjectSolver` for `physics`, using the
shared pipeline in `../math/shared/`. Everything is deterministic; no value is ever
invented for a missing quantity.

## Pipeline

1. **Extraction** (`problem.ts`): values with units from sentences (“a 5.0 kg cart”) or
   assignments (`m = 2 kg`, `a = ?`), the unknown from the question sentence, words that
   state values (“from rest” → u = 0, “comes to rest” → v = 0, “deceleration” → negative a),
   angles (θ), collisions (m₁, m₂, u₁, u₂), the student’s answer (`a = 20 m/s^2`,
   “I got 24 kN”) and written formulas (`KE = m*v`).
2. **Units** (`units.ts`, `quantities.ts`): fixed unit table (SI + common prefixes, km/h,
   min, h, kWh, …) → SI with the conversion shown; significant figures counted (trailing
   zeros of integers count; exact stated values do not limit precision).
3. **Formula selection** (`formulas.ts`): 52 formulas (kinematics, Newton’s laws, weight,
   momentum, impulse, inelastic collisions, work, energy, power, Ohm’s law, electrical
   power, charge, waves, period; Batch 2: friction, circular motion, gravitation and
   orbits, Coulomb’s law and field strength, torque, Snell’s law and critical angle, thin
   lens and magnification, specific and latent heat, springs, efficiency), each with rearrangements, assumptions and an
   explanation. Bounded chaining (≤ 5 rounds) through intermediate quantities; conflicting
   candidate values are reported as inconsistent data.
4. **Steps**: knowns, SI conversions, the unknown (scalar or vector), formula, rearranged
   formula, substitution, result, rounding to the least number of significant figures.
5. **Verification**: every formula used is re-checked by substitution, plus dimensional
   analysis (`dimensions.ts`).
6. **Representations**: position-, velocity- and acceleration–time graphs for constant
   acceleration; free-body diagrams (net force; weight and normal force on a surface).

## Assumptions (always listed in `Notes`)

* g = 9.81 m/s² near Earth’s surface; answers matching 9.8 or 10 m/s² are accepted with a
  notice.
* Free fall: a = g downward (downward positive), no air resistance.
* Constant acceleration, straight-line motion; ohmic resistors; isolated systems.

## Checking student work

Wrong unit (dimension mismatch), missing unit, factor-of-1000 / 3.6 / 60 / 3600 conversion
slips, a missing or doubled ½, sign (direction) errors, wrong value, and dimensionally
inconsistent written formulas. Missing variables are listed with the formulas that would
need them. Physically impossible results (negative time, v² < 0) ask the student to check
the data.

## Dedicated modules (Batch 2, `advanced/`)

Tried before the formula engine; each returns nothing when the question is not its kind.

* **Projectiles** (`projectile.ts`): components, time of flight, maximum height, range and
  impact velocity from a launch speed, angle and launch height; trajectory graph,
  component diagram; verified by substitution and energy conservation. A horizontal launch
  without a height is refused, not assumed.
* **Inclines** (`incline.ts`): weight components, normal force, friction, the static
  check (does it slide?) and acceleration; free-body diagram; friction is never assumed.
* **Circuits** (`circuits.ts`): series, parallel, and one series group with one parallel
  group; R_eq, currents, voltages, power; Kirchhoff loop/junction and power-balance
  verification; circuit diagram and component table.
* **Vectors** (`vectors.ts`): compass directions, “30° north of east”, bearings, angles to
  the horizontal; components, resultants, distance versus displacement; tip-to-tail diagram.

## Batch 3 additions

* **Change quantities** (`change.ts`): Δp, ΔE_k, impulse, "gain/loss of", from explicit or
  described initial and final states (from rest, stops, rebounds). Signs follow the stated
  convention (initial direction positive); the change is never replaced by the final value
  (R9-P01). Missing states are refused.
* **Inverse projectiles** (`inverse.ts`): the launch speed from the angle and the range,
  or every launch angle (0, 1 or 2) from the speed and the range, on level ground or from a
  launch height above the landing level. Uses
  u² = gR² / (2cos²θ(h₀ + R tan θ)) and the quadratic in tan θ; verified by simulating the
  forward problem. An out-of-reach range gives "No launch angle works" with the maximum
  range; a landing point above the launch point is refused. Giving one of two angles is
  reported as incomplete.
* **Incline with an applied force** (`inclineForce.ts`): one force parallel to the slope, up
  or down (the direction must be stated), with static/kinetic friction or a smooth slope;
  decides whether the object moves, then a = (|F ± mg sin θ| − μ_k N)/m. Verified by
  ΣF = m·a along and perpendicular to the slope. Horizontal or angled forces, several
  forces, connected objects and pulleys are refused.
* **Internal resistance** (`internal.ts`): one source (emf ε, internal resistance r) with one
  external resistor: current, terminal p.d., lost volts, powers and efficiency; or r from
  the terminal p.d. Verified by Kirchhoff's voltage law and the power balance. A terminal
  p.d. above the emf is refused as impossible; over-determined data are refused.
* **Units**: "in km/h" for a quantity of another dimension is flagged, never substituted
  (R9-P05); minutes, hours and seconds words are converted (R9-P03).
* **Safety**: a plotting-range limit drops only the graph, never a valid answer (S6-F10); a
  bare "C" next to temperature words is a clarification, not coulombs (S6-F08).

## Batch 4 additions

Every value below is checked independently of the formula that produced it; tests are in
`tests/unit/subjects/physics/dynamics.test.ts` with each expected value derived by hand.

* **Connected objects** (`connected.ts`): an Atwood machine (two hanging masses) and a block on
  a level table joined over a pulley to a hanging mass (frictionless, or with μ; the system
  stays at rest when the hanging weight does not exceed μ_s·m·g). Acceleration and tension;
  verified by Newton's second law for **each object separately** and by energy conservation
  over 1 m of motion. Refused: a pulley with mass, several pulleys, more than two objects,
  pulleys on slopes, unstated friction, unclear which object hangs.
* **Force at an angle on a level surface** (`angled.ts`): one pull or push at θ above or below
  the horizontal; normal force m·g ∓ F·sin θ, static check, acceleration. Verified by
  rebuilding the force from its components and by ΣF_y = 0, ΣF_x = m·a. "Above" or "below"
  must be stated (it changes the normal force); a pull that would lift the object off the
  surface is refused. This also corrects an earlier wrong answer (A3-B4-03): an angled pull
  with friction was answered as if the force were horizontal.
* **Head-on collisions** (`collisions.ts`): sticking together, elastic, or one final velocity
  given. Verified by recomputing the total momentum and kinetic energy object by object. A
  result that would create kinetic energy, or make the objects pass through each other, is
  refused as impossible. The direction of a second moving object is never assumed.
* **Simple harmonic oscillators** (`oscillations.ts`): a simple pendulum (small angles; more
  than 15° is refused) and a mass on a spring: period, frequency, angular frequency, and the
  length, mass or spring constant from a period. Verified through the opposite
  rearrangement and ω² = g/L (or k/m).
* **Checking**: a student value correctly rounded to its own significant figures (at least as
  many as the data allow) is accepted even when rounding moves it by more than 1.5 %
  (2.5 m/s² for 2.4525 m/s²).

## Checking (Batch 2 additions)

* Over-precise answers (significant figures) and **inconsistent given data** (a formula
  whose every quantity is given but not satisfied beyond rounding).
* Module-specific diagnoses: sin/cos swapped, time to the top only, level-ground range
  formula from a height, normal force taken as the weight, friction omitted or taken from
  the weight, parallel resistances added directly, magnitudes of vectors added directly.

## Not supported

Landing points above the launch point, forces at an angle to a slope, pulleys with mass or
on slopes, systems of several pulleys, collisions in two dimensions or with a coefficient of
restitution, explosions and recoil, large-angle, damped or forced oscillations, several sources or charging circuits, capacitors and bridge circuits, relativistic
or quantum physics, measurement uncertainties. These return **Needs clarification** or
**Not supported**, never a guessed answer.
