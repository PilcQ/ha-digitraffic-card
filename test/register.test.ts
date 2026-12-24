import { expect, it } from "vitest";
import { register } from "../src/register";

it("registers at once outside Home Assistant", () => {
  register("x-plain", class extends HTMLElement {});
  expect(customElements.get("x-plain")).toBeDefined();
});

it("waits until Home Assistant has started", async () => {
  document.body.append(document.createElement("home-assistant"));
  register("x-waiting", class extends HTMLElement {});
  expect(customElements.get("x-waiting")).toBeUndefined();
  customElements.define("home-assistant", class extends HTMLElement {});
  await customElements.whenDefined("x-waiting");
  expect(customElements.get("x-waiting")).toBeDefined();
});
