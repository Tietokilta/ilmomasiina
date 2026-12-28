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
import { DEFAULT_OIDC_PROVIDER_NAME, defaultLoginPlaceholderEmail, useSettingsStore } from "../../modules/settings";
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
        label={t("adminSettings.settings.logo")}
        help={t("adminSettings.settings.logo.help", { maxSize: formatMaxSize(BRANDING_LOGO_MAX_LENGTH) })}
        accept={IMAGE_TYPES}
        maxLength={BRANDING_LOGO_MAX_LENGTH}
        previewColor={brandColor || "var(--ilmo-default-brand-color)"}
      />
      <ImageField
        name="branding.favicon"
        label={t("adminSettings.settings.favicon")}
        help={t("adminSettings.settings.favicon.help", { maxSize: formatMaxSize(BRANDING_FAVICON_MAX_LENGTH) })}
        accept={IMAGE_TYPES}
        maxLength={BRANDING_FAVICON_MAX_LENGTH}
        defaultPreview={logo}
        previewSizes={FAVICON_PREVIEW_SIZES}
        defaultLabel={logo ? t("adminSettings.image.sameAsLogo") : t("adminSettings.image.none")}
      />
      <ImageField
        name="branding.faviconDark"
        label={t("adminSettings.settings.faviconDark")}
        help={t("adminSettings.settings.faviconDark.help", { maxSize: formatMaxSize(BRANDING_FAVICON_MAX_LENGTH) })}
        accept={IMAGE_TYPES}
        maxLength={BRANDING_FAVICON_MAX_LENGTH}
        defaultPreview={favicon || logo}
        defaultLabel={
          favicon
            ? t("adminSettings.image.sameAsFavicon")
            : logo
              ? t("adminSettings.image.sameAsLogo")
              : t("adminSettings.image.none")
        }
        previewTheme="dark"
        previewSizes={FAVICON_PREVIEW_SIZES}
      />
      <FieldRow
        name="branding.faviconVariant"
        label={t("adminSettings.settings.faviconVariant")}
        help={t("adminSettings.settings.faviconVariant.help")}
        as={SelectBox}
        // Without a dark mode favicon, both variants are the same, so show the light one.
        disabled={!faviconDark}
        config={{ format: (value: string) => (faviconDark ? value : "light") }}
        options={[
          ["light", t("adminSettings.settings.faviconVariant.light")],
          ["dark", t("adminSettings.settings.faviconVariant.dark")],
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
      // Best effort, ignore errors.
      await loadSettings().catch(() => {});
      toast.success(t("adminSettings.success"), { autoClose: 2000 });
      // Admins are redirected here until the first save, so return them to the events list after it.
      if (!settings.saved) void navigate(paths.adminEventsList);
    } catch (err) {
      toast.error(t(errorDesc<TKey>(err as ApiError, "adminSettings.errors")), { autoClose: 5000 });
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
          <FieldRow
            type="text"
            name="branding.headerTitle"
            label={t("adminSettings.settings.headerTitle")}
            maxLength={100}
          />
          <FieldRow
            type="text"
            name="branding.headerTitleShort"
            label={t("adminSettings.settings.headerTitleShort")}
            help={t("adminSettings.settings.headerTitleShort.help")}
            maxLength={100}
          />
          <FieldRow
            type="text"
            name="branding.footerGdprText"
            label={t("adminSettings.settings.footerGdprText")}
            placeholder={t("adminSettings.link.notShown")}
            maxLength={200}
          />
          <FieldRow
            type="url"
            name="branding.footerGdprLink"
            label={t("adminSettings.settings.footerGdprLink")}
            placeholder={t("adminSettings.link.notShown")}
            maxLength={500}
          />
          <FieldRow
            type="text"
            name="branding.footerHomeText"
            label={t("adminSettings.settings.footerHomeText")}
            placeholder={t("adminSettings.link.notShown")}
            maxLength={200}
          />
          <FieldRow
            type="url"
            name="branding.footerHomeLink"
            label={t("adminSettings.settings.footerHomeLink")}
            placeholder={t("adminSettings.link.notShown")}
            maxLength={500}
          />
          <FieldRow
            type="text"
            name="branding.icalCalendarName"
            label={t("adminSettings.settings.icalCalendarName")}
            maxLength={100}
          />
          <FieldRow
            type="email"
            name="branding.loginPlaceholderEmail"
            label={t("adminSettings.settings.loginPlaceholderEmail")}
            placeholder={defaultLoginPlaceholderEmail()}
            maxLength={200}
          />
          {settings.oidcEnabled && (
            <FieldRow
              type="text"
              name="branding.oidcProviderName"
              label={t("adminSettings.settings.oidcProviderName")}
              placeholder={DEFAULT_OIDC_PROVIDER_NAME}
              maxLength={100}
            />
          )}
          <h2>{t("adminSettings.mailFooter.title")}</h2>
          <p>{t("adminSettings.mailFooter.help")}</p>
          <FieldRow
            type="text"
            name="branding.mailFooterText"
            label={t("adminSettings.settings.mailFooterText")}
            placeholder={t("adminSettings.link.notShown")}
            maxLength={500}
          />
          <FieldRow
            type="url"
            name="branding.mailFooterLink"
            label={t("adminSettings.settings.mailFooterLink")}
            help={t("adminSettings.settings.mailFooterLink.help")}
            placeholder={t("adminSettings.link.notShown")}
            maxLength={500}
          />

          <h2>{t("adminSettings.colors.title")}</h2>
          <ColorField
            name="branding.brandColor"
            label={t("adminSettings.settings.brandColor")}
            help={t("adminSettings.settings.brandColor.help")}
            defaultVariable="--ilmo-default-brand-color"
          />
          <ColorField
            name="branding.primaryColor"
            label={t("adminSettings.settings.primaryColor")}
            help={t("adminSettings.settings.primaryColor.help")}
            defaultVariable="--ilmo-default-primary-color"
            inheritFrom="branding.brandColor"
          />
          <ColorField
            name="branding.secondaryColor"
            label={t("adminSettings.settings.secondaryColor")}
            help={t("adminSettings.settings.secondaryColor.help")}
            defaultVariable="--ilmo-default-secondary-color"
          />
          <ColorField
            name="branding.successColor"
            label={t("adminSettings.settings.successColor")}
            help={t("adminSettings.settings.successColor.help")}
            defaultVariable="--ilmo-default-success-color"
          />
          <ColorField
            name="branding.infoColor"
            label={t("adminSettings.settings.infoColor")}
            help={t("adminSettings.settings.infoColor.help")}
            defaultVariable="--ilmo-default-info-color"
          />
          <ColorField
            name="branding.warningColor"
            label={t("adminSettings.settings.warningColor")}
            help={t("adminSettings.settings.warningColor.help")}
            defaultVariable="--ilmo-default-warning-color"
          />
          <ColorField
            name="branding.dangerColor"
            label={t("adminSettings.settings.dangerColor")}
            help={t("adminSettings.settings.dangerColor.help")}
            defaultVariable="--ilmo-default-danger-color"
          />
          <ColorField
            name="branding.subduedColor"
            label={t("adminSettings.settings.subduedColor")}
            help={t("adminSettings.settings.subduedColor.help")}
            defaultVariable="--ilmo-default-subdued-color"
          />
          <ColorField
            name="branding.subduedBgColor"
            label={t("adminSettings.settings.subduedBgColor")}
            help={t("adminSettings.settings.subduedBgColor.help")}
            defaultVariable="--ilmo-default-subdued-bg-color"
          />

          <h2>{t("adminSettings.images.title")}</h2>
          <ImageFields />

          <h2>{t("adminSettings.regional.title")}</h2>
          <p>{t("adminSettings.regional.help")}</p>
          <FieldRow
            name="timezone"
            label={t("adminSettings.settings.timezone")}
            help={t("adminSettings.settings.timezone.help")}
            as={SelectBox}
            options={timezoneOptions}
          />
          <FieldRow
            name="defaultLanguage"
            label={t("adminSettings.settings.defaultLanguage")}
            help={t("adminSettings.settings.defaultLanguage.help")}
            as={SelectBox}
            options={languageOptions}
          />

          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? <Spinner animation="border" /> : t("adminSettings.submit")}
          </Button>
        </BsForm>
      )}
    </Form>
  );
};

export default SettingsForm;
