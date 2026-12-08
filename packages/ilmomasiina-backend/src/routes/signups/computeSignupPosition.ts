import debug from "debug";
import { Transaction, WhereOptions } from "sequelize";

import { AuditEvent, SignupStatus } from "@tietokilta/ilmomasiina-models";
import { internalAuditLogger } from "../../auditlog";
import { sendPromotedFromQueueMail } from "../../mail/signups";
import { getSequelize } from "../../models";
import { Event } from "../../models/event";
import { Quota } from "../../models/quota";
import { Signup } from "../../models/signup";
import { WouldMoveSignupsToQueue } from "../admin/events/errors";

const perfLog = debug("app:perf:signups");

/** Internal, non-batched version. See below for explanation of what this does. */
async function refreshSignupPositionsInternal(
  eventRef: Pick<Event, "id">,
  transaction: Transaction | undefined,
  moveSignupsToQueue: boolean,
  queuedCount: number,
): Promise<Signup[]> {
  // Wrap in transaction if not given
  if (!transaction) {
    return getSequelize().transaction(async (trans) =>
      refreshSignupPositionsInternal(eventRef, trans, moveSignupsToQueue, queuedCount),
    );
  }

  const startTime = performance.now();

  // Lock event to prevent simultaneous changes
  const event = await Event.findByPk(eventRef.id, {
    attributes: ["id", "title", "openQuotaSize"],
    transaction,
    lock: Transaction.LOCK.UPDATE,
  });
  if (!event) {
    throw new Error("event missing from DB");
  }
  const signups = await Signup.scope("active").findAll({
    attributes: ["id", "quotaId", "firstName", "lastName", "email", "status", "position", "language"],
    include: [
      {
        model: Quota,
        attributes: ["id", "size"],
      },
    ],
    where: {
      "$quota.eventId$": event.id,
    } as WhereOptions,
    // Honor creation time, tie-break by random ID in case of same millisecond
    order: [
      ["createdAt", "ASC"],
      ["id", "ASC"],
    ],
    // Only lock signups. The event lock prevents concurrent refreshes, and locking quotas would block new signups.
    lock: { level: Transaction.LOCK.UPDATE, of: Signup },
    transaction,
  });

  // Assign each signup to a quota or the queue.
  const quotaSignups = new Map<Quota["id"], number>();
  let inOpenQuota = 0;
  let inQueue = 0;
  let movedToQueue = 0;

  const result = signups.map((signup: Signup) => {
    let status: SignupStatus;
    let position: number;

    let inChosenQuota = quotaSignups.get(signup.quotaId) ?? 0;
    const chosenQuotaSize = signup.quota!.size ?? Infinity;

    // Assign the selected or open quotas if free. Never worsen a signup's status.
    if (inChosenQuota < chosenQuotaSize) {
      inChosenQuota += 1;
      quotaSignups.set(signup.quotaId, inChosenQuota);
      status = SignupStatus.IN_QUOTA;
      position = inChosenQuota;
    } else if (inOpenQuota < event.openQuotaSize) {
      inOpenQuota += 1;
      status = SignupStatus.IN_OPEN_QUOTA;
      position = inOpenQuota;
    } else {
      inQueue += 1;
      status = SignupStatus.IN_QUEUE;
      position = inQueue;
      if (signup.status !== SignupStatus.IN_QUEUE) {
        movedToQueue += 1;
      }
    }

    return { signup, status, position };
  });

  if (movedToQueue > 0 && !moveSignupsToQueue) {
    throw new WouldMoveSignupsToQueue(movedToQueue);
  }

  // If a signup was just promoted from the queue, send an email about it.
  const promoted = result.filter(
    ({ signup, status }) => signup.status === SignupStatus.IN_QUEUE && status !== SignupStatus.IN_QUEUE,
  );
  await internalAuditLogger(
    AuditEvent.PROMOTE_SIGNUP,
    promoted.map(({ signup }) => ({ signup, event })),
    transaction,
  );

  // Store changes in database, if any.
  for (const { signup, status, position } of result) {
    if (signup.status !== status || signup.position !== position) {
      // pg doesn't support multiple update()s in flight for one transaction, sequelize doesn't support bulk updates
      // eslint-disable-next-line no-await-in-loop
      await signup.update({ status, position }, { transaction });
    }
  }

  const duration = performance.now() - startTime;
  perfLog(
    `Computed ${result.length} signup positions in ${event.id} in ${duration.toFixed(2)}ms (batch of ${queuedCount})`,
  );

  // TODO: We'd like to send email only once the transaction is closed.
  await Promise.all(promoted.map(({ signup }) => sendPromotedFromQueueMail(signup)));

  return result.map(({ signup }) => signup);
}

const refreshQueues = new Map<
  Event["id"],
  {
    ongoing?: Promise<unknown>;
    queued?: Promise<Signup[]>;
    queuedCount?: number;
  }
>();

/**
 * Updates the status and position attributes on all signups in the given event. Also sends "promoted from queue"
 * emails to affected users. Returns the new statuses for all signups.
 *
 * By default, recomputations can move signups into the queue. This ensures that we don't cause random errors for
 * ordinary users. `moveSignupsToQueue = false` is passed if a warning can be shown (i.e. in admin-side editors).
 *
 * This action is batched due to database locking - if a call is already ongoing, the next call will be delayed and
 * performed only once for all calls performed during a previous operation.
 */
export async function refreshSignupPositions(
  eventRef: Pick<Event, "id">,
  transaction?: Transaction,
  moveSignupsToQueue = true,
): Promise<Signup[]> {
  // If a transaction is passed, we need to do the refresh within that transaction.
  // It may need to wait for other transactions, but let's handle that on the DB level.
  if (transaction) {
    return refreshSignupPositionsInternal(eventRef, transaction, moveSignupsToQueue, 1);
  }

  let queue = refreshQueues.get(eventRef.id);
  if (!queue) {
    queue = {};
    refreshQueues.set(eventRef.id, queue);
  }

  // If a another refresh is already ongoing and another is queued, reuse the last queued one,
  // since it will be executed after this moment anyway.
  if (queue.queued) {
    queue.queuedCount! += 1;
    return queue.queued;
  }

  // Otherwise, if another refresh is already ongoing, queue a new one after it completes.
  if (queue.ongoing) {
    const queued = queue.ongoing
      .catch(() => {
        // ignore errors, we always want to run after the ongoing refresh finishes
      })
      .then(async () => {
        const count = queue.queuedCount!;
        queue.ongoing = queue.queued;
        queue.queued = undefined;
        queue.queuedCount = 0;
        try {
          return await refreshSignupPositionsInternal(eventRef, transaction, moveSignupsToQueue, count);
        } finally {
          if (queue.ongoing === queued) queue.ongoing = undefined;
        }
      });
    queue.queued = queued;
    queue.queuedCount = 1;
    return queued;
  }

  // Otherwise, immediately perform a refresh.
  const promise = refreshSignupPositionsInternal(eventRef, transaction, moveSignupsToQueue, 1);
  queue.ongoing = promise;
  try {
    return await promise;
  } finally {
    if (queue.ongoing === promise) queue.ongoing = undefined;
  }
}

/**
 * Like `refreshSignupPositions`, but returns the status for the given signup.
 */
export async function refreshSignupPositionsAndGet(event: Event, signupId: Signup["id"]) {
  const result = await refreshSignupPositions(event);
  const signup = result.find(({ id }) => id === signupId);
  if (!signup) throw new Error("failed to compute status");
  const { status, position } = signup;
  return { status, position };
}
