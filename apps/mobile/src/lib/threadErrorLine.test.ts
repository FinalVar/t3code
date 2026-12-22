import { mSource } from "gt-react-native";
import { expect, it } from "vite-plus/test";

import { threadErrorLine } from "./threadErrorLine";

const line = (text: string) => threadErrorLine(text, mSource);

it("says what a web page in place of an answer means", () => {
  expect(line("403 <!DOCTYPE html><html><head><title>Blocked</title>")).toBe(
    "Request refused (403)",
  );
  expect(line("API Error: 502 <html><body>Bad gateway</body></html>")).toBe(
    "Service unavailable (502)",
  );
  expect(line("<html><head><title>429 Too Many Requests</title></head></html>")).toBe(
    "Too many requests (429)",
  );
  expect(line("404 <!doctype html>")).toBe("Request failed (404)");
  expect(line("<!DOCTYPE html><title>Sign in</title>")).toBe(
    "The service answered with a web page",
  );
});

it("takes the sentence out of a JSON body", () => {
  expect(
    line('400 {"type":"error","error":{"type":"invalid_request_error","message":"Bad model"}}'),
  ).toBe("Bad model");
  expect(line('{"detail":"Not allowed"}')).toBe("Not allowed");
  expect(line('{"error":{"message":"403 <!DOCTYPE html>"}}')).toBe("Request refused (403)");
});

it("leaves an error that is already a sentence alone", () => {
  for (const text of [
    "Claude API rate limit reached. Try again later.",
    "Process exited with code 500",
    "Unexpected token { in config",
    'Could not parse {"a":',
    "",
  ])
    expect(line(text)).toBe(text);
});
