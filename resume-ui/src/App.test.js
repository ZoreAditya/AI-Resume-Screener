import { render, screen } from "@testing-library/react";
import App from "./App";

test("renders the resume upload heading", async () => {
  global.fetch = jest.fn((url) => {
    if (String(url).includes("/status")) {
      return Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            configured: false,
            provider: "Gemini",
            model: "gemini-2.5-flash",
            message: "Gemini AI key is missing.",
          }),
      });
    }

    if (String(url).includes("/history")) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve([]),
      });
    }

    return Promise.resolve({
      ok: false,
      json: () => Promise.resolve({}),
    });
  });

  render(<App />);
  expect(
    await screen.findByRole("heading", { name: /upload resume/i })
  ).toBeInTheDocument();
});
