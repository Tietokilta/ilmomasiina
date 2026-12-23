import { z, ZodType } from "zod";

import {
  MAX_OPTIONS_PER_QUESTION,
  NON_OPTION_QUESTION_TYPES,
  OPTION_QUESTION_TYPES,
  PaymentMode,
  QuestionType,
} from "@tietokilta/ilmomasiina-models";
import { EditorEvent, EditorEventType, EditorQuestion } from "../../modules/editor/types";

// The form validation should catch almost all error cases.
// As the form state differs from our JSON schema somewhat, it's probably less work to just write
// a manual validation schema for the rest of the cases, than attempt to map JSON schema errors back
// to form field names.

// Default language options must be non-empty if used by the question, localized options may be empty.
// This helper builds schemas for both.
const questionOptionsSchema = (minLength = 0) =>
  z.array(z.string().min(minLength).max(255)).max(MAX_OPTIONS_PER_QUESTION) satisfies ZodType<
    EditorQuestion["options"]
  >;

// The date picker produces a string if the text can't be parsed. This uses refine() instead of only allowing dates,
// because a type error would stop the checks at the end of editorSchema from running.
const dateSchema = z
  .union([z.date(), z.string(), z.null()])
  .refine((value) => typeof value !== "string", { error: "editor.errors.invalidDate" });

const priceSchema = z
  .number({ error: "editor.errors.invalidPrice" })
  .int({ error: "editor.errors.invalidPrice" })
  .nonnegative({ error: "editor.errors.negativePrice" });

const baseQuestionSchema = z.object({
  id: z.optional(z.string()),
  key: z.string(),
  type: z.enum(QuestionType),
  question: z.string().min(1).max(255),
  required: z.boolean(),
  public: z.boolean(),
  options: z.array(z.string()),
  prices: z.array(priceSchema).max(MAX_OPTIONS_PER_QUESTION),
  hasPrices: z.boolean(),
}) satisfies ZodType<EditorQuestion>;

const editorSchema: ZodType<EditorEvent> = z
  .object({
    title: z.string().min(1).max(255),
    slug: z
      .string()
      .min(1)
      .max(255)
      .regex(/^[A-Za-z0-9_-]+$/, { error: "editor.errors.invalidSlug" }),
    eventType: z.enum(EditorEventType),
    date: dateSchema,
    endDate: dateSchema,
    wholeDayEvent: z.boolean(),
    registrationStartDate: dateSchema,
    registrationEndDate: dateSchema,
    useOpenQuota: z.boolean(),
    openQuotaSize: z.nullable(z.number().min(0)),
    category: z.string().max(255),
    description: z.nullable(z.string()),
    price: z.nullable(z.string().max(255)),
    location: z.nullable(z.string().max(255)),
    webpageUrl: z.nullable(z.string().max(255)),
    facebookUrl: z.nullable(z.string().max(255)),
    signupsPublic: z.boolean(),
    nameQuestion: z.boolean(),
    emailQuestion: z.boolean(),
    draft: z.boolean(),
    listed: z.boolean(),
    preferredFrontend: z.string().max(255),
    verificationEmail: z.nullable(z.string()),
    payments: z.enum(PaymentMode),
    languages: z.record(
      z.string(),
      z.object({
        title: z.string().max(255),
        description: z.nullable(z.string()),
        price: z.nullable(z.string().max(255)),
        location: z.nullable(z.string().max(255)),
        webpageUrl: z.nullable(z.string().max(255)),
        facebookUrl: z.nullable(z.string().max(255)),
        verificationEmail: z.nullable(z.string()),
        quotas: z.array(
          z.object({
            title: z.string().max(255),
          }),
        ),
        questions: z.array(
          z.object({
            question: z.string().max(255),
            options: questionOptionsSchema(0),
          }),
        ),
      }),
    ),
    defaultLanguage: z.string(),
    quotas: z.array(
      z.object({
        id: z.optional(z.string()),
        key: z.string(),
        title: z.string().min(1).max(255),
        size: z.nullable(z.number().min(1)),
        price: priceSchema,
      }),
    ),
    questions: z.array(
      z.discriminatedUnion("type", [
        // For question types with options, options must be present and non-empty.
        baseQuestionSchema.extend({
          type: z.enum(OPTION_QUESTION_TYPES),
          options: questionOptionsSchema(1).min(1),
        }),
        // For other types, the option fields are hidden, so they're ignored and discarded upon submit.
        baseQuestionSchema.extend({
          type: z.enum(NON_OPTION_QUESTION_TYPES),
        }),
      ]),
    ),
    moveSignupsToQueue: z.boolean(),
    updatedAt: z.string(),
  })
  .superRefine((event, ctx) => {
    if (event.eventType !== EditorEventType.ONLY_EVENT && event.quotas.length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "editor.errors.quotasRequired",
        path: ["quotas"],
      });
    }
    if (event.eventType !== EditorEventType.ONLY_SIGNUP) {
      if (!event.date) {
        ctx.addIssue({
          code: "invalid_type",
          path: ["date"],
          expected: "date",
          received: "null",
        });
      }
      if (!event.endDate) {
        ctx.addIssue({
          code: "invalid_type",
          path: ["endDate"],
          expected: "date",
          received: "null",
        });
      }
    }
    if (event.eventType !== EditorEventType.ONLY_EVENT) {
      if (!event.registrationStartDate) {
        ctx.addIssue({
          code: "invalid_type",
          path: ["registrationStartDate"],
          expected: "date",
          received: "null",
        });
      }
      if (!event.registrationEndDate) {
        ctx.addIssue({
          code: "invalid_type",
          path: ["registrationEndDate"],
          expected: "date",
          received: "null",
        });
      }
    }
    if (event.date instanceof Date && event.endDate instanceof Date && event.endDate < event.date) {
      ctx.addIssue({
        code: "custom",
        message: "editor.errors.dateInverted",
        path: ["endDate"],
      });
    }
    if (
      event.registrationStartDate instanceof Date &&
      event.registrationEndDate instanceof Date &&
      event.registrationEndDate < event.registrationStartDate
    ) {
      ctx.addIssue({
        code: "custom",
        message: "editor.errors.registrationDateInverted",
        path: ["registrationEndDate"],
      });
    }
    // The same text must always refer to the same option, so that answers in any language are unambiguous.
    for (const [i, question] of event.questions.entries()) {
      if (!OPTION_QUESTION_TYPES.includes(question.type)) continue;
      const allOptions = [
        {
          path: ["questions", i, "options"],
          options: question.options,
        },
        ...Object.entries(event.languages).map(([language, { questions }]) => ({
          path: ["languages", language, "questions", i, "options"],
          options: questions[i].options,
        })),
      ];
      for (const current of allOptions) {
        for (const [optIndex, option] of current.options.entries()) {
          // Empty localized options fall back to the default language.
          if (!option) continue;
          const conflictsWith = (others: string[]) =>
            others.some((other, otherIndex) => other === option && otherIndex !== optIndex);

          if (conflictsWith(current.options)) {
            ctx.addIssue({
              code: "custom",
              message: "editor.errors.duplicateOption",
              path: [...current.path, optIndex],
            });
          } else if (allOptions.some((other) => other !== current && conflictsWith(other.options))) {
            ctx.addIssue({
              code: "custom",
              message: "editor.errors.duplicateOptionInLanguages",
              path: [...current.path, optIndex],
            });
          }
        }
      }
    }
  });

export default editorSchema;
