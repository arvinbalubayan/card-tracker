import { useContext } from 'react';

import { ThemeContext, type AppTheme } from '../theme/ThemeProvider';

export function useTheme(): AppTheme {
  return useContext(ThemeContext);
}
