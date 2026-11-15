import moment from "moment-timezone";

import { SignupStatus } from "@tietokilta/ilmomasiina-models";
import config, { editSignupUrl } from "../config";
import { getDb } from "../db";
import i18n from "../i18n";
import { getPaymentStatuses, Payment } from "../models/payment";
import { effectivePaymentStatus, Signup } from "../models/signup";
import { generateToken } from "../routes/signups/editTokens";
import { getTimezone } from "../settings";
import EmailService, { ConfirmationMailParams, getLanguage, PaymentMailParams, QueueMailParams } from ".";

/**
 * In test mode, we want to "send" emails synchronously so that we can verify the mock emails.
 *
 * In production, we want to send emails asynchronously ("fire and forget") so that we don't
 * block transactions or fail operations due to email sending issues.
 */
function sendSynchronouslyInTest<A extends unknown[]>(
  func: (...args: A) => Promise<void>,
): (...args: A) => Promise<void> {
  if (config.nodeEnv === "test" || config.nodeEnv === "bench") return func;

  return async (...args: A) => {
    void func(...args).catch((err: unknown) => {
      console.error("Error sending email:", err);
    });
  };
}

async function formatDate(date: Date | null, lng: string): Promise<string | null> {
  if (!date) return null;
  const dateFormat = i18n.t("dateFormat.general", { lng });
  return moment(date)
    .tz(await getTimezone())
    .format(dateFormat);
}

/** Fetches the quota of a signup together with its event. Either is missing if it was soft deleted. */
const getQuotaWithEvent = (signup: Pick<Signup, "quotaId">) =>
  getDb().query.quota.findFirst({
    where: { id: signup.quotaId, deletedAt: { isNull: true } },
    with: { event: true },
  });

type MailedSignup = Pick<Signup, "id" | "quotaId" | "email" | "language" | "price" | "manualPaymentStatus">;

/** Fetches information necessary for a "promoted from queue" email and sends it. */
export const sendPromotedFromQueueMail = sendSynchronouslyInTest(async (signup: MailedSignup) => {
  if (!signup.email) return; // Nowhere to send email to

  const payments = await getPaymentStatuses(signup.id);
  const quota = await getQuotaWithEvent(signup);
  if (!quota || !quota.event) return; // Quota or event soft deleted
  const { event } = quota;

  const lang = await getLanguage(signup.language);
  const date = await formatDate(event.date, lang);

  const editToken = generateToken(signup.id);
  const signupLink = editSignupUrl({ id: signup.id, editToken, lang, frontend: event.preferredFrontend });

  const params: QueueMailParams = {
    event,
    date,
    paymentStatus: effectivePaymentStatus(signup, payments),
    signupLink,
  };

  await EmailService.sendPromotedFromQueueMail(signup.email, signup.language, params);
});

/** Fetches information necessary for a signup confirmation email and sends it. */
export const sendSignupConfirmationMail = sendSynchronouslyInTest(
  async (signup: Signup, type: ConfirmationMailParams["type"], admin: boolean) => {
    if (!signup.email) return;

    const db = getDb();
    const payments = await getPaymentStatuses(signup.id);
    const answers = await db.query.answer.findMany({
      where: { signupId: signup.id, deletedAt: { isNull: true } },
    });
    const quota = await getQuotaWithEvent(signup);
    if (!quota || !quota.event) return; // Quota or event soft deleted
    const { event } = quota;
    const questions = await db.query.question.findMany({
      where: { eventId: event.id, deletedAt: { isNull: true } },
      orderBy: { order: "asc" },
    });

    const lang = await getLanguage(signup.language);

    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- indexing may fail
    const localeQuestions = event.languages[lang]?.questions ?? questions;

    // Show name only if filled
    const fullName = `${signup.firstName ?? ""} ${signup.lastName ?? ""}`.trim();

    const questionFields = questions
      .map((question, index) => [index, question, answers.find((answer) => answer.questionId === question.id)] as const)
      .filter(([, , answer]) => answer)
      .map(([index, question, answer]) => ({
        label: localeQuestions[index]?.question || question.question,
        answer: Array.isArray(answer!.answer) ? answer!.answer.join(", ") : answer!.answer,
      }));

    const date = await formatDate(event.date, lang);

    const editToken = generateToken(signup.id);
    const signupLink = editSignupUrl({ id: signup.id, editToken, lang, frontend: event.preferredFrontend });

    const params: ConfirmationMailParams = {
      name: fullName,
      email: signup.email,
      quota: quota.title,
      answers: questionFields,
      queuePosition: signup.status === SignupStatus.IN_QUEUE ? signup.position : null,
      paymentStatus: effectivePaymentStatus(signup, payments),
      type,
      admin,
      date,
      event,
      signupLink,
    };

    await EmailService.sendConfirmationMail(signup.email, signup.language, params);
  },
);

/** Fetches information necessary for a payment confirmation email and sends it. */
export const sendPaymentConfirmationMail = sendSynchronouslyInTest(async (payment: Payment) => {
  const signup = await getDb().query.signup.findFirst({ where: { id: payment.signupId } });
  if (!signup || !signup.email) return;

  const quota = await getQuotaWithEvent(signup);
  if (!quota || !quota.event) return; // Quota or event soft deleted
  const { event } = quota;

  const lang = await getLanguage(signup.language);
  const editToken = generateToken(signup.id);
  const signupLink = editSignupUrl({ id: signup.id, editToken, lang, frontend: event.preferredFrontend });

  const priceFormatter = new Intl.NumberFormat(i18n.t("currencyFormat.locale", { lng: lang }), {
    style: "currency",
    currency: payment.currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const params: PaymentMailParams = {
    event,
    totalFormatted: priceFormatter.format(payment.amount / 100),
    products: payment.products.map((product) => ({
      name: product.name,
      amount: product.amount,
      unitPriceFormatted: priceFormatter.format(product.unitPrice / 100),
    })),
    signupLink,
  };

  await EmailService.sendPaymentConfirmationMail(signup.email, signup.language, params);
});
