/** @type {import('tailwindcss').Config} */
// Tokens: docs/rebrand/DESIGN_SYSTEM.md. Values live as CSS variables in src/styles.css.
const v = (name) => `hsl(var(--${name}) / <alpha-value>)`;

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    container: {
      center: true,
      padding: { DEFAULT: "1rem", sm: "1.5rem", lg: "2rem" },
      screens: { "2xl": "1200px" },
    },
    extend: {
      screens: { xs: "360px" },
      colors: {
        border: v("border"),
        input: v("input"),
        ring: v("ring"),
        background: v("background"),
        foreground: v("foreground"),
        copy: v("body"),
        subtle: v("subtle"),
        link: v("link"),
        primary: {
          DEFAULT: v("primary"),
          hover: v("primary-hover"),
          pressed: v("primary-pressed"),
          foreground: v("primary-foreground"),
          strong: v("primary-strong"),
          tint: v("primary-tint"),
          "tint-foreground": v("primary-tint-foreground"),
        },
        secondary: { DEFAULT: v("secondary"), foreground: v("secondary-foreground") },
        muted: { DEFAULT: v("muted"), foreground: v("muted-foreground") },
        accent: { DEFAULT: v("accent"), foreground: v("accent-foreground") },
        card: { DEFAULT: v("card"), foreground: v("card-foreground") },
        sage: { DEFAULT: v("sage"), tint: v("sage-tint"), foreground: v("sage-foreground") },
        lavender: v("lavender"),
        sunflower: {
          DEFAULT: v("sunflower"),
          tint: v("sunflower-tint"),
          foreground: v("sunflower-foreground"),
        },
        success: { DEFAULT: v("success"), tint: v("success-tint") },
        warning: { DEFAULT: v("warning"), tint: v("warning-tint") },
        danger: { DEFAULT: v("danger"), tint: v("danger-tint") },
        info: { DEFAULT: v("info"), tint: v("info-tint") },
      },
      // Coral text and borders need darker shades than the coral fill to stay
      // readable, so `text-primary` maps to the link colour (ember-700, 5.59:1)
      // and `border-primary` to ember-600 (4.09:1).
      textColor: {
        primary: { DEFAULT: v("link"), foreground: v("primary-foreground") },
      },
      borderColor: {
        primary: { DEFAULT: v("primary-strong") },
      },
      borderRadius: {
        sm: "6px",
        md: "10px",
        lg: "14px",
        xl: "20px",
        "2xl": "20px",
      },
      boxShadow: {
        sm: "0 1px 2px hsl(var(--shadow-color) / 0.06)",
        raised:
          "0 1px 2px hsl(var(--shadow-color) / 0.06), 0 2px 6px hsl(var(--shadow-color) / 0.04)",
        overlay:
          "0 4px 12px hsl(var(--shadow-color) / 0.08), 0 12px 32px hsl(var(--shadow-color) / 0.08)",
        modal:
          "0 8px 24px hsl(var(--shadow-color) / 0.12), 0 24px 64px hsl(var(--shadow-color) / 0.14)",
      },
      fontFamily: {
        sans: ["Figtree", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["'Bricolage Grotesque'", "Figtree", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      fontSize: {
        caption: ["0.8125rem", { lineHeight: "1.125rem" }],
        label: ["0.875rem", { lineHeight: "1.25rem", fontWeight: "500" }],
        body: ["0.9375rem", { lineHeight: "1.375rem" }],
        "body-lg": ["1.0625rem", { lineHeight: "1.625rem" }],
        "title-sm": ["1.125rem", { lineHeight: "1.5rem", fontWeight: "600" }],
        "title-md": ["1.375rem", { lineHeight: "1.75rem", fontWeight: "600" }],
        "title-lg": ["1.75rem", { lineHeight: "2.125rem", fontWeight: "600", letterSpacing: "-0.01em" }],
        "display-sm": ["2.5rem", { lineHeight: "2.875rem", fontWeight: "600", letterSpacing: "-0.01em" }],
        "display-lg": ["3.5rem", { lineHeight: "3.75rem", fontWeight: "700", letterSpacing: "-0.015em" }],
      },
      transitionTimingFunction: {
        standard: "cubic-bezier(.2,0,0,1)",
        enter: "cubic-bezier(.3,0,0,1)",
        exit: "cubic-bezier(.4,0,1,1)",
      },
      transitionDuration: { quick: "120ms", base: "200ms", gentle: "320ms" },
      keyframes: {
        shimmer: { "100%": { transform: "translateX(100%)" } },
        "toast-in": {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "dialog-in": { from: { opacity: "0", transform: "translateY(8px)" } },
      },
      animation: {
        shimmer: "shimmer 1.5s infinite",
        "toast-in": "toast-in 200ms cubic-bezier(.2,0,0,1)",
        "dialog-in": "dialog-in 320ms cubic-bezier(.3,0,0,1)",
      },
      maxWidth: { prose: "68ch" },
    },
  },
  plugins: [],
};
