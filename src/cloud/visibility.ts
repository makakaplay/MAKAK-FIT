// Expose the full previous interface in builds that explicitly enable it.
export const classicInterface = import.meta.env.VITE_MAKAK_FIT_CLASSIC === 'true';
