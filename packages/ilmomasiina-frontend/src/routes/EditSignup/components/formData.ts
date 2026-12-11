import { localizeAnswers, normalizeAnswers } from "@tietokilta/ilmomasiina-client";
import type {
  QuestionID,
  SignupForEdit,
  SignupForEditResponse,
  SignupUpdateBody,
  UserEventResponse,
} from "@tietokilta/ilmomasiina-models";

type EventForSignup = UserEventResponse | SignupForEditResponse["event"];

// react-final-form works better when we convert answers to an object
export type SignupFormData<S extends SignupUpdateBody = SignupUpdateBody> = Omit<S, "answers"> & {
  /** Answers to questions. Answers to select and checkbox questions are in the default language. */
  answers: Record<QuestionID, string | string[]>;
};

/** Converts answers to the default language and to object form for react-final-form, removes
 * selected options that no longer exist, and ensures name/email are set.
 */
export const signupToFormData = <S extends Pick<SignupForEdit, "firstName" | "lastName" | "email" | "answers">>(
  signup: S,
  event: EventForSignup,
): SignupFormData<S> => ({
  ...signup,
  firstName: signup.firstName,
  lastName: signup.lastName,
  email: signup.email,
  answers: Object.fromEntries(
    normalizeAnswers(event, signup.answers).map(({ questionId, answer }) => [questionId, answer]),
  ),
});

/** Converts answers back from object to array, and to the language in `formData`. */
export const formDataToSignupUpdate = <S extends SignupUpdateBody>(
  formData: SignupFormData<S>,
  event: EventForSignup,
  keepPaidQuestions?: SignupForEdit["answers"],
) => ({
  ...formData,
  answers: localizeAnswers(
    event,
    Object.entries(formData.answers).map(([questionId, answer]) => ({ questionId, answer })),
    formData.language,
    false,
    keepPaidQuestions,
  ),
});
