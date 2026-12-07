import { AWAY_TYPES, DAYS, MEMBERS, OFFICES, RESOURCES, TODAY } from "../components/demos/team-planner/data";
import type { ToolCall } from "./agent-contract";

/**
 * Tools the agent may ask a page's miniature to run. Plain data: the Worker reads it to tell
 * the model what exists, the page reads it to know which calls it will accept. The page
 * always validates a call against the miniature's own rules before anything changes.
 *
 * Keyed by project id. Only projects whose production system really exposes tools to a
 * model are listed.
 */
export interface ToolSpec {
  name: string;
  description: string;
  /** required arguments, all strings */
  args: readonly string[];
  optional?: readonly string[];
}

export interface Toolset {
  /** what the model is told about the miniature and the ids that exist in it */
  context: string;
  tools: readonly ToolSpec[];
  /** requests the rail offers ready-made: each is a fixed call, so it needs no model */
  starters: readonly { label: string; call: ToolCall }[];
}

const list = (items: readonly string[]) => items.join("; ");

export const TOOLSETS: Record<string, Toolset> = {
  "team-planner": {
    context: [
      "This page carries a working miniature of the team planner, on synthetic data. In production Claude calls the same typed tools over MCP.",
      `The visitor is "you". Today is ${TODAY.iso} (${TODAY.label}) and the clock reads 11:20.`,
      `Days (date: label): ${list(DAYS.map((d) => `${d.iso}: ${d.label}`))}.`,
      `Members (id: name, team, home office): ${list(MEMBERS.map((m) => `${m.id}: ${m.name}, ${m.team}, ${m.officeId}`))}.`,
      `Offices (id: name, hot desks): ${list(OFFICES.map((o) => `${o.id}: ${o.name}, ${o.capacity}`))}.`,
      `Resources (id: name): ${list(RESOURCES.map((r) => `${r.id}: ${r.name}`))}.`,
      `Away types: ${AWAY_TYPES.map((a) => a.id).join(", ")}. Locations: office, home, leave. Event kinds: desk, away, leave.`,
      "Dates are YYYY-MM-DD. Times are HH:mm between 08:00 and 18:00.",
    ].join("\n"),
    tools: [
      {
        name: "book_resource",
        description: 'Book a room or pod for a time range. bookedBy is "you" for the visitor.',
        args: ["resource", "date", "from", "to", "bookedBy"],
        optional: ["note"],
      },
      {
        name: "reserve_desk",
        description: 'Reserve one hot desk in an office for a day. name is "You" for the visitor.',
        args: ["office", "date", "name"],
      },
      {
        name: "set_day_status",
        description: "Set where a member works on a day (office, home or leave), from a given time if stated.",
        args: ["member", "date", "location"],
        optional: ["from", "note"],
      },
      {
        name: "add_event",
        description: "Add an intraday event to a member's day. awayType applies when kind is away.",
        args: ["member", "date", "from", "to", "kind"],
        optional: ["awayType", "note"],
      },
      {
        name: "get_team_at",
        description: "Read who is where at a time on a day. Changes nothing.",
        args: ["date", "at"],
      },
    ],
    starters: [
      {
        label: "Book Boardroom A from 14:00 to 15:00",
        call: { tool: "book_resource", args: { resource: "boardroom-a", date: TODAY.iso, from: "14:00", to: "15:00", bookedBy: "you" } },
      },
      {
        label: "Who is in the office right now?",
        call: { tool: "get_team_at", args: { date: TODAY.iso, at: "11:20" } },
      },
      {
        label: "Book Boardroom A from 14:30 to 14:00",
        call: { tool: "book_resource", args: { resource: "boardroom-a", date: TODAY.iso, from: "14:30", to: "14:00", bookedBy: "you" } },
      },
    ],
  },
};
