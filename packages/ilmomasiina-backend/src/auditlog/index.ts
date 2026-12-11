import { FastifyInstance } from "fastify";

import type { AuditEvent, SignupID } from "@tietokilta/ilmomasiina-models";
import { DbOrTx, getDb } from "../db";
import { auditLogTable } from "../db/schema";
import type { Event } from "../models/event";
import type { Signup } from "../models/signup";

type LoggedEvent = Pick<Event, "id" | "title">;
type LoggedSignup = Pick<Signup, "id" | "firstName" | "lastName"> & {
  quota?: { event?: LoggedEvent | null } | null;
};

type AuditLogParams = {
  event?: LoggedEvent;
  signup?: LoggedSignup;
  /** Pass signupId directly when the full Signup model is not available. */
  signupId?: SignupID;
  extra?: object;
};

/**
 * Creates an {@link AuditLogger}
 *
 * @param ipAddress related ip address
 * @param user a function returning username (email), executed when events are logged
 */
function eventLogger(ipAddress: string, user?: () => string | null) {
  return async (action: AuditEvent, logs: AuditLogParams | AuditLogParams[], transaction: DbOrTx | undefined) => {
    const logsArray = Array.isArray(logs) ? logs : [logs];
    // Drizzle refuses to insert an empty list of rows.
    if (!logsArray.length) return;
    await (transaction ?? getDb()).insert(auditLogTable).values(
      logsArray.map(({ event, signup, signupId, extra }) => ({
        user: user ? user() : null,
        action,
        eventId: event?.id || signup?.quota?.event?.id || null,
        eventName: event?.title || signup?.quota?.event?.title || null,
        signupId: signup?.id || signupId || null,
        signupName: signup?.firstName != null ? `${signup.firstName} ${signup.lastName}` : null,
        extra: extra ? JSON.stringify(extra) : null,
        ipAddress,
      })),
    );
  };
}

/**
 * Couples audit event logging with FastifyRequest
 *
 * Decorates each request object with a `logEvent` method.
 * Using this method, user and ip address information will be automatically inferred into audit log event.
 */
export function addLogEventHook(fastify: FastifyInstance): void {
  fastify.decorateRequest("logEvent", () => {
    throw new Error("Not initialized");
  });
  fastify.addHook("onRequest", async (req) => {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- the cast only removes readonly
    (req.logEvent as AuditLogger) = eventLogger(req.ip, () => req.sessionData?.email || null);
  });
}

/** Use to log internally triggered actions to the audit log (actions run by cron jobs for example) */
export const internalAuditLogger = eventLogger("internal");

export type AuditLogger = ReturnType<typeof eventLogger>;

declare module "fastify" {
  interface FastifyRequest {
    readonly logEvent: AuditLogger;
  }
}
