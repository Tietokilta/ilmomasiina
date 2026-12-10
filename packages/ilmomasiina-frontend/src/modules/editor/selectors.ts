import { tz } from "@date-fns/tz";
import { set, startOfDay } from "date-fns";
import { createSelector } from "reselect";

import { AdminEventResponse, OPTION_QUESTION_TYPES, PaymentMode } from "@tietokilta/ilmomasiina-models";
import i18n from "../../i18n";
import { getDefaultLanguage, getTimezone } from "../settings";
import type { Root } from "../store";
import { ConvertedEditorEvent, EditorDate, EditorEvent, EditorEventType } from "./types";

export const defaultEvent = (): EditorEvent => ({
  eventType: EditorEventType.EVENT_WITH_SIGNUP,
  title: "",
  slug: "",
  date: null,
  endDate: null,
  webpageUrl: "",
  facebookUrl: "",
  category: "",
  location: "",
  description: "",
  price: "",
  signupsPublic: false,
  languages: {},
  payments: PaymentMode.DISABLED,
  defaultLanguage: getDefaultLanguage(),

  registrationStartDate: null,
  registrationEndDate: null,
  wholeDayEvent: false,

  openQuotaSize: 0,
  useOpenQuota: false,
  quotas: [],

  nameQuestion: true,
  emailQuestion: true,
  questions: [],

  verificationEmail: "",

  draft: true,
  listed: true,
  preferredFrontend: "default",

  updatedAt: "",
  moveSignupsToQueue: false,
});

/** Determines the event type, which is only a thing in the frontend. */
export function eventType(event: AdminEventResponse): EditorEventType {
  if (event.date === null) {
    return EditorEventType.ONLY_SIGNUP;
  }
  if (event.registrationStartDate === null) {
    return EditorEventType.ONLY_EVENT;
  }
  return EditorEventType.EVENT_WITH_SIGNUP;
}

/** Returns the first moment of the date's day in the server's time zone. */
const startOfDayInZone = (date: Date) => new Date(+startOfDay(date, { in: tz(getTimezone()) }));

/** Returns the last minute (23:59:00.000) of the date's day in the server's time zone. */
const endOfDayInZone = (date: Date) =>
  // Note: endOfDay() sets 23:59:59.999, so it's simpler to just do this manually.
  new Date(+set(date, { hours: 23, minutes: 59, seconds: 0, milliseconds: 0 }, { in: tz(getTimezone()) }));

const isWholeDay = (date: Date, endDate: Date) =>
  date.getTime() === startOfDayInZone(date).getTime() && endDate.getTime() === endOfDayInZone(endDate).getTime();

export const serverEventToEditor = (event: AdminEventResponse): EditorEvent => {
  const date = event.date ? new Date(event.date) : null;
  const endDate = event.endDate ? new Date(event.endDate) : null;
  return {
    ...event,
    // Determine event/signup type based on presence of dates.
    eventType: eventType(event),
    // Parse dates.
    date,
    endDate,
    wholeDayEvent: date !== null && endDate !== null && isWholeDay(date, endDate),
    registrationStartDate: event.registrationStartDate ? new Date(event.registrationStartDate) : null,
    registrationEndDate: event.registrationEndDate ? new Date(event.registrationEndDate) : null,
    // Add keys to quotas for rendering.
    quotas: event.quotas.map((quota) => ({
      ...quota,
      key: quota.id,
    })),
    // Determine the status of the open quota checkbox.
    useOpenQuota: event.openQuotaSize > 0,
    // Add keys to questions and ensure options/prices are non-null.
    questions: event.questions.map((question) => ({
      ...question,
      key: question.id,
      options: question.options || [""],
      // Prices may be null even if options are present, so ensure the length matches options.
      prices: question.prices || Array(question.options?.length || 1).fill(0),
      // Determine if the question has any prices set.
      hasPrices: question.prices?.some((price) => price > 0) ?? false,
    })),
    // Ensure localized question options are non-null.
    languages: Object.fromEntries(
      Object.entries(event.languages).map(([language, locale]) => [
        language,
        {
          ...locale,
          questions: locale.questions.map((question) => ({
            ...question,
            options: question.options || [""],
          })),
        },
      ]),
    ),
    // Add defaults for write-only fields.
    moveSignupsToQueue: false,
  };
};

/** Converts the dates in the form to those that will be saved. Used before both validation and saving. */
export const prepareEditorEvent = (form: EditorEvent): EditorEvent => {
  const prepared = { ...form };
  // Expand whole-day events to full days.
  if (form.wholeDayEvent) {
    if (form.date instanceof Date) prepared.date = startOfDayInZone(form.date);
    if (form.endDate instanceof Date) prepared.endDate = endOfDayInZone(form.endDate);
  }
  // Drop dates if the chosen event type doesn't involve them.
  if (form.eventType === EditorEventType.ONLY_SIGNUP) {
    prepared.date = null;
    prepared.endDate = null;
  }
  if (form.eventType === EditorEventType.ONLY_EVENT) {
    prepared.registrationStartDate = null;
    prepared.registrationEndDate = null;
  }
  return prepared;
};

// editorEventToServer is also used for preview, where the form may contain invalid dates as strings.
// Zod validation stops them before submission.
const dateToString = (date: EditorDate) => (date instanceof Date ? date.toISOString() : null);

export const editorEventToServer = (rawForm: EditorEvent): ConvertedEditorEvent => {
  const form = prepareEditorEvent(rawForm);
  return {
    ...form,
    date: dateToString(form.date),
    endDate: dateToString(form.endDate),
    registrationStartDate: dateToString(form.registrationStartDate),
    registrationEndDate: dateToString(form.registrationEndDate),
    // Set open quota size to zero if an open quota is not used.
    openQuotaSize: form.useOpenQuota && form.openQuotaSize ? form.openQuotaSize : 0,
    // Drop prices from quotas and questions if payments are not used, and replace null prices with 0.
    quotas: form.quotas.map((quota) => ({
      ...quota,
      price: form.payments !== PaymentMode.DISABLED ? quota.price : 0,
    })),
    // Drop options from question types that don't use them, because the editor allows invalid options
    // for question types that don't have options.
    questions: form.questions.map((question) => ({
      ...question,
      options: OPTION_QUESTION_TYPES.includes(question.type) ? question.options : null,
      prices: form.payments !== PaymentMode.DISABLED && question.hasPrices ? question.prices : null,
    })),
  };
};

export const selectFormData = createSelector(
  (state: Root) => state.editor.isNew,
  (state: Root) => state.editor.event,
  (isNew, event) => {
    if (!event) return defaultEvent();
    const converted = serverEventToEditor(event);

    // For copying events, change the title/slug and remove IDs
    if (isNew) {
      converted.slug = `copy-of-${converted.slug}`;
      converted.title = i18n.t("editor.basic.name.copyPrefix", { lng: converted.defaultLanguage }) + converted.title;
      for (const [lang, languageVersion] of Object.entries(converted.languages)) {
        languageVersion.title = i18n.t("editor.basic.name.copyPrefix", { lng: lang }) + languageVersion.title;
      }
      for (const quota of converted.quotas) {
        quota.id = undefined;
      }
      for (const question of converted.questions) {
        question.id = undefined;
      }
    }

    return converted;
  },
);
