/**
 * One plain sentence per event (lib/history.ts, describeEvent), used by the
 * submission's page and by the connector so both tell the same story. The
 * events only production's scheduled jobs write (reminders, late turns) and
 * the deadline changes the miniature leaves out are not listed here.
 */

import { formatDue, type Instant } from "./calendar";
import type { EventRow } from "./register";

export function describeEvent(e: EventRow, now: Instant): { text: string; note: string | null } {
  const who = e.actor_name ?? "Someone";
  const team = e.team_name ?? "the team";
  const data = e.data ?? {};
  const fromClaude = e.via === "claude" ? " from Claude" : "";
  // A decision, an ask or a new version started with a button in the card in Claude.
  const inClaude = e.via === "claude" ? ", in Claude" : "";
  const version = e.version_n ? `version ${e.version_n}` : "a version";

  switch (e.type) {
    case "created":
      return {
        text: `${who} created the submission${fromClaude}${typeof data.neededBy === "string" ? `, needed by ${formatDue(data.neededBy, now)}` : ""}.`,
        note: null,
      };
    case "version_started":
      return { text: `${who} started ${version}${inClaude}.`, note: null };
    case "note_changed":
      return { text: `${who} changed the note on ${version}.`, note: null };
    case "precheck_saved": {
      const findings = Number(data.findings ?? 0);
      const open = Number(data.open ?? 0);
      const rulebook = data.rulebook ? `, rulebook v${String(data.rulebook)}` : "";
      return {
        text: `${who} saved a pre-check${fromClaude}: ${findings} finding${findings === 1 ? "" : "s"}, ${open} open${rulebook}.`,
        note: null,
      };
    }
    case "notes_saved":
      return { text: `${who} saved draft review notes${fromClaude} for ${team}.`, note: null };
    case "item_note":
      return {
        text: `${who} added a note to finding ${typeof data.item === "string" ? data.item : "?"}${fromClaude}.`,
        note: e.note,
      };
    case "handed_over": {
      const files = Number(data.files ?? 0);
      return { text: `${who} handed over ${version}, ${files} file${files === 1 ? "" : "s"}${fromClaude}.`, note: e.note };
    }
    case "sent_to_team":
      return { text: `Sent to ${team}.`, note: null };
    case "approved":
      return { text: `${who} approved ${version} for ${team}${inClaude}.`, note: e.note };
    case "changes_requested":
      return { text: `${who} requested changes for ${team}${data.making === true ? " and is making them" : ""}${inClaude}.`, note: e.note };
    case "sign_off_asked":
      return {
        text: `${who} asked ${typeof data.name === "string" ? data.name : "someone"} to sign off ${version} for ${team}${inClaude}.`,
        note: e.note,
      };
    case "turns_changed": {
      const to = typeof data.to === "string" ? data.to : "a new order";
      const from = typeof data.from === "string" ? ` (was ${data.from})` : "";
      return { text: `${who} changed the turns still to come for ${version} to ${to}${from}.`, note: e.note };
    }
    case "review_order_changed": {
      const to = typeof data.to === "string" ? data.to : "a new order";
      const from = typeof data.from === "string" ? ` (was ${data.from})` : "";
      return { text: `${who} changed the review order to ${to}${from}${e.via === "claude" ? ", from Claude" : ""}.`, note: null };
    }
    // After Compliance asked for changes (anchorOf).
    case "round_set": {
      const to = typeof data.to === "string" ? data.to : "a review order";
      if (data.kept === true) return { text: `${who} set the next round${fromClaude}, keeping the review order: ${to}.`, note: null };
      const from = typeof data.from === "string" ? ` (was ${data.from})` : "";
      return { text: `${who} set the next round${fromClaude}: ${to}${from}.`, note: null };
    }
    case "released":
      return { text: `${version.charAt(0).toUpperCase()}${version.slice(1)} locked and released.`, note: null };
    case "withdrawn":
      return { text: `${who} withdrew the submission.`, note: null };
    case "email_sent": {
      if (Number(data.sent ?? 0) === 0) return { text: "No one to email.", note: null };
      if (data.kind === "your_turn") return { text: `Email sent to ${team}.`, note: null };
      if (data.kind === "released") return { text: "Approval email sent to the submitter.", note: null };
      if (data.kind === "signed_off" || data.kind === "item_noted") return { text: "Email sent to those who can change the review flow.", note: null };
      if (data.kind === "sign_off_asked") return { text: "Email sent to the person asked.", note: null };
      if (data.kind === "round_needed") return { text: "Email sent to those who set the next round.", note: null };
      if (data.kind === "round_set") return { text: "Email sent to whoever hands it over.", note: null };
      return { text: "Email sent to the submitter.", note: null };
    }
    default:
      return { text: e.type.replace(/_/g, " "), note: e.note };
  }
}

/** Email rows and "sent to" rows are detail under the event that caused them (isMinorEvent). */
export function isMinorEvent(e: EventRow): boolean {
  return e.type === "email_sent" || e.type === "sent_to_team";
}
