import { Static, Type } from "typebox";

/** Query parameters applicable to the iCalendar export. */
export const icalQuery = Type.Object({
  lang: Type.Optional(
    Type.String({
      description:
        "Language to render the export in. Events without a translation in this language use their default " +
        "language. If unset or unsupported, the server's default language is used.",
    }),
  ),
});

/** Query parameters applicable to the iCalendar export. */
export type ICalQuery = Static<typeof icalQuery>;
