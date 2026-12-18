import { expect, it } from "vite-plus/test";

import { barOverlap } from "./barOverlap";

it("keeps Android content below an in-flow bar", () => {
  expect(barOverlap({ os: "android", floating: false, barInset: 87 })).toBe(0);
});

it("insets Android content by the whole bar when the bar floats over it", () => {
  expect(barOverlap({ os: "android", floating: true, barInset: 87 })).toBe(87);
});

it("leaves the iOS bar overlap as it was, floating or not", () => {
  expect(barOverlap({ os: "ios", floating: false, barInset: 68 })).toBe(68);
  expect(barOverlap({ os: "ios", floating: true, barInset: 68 })).toBe(68);
});
