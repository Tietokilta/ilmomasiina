import React, { useMemo } from "react";

import { colord } from "colord";
import { Button, FormControl } from "react-bootstrap";
import { useField } from "react-final-form";
import { useTranslation } from "react-i18next";

import FieldRow from "../../components/FieldRow";
import { useFieldValue } from "../../utils/fieldHooks";
import { isHexColor } from "../../utils/themeColor";

/** Reads a compiled default color, exposed as a CSS variable in `styles/_branding.scss`. */
function useDefaultColor(variable: string) {
  return useMemo(() => {
    // Normalize to #rrggbb, as Sass may output colors in other formats such as #888.
    const color = colord(getComputedStyle(document.documentElement).getPropertyValue(variable).trim());
    return color.isValid() ? color.toHex() : "#000000";
  }, [variable]);
}

type Props = {
  name: string;
  label: string;
  help: string;
  /** CSS variable holding the compiled default color. */
  defaultVariable: string;
  /** Another color field whose value is the default when set, e.g. the brand color for the primary color. */
  inheritFrom?: string;
};

/** Color picker and hex text input for a theme color. */
export default function ColorField({ name, label, help, defaultVariable, inheritFrom }: Props) {
  // Store an empty value as null, meaning "use default".
  const { input, meta } = useField<string | null>(name, { parse: (value: string | null) => value || null });
  const { t } = useTranslation();
  const compiledDefault = useDefaultColor(defaultVariable);
  const inherited = useFieldValue<string | null>(inheritFrom ?? name);
  const defaultColor = inheritFrom && inherited && isHexColor(inherited) ? inherited.trim() : compiledDefault;
  const value = input.value ?? "";
  const pickerValue = isHexColor(value) ? value : defaultColor;
  return (
    <FieldRow name={name} label={label} help={help}>
      <div className="ilmo--branding-color">
        {/* Plain input, so that the group's controlId (and label) applies to the text input only. */}
        <input
          type="color"
          className="form-control form-control-color"
          value={pickerValue}
          onChange={(evt) => input.onChange(evt.target.value)}
          onBlur={input.onBlur}
          title={label}
        />
        <FormControl
          {...input}
          value={value}
          type="text"
          placeholder={defaultColor}
          isInvalid={meta.invalid}
          spellCheck={false}
          maxLength={7}
        />
        {value && (
          <Button variant="outline-danger" size="sm" onClick={() => input.onChange("")}>
            {t("adminSettings.branding.color.reset")}
          </Button>
        )}
      </div>
    </FieldRow>
  );
}
