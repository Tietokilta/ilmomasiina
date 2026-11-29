import React from "react";

import { useTranslation } from "react-i18next";

import LanguageSelect from "./LanguageSelect";
import LocalizedFieldRow from "./LocalizedFieldRow";
import Textarea from "./Textarea";

const EmailsTab = () => {
  const { t } = useTranslation();
  return (
    <div>
      <LanguageSelect />
      <LocalizedFieldRow
        name="verificationEmail"
        defaultAsPlaceholder
        as={Textarea}
        label={t("editor.emails.verificationEmail")}
        rows={10}
      />
    </div>
  );
};

export default EmailsTab;
