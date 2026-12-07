export interface StudioThemeOption {
  id: string;
  name: string;
  swatches: [string, string, string];
  isDark: boolean;
}

export const STUDIO_THEMES: StudioThemeOption[] = [
  { id: "ceramic-teal", name: "青瓷", swatches: ["#f7faf9", "#00aabb", "#d9822b"], isDark: false },
  { id: "ceramic-dark", name: "深海青瓷", swatches: ["#0f1719", "#38beca", "#e39b43"], isDark: true },
  { id: "peach-nendo", name: "乐桃奶油", swatches: ["#fff9f3", "#e65080", "#2d8a68"], isDark: false },
  { id: "catppuccin-latte", name: "Catppuccin Latte", swatches: ["#eff1f5", "#179299", "#df8e1d"], isDark: false },
  { id: "catppuccin-mocha", name: "Catppuccin Mocha", swatches: ["#1e1e2e", "#89b4fa", "#f9e2af"], isDark: true },
  { id: "tokyo-night", name: "Tokyo Night", swatches: ["#1a1b26", "#2ac3de", "#e0af68"], isDark: true },
  { id: "nord-light", name: "Nord Snow", swatches: ["#eceff4", "#5e81ac", "#d08770"], isDark: false },
  { id: "nord-dark", name: "Nord Polar", swatches: ["#2e3440", "#88c0d0", "#ebcb8b"], isDark: true },
  { id: "gruvbox-light", name: "Gruvbox Light", swatches: ["#fbf1c7", "#458588", "#d79921"], isDark: false },
  { id: "gruvbox-dark", name: "Gruvbox Dark", swatches: ["#282828", "#83a598", "#fabd2f"], isDark: true },
  { id: "rose-pine-dawn", name: "Rosé Pine Dawn", swatches: ["#faf4ed", "#286983", "#ea9d34"], isDark: false },
  { id: "everforest-light", name: "Everforest", swatches: ["#fdf6e3", "#35a77c", "#dfa000"], isDark: false },
  { id: "kanagawa", name: "Kanagawa", swatches: ["#1f1f28", "#7e9cd8", "#e6c384"], isDark: true },
];

export const THEME_STORAGE_KEY = "studio-theme";

export function getSavedTheme(): string {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved && STUDIO_THEMES.some((t) => t.id === saved)) {
      return saved;
    }
  } catch {
    // ignore storage access errors
  }
  return "ceramic-teal";
}

export function applyStudioTheme(themeId: string): void {
  const valid = STUDIO_THEMES.some((t) => t.id === themeId) ? themeId : "ceramic-teal";
  if (valid === "ceramic-teal") {
    delete document.documentElement.dataset.studioTheme;
  } else {
    document.documentElement.dataset.studioTheme = valid;
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, valid);
  } catch {
    // ignore storage access errors
  }
}
