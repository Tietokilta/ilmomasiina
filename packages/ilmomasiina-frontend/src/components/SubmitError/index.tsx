import React from "react";

import { Alert } from "react-bootstrap";
import { useFormState } from "react-final-form";
import { useTranslation } from "react-i18next";

import { ApiError, errorDesc } from "@tietokilta/ilmomasiina-client";
import type { TKey } from "../../i18n";

type Props = {
  /** Translation key prefix for error codes, passed to `errorDesc`. */
  tKeyPrefix: string;
};

/** Displays the react-final-form submit error, if any. The error should be an `ApiError` instance where possible. */
export default function SubmitError({ tKeyPrefix }: Props) {
  const submitError = useFormState({ subscription: { submitError: true } }).submitError as ApiError | undefined;
  const { t } = useTranslation();

  if (!submitError) return null;
  return <Alert variant="danger">{t(errorDesc<TKey>(submitError, tKeyPrefix))}</Alert>;
}
