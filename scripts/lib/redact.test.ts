import { homedir, userInfo } from "node:os";
import { expect, it } from "vitest";
import { redact } from "./redact.ts";

it("removes paths, usernames, emails and account IDs", () => {
  const name = userInfo().username;
  const input = [
    "/work/repo/apps/web failed",
    `${homedir()}/notes.txt`,
    "/Users/someone/project and /home/other/project",
    "person.name+tag@mail.example.com",
    "account 123e4567-e89b-12d3-a456-426614174000",
    "user_01ABCDEFGHJK",
    `run by ${name}`,
  ].join("\n");
  const output = redact(input, "/work/repo");
  expect(output).toContain("<repo>/apps/web failed");
  for (const secret of [homedir(), "someone", "other", "person.name", "123e4567", "01ABCDEF"]) {
    expect(output).not.toContain(secret);
  }
  expect(output.split("\n").at(-1)).toBe("run by <user>");
});
