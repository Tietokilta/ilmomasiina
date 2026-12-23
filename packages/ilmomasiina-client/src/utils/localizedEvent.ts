import type {
  SignupForEdit,
  SignupForEditResponse,
  UserEventListItem,
  UserEventResponse,
} from "@tietokilta/ilmomasiina-models";
import { OPTION_QUESTION_TYPES } from "@tietokilta/ilmomasiina-models";
import { questionHasPrices } from "./paymentUtils";

type EventForEditSignup = SignupForEditResponse["event"];
type SignupAnswer = SignupForEdit["answers"][number];

/** Overrides localized properties in the event and quotas with localized versions.
 *
 * If the language version is not found (including invalid languages), falls back to the default language.
 */
export function getLocalizedEventListItem(event: UserEventListItem, language: string): UserEventListItem {
  const locale = event.languages[language] ?? event;
  return {
    ...event,
    title: locale.title || event.title,
    location: locale.location || event.location,
    price: locale.price || event.price,
    webpageUrl: locale.webpageUrl || event.webpageUrl,
    facebookUrl: locale.facebookUrl || event.facebookUrl,
    description: locale.description || event.description,
    quotas: event.quotas.map((quota, index) => ({
      ...quota,
      title: locale.quotas[index]?.title || quota.title,
    })),
  };
}

/** Overrides localized properties in the event, quotas and questions with localized versions.
 *
 * If the language version is not found (including invalid languages), falls back to the default language.
 */
export function getLocalizedEvent<E extends UserEventResponse | EventForEditSignup>(event: E, language: string): E {
  const locale = event.languages[language] ?? event;
  return {
    ...event,
    title: locale.title || event.title,
    location: locale.location || event.location,
    price: locale.price || event.price,
    webpageUrl: locale.webpageUrl || event.webpageUrl,
    facebookUrl: locale.facebookUrl || event.facebookUrl,
    description: locale.description || event.description,
    questions: event.questions.map((question, index) => ({
      ...question,
      question: locale.questions[index]?.question || question.question,
      options:
        question.options?.map((option, optIndex) => locale.questions[index]?.options?.[optIndex] || option) ?? null,
    })),
    quotas: event.quotas.map((quota, index) => ({
      ...quota,
      title: locale.quotas[index]?.title || quota.title,
    })),
    // TypeScript isn't able to typecheck generics like E, so sanity-check at least slightly better.
  } satisfies UserEventResponse | EventForEditSignup as E;
}

/** Overrides localized properties in the quota of the edited signup with localized versions.
 *
 * If the language version is not found (including invalid languages), falls back to the default language.
 */
export function getLocalizedSignup({ event, signup }: SignupForEditResponse, language: string): SignupForEdit {
  const locale = event.languages[language];
  // Short circuit: don't attempt anything if we don't have the locale.
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- indexing may fail
  if (!locale) return signup;
  // This is a bit unfortunate, but we have to find the quota manually.
  const quotaIndex = event.quotas.findIndex((q) => q.id === signup.quota.id);
  return {
    ...signup,
    quota: {
      ...signup.quota,
      title: locale.quotas[quotaIndex]?.title ?? signup.quota.title,
    },
  };
}

/** Translates answers to select and checkbox questions to the given language, regardless
 * of their current language.
 *
 * If the language version is not set or found (including invalid languages), translates to the
 * default language.
 *
 * Answers that do not match any option are kept as is, or removed if `removeUnknown` is set.
 *
 * If `keepPaidQuestions` is set, answers to paid questions in that array are used.
 */
export function localizeAnswers(
  event: UserEventResponse | EventForEditSignup,
  answers: SignupAnswer[],
  language: string | null | undefined,
  removeUnknown = false,
  keepPaidQuestions?: SignupAnswer[],
): SignupAnswer[] {
  const localizedEvent = getLocalizedEvent(event, language ?? event.defaultLanguage);

  return answers.map(({ questionId, answer }) => {
    const questionIndex = event.questions.findIndex((question) => question.id === questionId);
    const question = event.questions[questionIndex];
    // For missing or non-option questions, no translation is needed.
    if (questionIndex === -1 || !OPTION_QUESTION_TYPES.includes(question.type)) {
      return { questionId, answer };
    }

    if (keepPaidQuestions && questionHasPrices(question)) {
      const previousAnswer = keepPaidQuestions.find((a) => a.questionId === questionId);
      if (previousAnswer) return previousAnswer;
    }

    const translation = new Map(
      // Gather all options for the question from all languages.
      [
        question.options,
        ...Object.values(event.languages).map((locale) => locale.questions[questionIndex]?.options),
      ].flatMap(
        (options) =>
          options
            // Map each option to its localized version.
            ?.map((option, index) => [option, localizedEvent.questions[questionIndex].options![index]] as const)
            // Drop empty options, which are never valid.
            .filter(([option]) => option !== "") ?? [],
      ),
    );

    if (!Array.isArray(answer)) {
      return {
        questionId,
        answer: translation.get(answer) ?? (removeUnknown ? "" : answer),
      };
    }
    return {
      questionId,
      // Translate each answer chosen. Drop duplicates; 2.x server versions allowed duplicate valid answers.
      answer: Array.from(
        new Set(
          answer
            .map((option: string) => translation.get(option) ?? (removeUnknown ? null : option))
            .filter((a) => a !== null),
        ),
      ),
    };
  });
}

/** Translates answers to select and checkbox questions to the event's default language,
 * regardless of their current language.
 *
 * Answers that do not match any option are removed.
 */
export function normalizeAnswers(
  event: UserEventResponse | EventForEditSignup,
  answers: SignupAnswer[],
): SignupAnswer[] {
  return localizeAnswers(event, answers, event.defaultLanguage, true);
}
