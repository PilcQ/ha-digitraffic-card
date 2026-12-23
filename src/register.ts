/**
 * Home Assistant swaps window.customElements for its own registry while it starts, and an
 * element defined before that is lost ("Custom element doesn't exist"). So wait for the app.
 */
export function register(name: string, element: CustomElementConstructor): void {
  const define = () => {
    if (!customElements.get(name)) {
      customElements.define(name, element);
    }
  };
  if (document.querySelector("home-assistant") && !customElements.get("home-assistant")) {
    void customElements.whenDefined("home-assistant").then(define);
  } else {
    define();
  }
}
