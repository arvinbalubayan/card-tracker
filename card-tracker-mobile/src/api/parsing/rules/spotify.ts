import { serviceRule } from './common';

/** Spotify Premium receipts. */
export const spotifyRule = serviceRule({ id: 'spotify', serviceKey: 'spotify', detect: /\bspotify\b/i });
