import React, { useMemo, useState } from "react";

import { Col, Row } from "react-bootstrap";
import { useFormState } from "react-final-form";
import { I18nextProvider, useTranslation } from "react-i18next";

import {
  EditSignupContextProvider,
  EditSignupState,
  getLocalizedEvent,
  SingleEventContextProvider,
  SingleEventState,
} from "@tietokilta/ilmomasiina-client";
import type { EditorEvent } from "../../../modules/editor/types";
import { useCurrency } from "../../../modules/settings";
import useStore from "../../../modules/store";
import EditForm from "../../EditSignup/components/EditForm";
import EventDescription from "../../SingleEvent/components/EventDescription";
import SignupCountdown from "../../SingleEvent/components/SignupCountdown";
import LanguageSelect from "./LanguageSelect";
import { editorEventToUserEvent, previewDummySignup } from "./userComponentInterop";

// The previewed components' styles are normally imported by their routes, which may not have been loaded yet.
import "../../EditSignup/EditSignup.scss";
import "../../SingleEvent/SingleEvent.scss";

const PreviewTab = () => {
  const { values } = useFormState<EditorEvent>();
  const [previewingForm, setPreviewingForm] = useState(false);
  const [now] = useState(() => Date.now()); // eslint-disable-line react/hook-use-state
  const { i18n, t } = useTranslation();
  const selectedLanguage = useStore((state) => state.editor.selectedLanguage);
  const currency = useCurrency();

  const previewI18n = useMemo(() => i18n.cloneInstance({ lng: selectedLanguage }), [i18n, selectedLanguage]);

  // Render route contents with simulated state.
  const [singleEventCtx, editSignupCtx] = useMemo((): [SingleEventState, EditSignupState] => {
    const convertedEvent = editorEventToUserEvent(values);
    const localizedEvent = getLocalizedEvent(convertedEvent, selectedLanguage);
    const signup = previewDummySignup(convertedEvent, currency);
    return [
      {
        pending: false,
        event: convertedEvent,
        localizedEvent,
        registrationOpens:
          values.registrationStartDate instanceof Date
            ? values.registrationStartDate.getTime()
            : now - 30 * 60 * 60 * 1000,
        preview: { setPreviewingForm },
      },
      {
        pending: false,
        editToken: "",
        isNew: true,
        event: convertedEvent,
        localizedEvent,
        signup,
        localizedSignup: signup, // No need for quota name localization
        editingClosedOnLoad: false,
        confirmableUntil: now + 30 * 60 * 60 * 1000,
        editableUntil: now + 30 * 60 * 60 * 1000,
        showPayment: false,
        canEdit: true,
        canEditNameAndEmail: true,
        canEditPaidQuestions: true,
        canPayOnline: false,
        isInQuota: true,
        preview: { setPreviewingForm },
      },
    ];
  }, [values, selectedLanguage, now, currency]);

  return (
    <>
      <LanguageSelect label={t("editor.selectedLanguage.preview")} />
      <I18nextProvider i18n={previewI18n}>
        {previewingForm ? (
          <EditSignupContextProvider value={editSignupCtx}>
            <EditForm />
          </EditSignupContextProvider>
        ) : (
          <SingleEventContextProvider value={singleEventCtx}>
            <Row className="event-editor--preview">
              <Col sm={12} md={8}>
                <EventDescription />
              </Col>
              <Col sm={12} md={4}>
                <SignupCountdown />
              </Col>
            </Row>
          </SingleEventContextProvider>
        )}
      </I18nextProvider>
    </>
  );
};

export default PreviewTab;
