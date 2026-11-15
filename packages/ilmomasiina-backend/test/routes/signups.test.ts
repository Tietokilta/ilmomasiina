import { sortBy } from "lodash";
import { describe, expect, test, vi } from "vitest";

import {
  AuditEvent,
  EventUpdateBody,
  PaymentMode,
  SignupPaymentStatus,
  SignupStatus,
} from "@tietokilta/ilmomasiina-models";
import { getDb } from "../../src/db";
import { quotaTable, signupTable } from "../../src/db/schema";
import { sendSignupConfirmationMail } from "../../src/mail/signups";
import type { Event } from "../../src/models/event";
import type { Signup } from "../../src/models/signup";
import { refreshSignupPositions, refreshSignupPositionsAndGet } from "../../src/routes/signups/computeSignupPosition";
import { generateToken } from "../../src/routes/signups/editTokens";
import { findAuditLogs, reloadRow, updateRow } from "../db";
import { testEvent, testSignups } from "../testData";
import * as api from "./api";

describe("getSignupForEdit", () => {
  test("returns signup for editing", async () => {
    const event = await testEvent({}, { payments: PaymentMode.ONLINE });
    const [signup] = await testSignups({ event, count: 1, confirmed: true });
    const quota = event.quotas.find((q) => q.id === signup.quotaId)!;
    const answers = await getDb().query.answer.findMany({ where: { signupId: signup.id } });

    const [data, response] = await api.fetchSignupForEdit(signup.id);

    expect(response.statusCode).toBe(200);

    expect(data).toEqual({
      event: expect.any(Object),
      signup: {
        id: signup.id,
        firstName: signup.firstName,
        lastName: signup.lastName,
        email: signup.email,
        namePublic: signup.namePublic,
        answers: expect.arrayContaining(answers.map(({ questionId, answer }) => ({ questionId, answer }))),
        confirmed: true,
        createdAt: signup.createdAt.toISOString(),
        quota: {
          id: quota.id,
          title: quota.title,
          size: quota.size,
          price: quota.price,
        },
        position: null,
        status: null,
        confirmableForMillis: 0,
        editableForMillis: expect.any(Number),
        price: signup.price,
        currency: signup.currency,
        products: signup.products,
        paymentStatus: SignupPaymentStatus.PENDING,
        deletedAt: null,
      },
    });
  });

  test("returns nulls for unconfirmed signup", async () => {
    const event = await testEvent();
    const [signup] = await testSignups({ event, count: 1, confirmed: false });

    const [data] = await api.fetchSignupForEdit(signup.id);

    expect(data).toMatchObject({
      signup: {
        firstName: null,
        lastName: null,
        email: null,
        answers: [],
      },
    });
  });

  test("returns correct status information", async () => {
    const event = await testEvent();
    const signups = await testSignups({ event, count: 40 });
    const signup = signups[0]; // created in random order, so this suffices
    const status = await refreshSignupPositionsAndGet(event, signup.id);

    const [data] = await api.fetchSignupForEdit(signup.id);

    expect(data.signup.status).toEqual(status.status);
    expect(data.signup.position).toEqual(status.position);
    expect(data.signup.price).toEqual(signup.price);
    expect(data.signup.currency).toEqual(signup.currency);
    expect(data.signup.products).toEqual(signup.products);
  });

  test("checks edit token authentication", async () => {
    const event = await testEvent();
    const [signup, other] = await testSignups({ event, count: 2, confirmed: true });

    let [data, response] = await api.fetchSignupForEdit(signup.id, false);
    expect(response.statusCode).toBe(403);
    expect(data.signup).toBe(undefined);

    [data, response] = await api.fetchSignupForEdit(signup.id, generateToken(other.id));
    expect(response.statusCode).toBe(403);
    expect(data.signup).toBe(undefined);
  });
});

describe("signup confirmation email", () => {
  test("attaches invite.ics only if event has start and end dates", async () => {
    const datedEvent = await testEvent({ hasDate: true });
    const [datedSignup] = await testSignups({ event: datedEvent, count: 1, confirmed: true });
    const undatedEvent = await testEvent({ hasDate: false });
    const [undatedSignup] = await testSignups({ event: undatedEvent, count: 1, confirmed: true });
    emailSend.mockClear();

    await sendSignupConfirmationMail(datedSignup, "signup", false);
    expect(emailSend).toHaveBeenNthCalledWith(1, datedSignup.email, expect.any(String), expect.any(String), [
      {
        filename: "invite.ics",
        contentType: expect.stringContaining("text/calendar"),
        content: expect.stringMatching(new RegExp(`BEGIN:VEVENT[\\s\\S]*UID:${datedEvent.id}@`)),
      },
    ]);
    await sendSignupConfirmationMail(undatedSignup, "signup", false);
    expect(emailSend).toHaveBeenNthCalledWith(
      2,
      undatedSignup.email,
      expect.any(String),
      expect.any(String),
      undefined,
    );
    expect(emailSend).toHaveBeenCalledTimes(2);
  });
});

describe("refreshSignupPositions", () => {
  /** Creates an event with one quota and 4 confirmed signups, sorted by signup order, and computes positions. */
  async function eventWithSignups(quotaSize: number, openQuotaSize = 0) {
    const event = await testEvent(
      { quotaCount: 1, questionCount: 0, quotaOverrides: { size: quotaSize } },
      { openQuotaSize, nameQuestion: true, emailQuestion: true },
    );
    const signups = sortBy(await testSignups({ event, count: 4, confirmed: true }), "createdAt");
    await refreshSignupPositions(event);
    emailSend.mockClear();
    return { event, signups };
  }

  async function statuses(signups: Signup[]) {
    await Promise.all(signups.map((signup) => reloadRow(signupTable, signup)));
    return signups.map(({ status, position }) => ({ status, position }));
  }
  const inQuota = (position: number) => ({ status: SignupStatus.IN_QUOTA, position });
  const inOpen = (position: number) => ({ status: SignupStatus.IN_OPEN_QUOTA, position });
  const inQueue = (position: number) => ({ status: SignupStatus.IN_QUEUE, position });

  /** Signup IDs in a stable order, for comparing sets of signups. */
  const ids = (signups: Pick<Signup, "id">[]) => sortBy(signups.map(({ id }) => id));

  async function expectPromoted(event: Pick<Event, "id" | "title">, promoted: Signup[]) {
    const logs = (await findAuditLogs()).filter((log) => log.action === AuditEvent.PROMOTE_SIGNUP);
    expect(sortBy(logs, "signupId")).toMatchObject(
      sortBy(promoted, "id").map((signup) => ({
        eventId: event.id,
        eventName: event.title,
        signupId: signup.id,
        signupName: `${signup.firstName} ${signup.lastName}`,
      })),
    );
    expect(sortBy(emailSend.mock.calls.map(([to]) => to))).toEqual(sortBy(promoted.map((signup) => signup.email)));
  }

  /** Changes the size of the event's only quota and/or the open quota via the admin API. */
  async function updateQuotas(
    event: Pick<Event, "id">,
    { size, ...changes }: Pick<EventUpdateBody, "openQuotaSize" | "moveSignupsToQueue"> & { size?: number },
  ) {
    const [before] = await api.fetchAdminEventDetails(event);
    const [, response] = await api.updateEvent(event, {
      ...changes,
      quotas: size === undefined ? undefined : [{ ...before.quotas[0], size }],
      updatedAt: before.updatedAt,
    });
    return response.statusCode;
  }

  test("does not promote on initial position computation", async () => {
    const { event, signups } = await eventWithSignups(1);
    expect(await statuses(signups)).toEqual([inQuota(1), inQueue(1), inQueue(2), inQueue(3)]);
    await expectPromoted(event, []);
  });

  test("promotes multiple signups when quota grows", async () => {
    const { event, signups } = await eventWithSignups(1);

    expect(await updateQuotas(event, { size: 3 })).toBe(200);

    expect(await statuses(signups)).toEqual([inQuota(1), inQuota(2), inQuota(3), inQueue(1)]);
    await expectPromoted(event, signups.slice(1, 3));
  });

  test("promotes next signup when one is deleted", async () => {
    const { event, signups } = await eventWithSignups(1);

    const [, response] = await api.deleteSignupAsAdmin(signups[0].id);
    expect(response.statusCode).toBe(204);
    // The route doesn't wait for the queue refresh, but this one is batched with it.
    await refreshSignupPositions(event);

    expect(await statuses(signups.slice(1))).toEqual([inQuota(1), inQueue(1), inQueue(2)]);
    await expectPromoted(event, [signups[1]]);
  });

  test("demotes signups to queue only when allowed", async () => {
    const { event, signups } = await eventWithSignups(3, 1);
    const initial = [inQuota(1), inQuota(2), inQuota(3), inOpen(1)];
    expect(await statuses(signups)).toEqual(initial);

    // Both quota and open quota reductions are refused if they would move signups to queue.
    expect(await updateQuotas(event, { size: 1 })).toBe(409);
    expect(await updateQuotas(event, { openQuotaSize: 0 })).toBe(409);
    const [after] = await api.fetchAdminEventDetails(event);
    expect(after.quotas[0].size).toBe(3);
    expect(after.openQuotaSize).toBe(1);
    expect(await statuses(signups)).toEqual(initial);

    expect(await updateQuotas(event, { size: 1, moveSignupsToQueue: true })).toBe(200);
    expect(await statuses(signups)).toEqual([inQuota(1), inOpen(1), inQueue(1), inQueue(2)]);
    await expectPromoted(event, []);
  });

  test("moves signups between quota and open quota without confirmation", async () => {
    const { event, signups } = await eventWithSignups(3, 1);

    expect(await updateQuotas(event, { size: 2, openQuotaSize: 2 })).toBe(200);
    expect(await statuses(signups)).toEqual([inQuota(1), inQuota(2), inOpen(1), inOpen(2)]);
    await expectPromoted(event, []);
  });

  test("demotes signups to queue by default outside the editor", async () => {
    const { event, signups } = await eventWithSignups(3);

    await updateRow(quotaTable, event.quotas[0], { size: 1 });
    await refreshSignupPositions(event);

    expect(await statuses(signups)).toEqual([inQuota(1), inQueue(1), inQueue(2), inQueue(3)]);
  });

  describe("batching", () => {
    // Each actual refresh opens exactly one transaction.
    test("batches refreshes requested during an ongoing one", async () => {
      const { event, signups } = await eventWithSignups(1);
      const transaction = vi.spyOn(getDb(), "transaction");
      const results = await Promise.all([
        refreshSignupPositions(event),
        refreshSignupPositions(event),
        refreshSignupPositions(event),
      ]);
      expect(transaction).toHaveBeenCalledTimes(2);
      for (const result of results) expect(ids(result)).toEqual(ids(signups));

      // Once done, the next refresh runs immediately.
      await refreshSignupPositions(event);
      expect(transaction).toHaveBeenCalledTimes(3);
    });

    test("queued refresh sees signups created during an ongoing one", async () => {
      const { event, signups } = await eventWithSignups(1);

      // Pause the first refresh before it commits, while it still holds its locks.
      const signupsRead = Promise.withResolvers<void>();
      const resume = Promise.withResolvers<void>();
      const db = getDb();
      const originalTransaction = db.transaction.bind(db);
      vi.spyOn(db, "transaction").mockImplementationOnce((run, config) =>
        originalTransaction(async (tx) => {
          const result = await run(tx);
          signupsRead.resolve();
          await resume.promise;
          return result;
        }, config),
      );

      const first = refreshSignupPositions(event);
      await signupsRead.promise;
      // This would deadlock if the refresh blocked signup inserts.
      const [added] = await testSignups({ event, count: 1, confirmed: true });
      const second = refreshSignupPositions(event);
      resume.resolve();

      expect(ids(await first)).toEqual(ids(signups));
      expect(ids(await second)).toEqual(ids([...signups, added]));
      await reloadRow(signupTable, added);
      expect(added.status).not.toBeNull();
    });

    test("does not batch refreshes of different events", async () => {
      const { event: event1 } = await eventWithSignups(1);
      const { event: event2 } = await eventWithSignups(1);
      const transaction = vi.spyOn(getDb(), "transaction");
      await Promise.all([refreshSignupPositions(event1), refreshSignupPositions(event2)]);
      expect(transaction).toHaveBeenCalledTimes(2);
    });

    test("runs batched refresh after the ongoing one fails", async () => {
      const { event, signups } = await eventWithSignups(1);
      const transaction = vi.spyOn(getDb(), "transaction").mockRejectedValueOnce(new Error("refresh failed"));
      const first = refreshSignupPositions(event);
      const second = refreshSignupPositions(event);
      await expect(first).rejects.toThrow("refresh failed");
      expect(ids(await second)).toEqual(ids(signups));
      expect(transaction).toHaveBeenCalledTimes(2);
    });
  });
});
