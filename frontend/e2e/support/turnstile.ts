/**
 * Stands in for Cloudflare's script: https://challenges.cloudflare.com/turnstile/v0/api.js
 * "passes" answers by itself, as it does for nearly everyone. "asks" shows a box to tick first.
 */
export function turnstileScript(mode: "passes" | "asks" | "fails", siteKey: string): string {
  return `(() => {
    let widgets = 0;
    window.turnstile = {
      render(place, o) {
        if (o.sitekey !== ${JSON.stringify(siteKey)}) throw new Error("wrong site key");
        const answer = () => o.callback("human-" + crypto.randomUUID());
        setTimeout(() => {
          if (${JSON.stringify(mode)} === "fails") return o["error-callback"]("300010");
          if (${JSON.stringify(mode)} === "passes") return answer();
          const label = document.createElement("label");
          const box = document.createElement("input");
          box.type = "checkbox";
          box.onchange = answer;
          label.append(box, " Verify you are human");
          place.append(label);
          o["before-interactive-callback"]();
        }, 20);
        return "widget-" + ++widgets;
      },
      remove() {},
    };
  })();`;
}
