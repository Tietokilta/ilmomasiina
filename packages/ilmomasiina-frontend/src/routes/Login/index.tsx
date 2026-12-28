import React, { useEffect } from "react";

import { FORM_ERROR } from "final-form";
import { Alert, Button, Form as BsForm, FormControl, Spinner } from "react-bootstrap";
import { Form } from "react-final-form";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router";

import { ApiError, errorDesc } from "@tietokilta/ilmomasiina-client";
import { ErrorCode } from "@tietokilta/ilmomasiina-models";
import FieldFormGroup from "../../components/FieldFormGroup";
import SubmitError from "../../components/SubmitError";
import type { TKey } from "../../i18n";
import { loginToast } from "../../modules/auth";
import { useLoginPlaceholderEmail, useOidcProviderName } from "../../modules/settings";
import useStore from "../../modules/store";
import paths, { apiUrl } from "../../paths";
import useBrandedDocumentTitle from "../../utils/useBrandedDocumentTitle";
import useEvent from "../../utils/useEvent";

import "./Login.scss";

type FormData = {
  email: string;
  password: string;
};

const initialValues: FormData = {
  email: "",
  password: "",
};

/** Handles the parameters added to the URL by the backend when returning from an OIDC login. */
function useOidcLoginResult() {
  const completeOidcLogin = useStore((state) => state.auth.completeOidcLogin);
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();

  const completing = params.get("oidc") === "success";
  const errorCode = params.get("error") as ErrorCode | null;

  useEffect(() => {
    if (!completing) return;
    completeOidcLogin().then(
      () => {
        loginToast("success", t("auth.loginSuccess"), 2000);
        void navigate(paths.adminEventsList, { replace: true });
      },
      () => setParams({ error: ErrorCode.OIDC_LOGIN_FAILED }, { replace: true }),
    );
    // Only run once per login, as the session can only be fetched once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [completing]);

  return { completing, error: errorCode && new ApiError(0, { code: errorCode, message: errorCode }) };
}

const Login = () => {
  const { login } = useStore((state) => state.auth);
  const navigate = useNavigate();
  const { t } = useTranslation();

  const placeholderEmail = useLoginPlaceholderEmail();
  const oidcProviderName = useOidcProviderName();
  const oidcResult = useOidcLoginResult();

  useBrandedDocumentTitle(t("login.title"));

  const onSubmit = useEvent(async (data: FormData) => {
    const { email, password } = data;
    try {
      await login(email, password);
      loginToast("success", t("auth.loginSuccess"), 2000);
      void navigate(paths.adminEventsList);
      return undefined;
    } catch (err) {
      return { [FORM_ERROR]: err };
    }
  });

  if (oidcResult.completing) return <Spinner animation="border" />;

  return (
    <div className="login-container">
      <h1>{t("login.title")}</h1>
      {oidcResult.error && <Alert variant="danger">{t(errorDesc<TKey>(oidcResult.error, "login.errors"))}</Alert>}
      {oidcProviderName && (
        <Button href={`${apiUrl}/users/oidc/login`} variant="secondary" className="mb-4">
          {t("login.oidc", { provider: oidcProviderName })}
        </Button>
      )}
      <Form<FormData> initialValues={initialValues} onSubmit={onSubmit}>
        {({ handleSubmit, submitting }) => (
          <BsForm onSubmit={handleSubmit} className="ilmo--form">
            <SubmitError tKeyPrefix="login.errors" />
            <FieldFormGroup name="email" required label={t("login.email")}>
              {({ input, meta: { touched, error } }) => (
                <FormControl
                  {...input}
                  type="email"
                  required
                  placeholder={placeholderEmail}
                  isInvalid={touched && !!error}
                />
              )}
            </FieldFormGroup>
            <FieldFormGroup name="password" required label={t("login.password")}>
              {({ input, meta: { touched, error } }) => (
                <FormControl
                  {...input}
                  type="password"
                  required
                  placeholder="••••••••"
                  isInvalid={touched && !!error}
                />
              )}
            </FieldFormGroup>
            <Button type="submit" variant="primary" disabled={submitting}>
              {t("login.submit")}
            </Button>
          </BsForm>
        )}
      </Form>
    </div>
  );
};

export default Login;
