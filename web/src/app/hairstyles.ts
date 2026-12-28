// The names of the hair styles, kept apart from the 3D code so a screen can list them without loading it.
export const HAIR_STYLES = ['none', 'buzz', 'short', 'swept', 'side', 'curls', 'afro', 'bob', 'long', 'waves', 'ponytail', 'bun'] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];
