import React, { ChangeEvent, KeyboardEvent, useId, useMemo, useRef, useState } from "react";

import { tz } from "@date-fns/tz";
import { DayPicker, Matcher } from "@daypicker/react";
import { enUS, fi } from "@daypicker/react/locale";
import { format, getHours, getMinutes, isValid, parse, set } from "date-fns";
import { Button, Form, InputGroup } from "react-bootstrap";
import { FieldInputProps, UseFieldConfig } from "react-final-form";
import { useTranslation } from "react-i18next";

import { useTimezone } from "../../../modules/settings";

import "@daypicker/react/style.css";

const DATE_FORMAT = "dd.MM.yyyy";
const DATE_TIME_FORMAT = "dd.MM.yyyy HH:mm";
const TIME_FORMAT = "HH:mm";

const BROWSER_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Requires a two- or four-digit year, as date-fns also accepts e.g. "1.1.2" and "1.1.202". */
const TYPED_DATE_REGEX = /^\d+\.\d+\.(\d{2}|\d{4})\b/;

/** The field config to use with this component, so that null values aren't passed as "". */
export const dateTimePickerConfig: UseFieldConfig<Date | null> = {
  allowNull: true,
};

type Props = FieldInputProps<Date | null> & {
  required?: boolean;
  isInvalid?: boolean;
  /** Whether to edit only the date, without the time of day. */
  dateOnly?: boolean;
  /** The start of the range this field is part of, highlighted in the calendar. */
  rangeStart?: Date | null;
  /** The end of the range this field is part of, highlighted in the calendar. */
  rangeEnd?: Date | null;
  /** The month to show in the calendar if no date is selected. Defaults to the current month. */
  defaultMonth?: Date | null;
};

/** Date (and time) picker that shows and edits dates in the server's time zone. */
export default function DateTimePicker({
  name,
  value,
  onChange,
  onFocus,
  onBlur,
  required,
  isInvalid,
  dateOnly = false,
  rangeStart,
  rangeEnd,
  defaultMonth,
}: Props) {
  const {
    t,
    i18n: { language },
  } = useTranslation();
  const timezone = useTimezone();
  const inZone = useMemo(() => ({ in: tz(timezone) }), [timezone]);
  const textFormat = dateOnly ? DATE_FORMAT : DATE_TIME_FORMAT;

  const popoverId = useId();
  const popoverRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  // Text being typed in the input, or null to show the current value.
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? (value ? format(value, textFormat, inZone) : "");

  const commitDraft = () => {
    if (draft === null) return;
    // Show the current value again, reformatting the typed date or discarding it if it's invalid.
    setDraft(null);
    const newText = draft.trim();
    if (!newText) {
      onChange(null);
      return;
    }
    if (!TYPED_DATE_REGEX.test(newText)) return;
    // Also accept a plain date when editing the time, defaulting to midnight.
    const formats = dateOnly ? [DATE_FORMAT] : [DATE_TIME_FORMAT, DATE_FORMAT];
    for (const full of formats) {
      // Also accept two-digit years, e.g. "1.1.27", which date-fns resolves to the nearest matching year.
      for (const fmt of [full.replace("yyyy", "yy"), full]) {
        const parsed = parse(newText, fmt, new Date(), inZone);
        if (isValid(parsed)) {
          onChange(new Date(+parsed));
          return;
        }
      }
    }
  };

  const onTextKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Don't submit the form when confirming a typed date.
    if (event.key === "Enter") {
      event.preventDefault();
      commitDraft();
    }
  };

  const onDaySelect = (day: Date | undefined) => {
    if (!day) return;
    // Keep the previously selected time of day.
    const time = value ? { hours: getHours(value, inZone), minutes: getMinutes(value, inZone) } : {};
    onChange(new Date(+set(day, { ...time, seconds: 0, milliseconds: 0 }, inZone)));
    if (dateOnly) popoverRef.current?.hidePopover();
  };

  const onTimeChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (!event.target.value) return;
    const [hours, minutes] = event.target.value.split(":").map(Number);
    onChange(new Date(+set(value ?? new Date(), { hours, minutes, seconds: 0, milliseconds: 0 }, inZone)));
  };

  const modifiers: Record<string, Matcher | undefined> =
    rangeStart && rangeEnd && rangeStart < rangeEnd
      ? { range_start: rangeStart, range_end: rangeEnd, range_middle: { after: rangeStart, before: rangeEnd } }
      : {};

  return (
    <>
      <InputGroup>
        <Form.Control
          name={name}
          value={text}
          placeholder={dateOnly ? t("datePicker.placeholder.date") : t("datePicker.placeholder.dateTime")}
          autoComplete="off"
          required={required}
          isInvalid={isInvalid}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onTextKeyDown}
          onFocus={onFocus}
          onBlur={() => {
            commitDraft();
            onBlur();
          }}
        />
        {value && (
          <Button variant="outline-secondary" aria-label={t("datePicker.clear")} onClick={() => onChange(null)}>
            ×
          </Button>
        )}
        <Button variant="outline-secondary" aria-label={t("datePicker.open")} popoverTarget={popoverId}>
          <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
            <path d="M3.5 0a.5.5 0 0 1 .5.5V1h8V.5a.5.5 0 0 1 1 0V1h1a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2h1V.5a.5.5 0 0 1 .5-.5M1 4v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V4z" />
          </svg>
        </Button>
      </InputGroup>
      {/* Outside the input group, so that its styles for joined children don't apply to the popover. */}
      <div
        ref={popoverRef}
        id={popoverId}
        popover="auto"
        className="ilmo--datepicker-popover"
        onToggle={(event) => setOpen(event.newState === "open")}
      >
        {/* Mounted only while open, so that it starts at the selected month and focuses it. */}
        {open && (
          <DayPicker
            mode="single"
            required
            autoFocus
            selected={value ?? undefined}
            onSelect={onDaySelect}
            defaultMonth={value ?? defaultMonth ?? undefined}
            timeZone={timezone}
            locale={language === "fi" ? fi : enUS}
            showWeekNumber
            ISOWeek
            showOutsideDays
            modifiers={modifiers}
          />
        )}
        {open && !dateOnly && (
          <Form.Group className="ilmo--datepicker-time" controlId={`${popoverId}-time`}>
            <Form.Label>{t("datePicker.time")}</Form.Label>
            <Form.Control
              type="time"
              size="sm"
              value={value ? format(value, TIME_FORMAT, inZone) : ""}
              onChange={onTimeChange}
            />
          </Form.Group>
        )}
        {/* Show the server timezone if it's different from the browser timezone. */}
        {open && !dateOnly && timezone !== BROWSER_TIMEZONE && (
          <Form.Text>{t("datePicker.timezone", { timezone })}</Form.Text>
        )}
      </div>
    </>
  );
}
