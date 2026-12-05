// Cosmetic attack ordering shared by prediction and the authoritative simulation.
// The actual damage, range and attack cooldown are unchanged.
export const KNIFE_COMBO_RESET = 1.2;
export const nextKnifeCut = (next = 0, idle = Infinity) => idle + 1e-6 >= KNIFE_COMBO_RESET ? 0 : next & 1;
