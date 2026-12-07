import { X } from "lucide-react";
import { STUDIO_THEMES } from "../lib/themes";

interface ThemeModalProps {
  currentTheme: string;
  onSelect: (themeId: string) => void;
  onClose: () => void;
}

export function ThemeModal({ currentTheme, onSelect, onClose }: ThemeModalProps) {
  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="选择主题">
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2 className="modal-title">主题配色</h2>
          <button type="button" className="btn-ghost" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </button>
        </div>
        <div className="theme-grid">
          {STUDIO_THEMES.map((theme) => (
            <button
              key={theme.id}
              type="button"
              className={`theme-item ${currentTheme === theme.id ? "active" : ""}`}
              onClick={() => onSelect(theme.id)}
            >
              <span>{theme.name}</span>
              <span className="swatch-row" aria-hidden="true">
                {theme.swatches.map((hex) => (
                  <span key={hex} className="swatch" style={{ backgroundColor: hex }} />
                ))}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
