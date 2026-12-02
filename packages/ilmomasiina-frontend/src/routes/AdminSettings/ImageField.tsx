import React, { ChangeEvent, ReactNode } from "react";

import { Button, FormControl } from "react-bootstrap";
import { useField } from "react-final-form";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";

import { BRANDING_IMAGE_DATA_URL_PATTERN } from "@tietokilta/ilmomasiina-models";
import FieldRow from "../../components/FieldRow";

const imageDataUrlRegex = new RegExp(BRANDING_IMAGE_DATA_URL_PATTERN);

/** Formats a data URL length limit as an approximate file size for display. */
export function formatMaxSize(maxLength: number) {
  // Base64 encoding grows the file by 4/3, plus the data URL prefix.
  return `${Math.floor((maxLength * 3) / 4 / 1024)} kB`;
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(reader.result as string));
    reader.addEventListener("error", () => reject(reader.error!));
    reader.readAsDataURL(file);
  });
}

type Props = {
  /** Form field name. The value is an image data URL, or null for none. */
  name: string;
  label: ReactNode;
  help: ReactNode;
  /** Accepted file types for the file input. */
  accept: string;
  /** Maximum data URL length, from `ilmomasiina-models`. */
  maxLength: number;
  /** Image to show as preview when no custom image is set. */
  defaultPreview?: string | null;
  /** Text shown under the preview when no custom image is set. */
  defaultLabel?: ReactNode;
  /** Checkerboard background of the preview, matching where the image is shown. */
  previewTheme?: "light" | "dark";
  /** Solid background color of the preview, overriding `previewTheme`. */
  previewColor?: string;
  /** Additional preview sizes in pixels, shown at actual size next to the main preview. */
  previewSizes?: number[];
};

/** A form field for uploading a small image, stored as a data URL. */
export default function ImageField({
  name,
  label,
  help,
  accept,
  maxLength,
  defaultPreview,
  defaultLabel,
  previewTheme = "light",
  previewColor,
  previewSizes = [],
}: Props) {
  const { input } = useField<string | null>(name);
  const { t } = useTranslation();

  const onFileChange = async (evt: ChangeEvent<HTMLInputElement>) => {
    const { target } = evt;
    const file = target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      if (dataUrl.length > maxLength) {
        toast.error(t("adminSettings.branding.image.errors.fileTooLarge", { maxSize: formatMaxSize(maxLength) }));
      } else if (!imageDataUrlRegex.test(dataUrl)) {
        toast.error(t("adminSettings.branding.image.errors.unsupportedType"));
      } else {
        input.onChange(dataUrl);
      }
    } catch {
      toast.error(t("adminSettings.branding.image.errors.readFailed"));
    } finally {
      // Allow selecting the same file again.
      target.value = "";
    }
  };

  const preview = input.value || defaultPreview;

  return (
    <FieldRow name={name} label={label} help={help}>
      <div className="ilmo--branding-image">
        <div className={`ilmo--branding-image-preview ilmo--branding-image-preview-${previewTheme}`}>
          <div className="ilmo--branding-image-boxes">
            <div className="ilmo--branding-image-box" style={previewColor ? { background: previewColor } : undefined}>
              {preview && <img src={preview} alt="" />}
            </div>
            {previewSizes.map((size) => (
              <div
                key={size}
                className="ilmo--branding-image-box ilmo--branding-image-box-actual"
                style={{ width: size, height: size }}
              >
                {preview && <img src={preview} alt="" />}
              </div>
            ))}
          </div>
          <span className={input.value ? "text-success" : ""}>
            {input.value
              ? t("adminSettings.branding.image.custom")
              : (defaultLabel ?? t("adminSettings.branding.image.none"))}
          </span>
        </div>
        <div className="ilmo--branding-image-controls">
          <FormControl type="file" accept={accept} onChange={onFileChange} />
          {input.value && (
            <div>
              <Button variant="outline-danger" size="sm" onClick={() => input.onChange(null)}>
                {t("adminSettings.branding.image.remove")}
              </Button>
            </div>
          )}
        </div>
      </div>
    </FieldRow>
  );
}
