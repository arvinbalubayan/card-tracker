import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';

import { DEFAULT_SETTINGS, getRepositories, type AppSettings } from '../../api/db';
import { isLockAvailable } from '../../api/security/biometrics';

export interface SettingsState extends AppSettings {
  status: 'idle' | 'loading' | 'ready' | 'error';
  /** Whether the device has a biometric or PIN. Null until checked. Not persisted. */
  lockAvailable: boolean | null;
}

const initialState: SettingsState = {
  ...DEFAULT_SETTINGS,
  status: 'idle',
  lockAvailable: null,
};

export const loadSettings = createAsyncThunk<{ settings: AppSettings; lockAvailable: boolean }>(
  'settings/load',
  async () => {
    try {
      const repos = await getRepositories();
      const [settings, lockAvailable] = await Promise.all([repos.settings.getAll(), isLockAvailable()]);
      return { settings, lockAvailable };
    } catch {
      throw new Error('Settings storage error');
    }
  },
);

export const saveSettings = createAsyncThunk<Partial<AppSettings>, Partial<AppSettings>>(
  'settings/save',
  async (values) => {
    try {
      const repos = await getRepositories();
      await repos.settings.setMany(values);
      return values;
    } catch {
      throw new Error('Settings storage error');
    }
  },
);

export const refreshLockAvailability = createAsyncThunk<boolean>('settings/lockAvailability', () =>
  isLockAvailable(),
);

const settingsSlice = createSlice({
  name: 'settings',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(loadSettings.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(loadSettings.fulfilled, (state, action) => {
        Object.assign(state, action.payload.settings);
        state.lockAvailable = action.payload.lockAvailable;
        state.status = 'ready';
      })
      .addCase(loadSettings.rejected, (state) => {
        state.status = 'error';
      })
      .addCase(saveSettings.fulfilled, (state, action) => {
        Object.assign(state, action.payload);
      })
      .addCase(refreshLockAvailability.fulfilled, (state, action) => {
        state.lockAvailable = action.payload;
      });
  },
});

export const settingsReducer = settingsSlice.reducer;
