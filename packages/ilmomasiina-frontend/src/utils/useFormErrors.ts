import { useCallback } from "react";

import { useTranslation } from "react-i18next";

import { TKey } from "../i18n";
import { isZodIssue } from "./convertZodError";

/** Returns a function that formats Zod issues for display. Used by default in `FieldRow`.
 *
 * Form-specific messages are given as i18n keys in the issue message, using the form's own prefix,
 * e.g. `editor.errors.invalidSlug`. Common messages are under `form.errors`.
 */
export default function useFormErrors(): (error: unknown) => string | null {
  const { t } = useTranslation();
  return useCallback(
    (issue) => {
      // Strings come from hand-written validation and are assumed to be localized already.
      if (typeof issue === "string") return issue;
      // Other errors without a message field are for a nested field and will be shown there.
      if (!isZodIssue(issue)) return null;
      // Handle one-off custom error messages by passing the i18n key directly in .message
      if (/^\w+\.errors\./.test(issue.message)) {
        return t(issue.message as TKey, issue.code === "custom" ? issue.params : {});
      }
      // Custom messages for the errors that should be possible to input with the form elements
      switch (issue.code) {
        case "invalid_type":
          if (issue.input === null || issue.input === undefined) return t("form.errors.required");
          break;
        case "too_small":
          if (issue.origin === "string") {
            if (issue.minimum === 1) return t("form.errors.required");
            return t("form.errors.tooShort", { minimum: issue.minimum });
          }
          if (issue.origin === "number") return t("form.errors.tooSmall", { minimum: issue.minimum });
          break;
        case "too_big":
          if (issue.origin === "string") return t("form.errors.tooLong", { maximum: issue.maximum });
          if (issue.origin === "number") return t("form.errors.tooLarge", { maximum: issue.maximum });
          break;
        default:
          break;
      }
      // Fallback
      return t("form.errors.generic", { error: issue.message });
    },
    [t],
  );
}
