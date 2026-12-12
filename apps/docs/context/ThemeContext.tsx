"use client";

import React, { createContext, useContext, useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: any }> = ({ children }) => {
  const [theme, setTheme] = useState<Theme>('dark');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    let initialTheme: Theme = 'dark';
    try {
      // Check localStorage first; ignore system preference so dark is always the default
      const storedTheme = localStorage.getItem('theme-preference');
      if (storedTheme === 'light' || storedTheme === 'dark') {
        initialTheme = storedTheme;
      }

      // Initialize glass controls from localStorage
      const storedAlpha = localStorage.getItem('glass-alpha');
      const storedBlur = localStorage.getItem('glass-blur');
      if (storedAlpha) {
        document.documentElement.style.setProperty('--glass-bg-alpha', storedAlpha);
      }
      if (storedBlur) {
        document.documentElement.style.setProperty('--glass-blur', storedBlur);
      }
    } catch {
      // Keep default dark theme when storage is unavailable
    }

    setTheme(initialTheme);
    document.documentElement.setAttribute('data-theme', initialTheme);
    setMounted(true);
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => {
      const newTheme = prev === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', newTheme);
      try {
        localStorage.setItem('theme-preference', newTheme);
      } catch {
        // Ignore storage write failures
      }
      return newTheme;
    });
  };

  // During SSR or before mount, use default 'dark' theme
  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      <div style={{ visibility: mounted ? 'visible' : 'hidden', display: 'contents' }}>
        {children}
      </div>
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
