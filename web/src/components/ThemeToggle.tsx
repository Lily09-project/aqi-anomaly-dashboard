import { setTheme, useTheme } from "../lib/theme";
import { Icon } from "./Icon";

/** One button that names what it will do; light stays the default whatever the system prefers. */
export function ThemeToggle() {
  const dark = useTheme() === "dark";
  const label = dark ? "切換成淺色" : "切換成深色";
  return (
    <button type="button" className="theme-toggle" aria-label={label} title={label} onClick={() => setTheme(dark ? "light" : "dark")}>
      <Icon name={dark ? "sun" : "moon"} size={20} />
    </button>
  );
}
