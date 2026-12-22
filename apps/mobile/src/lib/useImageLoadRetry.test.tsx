import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { IMAGE_RETRY_DELAYS_MS, type ImageReload, useImageLoadRetry } from "./useImageLoadRetry";

let load: ReturnType<typeof useImageLoadRetry>;
let root: ReturnType<typeof createRoot>;
const reauthorize = vi.fn();

function Probe(props: {
  readonly uri: string | null;
  readonly reload: ImageReload;
  readonly onRender: (value: typeof load) => void;
}) {
  props.onRender(useImageLoadRetry(props.uri, props.reload));
  return null;
}
const keepLoad = (value: typeof load) => {
  load = value;
};
const render = (uri: string | null, generation = 0) =>
  act(async () =>
    root.render(<Probe uri={uri} reload={{ generation, reauthorize }} onRender={keepLoad} />),
  );
const fail = () => act(async () => load.onError());
const wait = (ms: number) => act(async () => vi.advanceTimersByTime(ms));
const failForGood = async () => {
  for (const delay of IMAGE_RETRY_DELAYS_MS) {
    await fail();
    await wait(delay);
  }
  await fail();
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  reauthorize.mockClear();
  root = createRoot(document.createElement("div"));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
});

it("asks again after each wait, then reports the failure", async () => {
  await render("a");
  for (const [index, delay] of IMAGE_RETRY_DELAYS_MS.entries()) {
    await fail();
    expect(load).toMatchObject({ waiting: true, failed: false, attempt: index });
    await wait(delay);
    expect(load).toMatchObject({ waiting: false, failed: false, attempt: index + 1 });
  }
  await fail();
  expect(load).toMatchObject({ waiting: false, failed: true });
  expect(reauthorize).toHaveBeenCalledOnce();
});

it("does not reload a shown image when its URL is renewed or the environment reconnects", async () => {
  await render("a");
  await act(async () => load.onLoad());
  await render("b");
  await render("b", 1);
  expect(load.attempt).toBe(0);
});

it("starts over on a tap, a new URL or a reconnect", async () => {
  await render("a");
  await failForGood();
  await act(async () => load.retry());
  expect(load.failed).toBe(false);
  expect(reauthorize).toHaveBeenCalledTimes(2);

  await failForGood();
  // The URL a tap asked for is not signed again for the failures that follow it.
  expect(reauthorize).toHaveBeenCalledTimes(2);
  await render("b");
  expect(load.failed).toBe(false);

  await failForGood();
  const { attempt } = load;
  await render("b", 1);
  expect(load).toMatchObject({ failed: false, attempt: attempt + 1 });
});

it("signs a URL again for a failure after the image has loaded", async () => {
  await render("a");
  await fail();
  await wait(IMAGE_RETRY_DELAYS_MS[0]!);
  await act(async () => load.onLoad());
  await fail();
  expect(reauthorize).toHaveBeenCalledTimes(2);
});
