// Agent 3 closure (D-29, Agent 5 I6/I8): a condition stated in the question that the engine's
// models do not include. The motion formulas assume no air resistance, and Newton's second law is
// applied to ONE force taken as the net force. When a question states that air resistance (drag)
// acts on an object moving under gravity, a drag-free answer is an answer to a different problem,
// and a drag force is not the net force of a falling object: the question is refused. Air
// resistance stated as neglected, and horizontal motion with one resistive force (which then IS
// the net force), are unaffected. Pure text checks; no value is computed here.

/** Air resistance stated as absent: these phrases are removed before looking for stated drag. */
const NEGATED = new RegExp([
  String.raw`\b(?:neglect(?:s|ing|ed)?|ignor(?:e|es|ing|ed)|disregard(?:s|ing|ed)?|without|no|zero)\s+(?:any\s+|the\s+|all\s+)?(?:air[\s-]resistance|air[\s-]drag|drag(?:\s+forces?)?|air\s+friction)\b`,
  String.raw`\b(?:air[\s-]resistance|air[\s-]drag|drag(?:\s+forces?)?|air\s+friction)\s+(?:is|are|can\s+be|may\s+be|should\s+be|is\s+to\s+be|will\s+be)\s+(?:neglected|ignored|negligible|disregarded|zero)\b`,
  String.raw`\b(?:in\s+the\s+)?absence\s+of\s+(?:air[\s-]resistance|drag)\b`,
].join('|'), 'gi');

/** Air resistance, drag or a resistive force of a fluid, stated as acting. "dragged" (a pull) is not drag. */
const DRAG = new RegExp([
  String.raw`\bair[\s-]resistance\b`, String.raw`\bair[\s-]drag\b`, String.raw`\baerodynamic\s+drag\b`, String.raw`\bair\s+friction\b`,
  String.raw`\bdrag[\s-]forces?\b`, String.raw`\b(?:quadratic|linear|viscous|fluid)\s+drag\b`,
  String.raw`\bdrag\s+(?:is|was|acts?|of|proportional|coefficient)\b`,
  String.raw`\b(?:the|a|against|with|any)\s+drag\b(?!\s+(?:it|them|him|her|the|a|an|this|that|its|their|his|my|our|your)\b)`,
  String.raw`\bresist(?:ive|ance)\s+forces?\b`, String.raw`\b(?:fluid|water)\s+resistance\b`, String.raw`\bterminal\s+(?:velocity|speed)\b`,
].join('|'), 'i');

/** The object moves under gravity: its weight acts along the motion, so a drag force is not the net force. */
const UNDER_GRAVITY = /\b(?:fall(?:s|ing|en)?|fell|drop(?:s|ped)?|released|thrown|throws?|launched|projectile|rises|rising|ascend(?:s|ing)?|descend(?:s|ing)?|sinks?|sinking|parachut\w*|skydiv\w*|lands?|landing|hits\s+the\s+ground|height|high|cliff|tower|vertical(?:ly)?|upwards?|downwards?|free[\s-]?fall|pendulum|swing(?:s|ing)?|incline|slope|ramp|terminal)\b/i;

/** The refusal reason when stated drag would be left out, or null when the drag-free model is what was asked. */
export function statedDragReason(text: string): string | null {
  const lower = text.toLowerCase().replace(NEGATED, ' ');
  if (!DRAG.test(lower) || !UNDER_GRAVITY.test(lower)) return null;
  return 'The question states that air resistance (drag) acts on an object moving under gravity. The engine’s formulas for this motion assume no air resistance, and it does not combine a drag force with the weight, so a drag-free answer would answer a different problem. If air resistance is to be neglected, say so (for example “neglecting air resistance”).';
}
