import React, { useEffect, useMemo } from "react";

import { Button, Form as BsForm, Spinner } from "react-bootstrap";
import { Form, useFormState } from "react-final-form";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { toast } from "react-toastify";

import { ApiError, errorDesc } from "@tietokilta/ilmomasiina-client";
import {
  AdminSettings,
  BRANDING_FAVICON_MAX_LENGTH,
  BRANDING_LOGO_MAX_LENGTH,
  BrandingSettings,
  SettingsUpdateBody,
} from "@tietokilta/ilmomasiina-models";
import FieldRow from "../../components/FieldRow";
import SelectBox, { SelectOptions } from "../../components/SelectBox";
import { knownLanguages, TKey } from "../../i18n";
import { defaultLoginPlaceholderEmail, useSettingsStore } from "../../modules/settings";
import useStore from "../../modules/store";
import paths from "../../paths";
import convertZodError from "../../utils/convertZodError";
import { useFieldValue } from "../../utils/fieldHooks";
import useEvent from "../../utils/useEvent";
import ColorField from "./ColorField";
import ImageField, { formatMaxSize } from "./ImageField";
import { brandingSchema, settingsSchema } from "./schema";

const supportedTimezones = Intl.supportedValuesOf("timeZone");

function validate(values: SettingsUpdateBody) {
  const result = settingsSchema.safeParse(values);
  return result.success ? undefined : convertZodError(result.error);
}

type TextFieldProps = {
  name: `branding.${keyof BrandingSettings}`;
  label: string;
  placeholder?: string;
  maxLength?: number;
  help?: string;
  type?: "text" | "url";
};

const TextField = ({ maxLength = 200, type = "text", ...props }: TextFieldProps) => (
  <FieldRow {...props} maxLength={maxLength} type={type} />
);

/** Previews the current form values on the page, falling back to the saved values for invalid fields. */
const PreviewBranding = ({ saved }: { saved: BrandingSettings }) => {
  const previewBranding = useSettingsStore((state) => state.previewBranding);
  const { values } = useFormState<SettingsUpdateBody>({ subscription: { values: true } });

  useEffect(() => {
    // Revert invalid values to the saved branding.
    const preview: Record<string, unknown> = { ...values.branding };
    const errors = brandingSchema.safeParse(values.branding).error?.issues ?? [];
    for (const issue of errors) {
      const key = issue.path[0] as keyof BrandingSettings;
      preview[key] = saved[key];
    }
    // Apply the cleaned branding.
    previewBranding(preview as BrandingSettings);
  }, [values.branding, saved, previewBranding]);
  // Stop previewing when leaving the page, reverting to the saved branding.
  useEffect(() => () => previewBranding(null), [previewBranding]);

  return null;
};

/** Favicon sizes previewed at actual size, as shown in browser tabs. */
const FAVICON_PREVIEW_SIZES = [32, 16];

/** Supported image types for logos/favicons. */
const IMAGE_TYPES = "image/png,image/jpeg,image/svg+xml,image/gif";

/** Upload fields for the logo and favicons. Previews show the fallback images when unset. */
const ImageFields = () => {
  const { t } = useTranslation();
  const brandColor = useFieldValue<string | null>("branding.brandColor");
  const logo = useFieldValue<string | null>("branding.logo");
  const favicon = useFieldValue<string | null>("branding.favicon");
  const faviconDark = useFieldValue<string | null>("branding.faviconDark");

  return (
    <>
      <ImageField
        name="branding.logo"
        label={t("adminSettings.branding.logo")}
        help={t("adminSettings.branding.logo.help", { maxSize: formatMaxSize(BRANDING_LOGO_MAX_LENGTH) })}
        accept={IMAGE_TYPES}
        maxLength={BRANDING_LOGO_MAX_LENGTH}
        previewColor={brandColor || "var(--ilmo-default-brand-color)"}
      />
      <ImageField
        name="branding.favicon"
        label={t("adminSettings.branding.favicon")}
        help={t("adminSettings.branding.favicon.help", { maxSize: formatMaxSize(BRANDING_FAVICON_MAX_LENGTH) })}
        accept={IMAGE_TYPES}
        maxLength={BRANDING_FAVICON_MAX_LENGTH}
        defaultPreview={logo}
        previewSizes={FAVICON_PREVIEW_SIZES}
        defaultLabel={logo ? t("adminSettings.branding.image.sameAsLogo") : t("adminSettings.branding.image.none")}
      />
      <ImageField
        name="branding.faviconDark"
        label={t("adminSettings.branding.faviconDark")}
        help={t("adminSettings.branding.faviconDark.help", { maxSize: formatMaxSize(BRANDING_FAVICON_MAX_LENGTH) })}
        accept={IMAGE_TYPES}
        maxLength={BRANDING_FAVICON_MAX_LENGTH}
        defaultPreview={favicon || logo}
        defaultLabel={
          favicon
            ? t("adminSettings.branding.image.sameAsFavicon")
            : logo
              ? t("adminSettings.branding.image.sameAsLogo")
              : t("adminSettings.branding.image.none")
        }
        previewTheme="dark"
        previewSizes={FAVICON_PREVIEW_SIZES}
      />
      <FieldRow
        name="branding.faviconVariant"
        label={t("adminSettings.branding.faviconVariant")}
        help={t("adminSettings.branding.faviconVariant.help")}
        as={SelectBox}
        // Without a dark mode favicon, both variants are the same, so show the light one.
        disabled={!faviconDark}
        config={{ format: (value: string) => (faviconDark ? value : "light") }}
        options={[
          ["light", t("adminSettings.branding.faviconVariant.light")],
          ["dark", t("adminSettings.branding.faviconVariant.dark")],
        ]}
      />
    </>
  );
};

type Props = {
  /** Stored settings, used as initial values. */
  settings: AdminSettings;
};

const SettingsForm = ({ settings }: Props) => {
  const updateSettings = useStore((state) => state.adminSettings.updateSettings);
  const loadSettings = useSettingsStore((state) => state.loadSettings);
  const { t } = useTranslation();
  const navigate = useNavigate();

  // The saved time zone may be an alias or otherwise missing from the browser's list (e.g. "UTC").
  const timezoneOptions = useMemo<SelectOptions>(
    () => Array.from(new Set([settings.timezone, ...supportedTimezones])).map((timezone) => [timezone, timezone]),
    [settings.timezone],
  );

  const languageOptions = useMemo<SelectOptions>(
    () => knownLanguages.map((language) => [language, t("languageName", { lng: language })]),
    [t],
  );

  const onSubmit = useEvent(async (data: SettingsUpdateBody) => {
    try {
      await updateSettings(data);
      // Reload the public settings store, which applies once the admin leaves the settings page.
      await loadSettings();
      toast.success(t("adminSettings.branding.success"), { autoClose: 2000 });
      // Admins are redirected here until the first save, so return them to the events list after it.
      if (!settings.saved) void navigate(paths.adminEventsList);
    } catch (err) {
      toast.error(t(errorDesc<TKey>(err as ApiError, "adminSettings.branding.errors")), { autoClose: 5000 });
    }
  });

  return (
    <Form<SettingsUpdateBody> initialValues={settings} onSubmit={onSubmit} validate={validate}>
      {({ submitting, handleSubmit }) => (
        // Validation is done by Zod. Native validation would reject paths in url fields.
        <BsForm noValidate className="ilmo--form ilmo--theme-safe" onSubmit={handleSubmit}>
          {/* Preview edits live on the page. The form itself opts out of theme colors (see _branding.scss),
              so it stays usable even if the previewed colors are unreadable. */}
          <PreviewBranding saved={settings.branding} />
          <h2>{t("adminSettings.texts.title")}</h2>
          <TextField name="branding.headerTitle" label={t("adminSettings.branding.headerTitle")} maxLength={100} />
          <TextField
            name="branding.headerTitleShort"
            label={t("adminSettings.branding.headerTitleShort")}
            help={t("adminSettings.branding.headerTitleShort.help")}
            maxLength={100}
          />
          <TextField
            name="branding.footerGdprText"
            label={t("adminSettings.branding.footerGdprText")}
            placeholder={t("adminSettings.branding.link.notShown")}
          />
          <TextField
            name="branding.footerGdprLink"
            label={t("adminSettings.branding.footerGdprLink")}
            placeholder={t("adminSettings.branding.link.notShown")}
            maxLength={500}
            type="url"
          />
          <TextField
            name="branding.footerHomeText"
            label={t("adminSettings.branding.footerHomeText")}
            placeholder={t("adminSettings.branding.link.notShown")}
          />
          <TextField
            name="branding.footerHomeLink"
            label={t("adminSettings.branding.footerHomeLink")}
            placeholder={t("adminSettings.branding.link.notShown")}
            maxLength={500}
            type="url"
          />
          <TextField
            name="branding.icalCalendarName"
            label={t("adminSettings.branding.icalCalendarName")}
            maxLength={100}
          />
          <TextField
            name="branding.loginPlaceholderEmail"
            label={t("adminSettings.branding.loginPlaceholderEmail")}
            placeholder={defaultLoginPlaceholderEmail()}
            maxLength={200}
          />
          <h2>{t("adminSettings.mailFooter.title")}</h2>
          <TextField
            name="branding.mailFooterText"
            label={t("adminSettings.branding.mailFooterText")}
            placeholder={t("adminSettings.branding.link.notShown")}
            maxLength={500}
          />
          <TextField
            name="branding.mailFooterLink"
            label={t("adminSettings.branding.mailFooterLink")}
            help={t("adminSettings.branding.mailFooterLink.help")}
            placeholder={t("adminSettings.branding.link.notShown")}
            maxLength={500}
            type="url"
          />

          <h2>{t("adminSettings.colors.title")}</h2>
          <ColorField
            name="branding.brandColor"
            label={t("adminSettings.branding.brandColor")}
            help={t("adminSettings.branding.brandColor.help")}
            defaultVariable="--ilmo-default-brand-color"
          />
          <ColorField
            name="branding.primaryColor"
            label={t("adminSettings.branding.primaryColor")}
            help={t("adminSettings.branding.primaryColor.help")}
            defaultVariable="--ilmo-default-primary-color"
            inheritFrom="branding.brandColor"
          />
          <ColorField
            name="branding.secondaryColor"
            label={t("adminSettings.branding.secondaryColor")}
            help={t("adminSettings.branding.secondaryColor.help")}
            defaultVariable="--ilmo-default-secondary-color"
          />
          <ColorField
            name="branding.successColor"
            label={t("adminSettings.branding.successColor")}
            help={t("adminSettings.branding.successColor.help")}
            defaultVariable="--ilmo-default-success-color"
          />
          <ColorField
            name="branding.infoColor"
            label={t("adminSettings.branding.infoColor")}
            help={t("adminSettings.branding.infoColor.help")}
            defaultVariable="--ilmo-default-info-color"
          />
          <ColorField
            name="branding.warningColor"
            label={t("adminSettings.branding.warningColor")}
            help={t("adminSettings.branding.warningColor.help")}
            defaultVariable="--ilmo-default-warning-color"
          />
          <ColorField
            name="branding.dangerColor"
            label={t("adminSettings.branding.dangerColor")}
            help={t("adminSettings.branding.dangerColor.help")}
            defaultVariable="--ilmo-default-danger-color"
          />
          <ColorField
            name="branding.subduedColor"
            label={t("adminSettings.branding.subduedColor")}
            help={t("adminSettings.branding.subduedColor.help")}
            defaultVariable="--ilmo-default-subdued-color"
          />
          <ColorField
            name="branding.subduedBgColor"
            label={t("adminSettings.branding.subduedBgColor")}
            help={t("adminSettings.branding.subduedBgColor.help")}
            defaultVariable="--ilmo-default-subdued-bg-color"
          />

          <h2>{t("adminSettings.images.title")}</h2>
          <ImageFields />

          <h2>{t("adminSettings.regional.title")}</h2>
          <FieldRow
            name="timezone"
            label={t("adminSettings.regional.timezone")}
            help={t("adminSettings.regional.timezone.help")}
            as={SelectBox}
            options={timezoneOptions}
          />
          <FieldRow
            name="defaultLanguage"
            label={t("adminSettings.regional.defaultLanguage")}
            help={t("adminSettings.regional.defaultLanguage.help")}
            as={SelectBox}
            options={languageOptions}
          />

          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? <Spinner animation="border" /> : t("adminSettings.branding.submit")}
          </Button>
        </BsForm>
      )}
    </Form>
  );
};

export default SettingsForm;
