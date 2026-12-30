import { homedir, hostname, userInfo } from "node:os";

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Removes local paths, usernames, emails and account IDs from text bound for a committed log. */
export function redact(text: string, root = process.cwd()): string {
  return text
    .replaceAll(root, "<repo>")
    .replaceAll(homedir(), "~")
    .replace(/(?:\/private)?\/(?:Users|home)\/[^\s/:'"]+/g, "~")
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "<email>")
    .replace(/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, "<id>")
    .replace(/\b(?:user|org|acct|account)_[A-Za-z0-9]{8,}\b/g, "<id>")
    .replace(new RegExp(`\\b${escape(userInfo().username)}\\b`, "g"), "<user>")
    .replace(new RegExp(`\\b${escape(hostname())}\\b`, "g"), "<host>");
}
