/**
 * A stand-in for Google's sign-in script (https://accounts.google.com/gsi/client).
 * It draws a plain button and answers with a token that carries the page's client ID and
 * one-time code, which is what the mock backend checks.
 */
export const googleScript = ({ closesWindow }: { closesWindow: boolean }) => `(() => {
  const TEXT = { signin_with: "Sign in with Google", signup_with: "Sign up with Google", continue_with: "Continue with Google" };
  const b64url = (o) => btoa(JSON.stringify(o)).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, "");
  let config;
  window.google = { accounts: { id: {
    initialize(c) { config = c; },
    renderButton(parent, options) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = TEXT[options.text];
      button.dataset.theme = options.theme;
      button.style.cssText = "height:40px;border-radius:4px;border:1px solid #747775;width:" + options.width + "px;" +
        (options.theme === "outline" ? "background:#fff;color:#1f1f1f" : "background:#131314;color:#e3e3e3");
      button.onclick = () => {
        if (${closesWindow}) return; // Google says nothing when its window is closed.
        const token = [{ alg: "RS256" }, { iss: "https://accounts.google.com", aud: config.client_id, nonce: config.nonce }];
        config.callback({ credential: token.map(b64url).join(".") + ".e2e-signature" });
      };
      parent.replaceChildren(button);
    },
  } } };
})();`;
