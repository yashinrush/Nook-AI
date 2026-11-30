// The notch's views and the order you scroll through them. This is the one
// place that defines the carousel: the notch and the UI smoke test
// (scripts/ui-smoke) both read it, so changing the order is a one-line edit.

export type NookMode =
  | "music"
  | "calendar"
  | "command-center"
  | "status"
  | "todo"
  | "shelf"
  | "wifi"
  | "bluetooth"
  | "spotlight"
  | "clipboard"
  | "notes"
  | "focus"
  | "system";

/**
 * Scroll order. Scrolling down from Status (the resting "home" view) goes
 * Focus → Spotlight → To-Do → … and wraps around. Music only appears while
 * media is available and sits just before Status, so it never shifts the
 * positions of the views after home.
 */
export const CAROUSEL_ORDER: readonly NookMode[] = [
  "command-center",
  "music",
  "status",
  "focus",
  "spotlight",
  "todo",
  "notes",
  "clipboard",
  "shelf",
  "system",
  "calendar",
];

/** Full-size panels: fixed size, stay open when the pointer leaves the notch. */
export const PANEL_MODES: ReadonlySet<NookMode> = new Set<NookMode>([
  "todo", "shelf", "wifi", "bluetooth", "spotlight", "clipboard", "notes", "focus", "system",
]);

/** Panels that can each be hidden in Settings › Notch › Nook Panels. */
export const OPTIONAL_PANELS = ["clipboard", "notes", "focus", "system"] as const;

export function panelEnabled(mode: string) {
  try {
    return localStorage.getItem(`nook-panel-${mode}-enabled`) !== "false";
  } catch {
    return true;
  }
}

/** The views currently reachable by scrolling, in order. */
export function carouselModes(opts: { hasMusic: boolean; hasCalendar: boolean; enabledPanels: ReadonlySet<string> }): NookMode[] {
  return CAROUSEL_ORDER.filter((m) => {
    if ((OPTIONAL_PANELS as readonly string[]).includes(m) && !opts.enabledPanels.has(m)) return false;
    if (m === "music" && !opts.hasMusic) return false;
    if (m === "calendar" && !opts.hasCalendar) return false;
    return true;
  });
}
