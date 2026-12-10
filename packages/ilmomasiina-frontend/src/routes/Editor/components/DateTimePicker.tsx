import React, { ChangeEvent, KeyboardEvent, MouseEvent, useId, useMemo, useRef, useState } from "react";

import { tz } from "@date-fns/tz";
import { DayPicker, Matcher } from "@daypicker/react";
import { enUS, fi } from "@daypicker/react/locale";
import { format, getHours, getMinutes, isValid, parse, set } from "date-fns";
import { Button, Form, InputGroup } from "react-bootstrap";
import { FieldInputProps, UseFieldConfig } from "react-final-form";
import { useTranslation } from "react-i18next";

import type { EditorDate } from "../../../modules/editor/types";
import { useTimezone } from "../../../modules/settings";

import "@daypicker/react/style.css";

const DATE_FORMAT = "dd.MM.yyyy";
const DATE_TIME_FORMAT = "dd.MM.yyyy HH:mm";
/** Only accepted when typing. */
const DATE_TIME_FORMAT_DOT = "dd.MM.yyyy HH.mm";
/** Used for a type="time" input, cannot be changed. */
const TIME_FORMAT = "HH:mm";

const BROWSER_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Requires a two- or four-digit year, as date-fns also accepts e.g. "1.1.2" and "1.1.202". */
const TYPED_DATE_REGEX = /^\d+\.\d+\.(\d{2}|\d{4})\b/;

/** Treats unparseable text as empty. */
const validDate = (date: EditorDate | undefined) => (date instanceof Date ? date : undefined);

/** The field config to use with this component, so that null values aren't passed as "". */
export const dateTimePickerConfig: UseFieldConfig<EditorDate> = {
  allowNull: true,
};

type Props = FieldInputProps<EditorDate> & {
  required?: boolean;
  isInvalid?: boolean;
  /** Whether to edit only the date, without the time of day. */
  dateOnly?: boolean;
  /** If this field is the end of a range, the start of the range, highlighted in the calendar. */
  rangeStart?: EditorDate;
  /** If this field is the start of a range, the end of the range, highlighted in the calendar. */
  rangeEnd?: EditorDate;
  /** When no date is selected, used to choose the month shown, and set when a time is entered
   * first. Defaults to today. */
  dateHint?: EditorDate;
};

/** Date (and time) picker that shows and edits dates in the server's time zone. */
export default function DateTimePicker({
  name,
  value: fieldValue,
  onChange,
  onFocus,
  onBlur,
  required,
  isInvalid,
  dateOnly = false,
  rangeStart: uncheckedRangeStart,
  rangeEnd: uncheckedRangeEnd,
  dateHint,
}: Props) {
  const {
    t,
    i18n: { language },
  } = useTranslation();
  const timezone = useTimezone();
  const inZone = useMemo(() => ({ in: tz(timezone) }), [timezone]);
  const textFormat = dateOnly ? DATE_FORMAT : DATE_TIME_FORMAT;

  const value = validDate(fieldValue);
  const defaultDate = value ?? validDate(dateHint);

  const rangeStart = validDate(uncheckedRangeStart);
  const rangeEnd = validDate(uncheckedRangeEnd);

  const popoverId = useId();
  const popoverRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [hoveredDay, setHoveredDay] = useState<Date>();
  // Text being typed in the input, or null to show the current value.
  const [draft, setDraft] = useState<string | null>(null);
  const unparsedText = draft ?? (typeof fieldValue === "string" ? fieldValue : null);
  const text = unparsedText ?? (value ? format(value, textFormat, inZone) : "");

  const changeValue = (newValue: EditorDate) => {
    setDraft(null);
    onChange(newValue);
  };

  const commitText = () => {
    if (unparsedText === null) return;
    const newText = unparsedText.trim().replace(/\s+/g, " ");
    if (!newText) {
      changeValue(null);
      return;
    }
    // Also accept a plain date when editing the time, defaulting to midnight.
    const formats = dateOnly ? [DATE_FORMAT] : [DATE_TIME_FORMAT, DATE_TIME_FORMAT_DOT, DATE_FORMAT];
    for (const full of formats) {
      // Also accept two-digit years, e.g. "1.1.27", which date-fns resolves to the nearest matching year.
      for (const fmt of [full.replace("yyyy", "yy"), full]) {
        const parsed = parse(newText, fmt, new Date(), inZone);
        if (isValid(parsed) && TYPED_DATE_REGEX.test(newText)) {
          changeValue(new Date(+parsed));
          return;
        }
      }
    }
    // Keep the text, so that the user can fix it.
    changeValue(newText);
  };

  const onTextKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Don't submit the form when confirming a typed date.
    if (event.key === "Enter") {
      event.preventDefault();
      commitText();
    }
  };

  const onDaySelect = (day: Date | undefined) => {
    if (!day) return;
    // Keep the previously selected time of day.
    const time = value ? { hours: getHours(value, inZone), minutes: getMinutes(value, inZone) } : {};
    changeValue(new Date(+set(day, { ...time, seconds: 0, milliseconds: 0 }, inZone)));
    if (dateOnly) popoverRef.current?.hidePopover();
  };

  const onTimeChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (!event.target.value) return;
    const [hours, minutes] = event.target.value.split(":").map(Number);
    changeValue(new Date(+set(defaultDate ?? new Date(), { hours, minutes, seconds: 0, milliseconds: 0 }, inZone)));
  };

  const onCalendarMouseOver = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as Element;
    if (!target.closest(".rdp-weeks") || target.closest(".rdp-week_number")) setHoveredDay(undefined);
  };

  let modifiers: Record<string, Matcher | undefined> | undefined;
  if (rangeStart || rangeEnd) {
    // Preview the range that clicking the hovered day would select.
    const previewValue = hoveredDay ?? value;
    // Render a range if a non-inverted, non-empty range is set. The current value fills the other end.
    const start = rangeStart ?? previewValue;
    const end = rangeEnd ?? previewValue;
    if (start && end && start < end) {
      modifiers = { range_start: start, range_end: end, range_middle: { after: start, before: end } };
    } else if (rangeStart ?? rangeEnd) {
      // If the range is inverted, or our value is not set, highlight only the other end.
      modifiers = { range_start: rangeStart ?? rangeEnd, range_end: rangeStart ?? rangeEnd };
    }
  }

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
            commitText();
            onBlur();
          }}
        />
        {fieldValue && (
          <Button variant="outline-secondary" aria-label={t("datePicker.clear")} onClick={() => changeValue(null)}>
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
        onToggle={(event) => {
          setOpen(event.newState === "open");
          setHoveredDay(undefined);
        }}
      >
        {/* Mounted only while open, so that it starts at the selected month and focuses it. */}
        {open && (
          // Handle leaving the day grid instead of each day, so that the range doesn't flicker between days.
          // eslint-disable-next-line jsx-a11y/mouse-events-have-key-events -- only previews the hovered day
          <div onMouseOver={onCalendarMouseOver} onMouseLeave={() => setHoveredDay(undefined)}>
            <DayPicker
              mode="single"
              required
              autoFocus
              selected={value}
              onSelect={onDaySelect}
              onDayMouseEnter={setHoveredDay}
              defaultMonth={defaultDate}
              timeZone={timezone}
              locale={language === "fi" ? fi : enUS}
              showWeekNumber
              ISOWeek
              showOutsideDays
              modifiers={modifiers}
            />
          </div>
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
