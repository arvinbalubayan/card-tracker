import { createAction } from '@reduxjs/toolkit';

/** Clears all in-memory state back to its initial values (after Reset app data). */
export const appReset = createAction('app/reset');
