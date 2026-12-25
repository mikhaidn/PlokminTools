/** Everybody's colour, by their place in the room. The same eight as the players in src/motion/motion.css. */
export const COLOURS = ['#ff6a2b', '#2fc4e0', '#62cf6a', '#f06ab8', '#ffd23f', '#a78bff', '#f4f2ff', '#d81e3f'] as const;

/** Text that can be read on it. */
export const inkOn = (n: number): string => (n === 7 ? '#ffffff' : '#1b1f45');
