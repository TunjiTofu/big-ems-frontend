// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("app/globals.css", "utf8");
const root = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")));

function token(name: string): string {
  const value = new RegExp(`--${name}: ([^;]+);`).exec(root)?.[1];
  if (!value) throw new Error(`No token called --${name}`);
  const reference = /^var\(--([\w-]+)\)$/.exec(value);
  return reference ? token(reference[1]) : value;
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5]
    .map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(first: string, second: string) {
  const [light, dark] = [luminance(token(first)), luminance(token(second))].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

describe("colour tokens", () => {
  it.each([
    ["navy", "#002343"], ["primary", "#1a4e9a"], ["sky", "#86ccf0"], ["amber", "#ffab02"], ["bg", "#f6f8fb"],
    ["surface", "#ffffff"], ["border", "#d5dde6"], ["input-border", "#7b8794"], ["text", "#1f2933"], ["text-muted", "#52606d"],
  ])("--%s is %s", (name, value) => expect(token(name)).toBe(value));

  it.each([
    ["text", "bg"], ["text-muted", "bg"], ["text-muted", "surface"], ["primary", "bg"], ["surface", "primary"], ["surface", "navy"],
    ...["neutral", "progress", "your-turn", "success", "warning", "danger"].map((tone) => [`tone-${tone}`, `tone-${tone}-bg`]),
  ])("%s on %s meets WCAG AA", (text, background) => expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5));

  it("uses amber through the your-turn tone only", () => {
    expect(css.match(/var\(--amber\)/g)).toHaveLength(1);
  });
});
