import { sortBy } from "lodash";
import { describe, expect, test, vi } from "vitest";

import { AuditEvent, PaymentMode, SignupPaymentStatus, SignupStatus } from "@tietokilta/ilmomasiina-models";
import { sendSignupConfirmationMail } from "../../src/mail/signups";
import { AuditLog } from "../../src/models/auditlog";
import { Event } from "../../src/models/event";
import { Signup } from "../../src/models/signup";
import { refreshSignupPositions, refreshSignupPositionsAndGet } from "../../src/routes/signups/computeSignupPosition";
import { generateToken } from "../../src/routes/signups/editTokens";
import { testEvent, testSignups } from "../testData";
import * as api from "./api";

describe("getSignupForEdit", () => {
  test("returns signup for editing", async () => {
    const event = await testEvent({}, { payments: PaymentMode.ONLINE });
    const [signup] = await testSignups({ event, count: 1, confirmed: true });
    const quota = (await signup.getQuota())!;
    const answers = await signup.getAnswers();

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
    await Promise.all(signups.map((signup) => signup.reload()));
    return signups.map(({ status, position }) => ({ status, position }));
  }
  const inQuota = (position: number) => ({ status: SignupStatus.IN_QUOTA, position });
  const inOpen = (position: number) => ({ status: SignupStatus.IN_OPEN_QUOTA, position });
  const inQueue = (position: number) => ({ status: SignupStatus.IN_QUEUE, position });

  async function expectPromoted(event: Event, promoted: Signup[]) {
    const logs = await AuditLog.findAll({ where: { action: AuditEvent.PROMOTE_SIGNUP } });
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
    event: Event,
    {
      size,
      openQuotaSize,
      moveSignupsToQueue,
    }: { size?: number; openQuotaSize?: number; moveSignupsToQueue?: boolean },
  ) {
    const [before] = await api.fetchAdminEventDetails(event);
    const [, response] = await api.updateEvent(event, {
      quotas: size === undefined ? undefined : [{ ...before.quotas[0], size }],
      openQuotaSize,
      moveSignupsToQueue,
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

    await event.quotas![0].update({ size: 1 });
    await refreshSignupPositions(event);

    expect(await statuses(signups)).toEqual([inQuota(1), inQueue(1), inQueue(2), inQueue(3)]);
  });

  describe("batching", () => {
    // Event.findByPk runs exactly once per actual refresh.
    test("batches refreshes requested during an ongoing one", async () => {
      const { event, signups } = await eventWithSignups(1);
      const findByPk = vi.spyOn(Event, "findByPk");
      const results = await Promise.all([
        refreshSignupPositions(event),
        refreshSignupPositions(event),
        refreshSignupPositions(event),
      ]);
      expect(findByPk).toHaveBeenCalledTimes(2);
      for (const result of results) {
        expect(result.map(({ id }) => id)).toEqual(signups.map(({ id }) => id));
      }

      // Once done, the next refresh runs immediately.
      await refreshSignupPositions(event);
      expect(findByPk).toHaveBeenCalledTimes(3);
    });

    test("queued refresh sees signups created during an ongoing one", async () => {
      const event = await testEvent({ quotaCount: 2, questionCount: 0, quotaOverrides: { size: 1 } });
      const [quota1, quota2] = event.quotas!;
      const signups = await testSignups({ event, count: 2, confirmed: true, overrides: { quotaId: quota1.id } });
      await refreshSignupPositions(event);

      // Pause the first refresh after it has read the signups.
      const signupsRead = Promise.withResolvers<void>();
      const resume = Promise.withResolvers<void>();
      const originalFindAll = Signup.findAll.bind(Signup);
      vi.spyOn(Signup, "findAll").mockImplementationOnce(async function findAll(this: typeof Signup, options) {
        const result = await originalFindAll.call(this, options);
        signupsRead.resolve();
        await resume.promise;
        return result;
      });

      const first = refreshSignupPositions(event);
      await signupsRead.promise;
      // The refresh locks the quotas of existing signups, so insert into an empty quota to avoid blocking.
      // TODO: Improve the refresh code so it doesn't prevent inserting a new signup.
      const [added] = await testSignups({ event, count: 1, confirmed: true, overrides: { quotaId: quota2.id } });
      const second = refreshSignupPositions(event);
      resume.resolve();

      const ids = (result: Signup[]) => sortBy(result.map(({ id }) => id));
      expect(ids(await first)).toEqual(ids(signups));
      expect(ids(await second)).toEqual(ids([...signups, added]));
      await added.reload();
      expect(added).toMatchObject({ status: SignupStatus.IN_QUOTA, position: 1 });
    });

    test("does not batch refreshes of different events", async () => {
      const { event: event1 } = await eventWithSignups(1);
      const { event: event2 } = await eventWithSignups(1);
      const findByPk = vi.spyOn(Event, "findByPk");
      await Promise.all([refreshSignupPositions(event1), refreshSignupPositions(event2)]);
      expect(findByPk).toHaveBeenCalledTimes(2);
    });

    test("runs batched refresh after the ongoing one fails", async () => {
      const { event, signups } = await eventWithSignups(1);
      const findByPk = vi.spyOn(Event, "findByPk").mockRejectedValueOnce(new Error("refresh failed"));
      const first = refreshSignupPositions(event);
      const second = refreshSignupPositions(event);
      await expect(first).rejects.toThrow("refresh failed");
      expect((await second).map(({ id }) => id)).toEqual(signups.map(({ id }) => id));
      expect(findByPk).toHaveBeenCalledTimes(2);
    });
  });
});
